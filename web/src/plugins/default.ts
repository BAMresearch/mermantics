import { MINE_KEY, OLD_CHOSEN_KEY, WHEEL_KEY } from "../canvas/storageKeys.js";
import { createRegistry } from "../plugin-api/registry.js";
import { processPlugin } from "./process/index.js";
import { pmdcoPlugin } from "./pmdco/index.js";
import { datastorePlugin } from "./datastore/index.js";
import { patternLabPlugin } from "./pattern-lab/index.js";

export const reservedStorage = { local: [MINE_KEY, OLD_CHOSEN_KEY, WHEEL_KEY] } as const;

export const defaultRegistry = createRegistry([
  processPlugin,
  pmdcoPlugin,
  datastorePlugin,
  patternLabPlugin,
], reservedStorage);
