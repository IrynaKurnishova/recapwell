import type { StoredRecap } from "@/lib/ai/recap-schema";

type Item = { text: string; owner_name: string | null; due_date: string | null; done: boolean };

/** A recap as a Markdown document (used by the Export module). Pure, so it's easy to test. */
export function recapToMarkdown(recap: {
  title: string;
  createdAt: string;
  workspace: string;
  output: StoredRecap;
  items: Item[];
}): string {
  const date = new Date(recap.createdAt).toISOString().slice(0, 10);
  const lines: string[] = [`# ${recap.title}`, "", `_${recap.workspace} · ${date}_`, ""];

  const section = (title: string, body: string[]) => {
    if (body.length === 0) return;
    lines.push(`## ${title}`, "", ...body, "");
  };

  section("Summary", recap.output.summary ? [recap.output.summary] : []);
  section("Decisions", recap.output.decisions.map((d) => `- ${d}`));
  section("Open questions", recap.output.open_questions.map((q) => `- ${q}`));
  section(
    "Action items",
    recap.items.map((i) => {
      const meta = [i.owner_name ? `@${i.owner_name}` : null, i.due_date ? `due ${i.due_date}` : null]
        .filter(Boolean)
        .join(", ");
      return `- [${i.done ? "x" : " "}] ${i.text}${meta ? ` (${meta})` : ""}`;
    }),
  );

  const email = recap.output.followup_email;
  if (email) section("Follow-up email", [`**Subject:** ${email.subject}`, "", email.body]);

  return lines.join("\n").trimEnd() + "\n";
}

/** "Weekly product sync!" → "weekly-product-sync" for file names. */
export function fileSlug(title: string) {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "recap"
  );
}
