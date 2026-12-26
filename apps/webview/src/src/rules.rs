//! Markdown test rules: loading, matching, saving and plan enforcement.

use crate::PlannedTask;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};

const MAX_RULE_SIZE: usize = 32 * 1024;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleStep {
    #[serde(default)]
    pub id: String,
    /// Device roles (A, B, ...); empty means every device.
    pub roles: Vec<String>,
    pub text: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestRule {
    pub id: String,
    pub title: String,
    pub keywords: Vec<String>,
    pub preconditions: Vec<String>,
    pub steps: Vec<RuleStep>,
    pub pass_criteria: Vec<String>,
    pub forbidden: Vec<String>,
    pub cleanup: Vec<RuleStep>,
}

pub fn rules_dir() -> Result<PathBuf, String> {
    if let Some(dir) = std::env::var_os("ORBIT_TEST_RULES_DIR") {
        return Ok(dir.into());
    }
    let exe = std::env::current_exe().map_err(|_| "Unable to locate the application".to_owned())?;
    let cwd = std::env::current_dir().ok();
    let found = exe
        .ancestors()
        .skip(1)
        .chain(cwd.iter().flat_map(|dir| dir.ancestors()))
        .map(|dir| dir.join("test-rules"))
        .find(|dir| dir.is_dir());
    Ok(found.unwrap_or_else(|| exe.with_file_name("test-rules")))
}

/// A broken file is an error rather than skipped, so a mandatory rule cannot silently vanish.
pub fn load_rules(dir: &Path) -> Result<Vec<TestRule>, String> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Ok(Vec::new());
    };
    let mut rules: Vec<TestRule> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if path.extension().and_then(|ext| ext.to_str()) != Some("md")
            || name.eq_ignore_ascii_case("README.md")
        {
            continue;
        }
        let text = std::fs::read_to_string(&path)
            .map_err(|_| format!("Unable to read test rule {name}"))?;
        let rule = parse(&text).map_err(|error| format!("Test rule {name}: {error}"))?;
        if rules.iter().any(|other| other.id == rule.id) {
            return Err(format!("Test rule {name}: duplicate id {}", rule.id));
        }
        rules.push(rule);
    }
    rules.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(rules)
}

/// `rule:<id>` in the prompt wins; otherwise the rule matching the most keywords.
pub fn find(rules: Vec<TestRule>, prompt: &str) -> Result<Option<TestRule>, String> {
    let prompt = prompt.to_lowercase();
    if let Some((_, rest)) = prompt.split_once("rule:") {
        let id: String = rest
            .trim_start()
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
            .collect();
        return match rules.into_iter().find(|rule| rule.id == id) {
            Some(rule) => Ok(Some(rule)),
            None => Err(format!("No test rule has the id {id}")),
        };
    }
    let mut best: Vec<TestRule> = Vec::new();
    let mut best_score = 0;
    for rule in rules {
        let score = rule
            .keywords
            .iter()
            .filter(|keyword| prompt.contains(&keyword.to_lowercase()))
            .count();
        if score > best_score {
            best_score = score;
            best = vec![rule];
        } else if score > 0 && score == best_score {
            best.push(rule);
        }
    }
    if best.len() > 1 {
        let ids: Vec<&str> = best.iter().map(|rule| rule.id.as_str()).collect();
        return Err(format!(
            "Several test rules match ({}). Add rule:<id> to the prompt.",
            ids.join(", ")
        ));
    }
    Ok(best.pop())
}

pub fn parse(markdown: &str) -> Result<TestRule, String> {
    if markdown.len() > MAX_RULE_SIZE {
        return Err("Rule file is too large".into());
    }
    let mut lines = markdown.trim_start_matches('\u{feff}').lines();
    if lines.next().map(str::trim) != Some("---") {
        return Err("Rule must start with a --- header".into());
    }
    let (mut id, mut title, mut keywords) = (String::new(), String::new(), Vec::new());
    for line in lines.by_ref() {
        if line.trim() == "---" {
            break;
        }
        match line.split_once(':').map(|(key, value)| (key.trim(), value.trim())) {
            Some(("id", value)) => id = value.to_owned(),
            Some(("title", value)) => title = value.to_owned(),
            Some(("keywords", value)) => {
                keywords = value
                    .split(',')
                    .map(|word| word.trim().to_owned())
                    .filter(|word| !word.is_empty())
                    .collect()
            }
            _ => return Err(format!("Unknown header line: {line}")),
        }
    }

    let mut sections: [Vec<String>; 5] = Default::default();
    let mut current = None;
    for line in lines {
        let text = line.trim();
        if text.is_empty() || text.starts_with("<!--") || text.starts_with("# ") {
            continue;
        }
        if let Some(heading) = text.strip_prefix("## ") {
            current = Some(match heading.trim().to_lowercase().as_str() {
                "điều kiện trước" | "preconditions" => 0,
                "các bước bắt buộc" | "steps" => 1,
                "pass khi" | "pass when" => 2,
                "cấm" | "forbidden" => 3,
                "dọn dẹp" | "cleanup" => 4,
                _ => return Err(format!("Unknown section: {heading}")),
            });
            continue;
        }
        let Some(section) = current else {
            return Err(format!("Text outside a section: {text}"));
        };
        let item = text.strip_prefix("- ").or_else(|| {
            let rest = text.trim_start_matches(|c: char| c.is_ascii_digit());
            (rest.len() < text.len())
                .then(|| rest.strip_prefix(". ").or_else(|| rest.strip_prefix(") ")))
                .flatten()
        });
        match (item, sections[section].last_mut()) {
            (Some(item), _) => sections[section].push(item.trim().to_owned()),
            (None, Some(previous)) => {
                previous.push(' ');
                previous.push_str(text);
            }
            (None, None) => return Err(format!("Expected a list item: {text}")),
        }
    }

    let [preconditions, steps, pass_criteria, forbidden, cleanup] = sections;
    let rule = TestRule {
        id,
        title,
        keywords,
        preconditions,
        steps: parse_steps(steps, "")?,
        pass_criteria,
        forbidden,
        cleanup: parse_steps(cleanup, "C")?,
    };
    if !is_valid_id(&rule.id) {
        return Err("id must use lowercase letters, digits and dashes".into());
    }
    if rule.title.is_empty()
        || rule.keywords.is_empty()
        || rule.steps.is_empty()
        || rule.pass_criteria.is_empty()
    {
        return Err("title, keywords, steps and PASS criteria are required".into());
    }
    Ok(rule)
}

fn is_valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 60
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn parse_steps(items: Vec<String>, prefix: &str) -> Result<Vec<RuleStep>, String> {
    items
        .into_iter()
        .enumerate()
        .map(|(index, item)| {
            let (roles, text) = match item.strip_prefix('[').and_then(|rest| rest.split_once(']')) {
                Some((roles, text)) => (
                    roles.split(',').map(|role| role.trim().to_owned()).collect(),
                    text.trim().to_owned(),
                ),
                None => (Vec::new(), item),
            };
            if roles
                .iter()
                .any(|role: &String| role.len() != 1 || !role.as_bytes()[0].is_ascii_uppercase())
            {
                return Err(format!("Device roles must be letters such as [A,B]: {text}"));
            }
            Ok(RuleStep {
                id: format!("{prefix}{}", index + 1),
                roles,
                text,
            })
        })
        .collect()
}

pub fn render(rule: &TestRule) -> String {
    let steps = |items: &[RuleStep]| -> Vec<String> {
        items
            .iter()
            .map(|step| match step.roles.as_slice() {
                [] => step.text.clone(),
                roles => format!("[{}] {}", roles.join(","), step.text),
            })
            .collect()
    };
    let mut markdown = format!(
        "---\nid: {}\ntitle: {}\nkeywords: {}\n---\n",
        rule.id,
        rule.title,
        rule.keywords.join(", ")
    );
    for (heading, items) in [
        ("Điều kiện trước", rule.preconditions.clone()),
        ("Các bước bắt buộc", steps(&rule.steps)),
        ("PASS khi", rule.pass_criteria.clone()),
        ("Cấm", rule.forbidden.clone()),
        ("Dọn dẹp", steps(&rule.cleanup)),
    ] {
        if items.is_empty() {
            continue;
        }
        markdown.push_str(&format!("\n## {heading}\n"));
        for item in items {
            markdown.push_str(&format!("- {}\n", item.replace('\n', " ")));
        }
    }
    markdown
}

/// Creates `<id>.md`; an existing rule is never overwritten.
pub fn save(dir: &Path, markdown: &str) -> Result<TestRule, String> {
    let rule = parse(markdown)?;
    if load_rules(dir)?.iter().any(|other| other.id == rule.id) {
        return Err(format!("A test rule with the id {} already exists", rule.id));
    }
    std::fs::create_dir_all(dir).map_err(|_| "Unable to create the test-rules folder".to_owned())?;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(dir.join(format!("{}.md", rule.id)))
        .map_err(|_| format!("Unable to create {}.md", rule.id))?;
    file.write_all(markdown.as_bytes())
        .map_err(|_| "Unable to save the test rule".to_owned())?;
    Ok(rule)
}

/// Rejects plans that skip, invent or reassign rule steps, then makes every step wait for the previous one.
pub fn enforce(
    tasks: &mut [PlannedTask],
    rule: &TestRule,
    devices: &[String],
) -> Result<(), String> {
    let steps: Vec<(&RuleStep, bool)> = rule
        .steps
        .iter()
        .map(|step| (step, false))
        .chain(rule.cleanup.iter().map(|step| (step, true)))
        .collect();
    if let Some(task) = tasks
        .iter()
        .find(|task| !steps.iter().any(|(step, _)| step.id == task.rule_step))
    {
        return Err(format!("Task {} is not part of the test rule", task.id));
    }

    let mut previous: Vec<String> = Vec::new();
    for (step, cleanup) in steps {
        let required = if step.roles.is_empty() {
            devices.to_vec()
        } else {
            step.roles
                .iter()
                .map(|role| {
                    devices
                        .get(usize::from(role.as_bytes()[0] - b'A'))
                        .cloned()
                        .ok_or_else(|| {
                            format!("The test rule needs device {role}; mention more devices")
                        })
                })
                .collect::<Result<Vec<_>, _>>()?
        };
        let mut current = Vec::new();
        let mut covered = Vec::new();
        for task in tasks.iter_mut().filter(|task| task.rule_step == step.id) {
            if task.devices.iter().any(|serial| !required.contains(serial)) {
                return Err(format!(
                    "Task {} uses a device that rule step {} does not allow",
                    task.id, step.id
                ));
            }
            covered.extend(task.devices.clone());
            task.cleanup = cleanup;
            for id in &previous {
                if !task.depends_on.contains(id) {
                    task.depends_on.push(id.clone());
                }
            }
            current.push(task.id.clone());
        }
        if required.iter().any(|serial| !covered.contains(serial)) {
            return Err(format!(
                "Rule step {} is not planned for every required device",
                step.id
            ));
        }
        previous = current;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const RULE: &str = "---\nid: sync\ntitle: Sync\nkeywords: dryer, máy sấy\n---\n## Các bước bắt buộc\n1. [A,B] Open the plugin\n2. [A] Change it\n## PASS khi\n- Both show the value\n## Cấm\n- Do not delete\n";

    fn task(id: &str, step: &str, devices: &[&str]) -> PlannedTask {
        PlannedTask {
            id: id.into(),
            title: id.into(),
            instruction: id.into(),
            devices: devices.iter().map(|serial| serial.to_string()).collect(),
            depends_on: vec![],
            rule_step: step.into(),
            cleanup: false,
            expected_result: None,
            expected_text: None,
            capture_as: None,
        }
    }

    #[test]
    fn parses_and_round_trips_a_rule() {
        let rule = parse(RULE).unwrap();
        assert_eq!(rule.steps[0].roles, ["A", "B"]);
        assert_eq!(rule.steps[1].id, "2");
        assert_eq!(rule.forbidden, ["Do not delete"]);
        assert_eq!(render(&parse(&render(&rule)).unwrap()), render(&rule));
        // A misspelled heading must not silently drop its rules.
        assert!(parse(&RULE.replace("## Cấm", "## Cam")).is_err());
    }

    #[test]
    fn matches_by_keyword_or_explicit_id() {
        let rule = parse(RULE).unwrap();
        let mut other = rule.clone();
        other.id = "other".into();
        let rules = vec![rule, other];
        assert!(find(rules.clone(), "open the fridge").unwrap().is_none());
        assert!(find(rules.clone(), "test the dryer").is_err());
        assert_eq!(find(rules, "dryer rule:other").unwrap().unwrap().id, "other");
    }

    #[test]
    fn enforces_step_coverage_and_order() {
        let rule = parse(RULE).unwrap();
        let devices = ["a".to_owned(), "b".to_owned()];
        let mut missing_b = [task("open", "1", &["a"]), task("change", "2", &["a"])];
        assert!(enforce(&mut missing_b, &rule, &devices).is_err());
        let mut wrong_device = [task("open", "1", &["a", "b"]), task("change", "2", &["b"])];
        assert!(enforce(&mut wrong_device, &rule, &devices).is_err());

        let mut tasks = [
            task("open-a", "1", &["a"]),
            task("open-b", "1", &["b"]),
            task("change", "2", &["a"]),
        ];
        enforce(&mut tasks, &rule, &devices).unwrap();
        assert_eq!(tasks[2].depends_on, ["open-a", "open-b"]);
    }
}
