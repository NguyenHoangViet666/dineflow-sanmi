import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { serviceError } from './service-error.mjs';

const lockAfter = 5;
const lockDuration = 15 * 60_000;
const tokenDuration = 12 * 60 * 60_000;
const dummySalt = Buffer.alloc(16).toString('hex');
const demoEmployees = [
  ['demo-reception', 'receptionist', 'Lễ tân SANMI', 'receptionist'],
  ['demo-waiter', 'waiter', 'Bồi bàn An', 'waiter'],
  ['demo-kitchen', 'kitchen', 'Bếp SANMI', 'kitchen'],
  ['demo-hot', 'kitchen2', 'Bếp nóng', 'kitchen'],
  ['demo-manager', 'manager', 'Quản lý SANMI', 'manager'],
  ['demo-cashier', 'cashier', 'Thu ngân SANMI', 'cashier'],
  ['demo-waiter-2', 'waiter2', 'Bồi bàn Bình', 'waiter'],
];

const scryptAsync = promisify(scrypt);
const passwordHash = (password, salt) => scryptAsync(password, Buffer.from(salt, 'hex'), 64);
const tokenHash = token => createHash('sha256').update(token).digest('hex');

function unauthenticated() {
  return serviceError(401, 'UNAUTHENTICATED', 'Phiên đăng nhập hết hạn hoặc không hợp lệ.');
}

function credentialsRejected() {
  return serviceError(401, 'INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không hợp lệ.');
}

function accountLocked() {
  return serviceError(423, 'ACCOUNT_LOCKED', 'Tài khoản tạm khóa trong 15 phút sau 5 lần đăng nhập sai.');
}

export async function createEmployeeAuth(db, clock, demoPassword) {
  if (demoPassword) {
    if (demoPassword.length < 12 || demoPassword.length > 128) {
      throw new Error('SANMI_DEMO_PASSWORD must contain 12–128 characters');
    }

    await db.transaction(async tx => {
      for (const [id, username, name, role] of demoEmployees) {
        const existing = await tx.get('SELECT 1 FROM employees WHERE id = ?', [id]);
        if (existing) continue;
        const salt = randomBytes(16).toString('hex');
        const hash = await passwordHash(demoPassword, salt);
        await tx.run(
          'INSERT INTO employees (id, username, name, `role`, password_hash, password_salt) VALUES (?, ?, ?, ?, ?, ?)',
          [id, username, name, role, hash.toString('hex'), salt],
        );
        if (role === 'kitchen') {
          await tx.run(`INSERT INTO station_assignments (employee_id, station_code)
            SELECT ?, code FROM kitchen_stations WHERE ? = 'demo-kitchen' OR code = 'HOT'`, [id, id]);
        }
      }
    }, { lockSchedule: true });
  }

  // Password replacement uses the same verification and lockout as login.
  // No temporary credential is allowed to open a business session.
  async function authenticate(payload, changing = false) {
    const username = typeof payload.username === 'string' ? payload.username.trim().toLowerCase() : '';
    const { password, newPassword } = payload;
    if (changing && (typeof newPassword !== 'string' || newPassword.trim().length < 12 || newPassword.length > 128)) {
      throw serviceError(400, 'INVALID_PASSWORD', 'Mật khẩu mới cần từ 12 đến 128 ký tự.');
    }
    if (!/^[a-z0-9_.-]{1,64}$/.test(username) || typeof password !== 'string' || !password || password.length > 128) {
      throw credentialsRejected();
    }

    const result = await db.transaction(async tx => {
      const employee = await tx.get('SELECT * FROM employees WHERE username = ? FOR UPDATE', [username]);
      const now = clock().getTime();
      const candidate = await passwordHash(password, employee?.password_salt ?? dummySalt);
      if (!employee?.active) return { error: credentialsRejected() };
      if (employee.locked_until_ms > now) return { error: accountLocked() };
      if (!timingSafeEqual(candidate, Buffer.from(employee.password_hash, 'hex'))) {
        const previousFailures = employee.locked_until_ms === null ? employee.failed_attempts : 0;
        const failures = previousFailures + 1;
        const lockUntil = failures >= lockAfter ? now + lockDuration : null;
        await tx.run('UPDATE employees SET failed_attempts = ?, locked_until_ms = ? WHERE id = ?', [
          failures, lockUntil, employee.id,
        ]);
        if (lockUntil !== null) await tx.run('DELETE FROM employee_tokens WHERE employee_id = ?', [employee.id]);
        return { error: lockUntil === null ? credentialsRejected() : accountLocked() };
      }

      await tx.run('UPDATE employees SET failed_attempts = 0, locked_until_ms = NULL WHERE id = ?', [employee.id]);
      if (changing) {
        if (newPassword === password) {
          return { error: serviceError(400, 'PASSWORD_REUSED', 'Mật khẩu mới phải khác mật khẩu hiện tại.') };
        }
        const salt = randomBytes(16).toString('hex');
        const hash = await passwordHash(newPassword, salt);
        await tx.run('UPDATE employees SET password_hash=?, password_salt=?, must_change_password=0 WHERE id=?',
          [hash.toString('hex'), salt, employee.id]);
        await tx.run('DELETE FROM employee_tokens WHERE employee_id=?', [employee.id]);
        await tx.run(`INSERT INTO staff_actions (actor_id,action,details_json,occurred_at_ms)
          VALUES (?, 'change-password', ?, ?)`, [employee.id,
          JSON.stringify({ employeeId: employee.id, required: !!employee.must_change_password }), now]);
        return { changed: true };
      }
      if (employee.must_change_password) {
        return { error: serviceError(403, 'PASSWORD_CHANGE_REQUIRED', 'Tài khoản cần đổi mật khẩu trước khi sử dụng.') };
      }
      await tx.run('DELETE FROM employee_tokens WHERE expires_at_ms <= ?', [now]);
      const token = randomBytes(32).toString('base64url');
      const expiresAt = now + tokenDuration;
      await tx.run('INSERT INTO employee_tokens (token_hash, employee_id, expires_at_ms) VALUES (?, ?, ?)', [
        tokenHash(token), employee.id, expiresAt,
      ]);
      const { id, name, role } = employee;
      return { token, expiresAt: new Date(expiresAt).toISOString(), employee: { id, name, role } };
    });

    if (result.error) throw result.error;
    return result;
  }

  async function identify(authorization, requiredRole) {
    const match = typeof authorization === 'string' && /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization);
    if (!match) throw unauthenticated();
    const hash = tokenHash(match[1]);
    const now = clock().getTime();
    const row = await db.get(`
      SELECT e.id, e.name, e.role, t.expires_at_ms
      FROM employee_tokens AS t
      JOIN employees AS e ON e.id = t.employee_id
      WHERE t.token_hash = ? AND t.expires_at_ms > ? AND e.active = 1 AND e.must_change_password = 0
        AND (e.locked_until_ms IS NULL OR e.locked_until_ms <= ?)
    `, [hash, now, now]);
    if (!row) throw unauthenticated();
    const { expires_at_ms, ...employee } = row;
    if (requiredRole && employee.role !== requiredRole) {
      throw serviceError(403, 'FORBIDDEN', 'Tài khoản không có quyền thực hiện thao tác này.');
    }
    return { employee, hash, expiresAt: new Date(expires_at_ms).toISOString() };
  }

  return {
    login: payload => authenticate(payload),
    changePassword: payload => authenticate(payload, true),
    async session(authorization) {
      const { employee, expiresAt } = await identify(authorization);
      return { employee, expiresAt };
    },
    identify,
    async logout(authorization) {
      const { hash } = await identify(authorization);
      const { affectedRows } = await db.run('DELETE FROM employee_tokens WHERE token_hash = ?', [hash]);
      if (!affectedRows) throw unauthenticated();
    },
  };
}
