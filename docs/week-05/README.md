# Tuần 5 · Trạng thái và dữ liệu cục bộ

Theo [BRD v1.2, mục 12](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx), tuần 5 tập trung vào trạng thái màn hình khách, kiểm tra biểu mẫu, đăng nhập nhân viên, quản lý phiên và bản nháp gọi món trên tablet. Các luồng dưới đây đối chiếu [SRS v1.1](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx) và [Screen Flow v1.1](../week-02/SCREEN_FLOW.docx).

**Xem nhanh** · [Ảnh chụp và nhật ký](index.html) · [Kết quả nghiệm thu](KET_QUA_NGHIEM_THU.md) · [Thay đổi API](API.md) · [Cấu hình dự án](../../README.md)

## Những gì có thể trình diễn

1. Mở [Đặt bàn trên Web](http://127.0.0.1:5000/home/dat-ban.html), nhập số điện thoại ngắn và chọn giờ đến. Sau khi sửa lỗi, tải lại cùng thẻ. Biểu mẫu trở lại đủ năm trường. Bước **Kiểm tra thông tin** chưa tạo lượt đặt.
2. Mở [ứng dụng khách trên trình duyệt](http://localhost:8082), lọc một món, chuyển sang trang chủ rồi quay lại. Thử điền đặt bàn, chọn **Bỏ thông tin** rồi **Tiếp tục nhập**. Trên Android có thể dùng phím Quay lại.
3. Đăng nhập [Web nhân viên](http://localhost:5174) bằng đúng tài khoản lễ tân của môi trường đang chạy. Tải lại trang và quan sát ứng dụng kiểm tra phiên. Đăng xuất rồi tải lại để kiểm tra quyền đã bị thu hồi. Chỉ thay mật khẩu trong cơ sở thử nghiệm riêng.
4. Dùng tài khoản bồi bàn mở [tablet trên trình duyệt](http://localhost:8081), chọn bàn đã giao và thêm hai suất có ghi chú khác nhau. Quay về danh sách, tải lại rồi mở đúng bàn. Số suất chưa gửi hiện trên thẻ bàn. Tổng tạm tính của phiên chỉ gồm các suất đã được máy chủ ghi nhận. Khi còn bản nháp, bồi bàn cần xử lý bản nháp trước khi yêu cầu tính tiền.
5. Đối chiếu [ảnh mất mạng](evidence/android-tablet-offline.png), [màn hình sau khi mở lại](evidence/android-tablet-reopened.png) và [kết quả tra cứu](evidence/android-tablet-resolved.png) với hai lần thử độc lập trong [nhật ký ngày 14/12](evidence/android-mysql.txt) và [ngày 15/12](evidence/android-recovery.txt). Không ngắt máy chủ dùng chung để thử lỗi mạng.

Các liên kết cục bộ cần các dịch vụ tương ứng trong [hướng dẫn chạy](../../apps/README.md). Cần dùng lại cùng địa chỉ Web và API để nhìn thấy dữ liệu đã lưu. Hai tên máy `localhost` và `127.0.0.1` có vùng lưu khác nhau.

## Luồng 1 · Khách hàng

FR-RES-001 đến FR-RES-005, FR-RES-008, AC-SRS-021, AC-SRS-023 và NFR-USE-003.

```mermaid
flowchart TD
  A["Tải lịch đặt bàn"] --> B["Nhập hoặc khôi phục biểu mẫu"]
  A -->|Mất kết nối| R["Báo lỗi và cho tải lại"]
  R --> A
  B -->|Dữ liệu sai hoặc giờ đã qua| B
  B -->|Đủ năm trường| C["Xem lại thông tin"]
  B -->|Xác nhận bỏ| D["Xóa thông tin chưa gửi"]
  C -->|Sửa hoặc hết giờ| B
  C -->|Xác nhận| E["Lưu nội dung và mã yêu cầu trước khi gửi"]
  E -->|Lưu lỗi| C
  E -->|Gửi cho API| F{"Kết quả"}
  F -->|Có mã đặt bàn| G["Hiện kết quả và xóa bản nháp"]
  F -->|Hết bàn hoặc dữ liệu sai| B
  F -->|Không rõ đã ghi hay chưa| H["Chờ xác nhận và giữ mã cũ"]
  A -->|Tìm thấy yêu cầu dở dang| H
  H -->|Khách bấm thử lại cùng nội dung và mã| E
  G -->|Trở lại phiếu trong ứng dụng| I["Đọc lại trạng thái từ API"]
```

- Web nhớ nhóm món, từ khóa và bộ lọc còn bán trong thẻ. Ứng dụng khách giữ lựa chọn khi chuyển màn hình. Lỗi tra cứu được gắn với mã và số điện thoại tương ứng.
- Kiểm tra tên, số điện thoại, ngày, giờ và số khách trước khi xem lại. Kiểm tra lần nữa khi gửi mới theo giờ Việt Nam. Yêu cầu chưa rõ kết quả được thử lại bằng chính mã cũ dù khung giờ ban đầu đã qua. API quyết định kết quả.
- Thời hạn 24 giờ là lựa chọn triển khai cho dữ liệu chưa gửi. Ứng dụng kiểm tra tuổi dữ liệu khi khôi phục. Mã đang chờ đối chiếu cần được giữ đến khi xác định kết quả trong phạm vi lưu trữ còn tồn tại. Không có tác vụ tự đặt bàn khi mạng trở lại.

## Luồng 2 · Phiên đăng nhập nhân viên

FR-ADM-002 đến FR-ADM-004, AC-SRS-013, AC-SRS-014 và NFR-SEC-002 đến NFR-SEC-004.

```mermaid
flowchart TD
  A["Mở Web nhân viên hoặc tablet"] --> B{"Có mã phiên đã lưu?"}
  B -->|Không| C["Đăng nhập"]
  B -->|Có| D["Kiểm tra phiên với máy chủ"]
  D -->|Mất kết nối| E["Ẩn dữ liệu và chờ thử lại"]
  E -->|Thử lại| D
  E -->|Đổi tài khoản| C
  C -->|Cần đổi mật khẩu| F["Đổi mật khẩu và thu hồi phiên cũ"]
  F --> C
  C -->|Sai lần thứ năm| G["Tạm khóa 15 phút"]
  G -->|Hết hạn khóa| C
  C -->|Hợp lệ| H{"Đúng vai trò?"}
  D -->|Hợp lệ| H
  D -->|Hết hạn hoặc bị thu hồi| C
  H -->|Không| C
  H -->|Có| I["Mở đúng màn hình công việc"]
  I -->|Đăng xuất hoặc hết hạn| C
```

Web nhân viên chấp nhận lễ tân, bếp, quản lý và thu ngân. Tablet chấp nhận bồi bàn. Khi ứng dụng đang mở trở lại từ nền, máy chủ kiểm tra phiên. Nếu đang làm việc và mất mạng, người dùng có thể tiếp tục sửa các suất đã tải. Khi mở ứng dụng từ đầu, phải xác minh quyền qua mạng trước khi hiển thị dữ liệu. Thời hạn đăng nhập là 12 giờ tính từ khi cấp. Tải lại không gia hạn.

## Luồng 3 · Bản nháp gọi món theo phiên phục vụ

FR-ORD-001, FR-ORD-002, FR-ORD-004 đến FR-ORD-007, FR-ORD-010, AC-SRS-008, AC-SRS-012 và NFR-REL-002.

```mermaid
flowchart TD
  A["Đối chiếu nhân viên và danh sách bàn được giao"] --> B{"Dữ liệu khớp phiên?"}
  B -->|Không| C["Bỏ nháp cũ khi xác nhận phiên đã chuyển hoặc đóng"]
  B -->|Có| D["Chưa gửi · sửa món và lưu từng ghi chú"]
  D -->|Mất mạng| D
  D -->|Có mạng| E["Kiểm tra phiên, giá, phiên bản món và trạm"]
  E -->|Có thay đổi| D
  E -->|Bồi bàn xác nhận| F["Lưu mã yêu cầu và nội dung cố định"]
  F -->|Lỗi lưu| D
  F -->|Lưu xong| G["Gửi đợt gọi"]
  G -->|Đã xác nhận| H["Đọc lại phiên và xóa nháp đúng bàn"]
  G -->|Máy chủ từ chối dứt khoát| D
  G -->|Mất phản hồi| I["Chưa rõ kết quả"]
  B -->|Có mã chờ đối chiếu| I
  I -->|Bồi bàn kiểm tra| J{"Tra cứu theo mã"}
  J -->|Tìm thấy và khớp từng suất| H
  J -->|Không kết nối được| I
  J -->|404| K["Cho phép gửi lại cùng mã và nội dung"]
  K -->|Bồi bàn chọn gửi lại| F
  K -->|Ứng dụng khởi động lại| I
```

Ứng dụng không tự gửi đợt khi kết nối trở lại. Nếu danh sách có thay đổi, kiểm tra lại trước khi thao tác. Máy chủ kiểm tra quyền và dữ liệu trong giao dịch MySQL. Hai suất cùng món có thể có ghi chú khác nhau. Mỗi đợt cho phép tối đa 60 suất, mỗi ghi chú tối đa 240 ký tự.

## Nơi lưu và thời điểm xóa

| Dữ liệu | Web | Android | Vòng đời |
| --- | --- | --- | --- |
| Bộ lọc thực đơn | Web khách dùng sessionStorage. Expo Web giữ trong màn hình | Bộ nhớ ứng dụng | Xóa bộ lọc hoặc kết thúc phiên tương ứng |
| Biểu mẫu đặt bàn | sessionStorage của thẻ | Expo SecureStore | Bỏ có xác nhận, nhận kết quả hoặc phát hiện bản chưa gửi hết hạn lúc đọc lại |
| Mã đăng nhập | sessionStorage của thẻ | Expo SecureStore | Khi đăng xuất, hết hạn hoặc phiên bị từ chối. Mật khẩu chỉ dùng trên biểu mẫu |
| Đợt gọi đang soạn | localStorage của trình duyệt bồi bàn | AsyncStorage | Theo API, nhân viên, mã phiên, bàn và thời điểm mở. Xóa sau xác nhận thành công, bỏ hết suất hoặc đối chiếu thấy không còn thuộc phiên đó |
| Thực đơn và chi tiết bàn vừa tải | Bộ nhớ của màn hình | Bộ nhớ của màn hình | Giới hạn theo lần đăng nhập. Sau khi đóng hẳn, phải tải lại dữ liệu hiện hành |
| Lượt đặt, quyền, đợt gọi, phiếu bếp và hóa đơn | MySQL qua API | MySQL qua API | Máy chủ quyết định trạng thái nghiệp vụ |

**Giới hạn khi dùng chung thiết bị.** Đăng xuất giữ lại nháp cho đúng nhân viên trên cùng thiết bị nếu còn quyền với phiên. Lưu trữ nháp không mã hóa riêng, không chứa mật khẩu, mã đăng nhập hay trường liên hệ khách. Ghi chú là văn bản tự nhập nên tránh ghi thông tin cá nhân vào đó. Không có đồng bộ nháp giữa thiết bị. Việc xóa dữ liệu ứng dụng hoặc đóng thẻ khách có thể làm mất dữ liệu cục bộ. Khi chưa rõ kết quả và bị mất dữ liệu, cần đối chiếu với nhà hàng trước khi tạo mới.

**Xử lý lỗi lưu.** Các lần ghi nháp xếp theo thứ tự. Khi phát hiện bản lưu khác với bản đã đọc, ứng dụng yêu cầu tải lại. Nếu dữ liệu hỏng, chỉ xóa sau khi bồi bàn xác nhận. Nếu bộ nhớ đầy, giữ nội dung đang nhập và chặn gửi cho đến khi lưu được. Kiểm tra này giúp phát hiện bản cũ trước khi ghi. Hai cửa sổ vẫn có thể ghi đồng thời, vì vậy chỉ nên soạn một đợt trên một cửa sổ.

## Kiểm thử

Từ thư mục gốc sau khi cài phụ thuộc, dùng Node.js 24, npm, MySQL 9.2, Chrome và Edge. Trình chạy dùng `playwright-core` có sẵn hoặc được nạp qua `NODE_PATH`. Nếu máy chưa có, cài riêng bằng `npm.cmd install --no-save --package-lock=false playwright-core`. Đặt `SANMI_MYSQL_TEST_URL` cho tài khoản kiểm thử có quyền tạo và xóa cơ sở riêng mang tiền tố `sanmi_test`. Nếu máy chủ yêu cầu khóa công khai, cấu hình `SANMI_MYSQL_SERVER_PUBLIC_KEY_FILE`. Có thể đặt các biến MySQL trong tệp riêng ngoài kho mã rồi chỉ định đường dẫn bằng `SANMI_QA_ENV` khi chạy toàn bộ.

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:week5
```

Lệnh in thư mục tạm mới chứa `evidence`, lần lượt chạy kiểm thử trạng thái, API MySQL, kiểm tra kiểu, lint, xuất gói Web và Android, sau đó chạy sáu bộ trình duyệt. Để chạy riêng, dùng `npm.cmd run test:state` và `npm.cmd run test:smoke` với các biến MySQL đã nạp vào phiên làm việc. Các cổng QA Web là 5001, 5002, 5003, 5173 và 5174. Kịch bản dựng cơ sở mới và dọn sau từng bộ. Các phép thử nhập dữ liệu SQLite cũ chỉ nhằm kiểm tra di chuyển sang MySQL.

### Thử trên giả lập Android

1. Đặt `SANMI_QA=1`, `SANMI_DEVICE_TEMP` trỏ tới thư mục tạm riêng đã tạo và nạp biến MySQL kiểm thử. Chạy `node docs/week-05/test/android.mjs`. Cổng 5004 phục vụ API riêng. Cổng 5005 mô phỏng việc mất kết nối tới API đó.
2. Dùng Expo Go với `EXPO_PUBLIC_API_URL=http://127.0.0.1:5005`. Chạy `adb reverse tcp:5005 tcp:5005`, mở ứng dụng khách hoặc bồi bàn từ thư mục tương ứng. Tài khoản bồi bàn của bộ thử là `waiter`. Mật khẩu ngẫu nhiên được ghi tạm trong `device-password`, không đưa vào ảnh hoặc nhật ký.
3. Ghi một giá trị vào tệp `network-mode` trong thư mục tạm. `offline` ngắt kết nối tới API thử, `online` phục hồi. `drop-booking` và `drop-order` ngắt một phản hồi thành công sau khi ghi. `interrupt-order` duy trì gián đoạn sau khi ghi để chặn cả lần gửi lại của tầng mạng. `inspect` in dữ liệu đối chiếu và bật lại kết nối. `expire` làm hết hạn mã đăng nhập bồi bàn của bộ thử.
4. Sau khi hiện trạng thái đã lưu, buộc đóng Expo Go rồi mở lại. Thử khôi phục và đối chiếu số bản ghi trong MySQL. Ghi `stop` để xuất số liệu cuối, đóng cổng, xóa mật khẩu tạm và dọn cơ sở thử. Các ảnh thiết bị được chụp trực tiếp trên giả lập, tách riêng với lệnh chạy tự động.

## Tệp cần đọc khi sửa

- [Trạng thái biểu mẫu ứng dụng khách](../../apps/customer-mobile/bookingState.ts) và [đặt bàn trên Web](../../apps/customer-web/public/home/dat-ban.js).
- [Quản lý phiên](../../apps/shared/session.ts) và [lưu dữ liệu nhạy cảm trên ứng dụng](../../apps/shared/device.ts).
- [Cấu trúc nháp](../../apps/waiter-mobile/draftStore.ts), [đọc và ghi nháp](../../apps/waiter-mobile/useDrafts.ts), [đối chiếu đợt gọi](../../apps/waiter-mobile/OrderEditor.tsx).
- [Đăng nhập và đổi mật khẩu](../../services/api/src/employee-auth.mjs), [giao dịch gửi đợt gọi](../../services/api/src/dining.mjs) và [bộ chạy kiểm thử](test/run.mjs).
