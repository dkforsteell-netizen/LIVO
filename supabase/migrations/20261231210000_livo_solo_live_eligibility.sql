-- LIVO solo live eligibility: confirmed email + one published video + 50 followers.
-- Admin bypass is restricted to the existing public.livo_owner table.
create or replace function public.livo_live_eligibility()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_confirmed boolean := false;
  v_videos integer := 0;
  v_followers integer := 0;
  v_required_followers integer := 50; -- Change this single value to adjust the follower threshold.
  v_is_admin boolean := false;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select exists (select 1 from auth.users u where u.id=v_uid and u.email_confirmed_at is not null) into v_confirmed;
  select exists (select 1 from public.livo_owner o where o.user_id=v_uid) into v_is_admin;
  select count(*)::integer into v_videos from public.videos v where v.user_id=v_uid;
  select count(*)::integer into v_followers from public.follows f where f.following_id=v_uid;
  return jsonb_build_object(
    'eligible',(v_is_admin or (v_confirmed and v_videos>=1 and v_followers>=v_required_followers)),
    'is_admin',v_is_admin,'email_confirmed',v_confirmed,
    'video_count',v_videos,'follower_count',v_followers,
    'required_followers',v_required_followers,
    'followers_remaining',greatest(v_required_followers-v_followers,0),
    'videos_remaining',greatest(1-v_videos,0)
  );
end;
$$;
create or replace function public.livo_can_start_live()
returns boolean language sql stable security definer set search_path=''
as $$ select coalesce((public.livo_live_eligibility()->>'eligible')::boolean,false); $$;
revoke all on function public.livo_live_eligibility() from public,anon;
revoke all on function public.livo_can_start_live() from public,anon;
grant execute on function public.livo_live_eligibility() to authenticated;
grant execute on function public.livo_can_start_live() to authenticated;
drop policy if exists "Hosts can create streams" on public.live_streams;
create policy "Eligible creators and LIVO admins can start solo live"
on public.live_streams for insert to authenticated
with check (host_id=(select auth.uid()) and public.livo_can_start_live());
