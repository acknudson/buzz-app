import * as React from "react";
import type { Context } from "../../plugins/author";

type Source = NonNullable<ReturnType<Context["agents"]["hostedAttention"]>>;
export type HostedAttention = Awaited<ReturnType<Source["read"]>>;
export type HostedRead = Readonly<{
  /** The last answer, kept through a failed read after it. */
  result?: HostedAttention;
  /** The last failure, kept while the next read is in flight. */
  error?: unknown;
  loading: boolean;
}>;
type Entry = HostedRead & { at: number; controller?: AbortController };
/** A failure that reading again cannot clear, as its provider marked it. */
export const isFinalFailure = (error: unknown) =>
  (error as { retryable?: unknown } | null)?.retryable === false;
/** The membership of the hosted agent a read is for. */
type Member = Readonly<{ key: string }>;

/** How old a hosted agent's attention may be before it is read again. */
const FRESH_MS = 60_000;

/** Hosted agents' attention as their providers showed it. Each answer is
 * kept under the read's own key, which names the provider's session and the
 * agent's community, so one is never shown for another account or community.
 * The tab shows only while its provider shows attention to this owner, so
 * asking whether it shows reads a hosted agent's when first asked, and again
 * when asked after it is a minute old. Retry reads it again. */
export function createHostedAttention(agents: Context["agents"]) {
  const reads = new Map<string, Entry>();
  // The key each agent was last read under, to drop its answer when it changes.
  const keys = new Map<string, string>();
  const listeners = new Set<() => void>();
  // Keys already asked again after an abort, until one of their reads settles.
  const reasked = new Set<string>();
  let disposed = false;
  const notify = () => {
    for (const listener of listeners) listener();
  };
  function forget(key: string) {
    reads.get(key)?.controller?.abort();
    reads.delete(key);
    reasked.delete(key);
  }
  function sourceOf(agent: Member): Source | undefined {
    const source = disposed ? undefined : agents.hostedAttention(agent.key);
    const prior = keys.get(agent.key);
    if (prior !== source?.key) {
      if (prior !== undefined) forget(prior);
      if (source) keys.set(agent.key, source.key);
      else keys.delete(agent.key);
    }
    return source;
  }
  function load(source: Source, restart = false) {
    const { key } = source;
    const prior = reads.get(key);
    if (disposed || (prior?.loading && !restart)) return;
    prior?.controller?.abort();
    const controller = new AbortController();
    const settle = (next: HostedRead) => {
      if (disposed || reads.get(key)?.controller !== controller) return;
      reasked.delete(key);
      reads.set(key, { ...next, at: Date.now() });
      notify();
    };
    const kept = prior?.result;
    // The last failure stays through the read, so its Retry stays mounted.
    const failed = prior?.error;
    reads.set(key, {
      ...(kept && { result: kept }),
      ...(failed !== undefined && { error: failed }),
      loading: true,
      at: Date.now(),
      controller,
    });
    notify();
    // A handle the host made stale rejects with an AbortError: drop that read
    // and ask the host for a fresh handle, with no error shown. A second
    // abort in a row is an error to retry, so a provider that keeps aborting
    // is not asked again without end.
    const drop = () => {
      if (disposed || reads.get(key)?.controller !== controller) return;
      if (reasked.has(key))
        return settle({
          ...(kept && { result: kept }),
          error: new Error("Reading this agent's attention was interrupted."),
          loading: false,
        });
      reasked.add(key);
      if (kept) reads.set(key, { result: kept, loading: false, at: 0 });
      else reads.delete(key);
      notify();
    };
    // A provider may throw before it returns a promise.
    new Promise<HostedAttention>((resolve) =>
      resolve(source.read(controller.signal)),
    ).then(
      (result) => settle({ result, loading: false }),
      (error: unknown) => {
        if ((error as { name?: unknown } | null)?.name === "AbortError")
          return drop();
        const result = reads.get(key)?.result;
        settle({ ...(result && { result }), error, loading: false });
      },
    );
  }
  function current(agent: Member): HostedRead | undefined {
    const source = sourceOf(agent);
    if (!source) return undefined;
    const read = reads.get(source.key);
    if (!read || (!read.loading && Date.now() - read.at >= FRESH_MS))
      queueMicrotask(() => {
        const now = sourceOf(agent);
        if (now?.key === source.key) load(now);
      });
    return read;
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    subscribe,
    /** Whether its provider showed attention for the hosted agent. */
    shown(agent: Member) {
      const read = current(agent);
      // A final failure shows its message, since no later read will.
      return (
        read?.result?.shown === true ||
        (!read?.result && isFinalFailure(read?.error))
      );
    },
    /** Reads it again now, as Retry does; what it showed stays until then. */
    reload(agent: Member) {
      const source = sourceOf(agent);
      if (source) {
        reasked.delete(source.key);
        load(source, true);
      }
    },
    /** The hosted agent's read; one unread or a minute old is read again. */
    current,
    /** Stops reads in flight and any to come. */
    dispose() {
      disposed = true;
      for (const read of reads.values()) read.controller?.abort();
      reads.clear();
      keys.clear();
    },
  };
}

export type HostedAttentionStore = ReturnType<typeof createHostedAttention>;

export function useHostedRead(
  hosted: HostedAttentionStore,
  agent: Member,
): HostedRead | undefined {
  return React.useSyncExternalStore(
    hosted.subscribe,
    () => hosted.current(agent),
    () => hosted.current(agent),
  );
}
