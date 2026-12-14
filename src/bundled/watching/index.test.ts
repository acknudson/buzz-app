import { expect, it, vi } from "vitest";
import type {
  Agent,
  Agents,
  HostedAttention,
} from "../../features/agents/service";
import { apply } from "./index";

function setup(hosted: Record<string, HostedAttention>) {
  const registerTab = vi.fn<Agents["registerTab"]>();
  const agents = {
    controlAttention: vi.fn(),
    registerTab,
    hostedAttention: (pubkey: string) =>
      hosted[pubkey] ? () => Promise.resolve(hosted[pubkey]) : undefined,
  } as unknown as Agents;
  apply({ agents, relay: {}, navigation: {} } as never);
  const tab = registerTab.mock.calls[0]?.[0];
  const at = (place: Agent["place"], pubkey = "a") =>
    tab?.when?.({ place, pubkey } as Agent);
  return { tab, at };
}

it("adds Attention to agents here, and to hosted agents whose provider shows it", async () => {
  const { tab, at } = setup({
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
});
