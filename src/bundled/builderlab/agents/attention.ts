import {
  validateObject,
  type AttentionObject,
  type AttentionValue,
  type TimerState,
} from "../../../features/agents/attention";
import type { HostedAttention } from "../../../features/agents/types";

const INVALID = "Builderlab returned invalid attention.";

/** Builderlab's `get-agent-attention` answer. Each object is checked as a
 * reader checks one; one that fails is left out, so it cannot hide the rest. */
export function hostedAttention(
  result: Record<string, unknown>,
): HostedAttention {
  if (result.shown !== true) return { shown: false };
  if (result.update_required === true)
    return { shown: true, updateRequired: true };
  const rows = result.objects ?? [];
  if (!Array.isArray(rows)) throw new Error(INVALID);
  const attention: Record<string, AttentionObject> = {};
  const timers: Record<string, TimerState> = {};
  for (const row of rows) {
    const slug: unknown = row?.slug;
    if (typeof slug !== "string" || slug in attention) continue;
    let value: unknown;
    try {
      value = JSON.parse(row.value_json);
    } catch {
      continue;
    }
    if (validateObject(slug, value) !== undefined) continue;
    const object = value as AttentionValue;
    // Builderlab sends no revision times; nothing shown reads them.
    attention[slug] = { slug, value: object, modifiedAt: 0 };
    const run = row.timer;
    const nextDue = Number(run?.next_due_at);
    const used = Number(run?.used ?? 0);
    if (
      object.type === "timer" &&
      Number.isSafeInteger(nextDue) &&
      Number.isSafeInteger(used)
    )
      timers[slug] = {
        armedAt: object.armed_at,
        nextDue: Math.floor(nextDue / 1000),
        used,
      };
  }
  return { shown: true, attention, timers };
}
