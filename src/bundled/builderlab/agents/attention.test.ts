import { expect, it } from "vitest";
import { hostedAttention } from "./attention";

const interest = { type: "interest", instructions: "Post the digest." };
const timer = {
  type: "timer",
  interest_id: "digest",
  prompt: "Post it.",
  enabled: true,
  armed_at: 1_767_225_600,
  interval_secs: 86_400,
  max_occurrences: null,
  expires_at: null,
};

const SCHEMA = "agent-attention/v1";
const row = (slug: string, value: unknown, schema = SCHEMA) => ({
  slug,
  schema,
  value_json: JSON.stringify({ schema, slug, value }),
});

it("reads Builderlab's attention, leaving out objects that fail their checks", () => {
  expect(
    hostedAttention({
      shown: true,
      objects: [
        row("interest/digest", interest),
        {
          ...row("watch/daily", timer),
          // Proto JSON sends int64 as a string.
          timer_status: {
            status: "armed",
            used: "2",
            next_due_at: "1767398400000",
          },
        },
        row("watch/bad", { type: "nope" }),
        { slug: "watch/broken", schema: SCHEMA, value_json: "{" },
        // A schema this app doesn't know, e.g. a later calendar timer.
        row("watch/calendar", timer, "agent-attention/v2"),
        // The two schemas must agree.
        { ...row("watch/mismatch", timer), schema: "agent-attention/v2" },
        // The record must name the row's slug.
        { ...row("watch/other", timer), slug: "watch/elsewhere" },
        // A bare value, without the record envelope.
        {
          slug: "watch/bare",
          schema: SCHEMA,
          value_json: JSON.stringify(timer),
        },
      ],
    }),
  ).toEqual({
    shown: true,
    attention: {
      "interest/digest": {
        slug: "interest/digest",
        value: interest,
        modifiedAt: 0,
      },
      "watch/daily": { slug: "watch/daily", value: timer, modifiedAt: 0 },
    },
    timers: {
      "watch/daily": {
        armedAt: 1_767_225_600,
        nextDue: 1_767_398_400,
        used: 2,
      },
    },
  });
});

it("reads whether Builderlab shows attention", () => {
  expect(hostedAttention({})).toEqual({ shown: false });
  expect(hostedAttention({ shown: false, objects: [] })).toEqual({
    shown: false,
  });
  expect(() => hostedAttention({ shown: true, objects: {} })).toThrow(
    "Builderlab returned invalid attention.",
  );
});
