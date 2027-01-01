# IPL Auction Arena

Real-time multiplayer IPL auction simulator. Node.js server (authoritative auction engine + WebSockets) and a no-build browser client.

```
npm install
npm start          # http://localhost:3000
npm test           # end-to-end test: 3 human clients + 7 AI teams, full auction
```

Host creates a room, shares `/room/<CODE>` (WhatsApp / Telegram / any app), friends open it, pick a franchise, press Ready. Unclaimed franchises are run by AI owners with seven bidding personalities. To play on the internet, deploy to any Node host (or tunnel with `cloudflared`/`ngrok`) and open the public URL.

## What is verified (see `test/integration.js`)
Room creation, password check, link join, franchise claim/assign, host-only controls, simultaneous equal bids (exactly one wins), reconnection mid-auction, pause/resume, full auction with AI, purse/squad/overseas invariants, no duplicate sales, results + awards, bid history, restore from disk after a server restart.

## Data and rules status
* **Player list: official.** `data/players/ipl2026-official.json` is parsed from the BCCI "TATA IPL 2026 Auction List 8.12.25" PDF (350 players: name, country, state association, DOB/age, specialism, batting/bowling style, capped status, IPL 2025 team and matches, reserve price). Totals match press reports (112 capped, 110 overseas, 227 players at ₹30 L ...). Re-run with `node scripts/import-bcci-pdf.js <pdf>` (needs `pdf-parse@1.1.1`). No photos or career stats (not in the PDF).
* **Not official:** the 1-5 `tier` (a heuristic from reserve price) used for AI valuation, squad rating and awards.
* **Rules: partly verified.** See `verification.notes` in `data/seasons/ipl2026-official.json`. Important: the real 2026 mini-auction used each franchise's leftover purse and retained squad; this game starts all teams from zero with the same purse. Bid steps match 2024-25 press reports, not a 2026 circular. RTM/retention are off; Google login and Supabase/Postgres are not implemented (guest tokens, JSON-file persistence).
* `data/players/demo-players.json` is the old unverified demo list, no longer used by any season.

## Adding a season or real player list (no rebuild)
* Drop `data/seasons/<id>.json` (rules) and `data/players/<file>.json`; they show up in "Create room" immediately.
* Or, as host, use **Import players** in the lobby with JSON/CSV: `name, role (BAT/BOWL/AR/WK), country, basePriceCr|basePriceLakh` plus optional `capped, overseas, tier, age, batting, bowling, photo (https), stats, iplTeams`.

## Architecture
`lib/engine.js` auction rules/state machine (money in lakh) · `lib/ai.js` AI valuation · `server.js` HTTP, WebSocket, persistence, per-connection rate limit · `public/` client (SVG owners, WebAudio sound).
Legal-bid checks (purse, squad max, overseas max, minimum-squad reserve at base ₹30 L per open slot, stale/equal bids) all run on the server; the client only mirrors them for button state.

## How AI prices players
`lib/ai.js` → `marketScore` (0-1) from fields in the official list only: reserve price (reputation), IPL 2025 matches (recent usage), role scarcity (WK/pace all-rounders/pace bowlers), age. **The BCCI list has no T20 form/stats**, so this is a proxy; if an imported file supplies `rating` (0-100) per player (e.g. from a stats feed) that replaces it. Each lot also draws random "buzz" (hype) and about 1 in 5 lots is cold. Franchises then add their own view, role need and personality. `node scripts/price-sim.js` prints the resulting price distribution (≈66% sold in round 1; most 30 L players at/near base; ~1-2 players per auction above ₹15 Cr). The accelerated round re-offers unsold players and teams short of a minimum squad take them near base. These shapes were tuned against the published 2026 totals (77 sold of 350, ₹215 Cr) and general knowledge of past auctions, not against a dataset of ten years of sale prices.

## Pool, Dream Five and the friends leaderboard
* `data/players/ipl-allstars.json` (build with `node scripts/build-pool.js`) = 350 BCCI-list players (verified fields) + 112 well-known IPL players who are not on that list (added from general knowledge, flagged **Unverified data** on their card; their `rating` is an unofficial game rating). It is **not** a complete register of every IPL player - no verified full-squad source was reachable.
* **Dream Five** (default preset, `data/seasons/dream5.json`): same ₹125 Cr purse, 5 players per team (max 3 overseas), pool = 80 highest-rated players. Settings are editable in the lobby ("best players only" checkbox).
* **Friends leaderboard** (live tab + final screen with a champion banner): rating = 72% squad strength + 28% balance (batters, keeper, all-rounder, pace & spin). Game rating, not official; ties go to the larger remaining purse.
* `node test/dream5.js` plays a whole Dream Five auction headlessly.

## Deploying (needs a host that keeps a Node process + WebSockets running - not Vercel/serverless)
1. Push this folder to a GitHub repo.
2. Render: New → Blueprint (reads `render.yaml`) or New → Web Service with build `npm install`, start `node server.js`.
3. Optional: attach a persistent disk and set `IPL_DATA_DIR` to its mount path so rooms survive restarts.
Share `https://<your-app>.onrender.com/room/<CODE>` links. Railway / Fly.io work the same way.

### Netlify (client only) + Render (server)
Netlify cannot run the WebSocket game server. Deploy the server on Render first, then put its URL in `public/config.js` (`window.IPL_SERVER = "https://<app>.onrender.com"`) and deploy the repo on Netlify (publish dir `public`, from `netlify.toml`).

## The season (auto-played tournament)
After the auction the host presses **Play the IPL season**: `lib/tournament.js` simulates a 10-team IPL-style season ball by ball - 70 league matches (14 each), Qualifier 1, Eliminator, Qualifier 2 and the Final - from the squads bought at the auction. Squads shorter than 11 are padded with a free "support cast" of unsold players (marked *support*). Skills come from the game's market-score proxy, **not real career stats**, so results are fiction. Outputs: scorecards, player of the match, points table with NRR, Orange/Purple Cap races, MVP, Emerging Player, Super Striker, sixes/fours, best bowling/economy, catches, Fair Play, records, Team of the Tournament, a live "auto-play" reveal and a ball-by-ball replay (regenerated deterministically from the stored seed). `node test/tournament.js` checks it end to end.
Also new: **Up next** tab (upcoming lots with ★ for what your squad needs), **Balance suggestions** in My Team, and a full sold/unsold **player list** on the results page.

## Chat & reactions
💬 button (bottom-left in any room): text chat with @mentions, quick phrases, emoji picker, aim a message at a franchise, six sound effects (cheer, clap, laugh, boo, airhorn, drumroll), one-tap floating emoji reactions, auto lines for sales/unsold/joins, and host **mute**. Tap any owner in the auction hall to send an emoji that pops above their head and makes their avatar react. Emoji and sound reactions are whitelisted and rate-limited server-side; chat history (last 150 lines) is stored with the room. `node test/chat.js` covers it.

## Friends-only auction & season
Only the franchises friends picked take part: unclaimed teams are not seated in the hall, do not bid and are not in the season. If fewer than 2 friends play, AI franchises join so there is someone to bid against (host can force Always/Never in the lobby). The season (`lib/tournament.js`) is played between those friends' franchises only: 2 friends = first to 4 wins, 3 = league + final, 4+ = league + IPL playoffs. Each XI is completed with that franchise's own **IPL 2025 players** (`iplTeams`; BCCI list for released players, general knowledge for retained stars - unverified), then batting order follows each player's usual slot (`lib/battingOrder.js`, e.g. Dhoni #7, Narine opener). The player pool is current IPL players only (BCCI 2026 list + retained stars with an IPL 2025 team); "Top 40" mode is a subjective top 40 of current stars. `node test/friends.js` covers it.

## More features
* **Player photos:** fetched in the browser from Wikipedia (free-licensed images), accepted only when the page describes a cricketer; cached in localStorage; initials when none exists.
* **Auction extras:** steal/overpay badge + fair-value estimate (`public/market.js`), faster clock in the final 20% of lots, 🎭 bluff button (3 per auction), mystery lots (player hidden until the hammer), 🔒 retentions and 🃏 Right-to-Match cards (host enables in the lobby; RTM uses each player's IPL 2025 franchise).
* **Trade desk:** after the auction friends swap players (and cash); each offer shows the squad-rating impact; only the other friend can accept.
* **Season depth:** game plan (pick your XI from squad + 2025 players, captain, attack/balanced/defend), player form swings, injuries with bench cover, rain-shortened matches, predictions league, **live season** (host starts matches; everyone watches the same ball-by-ball), progression into the next season, trophy room and shareable result/squad cards, optional commentary voice.
* Tests: `npm test` runs every end-to-end file (`scripts/test-all.js`).
