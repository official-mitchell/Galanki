import { getSupabaseServerConfiguration, type ModelConfiguration } from "@/lib/model/config";
import type { ModelRole } from "@/lib/shared/model";

interface ReservationInput {
  userKeyHash: string;
  role: ModelRole;
  configuration: ModelConfiguration;
  userDailyLimit: number;
  totalDailyLimit: number;
}

export class DailyModelLimitError extends Error {}

function headers(serviceRoleKey: string): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
    "content-type": "application/json"
  };
}

export async function reserveModelCall(input: ReservationInput): Promise<string> {
  const { url, serviceRoleKey } = getSupabaseServerConfiguration();
  const response = await fetch(`${url}/rest/v1/rpc/reserve_model_call`, {
    method: "POST",
    headers: headers(serviceRoleKey),
    body: JSON.stringify({
      p_user_key_hash: input.userKeyHash,
      p_role: input.role,
      p_provider: input.configuration.provider,
      p_model_name: input.configuration.model,
      p_prompt_version: input.configuration.promptVersion,
      p_user_daily_limit: input.userDailyLimit,
      p_total_daily_limit: input.totalDailyLimit
    }),
    signal: AbortSignal.timeout(10_000)
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "message" in body && typeof body.message === "string"
      ? body.message
      : "Unable to reserve a model call.";
    if (message.includes("user_daily_limit_reached")) throw new DailyModelLimitError("Daily model limit reached for this visitor.");
    if (message.includes("total_daily_limit_reached")) throw new DailyModelLimitError("Daily model limit reached for Galanki.");
    throw new Error("Unable to reserve a model call.");
  }
  if (typeof body !== "string" || !body) throw new Error("The model call reservation was not returned.");
  return body;
}

export async function finishModelCall(id: string, status: "succeeded" | "failed"): Promise<void> {
  const { url, serviceRoleKey } = getSupabaseServerConfiguration();
  const response = await fetch(`${url}/rest/v1/model_call_events?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { ...headers(serviceRoleKey), prefer: "return=minimal" },
    body: JSON.stringify({ status, finished_at: new Date().toISOString() }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error("Unable to finish model call log.");
}
