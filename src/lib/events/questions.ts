import { z } from "zod";

/*
 * Sign-up questions (design review 2026-12-12): asked once per group when
 * it signs up for an event, answered by the person signing up. Pure, so the
 * Hub and the server check answers the same way.
 */

export const QUESTION_KINDS = ["text", "long_text", "number", "choice", "yes_no"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export type SignupQuestion = { id: string; label: string; help: string | null; kind: QuestionKind; options: string[]; required: boolean };

export const YES = "Yes";
export const NO = "No";
const MAX_LENGTH: Record<QuestionKind, number> = { text: 200, long_text: 1000, number: 20, choice: 200, yes_no: 3 };

/** One question as the event editor edits it; `id` is null until it's saved. */
export const editorQuestionSchema = z
  .object({
    id: z.uuid().nullable(),
    label: z.string().trim().min(1).max(200),
    help: z.string().trim().max(300),
    kind: z.enum(QUESTION_KINDS),
    options: z.array(z.string().trim().min(1).max(200)).max(20),
    required: z.boolean(),
  })
  .superRefine((q, ctx) => {
    if (q.kind === "choice" && q.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "twoChoices" });
  });

export type EditorQuestion = z.output<typeof editorQuestionSchema>;

export type AnswerIssue = { code: "answer_required" | "answer_invalid"; questionId: string };

/**
 * Check a group's answers against the event's questions. Returns the clean
 * answers to store (trimmed, empty ones dropped, unknown questions ignored)
 * and any problems, one per question.
 */
export function checkAnswers(questions: readonly SignupQuestion[], answers: Readonly<Record<string, string>>): { clean: Record<string, string>; issues: AnswerIssue[] } {
  const clean: Record<string, string> = {};
  const issues: AnswerIssue[] = [];
  for (const q of questions) {
    const value = (answers[q.id] ?? "").trim();
    if (!value) {
      if (q.required) issues.push({ code: "answer_required", questionId: q.id });
      continue;
    }
    const valid =
      value.length <= MAX_LENGTH[q.kind] &&
      (q.kind === "number" ? /^-?\d+(\.\d+)?$/.test(value) : q.kind === "choice" ? q.options.includes(value) : q.kind === "yes_no" ? value === YES || value === NO : true);
    if (valid) clean[q.id] = value;
    else issues.push({ code: "answer_invalid", questionId: q.id });
  }
  return { clean, issues };
}
