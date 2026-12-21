# DineFlow SANMI | Tuần 6 · Tích hợp API

[Ảnh theo trình tự thao tác](index.html) · [Nhật ký luồng chính và luồng hủy](evidence/flow.txt) · [Kịch bản tự động](flow.mjs)

## Phạm vi BRD §12 và §12.1

Các màn hình đã kết nối API từ tuần 3–5. Tuần 6 ghép các kênh vào cùng một lần chạy, giữ nguyên hợp đồng HTTP và cấu trúc MySQL. Khách dùng Customer Mobile và Customer Web. Nhân viên dùng Staff Web và Waiter Mobile. Hai ứng dụng Expo chạy bản xuất Web trên Edge. Đồng hồ nghiệp vụ được cố định lúc 18 giờ 20 ngày 22/12/2026 theo giờ Việt Nam để kiểm thử nhận bàn trước giờ hẹn 10 phút. Ngày trên phiếu là dữ liệu mô phỏng.

| Mốc | Thao tác và kết quả quan sát | Ảnh |
|---|---|---|
| W6-01 | Thực đơn 44 món. Minh An đặt 4 chỗ lúc 18 giờ 30 ngày 22/12. Tra cứu trên Web bằng mã SM-Y5MSNCNJ và số điện thoại khớp với ứng dụng. | 01–03 |
| W6-02 | Lễ tân nhận đúng bàn B03 do hệ thống phân. Phiên 1 xuất hiện trên máy bồi bàn. Web hiển thị Đã nhận bàn và ẩn nút hủy. | 04 |
| W6-03 | Gửi Bulgogi và Gà Cung Bảo. Phát lại cùng yêu cầu trả 200 sau lần đầu 201. Trạm BAR tạm ngừng khiến cả lượt Ramen và Nước khoáng bị từ chối với 409. Bản nháp vẫn còn để gửi khi mở lại. | 04b–04c |
| W6-04 | Bếp nóng, bếp mì và quầy đồ uống xử lý độc lập. Bồi bàn xác nhận từng suất. MySQL ghi 2 lượt gọi, 3 phiếu bếp và 4 suất. | 05–05b |
| W6-05 | Một hóa đơn có 4 dòng. Tổng 189.000 + 169.000 + 179.000 + 29.000 = 566.000 đồng. Giao dịch tiền mặt duy nhất nhận 1.000.000 đồng và trả lại 434.000 đồng. | 06–07 |
| W6-06 | Sau thanh toán B03 chờ dọn. Bồi bàn xác nhận đã dọn, lễ tân thấy B03 sẵn sàng. | 07b–08 |
| W6-07 | Đặt trên Web cho ngày 23/12, tra cứu và hủy SM-W2VCY17J trên ứng dụng. Web xác nhận đã hủy. Lượt đầu vẫn giữ trạng thái đã nhận bàn. | 09–11 |

Việc bật tắt BAR dùng API quản lý. Yêu cầu lặp lấy từ chính lần gửi của máy bồi bàn. MySQL có thể bỏ qua số thứ tự khi hoàn tác giao dịch, nên đợt 1 và đợt 3 trên ảnh là hai đợt được lưu. Kiểm thử đếm bản ghi và đối chiếu tổng tiền trực tiếp trước khi xóa schema QA.

## Đối chiếu kết quả

- [Backend](evidence/automated-tests.txt) đạt 52/52, gồm hai ca nhập dữ liệu SQLite cũ vào MySQL. [Trạng thái cục bộ](evidence/state-tests.txt) đạt 15/15.
- [Kiểm tra bản dựng](evidence/build-results.txt) đạt 8/8, gồm hai bước kiểm tra kiểu, lint, build Staff Web và bốn bản xuất Expo.
- [Ảnh hồi quy](evidence/regression) lưu 49 ảnh. Sáu nhóm kiểm thử trình duyệt đạt 49/49, gồm 10 ca khách, 7 ca bồi bàn, 6 ca nhân viên, 9 ca trạng thái khách, 7 ca phiên nhân viên và 10 ca bản nháp máy tính bảng.
- 7/7 mốc tuần 6 thuộc cùng một kịch bản liên thông. 15 ảnh được đánh số theo trình tự. Không cộng các mốc, số ảnh và số bước build thành số ca kiểm thử.

## Chạy lại

1. Từ thư mục gốc, chuẩn bị Node.js 24, npm, Microsoft Edge, Chrome, MySQL 9.2 và các phụ thuộc theo [hướng dẫn kiểm thử tuần 5](../week-05/README.md). Cần nạp được `playwright-core`.
2. Đặt `SANMI_MYSQL_TEST_URL` cho máy chủ QA với tiền tố schema `sanmi_test` và quyền tạo, xóa schema thử nghiệm. Có thể dùng `SANMI_QA_ENV` trỏ tới tệp môi trường ngoài Git. Giữ trống các cổng 5001–5003, 5173, 8081 và 8082.
3. Chạy `npm run test:week6`. Trình chạy xuất các bản Web và gói Android, chạy hồi quy rồi chạy bảy mốc liên thông. Xem đường dẫn thư mục tạm được in khi khởi động. Ảnh và nhật ký mới nằm trong `evidence` của lần chạy đó. Mã đặt bàn sẽ thay đổi.
4. Để chạy riêng `node docs/week-06/flow.mjs`, đặt thêm `STAFF_WEB`, `CUSTOMER_WEB`, `WAITER_WEB` tới ba thư mục Web đã xuất và `SANMI_EVIDENCE` tới thư mục mới. Ba cổng API tương ứng 5001, 5003, 5002 cùng dùng chung dịch vụ và schema. Máy chủ thử nghiệm đóng sau mỗi lần chạy.

Lần lưu minh chứng này chạy bộ hồi quy và kịch bản liên thông riêng trên cùng các bản Web. Hai gói Android được xuất thành công. Chưa chạy tuần 6 trên thiết bị Android hoặc tạo APK.
