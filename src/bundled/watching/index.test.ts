import { expect, it, vi } from "vitest";
import type { Agent, Agents } from "../../features/agents/service";
import { apply } from "./index";

it("adds Attention to agents here, and to hosted agents whose provider offers it", () => {
  const registerTab = vi.fn<Agents["registerTab"]>();
  const agents = {
    controlAttention: vi.fn(),
    registerTab,
    hostedAttention: (pubkey: string) =>
      pubkey === "offered" ? () => Promise.resolve({}) : undefined,
  } as unknown as Agents;
  apply({ agents, relay: {}, navigation: {} } as never);
  const when = registerTab.mock.calls[0]?.[0].when;
  const at = (place: Agent["place"], pubkey = "a") =>
    when?.({ place, pubkey } as Agent);
  expect([
    at("here"),
    at("elsewhere"),
    at("hosted"),
    at("hosted", "offered"),
  ]).toEqual([true, false, false, true]);
});
