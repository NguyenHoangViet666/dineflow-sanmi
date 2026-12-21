import { useRef, useState } from 'react';
import { createRequestKey, request } from './operations';
import type { Bill, Item, RequestOptions, Service } from './operations';
import { DeskHeader, ItemState, Reason, ReasonAction } from './ServiceDesk';
import { money, noCharge, sessionLabel, time, useDesk } from './desk';
import type { Access, Desk } from './desk';

type Payment = { id: number; billId: number; amountVnd: number; changeVnd: number; method: string };
const read = (options: RequestOptions) => request<{ sessions: Service[] }>('/cashier/sessions', options);

export function Cashier(access: Access) {
  const desk = useDesk(access, read);
  const [selected, setSelected] = useState<number>();
  const [receipt, setReceipt] = useState<Payment>();
  const sessions = desk.data?.sessions ?? [];
  const current = selected === undefined ? (sessions.find(session => session.status === 'billing') ?? sessions[0])
    : sessions.find(session => session.id === selected);

  return <main className="layout desk">
    <DeskHeader desk={desk} title="Quầy thu ngân">
      {sessions.filter(session => session.status === 'billing').length} bàn chờ tính tiền · {sessions.length} bàn chưa bàn giao
    </DeskHeader>
    {desk.data && <>
      {receipt && <div className="panel receipt split">
        <div><h3>Đã thanh toán hóa đơn #{receipt.billId}</h3>
          <p>Giao dịch #{receipt.id} · {receipt.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} · {money(receipt.amountVnd)}
            {receipt.method === 'cash' && ` · Tiền thừa ${money(receipt.changeVnd)}`}</p>
        </div>
        <button type="button" className="button compact secondary" onClick={() => setReceipt(undefined)}>Đóng</button>
      </div>}
      <div className="cashier-layout">
        <aside className="session-selector">
          <h2>Chọn bàn</h2>
          {sessions.map(session => <button key={session.id} type="button" disabled={desk.saving}
            aria-pressed={current?.id === session.id}
            onClick={() => { setSelected(session.id); desk.clearNotice(); }}>
            <span><b>{session.tableCode}</b> · {session.guests} khách</span>
            <span data-state={session.status}>{sessionLabel[session.status]}</span>
          </button>)}
          {!sessions.length && <p className="field-note">Chưa có phiên.</p>}
        </aside>
        {current ? <div key={current.id} className="checkout" onFocus={() => setSelected(current.id)}>
          <BillDetail session={current} />
          <Checkout session={current} desk={desk} token={access.token} onPaid={setReceipt} />
        </div> : <div className="panel empty-state">{sessions.length
          ? 'Phiên đã kết thúc. Chọn bàn khác để tiếp tục.' : 'Quầy thu ngân đang chờ phiên phục vụ đầu tiên.'}</div>}
      </div>
      <details className="panel complaint">
        <summary>Tiếp nhận khiếu nại sau thanh toán</summary>
        <form className="assign-form" onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          const billId = Number(fields.get('billId'));
          const saved = await desk.save(async () => {
            const result = await request<{ id: number }>(`/cashier/bills/${billId}/complaints`, {
              token: access.token, method: 'POST', body: { reason: String(fields.get('reason')).trim() },
            });
            return `Đã tạo hồ sơ #${result.id} cho hóa đơn #${billId}.`;
          });
          if (saved) form.reset();
        }}>
          <label>Số hóa đơn
            <input type="number" min="1" required name="billId" defaultValue={receipt?.billId} />
          </label>
          <Reason label="Nội dung phản ánh" />
          <button className="button secondary" disabled={desk.busy}>Lưu hồ sơ</button>
        </form>
      </details>
    </>}
  </main>;
}

function BillDetail({ session }: { session: Service }) {
  const { bill, batches } = session;
  return <section className="panel bill">
    <div className="section-header">
      <div>
        <h2>Bàn {session.tableCode} · {session.guests} khách</h2>
        <p>Phiên #{session.id} · {session.waiter?.name} · {time(session.openedAt)}</p>
      </div>
      <span className="state-badge" data-state={session.status}>{sessionLabel[session.status]}</span>
    </div>
    {batches.length === 0 && <p className="empty">Phiên chưa gọi món.</p>}
    {batches.map(batch => <div className="bill-batch" key={batch.id}>
      <h3>Đợt #{batch.id} · {time(batch.createdAt)}</h3>
      {groupLines(batch.items).map(({ item, count }) => <div key={item.id} className="bill-line">
        <div>{item.name}<p>{count} × {money(item.priceVnd)}</p></div>
        <ItemState item={item} />
        <span className="subtotal">{item.state === 'served' ? money(item.priceVnd * count) : '—'}</span>
      </div>)}
    </div>)}
    {bill && <div className="split bill-total"><b>Hóa đơn #{bill.id}</b><b>{money(bill.totalVnd)}</b></div>}
  </section>;
}

function groupLines(items: Item[]) {
  const grouped = new Map<string, { item: Item; count: number }>();
  for (const item of items) {
    const key = JSON.stringify([item.menuItemId, item.priceVnd, item.state, !!item.cancellation]);
    const line = grouped.get(key);
    if (line) line.count += 1;
    else grouped.set(key, { item, count: 1 });
  }
  return [...grouped.values()];
}

type Actions = { token: string; desk: Desk; onPaid: (payment: Payment) => void };
function Checkout({ session, desk, token, onPaid }: Actions & { session: Service }) {
  const { bill, status, batches } = session;
  const unresolved = batches.flatMap(batch => batch.items).filter(item => !['served', 'canceled'].includes(item.state));
  const change = (action: string, message: string, fields?: FormData) => desk.save(async () => {
    await request(`/cashier/sessions/${session.id}/${action}`, {
      method: 'POST', token,
      body: { expectedVersion: session.version, ...(fields ? { reason: String(fields.get('reason')).trim() } : {}) },
    });
    return `Bàn ${session.tableCode} · ${message}`;
  });

  return <section className="panel checkout-actions">
    <h2>{bill?.status === 'paid' ? 'Đã thanh toán' : status === 'cleaning' ? 'Đã đóng phiên' : 'Thanh toán'}</h2>
    {status === 'cleaning'
      ? <p className="positive">{bill ? 'Đã thu ' + money(bill.totalVnd) : 'Kết thúc không thu tiền'}. Bàn đang chờ dọn.</p>
      : <>
        {status === 'open' && <>
          <p>Gửi yêu cầu để khóa lượt gọi mới và tổng hợp các suất đã phục vụ.</p>
          <button className="button primary" disabled={desk.busy} onClick={() =>
            change('billing-request', 'Đã yêu cầu tính tiền.')}>Yêu cầu tính tiền</button>
        </>}
        {status === 'billing' && unresolved.length > 0 &&
          <p className="warning">Còn {unresolved.length} suất chưa phục vụ hoặc chưa hủy. Chưa thể lập hóa đơn.</p>}
        {status === 'billing' && bill?.status === 'pending' &&
          <PaymentForm key={`${bill.id}-${bill.version}`} bill={bill} desk={desk} token={token} onPaid={onPaid} />}
        {noCharge(session) && <>
          <p>Phiên không có khoản phải thu.</p>
          <ReasonAction title="Kết thúc không thu tiền" busy={desk.busy} danger
            submit={fields => change('close-without-payment', 'Đã đóng phiên không thu tiền.', fields)} />
        </>}
        {status === 'billing' && <ReasonAction title="Hủy yêu cầu tính tiền" busy={desk.busy}
          submit={fields => change('billing-request/cancel', 'Có thể gọi thêm món.', fields)} />}
      </>}
  </section>;
}

function PaymentForm({ bill, desk, token, onPaid }: Actions & { bill: Bill }) {
  const [cash, setCash] = useState(true);
  const [amount, setAmount] = useState('');
  const [verified, setVerified] = useState(false);
  const attempt = useRef<{ input: string; key: string } | null>(null);
  const change = Number(amount) - bill.totalVnd;
  const valid = cash ? Number.isSafeInteger(Number(amount)) && change >= 0 : verified;
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault();
    if (!valid) return;
    void desk.save(async () => {
      const body = { expectedVersion: bill.version, ...(cash
        ? { method: 'cash', tenderedVnd: Number(amount) } : { method: 'transfer', transferVerified: verified }) };
      const input = JSON.stringify(body);
      if (attempt.current?.input !== input) attempt.current = { input, key: createRequestKey() };
      const { payment } = await request<{ payment: Payment }>(`/cashier/bills/${bill.id}/payments`, {
        token, method: 'POST', body, key: attempt.current.key,
      });
      onPaid(payment);
      return 'Đã ghi nhận thanh toán. Bàn chuyển sang chờ dọn.';
    });
  }}>
    <div className="split amount"><span>Phải thu</span><b>{money(bill.totalVnd)}</b></div>
    <div className="segmented" role="group" aria-label="Phương thức">
      <button type="button" disabled={desk.saving} aria-pressed={cash} onClick={() => { setCash(true); setVerified(false); }}>Tiền mặt</button>
      <button type="button" disabled={desk.saving} aria-pressed={!cash} onClick={() => setCash(false)}>Chuyển khoản</button>
    </div>
    {cash ? <>
      <label>Tiền khách đưa (VND)
        <input type="number" inputMode="numeric" min="0" value={amount} required disabled={desk.saving}
          onChange={event => setAmount(event.target.value)} />
      </label>
      <div className="split">
        <button type="button" className="button compact secondary" disabled={desk.saving}
          onClick={() => setAmount(String(bill.totalVnd))}>Nhận đủ</button>
        {amount && <b className={valid ? 'positive' : 'warning'} aria-live="polite">
          {valid ? `Thừa ${money(change)}` : change < 0 ? `Thiếu ${money(-change)}` : 'Nhập số nguyên'}
        </b>}
      </div>
    </> : <>
      <p>Kiểm tra giao dịch vào tài khoản nhà hàng trên ứng dụng ngân hàng.</p>
      <label className="checkbox">
        <input type="checkbox" required checked={verified} disabled={desk.saving} onChange={event => setVerified(event.target.checked)} />
        Tôi đã đối chiếu và nhận đủ {money(bill.totalVnd)}.
      </label>
    </>}
    <button className="button primary" disabled={!valid || desk.busy}>
      {desk.saving ? 'Đang ghi nhận…' : 'Xác nhận thanh toán'}
    </button>
  </form>;
}
