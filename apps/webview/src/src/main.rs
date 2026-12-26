#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use android_tools::Device;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use wait_timeout::ChildExt;

const AI_REQUEST_TIMEOUT: Duration = Duration::from_secs(180);
const MAX_CLAUDE_OUTPUT: usize = 1024 * 1024;
const MAX_REASON_LENGTH: usize = 4_096;
const MAX_HISTORY_ITEMS: usize = 16;
static SCREENSHOT_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AnalyzeScreenInput {
    model: String,
    goal: String,
    screenshot: String,
    step: u32,
    history: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenDecision {
    completed: bool,
    reason: String,
    action: Option<DeviceAction>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum DeviceAction {
    Tap {
        x: u32,
        y: u32,
    },
    Swipe {
        x1: u32,
        y1: u32,
        x2: u32,
        y2: u32,
        #[serde(rename = "durationMs")]
        duration_ms: u32,
    },
    InputText {
        text: String,
    },
    KeyEvent {
        key: String,
    },
}

#[derive(Deserialize)]
struct ClaudeResult {
    #[serde(default)]
    is_error: bool,
    result: Option<String>,
    structured_output: Option<ScreenDecision>,
}

#[tauri::command]
async fn list_devices() -> Result<Vec<Device>, String> {
    tauri::async_runtime::spawn_blocking(android_tools::list_devices)
        .await
        .map_err(|_| "Device listing worker failed".to_owned())?
}

#[tauri::command]
async fn capture_screen(serial: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let png = android_tools::screenshot(&serial)?;
        Ok(png_data_uri(&png))
    })
    .await
    .map_err(|_| "Screenshot worker failed".to_owned())?
}

#[tauri::command]
async fn tap_device(serial: String, x: u32, y: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::tap(&serial, x, y))
        .await
        .map_err(|_| "Tap worker failed".to_owned())?
}

#[tauri::command]
async fn swipe_device(
    serial: String,
    x1: u32,
    y1: u32,
    x2: u32,
    y2: u32,
    duration_ms: u32,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        android_tools::swipe(&serial, x1, y1, x2, y2, duration_ms)
    })
    .await
    .map_err(|_| "Swipe worker failed".to_owned())?
}

#[tauri::command]
async fn input_device_text(serial: String, text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::input_text(&serial, &text))
        .await
        .map_err(|_| "Text input worker failed".to_owned())?
}

#[tauri::command]
async fn send_device_key(serial: String, key: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::key_event(&serial, &key))
        .await
        .map_err(|_| "Key event worker failed".to_owned())?
}

#[tauri::command]
async fn analyze_screen(input: AnalyzeScreenInput) -> Result<ScreenDecision, String> {
    tauri::async_runtime::spawn_blocking(move || analyze_screen_blocking(input))
        .await
        .map_err(|_| "AI analysis worker failed".to_owned())?
}

fn analyze_screen_blocking(input: AnalyzeScreenInput) -> Result<ScreenDecision, String> {
    if input.model.trim().is_empty() {
        return Err("Claude model is required".into());
    }

    let system = "You operate an Android device by inspecting screenshots. Return JSON only with this schema: {\"completed\":boolean,\"reason\":\"short explanation\",\"action\":null|{\"type\":\"tap\",\"x\":number,\"y\":number}|{\"type\":\"swipe\",\"x1\":number,\"y1\":number,\"x2\":number,\"y2\":number,\"durationMs\":number}|{\"type\":\"input_text\",\"text\":\"text\"}|{\"type\":\"key_event\",\"key\":\"HOME|BACK|ENTER|TAB|ESCAPE|DEL|FORWARD_DEL|APP_SWITCH\"}}. Coordinates are pixels in the supplied screenshot, origin at top left. Prefer exactly one safe, relevant action when the goal is not complete. If the screen is changing, shows a temporary dialog, or needs to settle, set action=null and explain why the next screenshot is needed. Use completed=true only when the screenshot confirms the goal. Never claim success from an assumption.";
    let history = input
        .history
        .iter()
        .rev()
        .take(MAX_HISTORY_ITEMS)
        .rev()
        .cloned()
        .collect::<Vec<_>>()
        .join("\n");
    let screenshot_dir = std::env::temp_dir().join("orbit-conversation");
    std::fs::create_dir_all(&screenshot_dir)
        .map_err(|_| "Unable to create temporary screenshot directory".to_owned())?;
    let screenshot_path = screenshot_dir.join(format!(
        "{}-{}-{}.png",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| "Unable to create screenshot name".to_owned())?
            .as_millis(),
        SCREENSHOT_COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let png = decode_screenshot(&input.screenshot)?;
    std::fs::write(&screenshot_path, png)
        .map_err(|_| "Unable to write temporary screenshot".to_owned())?;
    let prompt = format!(
        "Use the Read tool to inspect this screenshot file exactly once: {}\nGoal: {}\nStep: {}\nPrevious actions:\n{}",
        screenshot_path.display(),
        input.goal,
        input.step,
        if history.is_empty() {
            "(none)"
        } else {
            &history
        }
    );
    let result = (|| {
        let mut command = Command::new("claude");
        command
            .arg("-p")
            .arg("--safe-mode")
            .arg("--no-session-persistence")
            .arg("--model")
            .arg(input.model.trim())
            .arg("--output-format")
            .arg("json")
            .arg("--json-schema")
            .arg(decision_schema())
            .arg("--system-prompt")
            .arg(system)
            .arg("--tools")
            .arg("Read")
            .arg("--permission-prompts")
            .arg("none")
            .arg(prompt)
            .current_dir(&screenshot_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = command
            .spawn()
            .map_err(|_| "Unable to run Claude CLI; ensure it is installed on PATH".to_owned())?;
        let status = match child
            .wait_timeout(AI_REQUEST_TIMEOUT)
            .map_err(|_| "Unable to wait for Claude CLI".to_owned())?
        {
            Some(status) => status,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("Claude CLI analysis timed out".into());
            }
        };
        let output = child
            .wait_with_output()
            .map_err(|_| "Unable to read Claude CLI output".to_owned())?;
        if output.stdout.len() > MAX_CLAUDE_OUTPUT {
            return Err("Claude CLI output exceeded the size limit".into());
        }
        if !status.success() {
            return Err("Claude CLI analysis failed".into());
        }
        parse_claude_output(&output.stdout).and_then(validate_decision)
    })();
    let _ = std::fs::remove_file(&screenshot_path);
    result
}

fn decode_screenshot(data_uri: &str) -> Result<Vec<u8>, String> {
    let encoded = data_uri
        .strip_prefix("data:image/png;base64,")
        .ok_or_else(|| "AI analysis requires a valid PNG screenshot".to_owned())?;
    let png = STANDARD
        .decode(encoded)
        .map_err(|_| "AI analysis requires a valid PNG screenshot".to_owned())?;
    if png.len() > 32 * 1024 * 1024 || !png.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("AI analysis requires a valid PNG screenshot".into());
    }
    Ok(png)
}

fn decision_schema() -> &'static str {
    r#"{"type":"object","additionalProperties":false,"required":["completed","reason","action"],"properties":{"completed":{"type":"boolean"},"reason":{"type":"string","minLength":1},"action":{"anyOf":[{"type":"null"},{"type":"object","additionalProperties":false,"required":["type","x","y"],"properties":{"type":{"const":"tap"},"x":{"type":"integer","minimum":0},"y":{"type":"integer","minimum":0}}},{"type":"object","additionalProperties":false,"required":["type","x1","y1","x2","y2","durationMs"],"properties":{"type":{"const":"swipe"},"x1":{"type":"integer","minimum":0},"y1":{"type":"integer","minimum":0},"x2":{"type":"integer","minimum":0},"y2":{"type":"integer","minimum":0},"durationMs":{"type":"integer","minimum":1,"maximum":60000}}},{"type":"object","additionalProperties":false,"required":["type","text"],"properties":{"type":{"const":"input_text"},"text":{"type":"string","minLength":1}}},{"type":"object","additionalProperties":false,"required":["type","key"],"properties":{"type":{"const":"key_event"},"key":{"enum":["HOME","BACK","ENTER","TAB","ESCAPE","DEL","FORWARD_DEL","APP_SWITCH"]}}}]}}}"#
}

fn parse_claude_output(output: &[u8]) -> Result<ScreenDecision, String> {
    let result: ClaudeResult = serde_json::from_slice(output)
        .map_err(|_| "Claude CLI returned invalid JSON".to_owned())?;
    if result.is_error {
        return Err(result
            .result
            .filter(|message| !message.trim().is_empty())
            .unwrap_or_else(|| "Claude CLI analysis failed".to_owned()));
    }
    result
        .structured_output
        .ok_or_else(|| "Claude CLI returned no structured decision".to_owned())
}

fn validate_decision(mut decision: ScreenDecision) -> Result<ScreenDecision, String> {
    decision.reason = decision.reason.trim().to_owned();
    if decision.reason.is_empty() {
        return Err("AI decision did not include a reason".into());
    }
    if decision.reason.len() > MAX_REASON_LENGTH {
        decision.reason.truncate(MAX_REASON_LENGTH);
    }
    if decision.completed {
        if decision.action.is_some() {
            return Err("AI completed decision cannot include an action".into());
        }
        return Ok(decision);
    }
    Ok(decision)
}

fn png_data_uri(png: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(png))
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            list_devices,
            capture_screen,
            tap_device,
            swipe_device,
            input_device_text,
            send_device_key,
            analyze_screen
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Tauri application");
}

#[cfg(test)]
mod tests {
    use super::{
        parse_claude_output, png_data_uri, validate_decision, DeviceAction, ScreenDecision,
    };

    #[test]
    fn screenshot_data_uri_uses_standard_base64() {
        assert_eq!(
            png_data_uri(&[0x89, b'P', b'N', b'G']),
            "data:image/png;base64,iVBORw=="
        );
    }

    #[test]
    fn parses_claude_structured_output() {
        let decision = parse_claude_output(
            br#"{"is_error":false,"structured_output":{"completed":false,"reason":"Tap SmartThings","action":{"type":"tap","x":120,"y":340}}}"#,
        )
        .unwrap();
        assert!(matches!(
            decision.action,
            Some(DeviceAction::Tap { x: 120, y: 340 })
        ));
    }

    #[test]
    fn completed_decision_must_not_include_action() {
        let decision = ScreenDecision {
            completed: true,
            reason: "Done".into(),
            action: Some(DeviceAction::KeyEvent { key: "HOME".into() }),
        };
        assert!(validate_decision(decision).is_err());
    }

    #[test]
    fn incomplete_decision_can_request_another_screenshot() {
        let decision = ScreenDecision {
            completed: false,
            reason: "The launcher is still opening; inspect the next frame".into(),
            action: None,
        };
        assert!(validate_decision(decision).unwrap().action.is_none());
    }
}
