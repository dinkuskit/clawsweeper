import assert from "node:assert/strict";
import test from "node:test";

import {
  sortStable,
  sortStableCodeUnit,
  stableJson,
  stableJsonCodeUnit,
} from "../dist/stable-json.js";

test("code-unit stable JSON canonicalizes nested object keys without locale state", () => {
  assert.equal(
    stableJsonCodeUnit({
      I: { changedFiles: 1, checksDigest: "a" },
      i: { checksDigest: "b", changedFiles: 2 },
      "\u0130": [{ checksDigest: "c", changedFiles: 3 }],
      "\u0131": [{ changedFiles: 4, checksDigest: "d" }],
    }),
    '{"I":{"changedFiles":1,"checksDigest":"a"},"i":{"changedFiles":2,"checksDigest":"b"},"\u0130":[{"changedFiles":3,"checksDigest":"c"}],"\u0131":[{"changedFiles":4,"checksDigest":"d"}]}',
  );
});

test("single-pass stable JSON matches sortStable serialization across edge cases", () => {
  const sample = {
    z: [1, undefined, Number.NaN, Number.POSITIVE_INFINITY, null, true, false, 'a"b\\c'],
    a: {
      "10": "ten",
      "2": "two",
      "0": "zero",
      b: undefined,
      a: "first",
      c: () => "ignored",
    },
    emptyObj: {},
    emptyArr: [],
    withOwnToJson: {
      b: 1,
      a: 2,
      toJSON() {
        return { custom: true };
      },
    },
  };

  assert.equal(stableJson(sample), JSON.stringify(sortStable(sample)));
  assert.equal(stableJsonCodeUnit(sample), JSON.stringify(sortStableCodeUnit(sample)));
  assert.equal(stableJson(undefined), JSON.stringify(sortStable(undefined)));
  assert.equal(stableJsonCodeUnit(null), "null");
});
