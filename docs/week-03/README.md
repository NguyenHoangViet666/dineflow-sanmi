# Hồ sơ kỹ thuật tuần 3 DineFlow SANMI

Hồ sơ tuần 3 mô tả kiến trúc, mô hình vật lý MySQL/InnoDB và hợp đồng API. Luồng tích hợp nối lượt đặt qua Web hoặc Customer Mobile với Web lễ tân và tablet bồi bàn. [BRD v1.2 FINAL §12](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx) · [SRS v1.1 §9–10, §13](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx) · [Screen Flow v1.1](../week-02/SCREEN_FLOW.docx)

| Đầu ra | Nội dung |
| --- | --- |
| [Kiến trúc và ERD vật lý](./KIEN_TRUC_VA_ERD.md) | Ranh giới ứng dụng, giao dịch, phân quyền, ánh xạ ERD của SRS và thiết kế dữ liệu P0 theo giai đoạn |
| [OpenAPI 3.1](./openapi.json) | Hợp đồng các API có thể chạy trong tuần 3 |
| [Hợp đồng nghiệp vụ các bước tiếp theo](./HOP_DONG_P0_TIEP_THEO.md) | Thiết kế API cho cấu hình thực đơn, order, phiếu bếp, hóa đơn, dọn bàn và sự kiện sau commit |
| [Kịch bản nghiệm thu](./KIEM_THU.md) | Dữ liệu mẫu, cách tái hiện từng luồng và mã truy vết BRD/SRS |
| [Kết quả nghiệm thu](./KET_QUA_NGHIEM_THU.md) | Kết quả các lần chạy trên API và các ứng dụng, theo môi trường được ghi tại mỗi mốc |

Chạy API và kiểm thử với MySQL theo [hướng dẫn tại gốc kho mã](../../README.md). Bằng chứng ban đầu ngày 04/12/2026 được tạo trên SQLite và được giữ nguyên theo môi trường lần chạy. Kết quả của lần kiểm tra MySQL được ghi theo môi trường tương ứng.

