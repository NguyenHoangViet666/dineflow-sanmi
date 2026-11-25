# Bàn giao DineFlow cho Opus 5.5

**Việc tiếp theo là dựng wireframe có thể bấm thử cho bồi bàn trên tablet Android.** BRD giao ba đầu ra cho tuần 2 gồm SRS, luồng người dùng và UI mockup. Repo đã có SRS v1.0 với UML và ERD logic. Screen Flow đã mô tả các bước bồi bàn thực hiện ở hình 4a và 4b. Phần còn thiếu trong repo là bản mẫu cho thấy bồi bàn nhìn thấy gì, bấm ở đâu và xử lý thế nào khi một đợt gọi chưa gửi được. [BRD v1.1 FINAL, §12–12.2](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx) · [SRS v1.0, §4–8](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx) · [Screen Flow, §4 và §8](SCREEN_FLOW.docx)

## Điểm xuất phát ngày 24/11/2026

Commit `2b8f3b4` trên `main` là bộ khung tuần 1 được mô tả trong `AGENTS.md`. Thư mục làm việc hiện có thêm Screen Flow, Web khách và API đặt bàn SQLite đang phát triển, gồm cả tệp chưa được Git theo dõi. Khi tiếp nhận ở bản checkout khác, chạy `git status --short --branch` và kiểm tra các đường dẫn dưới đây để biết mình đang có phần nào. [Hướng dẫn repo](../../AGENTS.md) · [Minh chứng tuần 1](../week-01/CHECKLIST_THUC_HIEN.md)

| Thành phần | Hiện trạng đã kiểm tra |
| --- | --- |
| Web khách và API | Chạy `npm.cmd run dev:api` từ gốc repo, mở `http://127.0.0.1:5000/home/` để tạo, tra cứu bằng mã và số điện thoại, hoặc hủy đặt bàn. API tự chọn bàn đủ chỗ, kiểm tra trùng lịch và nhận `Idempotency-Key` khi tạo. Mở HTML trực tiếp dùng dữ liệu mô phỏng. [Hướng dẫn chạy và hợp đồng API hiện tại](../../README.md) · [Xử lý đặt bàn](../../services/api/src/reservations.mjs) |
| Bàn và phiên | Migration đầu tiên đã tạo `dining_tables`, `reservations`, `dining_sessions` và chỉ mục duy nhất cho phiên mở trên mỗi bàn. Khách đến muộn đã thấy trạng thái cần xử lý khi tra cứu. Thao tác giữ tiếp hoặc hủy có lưu vết của lễ tân, check-in và gán bồi bàn vẫn cần triển khai. [Migration 001](../../services/api/src/migrations/001-reservations.sql) · [Các route hiện có](../../services/api/src/app.mjs) |
| Tablet và Web nhân viên | Cả hai giao diện gọi được `/healthz` và `/api/v1/info`. Các thẻ bàn, order, bếp và thu ngân mô tả chức năng dự kiến. Đăng nhập, phân quyền nghiệp vụ, lưu order, điều phối KDS và thanh toán vẫn là công việc phía trước. [App bồi bàn](../../apps/waiter-mobile/App.tsx) · [Web nhân viên](../../apps/staff-web/src/App.tsx) |

Đã chạy `npm.cmd run test:smoke` với Node `v24.13.0`, đạt **15/15** ca API và phục vụ trang khách. Hai nhãn trong README và tên test cần đối chiếu khi cập nhật truy vết. SRS §13 kết thúc ở `AC-SRS-020`. Ca mang nhãn `AC-SRS-021` kiểm tra tạo và tra cứu đặt bàn, tương ứng `FR-RES-002` và `FR-RES-004`. Ca mang nhãn `AC-SRS-023` kiểm tra gửi lặp yêu cầu đặt bàn, tương ứng `NFR-REL-001`. [Test đặt bàn](../../services/api/test/reservations.test.mjs) · [Test HTTP](../../services/api/test/server.test.mjs) · [SRS, §5.1, §11 và §13](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

## Việc giao cho Opus trong lượt kế tiếp

Đề xuất tạo một tệp `docs/week-02/WIREFRAME_TABLET_BOI_BAN.html` mở được trực tiếp trên trình duyệt với dữ liệu mô phỏng. DineFlow phục vụ một nhà hàng duy nhất là SANMI. Dựng giao diện bằng tiếng Việt cho tablet ngang 10 inch, bắt đầu từ lúc bồi bàn đã đăng nhập và được lễ tân giao phiên. Các cập nhật từ bếp và thu ngân dùng trạng thái mẫu để người duyệt đi hết luồng ngay trên tablet. [Tác nhân, thiết bị và quyền trong SRS, §3–4](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

| Màn hình hoặc thao tác | Điều người duyệt cần thấy | Mã truy vết |
| --- | --- | --- |
| Phiên được giao → Chi tiết phiên | Bồi bàn thấy các phiên mình phụ trách. Khi mở phiên, thấy bàn, số khách, từng đợt gọi và từng suất. Phiên đang phục vụ cho thêm đợt. Phiên chờ tính tiền hoặc đã đóng hiển thị lý do khóa gửi. | `FR-ORD-001`, `FR-ORD-009`, `FR-BIL-001`, `AC-SRS-013` |
| Thực đơn → Xem lại đợt gọi | Tìm hoặc lọc món Hàn, Trung, Nhật và đồ uống. Thêm hai suất cùng món, ghi chú riêng từng suất, sửa hoặc bỏ món trước khi xác nhận. | `BR-ORD-07`, `FR-ORD-002`, `FR-ORD-003`, `FR-ORD-004`, `FR-ORD-007` |
| Xác nhận gửi bếp → Kết quả gửi | Chỉ bồi bàn được giao phiên mới gửi đợt. Khi máy chủ xác nhận đã lưu, chi tiết phiên hiện mã đợt. Món hết hoặc trạm ngừng nhận làm cả đợt bị từ chối, bản nháp giữ lại để sửa. | `FR-ORD-005`, `FR-ORD-006`, `ERR-03`, `ERR-04` |
| Chi tiết suất → Phục vụ hoặc yêu cầu hủy | Theo dõi từng suất riêng. Bồi bàn xác nhận đã phục vụ sau khi mang suất sẵn sàng đến bàn. Hủy suất đã gửi cần lý do. Suất đang chế biến hoặc sẵn sàng cần quản lý duyệt. Suất đã phục vụ không có thao tác hủy thông thường. | `UC-05`, `UC-06`, `FR-ORD-008`, `AC-SRS-007`, `AC-SRS-010` |
| Yêu cầu tính tiền → Bàn chờ dọn | Từ chi tiết phiên, bồi bàn có thể yêu cầu tính tiền. Khi thu ngân hoàn tất thanh toán và phiên đóng, bàn chuyển **Chờ dọn**. Chỉ sau khi bồi bàn xác nhận đã dọn thực tế, bàn mới về **Sẵn sàng**. | `FR-BIL-001`, `FR-TAB-006`, `UC-09`, `AC-SRS-017` |

### Cách nghiệm thu bản mẫu

1. **Chạy một ca phục vụ.** Dùng khách đặt bàn cho 4 người lúc 18:30, đã được lễ tân check-in. Gửi hai đợt trong cùng phiên, gồm Bulgogi, Gà Cung Bảo, Ramen và đồ uống. Cho hai suất Ramen tiến triển khác nhau. Khi một suất sẵn sàng, người duyệt xác nhận phục vụ riêng suất đó. Hai đợt cùng thuộc một hóa đơn khi thu ngân chốt. Đi hết tới bước dọn bàn. Trạm nhận món lấy theo cấu hình của món. (`AC-SRS-005`, `AC-SRS-006`, `AC-SRS-007`, `AC-SRS-017`)
2. **Ngắt mạng trước và sau khi bấm gửi.** Trước khi gửi, phiên đã tải cho phép giữ nháp **Chưa gửi** trên tablet, bếp chưa có phiếu. Sau khi đã bấm gửi mà mất phản hồi, màn hình hiện **Chưa rõ kết quả**. Khi nối lại, tra mã yêu cầu. Nếu đã lưu, mở đúng đợt cũ. Nếu chưa lưu và điều kiện vẫn hợp lệ, bồi bàn chủ động gửi lại cùng mã và nội dung. Kết quả chỉ có một đợt. (`FR-ORD-010`, `AC-SRS-008`, `AC-SRS-012`, `ERR-05`)
3. **Thay đổi điều kiện khi đang xem lại.** Cho một trạm ngừng nhận sau khi đã chọn món. Lần gửi bị từ chối phải chỉ ra món cần sửa và giữ các suất còn lại trong nháp. Thử thêm trường hợp phiên vừa chuyển sang chờ tính tiền. Tablet tải lại trạng thái và khóa gửi đợt mới. (`FR-ORD-005`, `FR-BIL-001`, `ERR-04`, `ERR-06`)

Khi bàn giao bản mẫu, ghi đường dẫn tệp, mã yêu cầu của từng ca trên và kết quả đã bấm thử. Ghi rõ phần nào dùng dữ liệu mô phỏng để người đọc biết mức độ hoàn thành. [Screen Flow, hình 4a–4b và kịch bản duyệt §8](SCREEN_FLOW.docx) · [SRS, §12–13.1](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

## Sau wireframe

- **Tuần 3 theo BRD** chuyển sang kiến trúc, thiết kế CSDL vật lý và hợp đồng API. Đối chiếu ERD logic ở SRS §9.3 với migration 001 và giữ tương thích dữ liệu đặt bàn hiện có. Mỗi nhân viên có một vai trò nghiệp vụ. API kiểm tra quyền trên từng hành động và đối tượng. Thiết kế giao dịch chống tranh chấp, xử lý lệnh gửi lặp và phát sự kiện sau commit. [BRD, §12](../requirements/BRD_DineFlow_SANMI_FINAL_Nguyen_Hoang_Viet.docx) · [SRS, §3.1 và §9.3–10](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)
- **Luồng đầu tiên nên tích hợp sau thiết kế** là lễ tân đăng nhập → check-in một lượt đặt hiện có → gán một bồi bàn đang hoạt động → bồi bàn thấy phiên trên tablet. Luồng này nối Web khách với sản phẩm Mobile và tạo dữ liệu thật cho bước gọi món. Kiểm thử hai lễ tân cùng mở một bàn chỉ tạo một phiên, và bồi bàn khác bị backend từ chối khi truy cập phiên đó. (`UC-03`, `FR-TAB-003`, `FR-TAB-005`, `FR-ORD-001`, `AC-SRS-003`, `AC-SRS-013`)
- **Phần mở rộng** như app riêng cho khách, chuyển bàn, voucher và kho nguyên liệu thuộc P1/P2. Riêng màn giám sát ca có chênh lệch ưu tiên giữa `BR-MGT-06` (P1) và `FR-MGT-005` (P0). Ghi nhận để thống nhất khi lập kế hoạch Web quản lý. [Screen Flow, §7](SCREEN_FLOW.docx) · [SRS, Phụ lục C](../requirements/SRS_DineFlow_SANMI_UML_ERD_Logic_Nguyen_Hoang_Viet.docx)

**Prompt có thể gửi nguyên văn cho Opus 5.5**

> Đọc `docs/week-02/BUOC_TIEP_THEO_OPUS_5_5.md` trong repo DineFlow. Dựng wireframe tablet bồi bàn theo mục “Việc giao cho Opus trong lượt kế tiếp”. Bám hình 4a và 4b của Screen Flow, dùng dữ liệu mô phỏng và giữ mã BRD/SRS khi mô tả các ca. Mở bản mẫu, bấm thử ba ca nghiệm thu rồi trả đường dẫn cùng kết quả từng ca.
