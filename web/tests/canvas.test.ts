// The canvas editor's Mermaid import and export, and the relations offered when drawing
// an arrow.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, test } from "vitest";

import { fromMermaid, toMermaid } from "../src/canvas/model.js";
import { MAX_POSITION_COORDINATE } from "../src/canvas/validation.js";
import { coverage, toMarkdown } from "../src/canvas/usecase.js";
import { checks, defaultConfig, labels, mermaid, relations, type Ontology } from "../src/core/index.js";
import { DEFAULT_PREFIXES } from "../src/core/model.js";
import { PMDCO_ENABLED, PMDCO_FILE, WEB, loadOntology } from "./helpers.js";

const example = (name: string) => readFileSync(join(WEB, "examples", name), "utf8");
const NAMES = ["process-example.mmd", "simulation-example.mmd", "broken-unknown-id.mmd",
               "broken-impossible-class.mmd", "broken-wrong-relation.mmd", "coffee-example.mmd"];

/** What the checker sees in a diagram: boxes (label lines, styles) and arrows. */
function meaning(text: string) {
  const d = mermaid.parse(text);
  return {
    findings: d.findings.length,
    nodes: [...d.nodes.values()].map((n) => [n.id, labels.segments(n.label).filter((s) => s), [...n.css].sort()]),
    edges: d.edges.map((e) => [e.src, e.dst, e.kind, labels.segments(e.label).filter((s) => s)]),
  };
}

test.each(NAMES)("%s: import then export keeps what the checker sees", (name) => {
  const text = example(name);
  const imported = fromMermaid(text);
  expect(imported.warnings).toEqual([]);
  const again = toMermaid(imported.boxes, imported.arrows);
  expect(meaning(again)).toEqual(meaning(text));
});

test.each([true, false])("cleared arrow names export without an empty label (own=%s)", (own) => {
  const { boxes, arrows } = fromMermaid('flowchart TB\n A["x"]\n B["y"]\n A -. "related to" .-> B');
  Object.assign(arrows[0]!.data!, { own, name: "", words: "" });
  const text = toMermaid(boxes, arrows);
  expect(text.split("\n")).toContain("    A -.-> B");
  expect(text).not.toContain('-. "" .->');
  const back = fromMermaid(text);
  expect(back.warnings).toEqual([]);
  expect(back.arrows).toHaveLength(1);
  expect(back.arrows[0]).toMatchObject({ source: "A", target: "B", data: { kind: "relation", name: "", curie: "", words: "" } });
});

test.each([true, false])("cleared arrow names retain their ontology ID (own=%s)", (own) => {
  const { boxes, arrows } = fromMermaid('flowchart TB\n A["x"]\n B["y"]\n A -. "has participant<br>RO_0000057" .-> B');
  Object.assign(arrows[0]!.data!, { own, name: "", words: "" });
  const text = toMermaid(boxes, arrows);
  expect(text.split("\n")).toContain('    A -. "RO_0000057" .-> B');
  expect(fromMermaid(text).arrows[0]!.data!.curie).toBe("RO_0000057");
});

test("box positions survive a round trip", () => {
  const imported = fromMermaid(example("process-example.mmd"));
  expect(imported.positioned).toBe(false);
  imported.boxes.forEach((b, i) => { b.position = { x: 10 * i, y: 7 * i }; });
  const back = fromMermaid(toMermaid(imported.boxes, imported.arrows));
  expect(back.positioned).toBe(true);
  expect(back.boxes.map((b) => b.position)).toEqual(imported.boxes.map((b) => b.position));
});

describe("imported layout metadata", () => {
  const diagram = 'flowchart TB\nA["A"]\nB["B"]\nA --> B\n';

  test.each([
    "null", "[]", "42", '"text"', "true", "{broken",
    ...["null", '"bad"', "{}", "[]", "[1]", "[1,2,3]", '["1",2]',
      "[1,null]", "[true,2]", "[1e400,0]", "[0,-1e400]", "[1e308,0]", "[0,-1e308]",
      `[${MAX_POSITION_COORDINATE + 1},0]`, `[0,${-MAX_POSITION_COORDINATE - 1}]`].map((p) => `{"A":${p}}`),
  ])("discards malformed positions (%s)", (metadata) => {
    const imported = fromMermaid(`${diagram}%% mermantics-layout ${metadata}`);
    expect(imported.positioned).toBe(false);
    expect(imported.boxes.map((box) => box.position)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
    expect(imported.arrows).toHaveLength(1);
    expect(imported.warnings).toHaveLength(1);
  });

  test.each(['{"A":[-12.5,0],"B":["bad",{}]}', '{"A":[-12.5,0]}'])(
    "keeps valid positions and requests layout for invalid or missing ones (%s)", (metadata) => {
      const imported = fromMermaid(`${diagram}%% mermantics-layout ${metadata}`);
      expect(imported.positioned).toBe(false);
      expect(imported.boxes.map((box) => box.position)).toEqual([{ x: -12.5, y: 0 }, { x: 0, y: 0 }]);
    },
  );

  test("accepts complete finite coordinate pairs", () => {
    const imported = fromMermaid(`${diagram}%% mermantics-layout {"A":[-12.5,0],"B":[0,25.75]}`);
    expect(imported.positioned).toBe(true);
    expect(imported.warnings).toEqual([]);
    expect(imported.boxes.map((box) => box.position)).toEqual([{ x: -12.5, y: 0 }, { x: 0, y: 25.75 }]);
  });

  test("does not mistake inherited properties for stored positions", () => {
    const imported = fromMermaid('flowchart TB\nconstructor["A"]\ntoString["B"]\n%% mermantics-layout {}');
    expect(imported.positioned).toBe(false);
    expect(imported.boxes.map((box) => box.position)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
  });

  test("a malformed later layout cannot reuse stale positions", () => {
    const imported = fromMermaid(`${diagram}%% mermantics-layout {"A":[1,2],"B":[3,4]}\n%% mermantics-layout {broken`);
    expect(imported.positioned).toBe(false);
    expect(imported.boxes.every((box) => box.position.x === 0 && box.position.y === 0)).toBe(true);
  });

  test.each(["-notes", "Extra"])("ignores similarly named comments (%s)", (suffix) => {
    const imported = fromMermaid(`${diagram}%% mermantics-layout {"A":[1,2],"B":[3,4]}\n%% mermantics-layout${suffix} not metadata`);
    expect(imported.positioned).toBe(true);
    expect(imported.warnings).toEqual([]);
    expect(imported.boxes.map((box) => box.position)).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  });

  test("accepts tab-separated metadata and the coordinate limits", () => {
    const imported = fromMermaid(`flowchart TB\nA["A"]\n%% mermantics-layout\t{"A":[${-MAX_POSITION_COORDINATE},${MAX_POSITION_COORDINATE}]}`);
    expect(imported.positioned).toBe(true);
    expect(imported.warnings).toEqual([]);
  });

  test.each(["__proto__", "constructor", "toString"])("round trips metadata for special ID %s", (id) => {
    const imported = fromMermaid(`flowchart TB\n${id}["A"]\n%% mermantics-layout {"${id}":[12,34]}\n%% mermantics-kinds {"${id}":"other"}\n%% mermantics-kind-names {"${id}":"Custom kind"}`);
    const back = fromMermaid(toMermaid(imported.boxes, imported.arrows));
    expect(back.positioned).toBe(true);
    expect(back.warnings).toEqual([]);
    expect(back.boxes[0]).toMatchObject({ id, position: { x: 12, y: 34 }, data: { kind: "other", kindName: "Custom kind" } });
  });
});

test("box kinds survive a round trip, so process models keep their shapes", () => {
  const imported = fromMermaid(example("coffee-example.mmd"));
  expect(imported.warnings).toEqual([]);
  const kindOf = (boxes: typeof imported.boxes) => Object.fromEntries(boxes.map((b) => [b.id, b.data.kind]));
  expect(kindOf(imported.boxes)).toMatchObject({ Brew: "process", Beans: "thing", Barista: "agent", Recipe: "information" });
  const back = fromMermaid(toMermaid(imported.boxes, imported.arrows));
  expect(kindOf(back.boxes)).toEqual(kindOf(imported.boxes));
});

test("process model arrows are plain words, not linked to an ontology", () => {
  const imported = fromMermaid(example("coffee-example.mmd"));
  const brew = imported.arrows.find((a) => a.source === "Brew" && a.target === "Barista")!;
  expect(brew.data).toMatchObject({ kind: "relation", words: "carried out by", curie: "", own: true });
  expect(meaning(toMermaid(imported.boxes, imported.arrows))).toEqual(meaning(example("coffee-example.mmd")));
});

test.each(["", '%% mermantics-kinds {"Experiment":"process","Results":"information"}'])(
  "ordinary relation names and directions survive import and export (%s)", (metadata) => {
    const text = [
      "flowchart TB",
      'Experiment["Experiment"]',
      'Results["Results"]',
      'Experiment -. "has dataset" .-> Results',
      'Experiment -. "parent of" .-> Results',
      metadata,
    ].join("\n");
    const imported = fromMermaid(text);
    expect(imported.arrows.map((a) => [a.source, a.data!.name, a.data!.words, a.target])).toEqual([
      ["Experiment", "has dataset", "has dataset", "Results"],
      ["Experiment", "parent of", "parent of", "Results"],
    ]);
    expect(meaning(toMermaid(imported.boxes, imported.arrows)).edges).toEqual(meaning(text).edges);
  },
);

test("own kinds of thing ('something else' boxes) survive a round trip", () => {
  const imported = fromMermaid(example("coffee-example.mmd"));
  const box = imported.boxes.find((b) => b.id === "Beans")!;
  box.data = { ...box.data, kind: "other", kindName: " Location " };
  const text = toMermaid(imported.boxes, imported.arrows);
  expect(text).toContain('%% mermantics-kind-names {"Beans":"Location"}');
  const back = fromMermaid(text).boxes.find((b) => b.id === "Beans")!;
  expect(back.data).toMatchObject({ kind: "other", kindName: "Location" });
  // What the checker sees does not change: the kind name is only a comment line.
  expect(meaning(text)).toEqual(meaning(toMermaid(fromMermaid(example("coffee-example.mmd")).boxes, imported.arrows)));
});

test("an own kind name is only kept for 'something else' boxes", () => {
  const text = [
    "flowchart TB",
    '    A["<b>A</b>"]:::local',
    '    B["<b>B</b>"]:::local',
    '%% mermantics-kinds {"A":"agent","B":"other"}',
    '%% mermantics-kind-names {"A":"Location","B":"Condition"}',
  ].join("\n");
  const names = fromMermaid(text).boxes.map((b) => [b.id, b.data.kind, b.data.kindName]);
  expect(names).toEqual([["A", "agent", undefined], ["B", "other", "Condition"]]);
});

test("a stored kind does not override a note or a list of options", () => {
  const text = [
    "flowchart TB",
    '    N["<b>Note</b><br>hello"]:::note',
    '    A["<b>A</b>"]:::local',
    '%% mermantics-kinds {"N":"process","A":"agent","B":"nonsense"}',
  ].join("\n");
  const kinds = fromMermaid(text).boxes.map((b) => [b.id, b.data.kind]);
  expect(kinds).toEqual([["N", "note"], ["A", "agent"]]);
});

describe.skipIf(!PMDCO_ENABLED)("on PMDco", () => {
  let onto: Ontology;
  beforeAll(() => {
    onto = loadOntology(PMDCO_FILE, "pmdco-full.ttl");
  });

  test("the process example is clean", () => {
    const result = checks.run(mermaid.parse(example("process-example.mmd")), onto, defaultConfig(), null);
    expect(result.findings.filter((f) => f.level !== "ok")).toEqual([]);
  });

  test("relations offered from a process step to a material", () => {
    const fits = relations.fittingRelations(onto, DEFAULT_PREFIXES, ["COB_0000035"], ["PMD_0000000"],
                                            ["OBI_0000293", "OBI_0000299", "BFO_0000063", "RO_0000057"]);
    const ids = fits.map((f) => f.id);
    expect(ids).toContain("OBI_0000293"); // has specified input
    expect(ids).toContain("OBI_0000299"); // has specified output
    expect(ids).toContain("RO_0000057"); // has participant
    expect(ids).not.toContain("BFO_0000063"); // precedes: only between occurrents
  });

  test("a material cannot use something as input", () => {
    const fits = relations.fittingRelations(onto, DEFAULT_PREFIXES, ["PMD_0000000"], ["PMD_0000000"], ["OBI_0000293"]);
    expect(fits).toEqual([]);
  });

  test("all fitting relations between two process steps", () => {
    const fits = relations.fittingRelations(onto, DEFAULT_PREFIXES, ["PMD_0000779"], ["PMD_0000974"], null);
    const ids = fits.map((f) => f.id);
    expect(ids).toContain("BFO_0000063");
    expect(ids).not.toContain("RO_0000056"); // participates in: subject must be a continuant
  });
});

// ---- use case (workshop mode) ----------------------------------------------------------------

test("the use case notes survive a round trip", () => {
  const imported = fromMermaid(example("process-example.mmd"));
  expect(imported.useCase.title).toContain("heat treatment");
  expect(imported.useCase.stories).toHaveLength(2);
  expect(imported.useCase.questions.map((q) => q.boxes.length)).toEqual([3, 3, 0]);
  expect(imported.useCase.openPoints).toHaveLength(1);
  const back = fromMermaid(toMermaid(imported.boxes, imported.arrows, imported.useCase));
  expect(back.useCase).toEqual(imported.useCase);
  expect(back.warnings).toEqual([]);
});

test("a diagram without use case notes gets none written", () => {
  const imported = fromMermaid(example("simulation-example.mmd"));
  expect(toMermaid(imported.boxes, imported.arrows, imported.useCase)).not.toContain("mermantics-usecase");
});

test("links to deleted boxes are dropped when saving", () => {
  const imported = fromMermaid(example("process-example.mmd"));
  const boxes = imported.boxes.filter((b) => b.id !== "Furnace");
  const back = fromMermaid(toMermaid(boxes, imported.arrows.filter((a) => a.target !== "Furnace"), imported.useCase));
  expect(back.useCase.questions[0]!.boxes).toEqual(["HeatTreatment", "TestPiece"]);
});

test("unreadable or partial use case notes do not break the diagram", () => {
  const broken = fromMermaid("flowchart TB\n    A[\"<b>A</b>\"]\n%% mermantics-usecase {not json\n");
  expect(broken.boxes).toHaveLength(1);
  expect(broken.useCase.questions).toEqual([]);
  expect(broken.warnings).toContain("the use case notes in this file could not be read");
  const partial = fromMermaid('flowchart TB\n%% mermantics-usecase {"questions":[{"text":"why?","boxes":["A",3]}],"stories":"x"}\n');
  expect(partial.useCase.questions).toEqual([{ id: "q1", text: "why?", boxes: ["A"] }]);
  expect(partial.useCase.stories).toEqual([]);
});

test("coverage and the Markdown export", () => {
  const { boxes, arrows, useCase } = fromMermaid(example("process-example.mmd"));
  const cov = coverage(useCase, boxes);
  expect(cov.linked).toBe(2);
  expect(cov.unlinked).toEqual(["q3"]);
  expect(cov.unusedBoxes.sort()).toEqual(["Curve", "TensileTest", "TestingMachine"]);
  const md = toMarkdown(useCase, boxes, toMermaid(boxes, arrows, useCase), "no problems");
  expect(md).toContain("Quick check against PMDco 3.1.2 (no reasoner): no problems.");
  expect(md).toContain("| 1 | materials engineer | to trace which heat treatment a test piece received |");
  expect(md).toContain("   - Furnace (heat treatment device, PMD_0000780)");
  expect(md).toContain("   - not linked to the data model yet");
  expect(md).toContain("- [ ] Do we record the furnace temperature");
  expect(md).toContain("2 of 3 competency questions are linked to the model.");
  expect(md).toContain("```mermaid\nflowchart TB");
});

// ---- own relations ---------------------------------------------------------------------------

const OWN = `flowchart TB
    HT["<b>Heat treatment</b><br>PMD_0000779 heat treatment"]:::local
    F["<b>Furnace</b><br>PMD_0000780 heat treatment device"]:::local
    TP["<b>Test piece</b><br>PMD_0020193 tensile testpiece"]:::local
    HT -. "heated in<br>RO_0000057 has participant" .-> F
    HT -. "heats" .-> TP
    HT -. "has specified input<br>OBI_0000293" .-> TP
`;

test("own relations are read and written back", () => {
  const { boxes, arrows } = fromMermaid(OWN);
  expect(arrows.map((a) => a.data)).toEqual([
    { kind: "relation", name: "has participant", curie: "RO_0000057", words: "heated in", own: true, problems: [] },
    { kind: "relation", name: "heats", curie: "", words: "heats", own: true, problems: [] },
    { kind: "relation", name: "has specified input", curie: "OBI_0000293", words: "uses as input", own: false, problems: [] },
  ]);
  const text = toMermaid(boxes, arrows);
  expect(text).toContain('HT -. "heated in<br>RO_0000057 has participant" .-> F');
  expect(text).toContain('HT -. "heats" .-> TP');
  expect(text).toContain('HT -. "has specified input<br>OBI_0000293" .-> TP');
  expect(fromMermaid(text).arrows.map((a) => a.data)).toEqual(arrows.map((a) => a.data));
});

describe.skipIf(!PMDCO_ENABLED)("own relations on PMDco", () => {
  let onto: Ontology;
  beforeAll(() => {
    onto = loadOntology(PMDCO_FILE, "pmdco-full.ttl");
  });

  test("an own relation is checked as the relation it is a kind of, without label complaints", () => {
    const { boxes, arrows } = fromMermaid(OWN);
    const turned = arrows.map((a, i) => (i === 0 ? { ...a, source: "F", target: "HT" } : a)); // wrong way round
    const result = checks.run(mermaid.parse(toMermaid(boxes, turned)), onto, defaultConfig(), null);
    const bad = result.findings.filter((f) => f.level !== "ok");
    expect(bad.filter((f) => f.check === "labels")).toEqual([]);
    expect(bad.filter((f) => f.check === "domain-range").map((f) => f.edgeIndex)).toEqual([0, 0]);
    expect(bad.filter((f) => f.check === "ids").map((f) => f.message)).toEqual(["arrow has no ontology ID, not checked (heats)"]);
  });
});

test("Mermaid round trips retain pending shapes without overriding explicit choices", () => {
  const imported = fromMermaid('flowchart TB\nA["Auto<br/>TST_0000001"]\nB["Explicit<br/>TST_0000001"]\n%% mermantics-kinds {"B":"other"}');
  expect(imported.boxes[0]!.data.autoClassify).toBe("TST_0000001");
  const text = toMermaid(imported.boxes, imported.arrows);
  expect(text).toContain('%% mermantics-kinds {"B":"other"}');
  expect(fromMermaid(text).unclassified).toEqual(["A"]);
  // A classification marker must never apply to a different class or a chosen non-other shape.
  imported.boxes[0]!.data.classId = "TST_0000002";
  expect(toMermaid(imported.boxes, imported.arrows)).toContain('"A":"other"');
  imported.boxes[0]!.data.classId = "TST_0000001";
  imported.boxes[0]!.data.kind = "process";
  expect(toMermaid(imported.boxes, imported.arrows)).toContain('"A":"process"');
});
