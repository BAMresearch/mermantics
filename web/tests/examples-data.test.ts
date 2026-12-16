import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import baseline from "./fixtures/serialization-baseline.json";
import { fromMermaid, toMermaid } from "../src/canvas/model.js";
import { binding, emptyExamples, examplesDiagnostics, isExamples, readExamples, resolveProperty, validLiteral, writeExamples, type Examples } from "../src/canvas/examples.js";
import { History, snapshotOf } from "../src/canvas/history.js";
import { validateRecoveryDiagram } from "../src/canvas/recoveryDiagram.js";
import { BUILT_IN, instantiate, patternFromSelection, remapInsertion } from "../src/canvas/patterns.js";
import { readRecovery, recoveryFile } from "../src/canvas/recovery.js";
import { MODES, workspaces } from "./helpers/defaultWorkspaces.js";

const diagram = fromMermaid('flowchart TB\nPerson["Person"]\nOrganization["Organization"]\nAgeValue["Age"]\nPerson -. "member of" .-> Organization\nPerson -. "age" .-> AgeValue');
const sample = (): Examples => ({ version: 1, classes: [{ box: "Person" }, { box: "Organization" }], properties: [
  { id: "MemberOf", source: "Person", target: "Organization", kind: "object" },
  { id: "Age", source: "Person", target: "AgeValue", kind: "datatype", valueType: "xsd:integer" },
], datasets: ["A", "B"].map(id => ({ id, name: `Dataset ${id}`, individuals: [
  { id: "Alice", name: "Alice", classes: ["Person"] }, { id: "Lab", name: "Lab", classes: ["Organization"] },
], assertions: [
  { id: "Member", subject: "Alice", property: "MemberOf", object: { kind: "individual", id: "Lab" } },
  { id: "Age", subject: "Alice", property: "Age", object: { kind: "literal", value: "007" } },
] })) });
const save = (line?: string) => toMermaid(diagram.boxes, diagram.arrows, diagram.useCase, [], "TB", line);

test.each(Object.entries(baseline))("unchanged serialization against pre-change capture: %s", (file, expected) => {
  const d = fromMermaid(readFileSync(file, "utf8"));
  expect(toMermaid(d.boxes, d.arrows, d.useCase, d.patternUses as unknown[])).toBe(expected);
});
test("several datasets survive serialization, reload, history and recovery", () => {
  const data = sample(); const line = writeExamples(data);
  expect(examplesDiagnostics(data, diagram.boxes, diagram.arrows)).toEqual([]);
  const reopened = fromMermaid(save(line));
  expect(reopened.examplesLine).toBe(line);
  expect(readExamples(reopened.examplesLine).data).toEqual(data);
  expect(() => validateRecoveryDiagram(save(line))).not.toThrow();
  const entries = [{ area: "session" as const, key: MODES.comp.storageKey, text: save(line) }];
  expect(readRecovery(workspaces, recoveryFile(entries))).toEqual(entries);
  const h = new History(); h.reset(snapshotOf(diagram.boxes, diagram.arrows, [], diagram.useCase));
  h.record(snapshotOf(diagram.boxes, diagram.arrows, [], diagram.useCase, line));
  expect(h.undo()!.examplesLine).toBeUndefined();
  expect(h.redo()!.examplesLine).toBe(line);
});

test.each([
  (d: any) => { d.version = 2; }, (d: any) => { d.extra = 1; },
  (d: any) => { d.classes[0].name = "Person"; }, (d: any) => { d.classes.push(d.classes[0]); },
  (d: any) => { d.properties[0].valueType = "xsd:string"; }, (d: any) => { d.properties[1].valueType = "xsd:date"; },
  (d: any) => { d.properties[1].id = d.properties[0].id; }, (d: any) => { d.properties.push({ ...d.properties[0], id: "Duplicate" }); },
  (d: any) => { d.properties[0].source = 1; }, (d: any) => { d.properties[0].label = null; },
  (d: any) => { d.datasets.push(d.datasets[0]); }, (d: any) => { d.datasets[0].individuals.push(d.datasets[0].individuals[0]); },
  (d: any) => { d.datasets[0].individuals[0].classes = []; }, (d: any) => { d.datasets[0].individuals[0].classes = ["Person", "Person"]; },
  (d: any) => { d.datasets[0].assertions.push(d.datasets[0].assertions[0]); },
  (d: any) => { d.datasets[0].assertions[0].object = { kind: "individual", id: "Lab", value: "no" }; },
  (d: any) => { d.datasets[0].assertions[0].object = { kind: "literal", value: 7 }; },
  (d: any) => { delete d.datasets[0].assertions[0].subject; },
])("strict schema rejects malformed data %#", mutate => {
  const d = sample(); mutate(d); expect(isExamples(d)).toBe(false);
  expect(() => validateRecoveryDiagram(save(`%% mermantics-examples ${JSON.stringify(d)}`))).toThrow();
});
test.each(['  %% mermantics-examples {bad  ', '%% mermantics-examples', '%% mermantics-examples {"version":9}',
  '%% mermantics-examples {}\n%% mermantics-examples {}'])("corrupt normal import preserves raw metadata: %s", line => {
  const d = fromMermaid(save(line));
  expect(d.boxes).toHaveLength(3); expect(d.examplesLine).toBe(line); expect(d.warnings.join()).toContain("examples");
  expect(toMermaid(d.boxes, d.arrows, d.useCase, [], "TB", d.examplesLine)).toContain(line);
  expect(() => validateRecoveryDiagram(save(line))).toThrow();
});
test("renames do not change references; deletion and edits diagnose without mutating data", () => {
  const data = sample(); const before = writeExamples(data);
  const boxes = diagram.boxes.map(b => ({ ...b, data: { ...b.data, name: "renamed" } }));
  const arrows = diagram.arrows.map(a => ({ ...a, id: `different-${a.id}`, data: { ...a.data!, words: "renamed" } }));
  expect(examplesDiagnostics(data, boxes, arrows)).toEqual([]);
  expect(resolveProperty(data.properties[0]!, boxes, []).error).toContain("Missing");
  expect(resolveProperty(data.properties[0]!, boxes.slice(1), arrows).error).toContain("Missing");
  expect(resolveProperty(data.properties[0]!, boxes, arrows.map(a => ({ ...a, target: "AgeValue" }))).error).toContain("Missing");
  data.classes = []; data.datasets[0]!.individuals = []; data.properties = [];
  expect(examplesDiagnostics(data, [], []).map(d => d.message).join()).toContain("Missing subject");
  expect(isExamples(data)).toBe(true); expect(readExamples(before).data.datasets).toEqual(sample().datasets);
});
test("parallel arrows require an explicit, unique label and never auto-rebind", () => {
  const p = sample().properties[0]!; const a = diagram.arrows[0]!;
  const other = { ...a, id: "other", data: { ...a.data!, words: "works for" } };
  const arrows = [a, other];
  expect(binding(a, [a])).not.toHaveProperty("label");
  expect(binding(a, arrows).label).toBe(a.data!.words);
  expect(resolveProperty(p, diagram.boxes, arrows).error).toContain("Ambiguous");
  expect(resolveProperty({ ...p, label: "member of" }, diagram.boxes, arrows).arrow).toBe(a);
  expect(resolveProperty({ ...p, label: "old label" }, diagram.boxes, arrows).error).toContain("Missing");
  expect(resolveProperty({ ...p, label: "member of" }, diagram.boxes, [a, { ...a, id: "duplicate" }]).error).toContain("Ambiguous");
});
test("deleting a labelled arrow reports a missing reference until the remaining arrow is re-picked", () => {
  const { boxes, arrows } = fromMermaid('flowchart TB\nA["A"]\nB["B"]\nA -. "x" .-> B\nA -. "y" .-> B');
  const x = arrows[0]!; const y = arrows[1]!;
  const property = { id: "P", kind: "object" as const, ...binding(x, arrows) };
  const data = { ...emptyExamples(), properties: [property] };
  expect(property.label).toBe("x");
  expect(resolveProperty(property, boxes, arrows).arrow).toBe(x);

  const remaining = [y];
  const error = "Missing relation arrow or matching label";
  expect(resolveProperty(property, boxes, remaining)).toEqual({ error });
  expect(examplesDiagnostics(data, boxes, remaining)).toEqual([{ location: "P", message: error }]);
  expect(property.label).toBe("x");

  // The panel explicitly removes the old label before applying the new binding.
  const { label: _label, ...rest } = property;
  const repaired = { ...rest, ...binding(y, remaining) };
  expect(repaired).not.toHaveProperty("label");
  expect(resolveProperty(repaired, boxes, remaining).arrow).toBe(y);
  expect(examplesDiagnostics({ ...data, properties: [repaired] }, boxes, remaining)).toEqual([]);
});
test("conflicts, invalid lexical values and mismatched object kinds remain stored data", () => {
  const d = sample(); d.classes.push({ box: "AgeValue" });
  d.datasets[0]!.assertions[1]!.object = { kind: "literal", value: "not an integer" };
  d.datasets[1]!.assertions[0]!.object = { kind: "literal", value: "Lab" };
  expect(isExamples(d)).toBe(true);
  const messages = examplesDiagnostics(d, diagram.boxes, diagram.arrows).map(d => d.message).join();
  expect(messages).toContain("also declared as a class"); expect(messages).toContain("Invalid xsd:integer"); expect(messages).toContain("Object kind");
  expect(readExamples(writeExamples(d)).data).toEqual(d);
});
test.each([
  ["007", "xsd:integer", true], ["-2", "xsd:integer", true], ["1.2", "xsd:integer", false],
  ["1e3", "xsd:decimal", false], [".5", "xsd:decimal", true], ["+01.50", "xsd:decimal", true],
  ["true", "xsd:boolean", true], ["0", "xsd:boolean", true], ["yes", "xsd:boolean", false], ["", "xsd:string", true],
] as const)("literal %s as %s", (value, type, valid) => expect(validLiteral(value, type)).toBe(valid));
test("saving and inserting patterns omit examples and leave source data intact", () => {
  const line = writeExamples(sample()); const d = fromMermaid(save(line));
  const patternText = patternFromSelection(d.boxes, d.arrows, BUILT_IN[0]!);
  expect(patternText).not.toContain("mermantics-examples");
  const insertion = remapInsertion(instantiate({ ...BUILT_IN[0]!, text: save(line) }, { x: 0, y: 0 }), { boxes: d.boxes, arrows: d.arrows, uses: [] });
  expect(insertion).not.toHaveProperty("examplesLine");
  expect(toMermaid(insertion.boxes, insertion.arrows)).not.toContain("mermantics-examples");
  expect(d.examplesLine).toBe(line);
  expect(readExamples().data).toEqual(emptyExamples());
});
test("explicit IRI local names survive version 1 serialization, history and recovery", () => {
  const data = sample(); data.classes[0]!.iri = "Human"; data.properties[0]!.iri = "WorksFor";
  data.datasets[0]!.individuals[0]!.iri = "PersonOne";
  const line = writeExamples(data);
  expect(readExamples(fromMermaid(save(line)).examplesLine).data).toEqual(data);
  expect(() => validateRecoveryDiagram(save(line))).not.toThrow();
  const entries = [{ area: "session" as const, key: MODES.comp.storageKey, text: save(line) }];
  expect(readRecovery(workspaces, recoveryFile(entries))).toEqual(entries);
  const h = new History(); h.reset(snapshotOf(diagram.boxes, diagram.arrows, [], diagram.useCase));
  h.record(snapshotOf(diagram.boxes, diagram.arrows, [], diagram.useCase, line));
  expect(h.undo()!.examplesLine).toBeUndefined(); expect(h.redo()!.examplesLine).toBe(line);
  // Semantic problems stay recoverable so users can repair them.
  data.classes[0]!.iri = ""; data.properties[0]!.iri = data.properties[1]!.id;
  expect(() => validateRecoveryDiagram(save(writeExamples(data)))).not.toThrow();
});
test.each(["class", "property", "individual"])("recovery rejects wrongly typed %s IRI local names", kind => {
  const data = sample();
  const entry = kind === "class" ? data.classes[0]! : kind === "property" ? data.properties[0]! : data.datasets[0]!.individuals[0]!;
  for (const bad of [null, 42, {}, []]) {
    (entry as any).iri = bad;
    expect(isExamples(data)).toBe(false);
    expect(() => validateRecoveryDiagram(save(`%% mermantics-examples ${JSON.stringify(data)}`))).toThrow();
  }
});
