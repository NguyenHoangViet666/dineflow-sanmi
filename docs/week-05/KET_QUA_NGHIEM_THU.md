# Kết quả nghiệm thu DineFlow SANMI tuần 5

Ngày 14 và 15/12/2026 · MySQL Community Server 9.2.0 · InnoDB · Node.js 24.13.0 · Windows

Phạm vi theo mục 12 của BRD v1.2 gồm trạng thái màn hình khách, kiểm tra biểu mẫu, đăng nhập, quản lý phiên nhân viên và bản nháp gọi món trên tablet. [Thư viện minh chứng](index.html) có 70 ảnh gốc và 12 nhật ký. Mã trong từng bảng tương ứng với mã dùng trong báo cáo Word.

## Số liệu đã kiểm tra

| Phạm vi | Kết quả | Nhật ký |
| --- | --- | --- |
| Máy chủ và MySQL | 52/52 ca, gồm 44 ca hồi quy và 8 ca mới | [Kiểm thử dịch vụ](evidence/automated-tests.txt) |
| Trạng thái cục bộ | 15/15 ca | [Biểu mẫu, phiên và nháp](evidence/state-tests.txt) |
| Chức năng giao diện tuần 5 | 26/26 nhóm | [Khách 9](evidence/guest-state.txt) · [Nhân viên 7](evidence/staff-state.txt) · [Tablet 10](evidence/tablet-state.txt) |
| Kiểm tra lại các giao diện tuần trước | 23/23 nhóm | [Khách 10](evidence/customer-results.txt) · [Nhân viên 6](evidence/staff-results.txt) · [Bồi bàn 7](evidence/waiter-results.txt) |
| Thao tác trực tiếp trên Android giả lập | 8/8 bước, có 21 ảnh | [Ngày 14/12](evidence/android-mysql.txt) · [Ngày 15/12](evidence/android-recovery.txt) |
| Kiểm tra mã và đóng gói | 8/8 bước | [Kết quả xuất gói](evidence/build-results.txt) |
| Chạy bổ sung trên máy phát triển | 7/7 trang, thêm một lượt đăng nhập và gửi món trên tablet bằng API thử riêng | [Kết quả cục bộ](evidence/local-web.txt) |

Trong lần chạy tự động cuối cùng vào ngày 15/12, hệ thống mất 133,659 giây cho bộ máy chủ và 0,338 giây cho bộ trạng thái. Cả hai bộ đều có 0 ca lỗi và 0 ca bỏ qua. Sáu bộ trên Chrome 158 và Edge 159 có tổng cộng 49 nhóm. Mỗi nhóm gồm nhiều thao tác. Các bước Android, kiểm tra mã và chạy cục bộ được thống kê riêng. Số ảnh minh chứng không dùng để tính số ca đạt.

## Ba tình huống có thể trình diễn

1. **Đặt chỗ khi mất phản hồi.** Khách chọn 4 người lúc 18 giờ 30 và gửi biểu mẫu. Sau khi MySQL ghi thành công, phản hồi đầu tiên bị ngắt. Khi mở lại và thử lại cùng mã yêu cầu, API trả 200. [Phiếu SM-QWR1P1DG](evidence/android-guest-receipt.png) trùng với lượt duy nhất trong [nhật ký ngày 14/12](evidence/android-mysql.txt).
2. **Sửa món khi mất mạng.** Bồi bàn đã tải B03 trước khi mất kết nối. Hai suất [giữ hai ghi chú riêng](evidence/android-tablet-offline.png). Mở lại khi ngoại tuyến chưa hiện bàn. Sau khi xác minh qua mạng, bếp vẫn có 0 phiếu. Lúc xác nhận gửi, tầng mạng thử lại sau khi mất phản hồi. Hai mã HTTP 201 và 200 ứng với [một đợt gọi](evidence/android-tablet-replay.png), hai phiếu và hai suất 189.000 đồng và 139.000 đồng.
3. **Đối chiếu sau khi tắt ứng dụng.** Ngày 15/12 dùng một cơ sở dữ liệu riêng tại B03 với một suất Tteokbokki. Kết nối tiếp tục bị ngắt sau khi ghi. Khi [mở lại](evidence/android-tablet-reopened.png), bồi bàn chọn kiểm tra kết quả. [Nhật ký](evidence/android-recovery.txt) ghi nhận lệnh GET trả 200. [Đợt số 1](evidence/android-tablet-resolved.png) vẫn có một suất, một phiếu và tổng 119.000 đồng.

## Điều kiện thử và phạm vi kết luận

- Dữ liệu minh họa và cơ sở dùng để chạy kiểm thử được tách riêng. Các lần thử có thể dùng lại tên bàn hoặc số thứ tự phiên. Hai ca đọc SQLite chỉ kiểm tra nhập dữ liệu cũ vào MySQL.
- Android API 36 chạy Expo Go 58.0.6 trên giả lập điện thoại 720 × 1600 px và tablet 1280 × 800 px. Hai ứng dụng đã qua kiểm tra kiểu dữ liệu và xuất gói Web, Android. Web nhân viên qua kiểm tra mã và biên dịch. Chưa thử trên thiết bị vật lý hoặc phát hành APK.
- Thời hạn 24 giờ áp dụng cho biểu mẫu khách chưa gửi và được kiểm tra lúc đọc. Yêu cầu còn chờ đối chiếu giữ mã nếu dữ liệu cục bộ còn tồn tại. Web khách lưu theo thẻ trình duyệt. Nháp bồi bàn chỉ dùng trên thiết bị hiện tại. Sau khi đóng hẳn ứng dụng, cần có mạng để máy chủ xác minh lại quyền.
- Đã kiểm tra hai tình huống thiếu chỗ lưu trên Web và Expo Web. Cả hai chặn gửi khi chưa lưu được mã. Sau khi sửa xử lý phím Quay lại của Android trên Web và lỗi hiển thị chuỗi trống, đã chạy lại toàn bộ các bộ tự động và kiểm tra giao diện phát triển.
- Nhật ký của Node.js có cảnh báo nhận dạng mô đun TypeScript và thư viện SQLite dùng cho nhập dữ liệu. Các cảnh báo này không làm hỏng bài kiểm tra. Các phản hồi 401, 403, 404, 409 và 423 trong các ca từ chối được đối chiếu theo từng kịch bản.

## Máy chủ và đặt bàn

Giữ cách đánh số từ 01 đến 44 của báo cáo tuần 4 để tiện đối chiếu. Thứ tự dòng trong nhật ký phụ thuộc vào từng tệp kiểm thử.

**Đạt 15/15 ca** · [Máy chủ và MySQL](evidence/automated-tests.txt)

| Ca | Kiểm tra | Kết quả thực tế |
| --- | --- | --- |
| 01 | Tình trạng dịch vụ | GET /healthz trả 200 và đúng chế độ khi chạy riêng bộ khung. |
| 02 | Thông tin API | API nhận diện SANMI và đường dẫn chưa triển khai trả 404. |
| 03 | CORS cổng 8081 | Hai địa chỉ loopback được phép, nguồn ngoài danh sách không nhận header cho phép. |
| 04 | Phục vụ Web khách | Chuyển về /home/, bật chế độ API, HEAD CSS hợp lệ và từ chối phục vụ tệp SQLite. |
| 05 | Cấu hình đặt bàn | Đúng múi giờ, khoảng ngày, ca phục vụ, sức chứa và thời lượng. |
| 06 | Tạo và xác minh lượt đặt | Tạo mã, chuẩn hóa số điện thoại. Sai mã hoặc số điện thoại trả 404 khi tra cứu hoặc hủy. |
| 07 | Phân bàn theo sức chứa | Ưu tiên bàn vừa đủ. Hết bàn phù hợp trả 409. |
| 08 | Tranh chấp cùng bàn | Chỉ một lượt được giữ bàn. Thời gian dọn bàn vẫn được tính vào lịch. |
| 09 | Gửi lại cùng khóa | Trả cùng lượt đặt khi nội dung khớp. Đổi nội dung trả 409. |
| 10 | Hủy lượt đặt | Bàn được giải phóng. Lặp hủy giữ nguyên kết quả cũ. |
| 11 | Đến muộn | Sau ngưỡng, lượt cần xử lý tiếp tục giữ bàn. |
| 12 | Hủy ở trạng thái bị chặn | Lượt đã check-in hoặc khách không đến trả 409 và giữ trạng thái. |
| 13 | Lưu trữ lâu dài | Mở lại cơ sở MySQL vẫn truy xuất được lượt đặt, lịch chiếm dụng và kết quả gửi lặp. |
| 14 | Kiểm tra đầu vào | Từ chối JSON, khóa hoặc trường sai. Yêu cầu hợp lệ sau đó vẫn tạo được. |
| 15 | Preflight Web | OPTIONS trả 204, cho phép POST với header JSON và khóa yêu cầu. |

## Tài khoản, tiếp nhận và dữ liệu

**Đạt 14/14 ca** · [Máy chủ và MySQL](evidence/automated-tests.txt)

| Ca | Kiểm tra | Kết quả thực tế |
| --- | --- | --- |
| 16 | Phiên đăng nhập và vai trò | Thiếu, hết hạn hoặc đã thu hồi token trả 401. Sai vai trò trả 403. |
| 17 | Giới hạn đăng nhập sai | Sai 5 lần bị khóa 15 phút. Đăng nhập lại được khi hết hạn. |
| 18 | Cờ tài khoản | Cờ bắt buộc đổi mật khẩu chặn cấp và sử dụng token. Tài khoản vô hiệu hóa bị từ chối. |
| 19 | Khởi tạo tài khoản demo | Khi thiếu cấu hình, hệ thống không tự sinh tài khoản mẫu. |
| 20 | Check-in đồng thời | Hai yêu cầu tạo một phiên và một dòng nhật ký. Quyền xem đổi theo bồi bàn được phân công. |
| 21 | Thay đổi số khách thực tế | Từ chối bàn nhỏ hoặc người không đúng vai trò. Chọn bàn B05 khi đủ điều kiện. |
| 22 | Khách vãng lai và tranh bàn | Loại bàn đã giữ. Thử lại cùng mã nhận phiên cũ. Hai yêu cầu cùng bàn chỉ mở một phiên. |
| 23 | Giữ hoặc hủy khi đến muộn | Từ chối xử lý trước hạn. Ghi lý do và người thao tác. Hủy mới giải phóng bàn. |
| 24 | Đồng bộ tại tầng API | Hai nguồn Web và Mobile tạo, tra cứu và hủy hai chiều. Nhập sai số trả 404. |
| 25 | Migration và khởi động đồng thời | Hai nhóm kết nối mở cùng cơ sở MySQL. Kiểm tra phiên bản migration, bàn mẫu và phiên đã tạo. |
| 26 | Tranh bàn qua hai nhóm kết nối | Hai lệnh đặt bàn và mở phiên vãng lai tranh bàn cuối. Lịch và phiên được ghi nhất quán. |
| 27 | Đọc danh mục chung | 44 mục, ID duy nhất, ảnh tồn tại. Giá và tình trạng món mẫu khớp Web. |
| 28 | Nhập dữ liệu SQLite 001 | Giữ mã đặt bàn, dữ liệu xác minh và khóa thử lại. Từ chối nhập lại vào cơ sở đã có dữ liệu. |
| 29 | Nhập dữ liệu SQLite 002 | Giữ liên kết nhân viên, phiên và nhật ký. Lỗi nhập giữa chừng hoàn tác giao dịch. |

## Gọi món, thanh toán và trả bàn

**Đạt 15/15 ca** · [Máy chủ và MySQL](evidence/automated-tests.txt)

| Ca | Kiểm tra | Kết quả thực tế |
| --- | --- | --- |
| 30 | Hai đợt, ba trạm | Đợt đầu có 5 suất và 3 phiếu. Sau đợt thứ hai, 6 suất được tính trên một hóa đơn. |
| 31 | Quyền theo trạm | Bếp không được mở trạm ngoài phân công hoặc xác nhận đã phục vụ. Bồi bàn khác bị từ chối. |
| 32 | Gửi đồng thời | Hai nhóm kết nối nhận mã 201 và 200. MySQL có một đợt. Người đã bàn giao phiên mất quyền tra cứu. |
| 33 | Trạm tạm dừng | Hoàn tác cả đợt dù chỉ một món bị chặn. Phiếu cũ vẫn chế biến được. |
| 34 | Giá chốt | Tăng giá 10.000 đồng rồi kết nối lại. Khách thấy giá mới, hóa đơn của suất cũ giữ nguyên giá. |
| 35 | Dữ liệu đợt gọi | Nhận 60 suất với 240 ký tự tiếng Việt mỗi ghi chú. Từ chối đợt trống, 61 suất, ghi chú quá dài và món hết. |
| 36 | Điều chuyển trạm | Chuyển được suất đang chờ và lưu mã phiếu cũ. Từ chối đổi trạm khi đã bắt đầu chế biến. |
| 37 | Duyệt hủy | Hủy trực tiếp suất đang chờ. Quản lý từ chối rồi duyệt đề nghị mới. Chỉ tính suất đã phục vụ. |
| 38 | Món cần xử lý | Chặn lập hóa đơn khi bếp báo thiếu nguyên liệu. Bấm tính tiền lần nữa vẫn chỉ có một yêu cầu. |
| 39 | Mở lại phiên | Hủy yêu cầu, gọi thêm và tính lại. Giữ mã hóa đơn, từ chối thanh toán bằng phiên bản cũ. |
| 40 | Tiền mặt | Từ chối khi thiếu 1 đồng. Hai lệnh đồng thời chỉ ghi một lần thu và trả đúng tiền thừa. |
| 41 | Chuyển khoản | Chỉ thu sau khi xác minh. Ghi khiếu nại đúng hóa đơn và giữ nguyên dữ liệu đã thanh toán. |
| 42 | Đóng không thu | Bắt buộc có lý do. Không tạo hóa đơn 0 đồng. Chỉ bồi bàn được giao mới giải phóng bàn. |
| 43 | Dọn bàn sớm | Nhận được khách tiếp theo sau khi dọn xong. Mã đặt cũ vẫn tra cứu được trạng thái đã tiếp nhận. |
| 44 | Phân công | Chặn người đang bị khóa hoặc phải đổi mật khẩu. Giao được phiên khi tài khoản đủ điều kiện. |

## Các ca máy chủ bổ sung tuần 5

Đối chiếu FR-ADM-003, FR-ADM-004, NFR-SEC-003, FR-ORD-010 và AC-SRS-008.

**Đạt 8/8 ca** · [Máy chủ và MySQL](evidence/automated-tests.txt)

| Mã ca | Kiểm tra | Kết quả thực tế |
| --- | --- | --- |
| W5-01 | Xác minh phiên | Trả đúng nhân viên và hạn dùng. Thời điểm hết hạn giữ nguyên và phản hồi không chứa mã đăng nhập. |
| W5-02 | Đổi mật khẩu bắt buộc | Thu hồi toàn bộ phiên cũ. Mật khẩu mới dùng được. Nhật ký ghi thao tác đổi và không chứa mật khẩu. |
| W5-03 | Mật khẩu mới sai | Từ chối trường bị thiếu, mật khẩu quá ngắn, quá dài hoặc trùng mật khẩu cũ. Thông tin xác thực giữ nguyên. |
| W5-04 | Khóa tài khoản | Lần nhập sai khi đăng nhập và đổi mật khẩu được cộng chung. Hết thời gian khóa, mã phiên cũ vẫn bị từ chối. |
| W5-05 | Hai yêu cầu đổi đồng thời | Chỉ một yêu cầu có thể dùng thành công mật khẩu ban đầu. Yêu cầu còn lại phải xác thực lại. |
| W5-06 | Đổi trạm, giữ nguyên giá | Phát hiện phiên bản món cũ và từ chối cả đợt. Không ghi một phần danh sách suất. |
| W5-07 | Tra cứu sau khi đổi thực đơn | Mã cũ và nội dung cũ trả đúng đợt đã lưu. Không dùng giá mới để tính lại suất đã ghi. |
| W5-08 | Phiên bản và quyền | Từ chối phiên bản món sai định dạng. Bồi bàn cũ mất quyền sau khi bàn được phân công lại. |

## Trạng thái và dữ liệu cục bộ

Bộ nhớ mô phỏng cho phép kiểm tra việc ghi chậm, sai cấu trúc, hết chỗ và các kết quả trả về muộn.

**Đạt 15/15 ca** · [Trạng thái và dữ liệu cục bộ](evidence/state-tests.txt)

| Mã | Kiểm tra | Kết quả thực tế |
| --- | --- | --- |
| C01 | Số điện thoại | Nhận số trong nước và quốc tế hợp lệ. Loại số sai độ dài hoặc đặt dấu cộng sai vị trí. |
| C02 | Trường nhập và giờ đến | Chặn dữ liệu sai và giờ đến vừa trôi qua khi khách đang xem lại thông tin. |
| C03 | Tuổi biểu mẫu | Bỏ bản chưa gửi sau 24 giờ lúc đọc lại. Yêu cầu chờ kết quả vẫn giữ mã cũ. |
| C04 | Đọc và xóa biểu mẫu | Bỏ qua dữ liệu không hợp lệ. Lần ghi chậm không làm xuất hiện lại biểu mẫu đã xóa. |
| C05 | Nội dung từng suất | Giữ ghi chú riêng. Không lưu thông tin đăng nhập, liên hệ, ảnh hoặc mô tả món trong nháp. |
| C06 | Tách lượt khách | Sửa hoặc xóa đúng phiên. Khi bàn được dùng lại, lượt sau không thấy nháp của lượt trước. |
| C07 | Yêu cầu chờ kết quả | Khôi phục mã cũ. Sau khi mở lại phải tra cứu lại dù lần trước đã nhận 404. |
| C08 | Giới hạn lưu | Đọc lại đủ 60 suất với ghi chú tiếng Việt dài 240 ký tự cho mỗi suất. |
| C09 | Dữ liệu hỏng | Nhận diện dữ liệu nháp sai cấu trúc. Chặn ghi đè hoặc tự gửi. |
| C10 | Tách người dùng | Tách nháp theo địa chỉ API và mã bồi bàn. |
| C11 | Ghi chậm và hết chỗ | Thử lưu lại sau lỗi. Phát hiện bản đã thay đổi ở cửa sổ khác trước khi ghi. |
| C12 | Khôi phục đăng nhập | Kiểm tra vai trò từ máy chủ. Chỉ giữ mã phiên và không ghi mật khẩu. |
| C13 | Mở khi mất mạng | Ẩn dữ liệu, cho thử lại. Khi nhận 401 hoặc đăng xuất, xóa quyền tại thiết bị. |
| C14 | Hết hạn và phản hồi trễ | Phiên đã hết hạn bị chặn. Kết quả đăng nhập đến muộn không đảo ngược thao tác đăng xuất. |
| C15 | Đổi mật khẩu | Kiểm tra độ dài, mật khẩu trùng và xác nhận không khớp. |

## Khách hàng trên Web và Expo Web

**Đạt 9/9 nhóm** · [Đặt bàn trên Web và Expo Web](evidence/guest-state.txt)

| Nhóm | Kiểm tra | Kết quả thực tế | Ảnh gốc |
| --- | --- | --- | --- |
| G01 | Lọc thực đơn Web | Giữ nhóm, từ khóa và trạng thái còn bán sau khi tải lại. Xóa bộ lọc trả lại 44 món. | Xem nhật ký |
| G02 | Lỗi biểu mẫu | Chặn mã tra cứu và điện thoại sai. Các trường hợp lệ được giữ lại. Không tạo lượt đặt. | [Ảnh 22](evidence/w5-guest-validation.png) |
| G03 | Khôi phục Web | Khôi phục đủ năm trường. Khách tiếp tục nhập sau khi cân nhắc bỏ biểu mẫu. Số lượt đặt bằng 0. | [Ảnh 23](evidence/w5-guest-restored.png) |
| G04 | Web mất phản hồi | Sau khi tải lại, trang chờ khách xác nhận. Thử lại đúng mã trả về 200 và chỉ có một lượt. | [Ảnh 24](evidence/w5-guest-web-uncertain.png) |
| G05 | Chuyển màn hình | Expo Web giữ bộ lọc và thông tin liên hệ. Xác nhận bỏ rồi tải lại cho biểu mẫu trống. | [Ảnh 25](evidence/w5-guest-discard.png) |
| G06 | Ứng dụng mất phản hồi | Báo đồng thời lỗi tên và điện thoại. Sau khi sửa, khôi phục đúng mã đã gửi và tạo thêm đúng một lượt. | [Ảnh 26](evidence/w5-guest-mobile-uncertain.png) · [Ảnh 27](evidence/w5-guest-recovered.png) |
| G07 | Đồng bộ phiếu đặt | Khi trở lại phiếu, ứng dụng đọc trạng thái đã hủy từ máy chủ. Thiết bị không còn bản nháp. | [Ảnh 28](evidence/w5-guest-status.png) |
| G08 | Web hết chỗ lưu | Không gửi khi chưa lưu được mã. Sau khi cho phép lưu, một lần xác nhận tạo một lượt. | [Ảnh 29](evidence/w5-guest-web-storage.png) |
| G09 | Expo Web hết chỗ lưu | Giữ biểu mẫu, chặn yêu cầu mới khi lưu mã thất bại. Thử lại thành công và không tạo trùng. | [Ảnh 30](evidence/w5-guest-mobile-storage.png) |

## Đăng nhập trên Web nhân viên

**Đạt 7/7 nhóm** · [Đăng nhập và xác minh phiên](evidence/staff-state.txt)

| Nhóm | Kiểm tra | Kết quả thực tế | Ảnh gốc |
| --- | --- | --- | --- |
| S01 | Sai vai trò | Bồi bàn không vào được Web nhân viên. Không còn mã đăng nhập được lưu trong thẻ. | Xem nhật ký |
| S02 | Đổi mật khẩu | Chặn xác nhận sai. Đổi thành công ghi một sự kiện và yêu cầu đăng nhập lại. | [Ảnh 31](evidence/w5-staff-change.png) |
| S03 | Mở lại quầy | Tải lại trang khôi phục đúng tài khoản lễ tân sau khi kiểm tra với máy chủ. Không lưu mật khẩu. | [Ảnh 32](evidence/w5-staff-session.png) |
| S04 | Mất mạng khi mở | Ẩn bảng điều hành. Nối mạng và chọn Thử lại khôi phục quyền. | [Ảnh 33](evidence/w5-staff-offline.png) |
| S05 | Phiên hết hạn | Làm mới đưa về đăng nhập. Tải lại thẻ vẫn yêu cầu đăng nhập. | [Ảnh 34](evidence/w5-staff-expired.png) |
| S06 | Đăng xuất | Thu ngân đăng xuất nhận 204. Mã đã bị xóa khỏi thẻ và cơ sở dữ liệu. | Xem nhật ký |
| S07 | Nhập sai liên tiếp | Lần thứ năm hiển thị thông báo tạm khóa trong 15 phút. MySQL ghi đúng năm lần sai. | [Ảnh 35](evidence/w5-staff-locked.png) |

## Bản nháp trên tablet chạy Expo Web

**Đạt 10/10 nhóm** · [Bản nháp gọi món trên tablet](evidence/tablet-state.txt)

| Nhóm | Kiểm tra | Kết quả thực tế | Ảnh gốc |
| --- | --- | --- | --- |
| T01 | Mất mạng khi soạn | Sửa được ghi chú từng suất. Sau khi nối mạng, số phiếu bếp vẫn bằng 0. | [Ảnh 36](evidence/w5-tablet-offline.png) |
| T02 | Hai bàn cùng có nháp | Khôi phục đúng B01 và B03. Ghi chú còn đủ, chặn yêu cầu tính tiền khi còn nháp. | [Ảnh 37](evidence/w5-tablet-two-tables.png) · [Ảnh 38](evidence/w5-tablet-reopen.png) |
| T03 | Đổi nhân viên | Người khác không thấy nháp. Đăng nhập lại bằng tài khoản ban đầu khôi phục cả hai bàn. | [Ảnh 39](evidence/w5-tablet-logout.png) · [Ảnh 40](evidence/w5-tablet-isolation.png) |
| T04 | Đổi người phụ trách | Khi B01 được chuyển đi, bồi bàn cũ mất quyền mở bàn và chỉ nháp B01 bị loại. | Xem nhật ký |
| T05 | Đổi giá và trạm | Cả hai suất đều phải được rà soát. Giao diện hiển thị giá mới và tên trạm mới. | [Ảnh 41](evidence/w5-tablet-changed.png) |
| T06 | Máy chủ đã ghi | Sau khi tải lại, tra cứu tìm thấy đúng một đợt với một phiếu và hai suất. Không gửi thêm. | [Ảnh 42](evidence/w5-tablet-pending.png) · [Ảnh 43](evidence/w5-tablet-resolved.png) |
| T07 | Máy chủ chưa ghi | Tra cứu nhận 404. Mở lại phải kiểm tra tiếp. Gửi cùng mã và nội dung chỉ tạo thêm một đợt. | [Ảnh 44](evidence/w5-tablet-retry.png) |
| T08 | Bộ nhớ đầy | Hiện cảnh báo và khóa gửi. Sau khi có chỗ trống, thao tác thử lưu lại thành công. | [Ảnh 45](evidence/w5-tablet-storage.png) |
| T09 | Hết hạn và tính tiền | Đăng nhập lại đúng người vẫn còn nháp. Phiên đã khóa tính tiền chặn gửi thêm và cho bỏ suất. | [Ảnh 46](evidence/w5-tablet-billing-lock.png) |
| T10 | Nháp hỏng | Cô lập bản lỗi, hỏi trước khi xóa. Hai đợt đã ghi trên máy chủ vẫn còn nguyên. | [Ảnh 47](evidence/w5-tablet-corrupt.png) |

## Hồi quy giao diện khách hàng

**Đạt 10/10 nhóm** · [Hồi quy ứng dụng khách](evidence/customer-results.txt)

| Nhóm | Kiểm tra | Kết quả thực tế | Ảnh gốc |
| --- | --- | --- | --- |
| K01 | Bố cục Web | Bốn trang khách hiển thị ở 360 và 1366 px, không tràn ngang. | Xem nhật ký |
| K02 | Thực đơn Web | Thử tải lại sau lỗi mạng, lọc món còn bán, xem kết quả trống và xóa bộ lọc. | Xem nhật ký |
| K03 | Dữ liệu món | Giờ phục vụ và 44 giá bán, trạng thái món khớp API. Tìm được món bằng từ khóa không dấu. | [Ảnh 48](evidence/customer-web-menu.png) |
| K04 | Lịch đặt | Tải lại được lịch. Khi điện thoại sai, giữ các trường khác. | Xem nhật ký |
| K05 | Bàn 8 người | Từ chối lượt thứ hai cùng giờ 18 giờ 30 khi đã hết bàn đủ chỗ. Vẫn sửa được biểu mẫu. | [Ảnh 49](evidence/customer-web-no-table.png) |
| K06 | Tra cứu và hủy | Giữ lượt khi khách đổi ý. Đọc lại kết quả sau khi mất phản hồi hủy. Từ chối số điện thoại sai. | Xem nhật ký |
| K07 | Thực đơn Expo Web | Tải lại, tìm không dấu, ẩn món hết và xóa bộ lọc thành công. | Xem nhật ký |
| K08 | Tạo lượt Expo Web | Chặn số sai. Khi mất phản hồi, cùng mã yêu cầu trả 200 và đúng mã đặt bàn. | [Ảnh 50](evidence/customer-expo-retry.png) |
| K09 | Ứng dụng sang Web | Đặt bằng Expo Web, tra cứu và hủy trên Web. Ứng dụng nhận trạng thái mới khi quay lại. | Xem nhật ký |
| K10 | Web sang ứng dụng | Đặt trên Web, từ chối điện thoại sai và hủy bằng Expo Web. Hai kênh cùng hiện đã hủy. | Xem nhật ký |

## Hồi quy Web nhân viên và tablet

**Đạt 13/13 nhóm** · [Hồi quy Web nhân viên](evidence/staff-results.txt) · [Hồi quy tablet bồi bàn](evidence/waiter-results.txt)

| Nhóm | Kiểm tra | Kết quả thực tế | Ảnh gốc |
| --- | --- | --- | --- |
| N01 | Lễ tân | Lọc lịch theo tên, giờ và trạng thái. Tiếp nhận khách tại B03 và kiểm tra phân quyền. | [Ảnh 59](evidence/staff-reception.png) · [Ảnh 67](evidence/staff-reception-390.png) |
| N02 | Bếp | Giới hạn theo trạm, lọc phiếu, xem ghi chú, cập nhật từng suất và báo sự cố. | [Ảnh 60](evidence/staff-kds.png) · [Ảnh 68](evidence/staff-kds-390.png) |
| N03 | Quản lý | Duyệt hủy, đổi trạm, dừng trạm và đổi giá. Giữ giá đã chốt cho suất cũ. | [Ảnh 61](evidence/staff-manager.png) · [Ảnh 62](evidence/staff-approval.png) · [Ảnh 63](evidence/staff-menu.png) · [Ảnh 64](evidence/staff-stations.png) · [Ảnh 69](evidence/staff-manager-390.png) |
| N04 | Yêu cầu tính tiền | Chặn hóa đơn khi còn suất chưa xử lý. Hủy yêu cầu, tiếp tục phiếu cũ và mở lại trạm. | Xem nhật ký |
| N05 | Thu ngân | Hóa đơn 784.000 đồng, khách đưa 800.000 đồng, trả 16.000 đồng. Ghi nhận khiếu nại và đối chiếu chuyển khoản. | [Ảnh 65](evidence/staff-cashier.png) · [Ảnh 66](evidence/staff-paid.png) · [Ảnh 70](evidence/staff-cashier-390.png) |
| N06 | Đóng phiên | Dọn và trả bàn. Đóng không thu tiền không tạo thêm hóa đơn. Giữ đúng 2 hóa đơn, 2 giao dịch. | Xem nhật ký |
| B01 | Nháp mất mạng | Vẫn sửa được nháp. Kết nối lại chưa tạo đợt ở bếp. | [Ảnh 51](evidence/waiter-offline.png) |
| B02 | Soạn món | Kiểm tra vai trò, 44 món, bộ lọc, tình trạng bán, cảnh báo dị ứng, bỏ suất và lưu theo phiên. | [Ảnh 52](evidence/waiter-draft.png) |
| B03 | Gửi 5 suất | Ba trạm nhận phiếu. Tra cứu sau khi mất phản hồi tìm thấy một đợt duy nhất. | [Ảnh 53](evidence/waiter-review.png) · [Ảnh 54](evidence/waiter-unknown.png) |
| B04 | Trạm dừng | Bếp nóng dừng nhận món. Đợt mới bị từ chối, nháp còn sửa được và các phiếu cũ còn nguyên. | [Ảnh 55](evidence/waiter-station.png) |
| B05 | Gửi lại | Ngắt trước khi ghi, tra cứu nhận 404. Gửi lại cùng mã và nội dung chỉ tạo thêm một đợt. | Xem nhật ký |
| B06 | Phục vụ và thu tiền | Hai đợt có suất hủy trực tiếp và suất hủy qua duyệt. Bốn suất đã phục vụ tạo hóa đơn 586.000 đồng. | [Ảnh 56](evidence/waiter-status.png) |
| B07 | Bàn chờ dọn | Ở chiều rộng 390 px, xác nhận dọn xong mới trả bàn về trạng thái sẵn sàng. | [Ảnh 57](evidence/waiter-narrow.png) · [Ảnh 58](evidence/waiter-cleaning.png) |

## Điện thoại và tablet Android giả lập

A01 đến A06 thực hiện ngày 14/12. A07 và A08 dùng dữ liệu mới ngày 15/12. Các bước này được thao tác trực tiếp trên giả lập.

**Đạt 8/8 bước** · [Đặt bàn và gọi hai suất tại B03](evidence/android-mysql.txt) · [Khôi phục đợt gọi và hết phiên](evidence/android-recovery.txt)

| Bước | Môi trường | Kết quả quan sát | Ảnh gốc |
| --- | --- | --- | --- |
| A01 | Điện thoại, 14/12 | Bấm Quay lại khi đang nhập. Ứng dụng hỏi trước khi bỏ biểu mẫu và cho tiếp tục nhập. | [Ảnh 02](evidence/android-guest-back.png) |
| A02 | Điện thoại, 14/12 | Chặn số 123. Sau khi sửa và buộc đóng ứng dụng, khôi phục đủ năm trường của nhóm 4 khách. | [Ảnh 01](evidence/android-guest-invalid.png) · [Ảnh 03](evidence/android-guest-restored.png) |
| A03 | Điện thoại, 14/12 | Mã SM-QWR1P1DG giữ nguyên khi thử lại sau lúc mất phản hồi. MySQL có đúng một lượt đặt. | [Ảnh 04](evidence/android-guest-review.png) · [Ảnh 05](evidence/android-guest-pending.png) · [Ảnh 06](evidence/android-guest-reopened.png) · [Ảnh 07](evidence/android-guest-receipt.png) |
| A04 | Tablet, 14/12 | Ngắt mạng khi đã tải bàn. Sửa được hai ghi chú riêng và hiển thị trạng thái đã lưu trên thiết bị. | [Ảnh 08](evidence/android-tablet-session.png) · [Ảnh 09](evidence/android-tablet-offline.png) |
| A05 | Tablet, 14/12 | Mở lại khi mất mạng chưa hiện bàn. Sau khi xác minh phiên, cả hai suất trở lại. Bếp có 0 phiếu. | [Ảnh 10](evidence/android-tablet-offline-start.png) · [Ảnh 11](evidence/android-tablet-restored.png) · [Ảnh 12](evidence/android-tablet-resume.png) · [Ảnh 13](evidence/android-tablet-notes.png) |
| A06 | Tablet, 14/12 | Ngắt phản hồi đầu. Hai lần gửi nhận 201 và 200, tạo một đợt, hai phiếu, hai suất tổng 328.000 đồng. | [Ảnh 14](evidence/android-tablet-review.png) · [Ảnh 15](evidence/android-tablet-replay.png) |
| A07 | Tablet, 15/12 | Giữ gián đoạn sau khi ghi. Khởi động lại và tra cứu nhận 200. Giữ đúng một đợt, một phiếu, một suất 119.000 đồng. | [Ảnh 16](evidence/android-tablet-recheck-review.png) · [Ảnh 17](evidence/android-tablet-pending.png) · [Ảnh 18](evidence/android-tablet-reopened.png) · [Ảnh 19](evidence/android-tablet-check-key.png) · [Ảnh 20](evidence/android-tablet-resolved.png) |
| A08 | Tablet, 15/12 | Chủ động cho mã phiên hết hạn. Tải lại danh sách nhận 401 và trở về đăng nhập. | [Ảnh 21](evidence/android-tablet-expired.png) |
