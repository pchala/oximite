//! Over-The-Air (OTA) firmware update state machine and chunk receiver.
//! Stages the image in slot B and copies it to slot A from RAM. It
//! uses no bootrom partition table.
//!
//! State flow:
//!   idle -> downloading (via start command)
//!   downloading -> downloading (per chunk written to inactive slot)
//!   downloading -> ready (when all bytes written and SHA-256 verified)
//!   ready -> rebooting (via apply command)
//!   any -> failed / idle (via abort or validation error)
//!
//! [`OtaState`] holds the data of each phase. [`Status`] is what the status
//! report (`s`, `o`, `e`) shows. All transitions return a `Status`, so the
//! caller needs no second enum for chunk results.

use crate::board::{PARTITION_B_OFFSET, PARTITION_SLOT_SIZE};
use oximite_proto::sha256::Sha256;

#[derive(Clone)]
enum OtaState {
    Idle,
    Downloading {
        cmd_id: u16,
        size: u32,
        sha256: [u8; 32],
        written: u32,
        hasher: Sha256,
    },
    Ready {
        size: u32,
        sha256: [u8; 32],
    },
    Failed {
        error: OtaError,
    },
    Rebooting {
        size: u32,
        sha256: [u8; 32],
    },
}

/// True when `image`, as read back from flash, has the SHA-256 `expected`.
pub fn image_matches(image: &[u8], expected: &[u8; 32]) -> bool {
    let mut hasher = Sha256::new();
    hasher.update(image);
    hasher.finalize() == *expected
}

/// Strongly typed OTA rejection and failure reasons.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OtaError {
    Oversized,
    BadOffset,
    BadSha256,
    FlashWrite,
    NotReady,
    NotDownloading,
    Busy,
}

impl OtaError {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Oversized => "oversized",
            Self::BadOffset => "bad_offset",
            Self::BadSha256 => "bad_sha256",
            Self::FlashWrite => "flash_write",
            Self::NotReady => "not_ready",
            Self::NotDownloading => "not_downloading",
            Self::Busy => "busy",
        }
    }
}

/// Writes a firmware chunk into the staging slot in flash.
pub trait FlashWriter {
    fn write_ota_chunk(&mut self, offset: u32, data: &[u8]) -> Result<(), OtaError>;
}

/// The OTA phase as the status report (`s`) shows it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Idle,
    Downloading,
    Ready,
    Failed,
    Rebooting,
}

impl Phase {
    pub fn as_str(self) -> &'static str {
        match self {
            Phase::Idle => "idle",
            Phase::Downloading => "downloading",
            Phase::Ready => "ready",
            Phase::Failed => "failed",
            Phase::Rebooting => "rebooting",
        }
    }
}

/// One OTA status report: phase, next offset and error.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Status {
    pub phase: Phase,
    pub offset: Option<u32>,
    pub err: Option<OtaError>,
}

pub struct OtaManager {
    state: OtaState,
}

impl Default for OtaManager {
    fn default() -> Self {
        Self::new()
    }
}

impl OtaManager {
    pub fn new() -> Self {
        Self {
            state: OtaState::Idle,
        }
    }

    /// The offset of the next expected chunk. `None`: no download runs.
    pub fn next_offset(&self) -> Option<u32> {
        match self.state {
            OtaState::Downloading { written, .. } => Some(written),
            _ => None,
        }
    }

    /// The command id of the running download.
    fn download_id(&self) -> Option<u16> {
        match self.state {
            OtaState::Downloading { cmd_id, .. } => Some(cmd_id),
            _ => None,
        }
    }

    /// Stops a running download with `error` (for example a flash write
    /// failure). Returns the command id of the download.
    pub fn fail(&mut self, error: OtaError) -> Option<u16> {
        let cmd_id = self.download_id()?;
        self.state = OtaState::Failed { error };
        Some(cmd_id)
    }

    /// Handles an OTA `start` command. OTA does not wait for pour finish.
    pub fn start(&mut self, cmd_id: u16, size: u32, sha256: [u8; 32]) -> Result<u32, OtaError> {
        if size == 0 || size > PARTITION_SLOT_SIZE {
            self.state = OtaState::Failed {
                error: OtaError::Oversized,
            };
            return Err(OtaError::Oversized);
        }
        self.state = OtaState::Downloading {
            cmd_id,
            size,
            sha256,
            written: 0,
            hasher: Sha256::new(),
        };
        Ok(PARTITION_B_OFFSET)
    }

    /// Processes an incoming binary chunk from `kc/<hw>/f`. Returns the
    /// download command id and the new status (downloading, ready or
    /// failed). `Err`: the chunk is rejected and the state does not change.
    pub fn process_chunk(&mut self, offset: u32, data: &[u8]) -> Result<(u16, Status), OtaError> {
        let OtaState::Downloading {
            cmd_id,
            size,
            sha256,
            ref mut written,
            ref mut hasher,
        } = self.state
        else {
            return Err(OtaError::NotDownloading);
        };
        if offset != *written {
            return Err(OtaError::BadOffset);
        }
        let end = u32::try_from(data.len())
            .ok()
            .and_then(|len| offset.checked_add(len))
            .ok_or(OtaError::Oversized)?;
        if end > size || end > PARTITION_SLOT_SIZE {
            return Err(OtaError::Oversized);
        }

        hasher.update(data);
        *written = end;

        if *written >= size {
            self.state = if core::mem::take(hasher).finalize() == sha256 {
                OtaState::Ready { size, sha256 }
            } else {
                OtaState::Failed {
                    error: OtaError::BadSha256,
                }
            };
        }
        Ok((cmd_id, self.status()))
    }

    /// Parses a binary chunk frame (`<4-byte LE offset><data>`), verifies the
    /// expected offset, writes it via `writer`, and advances the OTA state
    /// machine. A flash write error moves the machine to `Phase::Failed`.
    pub fn receive_chunk<W: FlashWriter>(
        &mut self,
        payload: &[u8],
        writer: &mut W,
    ) -> Result<(u16, Status), OtaError> {
        let Some((offset_bytes, data)) = payload.split_first_chunk::<4>() else {
            return Err(OtaError::BadOffset);
        };
        let offset = u32::from_le_bytes(*offset_bytes);
        let OtaState::Downloading { size, written, .. } = self.state else {
            return Err(OtaError::BadOffset);
        };
        if offset != written {
            return Err(OtaError::BadOffset);
        }
        let end = u32::try_from(data.len())
            .ok()
            .and_then(|len| offset.checked_add(len))
            .ok_or(OtaError::Oversized)?;
        if end > size || end > PARTITION_SLOT_SIZE {
            return Err(OtaError::Oversized);
        }
        if let Err(err) = writer.write_ota_chunk(offset, data) {
            let cmd_id = self.fail(err).ok_or(OtaError::NotDownloading)?;
            return Ok((cmd_id, self.status()));
        }
        self.process_chunk(offset, data)
    }

    /// Handles an OTA `apply` command.
    pub fn apply(&mut self) -> Result<(), OtaError> {
        match self.state {
            OtaState::Ready { size, sha256 } => {
                self.state = OtaState::Rebooting { size, sha256 };
                Ok(())
            }
            _ => Err(OtaError::NotReady),
        }
    }

    /// The size and SHA-256 of the image that waits for the reset.
    pub fn rebooting_image(&self) -> Option<(u32, [u8; 32])> {
        match self.state {
            OtaState::Rebooting { size, sha256 } => Some((size, sha256)),
            _ => None,
        }
    }

    /// Handles an OTA `abort` command.
    pub fn abort(&mut self) {
        self.state = OtaState::Idle;
    }

    /// The current OTA status.
    pub fn status(&self) -> Status {
        let (phase, err) = match self.state {
            OtaState::Idle => (Phase::Idle, None),
            OtaState::Downloading { .. } => (Phase::Downloading, None),
            OtaState::Ready { .. } => (Phase::Ready, None),
            OtaState::Failed { error } => (Phase::Failed, Some(error)),
            OtaState::Rebooting { .. } => (Phase::Rebooting, None),
        };
        Status {
            phase,
            offset: self.next_offset(),
            err,
        }
    }
}

#[cfg(test)]
#[path = "../../host-tests/src/tests/ota.rs"]
mod tests;
