import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { ProfileStore } from "../src/store.ts";
import { COMMAND_FLOWS } from "../src/index.ts";
import { rpcMenuAvailable, runRpcMenu } from "../src/menu/rpc.ts";

/** Scripted dialogs: each select/input answer is consumed in order (undefined = cancelled). */
function fakeCtx(selects: (string | undefined)[], inputs: (string | undefined)[]) {
  const notes: string[] = [];
  const ctx = {
    hasUI: true,
    mode: "rpc",
    ui: {
      notify: (m: string) => void notes.push(m),
      select: async () => selects.shift(),
      input: async () => inputs.shift(),
      confirm: async () => true,
    },
  } as unknown as ExtensionCommandContext;
  return { ctx, notes };
}

async function run(selects: (string | undefined)[], inputs: (string | undefined)[] = []) {
  const dir = mkdtempSync(join(tmpdir(), "gentle-accounts-rpc-"));
  const store = new ProfileStore(dir);
  store.create("work");
  store.setCurrent("work");
  const { ctx, notes } = fakeCtx(selects, inputs);
  const switched: string[] = [];
  await runRpcMenu(ctx, {
    context: () => ({ store, liveAuthPath: join(dir, "live-credentials") }),
    flows: { ...COMMAND_FLOWS, switchTo: async (_c, _s, _l, target) => void switched.push(target) },
    refreshStatus: async () => {},
  });
  return { store, notes, switched };
}

test("rpcMenuAvailable is only true for a UI host in rpc mode", () => {
  assert.equal(rpcMenuAvailable({ hasUI: true, mode: "rpc" }), true);
  assert.equal(rpcMenuAvailable({ hasUI: true, mode: "tui" }), false);
  assert.equal(rpcMenuAvailable({ hasUI: false, mode: "rpc" }), false);
});

test("the rpc menu creates, switches and renames through dialogs only", async () => {
  const r = await run(["New profile", "Switch profile", "personal", "Rename profile", "personal", undefined], ["personal", "home"]);
  assert.deepEqual(r.store.list().sort(), ["home", "work"]);
  assert.deepEqual(r.switched, ["personal"]);
  assert.ok(r.notes.some((n) => n.includes('Renamed profile "personal" to "home"')), r.notes.join("|"));
});

test("cancelling the first dialog closes the menu without changes", async () => {
  const r = await run([undefined]);
  assert.deepEqual(r.store.list(), ["work"]);
  assert.deepEqual(r.notes, []);
});

test("Show Claude login command prints the hint for the chosen profile", async () => {
  const r = await run(["Show Claude login command", "work (active)", undefined]);
  assert.match(r.notes[0], /To log profile "work" into Claude Code/);
});
