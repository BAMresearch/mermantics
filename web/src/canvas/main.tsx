import "@xyflow/react/dist/style.css";
import "./canvas.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { MermanticsApp } from "../app/MermanticsApp.js";
import { defaultPlugins } from "../plugins/default.js";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MermanticsApp plugins={defaultPlugins} />
  </StrictMode>,
);
