import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Draft, Item, Service } from './operations';
import { request } from './operations';
import { Action, color, getMessage, getStatus, hasAllergy, Message, money, ui } from './ui';
import type { Actions } from './Workstation';

export const statuses = {
  open: { label: 'Đang phục vụ', color: color.jade },
  billing: { label: 'Chờ tính tiền', color: color.gold },
  cleaning: { label: 'Chờ dọn', color: color.rose },
};
const states = {
  pending: 'Chờ chế biến', preparing: 'Đang chế biến', ready: 'Sẵn sàng phục vụ',
  issue: 'Cần xử lý', served: 'Đã phục vụ', canceled: 'Đã hủy',
};
const time = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh',
});

interface Command {
  path: string;
  version: number;
  title: string;
  description: string;
  action: string;
  success: string;
  reason?: boolean;
}

type Props = Actions & { session: Service; draft: Draft; start: () => void; offline: boolean };

export function SessionDetails({ session, draft, start, offline, busy, setBusy, token, completed, refresh, onExpired }: Props) {
  const [command, setCommand] = useState<Command>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const { id, status, guests, tableCode, batches, bill, version } = session;
  const items = batches.flatMap(batch => batch.items);
  const active = items.filter(item => !['served', 'canceled'].includes(item.state));
  const ready = active.filter(item => item.state === 'ready' && !item.cancellation);
  const total = items.reduce((sum, item) => sum + (item.state === 'canceled' ? 0 : item.priceVnd), 0);
  const locked = busy || offline;
  const hasDraft = draft.portions.length > 0;

  async function confirm() {
    if (locked || !command || (command.reason && !reason.trim())) return;
    setBusy(true);
    setError('');
    try {
      await request('/waiter/sessions/' + id + '/' + command.path, {
        token, method: 'POST', body: { expectedVersion: command.version, reason: command.reason ? reason.trim() : undefined },
      });
      setCommand(undefined);
      completed(command.success, command.path === 'confirm-cleaned');
    } catch (err) {
      if (getStatus(err) === 401) return onExpired();
      setError(getMessage(err) + ' Kiểm tra lại trạng thái trước khi tiếp tục.');
      refresh();
    } finally {
      setBusy(false);
    }
  }

  function prompt(next?: Command) {
    if (busy) return;
    setReason('');
    setError('');
    setCommand(next);
  }

  function cancel(item: Item) {
    const direct = item.state === 'pending';
    prompt({
      title: `${item.name} · Suất #${item.id}`, version: item.version, path: `items/${item.id}/cancellation-requests`,
      description: direct ? 'Bếp chưa chế biến. Suất này sẽ được hủy ngay khi xác nhận.' :
        'Quản lý cần duyệt trước khi hủy suất này.',
      action: direct ? 'Xác nhận hủy' : 'Gửi yêu cầu hủy', reason: true,
      success: direct ? `Đã hủy suất #${item.id}.` : `Đã gửi yêu cầu hủy suất #${item.id} cho quản lý.`,
    });
  }

  return (
    <ScrollView contentContainerStyle={[ui.stack, { paddingBottom: 12 }]}>
      <View style={ui.panel}>
        <View style={ui.between}>
          <View style={{ gap: 4 }}>
            <Text style={ui.kicker}>CHI TIẾT PHIÊN #{id}</Text>
            <View style={ui.row}>
              <Text accessibilityRole="header" style={ui.title}>Bàn {tableCode}</Text>
              <Text style={{ color: statuses[status].color }}>{statuses[status].label}</Text>
            </View>
            <Text style={ui.muted}>{guests} khách · Mở lúc {time.format(new Date(session.openedAt))} · {session.reservationCode ?? 'Khách vãng lai'}</Text>
          </View>
          <View>
            <Text style={ui.muted}>{bill ? 'Hóa đơn #' + bill.id : 'Tạm tính'}</Text>
            <Text style={[ui.heading, { color: color.gold }]}>{money(bill?.totalVnd ?? total)}</Text>
          </View>
        </View>
        {status === 'billing' && (
          <Text style={ui.muted}>
            {active.length ? `Còn ${active.length} suất cần xử lý trước khi lập hóa đơn.` :
              'Đang chờ thu ngân kết thúc phiên.'} Phiên đã khóa gọi món.
          </Text>
        )}
        {status === 'cleaning' && <Text style={ui.muted}>Phiên đã đóng. Dọn bàn xong mới xác nhận để lễ tân đón khách tiếp theo.</Text>}
        <View style={[ui.row, ui.rule]}>
          {(status === 'open' || hasDraft) && (
            <Action primary disabled={busy} onPress={start}
              label={draft.pending ? 'Kiểm tra đợt vừa gửi' : hasDraft ? `Tiếp tục nháp · ${draft.portions.length} suất` : '+ Thêm đợt gọi'} />
          )}
          {status === 'open' && (
            <Action disabled={locked || hasDraft} label="Yêu cầu tính tiền" onPress={() => prompt({
              title: `Tính tiền bàn ${tableCode}?`, path: 'billing-request', version,
              description: 'Thu ngân sẽ nhận yêu cầu. Bàn tạm khóa gọi món mới. Các suất đã gửi vẫn cần được xử lý.',
              action: 'Gửi yêu cầu', success: `Đã yêu cầu tính tiền bàn ${tableCode}.`,
            })} />
          )}
          {status === 'cleaning' && (
            <Action disabled={locked || !!draft.pending} primary label="Đã dọn bàn" onPress={() => prompt({
              title: `Đã dọn xong bàn ${tableCode}?`, path: 'confirm-cleaned', version,
              description: 'Xác nhận khi bàn đã sẵn sàng đón khách mới.',
              action: 'Xác nhận đã dọn', success: `Bàn ${tableCode} đã sẵn sàng.`,
            })} />
          )}
        </View>
        {hasDraft && status === 'open' && <Text style={ui.muted}>Xử lý đợt gọi còn lại trước khi yêu cầu tính tiền.</Text>}
      </View>
      {!!ready.length && <Message positive>{`${ready.length} suất sẵn sàng phục vụ tại bàn ${tableCode}.`}</Message>}
      {!batches.length && <Text style={ui.muted}>Chưa có đợt gọi nào được gửi đến bếp.</Text>}
      {batches.slice().reverse().map(batch => (
        <View key={batch.id} style={ui.panel}>
          <View style={ui.between}>
            <Text style={ui.heading}>Đợt gọi #{batch.id}</Text>
            <Text style={ui.muted}>{time.format(new Date(batch.createdAt))} · {batch.items.length} suất</Text>
          </View>
          {batch.items.map(item => {
            const { state, cancellation } = item;
            const tone = cancellation || state === 'issue' ? color.rose :
              state === 'ready' ? color.jade : state === 'preparing' ? color.gold : color.muted;
            return (
              <View key={item.id} style={[ui.between, ui.rule]}>
                <View style={styles.dish}>
                  <Text style={ui.label}>#{item.id}  {item.name}</Text>
                  <Text style={ui.muted}>{money(item.priceVnd)} · Phiếu #{item.ticketId} · {item.stationCode}</Text>
                  {!!item.note && <Text style={{ color: hasAllergy(item.note) ? color.rose : color.gold }}>{item.note}</Text>}
                  {!!item.issueReason && <Text style={{ color: color.rose }}>Bếp báo · {item.issueReason}</Text>}
                  {cancellation && <Text style={{ color: color.rose }}>Chờ duyệt hủy · {cancellation.reason}</Text>}
                </View>
                <Text style={[ui.label, { color: tone }]}>{states[state]}</Text>
                {status !== 'cleaning' && !cancellation && state !== 'served' && state !== 'canceled' && (
                  <View style={ui.row}>
                    {state === 'ready' && <Action primary compact label="Đã phục vụ"
                      accessibilityLabel={`Đã phục vụ suất ${item.id}`} disabled={locked} onPress={() => prompt({
                        title: `${item.name} · Suất #${item.id}`, version: item.version, path: `items/${item.id}/serve`,
                        description: `Đã mang đúng suất này tới bàn ${tableCode}?` + (item.note ? ' Ghi chú · ' + item.note : ''),
                        action: 'Xác nhận phục vụ', success: `Đã phục vụ suất #${item.id}.`,
                      })} />}
                    <Action compact label={state === 'pending' ? 'Hủy suất' : 'Yêu cầu hủy'}
                      accessibilityLabel={`Hủy suất ${item.id}`} disabled={locked} onPress={() => cancel(item)} />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ))}
      {command && (
        <Modal transparent onRequestClose={() => prompt()}>
          <View style={styles.overlay}>
            <ScrollView style={styles.popup} contentContainerStyle={ui.panel} keyboardShouldPersistTaps="handled">
              <Text style={ui.kicker}>BÀN {tableCode} · PHIÊN #{id}</Text>
              <Text style={ui.heading}>{command.title}</Text>
              <Text style={ui.muted}>{command.description}</Text>
              {command.reason && (
                <TextInput value={reason} onChangeText={setReason} editable={!busy} style={ui.input} maxLength={240}
                  accessibilityLabel="Lý do hủy" placeholder="Nhập lý do hủy" placeholderTextColor={color.muted} />
              )}
              {!!error && <Message>{error}</Message>}
              {offline && <Message>Chưa cập nhật được phiên. Quay lại để làm mới.</Message>}
              <View style={ui.row}>
                <Action label="Quay lại" disabled={busy} onPress={() => prompt()} />
                <Action label={busy ? 'Đang gửi…' : command.action} primary onPress={confirm}
                  disabled={locked || !!error || (command.reason && !reason.trim())} />
              </View>
            </ScrollView>
          </View>
        </Modal>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dish: { flexGrow: 1, flexShrink: 1, flexBasis: 190, gap: 4 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: '#090604ba' },
  popup: { flexGrow: 0, width: '100%', maxWidth: 480 },
});
