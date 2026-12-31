# LIVO — Mobile-first social & live experience

واجهة عربية RTL متجاوبة مبنية بـ HTML/CSS/JavaScript، ومتصلة بمشروع Supabase:
- Project ref: `nhtwdmmegnfagsfsylng`
- Frontend uses the public publishable key only. Never add `service_role` or secret keys to browser code.
- Theme: charcoal `#02050c`, electric blue `#0066ff`, neon cyan `#00d8ff`, silver/chrome. No purple or gold.

## Run
Open `index.html` through any static HTTPS host. The Supabase JS UMD client is pinned to 2.57.0 via jsDelivr. No paid service or build step is required.

## Implemented screens
- Auth: sign up, sign in, password reset, session-protected app shell, logout.
- Home: vertical short-video feed, likes through `video_likes`, share, device-local saved list.
- Live: active room directory and join/leave through `livo_join_stream` / `livo_leave_stream`.
- Wallet: live balance from `wallets`, active catalog from `gifts`, history from `wallet_transactions`.
- Gift sending: calls only `public.livo_send_gift` with all four args. A UUID idempotency key is kept for retries of the same request. Price and 30/70 distribution are handled only by the database function.
- Messages: conversation list and direct messages using `messages`, plus realtime incoming message refresh.
- Profile: profile data and wallet transaction history.

## Current schema-backed interactions
- Mutual blocks are stored in `blocks`; RLS blocks direct-message reads/writes and filters likes, follows, comments, live chat and feed results in both directions.
- Live room chat is stored in `live_stream_messages` and published to Supabase Realtime.
- Video comments are stored in `video_comments`; authenticated users can read, authors can create/delete their own comments.
- Saved videos are stored in `video_saves` (per-user).
- The “أتابعه” feed uses the existing `follows` table.
- Video playback uses `videos.video_url`; publishing/upload and media storage workflow are not included.

## Remaining product limitations
- Live room chat is available, but live audio/video transport is not implemented by these database tables.
- There is no video upload/publishing workflow in this static frontend yet.

## Security
The UI checks the Supabase session before showing private screens. This is not a substitute for database RLS. Current public tables have RLS enabled. The browser only uses the publishable key. Wallet reads and transaction history are scoped to the authenticated user's own ID by RLS. Gift sends are delegated to the existing secured database RPC. Five required SECURITY DEFINER RPCs explicitly deny anon/PUBLIC execution and use an empty search_path while remaining executable by authenticated users.
