// The UI supplies its own React bindings. Both clients use the same transitions.
export type EmployeeAuth = {
  token: string;
  expiresAt: string;
  employee: { id: string; name: string; role: 'receptionist' | 'waiter' | 'kitchen' | 'cashier' | 'manager' };
};

export interface StoragePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const tabStorage: StoragePort = {
  async get(key) { return sessionStorage.getItem(key); },
  async set(key, value) { sessionStorage.setItem(key, value); },
  async remove(key) { sessionStorage.removeItem(key); },
};

// SecureStore keys accept only a limited alphabet. Do not mix different API origins.
export function storageKey(client: string, origin: string) {
  const suffix = Array.from(origin, ch => ch.codePointAt(0)!.toString(16)).join('.');
  return 'sanmi.' + client + '.v1.' + suffix;
}

type Api = <T>(path: string, options: {
  method?: 'POST'; body?: Record<string, string>; token?: string;
}) => Promise<T>;
type SessionState = {
  auth: EmployeeAuth | null;
  checking: boolean;
  retry: boolean;
  warning: string;
};
const signedOut: SessionState = { auth: null, checking: false, retry: false, warning: '' };
const expired = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
const disconnected = 'Chưa kiểm tra được phiên đăng nhập. Hãy kết nối mạng rồi thử lại.';

export function passwordError(current: string, next: string, confirmation: string) {
  if (next.trim().length < 12 || next.length > 128) return 'Mật khẩu mới cần từ 12 đến 128 ký tự.';
  if (next === current) return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  if (next !== confirmation) return 'Hai lần nhập mật khẩu mới chưa khớp.';
  return '';
}

export function createAccess(api: Api, store: StoragePort, key: string, client: 'tablet' | 'web') {
  let state: SessionState = { ...signedOut, checking: true };
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let started = false;
  let restoring = false;
  let pendingToken = '';
  let writes = Promise.resolve();

  function publish(next: SessionState) {
    state = next;
    listeners.forEach(fn => fn());
  }

  // Serialize a logout followed immediately by a new login.
  function write(token?: string) {
    const job = writes.then(() => token ? store.set(key, token) : store.remove(key));
    writes = job.catch(() => {});
    return job;
  }

  function revoke(token: string) {
    return api('/auth/logout', { token, method: 'POST' }).catch(() => undefined);
  }

  function clear(warning = '') {
    const id = ++generation;
    clearTimeout(timer);
    const token = state.auth?.token || pendingToken;
    pendingToken = '';
    publish({ ...signedOut, warning });
    if (token) void revoke(token);
    void write().catch(() => {
      if (generation === id) publish({ ...signedOut, warning: 'Chưa xóa được phiên trên thiết bị. Kiểm tra bộ nhớ trước khi bàn giao.' });
    });
  }

  function permitted(role: string) {
    return client === 'tablet' ? role === 'waiter' : ['receptionist','kitchen','cashier','manager'].includes(role);
  }

  function activate(auth: EmployeeAuth, warning = '') {
    const ttl = Date.parse(auth.expiresAt) - Date.now();
    const role = auth.employee?.role;
    const allowed = permitted(role);
    if (!allowed || !auth.employee.id || !auth.employee.name || !Number.isFinite(ttl) || ttl <= 0) {
      pendingToken = auth.token;
      clear(allowed ? expired : client === 'tablet' ? 'Tài khoản này cần vai trò bồi bàn để sử dụng ứng dụng.'
        : role === 'waiter' ? 'Bồi bàn vui lòng đăng nhập bằng ứng dụng trên tablet.' : 'Tài khoản chưa được cấp quyền.');
      return;
    }
    pendingToken = '';
    clearTimeout(timer);
    timer = setTimeout(() => clear(expired), ttl);
    publish({ ...signedOut, auth, warning });
  }

  async function restore() {
    if (restoring || state.auth) return;
    restoring = true;
    const id = ++generation;
    publish({ ...signedOut, checking: true });
    try {
      await writes;
      const token = await store.get(key);
      if (generation !== id) return;
      if (!token) return publish(signedOut);
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return clear(expired);
      pendingToken = token;
      const verified = await api<Omit<EmployeeAuth, 'token'>>('/auth/session', { token });
      if (id === generation) activate({ ...verified, token });
    } catch (error) {
      if (generation !== id) return;
      if (!pendingToken) return publish({ ...signedOut, warning: 'Không đọc được phiên đã lưu. Vui lòng đăng nhập.' });
      if ([401,403].includes((error as {status: number}).status)) return clear(expired);
      publish({ ...signedOut, retry: true, warning: disconnected });
    } finally {
      restoring = false;
    }
  }

  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    snapshot: () => state,
    start() { if (!started) { started = true; void restore(); } },
    restore,
    async login(username: string, password: string) {
      const id = ++generation;
      publish(signedOut);
      const auth = await api<EmployeeAuth>('/auth/login', {
        method: 'POST', body: { username: username.trim(), password },
      });
      if (id !== generation) return void revoke(auth.token);
      if (!permitted(auth.employee?.role)) return activate(auth);
      let warning = '';
      try { await write(auth.token); } catch {
        warning = 'Không thể lưu phiên trên thiết bị. Bạn sẽ cần đăng nhập lại khi mở ứng dụng.';
      }
      if (id === generation) activate(auth, warning);
      else void revoke(auth.token);
    },
    async changePassword(username: string, password: string, newPassword: string) {
      await api('/auth/change-password', { method: 'POST', body: { username: username.trim(), password, newPassword } });
      clear();
    },
    async resume() {
      const saved = state.auth;
      if (!saved) return;
      if (Date.parse(saved.expiresAt) <= Date.now()) return clear(expired);
      try {
        const live = await api<Omit<EmployeeAuth, 'token'>>('/auth/session', { token: saved.token });
        if (state.auth === saved && (live.employee.id !== saved.employee.id || live.employee.role !== saved.employee.role)) {
          clear(expired);
        }
      } catch (error) {
        if (state.auth === saved && [401,403].includes((error as {status: number}).status)) clear(expired);
        // Keep an active workspace for local edits. The API still enforces every operation.
      }
    },
    expire(token: string) { if (token === state.auth?.token) clear(expired); },
    logout() { clear(); },
  };
}
