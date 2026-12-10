//! Run log files. Each file is JSONL. The first line holds `{"meta": ...}` with a
//! timestamp, a settings snapshot and a free text comment. The other lines are
//! telemetry samples. Files without the header (older logs) still load.

use std::fs::File;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use oximite_proto::model::{BrewProfile, PublicSettings};
use serde::{Deserialize, Serialize};

use crate::store::TelemetrySample;

pub const LOG_EXT: &str = "jsonl";

/// The profile that produced a run.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct RunInfo {
    pub slot: Option<u8>,
    pub name: String,
    pub profile: Option<BrewProfile>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct LogMeta {
    /// RFC 3339 local time of the first sample.
    pub started_at: String,
    pub comment: String,
    pub endpoint: String,
    /// Device settings when the run started.
    pub settings: Option<PublicSettings>,
    pub run: Option<RunInfo>,
    pub samples: usize,
    pub duration_s: f64,
    pub volume_ml: f64,
}

#[derive(Deserialize)]
struct MetaLine {
    meta: LogMeta,
}

#[derive(Serialize)]
struct MetaLineRef<'a> {
    meta: &'a LogMeta,
}

#[derive(Clone, Debug)]
pub struct LoadedLog {
    pub id: String,
    pub path: PathBuf,
    pub meta: LogMeta,
    /// Time is relative to the first sample.
    pub samples: Vec<TelemetrySample>,
}

pub fn log_id(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Names a log file `year_month_day_hh_mm_ss.jsonl`. Adds `_2`, `_3` on a clash.
pub fn unique_log_path(dir: &Path, now: DateTime<Local>) -> PathBuf {
    let stem = now.format("%Y_%m_%d_%H_%M_%S").to_string();
    let mut path = dir.join(format!("{stem}.{LOG_EXT}"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem}_{n}.{LOG_EXT}"));
        n += 1;
    }
    path
}

/// Log files in `dir`, oldest first. File names start with the date.
pub fn list_log_files(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == LOG_EXT))
        .collect();
    files.sort();
    files
}

pub fn write_log(
    path: &Path,
    meta: &LogMeta,
    samples: &[TelemetrySample],
) -> Result<usize, String> {
    let file = File::create(path).map_err(|e| format!("create {}: {e}", path.display()))?;
    let mut w = BufWriter::new(file);
    serde_json::to_writer(&mut w, &MetaLineRef { meta }).map_err(|e| e.to_string())?;
    w.write_all(b"\n").map_err(|e| e.to_string())?;
    for s in samples {
        serde_json::to_writer(&mut w, s).map_err(|e| e.to_string())?;
        w.write_all(b"\n").map_err(|e| e.to_string())?;
    }
    w.flush().map_err(|e| e.to_string())?;
    Ok(samples.len())
}

fn parse_meta(line: &str) -> Option<LogMeta> {
    serde_json::from_str::<MetaLine>(line).ok().map(|m| m.meta)
}

/// Reads only the header line. Returns default metadata for older files.
pub fn read_meta(path: &Path) -> Result<LogMeta, String> {
    let file = File::open(path).map_err(|e| format!("open {}: {e}", path.display()))?;
    let mut first = String::new();
    BufReader::new(file)
        .read_line(&mut first)
        .map_err(|e| e.to_string())?;
    Ok(parse_meta(&first).unwrap_or_default())
}

pub fn read_log(path: &Path) -> Result<LoadedLog, String> {
    let file = File::open(path).map_err(|e| format!("open {}: {e}", path.display()))?;
    let mut meta = LogMeta::default();
    let mut samples = Vec::new();
    for (i, line) in BufReader::new(file).lines().enumerate() {
        let line = line.map_err(|e| e.to_string())?;
        if line.trim().is_empty() {
            continue;
        }
        if i == 0 {
            if let Some(m) = parse_meta(&line) {
                meta = m;
                continue;
            }
        }
        if let Ok(s) = serde_json::from_str::<TelemetrySample>(&line) {
            samples.push(s);
        }
    }
    let t0 = samples.first().map_or(0.0, |s| s.t_s);
    for s in &mut samples {
        s.t_s -= t0;
    }
    Ok(LoadedLog {
        id: log_id(path),
        path: path.to_path_buf(),
        meta,
        samples,
    })
}

/// Replaces the comment in the header and keeps every other line.
pub fn set_comment(path: &Path, comment: &str) -> Result<(), String> {
    let text =
        std::fs::read_to_string(path).map_err(|e| format!("read {}: {e}", path.display()))?;
    let (first, rest) = text.split_once('\n').unwrap_or((text.as_str(), ""));
    let (mut meta, body) = match parse_meta(first) {
        Some(m) => (m, rest),
        None => (LogMeta::default(), text.as_str()),
    };
    meta.comment = comment.to_string();
    let header = serde_json::to_string(&MetaLineRef { meta: &meta }).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, format!("{header}\n{body}")).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub struct Stat {
    pub mean: f64,
    pub min: f64,
    pub max: f64,
    pub sd: f64,
}

/// Error statistics of `actual - target`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub struct ErrStat {
    pub mean: f64,
    pub rms: f64,
    pub max_abs: f64,
}

fn stat(values: &[f64]) -> Stat {
    if values.is_empty() {
        return Stat::default();
    }
    let n = values.len() as f64;
    let mean = values.iter().sum::<f64>() / n;
    let var = values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / n;
    Stat {
        mean: round3(mean),
        min: round3(values.iter().copied().fold(f64::INFINITY, f64::min)),
        max: round3(values.iter().copied().fold(f64::NEG_INFINITY, f64::max)),
        sd: round3(var.sqrt()),
    }
}

fn err_stat(errors: &[f64]) -> ErrStat {
    if errors.is_empty() {
        return ErrStat::default();
    }
    let n = errors.len() as f64;
    ErrStat {
        mean: round3(errors.iter().sum::<f64>() / n),
        rms: round3((errors.iter().map(|e| e * e).sum::<f64>() / n).sqrt()),
        max_abs: round3(errors.iter().fold(0.0_f64, |m, e| m.max(e.abs()))),
    }
}

/// Numbers that describe how well one run held its targets.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct LogMetrics {
    pub samples: usize,
    pub duration_s: f64,
    pub volume_ml: f64,
    pub boiler_temp_c: Stat,
    /// Boiler mean minus the temperature offset.
    pub group_temp_mean_c: f64,
    pub boiler_start_c: f64,
    pub boiler_end_c: f64,
    /// Start temperature minus the lowest temperature.
    pub boiler_drop_c: f64,
    pub boiler_min_at_s: f64,
    /// Boiler temperature minus its target.
    pub temp_error_c: ErrStat,
    pub pressure_bar: Stat,
    pub pressure_error_bar: ErrStat,
    pub flow_ml_s: Stat,
    pub flow_error_ml_s: ErrStat,
    pub pump_mean_pct: f64,
    pub heater_mean_pct: f64,
    /// Fraction of samples in which the flow limit was active.
    pub flow_limited_frac: f64,
}

pub fn compute_metrics(samples: &[TelemetrySample], temp_offset: f32) -> LogMetrics {
    let (Some(first), Some(last)) = (samples.first(), samples.last()) else {
        return LogMetrics::default();
    };
    let col = |f: fn(&TelemetrySample) -> f32| -> Vec<f64> {
        samples.iter().map(|s| f64::from(f(s))).collect()
    };
    let temps = col(|s| s.frame.t);
    let temp_errs: Vec<f64> = samples
        .iter()
        .filter(|s| s.frame.tt > 0.0)
        .map(|s| f64::from(s.frame.t - s.frame.tt))
        .collect();
    let press_errs: Vec<f64> = samples
        .iter()
        .filter(|s| s.frame.tp > 0.0)
        .map(|s| f64::from(s.frame.p - s.frame.tp))
        .collect();
    let flow_errs: Vec<f64> = samples
        .iter()
        .filter(|s| s.frame.tfl > 0.0)
        .map(|s| f64::from(s.frame.fl - s.frame.tfl))
        .collect();
    let (min_at, min_t) = samples.iter().fold((0.0, f64::INFINITY), |(at, m), s| {
        let t = f64::from(s.frame.t);
        if t < m {
            (s.t_s, t)
        } else {
            (at, m)
        }
    });
    let n = samples.len() as f64;
    let temp = stat(&temps);
    LogMetrics {
        samples: samples.len(),
        duration_s: round3(last.t_s - first.t_s),
        volume_ml: round3(f64::from(last.frame.vol)),
        boiler_temp_c: temp,
        group_temp_mean_c: round3(temp.mean - f64::from(temp_offset)),
        boiler_start_c: round3(f64::from(first.frame.t)),
        boiler_end_c: round3(f64::from(last.frame.t)),
        boiler_drop_c: round3(f64::from(first.frame.t) - min_t),
        boiler_min_at_s: round3(min_at - first.t_s),
        temp_error_c: err_stat(&temp_errs),
        pressure_bar: stat(&col(|s| s.frame.p)),
        pressure_error_bar: err_stat(&press_errs),
        flow_ml_s: stat(&col(|s| s.frame.fl)),
        flow_error_ml_s: err_stat(&flow_errs),
        pump_mean_pct: round3(col(|s| s.frame.pump).iter().sum::<f64>() / n),
        heater_mean_pct: round3(col(|s| s.frame.hp).iter().sum::<f64>() / n),
        flow_limited_frac: round3(samples.iter().filter(|s| s.frame.fc != 0).count() as f64 / n),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use oximite_proto::protocol::TelemetryFrame;

    fn sample(t_s: f64, t: f32, tt: f32) -> TelemetrySample {
        TelemetrySample {
            t_s,
            frame: TelemetryFrame {
                seq: 0,
                ms: 0,
                t,
                tt,
                p: 9.0,
                tp: 8.0,
                fl: 2.0,
                tfl: 0.0,
                vol: 10.0,
                hp: 20.0,
                pump: 60.0,
                sbt: 92.0,
                fc: 0,
                st: 1,
                step: 0,
            },
        }
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(name);
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn header_roundtrip_and_comment_update() {
        let dir = temp_dir("oximite_logs_roundtrip");
        let path = dir.join("a.jsonl");
        let meta = LogMeta {
            comment: "first".into(),
            samples: 2,
            ..Default::default()
        };
        let samples = vec![sample(5.0, 90.0, 92.0), sample(5.5, 91.0, 92.0)];
        write_log(&path, &meta, &samples).unwrap();
        set_comment(&path, "second").unwrap();
        let log = read_log(&path).unwrap();
        assert_eq!(log.meta.comment, "second");
        assert_eq!(log.samples.len(), 2);
        assert_eq!(log.samples[0].t_s, 0.0);
        assert_eq!(read_meta(&path).unwrap().samples, 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn legacy_file_without_header_loads() {
        let dir = temp_dir("oximite_logs_legacy");
        let path = dir.join("old.jsonl");
        let line = serde_json::to_string(&sample(1.0, 90.0, 92.0)).unwrap();
        std::fs::write(&path, format!("{line}\n")).unwrap();
        let log = read_log(&path).unwrap();
        assert_eq!(log.samples.len(), 1);
        assert!(log.meta.comment.is_empty());
        set_comment(&path, "late note").unwrap();
        let log = read_log(&path).unwrap();
        assert_eq!(log.meta.comment, "late note");
        assert_eq!(log.samples.len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn unique_path_avoids_clash() {
        let dir = temp_dir("oximite_logs_unique");
        let now = Local::now();
        let a = unique_log_path(&dir, now);
        std::fs::write(&a, "").unwrap();
        let b = unique_log_path(&dir, now);
        assert_ne!(a, b);
        std::fs::write(&b, "").unwrap();
        let files = list_log_files(&dir);
        assert_eq!(files, vec![a, b]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn metrics_describe_temperature_drop_and_errors() {
        let samples = vec![
            sample(0.0, 92.0, 92.0),
            sample(1.0, 90.0, 92.0),
            sample(2.0, 91.0, 92.0),
        ];
        let m = compute_metrics(&samples, 10.0);
        assert_eq!(m.duration_s, 2.0);
        assert_eq!(m.boiler_drop_c, 2.0);
        assert_eq!(m.boiler_min_at_s, 1.0);
        assert!((m.boiler_temp_c.mean - 91.0).abs() < 1e-9);
        assert!((m.group_temp_mean_c - 81.0).abs() < 1e-9);
        assert!((m.temp_error_c.mean + 1.0).abs() < 1e-9);
        assert_eq!(m.temp_error_c.max_abs, 2.0);
        assert!((m.pressure_error_bar.mean - 1.0).abs() < 1e-9);
        assert_eq!(m.flow_error_ml_s, ErrStat::default());
    }
}
