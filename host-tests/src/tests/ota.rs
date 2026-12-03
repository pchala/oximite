//! Unit tests for firmware/src/ota.rs. Included as its child module.
use super::*;
use oximite_proto::sha256::parse_hex;

/// SHA-256 of "hello world".
fn hello_world_sha() -> [u8; 32] {
    parse_hex("b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9").unwrap()
}

fn downloading(offset: u32) -> Status {
    Status {
        phase: Phase::Downloading,
        offset: Some(offset),
        err: None,
    }
}

#[test]
fn image_matches_detects_a_corrupt_readback() {
    let sha = hello_world_sha();
    assert!(image_matches(b"hello world", &sha));
    assert!(!image_matches(b"hello w0rld", &sha));
}

#[test]
fn test_ota_lifecycle_success() {
    let mut ota = OtaManager::new();
    assert_eq!(ota.status().phase, Phase::Idle);
    assert_eq!(
        ota.status(),
        Status {
            phase: Phase::Idle,
            offset: None,
            err: None,
        }
    );

    assert!(ota.start(10, 11, hello_world_sha()).is_ok());
    assert_eq!(ota.status().phase, Phase::Downloading);

    let act1 = ota.process_chunk(0, b"hello ").unwrap();
    assert_eq!(act1, (10, downloading(6)));

    let act2 = ota.process_chunk(6, b"world").unwrap();
    assert_eq!(
        act2,
        (
            10,
            Status {
                phase: Phase::Ready,
                offset: None,
                err: None
            }
        )
    );

    assert!(ota.apply().is_ok());
    assert_eq!(ota.status().phase, Phase::Rebooting);
    assert_eq!(ota.rebooting_image(), Some((11, hello_world_sha())));
    assert_eq!(
        ota.status(),
        Status {
            phase: Phase::Rebooting,
            offset: None,
            err: None,
        }
    );
}

#[test]
fn rejected_chunk_keeps_the_state() {
    let mut ota = OtaManager::new();
    assert_eq!(ota.process_chunk(0, b"x"), Err(OtaError::NotDownloading));
    ota.start(3, 11, hello_world_sha()).unwrap();
    assert_eq!(ota.process_chunk(5, b"x"), Err(OtaError::BadOffset));
    assert_eq!(ota.status(), downloading(0));
}

#[test]
fn fail_stops_a_download_and_reports_the_error() {
    let mut ota = OtaManager::new();
    assert_eq!(ota.fail(OtaError::FlashWrite), None);
    ota.start(4, 10, [0; 32]).unwrap();
    assert_eq!(ota.next_offset(), Some(0));
    assert_eq!(ota.fail(OtaError::FlashWrite), Some(4));
    assert_eq!(ota.next_offset(), None);
    assert_eq!(
        ota.status(),
        Status {
            phase: Phase::Failed,
            offset: None,
            err: Some(OtaError::FlashWrite),
        }
    );
}

#[test]
fn test_ota_sha256_mismatch() {
    let mut ota = OtaManager::new();
    ota.start(20, 5, [0; 32]).unwrap();

    let act = ota.process_chunk(0, b"hello").unwrap();
    assert_eq!(
        act,
        (
            20,
            Status {
                phase: Phase::Failed,
                offset: None,
                err: Some(OtaError::BadSha256),
            }
        )
    );
    assert_eq!(ota.status().phase, Phase::Failed);
}

#[derive(Default)]
struct FakeWriter {
    written: Vec<(u32, Vec<u8>)>,
    fail: bool,
}

impl FlashWriter for FakeWriter {
    fn write_ota_chunk(&mut self, offset: u32, data: &[u8]) -> Result<(), OtaError> {
        if self.fail {
            return Err(OtaError::FlashWrite);
        }
        self.written.push((offset, data.to_vec()));
        Ok(())
    }
}

fn chunk_frame(offset: u32, data: &[u8]) -> Vec<u8> {
    let mut frame = offset.to_le_bytes().to_vec();
    frame.extend_from_slice(data);
    frame
}

#[test]
fn receive_chunk_parses_writes_and_verifies() {
    let mut ota = OtaManager::new();
    let mut writer = FakeWriter::default();

    // Short frame (< 4 bytes) and unstarted download are rejected without writing.
    assert_eq!(
        ota.receive_chunk(&[0, 1, 2], &mut writer),
        Err(OtaError::BadOffset)
    );
    assert_eq!(
        ota.receive_chunk(&chunk_frame(0, b"hello "), &mut writer),
        Err(OtaError::BadOffset)
    );
    assert!(writer.written.is_empty());

    ota.start(7, 11, hello_world_sha()).unwrap();

    // Wrong offset is rejected without touching flash.
    assert_eq!(
        ota.receive_chunk(&chunk_frame(4, b"oops"), &mut writer),
        Err(OtaError::BadOffset)
    );
    assert!(writer.written.is_empty());

    // Valid framed chunks write in order and verify SHA-256.
    assert_eq!(
        ota.receive_chunk(&chunk_frame(0, b"hello "), &mut writer),
        Ok((7, downloading(6)))
    );
    assert_eq!(
        ota.receive_chunk(&chunk_frame(6, b"world"), &mut writer),
        Ok((
            7,
            Status {
                phase: Phase::Ready,
                offset: None,
                err: None,
            }
        ))
    );
    assert_eq!(
        writer.written,
        vec![(0, b"hello ".to_vec()), (6, b"world".to_vec())]
    );
}

#[test]
fn receive_chunk_flash_write_error_transitions_to_failed() {
    let mut ota = OtaManager::new();
    let mut writer = FakeWriter {
        written: Vec::new(),
        fail: true,
    };
    ota.start(9, 11, hello_world_sha()).unwrap();
    let res = ota.receive_chunk(&chunk_frame(0, b"hello "), &mut writer);
    assert_eq!(
        res,
        Ok((
            9,
            Status {
                phase: Phase::Failed,
                offset: None,
                err: Some(OtaError::FlashWrite),
            }
        ))
    );
    assert_eq!(ota.next_offset(), None);
}

#[test]
fn receive_chunk_rejects_oversized_chunk_without_writing() {
    let mut ota = OtaManager::new();
    let mut writer = FakeWriter::default();

    ota.start(12, 11, hello_world_sha()).unwrap();
    assert_eq!(
        ota.receive_chunk(&chunk_frame(0, b"hello "), &mut writer),
        Ok((12, downloading(6)))
    );

    // 6 + 6 = 12 > size (11): rejected without touching flash or changing state.
    assert_eq!(
        ota.receive_chunk(&chunk_frame(6, b"world!"), &mut writer),
        Err(OtaError::Oversized)
    );
    assert_eq!(ota.status(), downloading(6));
    assert_eq!(writer.written, vec![(0, b"hello ".to_vec())]);

    // Same check for direct process_chunk.
    assert_eq!(ota.process_chunk(6, b"world!"), Err(OtaError::Oversized));
    assert_eq!(ota.status(), downloading(6));
}
