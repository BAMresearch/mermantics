import datastore from "../../../examples/datastore-example.mmd?raw";
import { DATASTORE_SHAPES, DATASTORE_EXTRA_SHAPES } from "../../canvas/palette.js";
import type { MermanticsPlugin } from "../../plugin-api/types.js";

export const datastorePlugin: MermanticsPlugin<"datastore"> = {
  id: "datastore",
  workspaces: [{
    urlId: "datastore",
    mode: {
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
  }],
};
