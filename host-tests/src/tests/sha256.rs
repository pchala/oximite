//! Unit tests for firmware/src/sha256.rs. Included as its child module.
use super::*;

#[test]
fn test_sha256_empty() {
    let mut h = Sha256::new();
    h.update(b"");
    let digest = h.finalize();
    assert_eq!(
        hex_digest(&digest).as_str(),
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
}

#[test]
fn parse_hex_round_trip_and_rejects_bad_input() {
    let hex = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9";
    let d = parse_hex(hex).unwrap();
    assert_eq!(hex_digest(&d).as_str(), hex);
    assert_eq!(parse_hex(&hex.to_uppercase()), Some(d));
    assert_eq!(parse_hex("abc"), None);
    assert_eq!(parse_hex(&hex[..62]), None);
    let mut bad = heapless::String::<64>::try_from(&hex[..63]).unwrap();
    bad.push('g').unwrap();
    assert_eq!(parse_hex(&bad), None);
}

#[test]
fn test_sha256_hello_world() {
    let mut h = Sha256::new();
    h.update(b"hello world");
    let digest = h.finalize();
    assert_eq!(
        hex_digest(&digest).as_str(),
        "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
    );
}
