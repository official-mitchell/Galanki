import { timingSafeEqual } from "node:crypto";
import { markdownImportSchema } from "@/lib/shared/markdown";
import { importMarkdown } from "@/lib/import/markdown";
import { DailyModelLimitError } from "@/lib/model/quota";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const token = process.env.MARKDOWN_IMPORT_TOKEN;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token ?? ""}`);
  if (!token || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const parsed = markdownImportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({
      error: "Provide a title (up to 200 characters) and Markdown (up to 12,000 characters)."
    }, { status: 400 });
  }

  try {
    const result = await importMarkdown(parsed.data);
    return Response.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    if (error instanceof DailyModelLimitError) {
      return Response.json({ error: error.message }, { status: 429 });
    }
    return Response.json({ error: "The Markdown import could not be completed." }, { status: 502 });
  }
}
