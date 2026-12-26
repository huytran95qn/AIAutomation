---
id: sync-cycle-smartthings-dryer
title: Đồng bộ cycle máy sấy giữa hai thiết bị qua SmartThings
keywords: SmartThings, đồng bộ cycle máy sấy, send to dryer, máy sấy QA, đồng bộ hai thiết bị
---

## Điều kiện trước
- Thiết bị A và B đã cài ứng dụng SmartThings và có kết nối mạng
- Máy sấy có tên "dryer QA 2612" tồn tại và có thể truy cập bằng tài khoản SmartThings trên cả hai thiết bị

## Các bước bắt buộc
- [A,B] Mở SmartThings trên thiết bị A và thiết bị B, đăng nhập và vào thiết bị máy sấy có tên "dryer QA 2612".
- [A] Trên thiết bị A, vào màn hình cycle, chọn một cycle khác với cycle đang chọn, sau đó thoát ra khỏi màn hình cycle.
- [A] Trên thiết bị A, nhấn "Send to dryer" để gửi dữ liệu cycle tới máy sấy.
- [A,B] Quan sát màn hình thiết bị A và thiết bị B xem tên cycle hiển thị đã được cập nhật theo cycle vừa chọn trên A hay chưa.

## PASS khi
- Trên thiết bị A, sau khi nhấn "Send to dryer", màn hình hiển thị cycle đã chọn và không báo lỗi gửi.
- Trên thiết bị B, tên cycle hiển thị trên màn hình máy sấy "dryer QA 2612" khớp với cycle đã chọn trên thiết bị A.
- Thiết bị A và B cùng hiển thị một tên cycle tại thời điểm quan sát.

## Cấm
- Không bắt đầu (start) chu trình sấy trên máy sấy.
- Không xóa hoặc gỡ máy sấy "dryer QA 2612" khỏi tài khoản SmartThings.
- Không đặt lại (factory reset) thiết bị A hoặc B.
- Không đăng xuất tài khoản SmartThings trên thiết bị A hoặc B.
- Không thay đổi cài đặt máy sấy hoặc tài khoản ngoài cycle được nêu trong bước kiểm thử.

## Dọn dẹp
- [A] Trước bước 2, ghi lại cycle đang chọn ban đầu trên máy sấy. Nếu test đã đổi cycle, chọn lại cycle ban đầu trên thiết bị A, thoát màn hình cycle và nhấn "Send to dryer" để khôi phục.
