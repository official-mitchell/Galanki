import { z } from "zod";
import { modelCallStatusSchema, modelProviderSchema, modelRoleSchema } from "./model";

// PostgreSQL accepts UUIDs regardless of the version and variant bits.
const id = z.guid();
const timestamp = z.iso.datetime({ offset: true });
const databaseText = z.string().refine(value => !value.includes("\0"));
const text = databaseText.regex(/\S/);
const position = z.int32().nonnegative();
const row = z.object({ id, created_at: timestamp });

export const sourceSchema = row.extend({ title: text, content: text });
export const chunkSchema = row.extend({ source_id: id, position, content: text });
export const nodeSchema = row.extend({
  kind: z.enum(["domain", "topic", "module", "concept"]),
  title: text
});
export const edgeSchema = row.extend({
  from_node_id: id, to_node_id: id, kind: text
}).refine(edge => edge.from_node_id.toLowerCase() !== edge.to_node_id.toLowerCase());
export const claimSchema = row.extend({ chunk_id: id, node_id: id.nullable(), statement: text });
export const moduleSchema = row.extend({ node_id: id, description: text.nullable() });
export const objectiveSchema = row.extend({ module_id: id, position, statement: text });
export const itemSchema = row.extend({ objective_id: id, question: text, answer: text });
export const attemptSchema = row.extend({
  item_id: id,
  learner_id: id,
  interaction_type: text,
  answer: databaseText
});

// Internal event rows include the quota identity and must stay off the client wire.
export const modelCallEventSchema = row.extend({
  user_key_hash: z.string(),
  role: modelRoleSchema,
  provider: modelProviderSchema,
  model_name: z.string(),
  prompt_version: z.string(),
  status: modelCallStatusSchema,
  finished_at: timestamp.nullable()
});

export const studyCardSchema = itemSchema.pick({ question: true, answer: true }).extend({
  topic: nodeSchema.shape.title,
  source: sourceSchema.shape.title
});

export const studyDeckSchema = studyCardSchema.array().nonempty();
export type StudyDeck = z.infer<typeof studyDeckSchema>;
