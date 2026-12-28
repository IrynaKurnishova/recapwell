import { METADATA_CORS_HEADERS, protectedResourceMetadata } from "@/lib/mcp/metadata";

/** OAuth Protected Resource Metadata for /api/mcp (RFC 9728). Tells MCP clients to sign in with Supabase Auth. */
export function GET() {
  return Response.json(protectedResourceMetadata(), {
    headers: { ...METADATA_CORS_HEADERS, "Cache-Control": "public, max-age=3600" },
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: METADATA_CORS_HEADERS });
}
