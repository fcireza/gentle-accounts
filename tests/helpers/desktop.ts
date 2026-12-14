import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RPC_ARGV = ["--mode", "rpc"] as const;

/** A data folder of the desktop app with the given `settings.json` text (none when `settings` is undefined). */
export function appDataDir(settings?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-app-"));
  if (settings !== undefined) writeFileSync(join(dir, "settings.json"), settings);
  return dir;
}

/** The environment of the desktop app's backend: its marker and its data folder. */
export function desktopEnv(settings?: string): NodeJS.ProcessEnv {
  return { GENTLE_SHELL_INTERACTIVE_HOST: "1", GENTLE_SHELL_GPUI_DATA_DIR: appDataDir(settings) } as NodeJS.ProcessEnv;
}

/** `--mode rpc` appended to a command line: what the desktop's Pi process is started with. */
export const rpcArgv = (argv: readonly string[] = ["node", "cli.js"]): string[] => [...argv, ...RPC_ARGV];

/**
 * Runs `body` as the desktop app's backend: the marker, the data folder with `interfaceLanguage` saved (none when
 * `language` is undefined) and `--mode rpc` on the command line. The process state is restored afterwards.
 */
export async function inDesktop<T>(language: string | undefined, body: (dataDir: string) => Promise<T> | T): Promise<T> {
  const dataDir = appDataDir(language === undefined ? undefined : JSON.stringify({ interfaceLanguage: language }));
  const saved = { host: process.env.GENTLE_SHELL_INTERACTIVE_HOST, data: process.env.GENTLE_SHELL_GPUI_DATA_DIR, argv: process.argv };
  process.env.GENTLE_SHELL_INTERACTIVE_HOST = "1";
  process.env.GENTLE_SHELL_GPUI_DATA_DIR = dataDir;
  process.argv = rpcArgv(saved.argv);
  try {
    return await body(dataDir);
  } finally {
    process.argv = saved.argv;
    for (const [key, value] of [["GENTLE_SHELL_INTERACTIVE_HOST", saved.host], ["GENTLE_SHELL_GPUI_DATA_DIR", saved.data]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
