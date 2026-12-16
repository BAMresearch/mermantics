/**
 * Where the diagrams are kept while someone works on them.
 *
 * They are kept for this browser tab only (sessionStorage): reloading the page or going back to
 * it keeps the work, and a new visit in a new tab starts from the current examples. A section
 * saves nothing until something is changed, so only looking at an example never keeps it.
 * Settings such as the user's own relations and patterns stay in localStorage, for every visit.
 */

import { pendingSaves, readStored, writeStored } from "./persistence.js";

import type { WorkspaceContribution } from "../plugin-api/types.js";

export function saveDiagram(key: string, text: string) {
  return writeStored("session", key, text);
}

export function savedDiagram(key: string): string | null {
  return readStored("session", key);
}

/** Is there work in this tab, in any section, that closing the tab would lose? */
export function hasWork(workspaces: readonly WorkspaceContribution[]): boolean {
  if (pendingSaves().length) return true;
  try { return workspaces.some(({ mode }) => sessionStorage.getItem(mode.storageKey) !== null); } catch { return false; }
}

/**
 * The section on screen, told when the tab is about to be left: it saves what has not been
 * saved yet and returns whether it holds work. Returns the function that stops this.
 */
const leaving = new Set<() => boolean>();
export function onLeaving(f: () => boolean): () => void {
  leaving.add(f);
  return () => { leaving.delete(f); };
}

function saveBeforeLeaving(): boolean {
  let work = false;
  for (const f of leaving) if (f()) work = true;
  return work;
}

/** Ask before the tab is closed or left while it holds work. Browsers show their own wording. */
export function warnBeforeLeaving(workspaces: readonly WorkspaceContribution[]) {
  function beforeUnload(e: BeforeUnloadEvent) {
    if (!saveBeforeLeaving() && !hasWork(workspaces)) return;
    e.preventDefault();
    e.returnValue = ""; // older browsers need this as well
  }
  window.addEventListener("beforeunload", beforeUnload);
  // Some browsers (on phones especially) leave without beforeunload; save then too.
  window.addEventListener("pagehide", saveBeforeLeaving);
  return () => {
    window.removeEventListener("beforeunload", beforeUnload);
    window.removeEventListener("pagehide", saveBeforeLeaving);
  };
}
