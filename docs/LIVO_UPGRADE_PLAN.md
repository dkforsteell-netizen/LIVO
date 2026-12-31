# LIVO UI Upgrade Roadmap

**Target:** `feature/livo-mobile-first-app` only  
**Supabase project:** `nhtwdmmegnfagsfsylng`  
**Operating constraints:** free-tier services only; no paid subscriptions; never modify `main` or FACEUP without separate approval.  
**Visual identity:** `#02050c` charcoal black, `#0066ff` electric blue, `#00d8ff` neon cyan, silver/chrome. No purple or gold.

## Phase 1 — TikTok-style foundation (implemented; QA pending)

- Full-height vertical video feed with CSS scroll snapping and intersection-based autoplay/pause.
- Persistent feed mute state, per-video progress indicator, sound orbit, touch/desktop double-tap like.
- Creator avatar, quick follow, like, comments sheet, save, share, and quick gift entry.
- Quick gifts call the existing `public.livo_send_gift` RPC through the existing idempotency-key flow. Video gifts are offered only when that creator has an active live stream; the existing RPC requires a stream.
- Prominent centered create button and empty-feed “Publish your first video” action.
- Browser upload through the existing 50 MB Supabase Storage bucket, with caption, selected template metadata, and original-audio metadata.
- Arabic/Unicode hashtag extraction, insertion, autocomplete suggestions, and hashtag pages.
- Starter template catalog and original-audio catalog.
- “My profile” grid tabs for posts, likes, and saved videos, plus post/follower/following counts and diamond balance.
- Additive database tables: `hashtags`, `video_hashtags`, `sounds`, `templates`; optional `videos.template_id` and `videos.sound_id` references.
- RLS enabled on all four new tables. Signed-in users can read catalogs; hashtag creation is validated; users can attach/detach hashtags only on videos they own.

**Phase 1 validation:** SQL schema, RLS policy counts, and client grants were checked. Saved `app.js` passes a JavaScript syntax parse. Full browser testing with real accounts and mobile-device QA are still required before production deployment.

**Phase 1 boundaries:** starter templates currently store the selected preset on the video; they do not yet render transitions, overlays, or edits into the media. The starter sound entry represents the video's original embedded audio; no third-party music is bundled.

## Phase 2 — LIVO Creator Studio (browser implementation added; device QA pending)

- Implemented trim start/end for the first selected video, playback speed (0.5x, 1x, 1.5x, 2x), and sequential multi-video merge/photo slideshow.
- Implemented Canvas + MediaRecorder rendering, live source preview and rendered-output preview where supported.
- Implemented Neon Cyan, Chrome, Midnight Blue, Warm, and B&W filters plus text and emoji sticker overlays.
- Added export progress and a hard 50 MB output guard before Storage upload.
- Uses browser-supported MP4 or WebM codecs; source audio is routed through Web Audio where supported. Browser/device codec and audio behavior still require real-device QA.
- Exported output remains subject to the existing 50 MB Supabase Storage limit; oversized output is rejected locally.

## Phase 3 — Audio library

- Add only original, public-domain, or explicitly royalty-free tracks/effects with documented reuse rights.
- Audio mixer for original-video and added-audio levels.
- “Use this sound” and a page listing videos using that sound.
- Upload later-added sound assets to Supabase Storage with metadata and RLS.
- Do not bundle commercial copyrighted songs without a valid license.

## Phase 4 — Discovery and trends

- Trending hashtags based on server-maintained usage counters and time windows.
- Search for users, hashtags, sounds, and videos.
- Hashtag and sound detail pages with pagination and abuse/rate controls.
- Search ranking should remain lightweight and compatible with the free tier.

## Phase 5 — Hardening and release

- Test with at least two real accounts, including follow/block, comments, saves, hashtag ownership, active-live badges, and idempotent gifts.
- Test Android mobile browser behavior, autoplay restrictions, memory use, upload failure recovery, and 50 MB boundaries.
- Review RLS, indexes, and Supabase advisors.
- Deploy only the approved feature branch preview. Do not merge to `main` or change FACEUP without a new explicit approval.

## Free-tier and licensing policy

- Prefer browser-native APIs and existing Supabase/Cloudflare free allowances.
- No paid transcoding, commercial music catalogs, or paid editor SDKs.
- Canvas/MediaRecorder support and output codecs vary by browser; unsupported devices must receive a clear fallback instead of a non-working control.
