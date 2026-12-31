-- LIVO social interaction tables and RLS. Idempotent migration.
create table if not exists public.blocks(
 blocker_id uuid not null references auth.users(id) on delete cascade,
 blocked_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 constraint blocks_pk primary key(blocker_id,blocked_id),
 constraint blocks_no_self check(blocker_id<>blocked_id)
);
create index if not exists blocks_blocked_id_idx on public.blocks(blocked_id);
create table if not exists public.live_stream_messages(
 id uuid primary key default gen_random_uuid(),
 stream_id uuid not null references public.live_streams(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index if not exists live_stream_messages_stream_created_idx on public.live_stream_messages(stream_id,created_at desc);
create table if not exists public.video_comments(
 id uuid primary key default gen_random_uuid(),
 video_id uuid not null references public.videos(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index if not exists video_comments_video_created_idx on public.video_comments(video_id,created_at desc);
create table if not exists public.video_saves(
 user_id uuid not null references auth.users(id) on delete cascade,
 video_id uuid not null references public.videos(id) on delete cascade,
 created_at timestamptz not null default now(),
 constraint video_saves_pk primary key(user_id,video_id)
);
create index if not exists video_saves_video_id_idx on public.video_saves(video_id);

alter table public.blocks enable row level security;
alter table public.live_stream_messages enable row level security;
alter table public.video_comments enable row level security;
alter table public.video_saves enable row level security;
alter table public.messages enable row level security;
alter table public.video_likes enable row level security;
alter table public.follows enable row level security;

drop policy if exists blocks_select_participating on public.blocks;
create policy blocks_select_participating on public.blocks for select to authenticated
using((select auth.uid())=blocker_id or (select auth.uid())=blocked_id);
drop policy if exists blocks_insert_self on public.blocks;
create policy blocks_insert_self on public.blocks for insert to authenticated
with check((select auth.uid())=blocker_id and blocker_id<>blocked_id);
drop policy if exists blocks_delete_self on public.blocks;
create policy blocks_delete_self on public.blocks for delete to authenticated
using((select auth.uid())=blocker_id);

drop policy if exists "Users can send messages" on public.messages;
drop policy if exists messages_send_unblocked on public.messages;
create policy messages_send_unblocked on public.messages for insert to authenticated
with check((select auth.uid())=sender_id and sender_id<>recipient_id and not exists(
 select 1 from public.blocks b where (b.blocker_id=sender_id and b.blocked_id=recipient_id)
 or (b.blocker_id=recipient_id and b.blocked_id=sender_id)));
drop policy if exists "Users can view their own messages" on public.messages;
drop policy if exists messages_read_unblocked on public.messages;
create policy messages_read_unblocked on public.messages for select to authenticated
using(((select auth.uid())=sender_id or (select auth.uid())=recipient_id) and not exists(
 select 1 from public.blocks b where (b.blocker_id=sender_id and b.blocked_id=recipient_id)
 or (b.blocker_id=recipient_id and b.blocked_id=sender_id)));
drop policy if exists "Recipients can update received messages" on public.messages;
drop policy if exists messages_update_unblocked on public.messages;
create policy messages_update_unblocked on public.messages for update to authenticated
using((select auth.uid())=recipient_id and not exists(
 select 1 from public.blocks b where (b.blocker_id=sender_id and b.blocked_id=recipient_id)
 or (b.blocker_id=recipient_id and b.blocked_id=sender_id)))
with check((select auth.uid())=recipient_id);

drop policy if exists live_stream_messages_read on public.live_stream_messages;
create policy live_stream_messages_read on public.live_stream_messages for select to authenticated
using(exists(select 1 from public.live_streams s where s.id=stream_id and s.is_live
 and not exists(select 1 from public.blocks b where
 (b.blocker_id=(select auth.uid()) and b.blocked_id=s.host_id)
 or (b.blocker_id=s.host_id and b.blocked_id=(select auth.uid())))));
drop policy if exists live_stream_messages_insert on public.live_stream_messages;
create policy live_stream_messages_insert on public.live_stream_messages for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.live_streams s
 where s.id=stream_id and s.is_live and (s.host_id=(select auth.uid()) or exists(
 select 1 from public.live_stream_viewers v where v.stream_id=s.id and v.user_id=(select auth.uid())))
 and not exists(select 1 from public.blocks b where
 (b.blocker_id=(select auth.uid()) and b.blocked_id=s.host_id)
 or (b.blocker_id=s.host_id and b.blocked_id=(select auth.uid())))));
drop policy if exists live_stream_messages_delete_own on public.live_stream_messages;
create policy live_stream_messages_delete_own on public.live_stream_messages for delete to authenticated
using(user_id=(select auth.uid()));

drop policy if exists video_comments_read_unblocked on public.video_comments;
create policy video_comments_read_unblocked on public.video_comments for select to authenticated
using(exists(select 1 from public.videos v where v.id=video_id and not exists(
 select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id)
 or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))));
drop policy if exists video_comments_insert_unblocked on public.video_comments;
create policy video_comments_insert_unblocked on public.video_comments for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_id
 and not exists(select 1 from public.blocks b where (b.blocker_id=user_id and b.blocked_id=v.user_id)
 or (b.blocker_id=v.user_id and b.blocked_id=user_id))));
drop policy if exists video_comments_delete_own on public.video_comments;
create policy video_comments_delete_own on public.video_comments for delete to authenticated
using(user_id=(select auth.uid()));

drop policy if exists "Anyone authenticated can view video likes" on public.video_likes;
drop policy if exists video_likes_read_unblocked on public.video_likes;
create policy video_likes_read_unblocked on public.video_likes for select to authenticated
using(exists(select 1 from public.videos v where v.id=video_id and not exists(
 select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id)
 or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))));
drop policy if exists "Users can like videos" on public.video_likes;
drop policy if exists video_likes_insert_unblocked on public.video_likes;
create policy video_likes_insert_unblocked on public.video_likes for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_id
 and not exists(select 1 from public.blocks b where (b.blocker_id=user_id and b.blocked_id=v.user_id)
 or (b.blocker_id=v.user_id and b.blocked_id=user_id))));
drop policy if exists "Users can remove own likes" on public.video_likes;
drop policy if exists video_likes_delete_own on public.video_likes;
create policy video_likes_delete_own on public.video_likes for delete to authenticated
using(user_id=(select auth.uid()));

drop policy if exists "Users can follow" on public.follows;
drop policy if exists follows_insert_unblocked on public.follows;
create policy follows_insert_unblocked on public.follows for insert to authenticated
with check(follower_id=(select auth.uid()) and follower_id<>following_id and not exists(
 select 1 from public.blocks b where (b.blocker_id=follower_id and b.blocked_id=following_id)
 or (b.blocker_id=following_id and b.blocked_id=follower_id)));
drop policy if exists "Users can unfollow" on public.follows;
drop policy if exists follows_delete_own on public.follows;
create policy follows_delete_own on public.follows for delete to authenticated
using(follower_id=(select auth.uid()));

drop policy if exists video_saves_select_own on public.video_saves;
create policy video_saves_select_own on public.video_saves for select to authenticated
using(user_id=(select auth.uid()));
drop policy if exists video_saves_insert_unblocked on public.video_saves;
create policy video_saves_insert_unblocked on public.video_saves for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_id
 and not exists(select 1 from public.blocks b where (b.blocker_id=user_id and b.blocked_id=v.user_id)
 or (b.blocker_id=v.user_id and b.blocked_id=user_id))));
drop policy if exists video_saves_delete_own on public.video_saves;
create policy video_saves_delete_own on public.video_saves for delete to authenticated
using(user_id=(select auth.uid()));

grant select,insert,delete on public.blocks to authenticated;
grant select,insert,delete on public.live_stream_messages to authenticated;
grant select,insert,delete on public.video_comments to authenticated;
grant select,insert,delete on public.video_saves to authenticated;

revoke all on function public.livo_heartbeat_stream(uuid) from public,anon;
grant execute on function public.livo_heartbeat_stream(uuid) to authenticated;
revoke all on function public.livo_join_stream(uuid) from public,anon;
grant execute on function public.livo_join_stream(uuid) to authenticated;
revoke all on function public.livo_leave_stream(uuid) from public,anon;
grant execute on function public.livo_leave_stream(uuid) to authenticated;
revoke all on function public.livo_record_video_view(uuid) from public,anon;
grant execute on function public.livo_record_video_view(uuid) to authenticated;
revoke all on function public.livo_send_gift(uuid,uuid,integer,text) from public,anon;
grant execute on function public.livo_send_gift(uuid,uuid,integer,text) to authenticated;

alter function public.livo_heartbeat_stream(uuid) set search_path='';
alter function public.livo_join_stream(uuid) set search_path='';
alter function public.livo_leave_stream(uuid) set search_path='';
alter function public.livo_record_video_view(uuid) set search_path='';
alter function public.livo_send_gift(uuid,uuid,integer,text) set search_path='';

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='live_stream_messages') then
  alter publication supabase_realtime add table public.live_stream_messages;
 end if;
end $$;
