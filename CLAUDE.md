# Cricket Auction Helper — Working Notes & Setup Runbook

Next.js + libsql (local SQLite / Turso) + Drizzle fantasy-cricket auction app. Friends bid on
real players; each owner accrues the players' real-tournament fantasy points
(NO playing-XI to field, NO role quotas, NO max-per-team — pure points
accumulation).

- **Real DB:** `db/cricket-auction.db` (other root `*.db` files are empty stubs). The cloud copy is
  a Turso replica of it — see **Deploy & the local ⇄ cloud split** below before touching either.
- **Dev:** `npm run dev` → http://localhost:3000 · **Live:** https://cricket-auction-helper.vercel.app
- **UI:** **light** mode by default — a pre-paint inline script in `src/app/layout.tsx` re-applies a
  stored dark choice (`localStorage.theme`, toggled by `src/components/ThemeToggle.tsx`) before first
  paint. The board is mobile-first (it's run from a phone now); every mobile change reverts at `md:`,
  so the desktop layout is unchanged.
- **Data pipeline:** `data/refresh.sh` → `download_cricsheet.py` + `etl_cricsheet.py` + `seed_venues.py`
  - ⚠️ `data/wc_fps_to_csv.py` is a **STALE copy** — the live points generator now lives in the
    standalone **wwc-points-bot** repo (runs in CI, writes the Google Sheet). Delete or re-sync it;
    don't edit this copy expecting it to take effect.
- **Player identity:** `src/lib/registry/players.json` is the shared global identity (**cricinfo-id-anchored**,
  `ci:<cricinfoId>`; migrated 25 Jul 2026 — `cricsheet_id` is now derived from the crosswalk, not the anchor).
  The `players.cricinfo_id` DB column is populated from the crosswalk. Used by the pool builders
  (registry-first). PRODUCED by `wwc-points-bot/build_registry.py`. To
  refresh, run **`npm run sync-registry`** (pulls the canonical file straight from the wwc-points-bot
  GitHub repo) — no more manual `cp` from a local checkout (which silently went stale).
- **Fuzzy matcher:** `src/lib/fuzzy-name-match.ts` is now a thin re-export shim of the shared
  **`cricket-identity`** package (`github:nishantsingodia/cricket-identity`), shared with wwc-draft. Edit the
  algorithm ONLY in that repo, bump its version, then `npm update cricket-identity` here. Do NOT paste the
  algorithm back. (`src/lib/registry/index.ts`'s `regNorm` is a SEPARATE, deliberately-different
  normalizer — leave it alone.)
- **Raw data:** `data/raw/{ipl,t20i,wpl}` (cricsheet JSON, by match id)
- **Squad data:** `src/lib/squads/*.ts` · **Valuation:** `src/lib/valuation/engine.ts`

---

## Deploy & the local ⇄ cloud split (Turso)
Live at **https://cricket-auction-helper.vercel.app** — the board is run from a phone now. Same code
in both places: `src/db/index.ts` opens `file:db/cricket-auction.db` locally, or **Turso** when
`TURSO_DATABASE_URL` (+ `TURSO_AUTH_TOKEN`) is set. Local dev needs neither — see `.env.example`.

**Each table has ONE master, and the sync enforces it — there is no longer a direction to remember.**
- **Local is master for REFERENCE data** — `players`, `match_performances`, `career_stats`, `venues`,
  `player_venue_stats`, `player_opposition_stats`, the registry. This half is *derived*: the ETL
  rebuilds it from cricsheet JSON that only exists on the laptop (~1.4GB of files → ~642k rows).
- **Turso is master for AUCTION state, always** — `auctions`, `auction_participants`, `auction_pool`,
  `watchlist`, `tournaments`, `tournament_teams`, `team_captains`, `match_results`,
  `match_fantasy_scores`, `leaderboard`, `retained_players`. This half is *authoritative* and not
  reproducible: it is the record of what people actually bid, typed on a phone, one row at a time.
  (List derived from a writer audit — every one of these is written by `src/` and by no ETL script.)

⚠️ **Therefore: CREATE AUCTIONS AGAINST TURSO**, not against the local file — the deployed site, or
local dev with `TURSO_DATABASE_URL` set. An auction created in the local file is discarded by the next
sync. That is deliberate: it means auction ids are minted in exactly one place. On 2026-08-18 a
locally-created auction collided with a cloud auction on **id 40** precisely because both copies were
handing out ids.

**This is now ENFORCED, not just documented.** `POST /api/auctions` returns **409** when `isRemote` is
false, so localhost physically cannot mint an auction id. For deliberate offline work (tests, schema
poking) set `ALLOW_LOCAL_AUCTION_CREATE=1` — it only silences the guard, it does not make the auction
survive a sync. Note the escape hatch is read at module load, so the dev server must be restarted for
it to take effect.

- **`npm run turso:sync`** (`scripts/turso-sync.sh`) — **the only command you need.** Ships local
  reference data up while carrying the cloud's auction state through untouched:
  read cloud auction tables → snapshot local → swap the local auction tables for the cloud's →
  verify → upload. **Order-independent**, so "pull before push" is no longer a rule you can get wrong.
  It aborts if any FK dangles after the merge, and re-reads a fingerprint of cloud auction state
  (pool/sold/spend/auctions/purses) immediately before uploading — if it moved, somebody is bidding
  and it refuses rather than swallowing their sales. `DRY_RUN=1` does everything except the upload.
- **`npm run turso:push`** — **RETIRED.** It replaced the whole cloud DB from local, making auction
  state collateral damage of a data refresh, and its guard compared *total* SOLD rows so it could pass
  while silently wiping one live auction. It now just prints a pointer to `turso:sync`.
- **`npm run turso:pull`** (`scripts/turso-pull.sh`) — now a **debugging** tool only: copy cloud
  auction state into the local file to poke at it with `sqlite3`. Not part of the normal flow, since
  `turso:sync` folds the read into the upload. Backs up first.
- **`npm run go-live`** (`scripts/go-live.sh`) — sync → mint a Turso token → set
  `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` on Vercel (production + preview) → `vercel deploy --prod`.
  One-time interactive prereq: `turso auth login` (and `vercel login`).

**⚠️ `turso db shell "$DB" ".dump <table>"` DOES NOT WORK** (turso CLI v1.0.32: *"unknown command or
invalid arguments"*). It fails **silently into zero rows**, which is why `turso-pull.sh` had been
aborting on its own "nothing came back" guard. The shell's only other output mode is a human table
that pads every column to the widest value, mangling long text (`auction_pool.risk_note` holds
paragraphs). All cloud reads therefore go through **`scripts/turso_auction_state.py`**, which uses the
libsql **HTTP API** (`/v2/pipeline`) and returns typed JSON. Add new cloud-owned tables to
`AUCTION_TABLES` there — it is the canonical list.

Deploy gotchas, both already paid for:
- **`.vercelignore` paths MUST stay root-anchored** — `/db/`, `/data/`, `/docs/`, `/scripts/`. A bare
  `db/` also matches `src/db/`, which strips the DB client and fails the build with 38×
  `Can't resolve '@/db'`. (Without the ignore file at all, a deploy uploads ~2.2GB of DB backups and
  raw cricsheet JSON.)
- **`vercel.json` pins `regions: ["bom1"]`** (Mumbai) because the Turso DB is in `aws-ap-south-1`.
  Unpinned, every single query crossed to Washington and back.
- A cloud deploy with **no** `TURSO_DATABASE_URL` **throws at boot** on purpose — there's no local
  file up there, and the alternative is cryptic "no such table" on every route.

## DB access — everything is async now
better-sqlite3's synchronous `sqlite.transaction(fn)` **NO LONGER EXISTS.** `src/db/index.ts` exports
`sqlite`, `withTransaction()`, `client`, `isRemote` and the `DbHandle` type.
- `sqlite.prepare(sql)` keeps the old `.all()` / `.get()` / `.run()` call shape (that's why ~190 call
  sites survived the migration) but they now return **Promises** — `await` every one, and the
  enclosing function must be `async`. `DbHandle` replaces `Database.Database` in the pool builders.
- Atomic writes → **`await withTransaction(async (tx) => …)`**, and **prepare from `tx`**. A statement
  prepared off the module-level `sqlite` inside that callback runs OUTSIDE the transaction — it looks
  right and gives you no atomicity at all.
- **`node scripts/driver-parity.mjs`** is the differential test: better-sqlite3 vs libsql, same
  queries, same file, deep-compared (NULLs, bigints, REAL precision, empty result sets,
  `undefined`→NULL binding). Run it if you touch the shim. better-sqlite3 is still a dependency only
  for this script.

## ⛔ Player identity / name-matching — READ before touching it
The LPL 2026 saga (18 Jul) burned a full day on this. Rules, in order:
1. **Fix identity in the SHARED registry, never in a local alias map.** `cricket-identity`
   shares only the ALGORITHM; the registry (`wwc-points-bot/registry/players.json`, built by
   `build_registry.py`) shares the anchored IDs. A fix in this repo's `LPL_NAME_ALIASES` /
   `*_DISPLAY_NAMES` does NOT reach the bot or draft. Put announced→cricsheet mappings where
   `build_registry.load_bridges()` reads them, rebuild, `sync-registry`. (LPL is now wired in.)
2. **A fuzzy match is a HYPOTHESIS.** Never promote a fuzzy/generated map (e.g. a DISPLAY map)
   to a shared/live artifact unverified. Spot-check high-match records: a squad player pointing
   at a 274-match record is almost always a wrong namesake steal (Dale Phillips→GD/Glenn Phillips,
   Kusal Perera→KKV Perera, Avishka→Asitha's AM Fernando). Same-surname ≠ same person.
3. **SL names hide the go-by name in initials** (Nishan Madushka = KNM Fernando) and collide on
   initials (Avishka & Vishwa = W.I.A.). Local data has NO full/common name → you cannot auto-tell
   a correct SL match from a wrong namesake. Resolve full-name→**cricinfo id** at SETUP (web-verify the
   hard ones, add a `manual_ci_bridges.json` entry — the crosswalk then derives cricsheet_id), + RUN THE GATE.
4. **GATE before any tour goes live (auction/draft/bot):** `python3 wwc-points-bot/identity_healthcheck.py "<tour>"`.
   It BLOCKs on dup-cricinfo + exact-name-record-exists-but-unanchored, lists needs-review (the id exists on
   cricinfo.com but not our register → fill it in the "Needs Cricinfo ID" tab), and prints a name-mismatch REVIEW list.
5. **Never key identity ops on `squad_number`** (it's edited lineup order, not squad-file index —
   a re-map keyed on it scrambles picks). Anchor on the stable id (**cricinfo id** / cricsheet_id) / the row's
   own name. Dry-run bulk identity mutations. Builders must dedup on the stable id (phantom-duplicate rows break
   anchoring: two "Wanindu Hasaranga" rows → the matcher's tie-breaker rejects both → star left unanchored).

## ⛔ CRITICAL — never break a live auction
- **⚠️ The push/pull direction footgun is FIXED — use `npm run turso:sync`.** The old rule ("pull after
  the phone, push after the laptop") put correctness in the operator's memory, and `turso:push` would
  replace the cloud wholesale: run it during a phone auction and every sale is gone while the purses
  stay debited — the same silent over-charge as a pool rebuild, in one command. `turso:sync` cannot do
  that: auction state is always taken FROM the cloud, never sent TO it. `turso:push` is retired.
- **The live auction may not be in the copy you're looking at.** If it's being run from the phone,
  local SOLD counts are stale, so any laptop-side gate check passes on a DB that knows nothing about
  it. `turso:sync` handles this for you, but when checking by hand, query the copy that is actually
  live. Note `turso db shell` output is padded/formatted — for anything you intend to parse, use
  `scripts/turso_auction_state.py` (libsql HTTP API), and see the sync section for why `.dump` lies.
- **Comparing TOTAL sold rows is not a safety check.** Local can hold more sales in aggregate while
  the cloud holds a whole live auction the laptop has never seen — that is exactly the 2026-08-18
  state (local 1269 vs cloud 1396, with cloud auction 40 entirely absent locally). Diff **per
  auction**, not in total.
- **NEVER `DELETE`/rebuild `auction_pool` or run the ETL on an auction that has
  sales.** Purses live on `auction_participants` and are NOT reset by a pool
  rebuild → wiping sold rows leaves money debited with no matching sale (silent
  over-charge). Adding teams/players to a live auction must be **additive**
  (`INSERT OR IGNORE`, the `teamsFilter` path in `/api/pool/fetch`).
- **Re-valuing is safe** (`/api/auction/start` only writes `val_expected`/`efppm`,
  never sold rows or purses). Pool rebuild is NOT safe.
- **The sale + the purse debit are now ONE transaction** in `sell`, `quick-sell` and `undo`
  (`withTransaction`). On a local file those two statements were microseconds apart; against Turso
  they're two network round-trips, so a drop between them debits a purse with no matching sale.
  Any new write that touches `auction_pool` **and** a purse must go in a transaction too.
- **Always back up first:** `cp db/cricket-auction.db db/cricket-auction.db.bak-<reason>`
- **Reconcile a drifted purse:** `remaining_purse = purse − SUM(their sold_price)`.
- Before any pool/ETL op, check: `SELECT COUNT(*) FROM auction_pool WHERE auction_id=? AND status='SOLD'`.

---

## Setting up a NEW TOURNAMENT

1. **Clarify assumptions BEFORE building** (always surface, never silently default):
   - Which edition/format — confirm it's unambiguous (e.g. T20 WC vs ODI WC).
   - Verify **data supports the format** (we only hold T20 data; women's & men's
     both stored under `format='T20'`, distinguished by `players.gender`).
   - Which teams/nations to include.
   - Squad source: official announced rosters vs top-N by fantasy points.
   - Lineups: curated probable XIs vs auto-order by EFPPM.
   - Expected-matches model: tournament-specific game counts + strength tiers
     (NOT the IPL 14-game default — see `getWomensExpectedMatches`).
   - EFPPM scope: opponent-quality filter (top-8 nations), recency window
     (24/30 months), and which leagues count as "quality" (e.g. WPL).
   - Venue model: only worth it if there's enough data (women's @ England
     grounds was too sparse → skipped).

2. **⚠️ REFRESH MATCH DATA FIRST — MANDATORY, not optional (this step gets skipped; don't).**
   EVERYTHING downstream reads `match_performances`: the player-modal **"Recent Matches"** tab,
   `career_stats`, EFPPM/valuations, and the venue model. If the dump is stale, the new tour is
   valued on old form AND "Recent Matches" shows nothing recent — the exact "why aren't recent
   matches updating?" symptom. Do this BEFORE adding squads / building any pool.
   - **Check freshness first:** `SELECT format, MAX(match_date) FROM match_performances GROUP BY format;`
   - **Incremental ingest (no full re-download):** download the cricsheet zip to a temp dir, copy
     only **new** match files (filename = match id) into `data/raw/<folder>`, then
     `python3 data/etl_cricsheet.py` (skips already-ingested ids; rebuilds career/venue/opposition
     stats globally). Archives: `t20s_json.zip`, `ipl_json.zip`, `wpl_json.zip`, `mlc_json.zip`, `odis_json.zip`.
   - Matches by `cricsheet_id` then `(name, country)` → **player IDs preserved** (safe for existing
     auctions' references). Touches ONLY match/stats tables — never `auction_pool`.
   - **🚫 NEVER run the ETL while an auction is LIVE** (app open on :3000 / SOLD rows present /
     mid-bidding). It's the "global ETL recompute" the id=7 disaster warns about
     ([[feedback_no_live_auction_pool_rebuild]]): concurrent writes with the running app can
     lock/corrupt, and it shifts the valuation basis mid-auction. Gate check:
     `SELECT auction_id, COUNT(*) FROM auction_pool WHERE status='SOLD' GROUP BY auction_id;`
     If anything is live/sold → **back up, then DEFER the refresh until the session ends** (or work
     on a copy). This is why the refresh must happen at tour-SETUP time, before anyone bids.
   - WPL is tagged `format='WPL'` (distinct from T20I). To make a league count in valuation, add it
     to the quality filter in `engine.ts` (the `format IN (...)`).
   - **ODI tour:** ingest the ODI archive `odis_json.zip` (`download_cricsheet.py` already lists it →
     `data/raw/odi`); the ETL folder loop already includes `"odi"` and `detect_format` tags
     `format='ODI'` (DB schema was already ODI-ready — no migration). **Confirm it landed BEFORE
     building the pool:** `SELECT format, COUNT(*) FROM match_performances WHERE format='ODI';` must
     be populated first (Recent Matches + ODI valuations read it; empty = wrong).
   - **Scoring is now format-aware.** The ETL scores ODI perfs with `compute_fantasy_points_odi`
     (ODI rules: duck −3, +1 per 3 dot balls, maiden +4, 4w/5w/6w hauls +4/+8/+12, SR bands
     >140 / 120.1–140 / 100–120 & 40–50 / 30–39.99 / <30 at min 20 balls, econ bands
     <2.5 / 2.5–3.49 / 3.5–4.5 & 7–8 / 8.01–9 / >9 at min 5 overs) — mirrored by
     `src/lib/fantasy-points/rules.ts` (`ODI_RULES`) and the bot's `wc_fps_to_csv.py`.
     **⚠️ Known divergence to reconcile later:** the T20 ETL scorer `compute_fantasy_points` awards
     milestone bonuses **CUMULATIVELY** (75 runs = +24) while the bot, the TS calculator, and the new
     ODI scorer all use **HIGHEST-only** (75 = +12). This inflates T20 historical `fantasy_points`;
     left as-is for now to avoid shifting existing T20 valuations, but should be reconciled.

3. **Add squad data** → `src/lib/squads/<tournament>.ts`:
   - Players ordered **XI (1–11, batting order) then bench (12–15)** — squad_number
     drives expected matches.
   - `strengthTier` (A/B/C) for strength-weighted expected matches.
   - `groupVenues`, tournament name constant, derived `*_TEAM_TIERS`.
   - **Name matching is now registry-FIRST.** The pool builders (`build-*-pool.ts`)
     resolve each announced name to a DB player via the shared global registry — now keyed on the
     stable **cricinfo id** (`ci:`), with `cricsheet_id` derived from the crosswalk
     (`src/lib/registry/` — a copy of `wwc-points-bot/registry/players.json`, the SAME identity the
     points sheet & draft use), before any fuzzy logic. So a new tour
     is mostly auto-resolved. Per-builder `NAME_ALIASES` / `MLC_NAME_ALIASES` + `SEARCH_ALIASES`
     remain as a FALLBACK for players the registry doesn't cover yet.
   - To fix a genuinely-unlinkable name (e.g. Chamari Athapaththu = "AC Jayangani"), prefer
     adding it ONCE to `wwc-points-bot/registry/manual_aliases.json` (re-run `build_registry.py`,
     then `cp wwc-points-bot/registry/players.json src/lib/registry/`) so all three projects get
     it — rather than only the local alias maps.

4. **Verify** the pool builder's match rate; unmatched newcomers are created
   statless (fine — they price near baseline).

---

## Setting up a NEW AUCTION

1. **Create** (home page): name, #friends, purse/friend, players/friend, #C/#VC,
   select tournament. (Women's WC builds the pool from squad data; IPL scrapes.)
2. **Fetch pool** → `POST /api/pool/fetch {auctionId}` (additive). For a live
   auction adding teams: pass `{teamsFilter:["SCO","NED"]}`. **This now auto-runs
   valuation at the end** (both the women's-WC and IPL branches call
   `initializeValuations` before returning), so prices are populated in the same
   call — a fresh pool should never show ₹0 again.
3. **(Re-)compute prices** → `POST /api/auction/start {tournamentId}`. Only needed
   to RE-value after a manual change (e.g. lineup edits, C/VC tweaks). Not required
   right after a pool fetch anymore.
4. **Lineups carry over automatically.** On the FIRST pool fetch of a brand-new
   auction (`auctions.tournament_id` still null), `/api/pool/fetch` seeds
   `squad_number` from the **most recent earlier auction of the same
   `tournament_name`** (`carryOverPreviousLineups`) — so the XI edits you made by
   feel in one auction replicate into every repeat auction of that tour, instead
   of resetting to the squad-file order. It copies ONLY `squad_number`, only for
   players in both pools; sold status/price/purses are untouched; players new to
   this edition (swaps/additions) keep their default slot. Gated to the first
   build, so re-fetches / add-teams / live auctions are never disturbed. Re-edit
   the board if you want a different lineup for this one.
5. **Verify "everything in line":**
   - Config + participant purses match intent.
   - Pool count + team count (e.g. 180 / 12 teams).
   - Lineups match the intended/previous auction (0 squad_number diffs).
   - Top-N prices (`N = friends × players/friend`) sum ≈ total money
     (`friends × purse`). Fewer friends w/ bigger purses → higher marquee prices.
   - Status `SETUP`, ready to bid.

---

## Valuation model (women's WC) — quick reference
`EFPPM = Score1` (venue factor = 1.0 for women). `seasonValue = EFPPM ×
expectedMatches × ceilingBonus`. Then C/VC premium, then budget-balanced price.
- **Expected matches:** XI = 6.5 (tier A) / 5.3 (B) / 5.0 (C); bench = 1.
- **EFPPM sources:** last-10 vs top-8 nations (24mo) + all-quality (30mo); IPL
  buckets are empty for women and redistributed; **WPL counts as quality**.
- **Budget normalization uses REMAINING money & slots** (not full pool) so prices
  don't inflate as players sell.
- **C/VC premium is anchored to full-pool EFPPM rank** — a sold marquee consumes
  its slot; the premium does NOT cascade to whoever is top of the leftovers.

---

## Valuation model (bilateral T20I series) — quick reference
For a short bilateral series (e.g. India vs England Men's T20 2026, 5 matches)
there is **no franchise league season** to anchor Score 1 on, so the IPL-style
`leagueFmt` buckets (IPL 2025 / 2024) do not apply. The archetype:

- **Score 1 (form):** drop the two league-season buckets and put their weight on
  the two T20-form buckets, **keeping recent-form heavier — 60% Last-10 quality T20
  + 40% all-quality-30mo** (baseline 20 for no-data). IPL form is NOT lost: IPL
  matches still count *inside* "quality" (quality = IPL/league OR a T20I vs a
  top-8 nation), we just stop double-weighting old IPL seasons. Implemented as a
  bilateral weight set in `computeScore1` (do not reuse the 40/30/10/20 set).
- **Expected matches:** XI (squad 1–11) = **5** (plays every game), bench (12+) =
  **2** (5-match bilaterals rotate / experiment in dead rubbers — bench is NOT 0).
- **Venue:** ON, but it needs care for non-IPL grounds — see the venue rules below.
  Net signal for English July grounds is **bowl-leaning** (Trent Bridge, Bristol,
  Durham bowl_friendly; Old Trafford & Southampton balanced; none bat_road).
- **Uncapped players:** use domestic/IPL form where it exists, else baseline 20.
- **C/VC premium + remaining-money budget normalization:** identical to the other
  tours.

### Venue classification — READ THIS before trusting venue numbers
> **T20 tours (since 7 Dec 2026, user's call): the ground label / Bat Index / tour lean use Dream11
> BATTING points ÷ BOWLING points over T20 matches only** (Bat Index basis `"t20"`,
> `src/lib/venues/discipline-points.ts`; SQL reproduces every stored T20 FP exactly). Split by what
> points were earned FOR, not by player role, so 1.0 is a real neutral and the cut-offs
> (>1.05 bat / >=0.95 balanced / else bowl) read literally. The Hundred, ODI and Test tours keep the
> role split. Display only — venue affects no price since 5 Aug 2026.
The venue factor classifies each ground `bat_road / balanced / bowl_friendly`.
Three things that are easy to get wrong (all bit us on the India-England setup):
1. **Classify on Batting FP vs Bowling FP, NOT blended "Avg FP."** The signal is
   `AVG(batter+WK fantasy_points) ÷ AVG(bowler fantasy_points)` (>1.10 bat_road,
   ≥0.95 balanced, else bowl_friendly). A blended avg-FP-per-player number hides
   the bat/bowl character — a high avg can come from big *bowling* hauls.
2. **Consolidate cricsheet venue-name variants.** cricsheet renamed many grounds
   ~2021 (`Trent Bridge` → `Trent Bridge, Nottingham`, `The Rose Bowl` → `The Rose
   Bowl, Southampton`, `Riverside Ground` → `Riverside Ground, Chester-le-Street`,
   etc.). `classifyVenues` groups by raw `venue_name` + filters `match_date>=2020`,
   so it silently undercounts a famous ground to 2–5 matches. For bilateral grounds,
   canonicalize the name variants (merge both spellings) so the full men's history
   is used — Old Trafford/Trent Bridge/Southampton each have ~13–14 men's T20Is, not 3.
3. **Bifurcate men's vs women's.** These grounds host both, both stored under
   `format='T20'`, separated only by `players.gender`. Venue classification MUST
   filter `gender='male'` for a men's tour (`classifyVenues` already does) — women's
   T20Is at the same ground would otherwise pollute the bat/bowl ratio.

---

## Valuation model (TEST bilateral) — quick reference
First RED-BALL archetype (England vs Pakistan Men's Test 2026, 3 Tests). Test was previously absent
end to end — no archive, no scorer, no engine branch, zero rows.

- **Scoring is PER INNINGS.** `compute_fantasy_points_test` scores one innings;
  `score_red_ball_match` sums them and adds the announced-XI +4 once. Dream11 evaluates the
  milestone and haul TIERS inside an innings, so a match aggregate is a different number
  (3-for + 3-for = 124, not the 136 an aggregate 6-for gives; a 10-wicket match would cap at the
  6w tier). The aggregate columns cannot reproduce this, so the split lives in
  `match_performances.innings_detail` and `recompute_fantasy_points_with_roles` re-scores from it.
- **`FOLDER_FORMAT` pinning is mandatory for first-class.** cricsheet tags County Championship and
  Sheffield Shield `match_type="MDM"`, which `detect_format` cannot map — unpinned they fall through
  to the **T20 default** and get T20-scored. And the pin must reach `parse_match` as
  `format_override`, not be patched onto the result, or the per-innings split is never built.
- **`FC` is display-only** — in no quality list, so it never reaches EFPPM. Pakistan's Quaid-e-Azam
  Trophy is not on cricsheet, so pricing FC form would favour England's fringe over Pakistan's.
- **Form: red ball ONLY** (`format = 'TEST'`), **no opposition gate** (Test cricket is already a
  9-team sample). No white-ball blend in either direction — a T20 gun who cannot bat 90 overs is not
  a Test asset, and Test FP run 2–3x the T20 scale so mixing them is meaningless.
- **Windows are 60 months**, not 24/30. England play ~12 Tests a year and Pakistan fewer; a 24-month
  window leaves half a squad on 3–6 matches and turns the recency bucket into noise.
- **Score 1:** 60% last-10 Tests + 40% all Tests in the window (the bilateral weight set).
- **Expected matches:** XI (1–11) = **3**, bench = **1**. NOT the T20 bench of 2 — Test XIs have no
  dead rubbers to experiment in, so a bench Test is injury or pace rotation. This split does most of
  the pricing work (3x vs 1x), so the XI seed deserves a manual pass before bidding.
- **Shrinkage: k=3, n in INNINGS**, toward a **role prior measured at valuation time**
  (`computeTestRolePrior` — mean of player mean Test FP, ≥5 Tests, 60mo: BAT ~99 / WK ~112 /
  AR ~125 / BOWL ~102). **Do NOT reuse the white-ball prior of 40** — on the Test scale that is
  about the 5th percentile, so it penalises everyone short of caps instead of stabilising them.
  Under 3 innings the player sits on the prior outright.
  ⚠️ `players.role` files most red-ball spinners under AR (Sajid Khan, Jadeja, Santner), lifting the
  AR prior. Bounded, because the prior only carries weight for thin samples.
  ⚠️ KNOWN GAP: 0 innings and 1–2 innings both land on the prior, so a player who has NEVER played a
  Test rates as an average one (Ghazi Ghori 111 EFPPM > Shoaib Bashir 86.5 off 21 Tests). If this
  bites, split it: 0 innings → floor, 1–2 → prior.
- **Identity: anchor on cricsheet id, no fuzzy fallback.** `build-test-pool.ts` resolves by
  `csid` only and THROWS on a miss. This squad is hostile to name matching: "Khurram Shahzad" is two
  different men and the one NOT in the squad has 3x the appearances, so every most-matches tie-break
  picks wrong; "Emilio Gay" reaches for CH Gayle (548 appearances); "Awais Zafar" sits beside Ayesha
  Zafar, a woman.
- **Venue:** informational only (removed from pricing 5 Aug 2026). Headingley / Lord's / Edgbaston.
- **Adding a Test series = registry, not branches.** Every Test code path (`/api/pool/fetch`, the
  engine, `getTourVenueContext`) resolves the tour via `getTestTour(name)` in
  `src/lib/squads/test-tours.ts`. New tour: write the squad file, add one `TEST_TOURS` entry, add the
  home-page option (its id MUST equal the tour name). Second tour: **SA v AUS 2026**
  (`sa-vs-aus-test-2026.ts`, `scripts/create-sa-aus-test-auction.sh`).
- **Per-player `matches`** in a squad file overrides XI=3 / bench=1, keyed on csid (so it survives
  a board reorder). Use it for CONFIRMED availability only (Green out of one Test = 2); an unconfirmed
  doubt is a `note` with no value effect, unless the user asks to discount it (Rabada 2.5 on SA v AUS).
- **`fcPrior` (opt-in per tour, SA v AUS on, ENG v PAK off):** a thin-Test player shrinks toward his
  OWN FC form instead of the role prior — `prior = (nFC·FC·0.97 + 3·rolePrior)/(nFC+3)`, ≥5 FC
  matches. FC uses the same per-innings Test FPS, and within-player Test/FC runs **0.97×** (≥5 Tests &
  ≥10 FC, 60mo, n=62; AUS 1.01 / SA 1.01 / ENG 1.00), so it is a near-unit translation. It is still a
  PRIOR, so established players don't move; it only lifts/lowers Shield/County players with few Tests
  (Neser 145→153, Connolly 68→74, Harper 114→104). CSA 4-day is NOT on cricsheet, so uncapped South
  Africans (Ackerman) stay on the role prior — asymmetric by data, bounded because it is a prior.
- **Venue lists for SA grounds:** St George's Park has THREE spellings (incl. "…, Port Elizabeth"),
  and a loose `%St George's%` also matches the National Cricket Stadium, St George's, GRENADA.

---

## Valuation model (women's ODI bilateral) — quick reference
First ODI-format archetype (e.g. Ireland vs West Indies Women's ODI 2026, 3 matches). Like the
bilateral T20I set there's no league season to anchor Score 1 on, and — as with every women's tour —
venue data is too sparse to trust. Scores here are scoped to `format='ODI'`.

- **Venue factor = 1.0** — skip the venue model (women's ODI grounds are data-sparse, same call as
  the women's WC).
- **Score 1 (form):** **60% Last-10 ODIs + 40% all women's ODIs in the last 36 months** (baseline 20
  for no-data). Recency-heavy, like the bilateral T20I set.
- **Quality filter:** **ALL women's ODIs count** — no opposition / top-8 gate (the women's ODI pool
  is thin, so gating would starve the sample).
- **Expected matches:** XI (squad 1–11) plays all **3**; bench (12+) ≈ **1**.
- **XI order:** curated from the announced squads.
- **C/VC premium + remaining-money budget normalization:** identical to the other tours.

---

## Valuation model (TWIN bilateral) — quick reference
ONE auction pool spanning TWO concurrent bilateral series, four teams, one shared purse. Three tours
use it: **ENG v SL + IND v AFG T20I 2026**, **SA v AUS + ENG v SL ODI 2026** and **PAK v SL + IND v WI
T20I 2026** (the last takes a 3-match SLICE of a 5-match series — IND v WI games 2–4 — so both halves
are 3 games; all four difficulties measured, WI -5.9% is the one big mover). The archetype is
the single-series bilateral plus exactly one new idea, and the rest is inherited from whichever
format the series are played in.

- **The one new idea: an OPPOSITION FACTOR.** In a single series, who you play is a constant and
  cancels out of the relative pricing. With two series sharing a purse it does not — England's runs
  are scored against Sri Lanka while Australia's are scored against South Africa, and both are
  bought with the same money.
- **MEASURE IT WITHIN-PLAYER.** For each player with >= 3 matches vs an opponent and >= 15 overall,
  take their mean FP vs that opponent / their own overall mean, then average those ratios. The naive
  alternative ("mean FP conceded by team X") is worthless: weak teams mostly play weak teams, so the
  two effects cancel and every side reads ~50.
- **It rides in `normMult`**, not on `finalEfppm` — that is the slot the Hundred/WCPL scale
  corrections use, and it is the one that also reaches the ceiling premium. Applying it to only the
  headline EFPPM quietly distorts every ceiling ratio.
- **Expected matches: flat XI=3 / bench=1** for a pair of 3-match series. NOT the 5/2 of a 5-match
  bilateral — there is no dead rubber to rotate in. This 3x/1x split does most of the pricing work,
  so **the XI seed deserves a manual pass on the board before bidding**; it moves money far more
  than any modelling dial. Several high-EFPPM players legitimately land at ₹1-9 purely by sitting
  at squad_number 12+.
- **Identity: hand-verified `csidBridge` + `noFuzzy: true`.** Both twin pools are hostile to name
  matching (T20: three "Rashid Khan" rows; ODI: two Jansen brothers, two squad Mendises against
  three more in the DB, plus Malinga / Rathnayake / Fernando).
- **⚠️ `matchFormats` (the CANDIDATE pool) is NOT the quality gate, and scoping it tightly is a
  trap.** It only decides which DB rows the id bridge is allowed to find. Scoped to `['ODI']` the
  ODI twin re-created Crocombe, Colombage, Edwards and Davies as NEW STATLESS ROWS beside their real
  ones (122 / 78 / 31 / 15 matches) purely because all four are uncapped in ODIs — and `players`
  ships local→cloud on `turso:sync`, so duplicates propagate. **Widen it freely when identity is
  csid-bridged with fuzzy off:** extra candidates cannot cause a namesake error, valuation is
  unaffected (the engine's own quality clause still gates the form), and the board gets a working
  "Recent Matches" tab. The T20 twin hit the same bug from the other direction.
- **Everything else comes from the format**, not from the tour being twinned:
  - **T20 twin:** the ETPL quality set (forced — cricsheet withholds Afghanistan's matches), its
    weak-opposition discount and Hundred uplift; 24/30-month windows.
  - **ODI twin:** the men's-ODI model — `format='ODI'` ONLY, gated to top-8 opposition, 36-month
    windows, 60/40 recency. Deliberately NOT the ETPL set: all four sides are top-8 nations with
    full ODI records, so widening the *quality gate* would only import off-format form.
- **The factor is not equally trustworthy in both tours — check its spread before leaning on it.**
  T20 (ENG/SL/IND/AFG): ~8% spread, ordering stable under a relaxed cut. ODI (SA/AUS/ENG/SL): ~5%
  spread and the ordering RESHUFFLES under one of four specifications, because all four sides are
  top-8. **The signs are also OPPOSITE between the two tours** — Sri Lanka measures the SOFTEST
  opponent in T20Is and the HARDEST in ODIs (a spin-led attack, much of it sampled at home), so a
  T20 intuition must never be carried into an ODI pool. To switch the factor off, set all the
  team difficulties equal: it is centred on its own mean, so equal values collapse it to 1.0.
- **VERIFY IT WITH AN A/B, ALWAYS** — flatten the difficulties, restart the dev server, re-value,
  and confirm each team's EFPPM ratio equals the documented factor. Next.js dev caches the module,
  so an engine constant change can otherwise show ZERO effect and look like a correct no-op.
  (ODI twin, measured: ENG 0.9679 / SL 1.0174 / SA 1.0103 / AUS 1.0044 — matching the docs exactly.)
- **Venue:** display-only, as everywhere since 5 Aug. But still give the tour a real
  `getTourVenueContext`, or `/api/auction/[id]` falls back to a ~151k-row IPL+T20 scan on EVERY
  board load. **Derive the venue variant lists from the data, never by hand** — the ODI twin's
  Wanderers has FOUR spellings (missing them loses half the ground's history) and a `%wanderers%`
  read also swallows "Wanderers Cricket Ground, Windhoek", a different ground in NAMIBIA, which
  moved the measured bat/bowl ratio from 0.93 to 0.73. Potchefstroom has five spellings across two
  renames.

---

## Valuation model (BBL|16 2026-27, men's franchise) — quick reference

**Best-N auctions price on points ABOVE THE ₹1 LEVEL** (6 Dec 2026): value = (season value − the average
season value of the board's ₹1 band inside the top N) × C/VC premium. Proportional pricing made near-₹1
players cost ₹7–9 (Konstas ₹8 for ~45 points over a ₹1 starter) and left stars cheap. The C/VC premium's
extra is also scaled by games share (expected games ÷ a full season) in BOTH armband branches, for every
format — a 6-game Jamie Overton (63 FP) had been taking a full premium (₹9). The engine now writes
`auction_pool.exp_matches` (column added by hand on local + Turso, no migration file) and the board shows
`FP · games · tour total`. Auctions without counting_picks keep proportional pricing.

**Best-N-of-M scoring is a per-AUCTION setting** (`auctions.counting_picks`, NULL = every pick counts;
"Best N count" on the create form; PATCH `/api/auction/[id]` accepts it, then re-run `/api/auction/start`).
5-way WBBL/BBL = 16 of 20; P&N BBL (auction 57) = 40 of 45. The engine prices the non-counting share
(1 − N/M, min 10%) at the floor. Never key a house rule on the tournament — the same tournament hosts a
5-way and a P&N auction (auction 57 first inherited "16" and priced 105/137 players at ₹1). WBBL/BBL
20-pick auctions without the column set fall back to 16. The column was added by hand (ALTER TABLE) on
local + Turso, like changes_allowed — there is no migration file.
`bbl-2026.ts` (squads + venues), `bbl-expected.ts` (pool row → squad entry), `build-bbl-pool.ts`.
CPL archetype at BBL size: 8 clubs × 10 league games + 4 finals (19/20/23/26 Jan 2027).

- **Form:** own `BBL` bucket with **SEASON-aligned** buckets (B = Jul 2025–Jun 2026 = BBL|15, C =
  BBL|14) — calendar years would split every BBL season in two. Quality = BBL/IPL/PSL/CPL/LPL/SA20/
  ILT20/MLC/HUN + top-8 T20Is; **HUN rows scaled up** to the 20-over scale per role (ETPL constants).
  No league scale factor (measured BBL = 1.01x other quality FP). Per-bucket k=5 shrinkage toward 40.
- **Expected matches (calibrated on BBL|14+15 appearances by rank):** XI 10.5 (9.5 league + 1.0
  finals share) / 12th 3 / 13th 2 / 14th 1.5 / 15+ 1. Known churn is per player in the squad file:
  `league` (games of 10 he can play — CAPS), `noFinals`, `cover` (stand-in games — FLOORS), and
  `efppm` (sparse-data form override, e.g. Ben Stokes 55 — his window held 3 Hundred cameos).
- **⚠️ Pool row → squad entry is TEAM-SCOPED over the pool rows** (`buildBblEntryMap`: pinned csid →
  exact spelling → name match among that club's ~17 rows). The first version keyed on the shared
  registry's csid + announced name; 87/137 squad players have no registry csid and a DB spelling
  ≠ their announced name ("AT Carey"), so 14 caps/overrides SILENTLY never applied (Carey, Smith,
  Kuhnemann, Murphy, Stokes…). The engine now `console.warn`s `[BBL] squad entries with overrides
  matched NO pool row` — check the dev log after any re-value.
- **Squad file is also the points bot's SEED** (`wwc-points-bot/extract_auction_squads.mjs`, bare
  Node): no `@/` imports in `bbl-2026.ts`, and the team-array export name must contain `MEN`
  (`BBL_MEN_2026`) — gender is inferred from the export name and BBL/WBBL share all 8 team names.
- **Identity:** two Tom Rogers (REN = TS Rogers quick, STA = TF Rogers opener) pinned by `csid`;
  Calvin Harrison = CG Harrison (fuzzy refused: CV Harrison ties on initial); six Shield players with
  FC-only rows pinned via `BBL_CSID_BRIDGES` (the builder looks pinned csids up directly — no
  candidate pool carries FC-only players, so they were being minted as statless duplicates).
- **Designated batter / fielder (new, optional, men's BBL only):** NOT modelled. A designated fielder
  scores only fielding points — a keeper used that way (Peirson, Curtis) is over-priced. Watch.
- **`npm run sync-registry` 404s** since wwc-points-bot went private. Workaround: `gh auth switch
  --user nishantsingodia`, `git -C ../wwc-points-bot fetch`, `git -C ../wwc-points-bot show
  origin/main:registry/players.json > src/lib/registry/players.json`, switch back. The newer registry
  has `uncapped:` entries with no cricsheet_id/espn_id keys (RegEntry fields are optional now).
