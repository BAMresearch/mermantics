import { Parser } from "n3";
import { expect, test } from "vitest";
import { fromMermaid } from "../src/canvas/model.js";
import { writeExamples, type Examples } from "../src/canvas/examples.js";
import { datasetRdf, datasetTurtle, entityIri, RDF_PREFIXES as ns } from "../src/canvas/examplesRdf.js";
const diagram = fromMermaid('flowchart TB\nPerson["Person"]\nOrganization["Organization"]\nValue["Age"]\nUnused["Unused"]\nPerson -. "member" .-> Organization\nPerson -. "age" .-> Value\nUnused --> Person');
const sample = (): Examples => ({ version: 1, classes: [{ box: "Person" }, { box: "Organization" }], properties: [
  { id: "Person", source: "Person", target: "Organization", kind: "object" },
  { id: "Age", source: "Person", target: "Value", kind: "datatype", valueType: "xsd:integer" },
], datasets: ["A", "B"].map(id => ({ id, name: id, individuals: [
  { id: "Alice", name: "Display name", classes: ["Person", "Organization"] },
  { id: "Lab", name: "Lab", classes: ["Organization"] },
], assertions: [
  { id: "Membership", subject: "Alice", property: "Person", object: { kind: "individual", id: "Lab" } },
  { id: "Age", subject: "Alice", property: "Age", object: { kind: "literal", value: id === "A" ? "007" : "008" } },
] })) });
const generate = (data: Examples, index = 0) => datasetRdf(data, data.datasets[index]!, diagram.boxes, diagram.arrows);
test("exact OWL declarations and explicit content per dataset; Turtle preserves lexical values", async () => {
  const data = sample(); const saved = writeExamples(data);
  for (const [index, lexical] of [[0, "007"], [1, "008"]] as const) {
    const result = generate(data, index);
    expect(result.omitted).toEqual([]);
    const expected = new Parser().parse(Object.entries(ns).map(([p, iri]) => `@prefix ${p}: <${iri}>.\n`).join("") + `
      :Person a owl:Class; rdfs:label "Person". :Organization a owl:Class; rdfs:label "Organization".
      p:Person a owl:ObjectProperty; rdfs:label "member". p:Age a owl:DatatypeProperty; rdfs:label "age".
      i:Alice a owl:NamedIndividual, :Person, :Organization; rdfs:label "Display name"; p:Person i:Lab; p:Age "${lexical}"^^xsd:integer.
      i:Lab a owl:NamedIndividual, :Organization; rdfs:label "Lab".
    `);
    expect(new Set(result.quads.map(q => JSON.stringify(q)))).toEqual(new Set(expected.map(q => JSON.stringify(q))));
    const turtle = await datasetTurtle(result.quads);
    for (const prefix of ["", "p", "i"]) expect(turtle).toContain(`@prefix ${prefix}: <${ns[prefix as "" | "p" | "i"]}>`);
    expect(new Set(new Parser().parse(turtle).map(q => JSON.stringify(q)))).toEqual(new Set(expected.map(q => JSON.stringify(q))));
    expect(result.undeclared.map(v => v.location)).toEqual(expect.arrayContaining(["box Value", "box Unused"]));
  }
  expect(generate(data).iris.find(v => v.id === "Alice")!.iri).toBe(generate(data, 1).iris.find(v => v.id === "Alice")!.iri);
  expect(writeExamples(data)).toBe(saved);
});
test.each([["xsd:string", "007"], ["xsd:decimal", "+01.50"], ["xsd:boolean", "0"]] as const)("keeps %s lexical form %s", async (valueType, value) => {
  const data = sample(); data.properties[1] = { ...data.properties[1]!, kind: "datatype", valueType };
  data.datasets[0]!.assertions[1]!.object = { kind: "literal", value };
  const quads = new Parser().parse(await datasetTurtle(generate(data).quads));
  const object = quads.find(q => q.predicate.value === ns.p + "Age")!.object;
  expect(object.value).toBe(value); expect(object).toMatchObject({ datatype: { value: ns.xsd + valueType.slice(4) } });
});
test("invalid entries and their dependent assertions are omitted without repairing data", () => {
  const data = sample(); data.classes.push({ box: "Gone" });
  data.datasets[0]!.individuals[0]!.classes.push("Gone");
  data.datasets[0]!.assertions.push({ id: "Broken", subject: "Missing", property: "Missing", object: { kind: "individual", id: "Missing" } });
  const saved = writeExamples(data); const result = generate(data);
  expect(result.quads.some(q => q.subject.value === ns.i + "Alice")).toBe(false);
  expect(result.omitted.map(v => v.location)).toEqual(expect.arrayContaining(["class Gone", "individual Alice", "assertion Membership", "assertion Age", "assertion Broken"]));
  expect(result.quads).toHaveLength(11); // six declaration/type triples and five labels
  expect(writeExamples(data)).toBe(saved);
});
test.each(["literal", "kind", "arrow", "placeholder"])("excludes %s diagnostics and reports omissions", kind => {
  const data = sample();
  if (kind === "literal") data.datasets[0]!.assertions[1]!.object = { kind: "literal", value: "bad" };
  if (kind === "kind") data.datasets[0]!.assertions[1]!.object = { kind: "individual", id: "Lab" };
  if (kind === "arrow") data.properties[1]!.source = "Organization";
  if (kind === "placeholder") data.classes.push({ box: "Value" });
  const result = generate(data);
  expect(result.quads.some(q => q.predicate.value === ns.p + "Age")).toBe(false);
  expect(result.omitted.some(v => v.location === "assertion Age")).toBe(true);
  if (["arrow", "placeholder"].includes(kind)) expect(result.quads.some(q => q.subject.value === ns.p + "Age")).toBe(false);
});
test("ID encoding is deterministic, separates kinds and never uses names", () => {
  expect(entityIri("class", "Person")).toBe(ns[""] + "Person");
  expect(entityIri("individual", "a/b %é.#?")).toBe(ns.i + "a%2Fb%20%25%C3%A9%2E%23%3F");
  expect(entityIri("class", "property/Age")).not.toBe(entityIri("property", "Age"));
  expect(entityIri("class", "individual/Alice")).not.toBe(entityIri("individual", "Alice"));
  const data = sample(); const before = generate(data).quads;
  data.datasets[0]!.name = "Renamed"; data.datasets[0]!.individuals[0]!.name = "Renamed";
  expect(generate(data).quads.filter(q => q.predicate.value !== ns.rdfs + "label")).toEqual(before.filter(q => q.predicate.value !== ns.rdfs + "label"));
});
test("unencodable IDs are diagnosed, including dependent assertions", () => {
  const data = sample(); data.datasets[0]!.individuals[0]!.id = "\ud800";
  data.datasets[0]!.assertions[0]!.subject = "\ud800";
  const result = generate(data);
  expect(result.omitted.some(v => v.message.includes("invalid Unicode"))).toBe(true);
  expect(result.quads.some(q => q.predicate.value === ns.p + "Person")).toBe(false);
});
test("malformed Unicode literals are omitted instead of breaking Turtle download", async () => {
  const data = sample(); data.properties[1] = { ...data.properties[1]!, kind: "datatype", valueType: "xsd:string" };
  data.datasets[0]!.assertions[1]!.object = { kind: "literal", value: "\ud800" };
  const result = generate(data);
  expect(result.omitted.some(v => v.message.includes("Invalid xsd:string literal"))).toBe(true);
  const turtle = await datasetTurtle(result.quads);
  expect(() => encodeURIComponent(turtle)).not.toThrow();
});
test("explicit local names override IDs; renames only update labels", () => {
  const data = sample(); data.classes[0]!.iri = "Human"; data.properties[0]!.iri = "Member";
  for (const d of data.datasets) d.individuals[0]!.iri = "Someone";
  const result = generate(data);
  expect(result.iris.map(i => i.iri)).toEqual(expect.arrayContaining([ns[""] + "Human", ns.p + "Member", ns.i + "Someone"]));
  expect(generate(data, 1).iris).toEqual(result.iris);
  const renamedBoxes = diagram.boxes.map(b => ({ ...b, data: { ...b.data, name: "New class label" } }));
  const renamedArrows = diagram.arrows.map(a => ({ ...a, data: { ...a.data!, words: "New property label" } }));
  data.datasets[0]!.individuals[0]!.name = "New individual label";
  const renamed = datasetRdf(data, data.datasets[0]!, renamedBoxes, renamedArrows);
  expect(renamed.iris).toEqual(result.iris);
  expect(renamed.quads.filter(q => q.predicate.value === ns.rdfs + "label").map(q => q.object.value))
    .toEqual(expect.arrayContaining(["New class label", "New property label", "New individual label"]));
});
test.each(["class", "property", "individual"] as const)("duplicate %s local names omit all conflicts and dependent content", kind => {
  const data = sample();
  const entries = kind === "class" ? data.classes : kind === "property" ? data.properties : data.datasets[0]!.individuals;
  // Includes a collision with the second entry's legacy ID fallback.
  entries[0]!.iri = kind === "class" ? "Organization" : kind === "property" ? "Age" : "Lab";
  const result = generate(data);
  expect(result.omitted.filter(d => d.message.startsWith("Duplicate IRI local name"))).toHaveLength(2);
  expect(result.iris.filter(i => i.kind === kind)).toEqual([]);
  expect(result.quads.some(q => q.predicate.value === ns.p + "Person" || q.predicate.value === ns.p + "Age")).toBe(false);
});
test.each(["class", "property", "individual"] as const)("empty %s local names remain data but are omitted", kind => {
  const data = sample();
  const entry = kind === "class" ? data.classes[0]! : kind === "property" ? data.properties[0]! : data.datasets[0]!.individuals[0]!;
  entry.iri = " ";
  expect(() => writeExamples(data)).not.toThrow();
  expect(generate(data).omitted.some(d => d.message === "IRI local name must not be empty")).toBe(true);
});
test("empty display names produce no label; same local names across kinds are valid", () => {
  const data = sample();
  data.classes[0]!.iri = data.properties[0]!.iri = data.datasets[0]!.individuals[0]!.iri = "Same";
  data.datasets[0]!.individuals.forEach(i => { i.name = ""; });
  const result = datasetRdf(data, data.datasets[0]!, diagram.boxes.map(b => ({ ...b, data: { ...b.data, name: "" } })),
    diagram.arrows.map(a => ({ ...a, data: { ...a.data!, words: "" } })));
  expect(result.omitted).toEqual([]);
  expect(result.quads.some(q => q.predicate.value === ns.rdfs + "label")).toBe(false);
});
test("undeclared arrows use display descriptions and subclass arrows have a separate list", () => {
  const data = sample(); data.properties = [];
  const arrows = [...diagram.arrows, { ...diagram.arrows[0]!, id: "internal-inherit-id", data: { ...diagram.arrows[0]!.data!, kind: "inherit" as const, words: "is a kind of" } }];
  const result = datasetRdf(data, data.datasets[0]!, diagram.boxes, arrows);
  expect(result.undeclared.map(d => d.location)).toContain("Person → Organization: member");
  expect(result.subclasses).toEqual(["Person → Unused: is a kind of", "Person → Organization: is a kind of"]);
  for (const arrow of arrows) expect(JSON.stringify([...result.undeclared, ...result.subclasses])).not.toContain(arrow.id);
  expect(result.quads.some(q => q.predicate.value === ns.rdfs + "subClassOf")).toBe(false);
});
