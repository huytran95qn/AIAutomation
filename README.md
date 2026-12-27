# Orbit Android Testing

A desktop app for monitoring and testing Android devices connected through ADB.

## Architecture

- `apps/desktop`: the React + TypeScript + Vite + Tailwind CSS interface and the client that calls Tauri IPC. Vite can run on its own for UI development.
- `apps/webview`: a standalone Tauri/WebView app that provides the desktop window, permission-restricted ADB commands and the bridge to the backend. The shell loads its UI from `apps/desktop`.
- `apps/backend`: a NestJS backend that calls the Claude CLI (screen analysis, rule drafting, planning) and manages test rules. The web view picks the method; Rust only forwards it.
- `crates/android-tools`: a Rust library that lists devices, captures screenshots and sends tap/swipe/text/key input over ADB. The desktop app calls these on worker threads.

### React structure

The frontend is organised by responsibility, based on the article [React Project Structure 2024](https://www.tiepphan.com/practical-react-project-structure-2024/):

- `src/pages`: the assistant and device views.
- `src/layouts`: the shared layout and navigation.
- `src/components`: shared components.
- `src/hooks`: React state and action orchestration.
- `src/services`: Tauri IPC communication; no UI.
- `src/application`: use case classes holding business logic.
- `src/infrastructure`: repository implementations that connect use cases to Tauri.
- `src/shared`: the DI container and shared decorators.
- `src/types`: shared types.
- `src/configs`: configuration and i18n translations.
- `src/styles`: Tailwind directives and global styles.

Add folders such as `assets`, `contexts` or `states` only when they are really needed.

Dependency injection uses TSyringe: use cases are marked `@Injectable()` and declare dependencies with `@Inject(RepositoryClass)`. In React hooks, `useRefInstance(UseCaseClass)` creates an instance that lives as long as the component. Use cases are transient by default and share no global state. React still manages view state and lifecycle, use cases handle business logic, and repositories handle data access. React Strict Mode in development may render twice and create extra instances that are discarded, so constructors should have no side effects.

## Backend

Rust runs `node apps/backend/dist/main.js` on the first call and talks to it over stdin/stdout, one JSON object per line: request `{ id, method, params }`, response `{ id, ok, result | error }`. No network port is opened. Backend logs go to stderr.

| Method | Purpose |
| --- | --- |
| `ai.analyzeScreen` | Choose the next action from a screenshot |
| `ai.draftTestRule` | Draft a rule |
| `ai.planGoal` | Turn a rule and a prompt into a plan |
| `rules.find` / `rules.save` | Find and save test rules |

`pnpm dev:desktop` and `pnpm build:desktop` build the backend automatically. If you change the backend while dev is running, run `pnpm --filter @orbit/backend build` and restart the app. The machine running the app needs `node` on PATH; set `ORBIT_BACKEND_ENTRY` if `main.js` is somewhere else.

## Tauri desktop app and Android monitor

On Windows you need Node.js, pnpm, Rust/Cargo, the MSVC C++ build tools, WebView2 and Android SDK Platform Tools (`adb` on PATH). Run `pnpm install` in the repository root, then either enable USB debugging and accept the authorisation prompt on your device, or start an Android emulator.

1. In the repository root, run `pnpm dev:desktop`. This starts Vite and the Tauri window, so there is no need to run `pnpm dev` in another terminal. If port 1420 is in use, stop the old Vite process first.
2. When you edit React/Tailwind code, the UI updates automatically through Vite. Rust changes trigger a rebuild and restart the app, which may lose in-memory state.
3. In the **Android devices** panel, refresh the list, select ready devices and capture their screens. Screenshots are taken together on demand; this is not live video.
4. Sign in to the `claude` CLI, open **Testing assistant** and pick a model alias (for example `sonnet`).
5. Enter a goal that `@`-mentions a ready device, for example `Open the SmartThings app @emulator-5554`, send it, review the plan and click **Run test**. Each task loops for at most 15 steps: capture the screen, send the image and action history to the AI, perform one action, wait for the screen to settle, and repeat. If the AI sees that the screen is still changing, it may take no action and ask for another capture. A task completes only when the AI confirms the goal from a screenshot.

Each analysis writes a PNG to the temporary `orbit-conversation` folder, calls `claude -p` with only the `Read` tool, then deletes the file. The app stores no CLI session and no API key. You can stop the loop at any time; an action already in progress finishes, but no new one starts.

To create a release build, run `pnpm build:desktop`; the shell builds the frontend first. Release builds do not update themselves, and on Windows you must close the app before overwriting a running file. No installer is packaged yet. Run the Rust tests with `cargo test --workspace`.

## Following a run

After you click **Run test**, a popup shows one live screen per device in the test (roles A, B, C… follow the `@` mention order) and one timeline of the AI's steps. Closing the popup does not stop the test; click the status bar in the chat to open it again.

To test the ADB commands on a real device (requires SmartThings): `ANDROID_SERIAL=emulator-5554 cargo test -p android-tools -- --ignored`.

### Live screen

Each device frame in the popup embeds its own [scrcpy](https://github.com/Genymobile/scrcpy) window inside the app window (Windows only; `scrcpy` and `adb` must be on PATH). It is view-only and does not control the device. On physical devices, accept the USB debugging prompt, and turn on **Stay awake** in Developer options so the screen does not switch off during long tests. Because each is a Win32 window layered on top of the UI, HTML cannot be drawn over it.

## Limits

The app uses the Claude CLI's signed-in account and accepts only valid structured JSON actions. The AI cannot perform anything other than tap, swipe, safe ASCII text input or allowlisted Android keys. Screenshots are sent to Claude through the CLI and are subject to your account's or provider's data policy.

A rule in [test-rules/](test-rules/README.md) applies only when the prompt contains `rule:<id>`; otherwise the plan is built directly from the request. `ai.planGoal` turns the prompt (and the rule, if any) into a DAG. With a rule, the code rejects plans that skip steps, add steps or use the wrong devices, and makes each step wait for the previous one. You approve the plan before it runs on a device. `Cleanup` steps still run when a main step fails (but not when you press Stop). When a value is only known from the screen, a task records it with `captureAs` and later tasks use `{{captured.name}}`, or `{{changed.name}}` for a new text value to type in. For a value picked from a list (such as a cycle), the changing task records the actual choice with `captureAs: name_selected`; the app rejects it if it still matches `{{captured.name}}`.
