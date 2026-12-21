import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { baseUrl } from './operations';
import type { Draft, Session } from './operations';
import { ConcurrentDraft, CorruptDraft, draftStore, matching, reconcile, revise } from './draftStore';
import type { Entries } from './draftStore';
import type { StoragePort } from '../shared/session';

const storage: StoragePort = Platform.OS === 'web' ? {
  async get(key) { return localStorage.getItem(key); },
  async set(key, value) { localStorage.setItem(key, value); },
  async remove(key) { localStorage.removeItem(key); },
} : {
  get: key => AsyncStorage.getItem(key),
  set: (key, value) => AsyncStorage.setItem(key, value),
  remove: key => AsyncStorage.removeItem(key),
};

type SaveState = 'starting' | 'saved' | 'saving' | 'failed' | 'conflict' | 'unreadable' | 'corrupt';

export function useDrafts(owner: string, sessions?: Session[]) {
  const store = useMemo(() => draftStore(storage, baseUrl, owner), [owner]);
  const [entries, setEntries] = useState<Entries>({});
  const [state, setState] = useState<SaveState>('starting');
  const [restored, setRestored] = useState(false);
  const current = useRef<Entries>({});
  const revision = useRef(0);

  const reload = useCallback(async () => {
    const id = ++revision.current;
    setState('starting');
    try {
      const data = await store.load();
      if (id !== revision.current) return;
      current.current = data;
      setEntries(data);
      setRestored(true);
      setState('saved');
    } catch (error) {
      if (id === revision.current) setState(error instanceof CorruptDraft ? 'corrupt' : 'unreadable');
    }
  }, [store]);

  useEffect(() => {
    void reload();
    return () => { revision.current++; };
  }, [reload]);

  const persist = useCallback(async (next: Entries) => {
    const id = ++revision.current;
    current.current = next;
    setEntries(next);
    setRestored(false);
    setState('saving');
    try {
      await store.save(next);
      if (id === revision.current) setState('saved');
      return true;
    } catch (error) {
      if (id === revision.current) setState(error instanceof ConcurrentDraft ? 'conflict' : 'failed');
      return false;
    }
  }, [store]);

  // Only a successful, authenticated list can retire a draft after reassignment or release.
  useEffect(() => {
    if (!sessions || state !== 'saved') return;
    const next = reconcile(current.current, sessions);
    if (Object.keys(next).length !== Object.keys(current.current).length) void persist(next);
  }, [sessions, state, persist]);

  function get(session: Session) {
    const row = entries[session.id];
    return matching(row, session) ? row : undefined;
  }
  function save(session: Session, draft: Draft) {
    return persist(revise(current.current, session, draft));
  }

  return {
    state, get, save, restored, reload,
    retry: () => persist(current.current),
    reset: () => persist({}),
    hasDrafts: sessions?.some(s => !!get(s)) ?? false,
    blocked: ['starting', 'conflict', 'unreadable', 'corrupt'].includes(state),
  };
}
