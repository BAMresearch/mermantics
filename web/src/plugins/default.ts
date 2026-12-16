import { createRegistry } from "../plugin-api/registry.js";
import { processPlugin } from "./process/index.js";
import { pmdcoPlugin } from "./pmdco/index.js";
import { datastorePlugin } from "./datastore/index.js";
import { patternLabPlugin } from "./pattern-lab/index.js";

export const defaultRegistry = createRegistry([
  processPlugin,
  pmdcoPlugin,
  datastorePlugin,
  patternLabPlugin,
]);
