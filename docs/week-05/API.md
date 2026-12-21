# Hợp đồng API tuần 5

Các đường dẫn dùng tiền tố `/api/v1`. MySQL/InnoDB tiếp tục sử dụng các bản cập nhật 001, 002 và 003. Tuần 5 tận dụng các cột phiên bản, mã yêu cầu, thời hạn đăng nhập và nhật ký đã có. Các thao tác trước đó xem tại [API tuần 4](../week-04/API.md).

## Nhân viên

| Yêu cầu | Dữ liệu cần gửi | Kết quả thành công |
| --- | --- | --- |
| `POST /auth/login` | `username`, `password` | 200 với `employee`, `expiresAt` và `token` |
| `GET /auth/session` | Mã phiên trong header Authorization dạng Bearer | 200 với `employee` và `expiresAt`. Không trả lại mã phiên và không gia hạn |
| `POST /auth/change-password` | `username`, `password` hiện tại, `newPassword` | 200 với `changed` bằng true. Thu hồi các phiên hiện có, yêu cầu đăng nhập lại |
| `POST /auth/logout` | Mã phiên trong header Authorization | 204 sau khi thu hồi phiên này |

`employee` có `id`, `name` và `role`. Khi khôi phục, ứng dụng lấy lại thông tin nhân viên qua API. Máy chủ xác minh mã đã băm, thời hạn 12 giờ, trạng thái hoạt động, cờ đổi mật khẩu và thời gian khóa. Quyền theo vai trò và theo phiên phục vụ tiếp tục được kiểm tra ở từng thao tác nghiệp vụ.

- Mật khẩu mới dài từ 12 đến 128 ký tự, khác mật khẩu hiện tại. Giao diện kiểm tra nhập lại. API dùng scrypt và salt ngẫu nhiên mới. Bản ghi `change-password` chỉ chứa định danh nhân viên, thông tin lần đổi bắt buộc, người thực hiện và thời điểm. Không gửi mật khẩu hoặc mã phiên vào nhật ký.
- Nhập sai mật khẩu hiện tại khi đăng nhập hoặc đổi mật khẩu được cộng chung. Lần thứ năm khóa 15 phút và thu hồi mã phiên đang có. Việc mở khóa không kích hoạt lại mã cũ.
- Tài khoản có cờ phải đổi mật khẩu được chuyển sang biểu mẫu đổi mật khẩu trước khi vào nghiệp vụ. Phạm vi tuần này là phía nhân viên. Quy trình quản trị cấp lại mật khẩu nằm ngoài đợt bàn giao này.

| Mã HTTP | Mã lỗi thường gặp | Xử lý của ứng dụng |
| --- | --- | --- |
| 400 | `INVALID_PASSWORD`, `PASSWORD_REUSED` | Giữ tên đăng nhập và yêu cầu nhập mật khẩu hợp lệ |
| 401 | `INVALID_CREDENTIALS`, `UNAUTHENTICATED` | Báo sai thông tin hoặc xóa phiên không còn hiệu lực |
| 403 | `PASSWORD_CHANGE_REQUIRED`, `FORBIDDEN` | Đổi mật khẩu bắt buộc hoặc chặn thao tác ngoài quyền |
| 423 | `ACCOUNT_LOCKED` | Báo tạm khóa 15 phút |

## Đặt bàn của khách

`POST /reservations` nhận `name`, `phone`, `date`, `time`, `guests` kèm header `Idempotency-Key`. Trước lần gửi mới, Web và ứng dụng lưu nội dung cùng khóa. Không gửi nếu chưa lưu được. HTTP 201 tạo lượt mới. Khi thử lại cùng khóa và cùng nội dung, HTTP 200 trả về lượt cũ. Nếu dùng cùng khóa cho nội dung khác, API trả 409. Khi chưa rõ kết quả, chỉ cho thử lại với yêu cầu cũ. Trạng thái cuối cùng lấy từ phản hồi API. Tra cứu hoặc hủy cần cả mã và số điện thoại.

## Bản nháp và đợt gọi

Bản nháp chỉ ở thiết bị. Không có thao tác tạo nháp trên máy chủ. Yêu cầu `POST /waiter/sessions/{sessionId}/order-batches` có mã phiên Bearer, `Idempotency-Key` và dữ liệu như ví dụ dưới đây. Các giá trị phiên bản và giá phải lấy từ phiên, thực đơn hiện hành.

```json
{
  "expectedSessionVersion": 1,
  "items": [
    {
      "menuItemId": "dish-bulgogi",
      "expectedPriceVnd": 189000,
      "expectedProductVersion": 1,
      "note": "Ít ngọt"
    }
  ]
}
```

- Ứng dụng tuần 5 gửi `expectedProductVersion` trên từng suất. Phiên bản phải là số nguyên dương. Trường này tùy chọn với ứng dụng cũ để giữ tương thích khi đối chiếu yêu cầu đã lưu trước tuần 5.
- Trước khi ghi đợt mới, API kiểm tra người phụ trách, khóa gọi món, phiên bản phiên, tình trạng bán, trạm có nhận món, giá và phiên bản món. Một suất sai khiến toàn bộ đợt bị từ chối. Chuyển trạm nhưng giữ nguyên giá cũng có thể khiến phiên bản món cũ bị từ chối với HTTP 409.
- Thành công lần đầu nhận HTTP 201 với `batch`. Yêu cầu hợp lệ lặp đúng mã và nội dung nhận HTTP 200 với đợt đã ghi. Kiểm tra quyền hiện hành vẫn áp dụng trước khi trả dữ liệu.
- Nếu mất phản hồi, ứng dụng giữ nguyên thứ tự suất, mã, nội dung và phiên bản đã dùng. Bồi bàn chọn kiểm tra bằng `GET /waiter/sessions/{sessionId}/order-batches/requests/{key}`. Với 200, ứng dụng đối chiếu mã món, ghi chú và giá từng suất. Với 404, bồi bàn có thể chủ động gửi lại đúng yêu cầu. Nếu khởi động lại, phải tra cứu lại trước khi gửi. Khi không kết nối được, nháp vẫn chờ kiểm tra.

## Đối chiếu

- [Mã xử lý phiên](../../services/api/src/employee-auth.mjs) và [định tuyến](../../services/api/src/app.mjs).
- [Ghi đợt gọi và đối chiếu mã](../../services/api/src/dining.mjs).
- [Các ca W5-01 đến W5-05](../../services/api/test/operations.test.mjs) và [W5-06 đến W5-08](../../services/api/test/dining.test.mjs).
- [Giao diện khách, nhân viên và bồi bàn](test/browser.mjs) cùng [trình mô phỏng gián đoạn trên Android](test/android.mjs).
