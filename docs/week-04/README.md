# DineFlow SANMI tuần 4

Mục 12 của [BRD v1.2](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx) yêu cầu giao diện thao tác được. Đối chiếu [Screen Flow v1.1](../week-02/SCREEN_FLOW.docx) và [SRS v1.1](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx). Bản chạy kết nối các màn hình qua API và MySQL. Tất cả dữ liệu dùng để kiểm tra đều là dữ liệu mẫu.

- [Hướng dẫn cấu hình và khởi động](../../README.md)
- [Hợp đồng các thao tác tuần 4](API.md) bổ sung cho [API tuần 3](../week-03/openapi.json). Lấy trạng thái phiên, chi tiết bồi bàn, trạng thái bàn và mã bản chạy theo bản tuần 4.
- [Kết quả và ảnh minh chứng](KET_QUA_NGHIEM_THU.md)
- [Xem 37 ảnh theo vai trò và mở 8 nhật ký](index.html)
- [Kiểm thử tự động tuần 4](../../services/api/test/dining.test.mjs)

## Kịch bản chạy thử theo vai trò

Chọn database demo riêng. Đặt `SANMI_MYSQL_URL`, `SANMI_DEMO_PASSWORD` từ 12 đến 128 ký tự trước khi chạy `npm.cmd run dev:api`. Chạy thêm `npm.cmd run dev:staff` và các lệnh Expo trong README. Mở Web nội bộ bằng các hồ sơ trình duyệt riêng hoặc đăng xuất khi chuyển vai trò. Sau thay đổi từ thiết bị khác, làm mới dữ liệu để đối chiếu.

1. Khách chọn món theo nhóm trên Android hoặc Web, đặt bàn cho 4 người trong ngày. Tra cứu ở kênh còn lại bằng mã và số điện thoại. Thử hủy với một lượt đặt riêng. Nếu đã ngoài giờ đặt, dùng khách vãng lai ở bước 2.
2. Đăng nhập `receptionist`. Lọc lịch, chọn lượt đặt và tiếp nhận khách hoặc mở phiên vãng lai. Giao cho An (`waiter`). Bình (`waiter2`) chỉ xem các phiên được giao cho mình.
3. Trên ứng dụng bồi bàn, chọn phiên, lập đợt gọi gồm Bulgogi, Gà Cung Bảo, Ramen và nước khoáng. Ghi chú riêng cho từng suất, xem lại và xác nhận. Thêm đợt thứ hai. Mỗi đợt chỉ xuất hiện trên KDS sau khi API lưu thành công.
4. Dùng `kitchen` mở từng trạm. Bếp nóng nhận hai món đầu, bếp mì và súp nhận Ramen, quầy đồ uống nhận nước khoáng. Bắt đầu rồi hoàn tất từng suất. Tài khoản `kitchen2` chỉ có quyền bếp nóng. Bồi bàn làm mới và đánh dấu đã phục vụ từng suất đã giao.
5. Dùng `manager` theo dõi bàn, đợt gọi và ngoại lệ. Thử đổi giá món đã gửi để kiểm tra giá chốt. Dừng nhận món mới ở một trạm rồi thử gửi đợt có món thuộc trạm đó. Mở lại trạm sau khi kiểm tra. Thử hủy suất đang chế biến từ tablet và duyệt hoặc từ chối tại Web quản lý.
6. Dùng `cashier` yêu cầu tính tiền. Khi còn món chưa xử lý, hóa đơn chưa được lập. Xử lý nốt các suất, đối chiếu tiền trên một hóa đơn. Thử nhập thiếu, sau đó nhập đủ tiền và đối chiếu tiền thừa. Chạy phiên riêng cho xác nhận chuyển khoản thủ công. Đây là ghi nhận trong ứng dụng, không kết nối ngân hàng. Trước thanh toán có thể hủy yêu cầu kèm lý do để gọi thêm.
7. Sau khi phiên đóng, kiểm tra bàn chờ dọn trên Web lễ tân. Bồi bàn được giao xác nhận dọn xong rồi kiểm tra lại ở lễ tân. Thử phiên chưa phát sinh khoản thu và đóng kèm lý do.

## Dữ liệu và ràng buộc

[Migration 003](../../services/api/src/migrations/mysql/003-service.sql) bổ sung các bảng InnoDB. API khởi tạo món từ thực đơn HTML một lần cho từng mã món chưa có. Lần khởi động sau giữ nguyên giá, tình trạng bán và trạm đã lưu. Thông tin trình bày và ảnh dùng danh mục gốc của Web.

```mermaid
erDiagram
  dining_sessions ||--o| service_state : "trạng thái và phiên bản"
  dining_sessions ||--o{ order_batches : "đợt gọi"
  order_batches ||--|{ kitchen_tickets : "một phiếu mỗi trạm"
  kitchen_stations ||--o{ kitchen_tickets : "nhận"
  kitchen_stations ||--o{ menu_items : "mặc định"
  kitchen_stations ||--o{ station_assignments : "phân công"
  employees ||--o{ station_assignments : "được giao"
  kitchen_tickets ||--o{ order_items : "suất hiện tại"
  menu_items ||--o{ order_items : "chốt tên và giá"
  order_items ||--o{ cancellation_requests : "đề nghị hủy"
  dining_sessions ||--o| bills : "tổng hợp"
  bills ||--|{ bill_lines : "dòng hóa đơn"
  order_items ||--o| bill_lines : "tính một lần"
  bills ||--o| payments : "thanh toán"
  bills ||--o{ complaints : "khiếu nại"
```

- Phiên tuần 3 chưa có hàng trong `service_state` được đọc là đang phục vụ, phiên bản 1. Phiên chờ dọn tiếp tục chiếm bàn đến khi bồi bàn xác nhận. Khi đã dọn, lịch cũ không cản nhận khách mới. Lịch đặt khác vẫn được kiểm tra.
- Các lệnh ghi nghiệp vụ chạy trong giao dịch có khóa hàng `schedule_lock` cùng với phân bàn. Cách này ưu tiên tính nhất quán cho bản demo một nhà hàng, tuần 4 chưa đánh giá tải sản xuất. Mỗi lệnh kiểm tra vai trò, đối tượng và phiên bản liên quan. Đọc chi tiết theo ảnh chụp nhất quán của giao dịch.
- Đổi trạm chỉ khả dụng cho suất chưa chế biến. Mã phiếu cũ, phiếu mới, người thao tác, lý do và thời điểm có trong `staff_actions`. Hủy suất đang chế biến, sẵn sàng hoặc cần xử lý phải có quản lý duyệt. Khóa thao tác trên suất đang chờ duyệt.
- Khi khách yêu cầu tính tiền, phiên ngừng nhận đợt mới. Suất được phép chuyển đến trạng thái cuối. Hóa đơn lập khi còn ít nhất một suất đã phục vụ và mọi suất khác đã xử lý. Hủy yêu cầu trước thanh toán làm mất hiệu lực hóa đơn tạm. Lần tính lại thay phiên bản và tính lại từng dòng. Không lập hóa đơn bằng 0.
- Khóa chống lặp của đợt gọi gắn với phiên, của thanh toán gắn với thu ngân. Một hóa đơn chỉ có tối đa một giao dịch thu. Giá được sao chép vào từng suất. Nhật ký và thay đổi dữ liệu được lưu cùng giao dịch.

## Phạm vi còn lại

Bản nháp order trong tuần 4 giữ trong bộ nhớ khi màn hình còn hoạt động. Tuần 5 kiểm tra lưu cục bộ, khôi phục sau khi đóng ứng dụng và quản lý trạng thái. Các bước tiếp sau gồm mở rộng tích hợp, đồng bộ thời gian thực, kiểm thử trên thiết bị vật lý, đo tải, đóng gói và triển khai thử. Màn hình quản lý tuần 4 tập trung theo dõi ca, món, trạm và duyệt hủy. Cấu hình sâu về giờ, bàn, tài khoản và phân công trạm chưa nằm trong bộ thao tác đã nghiệm thu.
