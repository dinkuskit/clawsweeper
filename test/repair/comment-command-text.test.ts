import assert from "node:assert/strict";
import test from "node:test";

import {
  commandTextForClawSweeperFastAck,
  extractClawSweeperCommandLine,
} from "../../dist/repair/comment-command-text.js";

test("extractClawSweeperCommandLine reads a live slash command", () => {
  assert.deepEqual(extractClawSweeperCommandLine("/automerge"), {
    trigger: "slash",
    commandText: "automerge",
    rest: "",
    supportsContinuation: false,
  });
  assert.deepEqual(extractClawSweeperCommandLine("/review"), {
    trigger: "slash",
    commandText: "review",
    rest: "",
    supportsContinuation: false,
  });
});

test("extractClawSweeperCommandLine ignores copyable commands inside fenced blocks", () => {
  const body = [
    "Codex review: needs changes before merge.",
    "",
    "<details>",
    "<summary>Copy recommended automerge instruction</summary>",
    "",
    "```text",
    "@clawsweeper automerge",
    "",
    "Special instructions:",
    "Only expose structured content to the model.",
    "```",
    "</details>",
  ].join("\n");

  assert.equal(extractClawSweeperCommandLine(body), null);
  assert.equal(commandTextForClawSweeperFastAck(body), "");
});

test("extractClawSweeperCommandLine ignores slash commands inside backtick and tilde fences", () => {
  assert.equal(
    extractClawSweeperCommandLine(["Example:", "```", "/automerge", "```"].join("\n")),
    null,
  );
  assert.equal(
    extractClawSweeperCommandLine(["Example:", "~~~", "/review", "~~~"].join("\n")),
    null,
  );
  assert.equal(
    extractClawSweeperCommandLine(["```js", "/clawsweeper status", "```"].join("\n")),
    null,
  );
});

test("extractClawSweeperCommandLine still finds a live command outside fences", () => {
  const afterFence = [
    "Example:",
    "```text",
    "@clawsweeper automerge",
    "```",
    "",
    "@clawsweeper review",
  ].join("\n");
  assert.deepEqual(extractClawSweeperCommandLine(afterFence), {
    trigger: "mention",
    commandText: "review",
    rest: "",
    supportsContinuation: true,
  });

  const beforeFence = ["/review", "", "```", "/automerge", "```"].join("\n");
  assert.deepEqual(extractClawSweeperCommandLine(beforeFence), {
    trigger: "slash",
    commandText: "review",
    rest: "",
    supportsContinuation: false,
  });
});

test("extractClawSweeperCommandLine ignores commands in an unclosed fence", () => {
  assert.equal(extractClawSweeperCommandLine(["```", "/automerge"].join("\n")), null);
});

test("commandTextForClawSweeperFastAck does not ack a fenced re-review example", () => {
  assert.equal(commandTextForClawSweeperFastAck(["Docs:", "```", "/review", "```"].join("\n")), "");
  assert.equal(commandTextForClawSweeperFastAck("/review"), "review");
});
