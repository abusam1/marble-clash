# Marble Clash

An original, browser-based competitive marble-matching arcade game inspired by the gameplay concept of classic 1990s marble puzzlers. All code, graphics (procedurally drawn glass marbles), sounds and music (synthesised with the Web Audio API) are original. No assets from any existing game are used.

> **بالعربية باختصار:** لعبة متصفح كاملة: ضد الكمبيوتر بثلاثة مستويات، وضع تدريب، لعب أونلاين حقيقي عبر خادم يتحقق من كل حركة، غرف خاصة بروابط دعوة (نسخ + واتساب) مع قبول/رفض وانتهاء صلاحية، بحث سريع عن خصم حسب المستوى، إعادة اتصال، حسابات وإحصائيات عبر Supabase، لوحة صدارة يومية/أسبوعية/دائمة، وأماكن إعلانات AdSense جاهزة. خطوات التشغيل والنشر أدناه.

---

## Publish on GitHub / النشر على GitHub

The repository includes two GitHub Actions workflows:
- `.github/workflows/ci.yml` – type-check, tests and build on every push and pull request.
- `.github/workflows/pages.yml` – publishes the game to **GitHub Pages** on every push to `main`.

1. Create an **empty** repository on github.com (no README, no .gitignore).
2. In the project folder run:
   ```bash
   git init -b main
   git add .
   git commit -m "Marble Clash"
   git remote add origin https://github.com/<your-user>/<your-repo>.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The game is then online at `https://<your-user>.github.io/<your-repo>/` (see the *Actions* tab for progress).

GitHub Pages only hosts the browser part. Without a game server the published site plays offline (vs Computer and Practice; the online buttons are disabled). To switch on online play:
4. Deploy the server (see *Deployment* → Backend) with `CLIENT_ORIGIN=https://<your-user>.github.io`.
5. On GitHub: **Settings → Secrets and variables → Actions → Variables** add `VITE_SERVER_URL` (your server's https URL) and, if you use accounts, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Then re-run the *Deploy to GitHub Pages* workflow. These values are public; never add the Supabase service-role key here.

> **بالعربية:** أنشئ مستودعاً فارغاً على GitHub، ثم نفّذ الأوامر في الخطوة 2 داخل مجلد المشروع. بعدها من **Settings → Pages** اختر **GitHub Actions** كمصدر، فتصبح اللعبة متاحة على `https://<اسمك>.github.io/<اسم-المستودع>/` بعد دقيقة أو اثنتين. اللعب الأونلاين يحتاج نشر الخادم على Render ثم إضافة رابطه في متغير `VITE_SERVER_URL` (الخطوتان 4 و5).

## Features

| Area | What works |
|---|---|
| Modes | Play vs Computer (Easy / Medium / Hard), Practice, Online Quick Match, Private rooms with invitation links, local 2-player **test mode** (Settings) |
| Mechanics | 7×9 configurable grid, pitch line in the middle row, columns that slide freely through empty cells (even a single marble can be moved onto the line), pitch-line shift with wrap-around, marbles drawn towards the pitch line after matches, periodic spawns that alternate between dropping in from the top and pushing up from the bottom, 3/4/5+ matches, cascades (chains), blocked-move prevention |
| Specials | Stone, Bomb, Rainbow, Frozen, Bonus – each an independent module in `src/game/entities/marbles/` |
| Attacks | 5+ in a line → marble attack; 4 in a line → freeze; chains → stones. Attack queue with a 2 s warning; your own attacks cancel incoming ones first |
| Win/lose | Column overflow, fully blocked board, forfeit, disconnect after the grace period. 3-2-1-GO countdown. Results screen with winner/loser, scores, matches, attacks, duration, rating change, rematch |
| AI | Separate engine (`src/game/ai`). Easy = random moves plus basic match detection, slow, makes mistakes. Medium = evaluates every move, danger and attacks. Hard = 2-move look-ahead, prioritises 5-runs and chains, weighs congestion and incoming attacks |
| Online | Socket.IO, **server-authoritative**: the server simulates both boards, clients only send intents. Validation, duplicate protection (sequence numbers), rate limiting, reconnection with a pause and grace period, abandonment = win for the opponent |
| Accounts | Guests (signed guest token), email registration and sign-in via Supabase, username, preset or uploaded avatar, stats, match history, achievements, Elo rating |
| Leaderboard | Daily, weekly, all-time (server-verified online matches only) |
| Sound | Synthesised glass-marble clacks for column and line moves, a clink when matched marbles knock together, background music that can be muted on its own |
| UI | Responsive desktop (boards side by side) and mobile (large own board + mini opponent board, tap to swap), touch swipes and big buttons, 5 board themes, sound/music volume, remappable keys, reduced motion |
| Ads | Reusable `AdSlot` with 4 placements, disabled by default, never over the board or during a match, consent banner |

## Architecture

```
src/game/engine      Deterministic simulation (PlayerBoard, MatchHost, config, wire codec) — shared by browser and server
src/game/entities    Marble modules (stone, bomb, rainbow, frozen, bonus) + BoardView (Phaser rendering, object pooling)
src/game/ai          AIController — plays through the same Action API as humans
src/game/scenes      Phaser GameScene: layout, input (keyboard/mouse/touch), effects, sound triggers
src/game/systems     MatchSource interface, LocalMatch (AI/practice/test), PlayerInput
src/game/effects     Procedural glass-marble textures, board themes
src/game/audio       Web Audio synthesiser (SFX + music)
src/multiplayer      NetClient (Socket.IO), OnlineMatch (renders authoritative frames)
src/pages, components, services, hooks, styles   React UI
server/              Node + Socket.IO: rooms & invitations, matchmaking, MatchRunner (20 Hz), security, Supabase store
supabase/migrations  SQL schema, RLS policies, RPCs, storage bucket
tests/               Vitest: engine, AI, server integration (real sockets)
```

The same `MatchHost` runs on the server for online games and in the browser for local games, so the rules can never diverge. React only renders menus and the HUD; it re-renders when a displayed value changes, never per frame.

## Logo and icons

`public/assets/icons/logo.png` (1400×760, transparent), `icon-512.png` and `src/assets/logo.webp` (used on the home screen) are rendered from code by `tools/logo.ts`: open `tools/logo.html` through `npx vite` and export the two canvases.

## Requirements

- Node.js 20 or newer
- A Supabase project (optional for local development — without it the server uses an in-memory store and everyone plays as a guest)

## Installation and development

```bash
npm install
cp .env.example .env        # defaults work for local development
npm run dev                 # client on http://localhost:5173, server on http://localhost:3001
```

Open two different browsers (or one normal + one private window) to play an online match against yourself. `npm run dev:client` / `npm run dev:server` start them separately.

## Testing

```bash
npm test          # 37 tests: movement, pitch line, matching, removal, cascades, scoring, attacks,
                  # special marbles, win conditions, AI behaviour, rooms, invitations (accept/decline/expiry/abuse),
                  # synchronisation, duplicate/invalid/flood actions, reconnection, abandonment, matchmaking, leaderboard
npm run typecheck
```

**Testing the database migration locally** (optional, needs PostgreSQL 15+): create an empty database, run `supabase/test-stubs.sql` (minimal stand-ins for Supabase's `auth`/`storage` schemas and roles), then the migration, then `supabase/test-checks.sql`. It exercises the signup trigger, `record_match`, the leaderboard and the RLS policies.

**Local 2-player test mode:** Settings → *Start local 2-player test* (Player 1: arrows + , / . to select, Player 2: A/D line, W/S column, Z/C select). It is only a testing tool; online play always goes through the server.

## Controls

| Action | Keyboard (remappable) | Mouse | Touch |
|---|---|---|---|
| Slide the horizontal line | ← / → | grab the line and drag sideways | drag the line, or ◀ / ▶ |
| Move column up / down | ↑ / ↓ | drag a column vertically, or scroll | drag a column, or ▲ / ▼ |
| Select column | A / D | click a column | tap a column |
| Pause / menu | Esc or P | ⏸ | ⏸ |

## Production build

```bash
npm run build     # type-check, client → dist/, server → dist-server/index.js
npm start         # runs the server (serve dist/ from Vercel/Cloudflare)
npm run build:demo   # optional: single offline HTML file (AI + practice only) in dist-demo/
```

## Database setup (Supabase)

1. Create a project at supabase.com.
2. Apply the migration — either paste `supabase/migrations/20261215000000_initial_schema.sql` into the SQL editor and run it, or with the CLI:
   ```bash
   npx supabase link --project-ref <your-ref>
   npx supabase db push
   ```
3. Authentication → Providers: enable **Email**. Authentication → URL configuration: set the Site URL to your frontend URL.
4. Project Settings → API: copy the **URL** and **anon key** into `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (frontend), and the **service_role key** into `SUPABASE_SERVICE_ROLE_KEY` (**server only** — never into a `VITE_` variable).

What the migration creates: `profiles`, `player_statistics`, `game_sessions`, `match_results` (powers history and daily/weekly rankings), `game_invitations`, `achievements` (seeded), `player_achievements`, indexes and foreign keys, a signup trigger that creates the profile and statistics rows, `record_match()` (server-only, atomic) and `get_leaderboard()` (public). RLS: profiles and statistics are publicly readable, players may only change their own username/avatar, sessions and results are visible only to their players, invitations are server-only, avatars live in a public `avatars` bucket where each user can only write to their own folder.

## Deployment

**Backend (Render, Railway, Fly.io… anything with persistent WebSockets)**

- Build: `npm ci && npm run build:server` · Start: `npm start` · Health check: `/api/health`
- Environment: `NODE_ENV=production`, `CLIENT_ORIGIN=https://your-frontend-domain` (comma-separate several), `GUEST_TOKEN_SECRET` (long random string), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optionally `INVITE_TTL_MINUTES`, `RECONNECT_GRACE_SECONDS`.
- `render.yaml` is included for a one-click Render blueprint. Use a paid instance: free instances sleep and would cut live matches.
- The server keeps rooms in memory, so run **one instance**. *To scale horizontally later, add the Socket.IO Redis adapter and sticky sessions.*

**Frontend (Vercel or Cloudflare Pages)**

- Build: `npm run build:client` · Output: `dist`
- Environment: `VITE_SERVER_URL=https://your-server-domain`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_PUBLIC_URL` and the `ADSENSE_*` values.
- `vercel.json` (Vercel) and `public/_redirects` (Cloudflare Pages) send every route to the SPA so invitation links work.

Both hosts provide HTTPS; Socket.IO then connects over secure WebSockets (`wss://`) automatically.

## AdSense

1. Get your site approved in AdSense and create four display ad units (responsive).
2. Set in the frontend environment and redeploy:
   ```
   ADSENSE_ENABLED=true
   ADSENSE_CLIENT_ID=ca-pub-XXXXXXXXXXXXXXXX
   ADSENSE_HOME_SLOT=...      # banner below the navigation on the home page
   ADSENSE_MENU_SLOT=...      # below the game-mode buttons
   ADSENSE_RESULTS_SLOT=...   # on the results screen between matches
   ADSENSE_FOOTER_SLOT=...    # optional footer banner (leave empty to disable)
   ```
3. Add `public/ads.txt` with the line Google gives you (`google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`).

While disabled (the default) or before the visitor answers the consent banner, `AdSlot` renders nothing, so there are no empty gaps. Ads load asynchronously, are labelled "Advertisement", never appear on the game screen during a match or next to the controls, and the game never asks anyone to click them. "Necessary only" requests non-personalised ads.

**Important:** for visitors in the EEA, the UK and Switzerland, Google requires a Google-certified consent management platform (CMP) that supports TCF v2.2. The built-in banner is a basic mechanism; before enabling ads for those regions, turn on Google's own "Privacy & messaging" CMP in AdSense (or another certified CMP) and keep the banner for other regions. Also replace the template text in the Privacy page with your own reviewed policy and contact details.

## Security notes

- The server owns the game state: it validates every action (type, range, legality), rejects replays (`seq` must increase), rate-limits gameplay (12 actions/s) and other events, limits connections per IP, caps message size, and decides winners and attacks itself.
- Guest identities are HMAC-signed tokens; registered players are verified with Supabase on every connection.
- Invitation codes are 144-bit random values, single-use, expire after `INVITE_TTL_MINUTES`, and a room never accepts more than two players.
- Results of games against the computer run in the browser, so they are kept on the device only and never affect rankings.

## Known limitations

- Online moves are shown after one server round trip (no client-side prediction); on very slow connections moves feel slightly delayed.
- Single server instance (see Deployment for how to scale).
- Guest statistics are kept in server memory and reset when the server restarts; registered accounts are persistent.
