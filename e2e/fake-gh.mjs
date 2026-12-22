#!/usr/bin/env node
const [cmd, sub] = process.argv.slice(2);
const thread = (isResolved, path, line, login, body) => ({ isResolved, path, line, originalLine: line, comments: { nodes: [{ body, url: "https://github.com/acme/app/pull/1#discussion_r" + line, author: { login } }] } });
if (cmd === "pr" && sub === "view") console.log(JSON.stringify({ headRefOid: "b".repeat(40) }));
else if (cmd === "api" && sub === "graphql")
  console.log(
    JSON.stringify({
      data: { repository: { pullRequest: { reviewThreads: { nodes: [thread(true, "src/a.py", 10, "rev-one", "The page count is off by one"), thread(false, "src/b.py", 4, "rev-two", "Check the empty name")] } } } },
    }),
  );
else {
  console.error("fake gh: no answer for " + process.argv.slice(2).join(" "));
  process.exit(1);
}
