import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeReason } from "../src/merge-route.ts";

const pr = (over = {}) => ({ state: "OPEN", isDraft: false, mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: null, statusCheckRollup: [], ...over });

for (const [over, want] of [
  [{}, null],
  [{ isDraft: true, mergeStateStatus: "DRAFT" }, null],
  [{ statusCheckRollup: [{ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "FAILURE" }] }, "the check lint failed"],
  [{ statusCheckRollup: [{ __typename: "StatusContext", context: "ci/build", state: "ERROR" }] }, "the check ci/build failed"],
  [{ statusCheckRollup: [{ __typename: "CheckRun", name: "test", status: "IN_PROGRESS", conclusion: null }] }, "the check test still runs"],
  [{ reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED" }, "the PR needs an approving review"],
  [{ mergeable: "CONFLICTING" }, "the PR has merge conflicts with its base"],
  [{ state: "MERGED" }, "the PR is merged"],
] as const) {
  test(`mergeReason: ${JSON.stringify(over)} gives ${want}`, () => assert.equal(mergeReason(pr(over) as any), want));
}
