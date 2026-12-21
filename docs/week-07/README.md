# DineFlow SANMI tuần 7

[Thư viện minh chứng ngoại tuyến](index.html) · [Kịch bản kiểm thử liên thông](live.mjs) · [Kết quả đo trên trình duyệt](evidence/live.txt)

## Phạm vi theo BRD mục 12

Kiểm tra Customer Mobile trên màn hình điện thoại, Waiter Mobile trên màn hình máy tính bảng, đồng bộ phiếu theo trạm và thông báo từng suất hoàn tất. Mục tiêu NFR-PERF-003 là hiển thị thay đổi trong 3 giây khi kết nối ổn định. Thông báo hiện trong ứng dụng nhân viên đang mở. Khách xem trạng thái bằng cách tra cứu hoặc trở lại màn hình chi tiết theo FR-RES-004/008.

## Cách đồng bộ theo FR-CORE-002 và R-34

Máy chủ ghi thay đổi nghiệp vụ và nhật ký trong cùng giao dịch InnoDB. Các màn hình lấy trạng thái đã xác nhận theo chu kỳ 1,2 giây. Đây là cơ chế hỏi định kỳ qua HTTP. Không cần kết nối WebSocket, dịch vụ gửi thông báo nền hay migration mới. Tốc độ hiển thị còn phụ thuộc vào thời gian phản hồi của mạng và máy chủ.

```mermaid
sequenceDiagram
    participant B as Bồi bàn
    participant A as API và MySQL
    participant K as KDS theo trạm
    B->>A: Gửi đợt món với mã yêu cầu
    A->>A: Lưu đợt, phiếu, suất và xác nhận giao dịch
    K->>A: Đọc phiếu của trạm được phân công
    A-->>K: Phiếu và sự kiện OrderBatchSubmitted
    K->>A: Chuyển từng suất sang preparing rồi ready
    A->>A: Kiểm tra phiên bản và ghi nhật ký trong giao dịch
    B->>A: GET /api/v1/waiter/live
    A-->>B: Danh sách bàn và sự kiện của suất đang phụ trách
    B->>A: Xác nhận phục vụ một suất
    A-->>B: Lần đọc sau chỉ còn các suất chưa xử lý
```

### Giao diện API

- `GET /api/v1/kitchen/stations/{code}/tickets` giữ trường tickets và bổ sung events theo phiếu còn hiệu lực. OrderBatchSubmitted có eventId gắn với mã phiếu, entityId là mã đợt, version là 1 cho sự kiện tạo, stationCode và occurredAt. API kiểm tra phân công trước khi đọc. KDS tải lại trạm đang mở và bỏ phiếu đã xử lý xong.
- `GET /api/v1/waiter/live` yêu cầu Bearer token của bồi bàn. Máy chủ trả sessions và events trong cùng lần đọc nhất quán. Mỗi sự kiện gồm eventId từ staff_actions, type, entityId là mã suất, version hiện tại, occurredAt theo UTC, sessionId, tableCode, stationCode và name. Tài khoản chưa xác thực nhận 401, sai vai trò nhận 403. Khi đổi bồi bàn, tài khoản cũ không còn nhận bàn và sự kiện đó.
- OrderItemPreparing cho biết bếp bắt đầu chế biến. OrderItemReady và OrderItemNeedsResolution hiện thông báo có mã bàn, mã suất và tên món. Khi đang chờ duyệt hủy, suất tạm rời danh sách thông báo. Nếu đã phục vụ hoặc đã hủy, suất không còn xuất hiện. Máy bồi bàn thay toàn bộ danh sách theo trạng thái mới, dùng eventId làm khóa hiển thị nên đọc lặp không tạo thêm thông báo.
- Khi mất mạng, máy bồi bàn ẩn cảnh báo món cũ và báo lỗi kết nối. Ứng dụng đọc lại khi trở về nền trước hoặc khi có mạng trên Web. Việc tải lại không tự gửi món hay xác nhận phục vụ. Lễ tân, thu ngân và quản lý cũng cập nhật định kỳ khi trang đang hiển thị.

## Cách kiểm tra lại

Chuẩn bị Node.js 24, MySQL 9.2 riêng cho QA, Edge, Chrome và playwright-core theo [hướng dẫn tuần 5](../week-05/README.md). Đặt SANMI_MYSQL_TEST_URL với tiền tố schema sanmi_test, hoặc nạp từ tệp riêng ngoài kho qua SANMI_QA_ENV. Giữ trống các cổng 5001–5003, 5173, 8081 và 8082. Chạy `npm run test:week7` ở thư mục gốc. Bộ kiểm thử tạo rồi xóa schema riêng cho từng nhóm và in đường dẫn thư mục kết quả tạm. Thử trên Android là bước riêng.

- W7-01 đến W7-03 nằm trong [kiểm thử nghiệp vụ](../../services/api/test/dining.test.mjs). Kiểm tra nhiều trạm, thông báo lặp, phạm vi quyền, đổi người phụ trách và hoàn tác giao dịch.
- W7-04 đến W7-07 dùng hai phiên Edge độc lập. Mốc bắt đầu đo đặt trước lệnh ghi HTTP và mốc kết thúc khi phần tử hiển thị. Bài thử dùng API tạo dữ liệu và chuyển trạng thái bếp. Trình duyệt tự nhận thay đổi, không bấm Làm mới.
- W7-08 tạo 20 phiên đăng nhập riêng cho cùng một tài khoản bồi bàn rồi gửi đồng thời 20 yêu cầu đọc. P95 lấy phần tử thứ 19 trong 20 thời gian đã sắp tăng dần. Phép đo này chỉ áp dụng cho một đợt đọc cục bộ, không đại diện cho tải kéo dài hoặc 20 máy vật lý.


## Kết quả tự động trên MySQL

| Phạm vi | Kết quả | Nhật ký |
|---|---|---|
| Máy chủ, gồm 3 ca mới W7-01 đến W7-03 | 55/55 | [API](evidence/automated-tests.txt) |
| Trạng thái cục bộ | 15/15 | [Trạng thái](evidence/state-tests.txt) |
| Kiểm tra kiểu, lint, build và xuất Expo | 8/8 | [Bản dựng](evidence/build-results.txt) |
| Giao diện khách, bồi bàn và nhân viên | 23/23 | [Khách](evidence/customer-results.txt), [bồi bàn](evidence/waiter-results.txt), [nhân viên](evidence/staff-results.txt) |
| Khôi phục biểu mẫu, phiên và bản nháp | 26/26 | [Khách](evidence/guest-state.txt), [nhân viên](evidence/staff-state.txt), [tablet](evidence/tablet-state.txt) |
| Luồng liên thông tuần 6 | 7/7 mốc | [Đặt bàn đến dọn bàn](evidence/integration.txt) |
| Đồng bộ và tải đồng thời tuần 7 | 5/5 mốc | [Đo thời gian](evidence/live.txt) |

Trên Edge, phiên B03 xuất hiện sau 168 ms, phiếu bếp nóng sau 859 ms và thông báo Bulgogi sẵn sàng sau 106 ms. Cả ba mẫu dưới 3 giây. Khi mất kết nối, Ramen hoàn tất ở trạm khác. Kết nối lại cho thấy đúng hai thông báo. Phục vụ Bulgogi xong chỉ còn Ramen. Trong phép thử 20 phiên, P95 là 90 ms, tối đa 91 ms.

Lần đầu chạy đồng thời giả lập và trình duyệt, máy thiếu bộ nhớ và bài thử tải thực đơn bị quá thời gian. Sau khi tách giả lập, em chạy lại toàn bộ nhóm trình duyệt bằng đúng các bản Web vừa xuất. Các số liệu trên lấy từ lần chạy đã hoàn thành. Nhật ký flow.txt và integration.txt cùng ghi một kịch bản, không tính hai lần.

## Kiểm tra Android riêng

Một giả lập Android API 36 chạy Expo Go 58.0.6, lần lượt ở cấu hình điện thoại 720 × 1520 mật độ 300 dpi và tablet 1280 × 800 mật độ 160 dpi. Đây là hai lượt chạy trên cùng giả lập. Không dùng thiết bị vật lý, không đo độ trễ Android bằng đồng hồ của giả lập. Thời gian trong nhật ký máy chủ là UTC.

| Mốc | Thao tác và kết quả | Ảnh Android |
|---|---|---|
| A01 | Customer Mobile mở trang chủ và tải thực đơn 44 món. | 01–02 |
| A02 | Khách xem lại và đặt 4 chỗ lúc 18 giờ 30 ngày 22/12/2026. Tra cứu qua API trả đúng mã SM-T9E1W2EZ và trạng thái confirmed. | 03–04 |
| A03 | Bồi bàn đăng nhập, thấy B03 và chọn Kimchi jjigae cùng Bulgogi. | 05–06 |
| A04 | Bồi bàn gửi đợt 328.000 đồng. Suất 1 thuộc NOODLE, suất 2 thuộc HOT. | 07–08 |
| A05 | Cả hai trạm bắt đầu chế biến. HOT hoàn tất trước. Máy tự báo Bulgogi sẵn sàng, Kimchi jjigae vẫn đang chế biến. | 09 |
| A06 | Đưa ứng dụng về nền. NOODLE hoàn tất. Mở lại từ ứng dụng gần đây, cả hai thông báo hiện đúng một lần mỗi suất. | 10 |
| A07 | Bồi bàn xác nhận phục vụ suất 2. Chỉ còn thông báo suất 1. MySQL ghi suất 2 served phiên bản 4 và suất 1 ready phiên bản 3. | 11–12 |

[Phản hồi tra cứu đã lược thông tin liên hệ](evidence/android-booking.json) · [Sự kiện và trạng thái từng suất trong MySQL](evidence/android-mysql.txt)

Để tái hiện, chạy API trên cơ sở QA riêng, nạp tài khoản thử và dùng adb reverse cho cổng API cùng cổng Metro. Đặt EXPO_PUBLIC_API_URL trỏ đến API qua loopback trước khi mở Expo Go. Lượt đặt điện thoại và phiên khách vãng lai B03 là hai tình huống độc lập. Tạo B03 cho bốn khách qua tài khoản lễ tân và giao cho bồi bàn thử. Trên tablet thao tác theo A03–A07. Thay đổi trạng thái tại hai trạm bằng API có quyền bếp, truyền đúng phiên bản từng suất. Không bấm Làm mới ở A05 và A06.

Bộ minh chứng gồm 12 ảnh Android, 5 ảnh đồng bộ trên Edge và 64 ảnh hồi quy. Các ảnh có tiền tố w5 trong thư mục regression giữ tên kịch bản cũ và được chụp lại ở tuần 7.
