import { MermanticsApp } from "../../src/app/MermanticsApp.js";
import { processPlugin } from "../../src/plugins/process/index.js";
import type { MermanticsPlugin } from "../../src/plugin-api/types.js";

export const guidePlugin: MermanticsPlugin = {
  id: "guide",
  workspaces: [],
  pages: [{
    id: "intro",
    urlId: "getting-started",
    title: "Guide",
    description: "Learn how to get started.",
    component: () => <h1>Getting started</h1>,
  }],
};

export function AlternativeApp() {
  return <MermanticsApp plugins={[processPlugin, guidePlugin]} />;
}
