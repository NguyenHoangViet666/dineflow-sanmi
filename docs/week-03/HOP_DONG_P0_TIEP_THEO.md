# Hợp đồng nghiệp vụ P0 tiếp theo

Các đề xuất dưới đây chuyển ERD logic thành hợp đồng thiết kế cho các bước triển khai sau tuần 3. [OpenAPI của bản chạy tuần 3](./openapi.json) · [SRS v1.1 §5, §9–10](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

## Thực đơn và trạm

| Đề xuất API | Quyền và dữ liệu | Kết quả |
| --- | --- | --- |
| `GET /api/v1/menu` | Khách đọc thực đơn công khai theo nhóm. Trả ảnh, mô tả, giá VND và từ khóa. | Giữ cấu trúc hiện có. Khi chuyển danh mục sang MySQL, cả hai client dùng bản đọc chung. |
| `GET /api/v1/management/stations` | Quản lý đọc mã, tên và cờ nhận món, cùng phiên bản của từng trạm. | Danh sách cấu hình trạm. |
| `PATCH /api/v1/management/stations/{code}` | Quản lý gửi `accepting`, `expectedVersion` và `reason`. | 200 với phiên bản mới, 409 khi dữ liệu đã đổi. Món thuộc trạm ngừng nhận vẫn có thể hiện cho khách tùy trạng thái menu. |
| `PATCH /api/v1/management/menu-items/{id}` | Quản lý gửi nhóm ẩm thực, trạm, giá hoặc trạng thái còn bán được thay đổi cùng `expectedVersion`. | 200 với mục mới, 409 nếu khác phiên bản, 422 nếu tham chiếu hoặc giá không hợp lệ. |
| `PUT /api/v1/admin/employees/{id}/stations` | Quản trị gửi danh sách `stationCodes` cho nhân viên bếp, lưu vết thay đổi. | 200 với danh sách quyền mới. Từ chối mã trạm, vai trò hoặc tài khoản không hợp lệ. |

Quản lý cấu hình sẵn trạm nhận món cho từng mục thực đơn. Nhóm ẩm thực phục vụ lọc và trình bày. Các món cùng nhóm có thể định tuyến đến các trạm khác nhau. [BRD §12](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx) · [SRS FR-CORE-004, §9.3.3](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

## Gửi order và chế biến

| Đề xuất API | Quyền và dữ liệu | Kết quả |
| --- | --- | --- |
| `POST /api/v1/waiter/sessions/{id}/order-batches` | Bồi bàn được giao phiên đang hoạt động. Header `Idempotency-Key`. Body `{expectedSessionVersion, items:[{menuItemId, note, expectedPriceVnd}]}` với một phần tử cho mỗi suất. | 201 với đợt gọi, suất và các phiếu sau commit. 200 cho lệnh đã lưu có cùng khóa và nội dung. 409 nếu phiên khóa, giá thay đổi, hết món, trạm dừng hoặc khóa trùng nội dung khác. |
| `GET /api/v1/waiter/sessions/{id}/order-batches/requests/{key}` | Bồi bàn được giao tra kết quả của một lần gửi. | 200 với kết quả đã commit hoặc 404 khi chưa có kết quả được lưu. Máy khách giữ nháp và chỉ gửi lại với khóa cũ khi thích hợp. |
| `GET /api/v1/kitchen/stations/{code}/tickets` | Nhân viên bếp được gán trạm. Lọc theo trạng thái phiếu và phân trang. | Phiếu, suất và phiên bản. 403 nếu người gọi không được gán trạm. |
| `PATCH /api/v1/kitchen/stations/{code}/items/{id}` | Nhân viên bếp thuộc trạm của suất gửi `{state,expectedVersion}`. Trạng thái tiến từ đã gửi sang đang chế biến và sẵn sàng theo quy tắc nghiệp vụ. | 200 với suất đã cập nhật. 409 nếu phiên bản hoặc chuyển trạng thái không còn hợp lệ, 404 nếu suất nằm ngoài phạm vi trạm. |
| `POST /api/v1/waiter/sessions/{id}/items/{itemId}/serve` | Bồi bàn được giao phiên gửi `{expectedVersion}` cho suất sẵn sàng. | 200 ghi thời điểm phục vụ, 409 khi trạng thái đã đổi. |
| `POST /api/v1/waiter/sessions/{id}/items/{itemId}/cancellation-requests` | Bồi bàn được giao gửi `{reason,expectedVersion}`. Lệnh ở trạng thái cần duyệt tạo yêu cầu chờ thay vì hủy ngay. | 200 khi được hủy trực tiếp hoặc 201 khi cần duyệt. 409 khi trạng thái đã đổi hoặc không cho hủy. |
| `PATCH /api/v1/management/cancellation-requests/{id}` | Quản lý gửi `{decision,reason,expectedItemVersion}`. | 200 cho quyết định được lưu. 409 khi suất đã đổi so với phiên bản làm cơ sở duyệt. |

Một lệnh nhận trạng thái hiện tại và phiên bản mong đợi. Server kiểm tra quyền trước khi đọc hoặc trả kết quả yêu cầu cũ. Order đã lưu dùng giá chốt của từng suất. Mất phản hồi không thay đổi trạng thái ở server, vì vậy client tra kết quả theo khóa trước khi quyết định gửi lại. [SRS FR-ORD-001–011, FR-KIT-001–006, AC-SRS-005–012](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

## Hóa đơn và kết thúc phiên

| Đề xuất API | Quyền và dữ liệu | Kết quả |
| --- | --- | --- |
| `POST /api/v1/waiter/sessions/{id}/billing-request` | Bồi bàn được giao gửi `{expectedVersion}`. | 200 cập nhật phiên chờ tính tiền và khóa lệnh gửi order mới. |
| `GET /api/v1/cashier/sessions/{id}/bill` | Thu ngân xem chi tiết và dòng tiền theo suất hợp lệ. | Một hóa đơn có khoản phải thu hoặc trạng thái phiên chưa/không có hóa đơn. |
| `POST /api/v1/cashier/bills/{id}/payments` | Thu ngân gửi `Idempotency-Key`, `{expectedVersion,method,tenderedVnd,transferVerified}`, dùng trường phù hợp với phương thức. | 201 trả payment, số tiền thừa nếu thu tiền mặt và trạng thái bàn chờ dọn. 200 khi trả payment đã ghi theo đúng khóa. |
| `POST /api/v1/cashier/sessions/{id}/billing-request/cancel` | Thu ngân gửi `{expectedVersion,reason}` trước khi ghi payment. | 200 mở lại thao tác gọi món, 409 khi đã thanh toán hoặc phiên không ở trạng thái phù hợp. |
| `POST /api/v1/cashier/sessions/{id}/close-without-payment` | Thu ngân gửi `{expectedVersion,reason}` khi phiên không có khoản phải thu. | 200 đóng phiên và chuyển bàn sang chờ dọn. |
| `POST /api/v1/waiter/sessions/{id}/confirm-cleaned` | Bồi bàn có quyền đối với phiên đóng xác nhận đã dọn. | 200 cập nhật bàn sẵn sàng, 409 khi phiên chưa đóng hoặc bàn chưa ở trạng thái chờ dọn. |

Bộ tính tiền sử dụng giá chốt ở thời điểm gửi món. Thanh toán tiền mặt kiểm tra tiền đưa và tính tiền thừa. Chuyển khoản dựa trên xác nhận thủ công của thu ngân trong P0. Các trạng thái và câu lệnh dựa trên SRS §8 và FR-BIL-001–007. [SRS AC-SRS-015–017](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

## Thông báo sau commit

Một luồng sự kiện nội bộ có thể dùng `GET /api/v1/events?afterId={eventId}` bằng SSE. Máy chủ kiểm tra token nhân viên và lọc phạm vi người nhận trước mỗi lần gửi dữ liệu. Mỗi bản tin có `{eventId,type,entityId,version,occurredAt}`. Nội dung cần thiết để vẽ màn hình được tải lại qua API đã kiểm soát quyền. Một bồi bàn nhận thay đổi các phiên mình được giao, nhân viên bếp nhận thay đổi phiếu của trạm được gán, lễ tân nhận cập nhật lịch và bàn, thu ngân nhận phiên chờ tính tiền. ID tăng giúp kết nối lại. Nếu máy chủ không còn đủ lịch sử từ ID được gửi, client lấy snapshot mới. [SRS FR-CORE-001–003, §10](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

