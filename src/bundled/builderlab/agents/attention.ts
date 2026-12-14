import {
  ATTENTION_SCHEMA,
  validateObject,
  type AttentionObject,
  type AttentionValue,
  type TimerState,
} from "../../../features/agents/attention";
import type { HostedAttention } from "../../../features/agents/types";

const INVALID = "Builderlab returned invalid attention.";

/** Builderlab's `get-agent-attention` answer. Each object is a relay record
 * (`{schema, slug, value}`) checked as the relay reader checks one; one that
 * fails is left out, so it cannot hide the rest. */
export function hostedAttention(
  result: Record<string, unknown>,
): HostedAttention {
  if (result.shown !== true) return { shown: false };
  const rows = result.objects ?? [];
  if (!Array.isArray(rows)) throw new Error(INVALID);
  const attention: Record<string, AttentionObject> = {};
  const timers: Record<string, TimerState> = {};
  for (const row of rows) {
    const slug: unknown = row?.slug;
    if (typeof slug !== "string" || slug in attention) continue;
    let record: unknown;
    try {
      record = JSON.parse(row.value_json);
    } catch {
      continue;
    }
    if (!isRecord(record, slug) || row.schema !== record.schema) continue;
    if (validateObject(slug, record.value) !== undefined) continue;
    const object = record.value as AttentionValue;
    // Builderlab sends no revision times; nothing shown reads them.
    attention[slug] = { slug, value: object, modifiedAt: 0 };
    const run = row.timer_status;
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

function isRecord(
  record: unknown,
  slug: string,
): record is Readonly<{ schema: string; slug: string; value: unknown }> {
  if (typeof record !== "object" || record === null || Array.isArray(record))
    return false;
  const fields = record as Record<string, unknown>;
  return (
    fields.schema === ATTENTION_SCHEMA &&
    fields.slug === slug &&
    Object.keys(fields).sort().join() === "schema,slug,value"
  );
}
