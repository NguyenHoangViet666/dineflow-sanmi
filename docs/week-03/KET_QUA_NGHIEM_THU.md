# Kết quả nghiệm thu tuần 3

## Kiểm thử lại trên MySQL ngày 08/12/2026

API dùng MySQL Community Server 9.2.0 với InnoDB trên Windows. Môi trường kiểm thử dùng Node.js 24.13.0, npm 11.6.2 và schema riêng với dữ liệu mẫu.

| Hạng mục | Kết quả |
| --- | --- |
| Kiểm thử tự động | **29/29 ca đạt**. Gồm 4 ca HTTP và phục vụ Web, 11 ca đặt bàn, 11 ca vận hành, 1 ca thực đơn và 2 ca nhập SQLite. Kiểm tra thêm tranh chấp đặt bàn với khách vãng lai qua hai pool MySQL, khởi động song song, truy xuất lại dữ liệu và hoàn tác khi dữ liệu nhập không hợp lệ. [Nhật ký](./evidence/mysql/automated-tests.log) |
| Hợp đồng HTTP | Redocly không báo lỗi hay cảnh báo. **49 phản hồi HTTP khớp schema** cho đủ 16 thao tác, gồm 25 thành công và 24 từ chối. [Nhật ký](./evidence/mysql/openapi-validation.log) |
| Nhập dữ liệu | Tệp DineFlow cũ nhập được 6 bàn và 1 lượt đặt. Dịch vụ tra cứu lại được lượt đã nhập. Đối chiếu SHA-256 xác nhận tệp SQLite chính và WAL giữ nguyên. |
| Hai kênh khách trên trình duyệt | Customer Web và bản Expo Web tạo, tra cứu và hủy hai chiều. Trạng thái đồng nhất khi mở lại trang hoặc quay lại tab. Thực đơn có 44 mục, cùng giờ và trạng thái món mẫu. |
| Mất phản hồi sau khi ghi | Playwright làm mất phản hồi đầu tiên sau khi máy chủ đã ghi. Lần thử lại dùng cùng khóa và nhận đúng mã đặt bàn. Truy vấn MySQL đối chiếu đúng một bản ghi cho lượt đó. [Ảnh](./evidence/mysql/mysql-mobile-retry.png) |
| Lễ tân và bồi bàn trên trình duyệt | Web lễ tân check-in và giao phiên B02. Chuyển từ An sang Bình làm thay đổi quyền xem. Khách vãng lai 3 người được xếp B03. Web lễ tân kiểm tra thêm ở 390 px. [Lễ tân](./evidence/mysql/01-le-tan-check-in.png) · [Bồi bàn](./evidence/mysql/browser-waiter.png) |
| Android | Trên Android Emulator API 36 và Expo Go 58.0.6, app khách tải 44 mục. Hai lượt đặt được tra cứu và hủy chéo giữa app và Customer Web, rồi kiểm tra lại trên Web. App bồi bàn đăng nhập bằng tài khoản Bình và mở phiên B02 sau khi Web lễ tân phân công lại. [Android đặt bàn](./evidence/mysql/android-customer-booking.png) · [Android hủy](./evidence/mysql/android-customer-canceled.png) · [Tablet bồi bàn](./evidence/mysql/android-waiter-session.png) |
| Bản dựng | Web lễ tân qua build và lint. Hai app Mobile qua TypeScript và xuất bundle Android Hermes. |

Đợt thử Android dùng giả lập. Ca nghiệm thu trên tablet vật lý còn chờ thiết bị.

## Kết quả lịch sử trên SQLite ngày 04/12/2026

Ngày kiểm tra 04/12/2026. Máy phát triển Windows, Node.js 24.13.0 và npm 11.6.2. API, các tài khoản mẫu và các lượt đặt kiểm thử chạy trên CSDL SQLite riêng.

| Hạng mục | Kết quả |
| --- | --- |
| API tự động | 26/26 ca đạt. Bộ kiểm thử bao gồm migration 001 lên 002 có dữ liệu, hai yêu cầu cùng check-in, khách vãng lai tranh bàn, giữ và hủy lượt đến muộn, phân công và đổi bồi bàn, khóa tài khoản, đồng bộ đặt bàn và gửi lại cùng khóa. |
| Hợp đồng HTTP | Redocly kiểm tra OpenAPI 3.1 không báo lỗi hay cảnh báo. 36 phản hồi HTTP thực tế khớp schema cho 16 thao tác, gồm cả phản hồi thành công và từ chối. |
| Hai kênh khách trên trình duyệt | Edge chạy Web khách và bản Web của Customer Mobile trong hai ngữ cảnh riêng. Tạo trên mỗi kênh, tra cứu và hủy ở kênh kia. Kênh ban đầu tra cứu lại sau khi tải lại và thấy trạng thái Đã hủy. Hai kênh dùng chung 44 mục thực đơn, giờ phục vụ và tình trạng món. |
| Mất phản hồi đặt bàn | Chặn phản hồi đầu tiên sau khi API đã lưu. Bấm thử lại trên bản Web của Customer Mobile. API nhận lại cùng khóa và trả đúng mã lượt đặt ban đầu. |
| Luồng lễ tân và tablet trên trình duyệt | Playwright xác nhận đăng nhập, từ chối sai vai trò, Web lễ tân tiếp nhận lượt đặt và mở phiên có bồi bàn, tablet xem chi tiết, chuyển phiên sang bồi bàn khác và mở phiên khách vãng lai. Web lễ tân kiểm tra ở chiều rộng 390 px. |
| Customer Mobile trên Android | Expo Go 58.0.6 trên Android Emulator API 36, khung dọc 540 × 900. App tải 44 món từ API. Đặt trên Android, tra cứu và hủy trên Web rồi tải lại Web. Đặt trên Web, tra cứu và hủy trên Android rồi tra cứu lại trên Web. Cả hai lượt đều hiện trạng thái Đã hủy. |
| Bồi bàn trên Android | Expo Go 58.0.6 trên cùng giả lập, khung ngang 900 × 540. Đăng nhập, nhận danh sách phiên từ API, mở chi tiết phiên B03 có 3 khách và mã đặt bàn. Phiên được tạo bằng API nghiệp vụ lễ tân trong CSDL kiểm thử. |
| Bản dựng | Web lễ tân qua build và lint. Customer Mobile và Waiter Mobile qua kiểm tra TypeScript và xuất bundle Android. |

Kiểm tra Android dùng thiết bị giả lập. Ca nghiệm thu trên tablet vật lý còn chờ thiết bị. Trên Windows, cấu hình Metro dùng phản hồi bundle thường cho Android sau khi Expo Go gặp lỗi đọc phản hồi multipart. Cả hai app được kiểm tra lại qua cổng Metro mặc định sau khi bổ sung cấu hình này.

## Ảnh minh chứng

- [Web lễ tân tiếp nhận lượt đặt](./evidence/01-le-tan-check-in.png)
- [Customer Mobile Android nhận mã đặt bàn](./evidence/android-customer-booking.png)
- [Customer Mobile Android hủy lượt tạo trên Web](./evidence/android-customer-canceled.png)
- [Tablet Android mở chi tiết phiên được giao](./evidence/android-waiter-session.png)

## Cách chạy lại

```powershell
npm.cmd run test:smoke
npm.cmd run build --workspace @sanmi/staff-web
npm.cmd run lint --workspace @sanmi/staff-web
npm.cmd exec --workspace @sanmi/customer-mobile -- tsc --noEmit
npm.cmd exec --workspace @sanmi/waiter-mobile -- tsc --noEmit
```

Các ca nghiệm thu giao diện và đối chiếu điều khoản nằm trong [Kịch bản nghiệm thu](./KIEM_THU.md). Hợp đồng [OpenAPI 3.1](./openapi.json) ghi riêng các điểm cuối đã chạy. Luồng order, phiếu bếp, hóa đơn và dọn bàn có [thiết kế nghiệp vụ](./HOP_DONG_P0_TIEP_THEO.md) để triển khai theo kế hoạch các tuần sau.
