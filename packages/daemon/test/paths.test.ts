import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basenameOf, containsPath, homeDir, needsShell, openCommand, samePath, toPosix, toRulePath, withinPath } from "../src/paths.ts";
import { notifyCommand } from "../src/notify.ts";
import { PLAYWRIGHT } from "../src/process.ts";

test("PLAYWRIGHT is a script that node runs, not a .cmd file that needs a shell", () => {
  assert.ok(PLAYWRIGHT.endsWith("cli.js"));
  assert.equal(needsShell(PLAYWRIGHT, "win32"), false);
});

for (const [path, name] of [["/a/b", "b"], ["C:\\a\\b", "b"], ["C:/a/b", "b"], ["C:\\a\\b\\", "b"]]) {
  test(`basenameOf ${path}`, () => assert.equal(basenameOf(path), name));
}

for (const [platform, cmd] of [["darwin", "open"], ["win32", "cmd"], ["linux", "xdg-open"]] as const) {
  test(`openCommand on ${platform} uses ${cmd}`, () => assert.equal(openCommand("http://x", platform)[0], cmd));
}

for (const [platform, cmd, want] of [["win32", "claude.cmd", true], ["win32", "claude.exe", false], ["darwin", "claude.cmd", false]] as const) {
  test(`needsShell ${platform} ${cmd}`, () => assert.equal(needsShell(cmd, platform), want));
}

for (const [platform, cmd] of [["darwin", "osascript"], ["win32", "powershell"], ["linux", "notify-send"]] as const) {
  test(`notifyCommand on ${platform} uses ${cmd}`, () => assert.equal(notifyCommand("t", "b", undefined, platform).cmd, cmd));
}

test("notifyCommand on win32 sends the title and body in the environment, so a quote cannot break the script", () => {
  const c = notifyCommand(`it's "done"`, "$(x)", undefined, "win32");
  assert.deepEqual(c.env, { AWB_NOTIFY_TITLE: `it's "done"`, AWB_NOTIFY_BODY: "$(x)" });
  assert.ok(!c.args.join(" ").includes("done"));
});

test("AWB_NOTIFY_CMD wins on every platform", () => {
  assert.deepEqual(notifyCommand("t", "b", "/my/cmd", "win32"), { cmd: "/my/cmd", args: ["t", "b"] });
});

test("homeDir is the home folder of the user", () => {
  assert.ok(homeDir().length > 0);
});

for (const [platform, a, b, want] of [
  ["win32", "C:\\Users\\Me\\.awb", "c:\\users\\me\\.AWB", true],
  ["win32", "C:\\a", "C:\\b", false],
  ["darwin", "/Users/me/.awb", "/Users/ME/.awb", false],
  ["darwin", "/Users/me/.awb", "/Users/me/.awb", true],
] as const) {
  test(`samePath ${platform} ${a} ${b}`, () => assert.equal(samePath(a, b, platform), want));
}

test("containsPath is true for a file below the folder, and false for the folder or a sibling", () => {
  assert.equal(containsPath("/a/b", "/a/b/c.txt"), true);
  assert.equal(containsPath("/a/b", "/a/b/c/d.txt"), true);
  assert.equal(containsPath("/a/b", "/a/b"), false);
  assert.equal(containsPath("/a/b", "/a/bc/d.txt"), false);
  assert.equal(containsPath("/a/b", "/a/c/d.txt"), false);
});

test("withinPath is true for the folder itself and for a file below it", () => {
  assert.equal(withinPath("/h/Klaviyo/Repos", "/h/Klaviyo/Repos"), true);
  assert.equal(withinPath("/h/Klaviyo/Repos", "/h/Klaviyo/Repos/app/src"), true);
  assert.equal(withinPath("/h/Klaviyo/Repos", "/h/Klaviyo/Reposx"), false);
});

test("toRulePath writes Windows drive paths the way Claude permission rules match them", () => {
  assert.equal(toRulePath("C:\\Users\\me\\.awb", "win32"), "/c/Users/me/.awb");
  assert.equal(toRulePath("/Users/me/.awb", "darwin"), "/Users/me/.awb");
});

test("toPosix turns every backslash into a slash", () => {
  assert.equal(toPosix("C:\\a\\b\\c.ts"), "C:/a/b/c.ts");
  assert.equal(toPosix("a/b/c.ts"), "a/b/c.ts");
});

test("no file outside paths.ts reads process.platform or os.homedir", () => {
  const files = execFileSync("git", ["ls-files", "packages/*/src/*.ts", "packages/*/test/*.ts", "e2e/*.ts"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
    .filter((f) => f !== "packages/daemon/src/paths.ts" && f !== "packages/daemon/test/paths.test.ts");
  const platform = "process" + ".platform";
  const home = "homedir" + "(";
  const bad = files.flatMap((f) => {
    const lines = readFileSync(f, "utf8").split("\n");
    return lines.flatMap((l, i) => (l.includes(platform) || l.includes(home) ? [`${f}:${i + 1}`] : []));
  });
  assert.deepEqual(bad, []);
});

test("every spawn, spawnSync, execFile and execFileSync call in src passes windowsHide, unless it shares the terminal", () => {
  const files = execFileSync("git", ["ls-files", "packages/*/src/*.ts"], { encoding: "utf8" }).split("\n").filter(Boolean);
  const bad = files.flatMap((f) => {
    const lines = readFileSync(f, "utf8").split("\n");
    return lines.flatMap((l, i) => {
      if (!/\b(spawn|spawnSync|execFile|execFileSync)\(/.test(l) || l.startsWith("import ")) return [];
      const call = lines.slice(i, i + 8).join(" ");
      return /windowsHide|\.\.\.hide|stdio: "inherit"/.test(call) ? [] : [`${f}:${i + 1}`];
    });
  });
  assert.deepEqual(bad, []);
});
