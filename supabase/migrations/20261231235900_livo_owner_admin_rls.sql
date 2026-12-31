-- LIVO owner authorization: elevated access is derived only from public.livo_owner.
create or replace function public.livo_is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.livo_owner o
    where o.user_id = (select auth.uid())
  );
$$;
revoke all on function public.livo_is_owner() from public, anon;
grant execute on function public.livo_is_owner() to authenticated;

drop policy if exists livo_owner_select_self on public.livo_owner;
create policy livo_owner_select_self on public.livo_owner
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists livo_admin_manage_profiles on public.profiles;
create policy livo_admin_manage_profiles on public.profiles
for all to authenticated using (public.livo_is_owner())
with check (public.livo_is_owner());

drop policy if exists livo_admin_manage_videos on public.videos;
create policy livo_admin_manage_videos on public.videos
for all to authenticated using (public.livo_is_owner())
with check (public.livo_is_owner());

drop policy if exists livo_admin_manage_video_comments on public.video_comments;
create policy livo_admin_manage_video_comments on public.video_comments
for all to authenticated using (public.livo_is_owner())
with check (public.livo_is_owner());

drop policy if exists livo_admin_manage_live_streams on public.live_streams;
create policy livo_admin_manage_live_streams on public.live_streams
for all to authenticated using (public.livo_is_owner())
with check (public.livo_is_owner());
