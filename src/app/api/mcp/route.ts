import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createServer } from "../../../../mcp/src/server";
import { SupabaseRecapwellData } from "../../../../mcp/src/supabase-data";
import { bearerToken, unauthorized } from "@/lib/mcp/metadata";
import { verifyMcpToken } from "@/lib/mcp/verify";

/**
 * Remote MCP server (Streamable HTTP, stateless): the same 5 tools as the local stdio server in mcp/.
 * Clients sign in with OAuth 2.1 (Supabase Auth is the authorization server, consent at /oauth/consent)
 * and send the access token as a bearer token. Every query runs as that user, so RLS decides
 * what Claude can see and change — exactly like in the web app.
 */
async function handle(request: Request) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return unauthorized("Connect your Recapwell account to use this MCP server.");

  const caller = await verifyMcpToken(token);
  if (!caller) return unauthorized("The access token is invalid or has expired.", "invalid_token");

  // Stateless: a fresh server + transport per request, no sessions to keep between Vercel invocations.
  const server = createServer(
    new SupabaseRecapwellData(caller.client, { userId: caller.userId, email: caller.email }),
  );
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);

  return transport.handleRequest(request, {
    authInfo: { token, clientId: caller.clientId, scopes: [], extra: { userId: caller.userId } },
  });
}

export { handle as GET, handle as POST, handle as DELETE };
