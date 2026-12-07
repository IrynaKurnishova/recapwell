/** Module keys and follow-up tones — safe to import from Client Components. */

export type ModuleKey = "summary" | "followup_email" | "action_tracker" | "export";

export const TONES = [
  { value: "friendly", label: "Friendly", hint: "Warm and personal" },
  { value: "formal", label: "Formal", hint: "Polite, for clients and partners" },
  { value: "short", label: "Short", hint: "A few lines, straight to the point" },
] as const;

export type Tone = (typeof TONES)[number]["value"];

export const DEFAULT_TONE: Tone = "friendly";

export function isTone(value: unknown): value is Tone {
  return TONES.some((t) => t.value === value);
}
