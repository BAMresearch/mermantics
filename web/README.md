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

`dist/` is a plain static site: no server code. The production HTML includes a Content Security Policy (see below). Pushing to `main`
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
| `options/` | The design options of Semantic Pattern Design: one folder per option, with `terms.mmd`, `dft.mmd` and `fem.mmd`. Written by `scripts/gen-options.py`; change the script, not the files. |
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

The canvas has four sections, set up in `src/canvas/mode.ts`: Model anything (plain
shapes and relations, no ontology, no checks), Explore PMDco (PMDco,
checked as you draw), BAM Data Store (openBIS object types, no ontology) and Semantic Pattern Design
(PMDco, with design options). The start page picks one; `?mode=process`,
`?mode=mse`, `?mode=datastore` or `?mode=comp` in the URL opens a section directly. Each
section keeps its own diagram in the browser tab (`src/canvas/saved.ts`): reloading or going
back to the page keeps it, a new tab starts from the current examples, and nothing is kept
until something is changed. Closing a tab that holds work asks first.

Semantic Pattern Design works with design options instead of one diagram: each option in
`options/` has three diagrams (its terms, a DFT geometry optimization and a static FEM
analysis), and the section shows them one at a time or side by side (`src/canvas/options.ts`,
`OptionsPanel.tsx`). Boxes have the style class `proposed`, `changed` or `deprecated` when an option
adds, changes or removes a term; `termsTree.ts` places them in the PMDco class tree. The
group's notes and the use case are kept with the options in the browser tab, and "Export → Workshop results"
writes all of it as one Markdown file.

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

## Submit a design to BAM GitLab

The canvas **Submit design** dialog sends the current canvas (the current option/view in
Semantic Pattern Design), title, optional description, section and app version to
`eboydas/mermantics-db` as an issue labelled `submission`. The normal flow uses the
GitLab API without showing an issue form. Everything runs in the browser; there is no
backend or client secret and no additional dependency.

Public settings live together in `src/gitlab/config.ts`. The registered OAuth application
must be non-confidential with scope `api`. The production redirect is
`https://bamresearch.github.io/mermantics/`; the development redirect is
`http://localhost:5173/`. Register these exact URLs in GitLab (including the trailing slash),
or update the config to match your registration. The development server must use that
host and port; `127.0.0.1` is a different origin. GitLab must permit cross-origin requests
for `/oauth/token`, `/oauth/revoke` and `/api/v4` from the app's origin.

```bash
cd web
npm run dev -- --host localhost --port 5173 --strictPort
```

Manual checks:

1. Open `http://localhost:5173/`, choose a section and edit a diagram. Click **Submit design**,
   enter a title and optional description, then submit. Sign in to BAM GitLab and approve
   access. If the browser asks about leaving the canvas, allow it to continue signing in.
2. On return, confirm the same section opens, the dialog says **Thanks, your design was
   submitted**, and the URL no longer contains `code` or `state`. Check the issue in GitLab:
   title, description, Mermaid source, version/section and `submission` label should match.
3. Submit again in the same tab: it must authorize again. In the network panel, check
   the sequence: token exchange, one issue POST, token revocation. No refresh request
   or token storage should occur. Block `/oauth/revoke`: a successful issue must still
   show success, plus a warning to revoke access in GitLab (do not resubmit it).
4. Cancel GitLab consent, or block GitLab requests in browser developer tools. Confirm a
   plain-language error and the **Open the prefilled GitLab form instead** link. That link
   is the fallback and requires submitting the issue manually in GitLab. Network failures
   and server errors can have uncertain outcomes: check the project before retrying to
   avoid duplicates. Very large diagrams may exceed a browser/server URL length limit
   when using this fallback; use the Mermaid export to copy the source if needed.
5. Close the dialog with Escape and check that focus returns to the canvas button. Try a
   narrow/mobile viewport. Verify that the editor appears only after callback cleanup.

Only PKCE verifiers, authorization state and the pending submission use `sessionStorage`
to survive the redirect. Authorization state expires after ten minutes and is consumed
once, before exchanging a code. Access tokens stay in a local variable, are used for one
issue request, and are immediately sent to `/oauth/revoke`, including after issue failure.
Refresh tokens are discarded and never used. Old stored tokens from earlier versions are
removed on startup; removing a stored token does not revoke it on the server.

The editor mounts after exchange, submission and revocation finish. No issue request is
automatically retried, including on 401. On success with failed revocation, the dialog
reports success and a separate warning; on failure the draft stays available for recovery.
The GitLab session on GitLab itself is unaffected. Test the public client's revocation and
CORS support against BAM GitLab before deployment; automated tests mock GitLab and create
no real issues. Never add a client secret to this browser app.

Revocation is best effort: a closed tab, failed network, or lost token response can leave a
server token valid until expiry or manual revocation. Memory-only storage and delayed editor
mounting reduce exposure but do not protect against already-running malicious JavaScript.
`tests/submission.test.ts` checks PKCE, callback validation/cleanup, one-shot API requests,
revocation on success/failure, revocation warnings and absence of token storage.

### Browser content security

Vite bundles dependencies locally and `package-lock.json` is tracked; there are no CDN
scripts. Diagram labels and source are rendered as React text, without `innerHTML`,
`dangerouslySetInnerHTML` or HTML interpretation. Mermaid syntax is parsed by our own
parser and drawn by React Flow: the Mermaid rendering library and its `securityLevel`
setting are not used. If a Mermaid renderer is added later, keep it in strict mode.

Production builds inject a CSP meta tag before scripts, including
`connect-src 'self' https://git.bam.de` and `script-src 'self'`. Inline scripts, eval,
objects, base URL overrides and native form submissions are blocked. Inline styles are
allowed for React Flow positioning; data/blob images are allowed for picture exports.
The ontology and workers are served locally. The CSP is not injected in Vite development
mode, which needs its own inline preamble and WebSocket connection. Use `npm run build`
and `npm run preview` to test production CSP at `/mermantics/`.

A meta CSP works on GitHub Pages but cannot enforce `frame-ancestors`; a host supporting
response headers can additionally set `frame-ancestors 'none'`. CSP is defense in depth,
not a substitute for safe rendering or dependency review.
