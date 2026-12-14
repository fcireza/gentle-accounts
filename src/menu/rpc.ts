import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { interfaceLanguage, t as translate, type MessageKey } from "../i18n.ts";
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

/** The actions by id: the label shown is translated, so the answer is matched by id and never by its text. */
const ACTIONS = [
  { id: "switch", label: "actionSwitch" },
  { id: "new", label: "actionNew" },
  { id: "rename", label: "actionRename" },
  { id: "delete", label: "actionDelete" },
  { id: "login", label: "actionLogin" },
] as const satisfies readonly { id: string; label: MessageKey }[];

/** `select`, `input` and `confirm` are the only dialogs an RPC host answers (`custom()` returns undefined). */
export async function runRpcMenu(ctx: ExtensionCommandContext, deps: RpcMenuDeps): Promise<void> {
  const report: Report = (message, type = "info") => ctx.ui.notify(message, type);
  // One lookup per round of the menu, so a dialog never mixes two languages if the app language changes meanwhile.
  let language = interfaceLanguage();
  const t = (key: MessageKey, vars: Record<string, string | number> = {}) => translate(key, vars, language);
  const pickProfile = async (title: string, store: ProfileStore): Promise<string | undefined> => {
    const names = store.list();
    if (!names.length) return void report(t("noProfiles"), "warning");
    const current = store.current();
    const suffix = t("activeSuffix");
    const picked = await ctx.ui.select(title, names.map((n) => (n === current ? `${n}${suffix}` : n)));
    return picked?.endsWith(suffix) ? picked.slice(0, -suffix.length) : picked;
  };
  for (;;) {
    language = interfaceLanguage();
    const { store, liveAuthPath } = deps.context();
    const current = store.current();
    const labels = ACTIONS.map((a) => t(a.label));
    const picked = await ctx.ui.select(current ? t("menuTitleActive", { name: current }) : t("menuTitle"), labels);
    // Cancelled, or an answer that is not one of the offered actions: leave instead of looping on it.
    const action = ACTIONS.find((a, i) => labels[i] === picked);
    if (!action) return;
    if (action.id === "new") {
      const name = (await ctx.ui.input(t("newProfileName"), "work"))?.trim();
      if (!name) continue;
      const result = deps.flows.create(store, name);
      report(result.message, result.type);
      continue;
    }
    const name = await pickProfile(t(action.label), store);
    if (!name) continue;
    switch (action.id) {
      case "switch":
        await deps.flows.switchTo(ctx, store, liveAuthPath, name, report);
        break;
      case "rename": {
        const to = (await ctx.ui.input(t("renameTo", { name }), name))?.trim();
        if (!to || to === name) break;
        const result = deps.flows.rename(store, name, to);
        report(result.message, result.type);
        if (result.type === "info") await deps.refreshStatus(ctx, store);
        break;
      }
      case "delete": {
        const result = await deps.flows.remove(ctx, store, name);
        report(result.message, result.type);
        break;
      }
      case "login":
        report(loginHint(name, claudeLoginCommand(store.claudeConfigEnv(name))));
        break;
    }
  }
}
