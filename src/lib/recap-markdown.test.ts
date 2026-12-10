import { describe, expect, it } from "vitest";
import { fileSlug, recapToMarkdown } from "./recap-markdown";

describe("recapToMarkdown", () => {
  const base = {
    title: "Weekly sync",
    createdAt: "2026-12-07T10:00:00Z",
    workspace: "Acme Studio",
    output: { summary: "Short summary.", decisions: ["Use the new CMS"], open_questions: [] },
    items: [
      { text: "Finish the sitemap", owner_name: "Carol", due_date: "2026-12-10", done: false },
      { text: "Book the shoot", owner_name: null, due_date: null, done: true },
    ],
  };

  it("renders title, sections and a task list", () => {
    const md = recapToMarkdown(base);
    expect(md).toContain("# Weekly sync\n\n_Acme Studio · 2026-12-07_");
    expect(md).toContain("## Decisions\n\n- Use the new CMS");
    expect(md).toContain("- [ ] Finish the sitemap (@Carol, due 2026-12-10)");
    expect(md).toContain("- [x] Book the shoot\n");
  });

  it("leaves out empty sections and adds the email when there is one", () => {
    expect(recapToMarkdown(base)).not.toContain("Open questions");
    const withEmail = recapToMarkdown({
      ...base,
      output: { ...base.output, followup_email: { subject: "Recap", body: "Hi all" } },
    });
    expect(withEmail).toMatch(/## Follow-up email\n\n\*\*Subject:\*\* Recap\n\nHi all\n$/);
  });
});

describe("fileSlug", () => {
  it("makes safe file names", () => {
    expect(fileSlug("Weekly product sync, 24 Nov!")).toBe("weekly-product-sync-24-nov");
    expect(fileSlug("Встреча")).toBe("recap");
    expect(fileSlug("x".repeat(100))).toHaveLength(60);
  });
});
