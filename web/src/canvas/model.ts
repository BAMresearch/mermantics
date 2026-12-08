/**
 * The canvas model (boxes, arrows and where the boxes sit) and its Mermaid form.
 *
 * The canvas is the editor; Mermaid is the file format. Export writes the same conventions
 * the checker reads (docs/checker.md, "How the diagram is read"), plus comment lines with the box
 * positions and the box kinds (the shape each box is drawn as), which Mermaid and the
 * checker both ignore. Import reads any diagram the checker reads; boxes without a stored
 * position are placed by the automatic layout, and boxes without a stored kind get one from
 * their class (App.classify).
 */

import { readExamples } from "./examples.js";
import { hasStrings, isPosition, isRecord, isRecordList, isStringArray } from "./validation.js";

import type { Edge as FlowEdge, Node as FlowNode } from "@xyflow/react";

import { edit, labels, mermaid } from "../core/index.js";
import { DATASTORE_KINDS, IS_ATTACHED_TO, IS_PARENT_OF, isShapeKind, wordsFor, type OpenbisInfo, type ShapeKind } from "./palette.js";

export interface Problem {
  level: "error" | "warning" | "note";
  message: string;
  details: string;
}

export interface BoxData extends Record<string, unknown> {
  name: string;
  kind: ShapeKind;
  classId: string; // "" if none yet
  autoClassify?: string; // class awaiting an automatic shape; omit its temporary other kind on export
  classLabel: string; // the ontology's label for classId
  lines: string[]; // extra text lines (fields, comments); for a vocabulary: "CODE: ID label"
  css: string[]; // Mermaid style classes, kept on import and export
  problems: Problem[];
  tags?: string[]; // only for drawing: the competency questions that use this box ("Q1")
  plain?: boolean; // only for drawing: process modelling, so no "kind of thing not chosen yet"
  caption?: string; // only for drawing: the section's name for the box's shape
  kindName?: string; // process modelling: the user's own kind for a "something else" box, e.g. "Location"
  status?: string; // only for drawing: design options, "proposed", "changed" or "deprecated"
  onRename?: (name: string) => void; // only for drawing: commit an inline name edit
  openbis?: OpenbisInfo; // BAM Data Store boxes: object or dataset type, and where the object lives
}

export interface ArrowData extends Record<string, unknown> {
  lane?: number; // drawing only: offset among arrows joining the same pair
  laneLabelWidth?: number; // drawing only: space reserved for the widest label
  kind: "relation" | "inherit";
  name: string; // the ontology's label for `curie` (for an own relation without a parent: its name)
  curie: string; // property ID, "" for none
  words: string; // what the canvas shows on the arrow
  // An own relation: a name the user made up. With a curie it is a more specific kind of that
  // ontology relation and checked as one; without, it is not linked to the ontology.
  own: boolean;
  problems: Problem[];
}

export type Box = FlowNode<BoxData, "box">;

// ---- use case (workshop) -------------------------------------------------------------------

export const PRIORITIES = ["must", "should", "could", ""] as const;
export type Priority = typeof PRIORITIES[number];

/** "As a <role>, I want <want>, so that <benefit>." */
export interface Story {
  id: string;
  role: string;
  want: string;
  benefit: string;
  priority: Priority;
}

/** A question the data model should be able to answer, and the boxes it needs. */
export interface Question {
  id: string;
  text: string;
  boxes: string[]; // box ids
}

/** Something to clarify after the workshop. */
export interface OpenPoint {
  id: string;
  text: string;
  done: boolean;
}

export interface UseCase {
  title: string;
  description: string;
  stories: Story[];
  questions: Question[];
  openPoints: OpenPoint[];
}

/** Strict persisted shape; unlike readUseCase, this never repairs or drops fields. */
export function isUseCase(value: unknown): value is UseCase {
  return isRecord(value) && hasStrings(value, ["title", "description"])
    && isRecordList(value.stories, (s) => hasStrings(s, ["id", "role", "want", "benefit"])
      && PRIORITIES.some((p) => p === s.priority))
    && isRecordList(value.questions, (q) => hasStrings(q, ["id", "text"]) && isStringArray(q.boxes))
    && isRecordList(value.openPoints, (p) => hasStrings(p, ["id", "text"]) && typeof p.done === "boolean");
}

export function emptyUseCase(): UseCase {
  return { title: "", description: "", stories: [], questions: [], openPoints: [] };
}

export function isEmptyUseCase(u: UseCase): boolean {
  return !u.title && !u.description && !u.stories.length && !u.questions.length && !u.openPoints.length;
}

/** A use case read from JSON, with anything missing or of the wrong type left out. */
function readUseCase(raw: unknown): UseCase {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Record<string, unknown>[] : []);
  return {
    title: str(o.title),
    description: str(o.description),
    stories: list(o.stories).map((x, i) => ({
      id: str(x.id) || `s${i + 1}`, role: str(x.role), want: str(x.want), benefit: str(x.benefit),
      priority: (PRIORITIES.some((p) => p === x.priority) ? str(x.priority) : "") as Priority,
    })),
    questions: list(o.questions).map((x, i) => ({
      id: str(x.id) || `q${i + 1}`, text: str(x.text),
      boxes: Array.isArray(x.boxes) ? x.boxes.filter((b): b is string => typeof b === "string") : [],
    })),
    openPoints: list(o.openPoints).map((x, i) => ({ id: str(x.id) || `p${i + 1}`, text: str(x.text), done: x.done === true })),
  };
}
export type Arrow = FlowEdge<ArrowData>;

const LAYOUT_PREFIX = "%% mermantics-layout ";
const KINDS_PREFIX = "%% mermantics-kinds ";
const KIND_NAMES_PREFIX = "%% mermantics-kind-names ";
const USE_CASE_PREFIX = "%% mermantics-usecase ";
const PATTERN_USES_PREFIX = "%% mermantics-pattern-uses ";

const CLASS_DEFS = [
  "classDef base fill:#e5e7eb,stroke:#6b7280,stroke-width:2px,color:#111827",
  "classDef upper fill:#ffffff,stroke:#9ca3af,stroke-width:2px,color:#374151",
  "classDef local fill:#dbeafe,stroke:#1d4ed8,stroke-width:2px,color:#0f172a",
  "classDef vocab fill:#f5f3ff,stroke:#7c3aed,color:#0f172a",
  "classDef note fill:#fffbeb,stroke:#d97706,color:#374151",
];

// BAM Data Store boxes, in the colours of the Data Store guide; only written when used.
const DATASTORE_CLASS_DEFS: Record<string, string> = {
  dsdo: "classDef dsdo fill:#fff2cc,stroke:#d6b656,color:#0f172a",
  dsmake: "classDef dsmake fill:#d5e8d4,stroke:#82b366,color:#0f172a",
  dsuse: "classDef dsuse fill:#e1d5e7,stroke:#9673a6,color:#0f172a",
  dsdata: "classDef dsdata fill:#f8cecc,stroke:#b85450,color:#0f172a",
  dsobject: "classDef dsobject fill:#f1f5f9,stroke:#64748b,color:#0f172a",
};
// Design options (PMD Hackathon - Computations): what a box is in the design; only written when used.
const TERM_CLASS_DEFS: Record<string, string> = {
  proposed: "classDef proposed fill:#ecfdf5,stroke:#059669,stroke-width:2px,stroke-dasharray:6 3,color:#0f172a",
  changed: "classDef changed fill:#fff7ed,stroke:#ea580c,stroke-width:2px,color:#0f172a",
  deprecated: "classDef deprecated fill:#f1f5f9,stroke:#94a3b8,stroke-dasharray:2 2,color:#64748b",
};
const DATASTORE_CSS: Partial<Record<ShapeKind, string>> = {
  step: "dsdo", sample: "dsmake", chemical: "dsuse", instrument: "dsuse", dataset: "dsdata", object: "dsobject",
};

/** How the Data Store fields are written as label lines, so the Mermaid file reads well. */
const OPENBIS_LINES: [keyof OpenbisInfo, string][] = [
  ["area", "In"], ["space", "Space"], ["project", "Project"], ["collection", "Collection"],
];

function openbisLines(kind: ShapeKind, o: OpenbisInfo): string[] {
  const out = [`${kind === "dataset" ? "Dataset type" : "Object type"}: ${o.type}`];
  if (kind !== "dataset") for (const [k, word] of OPENBIS_LINES) if (o[k]) out.push(`${word}: ${o[k]}`);
  return out;
}

/** Takes the Data Store field lines out of `lines`. */
function readOpenbis(lines: string[]): { openbis: OpenbisInfo; rest: string[] } {
  const openbis: OpenbisInfo = { type: "", area: "", space: "", project: "", collection: "" };
  const rest: string[] = [];
  for (const line of lines) {
    const m = /^(Object type|Dataset type|In|Space|Project|Collection):\s*(.*)$/u.exec(line);
    if (!m) {
      rest.push(line);
      continue;
    }
    const value = m[2]!.trim();
    if (m[1] === "Object type" || m[1] === "Dataset type") openbis.type = value;
    else openbis[OPENBIS_LINES.find(([, w]) => w === m[1])![0]] = value;
  }
  return { openbis, rest };
}

// ---- ids -----------------------------------------------------------------------------------

/** A Mermaid-safe box id from a name, not yet in `taken`. */
export function makeId(name: string, taken: Set<string>): string {
  const words = name.normalize("NFKD").replace(/\p{M}/gu, "").split(/[^A-Za-z0-9]+/).filter((w) => w);
  let base = words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join("") || "Box";
  if (!/^[A-Za-z_]/.test(base)) base = `B${base}`;
  if (!edit.isValidId(base)) base = `${base}Box`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}${n}`;
  return id;
}

// ---- export --------------------------------------------------------------------------------

function boxLabel(d: BoxData): string {
  if (d.kind === "note") return edit.writeBoxLabel({ name: d.name, bold: true, lines: d.lines.map((text) => ({ text })) });
  if (d.kind === "vocab") {
    const lines = d.lines.filter((l) => l.trim()).map((l) => ({ text: l }));
    return edit.writeBoxLabel({ name: d.name, bold: true, lines });
  }
  const lines: edit.LabelLine[] = [];
  if (d.classId) lines.push({ code: "", curie: d.classId, label: d.classLabel });
  if (d.openbis && DATASTORE_KINDS.has(d.kind)) lines.push(...openbisLines(d.kind, d.openbis).map((text) => ({ text })));
  const extra = d.lines.filter((l) => l.trim());
  if (extra.length) lines.push({ text: "" }, ...extra.map((text) => ({ text })));
  return edit.writeBoxLabel({ name: d.name, bold: true, lines });
}

function styleClass(d: BoxData): string {
  if (d.kind === "note") return "note";
  if (d.kind === "vocab") return "vocab";
  if (d.openbis && DATASTORE_CSS[d.kind]) return DATASTORE_CSS[d.kind]!;
  return d.css.find((c) => c !== "note" && c !== "vocab") ?? "local";
}

/** Mermaid text for the canvas. Arrows are written in canvas order, so finding `edgeIndex` = arrow index. */
export function toMermaid(boxes: Box[], arrows: Arrow[], useCase: UseCase = emptyUseCase(), patternUses: unknown[] = [],
                          direction = "TB", examplesLine?: string): string {
  const out = [`flowchart ${direction}`, ""];
  for (const b of boxes) out.push(`    ${b.id}["${boxLabel(b.data)}"]:::${styleClass(b.data)}`);
  out.push("");
  for (const a of arrows) {
    const d = a.data!;
    if (d.kind === "inherit") {
      // Parent --> Child (the checker's default). On the canvas the arrow goes child -> parent.
      out.push(`    ${a.target} --> ${a.source}`);
    } else {
      // Own relation: "heated in<br>RO_0000057 has participant", like a box: name, then ID and label.
      const label = d.own
        ? [d.words, d.curie ? `${d.curie} ${d.name}`.trim() : ""].filter((x) => x).map((x) => edit.escapeText(x)).join("<br>")
        : edit.writeArrowLabel({ name: d.name, curie: d.curie, lines: [] });
      out.push(label
        ? `    ${a.source} -. "${label}" .-> ${a.target}`
        : `    ${a.source} -.-> ${a.target}`);
    }
  }
  const used = new Set(boxes.map((b) => styleClass(b.data)));
  const defs = [...CLASS_DEFS, ...Object.entries({ ...DATASTORE_CLASS_DEFS, ...TERM_CLASS_DEFS })
    .filter(([c]) => used.has(c)).map(([, d]) => d)];
  out.push("", ...defs.map((c) => `    ${c}`), "");
  const pos: Record<string, [number, number]> = Object.create(null);
  for (const b of boxes) {
    const position = [Math.round(b.position.x), Math.round(b.position.y)];
    // Editing and pattern placement can exceed the import bounds. Omit those
    // positions so the exported document stays recoverable and requests layout.
    if (isPosition(position)) pos[b.id] = position;
  }
  out.push(LAYOUT_PREFIX + JSON.stringify(pos));
  // Notes and lists of options are known from their style class; the other kinds are kept here.
  const kinds: Record<string, ShapeKind> = Object.create(null);
  for (const b of boxes) {
    const awaiting = b.data.kind === "other" && b.data.classId && b.data.autoClassify === b.data.classId;
    if (b.data.kind !== "note" && b.data.kind !== "vocab" && !awaiting) kinds[b.id] = b.data.kind;
  }
  if (Object.keys(kinds).length) out.push(KINDS_PREFIX + JSON.stringify(kinds));
  // The user's own kinds of thing for "something else" boxes (process modelling).
  const kindNames: Record<string, string> = Object.create(null);
  for (const b of boxes) if (b.data.kind === "other" && b.data.kindName?.trim()) kindNames[b.id] = b.data.kindName.trim();
  if (Object.keys(kindNames).length) out.push(KIND_NAMES_PREFIX + JSON.stringify(kindNames));
  if (!isEmptyUseCase(useCase)) {
    // Links to boxes that no longer exist are dropped.
    const ids = new Set(boxes.map((b) => b.id));
    const kept = { ...useCase, questions: useCase.questions.map((q) => ({ ...q, boxes: q.boxes.filter((b) => ids.has(b)) })) };
    out.push(USE_CASE_PREFIX + JSON.stringify(kept));
  }
  if (patternUses.length) out.push(PATTERN_USES_PREFIX + JSON.stringify(patternUses));
  if (examplesLine !== undefined) out.push(examplesLine);
  out.push("");
  return out.join("\n");
}

// ---- import --------------------------------------------------------------------------------

export interface Imported {
  examplesLine?: string;
  boxes: Box[];
  arrows: Arrow[];
  positioned: boolean; // true if every box had a stored position
  useCase: UseCase;
  patternUses: unknown; // read with patterns.readUses
  warnings: string[];
  /** Classed boxes without an explicitly stored shape, eligible for automatic classification. */
  unclassified: string[];
}

function readBox(raw: string, css: Set<string>, storedKind: unknown): Pick<BoxData, "name" | "kind" | "classId" | "classLabel" | "lines" | "css" | "openbis"> {
  const vocab = css.has("vocab");
  const note = css.has("note");
  const segs = labels.segments(raw);
  // The first line is always the name, even when empty (segments trims whitespace).
  const name = segs[0] ?? "";
  const rest = segs.slice(1);
  const kind: ShapeKind = note ? "note" : vocab ? "vocab"
    : isShapeKind(storedKind) && storedKind !== "note" && storedKind !== "vocab" ? storedKind : "other";
  // Only lines before the first blank line can be structured fields. Older labels
  // without a separator retain their field interpretation; their intent is ambiguous.
  const separator = note || vocab ? -1 : rest.indexOf("");
  let fields = separator < 0 ? rest : rest.slice(0, separator);
  const notes = separator < 0 ? [] : rest.slice(separator + 1);
  let openbis: OpenbisInfo | undefined;
  if (DATASTORE_KINDS.has(kind)) {
    const parsed = readOpenbis(fields);
    openbis = parsed.openbis;
    fields = parsed.rest;
  }
  let classId = "";
  let classLabel = "";
  const lines: string[] = [];
  for (const seg of fields) {
    const ids = [...seg.matchAll(new RegExp(labels.CURIE_RE.source, "gu"))].map((m) => m[0]);
    if (!vocab && !note && !classId && ids.length === 1 && seg.startsWith(ids[0]!)) {
      classId = ids[0]!;
      classLabel = seg.slice(classId.length).trim();
    } else if (seg || vocab || note) {
      if (seg) lines.push(seg);
    }
  }
  lines.push(...notes.filter((s) => s));
  return { name, kind, classId, classLabel, lines, css: [...css], ...(openbis ? { openbis } : {}) };
}

function readArrow(raw: string): { name: string; curie: string; words: string; own: boolean } {
  const segs = labels.segments(raw).filter((s) => s);
  const curie = labels.findCuries(raw)[0] ?? "";
  if (!curie) {
    const name = segs[0] ?? "";
    return { name, curie, words: name, own: true };
  }
  // "heated in" / "RO_0000057 has participant": an own name, then the ID with the ontology label.
  const withId = segs.find((s) => s.startsWith(`${curie} `));
  const other = segs.find((s) => !s.includes(curie));
  if (withId && other) return { name: withId.slice(curie.length).trim(), curie, words: other, own: true };
  const name = segs.find((s) => s !== curie) ?? "";
  return { name, curie, words: wordsFor(curie, name || curie), own: false };
}

export function fromMermaid(text: string): Imported {
  const diagram = mermaid.parse(text);
  const warnings = diagram.findings.map((f) => `${f.where ? `${f.where}: ` : ""}${f.message}`);
  const exampleLines = text.split(/\r?\n/).filter(line => /^\s*%%\s*mermantics-examples(?:\s|$)/.test(line));
  const examplesLine = exampleLines.length ? exampleLines.join("\n") : undefined;
  const examplesError = readExamples(examplesLine).error;
  if (examplesError) warnings.push(examplesError);
  const pos = new Map<string, [number, number]>();
  let kinds: Record<string, unknown> = {};
  let kindNames: Record<string, unknown> = {};
  let useCase = emptyUseCase();
  let patternUses: unknown = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith(PATTERN_USES_PREFIX)) {
      try {
        patternUses = JSON.parse(t.slice(PATTERN_USES_PREFIX.length));
      } catch {
        warnings.push("the list of patterns used in this file could not be read");
      }
    }
    if (t.startsWith(USE_CASE_PREFIX.trim())) {
      try {
        useCase = readUseCase(JSON.parse(t.slice(USE_CASE_PREFIX.trim().length)));
      } catch {
        warnings.push("the use case notes in this file could not be read");
      }
    }
    if (t.startsWith(KINDS_PREFIX)) {
      try {
        const raw = JSON.parse(t.slice(KINDS_PREFIX.length)) as unknown;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) kinds = raw as Record<string, unknown>;
      } catch {
        warnings.push("the stored box kinds could not be read");
      }
    }
    if (t.startsWith(KIND_NAMES_PREFIX)) {
      try {
        const raw = JSON.parse(t.slice(KIND_NAMES_PREFIX.length)) as unknown;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) kindNames = raw as Record<string, unknown>;
      } catch {
        warnings.push("the names of your own kinds of thing could not be read");
      }
    }
    if (/^%% mermantics-layout(?:\s|$)/.test(t)) {
      pos.clear();
      try {
        const raw: unknown = JSON.parse(t.slice(LAYOUT_PREFIX.trim().length));
        if (!isRecord(raw)) throw new Error("Invalid layout metadata");
        let invalid = false;
        for (const [id, position] of Object.entries(raw)) {
          if (isPosition(position)) pos.set(id, position);
          else invalid = true;
        }
        if (invalid) warnings.push("some stored box positions were invalid and were discarded; diagrams with missing positions are automatically laid out again");
      } catch {
        warnings.push("the stored box positions could not be read; the boxes were laid out again");
      }
    }
  }
  const boxes: Box[] = [];
  for (const node of diagram.nodes.values()) {
    const p = pos.get(node.id);
    const data = readBox(node.label, node.css, kinds[node.id]);
    const extra: Partial<BoxData> = {};
    if (data.kind === "other" && data.classId && !isShapeKind(kinds[node.id])) extra.autoClassify = data.classId;
    const kindName = kindNames[node.id];
    if (data.kind === "other" && typeof kindName === "string" && kindName.trim()) extra.kindName = kindName.trim();
    if (DATASTORE_KINDS.has(data.kind)) {
      data.css = data.css.filter((c) => !(c in DATASTORE_CLASS_DEFS));
    }
    boxes.push({ id: node.id, type: "box", position: { x: p?.[0] ?? 0, y: p?.[1] ?? 0 }, data: { ...data, ...extra, problems: [] } });
  }
  // Data Store kinds come from the file metadata, never from the selected editor section.
  const boxKinds = new Map(boxes.map((b) => [b.id, b.data.kind]));
  const isDataStoreObject = (kind: ShapeKind | undefined) =>
    kind !== undefined && kind !== "dataset" && DATASTORE_KINDS.has(kind);
  const arrows: Arrow[] = diagram.edges.map((e, i) => {
    if (e.kind === "inherit") {
      return { id: `a${i}`, source: e.dst, target: e.src,
               data: { kind: "inherit", name: "", curie: "", words: "is a kind of", own: false, problems: [] } };
    }
    const { name, curie, words, own } = readArrow(e.label);
    // Data Store files from before the arrows had openBIS names: "parent of" is now "is parent
    // of", and "Step has dataset Data" is now "Data is attached to Step". Only migrate
    // links whose endpoint kinds identify that legacy meaning; leave ambiguous links alone.
    const sourceKind = boxKinds.get(e.src);
    const targetKind = boxKinds.get(e.dst);
    if (own && !curie && name === "parent of" && isDataStoreObject(sourceKind) && isDataStoreObject(targetKind)) {
      return { id: `a${i}`, source: e.src, target: e.dst,
               data: { kind: "relation", name: IS_PARENT_OF, curie, words: IS_PARENT_OF, own, problems: [] } };
    }
    if (own && !curie && name === "has dataset" && isDataStoreObject(sourceKind) && targetKind === "dataset") {
      return { id: `a${i}`, source: e.dst, target: e.src,
               data: { kind: "relation", name: IS_ATTACHED_TO, curie, words: IS_ATTACHED_TO, own, problems: [] } };
    }
    return { id: `a${i}`, source: e.src, target: e.dst, data: { kind: "relation", name, curie, words, own, problems: [] } };
  });
  const unclassified = boxes.filter((b) => b.data.kind === "other" && b.data.classId && !isShapeKind(kinds[b.id]))
    .map((b) => b.id);
  return { examplesLine, boxes, arrows, unclassified, positioned: boxes.every((b) => pos.has(b.id)), useCase, patternUses, warnings };
}
