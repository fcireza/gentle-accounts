import { homedir } from "node:os";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { adoptLogin } from "../adopt.ts";
import { detectLogins } from "../detect.ts";
import { commandName, interfaceLanguage, t as translate, type MessageKey } from "../i18n.ts";
import { claudeLoginCommand, loginHint } from "../login.ts";
import { getShowEmail, getUsageBox, runEmailCommand, settingsPath } from "../settings.ts";
import { runStartupCommand, type ProfileStore } from "../store.ts";
import { buildUsageModel, renderUsageBox } from "../usage-view.ts";
import type { AgentContext } from "../session-home.ts";
import type { MenuFlows, Report } from "./run.ts";

/** The accounts menu for hosts without a terminal (the Gentle Shell desktop app runs `--mode rpc`): dialogs only. */
export function rpcMenuAvailable(ctx: { hasUI?: boolean; mode?: string }): boolean {
  return ctx.hasUI === true && ctx.mode === "rpc";
}

export interface RpcMenuDeps {
  context: () => AgentContext;
  flows: MenuFlows;
  refreshStatus: (ctx: ExtensionCommandContext, store: ProfileStore) => Promise<void>;
  /** Where the logins to adopt are looked for (default: the user's home); tests only. */
  homeDir?: string;
}

type ActionId = "switch" | "new" | "rename" | "delete" | "default" | "email" | "adopt" | "usage" | "login";

/** The actions by id: the label shown is translated, so the answer is matched by id and never by its text. */
const ACTIONS: readonly { id: ActionId; label: MessageKey }[] = [
  { id: "switch", label: "actionSwitch" },
  { id: "new", label: "actionNew" },
  { id: "rename", label: "actionRename" },
  { id: "delete", label: "actionDelete" },
  { id: "default", label: "actionDefault" },
  { id: "email", label: "actionEmail" },
  { id: "adopt", label: "actionAdopt" },
  { id: "usage", label: "actionUsage" },
  { id: "login", label: "actionLogin" },
];

/**
 * What the terminal menu does that a window can do with `select`, `input` and `confirm` only. Not here: logging in
 * "in this terminal" or in a new tab, and "use a profile for this chat only" (it restarts the process in a private
 * session home, and in the desktop app the process belongs to the app).
 */
export async function runRpcMenu(ctx: ExtensionCommandContext, deps: RpcMenuDeps): Promise<void> {
  const report: Report = (message, type = "info") => ctx.ui.notify(message, type);
  // One lookup per round of the menu, so a dialog never mixes two languages if the app language changes meanwhile.
  let language = interfaceLanguage();
  const t = (key: MessageKey, vars: Record<string, string | number> = {}) => translate(key, vars, language);

  /** Asks which profile; undefined when cancelled. The active one is marked, and the answer is mapped back by position. */
  const pickProfile = async (title: string, store: ProfileStore): Promise<string | undefined> => {
    const names = store.list();
    const current = store.current();
    const labels = names.map((name) => (name === current ? `${name}${t("activeSuffix")}` : name));
    const picked = await ctx.ui.select(title, labels);
    const index = labels.indexOf(picked as string);
    return index < 0 ? undefined : names[index];
  };

  for (;;) {
    language = interfaceLanguage();
    const { store, liveAuthPath, sharedDir, session } = deps.context();
    const path = settingsPath(sharedDir);
    // Detection is for the global layout: a session home's auth.json is a private copy.
    const detected = session === null ? detectLogins({ store, liveAuthPath, homeDir: deps.homeDir ?? homedir() }) : [];
    const available = ACTIONS.filter((a) => (a.id !== "adopt" || detected.length > 0) && (a.id !== "usage" || getUsageBox(path)));
    const labels = available.map((a) => t(a.label));
    const current = store.current();
    const picked = await ctx.ui.select(current ? t("menuTitleActive", { name: current }) : t("menuTitle"), labels);
    // Cancelled, or an answer that is not one of the offered actions: leave instead of looping on it.
    const action = available[labels.indexOf(picked as string)];
    if (!action) return;

    switch (action.id) {
      case "new": {
        const name = (await ctx.ui.input(t("newProfileName"), "work"))?.trim();
        if (!name) break;
        const result = deps.flows.create(store, name);
        report(result.message, result.type);
        break;
      }
      case "email": {
        // Only the fixed messages: the email itself is never echoed.
        const result = runEmailCommand(getShowEmail(path) ? "hide" : "show", path, commandName());
        report(result.message, result.type);
        if (result.changed) await deps.refreshStatus(ctx, store);
        break;
      }
      case "adopt": {
        const login = detected[0];
        const suggestion = login.kind === "claude" ? "claude-home" : login.providers[0].replace(/^openai-/, "");
        const name = (await ctx.ui.input(t("adoptName"), suggestion))?.trim();
        if (!name) break;
        const result = adoptLogin({ store, liveAuthPath, env: process.env, login, name });
        report(result.message, result.ok ? "info" : "error");
        if (result.ok) await deps.refreshStatus(ctx, store);
        break;
      }
      case "usage":
        // The box is the same text the terminal shows (its labels are not translated).
        report(renderUsageBox(buildUsageModel(store, Date.now()), 80).join("\n"));
        break;
      default: {
        // The rest act on one profile.
        if (!store.list().length) {
          report(t("noProfiles"), "warning");
          break;
        }
        const name = await pickProfile(t(action.label), store);
        if (!name) break;
        if (action.id === "switch") await deps.flows.switchTo(ctx, store, liveAuthPath, name, report);
        else if (action.id === "rename") {
          const to = (await ctx.ui.input(t("renameTo", { name }), name))?.trim();
          if (!to || to === name) break;
          const result = deps.flows.rename(store, name, to);
          report(result.message, result.type);
          if (result.type === "info") await deps.refreshStatus(ctx, store);
        } else if (action.id === "delete") {
          const result = await deps.flows.remove(ctx, store, name);
          report(result.message, result.type);
        } else if (action.id === "default") {
          const result = runStartupCommand(store, store.startup() === name ? "last" : name);
          report(result.message, result.ok ? "info" : "error");
        } else report(loginHint(name, claudeLoginCommand(store.claudeConfigEnv(name))));
      }
    }
  }
}
