import { defaultRegistry } from "../plugins/default.js";
import type { Mode as WorkspaceMode } from "../plugin-api/types.js";

export type { Example } from "../plugin-api/types.js";
export type ModeId = typeof defaultRegistry.workspaces[number]["mode"]["id"];
export type Mode = WorkspaceMode<ModeId>;

// Compatibility for saved work, recovery and existing editor callers.
const modes = Object.fromEntries(defaultRegistry.workspaces.map(({ mode }) => [mode.id, mode]));
function hasAllModes(index: Partial<Record<ModeId, Mode>>): index is Record<ModeId, Mode> {
  return defaultRegistry.workspaces.every(({ mode }) => index[mode.id] === mode);
}
if (!hasAllModes(modes)) throw new Error("Incomplete workspace index");
export const MODES: Readonly<Record<ModeId, Mode>> = Object.freeze(modes);

// Earlier versions remembered the last section here and skipped the start page; it is cleared.
const OLD_CHOSEN_KEY = "mermantics-mode";

/** A plain or unrecognized link always opens the start page. */
export function initialMode(): ModeId | null {
  try { localStorage.removeItem(OLD_CHOSEN_KEY); } catch { /* storage can be off */ }
  const fromUrl = new URLSearchParams(location.search).get("mode");
  return fromUrl ? defaultRegistry.byUrlId(fromUrl)?.mode.id ?? null : null;
}

/** Show the section in the URL, so reloading or sharing the link opens the same section. */
export function rememberMode(id: ModeId | null) {
  const url = new URL(location.href);
  const urlId = id && defaultRegistry.urlIdFor(id);
  if (urlId) url.searchParams.set("mode", urlId);
  else url.searchParams.delete("mode");
  history.replaceState(null, "", url);
}
