import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';

export const defaultTables = Object.freeze([
  { code: 'B01', capacity: 2 },
  { code: 'B02', capacity: 2 },
  { code: 'B03', capacity: 4 },
  { code: 'B04', capacity: 4 },
  { code: 'B05', capacity: 6 },
  { code: 'B06', capacity: 8 },
]);

const migrations = ['001-reservations', '002-operations', '003-service'];

export function mysqlOptions(connectionUrl) {
  const publicKeyPath = process.env.SANMI_MYSQL_SERVER_PUBLIC_KEY_FILE;
  let serverPublicKey;
  if (publicKeyPath) {
    try {
      serverPublicKey = readFileSync(publicKeyPath, 'utf8');
    } catch {
      throw new Error('Không đọc được khóa công khai MySQL ở SANMI_MYSQL_SERVER_PUBLIC_KEY_FILE.');
    }
  }
  try {
    const url = new URL(connectionUrl);
    const database = decodeURIComponent(url.pathname.slice(1));
    const user = decodeURIComponent(url.username);
    if (url.protocol !== 'mysql:' || !url.hostname || !user || !/^[a-zA-Z0-9_]{1,64}$/.test(database) || url.search || url.hash) {
      throw new Error();
    }
    return {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port ? Number(url.port) : 3306,
      database,
      user,
      password: decodeURIComponent(url.password),
      ...(serverPublicKey ? { serverPublicKey } : {}),
      charset: 'utf8mb4',
      dateStrings: true,
      jsonStrings: true,
      supportBigNumbers: true,
      namedPlaceholders: true,
      connectTimeout: 5000,
    };
  } catch {
    throw new Error('Cấu hình SANMI_MYSQL_URL theo dạng mysql://user:password@host:3306/database.');
  }
}

function statements(connection) {
  async function run(sql, params = []) {
    const [result] = await connection.execute(sql, params);
    return result;
  }
  return {
    run,
    all: run,
    async get(sql, params) {
      return (await run(sql, params))[0];
    },
  };
}

async function withTransaction(connection, operation) {
  await connection.beginTransaction();
  try {
    const result = await operation();
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      connection.destroy();
    }
    throw error;
  }
}

async function migrate(options, tables) {
  // Only checked-in migration files use the connection that allows multiple statements.
  const connection = await mysql.createConnection({ ...options, multipleStatements: true });
  try {
    const db = statements(connection);
    const lockName = 'sanmi_schema_' + createHash('sha256').update(options.database).digest('hex').slice(0, 48);
    const lock = await db.get('SELECT GET_LOCK(?, 20) AS acquired', [lockName]);
    if (lock.acquired !== 1) throw new Error('Không lấy được khóa cập nhật CSDL MySQL.');

    await connection.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(80) PRIMARY KEY) ENGINE=InnoDB');
    for (const name of migrations) {
      if (await db.get('SELECT name FROM schema_migrations WHERE name = ?', [name])) continue;
      const sql = await readFile(new URL('./migrations/mysql/' + name + '.sql', import.meta.url), 'utf8');
      await connection.query(sql);
      // MySQL DDL commits implicitly. Idempotent DDL can be repeated after an interruption.
      await withTransaction(connection, async () => {
        if (name === migrations[0]) {
          await db.run('INSERT INTO schedule_lock (id) VALUES (1) ON DUPLICATE KEY UPDATE id = id');
          for (const { code, capacity, active = true } of tables) {
            await db.run(
              'INSERT INTO dining_tables (code, capacity, active) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE code = code',
              [code, capacity, Number(active)],
            );
          }
        }
        if (name === '003-service') {
          await db.run(`INSERT INTO kitchen_stations (code,name) VALUES
            ('HOT','Bếp nóng'),('NOODLE','Bếp mì và súp'),('BAR','Quầy đồ uống')`);
        }
        await db.run('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
      });
    }
  } finally {
    // Closing this connection also releases its schema lock.
    await connection.end();
  }
}

export async function openDatabase(connectionUrl, tables = defaultTables) {
  const options = mysqlOptions(connectionUrl);
  await migrate(options, tables);
  const pool = mysql.createPool({ ...options, connectionLimit: 8, queueLimit: 100, waitForConnections: true });

  return {
    ...statements(pool),
    async transaction(operation, { lockSchedule = false, readOnly = false } = {}) {
      const connection = await pool.getConnection();
      try {
        const isolation = readOnly ? 'REPEATABLE READ, READ ONLY' : 'READ COMMITTED';
        await connection.query('SET TRANSACTION ISOLATION LEVEL ' + isolation);
        return await withTransaction(connection, async () => {
          const db = statements(connection);
          if (lockSchedule) {
            const lock = await db.get('SELECT id FROM schedule_lock WHERE id = 1 FOR UPDATE');
            if (!lock) throw new Error('Thiếu hàng khóa phân bổ bàn.');
          }
          return await operation(db);
        });
      } finally {
        connection.release();
      }
    },
    close: () => pool.end(),
  };
}
