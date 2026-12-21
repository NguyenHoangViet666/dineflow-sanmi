# Giao diện DineFlow SANMI

Từ thư mục gốc, chạy `npm.cmd ci` rồi khởi động API bằng `npm.cmd run dev:api`.

| Ứng dụng | Lệnh hoặc địa chỉ |
| --- | --- |
| Customer Mobile Android | `npm.cmd run dev:customer-mobile` trên cổng 8082 |
| Customer Mobile chạy thử trên Web | `npm.cmd run dev:customer-mobile:web` tại `http://localhost:8082` |
| Customer Web | `http://127.0.0.1:5000/home/` |
| Web lễ tân, bếp, thu ngân và quản lý | `npm.cmd run dev:staff` tại `http://localhost:5174` |
| Waiter Mobile Android | `npm.cmd run dev:mobile` trên cổng 8081 |
| Waiter Mobile chạy thử trên Web | `npm.cmd run dev:mobile:web` tại `http://localhost:8081` |

Customer Mobile lấy thực đơn, cấu hình đặt bàn, mã xác nhận và trạng thái đặt bàn từ API dùng chung với Customer Web. Android Emulator mặc định gọi `http://10.0.2.2:5000`. Khi chạy bằng Expo Go trên thiết bị thật cùng Wi-Fi, đặt `EXPO_PUBLIC_API_URL=http://<IPv4-Wi-Fi-của-máy-tính>:5000` trong `apps/customer-mobile/.env.local`, sau đó khởi động lại Expo và quét mã QR.

Mở [kịch bản tuần 4](../docs/week-04/README.md) để đăng nhập đúng vai trò, gửi đợt gọi, xử lý phiếu bếp và đối chiếu hóa đơn trên cùng phiên.

Xem [luồng trạng thái tuần 5](../docs/week-05/README.md) để thử khôi phục biểu mẫu và phiên đăng nhập, lưu bản nháp theo bàn hoặc tra cứu đợt gọi chưa rõ kết quả. Mở lại đúng địa chỉ đã dùng. Trình duyệt tách dữ liệu của `localhost` và `127.0.0.1`.

Kiểm tra kiểu dữ liệu bằng `npm.cmd run typecheck --workspace @sanmi/customer-mobile`. Tạo gói JavaScript và tài nguyên Android bằng `npm.cmd run build:android --workspace @sanmi/customer-mobile`.
