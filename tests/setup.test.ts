import { test } from "node:test";
import assert from "node:assert/strict";
import { lengthNote } from "../lib/types";

test("each length option on Setup shows its own questions and time", () => {
  assert.equal(lengthNote("short"), "3\u00a0questions, 10–\u206015\u00a0min");
  assert.equal(lengthNote("standard"), "5\u00a0questions, 15–\u206025\u00a0min");
});
