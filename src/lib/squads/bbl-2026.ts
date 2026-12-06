// BBL|16 2026-27 — men's Big Bash League (Australia).
//
// Archetype: MEN'S FRANCHISE T20 with an overseas cap — the CPL/LPL shape at BBL size. 8 clubs,
// 10 league games each (40), then 4 finals (Qualifier, Knockout, Challenger, Final).
//
// FORM MODEL (engine.ts, isBbl):
//   - Own 'BBL' league bucket (cricsheet `bbl`, ingested). The two season buckets are BBL SEASONS,
//     not calendar years: a BBL season runs Dec→Jan, so calendar 2025 would mix the end of BBL|14
//     with the start of BBL|15. B = BBL|15 (Jul 2025–Jun 2026), C = BBL|14 (Jul 2024–Jun 2025).
//   - Quality = the men's marquee franchise set (BBL/IPL/PSL/CPL/LPL/SA20/ILT20/MLC/HUN) + T20Is vs
//     a top-8 nation. HUN rows are scaled UP to the 20-over scale per role (same measured constants
//     as ETPL), because the Hundred is 100-ball and otherwise deflates exactly the English overseas.
//   - NO league scale correction: measured 1 Dec 2026, BBL FP = 1.01x the same players' other
//     quality FP (113 men, >=5 BBL & >=8 other, 60mo) — noise.
//   - Per-bucket k=5 shrinkage toward 40 (CPL/LPL/WBBL). BBL per-player median FP since BBL|13 is
//     47.5 vs CPL 46.3 on the same query, so the shared prior sits where it does for CPL.
//
// ⚠️ This file is ALSO read by wwc-points-bot's extract_auction_squads.mjs (bare Node, type
// stripping) as the squad SEED for the BBL tour: keep it free of `@/` imports and runtime-only TS
// (enums etc.), and keep the team array's export name containing "MEN" — the extractor infers the
// seed's gender from the export name, and BBL/WBBL share all eight team names.
// The identity-keyed expected-matches lookup lives in bbl-expected.ts for that reason.
//
// SQUADS: players ordered probable XI (1–11, batting order) then bench (12+) → squad_number. The XI
// overseas cap is enforced by ORDERING (surplus overseas sit at 12+), not by a runtime rule.
// ROLES are best-effort from playing history (BAT / WK / AR / BOWL).

export type Role = "BAT" | "BOWL" | "AR" | "WK";

export interface BblSquadPlayer {
  name: string;
  role: Role;
  overseas: boolean;
  captain?: boolean;
  // AVAILABILITY — league games (out of 10) he can play. CAPS the positional expectation, never
  // promotes. Set only for confirmed/likely absences (national duty, partial overseas stints,
  // injury). An unconfirmed watch-item is a `note` with no `league`.
  league?: number;
  // true = confirmed/likely gone before the finals (late January) → no finals share.
  noFinals?: boolean;
  // STAND-IN — a bench player who covers a named absence: the games he is expected to play while
  // covering. FLOORS the positional expectation (a 13th man covering a Test star for 4 games).
  cover?: number;
  // Cricsheet id when the name is hostile to matching (namesakes). Checked before the registry.
  csid?: string;
  // SPARSE-DATA OVERRIDE — replaces the computed form (EFPPM) when the 30-month window holds too
  // few games to mean anything for an established player. Per-player, in code (survives rebuilds
  // and re-values), and always explained in `note`. The user's standing preference is per-player
  // corrections over an engine-wide shrinkage change.
  efppm?: number;
  note?: string;
}

export interface BblTeam {
  name: string;
  short: string;
  color: string;
  players: BblSquadPlayer[];
}

export const BBL_2026_NAME = "BBL 2026-27";
export const BBL_XI_SIZE = 11;
// Overseas players allowed in a playing XI. Enforced by squad ORDER (see header).
export const BBL_OVERSEAS_IN_XI = 3;
// House rule (carried over from the WBBL|12 auction, same group): each friend buys 20, best 16
// count. The engine prices the non-counting share of the board (1 − 16/20 = 20%) at the ₹1 floor.
// Applies ONLY to a 20-pick auction (engine HOUSE_RULE_ROSTER); any other roster size counts every pick.
export const BBL_COUNTING_PICKS = 16;

// ── EXPECTED MATCHES ────────────────────────────────────────────────────────
// Positional default, calibrated on what BBL squads ACTUALLY did (raw cricsheet, BBL|14 + BBL|15,
// players ranked by appearances per club, games per 10): the 11th-most-used man played only ~5 of
// 10 and ranks 12–15 played 4.5 / 3.5 / 3.1 / 2.5. The BBL churns far more than the WBBL — national
// call-ups, part-season overseas stints and local replacements. The KNOWN churn is modelled per
// player (`league` caps / `cover` floors); the positional numbers carry only the residual
// (injury, form, rotation):
//   XI (1–11) = 9.5 league + 1.0 finals share (4 finals = 8 team-slots over 8 clubs) = 10.5
//   12th 3.0 · 13th 2.0 · 14th 1.5 · 15+ 1.0
export function bblPositionalMatches(squadNumber: number): number {
  if (squadNumber >= 1 && squadNumber <= BBL_XI_SIZE) return 10.5;
  if (squadNumber === 12) return 3.0;
  if (squadNumber === 13) return 2.0;
  if (squadNumber === 14) return 1.5;
  return 1.0;
}

const FINALS_SHARE = 1.0;
const RESIDUAL = 0.95; // the same residual injury/form risk the XI number carries (9.5 of 10)

// `noFinals` alone (no `league`) means "plays the whole league phase, gone before the finals" —
// e.g. an SA20 signing whose side opens the day after his club's last league game.
export function bblAvailabilityCap(sp: BblSquadPlayer): number | null {
  if (sp.league == null && !sp.noFinals) return null;
  return (sp.league ?? 10) * RESIDUAL + (sp.noFinals ? 0 : FINALS_SHARE);
}

// Board availability enum (Availability panel + badges): a league cap of 0 = out; any other cap
// or a no-finals flag = doubtful.
export function bblAvailability(sp: BblSquadPlayer | undefined): string {
  if (!sp) return "FIT";
  if (sp.league === 0) return "UNAVAILABLE";
  if (sp.league != null || sp.noFinals) return "DOUBTFUL";
  return "FIT";
}

// normName-compatible key (lowercase, punctuation/hyphens removed, single spaces) — the form the
// *_NAME_ALIASES maps are keyed in across the squad files.
export function normKey(s: string): string {
  return (s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ── SQUADS (researched 1 Dec 2026) ──────────────────────────────────────────
// Source: cricket.com.au BBL|16 squad tracker (26 Nov) + club sites + Honeyball/SCPlaybook previews,
// cross-checked; Wikipedia's signings page was stale/garbled and NOT used for squads. 17 of 18 list
// spots were due by 4 Dec — re-check for late signings (Strikers keeper, Renegades' Peake cover,
// Sixers' local replacement while Smith/Rocchiccioli are on Test duty).
// XI order = last season's real usage (raw cricsheet, BBL|15) adjusted for moves + previews.
// Max 3 overseas in an XI (the cap since BBL|10; no BBL|16 source restates it). Every club fields
// all of its overseas except the Heat (Jacobs is Curran's 3-game cover).
// AVAILABILITY CALENDAR that drives `league` / `noFinals`:
//   AUS Tests v NZ 9 Dec–8 Jan (squad: Cummins, Boland, Carey, Clayton, Green, Hazlewood, Head,
//   Inglis, Neser, Renshaw, Rocchiccioli, Smith, Starc; a 14th added ~7 Dec), then the INDIA tour
//   from 21 Jan (no warm-up) — likely India picks miss the last league game(s) and ALL finals.
//   ILT20 runs to 20 Dec (Jordan, Billings, Allen, Stoinis, Mustafizur miss early games; Seifert +
//   Craig Overton only if Sharjah make the playoffs; Curran is there too — already priced at 7).
//   England ODIs in SA 10/13/15 Jan (Jamie Overton). SA20 2027 starts 17 Jan: Rishad (first 8 games
//   only, confirmed), both Overtons → no finals. Marsh/Short cleared for SA20 only AFTER the BBL;
//   Boult's MI Cape Town open 20 Jan. Pakistan v Ireland ODIs 20/22/24 Jan (Rauf — finals watch).
//   NZ v Sri Lanka: ODIs from 16 Jan, T20Is from 26 Jan. BPL not held this season.
//   (Cross-club availability sweep, 1 Dec 2026, on top of the per-club research.)
// DESIGNATED BATTER / FIELDER (new, optional, men's BBL only): a named XI player bats only; a 12th
// fields (may keep) only. NOT modelled — predicted users: Heat (Khawaja bats, Peirson keeps without
// batting), Scorchers (Marsh bats, Curtis keeps), Renegades (Lynn). A designated fielder scores only
// fielding points, so a keeper in that role (Peirson) would be over-priced — watch the team sheets.
export const BBL_MEN_2026: BblTeam[] = [
  {
    name: "Adelaide Strikers", short: "STR", color: "#0085CA",
    // XI: Squad = cricket.com.au BBL|16 squad tracker (26 Nov 2026), 16 contracted players, the primary source; sportstralia and cricketdream (updated 28 Nov) match it exactly. XI follows Honeyball's predicted BBL|16 line-up (22 Nov 2026), checked against BBL|15 usage. BBL|15 regulars Short (10 games, opened), Scott (10, bat 4), Pope (10), Sangha (8, bat 4), Thornton and Wadia (7 each) stay in. Departures: Lynn (Renegades), Overton (Stars), Hasan Ali, Shamsi, Wood, Manenti, Nielsen, Ross, Boyce (retired). Arrivals: Stokes (opens with Short; Paine said he is 'made to open the batting'), Chapman (bats 5-6
    players: [
      { name: "Matt Short", role: "AR", overseas: false, captain: true, note: "Captain (confirmed; signed to BBL|17). BBL|15: 10 games, bat pos 1, 2.1 overs/game of off-spin. Australia white-ball only; Australia have no ODIs or T20Is in the Dec-Jan window (the England white-ball series was in November), so he is fully available. Paine floated Short at 3 if needed." }, // 1
      { name: "Ben Stokes", role: "AR", overseas: true, efppm: 55, note: "FORM OVERRIDE: EFPPM set to 55 by hand. His 30-month window holds only 3 Hundred cameos from Aug 2024 (5–12 pts each), which computed to 28.7 and priced him at ₹1. Long-run T20: IPL 45 games at 69 pts, T20Is 41 at 54, Blast 24 at 77. 55 discounts that for age (35) and two-plus years of little T20. WATCH (not priced): Signed 1 Sep 2026 on a one-year deal for the FULL BBL|16 season including finals (cricket.com.au). He retired from international cricket (announced 28 Jun 2026, effective after the England-NZ series), so there are no national clashes. Watch item: a long injury history (hamstring surgery 2025, managed bowling workloads); only 5 T20s since the 2022 T20 World Cup final. Paine expects him to bowl as well. Marquee signing, the BBL's most expensive overseas player. Planned opener alongside Short ('made to open the batting in the Big Bash', Paine)." }, // 2
      { name: "Mackenzie Harvey", role: "WK", overseas: false, league: 9, note: "6 Dec 2026: cricket.com.au's 3 Dec list ALSO carries Harry Nielsen (keeper; 3 BBL|15 games) — not in this squad file; a possible rival for the gloves while Carey is away. Not priced. AVAILABILITY (likely): No availability issue of his own. Keeps wicket while Carey is on Test duty (Carey is the only specialist keeper on the list). Expected to make way when Carey returns for about 1 late-season game (in BBL|15 Harvey dropped out once Carey joined). Estimate 9. BBL|15: 6 games, bat pos 3, stand-in keeper. Honeyball's predicted XI has him at 3 (wk). If the Strikers sign a specialist keeper with their 17th list spot (for example Harry Nielsen, uncontracted, TBC), he could lose the gloves. See open_questions." }, // 3
      { name: "Liam Scott", role: "AR", overseas: false, note: "BBL|15: 10 games, bat pos 4, 1.3 overs/game. Signed to BBL|17. Likely to bowl more with Overton gone." }, // 4
      { name: "Jason Sangha", role: "BAT", overseas: false, note: "BBL|15: 8 games, bat pos 4, did not bowl. Honeyball has him at 5." }, // 5
      { name: "Mark Chapman", role: "BAT", overseas: true, league: 9, note: "SWEEP 1 Dec 2026: Finals at risk only if NZ recall him for the Sri Lanka T20Is from 26 Jan (squads not named; he is on a casual contract). Auckland still listed the hamstring on 27 Nov. AVAILABILITY (likely): Signed for the entire season (15 Sep 2026). He moved to a casual NZC contract specifically to play BBL|16, so the NZ v Sri Lanka ODIs (from Jan 16, Napier) should not take him away. Injury watch: he tore his left hamstring at the European T20 Premier League and missed NZ's home T20Is and ODIs v India (Oct 22-Nov 15). On 1 Nov an MRI said at least 2 more weeks of rehab, and Honeyball (22 Nov) still listed him as 'currently injured'. Estimate 9 (1-game haircut for a possible slow start). No return-to-play report found. Left-hander, bats 5 or 6 per Honeyball. Overseas slot 2 of 3." }, // 6
      { name: "Jerrssis Wadia", role: "AR", overseas: false, note: "BBL|15: 7 games, bat pos 8, 1.8 overs/game. Signed as a replacement player last season and since given a full contract (to BBL|17). Honeyball's #7. The most exposed XI spot: Harjas Singh or Thomas Kelly could take it for more batting." }, // 7
      { name: "Nathan McAndrew", role: "BOWL", overseas: false, note: "Signed from Sydney Thunder (10 seasons, 68 BBL wickets). Useful hitter (T20 SR ~160) but a front-line quick. New-ball group with Rauf and Stokes per cricket.com.au. History of back spasms, nothing current." }, // 8
      { name: "Henry Thornton", role: "BOWL", overseas: false, note: "BBL|15: only 3 games (2.5 overs/game, in the last XI). Given a one-year extension. With Overton, Hasan Ali and Wood gone, he moves up to a regular spot (Honeyball XI)." }, // 9
      { name: "Lloyd Pope", role: "BOWL", overseas: false, note: "WATCH (not priced): Speculative watch only: not in the NZ Test squad. A leg-spinner could be considered for the India tour (Jan 21) but no reporting links him to it. No estimate. BBL|15: 10 games, 3.6 overs/game, bat pos 10. Main spinner now that Shamsi has gone." }, // 10
      { name: "Haris Rauf", role: "BOWL", overseas: true, note: "UPDATE 6 Dec 2026: Zimbabwe reportedly pulled out of the January ODI series in Pakistan; Cricket Ireland says a revised schedule is being worked out, so the 20–24 Jan dates may move. Finals risk still open; no squad named. SWEEP 1 Dec 2026: WATCH (not priced): full season signed. CORRECTION — Pakistan DO play in the window: they host Ireland in ODIs on 20, 22 and 24 Jan in Lahore (Cricket Ireland, 26 Nov). If picked he misses EVERY BBL final; the league phase is unaffected. Squad not named. Older watch item: PCB has delayed or recalled his BBL clearance before." }, // 11
      { name: "Harjas Singh", role: "BAT", overseas: false, note: "Left-handed NSW batter (2024 U19 WC final top-scorer), recruited for 'strike power'. First choice if the Strikers want more batting over Wadia, or if a top-order batter is injured." }, // 12
      { name: "Alex Carey", role: "WK", overseas: false, league: 1, noFinals: true, note: "AVAILABILITY (likely): Named in Australia's 13-man squad for all four Tests v New Zealand. Australia v New Zealand Tests: 1st Perth Dec 9-13, 2nd Adelaide Dec 17-21, 3rd MCG Dec 26-30, 4th SCG Jan 4-8 (13-man squad named 27 Nov 2026 for the whole series). India tour follows: 1st Test Nagpur Jan 21 (5 Tests to Mar 3); McDonald said India prep camp (UAE/Bangalore, venue TBC) starts before the home summer ends; no warm-up games. Misses Strikers games 1-8 (Dec 16-Jan 6) for certain. Possible returns: Jan 9 (Launceston, the day after the SCG Test) and Jan 12 (Adelaide), before the India departure. Jan 16 is almost certainly gone. Range 0-2, estimate 1. In BBL|15 he played the last 3 games after the Ashes. Honeyball and cricketdream treat him as unavailable all summer. Signed to BBL|17. When he plays he keeps and opens or bats in the top 3 (last BBL|15 XI: Carey #1), taking Harvey's spot." }, // 13
      { name: "Tom Straker", role: "BOWL", overseas: false, note: "Seam bowler. Did not play BBL|15. First pace cover if Rauf, McAndrew or Thornton is injured." }, // 14
      { name: "Thomas Kelly", role: "BAT", overseas: false, note: "SA batter, at the Strikers since BBL|11. Did not play BBL|15." }, // 15
      { name: "Lachie Bangs", role: "AR", overseas: false, note: "Emerging all-rounder from the Strikers academy (2026 Top End T20 squad). New signing for BBL|16. Development pick." }, // 16
    ],
  },
  {
    name: "Brisbane Heat", short: "HEA", color: "#00B5E2",
    // XI: Squad = cricket.com.au BBL|16 tracker (26 Nov 2026): 18 contracted plus Bevon Jacobs (international replacement player); sportstralia matches it. The XI is the Heat's best side once Curran (from game 4) and Bartlett (from about game 8) are available. It is built from Honeyball's predicted line-up (28 Nov) and BBL|15 usage. Changes from BBL|15: Renshaw (10 games, bat 4) and Neser are in the Australian Test squad for all four NZ Tests. Khawaja (retired from internationals) and Labuschagne (dropped from Tests, 'fully available') play the full season for the first time. Munro, Shaheen, Zaman, Also
    players: [
      { name: "Usman Khawaja", role: "BAT", overseas: false, captain: true, note: "WATCH (not priced): No clash. He retired from international cricket after the Jan 2026 SCG Ashes Test and finished first-class cricket in March 2026. He re-signed for one year for a full BBL season. Note: he turns 40 on 18 Dec, and former coach Botha named him the prime designated-batter candidate (bats, does not field). CAPTAIN NOT CONFIRMED. Honeyball predicts Khawaja (c); cricket.com.au (16 Sep and 26 Nov) says the captaincy under new coach James Hopes is 'yet to be decided'. He led the Heat in the last 3 games of BBL|15 (3 games, bat pos 2)." }, // 1
      { name: "Tim Robinson", role: "BAT", overseas: true, note: "WATCH (not priced): Signed 'for the entire competition' (Hopes). Not NZC centrally contracted (casual). Speculative watch: NZ host Sri Lanka in ODIs from Jan 16 (Napier). If he is picked (3 ODIs to date), he could miss the Heat's last league game (Jan 17 v Thunder) and finals. NZ T20Is v SL only start Jan 26. 24-year-old Wellington batter, 31 T20Is. First BBL season. Opens with Khawaja (Honeyball)." }, // 2
      { name: "Nathan McSweeney", role: "BAT", overseas: false, note: "WATCH (not priced): Speculative watch: not in the NZ Test squad. One extra player (likely a batter or all-rounder) is to be added after the Shield round of Dec 3-7, and he is also a possible India-tour fringe pick. No reporting links him to either. No estimate. BBL|15: 7 games, bat pos 3, part-time off-spin (0.4 overs/game). Contracted to BBL|16. Wikipedia lists him as captain, but that is unverified." }, // 3
      { name: "Marnus Labuschagne", role: "BAT", overseas: false, note: "WATCH (not priced): Dropped from the Test team (Bailey confirmed he will not be considered for the NZ series). Re-signed and 'set to be available for the entire season, the first time in his career' (cricket.com.au, Honeyball 17 Nov). Speculative watch: Bailey said the door 'could reopen' for the India tour (1st Test Jan 21). A recall would likely cost the Jan 17 game and possibly Jan 10. BBL|15: only 3 games (bat 7, 1.7 overs/game of leg-spin). Expected in the top 5 now (Honeyball #5 with Jacobs at 4 early). Part-time bowler, so listed as BAT." }, // 4
      { name: "Max Bryant", role: "BAT", overseas: false, note: "BBL|15: 10 games, bat pos 5. Signed to BBL|18." }, // 5
      { name: "Tom Curran", role: "AR", overseas: true, league: 7, note: "AVAILABILITY (confirmed): Misses the first 3 matches (Dec 15 v Sixers, Dec 17 at Hurricanes, Dec 21 at Stars) for family reasons. He joins before the Boxing Day game (Dec 26 at the SCG). Bevon Jacobs covers him for exactly those 3 games. No England duty expected (not in England's red-ball plans). Signed from the Stars on a one-year deal. Honeyball: bats around 6-7 and bowls key overs. 72 BBL wickets." }, // 6
      { name: "Jack Wildermuth", role: "AR", overseas: false, note: "BBL|15: 10 games, opened (median pos 2), 2.7 overs/game. Honeyball: 'no longer opens'. Bats about 7 and is the 5th bowler. Certain to play early while Curran is absent. Contracted to BBL|16." }, // 7
      { name: "Jimmy Peirson", role: "WK", overseas: false, note: "Wicketkeeper. BBL|15: 10 games, bat pos 7. 13th Heat season. Honeyball predicts him as the DESIGNATED FIELDER (keeps but does not bat) with Khawaja as designated batter. If so, he earns only fielding points. Traditional model shown (bats about 7-8)." }, // 8
      { name: "Matt Kuhnemann", role: "BOWL", overseas: false, league: 8, noFinals: true, note: "AVAILABILITY (likely): Not in the NZ Test squad (edged out by Rocchiccioli after touring SA in October). McDonald names him as 'in the calculations for India', and says India-bound players outside the home Tests may skip some BBL games for subcontinent prep that starts before the home summer ends. Australia v New Zealand Tests: 1st Perth Dec 9-13, 2nd Adelaide Dec 17-21, 3rd MCG Dec 26-30, 4th SCG Jan 4-8 (13-man squad named 27 Nov 2026 for the whole series). India tour follows: 1st Test Nagpur Jan 21 (5 Tests to Mar 3); McDonald said India prep camp (UAE/Bangalore, venue TBC) starts before the home summer ends; no warm-up games. Plays games 1-7 (to Jan 4). Jan 8 and Jan 10 are at risk, and Jan 17 is likely lost if picked. Estimate 8 (range 7-10). Small chance he is added to the Test squad for the SCG Test. BBL|15: 9 games, 4.0 overs/game. Signed to BBL|18. Lead spinner." }, // 9
      { name: "Spencer Johnson", role: "BOWL", overseas: false, note: "WATCH (not priced): Speculative: Honeyball reports a 'minor calf issue' but says he 'should be good to go' (no other source found). He missed all of BBL|15 with a back stress fracture and has since played for Australia (named in the Sept ODI squad). No Australian white-ball cricket in the window. No estimate. Left-arm quick, signed to BBL|17. Leads the attack early while Bartlett is out." }, // 10
      { name: "Xavier Bartlett", role: "BOWL", overseas: false, league: 3, note: "AVAILABILITY (likely): Arthroscopic surgery on his left knee (CA statement, about 25 Nov 2026) after hurting it fielding in the 3rd ODI v England in Hobart. Rehab 4-6 weeks. The Heat 'hope he returns for KFC BBL games later in January'. Honeyball expects him to miss at least the first 5 games (to Dec 28). Estimate 3 (Jan 8, 10, 17), range 2-5. Extra speculative risk: if fit, he is a fringe India-tour pace option, which would cost Jan 17. BBL|15: 10 games, 4.2 overs/game, bat pos 8. Signed to BBL|18. Walks back into the XI when fit." }, // 11
      { name: "Oli Patterson", role: "BOWL", overseas: false, cover: 6, note: "AVAILABILITY (likely): Selection-derived: covers Bartlett's absence. Plays games 1-3 (both he and Balkin are in Honeyball's XI) and most likely continues until Bartlett returns (about game 8). Estimate 6. BBL|15: 3 games, 3.4 overs/game. Honeyball: has not missed a Queensland 50-over game this season and is 'likely to play'." }, // 12
      { name: "Bevon Jacobs", role: "BAT", overseas: true, league: 3, cover: 3, noFinals: true, note: "AVAILABILITY (confirmed): International replacement player for Curran for the opening 3 matches only (Dec 15, 17, 21), on leave from Auckland. Bats about 4 in those games (Honeyball). Leaves the XI once Curran arrives. No confirmation he stays on the list after that. NZ T20I batter. In the XI for games 1-3 only." }, // 13
      { name: "Tom Balkin", role: "BOWL", overseas: false, cover: 3, note: "AVAILABILITY (likely): Selection-derived: in Honeyball's XI for the early games as a death-overs option while Curran and Bartlett are out. Likely loses his spot once Curran returns (game 4). Estimate 3. BBL|15: 5 games, 3.0 overs/game, bat 11. Contracted to BBL|16." }, // 14
      { name: "Michael Neser", role: "BOWL", overseas: false, league: 2, noFinals: true, note: "AVAILABILITY (likely): In Australia's 13-man Test squad for all four NZ Tests as the 5th quick. Australia v New Zealand Tests: 1st Perth Dec 9-13, 2nd Adelaide Dec 17-21, 3rd MCG Dec 26-30, 4th SCG Jan 4-8 (13-man squad named 27 Nov 2026 for the whole series). India tour follows: 1st Test Nagpur Jan 21 (5 Tests to Mar 3); McDonald said India prep camp (UAE/Bangalore, venue TBC) starts before the home summer ends; no warm-up games. Realistic BBL windows: Jan 10 at Renegades and Jan 17 v Thunder, unless picked for India (seam is less needed there). Honeyball says he 'may be released at times', so there is upside if the selectors free him between Tests (Dec 15 or Dec 21 games). Estimate 2, range 0-4. Mirrors BBL|15, when he played 2 late games after the Ashes. Signed to BBL|17. Walks into the XI when available (bats 8, bowls 4). Listed BOWL because he bats 8 in this side." }, // 15
      { name: "Hugh Weibgen", role: "BAT", overseas: false, note: "BBL|15: 7 games, bat pos 6. Honeyball: 'likely to be squeezed out'. First batting cover, and the likely beneficiary if the Heat use a designated batter and fielder." }, // 16
      { name: "Matthew Renshaw", role: "BAT", overseas: false, league: 1, noFinals: true, note: "AVAILABILITY (likely): In Australia's Test squad for all four NZ Tests (may bat in the middle order if Clayton opens). Australia v New Zealand Tests: 1st Perth Dec 9-13, 2nd Adelaide Dec 17-21, 3rd MCG Dec 26-30, 4th SCG Jan 4-8 (13-man squad named 27 Nov 2026 for the whole series). India tour follows: 1st Test Nagpur Jan 21 (5 Tests to Mar 3); McDonald said India prep camp (UAE/Bangalore, venue TBC) starts before the home summer ends; no warm-up games. Also named by McDonald as an India-tour candidate. Only realistic BBL window: Jan 10 at Renegades (Junction Oval). Jan 17 is almost certainly lost to India departure. Estimate 1, range 0-2. Honeyball treats him as unavailable all season. BBL|15: 10 games, bat pos 4, 1.4 overs/game of part-time off-spin. Signed to BBL|17. Straight back into the top 4 if he plays." }, // 17
      { name: "Lachlan Hearne", role: "BAT", overseas: false, note: "BBL|15: 2 games, bat pos 3. Contracted to BBL|16. Depth batter." }, // 18
      { name: "Callum Vidler", role: "BOWL", overseas: false, note: "WATCH (not priced): Coming back from a back stress fracture (missed all of BBL|15). Bowling off a full run since July, focusing on white-ball cricket before the new year, and targeting his Heat debut this summer. Behind several quicks. No estimate. Young Queensland quick, contracted to BBL|16." }, // 19
    ],
  },
  {
    name: "Hobart Hurricanes", short: "HUR", color: "#674398",
    // XI: Starting point: the BBL|15 XI was Owen, Ward, Webster, McDermott, Chaudhary, Wade, Jordan/Rehan, Prestwidge, Rishad, Meredith, Stanlake/Ellis. Out: Wade (retired, keeper), Chris Jordan (to Sixers), Rehan Ahmed (overseas, not re-signed), Mac Wright (free agent). In: Shai Hope (WK, full season), Adam Zampa, Nick Hobson (finisher, replaces Wade). Jake Weatherald is now available because he is not in the NZ Test squad. Hope keeps and opens with Owen (he has opened in 42 of 68 T20I innings). Weatherald bats 3, McDermott 4, David 5, Chaudhary 6, Hobson 7. Bowling: Ellis, Meredith, Zampa and Rishad (
    players: [
      { name: "Mitchell Owen", role: "AR", overseas: false, note: "WATCH (not priced): Played Australia's 5 T20Is v England (21 Nov-2 Dec). Australia have no white-ball cricket from 12 Dec to 17 Jan (NZ Tests, then India Tests), so there is no national clash. Fit; his hamstring strain was in Nov 2025. Opener. BBL|15: 12 games, median bat pos 1, 0.9 ov/game (medium pace). Contracted to BBL|17." }, // 1
      { name: "Shai Hope", role: "WK", overseas: true, note: "WATCH (not priced): Signed for the FULL BBL|16 season (club, cricket.com.au, 28 Sep). West Indies have no men's series 12 Dec-17 Jan. He is not in any ILT20 2026-27 squad; in BBL|14 he left after 5 games for ILT20. Honeyball's 25 Nov injury tracker says he was 'rested' after a long three-format run. That is not an injury. Replaces the retired Matthew Wade as keeper. Has opened in 42 of 68 T20I innings; cricket.com.au calls him Owen's 'potential partner at the top'." }, // 2
      { name: "Jake Weatherald", role: "BAT", overseas: false, league: 4, noFinals: true, note: "AVAILABILITY (confirmed 6 Dec 2026): ADDED to the Test squad as the 14th man for all four NZ Tests (expected 12th man in Perth; France24/WION). Hurricanes games inside Test dates (17, 20, 29 Dec, 5 Jan) are lost; 24 Dec and 1 Jan fall between Tests but a squad member is unlikely to be released. Back for 9 and 12 Jan; now a strong India-tour pick, so 14/17 Jan and the finals are at risk. Estimate 4, no finals. Webster covers. OLDER: Left out of the 13-man Test squad for the NZ series (named 27 Nov). He is still one of four candidates (with Connolly, Webster and Konstas) for the ONE extra spot to be named after Shield round 6 (3-6 Dec); that player would probably be on standby. Australia tour India for 5 Tests from 21 Jan 2027 (1st Test Nagpur); reports say no warm-up game, so the squad probably flies out around 14-16 Jan, which would cost the last 1-2 HUR games (14 Jan at MCG, 17 Jan v Sixers). Base case if not picked: available for all 10. As standby 14th man for the NZ Tests: ~4-6. If picked for India only: ~8. Signed for BBL|15 but played 0 games (Ashes). Ex-Strikers opener; strong Shield start this season. Most likely No.3 behind Owen and Hope." }, // 3
      { name: "Ben McDermott", role: "BAT", overseas: false, league: 9, note: "SWEEP 1 Dec 2026: estimate revised 8 → 9 (range 8–10) after a second fitness check: back (two bulged discs) plus appendix removal. AVAILABILITY (likely): INJURED, racing the clock for the 17 Dec opener v Heat. He has two bulged discs with back spasms; an epidural didn't help. He was then withdrawn from Tasmania's Shield game with appendicitis. On 28 Nov he said: 'I'm not 100 per cent; I only started full gym today and haven't hit a ball yet.' Our estimate: he misses ~2 early games, with back recurrence a risk all season. Cover: Tim Ward / Beau Webster. Sources: cricket.com.au 27-28 Nov, Honeyball 28 Nov. BBL|15: 12 games, median pos 4. Shield form strong (128, 77). A natural designated-batter (bat-only) candidate given his back." }, // 4
      { name: "Tim David", role: "BAT", overseas: false, note: "WATCH (not priced): Played Australia's T20Is v England, which ended 2 Dec. No Australian white-ball cricket in the BBL window. He is chasing an ODI World Cup spot but has no ODIs in the window. Watch: he missed most of BBL|15 with a grade-2 hamstring strain from Boxing Day 2025. Contracted to the end of BBL|16. Not in ILT20. BBL|15: only 4 games (hamstring), median pos 5." }, // 5
      { name: "Nikhil Chaudhary", role: "AR", overseas: false, note: "WATCH (not priced): In Australia's T20I squad v England (ended 2 Dec). No clash in the BBL window. Bats 5-6, bowls leg-spin. BBL|15: 12 games, median pos 5, 0.8 ov/game. Contracted to BBL|17." }, // 6
      { name: "Nick Hobson", role: "BAT", overseas: false, note: "Joined from Scorchers on a 2-year deal as the finisher to replace Wade. BBL|15 (Scorchers): 7 games." }, // 7
      { name: "Nathan Ellis", role: "BOWL", overseas: false, captain: true, league: 9, note: "SWEEP 1 Dec 2026: estimate revised 8 → 9 (range 8–10) after a second fitness check: still a side strain, not bowling as of 27 Nov. AVAILABILITY (likely): INJURED: side strain from the 2nd ODI in Johannesburg in late September. He had a setback ~3 weeks before 27 Nov. As of 27 Nov he was running but NOT yet bowling and called himself 'no guarantee' for the 17 Dec opener v Heat. Quote: 'I'm not going to jeopardise the back half to be ready for the front half.' Likely misses game 1 and possibly game 2 (20 Dec at Perth). Cover: Billy Stanlake, then Will Prestwidge. Also missed the BBL|15 finals (hamstring). Sources: cricket.com.au 19 & 27 Nov, Honeyball 27 Nov. Captain. BBL|15: 9 games, 3.9 ov/game, bats 9." }, // 8
      { name: "Adam Zampa", role: "BOWL", overseas: false, note: "WATCH (not priced): Named in Australia's T20I squad v England (ended 2 Dec). He sat out the 18 Nov ODI in Hobart; no reason was reported. No clash in the BBL window. Joined from Renegades on a 2-year deal. BBL|15 (Renegades): only 4 games, 3.6 ov/game." }, // 9
      { name: "Rishad Hossain", role: "BOWL", overseas: true, league: 8, noFinals: true, note: "SWEEP 1 Dec 2026: AVAILABILITY (confirmed): available for the FIRST EIGHT games only (cricket.com.au, 15 Oct). He is in Sunrisers Eastern Cape's SA20 2027 squad and they open 17 Jan, so he misses HUR's 14 Jan and 17 Jan games and all finals. Bangladesh's tour of South Africa ends 13 Dec, four days before HUR's opener, so the start is fine. BPL 2026-27 is not being held." }, // 10
      { name: "Riley Meredith", role: "BOWL", overseas: false, note: "WATCH (not priced): Added to Australia's T20I squad v England on 19 Nov; series ended 2 Dec. No clash. BBL|15: 12 games, 3.5 ov/game. Contracted to BBL|17." }, // 11
      { name: "Beau Webster", role: "AR", overseas: false, cover: 6, note: "AVAILABILITY (6 Dec 2026): NOT picked for the Test squad (Weatherald got the 14th spot), so he is free for BBL|16 and the natural replacement at 3 while Weatherald is away (he batted 3 in BBL|15). Floor of 6 games. India-tour risk from ~14 Jan remains. OLDER: Left out of the NZ Test squad (27 Nov), which frees him for the start of BBL|16. He is named as one of the candidates for the ONE extra Test spot after Shield round 6 (3-6 Dec); if he is picked as standby, expect ~3-5 games. He played No.7 in Australia's recent Tests in South Africa, so he is a live India-tour candidate. Australia tour India for 5 Tests from 21 Jan 2027 (1st Test Nagpur); reports say no warm-up game, so the squad probably flies out around 14-16 Jan, which would cost the last 1-2 HUR games (14 Jan at MCG, 17 Jan v Sixers). Base case if overlooked for both: available for all 10. BBL|15: 5 games, median pos 3, 0.8 ov/game. First in if McDermott is out (likely game 1) or the side wants a 5th seam option. Could displace Hobson or Weatherald." }, // 12
      { name: "Billy Stanlake", role: "BOWL", overseas: false, note: "WATCH (not priced): In Australia's T20I squad v England (ended 2 Dec). No clash. Like-for-like cover for Ellis, so likely to play the first 1-2 games. BBL|15: 5 games, 3.0 ov/game." }, // 13
      { name: "Tim Ward", role: "BAT", overseas: false, note: "BBL|15: 10 games, opened (median pos 2). Squeezed out by Hope and Weatherald. Cover for McDermott and the top order. 1-year deal." }, // 14
      { name: "Will Prestwidge", role: "BOWL", overseas: false, note: "Seam-bowling allrounder who batted 8 in BBL|15 (3 games, 1.5 ov/game), so listed as BOWL under the top-7 rule. Signed a 2-year extension." }, // 15
      { name: "Marcus Bean", role: "BOWL", overseas: false, note: "Tasmanian left-arm quick. 1-year deal. No BBL|15 games." }, // 16
      { name: "Iain Carlisle", role: "BOWL", overseas: false, note: "Tasmanian quick. 1-year deal. No BBL|15 games." }, // 17
    ],
  },
  {
    name: "Melbourne Renegades", short: "REN", color: "#E4002B",
    // XI: Starting point: the BBL|15 XI was Brown, Seifert, Rizwan, JFM, Peake/Jewell, Hassan Khan, Sutherland, Elliott, Sandhu, Behrendorff, Zampa/Stow. Out: Seifert (Sixers), Rizwan, Hassan Khan, Zampa (Hurricanes), O'Neill (Sixers), Tye (retired), Salzmann (Thunder), Spoors, and Sandhu (out of contract, not re-signed). Behrendorff is out for the season and Peake (ankle infection) is likely out too. In: Bairstow (WK, full season), Bracewell (full season), Mustafizur (Behrendorff's replacement, misses game 1), Chris Lynn, Ben Manenti, Matt Hennig, Michael Archer. Tom Rogers is back from shoulder surger
    players: [
      { name: "Josh Brown", role: "BAT", overseas: false, note: "Opener. BBL|15: all 10 games, median pos 1. Re-signed to BBL|17." }, // 1
      { name: "Jonny Bairstow", role: "WK", overseas: true, note: "WATCH (not priced): Club and cricinfo: available for the FULL season from the 12 Dec Chennai opener. He withdrew from MI Emirates (ILT20) to play the whole BBL. No England duty: he is not in England's white-ball or South Africa Test squads. Will keep wicket (coach Luke Ronchi). Opens with Brown. First BBL stint." }, // 2
      { name: "Chris Lynn", role: "BAT", overseas: false, note: "WATCH (not priced): Signed 25 Nov on a 1-year deal, committed to the full season. He has not played professionally since a 1-month ECB anti-doping ban (recreational drug, T20 Blast, Aug 2026). Not in any ILT20 squad. Joined from Strikers (BBL|15: 10 games, opened). He has said he wants the new designated-batter role (bats only, doesn't field), and Honeyball's predicted XI uses him that way at No.3." }, // 3
      { name: "Jake Fraser-McGurk", role: "BAT", overseas: false, note: "WATCH (not priced): Back in Australia's T20I squad v England (ended 2 Dec). No clash. Contracted to BBL|17. BBL|15: 10 games, median pos 4." }, // 4
      { name: "Caleb Jewell", role: "BAT", overseas: false, note: "Takes the No.5 spot because Ollie Peake (injured) is out. BBL|15: 3 games at No.5, and in the last XI. Harry Dixon is the alternative." }, // 5
      { name: "Michael Bracewell", role: "AR", overseas: true, note: "SWEEP 1 Dec 2026: WATCH (not priced): moved from an NZC central contract to a casual one specifically to play the whole BBL|16 (club, 6 Oct; cricket.com.au). NZ v Sri Lanka starts with ODIs on 16 Jan (not Tests); on a casual deal he is not expected to be recalled. Not in ILT20 or SA20. Left-hand bat, off-spin." }, // 6
      { name: "Will Sutherland", role: "AR", overseas: false, captain: true, note: "Captain. BBL|15: 10 games, median pos 7, 3.1 ov/game. Not in the Test squad; no national clash. Contracted to BBL|17." }, // 7
      { name: "Ben Manenti", role: "AR", overseas: false, note: "Off-spinning allrounder from Sixers (BBL|15: 6 games). Maiden Shield 100 for SA. Honeyball says he may rotate with Stow/Archer." }, // 8
      { name: "Tom Rogers", role: "BOWL", overseas: false, csid: "1b04e02b", note: "SWEEP 1 Dec 2026: WATCH (not priced): missed all of BBL|15 after shoulder surgery; plays his state cricket for Tasmania (an earlier note said Victoria — wrong) and is 'expected to return' (cricket.com.au, 22 Oct). No current injury reported. Seamer, born 1994. Cricsheet 'TS Rogers' — NOT the Stars' Tom Rogers." }, // 9
      { name: "Brendan Doggett", role: "BOWL", overseas: false, note: "WATCH (not priced): Played Ashes Tests in 2025-26 but is NOT in the NZ Test squad. Very small chance of an India-tour call (squad leaves mid-Jan, which would cost the 13 & 16 Jan games). Speculative; no estimate. Moves into the XI because Gurinder Sandhu (BBL|15's joint-leading wicket-taker) was NOT re-signed. Honeyball: 'next in line'. BBL|15: 3 games, 3.2 ov/game." }, // 10
      { name: "Mustafizur Rahman", role: "BOWL", overseas: true, league: 9, note: "AVAILABILITY (likely): CONFIRMED to miss game 1 (Chennai v Scorchers, 12 Dec) because of ILT20 commitments with Dubai Capitals (ILT20 runs 21 Nov-20 Dec, final in Dubai). He is also in Bangladesh's ODI squad in South Africa (1-7 Dec; T20Is 10-13 Dec, squad unconfirmed). Club expects him from game 2 (22 Dec v Sixers at SCG), depending on Dubai Capitals' run. BPL 2026-27 is cancelled, so no January pull. Sam Elliott covers game 1. Sources: ESPNcricinfo 4 Nov, cricket.com.au 26 Nov, TBS News. Signed (Nov) as the season-long replacement for Jason Behrendorff (injured), and fills the 3rd overseas slot. Death-bowling specialist. First BBL." }, // 11
      { name: "Sam Elliott", role: "BOWL", overseas: false, note: "Pace bowler who bats 8 (BBL|15: 4 games, 2.3 ov/game, 4-28 v Scorchers). First full contract after two seasons as a local replacement. Likely plays game 1 in Mustafizur's place and is first pace cover. Back from a hand injury (Honeyball 25 Nov)." }, // 12
      { name: "Callum Stow", role: "BOWL", overseas: false, note: "Left-arm wrist-spinner (BBL|15: 4 games, 3.0 ov/game, bats 11). Rotates with Manenti. 1-year deal." }, // 13
      { name: "Harry Dixon", role: "BAT", overseas: false, note: "Young opener (BBL|15: 1 game). First batting cover if Jewell is not preferred or a top-order batter is injured." }, // 14
      { name: "Michael Archer", role: "BOWL", overseas: false, note: "Leg-spinner. A local replacement in the last game of BBL|15, now on a first full contract (1 year)." }, // 15
      { name: "Matt Hennig", role: "BOWL", overseas: false, note: "Victorian fast bowler, maiden BBL deal (17 Nov). Took two 3-wicket overs in one One-Day Cup game." }, // 16
      { name: "Ollie Peake", role: "BAT", overseas: false, league: 1, noFinals: true, note: "UPDATE 2 Dec 2026 (Honeyball, Victoria coach Chris Rogers): cleared of infection — the problem was loose metalwork from an old injury. Still misses the bulk of BBL|16, but there is now hope he returns 'towards the back-end of BBL'. Estimate raised 0 → 1 league game. OLDER: AVAILABILITY (likely): INJURED: infection in his left ankle related to old surgery. Metalwork is being removed surgically (late Nov), and more than one round of surgery is possible. Honeyball (25 Nov) says the club 'appears set to be without' him for BBL|16. Victoria: timeline to be assessed after the procedure. A late-season return is possible but unlikely. No replacement announced as of 1 Dec. Caleb Jewell / Harry Dixon cover. Would be first-choice No.5 when fit (BBL|15: 6 games, 165 runs). Played an ODI for Australia in Nov 2026. Contracted to BBL|17." }, // 17
      { name: "Jason Behrendorff", role: "BOWL", overseas: false, league: 0, noFinals: true, note: "AVAILABILITY (confirmed): RULED OUT of all of BBL|16 after shoulder surgery (cricket.com.au, 22 Oct). Mustafizur Rahman signed as his replacement. Still contracted to BBL|17. BBL|15: 8 games." }, // 18
    ],
  },
  {
    name: "Melbourne Stars", short: "STA", color: "#00A651",
    // XI: Baseline is the last BBL|15 XI (Rogers, Harper, Clarke, Stoinis, Maxwell, Cartwright, Kellaway, Curran, Swepson, Rauf, Siddle). Clarke, Curran and Rauf have gone. Allen replaces Clarke as opener, Jamie Overton replaces Curran, Craig Overton and Murphy replace Rauf, and Rogers drops to the bench. This XI matches both independent previews (Honeyball 4 Nov; SCPlaybook 30 Nov), apart from Allen/Harper order and Murphy vs Hatcher at #10. All 3 list overseas (Allen, J Overton, C Overton) fit inside the cap of 3 overseas in a playing XI. That cap has applied since BBL|10, and no BBL|16 change was fou
    players: [
      { name: "Finn Allen", role: "BAT", overseas: true, league: 9, note: "AVAILABILITY (likely): ILT20 2026 (season 5) runs 21 Nov-20 Dec 2026 in the UAE: league ends 14 Dec; Qualifier 1 16 Dec (Dubai), Eliminator 17 Dec (Dubai), Qualifier 2 18 Dec (Sharjah), Final 20 Dec (Dubai). Any player whose team makes the top 4 cannot realistically play the Stars' opener v Strikers, Fri 18 Dec, MCG; a team that reaches the final also costs him Mon 21 Dec v Heat, Junction Oval. No source says he will leave the ILT20 before the playoffs. Honeyball (4 Nov) flagged that Allen and Craig Overton need to arrive in time for Round 1. Allen plays for Abu Dhabi Knight Riders, who were 3rd at 2-2 (NRR +0.101) on the ESPN table on about 1 Dec. If ADKR make the playoffs (decided 14 Dec) he misses Dec 18 (9 games), or Dec 18 and Dec 21 if they reach the final (8). If they miss out he plays all 10. Tom Rogers is the like-for-like opener cover. NZ: Allen is on a casual NZC deal. NZ v Sri Lanka ODIs start 16 Jan (Napier), the same day as the Stars' last game, and the T20Is are late Jan. Selection for the ODIs is a small extra risk to Jan 14/16 (speculative). Joined from the Scorchers on a 3-year deal (to BBL|16-18). He was BBL|15's top run-scorer with 466 runs at 42.36 for SCO, where he batted at #2. He replaces Joe Clarke (uncontracted) as opener." }, // 1
      { name: "Sam Harper", role: "WK", overseas: false, note: "Played all 11 BBL|15 games as wicketkeeper and opener (median batting position 2). He was in Australia's T20I squad v England, which finished 2 Dec, so there is no clash. Contracted to BBL|17." }, // 2
      { name: "Campbell Kellaway", role: "BAT", overseas: false, note: "Played all 11 BBL|15 games (median batting position 3, 0.2 overs a game). Honeyball and SCPlaybook both pick him at #3 ahead of Tom Rogers. Contracted to BBL|17." }, // 3
      { name: "Marcus Stoinis", role: "AR", overseas: false, captain: true, league: 9, note: "AVAILABILITY (likely): ILT20 2026 (season 5) runs 21 Nov-20 Dec 2026 in the UAE: league ends 14 Dec; Qualifier 1 16 Dec (Dubai), Eliminator 17 Dec (Dubai), Qualifier 2 18 Dec (Sharjah), Final 20 Dec (Dubai). Any player whose team makes the top 4 cannot realistically play the Stars' opener v Strikers, Fri 18 Dec, MCG; a team that reaches the final also costs him Mon 21 Dec v Heat, Junction Oval. No source says he will leave the ILT20 before the playoffs. Honeyball (4 Nov) flagged that Allen and Craig Overton need to arrive in time for Round 1. Stoinis plays for Dubai Capitals, who were 4th at 2-2 (NRR -0.737) on about 1 Dec. If DC make the top 4 he misses Dec 18 (and Dec 21 if they reach the final). If they miss out he plays all 10. This is roughly a coin flip, so the estimate is the expected value rounded down. Maxwell would likely captain in his absence, and Blake Macdonald or Tom Rogers would come in. He was not in Australia's England T20I squad, so there is no national clash. Captain (cricket.com.au tracker, 26 Nov). In BBL|15 he played 11 games, median batting position 5, 3.0 overs a game. The final year of his 3-year deal." }, // 4
      { name: "Glenn Maxwell", role: "AR", overseas: false, note: "WATCH (not priced): He retired from T20Is (and List A) on 2 Nov 2026, so there is no national duty. Knee: he said he would do 'eight weeks of solid rehab' (after considering a knee injection) to be ready for the BBL. The rehab began around late Oct or early Nov, so it is borderline for the 18 Dec opener. No fitness update since 3 Nov was found. He may bowl less than last season (1.7 overs a game). Watch item only: assume 10 unless he is ruled out of round 1. Contracted to 2027-28. In BBL|15 he played 11 games, median batting position 5." }, // 5
      { name: "Hilton Cartwright", role: "BAT", overseas: false, note: "Played all 11 BBL|15 games (median batting position 6, did not bowl). Contracted to BBL|17." }, // 6
      { name: "Jamie Overton", role: "AR", overseas: true, league: 6, noFinals: true, note: "SWEEP 1 Dec 2026: Also in Joburg Super Kings' SA20 2027 squad (open 18 Jan) → no finals. AVAILABILITY (likely): England duty: he was in England's ODI and T20I squads for the tour of Australia (13 Nov-2 Dec). England play 3 ODIs in South Africa on 10 Jan (Paarl), 13 Jan and 15 Jan (Bloemfontein). The ODI squad is not yet named but he is a near-certain pick. cricket.com.au (13 Sep): 'understood he has committed to at least six BBL|16 fixtures'. That covers Stars games 1-6 (Dec 18, 21, 26, 29, 31, Jan 4). He then likely misses Jan 7?, 11, 14 and 16, so 6 games (7 if he plays Jan 7). SA20 (Joburg Super Kings) starts 17 Jan, after the league stage. Cover: Mark Steketee or Liam Hatcher, or the Stars may sign a replacement overseas player for national duty (cricket.com.au says the club can). Joined from Adelaide Strikers (one-year deal). Bats about 7 and bowls 4 overs. Took 16 BBL|13 wickets and 14 in BBL|14." }, // 7
      { name: "Craig Overton", role: "BOWL", overseas: true, noFinals: true, note: "SWEEP 1 Dec 2026: AVAILABILITY (likely, finals only): in Sunrisers Eastern Cape's SA20 2027 squad — they open 17 Jan, the day after the Stars' last league game (16 Jan), so he is expected to miss the finals. League games: WATCH only — he is at the ILT20 with Sharjah Warriorz (5th, played 2 of 4), so a Sharjah playoff run could cost 18 Dec; and if he leaves early for SA20 he could miss 14/16 Jan. No club statement on either." }, // 8
      { name: "Mitch Swepson", role: "BOWL", overseas: false, note: "Played all 11 BBL|15 games (3.2 overs a game). Leg-spinner, contracted to BBL|17." }, // 9
      { name: "Todd Murphy", role: "BOWL", overseas: false, league: 8, noFinals: true, note: "AVAILABILITY (likely): He is not in Australia's squad for the 1st Test v NZ (Perth, 9-13 Dec). Rocchiccioli was picked and Lyon dropped. India Test tour: 5 Tests starting 21 Jan in Nagpur, with no warm-up. cricket.com.au (4 Sep) says his availability for the second half of BBL|16 depends on India selection. McDonald (Aug) said CA is exploring a pre-tour camp and that some players may skip part of the BBL, and he named Murphy as a contender. If picked (likely: nationally contracted, Lyon dropped) he probably leaves before the Stars' Jan 14 and Jan 16 games (8), or before Jan 11 too if there is a camp (7). He could also be added as a second spinner for the SCG Test (4-8 Jan), which would cost the Jan 4 and Jan 7 games (speculative). If he is absent, Hatcher or Steketee plays and Maxwell bowls more spin. Joined from the Sydney Sixers on a one-year deal. Victorian off-spinner. Honeyball has him or Hatcher at #10, depending on conditions." }, // 10
      { name: "Peter Siddle", role: "BOWL", overseas: false, note: "Aged 42. Played all 11 BBL|15 games (3.5 overs a game). Re-signed for one year. He is NSW bowling coach in 2026-27 but stays on the Stars' list, and no clash has been reported." }, // 11
      { name: "Tom Rogers", role: "BAT", overseas: false, csid: "7f232d46", note: "The young opener (cricsheet 'TF Rogers'): 10 BBL|15 games at #2, did not bowl. Displaced by Allen. First batting reserve, and the opener if Allen or Stoinis is held up at the ILT20 on Dec 18. The cricket.com.au tracker also lists a 'Tom Rogers' at the Renegades, which looks like the fast bowler of the same name. Treat as a different player." }, // 12
      { name: "Mark Steketee", role: "BOWL", overseas: false, cover: 3, note: "PRICED ON ~3 GAMES (6 Dec 2026): first pace reserve, so he should come in for Jamie Overton's last 4 league games (Overton committed to 6, then England ODIs + SA20); also in line if Murphy leaves for India (~14 Jan) or Craig Overton is held at the ILT20 (18 Dec). Shaded to 3 for fitness and for Hatcher / a replacement overseas signing. OLDER: He missed all of BBL|15 after a hamstring recurrence. He has re-signed, but his current match fitness could not be verified (web search budget ran out). First pace reserve. He was the Stars' top wicket-taker in BBL|14 (15 wickets). Likely to play from about Jan 7 when Jamie Overton leaves, and on Dec 18 if Craig Overton is held up at the ILT20." }, // 13
      { name: "Liam Hatcher", role: "BOWL", overseas: false, note: "Played 1 BBL|15 game (3.3 overs). Honeyball names him as Murphy's conditions-based alternative at #10." }, // 14
      { name: "Blake Macdonald", role: "BAT", overseas: false, note: "Played 5 BBL|15 games (median batting position 5). Middle-order cover." }, // 15
      { name: "Austin Anlezark", role: "BOWL", overseas: false, note: "Young Victorian right-arm fast-medium bowler (born 2005). No BBL|15 appearances in the cricsheet data." }, // 16
      { name: "Tom Whitney", role: "BOWL", overseas: false, note: "Right-arm pace bowler, a new addition to the list. No BBL|15 appearances for STA." }, // 17
    ],
  },
  {
    name: "Perth Scorchers", short: "SCO", color: "#F47920",
    // XI: Baseline is the last BBL|15 XI (Marsh, Allen, Hardie, Inglis, Turner, Connolly, Evans, Richardson, Couch, Payne, Beardman). Allen, Inglis (unsigned, in the Test squad), Evans and Payne (both uncontracted) and Hobson have gone. Crawley replaces Allen as opener and Donald (WK) fills the Inglis/Evans middle-order slot. Harrison (wrist-spin) plus Agar give two spinners, as Honeyball predicts. Morris, back after missing all of BBL|15, and Beardman lead the pace with Richardson. All 3 list overseas (Crawley, Donald, Harrison) fit inside the cap of 3 overseas in an XI (in force since BBL|10, no BBL|1
    players: [
      { name: "Zak Crawley", role: "BAT", overseas: true, note: "One-year deal with 'full availability including finals' (cricket.com.au, 29 Sep). He was dropped from England's Test side after the 2025-26 Ashes and is not in the SA Test squad (named 9 Nov) or any England squad, so no clash. He replaces Finn Allen. He played 6 games for SCO in BBL|13." }, // 1
      { name: "Mitch Marsh", role: "BAT", overseas: false, note: "Opened in all 12 BBL|15 games (median batting position 1, 0 overs). Contracted to BBL|17. He captained Australia in the England T20Is (ended 2 Dec) and is not in the Test squad. Wikipedia's SA20 2027 page lists him at Sunrisers Eastern Cape, but SA20 starts 17 Jan, after the league stage, so it only matters for finals. No league-game risk was found. Honeyball tips him as the Designated Batter, since he did not bowl in The Hundred." }, // 2
      { name: "Cooper Connolly", role: "AR", overseas: false, note: "6 Dec 2026: risk (a) CLEARED — Weatherald, not Connolly, was added to the Test squad, so he plays the Chennai opener and the league phase. Only the India-tour risk (b) remains (not priced). OLDER: Two Test risks, neither confirmed. (a) He was left out of the 13-man squad for the 1st Test v NZ (Perth, 9-13 Dec; announced 27 Nov) after holding the #7 spot in the SA Test series. Selectors will add a 14th player ('almost certainly a batter or allrounder') after Shield round 6, about 6 Dec. If that is Connolly he misses the Chennai opener on 12 Dec, and possibly more if kept on as cover through the Adelaide (17-21 Dec), MCG (26-30 Dec) and SCG (4-8 Jan) Tests. (b) India Test tour from 21 Jan: McDonald named him as a contender, and CA may pull some players out of the BBL early for a camp, which would threaten Jan 13 and Jan 16. Downside is about 7-8 games, or 10 if neither happens. Will Malajczuk is the named cover (Honeyball). Played 12 BBL|15 games (median batting position 3, 3.0 overs a game, left-arm spin)." }, // 3
      { name: "Aaron Hardie", role: "AR", overseas: false, note: "WATCH (not priced): He is not in the Test squad v NZ. As a batting all-rounder and WA Shield captain he is an outside candidate for the 14th Test spot, which is the same risk as Connolly's but less likely. Watch item only. Played 12 BBL|15 games (median batting position 4, 2.9 overs a game). Contracted to BBL|17. Honeyball's predicted XI marks him '(c)', but the club's own squad lists name Turner as captain." }, // 4
      { name: "Aneurin Donald", role: "WK", overseas: true, note: "Wicketkeeper-batter on a one-year deal with 'full availability, including finals' (cricket.com.au and Scorchers, 23 Oct). He was in England's T20I squad in Australia (ended 2 Dec), with no later England T20Is in the window. Wikipedia's SA20 2027 page lists him at Joburg Super Kings (from 17 Jan), which conflicts with 'incl. finals' but does not affect league games. He fills the Inglis/Evans middle-order slot. Honeyball has him batting #3." }, // 5
      { name: "Ashton Turner", role: "BAT", overseas: false, captain: true, note: "Captain per the club's BBL|16 squad lists ('Ashton Turner (c)', Sep/Oct 2026). Contracted to BBL|18. Played 12 BBL|15 games, median batting position 5." }, // 6
      { name: "Ashton Agar", role: "AR", overseas: false, note: "WATCH (not priced): Played only 6 BBL|15 games after an injury in Jan 2026 (Luke Holt was signed as a local replacement). No current injury news was found. Watch item given his history. Contracted to BBL|17. Bats 7-8 and bowls left-arm spin (2.9 overs a game). Honeyball expects both he and Harrison to play, especially in Chennai." }, // 7
      { name: "Calvin Harrison", role: "BOWL", overseas: true, note: "Wrist-spinner and the club's first international signing for BBL|16 (1 Sep). He is in the England Lions 50-over squad in South Africa (games 1, 4 and 6 Dec) but not the Lions red-ball squad, so he should be free for the 12 Dec opener. No franchise clashes were found. Has 3 first-class hundreds, but should bat about 8." }, // 8
      { name: "Jhye Richardson", role: "BOWL", overseas: false, note: "WATCH (not priced): No current injury reported. He played only 7 of 12 BBL|15 games (hamstring) and has a long shoulder and hamstring history. Watch item. BBL|15: 3.8 overs a game, best figures 4-16 v Stars. He played county cricket for Yorkshire early in the 2026 English season." }, // 9
      { name: "Mahli Beardman", role: "BOWL", overseas: false, league: 9, note: "AVAILABILITY (likely): Quad strain that ruled him out of Australia's T20Is v England (late Nov). He told The West Australian (via Honeyball, 1 Dec) that he is '50-50' for the opener v Renegades in Chennai on 12 Dec, and may skip the long India trip altogether. CA expects him to 'return to play in the BBL'. Most likely he misses only the Chennai game. Albert Esterhuysen or Brody Couch would cover. Played 11 BBL|15 games (3.4 overs a game)." }, // 10
      { name: "Lance Morris", role: "BOWL", overseas: false, note: "WATCH (not priced): Cut his non-bowling (left) hand at his engagement party on 8 Nov and had surgery on 9 Nov, with about 4 weeks out expected. Honeyball (1 Dec) says he is ahead of schedule and expected to play Shield for WA from Thu 3 Dec on managed overs, which points to the opener. He missed ALL of BBL|15 (side strain, then lumbar bone stress), so there is a high recurrence risk. Watch item. Contracted through BBL|16. Express pace." }, // 11
      { name: "Joel Curtis", role: "WK", overseas: false, note: "Specialist keeper who earned a full contract after 1 BBL|15 game as a replacement. Honeyball tips him as the Designated Fielder (keeps wicket but does not bat) with Marsh as Designated Batter. If SCO use the rule he effectively plays every game but scores only fielding points. Otherwise he is backup keeper to Donald." }, // 12
      { name: "Brody Couch", role: "BOWL", overseas: false, note: "WATCH (not priced): Hyperextended his knee on the final day of WA v Tasmania (late Nov). No structural damage; he is targeting the 12 Dec opener (The West Australian via Wisevoter, 29 Nov). Unconfirmed. Right-arm quick. Played 8 BBL|15 games (2.7 overs a game). First pace reserve." }, // 13
      { name: "Joel Paris", role: "BOWL", overseas: false, league: 7, note: "AVAILABILITY (likely): Hamstring tendon injury, 'likely out until mid-to-late December' (Honeyball, 1 Dec), so probably unavailable for the Dec 12 and Dec 20 games and maybe Dec 26. The estimate is games AVAILABLE (from about game 3 or 4); actual appearances depend on selection, since he is on the bench. Left-arm quick. Played 7 BBL|15 games (3.4 overs a game)." }, // 14
      { name: "Albert Esterhuysen", role: "BOWL", overseas: false, note: "Pace bowler on his first BBL deal (signed 9 Nov). He could debut early if Beardman, Couch, Paris or Morris are not fit for Chennai or round 2." }, // 15
      { name: "Will Malajczuk", role: "AR", overseas: false, note: "Young WA all-rounder on a BBL|16-only contract. Honeyball names him as the man who comes in if Connolly is with the Test squad." }, // 16
    ],
  },
  {
    name: "Sydney Sixers", short: "SIX", color: "#E5007E",
    // XI: Baseline = BBL|15 real usage (Philippe 13/13 at ~3, Edwards 13 at 6, Joel Davies 13 at 7, Dwarshuis 12 at 8, Abbott 10 at 10, Shaw 8, Silk 6). Gone from the BBL|15 last XI: Hughes (uncontracted), Smith (Test duty), Henriques (retired), Manenti (to Renegades), Starc (uncontracted); also Babar and Sam Curran not re-signed. New top order = Philippe + Seifert opening (either keeps), Ollie Davies (ex-Thunder) at 3, Shaw/Silk/Edwards in the middle. XI matches Honeyball's 22 Nov predicted line-up except Joel Davies/Dwarshuis swapped to follow last season's real batting order (J Davies 7, Dwarshuis 8)
    players: [
      { name: "Josh Philippe", role: "WK", overseas: false, note: "BBL|15: 13/13 games, median bat pos 3. Contracted to BBL|16. Opens with Seifert in projected XI; one of the two keeps (Philippe kept last season)." }, // 1
      { name: "Tim Seifert", role: "WK", overseas: true, note: "SWEEP 1 Dec 2026: WATCH (not priced): he IS in the ILT20 — a Sharjah Warriorz wildcard who has played all 4 of their games. Sharjah are 5th (1-3); the league ends 14 Dec and playoffs run 16–20 Dec. Only if they make the top 4 does he miss 15 Dec @HEA and probably 19 Dec v THU. NZ's T20Is v Sri Lanka start 26 Jan, the day of the BBL Final, if he is picked. One-year deal on a casual NZC contract." }, // 2
      { name: "Ollie Davies", role: "BAT", overseas: false, note: "Joined from the Thunder (1 BBL|15 game, at 5). Contracted to BBL|18. Honeyball projects him at 3." }, // 3
      { name: "Lachlan Shaw", role: "BAT", overseas: false, note: "WATCH (not priced): No impact. Was in Australia's T20I squad v England, a series that finished 2 Dec in Canberra. Australia's men play no white-ball internationals during the BBL window, which is Tests only (NZ, then India). BBL|15: 8 games, median pos 6." }, // 4
      { name: "Jordan Silk", role: "BAT", overseas: false, note: "BBL|15: 6 games, median pos 5. Contracted to BBL|17." }, // 5
      { name: "Jack Edwards", role: "AR", overseas: false, note: "WATCH (not priced): No impact. Was in Australia's ODI and T20I squads v England (finished 2 Dec). No Australian men's white-ball cricket in the Dec–Jan BBL window. BBL|15: 13/13, median pos 6, 3.5 overs/game. Contracted to BBL|18." }, // 6
      { name: "Joel Davies", role: "AR", overseas: false, note: "WATCH (not priced): No impact. Was in Australia's T20I squad v England (finished 2 Dec). Spinner who bats 7. BBL|15: 13/13, median pos 7, 2.4 overs/game. Contracted to BBL|18." }, // 7
      { name: "Ben Dwarshuis", role: "BOWL", overseas: false, note: "Left-arm quick who bats 8 (BBL|15: 12 games, median pos 8, 3.4 overs/game). Honeyball has him at 7. Contracted to BBL|17." }, // 8
      { name: "Chris Jordan", role: "BOWL", overseas: true, league: 8, note: "AVAILABILITY (likely): ILT20 Season 5 clash. Bought by MI Emirates at the 1 Oct 2026 auction (Wisden auction blog). Honeyball 22 Nov: 'playing in the ILT20 beforehand, monitor whether he arrives in time for Round 1.' ILT20 runs 21 Nov–20 Dec. MI Emirates' last league game is 13 Dec (Abu Dhabi); playoffs are Q1 16 Dec, Eliminator 17 Dec, Q2 18 Dec, Final 20 Dec. He will almost certainly miss Dec 15 @Heat (Gabba). He also misses Dec 19 @Thunder if MI Emirates make the playoffs (they were last season's finalists). Dec 22 v Renegades is at risk only if they reach the 20 Dec final. Range 7–9. Cover is a local seamer (Fergus O'Neill most likely, else Hayden Kerr). The overseas slot simply goes unused; there is no 4th overseas on the list. Overseas (ENG), returns from the Hurricanes. Bats around 9." }, // 9
      { name: "Sean Abbott", role: "BOWL", overseas: false, note: "WATCH (not priced): Speculative watch item only. Not in Australia's 13-man squad for the 4 NZ Tests (named 27 Nov). He was in the Ashes squad last summer, so he is a candidate if a quick gets injured. Selectors will add a 14th player after Shield round 6 (3–7 Dec), but cricket.com.au says that will 'almost certainly be a batter or allrounder'. BBL|15: 10 games, median pos 10, 3.4 overs/game. Contracted to BBL|16." }, // 10
      { name: "Jafer Chohan", role: "BOWL", overseas: true, note: "WATCH (not priced): No clash found. Re-signed 18–19 Oct 2026 for a third straight season. He was not in the ILT20 Season 5 auction lists, and his England Lions T20s v Sri Lanka were in September. Selection risk, not availability: he played only 2 of 13 games in BBL|15, and Honeyball says Kerr or O'Neill could replace him depending on conditions. Overseas (ENG) leg-spinner, the 3rd overseas on the list." }, // 11
      { name: "Fergus O'Neill", role: "BOWL", overseas: false, note: "Victorian seamer, joined from the Renegades (contracted to BBL|17). The most likely like-for-like replacement for Jordan while Jordan is at the ILT20 (Dec 15, probably Dec 19), so roughly 2 guaranteed games plus rotation and conditions picks." }, // 12
      { name: "Hayden Kerr", role: "AR", overseas: false, note: "Left-arm medium pacer who can bat in the top order. BBL|15: 3 games. Honeyball names him the first alternative to Chohan. Contracted to BBL|16." }, // 13
      { name: "Jake Scott", role: "AR", overseas: false, note: "First BBL contract (one year). Honeyball lists him as an allrounder." }, // 14
      { name: "Riley Kingsell", role: "BAT", overseas: false, note: "Maiden BBL contract. Batting depth." }, // 15
      { name: "Corey Rocchiccioli", role: "BOWL", overseas: false, league: 0, noFinals: true, note: "AVAILABILITY (likely): In Australia's 13-man Test squad for all 4 NZ Tests (named 27 Nov 2026): Perth 9–13 Dec, Adelaide 17–21 Dec, MCG 26–30 Dec, SCG 4–8 Jan. The squad then leaves for India (1st Test Nagpur, 21 Jan 2027, no warm-up game). With Lyon dropped he is a near-certain India tourist as well. The only realistic window is Jan 10 v Scorchers at the SCG, before the India departure. In Jan 2025, Test bowlers were rested from the BBL before the Sri Lanka tour while batters played. So 0, with 1 as upside. No local replacement announced yet (see open questions). WA off-spinner, one-year deal, signed as the replacement for Todd Murphy." }, // 16
      { name: "Steve Smith", role: "BAT", overseas: false, league: 0, noFinals: true, note: "AVAILABILITY (likely): In Australia's Test squad for all 4 NZ Tests (9 Dec–8 Jan), then the India tour (5 Tests from 21 Jan, Nagpur). cricket.com.au (9 Sep 2026): 'expected to miss the entirety of BBL|16 through national commitments.' The only window is 9–~13 Jan (Jan 10 v Scorchers at SCG). Precedent: in Jan 2025 he played 3 BBL games between the BGT and the Sri Lanka tour, but that gap was about 3 weeks and this one is under 2. Estimate 0, with 1 as upside. Contracted to BBL|16. Would bat 1–3 if he played." }, // 17
    ],
  },
  {
    name: "Sydney Thunder", short: "THU", color: "#97D700",
    // XI: Baseline = BBL|15 real usage (Gilkes 10/10 at ~2, Billings 10 at 4, Sams 10 at 6, Green 10 at 7–8, Konstas 9, Warner 8, Sangha 8, Bancroft 7, Maddinson 5). Out vs BBL|15: McAndrew (to Strikers), Ollie Davies (to Sixers), Shadab, Topley, Willey, Ashwin (all uncontracted). In: Boult and Ferguson (both signed for the full season), Agar re-signed, plus Salzmann (injured), Hoekstra and Burdon (both uncapped in the BBL). Full-strength XI: Warner/Konstas/Gilkes as the top 3 (the three rotated as openers last season), Billings 4, Bancroft 5, Sams 6, Green 7, then Agar, Sangha, Ferguson and Boult. Hone
    players: [
      { name: "David Warner", role: "BAT", overseas: false, captain: true, note: "WATCH (not priced): No current issue. His Nepal Premier League stint (Kathmandu Gorkhas) finished 21 Nov, and he is not in the ILT20. Injury-age watch: at 40 he missed 2 of 10 BBL|15 games (right-leg strain before the opener, then a knee/quad knock v Heat). Not given an estimate because the risk is speculative. Captain per Honeyball; captained BBL|14–15, no formal BBL|16 announcement found. Prime designated-batter candidate under the new rule." }, // 1
      { name: "Sam Konstas", role: "BAT", overseas: false, note: "6 Dec 2026: Test risk CLEARED — Weatherald got the 14th spot, so Konstas is free for the whole league phase. OLDER: Speculative watch item. Left out of Australia's 13-man squad for the NZ Tests (27 Nov). Selectors add a 14th player, 'almost certainly a batter or allrounder', after Shield round 6 (3–7 Dec), and Konstas and Weatherald were the batters beaten for the last spot. If he is added as standby, Thunder games during the Tests could be lost: Dec 19, Dec 27, Dec 30 and Jan 5 fall inside Test dates. Dec 16, Dec 23 and Jan 2 fall in gaps between Tests. He could also be picked for the India tour, leaving around 13 Jan. Honeyball: 'his availability will affect the top three.' Estimate left null until the 14th man is named. BBL|15: 9 games, median pos 2. Contracted to BBL|18." }, // 2
      { name: "Matthew Gilkes", role: "WK", overseas: false, note: "BBL|15: 10/10, median pos 2. Keeps (Honeyball lists him as wk), certainly while Billings is away. Contracted to BBL|17." }, // 3
      { name: "Sam Billings", role: "WK", overseas: true, league: 8, note: "AVAILABILITY (likely): ILT20 Season 5 clash, confirmed playing: Dubai Capitals scorecards on 22, 25 and 28 Nov 2026, and Honeyball says he will 'arrive late and miss early games'. Dubai Capitals' last league game is 14 Dec (Abu Dhabi). Playoffs: Q1 16 Dec, Eliminator 17 Dec, Q2 18 Dec, Final 20 Dec. He will almost certainly miss Dec 16 v Strikers (Manuka). He also misses Dec 19 v Sixers if Dubai Capitals make the playoffs. Dec 23 @Strikers is at risk only if they reach the 20 Dec final. Range 7–9. Cover: Maddinson plays and Gilkes keeps. The overseas slot goes unused. Overseas (ENG). BBL|15: 10/10, median pos 4. Contracted to BBL|16." }, // 4
      { name: "Cameron Bancroft", role: "BAT", overseas: false, note: "BBL|15: 7 games, median pos 4 ('lost his spot at times'). Back-up keeper. Close call with Maddinson for this slot once Billings arrives. Contracted to BBL|17." }, // 5
      { name: "Daniel Sams", role: "AR", overseas: false, note: "BBL|15: 10/10, median pos 6, 3.2 overs/game. Contracted to BBL|17." }, // 6
      { name: "Chris Green", role: "AR", overseas: false, note: "Off-spinner who bats 6–8. BBL|15: 10/10, median pos 8, 3.0 overs/game. Honeyball says he was used at 6 at times. Contracted to BBL|16." }, // 7
      { name: "Wes Agar", role: "BOWL", overseas: false, note: "Re-signed 17 Nov 2026 (in form: 9 wickets in 5 One-Day Cup games). BBL|15: 5 games, 3.0 overs/game. Honeyball has Agar or Salzmann at 8." }, // 8
      { name: "Tanveer Sangha", role: "BOWL", overseas: false, note: "WATCH (not priced): Speculative watch item. Not in Australia's NZ Test squad or the England white-ball squads. With Lyon dropped, the India tour squad (leaving around 13 Jan for the 21 Jan Nagpur Test) could take an extra spinner. If picked he would miss Jan 15 @SIX and Jan 17 @HEA. No reporting found that he is in contention. BBL|15: 8 games, 3.2 overs/game. Contracted to BBL|17." }, // 9
      { name: "Lockie Ferguson", role: "BOWL", overseas: true, league: 9, note: "AVAILABILITY (likely): cricket.com.au (17 Sep): 'committed to the Thunder for the full BBL|16 season, including finals'. He is on a casual NZC contract and turned down other leagues in the window, and he is not in the ILT20 lists. Two Honeyball (26 Nov) flags, both unverified: (1) a 'minor' calf issue; he missed all of BBL|15 with a calf strain picked up in the ILT20 (Dec 2025). (2) 'Recently selected' for NZ's ODIs v Sri Lanka (16, 19, 22 Jan), but 'expected to prioritise the BBL'. I could not confirm that an NZ ODI squad has been named. If he went, he would miss Jan 15 @SIX and Jan 17 @HEA. Estimate 9 hedges the calf and NZ risk. Overseas (NZ)." }, // 10
      { name: "Trent Boult", role: "BOWL", overseas: true, note: "SWEEP 1 Dec 2026: No clash: signed for the full season INCLUDING finals (cricket.com.au, 15 Oct). His SA20 side MI Cape Town play their first game on 20 Jan, so there is no overlap with the league phase, and the Thunder say he stays through the finals. Not in the ILT20." }, // 11
      { name: "Nic Maddinson", role: "BAT", overseas: false, note: "Re-signed (BBL|16). BBL|15: 5 games, median pos 5, and in the BBL|15 last XI. Near-certain starter for Dec 16 (and probably Dec 19) while Billings is at the ILT20, then a coin-flip with Bancroft." }, // 12
      { name: "Ryan Hadley", role: "BOWL", overseas: false, note: "BBL|15: 4 games, 3.0 overs/game. Honeyball prefers him at 8 while Salzmann is injured. Contracted to BBL|17." }, // 13
      { name: "Will Salzmann", role: "AR", overseas: false, note: "WATCH (not priced): Injured: hamstring (Honeyball, 26 Nov), timeline unknown. He has a history of injuries. Bench player, so no estimate. Middle-order hitter and right-arm fast-medium bowler (bats 7–8). One-year deal (22 Oct). Yet to make his BBL debut." }, // 14
      { name: "Aidan O'Connor", role: "AR", overseas: false, note: "Tasmanian seam-bowling allrounder, 20, on a two-year deal through BBL|16. BBL|15: 1 game (2.2 overs)." }, // 15
      { name: "Harry Hoekstra", role: "BOWL", overseas: false, note: "20-year-old Victorian fast bowler signed 4 Nov 2026. Yet to make his BBL debut." }, // 16
      { name: "Hugo Burdon", role: "BAT", overseas: false, note: "24-year-old Queensland right-handed batter signed 10 Nov 2026. Yet to make his BBL debut." }, // 17
    ],
  },
];

// Announced name (normName form) -> exact DB spelling. Checked BEFORE the registry in the builder
// (a hand-verified mapping beats a machine-built one — see build-cpl-pool's Shai/Kyle Hope note).
export const BBL_NAME_ALIASES: Record<string, string> = {};

// Announced name (normName form) -> cricsheet id, for namesake-hostile names.
export const BBL_CSID_BRIDGES: Record<string, string> = {
  // Verified 1 Dec 2026 against cricsheet people.csv (name + cricinfo id) and format history.
  // Fuzzy REFUSED him: two "C Harrison" rows (CV Harrison, 4 T20s, cricinfo 649437) tie on initial.
  "calvin harrison": "f655d740", // CG Harrison, cricinfo 859899 — Notts / Hundred leg-spinner, 140 rows
  // First-class-only records (Sheffield Shield). FC is display-only form, so these move no price —
  // they exist to stop the builder minting a statless DUPLICATE beside the real row (`players`
  // ships local→cloud on sync, so duplicates spread) and to give the player modal real matches.
  "tom straker": "5355168d",        // T Straker, cricinfo 1356606
  "callum vidler": "4332744d",      // CA Vidler, cricinfo 1357426
  "iain carlisle": "82a50491",      // IJ Carlisle, cricinfo 1090046
  "albert esterhuysen": "d12f9a43", // A Esterhuysen, cricinfo 1499151
  "will salzmann": "9f7a3280",      // W Salzmann, cricinfo 1295845
  "hugo burdon": "309e9b1c",        // HR Burdon, cricinfo 1292752
};

// Verified to have no ball-by-ball record of their own — never let fuzzy hand them a namesake.
export const BBL_NO_DB_RECORD = new Set<string>([]);

// ── VENUES ──────────────────────────────────────────────────────────────────
// DISPLAY ONLY (no tour prices venue since 5 Aug 2026). Feeds the team-header venue chip +
// VenueDetailModal and stops the board falling back to the ~151k-row IPL venue scan. `type` is a
// placeholder — tour-venues.ts derives the class from the men's Bat Index. Variants are the shared
// venue registry's aliases (src/lib/registry/venues.json).
export type VenueType = "bat_road" | "balanced" | "bowl_friendly";
const AO = "Adelaide Oval";
const GABBA = "Brisbane Cricket Ground, Woolloongabba";
const BEL = "Bellerive Oval";
const MCG = "Melbourne Cricket Ground";
const PER = "Perth Stadium";
const SCG = "Sydney Cricket Ground";
const SHOW = "Sydney Showground Stadium";
const MANUKA = "Manuka Oval";
const LAUN = "University of Tasmania Stadium, Launceston";
const JUNCTION = "Junction Oval, Melbourne";
const CHEPAUK = "MA Chidambaram Stadium, Chepauk";

// The eleven BBL|16 grounds (fixture list, 1 Dec 2026). The Renegades have LEFT Docklands: their
// five home games are MCG x2, Junction Oval x2 and the season opener at Chepauk, Chennai (a neutral
// ground — Renegades v Scorchers, 12 Dec). Junction Oval and Chepauk have almost no men's BBL
// history, so their Bat Index leans on T20/T20I rows (or reads blank) — display only either way.
export const BBL_VENUES: Array<{ canonical: string; variants: string[]; type: VenueType }> = [
  { canonical: AO, variants: ["Adelaide Oval"], type: "balanced" },
  { canonical: GABBA, variants: ["Brisbane Cricket Ground", "Brisbane Cricket Ground, Woolloongabba", "Brisbane Cricket Ground, Woolloongabba, Brisbane"], type: "balanced" },
  { canonical: BEL, variants: ["Bellerive Oval", "Bellerive Oval, Hobart"], type: "balanced" },
  { canonical: MCG, variants: ["Melbourne Cricket Ground"], type: "balanced" },
  { canonical: PER, variants: ["Perth Stadium"], type: "balanced" },
  { canonical: SCG, variants: ["Sydney Cricket Ground"], type: "balanced" },
  { canonical: SHOW, variants: ["Sydney Showground Stadium"], type: "balanced" },
  { canonical: MANUKA, variants: ["Manuka Oval", "Manuka Oval, Canberra"], type: "balanced" },
  // Same ground, renamed (Aurora → UTAS); "Invermay Park" is its old name too.
  { canonical: LAUN, variants: ["University of Tasmania Stadium, Launceston", "Aurora Stadium, Launceston", "Invermay Park", "Invermay Park, Launceston"], type: "balanced" },
  { canonical: JUNCTION, variants: ["Junction Oval", "Junction Oval, Melbourne"], type: "balanced" },
  { canonical: CHEPAUK, variants: ["MA Chidambaram Stadium", "MA Chidambaram Stadium, Chepauk", "MA Chidambaram Stadium, Chepauk, Chennai"], type: "balanced" },
];

export const BBL_HOME: Record<string, string> = {
  STR: AO, HEA: GABBA, HUR: BEL, REN: MCG, STA: MCG, SCO: PER, SIX: SCG, THU: SHOW,
};

// League-phase games per ground from the published fixture list (matches 1–40; three sources
// agree). Each row sums to 10. Finals venues are TBA (hosted by the higher qualifier) — not included.
export const BBL_TEAM_SCHEDULE: Record<string, Array<{ venue: string; games: number }>> = {
  STR: [{ venue: AO, games: 5 }, { venue: MANUKA, games: 2 }, { venue: MCG, games: 1 }, { venue: GABBA, games: 1 }, { venue: LAUN, games: 1 }],
  HEA: [{ venue: GABBA, games: 5 }, { venue: JUNCTION, games: 2 }, { venue: BEL, games: 1 }, { venue: SCG, games: 1 }, { venue: PER, games: 1 }],
  HUR: [{ venue: BEL, games: 4 }, { venue: PER, games: 1 }, { venue: JUNCTION, games: 1 }, { venue: GABBA, games: 1 }, { venue: LAUN, games: 1 }, { venue: AO, games: 1 }, { venue: MCG, games: 1 }],
  REN: [{ venue: MCG, games: 3 }, { venue: JUNCTION, games: 2 }, { venue: CHEPAUK, games: 1 }, { venue: SCG, games: 1 }, { venue: SHOW, games: 1 }, { venue: AO, games: 1 }, { venue: PER, games: 1 }],
  STA: [{ venue: MCG, games: 5 }, { venue: JUNCTION, games: 1 }, { venue: PER, games: 1 }, { venue: BEL, games: 1 }, { venue: AO, games: 1 }, { venue: MANUKA, games: 1 }],
  SCO: [{ venue: PER, games: 5 }, { venue: CHEPAUK, games: 1 }, { venue: SHOW, games: 1 }, { venue: GABBA, games: 1 }, { venue: SCG, games: 1 }, { venue: AO, games: 1 }],
  SIX: [{ venue: SCG, games: 4 }, { venue: MCG, games: 2 }, { venue: GABBA, games: 1 }, { venue: SHOW, games: 1 }, { venue: MANUKA, games: 1 }, { venue: BEL, games: 1 }],
  THU: [{ venue: SHOW, games: 3 }, { venue: MANUKA, games: 2 }, { venue: AO, games: 1 }, { venue: PER, games: 1 }, { venue: BEL, games: 1 }, { venue: SCG, games: 1 }, { venue: GABBA, games: 1 }],
};
