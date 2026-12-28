import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The remote MCP endpoint end to end over Streamable HTTP, with a fake token check and a
 * fake Supabase client (real RLS is covered by pgTAP; the tools themselves by mcp/ tests).
 */
const verifyMcpToken = vi.hoisted(() => vi.fn());

vi.mock("@/lib/env", () => ({
  env: { siteUrl: () => "https://recapwell.test", supabaseUrl: () => "https://ref.supabase.co" },
}));
vi.mock("@/lib/mcp/verify", () => ({ verifyMcpToken }));

import { GET as metadata } from "@/app/.well-known/oauth-protected-resource/route";
import { POST } from "./route";

/** Minimal stand-in for supabase.from("memberships").select().eq().order(). */
function fakeClient(rows: unknown[]) {
  const query = {
    select: () => query,
    eq: () => query,
    order: async () => ({ data: rows, error: null }),
  };
  return { from: () => query };
}

function rpc(method: string, params: object = {}, token: string | null = "good-token") {
  return new Request("https://recapwell.test/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

describe("remote MCP endpoint", () => {
  beforeEach(() => {
    verifyMcpToken.mockReset();
    verifyMcpToken.mockImplementation(async (token: string) =>
      token === "good-token"
        ? {
            client: fakeClient([
              { role: "owner", organizations: { id: "org-1", name: "Acme Studio", slug: "acme-studio", subscriptions: [{ plan: "team" }] } },
            ]),
            userId: "user-1",
            email: "alice@recapwell.test",
            clientId: "claude",
          }
        : null,
    );
  });

  it("asks for sign-in with a pointer to the OAuth metadata when there is no token", async () => {
    const res = await POST(rpc("tools/list", {}, null));
    expect(res.status).toBe(401);
    const challenge = res.headers.get("www-authenticate") ?? "";
    expect(challenge).toMatch(/^Bearer /);
    expect(challenge).toContain(
      'resource_metadata="https://recapwell.test/.well-known/oauth-protected-resource/api/mcp"',
    );
    expect(challenge).not.toContain("error=");
    expect(verifyMcpToken).not.toHaveBeenCalled();
  });

  it("rejects an invalid or expired token with invalid_token", async () => {
    const res = await POST(rpc("tools/list", {}, "stolen-or-old"));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("lists the same 5 tools as the local server", async () => {
    const res = await POST(rpc("tools/list"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.tools.map((t: { name: string }) => t.name).sort()).toEqual([
      "get_recap",
      "list_open_action_items",
      "list_recaps",
      "list_workspaces",
      "mark_action_item_done",
    ]);
  });

  it("runs tools as the signed-in user", async () => {
    const res = await POST(rpc("tools/call", { name: "list_workspaces", arguments: {} }));
    const body = await res.json();
    const text = body.result.content[0].text as string;
    expect(body.result.isError).toBeFalsy();
    expect(text).toContain("alice@recapwell.test");
    expect(text).toContain("acme-studio");
  });

  it("publishes protected resource metadata that points to Supabase Auth", async () => {
    const res = metadata();
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toMatchObject({
      resource: "https://recapwell.test/api/mcp",
      authorization_servers: ["https://ref.supabase.co/auth/v1"],
      bearer_methods_supported: ["header"],
    });
  });
});
