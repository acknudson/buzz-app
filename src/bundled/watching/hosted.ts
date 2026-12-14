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

/** Hosted agents' attention as their providers showed it, by pubkey. The tab
 * shows only while its provider shows attention to this owner, so asking
 * whether it shows reads a hosted agent's when first asked, and again when
 * asked after it is a minute old. Retry reads it again. */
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
    const settle = (next: HostedRead) => {
      if (reads.get(pubkey)?.controller !== controller) return;
      reads.set(pubkey, { ...next, at: Date.now() });
      notify();
    };
    reads.set(pubkey, { ...prior, loading: true, at: Date.now(), controller });
    notify();
    read(controller.signal).then(
      (result) => settle({ result, loading: false }),
      (error: unknown) => {
        const kept = reads.get(pubkey)?.result;
        settle({ ...(kept && { result: kept }), error, loading: false });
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
    /** Whether its provider showed attention for the hosted agent. */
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

export type HostedAttentionStore = ReturnType<typeof createHostedAttention>;

export function useHostedRead(
  hosted: HostedAttentionStore,
  pubkey: string,
): HostedRead | undefined {
  return React.useSyncExternalStore(
    hosted.subscribe,
    () => hosted.current(pubkey),
    () => hosted.current(pubkey),
  );
}
