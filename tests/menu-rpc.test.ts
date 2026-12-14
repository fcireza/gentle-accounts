import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { ProfileStore } from "../src/store.ts";
import { COMMAND_FLOWS } from "../src/index.ts";
import { rpcMenuAvailable, runRpcMenu } from "../src/menu/rpc.ts";
import { getShowEmail, setUsageBox, settingsPath } from "../src/settings.ts";
import { inDesktop } from "./helpers/desktop.ts";

const OAUTH = (accountId: string) => ({ type: "oauth", access: "a", refresh: "r", expires: 1, accountId });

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

interface RunOptions {
  inputs?: (string | undefined)[];
  confirm?: boolean;
  /** Profiles besides `work` (the active one). */
  profiles?: string[];
  setup?: (dir: string, store: ProfileStore) => void;
  session?: boolean;
}

async function run(selects: (string | undefined)[], { inputs = [], confirm = true, profiles = ["extra"], setup, session = false }: RunOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-"));
  const home = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-home-"));
  const store = new ProfileStore(dir);
  for (const name of ["work", ...profiles]) store.create(name);
  store.setCurrent("work");
  setup?.(dir, store);
  const { ctx, notes, asked } = fakeCtx(selects, inputs, confirm);
  const switched: string[] = [];
  const refreshed: string[] = [];
  await runRpcMenu(ctx, {
    context: () => ({ store, liveAuthPath: join(dir, "live-credentials"), sharedDir: dir, session: session ? ({} as never) : null }),
    flows: { ...COMMAND_FLOWS, switchTo: async (_c, _s, _l, target) => void switched.push(target) },
    refreshStatus: async () => void refreshed.push("status"),
    homeDir: home,
  });
  return { dir, store, notes, switched, refreshed, asked };
}

test("rpcMenuAvailable is only true for a UI host in rpc mode", () => {
  assert.equal(rpcMenuAvailable({ hasUI: true, mode: "rpc" }), true);
  assert.equal(rpcMenuAvailable({ hasUI: true, mode: "tui" }), false);
  assert.equal(rpcMenuAvailable({ hasUI: false, mode: "rpc" }), false);
});

test("the rpc menu creates, switches and renames through dialogs only", async () => {
  const r = await run(["New profile", "Switch profile", "personal", "Rename profile", "personal", undefined], { inputs: ["personal", "home"] });
  assert.deepEqual(r.store.list().sort(), ["extra", "home", "work"]);
  assert.deepEqual(r.switched, ["personal"]);
  assert.ok(r.notes.some((n) => n.includes('Renamed profile "personal" to "home"')), r.notes.join("|"));
});

test("cancelling the first dialog closes the menu without changes", async () => {
  const r = await run([undefined]);
  assert.deepEqual(r.store.list(), ["extra", "work"]);
  assert.deepEqual(r.notes, []);
});

test("an answer that is not one of the offered actions closes the menu without changes", async () => {
  const r = await run(["no-such-action"]);
  assert.deepEqual(r.store.list(), ["extra", "work"]);
  assert.deepEqual(r.notes, []);
  assert.equal(r.asked.select.length, 1);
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
  const r = await run(["Delete profile", "extra", undefined], { confirm: false });
  assert.deepEqual(r.store.list(), ["extra", "work"]);
  assert.ok(r.notes.includes("Delete cancelled."), r.notes.join("|"));
});

test("Set or clear the default profile toggles the session profile", async () => {
  const r = await run(["Set or clear the default profile", "extra", "Set or clear the default profile", "extra", undefined]);
  assert.deepEqual(r.notes, ['Session profile set to "extra". New sessions start on it.', "Session profile cleared. New sessions start on the last used profile."]);
  assert.equal(r.store.startup(), null);
});

test("Show or hide the email toggles the setting and refreshes the status", async () => {
  const r = await run(["Show or hide the email", "Show or hide the email", undefined]);
  assert.deepEqual(r.notes, ["Email display set to shown. The status bar shows the full email.", "Email display set to hidden. The status bar does not show the email."]);
  assert.equal(getShowEmail(settingsPath(r.dir)), false);
  assert.equal(r.refreshed.length, 2);
});

test("Adopt the detected login is offered only when a login was detected, and creates the profile", async () => {
  const none = await run([undefined]);
  assert.ok(!none.asked.options[0].includes("Adopt the detected login"));
  const withLogin = (dir: string, store: ProfileStore) => {
    writeFileSync(store.authPath("work"), JSON.stringify({ "openai-codex": OAUTH("account-A") }));
    writeFileSync(join(dir, "live-credentials"), JSON.stringify({ "openai-codex": OAUTH("account-B") }));
  };
  const r = await run(["Adopt the detected login", undefined], { inputs: ["codex-b"], setup: withLogin });
  assert.ok(r.asked.options[0].includes("Adopt the detected login"));
  assert.deepEqual(r.asked.input, ["Name for the detected login"]);
  assert.deepEqual(r.notes, ['Adopted the detected login as profile "codex-b".']);
  assert.ok(r.store.list().includes("codex-b"));
  assert.equal(r.refreshed.length, 1);
});

test("a session home never offers to adopt a login", async () => {
  const withLogin = (dir: string, store: ProfileStore) => {
    writeFileSync(store.authPath("work"), JSON.stringify({ "openai-codex": OAUTH("account-A") }));
    writeFileSync(join(dir, "live-credentials"), JSON.stringify({ "openai-codex": OAUTH("account-B") }));
  };
  const r = await run([undefined], { setup: withLogin, session: true });
  assert.ok(!r.asked.options[0].includes("Adopt the detected login"));
});

test("Show the account usage is offered only while the usage box is enabled, and prints the box", async () => {
  const off = await run([undefined], { setup: (dir) => setUsageBox(settingsPath(dir), false) });
  assert.ok(!off.asked.options[0].includes("Show the account usage"));
  const on = await run(["Show the account usage", undefined]);
  assert.ok(on.asked.options[0].includes("Show the account usage"));
  assert.equal(on.notes.length, 1);
  assert.match(on.notes[0], /work/);
});

test("with no profiles the profile actions warn instead of asking", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-"));
  const store = new ProfileStore(dir);
  const { ctx, notes, asked } = fakeCtx(["Switch profile", undefined], []);
  await runRpcMenu(ctx, { context: () => ({ store, liveAuthPath: join(dir, "live-credentials"), sharedDir: dir, session: null }), flows: { ...COMMAND_FLOWS, switchTo: async () => {} }, refreshStatus: async () => {}, homeDir: dir });
  assert.deepEqual(notes, ["No profiles. Create one with New profile."]);
  assert.equal(asked.select.length, 2);
});

test("in the desktop app set to Spanish the dialogs, the messages and the login hint are in Spanish", () =>
  inDesktop("es", async () => {
    const r = await run(["Eliminar perfil", "extra", "Mostrar comando de login de Claude", "work (activo)", undefined]);
    assert.equal(r.asked.select[0], "Cuentas (activo: work)");
    assert.deepEqual(r.asked.options[0], [
      "Cambiar de perfil", "Nuevo perfil", "Renombrar perfil", "Eliminar perfil", "Fijar o quitar el perfil por defecto", "Mostrar u ocultar el correo", "Ver el uso de las cuentas", "Mostrar comando de login de Claude",
    ]);
    assert.deepEqual(r.asked.options[1], ["extra", "work (activo)"]);
    assert.match(r.asked.confirm[0], /^Eliminar perfil\|¿Eliminar el perfil "extra"/);
    assert.equal(r.notes[0], 'Perfil "extra" eliminado.');
    assert.match(r.notes[1], /^Para iniciar sesión del perfil "work" en Claude Code/);
    assert.match(r.notes[1], /ejecuta \/gentle-accounts current para ver la cuenta\.$/);
    assert.deepEqual(r.store.list(), ["work"]);
  }));

test("in Spanish the default-profile and email messages are Spanish too", () =>
  inDesktop("es", async () => {
    const r = await run(["Fijar o quitar el perfil por defecto", "extra", "Mostrar u ocultar el correo", undefined]);
    assert.deepEqual(r.notes, ['Perfil de sesión fijado en "extra". Las sesiones nuevas empiezan en él.', "Correo visible. La barra de estado muestra el correo completo."]);
  }));

test("in the desktop app set to English, or with no language saved, the texts stay in English", async () => {
  for (const language of ["en", undefined]) {
    const r = await inDesktop(language, () => run(["Delete profile", "extra", undefined]));
    assert.equal(r.asked.select[0], "Accounts (active: work)");
    assert.equal(r.notes[0], 'Deleted profile "extra".');
  }
});

test("a Spanish answer is matched by action, so the menu works in either language", () =>
  inDesktop("es", async () => {
    const r = await run(["Nuevo perfil", "Cambiar de perfil", "extra", undefined], { inputs: ["nuevo"] });
    assert.deepEqual(r.store.list().sort(), ["extra", "nuevo", "work"]);
    assert.deepEqual(r.switched, ["extra"]);
    assert.match(r.notes[0], /^Perfil "nuevo" creado\. Cambia con \/gentle-accounts nuevo/);
  }));

test("the menu looks the language up again on each round, but keeps one language inside a round", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-"));
  const store = new ProfileStore(dir);
  store.create("work");
  store.setCurrent("work");
  const rounds: { title: string; options: string[] }[] = [];
  await inDesktop("es", async (dataDir) => {
    const ctx = {
      hasUI: true,
      mode: "rpc",
      ui: {
        notify: () => {},
        confirm: async () => true,
        // Round 1 picks "New profile" and the app language changes while its input is open; round 2 then cancels.
        select: async (title: string, options: string[]) => (rounds.push({ title, options }), rounds.length === 1 ? options[1] : undefined),
        input: async () => (writeFileSync(join(dataDir, "settings.json"), JSON.stringify({ interfaceLanguage: "en" })), undefined),
      },
    } as unknown as ExtensionCommandContext;
    await runRpcMenu(ctx, { context: () => ({ store, liveAuthPath: join(dir, "live-credentials"), sharedDir: dir, session: null }), flows: { ...COMMAND_FLOWS, switchTo: async () => {} }, refreshStatus: async () => {}, homeDir: dir });
  });
  assert.equal(rounds[0].title, "Cuentas (activo: work)");
  assert.equal(rounds[0].options[0], "Cambiar de perfil");
  assert.equal(rounds[1].title, "Accounts (active: work)");
  assert.equal(rounds[1].options[0], "Switch profile");
});
