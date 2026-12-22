import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../../repos/fender-jest-proof.sh", import.meta.url));

const YARN = `#!/bin/sh
if [ "$1" = "node" ]; then echo /stub/jest-junit.js; exit 0; fi
config=""
prev=""
for a in "$@"; do
  [ "$prev" = "--config" ] && config="$a"
  prev="$a"
done
echo "$config" >> "$YARN_LOG"
printf '<testcase name="C1: x" file="proof/c1.test.ts"/>' > "$JEST_JUNIT_OUTPUT_FILE"
exit 0
`;

function tree() {
  const root = mkdtempSync(join(tmpdir(), "awb-fender-proof-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "yarn"), YARN);
  execFileSync("chmod", ["+x", join(bin, "yarn")]);
  for (const pkg of ["client/one", "client/two"]) {
    mkdirSync(join(root, pkg), { recursive: true });
    writeFileSync(join(root, pkg, "jest.config.ts"), "export default {};\n");
  }
  mkdirSync(join(root, "proof"), { recursive: true });
  writeFileSync(join(root, "proof", "c1.test.ts"), 'import { a } from "../client/one/src/a";\n');
  writeFileSync(join(root, "proof", "c2.test.ts"), 'import { b } from "../client/two/src/b";\n');
  return { root, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, YARN_LOG: join(root, "yarn.log") } };
}

const runScript = (root: string, env: NodeJS.ProcessEnv, files: string[]) =>
  execFileSync("sh", [script, join(root, "report.xml"), ...files], { cwd: root, env, encoding: "utf8", stdio: "pipe", shell: false } as never) as unknown as string;

test("each test runs the jest config of the package it imports, and the copy folder is removed", () => {
  const { root, env } = tree();
  runScript(root, env, [join(root, "proof", "c1.test.ts"), join(root, "proof", "c2.test.ts")]);
  const log = readFileSync(join(root, "yarn.log"), "utf8").trim().split("\n");
  assert.deepEqual(log, ["client/one/jest.config.ts", "client/two/jest.config.ts"]);
  assert.match(readFileSync(join(root, "report.xml"), "utf8"), /C1: x/);
  assert.equal(existsSync(join(root, "client", "one", "src", "__awb_proof__")), false);
});

test("a test that imports no package uses the package of the changed files", () => {
  const { root, env } = tree();
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: root, encoding: "utf8", stdio: "pipe" });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  git("checkout", "-q", "-b", "feature");
  writeFileSync(join(root, "client", "two", "a.ts"), "export const a = 1;\n");
  git("add", "-A");
  git("commit", "-q", "-m", "change two");
  writeFileSync(join(root, "proof", "c3.test.ts"), 'import { b } from "@klaviyo/two";\n');
  runScript(root, { ...env, AWB_FENDER_BASE: "main" }, [join(root, "proof", "c3.test.ts")]);
  assert.deepEqual(readFileSync(join(root, "yarn.log"), "utf8").trim().split("\n"), ["client/two/jest.config.ts"]);
});

test("a test with no package in its import and no changed file fails with one message", () => {
  const { root, env } = tree();
  writeFileSync(join(root, "proof", "c4.test.ts"), 'import { b } from "@klaviyo/two";\n');
  assert.throws(
    () => runScript(root, { ...env, AWB_FENDER_BASE: "main" }, [join(root, "proof", "c4.test.ts")]),
    (err: { status: number; stderr: string }) => err.status === 2 && /no package for \/.*c4\.test\.ts/.test(err.stderr),
  );
});
