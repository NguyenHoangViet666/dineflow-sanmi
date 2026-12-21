import { useState } from 'react';
import { baseUrl, request, searchText } from './operations';
import type { Item, Product, RequestOptions, Service, Station } from './operations';
import { DeskHeader, ItemState, Reason, ReasonAction } from './ServiceDesk';
import { elapsed, itemLabel, money, noCharge, sessionLabel, time, useDesk } from './desk';
import type { Access, Desk } from './desk';

type Catalog = { items: Product[]; stations: Station[] };
type Action = { token: string; desk: Desk };
type Plate = { item: Item; session: Service; createdAt: string };
const sections = { shift: 'Trong ca', approvals: 'Duyệt hủy', stations: 'Trạm bếp', menu: 'Thực đơn' };

async function read(options: RequestOptions) {
  const [{ sessions }, menu] = await Promise.all([
    request<{ sessions: Service[] }>('/management/overview', options),
    request<Catalog>('/management/menu', options),
  ]);
  return { ...menu, sessions };
}

export function Manager(access: Access) {
  const desk = useDesk(access, read);
  const [view, setView] = useState<keyof typeof sections>('shift');
  const [threshold, setThreshold] = useState(15);
  const [filter, setFilter] = useState('all');
  const { stations = [], items = [], sessions = [] } = desk.data ?? {};
  const plates = sessions.flatMap(session => session.batches.flatMap(batch =>
    batch.items.map(item => ({ item, session, createdAt: batch.createdAt }))));
  const slow = plates.filter(plate => delayed(plate.item, plate.createdAt, threshold));
  const approvals = plates.filter(plate => plate.item.cancellation);
  const action = { token: access.token, desk };
  const filtered = sessions.filter(session => {
    if (filter === 'all') return true;
    if (filter === 'slow') return slow.some(plate => plate.session === session);
    if (filter === 'issue') return session.batches.some(batch => batch.items.some(item => item.state === 'issue'));
    return session.status === filter;
  });

  return <main className="layout desk">
    <DeskHeader desk={desk} title="Quản lý nhà hàng">
      {sessions.length} bàn chưa bàn giao · {stations.filter(station => station.accepting).length} trạm nhận món
    </DeskHeader>
    {desk.data && <>
      <div role="group" aria-label="Nghiệp vụ quản lý" className="tab-line">
        {Object.entries(sections).map(([id, name]) => <button type="button" key={id}
          disabled={desk.saving} aria-pressed={view === id}
          onClick={() => { setView(id as keyof typeof sections); desk.clearNotice(); }}>
          {name}{id === 'approvals' && !!approvals.length && <b>{approvals.length}</b>}
        </button>)}
      </div>
      {view === 'shift' && <>
        <div className="counters">
          <div>Đợt gọi<b>{sessions.reduce((sum, session) => sum + session.batches.length, 0)}</b></div>
          <div>Phiếu bếp<b>{new Set(plates.map(plate => plate.item.ticketId)).size}</b></div>
          <div>Suất chậm<b className={slow.length ? 'warning' : ''}>{slow.length}</b></div>
          <div>Suất cần xử lý<b>{plates.filter(plate => plate.item.state === 'issue').length}</b></div>
          <div>Hóa đơn chờ thu<b>{sessions.filter(session => session.bill?.status === 'pending').length}</b></div>
        </div>
        <div className="section-header">
          <h2>Phiên phục vụ</h2>
          <div className="assign-form">
            <label>Lọc theo trạng thái
              <select value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">Tất cả các bàn</option>
                {Object.entries(sessionLabel).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                <option value="slow">Có suất chậm</option><option value="issue">Có suất cần xử lý</option>
              </select>
            </label>
            <label>Cảnh báo chậm từ
              <select value={threshold} onChange={event => setThreshold(Number(event.target.value))}>
                {[10, 15, 20, 30].map(value => <option value={value} key={value}>{value} phút</option>)}
              </select>
            </label>
          </div>
        </div>
        {filtered.map(session => <ShiftSession key={session.id} {...action} session={session}
          stations={stations} threshold={threshold} />)}
        {!filtered.length && <p className="panel empty-state">Không có phiên phù hợp.</p>}
      </>}
      {view === 'approvals' && (approvals.length
        ? <div className="ticket-grid">{approvals.map(plate => <Approval key={plate.item.cancellation!.id} {...action} {...plate} />)}</div>
        : <p className="panel empty-state">Không có yêu cầu hủy đang chờ duyệt.</p>)}
      {view === 'stations' && <div className="ticket-grid">
        {stations.map(station => <article key={station.code} className="panel station">
          <h2>{station.name}</h2>
          <p className={station.accepting ? 'positive' : 'warning'}>{station.accepting ? 'Đang nhận món' : 'Tạm ngừng nhận món'}</p>
          <p>{items.filter(product => product.stationCode === station.code).length} món trong thực đơn · {plates.filter(
            ({ item }) => item.stationCode === station.code && ['pending', 'preparing'].includes(item.state)
          ).length} suất chờ hoặc đang chế biến</p>
          <p className="field-note">Phiếu đã phát vẫn được xử lý khi ngừng nhận món mới.</p>
          <ReasonAction key={station.version} title={station.accepting ? 'Ngừng nhận món' : 'Mở lại trạm'}
            danger={station.accepting} busy={desk.busy} submit={fields => desk.save(async () => {
              const { station: updated } = await request<{ station: Station }>(
                `/management/stations/${encodeURIComponent(station.code)}`, {
                  method: 'PATCH', token: access.token,
                  body: { accepting: !station.accepting, expectedVersion: station.version, reason: String(fields.get('reason')).trim() },
                });
              return `${station.name} · ${updated.accepting ? 'Đã mở lại trạm.' : 'Đã ngừng nhận món mới.'}`;
            })} />
        </article>)}
      </div>}
      {view === 'menu' && <MenuEditor {...action} items={items} stations={stations} />}
    </>}
  </main>;
}

function delayed(item: Item, createdAt: string, threshold: number) {
  return (item.state === 'pending' || item.state === 'preparing') && elapsed(createdAt) >= threshold;
}

function ShiftSession({ session, stations, threshold, desk, token }: Action & {
  session: Service; stations: Station[]; threshold: number;
}) {
  return <article className="panel shift">
    <div className="section-header">
      <div><h2>Bàn {session.tableCode} · {session.guests} khách</h2>
        <p>Phiên #{session.id} · {session.waiter?.name} · Mở lúc {time(session.openedAt)}</p>
      </div>
      {session.bill && <p>Hóa đơn #{session.bill.id} · {money(session.bill.totalVnd)} · {
        session.bill.status === 'paid' ? 'Đã thu' : 'Chờ thu'}</p>}
      <span className="state-badge" data-state={session.status}>{sessionLabel[session.status]}</span>
    </div>
    {session.batches.map(batch => <div className="bill-batch" key={batch.id}>
      <h3>Đợt #{batch.id} · {time(batch.createdAt)}</h3>
      {batch.items.map(item => {
        const others = stations.filter(station => station.code !== item.stationCode && station.accepting);
        return <div className="shift-item" key={item.id}>
          <div>
            <b>#{item.id} · {item.name}</b>
            {item.issueReason && <p className="warning">{item.issueReason}</p>}
          </div>
          <span>{stations.find(station => station.code === item.stationCode)?.name} · Phiếu #{item.ticketId}</span>
          <div>
            <ItemState item={item} />
            {delayed(item, batch.createdAt, threshold) && <p className="warning">Đã {elapsed(batch.createdAt)} phút</p>}
          </div>
          {item.state === 'pending' && !item.cancellation && others.length > 0 &&
            <ReasonAction key={item.version} busy={desk.busy} title="Đổi trạm" submit={fields => desk.save(async () => {
              await request(`/management/items/${item.id}/station`, {
                method: 'PATCH', token, body: {
                  stationCode: String(fields.get('stationCode')), expectedVersion: item.version,
                  reason: String(fields.get('reason')).trim(),
                },
              });
              return `Đã chuyển suất #${item.id} sang trạm mới.`;
            })}>
              <label>Trạm đích
                <select required name="stationCode">
                  {others.map(station => <option key={station.code} value={station.code}>{station.name}</option>)}
                </select>
              </label>
            </ReasonAction>}
        </div>;
      })}
    </div>)}
    {noCharge(session) && <ReasonAction title="Kết thúc không thu tiền" danger busy={desk.busy}
      submit={fields => desk.save(async () => {
        await request(`/management/sessions/${session.id}/close-without-payment`, {
          token, method: 'POST', body: { expectedVersion: session.version, reason: String(fields.get('reason')).trim() },
        });
        return `Đã đóng phiên bàn ${session.tableCode} không thu tiền.`;
      })} />}
  </article>;
}

function Approval({ item, session, createdAt, token, desk }: Plate & Action) {
  const pending = item.cancellation!;
  return <article className="panel station">
    <div className="section-header">
      <h2>Bàn {session.tableCode}</h2><span className="state-badge" data-state={item.state}>{itemLabel[item.state]}</span>
    </div>
    <h3>Suất #{item.id} · {item.name}</h3>
    <p>Gọi lúc {time(createdAt)} · {money(item.priceVnd)}</p>
    {item.issueReason && <p className="warning">Bếp báo · {item.issueReason}</p>}
    <div className="selected-guest"><span>Yêu cầu #{pending.id} · {pending.requestedBy}</span>{pending.reason}</div>
    <form className="form-stack" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
      const decision = fields.get('decision');
      if (decision !== 'approve' && decision !== 'reject') return;
      void desk.save(async () => {
        await request(`/management/cancellation-requests/${pending.id}`, {
          token, method: 'PATCH', body: { decision, reason: String(fields.get('reason')).trim(), expectedItemVersion: item.version },
        });
        return `Suất #${item.id} · ${decision === 'approve' ? 'Đã duyệt hủy.' : 'Đã từ chối yêu cầu hủy.'}`;
      });
    }}>
      <Reason label="Lý do quyết định" />
      <div className="decision-buttons">
        <button className="button secondary" name="decision" value="reject" disabled={desk.busy}>Từ chối</button>
        <button className="button danger" name="decision" value="approve" disabled={desk.busy}>Duyệt hủy</button>
      </div>
    </form>
  </article>;
}

function MenuEditor({ items, stations, token, desk }: Action & Catalog) {
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const filtered = items.filter(item => (!code || item.stationCode === code)
    && searchText([item.name, item.categoryName].join(' ')).includes(searchText(query)));

  return <section className="panel catalog">
    <div className="section-header">
      <h2>Thực đơn · {filtered.length} món</h2>
      <div className="assign-form">
        <label>Tìm món<input type="search" value={query} placeholder="Tên món hoặc nhóm" onChange={e => setQuery(e.target.value)} /></label>
        <label>Trạm chế biến
          <select value={code} onChange={e => setCode(e.target.value)}>
            <option value="">Tất cả</option>
            {stations.map(station => <option value={station.code} key={station.code}>{station.name}</option>)}
          </select>
        </label>
      </div>
    </div>
    {!filtered.length && <p className="empty">Không có món phù hợp.</p>}
    {filtered.map(item => <details key={item.id + '-' + item.version}>
      <summary>
        <img width="60" height="50" loading="lazy" src={baseUrl + item.image} alt="" />
        <div>
          <b>{item.name}</b>
          <p>{item.categoryName} · {stations.find(s => s.code === item.stationCode)?.name}</p>
        </div>
        <span>{money(item.price)}</span>
        {item.availability === 'available' ? <span className="positive">Còn bán</span> : <span className="warning">Hết món</span>}
        <span className="edit-label">Chỉnh sửa</span>
      </summary>
      <p>{item.description}</p>
      <form className="assign-form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void desk.save(async () => {
          await request(`/management/menu-items/${encodeURIComponent(item.id)}`, {
            method: 'PATCH', token,
            body: { expectedVersion: item.version, stationCode: String(fields.get('stationCode')),
              price: Number(fields.get('price')), availability: String(fields.get('availability')) },
          });
          return `Đã cập nhật ${item.name}. Giá suất đã gửi được giữ nguyên.`;
        });
      }}>
        <label>Giá bán (VND)<input type="number" name="price" required min="1" max="999999999" defaultValue={item.price} /></label>
        <label>Trạm chính
          <select name="stationCode" defaultValue={item.stationCode}>
            {stations.map(station => <option key={station.code} value={station.code}>
              {station.name}{station.accepting ? '' : ' (tạm ngừng)'}
            </option>)}
          </select>
        </label>
        <label>Tình trạng
          <select name="availability" defaultValue={item.availability}>
            <option value="available">Còn bán</option><option value="sold-out">Hết món</option>
          </select>
        </label>
        <button className="button primary" disabled={desk.busy}>Lưu món</button>
      </form>
    </details>)}
  </section>;
}
