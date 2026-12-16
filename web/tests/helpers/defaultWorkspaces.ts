import { reservedStorage } from "../../src/canvas/storageKeys.js";
import { createRegistry } from "../../src/plugin-api/registry.js";
import { defaultPlugins } from "../../src/plugins/default.js";

export const defaultRegistry = createRegistry(defaultPlugins, reservedStorage);
export const { workspaces } = defaultRegistry;

// Named fixtures for existing editor regression tests.
export const MODES = {
  process: defaultRegistry.byId("process")!.mode,
  mse: defaultRegistry.byId("mse")!.mode,
  datastore: defaultRegistry.byId("datastore")!.mode,
  comp: defaultRegistry.byId("comp")!.mode,
};
