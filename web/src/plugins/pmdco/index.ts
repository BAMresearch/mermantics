import brokenC from "../../../examples/broken-wrong-relation.mmd?raw";
import processExample from "../../../examples/process-example.mmd?raw";
import simulation from "../../../examples/simulation-example.mmd?raw";
import { MSE_PATTERNS } from "../../canvas/patterns.js";
import { MSE_SHAPES, MSE_EXTRA_SHAPES } from "../../canvas/palette.js";
import type { MermanticsPlugin } from "../../plugin-api/types.js";

export const pmdcoPlugin: MermanticsPlugin<"mse"> = {
  id: "pmdco",
  workspaces: [{
    urlId: "mse",
    mode: {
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
  }],
};
