#!/usr/bin/env node
setTimeout(() => {
  const findings = [
    { file: "src/b.py", line: 4, severity: "nit", summary: "The empty name is not checked", failure: "name='' gives a blank row", alternative: "Return early when the name is empty", real: false },
    { file: "src/c.py", line: 7, severity: "important", summary: "The retry has no limit", failure: "a down server gives an endless loop", alternative: "Stop after 3 tries", real: true },
  ];
  console.log("```json\n" + JSON.stringify(findings) + "\n```");
}, 3000);
