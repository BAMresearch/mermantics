import type { ComponentType } from "react";
import type { Shape } from "../canvas/palette.js";

export interface Example {
  name: string;
  title: string;
  text: string;
}

export interface Mode<Id extends string = string> {
  readonly id: Id;
  title: string; // on the start page
  description: string;
  ontology: boolean; // load PMDco and check the diagram
  datastore: boolean; // BAM Data Store: openBIS object types, parent-child arrows, no relation menu
  patterns: boolean; // the built-in PMDco patterns and saving your own
  patternIds?: string[]; // only these built-in patterns (all if not set)
  patternLab?: boolean; // domain-neutral pattern sketching without a fixed ontology
  options?: boolean; // design options: several diagrams per option, a compare view
  shapes: Shape[];
  extraShapes: Shape[];
  examples: Example[];
  readonly storageKey: string; // the diagram, kept in the browser tab
  readonly relationsKey: string; // the user's own relations
}

export interface WorkspaceContribution<Id extends string = string> {
  readonly urlId: string;
  readonly mode: Mode<Id>;
}

export interface PageContribution {
  readonly id: string;
  readonly urlId: string;
  readonly title: string;
  readonly description: string;
  readonly component: ComponentType;
}

export type Destination<Id extends string = string> =
  | { kind: "workspace"; contribution: WorkspaceContribution<Id> }
  | { kind: "page"; contribution: PageContribution };

export interface MermanticsPlugin<Id extends string = string> {
  readonly id: string;
  readonly workspaces: readonly WorkspaceContribution<Id>[];
  readonly pages?: readonly PageContribution[];
}
