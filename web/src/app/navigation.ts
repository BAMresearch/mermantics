import { OLD_CHOSEN_KEY } from "../canvas/storageKeys.js";
import type { Registry } from "../plugin-api/registry.js";
import type { Destination } from "../plugin-api/types.js";

export function resolveLocation(registry: Registry, search: string): Destination | null {
  const urlId = new URLSearchParams(search).get("mode");
  return urlId ? registry.resolve(urlId) ?? null : null;
}

export function clearLegacyMode() {
  try { localStorage.removeItem(OLD_CHOSEN_KEY); } catch { /* storage can be off */ }
}

export function rememberDestination(destination: Destination | null) {
  const url = new URL(location.href);
  if (destination) url.searchParams.set("mode", destination.contribution.urlId);
  else url.searchParams.delete("mode");
  history.replaceState(null, "", url);
}
