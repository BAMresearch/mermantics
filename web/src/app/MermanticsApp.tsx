import { ReactFlowProvider } from "@xyflow/react";
import { useEffect, useState } from "react";
import { App } from "../canvas/App.js";
import { SaveNotice } from "../canvas/SaveNotice.js";
import { Start } from "../canvas/Start.js";
import { warnBeforeLeaving } from "../canvas/saved.js";
import { reservedStorage } from "../canvas/storageKeys.js";
import { createRegistry } from "../plugin-api/registry.js";
import type { Destination, MermanticsPlugin } from "../plugin-api/types.js";
import { clearLegacyMode, rememberDestination, resolveLocation } from "./navigation.js";

/** The plugin composition is fixed until the host unmounts. */
export function MermanticsApp({ plugins }: { readonly plugins: readonly MermanticsPlugin[] }) {
  const [registry] = useState(() => createRegistry(plugins, reservedStorage));
  const [destination, setDestination] = useState(() => resolveLocation(registry, location.search));
  const { workspaces } = registry;
  useEffect(() => {
    clearLegacyMode();
    return warnBeforeLeaving(workspaces);
  }, [workspaces]);

  function choose(next: Destination | null) {
    rememberDestination(next);
    setDestination(next);
  }
  const home = () => choose(null);

  if (!destination) return <Start registry={registry} onChoose={choose} />;
  if (destination.kind === "page") {
    const Page = destination.contribution.component;
    return <main className="start">
      <SaveNotice workspaces={workspaces} />
      <button type="button" onClick={home}>Back to the start page</button>
      <Page />
    </main>;
  }

  const { mode } = destination.contribution;
  return (
    <ReactFlowProvider key={mode.id}>
      <App mode={mode} workspaces={workspaces} onHome={home} />
    </ReactFlowProvider>
  );
}
