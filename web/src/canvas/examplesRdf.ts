import { DataFactory, Writer, type Quad } from "n3";
import type { Arrow, Box } from "./model.js";
import { assertionProblems, individualProblems, propertyProblems, resolveProperty,
  type Dataset, type Diagnostic, type Examples } from "./examples.js";

export const RDF_PREFIXES = {
  "": "https://example.invalid/mermantics/",
  p: "https://example.invalid/mermantics/property/",
  i: "https://example.invalid/mermantics/individual/",
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  owl: "http://www.w3.org/2002/07/owl#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
};
export type EntityKind = "class" | "property" | "individual";
/** Encode every ID as one path segment, including punctuation and path separators. */
export function entityIri(kind: EntityKind, id: string): string {
  const segment = encodeURIComponent(id).replace(/[!'()*\.~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return RDF_PREFIXES[kind === "class" ? "" : kind === "property" ? "p" : "i"] + segment;
}
export interface DatasetRdf {
  quads: Quad[];
  omitted: Diagnostic[];
  undeclared: Diagnostic[];
  iris: { kind: EntityKind; id: string; iri: string }[];
}
/** Each dataset is independent. Labels, shapes and diagram arrow semantics never add RDF. */
export function datasetRdf(data: Examples, dataset: Dataset, boxes: Box[], arrows: Arrow[]): DatasetRdf {
  const result: DatasetRdf = { quads: [], omitted: [], undeclared: [], iris: [] };
  const { namedNode, literal, quad } = DataFactory;
  const type = namedNode(RDF_PREFIXES.rdf + "type");
  const omit = (location: string, messages: string[]) => result.omitted.push(...messages.map(message => ({ location, message })));
  function iri(kind: EntityKind, id: string, problems: string[]): string | undefined {
    let value: string | undefined;
    try { value = entityIri(kind, id); } catch { problems.push("ID cannot be encoded as an IRI (invalid Unicode)"); }
    if (problems.length) { omit(`${kind} ${id}`, problems); return; }
    result.iris.push({ kind, id, iri: value! });
    return value;
  }
  const classes = new Map<string, string>();
  for (const c of data.classes) {
    const value = iri("class", c.box, boxes.some(b => b.id === c.box) ? [] : ["Missing class box"]);
    if (value) {
      classes.set(c.box, value);
      result.quads.push(quad(namedNode(value), type, namedNode(RDF_PREFIXES.owl + "Class")));
    }
  }
  const properties = new Map<string, string>();
  for (const p of data.properties) {
    const value = iri("property", p.id, propertyProblems(p, data, boxes, arrows));
    if (value) {
      properties.set(p.id, value);
      result.quads.push(quad(namedNode(value), type, namedNode(RDF_PREFIXES.owl + (p.kind === "object" ? "ObjectProperty" : "DatatypeProperty"))));
    }
  }
  const individuals = new Map<string, string>();
  for (const i of dataset.individuals) {
    const problems = individualProblems(i, data, boxes);
    for (const c of i.classes) if (!classes.has(c) && data.classes.some(v => v.box === c) && boxes.some(b => b.id === c)) problems.push(`Class omitted from RDF: ${c}`);
    const value = iri("individual", i.id, problems);
    if (value) {
      individuals.set(i.id, value);
      result.quads.push(quad(namedNode(value), type, namedNode(RDF_PREFIXES.owl + "NamedIndividual")));
      for (const c of i.classes) result.quads.push(quad(namedNode(value), type, namedNode(classes.get(c)!)));
    }
  }
  for (const a of dataset.assertions) {
    const problems = assertionProblems(a, dataset, data);
    if (!individuals.has(a.subject)) problems.push(`Subject unavailable in RDF: ${a.subject}`);
    if (!properties.has(a.property)) problems.push(`Property unavailable in RDF: ${a.property}`);
    if (a.object.kind === "individual" && !individuals.has(a.object.id)) problems.push(`Object unavailable in RDF: ${a.object.id}`);
    if (problems.length) { omit(`assertion ${a.id}`, problems); continue; }
    const p = data.properties.find(p => p.id === a.property)!;
    const subject = namedNode(individuals.get(a.subject)!);
    const predicate = namedNode(properties.get(a.property)!);
    if (a.object.kind === "individual" && p.kind === "object") {
      result.quads.push(quad(subject, predicate, namedNode(individuals.get(a.object.id)!)));
    } else if (a.object.kind === "literal" && p.kind === "datatype") {
      result.quads.push(quad(subject, predicate, literal(a.object.value, namedNode(RDF_PREFIXES.xsd + p.valueType.slice(4)))));
    }
  }
  for (const b of boxes) if (!data.classes.some(c => c.box === b.id)) {
    result.undeclared.push({ location: `box ${b.id}`, message: "No class declaration (including visual value placeholders)" });
  }
  const bound = new Set(data.properties.map(p => resolveProperty(p, boxes, arrows).arrow?.id));
  for (const a of arrows) if (!bound.has(a.id)) {
    result.undeclared.push({ location: `arrow ${a.id}`, message: "No property declaration" });
  }
  return result;
}
export async function datasetTurtle(quads: Quad[]): Promise<string> {
  const writer = new Writer({ prefixes: RDF_PREFIXES });
  writer.addQuads(quads);
  return new Promise((resolve, reject) => writer.end((error, text) => {
    if (error) reject(error);
    else if (text === undefined) reject(new Error("Turtle writer returned no output"));
    else resolve(text);
  }));
}
