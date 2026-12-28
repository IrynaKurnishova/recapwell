import { createHash, randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { SEED_PASSWORD, USERS, WORKSPACES } from "./users";

/*
 * The remote MCP server's whole OAuth 2.1 flow, the way Claude runs it:
 * 401 challenge → protected resource metadata → Supabase discovery → dynamic client registration →
 * authorize with PKCE → Recapwell sign-in + consent page → code → token → tool call as that user.
 * Runs against the local Supabase stack ([auth.oauth_server] in supabase/config.toml).
 */
const REDIRECT_URI = "http://127.0.0.1:9876/callback"; // never served: the test intercepts it
const base64url = (buf: Buffer) => buf.toString("base64url");

/**
 * Authorization server metadata, tried in the order MCP clients use:
 * RFC 8414 path insertion, OpenID Connect path insertion, then the same documents appended to the issuer.
 */
async function discoverAuthorizationServer(request: APIRequestContext, issuer: string) {
  const { origin, pathname } = new URL(issuer);
  const urls = [
    `${origin}/.well-known/oauth-authorization-server${pathname}`,
    `${origin}/.well-known/openid-configuration${pathname}`,
    `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`,
    `${issuer.replace(/\/+$/, "")}/.well-known/oauth-authorization-server`,
  ];
  const tried: string[] = [];
  for (const url of urls) {
    const res = await request.get(url);
    const body = await res.text();
    tried.push(`${res.status()} ${url} → ${body.slice(0, 80)}`);
    if (!res.ok()) continue;
    try {
      return JSON.parse(body);
    } catch {
      // not JSON, try the next location
    }
  }
  throw new Error(`No authorization server metadata found:\n${tried.join("\n")}`);
}

// Start signed out, so the consent page has to send us through /login first.
test.use({ storageState: { cookies: [], origins: [] } });

test("an MCP client connects with OAuth and calls a tool as the user", async ({ page, request }) => {
  // 1. Without a token the endpoint answers 401 and points to its metadata.
  const challenge = await request.post("/api/mcp", { data: {} });
  expect(challenge.status()).toBe(401);
  const metadataUrl = challenge.headers()["www-authenticate"].match(/resource_metadata="([^"]+)"/)?.[1];
  expect(metadataUrl).toBeTruthy();

  // 2. The metadata names Supabase Auth as the authorization server.
  const resource = await (await request.get(metadataUrl!)).json();
  const issuer: string = resource.authorization_servers[0];
  const discovery = await discoverAuthorizationServer(request, issuer);
  expect(discovery.registration_endpoint, "Is [auth.oauth_server] enabled with dynamic registration?").toBeTruthy();

  // 3. Dynamic client registration, as MCP clients do.
  const registered = await request.post(discovery.registration_endpoint, {
    data: {
      client_name: "Recapwell E2E",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
  });
  expect(registered.ok(), await registered.text()).toBeTruthy();
  const { client_id: clientId } = await registered.json();

  // 4. Authorization request with PKCE, in the browser.
  const verifier = base64url(randomBytes(32));
  const state = base64url(randomBytes(12));
  const authorizeUrl = new URL(discovery.authorization_endpoint);
  authorizeUrl.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    code_challenge: base64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    scope: resource.scopes_supported.join(" "),
    state,
  }).toString();

  const seen: { callback?: URL } = {};
  await page.route(`${REDIRECT_URI}**`, (route) => {
    seen.callback = new URL(route.request().url());
    return route.fulfill({ contentType: "text/plain", body: "callback received" });
  });

  await page.goto(authorizeUrl.toString());

  // 5. Supabase hands over to our consent page, which asks us to sign in first.
  await expect(page).toHaveURL(/\/login\?next=%2Foauth%2Fconsent/);
  await expect(page.getByLabel("Email")).toHaveCount(1); // see signIn() in helpers.ts
  await page.getByLabel("Email").fill(USERS.alice.email);
  await page.getByLabel("Password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Connect Recapwell E2E to Recapwell" })).toBeVisible();
  await expect(page.getByText(USERS.alice.email)).toBeVisible();
  await page.getByRole("button", { name: "Allow access" }).click();

  // 6. Back at the client with a code (and our state).
  await expect(page.getByText("callback received")).toBeVisible();
  const callback = seen.callback!;
  expect(callback.searchParams.get("error"), callback.toString()).toBeNull();
  expect(callback.searchParams.get("state")).toBe(state);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();

  // 7. Code → tokens.
  const tokenRes = await request.post(discovery.token_endpoint, {
    form: { grant_type: "authorization_code", code: code!, redirect_uri: REDIRECT_URI, client_id: clientId, code_verifier: verifier },
  });
  expect(tokenRes.ok(), await tokenRes.text()).toBeTruthy();
  const { access_token: accessToken, refresh_token: refreshToken } = await tokenRes.json();
  expect(refreshToken).toBeTruthy();

  // 8. A tool call with the token runs as Alice, so RLS shows only her workspaces.
  const toolRes = await request.post("/api/mcp", {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_workspaces", arguments: {} } },
  });
  expect(toolRes.status()).toBe(200);
  const text: string = (await toolRes.json()).result.content[0].text;
  expect(text).toContain(USERS.alice.email);
  expect(text).toContain(WORKSPACES.acme.slug);
  expect(text).not.toContain(WORKSPACES.bluebird.slug);
});

test("the consent page explains itself when opened directly", async ({ page }) => {
  await page.goto("/oauth/consent");
  await expect(page.getByRole("heading", { name: "Nothing to approve" })).toBeVisible();
});
