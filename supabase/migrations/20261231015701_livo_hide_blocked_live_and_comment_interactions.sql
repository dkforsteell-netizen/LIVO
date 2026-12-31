-- Hide live-chat and video-comment interactions between mutually blocked accounts.
drop policy if exists live_stream_messages_read on public.live_stream_messages;
create policy live_stream_messages_read on public.live_stream_messages
for select to authenticated
using (
 exists (
  select 1 from public.live_streams s
  where s.id=stream_id and s.is_live=true
   and not exists (
    select 1 from public.blocks b
    where (b.blocker_id=(select auth.uid()) and b.blocked_id=s.host_id)
       or (b.blocker_id=s.host_id and b.blocked_id=(select auth.uid()))
   )
 )
 and not exists (
  select 1 from public.blocks b
  where (b.blocker_id=(select auth.uid()) and b.blocked_id=user_id)
     or (b.blocker_id=user_id and b.blocked_id=(select auth.uid()))
 )
);
drop policy if exists video_comments_read_unblocked on public.video_comments;
create policy video_comments_read_unblocked on public.video_comments
for select to authenticated
using (
 exists (
  select 1 from public.videos v
  where v.id=video_id
   and not exists (
    select 1 from public.blocks b
    where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id)
       or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid()))
   )
 )
 and not exists (
  select 1 from public.blocks b
  where (b.blocker_id=(select auth.uid()) and b.blocked_id=user_id)
     or (b.blocker_id=user_id and b.blocked_id=(select auth.uid()))
 )
);