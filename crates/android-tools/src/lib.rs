//! Synchronous, narrowly scoped ADB operations for Android testing.
//!
//! `adb` must be available on PATH. Calls block and should be dispatched to a
//! worker thread when used from an async runtime or a GUI event loop.

use serde::Serialize;
use std::io::{Cursor, Read};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, TryRecvError};
use std::thread;
use std::time::{Duration, Instant};

const MAX_SERIAL: usize = 128;
const MAX_TEXT: usize = 4096;
const MAX_PACKAGE: usize = 255;
const MAX_LIST: usize = 1024 * 1024;
const MAX_STDERR: usize = 64 * 1024;
const MAX_COMMAND_OUTPUT: usize = 64 * 1024;
const MAX_PNG: usize = 32 * 1024 * 1024;
const MAX_DECODED: usize = 128 * 1024 * 1024;
const MAX_DIMENSION: u32 = 16_384;
const COMMAND_TIMEOUT: Duration = Duration::from_secs(15);
const SCREENSHOT_TIMEOUT: Duration = Duration::from_secs(30);

/// A device as reported by `adb devices -l`. States include `device`,
/// `offline`, `unauthorized`, and `no permissions`.
#[derive(Serialize, Clone, Debug)]
pub struct Device {
    pub serial: String,
    pub state: String,
    pub model: Option<String>,
}

/// List ADB devices, including devices that are offline or unauthorized.
pub fn list_devices() -> Result<Vec<Device>, String> {
    let output = run_adb(&["devices", "-l"], COMMAND_TIMEOUT, MAX_LIST)?;
    parse_devices(&output)
}

/// Capture and validate a PNG screenshot from the specified device.
pub fn screenshot(serial: &str) -> Result<Vec<u8>, String> {
    validate_serial(serial)?;
    let output = run_adb(
        &["-s", serial, "exec-out", "screencap", "-p"],
        SCREENSHOT_TIMEOUT,
        MAX_PNG,
    )?;
    validate_png(&output)?;
    Ok(output)
}

/// Tap a coordinate on the specified device.
pub fn tap(serial: &str, x: u32, y: u32) -> Result<(), String> {
    validate_serial(serial)?;
    validate_coordinates(&[x, y])?;
    let (x, y) = (x.to_string(), y.to_string());
    run_adb(&["-s", serial, "shell", "input", "tap", &x, &y], COMMAND_TIMEOUT, MAX_COMMAND_OUTPUT)?;
    Ok(())
}

/// Swipe between coordinates; duration must be between 1 and 60,000 ms.
pub fn swipe(serial: &str, x1: u32, y1: u32, x2: u32, y2: u32, duration_ms: u32) -> Result<(), String> {
    validate_serial(serial)?;
    validate_coordinates(&[x1, y1, x2, y2])?;
    if !(1..=60_000).contains(&duration_ms) {
        return Err("Swipe duration must be between 1 and 60000 ms".into());
    }
    let (x1, y1, x2, y2, duration) = (x1.to_string(), y1.to_string(), x2.to_string(), y2.to_string(), duration_ms.to_string());
    run_adb(
        &["-s", serial, "shell", "input", "swipe", &x1, &y1, &x2, &y2, &duration],
        Duration::from_millis(u64::from(duration_ms)) + COMMAND_TIMEOUT,
        MAX_COMMAND_OUTPUT,
    )?;
    Ok(())
}

/// Type ASCII letters, digits, spaces, `.`, `_`, `-`, and `@` only.
/// Spaces are translated to Android input's `%s` escape. Literal `%` is rejected.
/// Text is passed in the process argument list and must not be treated as secret.
pub fn input_text(serial: &str, text: &str) -> Result<(), String> {
    validate_serial(serial)?;
    let encoded = encode_text(text)?;
    run_adb(&["-s", serial, "shell", "input", "text", &encoded], COMMAND_TIMEOUT, MAX_COMMAND_OUTPUT)?;
    Ok(())
}

/// Send one of BACK, HOME, ENTER, TAB, ESCAPE, DEL, FORWARD_DEL,
/// APP_SWITCH, POWER, VOLUME_UP, VOLUME_DOWN, or DPAD_UP/DOWN/LEFT/RIGHT/CENTER.
/// Names are case-sensitive and do not include the `KEYCODE_` prefix.
pub fn key_event(serial: &str, key: &str) -> Result<(), String> {
    validate_serial(serial)?;
    validate_key(key)?;
    run_adb(&["-s", serial, "shell", "input", "keyevent", key], COMMAND_TIMEOUT, MAX_COMMAND_OUTPUT)?;
    Ok(())
}

/// Launch an installed app's LAUNCHER activity. The package must be a dotted Java-style name.
pub fn launch_app(serial: &str, package: &str) -> Result<(), String> {
    validate_serial(serial)?;
    validate_package(package)?;
    let output = run_adb(
        &["-s", serial, "shell", "monkey", "-p", package, "-c", "android.intent.category.LAUNCHER", "1"],
        COMMAND_TIMEOUT,
        MAX_COMMAND_OUTPUT,
    )?;
    if launch_failed(&output) {
        return Err("App could not be launched; check that it is installed".into());
    }
    Ok(())
}

/// Return the package owning the focused window, or `None` when nothing has focus.
pub fn foreground_package(serial: &str) -> Result<Option<String>, String> {
    validate_serial(serial)?;
    let output = run_adb(&["-s", serial, "shell", "dumpsys", "window"], COMMAND_TIMEOUT, MAX_LIST)?;
    Ok(parse_foreground(&output))
}

fn validate_package(package: &str) -> Result<(), String> {
    let valid = package.len() <= MAX_PACKAGE
        && package.contains('.')
        && package.split('.').all(|segment| {
            segment.as_bytes().first().is_some_and(u8::is_ascii_alphabetic)
                && segment.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        });
    if valid { Ok(()) } else { Err("Invalid package name".into()) }
}

// `monkey` exits successfully even when no launcher activity exists; its output says so.
fn launch_failed(output: &[u8]) -> bool {
    let lower = String::from_utf8_lossy(output).to_ascii_lowercase();
    lower.contains("no activities found") || lower.contains("error")
}

// Parses the `mCurrentFocus=Window{<hash> u0 <package>/<activity>}` lines. There is one per display,
// and extra displays (such as the one scrcpy mirrors into) report `null`, possibly first.
fn parse_foreground(output: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(output);
    text.lines().filter_map(|line| line.trim().strip_prefix("mCurrentFocus=")).find_map(focused_package)
}

fn focused_package(line: &str) -> Option<String> {
    let inner = line.split_once('{')?.1.strip_suffix('}')?;
    let component = inner.split_whitespace().last()?;
    let (package, _activity) = component.split_once('/')?;
    validate_package(package).ok()?;
    Some(package.to_owned())
}

/// Reject serials that could be read as an option or shell syntax, for callers that start their own tools.
pub fn check_serial(serial: &str) -> Result<(), String> {
    validate_serial(serial)
}

fn validate_serial(serial: &str) -> Result<(), String> {
    let bytes = serial.as_bytes();
    if bytes.is_empty() || bytes.len() > MAX_SERIAL || !bytes[0].is_ascii_alphanumeric()
        || !bytes.iter().all(|&b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-' | b':'))
    {
        return Err("Invalid device serial".into());
    }
    Ok(())
}

fn validate_coordinates(coordinates: &[u32]) -> Result<(), String> {
    if coordinates.iter().any(|&value| value > i32::MAX as u32) {
        return Err("Coordinates must fit in a signed 32-bit integer".into());
    }
    Ok(())
}

fn encode_text(text: &str) -> Result<String, String> {
    if text.is_empty() || text.len() > MAX_TEXT || text.starts_with('-')
        || !text.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b' ' | b'.' | b'_' | b'-' | b'@'))
    {
        return Err("Invalid input text".into());
    }
    Ok(text.replace(' ', "%s"))
}

fn validate_key(key: &str) -> Result<(), String> {
    match key {
        "BACK" | "HOME" | "ENTER" | "TAB" | "ESCAPE" | "DEL" | "FORWARD_DEL"
        | "APP_SWITCH" | "POWER" | "VOLUME_UP" | "VOLUME_DOWN" | "DPAD_UP"
        | "DPAD_DOWN" | "DPAD_LEFT" | "DPAD_RIGHT" | "DPAD_CENTER" => Ok(()),
        _ => Err("Unsupported key event".into()),
    }
}

fn parse_devices(output: &[u8]) -> Result<Vec<Device>, String> {
    let text = std::str::from_utf8(output).map_err(|_| "Invalid ADB device listing")?;
    let mut lines = text.lines();
    // Older adb versions may print daemon startup messages on stdout.
    if !lines.by_ref().any(|line| line.trim() == "List of devices attached") {
        return Err("Invalid ADB device listing".into());
    }
    let mut devices = Vec::new();
    for line in lines {
        if line.trim().is_empty() { continue; }
        let mut fields = line.split_whitespace();
        let serial = fields.next().ok_or("Invalid ADB device listing")?;
        validate_serial(serial).map_err(|_| "Invalid serial in ADB device listing")?;
        let first = fields.next().ok_or("Invalid ADB device listing")?;
        let state = if first == "no" {
            if fields.next() != Some("permissions") { return Err("Invalid ADB device listing".into()); }
            "no permissions"
        } else {
            if first.len() > 32 || !first.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
                return Err("Invalid ADB device listing".into());
            }
            first
        };
        let model = fields.find_map(|field| field.strip_prefix("model:").filter(|value| !value.is_empty()).map(str::to_owned));
        devices.push(Device { serial: serial.to_owned(), state: state.to_owned(), model });
    }
    Ok(devices)
}

enum ReadResult {
    Stdout(Result<Vec<u8>, ()>),
    Stderr(Result<Vec<u8>, ()>),
}

// Drain both pipes concurrently. A reader stops as soon as its limit is exceeded,
// and the supervisor kills the process on overflow or timeout. Never join a
// reader: inherited pipe handles in an adb descendant must not stall the call.
fn bounded_read<R: Read>(mut reader: R, limit: usize) -> Result<Vec<u8>, ()> {
    let mut result = Vec::new();
    let mut buf = [0u8; 8192];
    loop {
        let count = match reader.read(&mut buf) {
            Ok(count) => count,
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return Err(()),
        };
        if count == 0 { return Ok(result); }
        if count > limit.saturating_sub(result.len()) { return Err(()); }
        result.extend_from_slice(&buf[..count]);
    }
}

fn terminate(mut child: Child) {
    let _ = child.kill();
    // Reap without blocking the caller even if the OS cannot terminate it.
    thread::spawn(move || { let _ = child.wait(); });
}

fn run_adb(args: &[&str], timeout: Duration, stdout_limit: usize) -> Result<Vec<u8>, String> {
    let mut command = Command::new("adb");
    command.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    run_command(command, timeout, stdout_limit)
}

fn run_command(mut command: Command, timeout: Duration, stdout_limit: usize) -> Result<Vec<u8>, String> {
    let mut child = command.spawn().map_err(|_| "Unable to start adb; ensure it is installed and on PATH")?;
    let stdout = child.stdout.take().expect("stdout configured as piped");
    let stderr = child.stderr.take().expect("stderr configured as piped");
    let (tx, rx) = mpsc::channel();
    let stdout_tx = tx.clone();
    thread::spawn(move || { let _ = stdout_tx.send(ReadResult::Stdout(bounded_read(stdout, stdout_limit))); });
    thread::spawn(move || { let _ = tx.send(ReadResult::Stderr(bounded_read(stderr, MAX_STDERR))); });
    let start = Instant::now();
    let mut status: Option<ExitStatus> = None;
    let mut out = None;
    let mut err = None;
    loop {
        loop {
            match rx.try_recv() {
                Ok(ReadResult::Stdout(Ok(bytes))) => out = Some(bytes),
                Ok(ReadResult::Stderr(Ok(bytes))) => err = Some(bytes),
                Ok(ReadResult::Stdout(Err(()))) | Ok(ReadResult::Stderr(Err(()))) => {
                    terminate(child);
                    return Err("ADB output exceeded its limit or could not be read".into());
                }
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => break,
            }
        }
        if status.is_none() {
            match child.try_wait() {
                Ok(value) => status = value,
                Err(_) => { terminate(child); return Err("Unable to wait for adb".into()); }
            }
        }
        if let (Some(status), Some(_), Some(_)) = (status, &out, &err) {
            if !status.success() { return Err(adb_failure(err.as_deref().unwrap_or_default())); }
            return Ok(out.unwrap_or_default());
        }
        if start.elapsed() >= timeout {
            terminate(child);
            return Err("ADB operation timed out".into());
        }
        thread::sleep(Duration::from_millis(10));
    }
}

// Do not return or log raw adb output, which can contain user input or secrets.
fn adb_failure(stderr: &[u8]) -> String {
    let lower = String::from_utf8_lossy(stderr).to_ascii_lowercase();
    if lower.contains("unauthorized") { "ADB device is unauthorized" }
    else if lower.contains("offline") { "ADB device is offline" }
    else if lower.contains("no permissions") || lower.contains("permission denied") { "ADB device permission denied" }
    else if lower.contains("not found") { "ADB device not found or unavailable" }
    else { "ADB operation failed" }.into()
}

// Verify all chunk boundaries and CRCs, require a terminal IEND, then decode
// the image with a memory bound. Animated PNGs are not screencap output.
fn validate_png(data: &[u8]) -> Result<(), String> {
    fn invalid() -> String { "ADB did not return a valid supported PNG".into() }
    if data.len() > MAX_PNG || !data.starts_with(b"\x89PNG\r\n\x1a\n") { return Err(invalid()); }
    let mut offset = 8usize;
    let mut first = true;
    let mut saw_idat = false;
    let mut saw_iend = false;
    while offset < data.len() {
        let header = data.get(offset..offset.checked_add(8).ok_or_else(invalid)?).ok_or_else(invalid)?;
        let length = u32::from_be_bytes(header[..4].try_into().map_err(|_| invalid())?) as usize;
        let end = offset.checked_add(12).and_then(|n| n.checked_add(length)).ok_or_else(invalid)?;
        let chunk = data.get(offset..end).ok_or_else(invalid)?;
        let kind = &chunk[4..8];
        if first && (kind != b"IHDR" || length != 13) { return Err(invalid()); }
        if !first && kind == b"IHDR" { return Err(invalid()); }
        if kind == b"acTL" || kind == b"fcTL" || kind == b"fdAT" { return Err(invalid()); }
        if kind == b"IDAT" { saw_idat = true; }
        let expected = u32::from_be_bytes(chunk[8 + length..].try_into().map_err(|_| invalid())?);
        if crc32(&chunk[4..8 + length]) != expected { return Err(invalid()); }
        offset = end;
        first = false;
        if kind == b"IEND" {
            if length != 0 || !saw_idat || offset != data.len() { return Err(invalid()); }
            saw_iend = true;
            break;
        }
    }
    if !saw_iend { return Err(invalid()); }
    let mut decoder = png::Decoder::new(Cursor::new(data));
    decoder.set_limits(png::Limits { bytes: MAX_DECODED });
    let mut reader = decoder.read_info().map_err(|_| invalid())?;
    let info = reader.info();
    if info.width == 0 || info.height == 0 || info.width > MAX_DIMENSION || info.height > MAX_DIMENSION {
        return Err(invalid());
    }
    let size = reader.output_buffer_size();
    if size > MAX_DECODED { return Err(invalid()); }
    let mut decoded = vec![0; size];
    reader.next_frame(&mut decoded).map_err(|_| invalid())?;
    reader.finish().map_err(|_| invalid())?;
    Ok(())
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &byte in bytes {
        crc ^= u32::from(byte);
        for _ in 0..8 { crc = (crc >> 1) ^ (0xedb8_8320 & (0u32.wrapping_sub(crc & 1))); }
    }
    !crc
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_listing_includes_states_and_optional_models() {
        let devices = parse_devices(b"* daemon started successfully\nList of devices attached\r\nemulator-5554\tdevice product:sdk model:Pixel_7 transport_id:1\r\nabc123 offline\n192.168.1.2:5555 unauthorized\nusb123 no permissions (user in plugdev group)\n\n").unwrap();
        assert_eq!(devices.len(), 4);
        assert_eq!(devices[0].serial, "emulator-5554");
        assert_eq!(devices[0].model.as_deref(), Some("Pixel_7"));
        assert_eq!(devices[1].state, "offline");
        assert_eq!(devices[2].state, "unauthorized");
        assert_eq!(devices[3].state, "no permissions");
        assert!(devices[3].model.is_none());
        assert!(parse_devices(b"error: daemon failed").is_err());
        assert!(parse_devices(b"List of devices attached\ninvalid;id device\n").is_err());
        assert!(parse_devices(b"List of devices attached\nserial\n").is_err());
    }

    #[test]
    fn serial_whitelist_rejects_shell_syntax_and_options() {
        for valid in ["emulator-5554", "192.168.0.2:5555", "ABC_123", "host.local:1234"] { assert!(validate_serial(valid).is_ok()); }
        for invalid in ["", "-s", "abc;id", "abc$(id)", "abc\n", "é", "[::1]:5555"] { assert!(validate_serial(invalid).is_err()); }
        assert!(validate_serial(&"a".repeat(MAX_SERIAL + 1)).is_err());
    }

    #[test]
    fn text_is_strictly_escaped_and_keys_are_allowlisted() {
        assert_eq!(encode_text("user name@example.com").unwrap(), "user%sname@example.com");
        for invalid in ["", "-option", "%s", "hi;id", "$(id)", "a&b", "x\ny", "x'y", "é", "\\"] { assert!(encode_text(invalid).is_err()); }
        assert!(encode_text(&"a".repeat(MAX_TEXT + 1)).is_err());
        assert!(validate_key("BACK").is_ok());
        assert!(validate_key("DPAD_CENTER").is_ok());
        for invalid in ["back", "KEYCODE_BACK", "BACK;id", "4", ""] { assert!(validate_key(invalid).is_err()); }
        assert!(validate_coordinates(&[0, i32::MAX as u32]).is_ok());
        assert!(validate_coordinates(&[u32::MAX]).is_err());
    }

    #[test]
    fn package_names_must_be_dotted_java_identifiers() {
        for valid in ["com.samsung.android.oneconnect", "com.example.app_1"] { assert!(validate_package(valid).is_ok()); }
        for invalid in ["", "oneconnect", "com..app", "com.1app", "com.app;id", "com.app/.Main", "com.app.", "com.a b"] {
            assert!(validate_package(invalid).is_err(), "{invalid} should be rejected");
        }
    }

    #[test]
    fn foreground_is_read_from_focused_window_line() {
        let dump = b"  mGlobal\n  mCurrentFocus=Window{56f88ea u0 com.samsung.android.oneconnect/com.samsung.android.oneconnect.featureui.account.SCAccountActivity}\n  mFocusedApp=ActivityRecord{1 u0 x}\n";
        assert_eq!(parse_foreground(dump).as_deref(), Some("com.samsung.android.oneconnect"));
        assert_eq!(parse_foreground(b"mCurrentFocus=null\n"), None);
        let two_displays = b"Display: mDisplayId=5\n  mCurrentFocus=null\nDisplay: mDisplayId=0\n  mCurrentFocus=Window{1 u0 com.example.app/.Main}\n";
        assert_eq!(parse_foreground(two_displays).as_deref(), Some("com.example.app"));
        assert_eq!(parse_foreground(b"mCurrentFocus=Window{1 u0 Toast}\n"), None);
        assert_eq!(parse_foreground(b"no focus line"), None);
    }

    #[test]
    fn monkey_reports_missing_launcher_in_successful_output() {
        assert!(!launch_failed(b"Events injected: 1\n"));
        assert!(launch_failed(b"** No activities found to run, monkey aborted.\n"));
        assert!(launch_failed(b"Error: something\n"));
    }

    // Needs a real device with SmartThings:
    // ANDROID_SERIAL=emulator-5554 cargo test -p android-tools -- --ignored
    #[test]
    #[ignore = "requires a connected Android device"]
    fn device_opens_smartthings() {
        let serial = std::env::var("ANDROID_SERIAL").expect("set ANDROID_SERIAL");
        let package = "com.samsung.android.oneconnect";
        key_event(&serial, "HOME").unwrap();
        thread::sleep(Duration::from_secs(2));
        assert_ne!(foreground_package(&serial).unwrap().as_deref(), Some(package));
        launch_app(&serial, package).unwrap();
        let start = Instant::now();
        while foreground_package(&serial).unwrap().as_deref() != Some(package) {
            assert!(start.elapsed() < Duration::from_secs(15), "SmartThings did not reach the foreground");
            thread::sleep(Duration::from_millis(500));
        }
        assert!(launch_app(&serial, "com.example.not.installed").is_err());
    }

    #[test]
    fn bounded_output_and_redacted_errors() {
        assert_eq!(bounded_read(&b"1234"[..], 4).unwrap(), b"1234");
        assert!(bounded_read(&b"12345"[..], 4).is_err());
        assert_eq!(adb_failure(b"error: device offline secret"), "ADB device is offline");
        assert_eq!(adb_failure(b"device unauthorized secret"), "ADB device is unauthorized");
        assert_eq!(adb_failure(b"some secret"), "ADB operation failed");
    }

    // The test executable is its own portable child process; it never invokes
    // a shell or a real adb instance.
    #[test]
    fn subprocess_helper() {
        use std::io::Write;
        match std::env::var("ANDROID_TOOLS_TEST_CHILD").as_deref() {
            Ok("flood") => {
                let mut out = std::io::stdout().lock();
                let mut err = std::io::stderr().lock();
                for _ in 0..128 {
                    out.write_all(&[b'x'; 4096]).unwrap();
                    err.write_all(&[b'y'; 4096]).unwrap();
                }
            }
            Ok("wait") => thread::sleep(Duration::from_secs(5)),
            _ => {}
        }
    }

    fn helper_command(mode: &str) -> Command {
        let mut command = Command::new(std::env::current_exe().unwrap());
        command.args(["--exact", "tests::subprocess_helper", "--nocapture"])
            .env("ANDROID_TOOLS_TEST_CHILD", mode)
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        command
    }

    #[test]
    fn subprocess_output_and_timeout_are_bounded() {
        let flood = run_command(helper_command("flood"), Duration::from_secs(5), 8192);
        assert_eq!(flood.unwrap_err(), "ADB output exceeded its limit or could not be read");
        let start = Instant::now();
        let timeout = run_command(helper_command("wait"), Duration::from_millis(200), 8192);
        assert_eq!(timeout.unwrap_err(), "ADB operation timed out");
        assert!(start.elapsed() < Duration::from_secs(4));
    }

    #[test]
    fn png_is_decoded_and_rejects_corruption_or_trailing_bytes() {
        let mut bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut bytes, 1, 1);
            encoder.set_color(png::ColorType::Rgb);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().unwrap();
            writer.write_image_data(&[1, 2, 3]).unwrap();
        }
        assert!(validate_png(&bytes).is_ok());
        let mut corrupted = bytes.clone();
        corrupted[16] ^= 1;
        assert!(validate_png(&corrupted).is_err());
        let mut trailing = bytes.clone();
        trailing.push(0);
        assert!(validate_png(&trailing).is_err());
        assert!(validate_png(&bytes[..bytes.len() - 1]).is_err());
        assert!(validate_png(b"not a png").is_err());
    }
}