import type { Arrow, Box } from "./model.js";
import { isRecord } from "./validation.js";

export const EXAMPLES_PREFIX = "%% mermantics-examples ";
export const VALUE_TYPES = ["xsd:string", "xsd:integer", "xsd:decimal", "xsd:boolean"] as const;
export type ValueType = typeof VALUE_TYPES[number];
export interface ClassDeclaration { box: string; iri?: string }
export type Property = { id: string; source: string; target: string; label?: string; iri?: string } &
  ({ kind: "object" } | { kind: "datatype"; valueType: ValueType });
export interface Individual { id: string; name: string; classes: string[]; iri?: string }
export interface Assertion {
  id: string; subject: string; property: string;
  object: { kind: "individual"; id: string } | { kind: "literal"; value: string };
}
export interface Dataset { id: string; name: string; individuals: Individual[]; assertions: Assertion[] }
export interface Examples { version: 1; classes: ClassDeclaration[]; properties: Property[]; datasets: Dataset[] }
export const emptyExamples = (): Examples => ({ version: 1, classes: [], properties: [], datasets: [] });
const string = (x: unknown): x is string => typeof x === "string";
const id = (x: unknown): x is string => string(x) && x.trim().length > 0;
function fields(x: unknown, required: string[], optional: string[] = []): x is Record<string, unknown> {
  return isRecord(x) && required.every(k => Object.hasOwn(x, k)) && Object.keys(x).every(k => [...required, ...optional].includes(k));
}
function unique<T>(xs: T[], key: (x: T) => string): boolean { return new Set(xs.map(key)).size === xs.length; }
function array<T>(x: unknown, check: (v: unknown) => v is T, key: (v: T) => string): x is T[] {
  return Array.isArray(x) && x.every(check) && unique(x, key);
}
function optionalIri(x: Record<string, unknown>): boolean { return !Object.hasOwn(x, "iri") || string(x.iri); }
export function localName(entry: { iri?: string; id?: string; box?: string }): string { return entry.iri ?? entry.id ?? entry.box!; }
export function iriProblems(entry: { iri?: string; id?: string; box?: string }, peers: { iri?: string; id?: string; box?: string }[]): string[] {
  const name = localName(entry);
  if (!name.trim()) return ["IRI local name must not be empty"];
  if (!name.isWellFormed()) return ["IRI local name contains invalid Unicode"];
  return peers.filter(p => localName(p) === name).length > 1 ? [`Duplicate IRI local name: ${name}`] : [];
}
export function classProblems(c: ClassDeclaration, data: Examples, boxes: Box[]): string[] {
  return [...iriProblems(c, data.classes), ...(!boxes.some(b => b.id === c.box) ? ["Missing class box"] : [])];
}
function isClass(x: unknown): x is ClassDeclaration { return fields(x, ["box"], ["iri"]) && id(x.box) && optionalIri(x); }
function isProperty(x: unknown): x is Property {
  return isRecord(x) && fields(x, ["id", "source", "target", "kind", ...(x.kind === "datatype" ? ["valueType"] : [])], ["label", "iri"]) && optionalIri(x)
    && id(x.id) && id(x.source) && id(x.target) && (x.label === undefined || string(x.label))
    && (x.kind === "object" || x.kind === "datatype" && VALUE_TYPES.includes(x.valueType as ValueType));
}
function isIndividual(x: unknown): x is Individual {
  return fields(x, ["id", "name", "classes"], ["iri"]) && optionalIri(x) && id(x.id) && string(x.name)
    && array(x.classes, id, v => v) && x.classes.length > 0;
}
function isAssertion(x: unknown): x is Assertion {
  if (!fields(x, ["id", "subject", "property", "object"]) || !id(x.id) || !id(x.subject) || !id(x.property)) return false;
  const o = x.object;
  return fields(o, ["kind", "id"]) && o.kind === "individual" && id(o.id)
    || fields(o, ["kind", "value"]) && o.kind === "literal" && string(o.value);
}
function isDataset(x: unknown): x is Dataset {
  return fields(x, ["id", "name", "individuals", "assertions"]) && id(x.id) && string(x.name)
    && array(x.individuals, isIndividual, v => v.id) && array(x.assertions, isAssertion, v => v.id);
}
/** References need not resolve for data to be structurally valid. */
export function isExamples(x: unknown): x is Examples {
  return fields(x, ["version", "classes", "properties", "datasets"]) && x.version === 1
    && array(x.classes, isClass, v => v.box) && array(x.properties, isProperty, v => v.id)
    && unique(x.properties, v => JSON.stringify([v.source, v.target, v.label ?? null]))
    && array(x.datasets, isDataset, v => v.id);
}
export function readExamples(line?: string): { data: Examples; error?: string } {
  if (line === undefined) return { data: emptyExamples() };
  try {
    const match = /^\s*%%\s*mermantics-examples\s+([^\r\n]+)$/.exec(line);
    if (!match) throw new Error();
    const data: unknown = JSON.parse(match[1]!);
    if (!isExamples(data)) throw new Error();
    return { data };
  } catch { return { data: emptyExamples(), error: "The examples metadata could not be read (invalid JSON, schema, version or duplicate declarations)." }; }
}
export function writeExamples(data: Examples): string {
  if (!isExamples(data)) throw new Error("Invalid examples data");
  return EXAMPLES_PREFIX + JSON.stringify(data);
}
export function binding(arrow: Arrow, arrows: Arrow[]): Pick<Property, "source" | "target" | "label"> {
  const peers = arrows.filter(a => a.data?.kind === "relation" && a.source === arrow.source && a.target === arrow.target);
  return { source: arrow.source, target: arrow.target, ...(peers.length > 1 ? { label: arrow.data?.words ?? "" } : {}) };
}
export function resolveProperty(p: Property, boxes: Box[], arrows: Arrow[]): { arrow?: Arrow; error?: string } {
  if (![p.source, p.target].every(id => boxes.some(b => b.id === id))) return { error: "Missing source or target box" };
  const peers = arrows.filter(a => a.data?.kind === "relation" && a.source === p.source && a.target === p.target);
  if (peers.length > 1 && p.label === undefined) return { error: "Ambiguous relation arrow; choose a unique label" };
  const matches = p.label !== undefined ? peers.filter(a => a.data?.words === p.label) : peers;
  if (!matches.length) return { error: "Missing relation arrow or matching label" };
  if (matches.length !== 1) return { error: "Ambiguous relation arrow; choose a unique label" };
  return { arrow: matches[0] };
}
export function validLiteral(value: string, type: ValueType): boolean {
  if (!value.isWellFormed()) return false;
  switch (type) {
    case "xsd:string": return true;
    case "xsd:integer": return /^[+-]?\d+$/.test(value);
    case "xsd:decimal": return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value);
    case "xsd:boolean": return /^(true|false|0|1)$/.test(value);
  }
}
export interface Diagnostic { location: string; message: string }
export function propertyProblems(p: Property, data: Examples, boxes: Box[], arrows: Arrow[]): string[] {
  const out: string[] = iriProblems(p, data.properties);
  const { error } = resolveProperty(p, boxes, arrows);
  if (error) out.push(error);
  if (p.kind === "datatype" && data.classes.some(c => c.box === p.target)) out.push("Value placeholder is also declared as a class");
  return out;
}
export function individualProblems(i: Individual, data: Examples, boxes: Box[]): string[] {
  return i.classes.filter(c => !data.classes.some(v => v.box === c) || !boxes.some(b => b.id === c))
    .map(c => `Missing declared class: ${c}`);
}
export function assertionProblems(a: Assertion, d: Dataset, data: Examples): string[] {
  const out: string[] = [];
  if (!d.individuals.some(i => i.id === a.subject)) out.push(`Missing subject: ${a.subject}`);
  if (a.object.kind === "individual" && !d.individuals.some(i => i.id === (a.object as { id: string }).id)) out.push(`Missing object: ${a.object.id}`);
  const p = data.properties.find(p => p.id === a.property);
  if (!p) out.push(`Missing property: ${a.property}`);
  else if ((p.kind === "object") !== (a.object.kind === "individual")) out.push("Object kind does not match property");
  else if (p.kind === "datatype" && a.object.kind === "literal" && !validLiteral(a.object.value, p.valueType)) out.push(`Invalid ${p.valueType} literal: ${a.object.value}`);
  return out;
}
export function examplesDiagnostics(data: Examples, boxes: Box[], arrows: Arrow[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const add = (location: string, messages: string[]) => out.push(...messages.map(message => ({ location, message })));
  for (const c of data.classes) add(c.box, classProblems(c, data, boxes));
  for (const p of data.properties) add(p.id, propertyProblems(p, data, boxes, arrows));
  for (const d of data.datasets) {
    for (const i of d.individuals) add(`${d.name} / ${i.name}`, [...individualProblems(i, data, boxes), ...iriProblems(i, d.individuals)]);
    for (const a of d.assertions) add(`${d.name} / ${a.id}`, assertionProblems(a, d, data));
  }
  return out;
}
