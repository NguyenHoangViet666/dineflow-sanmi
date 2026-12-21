import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Keyboard, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { storageKey } from '../shared/session';
import { privateStorage } from '../shared/device';
import { blank, bookingStore, dirty, future, phoneIsValid, validate } from './bookingState';
import type { Errors } from './bookingState';
import { ApiError, baseUrl, reservationApi } from './api';
import type { Booking, Credentials, Reservation, ReservationConfig } from './api';
import { Button, Choice, Field, Heading, Loading, Notice, palette, styles } from './ui';

const stateLabel = {
  confirmed: 'Đã xác nhận',
  canceled: 'Đã hủy',
  'checked-in': 'Đã nhận bàn',
  'needs-attention': 'Đến muộn · cần lễ tân hỗ trợ',
  'no-show': 'Không đến',
};

function displayDate(date: string) {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function getDates(config: ReservationConfig) {
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'short', timeZone: 'UTC' });
  const dates = [];
  const max = Date.parse(config.maxDate + 'T00:00:00Z');
  for (const date = new Date(config.minDate + 'T00:00:00Z'); date.getTime() <= max; date.setUTCDate(date.getUTCDate() + 1)) {
    dates.push({
      value: date.toISOString().slice(0, 10),
      label: `${date.getUTCDate()}/${date.getUTCMonth() + 1}`,
      day: ['Hôm nay', 'Ngày mai'][dates.length] ?? weekday.format(date),
    });
  }
  return dates;
}

function detailsOf(booking: Booking): [string, string][] {
  return [
    ['Ngày và giờ', `${displayDate(booking.date)} · ${booking.time}`],
    ['Số khách', `${booking.guests} khách`],
    ['Người đặt', booking.name],
    ['Điện thoại', booking.phone],
  ];
}

function Details({ booking }: { booking: Booking }) {
  return <View style={styles.stack}>{detailsOf(booking).map(([label, value]) => (
    <View key={label} style={local.detailPair}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={local.detailValue}>{value}</Text>
    </View>
  ))}</View>;
}

function ReservationCard({ reservation, newBooking }: { reservation: Reservation; newBooking?: boolean }) {
  const [copyNote, setCopyNote] = useState('');
  async function copyCode() {
    try {
      const copied = await setStringAsync(reservation.code);
      setCopyNote(copied ? 'Đã sao chép mã đặt bàn.' : 'Nhấn giữ mã để sao chép.');
    } catch {
      setCopyNote('Nhấn giữ mã để sao chép.');
    }
  }
  return (
    <View style={styles.card}>
      <Text testID="reservation-status" style={reservation.status === 'confirmed' ? local.successText : styles.accent}>
        {stateLabel[reservation.status]}
      </Text>
      <View style={local.codeLine}>
        <View style={local.detailRow}>
          <Text style={styles.muted}>Mã đặt bàn</Text>
          <Text testID="reservation-code" selectable style={local.code}>{reservation.code}</Text>
        </View>
        <Button label="Sao chép" onPress={copyCode} kind="outline" testID="copy-code" />
      </View>
      {!!copyNote && <Text accessibilityLiveRegion="polite" style={styles.accent}>{copyNote}</Text>}
      <Details booking={reservation} />
      {reservation.status === 'confirmed' && <Text style={styles.body}>
        SANMI giữ bàn thêm {reservation.lateMinutes} phút sau giờ hẹn. Nếu đến muộn hơn, vui lòng liên hệ lễ tân.
      </Text>}
      {newBooking && <Text style={styles.muted}>Dùng mã và số điện thoại này để tra cứu trên ứng dụng hoặc Web SANMI.</Text>}
    </View>
  );
}

type ConfigState = { data?: ReservationConfig; error?: string; retry: () => void };

const localBooking = bookingStore(privateStorage, storageKey('booking', baseUrl));

export function BookingScreen({ active, config, onManage, onBack }: {
  active: boolean; config: ConfigState; onManage: (reservation: Reservation) => void; onBack: () => void;
}) {
  const [form, setForm] = useState<Booking>(blank);
  const [review, setReview] = useState<Booking | null>(null);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storeError, setStoreError] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const requestKey = useRef('');
  const sending = useRef(false);
  const [now, setNow] = useState(Date.now);
  const current = config.data;
  const { name, phone, date, time, guests } = form;
  const selectedDate = date || current?.minDate || '';
  const slots = current?.timeSlots.filter(slot => future(selectedDate, slot, now)) ?? [];
  const hasDraft = !reservation && dirty(form);

  useEffect(() => {
    let mounted = true;
    localBooking.get().then(saved => {
      if (!mounted || !saved) return;
      setForm(saved.form);
      if (saved.requestKey) {
        requestKey.current = saved.requestKey;
        setReview(saved.form);
        setOutcomeUnknown(true);
        setError('Chưa rõ kết quả đặt bàn. Thử lại để kiểm tra đúng yêu cầu cũ.');
      } else setRestored(true);
    }).catch(() => { if (mounted) setStoreError(true); })
      .finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 30000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') tick(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [active]);

  // Re-read a receipt on re-entry, including cancellations on the other channel.
  const code = reservation?.code;
  const contact = reservation?.phone;
  const seen = useRef('');
  const [checking, setChecking] = useState(false);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!active || !code || !contact) return;
    let live = true;
    async function refresh() {
      setChecking(true);
      try {
        const latest = await reservationApi.lookup({ code: code!, phone: contact! });
        if (live) { setReservation(latest); setStale(false); }
      } catch {
        if (live) setStale(true);
      } finally {
        if (live) setChecking(false);
      }
    }
    if (seen.current === code) void refresh();
    seen.current = code;
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { live = false; sub.remove(); };
  }, [active, code, contact]);

  function persist(value: Booking | null) {
    void localBooking.put(value ? { form: value } : null)
      .then(() => setStoreError(false), () => setStoreError(true));
  }

  function update(patch: Partial<Booking>) {
    const next = { ...form, ...patch };
    setForm(next);
    setRestored(false);
    setError('');
    setErrors(old => {
      const remaining = { ...old };
      for (const key of Object.keys(patch) as (keyof Booking)[]) delete remaining[key];
      return remaining;
    });
    persist(dirty(next) ? next : null);
  }

  function reset() {
    setReservation(null);
    setReview(null);
    setForm(blank);
    setDiscard(false);
    setRestored(false);
    setOutcomeUnknown(false);
    setError('');
    setErrors({});
    setChecking(false);
    setStale(false);
    requestKey.current = '';
    persist(null);
    config.retry();
  }

  useEffect(() => {
    if (!active || Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy || outcomeUnknown) {
        Alert.alert('Đang chờ xác nhận', 'Hãy kiểm tra kết quả của yêu cầu này trước khi thoát.');
      } else if (review) {
        setReview(null);
        setError('');
      } else if (hasDraft) {
        Alert.alert('Bỏ thông tin đặt bàn?', 'Bạn chưa gửi yêu cầu đặt bàn.', [
          { text: 'Tiếp tục nhập', style: 'cancel' },
          { text: 'Bỏ thông tin', style: 'destructive', onPress: () => { reset(); onBack(); } },
        ]);
      } else onBack();
      return true;
    });
    return () => back.remove();
  });

  function reviewBooking() {
    Keyboard.dismiss();
    const next = { ...form, name: name.trim(), phone: phone.trim(), date: selectedDate };
    const issues = validate(next, current, Date.now());
    setErrors(issues);
    setError('');
    if (Object.keys(issues).length) return;
    setReview(next);
    persist(next);
  }

  async function submit() {
    if (!review || sending.current) return;
    // The original time slot may have elapsed after an ambiguous POST.
    // A replay must still reach the server, which checks the original key first.
    if (!outcomeUnknown) {
      const issues = validate(review, current, Date.now());
      if (Object.keys(issues).length) {
        setErrors(issues);
        setReview(null);
        setNow(Date.now());
        return;
      }
    }
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const key = requestKey.current || reservationApi.newRequestKey();
      await localBooking.put({ form: review, requestKey: key });
      requestKey.current = key;
      setStoreError(false);
      const receipt = await reservationApi.create(review, key);
      setReservation(receipt);
      setOutcomeUnknown(false);
      setReview(null);
      requestKey.current = '';
      persist(null);
    } catch (failure) {
      const rejected = failure instanceof ApiError && failure.status >= 400 && failure.status < 500 && failure.status !== 408;
      if (rejected) {
        requestKey.current = '';
        setOutcomeUnknown(false);
        setReview(null);
        setError(failure.message);
        persist(review);
      } else if (requestKey.current) {
        setOutcomeUnknown(true);
        setError('Chưa nhận được kết quả đặt bàn. Thử lại để kiểm tra cùng yêu cầu.');
      } else {
        setError('Chưa gửi đặt bàn vì không lưu được mã yêu cầu. Kiểm tra bộ nhớ rồi thử lại.');
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (!active) return null;
  if (!ready || checking) return <Loading label="Đang kiểm tra thông tin đặt bàn…" />;

  if (reservation) return (
    <View style={styles.stack}>
      <Heading title={!stale && reservation.status === 'confirmed' ? 'Đặt bàn thành công' : 'Kết quả đặt bàn'} />
      {stale ? <Notice message="Chưa cập nhật được trạng thái. Chọn Xem đặt bàn để tra cứu lại." />
        : <ReservationCard reservation={reservation} newBooking />}
      {storeError && <Notice message="Chưa xóa được bản lưu trên thiết bị. Giữ mã để tra cứu lại." />}
      <Button label="Xem đặt bàn" testID="manage-booking" onPress={() => { onManage(reservation); reset(); }} />
      <Button label="Đặt bàn khác" onPress={reset} kind="outline" />
    </View>
  );

  if (review) return (
    <View style={styles.stack}>
      <Heading title={outcomeUnknown ? 'Chờ xác nhận đặt bàn' : 'Kiểm tra đặt bàn'}>SANMI sẽ tự chọn bàn phù hợp với số khách.</Heading>
      <View style={styles.card}><Details booking={review} /></View>
      {!!error && <Notice message={error} />}
      <Button label={busy ? 'Đang gửi…' : outcomeUnknown ? 'Thử lại yêu cầu' : 'Xác nhận đặt bàn'}
        onPress={submit} disabled={busy} testID="booking-submit" />
      {!outcomeUnknown && <Button label="Sửa thông tin" onPress={() => { setReview(null); setError(''); }} kind="outline" disabled={busy} />}
    </View>
  );

  return (
    <View style={styles.stack}>
      <Heading title="Đặt bàn">Chọn ngày, giờ và số khách để SANMI kiểm tra bàn.</Heading>
      {storeError && <Notice message="Chưa lưu được trên thiết bị. Giữ màn hình này mở để không mất thông tin." />}
      {restored && <Notice message="Đã khôi phục thông tin chưa gửi. Hãy kiểm tra lại giờ đến." tone="neutral" />}
      {config.error && <><Notice message={config.error} /><Button label="Tải lại lịch" onPress={config.retry} kind="outline" /></>}
      {!current && !config.error && <Loading label="Đang tải lịch đặt bàn…" />}
      {discard && <View style={styles.card}>
        <Text style={styles.label}>Bỏ thông tin đặt bàn chưa gửi?</Text>
        <Button label="Tiếp tục nhập" kind="outline" onPress={() => setDiscard(false)} />
        <Button label="Xác nhận bỏ" kind="danger" testID="booking-delete" onPress={reset} />
      </View>}
      {!discard && current && (
        <View style={styles.form}>
          <View style={styles.field}>
            <Text style={styles.label}>Ngày đến</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={local.dateChoices}>
              {getDates(current).map(option => (
                <Choice key={option.value} testID={`booking-date-${option.value}`} label={option.label} detail={option.day}
                  selected={selectedDate === option.value} onPress={() => update({ date: option.value, time: '' })} />
              ))}
            </ScrollView>
            {errors.date && <Notice message={errors.date} />}
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Giờ đến</Text>
            <View style={styles.row}>
              {slots.map(slot => <Choice key={slot} label={slot} selected={time === slot} testID={`booking-time-${slot}`}
                onPress={() => update({ date: selectedDate, time: slot })} />)}
            </View>
            {errors.time && <Notice message={errors.time} />}
            {slots.length === 0 && <Text style={styles.muted}>Hết giờ nhận đặt bàn trong ngày đã chọn. Hãy chọn ngày khác.</Text>}
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Số khách</Text>
            <View style={styles.row}>
              {Array.from({ length: current.maxGuests }, (_, index) => index + 1).map(count => (
                <Choice key={count} label={`${count}`} selected={guests === count} testID={`booking-guests-${count}`}
                  onPress={() => update({ guests: count })} />
              ))}
            </View>
            {errors.guests && <Notice message={errors.guests} />}
          </View>
          <Field label="Họ và tên" value={name} onChangeText={value => update({ name: value })} placeholder="Nguyễn Văn An" maxLength={80}
            autoComplete="name" testID="booking-name" />
          {errors.name && <Notice message={errors.name} />}
          <Field label="Số điện thoại" value={phone} onChangeText={value => update({ phone: value })} placeholder="090…" maxLength={24}
            keyboardType="phone-pad" autoComplete="tel" testID="booking-phone" />
          {errors.phone && <Notice message={errors.phone} />}
          {!!error && <Notice message={error} />}
          <Button label="Kiểm tra thông tin" onPress={reviewBooking} testID="booking-review" />
          {hasDraft && <>
            <Text style={styles.muted}>Thông tin chưa gửi được giữ tối đa 24 giờ trên thiết bị này.</Text>
            <Button label="Bỏ thông tin" testID="booking-discard" kind="outline" onPress={() => setDiscard(true)} />
          </>}
        </View>
      )}
    </View>
  );
}

export function LookupScreen({ active, seed }: { active: boolean; seed?: Reservation }) {
  const [code, setCode] = useState(seed?.code ?? '');
  const [phone, setPhone] = useState(seed?.phone ?? '');
  const [result, setResult] = useState<Reservation | null>(seed ?? null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const lastLookup = useRef<Credentials | null>(seed ? { code: seed.code, phone: seed.phone } : null);
  const canCancel = result?.status === 'confirmed' || result?.status === 'needs-attention';

  const execute = useCallback(async (operation: 'lookup' | 'cancel', credentials: Credentials) => {
    if (sending.current) return;
    setError('');
    setBusy(true);
    sending.current = true;
    try {
      let latest: Reservation;
      if (operation === 'cancel') {
        // The server may have committed even when the cancellation reply was lost.
        await reservationApi.cancel(credentials).catch(() => undefined);
        latest = await reservationApi.lookup(credentials);
        if (latest.status !== 'canceled') {
          setError(latest.status === 'confirmed' || latest.status === 'needs-attention'
            ? 'Lượt đặt vẫn còn hiệu lực. Vui lòng thử hủy lại.'
            : 'Trạng thái đặt bàn đã thay đổi. Bạn không thể hủy lượt đặt này.');
        }
      } else {
        latest = await reservationApi.lookup(credentials);
      }
      setResult(latest);
      lastLookup.current = credentials;
      setConfirmCancel(false);
    } catch (failure) {
      setResult(null);
      setConfirmCancel(false);
      setError(operation === 'cancel' ? 'Chưa xác nhận được kết quả hủy. Tra cứu lại để kiểm tra trạng thái.'
        : failure instanceof Error ? failure.message : 'Chưa thực hiện được. Vui lòng thử lại.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    const refresh = () => { if (lastLookup.current) void execute('lookup', lastLookup.current); };
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [active, execute]);

  function submit(operation: 'lookup' | 'cancel') {
    Keyboard.dismiss();
    const credentials = { code: code.trim().toUpperCase(), phone: phone.trim() };
    if (!/^SM-[A-Z0-9]{4,20}$/.test(credentials.code) || !phoneIsValid(credentials.phone)) {
      setError('Nhập đúng mã đặt bàn dạng SM-… và số điện thoại đã dùng.');
      return;
    }
    void execute(operation, credentials);
  }

  function onEdit(setValue: (value: string) => void, value: string) {
    setValue(value);
    lastLookup.current = null;
    setResult(null);
    setConfirmCancel(false);
    setError('');
  }

  if (!active) return null;

  return (
    <View style={styles.stack}>
      <Heading title="Tra cứu đặt bàn">Dùng mã xác nhận và số điện thoại từ ứng dụng hoặc Web SANMI.</Heading>
      <Field label="Mã đặt bàn" placeholder="SM-…" autoCapitalize="characters" autoCorrect={false} maxLength={23}
        editable={!busy} value={code} onChangeText={value => onEdit(setCode, value)} testID="lookup-code" />
      <Field label="Số điện thoại" placeholder="090…" keyboardType="phone-pad" autoComplete="tel" maxLength={24}
        editable={!busy} value={phone} onChangeText={value => onEdit(setPhone, value)} testID="lookup-phone" />
      <Button label={busy && !confirmCancel ? 'Đang tra cứu…' : result ? 'Cập nhật trạng thái' : 'Tra cứu'}
        disabled={busy} onPress={() => submit('lookup')} testID="lookup-submit" />
      {!!error && <Notice message={error} />}
      {result && !busy && <ReservationCard key={result.code} reservation={result} />}
      {canCancel && !confirmCancel && <Button label="Hủy đặt bàn" kind="danger" disabled={busy}
        onPress={() => { setConfirmCancel(true); setError(''); }} testID="lookup-cancel" />}
      {canCancel && confirmCancel && (
        <View style={styles.card}>
          <Text style={styles.label}>Xác nhận hủy {result.code}?</Text>
          <Text style={styles.body}>SANMI sẽ giải phóng bàn của lượt đặt này.</Text>
          <Button label={busy ? 'Đang hủy…' : 'Xác nhận hủy'} kind="danger" disabled={busy}
            onPress={() => submit('cancel')} testID="lookup-confirm-cancel" />
          <Button label="Giữ đặt bàn" kind="outline" disabled={busy} onPress={() => { setConfirmCancel(false); setError(''); }} />
        </View>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  dateChoices: { gap: 8, paddingBottom: 5 },
  codeLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8,
    borderBottomWidth: 1, borderBottomColor: palette.line, paddingBottom: 12 },
  detailRow: { gap: 4 },
  detailPair: { flexDirection: 'row', gap: 10, alignItems: 'baseline', justifyContent: 'space-between' },
  detailValue: { flex: 1, textAlign: 'right', color: palette.text, fontSize: 15, lineHeight: 23 },
  successText: { color: palette.green, fontWeight: '700', fontSize: 15 },
  code: { color: palette.bronze, fontWeight: '700', fontSize: 21, letterSpacing: 0.4 },
});
