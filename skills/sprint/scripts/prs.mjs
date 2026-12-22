#!/usr/bin/env node
import { execFileSync } from "node:child_process";

const d = new Date();
d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
const monday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const gh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const REVIEW = { APPROVED: "Approved", CHANGES_REQUESTED: "Changes requested", REVIEW_REQUIRED: "Review required" };

console.log(`## My PRs this week (since ${monday})`);
let prs;
try {
  prs = JSON.parse(gh(["search", "prs", "--author", "@me", "--updated", `>=${monday}`, "--limit", "100", "--json", "title,url,state,isDraft"]) || "[]");
} catch {
  console.log("- gh search failed");
  process.exit(0);
}

const review = (p) => {
  let r = p.reviewDecision;
  if (r === undefined) {
    try { r = gh(["pr", "view", p.url, "--json", "reviewDecision", "-q", ".reviewDecision"]).trim(); } catch { r = ""; }
  }
  return REVIEW[r] ?? (r || "No review");
};

const groups = { open: [], merged: [], closed: [] };
for (const p of prs) {
  const s = String(p.state).toLowerCase();
  (groups[s] ?? groups.closed).push(p);
}
for (const [name, list] of Object.entries(groups)) {
  console.log(`\n### ${name[0].toUpperCase()}${name.slice(1)} (${list.length})`);
  if (!list.length) console.log("- none");
  for (const p of list) console.log(`- ${p.title} ${p.url} review=${review(p)}${p.isDraft ? " draft" : ""}`);
}
