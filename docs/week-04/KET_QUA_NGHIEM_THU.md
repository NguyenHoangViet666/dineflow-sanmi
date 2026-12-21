# Nghiệm thu DineFlow SANMI tuần 4

Ngày kiểm tra 13/12/2026. Phạm vi là các giao diện cốt lõi theo mục 12 của BRD v1.2, SRS v1.1 và Screen Flow v1.1. [Quy trình chạy thử](README.md) mô tả cách chuyển vai trò. [Tài liệu API](API.md) mô tả dữ liệu và điều kiện của từng lệnh.

**Kết quả** — Đạt 44/44 ca tự động và 23/23 nhóm thao tác trên trình duyệt. Hai ứng dụng còn được chạy trực tiếp trên giả lập Android API 36 bằng Expo Go 58.0.6. Các lượt thử Android được ghi riêng. [Thư mục minh chứng](evidence/) có 37 ảnh PNG và 8 tệp nhật ký.

## Số liệu kiểm thử

| Phần kiểm tra | Kết quả | Đối chiếu |
|---|---|---|
| Máy chủ và dữ liệu tuần 3 | Đạt 29/29. Gồm 4 ca HTTP, 11 ca đặt bàn, 11 ca tài khoản và tiếp nhận, 1 ca danh mục, 2 ca nhập dữ liệu cũ | [Nhật ký 44 ca](evidence/automated-tests.txt) |
| Nghiệp vụ tuần 4 | Đạt 15/15. Gửi nhiều đợt, chia trạm, hủy, phê duyệt, khóa phiên, thu tiền, dọn bàn và phân quyền | [Mã kiểm thử](../../services/api/test/dining.test.mjs) |
| Khách trên Web và Expo Web | Đạt 10/10 nhóm. Edge 159, Web 360 × 800 và 1366 × 900, Expo Web 390 × 844 | [Kết quả khách](evidence/customer-results.txt) |
| Bồi bàn trên Expo Web | Đạt 7/7 nhóm. Chromium 158, 1280 × 900 và 390 × 844 | [Kết quả bồi bàn](evidence/waiter-results.txt) |
| Web nhân viên | Đạt 6/6 nhóm trong một kịch bản liên vai trò. Chrome, 1366 × 960 và 390 × 844 | [Kết quả nhân viên](evidence/staff-results.txt) |
| Ứng dụng khách trên Android | Đặt, tra cứu và hủy thành công theo cả hai chiều Android và Web | [Đối chiếu với Web](evidence/customer-native.txt) |
| Ứng dụng bồi bàn trên Android | Tablet giả lập 1280 × 800. Gửi hai đợt, phục vụ ba suất, yêu cầu tính tiền và xác nhận dọn bàn | [Đối chiếu với API](evidence/waiter-native.txt) |
| Kiểm tra bản dựng | Hai ứng dụng qua kiểm tra kiểu và xuất gói JavaScript cho Android. Web nhân viên qua kiểm tra mã và biên dịch | [Nhật ký bản dựng](evidence/build-results.txt) |
| Dữ liệu cục bộ sau cập nhật | MySQL 9.2.0, đủ ba bản cập nhật, 6 bàn, 1 lượt đặt, 44 món và 3 trạm. API trả 200 ở cả /healthz và /api/v1/menu | [Đối chiếu sau khởi động lại](evidence/local-mysql.txt) |

Máy kiểm tra dùng Windows và Node.js 24.13.0. Các kịch bản ghi dữ liệu dùng cơ sở MySQL riêng. Hai ca nhập SQLite kiểm tra khả năng chuyển dữ liệu cũ vào MySQL. Trên cơ sở cục bộ, đối chiếu toàn bộ trường của 6 bàn và 1 lượt đặt trước và sau bản 003 cho kết quả giống nhau. Không tạo tài khoản mẫu trên cơ sở này.

Lần chạy đầu khi mở đồng thời giả lập và nhiều tiến trình kiểm thử đã thiếu bộ nhớ. Sau khi khởi động lại MySQL thử nghiệm, các tệp kiểm thử chạy lần lượt. Các ca tranh chấp vẫn gửi yêu cầu đồng thời qua hai nhóm kết nối độc lập. Lần chạy cuối mất 127,126 giây với 0 ca lỗi, 0 ca hủy và 0 ca bỏ qua. Ngày 18/12 trong nhật ký khách là ngày đặt thử, sau ngày chạy 5 ngày.

## Đối chiếu giao diện và nghiệp vụ

- **Khách hàng** (FR-RES-001 đến 005, AC-SRS-021/023). Mã SM-YP1FNJ9V được [tạo trên Android](evidence/customer-android-booked.png) rồi hủy trên Web. Mã SM-0Z26GBBC được [tạo trên Web](evidence/customer-web-booked.png), [tra cứu](evidence/customer-android-lookup.png) và [hủy trên Android](evidence/customer-android-cancel.png). [Web hiển thị trạng thái đã hủy](evidence/customer-web-canceled.png). Khi sai số điện thoại, khách không xem được dữ liệu. Kiểm tra thêm [tìm món](evidence/customer-web-menu.png), [hết bàn](evidence/customer-web-no-table.png) và [mất phản hồi](evidence/customer-expo-retry.png).
- **Lễ tân và phân công** (AC-SRS-003/013, FR-TAB-005). [Tiếp nhận và giao phiên tại B03](evidence/staff-reception.png). Sau khi chuyển người phụ trách, người cũ mất quyền truy cập. Nhân viên bị khóa hoặc buộc đổi mật khẩu chưa thể nhận bàn. Phiên chờ dọn giữ nguyên người phụ trách.
- **Bồi bàn** (FR-ORD-001 đến 005, AC-SRS-005/006/008/012). [Hai suất cùng món có ghi chú riêng](evidence/waiter-draft.png). [Bản nháp khi mất mạng](evidence/waiter-offline.png) còn sửa được và chưa tạo phiếu. Nếu [mất phản hồi](evidence/waiter-unknown.png) sau khi lưu, tra mã yêu cầu tìm đúng một đợt. Khi yêu cầu chưa đến máy chủ, tra cứu trả 404 và gửi lại cùng khóa tạo đúng một đợt.
- **Bếp và quản lý** (AC-SRS-007/010/011, R-19 đến R-21). [Bếp cập nhật từng suất theo trạm](evidence/staff-kds.png). [Quản lý xem ca](evidence/staff-manager.png), [duyệt hủy](evidence/staff-approval.png), chuyển trạm khi món còn chờ và [dừng nhận món mới](evidence/staff-stations.png). Phiếu cũ vẫn chế biến được. Giá đã chốt của suất không thay đổi khi [sửa thực đơn](evidence/staff-menu.png).
- **Thu ngân và bàn giao** (FR-BIL-006, AC-SRS-009/014 đến 017/020). Chặn hóa đơn khi suất chưa xử lý xong. Hủy yêu cầu tính tiền cho phép gọi thêm. Từ chối phiên bản hóa đơn cũ và chặn thu trùng. Xác nhận chuyển khoản thủ công sau khi đối chiếu. Khiếu nại có liên kết với hóa đơn đã thu. Đóng phiên không thu cần lý do và không tạo hóa đơn 0 đồng.

## Ba lần thử tính tiền độc lập

| Kịch bản | Đối chiếu kết quả |
|---|---|
| Web nhân viên | [B03 phải thu 784.000 đồng](evidence/staff-cashier.png). Nhập thiếu 1 đồng bị chặn. Khách đưa 800.000 đồng, trả lại 16.000 đồng. [Sau khi thu](evidence/staff-paid.png), kiểm tra thêm một phiên chuyển khoản và một phiên đóng không thu. MySQL có hai hóa đơn và hai giao dịch. |
| Bồi bàn trên Expo Web | Hai đợt, một suất hủy trực tiếp và một suất hủy sau phê duyệt. Bốn suất đã phục vụ được tính chung 586.000 đồng. [Trạng thái suất](evidence/waiter-status.png) và [bàn chờ dọn](evidence/waiter-cleaning.png). |
| Tablet Android | API tiếp nhận khách ở B03. Bồi bàn [chọn món](evidence/android-waiter-order.png) và [gửi đợt](evidence/android-waiter-sent.png) trên tablet. API bếp cập nhật [ba suất sẵn sàng](evidence/android-waiter-ready.png). Bồi bàn [xác nhận phục vụ](evidence/android-waiter-served.png) và [yêu cầu tính tiền](evidence/android-waiter-billing.png). Bulgogi 189.000 đồng, Ramen 179.000 đồng và trà xanh nóng 49.000 đồng. API thu ngân ghi nhận thu 417.000 đồng, khách đưa 1.000.000 đồng và nhận lại 583.000 đồng. Bàn [chờ dọn](evidence/android-waiter-cleaning.png) đến khi bồi bàn xác nhận. [Danh sách hết bàn phụ trách](evidence/android-waiter-released.png) và API lễ tân báo B03 sẵn sàng. |

## Chạy lại

Thực hiện tại thư mục gốc theo [cấu hình MySQL](../../README.md). Dùng tài khoản thử nghiệm và cơ sở riêng cho mỗi nhóm. Các kịch bản trình duyệt cần Playwright và trình duyệt tương ứng. Hai kịch bản khách và nhân viên lưu ảnh cùng tên vào thư mục minh chứng. Sao lưu ảnh trước nếu muốn giữ nguyên lần chụp cũ.

1. Đặt `SANMI_MYSQL_TEST_URL` với tiền tố cơ sở dữ liệu `sanmi_test`. Chạy `npm.cmd run test:smoke`. Bộ kiểm thử tạo và dọn các cơ sở dữ liệu tạm.
2. Với [kịch bản khách](customer-qa.cjs), mở API tại 127.0.0.1 cổng 5000 với `SANMI_MYSQL_URL` trỏ đến cơ sở thử trống. Đặt `EXPO_PUBLIC_API_URL=http://127.0.0.1:5000` rồi chạy `npm.cmd run dev:customer-mobile:web` tại cổng 8082. Trong cửa sổ khác, đặt `SANMI_GUEST_QA=1` và chạy `node docs/week-04/customer-qa.cjs` với Edge và gói `playwright-core`. Dùng Edge để chạy cả phần Expo Web.
3. Chạy [kịch bản bồi bàn](../../apps/waiter-mobile/test/README.md) với API cổng 5002 và ứng dụng cổng 8081.
4. Với [kịch bản nhân viên](../../apps/staff-web/test/week4.browser.mjs), đặt `SANMI_MYSQL_TEST_URL` như bước 1, `VITE_API_BASE_URL=http://127.0.0.1:5001` rồi chạy `npm.cmd run build --workspace @sanmi/staff-web` và `node --test apps/staff-web/test/week4.browser.mjs`. Để trống cổng 5001 và 5174 cho kịch bản. Nếu cần, đặt `CHROME_PATH` và `PLAYWRIGHT_PACKAGE` theo vị trí cài đặt. Sau khi thử, gỡ biến `VITE_API_BASE_URL` trong cửa sổ này và biên dịch lại để dùng cấu hình mặc định.
5. Mở Expo Go trên giả lập Android. Đặt `EXPO_PUBLIC_API_URL` tới API thử nghiệm mà giả lập truy cập được rồi chạy `npm.cmd run dev:customer-mobile` hoặc `npm.cmd run dev:mobile`. Dùng các bước theo vai trò trong [hướng dẫn tuần 4](README.md). Đối chiếu mã đặt hai chiều và kiểm tra lại trạng thái bàn ở lễ tân sau khi dọn.

## Giới hạn

Đã chỉnh tỷ lệ ảnh đầu trang khách trên Android, tăng giới hạn riêng của lệnh gửi đợt để chứa 60 ghi chú tiếng Việt dài 240 ký tự và xử lý yêu cầu tính tiền lặp mà không tạo thêm hóa đơn. Xem [trang đầu sau khi chỉnh](evidence/customer-android-home.png).

Tuần 4 giữ bản nháp trong bộ nhớ. Tuần 5 sẽ kiểm tra lưu và khôi phục sau khi đóng ứng dụng. Phạm vi thử tuần này chưa gồm thiết bị vật lý, kiểm thử tải, phát hành APK, tích hợp ngân hàng hoặc cấu hình quản trị chuyên sâu.

