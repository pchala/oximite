//! HTTP MCP server (JSON-RPC 2.0 over `POST /mcp`, no streaming). It lets a model
//! run profiles with different settings and read the saved logs back.
//!
//! The server binds to loopback only. The firmware still enforces every safety
//! limit, so a bad setting is rejected or clamped by the device.

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::thread;
use std::time::{Duration, Instant};

use oximite_proto::model::{
    BrewProfile, MachineSettings, PidSettings, PublicSettings, DEFAULT_SETTINGS,
};
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::{json, Map, Value};

use crate::client::ClientHandle;
use crate::logs::{
    compute_metrics, list_log_files, log_id, read_log, set_comment, LoadedLog, LogMeta,
};
use crate::store::LogTag;

pub const DEFAULT_MCP_ADDR: &str = "127.0.0.1:8765";
const MAX_BODY: usize = 1 << 20;
const PROTOCOL_VERSION: &str = "2025-03-26";
const POLL: Duration = Duration::from_millis(50);

type ToolResult = Result<Value, String>;

#[derive(Clone)]
struct Ctx {
    client: ClientHandle,
    run_lock: std::sync::Arc<std::sync::Mutex<()>>,
}

/// Starts the server thread and returns the bound address.
pub fn start(client: ClientHandle, addr: &str) -> Result<SocketAddr, String> {
    let listener = TcpListener::bind(addr).map_err(|e| format!("bind {addr}: {e}"))?;
    let local = listener.local_addr().map_err(|e| e.to_string())?;
    let ctx = Ctx {
        client,
        run_lock: Default::default(),
    };
    ctx.log(format!("MCP server listening on http://{local}/mcp"));
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let ctx = ctx.clone();
            thread::spawn(move || {
                let _ = serve_connection(&ctx, stream);
            });
        }
    });
    Ok(local)
}

impl Ctx {
    fn log(&self, text: String) {
        if let Ok(mut st) = self.client.store().lock() {
            st.add_log(LogTag::Net, text, String::new());
        }
    }

    fn log_dir(&self) -> Result<PathBuf, String> {
        self.client
            .store()
            .lock()
            .map_err(|_| "store lock poisoned".to_string())?
            .autosave_dir
            .clone()
            .ok_or_else(|| "log directory is not set".to_string())
    }

    fn with_store<T>(
        &self,
        f: impl FnOnce(&mut crate::store::ControlStore) -> T,
    ) -> Result<T, String> {
        let mut st = self
            .client
            .store()
            .lock()
            .map_err(|_| "store lock poisoned".to_string())?;
        Ok(f(&mut st))
    }

    fn log_path(&self, id: &str) -> Result<PathBuf, String> {
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            return Err(format!("bad log id '{id}'"));
        }
        let path = self.log_dir()?.join(format!("{id}.jsonl"));
        if path.is_file() {
            Ok(path)
        } else {
            Err(format!("no log '{id}'"))
        }
    }

    fn require_connected(&self) -> Result<(), String> {
        if self.client.is_connected() {
            Ok(())
        } else {
            Err("not connected to the machine".into())
        }
    }
}

fn wait_until(timeout: Duration, mut done: impl FnMut() -> bool) -> bool {
    let end = Instant::now() + timeout;
    loop {
        if done() {
            return true;
        }
        if Instant::now() >= end {
            return false;
        }
        thread::sleep(POLL);
    }
}

// ---------------------------------------------------------------- HTTP layer

fn serve_connection(ctx: &Ctx, stream: TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut out = stream;

    let mut request_line = String::new();
    reader.read_line(&mut request_line)?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let path = parts.next().unwrap_or("").to_string();

    let mut content_length = 0usize;
    let mut origin = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 || line.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            match k.trim().to_ascii_lowercase().as_str() {
                "content-length" => content_length = v.trim().parse().unwrap_or(0),
                "origin" => origin = Some(v.trim().to_string()),
                _ => {}
            }
        }
    }

    if let Some(o) = origin {
        if !is_local_origin(&o) {
            return respond(&mut out, 403, "text/plain", "forbidden origin");
        }
    }
    if path.split('?').next() != Some("/mcp") {
        return respond(&mut out, 404, "text/plain", "not found");
    }
    if method != "POST" {
        return respond(&mut out, 405, "text/plain", "use POST /mcp");
    }
    if content_length > MAX_BODY {
        return respond(&mut out, 413, "text/plain", "body too large");
    }
    let mut body = vec![0u8; content_length];
    reader.read_exact(&mut body)?;

    let reply = match serde_json::from_slice::<Value>(&body) {
        Ok(Value::Array(batch)) => {
            let replies: Vec<Value> = batch.iter().filter_map(|r| handle_rpc(ctx, r)).collect();
            (!replies.is_empty()).then_some(Value::Array(replies))
        }
        Ok(req) => handle_rpc(ctx, &req),
        Err(e) => Some(rpc_error(Value::Null, -32700, &format!("parse error: {e}"))),
    };
    match reply {
        Some(v) => respond(&mut out, 200, "application/json", &v.to_string()),
        None => respond(&mut out, 202, "text/plain", ""),
    }
}

fn is_local_origin(origin: &str) -> bool {
    let host = origin.split("://").nth(1).unwrap_or(origin);
    let host = host.split('/').next().unwrap_or("");
    let host = host.rsplit_once(':').map_or(host, |(h, _)| h);
    matches!(host, "localhost" | "127.0.0.1" | "[::1]")
}

fn respond(out: &mut TcpStream, status: u16, ctype: &str, body: &str) -> std::io::Result<()> {
    let reason = match status {
        200 => "OK",
        202 => "Accepted",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        _ => "Error",
    };
    write!(
        out,
        "HTTP/1.1 {status} {reason}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )?;
    out.flush()
}

// ---------------------------------------------------------------- JSON-RPC

fn rpc_error(id: Value, code: i32, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

fn handle_rpc(ctx: &Ctx, req: &Value) -> Option<Value> {
    let id = req.get("id").cloned()?;
    let method = req["method"].as_str().unwrap_or("");
    let result = match method {
        "initialize" => json!({
            "protocolVersion": req["params"]["protocolVersion"]
                .as_str()
                .unwrap_or(PROTOCOL_VERSION),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "oximite-control", "version": env!("CARGO_PKG_VERSION")},
            "instructions": INSTRUCTIONS,
        }),
        "ping" => json!({}),
        "tools/list" => json!({"tools": tool_definitions()}),
        "tools/call" => {
            let name = req["params"]["name"].as_str().unwrap_or("");
            let args = req["params"]["arguments"].clone();
            let args = if args.is_null() { json!({}) } else { args };
            match call_tool(ctx, name, &args) {
                Ok(v) => tool_content(&v, false),
                Err(e) => tool_content(&json!({"error": e}), true),
            }
        }
        _ => return Some(rpc_error(id, -32601, &format!("unknown method {method}"))),
    };
    Some(json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

fn tool_content(value: &Value, is_error: bool) -> Value {
    let text = serde_json::to_string(value).unwrap_or_default();
    json!({"content": [{"type": "text", "text": text}], "isError": is_error})
}

const INSTRUCTIONS: &str = "Controls an espresso machine and reads run logs. Every finished \
brew or pump run is saved as a log with a settings snapshot and a comment. Typical flow: \
set_settings, run (waits for the log), then get_log or compare_logs. Settings changes wait \
until the machine is idle. Units: temperature in C, pressure in bar, flow in ml/s, volume in ml.";

fn tool_definitions() -> Value {
    let settings_patch = json!({
        "machine": {"type": "object", "description": "Partial MachineSettings: brew_temp, steam_temp, steam_time_limit_s, sleep_timeout_min, temp_offset, flow_pulses_per_liter, feed_forward_percents."},
        "temp_pid": {"type": "object", "description": "Partial PID: kp, ki, kd."},
        "pump_pid": {"type": "object", "description": "Partial PID: kp, ki, kd."}
    });
    let profile = json!({
        "type": "object",
        "description": "{name, steps:[{time_s?, volume?, pressure?, flow?}]}. Omit a field or use null for no limit.",
        "properties": {"name": {"type": "string"}, "steps": {"type": "array", "items": {"type": "object"}}},
        "required": ["name", "steps"]
    });
    json!([
        {"name": "get_status", "description": "Connection, machine state, latest telemetry, settings (no Wi-Fi), saved profiles and log count.",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "set_settings", "description": "Change machine settings and PID gains. Pass only the fields to change. Waits until the device reports them (it applies them when idle). Does not touch Wi-Fi.",
         "inputSchema": {"type": "object", "properties": {
            "machine": settings_patch["machine"], "temp_pid": settings_patch["temp_pid"], "pump_pid": settings_patch["pump_pid"],
            "timeout_s": {"type": "number", "description": "Default 20."}}}},
        {"name": "run", "description": "Start a profile (slot or inline) and wait until the run ends and its log is saved. Returns log id, metadata and metrics. Fails if the machine is busy. With wait=false it returns after the start.",
         "inputSchema": {"type": "object", "properties": {
            "slot": {"type": "integer"}, "profile": profile,
            "comment": {"type": "string", "description": "Stored in the log header."},
            "wait": {"type": "boolean", "description": "Default true."},
            "timeout_s": {"type": "number", "description": "Wait limit. Default 25 (codemode scripts time out near 30 s). On timeout the run keeps going: call wait_run."}}}},
        {"name": "wait_run", "description": "Wait for the running run to finish (or return the newest log if idle). Call again on status=timeout.",
         "inputSchema": {"type": "object", "properties": {"timeout_s": {"type": "number", "description": "Default 25."}}}},
        {"name": "stop", "description": "Stop the current operation.", "inputSchema": {"type": "object", "properties": {}}},
        {"name": "save_profile", "description": "Save a profile in a slot.",
         "inputSchema": {"type": "object", "properties": {"slot": {"type": "integer"}, "profile": profile}, "required": ["slot", "profile"]}},
        {"name": "get_profile", "description": "Read a saved profile from the device.",
         "inputSchema": {"type": "object", "properties": {"slot": {"type": "integer"}}, "required": ["slot"]}},
        {"name": "list_logs", "description": "List saved logs, newest first by default. Each row has id, time, comment, run name, duration, volume and settings. Use query to filter by comment or run name.",
         "inputSchema": {"type": "object", "properties": {
            "limit": {"type": "integer", "description": "Default 20."}, "offset": {"type": "integer"},
            "newest_first": {"type": "boolean"}, "query": {"type": "string"},
            "with_metrics": {"type": "boolean"}}}},
        {"name": "get_log", "description": "One log: metadata, settings snapshot and metrics (error stats against targets, drops, stability). Set series=true for samples. Use from_s and to_s to limit metrics and samples to a time window of the run.",
         "inputSchema": {"type": "object", "properties": {
            "id": {"type": "string"}, "series": {"type": "boolean"},
            "max_points": {"type": "integer", "description": "Default 200."},
            "fields": {"type": "array", "items": {"type": "string"}, "description": "Sample fields: t, tt, p, tp, fl, tfl, vol, hp, pump, sbt, fc, st, step. Default all."},
            "from_s": {"type": "number"}, "to_s": {"type": "number"}}, "required": ["id"]}},
        {"name": "compare_logs", "description": "Metrics of several logs side by side, mean and spread of each metric across them, and the settings that differ. Use it to rank settings or to check repeatability.",
         "inputSchema": {"type": "object", "properties": {
            "ids": {"type": "array", "items": {"type": "string"}},
            "from_s": {"type": "number"}, "to_s": {"type": "number"}}, "required": ["ids"]}},
        {"name": "set_log_comment", "description": "Replace the comment of a saved log.",
         "inputSchema": {"type": "object", "properties": {"id": {"type": "string"}, "comment": {"type": "string"}}, "required": ["id", "comment"]}},
        {"name": "set_next_comment", "description": "Comment for the next log that is saved (for runs started on the machine).",
         "inputSchema": {"type": "object", "properties": {"comment": {"type": "string"}}, "required": ["comment"]}}
    ])
}

fn call_tool(ctx: &Ctx, name: &str, args: &Value) -> ToolResult {
    match name {
        "get_status" => get_status(ctx),
        "set_settings" => set_settings(ctx, args),
        "run" => run(ctx, args),
        "wait_run" => {
            let seq = ctx.with_store(|s| s.saved_seq)?;
            let busy = ctx.with_store(|s| s.current_state.is_busy())?;
            let seq0 = if busy { seq } else { seq.saturating_sub(1) };
            finish_run(ctx, seq0, arg_secs(args, 25.0, 1800.0))
        }
        "stop" => {
            ctx.require_connected()?;
            ctx.client.send_simple("stop");
            Ok(json!({"sent": true}))
        }
        "save_profile" => {
            ctx.require_connected()?;
            let slot = arg_u8(args, "slot")?;
            let profile = parse_profile(&args["profile"])?;
            ctx.client.send_save_profile(slot, profile);
            Ok(json!({"sent": true, "note": "stored when the machine is idle"}))
        }
        "get_profile" => get_profile(ctx, args),
        "list_logs" => list_logs(ctx, args),
        "get_log" => get_log(ctx, args),
        "compare_logs" => compare_logs(ctx, args),
        "set_log_comment" => {
            let path = ctx.log_path(arg_str(args, "id")?)?;
            set_comment(&path, arg_str(args, "comment")?)?;
            Ok(json!({"ok": true}))
        }
        "set_next_comment" => {
            let c = arg_str(args, "comment")?.to_string();
            ctx.with_store(|s| s.pending_comment = c)?;
            Ok(json!({"ok": true}))
        }
        _ => Err(format!("unknown tool {name}")),
    }
}

// ---------------------------------------------------------------- argument helpers

fn arg_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args[key]
        .as_str()
        .ok_or_else(|| format!("'{key}' must be a string"))
}

fn arg_u8(args: &Value, key: &str) -> Result<u8, String> {
    args[key]
        .as_u64()
        .and_then(|v| u8::try_from(v).ok())
        .ok_or_else(|| format!("'{key}' must be a small integer"))
}

fn arg_f64(args: &Value, key: &str) -> Option<f64> {
    args[key].as_f64()
}

fn arg_secs(args: &Value, default: f64, max: f64) -> Duration {
    Duration::from_secs_f64(
        arg_f64(args, "timeout_s")
            .unwrap_or(default)
            .clamp(1.0, max),
    )
}

fn parse_profile(v: &Value) -> Result<BrewProfile, String> {
    serde_json::from_value(v.clone()).map_err(|e| format!("bad profile: {e}"))
}

// ---------------------------------------------------------------- status and settings

fn settings_json(s: &PublicSettings) -> Value {
    json!({"machine": s.machine, "temp_pid": s.temp_pid, "pump_pid": s.pump_pid})
}

fn get_status(ctx: &Ctx) -> ToolResult {
    let dir = ctx.log_dir().ok();
    let log_count = dir.as_deref().map_or(0, |d| list_log_files(d).len());
    ctx.with_store(|s| {
        json!({
            "connected": s.connected,
            "endpoint": s.endpoint,
            "state": s.current_state.as_str(),
            "busy": s.current_state.is_busy(),
            "latest": s.latest.as_ref().map(|l| &l.frame),
            "settings": s.settings.as_ref().map(settings_json),
            "profiles": s.profiles.iter().map(|h| json!({"slot": h.slot, "name": h.name.as_str()})).collect::<Vec<_>>(),
            "log_dir": dir.map(|d| d.display().to_string()),
            "log_count": log_count,
            "last_error": s.last_error,
        })
    })
}

fn current_settings(ctx: &Ctx) -> Result<PublicSettings, String> {
    ctx.with_store(|s| s.settings.clone())?
        .ok_or_else(|| "settings not loaded yet".to_string())
}

/// Applies `patch` over `current`. Unknown keys are an error.
fn merge_patch<T: Serialize + DeserializeOwned>(
    current: &T,
    patch: &Value,
    what: &str,
) -> Result<T, String> {
    let mut base = serde_json::to_value(current).map_err(|e| e.to_string())?;
    let Some(patch) = patch.as_object() else {
        return Err(format!("'{what}' must be an object"));
    };
    let obj = base.as_object_mut().ok_or("internal: not an object")?;
    for (k, v) in patch {
        if !obj.contains_key(k) {
            return Err(format!("unknown {what} field '{k}'"));
        }
        if !v.is_number() {
            return Err(format!("{what}.{k} must be a number"));
        }
        obj.insert(k.clone(), v.clone());
    }
    serde_json::from_value(base).map_err(|e| format!("bad {what}: {e}"))
}

fn approx_eq(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            (x.as_f64().unwrap_or(f64::NAN) - y.as_f64().unwrap_or(f64::NAN)).abs() < 1e-4
        }
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len()
                && x.iter()
                    .all(|(k, v)| y.get(k).is_some_and(|w| approx_eq(v, w)))
        }
        _ => a == b,
    }
}

fn set_settings(ctx: &Ctx, args: &Value) -> ToolResult {
    ctx.require_connected()?;
    let cur = current_settings(ctx)?;
    let machine: MachineSettings = match args.get("machine") {
        Some(p) => merge_patch(&cur.machine, p, "machine")?,
        None => cur.machine,
    };
    let temp_pid: PidSettings = match args.get("temp_pid") {
        Some(p) => merge_patch(&cur.temp_pid, p, "temp_pid")?,
        None => cur.temp_pid,
    };
    let pump_pid: PidSettings = match args.get("pump_pid") {
        Some(p) => merge_patch(&cur.pump_pid, p, "pump_pid")?,
        None => cur.pump_pid,
    };
    let machine_changed = machine != cur.machine;
    let pids_changed = temp_pid != cur.temp_pid || pump_pid != cur.pump_pid;
    if machine_changed {
        ctx.client.send_save_machine(machine);
    }
    if pids_changed {
        ctx.client.send_save_pids(temp_pid, pump_pid);
    }
    let expected = json!({"machine": machine, "temp_pid": temp_pid, "pump_pid": pump_pid});
    let timeout = arg_secs(args, 20.0, 300.0);
    let mut last_poll = Instant::now();
    let applied = wait_until(timeout, || {
        if last_poll.elapsed() > Duration::from_secs(2) {
            ctx.client.request_settings();
            last_poll = Instant::now();
        }
        ctx.with_store(|s| s.settings.as_ref().map(settings_json))
            .ok()
            .flatten()
            .is_some_and(|now| approx_eq(&now, &expected))
    });
    let now = ctx.with_store(|s| s.settings.as_ref().map(settings_json))?;
    Ok(json!({
        "applied": applied,
        "changed": machine_changed || pids_changed,
        "settings": now,
        "note": if applied { Value::Null } else { json!("device did not report the new values in time. It applies them only when idle, and may clamp them.") },
    }))
}

fn get_profile(ctx: &Ctx, args: &Value) -> ToolResult {
    ctx.require_connected()?;
    let slot = arg_u8(args, "slot")?;
    ctx.with_store(|s| s.loaded_profile = None)?;
    ctx.client.request_profile(slot);
    let found = wait_until(Duration::from_secs(5), || {
        ctx.with_store(|s| s.loaded_profile.as_ref().is_some_and(|(sl, _)| *sl == slot))
            .unwrap_or(false)
    });
    if !found {
        return Err(format!("no profile in slot {slot}"));
    }
    let (_, p) = ctx
        .with_store(|s| s.loaded_profile.clone())?
        .ok_or("profile vanished")?;
    serde_json::to_value(p).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- run

fn run(ctx: &Ctx, args: &Value) -> ToolResult {
    let _guard = ctx
        .run_lock
        .try_lock()
        .map_err(|_| "another run is in progress".to_string())?;
    ctx.require_connected()?;
    ctx.log_dir()?;
    let (state, busy) = ctx.with_store(|s| (s.current_state, s.current_state.is_busy()))?;
    if busy {
        return Err(format!("machine is busy ({})", state.as_str()));
    }
    let comment = args["comment"].as_str().unwrap_or("").to_string();
    let seq0 = ctx.with_store(|s| {
        s.pending_comment = comment;
        s.saved_seq
    })?;
    match (args.get("slot"), args.get("profile")) {
        (Some(_), None) => ctx.client.send_run_slot(arg_u8(args, "slot")?),
        (None, Some(p)) => ctx.client.send_run_profile(&parse_profile(p)?),
        _ => {
            ctx.with_store(|s| s.pending_comment.clear())?;
            return Err("give either 'slot' or 'profile'".into());
        }
    }
    let started = wait_until(Duration::from_secs(10), || {
        ctx.with_store(|s| s.current_state.is_busy() || s.saved_seq > seq0)
            .unwrap_or(true)
    });
    if !started {
        ctx.with_store(|s| {
            s.pending_comment.clear();
            s.pending_run = None;
        })?;
        return Err("run did not start (the device did not enter a running state)".into());
    }
    if args["wait"].as_bool() == Some(false) {
        return Ok(json!({"started": true}));
    }
    let timeout = arg_secs(args, 25.0, 1800.0);
    finish_run(ctx, seq0, timeout)
}

/// Waits for a log newer than `seq0`, then returns it with metrics.
fn finish_run(ctx: &Ctx, seq0: u64, timeout: Duration) -> ToolResult {
    let finished = wait_until(timeout, || {
        ctx.with_store(|s| s.saved_seq > seq0).unwrap_or(true)
    });
    if !finished {
        let state = ctx.with_store(|s| s.current_state.as_str())?;
        return Ok(json!({"status": "timeout", "state": state,
            "note": "run is still going. Call wait_run, or stop."}));
    }
    let path = ctx
        .with_store(|s| s.last_saved.clone())?
        .ok_or("run ended but no log was saved")?;
    let log = read_log(&path)?;
    let mut out = log_summary(&log, None, None, true);
    out["status"] = json!("finished");
    Ok(out)
}

// ---------------------------------------------------------------- logs

fn window(args: &Value) -> (Option<f64>, Option<f64>) {
    (arg_f64(args, "from_s"), arg_f64(args, "to_s"))
}

fn offset_of(meta: &LogMeta) -> f32 {
    meta.settings
        .as_ref()
        .map_or(DEFAULT_SETTINGS.machine.temp_offset, |s| {
            s.machine.temp_offset
        })
}

fn log_summary(log: &LoadedLog, from: Option<f64>, to: Option<f64>, metrics: bool) -> Value {
    let m = &log.meta;
    let mut v = json!({
        "id": log.id,
        "started_at": m.started_at,
        "comment": m.comment,
        "run": m.run.as_ref().map(|r| json!({"slot": r.slot, "name": r.name, "profile": r.profile})),
        "duration_s": m.duration_s,
        "volume_ml": m.volume_ml,
        "samples": log.samples.len(),
        "settings": m.settings.as_ref().map(settings_json),
    });
    if metrics {
        let part: Vec<_> = log
            .samples
            .iter()
            .filter(|s| from.is_none_or(|f| s.t_s >= f) && to.is_none_or(|t| s.t_s <= t))
            .cloned()
            .collect();
        v["metrics"] =
            serde_json::to_value(compute_metrics(&part, offset_of(m))).unwrap_or_default();
    }
    v
}

fn list_logs(ctx: &Ctx, args: &Value) -> ToolResult {
    let dir = ctx.log_dir()?;
    let mut files = list_log_files(&dir);
    if args["newest_first"].as_bool() != Some(false) {
        files.reverse();
    }
    let query = args["query"].as_str().unwrap_or("").to_lowercase();
    let limit = args["limit"].as_u64().unwrap_or(20) as usize;
    let offset = args["offset"].as_u64().unwrap_or(0) as usize;
    let with_metrics = args["with_metrics"].as_bool() == Some(true);
    let total = files.len();
    let mut rows = Vec::new();
    let mut skipped = 0;
    for path in files {
        if rows.len() >= limit {
            break;
        }
        let Ok(log) = read_log(&path) else { continue };
        let hay = format!(
            "{} {}",
            log.meta.comment,
            log.meta.run.as_ref().map_or("", |r| r.name.as_str())
        )
        .to_lowercase();
        if !query.is_empty() && !hay.contains(&query) {
            continue;
        }
        if skipped < offset {
            skipped += 1;
            continue;
        }
        let mut row = log_summary(&log, None, None, with_metrics);
        if log.meta.started_at.is_empty() {
            row["started_at"] = json!(log_id(&path));
        }
        rows.push(row);
    }
    Ok(json!({"total_files": total, "logs": rows}))
}

fn get_log(ctx: &Ctx, args: &Value) -> ToolResult {
    let log = read_log(&ctx.log_path(arg_str(args, "id")?)?)?;
    let (from, to) = window(args);
    let mut out = log_summary(&log, from, to, true);
    if args["series"].as_bool() != Some(true) {
        return Ok(out);
    }
    let max_points = args["max_points"].as_u64().unwrap_or(200).clamp(2, 5000) as usize;
    let wanted: Option<Vec<String>> = args["fields"].as_array().map(|a| {
        a.iter()
            .filter_map(|v| v.as_str().map(String::from))
            .collect()
    });
    let rows_in: Vec<_> = log
        .samples
        .iter()
        .filter(|s| from.is_none_or(|f| s.t_s >= f) && to.is_none_or(|t| s.t_s <= t))
        .collect();
    let step = rows_in.len().div_ceil(max_points).max(1);
    let mut columns: Vec<String> = vec!["t_s".into()];
    let mut rows = Vec::new();
    for (i, s) in rows_in.iter().enumerate().filter(|(i, _)| i % step == 0) {
        let frame = serde_json::to_value(s.frame).map_err(|e| e.to_string())?;
        let Some(obj) = frame.as_object() else {
            continue;
        };
        if i == 0 {
            for k in obj.keys() {
                let skip = matches!(k.as_str(), "seq" | "ms")
                    || wanted.as_ref().is_some_and(|w| !w.contains(k));
                if !skip {
                    columns.push(k.clone());
                }
            }
        }
        let mut row = vec![json!((s.t_s * 1000.0).round() / 1000.0)];
        row.extend(
            columns[1..]
                .iter()
                .map(|k| obj.get(k).cloned().unwrap_or(Value::Null)),
        );
        rows.push(Value::Array(row));
    }
    out["series"] = json!({"columns": columns, "rows": rows, "step": step});
    Ok(out)
}

fn flatten(prefix: &str, v: &Value, out: &mut BTreeMap<String, Value>) {
    match v {
        Value::Object(m) => {
            for (k, x) in m {
                let key = if prefix.is_empty() {
                    k.clone()
                } else {
                    format!("{prefix}.{k}")
                };
                flatten(&key, x, out);
            }
        }
        other => {
            out.insert(prefix.to_string(), other.clone());
        }
    }
}

fn compare_logs(ctx: &Ctx, args: &Value) -> ToolResult {
    let ids: Vec<&str> = args["ids"]
        .as_array()
        .ok_or("'ids' must be an array")?
        .iter()
        .filter_map(Value::as_str)
        .collect();
    if ids.len() < 2 {
        return Err("give at least two ids".into());
    }
    let (from, to) = window(args);
    let mut rows = Vec::new();
    let mut metric_cols: BTreeMap<String, Vec<f64>> = BTreeMap::new();
    let mut setting_cols: BTreeMap<String, Vec<Value>> = BTreeMap::new();
    for id in &ids {
        let log = read_log(&ctx.log_path(id)?)?;
        let sum = log_summary(&log, from, to, true);
        let mut flat = BTreeMap::new();
        flatten("", &sum["metrics"], &mut flat);
        for (k, v) in flat {
            if let Some(x) = v.as_f64() {
                metric_cols.entry(k).or_default().push(x);
            }
        }
        let mut flat = BTreeMap::new();
        flatten("", &sum["settings"], &mut flat);
        for (k, v) in flat {
            setting_cols.entry(k).or_default().push(v);
        }
        rows.push(json!({
            "id": sum["id"], "comment": sum["comment"], "run": sum["run"],
            "settings": sum["settings"], "metrics": sum["metrics"],
        }));
    }
    let n = ids.len() as f64;
    let mut summary = Map::new();
    for (k, vals) in &metric_cols {
        let mean = vals.iter().sum::<f64>() / n;
        let sd = (vals.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / n).sqrt();
        let r = |x: f64| (x * 1000.0).round() / 1000.0;
        summary.insert(
            k.clone(),
            json!({"mean": r(mean), "sd": r(sd),
                "min": r(vals.iter().copied().fold(f64::INFINITY, f64::min)),
                "max": r(vals.iter().copied().fold(f64::NEG_INFINITY, f64::max))}),
        );
    }
    let differing: Map<String, Value> = setting_cols
        .into_iter()
        .filter(|(_, v)| v.iter().any(|x| !approx_eq(x, &v[0])))
        .map(|(k, v)| (k, Value::Array(v)))
        .collect();
    Ok(json!({"logs": rows, "metric_summary": summary, "settings_that_differ": differing}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_origin_check() {
        assert!(is_local_origin("http://localhost:3000"));
        assert!(is_local_origin("http://127.0.0.1"));
        assert!(!is_local_origin("https://evil.example"));
    }

    #[test]
    fn merge_patch_rejects_unknown_and_non_numeric() {
        let cur = DEFAULT_SETTINGS.temp_pid;
        let ok: PidSettings = merge_patch(&cur, &json!({"kp": 3.5}), "temp_pid").unwrap();
        assert_eq!(ok.kp, 3.5);
        assert_eq!(ok.ki, cur.ki);
        assert!(merge_patch::<PidSettings>(&cur, &json!({"kx": 1}), "temp_pid").is_err());
        assert!(merge_patch::<PidSettings>(&cur, &json!({"kp": "a"}), "temp_pid").is_err());
    }

    #[test]
    fn bad_log_id_is_rejected() {
        let (client, _t) = crate::client::start_client_service(std::sync::Arc::new(
            std::sync::Mutex::new(crate::store::ControlStore::new("127.0.0.1:1")),
        ));
        let ctx = Ctx {
            client,
            run_lock: Default::default(),
        };
        assert!(ctx.log_path("../secret").is_err());
    }
}
