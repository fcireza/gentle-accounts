import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Language = "en" | "es";

/**
 * Every user-facing text of the flows the Gentle Shell desktop app shows, in both languages. A key needs both, so a
 * missing Spanish text is a type error, not a blank label. `{name}`-style placeholders must match in both languages.
 */
export const MESSAGES = {
  invalidName: { en: 'Invalid profile name "{name}": use lowercase letters, digits, "-" or "_" (max 32 chars).', es: 'Nombre de perfil no válido "{name}": usa letras minúsculas, dígitos, "-" o "_" (máx. 32 caracteres).' },
  missingProfile: { en: 'Profile "{name}" does not exist.', es: 'El perfil "{name}" no existe.' },
  profileExists: { en: 'Profile "{name}" already exists.', es: 'El perfil "{name}" ya existe.' },
  sameName: { en: "The new name is the same as the current one.", es: "El nuevo nombre es el mismo que el actual." },
  reservedName: { en: '"{name}" is a reserved word (it is a subcommand). Pick another profile name.', es: '"{name}" es una palabra reservada (es un subcomando). Elige otro nombre de perfil.' },
  sessionProfileDelete: { en: 'Cannot delete the session profile "{name}". Set another one or clear it with "session last" first.', es: 'No se puede eliminar el perfil de sesión "{name}". Define otro o quítalo antes con "session last".' },
  renamed: { en: 'Renamed profile "{from}" to "{to}".', es: 'Perfil "{from}" renombrado a "{to}".' },
  renamedCurrentNote: { en: " Other open sessions that use it keep the old path until they switch or restart.", es: " Las demás sesiones abiertas que lo usan mantienen la ruta anterior hasta que cambien de perfil o se reinicien." },
  renameInUse: { en: 'Cannot rename profile "{name}": a session started with gentle-accounts is using it. Close it first.', es: 'No se puede renombrar el perfil "{name}": lo está usando una sesión iniciada con gentle-accounts. Ciérrala primero.' },
  sharedSwitch: { en: "This changes the account of every other open session; start sessions with the gentle-accounts launcher to keep them apart.", es: "Esto cambia la cuenta de todas las demás sesiones abiertas; inicia las sesiones con el launcher gentle-accounts para mantenerlas separadas." },
  waitTurn: { en: "Wait for the current turn to finish before switching profiles.", es: "Espera a que termine el turno actual antes de cambiar de perfil." },
  alreadyOn: { en: 'Already on profile "{name}".', es: 'Ya estás en el perfil "{name}".' },
  switched: { en: 'Switched to profile "{name}". Claude Code dir: {dir}', es: 'Cambiado al perfil "{name}". Carpeta de Claude Code: {dir}' },
  created: { en: 'Created profile "{name}". Switch with {cmd} {name}, then /login for Codex or Anthropic and {cmd} login claude for Claude.', es: 'Perfil "{name}" creado. Cambia con {cmd} {name}, luego /login para Codex o Anthropic y {cmd} login claude para Claude.' },
  deleteActive: { en: 'Cannot delete the active profile "{name}". Switch to another profile first.', es: 'No se puede eliminar el perfil activo "{name}". Cambia primero a otro perfil.' },
  deleteNeedsUi: { en: "Deleting needs a confirmation dialog; run it from the TUI.", es: "Eliminar requiere un diálogo de confirmación; ejecútalo desde la TUI." },
  deleteTitle: { en: "Delete profile", es: "Eliminar perfil" },
  deleteConfirm: { en: 'Delete profile "{name}" and its Claude login and credentials? This cannot be undone.', es: '¿Eliminar el perfil "{name}" con su login de Claude y sus credenciales? No se puede deshacer.' },
  deleteCancelled: { en: "Delete cancelled.", es: "Eliminación cancelada." },
  deleted: { en: 'Deleted profile "{name}".', es: 'Perfil "{name}" eliminado.' },
  loginHintIntro: { en: 'To log profile "{name}" into Claude Code, run this in ANOTHER terminal (it opens your browser):', es: 'Para iniciar sesión del perfil "{name}" en Claude Code, ejecuta esto en OTRA terminal (abre tu navegador):' },
  loginHintLauncher: { en: "Or run it from a terminal with the launcher: gentle-accounts login {name}", es: "O ejecútalo desde una terminal con el launcher: gentle-accounts login {name}" },
  loginHintDone: { en: "When it finishes, run {cmd} current to see the account.", es: "Cuando termine, ejecuta {cmd} current para ver la cuenta." },
  menuTitle: { en: "Accounts", es: "Cuentas" },
  menuTitleActive: { en: "Accounts (active: {name})", es: "Cuentas (activo: {name})" },
  actionSwitch: { en: "Switch profile", es: "Cambiar de perfil" },
  actionNew: { en: "New profile", es: "Nuevo perfil" },
  actionRename: { en: "Rename profile", es: "Renombrar perfil" },
  actionDelete: { en: "Delete profile", es: "Eliminar perfil" },
  actionLogin: { en: "Show Claude login command", es: "Mostrar comando de login de Claude" },
  newProfileName: { en: "New profile name", es: "Nombre del nuevo perfil" },
  renameTo: { en: 'Rename profile "{name}" to', es: 'Renombrar el perfil "{name}" a' },
  noProfiles: { en: "No profiles. Create one with New profile.", es: "No hay perfiles. Crea uno con Nuevo perfil." },
  activeSuffix: { en: " (active)", es: " (activo)" },
} as const satisfies Record<string, { en: string; es: string }>;

export type MessageKey = keyof typeof MESSAGES;

/** Data folder of the desktop app: `GENTLE_SHELL_GPUI_DATA_DIR`, else the platform's data dir. */
function appDataDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, home: string): string {
  if (env.GENTLE_SHELL_GPUI_DATA_DIR) return env.GENTLE_SHELL_GPUI_DATA_DIR;
  if (platform === "darwin") return join(home, "Library", "Application Support", "gentle-shell-gpui");
  if (platform === "win32") return join(env.APPDATA || join(home, "AppData", "Roaming"), "gentle-shell-gpui");
  return join(env.XDG_DATA_HOME || join(home, ".local", "share"), "gentle-shell-gpui");
}

/** True inside the Gentle Shell desktop app, which starts every tab with `GENTLE_SHELL_INTERACTIVE_HOST`. */
export function isDesktopHost(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GENTLE_SHELL_INTERACTIVE_HOST);
}

/**
 * The desktop app's `interfaceLanguage` (Configuration → Appearance → Language), read from its settings file because the
 * app does not pass it to the backend. Anywhere else, and for anything unreadable, the language is English.
 */
export function interfaceLanguage(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, home: string = homedir()): Language {
  if (!isDesktopHost(env)) return "en";
  try {
    const settings = JSON.parse(readFileSync(join(appDataDir(env, platform, home), "settings.json"), "utf8")) as { interfaceLanguage?: unknown };
    return typeof settings.interfaceLanguage === "string" && settings.interfaceLanguage.toLowerCase().startsWith("es") ? "es" : "en";
  } catch {
    return "en";
  }
}

/** The command as the user types it here: the desktop app blocks `/gentle:accounts`, so it gets the alias. */
export function commandName(env: NodeJS.ProcessEnv = process.env): string {
  return isDesktopHost(env) ? "/gentle-accounts" : "/gentle:accounts";
}

/**
 * The text for `key` in the interface language, placeholders filled in one pass (a value is never expanded again).
 * Without `language` it reads the app settings (a file read inside the desktop app): a flow that builds several texts
 * resolves `interfaceLanguage()` once and passes it.
 */
export function t(key: MessageKey, vars: Record<string, string | number> = {}, language: Language = interfaceLanguage()): string {
  return MESSAGES[key][language].replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}
