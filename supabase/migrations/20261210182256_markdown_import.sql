create function public.import_markdown(
  p_title text,
  p_content text,
  p_chunks jsonb,
  p_claims jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  imported_source_id uuid;
begin
  -- Serialize writes for the same document, then recheck for an existing import.
  if p_chunks is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_content, 0));
  end if;

  select s.id into imported_source_id
  from public.sources s
  where s.content = p_content
    and exists (select 1 from public.chunks c where c.source_id = s.id)
  order by s.created_at, s.id
  limit 1;

  if imported_source_id is not null then
    return jsonb_build_object(
      'sourceId', imported_source_id,
      'chunkCount', (select count(*) from public.chunks c where c.source_id = imported_source_id),
      'claimCount', (
        select count(*)
        from public.claims cl
        join public.chunks c on c.id = cl.chunk_id
        where c.source_id = imported_source_id
      ),
      'duplicate', true
    );
  end if;

  -- A null chunk array requests a lookup before calling the model.
  if p_chunks is null then
    return null;
  end if;

  if jsonb_array_length(p_chunks) = 0 then
    raise exception 'A Markdown import requires at least one chunk';
  end if;

  insert into public.sources (title, content)
  values (p_title, p_content)
  returning id into imported_source_id;

  insert into public.chunks (source_id, position, content)
  select imported_source_id, ordinality - 1, value
  from jsonb_array_elements_text(p_chunks) with ordinality;

  insert into public.claims (chunk_id, statement)
  select (
    select c.id from public.chunks c
    where c.source_id = imported_source_id and c.position = claim.position
  ), claim.statement
  from jsonb_to_recordset(p_claims) as claim(position integer, statement text);

  return jsonb_build_object(
    'sourceId', imported_source_id,
    'chunkCount', jsonb_array_length(p_chunks),
    'claimCount', jsonb_array_length(p_claims),
    'duplicate', false
  );
end;
$$;

revoke all on function public.import_markdown(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.import_markdown(text, text, jsonb, jsonb) to service_role;
