-- LIVO free sound storage, sound ownership and event notifications.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('sounds','sounds',true,10485760,array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/webm']) on conflict(id) do update set public=true,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
alter table public.sounds add column if not exists owner_id uuid references auth.users(id) on delete set null;
alter table public.sounds enable row level security;
drop policy if exists sounds_read_active_signed_in on public.sounds;
drop policy if exists sounds_public_read_active on public.sounds;
drop policy if exists sounds_owner_insert on public.sounds;
drop policy if exists sounds_owner_update on public.sounds;
drop policy if exists sounds_owner_delete on public.sounds;
create policy sounds_public_read_active on public.sounds for select to anon,authenticated using (is_active=true);
create policy sounds_owner_insert on public.sounds for insert to authenticated with check(owner_id=(select auth.uid()) and source_type='user');
create policy sounds_owner_update on public.sounds for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()) and source_type='user');
create policy sounds_owner_delete on public.sounds for delete to authenticated using(owner_id=(select auth.uid()));
drop policy if exists sounds_storage_public_read on storage.objects;
drop policy if exists sounds_storage_owner_insert on storage.objects;
drop policy if exists sounds_storage_owner_update on storage.objects;
drop policy if exists sounds_storage_owner_delete on storage.objects;
create policy sounds_storage_public_read on storage.objects for select to anon,authenticated using(bucket_id='sounds');
create policy sounds_storage_owner_insert on storage.objects for insert to authenticated with check(bucket_id='sounds' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy sounds_storage_owner_update on storage.objects for update to authenticated using(bucket_id='sounds' and (storage.foldername(name))[1]=(select auth.uid())::text) with check(bucket_id='sounds' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy sounds_storage_owner_delete on storage.objects for delete to authenticated using(bucket_id='sounds' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users can view own notifications" on public.notifications;
drop policy if exists "Users can update own notifications" on public.notifications;
create policy notifications_view_unblocked on public.notifications for select to authenticated using(user_id=(select auth.uid()) and (actor_id is null or not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=notifications.actor_id) or (b.blocker_id=notifications.actor_id and b.blocked_id=(select auth.uid())))));
create policy notifications_update_unblocked on public.notifications for update to authenticated using(user_id=(select auth.uid()) and (actor_id is null or not exists(select 1 from public.blocks b where (b.blocker_id=(select auth.uid()) and b.blocked_id=notifications.actor_id) or (b.blocker_id=notifications.actor_id and b.blocked_id=(select auth.uid()))))) with check(user_id=(select auth.uid()));
create or replace function public.livo_emit_notification() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare recipient uuid; actor uuid; kind text; title_text text; body_text text;
begin
 if tg_table_name='video_likes' then select user_id into recipient from public.videos where id=new.video_id; actor:=new.user_id; kind:='like'; title_text:='إعجاب جديد'; body_text:='أعجب شخص بفيديوك';
 elsif tg_table_name='video_comments' then select user_id into recipient from public.videos where id=new.video_id; actor:=new.user_id; kind:='comment'; title_text:='تعليق جديد'; body_text:=left(coalesce(new.body,''),160);
 elsif tg_table_name='follows' then recipient:=new.following_id; actor:=new.follower_id; kind:='follow'; title_text:='متابع جديد'; body_text:='بدأ شخص بمتابعتك';
 elsif tg_table_name='gift_transactions' then recipient:=new.recipient_id; actor:=new.sender_id; kind:='gift'; title_text:='هدية مستلمة'; body_text:='وصلتك هدية جديدة'; else return new; end if;
 if recipient is not null and actor is not null and recipient<>actor and not exists(select 1 from public.blocks b where (b.blocker_id=recipient and b.blocked_id=actor) or (b.blocker_id=actor and b.blocked_id=recipient)) then insert into public.notifications(user_id,actor_id,type,title,body,is_read) values(recipient,actor,kind,title_text,body_text,false); end if; return new;
end $$;
revoke all on function public.livo_emit_notification() from public,anon,authenticated;
drop trigger if exists livo_notify_like on public.video_likes; create trigger livo_notify_like after insert on public.video_likes for each row execute function public.livo_emit_notification();
drop trigger if exists livo_notify_comment on public.video_comments; create trigger livo_notify_comment after insert on public.video_comments for each row execute function public.livo_emit_notification();
drop trigger if exists livo_notify_follow on public.follows; create trigger livo_notify_follow after insert on public.follows for each row execute function public.livo_emit_notification();
drop trigger if exists livo_notify_gift on public.gift_transactions; create trigger livo_notify_gift after insert on public.gift_transactions for each row execute function public.livo_emit_notification();
