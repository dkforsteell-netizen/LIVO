-- Filter likes and follow graph edges involving a mutually blocked account.
drop policy if exists video_likes_read_unblocked on public.video_likes;
create policy video_likes_read_unblocked on public.video_likes
for select to authenticated
using (
 exists (
  select 1 from public.videos v
  where v.id=video_id
   and not exists (
    select 1 from public.blocks b
    where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id)
       or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid()))
       or (b.blocker_id=(select auth.uid()) and b.blocked_id=video_likes.user_id)
       or (b.blocker_id=video_likes.user_id and b.blocked_id=(select auth.uid()))
   )
 )
);
drop policy if exists "Users can view follows" on public.follows;
create policy follows_view_unblocked on public.follows
for select to authenticated
using (
 not exists (
  select 1 from public.blocks b
  where (b.blocker_id=(select auth.uid()) and b.blocked_id=follows.follower_id)
     or (b.blocker_id=follows.follower_id and b.blocked_id=(select auth.uid()))
     or (b.blocker_id=(select auth.uid()) and b.blocked_id=follows.following_id)
     or (b.blocker_id=follows.following_id and b.blocked_id=(select auth.uid()))
 )
);