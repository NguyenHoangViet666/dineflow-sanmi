import type { Draft, Portion, Session } from './operations';
import type { StoragePort } from '../shared/session';

type Entry = { openedAt: string; tableCode: string; updated: number; draft: Draft };
export type Entries = Record<number, Entry>;
type Row = Entry & { id: number };
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const validKey = (s: string) => typeof s === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(s);

function compact({ id, product, note }: Portion): Portion {
  const { id: dish, name, price, stationCode, version } = product;
  return { id, note, product: { id: dish, name, price, stationCode, version } };
}

function validPortion({ id, product, note }: Portion) {
  return validKey(id) && typeof note === 'string' && note.length <= 240 &&
    validKey(product.id) && typeof product.name === 'string' && !!product.name && product.name.length <= 200 &&
    positive(product.price) && positive(product.version) && validKey(product.stationCode);
}

export function matching(entry: Entry | undefined, session: Session) {
  return entry?.openedAt === session.openedAt && entry.tableCode === session.tableCode;
}

export function reconcile(entries: Entries, sessions: Session[]): Entries {
  const kept: Entries = {};
  for (const session of sessions) {
    const row = entries[session.id];
    if (matching(row, session) && (session.status !== 'cleaning' || row.draft.pending)) kept[session.id] = row;
  }
  return kept;
}

export function encode(entries: Entries) {
  return JSON.stringify({ version: 1, rows: Object.entries(entries).map(([id, row]) => ({
    id: Number(id), tableCode: row.tableCode, openedAt: row.openedAt, updated: row.updated,
    draft: { portions: row.draft.portions.map(compact), pending: row.draft.pending && {
      key: row.draft.pending.key, version: row.draft.pending.version,
    } },
  })) });
}

export function decode(raw: string | null): Entries {
  if (raw === null) return {};
  const parsed = JSON.parse(raw);
  const bad = new Error('Dữ liệu nháp không hợp lệ.');
  if (parsed?.version !== 1 || !Array.isArray(parsed.rows)) throw bad;
  const entries: Entries = {};
  for (const row of parsed.rows as Row[]) {
    const { id, tableCode, openedAt, updated, draft } = row;
    const { portions, pending } = draft;
    if (!positive(id) || entries[id] || !validKey(tableCode) || typeof openedAt !== 'string' ||
        !Number.isFinite(Date.parse(openedAt)) || !positive(updated) ||
        !Array.isArray(portions) || !portions.length || portions.length > 60 ||
        !portions.every(validPortion) || new Set(portions.map(p => p.id)).size !== portions.length ||
        (pending !== undefined && (!validKey(pending.key) || !positive(pending.version)))) throw bad;
    // A previous 404 is not permission to resend after a restart.
    entries[id] = { openedAt, tableCode, updated, draft: { portions: portions.map(compact),
      pending: pending && { key: pending.key, version: pending.version, mayRetry: false } } };
  }
  return entries;
}

export function revise(entries: Entries, session: Session, draft: Draft): Entries {
  const copy = { ...entries };
  if (!draft.portions.length) delete copy[session.id];
  else copy[session.id] = { openedAt: session.openedAt, tableCode: session.tableCode, updated: Date.now(), draft };
  return copy;
}

export class ConcurrentDraft extends Error {}
export class CorruptDraft extends Error {}

// Serialize even across a rapid logout/login. A slower old write must not resurrect a sent draft.
let queue: Promise<void> = Promise.resolve();
function serialize<T>(task: () => Promise<T>) {
  const job = queue.then(task);
  queue = job.then(() => {}, () => {});
  return job;
}

export function draftStore(storage: StoragePort, origin: string, employee: string) {
  const key = 'sanmi.drafts.v1.' + encodeURIComponent(origin) + '.' + encodeURIComponent(employee);
  let previous: string | null | undefined;
  return {
    key,
    load: () => serialize(async () => {
      previous = await storage.get(key);
      try { return decode(previous); } catch { throw new CorruptDraft(); }
    }),
    save(entries: Entries) {
      const value = Object.keys(entries).length ? encode(entries) : null;
      return serialize(async () => {
        if (previous === undefined || await storage.get(key) !== previous) throw new ConcurrentDraft();
        if (value === null) await storage.remove(key);
        else await storage.set(key, value);
        previous = value;
      });
    },
  };
}
