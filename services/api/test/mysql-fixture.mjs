import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';
import { mysqlOptions, openDatabase } from '../src/database.mjs';

export async function createTestDatabase(t, { tables } = {}) {
  const testUrl = process.env.SANMI_MYSQL_TEST_URL;
  if (!testUrl) throw new Error('Thiếu SANMI_MYSQL_TEST_URL cho kiểm thử MySQL.');
  const { database: prefix, ...options } = mysqlOptions(testUrl);
  if (!/^sanmi_test[a-z0-9_]{0,27}$/.test(prefix)) {
    throw new Error('Tiền tố schema kiểm thử phải bắt đầu bằng sanmi_test.');
  }
  const schema = prefix + '_' + randomBytes(8).toString('hex');
  const url = new URL(testUrl);
  url.pathname = '/' + schema;
  const admin = await mysql.createConnection(options);
  const pools = new Set();
  let created = false;
  let database;

  t.after(async () => {
    try {
      await Promise.allSettled([...pools].map(pool => pool.close()));
      if (created) await admin.query('DROP DATABASE `' + schema + '`');
    } finally {
      await admin.end();
    }
  });

  await admin.query('CREATE DATABASE `' + schema + '` CHARACTER SET utf8mb4');
  created = true;

  async function connect() {
    const pool = await openDatabase(url.toString(), tables);
    pools.add(pool);
    return pool;
  }

  database = await connect();
  return {
    database, url: url.toString(), connectionUrl: url.toString(),
    connect,
    async reopen() {
      await database.close();
      pools.delete(database);
      database = await connect();
      return database;
    },
  };
}
