# mermantics web

The web version of mermantics: the same checks as the Python tool, ported to TypeScript,
running entirely in the browser. It is published at **https://bamresearch.github.io/mermantics/**.

For now it runs the fast checks (IDs, labels, domain and range, vocabularies), the same as
`mermantics --fast`. The reasoner checks (schema and example data) are not ported yet.

## Run it

Needs Node 22.12 or newer.

```bash
cd web
npm install
npm run dev        # http://localhost:5173/
```

`npm run dev` and `npm run build` first download PMDco 3.1.2 into `.cache/` (once) and copy
it to `public/ontology/`, so the page can load it. Neither copy is committed.

## Composing the application

The browser entry point in `src/canvas/main.tsx` mounts `MermanticsApp` with
`defaultPlugins` from `src/plugins/default.ts`. To select a different set, pass
trusted TypeScript descriptors to the same host. For example, an entry point
in `src/` can combine the process editor with a standalone page.

```tsx
import "@xyflow/react/dist/style.css";
import "./canvas/canvas.css";
import { createRoot } from "react-dom/client";
import { MermanticsApp } from "./app/MermanticsApp.js";
import type { MermanticsPlugin } from "./plugin-api/types.js";
import { processPlugin } from "./plugins/process/index.js";

const guide: MermanticsPlugin = {
  id: "guide",
  workspaces: [],
  pages: [{
    id: "intro", urlId: "getting-started", title: "Guide",
    description: "Learn how to get started.",
    component: () => <h1>Getting started</h1>,
  }],
};

createRoot(document.getElementById("root")!).render(
  <MermanticsApp plugins={[processPlugin, guide]} />
);
```

With `npm run dev`, open `/tests/fixtures/alternative.html` to try this composition.
Each plugin can contribute workspaces, pages or both. The start page follows
plugin order, listing each plugin's workspaces before its pages. For a workspace
descriptor with palettes, examples, flags and storage keys, see `src/plugins/process/index.ts`.

The plugin ID identifies the module. Each workspace has a `mode.id` and each page
has an `id`. All public `urlId` values share one namespace in `src/plugin-api/registry.ts`.
The host resolves `?mode=` against this composition only. In the default app,
`?mode=pattern-lab` opens workspace `comp`. Missing or unavailable URLs open the
start page. The host handles navigation, leave warnings and the failed-save notice.
Standalone pages get a home button and mount without the editor or React Flow provider.

The host reserves the local keys for custom patterns, the old section preference
and the wheel setting in `src/canvas/storageKeys.ts`. The registry checks workspace
diagram keys in session storage separately from relation keys in local storage.
Recovery accepts registered diagram destinations and the shared custom-pattern
collection. An unavailable destination rejects the whole file before any writes.

Use one application and one plugin composition per browser document. **Changing
the composition requires a page reload.** Before reloading, use **Retry save**
until the warning clears or **Download recovery copy**. Unmounting the host leaves
failed saves in memory, and a different composition may reject their destinations.
Restore a recovery copy in a composition that includes all affected workspaces.

The editor still owns document state, editing, Mermaid import and export,
persistence, ontology checks and domain behavior. There is no document interaction
API or independently distributed package yet. Selecting a subset does not guarantee
bundle isolation.

## Test

```bash
npm ci
npm run typecheck
npm run fetch-pmdco   # download before running the PMDco tests
npm run test:pmdco    # all web tests, including PMDco
npm run build        # production build
```

These are the web checks run by `.github/workflows/validate.yml` on relevant pull requests
and pushes. For a quick run without PMDco, use `npm test`; that skips the PMDco tests.
`PMDCO_FILE=/path/to/pmdco-full.ttl npm run test:pmdco` uses an existing ontology file.

The parity tests compare the TypeScript checks with JSON output of the Python CLI, saved in
`tests/golden/`. `npm run golden:fast` makes those files again (it needs the Python package
installed in `web/.venv`, see `scripts/make-golden-fast.sh`).

### Recovering failed saves

Diagram autosaves use session storage; custom patterns use local storage. If a write
fails (for example, because storage is full or disabled), the latest value stays in
memory across section changes. A persistent warning appears in the editor and on
the start page, with **Retry save** and **Download recovery copy** actions. Memory
retention ends when the page reloads or the tab closes, so download before leaving.
A download does not clear a save failure; only a successful browser write does.

The recovery download captures pending autosave edits and includes all currently
failed destinations: complete diagrams, all computation options/views and workshop
notes, and the full custom-pattern collection. It does not run ontology checks.
On the start page, use **Restore a recovery copy**, select the JSON file, review
the selected filename and which sections/collection will be replaced, and choose
**Restore this copy**. Selecting another file invalidates any earlier file read.
Ordinary Mermaid exports remain available from the editor's Export menu.

`src/canvas/persistence.ts` owns failed writes and subscriptions. `recovery.ts`
uses a versioned envelope (`mermantics-recovery`), validates the complete
file and permits only known diagram/pattern storage keys before restoring.
`recoveryDiagram.ts` rejects parser warnings, malformed layout/workshop metadata,
and duplicate metadata. It accepts empty diagrams and does not check ontology
meaning. Custom-pattern IDs must be unique. Runtime checks for workshop/options
and pattern data live beside their model definitions. Invalid files leave both
stored and pending work untouched. If
storage still fails during restore, the imported work remains in memory and the
warning stays visible. The recovery file covers the destinations listed in it;
it is not a backup of unrelated browser settings.

New custom-pattern imports use the same validation as recovery, including the
parser's YAML frontmatter handling. Older incompatible patterns retain their exact
source as **Needs repair** items with **Download original** and Remove actions;
they cannot be inserted into a diagram. Recovery copies containing these inert
source items use format version 2; ordinary copies remain version 1, and both
versions are supported. The restore preview identifies source-only items before
confirmation. Sources use the existing custom-pattern collection, with no separate
storage backend. Every recovery download is validated before it is offered.
Errors identify the affected section, option/view, or custom pattern and the reason.

### Optional details-panel browser check

`scripts/check-details-panel.mjs` checks actual Chromium layout, pointer and keyboard resizing,
preferred-width retention, collapse/reopen, and mobile transitions. It needs an existing
Playwright installation with its matching Chromium browser and system libraries available.
Playwright is not a project dependency.

From `web/`, start the app in one terminal:

```bash
npm run dev -- --host 127.0.0.1
```

In another terminal, also in `web/`, run:

```bash
PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs \
PANEL_TEST_URL=http://127.0.0.1:5173/ \
node scripts/check-details-panel.mjs
```

Use the URL printed by Vite if it chooses a different port. Omit `PLAYWRIGHT_MODULE` if
Node can already resolve `playwright`; the default URL is `http://127.0.0.1:5173/`.
The script prints a success message or exits with an error if an assertion fails.

This check remains optional: the existing CI runs Node tests and builds, with no Playwright
or browser setup. Adding it would require provisioning Playwright, Chromium and system
libraries, plus starting and waiting for a server. No browser dependencies are added solely
for this feature; the lifecycle regressions run in the existing CI test suite.

### Optional picture export browser check

`scripts/check-picture-export.mjs` exports the coffee example, a diagram with parallel arrows,
long labels and boxes far apart, and the Data Store example in the openBIS view. It draws the
pictures in the browser and checks their pixels: nothing is cut off and the white margin is the
same on every side, there are no transparent strips, the picture is the same after panning and
zooming, and the large PNG stays within 4096 × 4096 pixels in all. It also checks that the
selection and connection dots are left out and the selection comes back, and that the SVG has
no CSS variables and stays small. Run it like the details-panel check, with `PICTURE_TEST_URL`
for the address. `CHROMIUM_PATH` points it at a Chromium other than Playwright's own, and
`PICTURE_OUT=<dir>` keeps the pictures to look at.

## Build

```bash
npm run build      # into dist/, for the path /mermantics/
npm run preview    # serve dist/ locally to try the build
```

`dist/` is a plain static site: no server code and no special headers. Pushing to `main`
builds and deploys it with `.github/workflows/pages.yml` (only when `web/`, `assets/` or the
workflow change).

## Layout

| Folder | What is in it |
|---|---|
| `src/core/` | The checker, ported module by module from `src/mermantics/`. Pure TypeScript with no DOM, so it runs in Node (tests) and in the browser. Also `edit.ts` (text edits for the forms) and `terms.ts` (ontology term search). |
| `src/worker/` | A Web Worker that holds the ontology and runs the checks and term searches, so the page never freezes. |
| `src/canvas/` | The page: a canvas editor (React and React Flow) that writes the diagram as Mermaid and checks it in the worker. |
| `examples/` | The example diagrams in the page's Examples menu. |
| `patterns/` | The built-in patterns in the canvas palette. |
| `options/` | Legacy Semantic Pattern Design examples: one folder per option, with `terms.mmd`, `dft.mmd` and `fem.mmd`. Written by `scripts/gen-options.py`; change the script, not the files. |
| `scripts/` | Downloading PMDco, making the golden files, `bam-types.py`, which writes the BAM Data Store object and dataset types (`src/canvas/bamTypes.ts`) from a bam-masterdata checkout, and `gen-options.py`, which writes the design options in `options/` with their labels looked up in PMDco. |
| `tests/` | vitest tests. |

The canvas keeps the boxes and arrows in memory and writes them as Mermaid after each
change; that Mermaid text is what is checked, saved and downloaded. Box positions, box kinds
(the shape a box is drawn as), use case notes and patterns go into `%% mermantics-...`
comment lines, which Mermaid and the checker ignore.

"Export → Picture" saves the canvas as you see it, as PNG (twice the pixels, for slides and
documents) or SVG (sharp at any size; the boxes stay HTML inside it, so it opens in browsers
and on GitHub but not in PowerPoint or Word). It is a snapshot of the drawn canvas
(`src/canvas/canvasImage.ts`, with modern-screenshot), cropped to everything drawn (boxes,
arrows and their labels, measured where the browser drew them), without the selection,
connection dots, zoom bar or minimap. A large diagram gets fewer than twice the pixels, so the
PNG stays within what every browser can draw (iOS Safari: 4096 × 4096 pixels in all); for very
large diagrams the SVG is the sharper choice.

Box labels keep the name on the first line, ontology and BAM Data Store fields next,
and free notes after a blank line (`<br><br>`). Import always reserves the first line
for the name, including an empty name; surrounding name whitespace is trimmed, so a
whitespace-only name becomes empty. After the separator, ontology IDs and prefixes
such as `Project:` or `Object type:` are ordinary notes. Note and vocabulary boxes
keep all lines after the name as text or vocabulary entries. No additional metadata
is needed for this convention, and the labels remain readable in Mermaid.

Older files without a blank separator still open, but an ID-leading line or BAM field
prefix after the name can be ambiguous: it is read as a structured field where applicable.
Insert a blank line before free notes to disambiguate such files. A field already lost
by saving with an older importer cannot be reconstructed automatically.

Click a box to edit its full details in the side panel, or double-click it to rename it
on the canvas. Enter or clicking away saves the name; Esc cancels. Saved edits update
the Mermaid source and rerun checks in sections that support checking.

[The default composition](src/plugins/default.ts) selects four workspaces.
Each plugin module defines its workspace and public URL.

| Workspace | Direct link | Features |
|---|---|---|
| [Model anything](src/plugins/process/index.ts) | `?mode=process` | Plain shapes and relations, no ontology or checks |
| [Explore PMDco](src/plugins/pmdco/index.ts) | `?mode=mse` | PMDco checks as you draw |
| [BAM Data Store](src/plugins/datastore/index.ts) | `?mode=datastore` | openBIS object types, no ontology |
| [Pattern Design Lab](src/plugins/pattern-lab/index.ts) | `?mode=pattern-lab` | Domain-neutral concepts, relationships and reusable patterns |

Choose a section on the start page or open it directly using its URL parameter. Each
section keeps its own diagram in the browser tab (`src/canvas/saved.ts`): reloading or going
back to the page keeps it, a new tab starts from the current examples, and nothing is kept
until something is changed. Closing a tab that holds work asks first.

Pattern Design Lab starts with a neutral participation example and also offers a blank
pattern. Name concepts and relationships, document competency questions, select boxes to
save reusable patterns, and import/export pattern files. No PMDco classes are assigned or
loaded by the lab, and it does not claim ontology validation. PMDco modelling and checks
remain available in Explore PMDco.

The lab stores its diagram under `mermantics-pattern-lab-canvas`.

Document replacement and layout are coordinated in `src/canvas/document.ts` and `App.tsx`.
Every open (including New, Import, Examples and option resets) invalidates work for the
previous document before asynchronous work starts. Only the latest load or layout may
commit; deferred viewport fitting and failures obey the same ownership checks. Unmount
invalidates outstanding work too. Pending edits are flushed to the view actually on the
canvas before switching, and its save destination stays attached until the replacement commits.

Layout merges positions into the current boxes rather than restoring a snapshot. Renames,
kind changes, additions and deletions survive; a box moved since layout started, or still
being dragged, keeps its position. The opening baseline is committed with the document,
so measurement updates cannot leave autosaving disabled. `tests/app-lifecycle.test.ts`
exercises the editor with controlled promises and timers in happy-dom; `document.test.ts`
covers layout merging. These tests do not exercise React Flow's browser rendering.

Connection menus carry the document identity and are revoked when closed, replaced, or
interrupted by a document or view change. Both relation choices and Data Store links check
that their endpoints still exist when committed; replacement choices also require the
original arrow. Connections cannot start while a replacement document is loading.
The lifecycle tests retain old menu callbacks to verify that interrupted choices cannot
create dangling arrows or phantom boxes after saving and reopening.

Pattern insertion prepares classification and layout on a copy with pattern-local IDs before
changing the diagram. On success, `remapInsertion` in `patterns.ts`, the only place insertion IDs
are chosen, picks free box, arrow and pattern-use IDs against the current diagram and moves arrow
endpoints and each part's box reference along. Every addition of boxes (palette or pattern) goes
through one canvas helper that publishes the new boxes to the refs at once and appends state through
updaters, so IDs chosen later in the same React batch never repeat them. Clicked copies are placed
at commit time so they do not overlap. Document replacement discards pending insertions; failures
leave the graph and metadata intact. The lifecycle tests control completion order and verify the
saved Mermaid round trip.

### Pattern Design Lab: declarations and examples (Phase 1)

The lab's **Examples** tab declares boxes as classes and relation arrows as object
or datatype properties. Nothing is formalized from a name, label or shape. Add
named datasets, then individuals with explicitly selected classes and assertions.
Individuals never become canvas nodes. Each dataset has its own individuals and
assertions; property IDs belong to the document.

Datatype properties use a box-to-box relation with a value type (`xsd:string`,
`xsd:integer`, `xsd:decimal` or `xsd:boolean`). The target is a visual value
placeholder. Declaring that box as a class produces a conflict diagnostic.
**The value box remains a normal Mermaid node: Explore PMDco and the Python
checker read it as a class.** Literal text is preserved exactly, including `007`;
invalid values remain editable and produce diagnostics.

Declarations and datasets are stored in one optional
`%% mermantics-examples <json>` comment (schema version 1). The raw line is part
of the diagram's undo/redo, autosave, export and recovery. Other sections preserve
it without showing the tab. Saving or inserting a pattern carries no declarations
or datasets. This phase does not execute competency questions, compare datasets,
run scenarios, export OWL/SHACL or perform reasoning.

Classes reference stable box IDs and display current box names. Properties bind
to source and target IDs, with a label used only to distinguish parallel relation
arrows. Renaming a sole relation does not break its binding. Missing or ambiguous
references remain visible; choose replacements or explicitly remove entries in
the tab. Removing a declaration or individual leaves its assertions for repair.

Normal opening preserves malformed examples metadata verbatim and shows a warning;
the tab offers a download of the original line or explicit removal. Recovery
validates the entire file strictly and rejects malformed metadata before writing
stored work. Dangling references and object-kind mismatches remain valid stored
data and are reported separately from schema errors.
