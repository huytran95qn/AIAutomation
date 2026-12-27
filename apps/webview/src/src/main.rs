#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod embed;
mod rules;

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
const MAX_PLAN_ATTEMPTS: u8 = 2;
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlanGoalInput {
    model: String,
    prompt: String,
    devices: Vec<String>,
    rule_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DraftRuleInput {
    model: String,
    prompt: String,
    devices: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPlan {
    title: String,
    summary: String,
    facts: Vec<PlanFact>,
    tasks: Vec<PlannedTask>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanFact {
    key: String,
    value: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedTask {
    id: String,
    title: String,
    instruction: String,
    devices: Vec<String>,
    depends_on: Vec<String>,
    rule_step: String,
    /// Set from the rule, not by the planner.
    #[serde(default)]
    cleanup: bool,
    expected_result: Option<String>,
    expected_text: Option<String>,
    capture_as: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenDecision {
    completed: bool,
    /// The goal is checkable on this screen and clearly not met.
    #[serde(default)]
    failed: bool,
    reason: String,
    action: Option<DeviceAction>,
    observed_facts: std::collections::HashMap<String, String>,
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

#[cfg(test)]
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
async fn launch_app(serial: String, package: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::launch_app(&serial, &package))
        .await
        .map_err(|_| "App launch worker failed".to_owned())?
}

#[tauri::command]
async fn foreground_package(serial: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || android_tools::foreground_package(&serial))
        .await
        .map_err(|_| "Foreground check worker failed".to_owned())?
}

// Synchronous on purpose: start, resize and stop then run in the order the page sent them.
#[tauri::command]
fn start_mirror(
    window: tauri::WebviewWindow,
    mirror: tauri::State<'_, embed::Mirror>,
    serial: String,
    id: u64,
    bounds: embed::Bounds,
    events: embed::Events,
) -> Result<(), String> {
    #[cfg(windows)]
    let parent = window.hwnd().map_err(|_| "Unable to access the app window")?.0 as isize;
    #[cfg(not(windows))]
    let parent = { let _ = window; 0 };
    mirror.start(parent, serial, id, bounds, events)
}

#[tauri::command]
fn resize_mirror(mirror: tauri::State<'_, embed::Mirror>, id: u64, bounds: embed::Bounds) {
    mirror.resize(id, bounds);
}

#[tauri::command]
fn stop_mirror(mirror: tauri::State<'_, embed::Mirror>, id: u64) {
    mirror.stop(id);
}

#[tauri::command]
async fn analyze_screen(input: AnalyzeScreenInput) -> Result<ScreenDecision, String> {
    tauri::async_runtime::spawn_blocking(move || analyze_screen_blocking(input))
        .await
        .map_err(|_| "AI analysis worker failed".to_owned())?
}

#[tauri::command]
async fn find_test_rule(prompt: String) -> Result<Option<rules::TestRule>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        rules::find(rules::load_rules(&rules::rules_dir()?)?, &prompt)
    })
    .await
    .map_err(|_| "Test rule lookup failed".to_owned())?
}

#[tauri::command]
async fn draft_test_rule(input: DraftRuleInput) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || draft_rule_blocking(input))
        .await
        .map_err(|_| "Rule drafting worker failed".to_owned())?
}

#[tauri::command]
async fn save_test_rule(markdown: String) -> Result<rules::TestRule, String> {
    tauri::async_runtime::spawn_blocking(move || rules::save(&rules::rules_dir()?, &markdown))
        .await
        .map_err(|_| "Saving the test rule failed".to_owned())?
}

#[tauri::command]
async fn plan_goal(input: PlanGoalInput) -> Result<TaskPlan, String> {
    tauri::async_runtime::spawn_blocking(move || plan_goal_blocking(input))
        .await
        .map_err(|_| "AI planning worker failed".to_owned())?
}

fn device_aliases(devices: &[String]) -> String {
    devices
        .iter()
        .zip('A'..='Z')
        .map(|(serial, alias)| format!("{alias} = {serial}"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn draft_rule_blocking(input: DraftRuleInput) -> Result<String, String> {
    if input.model.trim().is_empty() || input.devices.is_empty() {
        return Err("Drafting a rule requires a model and at least one device".into());
    }
    let system = "You draft a reusable Android test rule, in the user's language, for a QA engineer to review. steps are the mandatory steps in execution order; roles lists the device letters that perform each step. passCriteria must be observable on screen. forbidden lists destructive actions the request does not ask for. cleanup restores anything the test changes and is empty when nothing changes. keywords are 2 to 6 words likely to appear in requests for this kind of test. id is a short lowercase ASCII slug with dashes. Do not add requirements the request does not imply, and do not put device serials or UI coordinates in the rule.";
    let prompt = format!(
        "User request:\n{}\n\nDevice roles:\n{}",
        input.prompt,
        device_aliases(&input.devices)
    );
    let value = run_claude(
        input.model.trim(),
        system,
        &prompt,
        rule_draft_schema(),
        "",
        None,
    )?;
    let draft: rules::TestRule = serde_json::from_value(value)
        .map_err(|_| "Claude returned an invalid rule draft".to_owned())?;
    let markdown = rules::render(&draft);
    rules::parse(&markdown).map_err(|error| format!("Claude drafted an invalid rule: {error}"))?;
    Ok(markdown)
}

fn rule_draft_schema() -> &'static str {
    r#"{"type":"object","additionalProperties":false,"required":["id","title","keywords","preconditions","steps","passCriteria","forbidden","cleanup"],"properties":{"id":{"type":"string","minLength":1},"title":{"type":"string","minLength":1},"keywords":{"type":"array","minItems":1,"items":{"type":"string"}},"preconditions":{"type":"array","items":{"type":"string"}},"steps":{"type":"array","minItems":1,"items":{"type":"object","additionalProperties":false,"required":["roles","text"],"properties":{"roles":{"type":"array","items":{"type":"string"}},"text":{"type":"string","minLength":1}}}},"passCriteria":{"type":"array","minItems":1,"items":{"type":"string"}},"forbidden":{"type":"array","items":{"type":"string"}},"cleanup":{"type":"array","items":{"type":"object","additionalProperties":false,"required":["roles","text"],"properties":{"roles":{"type":"array","items":{"type":"string"}},"text":{"type":"string","minLength":1}}}}}}"#
}

fn run_claude(
    model: &str,
    system: &str,
    prompt: &str,
    schema: &str,
    tools: &str,
    working_directory: Option<&std::path::Path>,
) -> Result<serde_json::Value, String> {
    let mut command = Command::new("claude");
    command
        .arg("-p")
        .arg("--safe-mode")
        .arg("--no-session-persistence")
        .arg("--model")
        .arg(model.trim())
        .arg("--output-format")
        .arg("json")
        .arg("--json-schema")
        .arg(schema)
        .arg("--system-prompt")
        .arg(system);
    if !tools.trim().is_empty() {
        command.arg("--tools").arg(tools);
    }
    command
        .arg("--permission-prompts")
        .arg("none")
        .arg(prompt)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(directory) = working_directory {
        command.current_dir(directory);
    }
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
        let stderr = String::from_utf8_lossy(&output.stderr);
        let lower = stderr.to_lowercase();
        let reason = if lower.contains("rate limit") || lower.contains("overloaded") {
            "Claude CLI is rate limited or temporarily overloaded"
        } else if lower.contains("credit") || lower.contains("billing") {
            "Claude CLI account has insufficient credit or billing access"
        } else if lower.contains("auth") || lower.contains("login") {
            "Claude CLI authentication is unavailable; sign in again"
        } else if lower.contains("json-schema") || lower.contains("schema") {
            "Claude CLI rejected the structured output schema"
        } else {
            "Claude CLI analysis failed"
        };
        return Err(reason.into());
    }
    let result: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|_| "Claude CLI returned invalid JSON".to_owned())?;
    if result.get("is_error").and_then(|value| value.as_bool()).unwrap_or(false) {
        return Err(result
            .get("result")
            .and_then(|value| value.as_str())
            .filter(|message| !message.trim().is_empty())
            .unwrap_or("Claude CLI analysis failed")
            .to_owned());
    }
    result
        .get("structured_output")
        .cloned()
        .ok_or_else(|| "Claude CLI returned no structured output".to_owned())
}

fn plan_goal_blocking(input: PlanGoalInput) -> Result<TaskPlan, String> {
    if input.model.trim().is_empty() || input.devices.is_empty() {
        return Err("Planning requires a model and at least one device".into());
    }
    if input.prompt.trim().len() < 4 {
        return Err("Planning requires a meaningful user prompt".into());
    }
    let rule = rules::load_rules(&rules::rules_dir()?)?
        .into_iter()
        .find(|rule| rule.id == input.rule_id)
        .ok_or_else(|| format!("Test rule {} was not found", input.rule_id))?;
    let system = "You are a multi-device Android test planner. The mandatory test rule defines what is executed; the user request only fills in its specifics. Return a compact task DAG. Every task sets ruleStep to the id of exactly one rule step. Cover every step, including cleanup steps, for every device in its roles. Never skip a step or add work outside the rule. Order between rule steps is enforced automatically, so use dependsOn only between tasks of the same step, with exact task ids. Use only the exact supplied ADB serials. title is a short test case name (at most 80 characters) in the user's language. facts holds only values stated in the user request. When a later task needs a value that is only visible on screen, set captureAs to a short identifier (ASCII letters, digits, underscore) on exactly one single-device task, and refer to that value as {{captured.identifier}}; use it to restore original values in cleanup. When the user asks to type a new value into a text field without saying what to type, write {{changed.identifier}} instead of inventing one. Never use {{changed.*}} for a value picked from a list, picker, toggle or other on-screen options. For those, capture the original value as identifier, tell the change task to pick any option different from {{captured.identifier}}, set that task's captureAs to identifier_selected (the value shown after the selection is applied), and refer to the new value as {{captured.identifier_selected}} in later tasks. captureAs is otherwise null. expectedResult describes the goal state; verification tasks restate the PASS criteria there. expectedText is null unless specific text must be visible; then it is a placeholder or a literal copied verbatim from the user request or the rule. Do not include UI coordinates or actions; each device agent will inspect its own screenshot.";
    let steps: Vec<String> = rule
        .steps
        .iter()
        .chain(&rule.cleanup)
        .map(|step| format!("{} [{}] {}", step.id, step.roles.join(","), step.text))
        .collect();
    let rule_text = rules::render(&rule);
    let base_prompt = format!(
        "User request:\n{}\n\nSelected devices (roles):\n{}\n\nMandatory test rule:\n{}\nRule step ids (an empty role list means every device):\n{}",
        input.prompt,
        device_aliases(&input.devices),
        rule_text,
        steps.join("\n")
    );
    let sources = format!("{}\n{}", input.prompt, rule_text);
    let mut prompt = base_prompt.clone();
    let mut previous_error = String::new();
    for attempt in 1..=MAX_PLAN_ATTEMPTS {
        let value = run_claude(
            input.model.trim(),
            system,
            &prompt,
            task_plan_schema(),
            "",
            None,
        )?;
        let candidate: Result<TaskPlan, String> = serde_json::from_value::<TaskPlan>(value)
            .map_err(|_| "Claude returned an invalid task plan".to_owned())
            .and_then(|mut plan| {
                rules::enforce(&mut plan.tasks, &rule, &input.devices)?;
                validate_plan(plan, &input.devices, &sources)
            });
        match candidate {
            Ok(plan) => return Ok(plan),
            Err(error) if attempt < MAX_PLAN_ATTEMPTS => {
                previous_error = error;
                prompt = format!(
                    "{}\n\nThe previous task plan was invalid: {}\nRepair the plan. Preserve the user's intent and follow every rule. Return the complete corrected plan.",
                    base_prompt,
                    previous_error
                );
            }
            Err(error) => {
                return Err(format!("Task plan is invalid after repair: {}", error));
            }
        }
    }
    Err(previous_error)
}

fn task_plan_schema() -> &'static str {
    r#"{"type":"object","additionalProperties":false,"required":["title","summary","facts","tasks"],"properties":{"title":{"type":"string","minLength":1},"summary":{"type":"string","minLength":1},"facts":{"type":"array","maxItems":20,"items":{"type":"object","additionalProperties":false,"required":["key","value"],"properties":{"key":{"type":"string","minLength":1},"value":{"type":"string"}}}},"tasks":{"type":"array","minItems":1,"maxItems":30,"items":{"type":"object","additionalProperties":false,"required":["id","title","instruction","devices","dependsOn","ruleStep","expectedResult","expectedText","captureAs"],"properties":{"id":{"type":"string","minLength":1},"ruleStep":{"type":"string","minLength":1},"title":{"type":"string","minLength":1},"instruction":{"type":"string","minLength":1},"devices":{"type":"array","minItems":1,"items":{"type":"string"}},"dependsOn":{"type":"array","items":{"type":"string"}},"expectedResult":{"anyOf":[{"type":"null"},{"type":"string","minLength":1}]},"expectedText":{"anyOf":[{"type":"null"},{"type":"string","minLength":1}]},"captureAs":{"anyOf":[{"type":"null"},{"type":"string","minLength":1}]}}}}}}"#
}

/// Every `{{...}}` body found in the text.
fn placeholders(text: &str) -> impl Iterator<Item = &str> {
    text.split("{{")
        .skip(1)
        .filter_map(|rest| rest.split_once("}}").map(|(body, _)| body))
}

/// Whether the task itself or one of its ancestors captures `name`.
fn has_capture(task: &PlannedTask, name: &str, tasks: &[PlannedTask]) -> bool {
    let mut visited = std::collections::HashSet::new();
    let mut queue = vec![task];
    while let Some(current) = queue.pop() {
        if current.capture_as.as_deref() == Some(name) {
            return true;
        }
        for id in &current.depends_on {
            if visited.insert(id) {
                queue.extend(tasks.iter().find(|candidate| &candidate.id == id));
            }
        }
    }
    false
}

fn validate_captures(tasks: &[PlannedTask], prompt: &str) -> Result<(), String> {
    let mut captured = std::collections::HashSet::new();
    for task in tasks {
        if let Some(name) = task.capture_as.as_deref() {
            if name.is_empty()
                || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
                || !captured.insert(name)
            {
                return Err(format!("Task {} has an invalid or duplicate captureAs", task.id));
            }
            if task.devices.len() != 1 {
                return Err(format!("Task {} must capture from exactly one device", task.id));
            }
        }
        let texts = [
            Some(&task.title),
            Some(&task.instruction),
            task.expected_result.as_ref(),
            task.expected_text.as_ref(),
        ];
        let mut uses_change = false;
        for body in texts.iter().flatten().flat_map(|text| placeholders(text)) {
            let name = match body.split_once('.') {
                Some(("captured", name)) => name,
                Some(("changed", name)) => {
                    uses_change = true;
                    name
                }
                _ => return Err(format!("Task {} has an unknown placeholder {}", task.id, body)),
            };
            if !has_capture(task, name, tasks) {
                return Err(format!(
                    "Task {} uses {} but does not depend on a task with captureAs={}",
                    task.id, body, name
                ));
            }
        }
        if let Some(text) = task.expected_text.as_deref() {
            let own_value = task.capture_as.as_deref().is_some_and(|name| {
                placeholders(text).any(|body| body.split_once('.').is_some_and(|(_, n)| n == name))
            });
            if own_value || (placeholders(text).next().is_none() && !prompt.contains(text)) {
                return Err(format!(
                    "Task {} expectedText must be a previously captured placeholder or copied from the user request",
                    task.id
                ));
            }
        }
        let is_final = !task.cleanup
            && !tasks
                .iter()
                .any(|other| !other.cleanup && other.depends_on.contains(&task.id));
        if is_final && uses_change && task.expected_text.is_none() {
            return Err(format!(
                "Final task {} checks a changed value and must set expectedText",
                task.id
            ));
        }
    }
    Ok(())
}

fn validate_plan(
    mut plan: TaskPlan,
    devices: &[String],
    prompt: &str,
) -> Result<TaskPlan, String> {
    use std::collections::{HashMap, HashSet};

    plan.title = plan.title.trim().to_owned();
    plan.summary = plan.summary.trim().to_owned();
    plan.facts.retain(|fact| !fact.key.trim().is_empty());
    let mut ids = HashSet::new();
    for task in &mut plan.tasks {
        task.id = task.id.trim().to_owned();
        task.title = task.title.trim().to_owned();
        task.instruction = task.instruction.trim().to_owned();
        if task.id.is_empty() || task.title.is_empty() || task.instruction.is_empty() {
            return Err("Task plan contains an empty field".into());
        }
        if !ids.insert(task.id.clone()) {
            return Err("Task plan contains duplicate task ids".into());
        }
        if task.devices.iter().any(|serial| !devices.contains(serial)) {
            return Err("Task plan referenced an unknown device".into());
        }
        task.depends_on.retain(|id| id != &task.id);
    }
    let task_ids: HashSet<String> = plan.tasks.iter().map(|task| task.id.clone()).collect();
    for task in &plan.tasks {
        if task.depends_on.iter().any(|id| !task_ids.contains(id)) {
            return Err("Task plan contains an unknown dependency".into());
        }
    }
    let mut states: HashMap<&str, u8> = HashMap::new();
    fn visit<'a>(
        id: &'a str,
        tasks: &'a [PlannedTask],
        states: &mut HashMap<&'a str, u8>,
    ) -> bool {
        match states.get(id) {
            Some(1) => return false,
            Some(2) => return true,
            _ => {}
        }
        states.insert(id, 1);
        let Some(task) = tasks.iter().find(|task| task.id == id) else {
            return false;
        };
        for dependency in &task.depends_on {
            if !visit(dependency, tasks, states) {
                return false;
            }
        }
        states.insert(id, 2);
        true
    }
    for task in &plan.tasks {
        if !visit(&task.id, &plan.tasks, &mut states) {
            return Err("Task plan contains a dependency cycle".into());
        }
    }
    validate_captures(&plan.tasks, prompt)?;
    Ok(plan)
}

fn analyze_screen_blocking(input: AnalyzeScreenInput) -> Result<ScreenDecision, String> {
    if input.model.trim().is_empty() {
        return Err("Claude model is required".into());
    }

    let system = "You operate an Android device by inspecting screenshots. Return JSON with completed, reason, observedFacts, and action. observedFacts is an object of stable facts visibly read from the current screen. When the goal names an observedFacts key, use exactly that key. Never invent a fact. Coordinates are pixels in the supplied screenshot, origin at top left. Prefer exactly one safe, relevant action when the goal is not complete. If the screen is changing, shows a temporary dialog, or needs to settle, set action=null and explain why the next screenshot is needed. Use completed=true only when the screenshot confirms the goal. Set failed=true (with completed=false and action=null) only when the goal can be checked on the current screen and is clearly not met, or continuing would require a forbidden action; a loading or intermediate screen is not a failure.";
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
        run_claude(
            input.model.trim(),
            system,
            &prompt,
            decision_schema(),
            "Read",
            Some(&screenshot_dir),
        )
        .and_then(|value| {
            serde_json::from_value(value)
                .map_err(|_| "Claude CLI returned an invalid screen decision".to_owned())
        })
        .and_then(validate_decision)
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
    r#"{"type":"object","additionalProperties":false,"required":["completed","failed","reason","observedFacts","action"],"properties":{"completed":{"type":"boolean"},"failed":{"type":"boolean"},"reason":{"type":"string","minLength":1},"observedFacts":{"type":"object","additionalProperties":{"type":"string"},"maxProperties":12},"action":{"anyOf":[{"type":"null"},{"type":"object","additionalProperties":false,"required":["type","x","y"],"properties":{"type":{"const":"tap"},"x":{"type":"integer","minimum":0},"y":{"type":"integer","minimum":0}}},{"type":"object","additionalProperties":false,"required":["type","x1","y1","x2","y2","durationMs"],"properties":{"type":{"const":"swipe"},"x1":{"type":"integer","minimum":0},"y1":{"type":"integer","minimum":0},"x2":{"type":"integer","minimum":0},"y2":{"type":"integer","minimum":0},"durationMs":{"type":"integer","minimum":1,"maximum":60000}}},{"type":"object","additionalProperties":false,"required":["type","text"],"properties":{"type":{"const":"input_text"},"text":{"type":"string","minLength":1}}},{"type":"object","additionalProperties":false,"required":["type","key"],"properties":{"type":{"const":"key_event"},"key":{"enum":["HOME","BACK","ENTER","TAB","ESCAPE","DEL","FORWARD_DEL","APP_SWITCH"]}}}]}}}"#
}

#[cfg(test)]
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
    if decision.failed {
        decision.completed = false;
        decision.action = None;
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
        .manage(embed::Mirror::default())
        .invoke_handler(tauri::generate_handler![
            list_devices,
            capture_screen,
            plan_goal,
            find_test_rule,
            draft_test_rule,
            save_test_rule,
            tap_device,
            swipe_device,
            input_device_text,
            send_device_key,
            launch_app,
            foreground_package,
            start_mirror,
            resize_mirror,
            stop_mirror,
            analyze_screen
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Tauri application");
}

#[cfg(test)]
mod tests {
    use super::{
        decision_schema, parse_claude_output, png_data_uri, rule_draft_schema, task_plan_schema,
        validate_decision, validate_plan, DeviceAction, PlannedTask, ScreenDecision, TaskPlan,
    };

    #[test]
    fn screenshot_data_uri_uses_standard_base64() {
        assert_eq!(
            png_data_uri(&[0x89, b'P', b'N', b'G']),
            "data:image/png;base64,iVBORw=="
        );
    }

    #[test]
    fn structured_output_schemas_are_valid_json() {
        serde_json::from_str::<serde_json::Value>(decision_schema()).unwrap();
        serde_json::from_str::<serde_json::Value>(task_plan_schema()).unwrap();
        serde_json::from_str::<serde_json::Value>(rule_draft_schema()).unwrap();
    }

    #[test]
    fn parses_claude_structured_output() {
        let decision = parse_claude_output(
            br#"{"is_error":false,"structured_output":{"completed":false,"reason":"Tap SmartThings","observedFacts":{},"action":{"type":"tap","x":120,"y":340}}}"#,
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
            failed: false,
            reason: "Done".into(),
            action: Some(DeviceAction::KeyEvent { key: "HOME".into() }),
            observed_facts: Default::default(),
        };
        assert!(validate_decision(decision).is_err());
    }

    #[test]
    fn incomplete_decision_can_request_another_screenshot() {
        let decision = ScreenDecision {
            completed: false,
            failed: false,
            reason: "The launcher is still opening; inspect the next frame".into(),
            action: None,
            observed_facts: Default::default(),
        };
        assert!(validate_decision(decision).unwrap().action.is_none());
    }

    #[test]
    fn failed_decision_never_acts_or_completes() {
        let decision = validate_decision(ScreenDecision {
            completed: true,
            failed: true,
            reason: "The old value is still shown".into(),
            action: Some(DeviceAction::KeyEvent { key: "BACK".into() }),
            observed_facts: Default::default(),
        })
        .unwrap();
        assert!(!decision.completed && decision.action.is_none());
    }

    #[test]
    fn validates_task_dependencies_and_device_serials() {
        let devices = vec!["emulator-5554".to_owned(), "emulator-5556".to_owned()];
        let plan = TaskPlan {
            title: "Rename".into(),
            summary: "Rename and verify".into(),
            facts: vec![],
            tasks: vec![
                PlannedTask {
                    id: "open-plugin".into(),
                    title: "Open plugin".into(),
                    instruction: "Open dryer plugin".into(),
                    devices: devices.clone(),
                    depends_on: vec![],
                    rule_step: "1".into(),
                    cleanup: false,
                    expected_result: None,
                    expected_text: None,
                    capture_as: None,
                },
                PlannedTask {
                    id: "rename".into(),
                    title: "Rename".into(),
                    instruction: "Rename on A to {{changed.sceneName}}".into(),
                    devices: vec!["emulator-5554".into()],
                    depends_on: vec!["open-plugin".into()],
                    rule_step: "2".into(),
                    cleanup: false,
                    expected_result: Some("The new name is saved".into()),
                    expected_text: Some("{{changed.sceneName}}".into()),
                    capture_as: None,
                },
            ],
        };
        // The placeholder is only valid once an earlier task captures that value.
        assert!(validate_plan(plan.clone(), &devices, "rename").is_err());

        let mut captured = plan;
        captured.tasks[0].devices = vec!["emulator-5554".into()];
        captured.tasks[0].capture_as = Some("sceneName".into());
        assert!(validate_plan(captured.clone(), &devices, "rename").is_ok());

        captured.tasks[1].expected_text = Some("The new name is saved".into());
        assert!(validate_plan(captured, &devices, "rename").is_err());
    }

    #[test]
    fn rejects_dependency_cycles() {
        let devices = vec!["emulator-5554".to_owned()];
        let plan = TaskPlan {
            title: "Cycle".into(),
            summary: "Cycle".into(),
            facts: vec![],
            tasks: vec![
                PlannedTask {
                    id: "first".into(),
                    title: "First".into(),
                    instruction: "First".into(),
                    devices: devices.clone(),
                    depends_on: vec!["second".into()],
                    rule_step: "1".into(),
                    cleanup: false,
                    expected_result: None,
                    expected_text: None,
                    capture_as: None,
                },
                PlannedTask {
                    id: "second".into(),
                    title: "Second".into(),
                    instruction: "Second".into(),
                    devices: devices.clone(),
                    depends_on: vec!["first".into()],
                    rule_step: "1".into(),
                    cleanup: false,
                    expected_result: None,
                    expected_text: None,
                    capture_as: None,
                },
            ],
        };
        assert!(validate_plan(plan, &devices, "cycle").is_err());
    }
}
