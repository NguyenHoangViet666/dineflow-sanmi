import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { defaultTables, openDatabase } from '../src/database.mjs';
import { loadLocalEnv } from '../src/local-env.mjs';

const datasets = [
  ['dining_tables', 'code capacity active'],
  ['reservations', 'code name phone date time guests table_code status starts_at_ms occupied_until_ms service_minutes cleanup_minutes late_minutes created_at_ms canceled_at_ms request_key request_hash', 'late_decision'],
  ['employees', 'id username name role active password_hash password_salt failed_attempts locked_until_ms must_change_password', '', true],
  ['employee_tokens', 'token_hash employee_id expires_at_ms', '', true],
  ['dining_sessions', 'id table_code starts_at_ms occupied_until_ms released_at_ms', 'reservation_code opened_by waiter_id guests request_key request_hash'],
  ['staff_actions', 'id actor_id action reservation_code session_id details_json occurred_at_ms', '', true],
];

function columns(value) {
  return value ? value.split(' ') : [];
}

function quoted(name) {
  return '`' + name + '`';
}

function verifySource(source) {
  const quickCheck = source.prepare('PRAGMA quick_check').all();
  if (quickCheck.length !== 1 || quickCheck[0].quick_check !== 'ok' ||
      source.prepare('PRAGMA foreign_key_check').all().length) {
    throw new Error('Tệp SQLite có lỗi toàn vẹn dữ liệu.');
  }
  const checkTable = source.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = ?");
  if (!checkTable.get('schema_migrations')) throw new Error('Tệp SQLite không thuộc DineFlow.');
  const applied = source.prepare('SELECT name FROM schema_migrations WHERE name = ?');
  if (!applied.get('001-reservations')) throw new Error('Tệp SQLite thiếu migration đặt bàn của DineFlow.');
  const hasOperations = Boolean(applied.get('002-operations'));
  return { checkTable, hasOperations };
}

async function verifyDestination(db) {
  for (const [table] of datasets.slice(1)) {
    if (await db.get('SELECT 1 FROM ' + quoted(table) + ' LIMIT 1')) {
      throw new Error('CSDL MySQL đã có dữ liệu vận hành. Chọn một schema mới để nhập.');
    }
  }
  const existingTables = await db.all('SELECT code, capacity, active FROM dining_tables ORDER BY code');
  if (existingTables.length && (existingTables.length !== defaultTables.length || existingTables.some((row, index) => {
    const seed = defaultTables[index];
    return row.code !== seed.code || row.capacity !== seed.capacity || row.active !== 1;
  }))) {
    throw new Error('CSDL MySQL đã có cấu hình bàn riêng. Chọn một schema mới để nhập.');
  }
}

async function copyTable(source, db, spec, sourceSchema) {
  const [table, required, optional, absentAllowed] = spec;
  if (!sourceSchema.checkTable.get(table)) {
    if (absentAllowed && !sourceSchema.hasOperations) return 0;
    throw new Error('Tệp SQLite thiếu bảng DineFlow: ' + table);
  }
  const requiredColumns = columns(required);
  const destinationColumns = [...requiredColumns, ...columns(optional)];
  const sourceColumns = new Set(source.prepare('PRAGMA table_info(' + quoted(table) + ')').all().map(row => row.name));
  const expected = sourceSchema.hasOperations ? destinationColumns : requiredColumns;
  if (expected.some(column => !sourceColumns.has(column))) {
    throw new Error('Tệp SQLite thiếu cột bắt buộc: ' + table);
  }
  const selection = destinationColumns.map(column => sourceColumns.has(column)
    ? quoted(column) : 'NULL AS ' + quoted(column));
  const rows = source.prepare('SELECT ' + selection.join(', ') + ' FROM ' + quoted(table)).iterate();
  const values = '(' + destinationColumns.map(() => '?').join(', ') + ')';
  const insert = 'INSERT INTO ' + quoted(table) + ' (' + destinationColumns.map(quoted).join(', ') + ') VALUES ';
  let imported = 0;
  let batch = [];

  async function flush() {
    const sql = insert + batch.map(() => values).join(', ');
    await db.run(sql, batch.flat());
    imported += batch.length;
    batch = [];
  }

  for (const row of rows) {
    batch.push(destinationColumns.map(column => row[column]));
    if (batch.length === 200) await flush();
  }
  if (batch.length) await flush();
  return imported;
}

export async function importSqlite(sourcePath, database) {
  const source = new DatabaseSync(sourcePath, { readOnly: true });
  try {
    source.exec('BEGIN');
    const sourceSchema = verifySource(source);
    return await database.transaction(async db => {
      await verifyDestination(db);
      await db.run('DELETE FROM dining_tables');
      const imported = {};
      for (const spec of datasets) {
        imported[spec[0]] = await copyTable(source, db, spec, sourceSchema);
      }
      return imported;
    }, { lockSchedule: true });
  } finally {
    source.close();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    loadLocalEnv();
    if (!process.argv[2]) throw new Error('Cách dùng: npm run db:import-sqlite -- đường-dẫn-tệp.sqlite');
    const database = await openDatabase(process.env.SANMI_MYSQL_URL);
    try {
      const imported = await importSqlite(resolve(process.argv[2]), database);
      console.log('Nhập dữ liệu DineFlow sang MySQL thành công.');
      console.table(imported);
    } finally {
      await database.close();
    }
  } catch (error) {
    // MySQL error messages can contain row values, so show only the database error code.
    console.error('Nhập dữ liệu thất bại:', error.code ?? error.message);
    process.exitCode = 1;
  }
}
