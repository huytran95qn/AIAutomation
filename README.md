# Orbit Sync Lab

Demo đồng bộ lựa chọn giữa hai giao diện điện thoại mô phỏng. Đây là hai ứng dụng web độc lập về trạng thái và kết nối, **không phải Android emulator**, không chạy ADB hay Claude.

## Kiến trúc

- `apps/desktop`: React + TypeScript + Vite + Tailwind CSS, có Sync Lab và Android monitor. `src-tauri` là cầu nối desktop với hai lệnh ADB được giới hạn quyền.
- `apps/demo-server`: Node.js, HTTP và WebSocket; giữ trạng thái trong bộ nhớ và phát thông báo đến các client.
- `crates/android-tools`: thư viện Rust liệt kê thiết bị và chụp màn hình qua ADB; các thao tác được desktop gọi trên worker thread.

Mỗi client gửi `POST /api/selection` với `selection` (`sun`, `moon`, `star`) và `source` (`device-a`, `device-b`). Server tăng `revision`, phản hồi kết quả và phát trạng thái cho tất cả client qua `/ws`. Client mới kết nối nhận snapshot hiện tại. Trạng thái sẽ đặt lại khi server khởi động lại.

## Chạy demo

Yêu cầu Node.js 18+ và pnpm. Tại thư mục gốc, chạy `pnpm install`, sau đó `pnpm dev` và mở http://localhost:1420. Chọn giá trị trong một thiết bị và nhấn **Share selection**; cả hai sẽ cập nhật qua WebSocket.

Server chỉ lắng nghe `127.0.0.1:4174`; đây là demo cục bộ, không có xác thực và không dành cho triển khai công khai. Để build giao diện dùng `pnpm build`, để chạy kiểm thử dùng `pnpm test`. Dừng các tiến trình phát triển bằng Ctrl+C.

## Desktop Tauri và Android monitor

Windows cần Rust/Cargo, công cụ build C++ MSVC, WebView2 và Android SDK Platform Tools (`adb` trong PATH). Bật USB debugging và chấp nhận cấp quyền trên thiết bị, hoặc chạy Android emulator.

1. Chạy `pnpm dev` tại thư mục gốc để bật frontend và demo server.
2. Ở terminal khác, chạy `pnpm --filter @orbit/desktop tauri dev`.
3. Mở tab **Android monitor**, làm mới danh sách, chọn thiết bị sẵn sàng và bấm **Capture selected**. Các ảnh được chụp đồng thời theo yêu cầu, không phải video trực tiếp.

Để thử build desktop chạy `pnpm --filter @orbit/desktop tauri build`; cấu hình hiện chưa đóng gói installer. Kiểm thử Rust với `cargo test --workspace`.

## Giới hạn

Sync Lab là mô phỏng web, không chạy trong Android emulator. Android monitor chỉ hỗ trợ liệt kê và chụp ảnh; chưa tích hợp Claude, điều khiển thiết bị hoặc chạy test tự động. Phiên bản desktop và kết nối ADB chưa được kiểm chứng trên máy hiện tại vì thiếu Rust/Cargo và thiết bị Android. Demo server chạy riêng, lưu dữ liệu tạm trong bộ nhớ và không dành cho môi trường production.