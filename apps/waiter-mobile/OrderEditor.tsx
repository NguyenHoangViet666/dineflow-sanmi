import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { randomUUID } from 'expo-crypto';
import { baseUrl, request } from './operations';
import type { Batch, Draft, Menu, Portion, Product, Service } from './operations';
import type { Actions } from './Workstation';
import { Action, color, fold, getMessage, getStatus, hasAllergy, Message, money, ui } from './ui';

const maxPortions = 60;
type Props = Actions & {
  session: Service;
  draft: Draft;
  save: (draft: Draft) => Promise<boolean>;
  saving: boolean;
  saved: boolean;
  updated?: number;
  verifying: boolean;
  menu?: Menu;
  offline: boolean;
};

function blocked(item: Product | undefined, menu?: Menu) {
  if (!item || item.availability !== 'available') return 'Hết món';
  return menu?.stations.some(s => s.code === item.stationCode && s.accepting) ? '' : 'Trạm ngừng nhận';
}

function Catalog({ menu, add, disabled }: { menu: Menu; add: (product: Product) => void; disabled: boolean }) {
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('');
  const [available, setAvailable] = useState(false);
  const grid = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { width } = useWindowDimensions();
  const columns = width >= 1220 ? 3 : width >= 430 ? 2 : 1;
  const categories = new Map(menu.items.map(item => [item.categoryId, item.categoryName]));
  const stations = new Map(menu.stations.map(s => [s.code, s.name]));
  const filtered = menu.items.filter(item =>
    (!category || item.categoryId === category) &&
    (!available || !blocked(item, menu)) &&
    fold(item.name + ' ' + item.description + ' ' + item.categoryName).includes(fold(keyword.trim())),
  );
  useEffect(() => { grid.current?.scrollTo({ y: 0, animated: false }); }, [keyword, category, available]);

  return (
    <View style={styles.catalog}>
      <View style={ui.between}>
        {width >= 980 && <Text accessibilityRole="header" style={ui.heading}>Thực đơn</Text>}
        <TextInput accessibilityLabel="Tìm món" value={keyword} onChangeText={setKeyword} placeholder="Tìm món…"
          placeholderTextColor={color.muted} style={[ui.input, ui.flex]} clearButtonMode="while-editing" />
        <Action label="Còn bán" compact selected={available} onPress={() => setAvailable(value => !value)} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categories}
        keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
        <Action label="Tất cả" compact selected={!category} onPress={() => setCategory('')} />
        {Array.from(categories).map(([id, name]) => (
          <Action key={id} label={name} compact selected={category === id} onPress={() => setCategory(id)} />
        ))}
      </ScrollView>
      <ScrollView ref={grid} style={ui.flex} keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.grid}>
        {!filtered.length && <Text style={ui.muted}>Không tìm thấy món phù hợp. Thử từ khóa hoặc bộ lọc khác.</Text>}
        {filtered.map(product => {
          const unavailable = blocked(product, menu);
          return (
            <View style={{ width: columns === 3 ? '33.333%' : columns === 2 ? '50%' : '100%', padding: 5 }} key={product.id}>
              <Pressable
                accessibilityRole="button" accessibilityLabel={`${unavailable || 'Thêm'} ${product.name}`}
                accessibilityState={{ disabled: disabled || !!unavailable }} disabled={disabled || !!unavailable}
                onPress={() => add(product)} style={({ pressed }) => [styles.card, pressed && ui.pressed, !!unavailable && ui.disabled]}
              >
                <Image source={{ uri: baseUrl + product.image }} resizeMode="cover" style={styles.photo} />
                <View style={styles.cardBody}>
                  <Text style={ui.kicker}>{product.categoryName} · {stations.get(product.stationCode)}</Text>
                  <Text style={styles.name}>{product.name}</Text>
                  <Text style={[ui.muted, ui.grow]}>{product.description}</Text>
                  <View style={ui.between}>
                    <Text style={[ui.label, { color: color.gold }]}>{money(product.price)}</Text>
                    <Text style={unavailable ? styles.unavailable : styles.add}>{unavailable || '+ 1 suất'}</Text>
                  </View>
                </View>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const savedClock = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

export function OrderEditor({ session, draft, save, menu, offline, busy, setBusy, token, onExpired, completed,
  refresh, saving, saved, updated, verifying }: Props) {
  const { width } = useWindowDimensions();
  const split = width >= 850;
  const [showBasket, setShowBasket] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState('');
  const writing = useRef(false);
  const { portions, pending } = draft;
  const catalogVisible = !review && !pending && (split || !showBasket);
  const locked = session.status !== 'open';
  const total = portions.reduce((sum, p) => sum + p.product.price, 0);
  const stations = new Map(menu?.stations.map(station => [station.code, station.name]));
  const latest = new Map(menu?.items.map(product => [product.id, product]));
  const changed = (product: Portion['product']) => {
    const current = latest.get(product.id);
    return !current || current.version !== product.version || current.price !== product.price ||
      current.stationCode !== product.stationCode || current.name !== product.name;
  };
  const invalid = menu && portions.some(({ product }) => blocked(latest.get(product.id), menu) || changed(product));
  const endpoint = '/waiter/sessions/' + session.id + '/order-batches';

  useEffect(() => {
    if (Platform.OS !== 'android' || pending || (!showBasket && !review)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) {
        if (review) setReview(false);
        else setShowBasket(false);
      }
      return true;
    });
    return () => back.remove();
  }, [review, showBasket, busy, pending]);

  function update(next: Portion[]) {
    if (pending || busy) return;
    setError('');
    void save({ portions: next });
  }

  function add(product: Product) {
    if (!locked && portions.length < maxPortions) update([...portions, { id: randomUUID(), product, note: '' }]);
  }

  function patch(id: string, values: Partial<Portion>) {
    update(portions.map(p => p.id === id ? { ...p, ...values } : p));
  }

  // A failed network response is ambiguous. Never start a new request until this
  // key has been reconciled. A 404 only enables an explicit retry of the same body.
  async function submit() {
    if (writing.current || busy || offline || !saved || verifying) return;
    const lookup = pending && !pending.mayRetry;
    const attempt = pending ?? { key: randomUUID(), version: session.version, mayRetry: false };
    writing.current = true;
    setBusy(true);
    setError('');
    try {
      // Write ahead of the POST, including the exact key and original session version.
      // A process kill at any later point is recovered as a lookup, never a fresh order.
      if (!lookup && !await save({ portions, pending: { ...attempt, mayRetry: false } })) {
        if (!pending) await save({ portions });
        setReview(false);
        setShowBasket(true);
        setError('Chưa gửi bếp vì không lưu được mã yêu cầu. Kiểm tra bộ nhớ thiết bị.');
        return;
      }
      const { batch } = await request<{ batch: Batch }>(
        lookup ? endpoint + '/requests/' + attempt.key : endpoint,
        lookup ? { token } : {
          token, method: 'POST', key: attempt.key,
          body: {
            expectedSessionVersion: attempt.version,
            items: portions.map(p => ({ menuItemId: p.product.id, expectedPriceVnd: p.product.price, expectedProductVersion: p.product.version, note: p.note.trim() })),
          },
        },
      );
      if (!batch?.id || batch.items?.length !== portions.length ||
          batch.items.some((item, i) => item.menuItemId !== portions[i].product.id ||
            item.note !== portions[i].note.trim() || item.priceVnd !== portions[i].product.price)) {
        setError('Chưa đối chiếu được đợt gọi. Kiểm tra với bếp trước khi tiếp tục.');
        return;
      }
      completed(`Đã lưu đợt gọi #${batch.id} · Bàn ${session.tableCode} · ${batch.items.length} suất.`);
    } catch (err) {
      const status = getStatus(err);
      if (status === 401) return onExpired();
      if (lookup) {
        if (status === 404) {
          await save({ portions, pending: { ...attempt, mayRetry: true } });
          refresh();
        }
        else setError(getMessage(err));
      } else if (status < 400 || status >= 500 || status === 408) {
        // The original attempt is already on disk. Never clear it on timeout.
        setReview(false);
      } else {
        await save({ portions });
        setReview(false);
        setShowBasket(true);
        setError('Gửi thất bại. ' + getMessage(err) + ' Hãy kiểm tra lại bản nháp.');
        refresh();
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const editable = !pending && !review;
  const disableSubmit = busy || !saved || verifying || locked || offline || !portions.length || !menu || !!invalid;
  const banner = busy ? 'Đang đối chiếu đợt gọi với máy chủ…' :
    pending ? pending.mayRetry ? 'Chưa tìm thấy đợt gọi. Có thể gửi lại với cùng mã và nội dung.' :
    'Chưa rõ kết quả. Kiểm tra với máy chủ trước khi gửi lại.' :
    locked ? 'Phiên đã khóa gọi món. Bản nháp chưa được gửi.' :
    invalid ? 'Thực đơn đã thay đổi. Kiểm tra các suất được đánh dấu.' : '';
  return (
    <View style={styles.shell}>
      <View style={styles.layout}>
        {catalogVisible && (menu ?
          <Catalog menu={menu} add={add} disabled={locked || busy || portions.length >= maxPortions} /> :
          <View style={ui.flex}>{!offline && <ActivityIndicator color={color.gold} />}</View>
        )}
        {(!catalogVisible || split) && (
          <View style={[styles.basket, catalogVisible && styles.sidebar]}>
            <View style={styles.paperHeader}>
              <View style={ui.between}>
                <Text accessibilityRole="header" style={[ui.heading, { color: color.ink }]}>
                  {busy ? 'Đang xử lý đợt gọi' : pending ? 'Chưa rõ kết quả' : review ? 'Xem lại đợt gọi' : 'Đợt gọi mới'}
                </Text>
                <Text style={styles.flag}>{busy ? 'ĐANG XỬ LÝ' : pending ? 'CẦN KIỂM TRA' : 'CHƯA GỬI'}</Text>
              </View>
              <Text style={styles.sub}>Bàn {session.tableCode} · Phiên #{session.id} · {portions.length} suất</Text>
              {!!updated && !busy && <Text accessibilityLiveRegion="polite"
                style={[styles.sub, { color: saved ? '#395b37' : color.brown }]}>
                {saving ? 'Đang lưu trên thiết bị…' : saved ? 'Đã lưu trên thiết bị lúc ' + savedClock.format(new Date(updated))
                  : 'Chưa lưu được trên thiết bị'}
              </Text>}
            </View>
            <ScrollView style={ui.flex} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.portions}>
              {!!banner && <Message>{banner}</Message>}
              {!!error && <Message>{error}</Message>}
              {!portions.length && <Text style={styles.sub}>Chạm vào món để thêm một suất. Mỗi suất có thể có ghi chú riêng.</Text>}
              {portions.length >= maxPortions && <Text style={styles.sub}>Tối đa {maxPortions} suất mỗi đợt.</Text>}
              {portions.map(({ id, product, note }, index) => {
                const current = latest.get(product.id);
                const issue = menu && !pending && blocked(current, menu);
                const canUpdate = current && !issue && changed(product);
                return (
                  <View key={id} style={styles.portion}>
                    <View style={ui.between}>
                      <View style={ui.flex}>
                        <Text style={[ui.label, { color: color.ink }]}>{index + 1}. {product.name}</Text>
                        <Text style={styles.sub}>{stations.get(product.stationCode) ?? product.stationCode} · {money(product.price)}</Text>
                      </View>
                      {editable && <Pressable accessibilityRole="button" accessibilityLabel={`Bỏ suất ${index + 1}`}
                        style={styles.remove} onPress={() => update(portions.filter(p => p.id !== id))}>
                        <Text style={styles.flag}>Bỏ</Text>
                      </Pressable>}
                    </View>
                    {editable ? (
                      <TextInput style={styles.note} value={note} maxLength={240} onChangeText={value => patch(id, { note: value })}
                        accessibilityLabel={`Ghi chú suất ${index + 1}`} placeholder="Ghi chú riêng cho suất này" placeholderTextColor={color.brown} />
                    ) : !!note && <Text style={styles.sub}>{note}</Text>}
                    {hasAllergy(note) && <Text style={styles.warning}>Có ghi chú dị ứng. Hãy trao đổi trực tiếp với bếp.</Text>}
                    {!!issue && <Text style={styles.warning}>{issue} · Bỏ suất này hoặc chờ cập nhật.</Text>}
                    {editable && current && canUpdate && !locked && (
                      <Action label={`Cập nhật · ${money(current.price)} · ${stations.get(current.stationCode)}`}
                        onPress={() => patch(id, { product: current })} />
                    )}
                  </View>
                );
              })}
            </ScrollView>
            <View style={styles.total}>
              <View style={ui.between}>
                <Text style={styles.sub}>Tạm tính đợt này</Text>
                <Text style={[ui.heading, { color: color.ink }]}>{money(total)}</Text>
              </View>
              <View style={ui.row}>
                {!pending && (review || !split) && <Action label={review ? 'Sửa món' : 'Thêm món'}
                  disabled={busy} onPress={() => review ? setReview(false) : setShowBasket(false)} />}
                <View style={ui.flex}>
                  <Action primary label={busy ? 'Đang xử lý…' :
                    pending ? pending.mayRetry ? 'Gửi lại cùng mã' : 'Kiểm tra kết quả' :
                    review ? 'Xác nhận gửi bếp' : 'Xem lại đợt gọi'}
                    disabled={pending ? busy || verifying || offline || !saved : disableSubmit}
                    onPress={review || pending ? submit : () => setReview(true)} />
                </View>
              </View>
            </View>
          </View>
        )}
      </View>
      {catalogVisible && !split && <Action label={`Xem nháp · ${portions.length} suất · ${money(total)}`}
        primary onPress={() => setShowBasket(true)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, padding: 12, gap: 8, width: '100%', maxWidth: 1550, alignSelf: 'center' },
  layout: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 14 },
  catalog: { flex: 1, gap: 10, minWidth: 0 },
  categories: { flexGrow: 0, minHeight: 44, maxHeight: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 10 },
  card: { flex: 1, backgroundColor: color.panel, borderColor: color.line, borderWidth: 1, borderRadius: 9, overflow: 'hidden' },
  photo: { width: '100%', height: 125, backgroundColor: color.raised },
  cardBody: { flex: 1, padding: 12, gap: 6 },
  name: { ...ui.heading, fontSize: 20 },
  add: { color: color.cream, backgroundColor: color.red, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 5, fontWeight: '700' },
  unavailable: { color: color.rose, fontWeight: '700' },
  basket: { flex: 1, maxWidth: 730, backgroundColor: color.paper, borderRadius: 8, borderTopColor: color.red, borderTopWidth: 4 },
  sidebar: { flex: 0, width: '32%', minWidth: 315, maxWidth: 420 },
  paperHeader: { padding: 16, gap: 6, borderBottomColor: '#bea584', borderBottomWidth: 1 },
  flag: { color: '#8a2d1e', fontWeight: '700', fontSize: 13, letterSpacing: 0.8 },
  portions: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  portion: { borderBottomColor: '#c6b094', borderBottomWidth: 1, gap: 6, paddingBottom: 12 },
  sub: { color: '#5b402d', fontSize: 14, lineHeight: 21 },
  remove: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  note: { borderRadius: 5, paddingHorizontal: 10, fontSize: 15, minHeight: 44, backgroundColor: '#fff8e8', color: color.ink,
    borderWidth: 1, borderColor: '#b79d7c' },
  warning: { color: '#8a2d1e', fontWeight: '600', lineHeight: 20 },
  total: { padding: 14, gap: 12, borderTopWidth: 1, borderTopColor: '#b79d7c' },
});
