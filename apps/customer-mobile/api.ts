import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';

const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
export const baseUrl = configuredUrl || (Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000');
const reservationsPath = '/api/v1/reservations';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export type ServiceHours = { opens: string; closes: string };
export type ReservationConfig = {
  timeZone: string;
  minDate: string;
  maxDate: string;
  timeSlots: string[];
  serviceHours?: ServiceHours[];
  maxGuests: number;
  lateMinutes: number;
};
export type Booking = { name: string; phone: string; date: string; time: string; guests: number };
export type Credentials = { code: string; phone: string };
const reservationStates = ['confirmed', 'canceled', 'checked-in', 'needs-attention', 'no-show'] as const;
export type Reservation = Booking & { code: string; status: typeof reservationStates[number]; lateMinutes: number };
export type MenuItem = {
  id: string; name: string; description: string; price: number; image: string; keywords: string;
  availability: 'available' | 'sold-out';
};
export type Menu = { heroImage: string; categories: { id: string; name: string; items: MenuItem[] }[] };

export class ApiError extends Error {
  constructor(message: string, public readonly status = 0) {
    super(message);
  }
}

async function request<T>(path: string, payload?: Booking | Credentials, requestKey?: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (payload) headers['Content-Type'] = 'application/json';
  if (requestKey) headers['Idempotency-Key'] = requestKey;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(baseUrl + path, {
      method: payload ? 'POST' : 'GET',
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const message = data?.error?.message;
      throw new ApiError(typeof message === 'string' ? message : 'Máy chủ chưa xử lý được yêu cầu.', response.status);
    }
    if (!data) throw new ApiError('Phản hồi của máy chủ chưa đầy đủ.');
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('Không kết nối được với SANMI. Kiểm tra mạng rồi thử lại.');
  } finally {
    clearTimeout(timeout);
  }
}

async function loadConfig() {
  const config = await request<ReservationConfig>(reservationsPath + '/config');
  if (!datePattern.test(config.minDate) || !datePattern.test(config.maxDate)
    || config.minDate > config.maxDate || !Array.isArray(config.timeSlots) || !config.timeSlots.length
    || !config.timeSlots.every(time => timePattern.test(time))
    || !Number.isSafeInteger(config.maxGuests) || config.maxGuests < 1) {
    throw new ApiError('Lịch đặt bàn của SANMI chưa tải đầy đủ.');
  }
  return config;
}

async function loadMenu() {
  const menu = await request<Menu>('/api/v1/menu');
  if (!Array.isArray(menu.categories) || !menu.categories.length || typeof menu.heroImage !== 'string'
    || !menu.categories.every(category => category.id && category.name && Array.isArray(category.items))) {
    throw new ApiError('Thực đơn chưa tải đầy đủ.');
  }
  return menu;
}

async function changeReservation(path: string, data: Booking | Credentials, key?: string) {
  const { reservation } = await request<{ reservation: Reservation }>(reservationsPath + path, data, key);
  if (typeof reservation?.code !== 'string' || !reservationStates.includes(reservation.status)
    || !datePattern.test(reservation.date) || !timePattern.test(reservation.time)
    || typeof reservation.name !== 'string' || typeof reservation.phone !== 'string'
    || !Number.isSafeInteger(reservation.guests) || reservation.guests < 1
    || !Number.isSafeInteger(reservation.lateMinutes) || reservation.lateMinutes < 0) {
    throw new ApiError('Thông tin đặt bàn trong phản hồi chưa đầy đủ.');
  }
  return reservation;
}

export const reservationApi = {
  loadConfig,
  newRequestKey: randomUUID,
  create: (data: Booking, key: string) => changeReservation('', data, key),
  lookup: (data: Credentials) => changeReservation('/lookup', data),
  cancel: (data: Credentials) => changeReservation('/cancel', data),
};

export const menuApi = { load: loadMenu, assetUrl: (path: string) => baseUrl + path };
