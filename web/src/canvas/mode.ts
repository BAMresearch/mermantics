/**
 * The sections of the canvas.
 *
 * - Process modelling: draw any process with plain boxes and arrows. No ontology is loaded
 *   and nothing is checked.
 * - Materials science and engineering: the boxes and arrows are grounded in PMDco and
 *   checked while you draw.
 * - BAM Data Store: plan how research data goes into the BAM Data Store (openBIS), with its
 *   object types, parent-child links and datasets, following the Data Store guide. No ontology.
 *
 * - Pattern Design Lab: sketch reusable concepts and relationships for any domain.
 *
 * Each section keeps its own diagram in the browser tab and its own relations in the browser
 * (see saved.ts). All write the
 * same kind of Mermaid file, so a file from one section opens in the other.
 */

import coffee from "../../examples/coffee-example.mmd?raw";
import datastore from "../../examples/datastore-example.mmd?raw";
import brokenC from "../../examples/broken-wrong-relation.mmd?raw";
import processExample from "../../examples/process-example.mmd?raw";
import simulation from "../../examples/simulation-example.mmd?raw";
import participation from "../../patterns/participation.mmd?raw";
import { MSE_PATTERNS } from "./patterns.js";
import { LAB_SHAPES, DATASTORE_EXTRA_SHAPES, DATASTORE_SHAPES, MSE_EXTRA_SHAPES, MSE_SHAPES, PROCESS_EXTRA_SHAPES, PROCESS_SHAPES,
         type Shape } from "./palette.js";

export type ModeId = "process" | "mse" | "datastore" | "comp";

export interface Example {
  name: string;
  title: string;
  text: string;
}

export interface Mode {
  id: ModeId;
  title: string; // on the start page
  description: string;
  ontology: boolean; // load PMDco and check the diagram
  datastore: boolean; // BAM Data Store: openBIS object types, parent-child arrows, no relation menu
  patterns: boolean; // the built-in PMDco patterns and saving your own
  patternIds?: string[]; // only these built-in patterns (all if not set)
  patternLab?: boolean; // domain-neutral pattern sketching without a fixed ontology
  options?: boolean; // design options: several diagrams per option, a compare view
  shapes: Shape[];
  extraShapes: Shape[];
  examples: Example[];
  storageKey: string; // the diagram, kept in the browser tab
  relationsKey: string; // the user's own relations
}

export const MODES: Record<ModeId, Mode> = {
  process: {
    id: "process",
    title: "Model anything",
    description: "Draw any process: its steps, what goes in and comes out, and who or what carries it out.",
    ontology: false,
    datastore: false,
    patterns: false,
    shapes: PROCESS_SHAPES,
    extraShapes: PROCESS_EXTRA_SHAPES,
    examples: [{ name: "coffee.mmd", title: "Brewing filter coffee", text: coffee }],
    storageKey: "mermantics-process-canvas",
    relationsKey: "mermantics-process-relations",
  },
  mse: {
    id: "mse",
    title: "Explore PMDco",
    description: "Sketch a data model grounded in PMDco.",
    ontology: true,
    datastore: false,
    patterns: true,
    patternIds: MSE_PATTERNS,
    shapes: MSE_SHAPES,
    extraShapes: MSE_EXTRA_SHAPES,
    examples: [
      { name: "process-chain.mmd", title: "Process chain: machining, heat treatment, tensile test", text: processExample },
      { name: "simulation.mmd", title: "Simulation data model", text: simulation },
      { name: "wrong-relation.mmd", title: "A model with a mistake", text: brokenC },
    ],
    // The keys from before there were two sections.
    storageKey: "mermantics-canvas",
    relationsKey: "mermantics-my-relations",
  },
  datastore: {
    id: "datastore",
    title: "BAM Data Store",
    description: "Plan how your research data goes into the BAM Data Store (openBIS).",
    ontology: false,
    datastore: true,
    patterns: false,
    shapes: DATASTORE_SHAPES,
    extraShapes: DATASTORE_EXTRA_SHAPES,
    examples: [{ name: "material-synthesis.mmd", title: "Material synthesis and characterization", text: datastore }],
    storageKey: "mermantics-datastore-canvas",
    relationsKey: "mermantics-datastore-relations",
  },
  comp: {
    id: "comp",
    title: "Pattern Design Lab",
    description: "Design reusable ontology patterns for any domain: concepts, relationships and the questions they answer.",
    ontology: false,
    datastore: false,
    patternLab: true,
    patterns: true,
    patternIds: ["participation"],
    shapes: LAB_SHAPES,
    extraShapes: PROCESS_EXTRA_SHAPES,
    examples: [
      { name: "participation.mmd", title: "Participation: activity, agent and object", text: participation },
      { name: "pattern.mmd", title: "Blank pattern", text: "flowchart LR\n" },
    ],
    storageKey: "mermantics-pattern-lab-canvas",
    relationsKey: "mermantics-pattern-lab-relations",
  },
};

/** Retained for recovery of workshop files saved before the simplified canvas. */
export const LEGACY_COMPUTATIONS: Mode = {
  ...MODES.comp, title: "Semantic Pattern Design (legacy)",
  options: true, storageKey: "mermantics-comp-options",
};
export const STORAGE_MODES = [...Object.values(MODES), LEGACY_COMPUTATIONS,
  { ...MODES.comp, title: "Computations (legacy)", storageKey: "mermantics-comp-canvas" }];

// Earlier versions remembered the last section here and skipped the start page; it is cleared.
const OLD_CHOSEN_KEY = "mermantics-mode";

function isModeId(v: unknown): v is ModeId {
  return v === "process" || v === "mse" || v === "datastore" || v === "comp";
}

/**
 * The section from the URL (?mode=process, ?mode=mse, ?mode=datastore or ?mode=comp), else none, so a plain link always
 * opens the start page.
 */
export function initialMode(): ModeId | null {
  try { localStorage.removeItem(OLD_CHOSEN_KEY); } catch { /* storage can be off */ }
  const fromUrl = new URLSearchParams(location.search).get("mode");
  return fromUrl === "pattern-lab" ? "comp" : isModeId(fromUrl) ? fromUrl : null;
}

/** Show the section in the URL, so reloading or sharing the link opens the same section. */
export function rememberMode(id: ModeId | null) {
  const url = new URL(location.href);
  if (id) url.searchParams.set("mode", id === "comp" ? "pattern-lab" : id);
  else url.searchParams.delete("mode");
  history.replaceState(null, "", url);
}
