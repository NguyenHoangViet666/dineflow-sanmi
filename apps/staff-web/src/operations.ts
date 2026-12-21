export const baseUrl = (import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:5000').replace(/\/+$/, '');

export interface Waiter {
  id: string;
  name: string;
}

export function searchText(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').trim();
}

export interface Auth {
  token: string;
  expiresAt: string;
  employee: Waiter & { role: 'receptionist' | 'waiter' | 'cashier' | 'kitchen' | 'manager' };
}

export interface Reservation {
  code: string;
  name: string;
  date: string;
  time: string;
  guests: number;
  status: 'confirmed' | 'canceled' | 'checked-in' | 'needs-attention' | 'no-show';
  tableCode: string;
  lateDecision?: 'hold' | null;
}

export interface Table {
  code: string;
  capacity: number;
  status: 'available' | 'reserved' | 'occupied' | 'cleaning';
}

export interface Session {
  id: number;
  tableCode: string;
  guests: number;
  reservationCode: string | null;
  status: 'open' | 'billing' | 'cleaning';
  version: number;
  waiter: Waiter | null;
  openedAt: string;
}

export interface Overview {
  date: string;
  reservations: Reservation[];
  tables: Table[];
  waiters: Waiter[];
  sessions: Session[];
}

export interface Station {
  code: string;
  name: string;
  accepting: boolean;
  version: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  image: string;
  description: string;
  categoryId: string;
  categoryName: string;
  availability: 'available' | 'sold-out';
  stationCode: string;
  version: number;
}

export interface Item {
  id: number;
  menuItemId: string;
  name: string;
  priceVnd: number;
  note: string;
  stationCode: string;
  ticketId: number;
  state: 'pending' | 'preparing' | 'ready' | 'served' | 'issue' | 'canceled';
  version: number;
  issueReason: string | null;
  cancellation: null | { id: number; reason: string; requestedBy: string };
}

export interface Batch {
  id: number;
  createdAt: string;
  items: Item[];
}

export interface Ticket extends Batch {
  sessionId: number;
  tableCode: string;
  batchId: number;
}

export interface Bill {
  id: number;
  totalVnd: number;
  status: 'pending' | 'paid';
  version: number;
}

export interface Service extends Session {
  batches: Batch[];
  bill: Bill | null;
}

export class OperationError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface RequestOptions {
  token?: string;
  method?: 'GET' | 'POST' | 'PATCH';
  body?: Record<string, string | number | boolean>;
  key?: string;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers();
  if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
  if (options.body) headers.set('Content-Type', 'application/json');
  if (options.key) headers.set('Idempotency-Key', options.key);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1${path}`, {
      method: options.method ?? 'GET',
      body: options.body && JSON.stringify(options.body),
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
      headers,
      cache: 'no-store',
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new OperationError(0, 'Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new OperationError(
      response.status,
      data?.error?.message ?? 'Máy chủ chưa trả về dữ liệu hợp lệ. Vui lòng thử lại.', data?.error?.code,
    );
  }
  return data as T;
}

export function createRequestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), part =>
    part.toString(16).padStart(2, '0'),
  ).join('');
}
