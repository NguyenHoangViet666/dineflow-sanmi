# DineFlow SANMI

DineFlow hỗ trợ vận hành nhà hàng SANMI theo mô hình phục vụ tại bàn. Bản tuần 5 dùng chung API MySQL cho Web và Android của khách, tablet bồi bàn và Web nhân viên. Khách có thể tiếp tục đặt bàn, nhân viên kiểm tra lại phiên đăng nhập và bồi bàn khôi phục đợt gọi chưa gửi theo từng bàn. Xem [luồng trạng thái, lưu trữ và cách chạy](docs/week-05/README.md) hoặc [ảnh chụp và nhật ký kiểm thử](docs/week-05/index.html).

## Mở bằng VS Code trên Windows

Từ thư mục dự án, mở Terminal của VS Code và chạy các lệnh sau. Môi trường đã kiểm tra gồm Node.js 24 LTS, npm và Git. Các lệnh dùng `npm.cmd` để chạy được trong PowerShell mà không cần đổi chính sách thực thi.

```powershell
npm.cmd ci
npm.cmd run env:check
```

Bản clone đã có mã nguồn Expo và Vite. `npm.cmd ci` cài phiên bản phụ thuộc cố định trong `package-lock.json`. Thư mục `templates/` và lệnh `npm.cmd run bootstrap` dùng để khởi tạo từ gói bàn giao ban đầu.

## Cấu hình MySQL

DineFlow dùng MySQL 8.4 trở lên và InnoDB. Tạo database và người dùng API trên máy chủ MySQL đang chạy. Ví dụ dưới đây dùng kết nối TCP cục bộ. Chạy với tài khoản quản trị MySQL và thay mật khẩu mẫu trước khi tạo tài khoản.

```sql
CREATE DATABASE dineflow CHARACTER SET utf8mb4;
CREATE USER 'dineflow_app'@'127.0.0.1' IDENTIFIED BY 'THAY_MAT_KHAU';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON dineflow.* TO 'dineflow_app'@'127.0.0.1';
```

Đặt `SANMI_MYSQL_URL` trong terminal hoặc sao chép `services/api/.env.example` thành `services/api/.env.local` rồi điền giá trị. Biến môi trường của terminal được ưu tiên. URL có dạng `mysql://dineflow_app:MAT_KHAU_DA_MA_HOA_URL@127.0.0.1:3306/dineflow`. Mã hóa URL cho ký tự đặc biệt trong tên đăng nhập và mật khẩu. API tự chạy migration khi khởi động trên database đã tạo.

Với tài khoản MySQL cục bộ dùng `caching_sha2_password`, đặt `SANMI_MYSQL_SERVER_PUBLIC_KEY_FILE` tới tệp `public_key.pem` đáng tin cậy của đúng máy chủ. Dùng cùng cấu hình khóa khi kết nối máy chủ đó từ bộ kiểm thử.

Để chạy bộ kiểm thử, đặt `SANMI_MYSQL_TEST_URL` trỏ tới máy chủ hoặc tài khoản MySQL dành riêng cho kiểm thử. Tên database trong URL là tiền tố schema tạm và phải bắt đầu bằng `sanmi_test`, ví dụ `mysql://sanmi_tester:MAT_KHAU_DA_MA_HOA_URL@127.0.0.1:3306/sanmi_test`. Tài khoản phải có quyền tạo, sử dụng và xóa database tạm có tên bắt đầu bằng tiền tố đã chọn vì mỗi bộ kiểm thử tạo và dọn schema riêng.

```powershell
npm.cmd run test:smoke
```

## Khởi động từng phần

Giữ API chạy khi kiểm tra các giao diện. Có thể mở lần lượt từng giao diện để giảm tải cho máy.

| Thành phần | Lệnh | Địa chỉ |
| --- | --- | --- |
| API | `npm.cmd run dev:api` | http://localhost:5000 |
| Web khách hàng có API | Cùng tiến trình `npm.cmd run dev:api` | http://127.0.0.1:5000/home/ |
| Web nội bộ theo vai trò | `npm.cmd run dev:staff` | http://localhost:5174 |
| App bồi bàn, xem trên trình duyệt | `npm.cmd run dev:mobile:web` | http://localhost:8081 |
| App bồi bàn, Android thật | `npm.cmd run dev:mobile` | Quét QR trong Expo Go |
| App khách, xem trên trình duyệt | `npm.cmd run dev:customer-mobile:web` | http://localhost:8082 |
| App khách, Android thật | `npm.cmd run dev:customer-mobile` | Quét QR trong Expo Go |

API có hai điểm kiểm tra `GET /healthz` và `GET /api/v1/info`. Kiểm tra kết nối ứng dụng bằng cách mở **Thực đơn** trong app khách hoặc đăng nhập trong Web lễ tân và app bồi bàn.

### Thử đặt bàn trên Web khách hàng

Chạy `npm.cmd run dev:api` và mở [Web khách hàng](http://127.0.0.1:5000/home/). Một tiến trình Node phục vụ cả UI HTML/CSS/JS và API. Muốn chỉ nhận kết nối trên máy hiện tại, đặt `$env:SANMI_BIND_HOST = "127.0.0.1"` trong terminal trước khi chạy.

Chọn **Đặt bàn → Điền dữ liệu mẫu → Kiểm tra thông tin → Xác nhận**. Sau đó tra cứu bằng mã vừa nhận và số điện thoại đã nhập. Dữ liệu lưu trong database MySQL được cấu hình bằng `SANMI_MYSQL_URL` và còn sau khi tải lại hoặc khởi động lại API.

Bản chạy cục bộ dùng giờ, sức chứa bàn và dữ liệu thử để kiểm tra luồng. Các thời lượng mặc định là 90 phút dùng bàn, 15 phút dọn bàn và 15 phút trước khi lượt đến muộn cần lễ tân xem xét. Chế độ mở tệp HTML trực tiếp hoặc bằng máy chủ tệp tĩnh vẫn là bản mô phỏng. `npm.cmd run dev:customer` mở trang kiểm tra Vite tại cổng 5173, còn đường dẫn ở trên mở bản dùng API.

#### Giao thức đặt bàn

- `GET /api/v1/reservations/config` trả khung giờ, khoảng ngày, sức chứa tối đa và thời lượng áp dụng.
- `POST /api/v1/reservations` nhận `name`, `phone`, `date`, `time`, `guests` và header `Idempotency-Key`. Gửi lại cùng dữ liệu và cùng khóa nhận lại lượt đặt ban đầu.
- `POST /api/v1/reservations/lookup` và `POST /api/v1/reservations/cancel` nhận `code` và `phone`. Kết quả có thuộc tính `reservation`, lỗi có thuộc tính `error` gồm `code` và `message`.

App khách dùng cùng các điểm cuối đặt bàn và dùng `GET /api/v1/menu` để tải thực đơn từ danh mục Web. Thử tạo lượt trên một kênh, tra cứu và hủy trên kênh kia rồi tra cứu lại trên kênh ban đầu. `npm.cmd run test:smoke` kiểm tra hồi quy đặt bàn, phân quyền, mở phiên, phân công và migration.

### Thử luồng lễ tân và bồi bàn

Tạo một database MySQL dành riêng cho demo theo phần cấu hình ở trên. Đặt `SANMI_MYSQL_URL` trỏ tới database demo trước khi khởi động.

```powershell
$env:SANMI_DEMO_PASSWORD = Read-Host 'Nhập mật khẩu demo từ 12 đến 128 ký tự'
npm.cmd run dev:api
```

API tạo tài khoản `receptionist`, `waiter`, `waiter2`, `kitchen`, `kitchen2`, `cashier` và `manager` khi CSDL chưa có các tài khoản này. Dùng mật khẩu đã nhập để đăng nhập. Đặt lại `SANMI_DEMO_PASSWORD` giữ nguyên mật khẩu của tài khoản đã lưu. Dùng một database demo mới khi cần tạo bộ tài khoản mẫu với mật khẩu khác.

1. Tạo lượt đặt bàn cho ngày hiện tại trên [Web khách hàng](http://127.0.0.1:5000/home/dat-ban.html) hoặc app khách khi còn khung giờ hợp lệ.
2. Đăng nhập [Web lễ tân](http://localhost:5174) bằng `receptionist`. Chọn lượt đặt, kiểm tra số khách thực tế, phân công bồi bàn và nhận khách. Có thể mở phiên cho khách vãng lai bằng nút **Mở phiên khách vãng lai** và để hệ thống chọn bàn.
3. Đăng nhập app tablet bằng `waiter`, làm mới và mở phiên được giao. Thử đăng nhập bằng `waiter2` để kiểm tra phạm vi truy cập, rồi phân công lại từ Web và làm mới tablet.
4. Khi khách đến muộn hơn ngưỡng 15 phút, lễ tân có thể giữ bàn hoặc hủy kèm lý do. CSDL lưu người thao tác, thời điểm và lý do. Làm theo [kịch bản tuần 4](docs/week-04/README.md) để gọi món, xử lý phiếu, thanh toán và xác nhận dọn bàn.

### Android thật qua Wi-Fi

1. Cài Expo Go tương thích với Expo SDK 58 và kết nối điện thoại cùng Wi-Fi với máy tính.
2. Sao chép `.env.example` của app đang thử trong `apps/waiter-mobile` hoặc `apps/customer-mobile` thành `.env.local` cùng thư mục. Đặt `EXPO_PUBLIC_API_URL=http://<IPv4-Wi-Fi-của-máy-tính>:5000`. Có thể xem IPv4 Wi-Fi bằng lệnh `ipconfig`.
3. Chạy API với `SANMI_BIND_HOST=0.0.0.0` và mở một trong hai lệnh Expo ở bảng trên. Quét QR bằng Expo Go. Sau khi đổi IP hoặc biến môi trường, dừng và chạy lại Expo.

Mặc định trình duyệt dùng localhost và Android Emulator dùng `10.0.2.2`. Nếu muốn xem lại trên trình duyệt sau khi thử Android thật, có thể giữ địa chỉ Wi-Fi khi mạng truy cập được hoặc bỏ tệp `.env.local` để quay về cấu hình mặc định. Xem [hướng dẫn Expo Go](https://docs.expo.dev/get-started/start-developing/).

Khi máy đã lưu địa chỉ Wi-Fi cũ trong `.env.local`, có thể chọn địa chỉ giả lập cho riêng terminal đang mở Expo bằng `$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:5000'`.

Dừng từng server bằng Ctrl+C trong terminal tương ứng.

## Chuyển dữ liệu từ SQLite cũ

Tạo một database MySQL riêng và đặt `SANMI_MYSQL_URL` trỏ tới database đó. Dùng bản sao SQLite ổn định từ một lần dừng API cũ hoặc bản sao lưu đã kiểm tra. Chạy lệnh từ thư mục dự án.

```powershell
npm.cmd run db:import-sqlite -- 'C:\duong-dan\reservations.sqlite'
```

Công cụ mở nguồn ở chế độ chỉ đọc và ghi vào database đích chưa có dữ liệu nghiệp vụ. Một database mới đã có các bàn khởi tạo mặc định vẫn phù hợp. Đặt bàn, trạng thái, phiên, khóa gửi lại, dữ liệu tài khoản và nhật ký được giữ khi có trong bản nguồn. Chạy nhập trước khi khởi động API với `SANMI_DEMO_PASSWORD` để tránh tạo tài khoản demo trong database đích. Sau khi nhập, khởi động API cùng URL và thử tra cứu một mã đặt bàn cũ.

## Hồ sơ và nghiệm thu

- [Giao diện, API và nghiệm thu tuần 4](docs/week-04/README.md)
- [Trạng thái và dữ liệu cục bộ tuần 5](docs/week-05/README.md)
- [Kết quả nghiệm thu tuần 5](docs/week-05/KET_QUA_NGHIEM_THU.md)

- [BRD FINAL](docs/requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx)
- [SRS kèm UML và ERD logic](docs/requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)
- [Checklist và kết quả chạy thử tuần 1](docs/week-01/CHECKLIST_THUC_HIEN.md)
- [Khảo sát công nghệ](docs/week-01/TONG_QUAN_CONG_NGHE.md)
- [Hồ sơ triển khai tuần 3](docs/week-03/README.md)
- [Hợp đồng API tuần 3](docs/week-03/openapi.json)
- [Kiến trúc và ERD vật lý](docs/week-03/KIEN_TRUC_VA_ERD.md)

## Tuần 6 · Tích hợp API

[Luồng đặt bàn đến thanh toán và dọn bàn](docs/week-06/README.md) · [Ảnh và nhật ký](docs/week-06/evidence). Chạy `npm run test:week6` với MySQL QA riêng.

## Tuần 7 · Đồng bộ bếp và máy bồi bàn

[API, kiểm thử và minh chứng thiết bị](docs/week-07/README.md). Chạy `npm run test:week7` trên MySQL QA để kiểm tra các luồng tuần trước và đồng bộ theo trạm.
