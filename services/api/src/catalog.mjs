import { serviceError } from './service-error.mjs';

export const invalid = message => serviceError(400, 'INVALID_INPUT', message);
export const missing = () => serviceError(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu trong phạm vi được giao.');
export const conflict = message => serviceError(409, 'CONFLICT', message);
export const forbidden = () => serviceError(403, 'FORBIDDEN', 'Bạn không được phân công vào trạm này.');

export function version(current, expected) {
  if (current !== expected) throw conflict('Dữ liệu đã thay đổi. Hãy tải lại trước khi tiếp tục.');
}
export function reasonFor(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 240) {
    throw invalid('Nhập lý do từ 1 đến 240 ký tự.');
  }
  return value.trim();
}

function defaultStation(category, id) {
  if (category === 'do-uong') return 'BAR';
  if (/^dish-(ramen|udon-|soba-|mi-|canh-|kimchi-jjigae)/.test(id)) return 'NOODLE';
  return 'HOT';
}

export async function stations(tx, employeeId = null) {
  const rows = await tx.all(`SELECT code,name,accepting,version FROM kitchen_stations
    WHERE ? IS NULL OR code IN (SELECT station_code FROM station_assignments WHERE employee_id=?)
    ORDER BY FIELD(code,'HOT','NOODLE','BAR'),code`, [employeeId, employeeId]);
  return rows.map(row => ({ ...row, accepting: Boolean(row.accepting) }));
}

// HTML supplies the original menu and assets. Subsequent selling decisions live in MySQL.
export async function createCatalog(db, menu) {
  const descriptions = new Map();
  await db.transaction(async tx => {
    for (const category of menu.categories) {
      for (const item of category.items) {
        descriptions.set(item.id, { ...item, categoryId: category.id, categoryName: category.name });
        await tx.run(`INSERT INTO menu_items (id,name,price,availability,station_code)
          VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,
        [item.id, item.name, item.price, item.availability, defaultStation(category.id, item.id)]);
      }
    }
  }, { lockSchedule: true });

  async function products(tx) {
    const rows = await tx.all('SELECT id,name,price,availability,version,station_code AS stationCode FROM menu_items');
    const byId = new Map(rows.map(row => [row.id, row]));
    return [...descriptions.values()].filter(d => byId.has(d.id)).map(d => ({ ...d, ...byId.get(d.id) }));
  }

  return {
    async publicMenu() {
      const items = new Map((await products(db)).map(({ id, name, price, availability }) =>
        [id, { name, price, availability }]));
      return {
        heroImage: menu.heroImage,
        categories: menu.categories.map(category => ({
          ...category, items: category.items.filter(i => items.has(i.id)).map(i => ({ ...i, ...items.get(i.id) })),
        })),
      };
    },
    async menu(tx) {
      return { items: await products(tx), stations: await stations(tx) };
    },
    async editStation(tx, code, data) {
      const row = await tx.get('SELECT * FROM kitchen_stations WHERE code=? FOR UPDATE', [code]);
      if (!row) throw missing();
      version(row.version, data.expectedVersion);
      if (typeof data.accepting !== 'boolean') throw invalid('Chọn trạng thái nhận món.');
      reasonFor(data.reason);
      await tx.run('UPDATE kitchen_stations SET accepting=?, version=version+1 WHERE code=?', [data.accepting, code]);
      return { station: (await stations(tx)).find(s => s.code === code) };
    },
    async editProduct(tx, id, data) {
      const row = await tx.get('SELECT * FROM menu_items WHERE id=? FOR UPDATE', [id]);
      if (!row || !descriptions.has(id)) throw missing();
      version(row.version, data.expectedVersion);
      const { price, availability, stationCode } = data;
      if (!Number.isInteger(price) || price <= 0 || price > 999999999 ||
        !['available','sold-out'].includes(availability) || typeof stationCode !== 'string') {
        throw invalid('Kiểm tra giá, tình trạng món và trạm chế biến.');
      }
      const station = await tx.get('SELECT accepting FROM kitchen_stations WHERE code=? FOR SHARE', [stationCode]);
      if (!station || (!station.accepting && availability === 'available')) throw conflict('Trạm chưa nhận món.');
      await tx.run('UPDATE menu_items SET price=?,availability=?,station_code=?,version=version+1 WHERE id=?',
        [price, availability, stationCode, id]);
      return { item: (await products(tx)).find(i => i.id === id) };
    },
  };
}
