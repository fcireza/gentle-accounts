import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { ProfileStore } from "../src/store.ts";
import { COMMAND_FLOWS } from "../src/index.ts";
import { rpcMenuAvailable, runRpcMenu } from "../src/menu/rpc.ts";

/** Scripted dialogs: each select/input answer is consumed in order (undefined = cancelled). */
function fakeCtx(selects: (string | undefined)[], inputs: (string | undefined)[], confirm = true) {
  const notes: string[] = [];
  const asked: { select: string[]; options: string[][]; input: string[]; confirm: string[] } = { select: [], options: [], input: [], confirm: [] };
  const ctx = {
    hasUI: true,
    mode: "rpc",
    ui: {
      notify: (m: string) => void notes.push(m),
      select: async (title: string, options: string[]) => (asked.select.push(title), asked.options.push(options), selects.shift()),
      input: async (title: string) => (asked.input.push(title), inputs.shift()),
      confirm: async (title: string, message: string) => (asked.confirm.push(`${title}|${message}`), confirm),
    },
  } as unknown as ExtensionCommandContext;
  return { ctx, notes, asked };
}

async function run(selects: (string | undefined)[], inputs: (string | undefined)[] = [], confirm = true) {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-"));
  const store = new ProfileStore(dir);
  store.create("work");
  store.create("extra");
  store.setCurrent("work");
  const { ctx, notes, asked } = fakeCtx(selects, inputs, confirm);
  const switched: string[] = [];
  await runRpcMenu(ctx, {
    context: () => ({ store, liveAuthPath: join(dir, "live-credentials") }),
    flows: { ...COMMAND_FLOWS, switchTo: async (_c, _s, _l, target) => void switched.push(target) },
    refreshStatus: async () => {},
  });
  return { store, notes, switched, asked };
}

test("rpcMenuAvailable is only true for a UI host in rpc mode", () => {
  assert.equal(rpcMenuAvailable({ hasUI: true, mode: "rpc" }), true);
  assert.equal(rpcMenuAvailable({ hasUI: true, mode: "tui" }), false);
  assert.equal(rpcMenuAvailable({ hasUI: false, mode: "rpc" }), false);
});

test("the rpc menu creates, switches and renames through dialogs only", async () => {
  const r = await run(["New profile", "Switch profile", "personal", "Rename profile", "personal", undefined], ["personal", "home"]);
  assert.deepEqual(r.store.list().sort(), ["extra", "home", "work"]);
  assert.deepEqual(r.switched, ["personal"]);
  assert.ok(r.notes.some((n) => n.includes('Renamed profile "personal" to "home"')), r.notes.join("|"));
});

test("cancelling the first dialog closes the menu without changes", async () => {
  const r = await run([undefined]);
  assert.deepEqual(r.store.list(), ["extra", "work"]);
  assert.deepEqual(r.notes, []);
});

test("Show Claude login command prints the hint for the chosen profile", async () => {
  const r = await run(["Show Claude login command", "work (active)", undefined]);
  assert.match(r.notes[0], /To log profile "work" into Claude Code/);
});

test("Delete profile removes the chosen profile only after the confirmation", async () => {
  const r = await run(["Delete profile", "extra", undefined]);
  assert.deepEqual(r.store.list(), ["work"]);
  assert.ok(r.notes.some((n) => n === 'Deleted profile "extra".'), r.notes.join("|"));
});

test("a declined Delete profile confirmation leaves every profile in place", async () => {
  const r = await run(["Delete profile", "extra", undefined], [], false);
  assert.deepEqual(r.store.list(), ["extra", "work"]);
  assert.ok(r.notes.includes("Delete cancelled."), r.notes.join("|"));
});

/** The desktop app starts every tab with GENTLE_SHELL_INTERACTIVE_HOST and keeps its language in its own settings file. */
async function inDesktop<T>(language: string, body: () => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-app-"));
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ interfaceLanguage: language }));
  const before = { host: process.env.GENTLE_SHELL_INTERACTIVE_HOST, data: process.env.GENTLE_SHELL_GPUI_DATA_DIR };
  process.env.GENTLE_SHELL_INTERACTIVE_HOST = "1";
  process.env.GENTLE_SHELL_GPUI_DATA_DIR = dir;
  try {
    return await body();
  } finally {
    for (const [key, value] of [["GENTLE_SHELL_INTERACTIVE_HOST", before.host], ["GENTLE_SHELL_GPUI_DATA_DIR", before.data]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("in the desktop app set to Spanish the dialogs, the messages and the login hint are in Spanish", async () => {
  const r = await inDesktop("es", () => run(["Eliminar perfil", "extra", "Mostrar comando de login de Claude", "work (activo)", undefined]));
  assert.equal(r.asked.select[0], "Cuentas (activo: work)");
  assert.deepEqual(r.asked.options[0], ["Cambiar de perfil", "Nuevo perfil", "Renombrar perfil", "Eliminar perfil", "Mostrar comando de login de Claude"]);
  assert.deepEqual(r.asked.options[1], ["extra", "work (activo)"]);
  assert.match(r.asked.confirm[0], /^Eliminar perfil\|¿Eliminar el perfil "extra"/);
  assert.equal(r.notes[0], 'Perfil "extra" eliminado.');
  assert.match(r.notes[1], /^Para iniciar sesión del perfil "work" en Claude Code/);
  assert.match(r.notes[1], /ejecuta \/gentle-accounts current para ver la cuenta\.$/);
  assert.deepEqual(r.store.list(), ["work"]);
});

test("in the desktop app set to English, or with no language saved, the texts stay in English", async () => {
  for (const language of ["en", ""]) {
    const r = await inDesktop(language, () => run(["Delete profile", "extra", undefined]));
    assert.equal(r.asked.select[0], "Accounts (active: work)");
    assert.equal(r.notes[0], 'Deleted profile "extra".');
  }
});

test("a Spanish answer is matched by action, so the menu works in either language", async () => {
  const r = await inDesktop("es", () => run(["Nuevo perfil", "Cambiar de perfil", "extra", undefined], ["nuevo"]));
  assert.deepEqual(r.store.list().sort(), ["extra", "nuevo", "work"]);
  assert.deepEqual(r.switched, ["extra"]);
  assert.match(r.notes[0], /^Perfil "nuevo" creado\. Cambia con \/gentle-accounts nuevo/);
});

test("the menu looks the language up again on each round, but keeps one language inside a round", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-app-"));
  const settings = join(dir, "settings.json");
  writeFileSync(settings, JSON.stringify({ interfaceLanguage: "es" }));
  const agentDir = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-"));
  const store = new ProfileStore(agentDir);
  store.create("work");
  store.setCurrent("work");
  const before = { host: process.env.GENTLE_SHELL_INTERACTIVE_HOST, data: process.env.GENTLE_SHELL_GPUI_DATA_DIR };
  process.env.GENTLE_SHELL_INTERACTIVE_HOST = "1";
  process.env.GENTLE_SHELL_GPUI_DATA_DIR = dir;
  const rounds: { title: string; options: string[] }[] = [];
  const ctx = {
    hasUI: true,
    mode: "rpc",
    ui: {
      notify: () => {},
      confirm: async () => true,
      // Round 1 picks "New profile" and the app language changes while its input is open; round 2 then cancels.
      select: async (title: string, options: string[]) => (rounds.push({ title, options }), rounds.length === 1 ? options[1] : undefined),
      input: async () => (writeFileSync(settings, JSON.stringify({ interfaceLanguage: "en" })), undefined),
    },
  } as unknown as ExtensionCommandContext;
  try {
    await runRpcMenu(ctx, { context: () => ({ store, liveAuthPath: join(agentDir, "live-credentials") }), flows: { ...COMMAND_FLOWS, switchTo: async () => {} }, refreshStatus: async () => {} });
  } finally {
    for (const [key, value] of [["GENTLE_SHELL_INTERACTIVE_HOST", before.host], ["GENTLE_SHELL_GPUI_DATA_DIR", before.data]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  assert.equal(rounds[0].title, "Cuentas (activo: work)");
  assert.deepEqual(rounds[0].options, ["Cambiar de perfil", "Nuevo perfil", "Renombrar perfil", "Eliminar perfil", "Mostrar comando de login de Claude"]);
  assert.equal(rounds[1].title, "Accounts (active: work)");
  assert.deepEqual(rounds[1].options, ["Switch profile", "New profile", "Rename profile", "Delete profile", "Show Claude login command"]);
});
