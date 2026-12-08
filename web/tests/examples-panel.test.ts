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
function mount(initial?: string) {
  function Harness() { const [line, setLine] = useState(initial); saved = line;
    return createElement(ExamplesPanel, { ...diagram, line, onChange: setLine }); }
  act(() => root.render(createElement(Harness)));
}
const button = (text: string) => Array.from(host.querySelectorAll("button")).find(b => b.textContent === text)!;
function select(label: string, value: string) {
  const el = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
  act(() => { el.value = value; el.dispatchEvent(new Event("change", { bubbles: true })); });
}
function submit(label: string, values: Record<string, string>) {
  const f = button(label).closest("form")!;
  for (const [name, value] of Object.entries(values)) (f.elements.namedItem(name) as HTMLInputElement).value = value;
  act(() => f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}
test("nothing is formalized until explicitly declared; new individuals require class selection", () => {
  mount(); expect(saved).toBeUndefined(); expect(host.textContent).toContain("not formalized");
  submit("Add dataset", { name: "Demo" });
  submit("Add individual", { name: "Person" });
  expect(readExamples(saved).data.datasets[0]!.individuals).toEqual([]);
  submit("Declare class", { box: "Person" });
  const choices = host.querySelector<HTMLSelectElement>('select[name="classes"]')!;
  expect(choices.selectedOptions).toHaveLength(0);
  submit("Add individual", { name: "Alice", classes: "Person" });
  expect(readExamples(saved).data.datasets[0]!.individuals[0]).toMatchObject({ name: "Alice", classes: ["Person"] });
});
test("removing individuals and declarations preserves assertions with explicit repair", () => {
  mount(writeExamples(sample()));
  act(() => button("Remove individual Alice").click());
  expect(readExamples(saved).data.datasets[0]!.assertions).toHaveLength(1);
  expect(host.textContent).toContain("Missing subject: Alice");
  submit("Add individual", { name: "Bob", classes: "Person" });
  select("Subject of AgeAssertion", "Bob");
  expect(host.textContent).not.toContain("Missing subject: Alice");
  act(() => button("Remove property Age").click());
  expect(host.textContent).toContain("Missing property: Age");
  expect(readExamples(saved).data.datasets[0]!.assertions).toHaveLength(1);
  act(() => button("Remove assertion AgeAssertion").click());
  expect(readExamples(saved).data.datasets[0]!.assertions).toHaveLength(0);
});
test("literal lexemes are retained and mismatches have explicit repair", () => {
  mount(writeExamples(sample()));
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Literal of AgeAssertion"]')!.value).toBe("007");
  select("Value type of Age", "xsd:boolean");
  expect(host.textContent).toContain("Invalid xsd:boolean literal: 007");
  select("Kind of Age", "object");
  expect(host.textContent).toContain("Object kind does not match property");
  select("Individual object of AgeAssertion", "Alice");
  expect(readExamples(saved).data.datasets[0]!.assertions[0]!.object).toEqual({ kind: "individual", id: "Alice" });
  expect(host.textContent).not.toContain("Object kind does not match property");
});
test("malformed metadata offers exact download and explicit removal", () => {
  const line = '  %% mermantics-examples {bad '; mount(line);
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  const link = host.querySelector('a')!;
  expect(decodeURIComponent(link.getAttribute('href')!.split(',')[1]!)).toBe(line);
  expect(saved).toBe(line);
  act(() => button("Remove malformed line").click());
  expect(saved).toBeUndefined(); expect(host.textContent).toContain("Class declarations");
});
test("missing classes and arrows can be explicitly repaired", () => {
  const d = sample(); d.classes[0]!.box = "Gone"; d.properties[0]!.source = "Gone";
  mount(writeExamples(d));
  expect(host.textContent).toContain("Missing class box");
  select("Class Gone", "Person"); select("Relation for Age", diagram.arrows[0]!.id);
  expect(readExamples(saved).data.classes).toEqual([{ box: "Person" }]);
  expect(readExamples(saved).data.properties[0]!.source).toBe("Person");
  expect(host.textContent).not.toContain("Missing source or target box");
});
