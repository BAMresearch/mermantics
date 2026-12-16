// @vitest-environment happy-dom
import { act, createElement, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MermanticsApp } from "../src/app/MermanticsApp.js";
import { resolveLocation } from "../src/app/navigation.js";
import { recoveryFile, recoveryLabel, restoreRecovery } from "../src/canvas/recovery.js";
import { retrySaves } from "../src/canvas/persistence.js";
import { hasWork, onLeaving, saveDiagram, savedDiagram } from "../src/canvas/saved.js";
import { createRegistry } from "../src/plugin-api/registry.js";
import type { Mode } from "../src/plugin-api/types.js";
import { processPlugin } from "../src/plugins/process/index.js";
import { AlternativeApp, guidePlugin } from "./fixtures/alternative.js";

// Observe the host boundary here. The browser fixture uses the real provider and editor.
vi.mock("@xyflow/react", () => ({
  ReactFlowProvider: ({ children }: { children: ReactNode }) => createElement("div", { id: "provider" }, children),
}));
vi.mock("../src/canvas/App.js", () => ({
  App: ({ mode, onHome }: { mode: Mode; onHome: () => void }) =>
    createElement("button", { id: "editor", onClick: onHome }, mode.id, savedDiagram(mode.storageKey)),
}));

const processMode = processPlugin.workspaces[0]!.mode;
const custom = { ...processMode, id: "sketch", title: "Sketch", storageKey: "sketch-data", relationsKey: "sketch-links" };
const sketchPlugin = { id: "drawing", workspaces: [{ urlId: "draw", mode: custom }] };
const diagram = 'flowchart LR\nA["Saved"]';
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  retrySaves();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

async function mount(search = "") {
  history.replaceState(null, "", "/" + search);
  await act(async () => root.render(createElement(StrictMode, null, createElement(AlternativeApp))));
}
async function click(selector: string) {
  await act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
}

test("the alternative host navigates between a page and a workspace without losing saved work", async () => {
  sessionStorage.setItem(processMode.storageKey, diagram);
  localStorage.setItem("mermantics-mode", "mse");
  await mount("?keep=1#notes");
  expect(localStorage.getItem("mermantics-mode")).toBeNull();
  expect(Array.from(container.querySelectorAll(".start-card b"), (b) => b.textContent)).toEqual(["Model anything", "Guide"]);
  await click(".start-process");
  expect(container.querySelector("#provider #editor")?.textContent).toContain(diagram);
  await click("#editor");
  await click(".start-intro");
  expect(location.search).toBe("?keep=1&mode=getting-started");
  expect(container.querySelector("h1")?.textContent).toBe("Getting started");
  expect(container.querySelector("#provider, #editor")).toBeNull();
  await click("main button");
  expect(location.search).toBe("?keep=1");
  expect(location.hash).toBe("#notes");
  await click(".start-process");
  expect(container.querySelector("#editor")?.textContent).toContain(diagram);
});

test.each([
  ["process", "#provider #editor", "process"],
  ["getting-started", "main h1", "Getting started"],
  ["mse", ".start-card b", "Model anything"],
  ["unknown", ".start-card b", "Model anything"],
])("resolves ?mode=%s through the supplied plugins", async (urlId, selector, text) => {
  await mount("?mode=" + urlId);
  expect(container.querySelector(selector)?.textContent).toBe(text);
});

test("a new workspace ID works with the same host and a separate URL catalogue", async () => {
  const available = createRegistry([sketchPlugin]);
  expect(resolveLocation(available, "?mode=draw")).toEqual({ kind: "workspace", contribution: sketchPlugin.workspaces[0] });
  expect(resolveLocation(createRegistry([guidePlugin]), "?mode=draw")).toBeNull();
  history.replaceState(null, "", "/?mode=draw");
  await act(async () => root.render(createElement(MermanticsApp, { plugins: [sketchPlugin] })));
  expect(container.querySelector("#editor")?.textContent).toBe("sketch");
  await act(async () => root.render(createElement(MermanticsApp, { plugins: [guidePlugin] })));
  await click("#editor");
  expect(container.querySelector(".start-card b")?.textContent).toBe("Sketch");
});

test.each(["mermantics-mode", "mermantics-my-patterns", "mermantics.wheel"])(
  "the host always reserves %s for alternative compositions", (relationsKey) => {
    const plugin = { id: "collision", workspaces: [{ urlId: "draw", mode: { ...custom, relationsKey } }] };
    expect(() => renderToStaticMarkup(createElement(MermanticsApp, { plugins: [plugin] }))).toThrow(/local key.*host/);
  },
);

test("only registered diagrams count as work and mixed recovery fails before any write", () => {
  const { workspaces } = createRegistry([sketchPlugin]);
  const entry = { area: "session" as const, key: custom.storageKey, text: diagram };
  sessionStorage.setItem(processMode.storageKey, "unrelated");
  expect(hasWork(workspaces)).toBe(false);
  expect(recoveryLabel(workspaces, entry)).toBe("Sketch");
  const mixed = recoveryFile([entry, { ...entry, key: processMode.storageKey }]);
  expect(() => restoreRecovery(workspaces, mixed)).toThrow(/Unknown diagram destination.*mermantics-process-canvas/);
  expect(sessionStorage.getItem(custom.storageKey)).toBeNull();
  expect(sessionStorage.getItem(processMode.storageKey)).toBe("unrelated");
  restoreRecovery(workspaces, recoveryFile([entry]));
  expect(hasWork(workspaces)).toBe(true);
  expect(savedDiagram(custom.storageKey)).toBe(diagram);
});

test("Strict Mode installs one pair of leave listeners and removes both on unmount", async () => {
  const save = vi.fn(() => false);
  const stop = onLeaving(save);
  try {
    for (let i = 0; i < 2; i++) {
      await mount("?mode=getting-started");
      save.mockClear();
      window.dispatchEvent(new Event("pagehide"));
      expect(save).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
      expect(save).toHaveBeenCalledTimes(2);
      await act(async () => root.render(null));
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("beforeunload"));
      expect(save).toHaveBeenCalledTimes(2);
    }
  } finally { stop(); }
});

test("a standalone page shows save failures and keeps retry available", async () => {
  const storage = sessionStorage;
  vi.stubGlobal("sessionStorage", { setItem: () => { throw new Error("full"); } });
  expect(saveDiagram(processMode.storageKey, diagram)).toBe(false);
  await mount("?mode=getting-started");
  expect(container.querySelector(".save-notice")?.textContent).toContain("Unsaved: Model anything");
  vi.stubGlobal("sessionStorage", storage);
  const retry = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Retry save")!;
  await act(async () => retry.click());
  expect(container.querySelector(".save-notice")).toBeNull();
  expect(sessionStorage.getItem(processMode.storageKey)).toBe(diagram);
});
