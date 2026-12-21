import { useCallback, useEffect, useRef, useState } from 'react';
import { OperationError } from './operations';
import type { Item, RequestOptions, Service } from './operations';

export const sessionLabel: Record<Service['status'], string> = {
  open: 'Đang phục vụ', billing: 'Chờ tính tiền', cleaning: 'Chờ dọn',
};
export const itemLabel: Record<Item['state'], string> = {
  pending: 'Chờ chế biến', preparing: 'Đang chế biến', ready: 'Sẵn sàng',
  served: 'Đã phục vụ', issue: 'Cần xử lý', canceled: 'Đã hủy',
};
const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const clock = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh',
});
export const money = (value: number) => currency.format(value);
export const time = (iso: string) => clock.format(new Date(iso));
export const elapsed = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
export const noCharge = (session: Service) => !session.bill && session.status !== 'cleaning' &&
  session.batches.every(batch => batch.items.every(item => item.state === 'canceled'));

export type Access = { token: string; onExpired: () => void };
type Reader<T> = (options: Pick<RequestOptions, 'token' | 'signal'>) => Promise<T>;
type Feedback = { text: string; error?: boolean };

export function useDesk<T>({ token, onExpired }: Access, read: Reader<T>) {
  const [data, setData] = useState<T>();
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<Feedback>();
  const [refreshing, setRefreshing] = useState(true);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const current = useRef<AbortController | null>(null);

  const refresh = useCallback(async (quiet = false) => {
    if (pending.current || (quiet && current.current)) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    if (!quiet) setRefreshing(true);
    try {
      const next = await read({ token, signal });
      if (!signal.aborted) {
        setData(next);
        setLoadError('');
      }
    } catch (err) {
      if (signal.aborted) return;
      if (err instanceof OperationError && err.status === 401) onExpired();
      else setLoadError(err instanceof OperationError ? err.message : 'Chưa tải được dữ liệu.');
    } finally {
      if (!signal.aborted) {
        current.current = null;
        setRefreshing(false);
      }
    }
  }, [read, token, onExpired]);

  useEffect(() => {
    mounted.current = true;
    const kickoff = window.setTimeout(() => void refresh(), 0);
    function update() {
      if (!document.hidden) void refresh(true);
    }
    const timer = window.setInterval(update, 1200);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    return () => {
      mounted.current = false;
      window.clearTimeout(kickoff);
      current.current?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
    };
  }, [refresh]);

  const busy = saving || refreshing || !!loadError;
  // A read started before a write must never overwrite the post-commit view.
  async function save(write: () => Promise<string>) {
    if (busy || pending.current) return false;
    pending.current = true;
    current.current?.abort();
    setSaving(true);
    setNotice(undefined);
    try {
      const text = await write();
      if (!mounted.current) return false;
      setNotice({ text });
      return true;
    } catch (err) {
      if (!mounted.current) return false;
      if (err instanceof OperationError && err.status === 401) onExpired();
      else setNotice({ error: true, text: err instanceof OperationError ? err.message : 'Chưa lưu được thay đổi.' });
      return false;
    } finally {
      pending.current = false;
      if (mounted.current) {
        setSaving(false);
        void refresh();
      }
    }
  }

  return { data, busy, save, refresh, refreshing, saving, loadError, notice, clearNotice: () => setNotice(undefined) };
}
export type Desk = ReturnType<typeof useDesk<unknown>>;
