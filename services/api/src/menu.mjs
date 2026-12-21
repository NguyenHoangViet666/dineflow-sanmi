import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'parse5';

function attribute(node, name) {
  return node.attrs?.find(value => value.name === name)?.value;
}

function hasClass(node, className) {
  return attribute(node, 'class')?.split(/\s+/u).includes(className);
}

function findAll(node, predicate) {
  const matches = [];
  for (const child of node.childNodes ?? []) {
    if (predicate(child)) matches.push(child);
    matches.push(...findAll(child, predicate));
  }
  return matches;
}

function copy(node) {
  if (!node) return '';
  if (node.nodeName === '#text') return node.value;
  return (node.childNodes ?? []).map(copy).join('');
}

function assetPath(source) {
  if (typeof source !== 'string' || !/^\.\/assets\/[\w/-]+\.webp$/u.test(source)) {
    throw new Error('Catalog references an invalid WebP asset.');
  }
  return '/home/' + source.slice(2);
}

function readItem(article) {
  const id = attribute(article, 'id');
  const name = copy(findAll(article, node => node.tagName === 'h3')[0]).trim();
  const description = copy(findAll(article, node => hasClass(node, 'entry-description'))[0]).trim();
  const priceText = copy(findAll(article, node => hasClass(node, 'entry-price'))[0]);
  const price = Number(priceText.replace(/[^\d]/gu, ''));
  if (!id || !name || !description || !Number.isSafeInteger(price) || price <= 0) {
    throw new Error('Catalog dish has incomplete data: ' + (id ?? '(no id)'));
  }
  const photo = findAll(article, node => hasClass(node, 'entry-photo'))[0];
  return {
    id, name, description, price,
    image: assetPath(photo && attribute(photo, 'src')),
    keywords: attribute(article, 'data-search') ?? '',
    availability: attribute(article, 'data-menu-availability') === 'sold-out' ? 'sold-out' : 'available',
  };
}

// Serve the same public catalog as the static Web page, including its no-script fallback.
export function createMenuCatalog(customerRoot) {
  const html = parse(readFileSync(join(customerRoot, 'thuc-don.html'), 'utf8'));
  const cover = findAll(html, node => hasClass(node, 'catalog-cover-photo'))[0];
  const mobileSource = cover && findAll(cover, node => node.tagName === 'source')[0];
  const heroImage = assetPath(mobileSource && attribute(mobileSource, 'srcset'));
  const categories = findAll(html, node => attribute(node, 'data-menu-category') !== undefined).map(section => {
    const id = attribute(section, 'data-menu-category');
    const name = copy(findAll(section, node => node.tagName === 'h2')[0]).trim();
    const items = findAll(section, node => attribute(node, 'data-menu-item') !== undefined).map(readItem);
    if (!id || !name || !items.length) throw new Error('Catalog category has incomplete data.');
    return { id, name, items };
  });
  if (!categories.length) throw new Error('No menu categories found.');
  return { heroImage, categories };
}
