import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMenuCatalog } from '../src/menu.mjs';

const customerRoot = fileURLToPath(new URL('../../../apps/customer-web/public/home/', import.meta.url));

test('FR-RES-001: customer catalog uses all Web categories, dishes and existing assets', () => {
  const catalog = createMenuCatalog(customerRoot);
  assert.deepEqual(catalog.categories.map(({id, items}) => [id, items.length]), [
    ['han', 12], ['trung', 12], ['nhat', 12], ['do-uong', 8],
  ]);
  const items = catalog.categories.flatMap(category => category.items);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  const bulgogi = items.find(item => item.id === 'dish-bulgogi');
  assert.equal(bulgogi.name, 'Bulgogi');
  assert.equal(bulgogi.price, 189_000);
  assert.equal(bulgogi.availability, 'available');
  assert.equal(items.find(item => item.id === 'dish-karaage').availability, 'sold-out');
  for (const path of [catalog.heroImage, ...items.map(item => item.image)]) {
    assert(path.startsWith('/home/'));
    assert(existsSync(join(customerRoot, path.slice('/home/'.length))), path);
  }
});
