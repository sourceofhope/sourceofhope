import { describe, expect, it } from "vitest";
import { checkAnswers, editorQuestionSchema, type SignupQuestion } from "./questions";

const q = (id: string, kind: SignupQuestion["kind"], required = false, options: string[] = []): SignupQuestion => ({ id, label: id, help: null, kind, options, required });

describe("checkAnswers", () => {
  const questions = [q("org", "text", true), q("households", "number"), q("window", "choice", false, ["Morning", "Afternoon"]), q("truck", "yes_no", true)];

  it("keeps good answers, trimmed, and drops empty optional ones and unknown questions", () => {
    expect(checkAnswers(questions, { org: "  Plano Pantry ", households: "120", window: "", truck: "Yes", stray: "x" })).toEqual({ clean: { org: "Plano Pantry", households: "120", truck: "Yes" }, issues: [] });
  });

  it("names each missing or invalid answer", () => {
    expect(checkAnswers(questions, { households: "lots", window: "Evening" }).issues).toEqual([
      { code: "answer_required", questionId: "org" },
      { code: "answer_invalid", questionId: "households" },
      { code: "answer_invalid", questionId: "window" },
      { code: "answer_required", questionId: "truck" },
    ]);
    expect(checkAnswers([q("note", "text")], { note: "x".repeat(201) }).issues).toEqual([{ code: "answer_invalid", questionId: "note" }]);
  });
});

describe("editorQuestionSchema", () => {
  it("needs two choices for a choice question", () => {
    const base = { id: null, label: "Pickup window", help: "", kind: "choice" as const, required: false };
    expect(editorQuestionSchema.safeParse({ ...base, options: ["Morning"] }).success).toBe(false);
    expect(editorQuestionSchema.safeParse({ ...base, options: ["Morning", "Afternoon"] }).success).toBe(true);
  });
});
