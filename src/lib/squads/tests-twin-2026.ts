// TWIN TEST auction, Dec 2026 – Jan 2027: ONE pool across two concurrent Test series, 4 teams,
// 3 Tests each.
//   SA v ENG (3 Tests): Wanderers 17 Dec · Centurion 26 Dec · Newlands 3 Jan.
//   AUS v NZ (the LAST 3 of a 4-Test series): Adelaide 17 Dec · MCG 26 Dec · SCG 4 Jan.
//     Perth (9–13 Dec, drawn) was played before this auction and is NOT in it. Adelaide Day 1 was
//     already played when the auction was created, and it COUNTS (the house rule for this one).
//
// Same TEST archetype as the bilateral Test tours (see CLAUDE.md): red-ball form only, D11 Test
// FPS per innings, XI = 3 / bench = 1 unless `matches` says otherwise, k=3 innings shrinkage,
// fcPrior ON. NO opposition factor (the twin white-ball tours have one; Tests do not yet).
//
// NOTES CONVENTION (shown on the board): every player expected to play fewer than all 3 Tests
// starts "Expected ~X of 3." followed by the reason, so a bidder can see WHY he is cheap.
//
// AUS v NZ: XIs = the CONFIRMED Adelaide XIs (17 Dec). Squads per cricket.com.au (16–17 Dec):
// AUS 16 incl. Doggett (cover); NZ 17 — O'Rourke (hamstring) is out of the series and so not
// pooled; Rocchiccioli (broken finger) likewise. Santner (broken hand) is NOT in the squad but
// "may come into the squad later in the series", so he is pooled with a low expectation.
// IDENTITY: every csid read from the Perth Test (cricsheet 1528711) or the player's own Test/FC
// rows, team-checked. Traps: NZ's Matthew Fisher = MJ Fisher `7068c81e` (NOT England's MD Fisher
// 8f2dfebf); Daryl Mitchell = DJ Mitchell `eade4650` (NOT DKH Mitchell); Devon Conway =
// DP Conway `df5a6881` (NOT HNA Conway).

import type { TestTeam } from "./eng-vs-pak-test-2026";
import { SA_VS_ENG_TEST_2026, SA_ENG_TEST_VENUES } from "./eng-vs-sa-test-2026";

export const TESTS_TWIN_2026_NAME = "SA v ENG + AUS v NZ Men's Tests 2026-27";

// SA / ENG come from the bilateral file (auction 58). Overrides are by csid on a COPY so that file
// is untouched: the Wanderers team news (Smith ill, Tribe debut) + the "Expected ~X of 3" notes.
const SA_ENG_OVERRIDES: Record<string, { matches?: number; note: string }> = {
  // South Africa
  "22feee04": { note: "Expected ~2.5 of 3. Bats 3 at the Wanderers; Bedingham's return for Centurion could cost him (or Pretorius) the spot." },
  "60aa2db3": { note: "Expected ~2.5 of 3. 20-year-old keeper-batter at No. 5 (Rickelton keeps); at risk when Bedingham returns." },
  acdc62f5: { note: "Expected ~2 of 3. Plays the Wanderers; workload-managed, may be rotated with Ngidi across the Highveld Tests." },
  f834dcfc: { note: "Expected ~1 of 3. MISSES the Wanderers (viral illness); Centurion at the earliest." },
  a1b69936: { note: "Expected ~0.7 of 3. MISSES the Wanderers (released to SA A); return for Centurion likely, not confirmed." },
  d3a1c63d: { note: "Expected ~0.6 of 3. Not in the Wanderers XI (Pretorius won the No. 5 spot)." },
  "0b60eb09": { note: "Expected ~0.5 of 3. MISSES the Wanderers (released); route back is a two-spinner XI at Newlands." },
  "172dff15": { note: "Expected ~0.4 of 3. Not in the Wanderers XI; seam all-rounder cover." },
  "462d7c62": { note: "Expected ~0 of 3. Ngidi cover only; may leave after the 1st Test." },
  // England
  c834c290: { matches: 2.0, note: "Expected ~2 of 3. MISSES the Wanderers (ill; Cox keeps wicket). Back for Centurion if recovered." },
  "86f84b37": { matches: 1.2, note: "Expected ~1 of 3. DEBUT at the Wanderers for the ill Jamie Smith; keeps the spot only while Smith is out." },
  cad40f5e: { matches: 1.0, note: "Expected ~1 of 3. LEFT OUT at the Wanderers (Baker got the 4th-seamer spot); needs Baker to fail or a rotation. Awaiting a Cricket Regulator disrepute verdict." },
  "70d57519": { note: "Expected ~2.7 of 3. Likely new ball; some rotation risk over three Tests in three weeks." },
  "0f3ee070": { note: "Expected ~2.4 of 3. PLAYS the Wanderers (new-ball pair with Atkinson). Fitness history; rotation risk on the 4-5 day turnarounds before Centurion and Newlands." },
  "5574750c": { note: "Expected ~2.3 of 3. Workload-managed (rested from the Australia white-ball tour)." },
  "78c12883": { matches: 2.0, note: "Expected ~2 of 3. PLAYS the Wanderers: won the 4th-seamer call over Carse. Incumbent, but Carse or Patterson-White (Newlands) could take the spot." },
  d48c0f40: { note: "Expected ~1 of 3. UNCAPPED left-arm spinner; tipped to debut at Newlands, not the Wanderers. Priced on county form." },
  "679cd31e": { note: "Expected ~0.75 of 3. Reserve seamer; not in the projected XI." },
};

const SA_ENG: TestTeam[] = SA_VS_ENG_TEST_2026.map((t) => ({
  ...t,
  players: t.players.map((p) => (SA_ENG_OVERRIDES[p.csid] ? { ...p, ...SA_ENG_OVERRIDES[p.csid] } : p)),
}));

const AUS_NZ: TestTeam[] = [
  {
    name: "Australia", short: "AUS", country: "Australia", color: "#FFCD00",
    // CONFIRMED Adelaide XI (Smith captains; Cummins and Hazlewood out of this Test).
    players: [
      { name: "Travis Head", csid: "12b610c2", role: "BAT" },                   // 1
      { name: "Matt Renshaw", csid: "218d4d78", role: "BAT" },                  // 2
      { name: "Jack Clayton", csid: "c56fc66d", role: "BAT",                    // 3
        note: "Debut 144 & 65 in Perth (381 D11 pts). His price rests on that one Test." },
      { name: "Steve Smith", csid: "30a45b23", role: "BAT" },                   // 4  captain at Adelaide
      { name: "Cameron Green", csid: "eaa76d3c", role: "AR" },                  // 5
      { name: "Josh Inglis", csid: "989889ff", role: "WK",                      // 6
        note: "Plays as a batter; Carey keeps." },
      { name: "Alex Carey", csid: "69d03465", role: "WK" },                     // 7  keeper
      { name: "Michael Neser", csid: "0164b064", role: "AR", matches: 1.8,      // 8
        note: "Expected ~1.8 of 3. Plays Adelaide because Cummins is out; likeliest to drop when Cummins returns at the MCG." },
      { name: "Mitchell Starc", csid: "3fb19989", role: "BOWL", matches: 2.8,   // 9
        note: "Expected ~2.8 of 3. Cramp at stumps on Adelaide Day 1, no scan reported; 34 Tests in a row." },
      { name: "Scott Boland", csid: "d167edd3", role: "BOWL", matches: 2.0,     // 10
        note: "Expected ~2 of 3. Holds the spot while Hazlewood is out; Australia hope Hazlewood is back for Boxing Day." },
      { name: "Mitchell Swepson", csid: "86b4bf88", role: "BOWL", matches: 2.4, // 11
        note: "Expected ~2.4 of 3. First frontline wrist-spinner in a home Test for 19 years; edged out Kuhnemann. Rocchiccioli is out of the series." },
      { name: "Pat Cummins", csid: "ded9240e", role: "BOWL", matches: 1.7,      // 12
        note: "Expected ~1.7 of 3. MISSES Adelaide (shoulder strain, Perth Day 3); hoping to return for Boxing Day." },
      { name: "Josh Hazlewood", csid: "03806cf8", role: "BOWL", matches: 1.5,   // 13
        note: "Expected ~1.5 of 3. MISSES Adelaide (lower back); Australia 'hopeful he could return for the Boxing Day Test'." },
      { name: "Jake Weatherald", csid: "edc7ddb6", role: "BAT", matches: 0.3,   // 14
        note: "Expected ~0.3 of 3. Reserve opener; plays only if a top-order batter is injured." },
      { name: "Matthew Kuhnemann", csid: "7b953689", role: "BOWL", matches: 0.6, // 15
        note: "Expected ~0.6 of 3. Reserve left-arm spinner; Swepson edged him out for Adelaide." },
      { name: "Brendan Doggett", csid: "898e628d", role: "BOWL", matches: 0.3,  // 16
        note: "Expected ~0.3 of 3. Squad cover for Hazlewood; plays only if two quicks are missing." },
    ],
  },
  {
    name: "New Zealand", short: "NZ", country: "New Zealand", color: "#000000",
    // CONFIRMED Adelaide XI — a full seam change from Perth (Henry / Jamieson / O'Rourke out).
    players: [
      { name: "Tom Latham", csid: "e824e6ee", role: "BAT" },                    // 1  captain
      { name: "Devon Conway", csid: "df5a6881", role: "BAT" },                  // 2
      { name: "Henry Nicholls", csid: "03521fd3", role: "BAT" },                // 3
      { name: "Rachin Ravindra", csid: "ba5e1069", role: "AR" },                // 4
      { name: "Daryl Mitchell", csid: "eade4650", role: "BAT" },                // 5
      { name: "Tom Blundell", csid: "21e5f325", role: "WK" },                   // 6  keeper
      { name: "Glenn Phillips", csid: "9a46c4e5", role: "AR" },                 // 7
      { name: "Nathan Smith", csid: "05b1aef8", role: "AR" },                   // 8
      { name: "Jacob Duffy", csid: "dadbdb68", role: "BOWL", matches: 2.5,     // 9
        note: "Expected ~2.5 of 3. Dropped for Perth (Henry/Jamieson/O'Rourke preferred); in for Adelaide only because Henry is injured and Jamieson rested. With O'Rourke gone he is the likeliest 3rd seamer when they return, but a 2-seam + Patel XI at the SCG would cost him." },
      { name: "Matthew Fisher", csid: "7068c81e", role: "BOWL", matches: 1.8,   // 10
        note: "Expected ~1.8 of 3. NZ's MJ Fisher (not England's). Adelaide only for sure; Jamieson and Henry returning would push Fisher and/or Rae out at the MCG and SCG." },
      { name: "Michael Rae", csid: "1c06d60a", role: "BOWL", matches: 1.8,      // 11
        note: "Expected ~1.8 of 3. Adelaide only for sure; Jamieson and Henry returning would push Fisher and/or Rae out at the MCG and SCG." },
      { name: "Matt Henry", csid: "e84ac20c", role: "BOWL", matches: 1.0,       // 12
        note: "Expected ~1 of 3. MISSES Adelaide (back disc injury, Perth Day 1); 'could still take part' at the MCG and SCG." },
      { name: "Kyle Jamieson", csid: "68c56d09", role: "BOWL", matches: 1.4,    // 13
        note: "Expected ~1.4 of 3. MISSES Adelaide (workload-managed, 110+ overs in a month); likely back for the MCG." },
      { name: "Ajaz Patel", csid: "fbd4f01f", role: "BOWL", matches: 0.7,       // 14
        note: "Expected ~0.7 of 3. Reserve spinner, not in the Adelaide XI; likeliest at the SCG." },
      { name: "Dean Foxcroft", csid: "ed6894af", role: "BAT", matches: 0.3,     // 15
        note: "Expected ~0.3 of 3. Reserve batter; not in the Adelaide XI." },
      { name: "Will Young", csid: "8afe73e2", role: "BAT", matches: 0.3,        // 16
        note: "Expected ~0.3 of 3. Reserve batter in the touring squad; not in the Adelaide XI." },
      { name: "Mitchell Santner", csid: "e4a0deae", role: "AR", matches: 0.4,   // 17
        note: "Expected ~0.4 of 3. NOT in the squad yet (broken hand); 'tracking well' and may join later in the series." },
    ],
  },
];

export const TESTS_TWIN_2026: TestTeam[] = [...SA_ENG, ...AUS_NZ];

// AUS grounds each have ONE cricsheet spelling across 2002–2026 (checked against TEST rows).
const AUS_NZ_VENUES = [
  { canonical: "Adelaide Oval", variants: ["Adelaide Oval"] },
  { canonical: "Melbourne Cricket Ground", variants: ["Melbourne Cricket Ground"] },
  { canonical: "Sydney Cricket Ground", variants: ["Sydney Cricket Ground"] },
];

export const TESTS_TWIN_2026_VENUES = [...SA_ENG_TEST_VENUES, ...AUS_NZ_VENUES];

// Each side only plays at its own series' grounds (the venue header's per-team schedule).
const SA_GROUNDS = SA_ENG_TEST_VENUES.map((v) => v.canonical);
const AUS_GROUNDS = AUS_NZ_VENUES.map((v) => v.canonical);
export const TESTS_TWIN_2026_TEAM_VENUES: Record<string, string[]> = {
  SA: SA_GROUNDS, ENG: SA_GROUNDS, AUS: AUS_GROUNDS, NZ: AUS_GROUNDS,
};
