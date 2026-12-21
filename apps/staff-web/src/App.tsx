import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { createAccess, storageKey, passwordError, tabStorage } from '../../shared/session';
import { baseUrl, createRequestKey, OperationError, request, searchText } from './operations';
import type { Overview, Reservation, Session, Table } from './operations';
import { Kitchen } from './Kitchen';
import { Cashier } from './Cashier';
import { Manager } from './Manager';
import { sessionLabel } from './desk';
import './index.css';
import './service.css';

const roles = {
  receptionist: 'Lễ tân',
  kitchen: 'Bếp',
  cashier: 'Thu ngân',
  manager: 'Quản lý',
};

const reservationLabel: Record<Reservation['status'], string> = {
  confirmed: 'Đã đặt',
  canceled: 'Đã hủy',
  'checked-in': 'Đã đến',
  'needs-attention': 'Đến muộn',
  'no-show': 'Không đến',
};
const tableLabel: Record<Table['status'], string> = {
  available: 'Sẵn sàng',
  reserved: 'Giữ chỗ',
  occupied: 'Đang phục vụ',
  cleaning: 'Chờ dọn',
};
const sessionTime = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const reservationDate = new Intl.DateTimeFormat('vi-VN', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

function dayLabel(value: string) {
  return reservationDate.format(new Date(`${value}T00:00:00Z`));
}

function messageFrom(error: unknown) {
  return error instanceof OperationError ? error.message : 'Thao tác chưa thành công. Vui lòng thử lại.';
}

function statusFrom(error: unknown) {
  return error instanceof OperationError ? error.status : 0;
}

function mayCheckIn(reservation: Reservation) {
  return reservation.status === 'confirmed' || reservation.status === 'needs-attention';
}

const access = createAccess(request, tabStorage, storageKey('staff', baseUrl), 'web');

export default function App() {
  const { auth, checking, retry, warning } = useSyncExternalStore(access.subscribe, access.snapshot);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState(false);
  const expire = useCallback(() => { if (auth) access.expire(auth.token); }, [auth]);

  useEffect(() => {
    access.start();
    const resume = () => { if (!document.hidden) void access.resume(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, []);

  function switchForm(value: boolean) {
    setChanging(value);
    setLoginError('');
    setChanged(false);
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loggingIn) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const username = String(fields.get('username')).trim();
    const password = String(fields.get('password'));
    const next = String(fields.get('newPassword'));
    setChanged(false);
    if (!username) return setLoginError('Nhập tên đăng nhập.');
    if (changing) {
      const issue = passwordError(password, next, String(fields.get('repeat')));
      if (issue) return setLoginError(issue);
    }
    setLoggingIn(true);
    setLoginError('');
    try {
      if (changing) {
        await access.changePassword(username, password, next);
        form.reset();
        setChanging(false);
        setChanged(true);
      } else {
        await access.login(username, password);
      }
    } catch (error) {
      if (error instanceof OperationError && error.code === 'PASSWORD_CHANGE_REQUIRED') setChanging(true);
      setLoginError(messageFrom(error));
    } finally {
      setLoggingIn(false);
    }
  }

  return (
    <div className="console-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">
            <img src="/assets/sanmi-mark.png" width="38" height="38" alt="" />
            <span>SANMI</span>
          </span>
          <span className="product-name">DineFlow <span aria-hidden="true">/</span> {auth && auth.employee.role !== 'waiter'
            ? roles[auth.employee.role] : 'Nhân viên'}</span>
          {auth && (
            <div className="account">
              <span>{auth.employee.name}</span>
              <button className="button secondary compact" onClick={access.logout}>Đăng xuất</button>
            </div>
          )}
        </div>
      </header>
      {auth ? (
        <>
          {warning && <p className="feedback" role="status">{warning}</p>}
          {auth.employee.role === 'receptionist' && <Reception token={auth.token} onExpired={expire} />}
          {auth.employee.role === 'kitchen' && <Kitchen token={auth.token} onExpired={expire} />}
          {auth.employee.role === 'cashier' && <Cashier token={auth.token} onExpired={expire} />}
          {auth.employee.role === 'manager' && <Manager token={auth.token} onExpired={expire} />}
        </>
      ) : (
        <main className="layout layout-login">
          <section className="panel login-panel" aria-labelledby="sign-in-title">
            <h1 id="sign-in-title">{changing ? 'Đổi mật khẩu' : 'Bàn điều hành'}</h1>
            <p>{changing ? 'Dùng 12 đến 128 ký tự. Sau khi đổi, các thiết bị cần đăng nhập lại.'
              : 'Đăng nhập bằng tài khoản lễ tân, bếp, thu ngân hoặc quản lý.'}</p>
            {checking ? <p role="status">Đang kiểm tra phiên đăng nhập…</p> : retry ? (
              <div className="form-stack">
                <p className="feedback error" role="alert">{warning}</p>
                <button className="button primary" onClick={access.restore}>Thử lại</button>
                <button className="button secondary" onClick={access.logout}>Đăng nhập tài khoản khác</button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={login}>
                <label>Tên đăng nhập
                  <input name="username" autoComplete="username" type="text" maxLength={64} required disabled={loggingIn} />
                </label>
                <label>{changing ? 'Mật khẩu hiện tại' : 'Mật khẩu'}
                  <input name="password" autoComplete="current-password" type="password" maxLength={128} required disabled={loggingIn} />
                </label>
                {changing && <>
                  <label>Mật khẩu mới
                    <input name="newPassword" autoComplete="new-password" type="password" maxLength={128} required disabled={loggingIn} />
                  </label>
                  <label>Nhập lại mật khẩu mới
                    <input name="repeat" autoComplete="new-password" type="password" maxLength={128} required disabled={loggingIn} />
                  </label>
                </>}
                {changed && <p className="feedback success" role="status">Đã đổi mật khẩu. Hãy đăng nhập lại.</p>}
                {(loginError || warning) && <p className="feedback error" role="alert">{loginError || warning}</p>}
                <button className="button primary" disabled={loggingIn}>
                  {loggingIn ? 'Đang xử lý…' : changing ? 'Lưu mật khẩu mới' : 'Đăng nhập'}
                </button>
                <button type="button" className="button secondary" disabled={loggingIn} onClick={() => switchForm(!changing)}>
                  {changing ? 'Về đăng nhập' : 'Đổi mật khẩu'}
                </button>
              </form>
            )}
          </section>
        </main>
      )}
    </div>
  );
}

function Reception({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [date, setDate] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; kind: 'success' | 'error' } | null>(null);
  const [mode, setMode] = useState<'reservation' | 'walk-in'>('reservation');
  const [reservationCode, setReservationCode] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [time, setTime] = useState('');
  const [guests, setGuests] = useState('');
  const [tableCode, setTableCode] = useState('');
  const [waiterId, setWaiterId] = useState('');
  const [saving, setSaving] = useState(false);
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const pendingWalkIn = useRef<{ fingerprint: string; key: string } | null>(null);
  const arrivalPanel = useRef<HTMLElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = date ? `?date=${encodeURIComponent(date)}` : '';
    let timer: number | undefined;
    function update() {
      if (document.hidden) {
        timer = window.setTimeout(update, 1200);
        return;
      }
      void request<Overview>(`/reception/overview${params}`, { token, signal: controller.signal })
        .then(next => {
          if (controller.signal.aborted) return;
          setOverview(next);
          setLoadError('');
        })
        .catch(error => {
          if (controller.signal.aborted) return;
          if (statusFrom(error) === 401) onExpired();
          else setLoadError(messageFrom(error));
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
            timer = window.setTimeout(update, 1200);
          }
        });
    }
    if (!saving) update();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [date, revision, token, onExpired, saving]);

  function refresh() {
    setLoading(true);
    setRevision(previous => previous + 1);
  }

  function setArrivalMode(next: 'reservation' | 'walk-in', reservation?: Reservation) {
    setMode(next);
    setReservationCode(reservation?.code ?? '');
    setGuests(reservation ? String(reservation.guests) : '');
    setTableCode('');
    setFeedback(null);
  }

  const selectedReservation = overview?.reservations.find(item => item.code === reservationCode);
  const chosenTableCapacity = overview?.tables.find(table => table.code === tableCode)?.capacity;
  const sufficientCapacity = chosenTableCapacity === undefined || Number(guests) <= chosenTableCapacity;
  const maySubmit = !saving && !loading && !loadError && Boolean(waiterId) && sufficientCapacity &&
    (mode === 'walk-in' || Boolean(selectedReservation && mayCheckIn(selectedReservation)));

  async function openSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!maySubmit) return;
    setSaving(true);
    setFeedback(null);
    const actualGuests = Number(guests);
    try {
      let result: { session: Session };
      if (mode === 'reservation' && selectedReservation) {
        result = await request('/reception/check-in', {
          token,
          method: 'POST',
          body: {
            reservationCode: selectedReservation.code,
            guests: actualGuests,
            waiterId,
            ...(tableCode ? { tableCode } : {}),
          },
        });
      } else {
        const body = { guests: actualGuests, waiterId, ...(tableCode ? { tableCode } : {}) };
        const fingerprint = JSON.stringify(body);
        if (pendingWalkIn.current?.fingerprint !== fingerprint) {
          pendingWalkIn.current = { fingerprint, key: createRequestKey() };
        }
        result = await request('/reception/walk-ins', {
          token,
          method: 'POST',
          body,
          key: pendingWalkIn.current.key,
        });
        pendingWalkIn.current = null;
      }
      setArrivalMode(mode);
      setHighlightedId(result.session.id);
      setFeedback({ kind: 'success', message: `Đã mở phiên bàn ${result.session.tableCode}.` });
      refresh();
    } catch (error) {
      const status = statusFrom(error);
      if (status === 401) onExpired();
      else {
        setFeedback({ kind: 'error', message: messageFrom(error) });
        if (mode === 'walk-in' && status >= 400 && status < 500) pendingWalkIn.current = null;
        if (status === 409) refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function decideLateArrival(event: FormEvent<HTMLFormElement>, reservation: Reservation) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    const decision = String(fields.get('decision') || 'hold');
    const reason = String(fields.get('reason') ?? '').trim();
    if (saving || loading || !reason) return;
    setSaving(true);
    setFeedback(null);
    setHighlightedId(null);
    try {
      await request(`/reception/reservations/${encodeURIComponent(reservation.code)}/late-decision`, {
        token,
        method: 'POST',
        body: { decision, reason },
      });
      if (decision === 'cancel') setArrivalMode('reservation');
      setFeedback({
        kind: 'success',
        message: decision === 'hold'
          ? `Đã lưu quyết định giữ bàn cho ${reservation.code}.`
          : `Đã hủy lượt đặt ${reservation.code}.`,
      });
      refresh();
    } catch (error) {
      if (statusFrom(error) === 401) onExpired();
      else {
        setFeedback({ kind: 'error', message: messageFrom(error) });
        if (statusFrom(error) === 409) refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function assign(event: FormEvent<HTMLFormElement>, session: Session) {
    event.preventDefault();
    const chosen = String(new FormData(event.currentTarget).get('waiterId') ?? '');
    if (saving || !chosen || chosen === session.waiter?.id) return;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await request<{ session: Session }>(`/reception/sessions/${session.id}/assignment`, {
        token,
        method: 'PATCH',
        body: { waiterId: chosen },
      });
      setHighlightedId(result.session.id);
      setFeedback({ kind: 'success', message: `Đã cập nhật bồi bàn của bàn ${session.tableCode}.` });
      refresh();
    } catch (error) {
      if (statusFrom(error) === 401) onExpired();
      else {
        setFeedback({ kind: 'error', message: messageFrom(error) });
        if (statusFrom(error) === 409) refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  const readyTables = overview?.tables.filter(table => table.status === 'available') ?? [];
  const filtered = overview?.reservations.filter(reservation =>
    (!status || status === reservation.status) && (!time || time === reservation.time) &&
    searchText([reservation.name, reservation.code, reservation.tableCode].join(' ')).includes(searchText(keyword))
  ) ?? [];

  return (
    <main className="layout">
      <div className="page-heading">
        <div>
          <h1>Quầy lễ tân</h1>
          <p>Đón khách, mở phiên phục vụ và giao bàn.</p>
        </div>
        <button className="button secondary" onClick={refresh} disabled={loading || saving}>
          {loading ? 'Đang cập nhật…' : 'Làm mới'}
        </button>
      </div>
      {loadError && <p className="feedback error" role="alert">{loadError}</p>}
      {feedback && (
        <p className={`feedback ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
          {feedback.message}
          {feedback.kind === 'success' && highlightedId && (
            <a href={`#session-${highlightedId}`}>Xem phiên</a>
          )}
        </p>
      )}
      {overview && (
        <>
          <section className="table-status" aria-labelledby="tables-title">
            <h2 id="tables-title">Tình trạng bàn hiện tại</h2>
            {overview.tables.length ? (
              <ul className="table-grid">
                {overview.tables.map(table => (
                  <li className="table-tile" key={table.code} data-status={table.status}>
                    <strong>{table.code}</strong>
                    <span>{table.capacity} chỗ</span>
                    <span className="table-state">{tableLabel[table.status]}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="empty">Chưa có bàn đang hoạt động.</p>}
          </section>
          <div className="work-area">
            <section className="panel" aria-labelledby="reservations-title" aria-busy={loading}>
              <div className="section-header">
                <div>
                  <h2 id="reservations-title">Lượt đặt bàn</h2>
                  <p>{dayLabel(overview.date)} · {overview.reservations.length} lượt</p>
                </div>
                <label className="date-filter">Ngày đặt bàn
                  <input
                    type="date"
                    value={date || overview.date}
                    onChange={event => {
                      const next = event.target.value || overview.date;
                      if (next === (date || overview.date)) return;
                      setDate(next);
                      setArrivalMode('reservation');
                      setLoading(true);
                    }}
                    disabled={saving}
                  />
                </label>
              </div>
              <div className="booking-filters">
                <label>Tìm lượt đặt
                  <input type="search" value={keyword} onChange={event => setKeyword(event.target.value)}
                    placeholder="Tên khách, mã đặt, bàn" />
                </label>
                <label>Giờ đến
                  <select value={time} onChange={event => setTime(event.target.value)}>
                    <option value="">Cả ngày</option>
                    {[...new Set(overview.reservations.map(row => row.time).concat(time).filter(Boolean))].sort()
                      .map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label>Trạng thái
                  <select value={status} onChange={event => setStatus(event.target.value)}>
                    <option value="">Tất cả</option>
                    {Object.entries(reservationLabel).map(([value, name]) =>
                      <option key={value} value={value}>{name}</option>)}
                  </select>
                </label>
              </div>
              {(keyword || time || status) && (
                <div className="filter-summary">
                  <span>{filtered.length} lượt phù hợp</span>
                  <button className="button compact secondary" onClick={() => {
                    setKeyword('');
                    setTime('');
                    setStatus('');
                  }}>Xóa bộ lọc</button>
                </div>
              )}
              {filtered.length ? (
                <ul className="reservation-list">
                  {filtered.map(reservation => (
                    <li className="reservation-row" key={reservation.code} data-selected={reservation.code === reservationCode}>
                      <time dateTime={`${reservation.date}T${reservation.time}`}>{reservation.time}</time>
                      <div className="row-copy">
                        <h3>{reservation.name}</h3>
                        <p>{reservation.code} · {reservation.guests} khách · Bàn {reservation.tableCode}</p>
                      </div>
                      <span className="state-badge" data-state={reservation.status}>
                        {reservation.lateDecision === 'hold' && reservation.status === 'needs-attention'
                          ? 'Giữ tiếp'
                          : reservationLabel[reservation.status]}
                      </span>
                      {mayCheckIn(reservation) && (
                        <button
                          className="button secondary compact"
                          type="button"
                          disabled={saving || loading || !!loadError}
                          onClick={() => {
                            setArrivalMode('reservation', reservation);
                            arrivalPanel.current?.focus({ preventScroll: true });
                            arrivalPanel.current?.scrollIntoView({ block: 'nearest' });
                          }}
                        >
                          Tiếp nhận
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <p className="empty">{overview.reservations.length
                ? 'Không tìm thấy lượt đặt phù hợp.' : 'Không có lượt đặt bàn trong ngày này.'}</p>}
            </section>

            <section className="panel arrival-panel" ref={arrivalPanel} tabIndex={-1} aria-labelledby="arrival-title">
              <h2 id="arrival-title">Tiếp nhận khách</h2>
              <div className="segmented" aria-label="Hình thức đến" role="group">
                <button type="button" aria-pressed={mode === 'reservation'} onClick={() => setArrivalMode('reservation')} disabled={saving}>Đã đặt bàn</button>
                <button type="button" aria-pressed={mode === 'walk-in'} onClick={() => setArrivalMode('walk-in')} disabled={saving}>Khách vãng lai</button>
              </div>
              {mode === 'reservation' && !selectedReservation ? (
                <p className="empty">Chọn một lượt đặt bàn để tiếp nhận khách.</p>
              ) : (
                <>
                <form className="form-stack" onSubmit={openSession}>
                  {selectedReservation && (
                    <div className="selected-guest">
                      <strong>{selectedReservation.name}</strong>
                      <span>{selectedReservation.code} · {selectedReservation.time} · {selectedReservation.guests} khách · Bàn {selectedReservation.tableCode}</span>
                    </div>
                  )}
                  <label>Số khách thực tế
                    <input
                      type="number"
                      min="1"
                      required
                      value={guests}
                      onChange={event => setGuests(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <label>Bàn phục vụ
                    <select value={tableCode} onChange={event => setTableCode(event.target.value)} disabled={saving}>
                      <option value="">
                        {selectedReservation ? `Tự chọn (ưu tiên ${selectedReservation.tableCode})` : 'Tự chọn bàn sẵn sàng'}
                      </option>
                      {readyTables.filter(table => table.code !== selectedReservation?.tableCode).map(table => (
                        <option key={table.code} value={table.code}>{table.code} · {table.capacity} chỗ</option>
                      ))}
                    </select>
                  </label>
                  {mode === 'walk-in' && !readyTables.length && <p className="field-note">Hiện không có bàn sẵn sàng.</p>}
                  {!sufficientCapacity && <p className="field-note error">Số khách vượt sức chứa. Hãy chọn bàn khác.</p>}
                  <label>Bồi bàn phụ trách
                    <select value={waiterId} onChange={event => setWaiterId(event.target.value)} required disabled={saving}>
                      <option value="">Chọn bồi bàn</option>
                      {overview.waiters.map(waiter => <option value={waiter.id} key={waiter.id}>{waiter.name}</option>)}
                    </select>
                  </label>
                  {!overview.waiters.length && <p className="field-note error">Chưa có bồi bàn đang hoạt động.</p>}
                  <button className="button primary" disabled={!maySubmit}>
                    {saving ? 'Đang lưu…' : mode === 'reservation' ? 'Check-in và mở phiên' : 'Mở phiên phục vụ'}
                  </button>
                </form>
                {selectedReservation?.status === 'needs-attention' && (
                  <form className="form-stack late-form" key={selectedReservation.code} onSubmit={event => decideLateArrival(event, selectedReservation)}>
                    <h3>Khách đến muộn</h3>
                    <label>Lý do xử lý
                      <input name="reason" required pattern=".*\S.*" maxLength={240} placeholder="Ví dụ: Khách báo sẽ tới sau 10 phút" disabled={saving} />
                    </label>
                    <div className="decision-buttons">
                      <button className="button secondary compact" name="decision" value="hold" disabled={saving || loading || selectedReservation.lateDecision === 'hold'}>
                        Giữ tiếp
                      </button>
                      <button className="button danger compact" name="decision" value="cancel" disabled={saving || loading}>
                        Hủy đặt bàn
                      </button>
                    </div>
                  </form>
                )}
                </>
              )}
            </section>
          </div>

          <section className="panel" aria-labelledby="sessions-title">
            <div className="section-header">
              <div><h2 id="sessions-title">Phiên phục vụ</h2><p>{overview.sessions.length} bàn chưa bàn giao</p></div>
            </div>
            {overview.sessions.length ? (
              <ul className="session-list">
                {overview.sessions.map(session => (
                  <li
                    className="session-row"
                    key={session.id}
                    id={`session-${session.id}`}
                    data-highlighted={session.id === highlightedId}
                    tabIndex={-1}
                  >
                    <div className="row-copy">
                      <h3>Bàn {session.tableCode} <small>Phiên #{session.id}</small></h3>
                      <p>
                        {session.guests} khách · {session.reservationCode ?? 'Khách vãng lai'} · Mở lúc {sessionTime.format(new Date(session.openedAt))}
                      </p>
                      <p>{sessionLabel[session.status]} · {session.waiter?.name ?? 'Chưa phân công'}</p>
                    </div>
                    {session.status !== 'cleaning' && <form className="assign-form" onSubmit={event => assign(event, session)}>
                      <label>Bồi bàn của bàn {session.tableCode}
                        <select
                          name="waiterId"
                          key={session.waiter?.id ?? 'unassigned'}
                          defaultValue={session.waiter?.id ?? ''}
                          required
                          disabled={saving || loading || !!loadError}
                        >
                          <option value="">Chưa phân công</option>
                          {session.waiter && !overview.waiters.some(waiter => waiter.id === session.waiter?.id) && (
                            <option value={session.waiter.id}>{session.waiter.name}</option>
                          )}
                          {overview.waiters.map(waiter => <option key={waiter.id} value={waiter.id}>{waiter.name}</option>)}
                        </select>
                      </label>
                      <button className="button secondary" disabled={saving || loading || !!loadError}>
                        Lưu phân công
                      </button>
                    </form>}
                  </li>
                ))}
              </ul>
            ) : <p className="empty">Các bàn đang phục vụ sẽ xuất hiện ở đây.</p>}
          </section>
        </>
      )}
    </main>
  );
}
