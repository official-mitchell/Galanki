import { z } from "zod";
import { chunkSchema, claimSchema, sourceSchema } from "./entities";

// Extraction precedes persistence, so the chunk reference is still a position.
export const extractedClaimSchema = z.object({
  position: chunkSchema.shape.position,
  statement: claimSchema.shape.statement.trim().max(500)
});

export const importResultSchema = z.object({
  sourceId: sourceSchema.shape.id,
  chunkCount: z.number().int().positive(),
  claimCount: z.number().int().nonnegative(),
  duplicate: z.boolean()
});

export const markdownImportSchema = z.object({
  title: sourceSchema.shape.title.trim().max(200),
  markdown: z.string().max(12000)
    .transform((value) => value.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"))
    .pipe(sourceSchema.shape.content)
});
