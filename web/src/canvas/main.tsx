import "@xyflow/react/dist/style.css";
import "./canvas.css";

import { ReactFlowProvider } from "@xyflow/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { defaultRegistry } from "../plugins/default.js";
import { App } from "./App.js";
import { initialMode, rememberMode, type ModeId } from "./mode.js";
import { warnBeforeLeaving } from "./saved.js";
import { Start } from "./Start.js";

warnBeforeLeaving();

/** The start page until a section is chosen, then the canvas for that section. */
function Root() {
  const [mode, setMode] = useState<ModeId | null>(initialMode);
  const choose = (id: ModeId | null) => {
    rememberMode(id);
    setMode(id);
  };
  const workspace = mode && defaultRegistry.byId(mode);
  if (!workspace) return <Start onChoose={choose} />;
  return (
    // A new provider and App per section, so nothing carries over from the other one.
    <ReactFlowProvider key={mode}>
      <App mode={workspace.mode} onHome={() => choose(null)} />
    </ReactFlowProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
