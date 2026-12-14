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

it("reads Builderlab's attention, leaving out objects that fail their checks", () => {
  expect(
    hostedAttention({
      shown: true,
      update_required: false,
      objects: [
        { slug: "interest/digest", value_json: JSON.stringify(interest) },
        {
          slug: "watch/daily",
          value_json: JSON.stringify(timer),
          // Proto JSON sends int64 as a string.
          timer: { status: "armed", used: "2", next_due_at: "1767398400000" },
        },
        { slug: "watch/bad", value_json: JSON.stringify({ type: "nope" }) },
        { slug: "watch/broken", value_json: "{" },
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

it("reads whether Builderlab shows attention, and asks to update", () => {
  expect(hostedAttention({})).toEqual({ shown: false });
  expect(hostedAttention({ shown: true, update_required: true })).toEqual({
    shown: true,
    updateRequired: true,
  });
  expect(() => hostedAttention({ shown: true, objects: {} })).toThrow(
    "Builderlab returned invalid attention.",
  );
});
