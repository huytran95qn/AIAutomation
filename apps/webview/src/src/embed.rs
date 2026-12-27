//! Shows a scrcpy window inside the app window. Windows only.

use serde::Deserialize;
use tauri::ipc::Channel;

/// Where the mirror goes, in physical pixels of the main window's client area.
/// `clip_*` is the part still visible, relative to the mirror's own corner.
#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Bounds {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    clip_left: i32,
    clip_top: i32,
    clip_right: i32,
    clip_bottom: i32,
    radius: i32,
}

/// `None` reports that the mirror is on screen; a message reports why it ended.
pub type Events = Channel<Option<String>>;

#[cfg(not(windows))]
mod platform {
    use super::{Bounds, Events};

    #[derive(Default)]
    pub struct Mirror;

    impl Mirror {
        pub fn start(&self, _: isize, _: String, _: u64, _: Bounds, _: Events) -> Result<(), String> {
            Err("Embedding the device screen is only supported on Windows".into())
        }
        pub fn resize(&self, _: u64, _: Bounds) {}
        pub fn stop(&self, _: u64) {}
    }
}

#[cfg(windows)]
mod platform {
    use super::{Bounds, Events};
    use std::io::{BufRead, BufReader};
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::os::windows::process::CommandExt;
    use std::path::PathBuf;
    use std::process::{Child, Command, Stdio};
    use std::sync::{Arc, Mutex, MutexGuard};
    use std::thread;
    use std::time::{Duration, Instant};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::Graphics::Gdi::{
        CombineRgn, CreateRectRgn, CreateRoundRectRgn, DeleteObject, SetWindowRgn, RGN_AND,
    };
    use windows_sys::Win32::System::JobObjects::*;
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const WINDOW_TIMEOUT: Duration = Duration::from_secs(20);

    struct Session {
        id: u64,
        child: Option<Child>,
        /// Closing this kills scrcpy together with the `adb shell` it started, which is what
        /// keeps the server (and a video encoder) alive on the device.
        job: Option<OwnedHandle>,
        window: Option<isize>,
        bounds: Bounds,
    }

    impl Drop for Session {
        fn drop(&mut self) {
            self.job.take();
            if let Some(mut child) = self.child.take() {
                let _ = child.kill();
                // Reap elsewhere: this may run on the UI thread, which owns the parent window.
                thread::spawn(move || {
                    let _ = child.wait();
                });
            }
        }
    }

    /// The single embedded mirror. No lock is held while calling window functions,
    /// because those can wait on the UI thread.
    #[derive(Default)]
    pub struct Mirror(Arc<Mutex<Option<Session>>>);

    fn lock(slot: &Mutex<Option<Session>>) -> MutexGuard<'_, Option<Session>> {
        slot.lock().unwrap_or_else(|error| error.into_inner())
    }

    impl Mirror {
        pub fn start(&self, parent: isize, serial: String, id: u64, bounds: Bounds, events: Events) -> Result<(), String> {
            android_tools::check_serial(&serial)?;
            lock(&self.0).take();
            let title = format!("orbit-mirror-{id}");
            let mut command = Command::new("scrcpy");
            command
                .args(["--serial", &serial, "--window-title", &title])
                .args(["--window-borderless", "--no-window-aspect-ratio-lock", "--no-audio", "--no-control"])
                .args(["--window-x", "-4000", "--window-y", "0", "--max-size", "1600"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::piped())
                .creation_flags(CREATE_NO_WINDOW);
            // scrcpy ships its own adb; a second version would restart the running adb server.
            if let Some(adb) = find_on_path("adb.exe") {
                // Start the server here so that it is not born inside, and killed with, the job.
                let _ = Command::new(&adb)
                    .arg("start-server")
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .creation_flags(CREATE_NO_WINDOW)
                    .status();
                command.env("ADB", adb);
            }
            let mut child = command.spawn().map_err(|_| "Unable to start scrcpy; install it and add it to PATH")?;
            let job = job_for(&child);

            let last_error = Arc::new(Mutex::new(String::new()));
            if let Some(stderr) = child.stderr.take() {
                let last_error = last_error.clone();
                thread::spawn(move || {
                    for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                        if let Some(message) = line.strip_prefix("ERROR: ") {
                            *last_error.lock().unwrap_or_else(|e| e.into_inner()) = message.to_owned();
                        }
                    }
                });
            }
            let process = child.id();
            *lock(&self.0) = Some(Session { id, child: Some(child), job, window: None, bounds });

            let slot = self.0.clone();
            thread::spawn(move || {
                if let Err(reason) = watch(&slot, parent as HWND, id, process, &title, &events) {
                    let detail = last_error.lock().unwrap_or_else(|e| e.into_inner()).clone();
                    let mut current = lock(&slot);
                    if current.as_ref().is_some_and(|session| session.id == id) {
                        current.take();
                        drop(current);
                        let _ = events.send(Some(if detail.is_empty() { reason } else { detail }));
                    }
                }
            });
            Ok(())
        }

        pub fn resize(&self, id: u64, bounds: Bounds) {
            let window = match lock(&self.0).as_mut() {
                Some(session) if session.id == id => {
                    session.bounds = bounds;
                    session.window
                }
                _ => None,
            };
            if let Some(window) = window {
                place(window as HWND, bounds);
            }
        }

        pub fn stop(&self, id: u64) {
            let mut current = lock(&self.0);
            if current.as_ref().is_some_and(|session| session.id == id) {
                current.take();
            }
        }
    }

    /// Embed the window once it appears, then watch for scrcpy exiting.
    /// Returns `Ok` when the session was replaced or stopped.
    fn watch(
        slot: &Mutex<Option<Session>>,
        parent: HWND,
        id: u64,
        process: u32,
        title: &str,
        events: &Events,
    ) -> Result<(), String> {
        let started = Instant::now();
        let mut embedded = false;
        loop {
            let bounds = {
                let mut current = lock(slot);
                let Some(session) = current.as_mut().filter(|session| session.id == id) else { return Ok(()) };
                if !matches!(session.child.as_mut().map(Child::try_wait), Some(Ok(None))) {
                    return Err("scrcpy exited; check that the device is connected".into());
                }
                session.bounds
            };
            if !embedded {
                if let Some(window) = find_window(process, title) {
                    attach(parent, window)?;
                    let latest = match lock(slot).as_mut().filter(|session| session.id == id) {
                        Some(session) => {
                            session.window = Some(window as isize);
                            session.bounds
                        }
                        None => return Ok(()),
                    };
                    place(window, latest);
                    embedded = true;
                    let _ = events.send(None);
                } else if started.elapsed() > WINDOW_TIMEOUT {
                    return Err("scrcpy did not open its window in time".into());
                }
            } else if let Some(window) = find_child(parent, process) {
                // scrcpy resizes itself when the device rotates.
                if !has_size(window, bounds) {
                    place(window, bounds);
                }
            }
            thread::sleep(Duration::from_millis(if embedded { 500 } else { 50 }));
        }
    }

    struct Search<'a> {
        process: u32,
        title: Option<&'a str>,
        found: HWND,
    }

    unsafe extern "system" fn match_window(window: HWND, data: LPARAM) -> BOOL {
        let search = &mut *(data as *mut Search<'_>);
        let mut process = 0;
        GetWindowThreadProcessId(window, &mut process);
        if process != search.process || IsWindowVisible(window) == 0 {
            return 1;
        }
        if let Some(title) = search.title {
            let mut buffer = [0u16; 64];
            let length = GetWindowTextW(window, buffer.as_mut_ptr(), buffer.len() as i32).max(0) as usize;
            if String::from_utf16_lossy(&buffer[..length]) != title {
                return 1;
            }
        }
        search.found = window;
        0
    }

    fn find_window(process: u32, title: &str) -> Option<HWND> {
        let mut search = Search { process, title: Some(title), found: std::ptr::null_mut() };
        unsafe { EnumWindows(Some(match_window), &mut search as *mut _ as LPARAM) };
        (!search.found.is_null()).then_some(search.found)
    }

    fn find_child(parent: HWND, process: u32) -> Option<HWND> {
        let mut search = Search { process, title: None, found: std::ptr::null_mut() };
        unsafe { EnumChildWindows(parent, Some(match_window), &mut search as *mut _ as LPARAM) };
        (!search.found.is_null()).then_some(search.found)
    }

    fn attach(parent: HWND, window: HWND) -> Result<(), String> {
        // Hiding first drops the taskbar button of what was a top-level window.
        unsafe {
            ShowWindow(window, SW_HIDE);
            let style = GetWindowLongPtrW(window, GWL_STYLE) as u32;
            let top_level = WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX;
            SetWindowLongPtrW(window, GWL_STYLE, ((style & !top_level) | WS_CHILD | WS_CLIPSIBLINGS) as isize);
            if SetParent(window, parent).is_null() {
                return Err("Unable to embed the scrcpy window".into());
            }
        }
        Ok(())
    }

    fn has_size(window: HWND, bounds: Bounds) -> bool {
        let mut rect: windows_sys::Win32::Foundation::RECT = unsafe { std::mem::zeroed() };
        let read = unsafe { GetClientRect(window, &mut rect) } != 0;
        read && rect.right == bounds.width && rect.bottom == bounds.height
    }

    fn place(window: HWND, bounds: Bounds) {
        unsafe {
            if bounds.clip_right <= bounds.clip_left || bounds.clip_bottom <= bounds.clip_top {
                ShowWindowAsync(window, SW_HIDE);
                return;
            }
            SetWindowPos(
                window,
                HWND_TOP,
                bounds.x,
                bounds.y,
                bounds.width,
                bounds.height,
                SWP_ASYNCWINDOWPOS | SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
            );
            // Rounded like the phone frame, and cut where the page has scrolled it out of view.
            let region = CreateRoundRectRgn(0, 0, bounds.width + 1, bounds.height + 1, bounds.radius * 2, bounds.radius * 2);
            let visible = CreateRectRgn(bounds.clip_left, bounds.clip_top, bounds.clip_right, bounds.clip_bottom);
            CombineRgn(region, region, visible, RGN_AND);
            DeleteObject(visible);
            // The system owns the region once it is assigned.
            if SetWindowRgn(window, region, 1) == 0 {
                DeleteObject(region);
            }
        }
    }

    fn find_on_path(name: &str) -> Option<PathBuf> {
        std::env::split_paths(&std::env::var_os("PATH")?)
            .map(|folder| folder.join(name))
            .find(|path| path.is_file())
    }

    /// A job holding this process and everything it starts. Windows kills them all when the
    /// handle closes, including when the app itself exits or crashes.
    fn job_for(child: &Child) -> Option<OwnedHandle> {
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return None;
            }
            let job = OwnedHandle::from_raw_handle(handle as _);
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let configured = SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                &limits as *const _ as *const _,
                std::mem::size_of_val(&limits) as u32,
            );
            (configured != 0 && AssignProcessToJobObject(handle, child.as_raw_handle() as _) != 0)
                .then_some(job)
        }
    }
}

pub use platform::Mirror;
