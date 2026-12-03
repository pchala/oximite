use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::thread;

use oximite_control::ota::{sha256_hex, upload_firmware, OtaProgress, CHUNK_SIZE};

/// Serves `replies` in order, one per connection. Returns the request lines.
fn mock_device(
    replies: Vec<&'static str>,
) -> (std::net::SocketAddr, thread::JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let join = thread::spawn(move || {
        let mut lines = Vec::new();
        for reply in replies {
            let (mut s, _) = listener.accept().unwrap();
            let mut raw = Vec::new();
            let mut buf = [0u8; 4096];
            loop {
                let n = s.read(&mut buf).unwrap();
                raw.extend_from_slice(&buf[..n]);
                let text = String::from_utf8_lossy(&raw).to_string();
                if let Some((head, body)) = text.split_once("\r\n\r\n") {
                    let want: usize = head
                        .lines()
                        .find_map(|l| l.strip_prefix("Content-Length: "))
                        .and_then(|v| v.parse().ok())
                        .unwrap_or(0);
                    if body.len() >= want {
                        break;
                    }
                }
                assert!(n > 0, "client closed early");
            }
            let text = String::from_utf8_lossy(&raw).to_string();
            lines.push(text.lines().next().unwrap_or("").to_string());
            let body = reply;
            let _ = write!(
                s,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
        lines
    });
    (addr, join)
}

#[test]
fn sha256_of_abc_matches_known_vector() {
    assert_eq!(
        sha256_hex(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
}

#[test]
fn upload_runs_start_chunks_status_apply() {
    let image = vec![7u8; CHUNK_SIZE + 10];
    let (addr, join) = mock_device(vec![
        r#"{"phase":"downloading","offset":0,"err":null}"#,
        r#"{"phase":"downloading","offset":1024,"err":null}"#,
        r#"{"phase":"downloading","offset":1034,"err":null}"#,
        r#"{"phase":"ready","offset":null,"err":null}"#,
        r#"{"phase":"rebooting","offset":null,"err":null}"#,
    ]);
    let progress = Arc::new(Mutex::new(OtaProgress::default()));
    upload_firmware(addr, &image, &progress).unwrap();
    let lines = join.join().unwrap();
    assert!(lines[0].starts_with("POST /api/ota/start?size=1034&sha256="));
    assert!(lines[1].starts_with("POST /api/ota/chunk?offset=0 "));
    assert!(lines[2].starts_with("POST /api/ota/chunk?offset=1024 "));
    assert!(lines[3].starts_with("GET /api/ota/status"));
    assert!(lines[4].starts_with("POST /api/ota/apply"));
    let p = progress.lock().unwrap();
    assert!(p.finished && p.sent == 1034 && p.error.is_none());
}

#[test]
fn device_error_aborts_upload() {
    let (addr, join) = mock_device(vec![
        r#"{"phase":"idle","offset":null,"err":"busy"}"#,
        r#"{"phase":"idle","offset":null,"err":null}"#,
    ]);
    let progress = Arc::new(Mutex::new(OtaProgress::default()));
    assert!(upload_firmware(addr, &[1, 2, 3], &progress).is_err());
    let lines = join.join().unwrap();
    assert!(lines[1].starts_with("POST /api/ota/abort"));
    assert!(progress.lock().unwrap().error.is_some());
}

#[test]
fn empty_image_is_rejected() {
    let addr = "127.0.0.1:1".parse().unwrap();
    let progress = Arc::new(Mutex::new(OtaProgress::default()));
    assert!(upload_firmware(addr, &[], &progress).is_err());
}
