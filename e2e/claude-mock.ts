import { createServer, type Server } from "node:http";

/*
 * A tiny stand-in for the Claude Messages API, so E2E tests never call (or pay for) the real one.
 * The app talks to it because playwright.config.ts sets ANTHROPIC_BASE_URL for the web server;
 * the Anthropic SDK reads that variable, so the app code doesn't change.
 *
 * Markers in the meeting notes pick the behaviour:
 *   [e2e:broken-once]   first answer isn't JSON, the repair turn gets a valid one
 *   [e2e:always-broken] every answer is broken, so the app gives up after one repair
 * GET /__calls?title=… tells a test how many times a recap with that title was requested.
 */
export const CLAUDE_MOCK_PORT = Number(process.env.E2E_CLAUDE_MOCK_PORT ?? 4010);
export const CLAUDE_MOCK_URL = `http://127.0.0.1:${CLAUDE_MOCK_PORT}`;

export const MOCK_SUMMARY = "E2E mock recap: the team agreed to ship the beta on Friday.";
export const MOCK_ACTION_ITEM = "Send the beta release notes to the team";

type MessagesRequest = { messages?: { role: string; content: unknown }[] };

const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((c) => (c && typeof c === "object" && "text" in c ? String(c.text) : "")).join("")
      : "";

function validRecap(withEmail: boolean) {
  return {
    summary: MOCK_SUMMARY,
    decisions: ["Ship the beta on Friday"],
    open_questions: ["Who announces it to customers?"],
    action_items: [{ text: MOCK_ACTION_ITEM, owner: "Alice", due_date: null }],
    ...(withEmail
      ? { followup_email: { subject: "Beta plan", body: "Hi all, we ship the beta on Friday. Alice sends the notes." } }
      : {}),
  };
}

export function startClaudeMock(): Promise<Server> {
  const calls = new Map<string, number>();

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", CLAUDE_MOCK_URL);
    if (req.method === "GET" && url.pathname === "/__calls") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ calls: calls.get(url.searchParams.get("title") ?? "") ?? 0 }));
      return;
    }
    if (req.method !== "POST" || url.pathname !== "/v1/messages") {
      res.writeHead(404).end();
      return;
    }

    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const payload = JSON.parse(body || "{}") as MessagesRequest;
      const firstUser = textOf(payload.messages?.find((m) => m.role === "user")?.content);
      const title = firstUser.match(/Meeting title: (.*)/)?.[1]?.trim() ?? "";
      const call = (calls.get(title) ?? 0) + 1;
      calls.set(title, call);

      const broken =
        firstUser.includes("[e2e:always-broken]") || (firstUser.includes("[e2e:broken-once]") && call === 1);
      const text = broken
        ? "Sure! Here is your recap: summary — the team will ship the beta"
        : JSON.stringify(validRecap(firstUser.includes("followup_email")));

      res.writeHead(200, { "content-type": "application/json", "request-id": `req_e2e_${call}` });
      res.end(
        JSON.stringify({
          id: `msg_e2e_${Date.now()}`,
          type: "message",
          role: "assistant",
          model: "claude-e2e-mock",
          content: [{ type: "text", text }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 120, output_tokens: 80 },
        }),
      );
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(CLAUDE_MOCK_PORT, "127.0.0.1", () => resolve(server));
  });
}

/** How many times the app asked the mock for a recap with this title. */
export async function mockCalls(title: string): Promise<number> {
  const res = await fetch(`${CLAUDE_MOCK_URL}/__calls?title=${encodeURIComponent(title)}`);
  return ((await res.json()) as { calls: number }).calls;
}
