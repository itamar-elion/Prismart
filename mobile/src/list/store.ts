import { confirm, EMPTY, keepHere, restore, toSend } from './list.ts';
import type { Change, ListState, Snapshot } from './list.ts';

/** saved: nothing waits. waiting: no answer yet, will try again. denied: no longer a member of this household. */
export type SyncStatus = 'saved' | 'waiting' | 'denied';
export type Shown = { state: ListState; ready: boolean; status: SyncStatus };

type Options = {
  load: () => Promise<string | null>;
  save: (text: string) => Promise<unknown>;
  /** Sends changes and returns the whole list; null for a list that is kept on this phone only. */
  send: ((changes: Change[]) => Promise<Snapshot>) | null;
  isDenied?: (error: unknown) => boolean;
  retryMs?: number;
};

export type ListStore = ReturnType<typeof openList>;

/** One list, open on this phone: shows changes at once, saves them, and sends them whenever it can. */
export function openList({ load, save, send, isDenied = () => false, retryMs = 3000 }: Options) {
  let shown: Shown = { state: EMPTY, ready: false, status: 'saved' };
  let closed = false;
  let sending = false;
  let again = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function show(next: Partial<Shown>) {
    shown = { ...shown, ...next };
    for (const listener of listeners) listener();
  }

  function keep(state: ListState) {
    show({ state });
    const text = JSON.stringify(state);
    // One after the other, so that an older list never lands on top of a newer one.
    saving = saving.then(() => save(text)).catch(() => undefined);
  }

  async function sync(): Promise<void> {
    if (!send || closed || !shown.ready) return;
    if (sending) {
      again = true;
      return;
    }
    clearTimeout(timer);
    sending = true;
    try {
      do {
        again = false;
        const changes = toSend(shown.state);
        const snapshot = await send(changes);
        keep(confirm(shown.state, changes.length, snapshot));
      } while (!closed && (again || shown.state.queue.length > 0));
      failures = 0;
      show({ status: 'saved' });
    } catch (error) {
      if (isDenied(error)) {
        show({ status: 'denied' });
      } else {
        show({ status: 'waiting' });
        if (!closed) timer = setTimeout(sync, Math.min(60_000, retryMs * 2 ** failures++));
      }
    } finally {
      sending = false;
    }
  }

  const ready = load().catch(() => null).then((saved) => {
    show({ state: restore(saved), ready: true });
    return sync();
  });

  return {
    /** Resolves after the first attempt to sync. */
    ready,
    get: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change(edit: (state: ListState) => ListState) {
      const next = edit(shown.state);
      if (!shown.ready || next === shown.state) return;
      keep(send ? next : keepHere(next));
      void sync();
    },
    sync,
    saved: () => saving,
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
