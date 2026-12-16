// @vitest-environment happy-dom
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, expect, test, vi } from "vitest";
import { defaultRegistry, MODES, workspaces } from "./helpers/defaultWorkspaces.js";
import { readRecovery, recoveryLabel, restoreRecovery } from "../src/canvas/recovery.js";
import { hasWork, savedDiagram } from "../src/canvas/saved.js";
import { Start } from "../src/canvas/Start.js";
import { createRegistry } from "../src/plugin-api/registry.js";
import { reservedStorage } from "../src/canvas/storageKeys.js";
import { clearLegacyMode, rememberDestination, resolveLocation } from "../src/app/navigation.js";

const expected = [
  ["process", "process", "Model anything", "mermantics-process-canvas", "mermantics-process-relations"],
  ["mse", "mse", "Explore PMDco", "mermantics-canvas", "mermantics-my-relations"],
  ["datastore", "datastore", "BAM Data Store", "mermantics-datastore-canvas", "mermantics-datastore-relations"],
  ["comp", "pattern-lab", "Pattern Design Lab", "mermantics-pattern-lab-canvas", "mermantics-pattern-lab-relations"],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

test("the start page renders all registered cards in the original order", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  flushSync(() => root.render(createElement(Start, { registry: defaultRegistry, onChoose: vi.fn() })));
  expect(Array.from(container.querySelectorAll(".start-card b"), (b) => b.textContent))
    .toEqual(expected.map(([, , title]) => title));
  root.unmount();
});

test.each(expected)("preserves %s configuration and saved work", (id, urlId, title, storageKey, relationsKey) => {
  const mode = MODES[id];
  expect(defaultRegistry.byUrlId(urlId)?.mode).toBe(mode);
  expect(mode).toMatchObject({ id, title, storageKey, relationsKey });
  const text = 'flowchart LR\nA["Existing diagram"]';
  const entries = [{ area: "session", key: storageKey, text }];
  const file = JSON.stringify({ format: "mermantics-recovery", version: 1, entries });
  expect(recoveryLabel(workspaces, readRecovery(workspaces, file)[0]!)).toBe(title);
  restoreRecovery(workspaces, file);
  expect(hasWork(workspaces)).toBe(true);
  expect(savedDiagram(mode.storageKey)).toBe(text);
  expect(() => readRecovery(workspaces, file.replace(storageKey, relationsKey))).toThrow(/Unknown diagram destination/);
});

test.each(expected)("round trips %s through its public URL and home", (id, urlId) => {
  history.replaceState(null, "", "/?keep=1#fragment");
  const replace = vi.spyOn(history, "replaceState");
  rememberDestination(defaultRegistry.resolve(defaultRegistry.urlIdFor(id)!)!);
  expect(location.search).toBe(`?keep=1&mode=${urlId}`);
  expect(resolveLocation(defaultRegistry, location.search)).toEqual({
    kind: "workspace", contribution: defaultRegistry.byId(id),
  });
  rememberDestination(null);
  expect(location.search).toBe("?keep=1");
  expect(location.hash).toBe("#fragment");
  expect(replace).toHaveBeenCalledTimes(2);
});

test.each(["", "?other=1", "?mode=", "?mode=comp", "?mode=unknown"])("opens home for %j", (query) => {
  localStorage.setItem("mermantics-mode", "process");
  history.replaceState(null, "", "/" + query);
  clearLegacyMode();
  expect(resolveLocation(defaultRegistry, location.search)).toBeNull();
  expect(localStorage.getItem("mermantics-mode")).toBeNull();
});

test.each(["mermantics-my-patterns", "mermantics-mode", "mermantics.wheel"])(
  "the default host reserves %s only in local storage", (key) => {
    const register = (mode: typeof MODES.process) => createRegistry([
      { id: "example", workspaces: [{ urlId: "example", mode }] },
    ], reservedStorage);
    expect(() => register({ ...MODES.process, relationsKey: key })).toThrow(/local key.*host/);
    expect(register({ ...MODES.process, storageKey: key }).byId("process")).toBeDefined();
  },
);
