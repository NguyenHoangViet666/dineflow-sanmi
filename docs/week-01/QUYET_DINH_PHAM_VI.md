# Quyết định phạm vi ban đầu DineFlow

- Nhà hàng giả định **SANMI**, gọi món tại bàn; ba nền ẩm thực Hàn, Trung, Nhật.
- Chỉ một nhà hàng trong P0, chưa có đa chi nhánh.
- Khách hàng đặt bàn trên Web P0; Mobile App khách hàng riêng thuộc P1.
- Bồi bàn dùng Mobile trên tablet, là người ghi và gửi order xuống bếp.
- Lễ tân quản lý tiếp đón và bàn trên Web; bếp dùng Web KDS; thu ngân dùng Web POS.
- Một bàn có tối đa một phiên phục vụ đang hoạt động; một phiên có thể có nhiều lần gọi món.
- Một khoản phải thu cuối cùng cho phiên có tính tiền; thanh toán tiền mặt hoặc chuyển khoản xác nhận thủ công.
- Phân quyền theo một vai trò nghiệp vụ cho mỗi tài khoản nhân viên.
- Bộ khung tuần 1 chỉ khởi tạo công nghệ, **không thay thế database design, API Contract, state machines hoặc chính sách nghiệp vụ trong SRS**.
