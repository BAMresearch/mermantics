import coffee from "../../../examples/coffee-example.mmd?raw";
import { PROCESS_SHAPES, PROCESS_EXTRA_SHAPES } from "../../canvas/palette.js";
import type { MermanticsPlugin } from "../../plugin-api/types.js";

export const processPlugin: MermanticsPlugin<"process"> = {
  id: "process",
  workspaces: [{
    urlId: "process",
    mode: {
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
  }],
};
