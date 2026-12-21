# Kiểm thử tablet bồi bàn tuần 4

Chạy trên **MySQL dành riêng cho kiểm thử**. Kịch bản tạo phiên vãng lai 4 người và dùng tài khoản mẫu. Trạm HOT sẽ tạm ngừng nhận món trong một ca, sau đó được mở lại. Cần một bàn trống ít nhất 4 chỗ, cả ba trạm đang nhận món và danh mục gốc 44 món.

1. Trong cửa sổ chạy API, đặt `SANMI_MYSQL_URL` trỏ tới schema thử nghiệm trống đã được cấp quyền, `SANMI_DEMO_PASSWORD` cho dữ liệu mẫu, `SANMI_BIND_HOST=127.0.0.1` và `PORT=5002`. Cấu hình khóa máy chủ như README gốc nếu cần. Khởi động `npm.cmd run dev:api` từ gốc.
2. Trong cửa sổ PowerShell thứ hai, đặt cùng mật khẩu mẫu trong biến môi trường. Dùng Playwright và Chromium đã cài. Nếu cần, đặt `PLAYWRIGHT_PACKAGE` tới thư mục gói Playwright và `CHROME_PATH` tới tệp thực thi Chrome.
3. Từ gốc dự án, chạy các lệnh dưới đây. Cổng 8081 phải trống để phục vụ bản Web của ứng dụng React Native.

```powershell
$env:SANMI_QA = '1'
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:5002'
$env:WAITER_WEB = Join-Path $env:TEMP 'sanmi-waiter-web'
$env:WAITER_EVIDENCE = Join-Path $env:TEMP 'sanmi-waiter-captures'
npm.cmd run typecheck --workspace @sanmi/waiter-mobile
Push-Location apps/waiter-mobile
npx.cmd --no-install expo export --platform web --max-workers 1 --output-dir $env:WAITER_WEB
Pop-Location
node apps/waiter-mobile/test/week-04.cjs
```

Kịch bản thao tác trên ứng dụng bồi bàn. Những vai trò khác gọi API thật để mở phiên, thay đổi trạng thái trạm, chế biến, duyệt hủy và thanh toán. Playwright lần lượt ngắt phản hồi sau khi máy chủ lưu và chặn gửi trước khi yêu cầu tới máy chủ. Mỗi lần phải tra mã yêu cầu trước khi cho thử lại. Khi kịch bản kết thúc thành công, bàn được trả về trạng thái sẵn sàng.

Bản nháp được tách theo phiên trong bộ nhớ của ứng dụng. Đóng hẳn ứng dụng hoặc đăng xuất sẽ xóa bản nháp. Lưu bền cục bộ thuộc kế hoạch tuần 5. Giao diện lấy trạng thái mới khi mở phiên, quay lại ứng dụng, chọn Làm mới hoặc sau 10 giây.
