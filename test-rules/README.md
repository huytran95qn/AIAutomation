# Test rules

Mỗi file `.md` trong thư mục này là một rule test (file `README.md` được bỏ qua). Rule chỉ được áp dụng khi prompt ghi `rule:<id>`; khi đó plan phải thực hiện đúng rule đó.

## Định dạng

```markdown
---
id: ten-rule
title: Tên test case
keywords: từ khóa 1, từ khóa 2
---

## Điều kiện trước
- ...

## Các bước bắt buộc
1. [A,B] Bước cả hai thiết bị cùng làm
2. [A] Bước chỉ thiết bị A làm

## PASS khi
- ...

## Cấm
- ...

## Dọn dẹp
- [A] ...
```

- `id`: chữ thường, số và dấu `-`.
- Bắt buộc có `title`, `keywords`, `Các bước bắt buộc` và `PASS khi`. Các mục còn lại tùy chọn.
- `[A,B]` là vai trò thiết bị: A là thiết bị được `@` đầu tiên trong prompt, B là thiết bị thứ hai. Không ghi vai trò nghĩa là mọi thiết bị.
- Tiêu đề mục phải đúng chính tả. File sai định dạng sẽ bị báo lỗi, không bị bỏ qua.

## Chọn rule

Thêm `rule:<id>` vào prompt. Không ghi thì app không kiểm tra rule nào và lập plan thẳng từ yêu cầu. Muốn soạn rule mới, bấm "Soạn rule mới" ở màn hình duyệt plan.

## Điều được ép bằng code và điều do AI đánh giá

- **Code ép:** mọi bước đều có trong plan, đúng thiết bị, chạy đúng thứ tự, không có bước ngoài rule.
- **AI đánh giá từ ảnh:** bước đã đạt hay chưa, `PASS khi`, và việc tuân thủ mục `Cấm` khi thao tác.

Đổi vị trí thư mục bằng biến môi trường `ORBIT_TEST_RULES_DIR`.
