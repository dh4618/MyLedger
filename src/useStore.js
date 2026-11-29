import { useEffect, useRef, useState } from 'react';
import { storage, knownUserId } from './storage';
import { readUnflushed, clearUnflushed } from './pendingWrites';
import useDurableBlob from './useDurableBlob';
import { useLang } from './i18n/LanguageProvider';

// Everything the app keeps on the server, as one layer the domain hooks write through.
//
// The store itself is small: a write that retries and reports, the banner that says when
// writing has stopped working, and a latch that refuses every write after a load that
// failed. Each key on the server is then declared once, by the hook it belongs to, with
// useStoredValue or useDurableValue below. The declaration says how the key is read,
// what a backup must hold for it to be restored, and what the account starts with —
// which is what lets the load, the backup, the restore and sign-out's last flush walk
// the declarations instead of naming five keys each. A new key added to a hook is loaded,
// exported and restored with nothing else to remember; it used to be four places, and
// the hatchery was missed in two of them.

export default function useStore() {
  const { t } = useLang();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Set when a load fails. What is on screen is then an empty account rather than yours,
  // and writing it would replace what did not load.
  const locked = useRef(false);

  const report = (label, e) => {
    console.error(`${label} failed`, e);
    setError(t('error.saveFailed', {
      label: t(label),
      detail: e && e.message ? e.message : t('error.writeRejected'),
    }));
  };

  // Resolves true only when the server confirmed the write, which is what lets the
  // caller know whether it is safe to drop its local copy.
  const persist = async (key, value, label) => {
    if (locked.current) return false;
    const attempts = 4;
    for (let i = 0; i < attempts; i++) {
      try {
        const result = await storage.set(key, value);
        if (result === null || result === undefined) {
          report(label, new Error(t('error.noConfirmation')));
          return false;
        }
        setError(null);
        return true;
      } catch (e) {
        const isRate = /rate limit/i.test((e && e.message) || '');
        if (i === attempts - 1) {
          report(label, e);
          return false;
        }
        await new Promise((resolve) => setTimeout(resolve, (isRate ? 1500 : 500) * (i + 1)));
      }
    }
    return false;
  };

  return { loading, setLoading, error, setError, locked, persist };
}

const identity = (v) => v;

// A key written whole, at once, every time it changes: goals, repeating tasks, presets.
// Small and changed a few times a day, so there is nothing to batch.
//
//   key      its row in kv            backup   its name in a backup file
//   label    names it in the banner   empty    what an account with nothing stored has
//   accepts  whether a backup's value is fit to restore
export function useStoredValue(store, { key, label, backup, empty, accepts }) {
  const [value, setValue] = useState(empty);
  const save = async (next) => {
    setValue(next);
    await store.persist(key, JSON.stringify(next), label);
  };
  return {
    value,
    save,
    slice: {
      key, backup, empty, accepts, read: identity,
      hydrate: setValue,
      snapshot: () => value,
      restore: (v) => save(v),
    },
  };
}

// A key edited a tap at a time — the day log and the hatchery — so its writes are
// batched, mirrored to the device first and replayed if the app closed before they went
// out. See useDurableBlob for that half. `read` turns stored JSON into the value; the
// game's normalises an old shape on the way in.
export function useDurableValue(store, { key, label, backup, empty, accepts, read = identity }) {
  const [value, setValue] = useState(empty);
  const blob = useDurableBlob({ storageKey: key, label, persist: store.persist, locked: store.locked });
  const save = (next) => {
    setValue(next);
    blob.save(next);
  };
  return {
    value,
    save,
    // The latest value given to save, before React has rendered it — which is what a
    // second change in the same tap has to build on.
    peek: blob.peek,
    slice: {
      key, backup, empty, accepts, read, blob,
      hydrate: (v) => { setValue(v); blob.adopt(v); },
      snapshot: blob.peek,
      // Sent at once rather than batched: a restore is one deliberate act, and the
      // caller waits on it before saying it worked.
      restore: async (v) => {
        const next = read(v);
        setValue(next);
        blob.adopt(next);
        await blob.flush();
      },
    },
  };
}

// The first read, of every declared key at once.
//
// One round-trip on a healthy load, with no artificial pauses; the retry and back-off
// only engage if a read actually fails. Runs once: `slices` are read from the first
// render, which is fine because everything a load calls on them is stable.
export function useLoad(store, slices) {
  const { t } = useLang();
  useEffect(() => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // Read a key, retrying only if it fails. No delay on success.
    const readKey = async (key, attempts = 6) => {
      for (let i = 0; i < attempts; i++) {
        try {
          const res = await storage.get(key);
          return { res, rateLimited: false };
        } catch (e) {
          const isRate = /rate limit/i.test((e && e.message) || '');
          if (i === attempts - 1) return { res: null, rateLimited: isRate, error: e };
          await sleep((isRate ? 2000 : 500) * (i + 1));
        }
      }
      return { res: null, rateLimited: false };
    };

    (async () => {
      const reads = await Promise.all(slices.map((s) => readKey(s.key)));
      const rateLimited = reads.some((r) => r.rateLimited);
      const fromServer = reads.map((r) => r.res && r.res.value);
      const values = slices.map((s, i) => {
        if (!fromServer[i]) return s.empty();
        try { return s.read(JSON.parse(fromServer[i])); } catch (e) { return s.empty(); }
      });

      // A mirror left behind by the previous session means that key's last write never
      // reached the server — the app was closed or offline before it went out. Prefer it
      // over what the server returned, and re-send it below.
      const takeUnflushed = (s, server) => {
        if (rateLimited || !s.blob) return null;
        const raw = readUnflushed(s.key, knownUserId());
        if (!raw) return null;
        if (raw === server) { clearUnflushed(s.key); return null; } // already there
        try { return s.read(JSON.parse(raw)); } catch (e) { clearUnflushed(s.key); return null; }
      };
      const replays = slices.map((s, i) => takeUnflushed(s, fromServer[i]));
      replays.forEach((v, i) => { if (v) values[i] = v; });

      // Show the loaded data immediately — don't make the user wait on the re-send.
      slices.forEach((s, i) => s.hydrate(values[i]));
      store.setLoading(false);

      if (rateLimited) {
        store.locked.current = true;
        store.setError(t('error.loadFailed'));
        return;
      }

      // Every replayed key, not just the days. The game's used to be replayed onto the
      // screen and never re-sent, so the server kept the stale copy — another device saw
      // the old pets — and the mirror replayed itself again on every launch.
      for (let i = 0; i < slices.length; i++) {
        if (replays[i]) await slices[i].blob.flush();
      }
    })();
  }, []);
}

// A backup: every declared key under its backup name.
export const backupOf = (slices) => Object.fromEntries(slices.map((s) => [s.backup, s.snapshot()]));

// Restores what a backup holds and leaves alone what it does not — a backup made before
// the hatchery was included has no `game`, and restoring it must not wipe your pets.
export async function restoreInto(slices, backup) {
  for (const s of slices) {
    const v = backup[s.backup];
    if (s.accepts(v)) await s.restore(v);
  }
}

// Sends every batched write still waiting, for when the session is about to end and a
// write after it would be refused.
export async function flushPending(slices) {
  for (const s of slices) {
    if (s.blob && s.blob.pending()) await s.blob.flush();
  }
}
