-- Riddle Rush online leaderboard setup
-- Run once in the Supabase SQL Editor.

create table if not exists public.player_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 16),
  best_streak integer not null default 0 check (best_streak between 0 and 1000000),
  updated_at timestamptz not null default now()
);

alter table public.player_streaks enable row level security;
revoke all on public.player_streaks from anon, authenticated;
grant select on public.player_streaks to anon, authenticated;

drop policy if exists "Anyone can read streak leaderboard" on public.player_streaks;
create policy "Anyone can read streak leaderboard"
  on public.player_streaks for select
  to anon, authenticated
  using (true);

create or replace function public.save_best_streak(p_nickname text, p_best_streak integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_name text;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;

  clean_name := left(trim(regexp_replace(coalesce(p_nickname, ''), '[[:cntrl:]]', '', 'g')), 16);
  if clean_name = '' then
    clean_name := 'Player';
  end if;
  if p_best_streak is null or p_best_streak < 0 or p_best_streak > 1000000 then
    raise exception 'Invalid streak';
  end if;

  insert into public.player_streaks (user_id, nickname, best_streak, updated_at)
  values (auth.uid(), clean_name, p_best_streak, now())
  on conflict (user_id) do update
    set nickname = excluded.nickname,
        best_streak = greatest(public.player_streaks.best_streak, excluded.best_streak),
        updated_at = now();
end;
$$;

revoke all on function public.save_best_streak(text, integer) from public, anon;
grant execute on function public.save_best_streak(text, integer) to authenticated;

-- Lobbies use Supabase Realtime Broadcast and Presence, so room messages are temporary.
