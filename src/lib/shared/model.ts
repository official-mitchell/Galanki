import { z } from "zod";

export const modelRoleSchema = z.enum(["spec", "question_author", "grader"]);
export type ModelRole = z.infer<typeof modelRoleSchema>;

export const modelProviderSchema = z.enum(["openai", "anthropic", "perplexity"]);
export type ModelProvider = z.infer<typeof modelProviderSchema>;

export const modelTestRequestSchema = z.object({ role: modelRoleSchema }).strict();
export type ModelTestRequest = z.infer<typeof modelTestRequestSchema>;

export const modelMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1)
}).strict();
export type ModelMessage = z.infer<typeof modelMessageSchema>;

export const graderInputSchema = z.object({
  question: z.string().min(1),
  criteria: z.array(z.object({
    criterion: z.string().min(1),
    sourcePassage: z.string().min(1)
  }).strict()).min(1),
  answer: z.string().min(1)
}).strict();
export type GraderInput = z.infer<typeof graderInputSchema>;

export const modelCallStatusSchema = z.enum(["pending", "succeeded", "failed"]);
export type ModelCallStatus = z.infer<typeof modelCallStatusSchema>;
