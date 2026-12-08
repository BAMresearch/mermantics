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
      :Person a owl:Class. :Organization a owl:Class.
      p:Person a owl:ObjectProperty. p:Age a owl:DatatypeProperty.
      i:Alice a owl:NamedIndividual, :Person, :Organization; p:Person i:Lab; p:Age "${lexical}"^^xsd:integer.
      i:Lab a owl:NamedIndividual, :Organization.
    `);
    expect(new Set(result.quads.map(q => JSON.stringify(q)))).toEqual(new Set(expected.map(q => JSON.stringify(q))));
    const turtle = await datasetTurtle(result.quads);
    for (const prefix of ["", "p", "i"]) expect(turtle).toContain(`@prefix ${prefix}: <${ns[prefix as "" | "p" | "i"]}>`);
    expect(new Set(new Parser().parse(turtle).map(q => JSON.stringify(q)))).toEqual(new Set(expected.map(q => JSON.stringify(q))));
    expect(result.undeclared.map(v => v.location)).toEqual(expect.arrayContaining(["box Value", "box Unused", `arrow ${diagram.arrows[2]!.id}`]));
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
  expect(result.quads).toHaveLength(6); // two classes, two properties, and Lab's two types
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
  expect(generate(data).quads).toEqual(before);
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
