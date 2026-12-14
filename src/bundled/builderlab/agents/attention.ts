import {
  ATTENTION_SCHEMA,
  validateObject,
  type AttentionObject,
  type AttentionValue,
  type TimerState,
} from "../../../features/agents/attention";
import { unstorable } from "../../../features/agents/attention-relay";
import type { SkippedObject } from "../../../features/agents/store";
import type { HostedAttention } from "../../../features/agents/types";

const INVALID = "Builderlab returned invalid attention.";

type Row = Readonly<{
  slug?: unknown;
  schema?: unknown;
  value_json?: unknown;
  timer_status?: Readonly<{ next_due_at?: unknown; used?: unknown }> | null;
}>;

/** Builderlab's `get-agent-attention` answer. Each object is a relay record
 * (`{schema, slug, value}`) checked as the relay reader checks one; one that
 * fails is kept as skipped, so it cannot hide the rest. */
export function hostedAttention(
  result: Record<string, unknown>,
): HostedAttention {
  if (result.shown !== true) return { shown: false };
  const rows = result.objects ?? [];
  if (!Array.isArray(rows)) throw new Error(INVALID);
  const attention: Record<string, AttentionObject> = {};
  const skipped: Record<string, SkippedObject> = {};
  const runs = new Map<string, Row["timer_status"]>();
  for (const row of rows as readonly Row[]) {
    const slug = row?.slug;
    if (typeof slug !== "string" || slug in attention || slug in skipped)
      continue;
    const { value, problem } = readRow(slug, row);
    // Builderlab sends no revision times; nothing shown reads them.
    if (problem !== undefined)
      skipped[slug] = { slug, value, modifiedAt: 0, problem };
    else {
      attention[slug] = {
        slug,
        value: value as AttentionValue,
        modifiedAt: 0,
      };
      runs.set(slug, row.timer_status);
    }
  }
  // A watch of a skipped Interest is skipped with it, as the relay reader does.
  for (const object of Object.values(attention)) {
    const parent =
      object.value.type === "interest"
        ? undefined
        : `interest/${object.value.interest_id}`;
    if (!parent || !skipped[parent]) continue;
    skipped[object.slug] = {
      ...object,
      problem: `Its Interest ${parent} is skipped`,
    };
    delete attention[object.slug];
    runs.delete(object.slug);
  }
  const timers: Record<string, TimerState> = {};
  for (const [slug, run] of runs) {
    const object = attention[slug]?.value;
    const nextDue = integer(run?.next_due_at, 1);
    const used = integer(run?.used ?? 0, 0);
    if (object?.type === "timer" && nextDue !== undefined && used !== undefined)
      timers[slug] = {
        armedAt: object.armed_at,
        nextDue: Math.floor(nextDue / 1000),
        used,
      };
  }
  return { shown: true, attention, skipped, timers };
}

/** A whole number at least `min` from a number or a number's string, as proto
 * JSON sends int64; undefined for anything else, including null and "". */
function integer(value: unknown, min: number): number | undefined {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;
  return Number.isSafeInteger(number) && number >= min ? number : undefined;
}

/** The record's value as stored, and why it is not an attention object. */
function readRow(slug: string, row: Row): { value: unknown; problem?: string } {
  let record: unknown;
  try {
    record = JSON.parse(String(row.value_json));
  } catch {
    return { value: row.value_json, problem: "Record content is not JSON" };
  }
  if (typeof record !== "object" || record === null || Array.isArray(record))
    return {
      value: row.value_json,
      problem: "Record content is not a JSON object",
    };
  const fields = record as Record<string, unknown>;
  const value = fields.value ?? row.value_json;
  if (fields.slug !== slug)
    return { value, problem: "Record identity does not match its slug" };
  if (typeof fields.schema !== "string")
    return { value, problem: "Record schema is not a string" };
  if (fields.schema !== ATTENTION_SCHEMA)
    return { value, problem: `Unknown schema ${fields.schema}` };
  if (row.schema !== fields.schema)
    return { value, problem: "Record schema does not match its row" };
  if (Object.keys(fields).sort().join() !== "schema,slug,value")
    return {
      value,
      problem: "Record content has other fields than schema, slug and value",
    };
  const problem =
    validateObject(slug, fields.value) ?? unstorable(fields.value);
  return problem === undefined ? { value } : { value, problem };
}
