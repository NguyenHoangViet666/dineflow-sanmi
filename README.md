# DineFlow SANMI

Bộ khung tuần 1 cho đề tài thực tập Mobile. DineFlow hỗ trợ vận hành nhà hàng SANMI theo mô hình gọi món tại bàn. Bộ khung gồm app React Native cho bồi bàn, Web khách hàng, Web nhân viên và API dùng chung.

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
| Web khách hàng | `npm.cmd run dev:customer` | http://localhost:5173 |
| Web nhân viên | `npm.cmd run dev:staff` | http://localhost:5174 |
| App bồi bàn, xem trên trình duyệt | `npm.cmd run dev:mobile:web` | http://localhost:8081 |
| App bồi bàn, Android thật | `npm.cmd run dev:mobile` | Quét QR trong Expo Go |

API có hai điểm kiểm tra `GET /healthz` và `GET /api/v1/info`. Hai Web tự kiểm tra kết nối khi mở trang. Trong app bồi bàn, bấm **Check backend** và kiểm tra kết quả **API: ok · SANMI (v1)**.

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

Đầu ra của tuần 1 là bộ khung, cấu hình chạy và kiểm tra kết nối. Cơ sở dữ liệu, đăng nhập, đặt bàn, order, bếp và thanh toán thuộc các giai đoạn tiếp theo.
