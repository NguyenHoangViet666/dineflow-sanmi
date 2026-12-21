import { Platform } from 'react-native';

export const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000');

export interface Auth {
  token: string;
  expiresAt: string;
  employee: {
    id: string;
    name: string;
    role: 'receptionist' | 'waiter' | 'cashier' | 'manager' | 'kitchen';
  };
}

export interface Session {
  id: number;
  tableCode: string;
  guests: number;
  reservationCode: string | null;
  status: 'open' | 'billing' | 'cleaning';
  version: number;
  waiter: { id: string; name: string } | null;
  openedAt: string;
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

export interface Service extends Session {
  batches: Batch[];
  bill: null | { id: number; totalVnd: number; status: 'pending' | 'paid'; version: number };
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

export interface Menu {
  items: Product[];
  stations: { code: string; name: string; accepting: boolean; version: number }[];
}

export interface Portion {
  id: string;
  product: Pick<Product, 'id' | 'name' | 'price' | 'stationCode' | 'version'>;
  note: string;
}

export interface Draft {
  portions: Portion[];
  pending?: { key: string; version: number; mayRetry: boolean };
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

interface RequestOptions {
  token?: string;
  method?: 'GET' | 'POST';
  body?: object;
  key?: string;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 12_000);
  const headers: Record<string, string> = {};
  if (options.key) headers['Idempotency-Key'] = options.key;
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body) headers['Content-Type'] = 'application/json';

  try {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method: options.method ?? 'GET',
      body: options.body && JSON.stringify(options.body),
      signal: controller.signal,
      headers,
    });
    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null) {
      throw new OperationError(
        response.status,
        data?.error?.message ?? 'Máy chủ chưa trả về dữ liệu hợp lệ. Vui lòng thử lại.', data?.error?.code,
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof OperationError || options.signal?.aborted) throw error;
    throw new OperationError(0, 'Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.');
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}
