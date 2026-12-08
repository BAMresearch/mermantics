// @vitest-environment happy-dom
import { webcrypto, createHash } from "node:crypto";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { gitlabConfig as config } from "../src/gitlab/config.js";
import { fallbackUrl, handleReturn, issueDescription, keys, makePkce, pendingSubmission, submit, type Submission } from "../src/gitlab/submission.js";

const draft: Submission = { title: "My design & test", description: "A short description", mermaid: "flowchart LR\n A --> B", mode: "process", section: "Model anything", version: "0.1.0" };
const tokens = { access_token: "access", refresh_token: "refresh" };
const fetchMock = vi.fn<typeof fetch>();
const assign = vi.fn();
const replaceState = vi.fn();
function put(key: string, value: unknown) { sessionStorage.setItem(key, JSON.stringify(value)); }
function at(query: string) {
  vi.stubGlobal("location", { href: `http://localhost:5173/${query}`, origin: "http://localhost:5173", assign });
}
function callback(state = "expected", extra = "code=authorization") {
  put(keys.pending, draft);
  put(keys.login, { state: "expected", verifier: "verifier", redirectUri: config.redirectUri, created: Date.now() });
  at(`?${extra}&state=${state}&mode=process#keep`);
}
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("history", { state: null, replaceState });
  at("");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); fetchMock.mockReset(); });

test("PKCE uses independent random verifier/state and S256", async () => {
  const pkce = await makePkce();
  expect(pkce.verifier).toMatch(/^[\w-]{43}$/);
  expect(pkce.state).toMatch(/^[\w-]{43}$/);
  expect(pkce.state).not.toBe(pkce.verifier);
  expect(pkce.challenge).toBe(createHash("sha256").update(pkce.verifier).digest("base64url"));
  expect((await makePkce()).state).not.toBe(pkce.state);
});
test("saves snapshot before redirect and uses public PKCE parameters only", async () => {
  await expect(submit(draft)).resolves.toBe("redirect");
  expect(pendingSubmission()).toEqual(draft);
  const url = new URL(assign.mock.calls[0]![0]);
  expect(url.origin + url.pathname).toBe(`${config.url}/oauth/authorize`);
  expect(url.searchParams.get("client_id")).toBe(config.clientId);
  expect(url.searchParams.get("redirect_uri")).toBe(config.redirectUri);
  expect(url.searchParams.get("scope")).toBe("api");
  expect(url.searchParams.get("response_type")).toBe("code");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.has("client_secret")).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});
test("valid callback cleans URL, exchanges code and submits exactly the saved design", async () => {
  callback();
  fetchMock.mockResolvedValueOnce(Response.json(tokens)).mockResolvedValueOnce(Response.json({ iid: 42 }, { status: 201 })).mockResolvedValueOnce(Response.json({}));
  await expect(handleReturn()).resolves.toBe("success");
  const clean = new URL(String(replaceState.mock.calls[0]![2]));
  expect(clean.search).toBe("?mode=process"); expect(clean.hash).toBe("#keep");
  const exchange = fetchMock.mock.calls[0]![1]!.body as URLSearchParams;
  expect(exchange.get("code_verifier")).toBe("verifier");
  expect(exchange.get("grant_type")).toBe("authorization_code");
  expect(exchange.has("client_secret")).toBe(false);
  expect(fetchMock.mock.calls[1]![0]).toBe(`${config.url}/api/v4/projects/eboydas%2Fmermantics-db/issues`);
  expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ title: draft.title, description: issueDescription(draft), labels: "submission" });
  expect(sessionStorage.getItem(keys.pending)).toBeNull();
  expect(sessionStorage.getItem(keys.login)).toBeNull();
  expect(sessionStorage.getItem(keys.tokens)).toBeNull();
  expect(fetchMock.mock.calls[2]![0]).toBe(`${config.url}/oauth/revoke`);
  expect((fetchMock.mock.calls[2]![1]!.body as URLSearchParams).get("token")).toBe("access");
  expect(localStorage.length).toBe(0);
  await expect(handleReturn()).rejects.toThrow("verify"); // Transaction cannot be replayed, even with old URL.
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
test.each(["wrong", ""])("rejects invalid state %s before making any request", async (state) => {
  callback(state);
  await expect(handleReturn()).rejects.toThrow("verify");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(replaceState).toHaveBeenCalled();
  expect(pendingSubmission()).toEqual(draft);
});
test("denied consent retains draft and cleans OAuth error parameters", async () => {
  callback("expected", "error=access_denied&error_description=private");
  await expect(handleReturn()).rejects.toThrow("cancelled");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(String(replaceState.mock.calls[0]![2])).not.toContain("error");
  expect(pendingSubmission()).toEqual(draft);
});
test("expired login transaction does not exchange code", async () => {
  callback();
  const saved = JSON.parse(sessionStorage.getItem(keys.login)!);
  put(keys.login, { ...saved, created: Date.now() - 3_600_001 });
  await expect(handleReturn()).rejects.toThrow("verify");
  expect(fetchMock).not.toHaveBeenCalled();
});
test("old credentials are discarded and each submission authorizes", async () => {
  put(keys.tokens, tokens);
  await expect(submit(draft)).resolves.toBe("redirect");
  expect(sessionStorage.getItem(keys.tokens)).toBeNull();
  await expect(submit(draft)).resolves.toBe("redirect");
  expect(fetchMock).not.toHaveBeenCalled();
  expect(assign).toHaveBeenCalledTimes(2);
});
test.each([401, 403, 404, 422, 500, "network"])("failure %s revokes without retrying", async (status) => {
  callback();
  fetchMock.mockResolvedValueOnce(Response.json(tokens));
  if (status === "network") fetchMock.mockRejectedValueOnce(new TypeError("offline"));
  else fetchMock.mockResolvedValueOnce(new Response(null, { status: Number(status) }));
  fetchMock.mockResolvedValueOnce(Response.json({}));
  await expect(handleReturn()).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls[2]![0]).toBe(`${config.url}/oauth/revoke`);
  expect(pendingSubmission()).toEqual(draft);
  expect(assign).not.toHaveBeenCalled();
});
test.each(["network", "http"])("revocation failure %s preserves successful outcome", async (failure) => {
  callback();
  fetchMock.mockResolvedValueOnce(Response.json(tokens)).mockResolvedValueOnce(new Response(null, { status: 201 }));
  if (failure === "network") fetchMock.mockRejectedValueOnce(new TypeError("offline"));
  else fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
  await expect(handleReturn()).resolves.toBe("success-revocation-failed");
  expect(pendingSubmission()).toBeNull();
  expect(sessionStorage.getItem(keys.tokens)).toBeNull();
});
test("tokens never enter storage and refresh token is not required", async () => {
  callback();
  const setSession = vi.spyOn(sessionStorage, "setItem");
  const setLocal = vi.spyOn(localStorage, "setItem");
  fetchMock.mockResolvedValueOnce(Response.json({ access_token: "access" }))
    .mockImplementationOnce(async () => {
      expect(setSession).not.toHaveBeenCalled();
      expect(setLocal).not.toHaveBeenCalled();
      return new Response(null, { status: 201 });
    }).mockResolvedValueOnce(Response.json({}));
  await expect(handleReturn()).resolves.toBe("success");
  expect(setSession).not.toHaveBeenCalled();
  expect(setLocal).not.toHaveBeenCalled();
});
test("both submission and revocation failures are reported", async () => {
  callback();
  fetchMock.mockResolvedValueOnce(Response.json(tokens)).mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new Error("offline"));
  await expect(handleReturn()).rejects.toThrow("Revoke this application");
  expect(pendingSubmission()).toEqual(draft);
});
test("storage failure prevents redirect and submission", async () => {
  vi.spyOn(sessionStorage, "setItem").mockImplementation(() => { throw new Error("quota"); });
  await expect(submit(draft)).rejects.toThrow("storage");
  expect(assign).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
});
test("fallback round trips special characters and encloses embedded fences", () => {
  const tricky = { ...draft, mermaid: "flowchart LR\n%% ``` & # ü" };
  const url = new URL(fallbackUrl(tricky));
  expect(url.pathname).toBe("/eboydas/mermantics-db/-/issues/new");
  expect(url.searchParams.get("issue[title]")).toBe(tricky.title);
  expect(url.searchParams.get("issue[description]")).toBe(issueDescription(tricky));
  expect(issueDescription(tricky)).toContain("````mermaid");
});
