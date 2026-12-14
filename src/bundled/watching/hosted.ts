import * as React from "react";
import type { Context } from "../../plugins/author";

type Read = NonNullable<ReturnType<Context["agents"]["hostedAttention"]>>;
export type HostedAttention = Awaited<ReturnType<Read>>;
export type HostedRead = Readonly<{
  result?: HostedAttention;
  error?: unknown;
  loading: boolean;
}>;

/** Hosted agents' attention as their providers showed it, by pubkey, for the
 * session. The tab shows only while its provider shows attention to this
 * owner, so asking whether it shows reads a hosted agent's once, when first
 * asked. Retry reads it again. */
export function createHostedAttention(agents: Context["agents"]) {
  const reads = new Map<
    string,
    HostedRead & { controller?: AbortController }
  >();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  function load(pubkey: string) {
    const read = agents.hostedAttention(pubkey);
    if (!read || reads.get(pubkey)?.loading) return;
    const controller = new AbortController();
    const settle = (next: HostedRead) => {
      if (reads.get(pubkey)?.controller !== controller) return;
      reads.set(pubkey, next);
      notify();
    };
    reads.set(pubkey, { loading: true, controller });
    notify();
    read(controller.signal).then(
      (result) => settle({ result, loading: false }),
      (error: unknown) => settle({ error, loading: false }),
    );
  }
  function current(pubkey: string): HostedRead | undefined {
    const read = reads.get(pubkey);
    if (!read) queueMicrotask(() => load(pubkey));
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
