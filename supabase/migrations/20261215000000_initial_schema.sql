-- Marble Clash: initial schema
-- Tables, indexes, foreign keys, row level security, storage policies and server-only RPCs.
-- Writes to game data happen only through the game server (service role) via record_match().

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (char_length(username) between 2 and 20),
  avatar_url text check (avatar_url is null or (char_length(avatar_url) <= 400 and avatar_url ~ '^(marble:[0-9]|https://[^[:space:]]+)$')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- statistics
create table public.player_statistics (
  player_id uuid primary key references public.profiles (id) on delete cascade,
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  total_matches integer not null default 0 check (total_matches >= 0),
  total_score bigint not null default 0 check (total_score >= 0),
  rating integer not null default 1000,
  updated_at timestamptz not null default now()
);
create index player_statistics_rating_idx on public.player_statistics (rating desc);
create index player_statistics_score_idx on public.player_statistics (total_score desc);

-- ---------------------------------------------------------------- sessions & results
create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  player_one_id uuid references public.profiles (id) on delete set null, -- null = guest
  player_two_id uuid references public.profiles (id) on delete set null,
  game_mode text not null check (game_mode in ('private', 'quick')),
  status text not null check (status in ('playing', 'finished', 'abandoned')),
  winner_id uuid references public.profiles (id) on delete set null,
  player_one_score integer not null default 0,
  player_two_score integer not null default 0,
  started_at timestamptz not null,
  ended_at timestamptz
);
create index game_sessions_p1_idx on public.game_sessions (player_one_id, started_at desc);
create index game_sessions_p2_idx on public.game_sessions (player_two_id, started_at desc);
create index game_sessions_room_idx on public.game_sessions (room_id);

-- one row per registered player per match: powers history and daily/weekly rankings
create table public.match_results (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.game_sessions (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null default 0,
  won boolean, -- null = draw
  matches integer not null default 0,
  attacks integer not null default 0,
  opponent_name text,
  opponent_score integer,
  game_mode text not null,
  created_at timestamptz not null default now(),
  unique (session_id, player_id)
);
create index match_results_player_idx on public.match_results (player_id, created_at desc);
create index match_results_created_idx on public.match_results (created_at desc);

-- ---------------------------------------------------------------- invitations
create table public.game_invitations (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  inviter_id uuid references public.profiles (id) on delete cascade, -- null = guest inviter
  inviter_name text not null,
  invitation_code text not null unique,
  status text not null check (status in ('pending', 'accepted', 'declined', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index game_invitations_expires_idx on public.game_invitations (expires_at);

-- ---------------------------------------------------------------- achievements
create table public.achievements (
  id text primary key,
  name text not null,
  description text not null,
  icon text not null
);

create table public.player_achievements (
  player_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (player_id, achievement_id)
);

insert into public.achievements (id, name, description, icon) values
  ('first_match', 'First Roll', 'Finish your first online match', 'marble'),
  ('first_win', 'Winner', 'Win an online match', 'trophy'),
  ('five_in_line', 'Full House', 'Match five marbles in one line', 'five'),
  ('chain_3', 'Chain Reaction', 'Make a 3x cascade', 'chain'),
  ('score_10k', 'High Roller', 'Score 10,000 points in one match', 'star'),
  ('ten_wins', 'Marble Master', 'Win 10 online matches', 'crown');

-- ---------------------------------------------------------------- new users get a profile + statistics row
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  wanted text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), 'player');
  final text := left(regexp_replace(wanted, '[<>\x00-\x1f]', '', 'g'), 14);
begin
  if char_length(final) < 2 then final := 'player'; end if;
  if exists (select 1 from public.profiles where username = final) then
    final := final || '_' || substr(replace(new.id::text, '-', ''), 1, 5);
  end if;
  insert into public.profiles (id, username, avatar_url) values (new.id, final, 'marble:' || floor(random() * 7)::int);
  insert into public.player_statistics (player_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- server-only: record a finished match atomically
-- payload: { room_id, game_mode, status, started_at, ended_at, winner_index,
--            players: [{ id|null, score, rating, matches, attacks, best_run, max_chain }, x2] }
-- returns { "<player uuid>": ["newly unlocked achievement ids"] }
create or replace function public.record_match(payload jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  p jsonb;
  other jsonb;
  pid uuid;
  i int;
  widx int := (payload ->> 'winner_index')::int;
  sid uuid;
  won boolean;
  st public.player_statistics;
  unlocked jsonb := '{}'::jsonb;
  newly text[];
  candidates text[];
  p1 uuid := nullif(payload -> 'players' -> 0 ->> 'id', '')::uuid;
  p2 uuid := nullif(payload -> 'players' -> 1 ->> 'id', '')::uuid;
begin
  insert into public.game_sessions (room_id, player_one_id, player_two_id, game_mode, status, winner_id,
                                    player_one_score, player_two_score, started_at, ended_at)
  values (payload ->> 'room_id', p1, p2, payload ->> 'game_mode', payload ->> 'status',
          case widx when 0 then p1 when 1 then p2 else null end,
          (payload -> 'players' -> 0 ->> 'score')::int, (payload -> 'players' -> 1 ->> 'score')::int,
          (payload ->> 'started_at')::timestamptz, (payload ->> 'ended_at')::timestamptz)
  returning id into sid;

  for i in 0..1 loop
    p := payload -> 'players' -> i;
    other := payload -> 'players' -> (1 - i);
    pid := nullif(p ->> 'id', '')::uuid;
    continue when pid is null; -- guests are not stored
    won := case when widx is null then null else widx = i end;

    insert into public.match_results (session_id, player_id, score, won, matches, attacks, opponent_name, opponent_score, game_mode)
    values (sid, pid, (p ->> 'score')::int, won, (p ->> 'matches')::int, (p ->> 'attacks')::int,
            coalesce((select username from public.profiles where id = nullif(other ->> 'id', '')::uuid), 'Guest'),
            (other ->> 'score')::int, payload ->> 'game_mode');

    insert into public.player_statistics as s (player_id, wins, losses, total_matches, total_score, rating, updated_at)
    values (pid, case when won then 1 else 0 end, case when won = false then 1 else 0 end, 1, (p ->> 'score')::int, (p ->> 'rating')::int, now())
    on conflict (player_id) do update set
      wins = s.wins + excluded.wins,
      losses = s.losses + excluded.losses,
      total_matches = s.total_matches + 1,
      total_score = s.total_score + excluded.total_score,
      rating = excluded.rating,
      updated_at = now()
    returning * into st;

    candidates := array[]::text[];
    if st.total_matches = 1 then candidates := candidates || 'first_match'::text; end if;
    if won and st.wins = 1 then candidates := candidates || 'first_win'::text; end if;
    if (p ->> 'best_run')::int >= 5 then candidates := candidates || 'five_in_line'::text; end if;
    if (p ->> 'max_chain')::int >= 3 then candidates := candidates || 'chain_3'::text; end if;
    if (p ->> 'score')::int >= 10000 then candidates := candidates || 'score_10k'::text; end if;
    if won and st.wins >= 10 then candidates := candidates || 'ten_wins'::text; end if;

    with ins as (
      insert into public.player_achievements (player_id, achievement_id)
      select pid, a from unnest(candidates) a
      on conflict do nothing
      returning achievement_id
    )
    select coalesce(array_agg(achievement_id), array[]::text[]) into newly from ins;
    unlocked := unlocked || jsonb_build_object(pid::text, to_jsonb(newly));
  end loop;
  return unlocked;
end;
$$;

-- ---------------------------------------------------------------- public leaderboard (daily / weekly / all-time)
create or replace function public.get_leaderboard(period text default 'all', lim int default 50)
returns table (player_id uuid, username text, avatar_url text, score bigint, wins bigint, matches bigint, rating int)
language sql
stable
security definer set search_path = public
as $$
  select r.player_id, pr.username, pr.avatar_url,
         sum(r.score)::bigint as score,
         count(*) filter (where r.won)::bigint as wins,
         count(*)::bigint as matches,
         coalesce(st.rating, 1000) as rating
  from public.match_results r
  join public.profiles pr on pr.id = r.player_id
  left join public.player_statistics st on st.player_id = r.player_id
  where r.created_at >= case period
      when 'daily' then now() - interval '1 day'
      when 'weekly' then now() - interval '7 days'
      else '-infinity'::timestamptz end
  group by r.player_id, pr.username, pr.avatar_url, st.rating
  order by score desc
  limit least(greatest(lim, 1), 100);
$$;

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.player_statistics enable row level security;
alter table public.game_sessions enable row level security;
alter table public.match_results enable row level security;
alter table public.game_invitations enable row level security;
alter table public.achievements enable row level security;
alter table public.player_achievements enable row level security;

create policy "profiles are public" on public.profiles for select using (true);
create policy "players update their own profile" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

create policy "statistics are public" on public.player_statistics for select using (true);

create policy "players see their own sessions" on public.game_sessions for select
  using (auth.uid() in (player_one_id, player_two_id));

create policy "players see their own results" on public.match_results for select
  using (auth.uid() = player_id);

-- game_invitations: no client policies at all (server/service role only)

create policy "achievements are public" on public.achievements for select using (true);
create policy "unlocked achievements are public" on public.player_achievements for select using (true);

-- clients may only change username/avatar, never ids or timestamps
revoke update on public.profiles from anon, authenticated;
grant update (username, avatar_url) on public.profiles to authenticated;

-- RPC permissions: the leaderboard is public, recording matches is server-only
revoke all on function public.record_match(jsonb) from public, anon, authenticated;
grant execute on function public.record_match(jsonb) to service_role;
revoke all on function public.get_leaderboard(text, int) from public;
grant execute on function public.get_leaderboard(text, int) to anon, authenticated, service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- avatar storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "avatars are public" on storage.objects for select using (bucket_id = 'avatars');
create policy "players upload into their own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "players replace their own avatar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "players delete their own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
