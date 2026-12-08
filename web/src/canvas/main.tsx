import "@xyflow/react/dist/style.css";
import "./canvas.css";

import { ReactFlowProvider } from "@xyflow/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.js";
import { initialMode, MODES, rememberMode, type ModeId } from "./mode.js";
import { warnBeforeLeaving } from "./saved.js";
import { Start } from "./Start.js";
import { SubmitDesign, type SubmissionOutcome } from "./SubmitDesign.js";
import { handleReturn, pendingSubmission, type Submission } from "../gitlab/submission.js";

// Capture the pending design before callback handling can clear it. Run the exchange once.
const pending = pendingSubmission();
const callback = handleReturn();
const resume: Promise<SubmissionOutcome> | undefined = callback?.then(
  (result) => ({ result }),
  (error: unknown) => ({ error: error instanceof Error ? error.message : "Sign-in failed. Please try again." }),
);

warnBeforeLeaving();

/** The start page until a section is chosen, then the canvas for that section. */
function Root() {
  const [mode, setMode] = useState<ModeId | null>(() => {
    if (pending) { rememberMode(pending.mode); return pending.mode; }
    return initialMode();
  });
  const [submission, setSubmission] = useState<{ draft: Submission | null; resume?: Promise<SubmissionOutcome> } | null>(
    pending || resume ? { draft: pending, resume } : null,
  );
  const choose = (id: ModeId | null) => {
    rememberMode(id);
    setMode(id);
  };
  return (
    <>
      {mode ? <ReactFlowProvider key={mode}>
        <App mode={MODES[mode]} onHome={() => choose(null)} onSubmit={(draft) => setSubmission({ draft })} />
      </ReactFlowProvider> : <Start onChoose={choose} />}
      {submission && <SubmitDesign draft={submission.draft} resume={submission.resume} onClose={() => setSubmission(null)} />}
    </>
  );
}

// Do not mount the editor or load saved diagrams while a callback holds a token.
async function mount() {
  const element = document.getElementById("root")!;
  if (resume) {
    element.textContent = "Submitting your design and revoking temporary access…";
    await resume;
  }
  createRoot(element).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
void mount();
