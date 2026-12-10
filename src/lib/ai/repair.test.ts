import { describe, expect, it, vi } from "vitest";
import { recapSchema } from "./recap-schema";
import { checkAnswer, completeWithRepair, ModelOutputError, parseJsonLoose, type ChatMessage, type ModelTurn } from "./repair";

const valid = {
  summary: "We agreed to ship on Friday.",
  decisions: ["Ship on Friday"],
  open_questions: [],
  action_items: [{ text: "Write release notes", owner: "Tom", due_date: "2026-12-11" }],
};

const turn = (text: string, stopReason = "end_turn"): ModelTurn => ({ text, stopReason, inputTokens: 100, outputTokens: 20 });

/** A fake model that answers with the given turns in order. */
function fakeModel(...turns: ModelTurn[]) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed for mock.calls
  return vi.fn(async (_messages: ChatMessage[]): Promise<ModelTurn> => {
    const next = turns.shift();
    if (!next) throw new Error("fake model: no more turns");
    return next;
  });
}

const notes = [{ role: "user" as const, content: "notes" }];

describe("parseJsonLoose", () => {
  it("parses plain JSON, fenced JSON and JSON with text around it", () => {
    expect(parseJsonLoose('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Sure! Here it is: {"a":1} Hope that helps.')).toEqual({ a: 1 });
  });

  it("throws when there is no object", () => {
    expect(() => parseJsonLoose("no json here")).toThrow();
  });
});

describe("checkAnswer", () => {
  it("lists schema problems with their paths", () => {
    const bad = { ...valid, action_items: [{ text: "", owner: null, due_date: "Friday" }] };
    const result = checkAnswer(recapSchema, JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toContain("action_items.0.text");
      expect(result.problem).toContain("action_items.0.due_date");
    }
  });
});

describe("completeWithRepair", () => {
  it("returns a valid first answer without a repair round", async () => {
    const model = fakeModel(turn(JSON.stringify(valid)));
    const result = await completeWithRepair(model, recapSchema, notes);
    expect(result).toMatchObject({ data: valid, attempts: 1, inputTokens: 100, outputTokens: 20 });
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("repairs once with the exact validation errors and adds up tokens", async () => {
    const broken = JSON.stringify({ ...valid, summary: "" });
    const model = fakeModel(turn(broken), turn(JSON.stringify(valid)));
    const result = await completeWithRepair(model, recapSchema, notes);

    expect(result.attempts).toBe(2);
    expect(result.inputTokens).toBe(200);
    const repairHistory = model.mock.calls[1]![0];
    expect(repairHistory.at(-2)).toEqual({ role: "assistant", content: broken });
    expect(repairHistory.at(-1)?.content).toContain("summary");
    expect(repairHistory.at(-1)?.content).toContain("Reply with the corrected JSON only.");
  });

  it("asks for a shorter answer when the reply was cut off", async () => {
    const model = fakeModel(turn('{"summary": "We agre', "max_tokens"), turn(JSON.stringify(valid)));
    await completeWithRepair(model, recapSchema, notes);
    expect(model.mock.calls[1]![0].at(-1)?.content).toMatch(/cut off/);
  });

  it("does not retry a refusal", async () => {
    const model = fakeModel(turn("", "refusal"));
    await expect(completeWithRepair(model, recapSchema, notes)).rejects.toMatchObject({ reason: "refusal" });
    expect(model).toHaveBeenCalledTimes(1);
  });

  it("gives up after one repair round", async () => {
    const model = fakeModel(turn("not json"), turn("still not json"));
    const error = await completeWithRepair(model, recapSchema, notes).catch((e) => e);
    expect(error).toBeInstanceOf(ModelOutputError);
    expect(error).toMatchObject({ reason: "invalid", inputTokens: 200 });
  });

  it("skips an empty assistant turn in the repair history", async () => {
    const model = fakeModel(turn("", "max_tokens"), turn(JSON.stringify(valid)));
    await completeWithRepair(model, recapSchema, notes);
    expect(model.mock.calls[1]![0].map((m) => m.role)).toEqual(["user", "user"]);
  });
});
