import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { isAbsolute, relative } from "node:path";

export const hide = { windowsHide: true } as const;

export const currentPlatform = (): NodeJS.Platform => process.platform;

export const isWindows = (platform = currentPlatform()) => platform === "win32";

export const homeDir = (): string => homedir();

export const needsShell = (cmd: string, platform = currentPlatform()) => isWindows(platform) && /\.(cmd|bat)$/i.test(cmd);

export const basenameOf = (p: string) => p.split(/[\\/]/).filter(Boolean).at(-1) ?? "";

export const samePath = (a: string, b: string, platform = currentPlatform()) =>
  isWindows(platform) ? a.toLowerCase() === b.toLowerCase() : a === b;

export function containsPath(parent: string, child: string): boolean {
  const r = relative(parent, child);
  return r !== "" && !r.startsWith("..") && !isAbsolute(r);
}

export const withinPath = (parent: string, child: string, platform = currentPlatform()) =>
  samePath(parent, child, platform) || containsPath(parent, child);

export const toRulePath = (p: string, platform = currentPlatform()) =>
  isWindows(platform) ? p.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`) : p;

export const toPosix = (p: string) => p.replaceAll("\\", "/");

export function killTree(pid: number, signal: NodeJS.Signals = "SIGTERM", platform = currentPlatform()) {
  if (isWindows(platform)) {
    execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", ...hide });
  } else {
    process.kill(-pid, signal);
  }
}

export function openCommand(url: string, platform = currentPlatform()): [string, string[]] {
  if (platform === "darwin") return ["open", [url]];
  if (isWindows(platform)) return ["cmd", ["/c", "start", '""', url]];
  return ["xdg-open", [url]];
}

export function commandOf(pid: number, platform = currentPlatform()): string {
  if (isWindows(platform)) {
    return execFileSync("powershell", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: "utf8", ...hide });
  }
  return execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8", ...hide });
}

export function startOf(pid: number, platform = currentPlatform()): string {
  if (isWindows(platform)) {
    return execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToString("o")`], { encoding: "utf8", ...hide });
  }
  return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", ...hide });
}
