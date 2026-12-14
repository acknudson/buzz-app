import * as React from "react";
import type { Context } from "../../plugins/author";

type Read = NonNullable<ReturnType<Context["agents"]["hostedAttention"]>>;
type HostedAttention = Awaited<ReturnType<Read>>;
export type HostedRead = Readonly<{
  result?: HostedAttention;
  error?: unknown;
  loading: boolean;
}>;

/** A hosted agent's attention, read when the tab opens and again on `reload`. */
export function useHostedRead(
  agents: Context["agents"],
  pubkey: string,
): readonly [HostedRead, () => void] {
  const [read, setRead] = React.useState<HostedRead>({ loading: true });
  const current = React.useRef<AbortController>(undefined);
  const load = React.useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setRead({ loading: true });
    try {
      const result = await agents.hostedAttention(pubkey)?.(signal);
      if (!signal.aborted)
        setRead(result ? { result, loading: false } : { loading: false });
    } catch (error) {
      if (!signal.aborted) setRead({ error, loading: false });
    }
  }, [agents, pubkey]);
  React.useEffect(() => {
    void load();
    return () => current.current?.abort();
  }, [load]);
  return [read, () => void load()];
}
