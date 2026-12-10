import { getDailyLimits, type ModelConfiguration } from "@/lib/model/config";
import { callModel } from "@/lib/model/providers";
import { finishModelCall, reserveModelCall } from "@/lib/model/quota";
import type { ModelMessage, ModelRole } from "@/lib/shared/model";

export async function runLoggedModelCall(
  role: ModelRole,
  configuration: ModelConfiguration,
  userKeyHash: string,
  messages: ModelMessage[],
  { limits = getDailyLimits(), maxTokens }: { limits?: ReturnType<typeof getDailyLimits>; maxTokens?: number } = {}
): Promise<{ requestId: string; content: string; durationMs: number }> {
  const requestId = await reserveModelCall({
    role,
    configuration,
    userKeyHash,
    userDailyLimit: limits.perUser,
    totalDailyLimit: limits.total
  });
  const startedAt = Date.now();

  try {
    const content = await callModel(configuration, messages, maxTokens);
    await finishModelCall(requestId, "succeeded");
    return { requestId, content, durationMs: Date.now() - startedAt };
  } catch (error) {
    await finishModelCall(requestId, "failed").catch(() => undefined);
    throw error;
  }
}
