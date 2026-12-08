import { useEffect, useRef, useState } from "react";
import { discardSubmission, fallbackUrl, revocationWarning, submit, type SubmissionResult, type Submission } from "../gitlab/submission.js";

export type SubmissionOutcome = { result: SubmissionResult } | { error: string };

/** A native modal supplies focus containment, Escape handling and focus restoration. */
export function SubmitDesign({ draft, resume, onClose }: {
  draft: Submission | null;
  resume?: Promise<SubmissionOutcome>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(!!resume);
  const [title, setTitle] = useState(draft?.title ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [busy, setBusy] = useState(!!resume);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState(!resume && draft?.title
    ? "Your previous submission is saved here. Check whether it arrived before trying again or using the GitLab link below." : "");
  const current = draft ? { ...draft, title, description } : null;

  const showOutcome = (outcome: SubmissionOutcome) => {
    busyRef.current = false;
    setBusy(false);
    if ("error" in outcome) setError(outcome.error);
    else if (outcome.result !== "redirect") {
      setSuccess(true);
      setError(outcome.result === "success-revocation-failed" ? revocationWarning : "");
    }
    else setError("Continue signing in on GitLab. If you stayed here, try again or use the GitLab link below.");
  };
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    let active = true;
    if (resume) void resume.then((outcome) => { if (active) showOutcome(outcome); });
    return () => { active = false; };
  }, [resume]);

  const close = () => {
    if (busyRef.current) return;
    discardSubmission();
    onClose();
  };
  const send = async () => {
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try { showOutcome({ result: await submit(current) }); }
    catch (e) { showOutcome({ error: e instanceof Error ? e.message : "Something went wrong. Please try again or use the GitLab link below." }); }
  };
  return (
    <dialog ref={dialog} className="submit-design nokey" aria-labelledby="submit-design-title"
            onCancel={(event) => { event.preventDefault(); close(); }}
            onKeyDown={(event) => event.stopPropagation()}>
      <h2 id="submit-design-title">Submit design</h2>
      {success ? <>
        <p role="status">Thanks, your design was submitted.</p>
        {error && <p role="alert">{error} Your design has already arrived; do not submit it again.</p>}
        <button type="button" onClick={close} autoFocus>Done</button>
      </> : <form onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <p>Share this canvas with the BAM team. You may be asked to sign in to BAM GitLab.</p>
        <label className="field">Title
          <input autoFocus required maxLength={255} value={title} disabled={busy || !draft}
                 onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">Short description (optional)
          <textarea rows={3} maxLength={4000} value={description} disabled={busy || !draft}
                    onChange={(event) => setDescription(event.target.value)} />
        </label>
        {busy && <p role="status">Submitting your design…</p>}
        {error && <div role="alert">
          <p>{error}</p>
          <p><a href={fallbackUrl(current)} target="_blank" rel="noopener noreferrer">Open the prefilled GitLab form instead</a></p>
        </div>}
        <div className="row">
          <button type="button" disabled={busy} onClick={close}>Close</button>
          <button type="submit" disabled={busy || !draft || !title.trim()}>Submit design</button>
        </div>
      </form>}
    </dialog>
  );
}
