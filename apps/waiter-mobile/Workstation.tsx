import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { request } from './operations';
import type { Auth, Draft, Menu, Service, Session } from './operations';
import { Action, Brand, color, getMessage, getStatus, Message, ui } from './ui';
import { useDrafts } from './useDrafts';
import { OrderEditor } from './OrderEditor';
import { SessionDetails, statuses } from './SessionDetails';

const emptyDraft: Draft = { portions: [] };
type KitchenEvent = {
  eventId: number; entityId: number; sessionId: number; name: string; tableCode: string;
  type: 'OrderItemReady' | 'OrderItemPreparing' | 'OrderItemNeedsResolution';
};
type Live = { sessions: Session[]; events: KitchenEvent[] };

type Snapshot<T> = { path: string | null; data?: T; error?: string; loading: boolean };

// A delayed response for one table must never populate a different table.
function useSnapshot<T>(path: string | null, token: string, revision: number, onExpired: () => void) {
  const [state, set] = useState<Snapshot<T>>({ path: null, loading: false });
  // Volatile cache for revisiting an already loaded table/menu when the network drops.
  // Component lifetime is bounded by login. Never reuse it after a permission denial.
  const recent = useRef(new Map<string, T>());
  useEffect(() => {
    if (!path) {
      set({ path: null, loading: false });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function load(endpoint: string) {
      if (AppState.currentState === 'background') return;
      try {
        const data = await request<T>(endpoint, { token, signal });
        if (!signal.aborted) {
          const cache = recent.current;
          cache.delete(endpoint);
          if (cache.size >= 8) cache.delete(cache.keys().next().value!);
          cache.set(endpoint, data);
          set({ path: endpoint, data, loading: false });
        }
      } catch (error) {
        if (signal.aborted) return;
        const status = getStatus(error);
        if (status === 401) return onExpired();
        if (status === 403 || status === 404) recent.current.delete(endpoint);
        set({ path: endpoint, error: getMessage(error), loading: false, data: recent.current.get(endpoint) });
      }
      if (!signal.aborted) timer = setTimeout(() => void load(endpoint), endpoint === '/waiter/menu' ? 10_000 : 1200);
    }
    set(old => old.path === path ? { ...old, loading: true } : { path, loading: true });
    void load(path);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, token, revision, onExpired]);
  return state.path === path ? state : { path, loading: true } as Snapshot<T>;
}

export function Workstation({ auth, onExpired, logout }: { auth: Auth; onExpired: () => void; logout: () => void }) {
  const [selectedId, select] = useState<number | null>(null);
  const [editing, edit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmLogout, askLogout] = useState(false);
  const [confirmReset, askReset] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const list = useSnapshot<Live>('/waiter/live', auth.token, revision, onExpired);
  const alerts = list.error ? [] : list.data?.events.filter(e => e.type !== 'OrderItemPreparing') ?? [];
  const detail = useSnapshot<{ session: Service }>(
    selectedId === null ? null : '/waiter/sessions/' + selectedId, auth.token, revision, onExpired,
  );
  const menu = useSnapshot<Menu>(editing ? '/waiter/menu' : null, auth.token, revision, onExpired);
  const drafts = useDrafts(auth.employee.id, list.data?.sessions);
  const assigned = list.data?.sessions.find(s => s.id === selectedId);
  const session = assigned && detail.data?.session.openedAt === assigned.openedAt &&
    detail.data.session.tableCode === assigned.tableCode ? detail.data.session : undefined;
  const entry = session && drafts.get(session);
  const draft = entry?.draft ?? emptyDraft;
  const { hasDrafts } = drafts;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    if (Platform.OS === 'web') window.addEventListener('online', refresh);
    return () => {
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', refresh);
    };
  }, [refresh]);

  function leave() {
    setNotice('');
    select(null);
    edit(false);
  }

  useEffect(() => {
    if (busy || selectedId === null || !list.data || list.data.sessions.some(row => row.id === selectedId)) return;
    select(null);
    edit(false);
    setNotice('Phiên đã đóng hoặc chuyển cho bồi bàn khác. Danh sách đã cập nhật.');
  }, [selectedId, list.data, busy]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (editing) edit(false);
      else if (selectedId !== null) leave();
      else if (hasDrafts) askLogout(true);
      else return false;
      return true;
    });
    return () => subscription.remove();
  }, [busy, hasDrafts, editing, selectedId]);

  function save(next: Draft) {
    return session ? drafts.save(session, next) : Promise.resolve(false);
  }

  function completed(text: string, cleaned = false) {
    if (cleaned || editing) void save(emptyDraft);
    if (cleaned) leave();
    edit(false);
    setNotice(text);
    refresh();
  }

  const loading = list.loading || detail.loading || menu.loading;
  const actions = { token: auth.token, onExpired, refresh, busy, setBusy, completed };
  const errors = [detail.error, list.error, editing && menu.error].filter(Boolean);
  const offline = errors.length > 0;
  const restoredCount = list.data?.sessions.filter(s => drafts.get(s)).length ?? 0;
  const saving = drafts.state === 'saving';

  return (
    <View style={ui.flex}>
      <View style={[ui.topbar, ui.between]}>
        {editing ?
          <Action label="Về phiên" compact onPress={() => edit(false)} disabled={busy} /> :
          <Brand />}
        {editing && session ?
          <Text style={ui.label}>Bàn {session.tableCode} · {session.guests} khách</Text> :
          width >= 520 && <Text style={ui.label}>{auth.employee.name}</Text>}
        <View style={ui.row}>
          <Action label={loading ? 'Đang tải…' : 'Làm mới'} onPress={refresh} disabled={busy || loading} compact />
          {!editing && <Action label="Đăng xuất" compact disabled={busy}
            onPress={() => hasDrafts || drafts.state === 'failed' ? askLogout(true) : logout()} />}
        </View>
      </View>
      {offline && <Message>{errors[0] + ' Chọn Làm mới để cập nhật.'}</Message>}
      {alerts.length > 0 && <ScrollView style={{ maxHeight: 100 }} accessibilityLabel="Thông báo từ bếp">
        {alerts.map(event => <Message key={event.eventId} positive={event.type === 'OrderItemReady'}>
          {`Bàn ${event.tableCode} · Suất #${event.entityId} · ${event.name} · ${event.type === 'OrderItemReady' ? 'Sẵn sàng phục vụ' : 'Bếp cần hỗ trợ'}`}
        </Message>)}
      </ScrollView>}
      {!!notice && <Message positive>{notice}</Message>}
      {drafts.state === 'failed' && <View style={[ui.row, { paddingHorizontal: 12 }]}>
        <View style={ui.flex}><Message>Chưa lưu được trên thiết bị. Giữ ứng dụng mở và thử lưu lại trước khi gửi.</Message></View>
        <Action compact label="Thử lưu lại" onPress={drafts.retry} />
      </View>}
      {drafts.blocked ? (
        <View style={[ui.panel, styles.empty, { gap: 14 }]}>
          {drafts.state === 'starting' ? <ActivityIndicator color={color.gold} /> : <>
            <Message>{drafts.state === 'conflict'
              ? 'Bản nháp đã thay đổi ở cửa sổ khác. Tải lại để xem bản đã lưu trước khi tiếp tục.'
              : 'Không đọc được dữ liệu nháp. Hãy kiểm tra các đợt đã gửi trước khi gọi lại.'}</Message>
            <Action label="Tải lại bản nháp" onPress={() => { edit(false); void drafts.reload(); }} />
            {drafts.state === 'corrupt' && <Action label="Bỏ dữ liệu nháp bị lỗi" onPress={() => askReset(true)} />}
          </>}
        </View>
      ) : editing && session ? (
        <OrderEditor key={session.id} {...actions} session={session} draft={draft} save={save} menu={menu.data}
          offline={offline} saving={saving} verifying={loading} saved={drafts.state === 'saved'} updated={entry?.updated} />
      ) : (
        <View style={[styles.columns, wide && { flexDirection: 'row' }]}>
          {(wide || selectedId === null) && (
            <ScrollView style={wide ? styles.listPane : ui.flex} contentContainerStyle={ui.stack}>
              <View style={ui.between}>
                <Text accessibilityRole="header" style={ui.heading}>Bàn phụ trách</Text>
                <Text style={ui.kicker}>{list.data?.sessions.length ?? 0} BÀN</Text>
              </View>
              {width < 520 && <Text style={ui.muted}>{auth.employee.name}</Text>}
              {drafts.restored && restoredCount > 0 &&
                <Text style={{ color: color.jade }}>Đã khôi phục bản nháp của {restoredCount} bàn trên thiết bị này.</Text>}
              {list.loading && !list.data && <ActivityIndicator color={color.gold} />}
              {list.data?.sessions.length === 0 && (
                <Text style={ui.muted}>Chưa được giao bàn. Phiên mới sẽ hiện sau khi lễ tân phân công.</Text>
              )}
              {list.data?.sessions.map(table => (
                <Pressable
                  key={table.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Bàn ${table.tableCode}, ${table.guests} khách, phiên ${table.id}`}
                  accessibilityState={{ selected: selectedId === table.id }}
                  disabled={busy}
                  style={({ pressed }) => [styles.tile, selectedId === table.id && styles.active, pressed && ui.pressed]}
                  onPress={() => { setNotice(''); select(table.id); edit(false); }}
                >
                  <View style={ui.between}>
                    <Text style={ui.heading}>Bàn {table.tableCode}</Text>
                    <Text style={ui.muted}>{table.guests} khách</Text>
                  </View>
                  <View style={ui.between}>
                    <Text style={{ color: statuses[table.status].color }}>{statuses[table.status].label}</Text>
                    <Text style={ui.muted}>#{table.id}</Text>
                  </View>
                  {drafts.get(table) && (
                    <Text style={{ color: color.gold }}>
                      {drafts.get(table)?.draft.pending ? 'Chưa rõ kết quả' : `${drafts.get(table)?.draft.portions.length} suất chưa gửi`}
                    </Text>
                  )}
                </Pressable>
              ))}
            </ScrollView>
          )}
          {(wide || selectedId !== null) && (
            <View style={ui.flex}>
              {!wide && <Action label="Về danh sách" compact onPress={leave} disabled={busy} />}
              {detail.loading && !session && <ActivityIndicator color={color.gold} />}
              {selectedId === null && (
                <View style={[ui.panel, ui.flex, styles.empty]}>
                  <Text style={ui.heading}>Chi tiết phiên</Text>
                  <Text style={ui.muted}>Chọn một bàn để xem thông tin phiên.</Text>
                </View>
              )}
              {session && (
                <SessionDetails key={session.id} {...actions} session={session} offline={offline || drafts.state === 'failed'}
                  draft={draft} start={() => { setNotice(''); edit(true); }} />
              )}
            </View>
          )}
        </View>
      )}
      <Modal visible={confirmReset} transparent onRequestClose={() => askReset(false)}>
        <View style={styles.overlay}>
          <View style={[ui.panel, { maxWidth: 440 }]}>
            <Text style={ui.heading}>Bỏ bản nháp bị lỗi?</Text>
            <Text style={ui.muted}>Chỉ xóa bản nháp của tài khoản này trên thiết bị. Đối chiếu đợt đã gửi với bếp trước khi nhập lại.</Text>
            <View style={ui.row}>
              <Action label="Quay lại" onPress={() => askReset(false)} />
              <Action label="Xác nhận bỏ" onPress={() => { askReset(false); leave(); void drafts.reset(); }} />
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={confirmLogout} transparent onRequestClose={() => askLogout(false)}>
        <View style={styles.overlay}>
          <View style={[ui.panel, { maxWidth: 440 }]}>
            <Text style={ui.heading}>Đăng xuất khỏi bàn phục vụ?</Text>
            <Text style={ui.muted}>{drafts.state === 'failed' ? 'Một số thay đổi chưa được lưu và có thể bị mất. Nên ở lại để thử lưu.'
              : 'Bản nháp được giữ trên thiết bị cho tài khoản này khi bàn vẫn được giao. Đăng xuất không gửi món xuống bếp.'}</Text>
            <View style={ui.row}>
              <Action label="Ở lại" onPress={() => askLogout(false)} />
              <Action label="Vẫn đăng xuất" primary disabled={saving} onPress={logout} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export interface Actions {
  token: string;
  onExpired: () => void;
  refresh: () => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  completed: (text: string, cleaned?: boolean) => void;
}

const styles = StyleSheet.create({
  columns: { flex: 1, width: '100%', maxWidth: 1340, alignSelf: 'center', gap: 16, padding: 14 },
  listPane: { width: '25%', maxWidth: 320, minWidth: 225, flexGrow: 0 },
  tile: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.line, borderRadius: 8, padding: 14, gap: 8 },
  active: { backgroundColor: color.raised, borderColor: color.gold },
  empty: { justifyContent: 'center', alignItems: 'center' },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: '#090604ba' },
});
