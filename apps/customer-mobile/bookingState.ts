import type { Booking, ReservationConfig } from './api';
import type { StoragePort } from '../shared/session';

export const blank: Booking = { name: '', phone: '', date: '', time: '', guests: 2 };
export type PendingForm = { form: Booking; requestKey?: string };
export type Errors = Partial<Record<keyof Booking, string>>;
const lifetime = 24 * 60 * 60 * 1000;
export const dirty = (f: Booking) => Boolean(f.name || f.phone || f.time || f.date || f.guests !== 2);
export const future = (date: string, slot: string, now: number) => Date.parse(date + 'T' + slot + ':00+07:00') > now;

export function phoneIsValid(value: string) {
  const phone = value.trim();
  return phone.length <= 24 && /^\+?[\d\s().-]+$/u.test(phone) && /^\d{9,15}$/.test(phone.replace(/\D/g, ''));
}

export function validate(form: Booking, config: ReservationConfig | undefined, now: number): Errors {
  const errors: Errors = {};
  const name = form.name.trim().replace(/\s+/gu, ' ').normalize('NFC');
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/u.test(name)) errors.name = 'Nhập tên người đặt bàn.';
  if (!phoneIsValid(form.phone)) errors.phone = 'Nhập số điện thoại hợp lệ.';
  if (!config || form.date < config.minDate || form.date > config.maxDate ||
      !/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !Number.isFinite(Date.parse(form.date)) ||
      new Date(form.date).toISOString().slice(0,10) !== form.date) errors.date = 'Chọn ngày còn trong lịch đặt bàn.';
  if (!config?.timeSlots.includes(form.time) || !future(form.date, form.time, now)) errors.time = 'Chọn giờ đến còn trong lịch đặt bàn.';
  if (!config || !Number.isInteger(form.guests) || form.guests < 1 || form.guests > config.maxGuests) {
    errors.guests = 'Chọn lại số khách theo sức chứa của nhà hàng.';
  }
  return errors;
}

// One pending request per customer device/tab. Never restore a local confirmation.
export function bookingStore(storage: StoragePort, key: string) {
  let writes = Promise.resolve();
  function put(value: PendingForm | null) {
    const raw = value ? JSON.stringify({ ...value, savedAt: Date.now() }) : null;
    const task = writes.then(() => raw === null ? storage.remove(key) : storage.set(key, raw));
    writes = task.catch(() => {});
    return task;
  }
  async function get(): Promise<PendingForm | null> {
    await writes;
    const raw = await storage.get(key);
    if (!raw) return null;
    try {
      const { savedAt, form, requestKey } = JSON.parse(raw);
      if (Number.isFinite(savedAt) && (requestKey || Date.now() - savedAt < lifetime) &&
          typeof form?.name === 'string' && form.name.length <= 80 &&
          typeof form.phone === 'string' && form.phone.length <= 24 &&
          typeof form.date === 'string' && form.date.length <= 10 &&
          typeof form.time === 'string' && form.time.length <= 5 &&
          Number.isSafeInteger(form.guests) && form.guests > 0 &&
          (requestKey === undefined || (typeof requestKey === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(requestKey)))) {
        return { form, requestKey };
      }
    } catch { /* Discard invalid local data, never submit it. */ }
    await put(null);
    return null;
  }
  return { get, put };
}
