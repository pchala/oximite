//! OTA flash access. Core 0 owns the flash, so HTTP (core 1) sends OTA
//! requests to `storage_task` through [`REQUESTS`] and waits for the reply on
//! [`REPLIES`]. The OTA state machine is in `ota.rs`.
//!
//! `write_chunk` stages the image in slot B. `apply_and_reset` copies it over
//! slot A from RAM and resets the chip.

use embassy_rp::flash::{Async, Flash};
use embassy_rp::peripherals::FLASH;
use embassy_sync::blocking_mutex::raw::CriticalSectionRawMutex;
use embassy_sync::channel::Channel;
use embassy_sync::signal::Signal;

use crate::board::{
    FLASH_PAGE_SIZE, FLASH_SECTOR_SIZE, FLASH_SIZE, PARTITION_B_OFFSET, PARTITION_SLOT_SIZE,
    XIP_BASE,
};
use crate::ota::{FlashWriter, OtaError, Status};

pub type AppFlash = Flash<'static, FLASH, Async, FLASH_SIZE>;

/// Largest chunk the HTTP side may send. A multiple of the flash page size.
pub const CHUNK_MAX: usize = 1024;

// The channel holds one request, so the size gap costs nothing.
#[allow(clippy::large_enum_variant)]
pub enum OtaRequest {
    Start {
        size: u32,
        sha256: [u8; 32],
    },
    /// `<4-byte LE offset><data>`, as `OtaManager::receive_chunk` expects.
    Chunk(heapless::Vec<u8, { CHUNK_MAX + 4 }>),
    Apply,
    /// Copies the verified image over slot A and resets. Does not reply on success.
    Reset,
    Abort,
    Status,
}

pub type OtaReply = Result<Status, OtaError>;

pub static REQUESTS: Channel<CriticalSectionRawMutex, OtaRequest, 1> = Channel::new();
pub static REPLIES: Signal<CriticalSectionRawMutex, OtaReply> = Signal::new();

/// Sends one request to core 0 and waits for its reply. Callers MUST be
/// serialised, so the HTTP task takes `OTA_LOCK` around this call.
pub async fn call(req: OtaRequest) -> OtaReply {
    REPLIES.reset();
    REQUESTS.send(req).await;
    REPLIES.wait().await
}

pub static OTA_LOCK: embassy_sync::mutex::Mutex<CriticalSectionRawMutex, ()> =
    embassy_sync::mutex::Mutex::new(());

/// Writes one image chunk at `offset` of the staging slot. Erases each
/// sector that starts inside the chunk. A chunk that is not a page multiple
/// is padded with 0xFF, so only the last chunk may be ragged.
fn write_chunk(flash: &mut AppFlash, offset: u32, data: &[u8]) -> Result<(), OtaError> {
    let slot_end = PARTITION_B_OFFSET + PARTITION_SLOT_SIZE;
    let start = PARTITION_B_OFFSET
        .checked_add(offset)
        .ok_or(OtaError::FlashWrite)?;
    let len = u32::try_from(data.len()).map_err(|_| OtaError::FlashWrite)?;
    let end = start.checked_add(len).ok_or(OtaError::FlashWrite)?;
    if end > slot_end {
        return Err(OtaError::FlashWrite);
    }
    let mut sector = start.next_multiple_of(FLASH_SECTOR_SIZE);
    while sector < end {
        flash
            .blocking_erase(sector, sector + FLASH_SECTOR_SIZE)
            .map_err(|_| OtaError::FlashWrite)?;
        sector += FLASH_SECTOR_SIZE;
    }

    let full = data.len() - data.len() % FLASH_PAGE_SIZE;
    if full > 0 {
        flash
            .blocking_write(start, &data[..full])
            .map_err(|_| OtaError::FlashWrite)?;
    }
    let rest = &data[full..];
    if !rest.is_empty() {
        let tail_start = start + full as u32;
        if tail_start + FLASH_PAGE_SIZE as u32 > slot_end {
            return Err(OtaError::FlashWrite);
        }
        let mut page = [0xFFu8; FLASH_PAGE_SIZE];
        page[..rest.len()].copy_from_slice(rest);
        flash
            .blocking_write(tail_start, &page)
            .map_err(|_| OtaError::FlashWrite)?;
    }
    Ok(())
}

/// Adapter that lets `OtaManager` write chunks into the staging slot.
pub struct SlotWriter<'a>(pub &'a mut AppFlash);

impl FlashWriter for SlotWriter<'_> {
    fn write_ota_chunk(&mut self, offset: u32, data: &[u8]) -> Result<(), OtaError> {
        write_chunk(self.0, offset, data)
    }
}

/// Copies `size` bytes from the staging slot to the boot slot and resets.
/// Runs from RAM with the interrupts off, because it erases the image that
/// runs. It does not return. The heater and pump stay off, because nothing
/// feeds their PIO FIFOs.
///
/// # Safety
/// The image in the staging slot MUST be verified. Nothing else may use the
/// flash. Core 1 MUST be paused and the machine MUST be idle.
#[inline(never)]
#[link_section = ".data"]
pub unsafe fn apply_and_reset(size: u32) -> ! {
    cortex_m::interrupt::disable();

    // Resolve every ROM pointer before the first erase, because the `ptr()`
    // helpers live in flash.
    let connect_internal_flash = embassy_rp::rom_data::connect_internal_flash::ptr();
    let flash_exit_xip = embassy_rp::rom_data::flash_exit_xip::ptr();
    let flash_range_erase = embassy_rp::rom_data::flash_range_erase::ptr();
    let flash_range_program = embassy_rp::rom_data::flash_range_program::ptr();
    let flash_flush_cache = embassy_rp::rom_data::flash_flush_cache::ptr();
    let flash_enter_cmd_xip = embassy_rp::rom_data::flash_enter_cmd_xip::ptr();
    let reboot = embassy_rp::rom_data::reboot::ptr();

    let mut buf = core::mem::MaybeUninit::<[u8; FLASH_SECTOR_SIZE as usize]>::uninit();
    let buf_ptr = buf.as_mut_ptr() as *mut u8;
    let sector_len = FLASH_SECTOR_SIZE as usize;

    let mut cur = 0u32;
    while cur < size {
        let to_copy = ((size - cur) as usize).min(sector_len);
        let src_ptr = (XIP_BASE + PARTITION_B_OFFSET + cur) as *const u8;

        // Volatile loops keep LLVM from calling `memcpy` in flash.
        let mut i = 0;
        while i < to_copy {
            core::ptr::write_volatile(buf_ptr.add(i), core::ptr::read_volatile(src_ptr.add(i)));
            i += 1;
        }
        while i < sector_len {
            core::ptr::write_volatile(buf_ptr.add(i), 0xFF);
            i += 1;
        }

        connect_internal_flash();
        flash_exit_xip();
        flash_range_erase(cur, sector_len, 1 << 31, 0);
        flash_range_program(cur, buf_ptr, sector_len);
        flash_flush_cache();
        flash_enter_cmd_xip();

        cur += FLASH_SECTOR_SIZE;
    }

    // 0x100 = REBOOT2_FLAG_NO_RETURN_ON_SUCCESS
    reboot(0x100, 10, 0, 0);
    loop {
        core::arch::asm!("wfi");
    }
}
