# Checklist và minh chứng thực tập Tuần 1

Đề tài DineFlow xây dựng hệ thống quản lý nhà hàng SANMI. Tuần 1 gồm khảo sát bài toán, tìm hiểu phát triển Mobile đa nền tảng, chuẩn bị môi trường và khởi tạo repository Git.

## Hồ sơ và mã nguồn

- [x] Xác định bài toán, mô hình một nhà hàng SANMI và phạm vi nghiệp vụ. [BRD FINAL](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx)
- [x] Đặc tả yêu cầu, tác nhân, UML và ERD logic. [SRS](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)
- [x] So sánh các lựa chọn và chọn React Native + Expo cho Mobile, React + Vite cho Web và Node.js cho API. [Ghi chú công nghệ](TONG_QUAN_CONG_NGHE.md) · [Báo cáo khảo sát](Bao_cao_khao_sat_cong_nghe_Tuan1_DineFlow_SANMI_Nguyen_Hoang_Viet.docx)
- [x] Khôi phục bộ khung từ `DineFlow_SANMI_Bo_Khung_Tuan1_Sach.zip`. Bộ khung có API Node.js, hai smoke test, giao diện mẫu, script khởi tạo và cấu hình môi trường mẫu.

## Kiểm tra trên Windows ngày 18/11/2026

- [x] Xác nhận VS Code 1.146.0, Node.js 24.13.0, npm 11.6.2 và Git 2.52.0.windows.1 bằng lệnh kiểm tra phiên bản và `npm run env:check`.
- [x] Xác nhận Java 17.0.20.1, Android SDK có API 35/36, ADB 1.0.41 và Android Emulator 36.3.10.0 qua đường dẫn trong `ANDROID_HOME`.
- [x] Mở app bồi bàn trên thiết bị Android thật bằng Expo Go qua Wi-Fi. Metro tạo bundle Android thành công. Người thực hiện xác nhận nút **Check backend** báo kết nối thành công trên điện thoại.
- [x] Chạy `npm run bootstrap` để tạo ba ứng dụng, cài dependencies và lưu `package-lock.json`.
- [x] Chạy `npm run test:smoke`, đạt 3/3 ca gồm kiểm tra CORS cho Expo Web. API tại `http://localhost:5000` trả HTTP 200 ở `GET /healthz` và `GET /api/v1/info`. [Kết quả terminal Windows](evidence/windows-api.txt)
- [x] Build production thành công cho hai Web. Mở Web khách hàng tại `http://localhost:5173` và Web nhân viên tại `http://localhost:5174`. Cả hai gọi `/healthz` và `/api/v1/info` với HTTP 200, hiển thị tên SANMI và trạng thái API, đồng thời hiển thị trạng thái mất kết nối khi gặp lỗi kết nối API. [Web khách hàng](evidence/customer-web.png) · [Web nhân viên](evidence/staff-web.png)
- [x] Khởi chạy Metro bằng `npm run dev:mobile`. Manifest Android dành cho Expo Go trả HTTP 200 qua mạng LAN.
- [x] Mở giao diện bồi bàn qua Expo Web trong Microsoft Edge. Trang tải với HTTP 200. Nút kiểm tra kết nối gọi cả hai endpoint với HTTP 200 và hiển thị `API: ok · SANMI (v1)`. [Giao diện bồi bàn trên Expo Web](evidence/waiter-expo-web.png)
- [x] Khởi tạo Git cục bộ với nhánh `main`.
- [x] Tạo commit bộ khung trên nhánh `main` và lưu trên [repository GitHub riêng tư](https://github.com/NguyenHoangViet666/dineflow-sanmi/tree/main).

Tài liệu khảo sát mô tả nghiệp vụ của nhà hàng SANMI giả định. Kết quả Android được ghi theo xác nhận trên thiết bị thật. Ảnh của app bồi bàn trong hồ sơ là ảnh kiểm chứng Expo Web.

## Tiêu chí hoàn thành tuần 1

Hồ sơ khảo sát và lựa chọn công nghệ đã có. Phần triển khai được xác nhận khi API, hai Web và app Mobile chạy được trên môi trường kiểm thử, các giao diện gọi được API và GitHub có commit của bộ khung. Thiết kế cơ sở dữ liệu vật lý, API contract và triển khai nghiệp vụ thuộc các giai đoạn tiếp theo.
