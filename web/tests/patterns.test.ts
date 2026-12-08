// Semantic patterns: the built-in ones from PMDco, inserting them, saving a selection as a
// pattern, and checking that a diagram still follows the patterns it uses.

import { beforeAll, describe, expect, test } from "vitest";

import { fromMermaid, toMermaid, type Box } from "../src/canvas/model.js";
import { BUILT_IN, COMP_PATTERNS, MSE_PATTERNS, checkUses, instantiate, parsePattern, patternFromSelection, readMeta, readUses, remapInsertion,
         type Pattern, type PatternUse } from "../src/canvas/patterns.js";
import { checks, defaultConfig, mermaid, type Ontology } from "../src/core/index.js";
import { PMDCO_ENABLED, PMDCO_FILE, loadOntology } from "./helpers.js";

/** Classes of a box as the canvas sees them, without an ontology: just the box's own class. */
const ownClass = (boxes: Box[]) => (id: string) => new Set([boxes.find((b) => b.id === id)?.data.classId ?? ""]);

test("extreme finite imported positions cannot overflow pattern placement", () => {
  const pattern = { ...BUILT_IN[0]!, text: 'flowchart TB\nA["A"]\nB["B"]\n%% mermantics-layout {"A":[-1e308,0],"B":[1e308,0]}' };
  const inserted = instantiate(pattern, { x: 100, y: 200 });
  expect(inserted.positioned).toBe(false);
  expect(inserted.boxes).toHaveLength(2);
  expect(inserted.boxes.every((box) => Number.isFinite(box.position.x) && Number.isFinite(box.position.y))).toBe(true);
});

test("the built-in patterns read cleanly and say what they are for", () => {
  expect(BUILT_IN.map((p) => p.id)).toEqual(["pmdco-process-inputs-outputs", "pmdco-process-chain", "pmdco-measurement",
                                              "pmdco-role-in-process", "pmdco-property-with-value",
                                              "pmdco-simulation-inputs-outputs", "pmdco-value-with-unit",
                                              "pmdco-chemical-composition",
                                              "pmdco-object-and-material", "pmdco-device-identifier",
                                              "computation-task-model-solver", "workflow-step-assignments", "participation"]);
  for (const p of BUILT_IN) {
    expect(mermaid.parse(p.text).findings, p.id).toEqual([]);
    expect(p.title && p.description && p.version && p.source, p.id).toBeTruthy();
    expect(p.questions.length, p.id).toBeGreaterThan(0);
    expect(fromMermaid(p.text).boxes.every((b) => !!b.data.classId), p.id).toBe(p.id !== "participation");
  }
});

test("each section offers built-in patterns that exist; materials science keeps its PMDco ones", () => {
  const ids = new Set(BUILT_IN.map((p) => p.id));
  for (const id of [...MSE_PATTERNS, ...COMP_PATTERNS]) expect(ids.has(id), id).toBe(true);
  expect(MSE_PATTERNS.every((id) => id.startsWith("pmdco-"))).toBe(true);
  expect(MSE_PATTERNS).toHaveLength(10);
  expect(COMP_PATTERNS).toEqual(["pmdco-simulation-inputs-outputs", "computation-task-model-solver", "workflow-step-assignments"]);
});

/** Insert into a diagram that already has these box IDs. */
const insert = (p: Pattern, at = { x: 0, y: 0 }, boxIds: string[] = []) =>
  remapInsertion(instantiate(p, at), { boxes: boxIds.map((id) => ({ id })), arrows: [], uses: [] });

test("inserting a pattern gives free box ids and remembers which box plays which part", () => {
  const p = BUILT_IN.find((x) => x.id === "pmdco-process-inputs-outputs")!;
  const ins = insert(p, { x: 100, y: 50 }, ["Process", "Input"]);
  const ids = ins.boxes.map((b) => b.id);
  expect(ids).not.toContain("Process");
  expect(ids).not.toContain("Input");
  expect(new Set(ids).size).toBe(ids.length);
  expect(ins.use.parts.find((x) => x.part === "Process")!.box).toBe("Process2");
  for (const a of ins.arrows) {
    expect(ids).toContain(a.source);
    expect(ids).toContain(a.target);
  }
  expect(ins.use.arrows).toHaveLength(ins.arrows.length);
  expect(checkUses([ins.use], ins.boxes, ins.arrows, ownClass(ins.boxes))).toEqual([]);
});

describe("checking a diagram against the patterns it uses", () => {
  const p = BUILT_IN.find((x) => x.id === "pmdco-process-inputs-outputs")!;
  const fresh = () => insert(p);

  test("a missing arrow", () => {
    const { boxes, arrows, use } = fresh();
    const without = arrows.filter((a) => a.data!.curie !== "OBI_0000299");
    const found = checkUses([use], boxes, without, ownClass(boxes));
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain("'has specified output' (OBI_0000299) from 'Process' to 'Output' is missing");
    expect(found[0]!.box).toBe("Process");
  });

  test("a box that no longer has the part's class", () => {
    const { boxes, arrows, use } = fresh();
    const changed = boxes.map((b) => (b.id === "Input" ? { ...b, data: { ...b.data, classId: "IAO_0000027", classLabel: "data entity" } } : b));
    const found = checkUses([use], changed, arrows, ownClass(changed));
    expect(found.map((f) => f.box)).toEqual(["Input"]);
    expect(found[0]!.message).toContain("must be a BFO_0000030 or something more specific, but it is now 'data entity'");
  });

  test("a more specific class is fine", () => {
    const { boxes, arrows, use } = fresh();
    const classes = (id: string) => (id === "Input" ? new Set(["PMD_0020193", "BFO_0000030"]) : ownClass(boxes)(id));
    expect(checkUses([use], boxes, arrows, classes)).toEqual([]);
  });

  test("a deleted box", () => {
    const { boxes, arrows, use } = fresh();
    const found = checkUses([use], boxes.filter((b) => b.id !== "Plan"), arrows.filter((a) => a.source !== "Plan" && a.target !== "Plan"),
                            ownClass(boxes));
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain("the box for 'Plan' was deleted");
  });
});

test("pattern uses are saved in the diagram file and read back", () => {
  const ins = insert(BUILT_IN[0]!);
  const text = toMermaid(ins.boxes, ins.arrows, undefined, [ins.use]);
  expect(readMeta(text)).toBeNull(); // a model that uses a pattern is not itself a pattern
  const back = fromMermaid(text);
  expect(readUses(back.patternUses)).toEqual([ins.use]);
  expect(readUses([{ id: "x" }, "junk", { id: "u2", parts: [{ part: "A", box: "B" }] }]))
    .toEqual([{ id: "u2", pattern: "", title: "", version: "", parts: [{ part: "A", name: "", classId: "", box: "B" }], arrows: [] }]);
});

test("saving selected boxes as a pattern", () => {
  const { boxes, arrows, useCase } = fromMermaid(BUILT_IN[0]!.text.replace("%% mermantics-pattern", "%% not a pattern"));
  void useCase;
  const picked = boxes.filter((b) => ["Process", "Input", "Output"].includes(b.id));
  const text = patternFromSelection(picked, arrows, {
    id: "my-io", title: "My inputs and outputs", description: "test", version: "1.0.0", source: "test",
    questions: ["What went in?"],
  });
  const p = parsePattern(text)!;
  expect(p).not.toBeNull();
  expect(p.title).toBe("My inputs and outputs");
  expect(p.questions).toEqual(["What went in?"]);
  const back = fromMermaid(p.text);
  expect(back.boxes.map((b) => b.id).sort()).toEqual(["Input", "Output", "Process"]);
  expect(back.arrows.map((a) => a.data!.curie).sort()).toEqual(["OBI_0000293", "OBI_0000299"]); // not the arrow to Plan
  expect(Math.min(...back.boxes.map((b) => b.position.x))).toBe(0);
});

describe.skipIf(!PMDCO_ENABLED)("built-in patterns on PMDco", () => {
  let onto: Ontology;
  beforeAll(() => {
    onto = loadOntology(PMDCO_FILE, "pmdco-full.ttl");
  });

  test.each(BUILT_IN.map((p) => [p.id, p.text]))("%s passes the fast checks", (_id, text) => {
    const result = checks.run(mermaid.parse(text), onto, defaultConfig(), null);
    expect(result.findings.filter((f) => f.level === "error" || f.level === "warning")).toEqual([]);
  });
});

export type { PatternUse };


test("commit remaps against imported IDs without changing the prepared pattern", () => {
  const prepared = instantiate(BUILT_IN[0]!, { x: 10, y: 20 });
  const before = structuredClone(prepared);
  const first = remapInsertion(prepared, { boxes: [], arrows: [], uses: [] });
  const existing = fromMermaid(toMermaid(first.boxes, first.arrows, undefined, [first.use]));
  // Existing IDs need not have been generated by pattern insertion.
  existing.arrows[0]!.id = "pu2_0";
  existing.boxes[0]!.id = "Process2";
  const committed = remapInsertion(prepared, { boxes: [...existing.boxes, first.boxes[0]!], arrows: existing.arrows,
                                               uses: readUses(existing.patternUses) });
  const ids = [...existing.boxes, first.boxes[0]!, ...existing.arrows, ...committed.boxes, ...committed.arrows].map((x) => x.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(committed.use.id).toBe("u2");
  expect(committed.boxes[0]!.id).toBe("Process3");
  expect(committed.arrows[0]!.id).toBe("pu2_0_2");
  expect(checkUses([committed.use], committed.boxes, committed.arrows, ownClass(committed.boxes))).toEqual([]);
  expect(committed.use.arrows).toEqual(prepared.use.arrows);
  expect(committed.boxes.map((b) => b.position)).toEqual(prepared.boxes.map((b) => b.position));
  expect(prepared).toEqual(before);
});

test("computation and workflow pattern metadata agree with specification arrows", () => {
  for (const id of ["computation-task-model-solver", "workflow-step-assignments"]) {
    const p = BUILT_IN.find((p) => p.id === id)!;
    expect(p.description).toContain("concretizes");
    expect(p.description).not.toContain("executes");
    expect(p.text).not.toContain("STATO_0000102");
    expect(p.text).not.toContain("OBI_0000417");
    const arrows = fromMermaid(p.text).arrows;
    const specs = id === "workflow-step-assignments"
      ? [["Run", "Definition"], ["Step", "Function"]]
      : [["Simulation", "Specification"], ["ModelSolution", "Solver"], ["Simulation", "Software"]];
    for (const [source, target] of specs) {
      expect(arrows.find((a) => a.source === source && a.target === target)?.data?.curie).toBe("RO_0000059");
    }
  }
});
