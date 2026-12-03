//! Firmware upload over HTTP Port 80 (`/api/ota/*`). The image goes to the
//! device in small chunks. The device checks the SHA-256, then `apply` copies
//! the image over the running slot and resets the device.

use std::io::{ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use oximite_proto::sha256::{hex_digest, Sha256};

/// Largest chunk body the firmware accepts (`CHUNK_MAX` in `ota_flash.rs`).
pub const CHUNK_SIZE: usize = 1024;
/// Largest image the device accepts (`PARTITION_SLOT_SIZE` in `board.rs`).
pub const MAX_IMAGE_SIZE: usize = 1024 * 1024;
const IO_TIMEOUT: Duration = Duration::from_secs(10);

/// Upload state that the GUI shows.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct OtaProgress {
    pub sent: usize,
    pub total: usize,
    pub finished: bool,
    pub error: Option<String>,
}

pub type SharedProgress = Arc<Mutex<OtaProgress>>;

pub fn sha256_hex(image: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(image);
    hex_digest(&hasher.finalize()).as_str().to_string()
}

/// Sends one request with a binary body. Returns `(status, body)`.
fn request(
    addr: SocketAddr,
    method: &str,
    path: &str,
    body: &[u8],
) -> Result<(u16, String), String> {
    let mut s = TcpStream::connect_timeout(&addr, IO_TIMEOUT).map_err(|e| e.to_string())?;
    let _ = s.set_read_timeout(Some(IO_TIMEOUT));
    let _ = s.set_write_timeout(Some(IO_TIMEOUT));
    let head = format!(
        "{method} {path} HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    s.write_all(head.as_bytes()).map_err(|e| e.to_string())?;
    s.write_all(body).map_err(|e| e.to_string())?;

    let mut raw = Vec::new();
    match s.read_to_end(&mut raw) {
        Ok(_) => {}
        Err(e) if e.kind() == ErrorKind::ConnectionReset && !raw.is_empty() => {}
        Err(e) => return Err(e.to_string()),
    }
    let text = String::from_utf8_lossy(&raw);
    let (head, body) = text
        .split_once("\r\n\r\n")
        .ok_or_else(|| "malformed HTTP response".to_string())?;
    let status = head
        .split_whitespace()
        .nth(1)
        .and_then(|c| c.parse().ok())
        .ok_or_else(|| "malformed HTTP status line".to_string())?;
    Ok((status, body.to_string()))
}

/// Sends one OTA step and checks that the device did not report an error.
fn step(addr: SocketAddr, method: &str, path: &str, body: &[u8]) -> Result<String, String> {
    let (status, reply) = request(addr, method, path, body)?;
    if status != 200 {
        return Err(format!("HTTP {status} on {path}"));
    }
    if reply.contains("\"phase\":\"failed\"") || reply.contains("\"err\":\"") {
        return Err(format!("device refused {path}: {reply}"));
    }
    Ok(reply)
}

/// Uploads `image` and applies it. Blocks until the device accepts `apply`.
/// Updates `progress` after every chunk.
pub fn upload_firmware(
    addr: SocketAddr,
    image: &[u8],
    progress: &SharedProgress,
) -> Result<(), String> {
    if image.is_empty() || image.len() > MAX_IMAGE_SIZE {
        return Err(format!(
            "image size {} is not in 1..={MAX_IMAGE_SIZE}",
            image.len()
        ));
    }
    let set = |f: &dyn Fn(&mut OtaProgress)| {
        if let Ok(mut p) = progress.lock() {
            f(&mut p);
        }
    };
    set(&|p| {
        *p = OtaProgress {
            total: image.len(),
            ..OtaProgress::default()
        }
    });

    let result = (|| {
        let start = format!(
            "/api/ota/start?size={}&sha256={}",
            image.len(),
            sha256_hex(image)
        );
        step(addr, "POST", &start, &[])?;
        let mut offset = 0;
        for chunk in image.chunks(CHUNK_SIZE) {
            step(
                addr,
                "POST",
                &format!("/api/ota/chunk?offset={offset}"),
                chunk,
            )?;
            offset += chunk.len();
            set(&|p| p.sent = offset);
        }
        let status = step(addr, "GET", "/api/ota/status", &[])?;
        if !status.contains("\"phase\":\"ready\"") {
            return Err(format!("image not accepted: {status}"));
        }
        step(addr, "POST", "/api/ota/apply", &[])?;
        Ok(())
    })();

    match &result {
        Ok(()) => set(&|p| p.finished = true),
        Err(e) => {
            let _ = request(addr, "POST", "/api/ota/abort", &[]);
            set(&|p| p.error = Some(e.clone()));
        }
    }
    result
}
