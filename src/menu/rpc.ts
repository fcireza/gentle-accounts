import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { claudeLoginCommand, loginHint } from "../login.ts";
import type { ProfileStore } from "../store.ts";
import type { MenuFlows, Report } from "./run.ts";

/** The accounts menu for hosts without a terminal (the Gentle Shell desktop app runs `--mode rpc`): dialogs only. */
export function rpcMenuAvailable(ctx: { hasUI?: boolean; mode?: string }): boolean {
  return ctx.hasUI === true && ctx.mode === "rpc";
}

export interface RpcMenuDeps {
  context: () => { store: ProfileStore; liveAuthPath: string };
  flows: MenuFlows;
  refreshStatus: (ctx: ExtensionCommandContext, store: ProfileStore) => Promise<void>;
}

const ACTIONS = ["Switch profile", "New profile", "Rename profile", "Delete profile", "Show Claude login command"] as const;

/** `select`, `input` and `confirm` are the only dialogs an RPC host answers (`custom()` returns undefined). */
export async function runRpcMenu(ctx: ExtensionCommandContext, deps: RpcMenuDeps): Promise<void> {
  const report: Report = (message, type = "info") => ctx.ui.notify(message, type);
  const pickProfile = async (title: string, store: ProfileStore): Promise<string | undefined> => {
    const names = store.list();
    if (!names.length) return void report("No profiles. Create one with New profile.", "warning");
    const current = store.current();
    const picked = await ctx.ui.select(title, names.map((n) => (n === current ? `${n} (active)` : n)));
    return picked?.replace(/ \(active\)$/, "");
  };
  for (;;) {
    const { store, liveAuthPath } = deps.context();
    const current = store.current();
    const action = await ctx.ui.select(current ? `Accounts (active: ${current})` : "Accounts", [...ACTIONS]);
    // Cancelled, or an answer that is not one of the offered actions: leave instead of looping on it.
    if (!action || !(ACTIONS as readonly string[]).includes(action)) return;
    if (action === "New profile") {
      const name = (await ctx.ui.input("New profile name", "work"))?.trim();
      if (!name) continue;
      const result = deps.flows.create(store, name);
      report(result.message, result.type);
      continue;
    }
    const name = await pickProfile(action, store);
    if (!name) continue;
    if (action === "Switch profile") await deps.flows.switchTo(ctx, store, liveAuthPath, name, report);
    else if (action === "Rename profile") {
      const to = (await ctx.ui.input(`Rename profile "${name}" to`, name))?.trim();
      if (!to || to === name) continue;
      const result = deps.flows.rename(store, name, to);
      report(result.message, result.type);
      if (result.type === "info") await deps.refreshStatus(ctx, store);
    } else if (action === "Delete profile") {
      const result = await deps.flows.remove(ctx, store, name);
      report(result.message, result.type);
    } else report(loginHint(name, claudeLoginCommand(store.claudeConfigEnv(name))));
  }
}
