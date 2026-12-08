import type { ModelMessage, ModelRole } from "@/lib/shared/model";

const TEST_PROMPTS: Record<ModelRole, ModelMessage[]> = {
  spec: [
    { role: "system", content: "Return a compact JSON object with a title and one learning prompt. Do not include markdown." },
    { role: "user", content: "Create an interface spec for a flashcard about the water cycle." }
  ],
  question_author: [
    { role: "system", content: "Write one concise recall question and its answer as JSON." },
    { role: "user", content: "Create a recall item about the water cycle." }
  ],
  grader: [
    { role: "system", content: "Grade the answer against each criterion. Return JSON with one verdict per criterion and a short, kind note. Use only the supplied question, criteria, passages, and answer." },
    {
      role: "user",
      content: JSON.stringify({
        question: "What is evaporation?",
        criteria: [{ criterion: "Water changes from liquid to vapor", sourcePassage: "Evaporation is the process by which liquid water becomes water vapor." }],
        answer: "Liquid water turning into water vapor."
      })
    }
  ]
};

export function getModelTestMessages(role: ModelRole): ModelMessage[] {
  return TEST_PROMPTS[role];
}
