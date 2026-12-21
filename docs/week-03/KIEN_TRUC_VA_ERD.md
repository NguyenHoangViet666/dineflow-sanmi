# Kiến trúc và ERD vật lý tuần 3

## Kiến trúc

DineFlow phục vụ một nhà hàng SANMI. Customer Web và Customer Mobile dùng API chung để xem thực đơn, đặt bàn, tra cứu và hủy. Web lễ tân truy cập API nghiệp vụ bằng danh tính nhân viên. Tablet bồi bàn truy xuất các phiên được giao. Node.js xử lý quyền, kiểm tra điều kiện và ghi vào MySQL/InnoDB qua pool kết nối `mysql2`. Khi cần cập nhật dữ liệu, client tải lại snapshot từ API có quyền phù hợp.

```mermaid
flowchart LR
    GuestWeb[Customer Web]
    GuestApp[Customer Mobile Android]
    Staff[Web lễ tân]
    Tablet[Tablet bồi bàn Android]
    Router[HTTP API Node.js]
    Auth[Xác thực và phân quyền]
    Flow[Đặt bàn và phiên phục vụ]
    Catalog[Danh mục thực đơn]
    DB[(MySQL InnoDB)]
    GuestWeb --> Router
    GuestApp --> Router
    Staff --> Router
    Tablet --> Router
    Router --> Catalog
    Router --> Auth
    Router --> Flow
    Auth --> Flow
    Auth --> DB
    Flow --> DB
```

API là điểm xác nhận trạng thái. Giá trị ngày và giờ của lượt đặt dùng múi giờ `Asia/Ho_Chi_Minh`. CSDL lưu mốc thời gian Unix mili giây bằng `BIGINT`. Timestamp trong phản hồi API dùng ISO 8601. Giá VND dùng số nguyên. Các ràng buộc dữ liệu, khóa ngoại và giao dịch bảo vệ trạng thái nghiệp vụ.

### Quyền và phạm vi dữ liệu

| Vai trò | Phạm vi tuần 3 | Phạm vi thiết kế kế tiếp |
| --- | --- | --- |
| Khách | Đọc thực đơn, tạo lượt đặt, tra cứu/hủy bằng mã và số điện thoại | Cùng quyền trên Mobile và Web |
| Lễ tân | Xem lịch và bàn, check-in, nhận khách vãng lai, phân công bồi bàn | Xử lý quá giờ và lưu vết, theo dõi bàn chờ dọn |
| Bồi bàn | Đọc danh sách và chi tiết phiên được giao | Gửi order, cập nhật suất đã phục vụ, yêu cầu tính tiền, xác nhận dọn theo quyền phiên |
| Bếp | Thiết kế API và dữ liệu | Đọc phiếu và cập nhật suất tại trạm được gán |
| Thu ngân | Thiết kế API và dữ liệu | Tạo hóa đơn, chốt một khoản thanh toán hoặc đóng không thu theo điều kiện |
| Quản lý | Thiết kế API và dữ liệu | Cấu hình món và trạm, xử lý yêu cầu duyệt, theo dõi vận hành |
| Quản trị | Thiết kế API và dữ liệu | Quản lý tài khoản, vai trò và gán trạm cho nhân viên bếp |

Kiểm tra danh tính, vai trò và quan hệ với đối tượng ở máy chủ, kể cả khi client biết ID của phiên hay phiếu. Nhân viên có một vai trò nghiệp vụ. Phân công trạm bếp là phạm vi dữ liệu của vai trò bếp. Token nhân viên có hạn dùng và MySQL chỉ lưu giá trị băm. Mật khẩu lưu dưới dạng dẫn xuất có salt. Tài khoản bị khóa tạm 15 phút sau 5 lần đăng nhập sai liên tiếp theo FR-ADM-004. Khi tài khoản cần đổi mật khẩu, API từ chối cấp token theo FR-ADM-003. Giao diện đổi hoặc cấp lại mật khẩu thuộc phần quản trị tiếp theo. Nhật ký nghiệp vụ chỉ lưu trường cần truy vết và loại trừ mật khẩu, token cùng thông tin liên hệ không cần cho thao tác.

### Giao dịch và đồng bộ

- Lệnh thay đổi lịch chạy trong một giao dịch InnoDB và khóa dòng `schedule_lock.id = 1` bằng `SELECT ... FOR UPDATE` trước khi kiểm tra xung đột và ghi. Đặt bàn, hủy, mở phiên và xử lý quá giờ dùng cùng hàng khóa. Các đọc/ghi trong giao dịch dùng một kết nối từ pool. Khoảng chiếm dụng là nửa mở, từ thời điểm bắt đầu đến khi hết thời gian phục vụ và dọn. Hai khoảng chạm biên không trùng. Mốc mặc định là 90 phút dùng bàn, 15 phút dọn và 15 phút đánh dấu quá giờ.
- Tạo đặt bàn truy xuất `request_key` và so khớp hàm băm của nội dung chuẩn hóa trong cùng giao dịch. Thử lại cùng dữ liệu trả cùng mã đặt bàn. Thử lại cùng khóa với dữ liệu khác trả 409. Hai kênh giữ đúng khóa và nội dung khi chưa rõ kết quả gửi.
- Check-in kiểm tra lượt đặt, số khách thực tế, bàn và tài khoản bồi bàn trong cùng giao dịch. Cột sinh `active_table_code` lấy mã bàn khi phiên chưa giải phóng và nhận `NULL` khi phiên đã giải phóng. Chỉ mục `UNIQUE` trên cột này ngăn phiên đang mở thứ hai. Liên kết duy nhất theo lượt đặt ngăn tạo phiên thứ hai cho cùng lượt. Ghi nhận check-in và phân công cùng phiên trước khi trả kết quả.
- Xác thực khóa hàng nhân viên trong giao dịch kiểm tra và cập nhật số lần đăng nhập sai. Việc gán bồi bàn vẫn kiểm tra vai trò, trạng thái hoạt động và phiên tại máy chủ.
- Tablet lấy dữ liệu đã commit khi tải lại. Khi bổ sung realtime, ghi `outbox_events` cùng dữ liệu nghiệp vụ, phát sau commit và dùng `event_id` cùng `entity_version` để loại thông báo lặp hoặc cũ. Client tải lại snapshot khi kết nối lại hoặc hụt phiên bản.

## ERD và dữ liệu triển khai

[Migration 001 đặt bàn](../../services/api/src/migrations/mysql/001-reservations.sql) tạo bảng lịch, bàn và đặt bàn. [Migration 002 vận hành](../../services/api/src/migrations/mysql/002-operations.sql) bổ sung dữ liệu phiên, tài khoản, token và nhật ký. Khi nhiều API cùng khởi động, khóa MySQL `GET_LOCK` theo tên database điều phối migration. DDL dùng `CREATE TABLE IF NOT EXISTS` để có thể chạy lại nếu lần trước bị gián đoạn. Sau phần tạo bảng, dữ liệu khởi tạo và phiên bản `schema_migrations` được ghi cùng giao dịch. Dữ liệu lịch sử SQLite có thể nhập qua công cụ chuyển đổi riêng. Khi chuyển, giữ mã đặt bàn, khoảng chiếm dụng, khóa thử lại ban đầu, cùng dữ liệu phiên, nhân viên và nhật ký nếu nguồn có.

```mermaid
erDiagram
    DINING_TABLES ||--o{ RESERVATIONS : "giữ theo lịch"
    DINING_TABLES ||--o{ DINING_SESSIONS : "phục vụ"
    RESERVATIONS o|--o| DINING_SESSIONS : "check-in"
    EMPLOYEES ||--o{ EMPLOYEE_TOKENS : "đăng nhập"
    EMPLOYEES o|--o{ DINING_SESSIONS : "mở phiên"
    EMPLOYEES o|--o{ DINING_SESSIONS : "phụ trách"
    EMPLOYEES ||--o{ STAFF_ACTIONS : "thao tác"
```

| Thực thể logic SRS §9.3 | Ánh xạ vật lý | Ràng buộc và truy vấn chính |
| --- | --- | --- |
| DiningTable | `dining_tables` | PK `code`, sức chứa dương và cờ hoạt động. Lịch giữ chỗ lấy từ reservation. Phiên mở xác định bàn đang phục vụ. |
| Customer, Reservation | `reservations` | PK `code`, FK `table_code`, tên và điện thoại liên hệ theo lượt đặt. Chỉ mục khoảng chiếm dụng hỗ trợ tìm lịch theo bàn và thời điểm. Mã cùng điện thoại xác minh tra cứu/hủy. |
| IdempotencyRequest cho đặt bàn | `reservations.request_key` và `request_hash` | Khóa yêu cầu duy nhất và băm nội dung. Mã đặt bàn là định danh riêng dùng trong luồng khách hàng. |
| DiningSession | `dining_sessions` | PK `id`, FK `table_code`, `reservation_code` tùy chọn, `opened_by` và `waiter_id` tham chiếu nhân viên. Số khách và mốc sử dụng/dọn hỗ trợ kiểm tra sức chứa và lịch. Chỉ mục duy nhất bảo vệ bàn đang phục vụ và lượt đặt liên kết. Dữ liệu phiên nhập từ SQLite 001 có thể thiếu một số trường mới. Phiên vãng lai lưu khóa và băm lệnh theo người mở. |
| UserAccount, Employee, Role | `employees` | ID nhân viên, tên đăng nhập duy nhất theo dạng chuẩn hóa, vai trò, cờ hoạt động, dữ liệu băm mật khẩu và kiểm soát đăng nhập. |
| Khóa lịch | `schedule_lock` | Dòng `id = 1` điều phối các giao dịch ghi đặt bàn và tiếp đón theo thứ tự. |
| Auth session | `employee_tokens` | FK nhân viên, băm token, hạn dùng. Thu hồi khi đăng xuất. |
| AuditLog | `staff_actions` | FK người thao tác, mã đặt và mã phiên khi có đối tượng tương ứng. Ghi loại hành động, thời điểm và chi tiết JSON. |

Ánh xạ giữ khách dưới dạng thông tin liên hệ tại thời điểm đặt, phù hợp luồng P0 không cần tài khoản khách. Khi nghiệp vụ cần hồ sơ khách độc lập, migration có thể thêm `customers` và FK tùy chọn, bảo toàn dữ liệu đặt cũ và thông tin dùng để xác minh. Việc thời gian lưu giữ thông tin liên hệ và nhật ký cần có chính sách trước khi xuất môi trường thực.

## Thiết kế vật lý cho các bước P0 kế tiếp

Thực đơn tuần 3 được đọc từ danh mục mẫu. Các bảng dưới đây là cấu trúc đích khi chuyển thực đơn, phân trạm và gọi món vào MySQL. Dùng InnoDB với `utf8mb4`, khóa ngoại có kiểu và collation tương thích, ràng buộc `CHECK` cho miền dữ liệu, cùng chỉ mục cho khóa ngoại thường lọc. `VARCHAR(n)` dành cho mã có giới hạn và `TEXT` dành cho mô tả. ID số dùng `BIGINT` để tương thích với phiên hiện có. Cột tham chiếu mã nhân viên dùng cùng kiểu `VARCHAR(64)` và collation `ascii_bin` với `employees.id`. Ưu tiên vô hiệu hóa bản ghi cấu hình còn được tham chiếu để giữ lịch sử phục vụ đối soát.

```mermaid
erDiagram
    CUISINES o|--o{ MENU_ITEMS : "phân nhóm"
    KITCHEN_STATIONS ||--o{ MENU_ITEMS : "chế biến"
    EMPLOYEES ||--o{ KITCHEN_STAFF_STATIONS : "được gán"
    KITCHEN_STATIONS ||--o{ KITCHEN_STAFF_STATIONS : "cấp phạm vi"
    DINING_SESSIONS ||--o{ ORDER_BATCHES : "gọi theo đợt"
    ORDER_BATCHES ||--|{ ORDER_ITEMS : "gồm từng suất"
    MENU_ITEMS ||--o{ ORDER_ITEMS : "được đặt"
    ORDER_BATCHES ||--|{ KITCHEN_TICKETS : "chia theo trạm"
    KITCHEN_STATIONS ||--o{ KITCHEN_TICKETS : "nhận phiếu"
    KITCHEN_TICKETS ||--|{ KITCHEN_TICKET_LINES : "gồm từng suất"
    ORDER_ITEMS ||--|| KITCHEN_TICKET_LINES : "định tuyến"
    ORDER_ITEMS ||--o{ KITCHEN_EVENTS : "tiến độ"
    ORDER_ITEMS ||--o{ APPROVAL_REQUESTS : "yêu cầu hủy"
    DINING_SESSIONS ||--o| BILLS : "tổng hợp"
    BILLS ||--|{ BILL_LINES : "gồm suất tính tiền"
    ORDER_ITEMS ||--o| BILL_LINES : "tính tiền"
    BILLS ||--o| PAYMENTS : "thu một lần"
```

| Bảng thiết kế | Cột và ràng buộc chính |
| --- | --- |
| `cuisines` | `code VARCHAR(24) PK`, `name VARCHAR(150) NOT NULL`, `sort_order INT`, `active TINYINT`. Mã ổn định cho Hàn, Trung và Nhật. |
| `kitchen_stations` | `code VARCHAR(24) PK`, `name VARCHAR(150) NOT NULL`, `accepting TINYINT NOT NULL`, `version INT NOT NULL`. Trạm chế biến độc lập với nhóm ẩm thực. |
| `menu_items` | `id VARCHAR(96) PK`, `cuisine_code VARCHAR(24) NULL FK` cho phép đồ uống, `station_code VARCHAR(24) NOT NULL FK`, `name VARCHAR(150)`, `description TEXT`, `price_vnd BIGINT CHECK(price_vnd >= 0)`, `image_path TEXT`, `search_keywords TEXT`, `available TINYINT`, `version INT`. Chỉ mục `(cuisine_code, available)` và `(station_code)`. |
| `kitchen_staff_stations` | PK ghép `(employee_id, station_code)`, FK đến nhân viên và trạm, mốc gán và người gán. Chỉ gán cho nhân viên vai trò bếp bằng giao dịch có quyền quản trị. |
| `order_batches` | `id BIGINT PK AUTO_INCREMENT`, `session_id BIGINT FK`, `submitted_by VARCHAR(64) FK`, `request_key VARCHAR(128)`, `submitted_at_ms BIGINT`, `version INT`. `UNIQUE(session_id, request_key)`. |
| `order_items` | `id BIGINT PK AUTO_INCREMENT`, `batch_id BIGINT FK`, `menu_item_id VARCHAR(96) FK`, `station_code VARCHAR(24) FK`, `name_snapshot TEXT`, `unit_price_vnd BIGINT`, `note TEXT`, `state VARCHAR(32)`, `version INT`. Mỗi bản ghi là một suất. `UNIQUE(id, batch_id, station_code)` hỗ trợ FK của dòng phiếu. |
| `kitchen_tickets` | `id BIGINT PK AUTO_INCREMENT`, `batch_id BIGINT FK`, `station_code VARCHAR(24) FK`, `state VARCHAR(32)`, `created_at_ms BIGINT`, `version INT`. `UNIQUE(batch_id, station_code)`, `UNIQUE(id, batch_id, station_code)` và index `(station_code, state, created_at_ms)`. |
| `kitchen_ticket_lines` | PK ghép `(ticket_id, order_item_id)`, `UNIQUE(order_item_id)`. FK ghép `(ticket_id, batch_id, station_code)` và `(order_item_id, batch_id, station_code)` bảo đảm phiếu và suất thuộc cùng đợt và trạm. |
| `kitchen_events` | `id BIGINT PK AUTO_INCREMENT`, `order_item_id BIGINT FK`, `actor_id VARCHAR(64) FK`, `station_code VARCHAR(24) NULL FK`, `state_from VARCHAR(32)`, `state_to VARCHAR(32)`, `occurred_at_ms BIGINT`, `reason TEXT`. Index `(order_item_id, occurred_at_ms)`. |
| `approval_requests` | `id BIGINT PK AUTO_INCREMENT`, `order_item_id BIGINT FK`, `requested_by VARCHAR(64) FK`, `reviewed_by VARCHAR(64) NULL FK`, `expected_item_version INT`, `reason TEXT`, `status VARCHAR(32)`, thời điểm yêu cầu/xử lý. Cột sinh trả ID suất khi trạng thái đang chờ, còn lại trả `NULL`. Ràng buộc `UNIQUE` trên cột sinh giữ tối đa một yêu cầu đang chờ mỗi suất. |
| `bills` | `id BIGINT PK AUTO_INCREMENT`, `session_id BIGINT NOT NULL UNIQUE FK`, `total_vnd BIGINT CHECK(total_vnd > 0)`, `status VARCHAR(32)`, `version INT`, mốc tạo/chốt và nhân viên xử lý. |
| `bill_lines` | PK ghép `(bill_id, order_item_id)`, `UNIQUE(order_item_id)`, FK hóa đơn và suất, tên và giá tiền chốt. Giao dịch kiểm tra suất thuộc cùng phiên với hóa đơn và đủ điều kiện tính tiền. |
| `payments` | `id BIGINT PK AUTO_INCREMENT`, `bill_id BIGINT NOT NULL UNIQUE FK`, `cashier_id VARCHAR(64) FK`, `amount_vnd BIGINT CHECK(amount_vnd > 0)`, `method VARCHAR(24)`, `tendered_vnd BIGINT NULL`, `verified_at_ms BIGINT NULL`, `recorded_at_ms BIGINT`. Kiểm tra đủ tiền mặt hoặc đã xác minh chuyển khoản trong giao dịch chốt. |
| `idempotency_requests` | PK ghép `(scope, request_key)`, `request_hash CHAR(64)`, `resource_id VARCHAR(96)`, `committed_at_ms BIGINT`. Scope gắn hành động và đối tượng có quyền. |
| `outbox_events` | `event_id BIGINT PK AUTO_INCREMENT`, `entity_type VARCHAR(32)`, `entity_id VARCHAR(96)`, `entity_version INT`, `event_type VARCHAR(64)`, `audience_key VARCHAR(128)`, `created_at_ms BIGINT`, `published_at_ms BIGINT NULL`. Index hàng chờ theo `published_at_ms, event_id`. |

Khi triển khai cấu trúc đích, chuyển từng nhóm bằng migration mới theo thứ tự danh mục và trạm, order và phiếu, hóa đơn và thanh toán. Seed mã danh mục và trạm ổn định trước khi bật đọc dữ liệu từ MySQL. Phát triển vòng đời bàn và phiên với trạng thái được lưu tách biệt khỏi lịch đặt. Sau khi đóng phiên, bàn chờ dọn đến khi bồi bàn có quyền xác nhận. Phiên cũ cần dữ liệu đối chiếu khi siết ràng buộc bắt buộc ở các cột mới.

Tạo order, từng suất và phiếu theo trạm trong một giao dịch. Nếu món hết, giá thay đổi hoặc trạm ngừng nhận trước lúc ghi, từ chối cả lệnh và trả thông tin để bồi bàn sửa nháp. Khi chốt thanh toán, ghi Payment hợp lệ và đóng phiên trong cùng giao dịch. Phiên đủ điều kiện kết thúc không thu tiền đóng có lý do, bỏ qua tạo Payment. [Hợp đồng thiết kế tiếp theo](./HOP_DONG_P0_TIEP_THEO.md)

