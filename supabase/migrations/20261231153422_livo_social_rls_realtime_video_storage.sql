-- LIVO interaction RLS, private-message Realtime, and video storage.
drop policy if exists video_likes_insert_unblocked on public.video_likes;
drop policy if exists video_likes_read_unblocked on public.video_likes;
create policy video_likes_insert_unblocked on public.video_likes for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_likes.video_id and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id) or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))));
create policy video_likes_read_unblocked on public.video_likes for select to authenticated
using (exists(select 1 from public.videos v where v.id=video_likes.video_id and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id) or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))) and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=video_likes.user_id) or (b.blocker_id=video_likes.user_id and b.blocked_id=(select auth.uid()))));
drop policy if exists video_comments_insert_unblocked on public.video_comments;
drop policy if exists video_comments_read_unblocked on public.video_comments;
create policy video_comments_insert_unblocked on public.video_comments for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_comments.video_id and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id) or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))));
create policy video_comments_read_unblocked on public.video_comments for select to authenticated
using (exists(select 1 from public.videos v where v.id=video_comments.video_id and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id) or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))) and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=video_comments.user_id) or (b.blocker_id=video_comments.user_id and b.blocked_id=(select auth.uid()))));
drop policy if exists video_saves_insert_unblocked on public.video_saves;
drop policy if exists video_saves_select_own on public.video_saves;
create policy video_saves_insert_unblocked on public.video_saves for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_saves.video_id and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id) or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))));
create policy video_saves_select_own on public.video_saves for select to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.videos v where v.id=video_saves.video_id and not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=v.user_id) or (b.blocker_id=v.user_id and b.blocked_id=(select auth.uid())))));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('videos','videos',true,52428800,array['video/mp4','video/webm','video/quicktime'])
on conflict(id) do update set public=true,file_size_limit=52428800,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists livo_videos_public_read on storage.objects;
create policy livo_videos_public_read on storage.objects for select to public using(bucket_id='videos');
drop policy if exists livo_videos_owner_upload on storage.objects;
create policy livo_videos_owner_upload on storage.objects for insert to authenticated with check(bucket_id='videos' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists livo_videos_owner_delete on storage.objects;
create policy livo_videos_owner_delete on storage.objects for delete to authenticated using(bucket_id='videos' and (storage.foldername(name))[1]=(select auth.uid())::text);
do $$ begin
if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then
alter publication supabase_realtime add table public.messages;
end if;
end $$;
