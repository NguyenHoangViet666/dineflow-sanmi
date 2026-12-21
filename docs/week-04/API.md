# Giao diện API tuần 4

Mọi đường dẫn dưới /api/v1. JSON, mã lỗi như tuần 3, Bearer token. Các ID kiểu number trừ nhân viên, món và mã trạm. Thời gian ISO 8601 UTC. Giới hạn thân JSON là 16 KiB. Riêng thao tác gửi đợt gọi cho phép 128 KiB để đủ chỗ cho 60 ghi chú tiếng Việt. Tài khoản mẫu mới kitchen (cả 3 trạm), kitchen2 (HOT), cashier, manager.
```ts
type Item = {id:number,menuItemId:string,name:string,priceVnd:number,note:string,stationCode:string,ticketId:number,state:'pending'|'preparing'|'ready'|'served'|'issue'|'canceled',version:number,issueReason:string|null,cancellation:null|{id:number,reason:string,requestedBy:string}}
type Batch = {id:number,createdAt:string,items:Item[]}
type Session = /* phiên tuần 3 */ {id:number,tableCode:string,guests:number,waiter:{id:string,name:string}|null,openedAt:string,reservationCode:string|null,status:'open'|'billing'|'cleaning',version:number}
type Service = Session & {batches:Batch[],bill:null|{id:number,totalVnd:number,status:'pending'|'paid',version:number}}
type Station = {code:string,name:string,accepting:boolean,version:number}
type Product = {id:string,name:string,price:number,image:string,description:string,categoryId:string,categoryName:string,availability:'available'|'sold-out',stationCode:string,version:number}
```
- GET /waiter/menu và GET /management/menu → {items:Product[],stations:Station[]}. Mã HOT, NOODLE, BAR.
- GET /waiter/sessions → {sessions:Session[]}, GET /waiter/sessions/{id} → {session:Service}. Lễ tân nhận Session và trạng thái bàn 'cleaning' khi chờ dọn.
- POST /waiter/sessions/{id}/order-batches cần Idempotency-Key gồm 1–128 ký tự thuộc nhóm chữ cái ASCII, chữ số ASCII và ._- và {expectedSessionVersion,items:[{menuItemId,note,expectedPriceVnd}]} (1–60 suất, ghi chú tối đa 240 ký tự) → {batch:Batch} 201 hoặc 200 nếu lặp. GET /waiter/sessions/{id}/order-batches/requests/{key} → {batch:Batch} hoặc 404.
- POST /waiter/sessions/{id}/items/{itemId}/serve {expectedVersion} hoặc /cancellation-requests {expectedVersion,reason} → {item:Item}. Hủy thẳng pending, cần duyệt preparing, ready, issue. Không nhận lệnh khi có yêu cầu hủy chờ duyệt. Lý do mọi nơi 1–240 ký tự.
- POST /waiter/sessions/{id}/billing-request hoặc /cashier/sessions/{id}/billing-request {expectedVersion} → {session:Service}. Khóa gửi đợt mới, vẫn chế biến và phục vụ. Khi phiên đã ở trạng thái billing, gửi lại yêu cầu tính tiền trả 200 kèm trạng thái hiện tại và giữ nguyên hóa đơn. POST /waiter/sessions/{id}/confirm-cleaned {expectedVersion} → {tableCode}.
- GET /kitchen/stations → {stations:Station[]}. GET /kitchen/stations/{code}/tickets → {tickets:[{id:number,sessionId:number,tableCode:string,batchId:number,createdAt:string,items:Item[]}]}, chỉ phiếu còn việc. PATCH /kitchen/stations/{code}/items/{itemId} {expectedVersion,state:'preparing'|'ready'|'issue',reason?} → {item:Item}. Báo issue cần lý do.
- GET /cashier/sessions và GET /management/overview → {sessions:Service[]} (chưa dọn). POST /cashier/sessions/{id}/billing-request/cancel {expectedVersion,reason} → {session:Service}. POST /cashier/sessions/{id}/close-without-payment hoặc /management/sessions/{id}/close-without-payment {expectedVersion,reason} khi chưa có khoản thu → {session:Service}.
- POST /cashier/bills/{id}/payments cần Idempotency-Key, {expectedVersion,method:'cash'|'transfer',tenderedVnd?:number,transferVerified?:boolean} → {payment:{id:number,billId:number,amountVnd:number,changeVnd:number,method:string}} 201 hoặc 200. POST /cashier/bills/{id}/complaints {reason} → {id:number}.
- PATCH /management/cancellation-requests/{id} {decision:'approve'|'reject',reason,expectedItemVersion} → {item:Item}. PATCH /management/items/{id}/station {stationCode,expectedVersion,reason} đổi trạm suất pending → {item:Item}.
- PATCH /management/stations/{code} {accepting,expectedVersion,reason} → {station:Station}, PATCH /management/menu-items/{id} {price,availability,stationCode,expectedVersion} → {item:Product}.