import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MESSAGES, commandName, interfaceLanguage, t } from "../src/i18n.ts";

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
