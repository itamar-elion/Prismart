import { view } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { dismiss, keepHere, NOTHING, readFrom, record, restore, undismiss, unsent, withDismissals, withPurchases } from './history.ts';
import type { Change, History } from './history.ts';
import type { Dismissal, Purchase } from './suggest.ts';

const MAX_SENT = 200;
/** After so many failures in a row, wait until the app is opened again or something is dismissed. */
const TRIES = 5;

export type Remote = {
  readPurchases: (from: number) => Promise<Purchase[]>;
  /** Sends changes and returns all the household's dismissals. */
  sendDismissals: (changes: Change[]) => Promise<Dismissal[]>;
};

type Options = {
  list: Pick<ListStore, 'get' | 'subscribe'>;
  load: () => Promise<string | null>;
  save: (text: string) => Promise<unknown>;
  /** null for a list that is kept on this phone only. */
  remote: Remote | null;
  retryMs?: number;
};

export type HistoryStore = ReturnType<typeof openHistory>;

/** The purchase history beside an open list: learns from every tick, and keeps a copy for when there is no reception. */
export function openHistory({ list, load, save, remote, retryMs = 5000 }: Options) {
  let history = NOTHING;
  let ready = false;
  let closed = false;
  let syncing = false;
  let again = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function keep(changed: History) {
    const next = record(remote ? changed : keepHere(changed, Date.now()), view(list.get().state).items, Date.now());
    if (next === history) return;
    history = next;
    for (const listener of listeners) listener();
    const text = JSON.stringify(history);
    saving = saving.then(() => save(text)).catch(() => undefined);
  }

  async function sync(): Promise<void> {
    if (!remote || !ready || closed) return;
    if (syncing) {
      again = true;
      return;
    }
    clearTimeout(timer);
    syncing = true;
    try {
      const from = readFrom(history, Date.now());
      const before = unsent(list.get().state.queue);
      const read = await remote.readPurchases(from);
      if (closed) return;
      keep(withPurchases(history, read, from, [...before, ...unsent(list.get().state.queue)], Date.now()));
      do {
        again = false;
        const changes = history.queue.slice(0, MAX_SENT);
        const all = await remote.sendDismissals(changes);
        if (closed) return;
        keep(withDismissals(history, changes.length, all));
      } while (again || history.queue.length > 0);
      failures = 0;
    } catch {
      // Nothing to tell the person: the list itself says when there is no reception.
      if (!closed && ++failures < TRIES) timer = setTimeout(sync, retryMs * 2 ** failures);
    } finally {
      syncing = false;
    }
  }

  /** Something new to send, or the app was opened: worth trying afresh. */
  function refresh() {
    failures = 0;
    return sync();
  }

  const stop = list.subscribe(() => { if (ready) keep(history); });
  const opened = load().catch(() => null).then((saved) => {
    if (closed) return;
    history = restore(saved);
    ready = true;
    for (const listener of listeners) listener();
    keep(history);
    return sync();
  });

  return {
    /** Resolves after the first attempt to sync. */
    ready: opened,
    get: () => history,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dismiss(id: string, name: string) {
      keep(dismiss(history, id, name, Date.now()));
      void refresh();
    },
    undismiss(id: string) {
      keep(undismiss(history, id));
      void refresh();
    },
    refresh,
    saved: () => saving,
    close() {
      closed = true;
      stop();
      clearTimeout(timer);
    },
  };
}
