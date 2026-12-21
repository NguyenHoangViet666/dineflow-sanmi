import { useCallback, useState } from 'react';
import { request } from './operations';
import type { Item, RequestOptions, Station, Ticket } from './operations';
import { DeskHeader, ItemState, ReasonAction } from './ServiceDesk';
import { elapsed, itemLabel, time, useDesk } from './desk';
import type { Access } from './desk';

const filters = { all: 'Tất cả', pending: itemLabel.pending, preparing: itemLabel.preparing, ready: itemLabel.ready,
  issue: itemLabel.issue, approval: 'Chờ duyệt hủy' };
type Filter = keyof typeof filters;

export function Kitchen(access: Access) {
  const [code, setCode] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const read = useCallback(async (options: RequestOptions) => {
    const { stations } = await request<{ stations: Station[] }>('/kitchen/stations', options);
    const active = stations.find(station => station.code === code) ?? stations[0];
    const tickets = active ? (await request<{ tickets: Ticket[] }>(
      `/kitchen/stations/${encodeURIComponent(active.code)}/tickets`, options
    )).tickets : [];
    return { stations, active, tickets };
  }, [code]);
  const desk = useDesk(access, read);
  const { active, stations = [], tickets = [] } = desk.data ?? {};
  const working = tickets.flatMap(ticket => ticket.items).filter(inKitchen);
  const visible = tickets.map(ticket => ({
    ...ticket, items: ticket.items.filter(item => inKitchen(item) && matches(item, filter)),
  })).filter(ticket => ticket.items.length);

  function advance(item: Item, state: 'preparing' | 'ready' | 'issue', reason?: string) {
    return desk.save(async () => {
      await request(`/kitchen/stations/${encodeURIComponent(active!.code)}/items/${item.id}`, {
        method: 'PATCH', token: access.token, body: {
          state, expectedVersion: item.version, ...(reason ? { reason } : {}),
        },
      });
      return `Suất #${item.id} · ${item.name} · ${itemLabel[state]}`;
    });
  }

  return <main className="layout desk">
    <DeskHeader desk={desk} title="Phiếu bếp">
      {active ? `${active.name} · ${tickets.length} phiếu · ${working.length} suất` : 'Phiếu được phân theo trạm của bạn.'}
    </DeskHeader>
    {desk.data && (active ? <>
      <div className="station-nav">
        <div className="tab-line" role="group" aria-label="Trạm bếp">
          {stations.map(station => <button type="button" key={station.code} aria-pressed={station.code === active.code}
            onClick={() => { setCode(station.code); setFilter('all'); desk.clearNotice(); }}
            disabled={desk.saving || desk.refreshing}>
            {station.name}
          </button>)}
        </div>
        <span className={active.accepting ? 'positive' : 'warning'}>
          {active.accepting ? 'Đang nhận món' : 'Tạm ngừng nhận món mới'}
        </span>
      </div>
      <div className="filter-buttons" role="group" aria-label="Trạng thái suất">
        {Object.entries(filters).map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key}
          onClick={() => setFilter(key as Filter)}>{label} <b>{working.filter(item => matches(item, key as Filter)).length}</b>
        </button>)}
      </div>
      {visible.length ? <div className="ticket-grid">
        {visible.map(ticket => <article key={ticket.id} className="panel ticket">
          <div className="section-header">
            <div><h2>Bàn {ticket.tableCode}</h2><p>Phiếu #{ticket.id} · Đợt #{ticket.batchId}</p></div>
            <div className="time"><time dateTime={ticket.createdAt}>{time(ticket.createdAt)}</time>
              <p>{elapsed(ticket.createdAt)} phút trước</p>
            </div>
          </div>
          {ticket.items.map(item => <div key={item.id} className="order-line">
            <div className="split">
              <h3><small>#{item.id}</small> {item.name}</h3>
              <ItemState item={item} />
            </div>
            {item.note && <p className="portion-note">{item.note}</p>}
            {item.issueReason && <p className="warning">{item.issueReason}</p>}
            {item.cancellation ? <p className="warning">{item.cancellation.reason}</p>
              : item.state !== 'issue' && <>
                {(item.state === 'pending' || item.state === 'preparing') && <button className={`button ${item.state === 'pending' ? 'secondary' : 'primary'}`}
                  disabled={desk.busy} onClick={() => advance(item, item.state === 'pending' ? 'preparing' : 'ready')}>
                  {item.state === 'pending' ? 'Bắt đầu chế biến' : 'Hoàn tất chế biến'}
                </button>}
                <ReasonAction key={item.version} title="Không thể chế biến" danger busy={desk.busy}
                  submit={fields => advance(item, 'issue', String(fields.get('reason')).trim())} />
              </>}
            {item.state === 'ready' && !item.cancellation && <p className="field-note">Chờ bồi bàn phục vụ</p>}
          </div>)}
        </article>)}
      </div> : <div className="panel empty-state">{working.length
        ? 'Không có suất nào ở trạng thái này.' : 'Trạm chưa có phiếu cần xử lý.'}</div>}
    </> : <p className="panel empty-state">Chưa có trạm bếp được phân công.</p>)}
  </main>;
}

function inKitchen(item: Item) {
  return item.state !== 'served' && item.state !== 'canceled';
}

function matches(item: Item, filter: Filter) {
  return filter === 'all' || filter === (item.cancellation ? 'approval' : item.state);
}
