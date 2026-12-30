-- Milestone 2, slice 5: what you decided about the weekly review's one suggested change to your targets.
-- The limits repeat REVIEW_LIMITS in packages/shared/src/weekly-review.ts, so no app version can go past them.
-- Only targets are ever changed here, never the workout plan.
create table public.target_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the Monday of the week it came from
  week_start date not null check (extract(isodow from week_start) = 1),
  kind text not null check (kind in ('protein', 'pace')),
  decision text not null check (decision in ('approved', 'not_now')),
  before jsonb not null,
  after jsonb not null,
  created_at timestamptz not null default now(),
  -- one decision a week, so an approval sent again changes nothing
  constraint target_suggestions_one_a_week unique (user_id, week_start)
);

alter table public.target_suggestions enable row level security;

create policy "target_suggestions_select_own" on public.target_suggestions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "target_suggestions_insert_own" on public.target_suggestions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "target_suggestions_delete_own" on public.target_suggestions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Remembers the decision and, when approved, saves the new targets from p_today on, both or neither. Returns the
-- decision that stands: the first one for that week. Runs as the caller, so row-level security applies.
create function public.decide_target_suggestion(
  p_week_start date, p_today date, p_kind text, p_approve boolean, p_kcal integer, p_protein_g integer, p_carbs_g integer
)
returns text
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me constant uuid := (select auth.uid());
  current_targets public.daily_targets;
  existing text;
  least_protein numeric;
begin
  -- One decision at a time for each user, so two taps cannot both find no decision yet.
  perform pg_advisory_xact_lock(hashtextextended('target_suggestions:' || me::text, 0));
  select decision into existing from public.target_suggestions where user_id = me and week_start = p_week_start;
  if existing is not null then return existing; end if;

  if p_today is null or p_today not between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1 then
    raise exception 'New targets start today' using errcode = '22023';
  end if;
  select * into current_targets from public.daily_targets
   where user_id = me and effective_from <= p_today order by effective_from desc limit 1;
  if not found then
    raise exception 'There are no targets to change' using errcode = '22023';
  end if;

  if p_kind = 'pace' then
    if current_targets.goal <> 'lose' or p_protein_g <> current_targets.protein_g
       or p_kcal <= current_targets.kcal or p_kcal > current_targets.kcal * 1.10 then
      raise exception 'That change is outside the limits' using errcode = '22023';
    end if;
  elsif p_kind = 'protein' then
    least_protein := 1.2 * least(current_targets.weight_kg, 30 * (current_targets.height_cm / 100) ^ 2);
    if p_kcal <> current_targets.kcal or p_protein_g >= current_targets.protein_g or p_protein_g < least_protein then
      raise exception 'That change is outside the limits' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown suggestion' using errcode = '22023';
  end if;
  -- Carbs take up the difference, to the nearest gram; fat never changes.
  if abs(4 * (p_carbs_g - current_targets.carbs_g) + 4 * (p_protein_g - current_targets.protein_g) - (p_kcal - current_targets.kcal)) > 2 then
    raise exception 'The numbers do not add up' using errcode = '22023';
  end if;

  insert into public.target_suggestions (week_start, kind, decision, before, after)
  values (
    p_week_start, p_kind, case when p_approve then 'approved' else 'not_now' end,
    jsonb_build_object('kcal', current_targets.kcal, 'protein_g', current_targets.protein_g, 'carbs_g', current_targets.carbs_g, 'fat_g', current_targets.fat_g),
    jsonb_build_object('kcal', p_kcal, 'protein_g', p_protein_g, 'carbs_g', p_carbs_g, 'fat_g', current_targets.fat_g)
  );
  if not p_approve then return 'not_now'; end if;

  insert into public.daily_targets
    (effective_from, kcal, protein_g, carbs_g, fat_g, is_custom, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb)
  values (
    p_today, p_kcal, p_protein_g, p_carbs_g, current_targets.fat_g, true, current_targets.sex, current_targets.birth_date,
    current_targets.height_cm, current_targets.weight_kg, current_targets.activity, current_targets.goal, current_targets.weekly_lb
  )
  on conflict (user_id, effective_from) do update
    set kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g, is_custom = true, updated_at = now();
  -- As in the app: targets saved further east, where it was already tomorrow, would take over again.
  delete from public.daily_targets where user_id = me and effective_from > p_today;
  return 'approved';
end;
$$;

revoke execute on function public.decide_target_suggestion(date, date, text, boolean, integer, integer, integer) from public, anon;
grant execute on function public.decide_target_suggestion(date, date, text, boolean, integer, integer, integer) to authenticated;
