# Orbit Android Testing

Ứng dụng desktop theo dõi các thiết bị Android được kết nối qua ADB.

## Kiến trúc

- `apps/desktop`: giao diện React + TypeScript + Vite + Tailwind CSS và phần client gọi Tauri IPC; có thể chạy Vite độc lập để phát triển giao diện.
- `apps/webview`: ứng dụng Tauri/WebView độc lập, cung cấp cửa sổ desktop, các lệnh ADB được giới hạn quyền và cầu nối tới backend. Shell tải giao diện từ `apps/desktop`.
- `apps/backend`: backend NestJS gọi Claude CLI (phân tích màn hình, soạn rule, lập plan) và quản lý test rule. Web view chọn method, Rust chỉ chuyển tiếp.
- `crates/android-tools`: thư viện Rust liệt kê thiết bị, chụp màn hình và gửi thao tác tap/swipe/text/key qua ADB; các thao tác được desktop gọi trên worker thread.

### Cấu trúc React

Frontend được tổ chức theo trách nhiệm, dựa trên bài viết [React Project Structure 2024](https://www.tiepphan.com/practical-react-project-structure-2024/):

- `src/pages`: giao diện trợ lý và thiết bị.
- `src/layouts`: bố cục và điều hướng chung.
- `src/components`: các thành phần dùng chung.
- `src/hooks`: trạng thái và điều phối thao tác React.
- `src/services`: giao tiếp Tauri IPC; không chứa giao diện.
- `src/application`: các class use case xử lý nghiệp vụ.
- `src/infrastructure`: repository hiện thực, kết nối use case với Tauri.
- `src/shared`: DI container và decorator dùng chung.
- `src/types`: kiểu dữ liệu dùng chung.
- `src/configs`: cấu hình và bản dịch i18n.
- `src/styles`: chỉ thị Tailwind và style toàn cục.

Chỉ tạo thêm các thư mục như `assets`, `contexts` hoặc `states` khi thực sự cần. `App` điều phối view; monitor tiếp tục được giữ mounted khi chuyển view để không mất lựa chọn thiết bị.

DI sử dụng TSyringe: use case được đánh dấu `@Injectable()` và khai báo dependency bằng `@Inject(RepositoryClass)`. Trong hook React, `useRefInstance(UseCaseClass)` tạo instance theo vòng đời component; các use case mặc định là transient, không chia sẻ trạng thái toàn cục. React vẫn quản lý trạng thái hiển thị và lifecycle; use case xử lý nghiệp vụ, repository xử lý truy cập dữ liệu. Trong React Strict Mode ở môi trường phát triển, việc render thử có thể tạo thêm instance bị loại bỏ, vì vậy constructor không nên thực hiện side effect.

## Backend

Rust chạy `node apps/backend/dist/main.js` ở lần gọi đầu tiên và trao đổi qua stdin/stdout, mỗi dòng một JSON: request `{ id, method, params }`, response `{ id, ok, result | error }`. Không mở cổng mạng. Log của backend ghi ra stderr.

| Method | Việc làm |
| --- | --- |
| `ai.analyzeScreen` | Chọn action tiếp theo từ ảnh màn hình |
| `ai.draftTestRule` | Soạn nháp rule |
| `ai.planGoal` | Chuyển rule và prompt thành plan |
| `rules.find` / `rules.save` | Tìm và lưu test rule |

Lệnh `pnpm dev:desktop` và `pnpm build:desktop` tự build backend. Khi đang chạy dev, sửa backend thì chạy `pnpm --filter @orbit/backend build` rồi khởi động lại app. Máy chạy app cần có `node` trong PATH; dùng `ORBIT_BACKEND_ENTRY` nếu `main.js` nằm ở chỗ khác.

## Desktop Tauri và Android monitor

Windows cần Node.js, pnpm, Rust/Cargo, công cụ build C++ MSVC, WebView2 và Android SDK Platform Tools (`adb` trong PATH). Chạy `pnpm install` tại thư mục gốc, bật USB debugging và chấp nhận cấp quyền trên thiết bị, hoặc chạy Android emulator.

1. Tại thư mục gốc, chạy `pnpm dev:desktop`. Lệnh này tự khởi động Vite và cửa sổ Tauri; không cần chạy `pnpm dev` ở terminal khác. Nếu cổng 1420 đang được dùng, hãy dừng Vite cũ trước.
2. Sửa mã React/Tailwind: giao diện cập nhật tự động qua Vite. Thay đổi Rust sẽ kích hoạt build lại và khởi động lại ứng dụng; trạng thái trong bộ nhớ có thể bị mất.
3. Mở mục **Thiết bị**, làm mới danh sách, chọn thiết bị sẵn sàng và chụp màn hình. Các ảnh được chụp đồng thời theo yêu cầu, không phải video trực tiếp.
4. Đăng nhập `claude` CLI trên máy, mở **Trợ lý kiểm thử**, nhập alias model (ví dụ `sonnet`) và chọn thiết bị.
5. Nhập mục tiêu, ví dụ `Mở ứng dụng SmartThings`, rồi gửi. Conversation lặp tối đa 15 bước: chụp màn hình, gửi ảnh và lịch sử hành động cho AI, thực hiện một action, đợi màn hình ổn định, rồi lặp lại. Khi AI nhận thấy màn hình đang chuyển trạng thái, nó có thể không hành động và yêu cầu chụp khung hình tiếp theo. Conversation chỉ hoàn thành khi AI xác nhận mục tiêu từ ảnh.

Mỗi lượt phân tích ghi ảnh PNG vào thư mục tạm `orbit-conversation`, gọi `claude -p` với chỉ tool `Read`, rồi xóa file. Conversation không lưu session CLI và không lưu API key. Có thể dừng vòng lặp bất kỳ lúc nào; action đang chạy sẽ hoàn tất nhưng không bắt đầu action mới sau đó.

Để tạo bản release chạy `pnpm build:desktop`; shell sẽ tự build frontend trước. Bản release không tự cập nhật và trên Windows cần đóng ứng dụng trước khi ghi đè tệp đang chạy. Cấu hình hiện chưa đóng gói installer. Kiểm thử Rust với `cargo test --workspace`.

## Thiết kế test (kịch bản YAML)

Mục **Thiết kế test** chạy kịch bản YAML trực tiếp trên thiết bị đã chọn, không dùng AI:

```yaml
name: Open SmartThings
device: emulator-5554   # tùy chọn; nếu có phải trùng thiết bị đang chọn
steps:
  - key: HOME
  - launch: com.samsung.android.oneconnect
  - waitForForeground:
      package: com.samsung.android.oneconnect
      timeoutMs: 15000    # mặc định 15000, tối đa 60000
```

Hỗ trợ ba bước: `key`, `launch`, `waitForForeground`. Kịch bản đạt khi mọi bước đạt; bước lỗi đầu tiên sẽ dừng lượt chạy. Kịch bản hiện chỉ sửa trong bộ nhớ, chưa lưu ra file.

Kiểm thử lệnh ADB trên thiết bị thật (cần SmartThings): `ANDROID_SERIAL=emulator-5554 cargo test -p android-tools -- --ignored`.

### Xem màn hình trực tiếp

Khung thiết bị nhúng cửa sổ [scrcpy](https://github.com/Genymobile/scrcpy) vào cửa sổ app (chỉ Windows; cần `scrcpy` và `adb` trong PATH). Khung chỉ để xem, không điều khiển thiết bị. Vì đây là cửa sổ Win32 nằm đè lên giao diện, phần HTML không thể hiển thị đè lên nó.

## Giới hạn

Conversation dùng tài khoản đăng nhập của Claude CLI và chỉ nhận JSON action có cấu trúc hợp lệ. AI không được cấp action khác ngoài tap, swipe, nhập văn bản ASCII an toàn hoặc phím Android được allowlist. Ảnh được cung cấp cho Claude qua CLI và cần tuân theo chính sách dữ liệu của tài khoản/provider.

Rule trong [test-rules/](test-rules/README.md) chỉ được áp dụng khi prompt ghi `rule:<id>`; không ghi thì plan được lập thẳng từ yêu cầu. `ai.planGoal` chuyển prompt (và rule nếu có) thành DAG; khi có rule, code từ chối plan bỏ bước, thêm bước hoặc sai thiết bị, và bắt mỗi bước đợi bước trước hoàn thành. Bạn duyệt plan rồi mới chạy trên thiết bị. Các bước `Dọn dẹp` vẫn chạy khi bước chính thất bại (không chạy khi bạn bấm Dừng). Khi một giá trị chỉ biết được từ màn hình, task ghi nhận nó bằng `captureAs` và các task sau dùng `{{captured.tên}}`, hoặc `{{changed.tên}}` cho một giá trị văn bản mới để nhập vào. Với giá trị chọn từ danh sách (ví dụ cycle), task đổi ghi nhận lựa chọn thực tế bằng `captureAs: tên_selected`; app không chấp nhận nếu nó vẫn trùng `{{captured.tên}}`.