import type { MermanticsPlugin, WorkspaceContribution } from "./types.js";

/** Validate the whole composition before exposing any of its lookups. */
export function createRegistry<Id extends string>(
  plugins: readonly MermanticsPlugin<Id>[],
  reserved: { readonly session?: readonly string[]; readonly local?: readonly string[] } = {},
) {
  const owners = new Map<string, string>();
  const byId = new Map<string, WorkspaceContribution<Id>>();
  const byUrlId = new Map<string, WorkspaceContribution<Id>>();

  function claim(kind: string, value: string, owner: string) {
    if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value)) {
      throw new Error(`Invalid ${kind} "${value}" in ${owner}`);
    }
    const key = `${kind} "${value}"`;
    const previous = owners.get(key);
    if (previous) throw new Error(`Duplicate ${key} in ${owner}, already registered by ${previous}`);
    owners.set(key, owner);
  }

  for (const key of reserved.session ?? []) claim("session key", key, "host");
  for (const key of reserved.local ?? []) claim("local key", key, "host");

  for (const [index, plugin] of plugins.entries()) {
    claim("plugin ID", plugin.id, `plugin #${index + 1}`);
    for (const [position, workspace] of plugin.workspaces.entries()) {
      const { mode, urlId } = workspace;
      const registration = `plugin "${plugin.id}", workspace #${position + 1}`;
      claim("workspace ID", mode.id, registration);
      const owner = `${registration} ("${mode.id}")`;
      claim("URL ID", urlId, owner);
      claim("session key", mode.storageKey, owner);
      claim("local key", mode.relationsKey, owner);
      byId.set(mode.id, workspace);
      byUrlId.set(urlId, workspace);
    }
  }

  return {
    plugins: Object.freeze([...plugins]),
    workspaces: Object.freeze([...byId.values()]),
    byId: (id: string) => byId.get(id),
    byUrlId: (urlId: string) => byUrlId.get(urlId),
    urlIdFor: (id: string) => byId.get(id)?.urlId,
  };
}
