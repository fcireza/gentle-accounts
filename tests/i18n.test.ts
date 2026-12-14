import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MESSAGES, commandName, interfaceLanguage, t } from "../src/i18n.ts";
import { ProfileStore } from "../src/store.ts";
import { renameProfile } from "../src/rename.ts";
import { switchFlow } from "../src/index.ts";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function desktopEnv(settings: string | undefined) {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-"));
  if (settings !== undefined) writeFileSync(join(dir, "settings.json"), settings);
  return { GENTLE_SHELL_INTERACTIVE_HOST: "1", GENTLE_SHELL_GPUI_DATA_DIR: dir } as NodeJS.ProcessEnv;
}

test("every message has both languages with the same placeholders", () => {
  for (const [key, { en, es }] of Object.entries(MESSAGES)) {
    assert.ok(en.length > 0 && es.length > 0, key);
    assert.deepEqual(placeholders(es), placeholders(en), key);
  }
});

test("outside the desktop app the language is English whatever the app settings say", () => {
  const env = desktopEnv('{"interfaceLanguage":"es"}');
  delete env.GENTLE_SHELL_INTERACTIVE_HOST;
  assert.equal(interfaceLanguage(env), "en");
  assert.equal(commandName(env), "/gentle:accounts");
});

test("inside the desktop app the language follows interfaceLanguage and falls back to English", () => {
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"es"}')), "es");
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"en"}')), "en");
  assert.equal(interfaceLanguage(desktopEnv("{}")), "en");
  assert.equal(interfaceLanguage(desktopEnv("not json")), "en");
  assert.equal(interfaceLanguage(desktopEnv(undefined)), "en");
});

test("the desktop calls the command by its alias, because /gentle:accounts is blocked there", () => {
  assert.equal(commandName(desktopEnv("{}")), "/gentle-accounts");
});

test("t fills placeholders once, keeps unknown ones and never expands a value that looks like one", () => {
  assert.equal(t("missingProfile", { name: "{name}" }, "en"), 'Profile "{name}" does not exist.');
  assert.equal(t("missingProfile", { name: "work" }, "es"), 'El perfil "work" no existe.');
  assert.equal(t("missingProfile", {}, "en"), 'Profile "{name}" does not exist.');
});

test("the data dir of the app follows the platform when GENTLE_SHELL_GPUI_DATA_DIR is not set", () => {
  const home = mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-home-"));
  const dir = join(home, "Library", "Application Support", "gentle-shell-gpui");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "settings.json"), '{"interfaceLanguage":"es"}');
  assert.equal(interfaceLanguage({ GENTLE_SHELL_INTERACTIVE_HOST: "1" } as NodeJS.ProcessEnv, "darwin", home), "es");
});

test("a regional Spanish value such as es-MX is Spanish, and an unknown language is English", () => {
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"es-MX"}')), "es");
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":"fr"}')), "en");
  assert.equal(interfaceLanguage(desktopEnv('{"interfaceLanguage":42}')), "en");
});

test("the data dir of the app on Windows and Linux", () => {
  for (const [platform, env, rel] of [
    ["win32", { APPDATA: "APPDATA_DIR" }, ["APPDATA_DIR", "gentle-shell-gpui"]],
    ["linux", { XDG_DATA_HOME: "XDG_DIR" }, ["XDG_DIR", "gentle-shell-gpui"]],
    ["linux", {}, [".local", "share", "gentle-shell-gpui"]],
  ] as const) {
    const home = mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-os-"));
    const base = rel[0] === "APPDATA_DIR" || rel[0] === "XDG_DIR" ? mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-base-")) : home;
    const e = { GENTLE_SHELL_INTERACTIVE_HOST: "1", ...Object.fromEntries(Object.entries(env).map(([k]) => [k, base])) } as NodeJS.ProcessEnv;
    const dir = join(base, ...rel.filter((p) => p !== "APPDATA_DIR" && p !== "XDG_DIR"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "settings.json"), '{"interfaceLanguage":"es"}');
    assert.equal(interfaceLanguage(e, platform, home), "es", `${platform} ${JSON.stringify(env)}`);
  }
});

test("in Spanish the store refusals, the rename messages and the switch messages are Spanish", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-i18n-flows-"));
  const store = new ProfileStore(dir);
  store.create("work");
  store.create("other");
  store.setCurrent("work");
  const es = desktopEnv('{"interfaceLanguage":"es"}');
  const saved = { host: process.env.GENTLE_SHELL_INTERACTIVE_HOST, data: process.env.GENTLE_SHELL_GPUI_DATA_DIR };
  process.env.GENTLE_SHELL_INTERACTIVE_HOST = "1";
  process.env.GENTLE_SHELL_GPUI_DATA_DIR = es.GENTLE_SHELL_GPUI_DATA_DIR;
  try {
    assert.equal(renameProfile(store, "missing", "x", { env: {} }).message, 'El perfil "missing" no existe.');
    assert.equal(renameProfile(store, "work", "work", { env: {} }).message, "El nuevo nombre es el mismo que el actual.");
    assert.equal(renameProfile(store, "work", "other", { env: {} }).message, 'El perfil "other" ya existe.');
    assert.throws(() => store.create("BAD"), /Nombre de perfil no válido "BAD"/);
    const notes: string[] = [];
    const ctx = { isIdle: () => false } as unknown as ExtensionCommandContext;
    await switchFlow({ ctx, store, liveAuthPath: join(dir, "live"), target: "other", report: (m) => void notes.push(m), refreshStatus: async () => {} });
    assert.deepEqual(notes, ["Espera a que termine el turno actual antes de cambiar de perfil."]);
    const idle = { isIdle: () => true } as unknown as ExtensionCommandContext;
    await switchFlow({ ctx: idle, store, liveAuthPath: join(dir, "live"), target: "work", report: (m) => void notes.push(m), refreshStatus: async () => {} });
    assert.equal(notes[1], 'Ya estás en el perfil "work".');
  } finally {
    for (const [key, value] of [["GENTLE_SHELL_INTERACTIVE_HOST", saved.host], ["GENTLE_SHELL_GPUI_DATA_DIR", saved.data]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
