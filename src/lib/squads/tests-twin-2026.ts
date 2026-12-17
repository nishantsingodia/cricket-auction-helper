// TWIN TEST auction, Dec 2026 – Jan 2027: ONE pool across two concurrent Test series, 4 teams,
// 3 Tests each.
//   SA v ENG (3 Tests): Wanderers 17 Dec · Centurion 26 Dec · Newlands 3 Jan.
//   AUS v NZ (the LAST 3 of a 4-Test series): Adelaide 17 Dec · MCG 26 Dec · SCG 4 Jan.
//     Perth (9–13 Dec) was played before this auction and is NOT in it. Adelaide Day 1 was
//     already played when the auction was created, and it COUNTS (the house rule for this one).
// The friends pick their best 11 per Test, so a player only scores in the series he plays in.
//
// Same TEST archetype as the bilateral Test tours (see CLAUDE.md): red-ball form only, D11 Test
// FPS per innings, XI = 3 / bench = 1 unless `matches` says otherwise, k=3 innings shrinkage,
// fcPrior ON. NO opposition factor (the twin white-ball tours have one; Tests do not yet).
//
// SA and ENG are taken from the bilateral squad file, with the Test-1 team news that broke after
// it was written: Jamie Smith ill for the Wanderers (Cox keeps), Asa Tribe debuts in his place.
//
// AUS v NZ XIs are the CONFIRMED Adelaide XIs (17 Dec; NZ won the toss and batted, 240/4 at
// stumps). Benches are the Perth XI players left out at Adelaide + the named tour reserves.
// IDENTITY: every csid read from the Perth Test (cricsheet 1528711) or the player's own Test/FC
// rows, team-checked. Traps: NZ's Matthew Fisher = MJ Fisher `7068c81e` (NOT England's MD Fisher
// 8f2dfebf); Daryl Mitchell = DJ Mitchell `eade4650` (NOT DKH Mitchell); Devon Conway =
// DP Conway `df5a6881` (NOT HNA Conway).

import type { TestTeam } from "./eng-vs-pak-test-2026";
import { SA_VS_ENG_TEST_2026, SA_ENG_TEST_VENUES } from "./eng-vs-sa-test-2026";

export const TESTS_TWIN_2026_NAME = "SA v ENG + AUS v NZ Men's Tests 2026-27";

// Test-1 team news for England (17 Dec, before the toss): Smith ill → misses the Wanderers;
// Tribe debuts. Overrides are by csid on a COPY, so the bilateral file (auction 58) is untouched.
const ENG_OVERRIDES: Record<string, { matches: number; note: string }> = {
  c834c290: { matches: 2.0, note: "ILL for the Wanderers Test (Cox kept wicket). Back for Centurion if recovered." },
  "86f84b37": { matches: 1.2, note: "Debut at the Wanderers in place of the ill Jamie Smith; holds the spot only while Smith is out." },
};

const SA_ENG: TestTeam[] = SA_VS_ENG_TEST_2026.map((t) =>
  t.short !== "ENG"
    ? t
    : {
        ...t,
        players: t.players.map((p) =>
          ENG_OVERRIDES[p.csid] ? { ...p, ...ENG_OVERRIDES[p.csid] } : p
        ),
      }
);

const AUS_NZ: TestTeam[] = [
  {
    name: "Australia", short: "AUS", country: "Australia", color: "#FFCD00",
    // CONFIRMED Adelaide XI (Smith captains; Cummins and Hazlewood out of this Test).
    players: [
      { name: "Travis Head", csid: "12b610c2", role: "BAT" },                   // 1
      { name: "Matt Renshaw", csid: "218d4d78", role: "BAT" },                  // 2
      { name: "Jack Clayton", csid: "c56fc66d", role: "BAT",                    // 3
        note: "Debut hundred in Perth." },
      { name: "Steve Smith", csid: "30a45b23", role: "BAT" },                   // 4  captain at Adelaide
      { name: "Cameron Green", csid: "eaa76d3c", role: "AR" },                  // 5
      { name: "Josh Inglis", csid: "989889ff", role: "WK",                      // 6
        note: "Plays as a batter; Carey keeps." },
      { name: "Alex Carey", csid: "69d03465", role: "WK" },                     // 7  keeper
      { name: "Michael Neser", csid: "0164b064", role: "AR" },                  // 8
      { name: "Mitchell Starc", csid: "3fb19989", role: "BOWL", matches: 2.5,   // 9
        note: "Limped off at stumps on Adelaide Day 1 (leg / cramp); fitness for the MCG unresolved." },
      { name: "Scott Boland", csid: "d167edd3", role: "BOWL" },                 // 10
      { name: "Mitchell Swepson", csid: "86b4bf88", role: "BOWL",               // 11
        note: "Leg-spinner, in for Rocchiccioli at Adelaide." },
      { name: "Pat Cummins", csid: "ded9240e", role: "BOWL", matches: 1.3,      // 12
        note: "Played Perth, absent at Adelaide. Return for Boxing Day possible, not confirmed." },
      { name: "Josh Hazlewood", csid: "03806cf8", role: "BOWL",                 // 13
        note: "Out of Adelaide (back)." },
      { name: "Corey Rocchiccioli", csid: "aa3c7a7a", role: "BOWL",             // 14
        note: "Off-spinner; debuted in Perth, left out at Adelaide. SCG is the likeliest route back." },
      { name: "Jake Weatherald", csid: "edc7ddb6", role: "BAT", matches: 0.5 }, // 15
      { name: "Matthew Kuhnemann", csid: "7b953689", role: "BOWL", matches: 0.5 }, // 16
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
      { name: "Jacob Duffy", csid: "dadbdb68", role: "BOWL" },                  // 9
      { name: "Matthew Fisher", csid: "7068c81e", role: "BOWL",                 // 10
        note: "NZ's MJ Fisher — not England's Matthew Fisher." },
      { name: "Michael Rae", csid: "1c06d60a", role: "BOWL" },                  // 11
      { name: "Matt Henry", csid: "e84ac20c", role: "BOWL", matches: 1.3,       // 12
        note: "Played Perth, left out at Adelaide." },
      { name: "Kyle Jamieson", csid: "68c56d09", role: "BOWL",                  // 13
        note: "Played Perth, left out at Adelaide." },
      { name: "Will O'Rourke", csid: "cb9b8664", role: "BOWL",                  // 14
        note: "Played Perth, left out at Adelaide." },
      { name: "Ajaz Patel", csid: "fbd4f01f", role: "BOWL", matches: 0.7,       // 15
        note: "Santner injured; Patel is the spin option (SCG)." },
      { name: "Dean Foxcroft", csid: "ed6894af", role: "BAT", matches: 0.3 },   // 16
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
