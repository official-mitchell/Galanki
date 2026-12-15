import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { POST } from "../src/app/api/import/markdown/route";
import { extractedClaimSchema, importResultSchema, markdownImportSchema } from "../src/lib/shared/markdown";
import { runLoggedModelCall } from "../src/lib/model/gateway";
import { DailyModelLimitError } from "../src/lib/model/quota";
import * as schemas from "../src/lib/shared/entities";

const db = new PGlite({ extensions: { pgcrypto } });
before(async () => {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  const dir = "supabase/migrations";
  for (const file of readdirSync(dir).filter(name => name.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(dir + "/" + file, "utf8"));
  }
  await db.exec("set role service_role");
  process.env.MARKDOWN_IMPORT_TOKEN = "local-test";
  process.env.SUPABASE_URL = "https://database.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
});
after(async () => { await db.close(); });

test("append-only attempts and chunk provenance under app roles", async () => {
  await db.exec(`
    insert into nodes(kind,title) values ('module','Moons');
    insert into nodes(kind,title) values ('concept','Vela');
    insert into edges(from_node_id,to_node_id,kind)
      select a.id,b.id,'contains' from nodes a, nodes b where a.kind='module' and b.kind='concept';
    insert into modules(node_id) select id from nodes where kind='module';
    insert into objectives(module_id,position,statement) select id,0,'Count moons' from modules;
    insert into items(objective_id,question,answer) select id,'How many?','Two' from objectives;
    insert into attempts(item_id,learner_id,interaction_type,answer)
      select id,gen_random_uuid(),'recall','Two' from items;
    select import_markdown('Neral','Two moons','["Two moons"]','[{"position":0,"statement":"Two moons"}]');
  `);
  for (const role of ["authenticated", "service_role"]) {
    await db.exec("set role " + role);
    await assert.rejects(db.exec("update attempts set answer='Three'"), { code: "42501" });
    await assert.rejects(db.exec("delete from attempts"), { code: "42501" });
  }
  assert.deepEqual((await db.query("select answer from attempts")).rows, [{ answer: "Two" }]);
  await assert.rejects(db.exec("insert into claims(statement) values ('Three moons')"),
    { code: "23502", column: "chunk_id" });
  await assert.rejects(db.exec("insert into claims(statement,chunk_id) values ('Three moons',gen_random_uuid())"),
    { code: "23503" });

  for (const [table, schema] of Object.entries({
    sources: schemas.sourceSchema, chunks: schemas.chunkSchema, claims: schemas.claimSchema,
    nodes: schemas.nodeSchema, edges: schemas.edgeSchema, modules: schemas.moduleSchema,
    objectives: schemas.objectiveSchema, items: schemas.itemSchema, attempts: schemas.attemptSchema
  })) {
    const result = await db.query<{ data: unknown }>("select to_jsonb(t) as data from " + table + " t");
    schema.array().nonempty().parse(result.rows.map(row => row.data));
  }
});

test("gateway rejects user and total overages before provider dispatch", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url === "https://database.invalid/rest/v1/rpc/reserve_model_call") {
      try {
        const result = await db.query<{ id: string }>("select reserve_model_call($1,$2,$3,$4,$5,$6,$7) as id", [
          body.p_user_key_hash, body.p_role, body.p_provider, body.p_model_name,
          body.p_prompt_version, body.p_user_daily_limit, body.p_total_daily_limit
        ]);
        return Response.json(result.rows[0].id);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        return Response.json({ message: error.message }, { status: 400 });
      }
    }
    if (url.startsWith("https://database.invalid/rest/v1/model_call_events?id=eq.")) {
      await db.query("update model_call_events set status=$1, finished_at=$2 where id=$3",
        [body.status, body.finished_at, url.split("eq.")[1]]);
      return new Response(null, { status: 204 });
    }
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    calls++;
    return Response.json({ choices: [{ message: { content: "stub" } }] });
  });
  const request = (user: string) => runLoggedModelCall("spec", {
    provider: "openai", model: "stub", apiKey: "stub", promptVersion: "v1"
  }, user, [{ role: "user", content: "Count moons" }], { limits: { perUser: 2, total: 3 } });
  await request("A");
  await request("A");
  await assert.rejects(request("A"), new DailyModelLimitError("Daily model limit reached for this visitor."));
  assert.equal(calls, 2);
  await request("B");
  await assert.rejects(request("C"), new DailyModelLimitError("Daily model limit reached for Galanki."));
  assert.equal(calls, 3);
  const events = await db.query<{ data: unknown }>("select to_jsonb(t) as data from model_call_events t");
  const rows = schemas.modelCallEventSchema.array().length(3).parse(events.rows.map(row => row.data));
  assert.ok(rows.every(row => row.status === "succeeded"));
});

test("reimport finds the stored document before any model request", async t => {
  const document = markdownImportSchema.parse({ title: "Vela", markdown: "A blue moon." });
  const sql = "select import_markdown($1,$2,$3,$4) as result";
  const seeded = await db.query<{ result: { sourceId: string } }>(sql, [
    document.title, document.markdown, JSON.stringify([document.markdown]),
    JSON.stringify([{ position: 0, statement: document.markdown }])
  ]);
  const lookup = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://database.invalid/rest/v1/rpc/import_markdown");
    const body = JSON.parse(String(init.body));
    assert.equal(body.p_chunks, null);
    assert.equal(body.p_claims, null);
    const existing = await db.query<{ result: unknown }>(sql, [body.p_title, body.p_content, null, null]);
    return Response.json(existing.rows[0].result);
  });
  const submit = (input: unknown) => POST(new Request("https://app.invalid/api/import/markdown", {
    method: "POST",
    headers: { authorization: "Bearer local-test" },
    body: JSON.stringify(input)
  }));
  assert.equal((await submit({ ...document, markdown: "   " })).status, 400);
  assert.equal(lookup.mock.callCount(), 0);
  const response = await submit({ title: "  Vela ", markdown: "\uFEFFA blue moon." });
  assert.equal(response.status, 200);
  assert.deepEqual(importResultSchema.parse(await response.json()), {
    sourceId: seeded.rows[0].result.sourceId, chunkCount: 1, claimCount: 1, duplicate: true
  });
  assert.equal(lookup.mock.callCount(), 1);
});

test("claims require real reference shapes and nonblank statements", () => {
  const claim = {
    id: crypto.randomUUID(), created_at: new Date().toISOString(),
    chunk_id: crypto.randomUUID(), node_id: null, statement: "Vela is blue."
  };
  assert.deepEqual(schemas.claimSchema.parse(claim), claim);
  for (const chunk_id of [undefined, null, "unknown"]) {
    assert.equal(schemas.claimSchema.safeParse({ ...claim, chunk_id }).success, false);
  }
  for (const statement of ["", " \t\n", "Vela\0"]) {
    assert.equal(schemas.claimSchema.safeParse({ ...claim, statement }).success, false);
    assert.equal(extractedClaimSchema.safeParse({ position: 0, statement }).success, false);
  }
  assert.equal(extractedClaimSchema.safeParse({ position: -1, statement: claim.statement }).success, false);
});

test("attempts require both references even when the learner leaves the answer empty", () => {
  const attempt = {
    id: crypto.randomUUID(), created_at: new Date().toISOString(),
    item_id: crypto.randomUUID(), learner_id: crypto.randomUUID(), interaction_type: "recall", answer: ""
  };
  assert.deepEqual(schemas.attemptSchema.parse(attempt), attempt);
  for (const key of ["item_id", "learner_id"]) {
    assert.equal(schemas.attemptSchema.safeParse({ ...attempt, [key]: undefined }).success, false);
  }
});

test("the practice deck requires a usable item, topic and source label", () => {
  const card = { topic: "Moons", question: "Which moon?", answer: "Vela", source: "Neral" };
  assert.deepEqual(schemas.studyDeckSchema.parse([card]), [card]);
  assert.equal(schemas.studyDeckSchema.safeParse([]).success, false);
  for (const key of Object.keys(card)) {
    assert.equal(schemas.studyDeckSchema.safeParse([{ ...card, [key]: "  " }]).success, false);
  }
});
