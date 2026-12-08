import { z } from "zod";
import { type ModelProvider, type ModelRole, modelProviderSchema } from "@/lib/shared/model";

const positiveInteger = z.coerce.number().int().positive();

export interface ModelConfiguration {
  provider: ModelProvider;
  model: string;
  apiKey: string;
  promptVersion: string;
}

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required server configuration: ${name}`);
  return value;
}

function rolePrefix(role: ModelRole): string {
  return role.toUpperCase();
}

export function getModelConfiguration(role: ModelRole): ModelConfiguration {
  const prefix = rolePrefix(role);
  const provider = modelProviderSchema.parse(requiredEnvironment(`${prefix}_MODEL_PROVIDER`));
  const model = requiredEnvironment(`${prefix}_MODEL_NAME`);
  const apiKey = requiredEnvironment(`MODEL_API_KEY_${provider.toUpperCase()}`);
  const promptVersion = process.env[`${prefix}_PROMPT_VERSION`]?.trim() || "v1";

  return { provider, model, apiKey, promptVersion };
}

export function getAllModelConfigurations(): Record<ModelRole, ModelConfiguration> {
  const configurations: Record<ModelRole, ModelConfiguration> = {
    spec: getModelConfiguration("spec"),
    question_author: getModelConfiguration("question_author"),
    grader: getModelConfiguration("grader")
  };
  const author = configurations.question_author;
  const grader = configurations.grader;
  if (author.provider === grader.provider && author.model === grader.model) {
    throw new Error("The question author and grader must use different models.");
  }
  return configurations;
}

export function getDailyLimits(): { perUser: number; total: number } {
  return {
    perUser: positiveInteger.parse(requiredEnvironment("MODEL_DAILY_USER_LIMIT")),
    total: positiveInteger.parse(requiredEnvironment("MODEL_DAILY_TOTAL_LIMIT"))
  };
}

export function getSupabaseServerConfiguration(): { url: string; serviceRoleKey: string } {
  return {
    url: requiredEnvironment("SUPABASE_URL").replace(/\/$/, ""),
    serviceRoleKey: requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY")
  };
}

export function getQuotaHashSecret(): string {
  return requiredEnvironment("QUOTA_HASH_SECRET");
}
