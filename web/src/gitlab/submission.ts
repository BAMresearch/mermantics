import { gitlabConfig as config } from "./config.js";
import type { ModeId } from "../canvas/mode.js";

export interface Submission {
  title: string;
  description: string;
  mermaid: string;
  mode: ModeId;
  section: string;
  version: string;
}
interface Login { state: string; verifier: string; redirectUri: string; created: number }
export type SubmissionResult = "success" | "success-revocation-failed" | "redirect";
export const revocationWarning = "Could not confirm that GitLab revoked the temporary token. Revoke this application in your GitLab authorized applications settings.";
export const keys = {
  pending: "mermantics-gitlab-pending",
  login: "mermantics-gitlab-login",
  tokens: "mermantics-gitlab-tokens",
};

function read(key: string): unknown {
  try { return JSON.parse(sessionStorage.getItem(key) ?? "null"); } catch { return null; }
}
function write(key: string, value: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); }
  catch { throw new Error("Your browser could not save the submission for sign-in. Allow storage for this site and try again, or use the GitLab link below."); }
}
function remove(key: string) {
  try { sessionStorage.removeItem(key); } catch { /* Disabled storage is reported when saving. */ }
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
export function pendingSubmission(): Submission | null {
  const value = read(keys.pending);
  if (!record(value) || !["title", "description", "mermaid", "section", "version"].every((k) => typeof value[k] === "string")
      || !["process", "mse", "datastore", "comp"].includes(String(value.mode))) return null;
  return value as unknown as Submission;
}
export function discardSubmission() { remove(keys.pending); remove(keys.login); }

export function issueDescription(draft: Submission): string {
  // Longer fences keep even pasted backticks inside the Mermaid block.
  const runs = draft.mermaid.match(/`+/g) ?? [];
  const fence = "`".repeat(runs.reduce((length, run) => Math.max(length, run.length + 1), 3));
  return `${draft.description.trim()}\n\n${fence}mermaid\n${draft.mermaid}\n${fence}\n\nSubmitted with mermantics ${draft.version} · ${draft.section}`.trim();
}
export function fallbackUrl(draft: Submission | null): string {
  const url = new URL(`${config.url}/${config.projectPath}/-/issues/new`);
  if (draft) {
    url.searchParams.set("issue[title]", draft.title);
    url.searchParams.set("issue[description]", issueDescription(draft));
  }
  return url.href;
}
function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function makePkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, state, challenge };
}
async function login() {
  if (!config.clientId || config.clientId.includes("<")) throw new Error("Sign-in is not configured yet. Please use the GitLab link below.");
  if (location.origin !== new URL(config.redirectUri).origin) {
    throw new Error(`Please open mermantics at ${config.redirectUri} to sign in, or use the GitLab link below.`);
  }
  const { verifier, state, challenge } = await makePkce();
  write(keys.login, { verifier, state, redirectUri: config.redirectUri, created: Date.now() } satisfies Login);
  const url = new URL(`${config.url}/oauth/authorize`);
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri,
    response_type: "code", state, scope: "api", code_challenge: challenge, code_challenge_method: "S256" }).toString();
  location.assign(url.href);
}
async function request(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${config.url}${path}`, { ...init, credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error("Could not reach BAM GitLab. Connect to the BAM network or VPN and try again. If you were submitting, check GitLab before retrying: your design may already have arrived.");
  }
}
async function token(parameters: Record<string, string>): Promise<string> {
  const response = await request("/oauth/token", {
    method: "POST", body: new URLSearchParams({ client_id: config.clientId, ...parameters }),
  });
  if (!response.ok) throw new Error("BAM GitLab could not complete sign-in. Please try again.");
  const value: unknown = await response.json();
  if (!record(value) || typeof value.access_token !== "string" || !value.access_token) {
    throw new Error("BAM GitLab returned an incomplete sign-in response. Please sign in again.");
  }
  // Deliberately discard the refresh token. Neither token is written to storage.
  return value.access_token;
}
async function revoke(accessToken: string): Promise<boolean> {
  try {
    return (await request("/oauth/revoke", {
      method: "POST", keepalive: true,
      body: new URLSearchParams({ client_id: config.clientId, token: accessToken }),
    })).ok;
  } catch { return false; }
}
async function createIssue(draft: Submission, accessToken: string) {
  return request(`/api/v4/projects/${encodeURIComponent(config.projectPath)}/issues`, {
    method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ title: draft.title.trim(), description: issueDescription(draft), labels: "submission" }),
  });
}

/** Each submission starts a fresh PKCE authorization; there is no app login session. */
export async function submit(draft: Submission): Promise<SubmissionResult> {
  remove(keys.tokens); // Remove credentials left by older versions; never reuse them.
  if (!draft.title.trim() || draft.title.length > 255 || draft.description.length > 4000) {
    throw new Error("Please provide a title of 1–255 characters and a description of at most 4000 characters.");
  }
  write(keys.pending, draft);
  await login();
  return "redirect";
}

async function sendOnce(draft: Submission, accessToken: string): Promise<SubmissionResult> {
  let response: Response;
  let revoked: boolean;
  try {
    response = await createIssue(draft, accessToken);
  } catch (error) {
    revoked = await revoke(accessToken);
    throw new Error(`${error instanceof Error ? error.message : "Submission failed."}${revoked ? "" : ` ${revocationWarning}`}`);
  }
  revoked = await revoke(accessToken);
  const warning = revoked ? "" : ` ${revocationWarning}`;
  if (!response.ok) {
    if (response.status === 403 || response.status === 404) throw new Error("Your GitLab account may not have permission to submit to this project. Please contact the project team or use the GitLab link below." + warning);
    if (response.status >= 500) throw new Error("BAM GitLab had a problem. Check whether your design arrived before trying again or using the GitLab link below." + warning);
    throw new Error("BAM GitLab could not accept this design. Check the title and description, then try again or use the GitLab link below." + warning);
  }
  discardSubmission();
  return revoked ? "success" : "success-revocation-failed";
}

/** Called once, outside React, so StrictMode cannot exchange a code or submit twice. */
export function handleReturn(): Promise<SubmissionResult> | null {
  remove(keys.tokens);
  const url = new URL(location.href);
  if (!url.searchParams.has("code") && !url.searchParams.has("error") && !url.searchParams.has("state")) return null;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const denied = url.searchParams.has("error");
  for (const key of ["code", "state", "error", "error_description", "error_uri"]) url.searchParams.delete(key);
  history.replaceState(history.state, "", url);
  const saved = read(keys.login);
  remove(keys.login); // Consume the transaction, even if exchange fails.
  return (async () => {
    if (!record(saved) || typeof saved.state !== "string" || !state || state !== saved.state
        || typeof saved.verifier !== "string" || saved.redirectUri !== config.redirectUri
        || typeof saved.created !== "number" || !Number.isFinite(saved.created)
        || saved.created > Date.now() || Date.now() - saved.created > 10 * 60_000) {
      throw new Error("We could not verify this sign-in. Please submit again from this browser tab.");
    }
    if (denied || !code) throw new Error("Sign-in was cancelled or declined. Your design is still here; you can try again or use the GitLab link below.");
    const draft = pendingSubmission();
    if (!draft) throw new Error("The saved submission could not be found in this tab. Please return to your canvas and submit again.");
    let accessToken = await token({ grant_type: "authorization_code", code, redirect_uri: saved.redirectUri as string, code_verifier: saved.verifier });
    try { return await sendOnce(draft, accessToken); }
    finally { accessToken = ""; }
  })();
}
