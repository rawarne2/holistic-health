-- Exercise search can be narrowed to kinds of equipment ("dumbbell", "barbell", ...). With a filter and no
-- words it browses that equipment. Called with only a query, it behaves as before.
drop function public.search_exercises(text, integer);

create function public.search_exercises(query text, max_results integer default 25, equipment_in text[] default null)
returns table (
  id uuid, name text, source text, kind text, body_part text, equipment text,
  main_muscle text, secondary_muscles text[], muscles_from_ai boolean, instruction_steps text[],
  is_mine boolean, times_done bigint, last_done_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  with cleaned as (
    select regexp_replace(word, '[^[:alnum:]]', '', 'g') as token
      from unnest(string_to_array(lower(trim(query)), ' ')) as word
  ),
  input as (
    select
      lower(trim(query)) as raw,
      (select string_agg(token || ':*', ' & ') from cleaned where token <> '') as prefix_query,
      array(select token from cleaned where token <> '') as tokens
  ),
  usage as (
    select ws.exercise_id, count(distinct ws.workout_id) as times_done, max(w.started_at) as last_done_at
      from public.workout_sets ws
      join public.workouts w on w.id = ws.workout_id
     where ws.user_id = (select auth.uid())
     group by ws.exercise_id
  )
  select e.id, e.name, e.source, e.kind, e.body_part, e.equipment,
         e.main_muscle, e.secondary_muscles, e.muscles_from_ai, e.instruction_steps,
         (e.owner_id is not null) as is_mine,
         coalesce(u.times_done, 0) as times_done,
         u.last_done_at
    from public.exercises e
   cross join input i
    left join usage u on u.exercise_id = e.id
   where (e.owner_id is null or e.owner_id = (select auth.uid()))
     and (equipment_in is null or e.equipment = any(equipment_in))
     and (
       (i.prefix_query is not null
        and (e.search_text @@ to_tsquery('english'::regconfig, i.prefix_query)
             -- typo fallback; strict_ avoids matching a few letters inside a longer word
             or extensions.strict_word_similarity(i.raw, lower(e.name)) >= 0.45))
       -- no words: browse, but only within an equipment filter
       or (i.prefix_query is null and equipment_in is not null)
     )
   order by (e.owner_id is not null) desc,
            (u.exercise_id is not null) desc,
            -- how much of the exercise's name the search covers
            (select count(*) filter (where exists (select 1 from unnest(i.tokens) t where w like t || '%'))::numeric
                    / greatest(count(*), 1)
               from regexp_split_to_table(lower(e.name), '[^[:alnum:]]+') w
              where w <> '') desc,
            ts_rank(e.search_text, to_tsquery('english'::regconfig, coalesce(i.prefix_query, ''))) desc,
            length(e.name),
            e.name
   limit least(greatest(max_results, 1), 50);
$$;
revoke execute on function public.search_exercises(text, integer, text[]) from public, anon;
grant execute on function public.search_exercises(text, integer, text[]) to authenticated;
