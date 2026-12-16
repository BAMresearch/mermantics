import { expect, test } from "vitest";
import { createRegistry } from "../src/plugin-api/registry.js";
import type { MermanticsPlugin, WorkspaceContribution } from "../src/plugin-api/types.js";

function workspace(id: string): WorkspaceContribution {
  return {
    urlId: `open-${id}`,
    mode: {
      id, title: id, description: "", ontology: false, datastore: false, patterns: false,
      shapes: [], extraShapes: [], examples: [], storageKey: `diagram-${id}`, relationsKey: `relations-${id}`,
    },
  };
}

const alpha = workspace("alpha");
const beta = workspace("beta");
const first = { id: "first", workspaces: [beta, alpha] };
const second = { id: "second", workspaces: [workspace("constructor")] };

test("registration order spans plugins and multiple workspaces per plugin", () => {
  const registry = createRegistry([first, second]);
  expect(registry.plugins).toEqual([first, second]);
  expect(registry.workspaces.map(({ mode }) => mode.id)).toEqual(["beta", "alpha", "constructor"]);
  expect(registry.byId("constructor")).toBe(second.workspaces[0]);
  expect(registry.byId("alpha")).toBe(alpha);
  expect(registry.byUrlId("open-alpha")).toBe(alpha);
  expect(registry.urlIdFor("alpha")).toBe("open-alpha");
});

test("a subset has independent lookups with no fallback between namespaces", () => {
  const registry = createRegistry([first]);
  expect(registry.workspaces).toEqual([beta, alpha]);
  expect(registry.byId("open-alpha")).toBeUndefined();
  expect(registry.byUrlId("alpha")).toBeUndefined();
  for (const id of ["constructor", "__proto__", "", "unknown"]) {
    expect(registry.byId(id)).toBeUndefined();
    expect(registry.byUrlId(id)).toBeUndefined();
    expect(registry.urlIdFor(id)).toBeUndefined();
  }
});

test("duplicate plugin IDs identify both registrations", () => {
  expect(() => createRegistry([first, first])).toThrow(/plugin ID "first".*#2.*#1/);
});

test.each([
  [alpha, /workspace ID "alpha"/],
  [{ ...beta, urlId: alpha.urlId }, /URL ID "open-alpha"/],
  [{ ...beta, mode: { ...beta.mode, storageKey: alpha.mode.storageKey } }, /session key "diagram-alpha"/],
  [{ ...beta, mode: { ...beta.mode, relationsKey: alpha.mode.relationsKey } }, /local key "relations-alpha"/],
] as const)("rejects collisions across plugins (%s)", (other, error) => {
  const plugins = [{ id: "one", workspaces: [alpha] }, { id: "two", workspaces: [other] }];
  expect(() => createRegistry(plugins)).toThrow(error);
  expect(() => createRegistry(plugins)).toThrow(/"two".*"one"/);
});

test("session and local destinations can share a key", () => {
  const other = { ...beta, mode: { ...beta.mode, relationsKey: alpha.mode.storageKey } };
  expect(createRegistry([{ id: "one", workspaces: [alpha, other] }]).workspaces).toHaveLength(2);
});

test.each(["", " ", "bad id", "a/b", "?mode=x"])("rejects invalid identifiers %j", (id) => {
  const register = (plugin: MermanticsPlugin) => createRegistry([plugin]);
  expect(() => register({ ...first, id })).toThrow(/Invalid plugin ID/);
  expect(() => register({ ...first, workspaces: [workspace(id)] })).toThrow(/Invalid workspace ID/);
  expect(() => register({ ...first, workspaces: [{ ...alpha, urlId: id }] })).toThrow(/Invalid URL ID/);
});

test("host reservations prevent diagram and relation collisions in their own storage area", () => {
  const { storageKey, relationsKey } = alpha.mode;
  expect(() => createRegistry([first], { session: [storageKey] }))
    .toThrow(/session key "diagram-alpha".*"alpha".*host/);
  expect(() => createRegistry([first], { local: [relationsKey] }))
    .toThrow(/local key "relations-alpha".*"alpha".*host/);
  const registry = createRegistry([first], { local: [storageKey], session: [relationsKey] });
  expect(registry.byId("alpha")).toBe(alpha);
});

const page = { id: "guide", urlId: "help", title: "Guide", description: "", component: () => null };
const pagesOnly = { id: "docs", workspaces: [], pages: [page] };

test("page-only and mixed plugins preserve plugin and contribution order", () => {
  const other = { ...page, id: "about", urlId: "info" };
  const registry = createRegistry([pagesOnly, { ...first, pages: [other] }]);
  expect(registry.pages).toEqual([page, other]);
  expect(registry.destinations.map((d) => d.contribution)).toEqual([page, beta, alpha, other]);
  expect(registry.pageById("guide")).toBe(page);
  expect(registry.pageByUrlId("info")).toBe(other);
  expect(registry.resolve("help")).toEqual({ kind: "page", contribution: page });
  expect(registry.resolve("open-beta")).toEqual({ kind: "workspace", contribution: beta });
  expect(registry.resolve("guide")).toBeUndefined();
  expect(registry.byUrlId("help")).toBeUndefined();
  expect(registry.pageByUrlId("open-beta")).toBeUndefined();
});

test.each([
  [{ ...page, urlId: "different" }, /Duplicate page ID "guide"/],
  [{ ...page, id: "different" }, /Duplicate URL ID "help"/],
  [{ ...page, id: "bad id" }, /Invalid page ID/],
  [{ ...page, id: "other", urlId: "" }, /Invalid URL ID/],
])("rejects conflicting or invalid pages (%s)", (other, error) => {
  expect(() => createRegistry([pagesOnly, { ...first, pages: [other] }])).toThrow(error);
});

test("pages and workspaces share a URL namespace in either registration order", () => {
  const conflict = { ...pagesOnly, pages: [{ ...page, urlId: alpha.urlId }] };
  expect(() => createRegistry([first, conflict])).toThrow(/URL ID "open-alpha".*docs.*first/);
  expect(() => createRegistry([conflict, first])).toThrow(/URL ID "open-alpha".*first.*docs/);
});
