import { createHmac, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getAllModelConfigurations, getDailyLimits, getQuotaHashSecret } from "@/lib/model/config";
import { getModelTestMessages } from "@/lib/model/prompts";
import { callModel } from "@/lib/model/providers";
import { finishModelCall, reserveModelCall } from "@/lib/model/quota";
import { modelTestRequestSchema } from "@/lib/shared/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request): Promise<NextResponse> {
  const testToken = process.env.MODEL_TEST_TOKEN;
  if (!testToken || request.headers.get("authorization") !== `Bearer ${testToken}`) {
    return errorResponse("Not found.", 404);
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = modelTestRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse("Provide a configured model role.", 400);

  try {
    const role = parsed.data.role;
    const configurations = getAllModelConfigurations();
    const configuration = configurations[role];
    const limits = getDailyLimits();
    const cookieStore = await cookies();
    const existingVisitorId = cookieStore.get("galanki-visitor")?.value;
    const visitorId = existingVisitorId || randomUUID();
    if (!existingVisitorId) {
      cookieStore.set("galanki-visitor", visitorId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365
      });
    }
    const userKeyHash = createHmac("sha256", getQuotaHashSecret()).update(visitorId).digest("hex");
    const requestId = await reserveModelCall({
      userKeyHash,
      role,
      configuration,
      userDailyLimit: limits.perUser,
      totalDailyLimit: limits.total
    });
    const startedAt = Date.now();

    try {
      await callModel(configuration, getModelTestMessages(role));
      await finishModelCall(requestId, "succeeded");
      return NextResponse.json({
        ok: true,
        role,
        provider: configuration.provider,
        model: configuration.model,
        promptVersion: configuration.promptVersion,
        requestId,
        durationMs: Date.now() - startedAt
      });
    } catch (error) {
      await finishModelCall(requestId, "failed").catch(() => undefined);
      throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "The model gateway could not complete the request.";
    if (message.includes("Daily model limit")) return errorResponse(message, 429);
    if (message.startsWith("Missing required server configuration:") || error instanceof ZodError) {
      return errorResponse("The model gateway is not fully configured.", 503);
    }
    if (message.includes("must use different models")) return errorResponse("The author and grader roles must use different models.", 503);
    return errorResponse("The model gateway call failed. Check server logs for the request details.", 502);
  }
}
