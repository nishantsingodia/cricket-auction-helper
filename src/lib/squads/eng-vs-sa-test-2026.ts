// South Africa vs England Men's TEST series 2026-27 — England tour of South Africa, 3 Tests.
//   1st Test  17–21 Dec 2026  Wanderers, Johannesburg
//   2nd Test  26–30 Dec 2026  SuperSport Park, Centurion
//   3rd Test   3–7 Jan 2027   Newlands, Cape Town
// Part of the 2025–27 ICC World Test Championship. Bavuma captains SA; Root captains England
// (Stephen Fleming's first Test series as head coach).
//
// Third red-ball tour. Same TEST BILATERAL archetype as ENG v PAK and SA v AUS (see CLAUDE.md):
// red-ball form only, D11 Test FPS per innings, XI = 3 / bench = 1 unless `matches` says otherwise,
// k=3 innings shrinkage. fcPrior is ON (test-tours.ts), so thin-Test Englishmen shrink toward their
// own County Championship form; CSA 4-day is not on cricsheet, so thin South Africans stay on the
// role prior — the same asymmetry SA v AUS accepted.
//
// IDENTITY: every csid was read from cricsheet's own per-match registry for England and South
// Africa men's Tests (2019+), team-scoped. The two players with no recent Test were anchored from
// people.csv by cricinfo id:
//   * Liam Patterson-White = LA Patterson-White `d48c0f40` (cricinfo 1023361), 69 County games.
//   * Asa Tribe = AM Tribe `86f84b37` (cricinfo 1195664). NOT ZM Tribe / GE Tribe.
//   * Lhuan-dré Pretorius = LG Pretorius `60aa2db3` (2 Tests v ZIM, Jul 2025).
//
// XI ORDER (1–11 = 1st-Test XI in batting order, 12+ = bench) and `matches` (expected Tests of 3)
// come from a research pass on 17 Dec, the morning of the 1st Test:
//   * SOUTH AFRICA's XI is CONFIRMED (Bavuma, 16 Dec — TimesLIVE / Daily Dispatch).
//   * ENGLAND's XI is a PROJECTION — Root names it at the toss. It is the last Test XI (Edgbaston
//     v PAK, Sep) minus Tongue (toe, out of the tour), with Carse (Tongue's replacement) at a 60/40
//     lean over Baker for the 4th seamer. Re-check at the toss and reorder on the board.
// Changes since the squads were named: ENG — Bethell (knee), Tongue (toe) and McKinney (finger)
// out; Carse and Tribe in. SA — Ngidi out of Test 1 (viral illness); Paterson added as cover;
// Bedingham and Maharaj released to domestic cricket for Test 1.

import type { TestTeam } from "./eng-vs-pak-test-2026";

export const SA_VS_ENG_TEST_2026_NAME = "South Africa vs England Men's Test 2026-27";

export const SA_VS_ENG_TEST_2026: TestTeam[] = [
  {
    name: "South Africa", short: "SA", country: "South Africa", color: "#007749",
    // CONFIRMED 1st-Test XI: three quicks + Mulder, Harmer the only spinner.
    players: [
      { name: "Aiden Markram", csid: "6a26221c", role: "BAT", matches: 3.0 },        // 1
      { name: "Marques Ackerman", csid: "6287d981", role: "BAT", matches: 2.85,       // 2
        note: "Hundreds in both Bangladesh Tests (157 in the 1st)." },
      { name: "Zubayr Hamza", csid: "22feee04", role: "BAT", matches: 2.55 },          // 3
      { name: "Temba Bavuma", csid: "9ffd1ac1", role: "BAT", matches: 2.85,           // 4  captain
        note: "Back from a right calf strain (v Bangladesh)." },
      { name: "Lhuan-dré Pretorius", csid: "60aa2db3", role: "WK", matches: 2.45,     // 5
        note: "20-year-old keeper-batter; bats 5, does NOT keep (Rickelton has the gloves). Beat de Zorzi to the spot." },
      { name: "Ryan Rickelton", csid: "e66732f8", role: "WK", matches: 2.95 },        // 6  keeper
      { name: "Wiaan Mulder", csid: "c96f6ac5", role: "AR", matches: 2.85 },          // 7  4th seamer
      { name: "Marco Jansen", csid: "81c36ee9", role: "AR", matches: 2.75 },          // 8
      { name: "Simon Harmer", csid: "23638956", role: "BOWL", matches: 2.95,          // 9
        note: "Only spinner. 6-51 at the Wanderers v Bangladesh (Nov)." },
      { name: "Kagiso Rabada", csid: "e62dd25d", role: "BOWL", matches: 2.75 },       // 10
      { name: "Anrich Nortje", csid: "acdc62f5", role: "BOWL", matches: 1.85,         // 11
        note: "Workload-managed; may be alternated with Ngidi across the Highveld Tests (TimesLIVE)." },
      { name: "Lungi Ngidi", csid: "f834dcfc", role: "BOWL", matches: 1.0,            // 12
        note: "OUT of Test 1 (viral illness). Back for Centurion at the earliest; last Test Jun 2025." },
      { name: "David Bedingham", csid: "a1b69936", role: "BAT", matches: 0.7,         // 13
        note: "Released to SA A for Test 1; return for Centurion likely, not confirmed." },
      { name: "Tony de Zorzi", csid: "d3a1c63d", role: "BAT", matches: 0.6 },         // 14
      { name: "Keshav Maharaj", csid: "0b60eb09", role: "BOWL", matches: 0.45,        // 15
        note: "Released for Test 1. Route back = a two-spinner XI at Newlands (spin took 23 wkts in the last 2 Newlands Tests)." },
      { name: "Corbin Bosch", csid: "172dff15", role: "AR", matches: 0.4 },           // 16
      { name: "Dane Paterson", csid: "462d7c62", role: "BOWL", matches: 0.05,         // 17
        note: "Ngidi cover; may not stay beyond Test 1." },
    ],
  },
  {
    name: "England", short: "ENG", country: "England", color: "#1C2C5B",
    // PROJECTED 1st-Test XI (named at the toss): four seamers, Lawrence + Root the spin.
    players: [
      { name: "Emilio Gay", csid: "aa710a58", role: "BAT", matches: 2.8,              // 1
        note: "Hit on the finger in the warm-up (10 Dec); played down, Root says all fit." },
      { name: "Ben Duckett", csid: "5f26f677", role: "BAT", matches: 2.95 },          // 2
      { name: "Jordan Cox", csid: "ff154ecd", role: "BAT", matches: 2.9,              // 3
        note: "No. 3 since August; can keep (did when Smith was hurt at Edgbaston)." },
      { name: "Joe Root", csid: "a343262c", role: "BAT", matches: 3.0 },              // 4  captain
      { name: "Harry Brook", csid: "4ae1755b", role: "BAT", matches: 2.95 },          // 5
      { name: "Dan Lawrence", csid: "4b685e2d", role: "AR", matches: 2.85,            // 6
        note: "Main spin option with four seamers (3-6 in the warm-up)." },
      { name: "Jamie Smith", csid: "c834c290", role: "WK", matches: 2.95 },           // 7  keeper
      { name: "Brydon Carse", csid: "cad40f5e", role: "BOWL", matches: 1.95,          // 8
        note: "Tongue's replacement; ~60/40 over Baker for the 4th seam slot. Awaiting a Cricket Regulator disrepute verdict." },
      { name: "Gus Atkinson", csid: "70d57519", role: "BOWL", matches: 2.65,          // 9
        note: "Likely new ball; 4-15 in the warm-up." },
      { name: "Ollie Robinson", csid: "0f3ee070", role: "BOWL", matches: 2.4,         // 10
        note: "New-ball option; fitness history, rotation risk on the 4-day turnarounds." },
      { name: "Jofra Archer", csid: "5574750c", role: "BOWL", matches: 2.3,           // 11
        note: "Workload-managed (rested from the Australia white-ball tour)." },
      { name: "Sonny Baker", csid: "78c12883", role: "BOWL", matches: 1.1,            // 12
        note: "1 Test. The other half of the Carse/Baker 4th-seamer call." },
      { name: "Liam Patterson-White", csid: "d48c0f40", role: "BOWL", matches: 0.9,  // 13
        note: "UNCAPPED left-arm spinner. Tipped to debut at Newlands, not Johannesburg (Telegraph). Priced on county form (fcPrior)." },
      { name: "Sam Cook", csid: "679cd31e", role: "BOWL", matches: 0.75 },            // 14
      { name: "Asa Tribe", csid: "86f84b37", role: "BAT", matches: 0.35,              // 15
        note: "UNCAPPED; McKinney's replacement (151* for the Lions in Pretoria)." },
    ],
  },
];

// Every scheduled ground, with each spelling cricsheet uses. The Wanderers has FIVE ("New
// Wanderers Stadium" to 2017, "The Wanderers Stadium" to 2023, "Wanderers Stadium, Johannesburg"
// from 2026) — and none of them may be a loose '%Wanderers%', which also catches Windhoek's
// "Wanderers" / "Wanderers Cricket Ground".
export const SA_ENG_TEST_VENUES: { canonical: string; variants: string[] }[] = [
  {
    canonical: "The Wanderers Stadium, Johannesburg",
    variants: [
      "New Wanderers Stadium", "New Wanderers Stadium, Johannesburg",
      "The Wanderers Stadium", "The Wanderers Stadium, Johannesburg",
      "Wanderers Stadium, Johannesburg",
    ],
  },
  { canonical: "SuperSport Park, Centurion", variants: ["SuperSport Park", "SuperSport Park, Centurion"] },
  { canonical: "Newlands, Cape Town", variants: ["Newlands", "Newlands, Cape Town"] },
];
