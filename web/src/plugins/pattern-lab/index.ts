import participation from "../../../patterns/participation.mmd?raw";
import { LAB_SHAPES, PROCESS_EXTRA_SHAPES } from "../../canvas/palette.js";
import type { MermanticsPlugin } from "../../plugin-api/types.js";

export const patternLabPlugin: MermanticsPlugin<"comp"> = {
  id: "pattern-lab",
  workspaces: [{
    urlId: "pattern-lab",
    mode: {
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
  }],
};
