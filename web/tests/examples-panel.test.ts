// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ExamplesPanel } from "../src/canvas/ExamplesPanel.js";
import { fromMermaid } from "../src/canvas/model.js";
import { readExamples, writeExamples, type Examples } from "../src/canvas/examples.js";
let root: Root; let host: HTMLDivElement; let saved: string | undefined;
const diagram = fromMermaid('flowchart TB\nPerson["Person"]\nValue["Value"]\nPerson -. "age" .-> Value');
const sample = (): Examples => ({ version: 1, classes: [{ box: "Person" }], properties: [
  { id: "Age", source: "Person", target: "Value", kind: "datatype", valueType: "xsd:integer" },
], datasets: [{ id: "Demo", name: "Demo", individuals: [{ id: "Alice", name: "Alice", classes: ["Person"] }],
  assertions: [{ id: "AgeAssertion", subject: "Alice", property: "Age", object: { kind: "literal", value: "007" } }] }] });
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host); saved = undefined;
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
async function mount(initial?: string) {
  function Harness() { const [line, setLine] = useState(initial); saved = line;
    return createElement(ExamplesPanel, { ...diagram, line, onChange: setLine }); }
  await act(async () => root.render(createElement(Harness)));
}
const button = (text: string) => Array.from(host.querySelectorAll("button")).find(b => b.textContent === text)!;
async function select(label: string, value: string) {
  const el = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  await act(async () => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function submit(label: string, values: Record<string, string>) {
  const f = button(label).closest("form")!;
  for (const [name, value] of Object.entries(values)) (f.elements.namedItem(name) as HTMLInputElement).value = value;
  await act(async () => f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}
test("nothing is formalized until explicitly declared; new individuals require class selection", async () => {
  await mount(); expect(saved).toBeUndefined(); expect(host.textContent).toContain("not formalized");
  await submit("Add dataset", { name: "Demo" });
  await submit("Add individual", { name: "Person" });
  expect(readExamples(saved).data.datasets[0]!.individuals).toEqual([]);
  await submit("Declare class", { box: "Person" });
  const choices = host.querySelector<HTMLSelectElement>('select[name="classes"]')!;
  expect(choices.selectedOptions).toHaveLength(0);
  await submit("Add individual", { name: "Alice", classes: "Person" });
  expect(readExamples(saved).data.datasets[0]!.individuals[0]).toMatchObject({ name: "Alice", classes: ["Person"] });
});
test("removing individuals and declarations preserves assertions with explicit repair", async () => {
  await mount(writeExamples(sample()));
  await act(async () => button("Remove individual Alice").click());
  expect(readExamples(saved).data.datasets[0]!.assertions).toHaveLength(1);
  expect(host.textContent).toContain("Missing subject: Alice");
  await submit("Add individual", { name: "Bob", classes: "Person" });
  await select("Subject of AgeAssertion", "Bob");
  expect(host.textContent).not.toContain("Missing subject: Alice");
  await act(async () => button("Remove property Age").click());
  expect(host.textContent).toContain("Missing property: Age");
  expect(readExamples(saved).data.datasets[0]!.assertions).toHaveLength(1);
  await act(async () => button("Remove assertion AgeAssertion").click());
  expect(readExamples(saved).data.datasets[0]!.assertions).toHaveLength(0);
});
test("literal lexemes are retained and mismatches have explicit repair", async () => {
  await mount(writeExamples(sample()));
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Literal of AgeAssertion"]')!.value).toBe("007");
  await select("Value type of Age", "xsd:boolean");
  expect(host.textContent).toContain("Invalid xsd:boolean literal: 007");
  await select("Kind of Age", "object");
  expect(host.textContent).toContain("Object kind does not match property");
  await select("Individual object of AgeAssertion", "Alice");
  expect(readExamples(saved).data.datasets[0]!.assertions[0]!.object).toEqual({ kind: "individual", id: "Alice" });
  expect(host.textContent).not.toContain("Object kind does not match property");
});
test("malformed metadata offers exact download and explicit removal", async () => {
  const line = '  %% mermantics-examples {bad '; await mount(line);
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  const link = host.querySelector('a')!;
  expect(decodeURIComponent(link.getAttribute('href')!.split(',')[1]!)).toBe(line);
  expect(saved).toBe(line);
  await act(async () => button("Remove malformed line").click());
  expect(saved).toBeUndefined(); expect(host.textContent).toContain("Class declarations");
});
test("missing classes and arrows can be explicitly repaired", async () => {
  const d = sample(); d.classes[0]!.box = "Gone"; d.properties[0]!.source = "Gone";
  await mount(writeExamples(d));
  expect(host.textContent).toContain("Missing class box");
  await select("Class Gone", "Person"); await select("Relation for Age", diagram.arrows[0]!.id);
  expect(readExamples(saved).data.classes).toEqual([{ box: "Person" }]);
  expect(readExamples(saved).data.properties[0]!.source).toBe("Person");
  expect(host.textContent).not.toContain("Missing source or target box");
});
test("Turtle is derived, read-only and downloaded per dataset without changing metadata", async () => {
  const data = sample(); data.datasets.push({ ...data.datasets[0]!, id: "Other", name: "Other", assertions: [] });
  const line = writeExamples(data); await mount(line);
  const previews = host.querySelectorAll('pre[aria-label^="Turtle for"]');
  expect(previews).toHaveLength(2);
  expect(previews[0]!.textContent).toContain('007');
  expect(previews[1]!.textContent).not.toContain('007');
  expect(host.querySelector('textarea, [contenteditable="true"]')).toBeNull();
  const links = Array.from(host.querySelectorAll<HTMLAnchorElement>('a[download$=".ttl"]'));
  expect(links).toHaveLength(2);
  for (const [index, link] of links.entries()) {
    expect(link.getAttribute('href')).toMatch(/^data:text\/turtle;charset=utf-8,/);
    expect(decodeURIComponent(link.getAttribute('href')!.split(',')[1]!)).toBe(previews[index]!.textContent);
  }
  expect(host.textContent).toContain('https://example.invalid/mermantics/individual/');
  expect(saved).toBe(line);
  await select("Value type of Age", "xsd:boolean");
  expect(host.querySelector('pre[aria-label="Turtle for Demo"]')!.textContent).not.toContain('007');
  expect(host.textContent).toContain("Omitted from RDF");
});
async function input(label: string, value: string) {
  const el = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
test("local names initialize from display names and remain editable independently", async () => {
  const renamed = { ...diagram, boxes: diagram.boxes.map(b => b.id === "Person" ? { ...b, data: { ...b.data, name: "Human being" } } : b) };
  function Harness() { const [line, setLine] = useState<string>(); saved = line;
    return createElement(ExamplesPanel, { ...renamed, line, onChange: setLine }); }
  await act(async () => root.render(createElement(Harness)));
  await submit("Declare class", { box: "Person" });
  expect(readExamples(saved).data.classes[0]).toEqual({ box: "Person", iri: "HumanBeing" });
  await submit("Declare property", { arrow: diagram.arrows[0]!.id, kind: "datatype", valueType: "xsd:integer" });
  expect(readExamples(saved).data.properties[0]!.iri).toBe("Age");
  await submit("Add dataset", { name: "Demo" });
  await submit("Add individual", { name: "Alice Smith", classes: "Person" });
  expect(readExamples(saved).data.datasets[0]!.individuals[0]!.iri).toBe("AliceSmith");
  await input("IRI local name for class Person", "Person");
  expect(readExamples(saved).data.classes[0]!.iri).toBe("Person");
  expect(host.textContent).toContain("Queries that use the old IRI no longer match.");
  await input("IRI local name for property Age", "Years");
  await select("Kind of Age", "object");
  expect(readExamples(saved).data.properties[0]!.iri).toBe("Years");
  await input("IRI local name for individual Demo / AliceSmith", "Alice");
  await input("Name of AliceSmith", "New name");
  expect(readExamples(saved).data.datasets[0]!.individuals[0]!.iri).toBe("Alice");
  expect(host.textContent).toContain("https://example.invalid/mermantics/individual/Alice");
  await input("IRI local name for class Person", "");
  expect(readExamples(saved).data.classes[0]!.iri).toBe("");
  expect(host.textContent).toContain("IRI local name must not be empty");
});
