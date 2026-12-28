import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { siteUrl: () => "http://localhost:3000", supabaseUrl: () => "http://127.0.0.1:54321/" },
}));

import { authorizationServerUrl, bearerToken, unauthorized } from "./metadata";

describe("bearerToken", () => {
  it("reads a bearer token", () => {
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerToken("bearer   abc")).toBe("abc");
  });
  it("ignores missing or other schemes", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken("Basic dXNlcjpwYXNz")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken("Bearer a b")).toBeNull();
  });
});

describe("OAuth metadata", () => {
  it("uses Supabase Auth's issuer as the authorization server", () => {
    expect(authorizationServerUrl()).toBe("http://127.0.0.1:54321/auth/v1");
  });
  it("keeps quotes out of the challenge header", async () => {
    const res = unauthorized('bad "token"', "invalid_token");
    expect(res.headers.get("www-authenticate")).toContain(`error_description="bad 'token'"`);
    expect(await res.json()).toEqual({ error: "invalid_token", error_description: 'bad "token"' });
  });
});
