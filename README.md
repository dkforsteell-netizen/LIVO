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

## Known schema gaps (not fabricated in the UI)
- No `blocks` / block relationship table or block/unblock RPC: the chat control explains that block/unblock is not available yet.
- No live-chat message table / stream chat RPC: the live room shows a clear unavailable notice; normal direct messages work.
- No comments table or comments RPC: comments are not exposed as a fake feature.
- Saved videos currently use device-local `localStorage`; there is no server-side bookmarks/saved-videos table.
- No following-feed query is wired in the current UI; the follows table exists but feed filtering is pending.
- Video playback is supported from `videos.video_url`; publishing/upload and media storage workflow are not included in the current database schema inspected.

## Security
The UI checks the Supabase session before showing private screens. This is not a substitute for database RLS. Current public tables have RLS enabled. The browser only uses the publishable key. Wallet reads and transaction history are scoped to the authenticated user's own ID by RLS. Gift sends are delegated to the existing secured database RPC.
