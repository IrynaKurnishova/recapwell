import { env } from "@/lib/env";

/** Where the remote MCP server lives (Streamable HTTP). */
export const MCP_PATH = "/api/mcp";

/** Scopes we ask MCP clients to request. Supabase issues normal user tokens; RLS does the rest. */
export const MCP_SCOPES = ["email"];

export const mcpResourceUrl = () => new URL(MCP_PATH, env.siteUrl()).toString();

/** RFC 9728: metadata URL with the resource path appended, which is where MCP clients look first. */
export const mcpResourceMetadataUrl = () =>
  new URL(`/.well-known/oauth-protected-resource${MCP_PATH}`, env.siteUrl()).toString();

/** Supabase Auth is the OAuth 2.1 authorization server (issuer = <project>/auth/v1). */
export const authorizationServerUrl = () => `${env.supabaseUrl().replace(/\/+$/, "")}/auth/v1`;

/** OAuth 2.0 Protected Resource Metadata (RFC 9728) for the MCP endpoint. */
export function protectedResourceMetadata() {
  return {
    resource: mcpResourceUrl(),
    authorization_servers: [authorizationServerUrl()],
    scopes_supported: MCP_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "Recapwell",
    resource_documentation: "https://github.com/IrynaKurnishova/recapwell#remote-mcp-server",
  };
}

/** Reads `Authorization: Bearer <token>`; anything else counts as no token. */
export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}

/**
 * 401 with the challenge MCP clients use to discover how to sign in (RFC 6750 + RFC 9728).
 * Without a token there's no error code; with a bad one it's `invalid_token`.
 */
export function unauthorized(description: string, error?: "invalid_token") {
  const params = [
    `resource_metadata="${mcpResourceMetadataUrl()}"`,
    `scope="${MCP_SCOPES.join(" ")}"`,
    ...(error ? [`error="${error}"`, `error_description="${description.replace(/"/g, "'")}"`] : []),
  ];
  return Response.json(
    { error: error ?? "unauthorized", error_description: description },
    { status: 401, headers: { "WWW-Authenticate": `Bearer ${params.join(", ")}` } },
  );
}

/** Metadata is fetched by browser-based MCP clients too, so allow any origin (it's public). */
export const METADATA_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};
