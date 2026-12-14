import * as React from "react";
import type { Context } from "../../plugins/author";

type Read = NonNullable<ReturnType<Context["agents"]["hostedAttention"]>>;
export type HostedAttention = Awaited<ReturnType<Read>>;
export type HostedRead = Readonly<{
  /** The last answer, kept through a failed read after it. */
  result?: HostedAttention;
  error?: unknown;
  loading: boolean;
}>;

/** How old a hosted agent's attention may be before it is read again. */
const FRESH_MS = 60_000;

/** Hosted agents' attention as their providers last showed it, by pubkey.
 * The tab shows only while its provider shows attention to this owner, so
 * asking whether it shows reads one that is unread or a minute old. */
export function createHostedAttention(agents: Context["agents"]) {
  const reads = new Map<
    string,
    HostedRead & { at: number; controller?: AbortController }
  >();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  function load(pubkey: string) {
    const read = agents.hostedAttention(pubkey);
    const prior = reads.get(pubkey);
    if (!read || prior?.loading) return;
    const controller = new AbortController();
    reads.set(pubkey, {
      ...prior,
      loading: true,
      at: Date.now(),
      controller,
    });
    notify();
    read(controller.signal).then(
      (result) => {
        if (reads.get(pubkey)?.controller !== controller) return;
        reads.set(pubkey, { result, loading: false, at: Date.now() });
        notify();
      },
      (error: unknown) => {
        if (reads.get(pubkey)?.controller !== controller) return;
        const kept = reads.get(pubkey)?.result;
        reads.set(pubkey, {
          ...(kept && { result: kept }),
          error,
          loading: false,
          at: Date.now(),
        });
        notify();
      },
    );
  }
  function current(pubkey: string): HostedRead | undefined {
    const read = reads.get(pubkey);
    if (!read || (!read.loading && Date.now() - read.at >= FRESH_MS))
      queueMicrotask(() => load(pubkey));
    return read;
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    subscribe,
    /** Whether its provider last showed attention for the hosted agent. */
    shown: (pubkey: string) =>
      !!agents.hostedAttention(pubkey) &&
      current(pubkey)?.result?.shown === true,
    /** Reads it again now, as Retry does. */
    reload: (pubkey: string) => {
      reads.get(pubkey)?.controller?.abort();
      reads.delete(pubkey);
      load(pubkey);
    },
    /** The hosted agent's read; one unread or a minute old is read again. */
    current,
  };
}

/** The hosted agent's read, kept fresh while shown. */
export function useHostedRead(
  hosted: HostedAttentionStore,
  pubkey: string,
): HostedRead | undefined {
  React.useEffect(() => {
    const timer = setInterval(() => hosted.current(pubkey), FRESH_MS);
    return () => clearInterval(timer);
  }, [hosted, pubkey]);
  return React.useSyncExternalStore(
    hosted.subscribe,
    () => hosted.current(pubkey),
    () => hosted.current(pubkey),
  );
}
export type HostedAttentionStore = ReturnType<typeof createHostedAttention>;
