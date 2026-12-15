insert into auth.users (id, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111', '{"username":"Alice"}'),
 ('22222222-2222-2222-2222-222222222222', '{"username":"Alice"}'),
 ('33333333-3333-3333-3333-333333333333', '{}');
select username from public.profiles order by username;
select public.record_match('{"room_id":"r1","game_mode":"quick","status":"finished","started_at":"2026-12-15T10:00:00Z","ended_at":"2026-12-15T10:03:00Z","winner_index":0,
 "players":[{"id":"11111111-1111-1111-1111-111111111111","score":12000,"rating":1016,"matches":30,"attacks":3,"best_run":5,"max_chain":3},
            {"id":null,"score":500,"rating":984,"matches":4,"attacks":0,"best_run":3,"max_chain":1}]}');
select public.record_match('{"room_id":"r2","game_mode":"private","status":"finished","started_at":"2026-12-15T10:00:00Z","ended_at":"2026-12-15T10:03:00Z","winner_index":1,
 "players":[{"id":"11111111-1111-1111-1111-111111111111","score":100,"rating":1000,"matches":1,"attacks":0,"best_run":3,"max_chain":1},
            {"id":"22222222-2222-2222-2222-222222222222","score":900,"rating":1016,"matches":6,"attacks":0,"best_run":4,"max_chain":1}]}');
select * from public.player_statistics order by player_id;
select username, score, wins, matches, rating from public.get_leaderboard('weekly', 10);
select player_id, opponent_name, won from public.match_results order by id;
-- RLS checks as an authenticated client
set role authenticated; set request.jwt.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as my_results from public.match_results;
update public.profiles set username = 'Bobby' where id = '22222222-2222-2222-2222-222222222222';
update public.profiles set username = 'Hacked' where id = '11111111-1111-1111-1111-111111111111';
select username from public.profiles order by username;
select count(*) as invites_visible from public.game_invitations;
