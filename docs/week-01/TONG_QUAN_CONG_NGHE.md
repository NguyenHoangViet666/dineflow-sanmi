# Tổng quan công nghệ đa nền tảng cho DineFlow / SANMI

## Bối cảnh

SRS xác định ứng dụng Mobile **bồi bàn trên tablet** là phần trọng tâm. Khách hàng dùng Web responsive để xem thực đơn và đặt bàn. Lễ tân, bếp, thu ngân, quản lý nhà hàng và quản trị hệ thống dùng Web theo vai trò. Backend phục vụ **một nhà hàng duy nhất**.

## So sánh lựa chọn

| Tiêu chí | React Native + Expo | Flutter | Native Android |
|---|---|---|---|
| Ngôn ngữ phát triển | JavaScript/TypeScript | Dart | Kotlin/Java |
| Mục tiêu Android/iOS | Có | Có | Chủ yếu Android |
| Phù hợp đội dùng React/Node | Rất cao | Cần thêm Dart | Phải học thêm native |
| Tổ chức giao diện | React components | Flutter widgets | Android UI toolkit |
| Mức độ triển khai cho thực tập | Phù hợp khi dùng Expo | Khả thi | Lệch trọng tâm cross-platform |
| Đánh đổi | Phụ thuộc tương thích SDK/thư viện native | Thêm toolchain Dart/Flutter | Cần duy trì code cho iOS riêng |

Đây là **đánh giá định tính theo phạm vi đề tài**, không phải kết quả benchmark hiệu năng.

## Quyết định kỹ thuật khởi đầu

- **Mobile P0:** React Native + Expo + TypeScript, chạy thử ưu tiên Android tablet.
- **Web khách hàng:** React + Vite + TypeScript.
- **Web nhân viên:** React + Vite + TypeScript, chia UI theo quyền tại từng workspace.
- **API khởi đầu:** Node.js; các module và thư viện backend cuối cùng quyết định ở bước kiến trúc/API Contract.
- **Kết nối:** HTTP API; realtime, giao dịch, xác thực và cơ sở dữ liệu sẽ được thiết kế sau.
- **Quản lý mã nguồn:** Git, repository GitHub riêng cho DineFlow.

Không áp đặt việc dùng cơ sở dữ liệu, ORM, quản lý state hay thư viện realtime nào ở tuần 1.

## Môi trường trên Windows

- Node.js LTS đủ mới cho React Native/Vite, npm, Git, VS Code.
- Android Studio + SDK + AVD nếu cần emulator; có thể thử trên thiết bị Android thật.
- Expo CLI qua `npx`; Vite qua `npm create vite@latest`; không cần cài React Native CLI toàn cục.
- Dùng `npm run env:check` trong bộ khung để rà lại môi trường.

## Tài liệu nguồn chính thức

- https://reactnative.dev/docs/set-up-your-environment
- https://docs.expo.dev/more/create-expo/
- https://docs.expo.dev/build/setup/
- https://docs.flutter.dev/resources/architectural-overview
- https://vite.dev/guide/

**Giới hạn:** phiên bản Expo và Vite được script chính thức tải trên máy người dùng khi bootstrap, sau đó lưu `package-lock.json`. Không tuyên bố đã hoàn thành việc cài SDK hay chạy app trên Windows chỉ từ tài liệu.
