# DineFlow SANMI

Dự án thực tập Mobile, hiện có bộ khung vận hành và luồng đặt bàn của khách chạy cục bộ. DineFlow hỗ trợ vận hành nhà hàng SANMI theo mô hình gọi món tại bàn. Bộ khung gồm app React Native cho bồi bàn, Web khách hàng, Web nhân viên và API dùng chung.

## Mở bằng VS Code trên Windows

Từ thư mục dự án, mở Terminal của VS Code và chạy các lệnh sau. Môi trường đã kiểm tra gồm Node.js 24 LTS, npm và Git. Các lệnh dùng `npm.cmd` để chạy được trong PowerShell mà không cần đổi chính sách thực thi.

```powershell
npm.cmd ci
npm.cmd run env:check
npm.cmd run test:smoke
```

Bản clone đã có mã nguồn Expo và Vite. `npm.cmd ci` cài phiên bản phụ thuộc cố định trong `package-lock.json`. Thư mục `templates/` và lệnh `npm.cmd run bootstrap` dùng để khởi tạo từ gói bàn giao ban đầu.

## Khởi động từng phần

Giữ API chạy khi kiểm tra các giao diện. Có thể mở lần lượt từng giao diện để giảm tải cho máy.

| Thành phần | Lệnh | Địa chỉ |
| --- | --- | --- |
| API | `npm.cmd run dev:api` | http://localhost:5000 |
| Web khách hàng có API | Cùng tiến trình `npm.cmd run dev:api` | http://127.0.0.1:5000/home/ |
| Web nhân viên | `npm.cmd run dev:staff` | http://localhost:5174 |
| App bồi bàn, xem trên trình duyệt | `npm.cmd run dev:mobile:web` | http://localhost:8081 |
| App bồi bàn, Android thật | `npm.cmd run dev:mobile` | Quét QR trong Expo Go |

API có hai điểm kiểm tra `GET /healthz` và `GET /api/v1/info`. Web nhân viên kiểm tra kết nối khi mở trang. Trong app bồi bàn, bấm **Check backend** và kiểm tra kết quả **API: ok · SANMI (v1)**.

### Thử đặt bàn trên Web khách hàng

Chạy `npm.cmd run dev:api` và mở [Web khách hàng](http://127.0.0.1:5000/home/). Một tiến trình Node phục vụ cả UI HTML/CSS/JS và API. Muốn chỉ nhận kết nối trên máy hiện tại, đặt `$env:SANMI_BIND_HOST = "127.0.0.1"` trong terminal trước khi chạy.

Chọn **Đặt bàn → Điền dữ liệu mẫu → Kiểm tra thông tin → Xác nhận**. Sau đó tra cứu bằng mã vừa nhận và số điện thoại đã nhập. Dữ liệu lưu trong `services/api/.local/reservations.sqlite` và còn sau khi tải lại hoặc khởi động lại API. Có thể đặt `SANMI_RESERVATIONS_DB` để dùng tệp SQLite khác. Thư mục lưu mặc định được loại khỏi Git.

Bản chạy cục bộ dùng giờ, sức chứa bàn và dữ liệu thử để kiểm tra luồng. Các thời lượng mặc định là 90 phút dùng bàn, 15 phút dọn bàn và 15 phút trước khi lượt đến muộn cần lễ tân xem xét. Chế độ mở tệp HTML trực tiếp hoặc bằng máy chủ tệp tĩnh vẫn là bản mô phỏng. `npm.cmd run dev:customer` mở trang kiểm tra Vite tại cổng 5173, còn đường dẫn ở trên mở bản dùng API.

#### Giao thức đặt bàn

- `GET /api/v1/reservations/config` trả khung giờ, khoảng ngày, sức chứa tối đa và thời lượng áp dụng.
- `POST /api/v1/reservations` nhận `name`, `phone`, `date`, `time`, `guests` và header `Idempotency-Key`. Gửi lại cùng dữ liệu và cùng khóa nhận lại lượt đặt ban đầu.
- `POST /api/v1/reservations/lookup` và `POST /api/v1/reservations/cancel` nhận `code` và `phone`. Kết quả có thuộc tính `reservation`, lỗi có thuộc tính `error` gồm `code` và `message`.

Các điểm kiểm tra chính bám SRS FR-RES-002 đến FR-RES-005 và AC-SRS-021/023. `npm.cmd run test:smoke` kiểm tra cả API cũ và luồng đặt bàn.

### Android thật qua Wi-Fi

1. Cài Expo Go tương thích với Expo SDK 58 và kết nối điện thoại cùng Wi-Fi với máy tính.
2. Sao chép `apps/waiter-mobile/.env.example` thành `apps/waiter-mobile/.env.local`. Đặt `EXPO_PUBLIC_API_URL=http://<IPv4-Wi-Fi-của-máy-tính>:5000`. Có thể xem IPv4 Wi-Fi bằng lệnh `ipconfig`.
3. Chạy API và `npm.cmd run dev:mobile` trong hai terminal, rồi quét QR từ Expo Go. Sau khi đổi IP hoặc biến môi trường, dừng và chạy lại Expo.

Mặc định trình duyệt dùng localhost và Android Emulator dùng `10.0.2.2`. Nếu muốn xem lại trên trình duyệt sau khi thử Android thật, có thể giữ địa chỉ Wi-Fi khi mạng truy cập được hoặc bỏ tệp `.env.local` để quay về cấu hình mặc định. Xem [hướng dẫn Expo Go](https://docs.expo.dev/get-started/start-developing/).

Dừng từng server bằng Ctrl+C trong terminal tương ứng.

## Hồ sơ và nghiệm thu

- [BRD FINAL](docs/requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx)
- [SRS kèm UML và ERD logic](docs/requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)
- [Checklist và kết quả chạy thử tuần 1](docs/week-01/CHECKLIST_THUC_HIEN.md)
- [Khảo sát công nghệ](docs/week-01/TONG_QUAN_CONG_NGHE.md)

Đầu ra của tuần 1 là bộ khung, cấu hình chạy và kiểm tra kết nối. Luồng đặt bàn cục bộ hiện dùng SQLite. Đăng nhập nhân viên, check-in tại quầy, order, bếp và thanh toán thuộc các giai đoạn tiếp theo.
