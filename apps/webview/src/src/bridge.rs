//! Carries web view requests to the NestJS backend, one JSON message per line over stdio.

use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

/// Longer than the backend's slowest request: two planning attempts of 180 s each.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(400);

type Reply = Result<Value, String>;
/// `None` once the backend has stopped answering.
type Pending = Arc<Mutex<Option<HashMap<String, Sender<Reply>>>>>;

#[derive(Deserialize)]
struct Response {
    id: String,
    ok: bool,
    #[serde(default)]
    result: Value,
    error: Option<String>,
}

struct Backend {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Pending,
    /// Kills the backend and the Claude processes it started when the app exits.
    #[cfg(windows)]
    _job: Option<std::os::windows::io::OwnedHandle>,
}

impl Drop for Backend {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Started on the first request and restarted after it exits.
#[derive(Clone, Default)]
pub struct Bridge {
    backend: Arc<Mutex<Option<Backend>>>,
    next_id: Arc<AtomicU64>,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(|error| error.into_inner())
}

impl Bridge {
    pub fn request(&self, method: &str, params: Value) -> Reply {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed).to_string();
        let mut line = json!({ "id": id, "method": method, "params": params }).to_string();
        line.push('\n');

        let (sender, receiver) = mpsc::channel();
        let (stdin, pending) = {
            let mut slot = lock(&self.backend);
            if !slot.as_ref().is_some_and(|backend| lock(&backend.pending).is_some()) {
                *slot = Some(start()?);
            }
            let backend = slot.as_ref().ok_or("Backend is not running")?;
            if let Some(waiting) = lock(&backend.pending).as_mut() {
                waiting.insert(id.clone(), sender);
            }
            (backend.stdin.clone(), backend.pending.clone())
        };

        // Written without holding the bridge lock: a screenshot can fill the pipe.
        if lock(&stdin).write_all(line.as_bytes()).is_err() {
            pending_remove(&pending, &id);
            return Err("Unable to send the request to the backend".into());
        }
        match receiver.recv_timeout(REQUEST_TIMEOUT) {
            Ok(reply) => reply,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                pending_remove(&pending, &id);
                Err("Backend request timed out".into())
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                Err("Backend stopped before answering".into())
            }
        }
    }
}

fn pending_remove(pending: &Pending, id: &str) {
    if let Some(waiting) = lock(pending).as_mut() {
        waiting.remove(id);
    }
}

/// `ORBIT_BACKEND_ENTRY`, or the built backend found above the app or the working folder.
fn entry() -> Result<PathBuf, String> {
    if let Some(path) = std::env::var_os("ORBIT_BACKEND_ENTRY") {
        return Ok(path.into());
    }
    let exe = std::env::current_exe().map_err(|_| "Unable to locate the application".to_owned())?;
    let cwd = std::env::current_dir().ok();
    exe.ancestors()
        .skip(1)
        .chain(cwd.iter().flat_map(|dir| dir.ancestors()))
        .map(|dir| dir.join("apps").join("backend").join("dist").join("main.js"))
        .find(|path| path.is_file())
        .ok_or_else(|| "The backend is not built; run pnpm --filter @orbit/backend build".to_owned())
}

fn start() -> Result<Backend, String> {
    let mut command = Command::new("node");
    command
        .arg(entry()?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command
        .spawn()
        .map_err(|_| "Unable to start the backend; ensure Node.js is on PATH".to_owned())?;
    #[cfg(windows)]
    let job = crate::job::job_for(&child);
    let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
        return Err("Unable to connect to the backend".into());
    };
    let pending: Pending = Arc::new(Mutex::new(Some(HashMap::new())));
    let replies = pending.clone();
    thread::spawn(move || read_replies(stdout, &replies));
    Ok(Backend {
        child,
        stdin: Arc::new(Mutex::new(stdin)),
        pending,
        #[cfg(windows)]
        _job: job,
    })
}

fn read_replies(stdout: ChildStdout, pending: &Pending) {
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Ok(response) = serde_json::from_str::<Response>(&line) else {
            continue;
        };
        let sender = lock(pending)
            .as_mut()
            .and_then(|waiting| waiting.remove(&response.id));
        if let Some(sender) = sender {
            let _ = sender.send(if response.ok {
                Ok(response.result)
            } else {
                Err(response.error.unwrap_or_else(|| "Backend request failed".to_owned()))
            });
        }
    }
    // Dropping the senders wakes every request still waiting.
    lock(pending).take();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "needs Node.js and a built backend"]
    fn talks_to_the_backend_and_restarts_it() {
        let bridge = Bridge::default();
        let found = bridge.request("rules.find", json!({ "prompt": "nothing matches this" }));
        assert_eq!(found, Ok(Value::Null));
        assert_eq!(
            bridge.request("nope", json!({})),
            Err("Unknown method nope".to_owned())
        );

        if let Some(backend) = lock(&bridge.backend).as_mut() {
            let _ = backend.child.kill();
        }
        thread::sleep(Duration::from_millis(500));
        let again = bridge.request("rules.find", json!({ "prompt": "nothing matches this" }));
        assert_eq!(again, Ok(Value::Null));
    }
}
