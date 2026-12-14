import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { MESSAGES, commandName, interfaceLanguage, isDesktopHost, t } from "../src/i18n.ts";
import { renameProfile } from "../src/rename.ts";
import { switchFlow } from "../src/index.ts";
import { ProfileStore } from "../src/store.ts";
import { desktopEnv, inDesktop, rpcArgv } from "./helpers/desktop.ts";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const ES = '{"interfaceLanguage":"es"}';
const RPC = rpcArgv();

test("every message has both languages with the same placeholders", () => {
  for (const [key, { en, es }] of Object.entries(MESSAGES)) {
    assert.ok(en.length > 0 && es.length > 0, key);
    assert.deepEqual(placeholders(es), placeholders(en), key);
  }
});

test("the desktop is a Pi RPC backend that carries the app's marker, and nothing else", () => {
  const marker = { GENTLE_SHELL_INTERACTIVE_HOST: "1" } as NodeJS.ProcessEnv;
  assert.equal(isDesktopHost(marker, ["node", "cli.js", "--mode", "rpc", "--no-session"]), true);
  assert.equal(isDesktopHost(marker, ["node", "cli.js", "--mode=rpc"]), true);
  // The marker alone is inherited by every process an agent starts, the gentle-accounts CLI included.
  assert.equal(isDesktopHost(marker, ["node", "gentle-accounts.mjs", "create", "work"]), false);
  assert.equal(isDesktopHost(marker, ["node", "cli.js", "--mode", "json"]), false);
  assert.equal(isDesktopHost(marker, ["node", "cli.js", "--mode"]), false);
  // The command line alone is not the desktop either (a plain `pi --mode rpc`).
  assert.equal(isDesktopHost({} as NodeJS.ProcessEnv, RPC), false);
});

test("outside the desktop app the language is English whatever the app settings say", () => {
  const env = desktopEnv(ES);
  assert.equal(interfaceLanguage(env, { argv: ["node", "gentle-accounts.mjs"] }), "en");
  assert.equal(commandName(env, ["node", "gentle-accounts.mjs"]), "/gentle:accounts");
  delete env.GENTLE_SHELL_INTERACTIVE_HOST;
  assert.equal(interfaceLanguage(env, { argv: RPC }), "en");
});

test("inside the desktop app the language follows interfaceLanguage and falls back to English", () => {
  assert.equal(interfaceLanguage(desktopEnv(ES), { argv: RPC }), "es");
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"en"}'), { argv: RPC }), "en");
  assert.equal(interfaceLanguage(desktopEnv("{}"), { argv: RPC }), "en");
  assert.equal(interfaceLanguage(desktopEnv("not json"), { argv: RPC }), "en");
  assert.equal(interfaceLanguage(desktopEnv(undefined), { argv: RPC }), "en");
});

test("a regional Spanish value such as es-MX is Spanish, and an unknown language is English", () => {
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"es-MX"}'), { argv: RPC }), "es");
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"fr"}'), { argv: RPC }), "en");
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":42}'), { argv: RPC }), "en");
});

test("the desktop calls the command by its alias, because /gentle:accounts is blocked there", () => {
  assert.equal(commandName(desktopEnv("{}"), RPC), "/gentle-accounts");
});

test("t fills placeholders once, keeps unknown ones and never expands a value that looks like one", () => {
  assert.equal(t("missingProfile", { name: "{name}" }, "en"), 'Profile "{name}" does not exist.');
  assert.equal(t("missingProfile", { name: "work" }, "es"), 'El perfil "work" no existe.');
  assert.equal(t("missingProfile", {}, "en"), 'Profile "{name}" does not exist.');
});

/** Where the app keeps its data on each platform, as the path segments below the base the case names. */
const DATA_DIRS = [
  { name: "GENTLE_SHELL_GPUI_DATA_DIR wins", platform: "linux", env: (base: string) => ({ GENTLE_SHELL_GPUI_DATA_DIR: join(base, "custom") }), segments: ["custom"] },
  { name: "macOS", platform: "darwin", env: () => ({}), segments: ["Library", "Application Support", "gentle-shell-gpui"] },
  { name: "Windows with APPDATA", platform: "win32", env: (base: string) => ({ APPDATA: join(base, "roaming") }), segments: ["roaming", "gentle-shell-gpui"] },
  { name: "Windows without APPDATA", platform: "win32", env: () => ({}), segments: ["AppData", "Roaming", "gentle-shell-gpui"] },
  { name: "Linux with XDG_DATA_HOME", platform: "linux", env: (base: string) => ({ XDG_DATA_HOME: join(base, "xdg") }), segments: ["xdg", "gentle-shell-gpui"] },
  { name: "Linux without XDG_DATA_HOME", platform: "linux", env: () => ({}), segments: [".local", "share", "gentle-shell-gpui"] },
] as const;

for (const { name, platform, env, segments } of DATA_DIRS) {
  test(`the app data folder: ${name}`, () => {
    const home = mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-home-"));
    const dir = join(home, ...segments);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "settings.json"), ES);
    const processEnv = { GENTLE_SHELL_INTERACTIVE_HOST: "1", ...env(home) } as NodeJS.ProcessEnv;
    assert.equal(interfaceLanguage(processEnv, { platform, home, argv: RPC }), "es");
  });
}

function profiles() {
  const store = new ProfileStore(mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-flows-")));
  store.create("work");
  store.create("other");
  store.setCurrent("work");
  return store;
}

test("in Spanish the store refusals are Spanish", () =>
  inDesktop("es", () => {
    assert.throws(() => profiles().create("BAD"), /Nombre de perfil no válido "BAD"/);
    assert.throws(() => profiles().create("work"), /El perfil "work" ya existe\./);
  }));

test("in Spanish the rename refusals are Spanish", () =>
  inDesktop("es", () => {
    const store = profiles();
    assert.equal(renameProfile(store, "missing", "x", { env: {} }).message, 'El perfil "missing" no existe.');
    assert.equal(renameProfile(store, "work", "work", { env: {} }).message, "El nuevo nombre es el mismo que el actual.");
    assert.equal(renameProfile(store, "work", "other", { env: {} }).message, 'El perfil "other" ya existe.');
  }));

test("in Spanish a successful rename of the current profile says so in Spanish", () =>
  inDesktop("es", () => {
    const result = renameProfile(profiles(), "work", "office", { env: {} });
    assert.equal(result.message, 'Perfil "work" renombrado a "office". Las demás sesiones abiertas que lo usan mantienen la ruta anterior hasta que cambien de perfil o se reinicien.');
  }));

test("in Spanish the switch messages are Spanish", () =>
  inDesktop("es", async () => {
    const store = profiles();
    const run = async (idle: boolean, target: string) => {
      const notes: string[] = [];
      const ctx = { isIdle: () => idle } as unknown as ExtensionCommandContext;
      await switchFlow({ ctx, store, liveAuthPath: join(tmpdir(), "gentle-accounts-i18n-live"), target, report: (m) => void notes.push(m), refreshStatus: async () => {} });
      return notes;
    };
    assert.deepEqual(await run(false, "other"), ["Espera a que termine el turno actual antes de cambiar de perfil."]);
    assert.deepEqual(await run(true, "work"), ['Ya estás en el perfil "work".']);
  }));
