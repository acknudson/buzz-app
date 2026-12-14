import { expect, it, vi } from "vitest";
import type {
  Agent,
  Agents,
  HostedAttention,
} from "../../features/agents/service";
import { apply } from "./index";

function setup(hosted: Record<string, HostedAttention>) {
  const registerTab = vi.fn<Agents["registerTab"]>();
  const read = vi.fn((pubkey: string) => Promise.resolve(hosted[pubkey]));
  const agents = {
    controlAttention: vi.fn(),
    registerTab,
    hostedAttention: (pubkey: string) =>
      hosted[pubkey] ? () => read(pubkey) : undefined,
  } as unknown as Agents;
  apply({ agents, relay: {}, navigation: {} } as never);
  const tab = registerTab.mock.calls[0]?.[0];
  const at = (place: Agent["place"], pubkey = "a") =>
    tab?.when?.({ place, pubkey } as Agent);
  return { tab, at, read };
}

it("adds Attention to agents here, and to hosted agents whose provider shows it", async () => {
  const { tab, at, read } = setup({
    shown: { shown: true, attention: {}, timers: {} },
    hidden: { shown: false },
  });
  expect([at("here"), at("elsewhere"), at("hosted", "none")]).toEqual([
    true,
    false,
    false,
  ]);
  // Unknown until its provider answers.
  expect([at("hosted", "shown"), at("hosted", "hidden")]).toEqual([
    false,
    false,
  ]);
  const changed = vi.fn();
  tab?.subscribe?.(changed);
  await vi.waitFor(() => expect(at("hosted", "shown")).toBe(true));
  expect(at("hosted", "hidden")).toBe(false);
  expect(changed).toHaveBeenCalled();
  // Each is read once while fresh, however often the tab is asked about.
  expect(read.mock.calls.map(([pubkey]) => pubkey).sort()).toEqual([
    "hidden",
    "shown",
  ]);
});

it("reads a hosted agent's attention again when asked after a minute", async () => {
  const { tab, at, read } = setup({
    shown: { shown: true, attention: {}, timers: {} },
  });
  const now = vi.spyOn(Date, "now");
  try {
    at("hosted", "shown");
    await vi.waitFor(() => expect(at("hosted", "shown")).toBe(true));
    expect(read).toHaveBeenCalledTimes(1);
    const first = Date.now();
    now.mockReturnValue(first + 59_999);
    at("hosted", "shown");
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(1);
    now.mockReturnValue(first + 60_000);
    const changed = vi.fn();
    tab?.subscribe?.(changed);
    // The old answer stands while it is read again.
    expect(at("hosted", "shown")).toBe(true);
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    expect(at("hosted", "shown")).toBe(true);
  } finally {
    now.mockRestore();
  }
});
