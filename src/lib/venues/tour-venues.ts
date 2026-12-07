// Tour venue context — the SINGLE SOURCE the auction header + venue view read from, so what you
// see matches exactly what the EFPPM valuation engine does (src/lib/valuation/engine.ts). It
// re-exposes the same per-tour schedule + authoritative venue classification the engine builds in
// its isHundred / isLpl blocks, plus a CURATED spin/pace/seam profile per ground (hand-classified
// cricket knowledge — NOT data-derived, and NOT fed into EFPPM; see VENUE_PROFILES note).
//
// Scope today: The Hundred (Men + Women) and LPL only — the two the header was missing. IPL keeps
// its own inline breakdown in the auction route; other tours can be folded in here later.

import {
  THE_HUNDRED_MEN_2026_NAME,
  THE_HUNDRED_WOMEN_2026_NAME,
  HUNDRED_MEN_2026,
  HUNDRED_WOMEN_2026,
  HUNDRED_VENUES,
} from "@/lib/squads/the-hundred-2026";
import {
  LPL_2026_NAME,
  LPL_2026,
  LPL_VENUES,
  LPL_TEAM_SCHEDULE,
} from "@/lib/squads/lpl-2026";
import {
  SA_AUS_ENG_SL_ODI_2026_NAME,
} from "@/lib/squads/sa-aus-eng-sl-odi-2026";
import { getTriOdiTour } from "@/lib/squads/tri-odi-tours";
import {
  computeBatIndex,
  describeBatIndex,
  venueTypeFromBatIndex,
  type BatIndexEntry,
  type BatIndexBasis,
  type BatIndexSource,
} from "./bat-index";
import { getTestTour } from "@/lib/squads/test-tours";
import { ENG_SL_IND_AFG_T20_2026_NAME } from "@/lib/squads/eng-sl-ind-afg-t20-2026";
import { PAK_SL_IND_WI_T20_2026_NAME } from "@/lib/squads/pak-sl-ind-wi-t20-2026";
import { canonicalVenue } from "@/lib/registry/venues";
import {
  CPL_2026_NAME,
  CPL_VENUES,
  CPL_TEAM_SCHEDULE,
  CPL_TOURNAMENT_SCHEDULE,
  CPL_VENUE_BASIS,
} from "@/lib/squads/cpl-2026";
import {
  WBBL_2026_NAME,
  WBBL_VENUES,
  WBBL_HOME,
  WBBL_TEAM_SCHEDULE,
} from "@/lib/squads/wbbl-2026";
import {
  BBL_2026_NAME,
  BBL_VENUES,
  BBL_HOME,
  BBL_TEAM_SCHEDULE,
} from "@/lib/squads/bbl-2026";

export type VenueType = "bat_road" | "balanced" | "bowl_friendly";

// Human labels for the three bat/bowl classes (the character EFPPM actually uses).
export const VENUE_TYPE_LABEL: Record<VenueType, string> = {
  bat_road: "Bat-friendly",
  balanced: "Balanced",
  bowl_friendly: "Bowl-friendly",
};
// Short header pill text.
export const VENUE_TYPE_SHORT: Record<VenueType, string> = {
  bat_road: "Bat",
  balanced: "Bal",
  bowl_friendly: "Bowl",
};

// ── Curated pitch profiles (spin / pace / seam) ────────────────────────────────
// IMPORTANT — this is CURATED cricket knowledge, not a computed stat. We have NO bowler-style
// data (players.bowl_style is empty for all 8,661 players; the venues table's pace/spin wicket%
// columns are entirely NULL), so a data-derived spin-vs-pace split is not possible today. These
// pace/swing/turn readings (1–5, for July/Aug conditions) and notes are a manual classification
// for transparency in the venue view. They do NOT influence valuation — EFPPM only uses the
// bat/bowl (bat_road/balanced/bowl_friendly) class above.
export type PitchStyle = "pace" | "seam-swing" | "spin" | "mixed";

export interface VenueProfile {
  style: PitchStyle; // dominant bowling threat
  pace: number; // 1–5: pace off the surface / carry & bounce
  swing: number; // 1–5: lateral / new-ball movement
  turn: number; // 1–5: grip & spin
  note: string; // curated prose
}

// Keyed by canonical venue name (matching HUNDRED_VENUES / LPL_VENUES canonicals).
export const VENUE_PROFILES: Record<string, VenueProfile> = {
  // — The Hundred: 8 English grounds (July/Aug: seam & swing early, dry pitches take some turn) —
  "Lord's, London": {
    style: "seam-swing", pace: 3, swing: 4, turn: 2,
    note: "The slope aids seam movement and new-ball swing under cloud. Traditionally the more bowl-dominant London ground; spin has limited purchase.",
  },
  "Kennington Oval, London": {
    style: "mixed", pace: 4, swing: 3, turn: 3,
    note: "Hard, true surface with genuine pace and bounce early. The driest London pitch — it wears and offers the most turn of the English grounds later on.",
  },
  "Trent Bridge, Nottingham": {
    style: "seam-swing", pace: 3, swing: 5, turn: 2,
    note: "The classic English swing bowler's ground — pronounced lateral movement with the Duke's ball. Short square boundaries reward power hitting once the ball stops moving.",
  },
  "Edgbaston, Birmingham": {
    style: "pace", pace: 4, swing: 3, turn: 2,
    note: "Pace and carry with early seam; becomes good for strokeplay once the ball softens. Big-occasion ground.",
  },
  "Sophia Gardens, Cardiff": {
    style: "spin", pace: 2, swing: 3, turn: 3,
    note: "Slower, lower Welsh surface — the most spin/slower-ball-friendly of the English venues. Some seam early; hard to hit through the line.",
  },
  "Headingley, Leeds": {
    style: "seam-swing", pace: 3, swing: 4, turn: 2,
    note: "Seam and swing when overcast, pace off the surface; flattens into a good batting deck when the sun's out.",
  },
  "Old Trafford, Manchester": {
    style: "mixed", pace: 4, swing: 3, turn: 3,
    note: "Good pace and bounce; the surface grips and turns as it wears, so spin plays a bigger role here than at most English grounds.",
  },
  "The Rose Bowl, Southampton": {
    style: "pace", pace: 4, swing: 3, turn: 3,
    note: "True surface with pace and bounce — among the better batting decks in the pool; spin gets some grip later in the innings.",
  },
  // — ENG v SL + IND v AFG twin T20I tour: the three English grounds above are reused; Delhi is new —
  "Arun Jaitley Stadium, Delhi": {
    style: "spin", pace: 2, swing: 2, turn: 4,
    note: "Small, dry Delhi ground with short straight boundaries — high-scoring, but the surface is slow and grips, so wrist spin and change-of-pace do the damage. September heat leaves it drier still.",
  },
  // — LPL: Sri Lankan grounds (subcontinent — slow, low, spin-dominant; evening dew a factor) —
  "Sinhalese Sports Club Ground, Colombo": {
    style: "spin", pace: 2, swing: 2, turn: 5,
    note: "Slow, low and dry — heavy assistance for spin, and pace bowlers rely on cutters and change-ups. Among the most bowl-dominant surfaces in the pool.",
  },
  "Rangiri Dambulla International Stadium": {
    style: "spin", pace: 2, swing: 2, turn: 4,
    note: "Slow subcontinental surface — grip and turn for spin and effective slower balls. Scoring gets harder as the pitch wears.",
  },
  "Pallekele International Cricket Stadium": {
    style: "spin", pace: 3, swing: 2, turn: 4,
    note: "A touch more pace and carry than the Colombo/Dambulla decks, but spin is still key. Heavy evening dew can flip the toss advantage under lights.",
  },
  "R Premadasa Stadium, Colombo": {
    style: "spin", pace: 3, swing: 2, turn: 4,
    note: "Playoffs venue — two-paced surface with spin assistance; heavy evening dew makes chasing easier under lights.",
  },
  // — BBL|16: the eleven men's grounds (7 Dec 2026). Curated reads, cross-checked against the
  // data-derived men's BBL/T20 wicket split shown beside them (2020 onward) — the numbers quoted in
  // the notes are from that split, so the prose and the bars can't contradict each other. —
  "Perth Stadium": {
    style: "pace", pace: 5, swing: 2, turn: 2,
    note: "The fastest, bounciest pitch in Australia, with long square boundaries — tall and express quicks thrive. Bowlers out-earn batters here more than anywhere else in the league. Spin mostly holds an end, though wrist-spin can use the bounce.",
  },
  "Brisbane Cricket Ground, Woolloongabba": {
    style: "pace", pace: 4, swing: 3, turn: 2,
    note: "Pace, bounce and some movement under lights. Quicks strike every 16 balls at 23 a wicket; spinners are tidy (7.6 an over) but rarely take wickets (29.5 a wicket).",
  },
  "Bellerive Oval": {
    style: "seam-swing", pace: 3, swing: 4, turn: 2,
    note: "Cool, breezy Hobart evenings help seam and swing, and the quicks strike often (every 17 balls, 24 a wicket). A decent batting deck once set; spinners are mainly there to hold an end.",
  },
  "Adelaide Oval": {
    style: "mixed", pace: 3, swing: 2, turn: 3,
    note: "True drop-in pitch; short square boundaries but long straight ones, so spinners bowling straight are hard to hit. Spin is the better type here — 7.6 an over and 25.7 a wicket against pace's 8.8 and 27.4.",
  },
  "Melbourne Cricket Ground": {
    style: "mixed", pace: 3, swing: 2, turn: 3,
    note: "The biggest boundaries in the league (about 8 sixes a game, the fewest of the main grounds) on a slower drop-in pitch. Spin and pace-off bowling are hard to get away (spin 7.3 an over). Clearly a bowler's ground.",
  },
  "Sydney Cricket Ground": {
    style: "spin", pace: 2, swing: 2, turn: 4,
    note: "Australia's spin ground — dry, slower, and grips more as it wears. Spinners go at 7.2 an over with the best average of any type here; pace is expensive (8.6). The Sixers have long built their home attack around spin.",
  },
  "Sydney Showground Stadium": {
    style: "pace", pace: 2, swing: 2, turn: 2,
    note: "Slow, low surface where seamers' cutters and slower balls do the damage — the best pace numbers in the league (every 16 balls, 21 a wicket). Spinners are economical (7.7 an over) but take few wickets (30 a wicket).",
  },
  "Manuka Oval": {
    style: "spin", pace: 2, swing: 2, turn: 4,
    note: "Small, dry Canberra ground that turns — spin takes 38% of the wickets at 24 each, clearly better than pace (27.5). Seamers who take pace off do better than those who hit the deck.",
  },
  "University of Tasmania Stadium, Launceston": {
    style: "seam-swing", pace: 3, swing: 4, turn: 2,
    note: "Cold, often damp Tasmanian ground — seamers have taken 81% of the wickets at 16 each. Only 4 men's BBL games on record, so treat this as a lean, not a fact.",
  },
  "Junction Oval, Melbourne": {
    style: "mixed", pace: 3, swing: 3, turn: 2,
    note: "Small suburban St Kilda ground (Victoria's Shield home), new to the men's BBL — only 2 games on record. Expect short boundaries and plenty of sixes; no reliable spin/pace read yet.",
  },
  "MA Chidambaram Stadium, Chepauk": {
    style: "spin", pace: 2, swing: 2, turn: 4,
    note: "Slow, dry Chennai surface that grips — traditionally CSK's spin fortress in the IPL. Hosts one game (the opener, Renegades v Scorchers, 12 Dec), in the north-east monsoon season, so rain and evening dew are both live risks.",
  },
};

// ENG v SL + IND v AFG twin T20I tour, Sep 2026. `variants` matter: cricsheet renamed the English
// grounds ~2021 by appending the city, so the pre- and post-rename spellings must be merged or a
// famous ground reads as a 3-match sample. (The shared venue registry already merges these three
// pairs; they are listed explicitly anyway, because `variants` is what /api/venues queries with.)
// `type` here is only a seed — withBatIndex DERIVES the real label from the measured index.
//
// NOTE: Delhi's pre-2019 history sits under a SEPARATE registry entry, "Feroz Shah Kotla" (80
// matches) — the same ground before it was renamed, not merged by build_venue_registry.py. It is
// left out because the Bat Index window is 2-4 years, so those rows would be excluded regardless;
// worth merging in the generator if a future tour needs Delhi's long history.
export const TWIN_T20_VENUES: Array<{
  canonical: string;
  variants: string[];
  type: VenueType;
  country: "ENG" | "IND";
}> = [
  { canonical: "The Rose Bowl, Southampton", variants: ["The Rose Bowl", "The Rose Bowl, Southampton"], type: "balanced", country: "ENG" },
  { canonical: "Sophia Gardens, Cardiff", variants: ["Sophia Gardens", "Sophia Gardens, Cardiff"], type: "balanced", country: "ENG" },
  { canonical: "Old Trafford, Manchester", variants: ["Old Trafford", "Old Trafford, Manchester"], type: "balanced", country: "ENG" },
  { canonical: "Arun Jaitley Stadium, Delhi", variants: ["Arun Jaitley Stadium", "Arun Jaitley Stadium, Delhi"], type: "bat_road", country: "IND" },
];

// PAK v SL + IND v WI T20I 2026 — four grounds. Variant lists derived from the data (7 Oct 2026),
// not written by hand. Deliberately EXCLUDED: "Lal Bahadur Shastri Stadium, Hyderabad, Deccan" and
// "Niaz Stadium, Hyderabad" (the latter is in PAKISTAN) — a '%Hyderabad%' read would fold both in.
export const PAK_SL_IND_WI_T20_VENUES: Array<{
  canonical: string;
  variants: string[];
  type: VenueType;
  series: "PAK v SL" | "IND v WI";
  games: number;
}> = [
  { canonical: "Rawalpindi Cricket Stadium", variants: ["Rawalpindi Cricket Stadium"], type: "bat_road", series: "PAK v SL", games: 3 },
  { canonical: "JSCA International Stadium Complex, Ranchi", variants: ["JSCA International Stadium Complex", "JSCA International Stadium Complex, Ranchi"], type: "balanced", series: "IND v WI", games: 1 },
  { canonical: "Holkar Cricket Stadium, Indore", variants: ["Holkar Cricket Stadium", "Holkar Cricket Stadium, Indore"], type: "bat_road", series: "IND v WI", games: 1 },
  { canonical: "Rajiv Gandhi International Stadium, Uppal, Hyderabad", variants: ["Rajiv Gandhi International Stadium", "Rajiv Gandhi International Stadium, Uppal", "Rajiv Gandhi International Stadium, Uppal, Hyderabad"], type: "bat_road", series: "IND v WI", games: 1 },
];

// SA v AUS + ENG v SL ODI 2026 — six grounds, three per series, one match each.
//
// ⚠️ THE VARIANT LISTS HERE ARE LOAD-BEARING, and two of the six are genuine traps that a
// hand-written list gets wrong (exactly the failure build_venue_registry.py exists to prevent):
//
//  - THE WANDERERS, JOHANNESBURG has FOUR spellings in our data — "New Wanderers Stadium" (59
//    matches), "The Wanderers Stadium, Johannesburg" (45), "The Wanderers Stadium" (21) and
//    "New Wanderers Stadium, Johannesburg" (6). Taking only the obvious two loses more than half
//    the ground's history. Worse, a LIKE '%wanderers%' read also swallows "Wanderers Cricket
//    Ground, Windhoek" (51 matches) — a different ground in NAMIBIA. Folding Windhoek in moved
//    this ground's measured ODI bat/bowl ratio from 0.93 to 0.73, i.e. from balanced to one of the
//    most bowler-friendly reads in the pool. Both Windhoek spellings are deliberately absent below,
//    as is the bare ambiguous "Wanderers" (1 match).
//  - POTCHEFSTROOM has been renamed twice: JB Marks Oval today, Senwes Park before that, Sedgars
//    Park before that, and it also appears as "North West Cricket Stadium, Potchefstroom". All five
//    spellings are the same square; listing only "Senwes Park, Potchefstroom" finds 7 matches
//    instead of 43.
//
// `type` is only a SEED — withBatIndex derives the real label from the measured index. Seeds are
// the men's ODI read since 2019 with these variants folded: Riverside 1.12, Headingley 0.94,
// The Oval 0.90, Kingsmead 0.73, Wanderers 0.93, Potchefstroom 1.05. Note the samples are small
// (3-10 ODIs each), which is one more reason venue is display-only and never priced.
export const SA_AUS_ENG_SL_ODI_VENUES: Array<{
  canonical: string;
  variants: string[];
  type: VenueType;
  series: "ENG v SL" | "SA v AUS";
}> = [
  { canonical: "Riverside Ground, Chester-le-Street", variants: ["Riverside Ground", "Riverside Ground, Chester-le-Street"], type: "bat_road", series: "ENG v SL" },
  { canonical: "Headingley, Leeds", variants: ["Headingley", "Headingley, Leeds"], type: "bowl_friendly", series: "ENG v SL" },
  { canonical: "Kennington Oval, London", variants: ["Kennington Oval", "Kennington Oval, London"], type: "bowl_friendly", series: "ENG v SL" },
  { canonical: "Kingsmead, Durban", variants: ["Kingsmead", "Kingsmead, Durban"], type: "bowl_friendly", series: "SA v AUS" },
  { canonical: "The Wanderers Stadium, Johannesburg", variants: ["New Wanderers Stadium", "New Wanderers Stadium, Johannesburg", "The Wanderers Stadium", "The Wanderers Stadium, Johannesburg"], type: "bowl_friendly", series: "SA v AUS" },
  { canonical: "JB Marks Oval, Potchefstroom", variants: ["Senwes Park", "Senwes Park, Potchefstroom", "Sedgars Park", "Sedgars Park, Potchefstroom", "North West Cricket Stadium, Potchefstroom"], type: "balanced", series: "SA v AUS" },
];

// ── Tour context ───────────────────────────────────────────────────────────────

export interface TourVenue {
  canonical: string;
  variants: string[];
  type: VenueType;
  // Bat Index — reporting only, never priced (see src/lib/venues/bat-index.ts). >median favours
  // batting, <median favours bowling. `batIndexMatches` is the sample; a 5-match read is weak.
  batIndex?: number;
  batIndexMatches?: number;
  // Reuse the source type rather than re-listing the window labels: this was a hardcoded
  // "2yr" | "4yr" | "neutral" that had silently gone stale when the red basis added its own windows,
  // and the mismatch was masked by the `as` cast at the end of withBatIndex().
  batIndexSource?: BatIndexSource;
  batIndexLabel?: string;
}

/** League median Bat Index, so a ground can be read RELATIVE to it (the median is ~0.90, not 1.0). */
export interface TourVenueContextExtras {
  batIndexMedian?: number;
}

export interface TourVenueContext {
  tour: string;
  neutral: boolean; // true = festival with no home grounds (LPL)
  gender: "male" | "female";
  // FP formats to read venue history from (matches engine's venueFormats).
  venueFormats: string[];
  venueWindowMonths: number; // recency window the engine uses for venue reads
  venues: TourVenue[];
  // teamShort -> its schedule (venue canonical + games). Games can be fractional for Hundred away.
  teamSchedule: Record<string, Array<{ venue: string; games: number }>>;
  // teamShort -> home ground canonical (null for neutral festivals).
  homeOf: Record<string, string | null>;
  // League median Bat Index — read every ground RELATIVE to this (it is ~0.90, not 1.0, because a
  // wicket is worth 30 points so bowlers out-earn batters on average).
  batIndexMedian?: number;
  // The full canonical-ground -> Bat Index map this context was built from. Carried on the context
  // purely so a caller that needs the raw entries (/api/venues wants batFp/bowlFp, which the
  // per-venue fields above don't carry) can reuse it instead of re-running computeBatIndex — that's
  // a second full scan of match_performances, i.e. a whole extra network round-trip on Turso.
  // Same object, same numbers; NOT serialized into any API response.
  batIndexByGround?: Map<string, BatIndexEntry>;
}

// Decorates each venue with its Bat Index (reporting only — it never affects a price).
async function withBatIndex(
  venues: TourVenue[],
  gender: "male" | "female",
  // Red-ball tours MUST pass "red". A Test tour reading the white-ball index would report a T20
  // Lord's as if it were a Test Lord's, which is worse than showing nothing at all.
  basis: BatIndexBasis = "white"
): Promise<{
  venues: TourVenue[];
  batIndexMedian: number;
  batIndexByGround: Map<string, BatIndexEntry>;
}> {
  const { byGround, median } = await computeBatIndex(gender, basis);
  return {
    median,
    batIndexMedian: median,
    // handed back so callers can reuse this computation rather than repeat the scan
    batIndexByGround: byGround,
    venues: venues.map((v) => {
      // The tour files' canonical spelling may differ from the registry's, so map it first.
      const e = byGround.get(canonicalVenue(v.canonical));
      if (!e) return v;
      return {
        ...v,
        // DERIVED, not the hand-typed value: the curated `type` fields were mis-calibrated against
        // 1.0 instead of the ~0.906 median and had 5 of 8 CPL grounds wrong. Deriving it here means
        // the label can never drift from the data again. Falls back to the curated type only when a
        // ground has no usable sample.
        type: e.source === "neutral" ? v.type : venueTypeFromBatIndex(e.batIndex, median),
        batIndex: e.batIndex,
        batIndexMatches: e.matches,
        batIndexSource: e.source,
        batIndexLabel:
          e.source === "neutral" ? "No usable sample" : describeBatIndex(e.batIndex, median).label,
      };
    }),
  } as {
    venues: TourVenue[];
    batIndexMedian: number;
    median: number;
    batIndexByGround: Map<string, BatIndexEntry>;
  };
}

// Returns the venue context for a tour name, or null if the tour has no home/venue model here yet.
export async function getTourVenueContext(tournamentName: string): Promise<TourVenueContext | null> {
  const isHundredMen = tournamentName === THE_HUNDRED_MEN_2026_NAME;
  const isHundredWomen = tournamentName === THE_HUNDRED_WOMEN_2026_NAME;
  const isLpl = tournamentName === LPL_2026_NAME;
  const isCpl = tournamentName === CPL_2026_NAME;
  const testTour = getTestTour(tournamentName);
  const isTwinT20 = tournamentName === ENG_SL_IND_AFG_T20_2026_NAME;
  const isPakSlIndWi = tournamentName === PAK_SL_IND_WI_T20_2026_NAME;
  const isTwinOdi = tournamentName === SA_AUS_ENG_SL_ODI_2026_NAME;
  const triTour = getTriOdiTour(tournamentName);

  if (triTour) {
    // Every game at one neutral ground. A context is still required — without one the board falls
    // back to a ~151k-row IPL+T20 venue scan on every load.
    const d = await withBatIndex(
      triTour.venues.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })),
      "male"
    );
    const sched = triTour.schedule;
    return {
      tour: tournamentName,
      neutral: triTour.host == null,
      gender: "male",
      venueFormats: ["ODI"],
      venueWindowMonths: 60,
      venues: d.venues,
      batIndexMedian: d.batIndexMedian,
      batIndexByGround: d.batIndexByGround,
      teamSchedule: Object.fromEntries(triTour.teams.map((t) => [t.short, sched])),
      homeOf: Object.fromEntries(triTour.teams.map((t) => [t.short, null])),
    };
  }

  if (isHundredMen || isHundredWomen) {
    const teams = isHundredMen ? HUNDRED_MEN_2026 : HUNDRED_WOMEN_2026;
    const grounds = HUNDRED_VENUES.map((v) => v.canonical);
    const teamSchedule: TourVenueContext["teamSchedule"] = {};
    const homeOf: TourVenueContext["homeOf"] = {};
    for (const t of teams) {
      // Mirror the engine: home ground x4 + the other 7 grounds spread (~4/7 each).
      const away = grounds
        .filter((g) => g !== t.home)
        .map((g) => ({ venue: g, games: 4 / 7 }));
      teamSchedule[t.short] = [{ venue: t.home, games: 4 }, ...away];
      homeOf[t.short] = t.home;
    }
    return {
      tour: tournamentName,
      neutral: false,
      gender: isHundredMen ? "male" : "female",
      venueFormats: ["HUN", "T20"],
      venueWindowMonths: 30,
      ...(await (async () => { const d = await withBatIndex(HUNDRED_VENUES.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })), isHundredWomen ? "female" : "male"); return { venues: d.venues, batIndexMedian: d.batIndexMedian, batIndexByGround: d.batIndexByGround }; })()),
      teamSchedule,
      homeOf,
    };
  }

  if (isLpl) {
    const homeOf: TourVenueContext["homeOf"] = {};
    for (const t of LPL_2026) homeOf[t.short] = null; // neutral festival
    return {
      tour: tournamentName,
      neutral: true,
      gender: "male",
      venueFormats: ["LPL", "T20"],
      venueWindowMonths: 60,
      // Only the 3 league grounds carry a per-team schedule; Premadasa is a playoffs-only venue.
      ...(await (async () => { const d = await withBatIndex(LPL_VENUES.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })), "male"); return { venues: d.venues, batIndexMedian: d.batIndexMedian, batIndexByGround: d.batIndexByGround }; })()),
      teamSchedule: LPL_TEAM_SCHEDULE,
      homeOf,
    };
  }

  if (tournamentName === WBBL_2026_NAME) {
    // Eight home grounds, real home legs (REN/STA 6 of 10 at Junction, HEA/HUR/SCO/SIX/THU 4).
    // Read on WOMEN'S white-ball data — never the men's BBL read of the same ground.
    const d = await withBatIndex(
      WBBL_VENUES.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })),
      "female"
    );
    return {
      tour: tournamentName,
      neutral: false,
      gender: "female",
      venueFormats: ["WBBL", "T20"],
      venueWindowMonths: 36,
      venues: d.venues,
      batIndexMedian: d.batIndexMedian,
      batIndexByGround: d.batIndexByGround,
      teamSchedule: WBBL_TEAM_SCHEDULE,
      homeOf: WBBL_HOME,
    };
  }

  if (tournamentName === BBL_2026_NAME) {
    // Eight home grounds plus the regional "home" games clubs take on the road (Geelong, Launceston,
    // Canberra, Coffs Harbour...). Read on MEN'S data — never the WBBL read of the same ground.
    const d = await withBatIndex(
      BBL_VENUES.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })),
      "male"
    );
    return {
      tour: tournamentName,
      neutral: false,
      gender: "male",
      venueFormats: ["BBL", "T20"],
      venueWindowMonths: 36,
      venues: d.venues,
      batIndexMedian: d.batIndexMedian,
      batIndexByGround: d.batIndexByGround,
      teamSchedule: BBL_TEAM_SCHEDULE,
      homeOf: BBL_HOME,
    };
  }

  if (isCpl) {
    // Unlike LPL this is NOT a neutral festival: CPL's legs are regional, so each franchise plays
    // 4–5 of its 10 league games at its own ground. Home grounds are therefore real.
    const homeOf: TourVenueContext["homeOf"] = {
      ABF: "Sir Vivian Richards Stadium, North Sound, Antigua",
      BAR: "Kensington Oval, Bridgetown, Barbados",
      GAW: "Providence Stadium, Guyana",
      JAM: "Sabina Park, Kingston, Jamaica",
      SKN: "Warner Park, Basseterre, St Kitts",
      SLK: "Daren Sammy National Cricket Stadium, Gros Islet, St Lucia",
      TKR: "Queen's Park Oval, Port of Spain, Trinidad",
    };
    return {
      tour: tournamentName,
      neutral: false,
      gender: "male",
      venueFormats: ["CPL", "T20"],
      venueWindowMonths: 60,
      ...(await (async () => { const d = await withBatIndex(CPL_VENUES.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })), "male"); return { venues: d.venues, batIndexMedian: d.batIndexMedian, batIndexByGround: d.batIndexByGround }; })()),
      // Mirror the engine: honour CPL_VENUE_BASIS so the header chip never disagrees with valuations.
      teamSchedule:
        CPL_VENUE_BASIS === "tournament"
          ? Object.fromEntries(Object.keys(CPL_TEAM_SCHEDULE).map((t) => [t, CPL_TOURNAMENT_SCHEDULE]))
          : CPL_TEAM_SCHEDULE,
      homeOf: CPL_VENUE_BASIS === "tournament"
        ? Object.fromEntries(Object.keys(CPL_TEAM_SCHEDULE).map((t) => [t, null]))
        : homeOf,
    };
  }

  if (isPakSlIndWi) {
    // Same shape as the first twin: two series, no shared ground, so a real per-team schedule.
    // PAK v SL is all Rawalpindi (Pakistan genuinely at home); IND v WI moves Ranchi -> Indore ->
    // Hyderabad. homeOf stays null for India (three grounds in six days) for consistency with the
    // other twins. The context exists mainly so /api/auction/[id] skips the ~151k-row fallback scan.
    const sched = (series: "PAK v SL" | "IND v WI") =>
      PAK_SL_IND_WI_T20_VENUES.filter((v) => v.series === series).map((v) => ({
        venue: v.canonical,
        games: v.games,
      }));
    const pakSched = sched("PAK v SL");
    const indSched = sched("IND v WI");
    const d = await withBatIndex(
      PAK_SL_IND_WI_T20_VENUES.map((v) => ({ canonical: v.canonical, variants: v.variants, type: v.type })),
      "male"
    );
    return {
      tour: tournamentName,
      neutral: false,
      gender: "male",
      // T20Is alone are thin at these grounds; pool the franchise 20-over cricket on the same
      // squares (PSL at Rawalpindi, IPL at the Indian grounds).
      venueFormats: ["T20", "IPL", "PSL"],
      venueWindowMonths: 30,
      venues: d.venues,
      batIndexMedian: d.batIndexMedian,
      batIndexByGround: d.batIndexByGround,
      teamSchedule: { PAK: pakSched, SL: pakSched, IND: indSched, WI: indSched },
      homeOf: { PAK: "Rawalpindi Cricket Stadium", SL: null, IND: null, WI: null },
    };
  }

  if (isTwinT20) {
    // Four grounds across two series, and the two halves of the pool never share one: ENG and SL
    // play Southampton -> Cardiff -> Old Trafford, IND and AFG play all three in Delhi. So this is
    // a real per-team schedule, not a festival — `neutral` is false, but no side has a home ground
    // in any meaningful sense (England are nominally home in all three English matches, yet the
    // series is three grounds in five days), so homeOf is null throughout and the header shows the
    // schedule instead.
    //
    // Giving this tour a context at all is not cosmetic. /api/auction/[id] falls back to a full
    // IPL+T20 venue scan (~151k rows) whenever getTourVenueContext returns null, on every single
    // board load — that fallback was the largest rows-read consumer on the Turso account. The
    // single-series bilaterals still take it; this one does not.
    const engSchedule = TWIN_T20_VENUES.filter((v) => v.country === "ENG").map((v) => ({
      venue: v.canonical,
      games: 1,
    }));
    const delhiSchedule = [{ venue: "Arun Jaitley Stadium, Delhi", games: 3 }];
    return {
      tour: tournamentName,
      neutral: false,
      gender: "male",
      // Men's T20Is alone are thin at these grounds (6-9 at each English one), so the venue read
      // pools the domestic/franchise 20-over cricket played on the same squares: Blast and Hundred
      // in England, IPL in Delhi. Same reasoning as the Hundred's ["HUN","T20"].
      venueFormats: ["T20", "IPL", "BLAST", "HUN"],
      venueWindowMonths: 30,
      ...(await (async () => {
        const d = await withBatIndex(
          TWIN_T20_VENUES.map((v) => ({
            canonical: v.canonical,
            variants: v.variants,
            type: v.type,
          })),
          "male"
        );
        return {
          venues: d.venues,
          batIndexMedian: d.batIndexMedian,
          batIndexByGround: d.batIndexByGround,
        };
      })()),
      teamSchedule: {
        ENG: engSchedule,
        SL: engSchedule,
        IND: delhiSchedule,
        AFG: delhiSchedule,
      },
      homeOf: { ENG: null, SL: null, IND: null, AFG: null },
    };
  }

  if (isTwinOdi) {
    // Same shape as the T20 twin: two series, no shared grounds, so a real per-team schedule but no
    // meaningful home ground (England are nominally home for three ODIs in five days across three
    // counties; South Africa likewise across three provinces). homeOf is null throughout and the
    // header shows the schedule instead.
    //
    // As with the T20 twin, giving this tour a context at all is a performance decision as much as
    // a display one: /api/auction/[id] falls back to a full IPL+T20 venue scan (~151k rows) on
    // every board load whenever getTourVenueContext returns null.
    const engSchedule = SA_AUS_ENG_SL_ODI_VENUES.filter((v) => v.series === "ENG v SL").map((v) => ({
      venue: v.canonical,
      games: 1,
    }));
    const saSchedule = SA_AUS_ENG_SL_ODI_VENUES.filter((v) => v.series === "SA v AUS").map((v) => ({
      venue: v.canonical,
      games: 1,
    }));
    return {
      tour: tournamentName,
      neutral: false,
      gender: "male",
      // ODI ONLY — deliberately NOT the T20 twin's ["T20","IPL","BLAST","HUN"]. That tour pooled
      // 20-over cricket played on the same squares because men's T20Is alone were too thin there.
      // Here the question is a 50-over one, and pooling T20 form onto it would import a different
      // game's scoring rate into the bat/bowl ratio for no gain.
      venueFormats: ["ODI"],
      // 60 months, not 30: these six grounds host 3-10 men's ODIs between them in a 30-month
      // window. A wider window is the only way the Bat Index reads anything at all — and it is why
      // the numbers are still reported as weak rather than leaned on.
      venueWindowMonths: 60,
      ...(await (async () => {
        const d = await withBatIndex(
          SA_AUS_ENG_SL_ODI_VENUES.map((v) => ({
            canonical: v.canonical,
            variants: v.variants,
            type: v.type,
          })),
          "male"
        );
        return {
          venues: d.venues,
          batIndexMedian: d.batIndexMedian,
          batIndexByGround: d.batIndexByGround,
        };
      })()),
      teamSchedule: {
        ENG: engSchedule,
        SL: engSchedule,
        SA: saSchedule,
        AUS: saSchedule,
      },
      homeOf: { ENG: null, SL: null, SA: null, AUS: null },
    };
  }

  if (testTour) {
    // Every ground is in the HOST country, so `neutral` is false — but no ONE ground is a "home" for
    // either side across a 3-Test series, so homeOf is null for both and the header shows the
    // schedule rather than a single home venue. Each ground hosts exactly one Test.
    const schedule = testTour.venues.map((v) => ({ venue: v.canonical, games: 1 }));
    return {
      tour: tournamentName,
      neutral: false,
      gender: "male",
      // TEST only — see BAT_INDEX_RED_FORMATS. FC is ingested but deliberately not read here.
      venueFormats: ["TEST"],
      // Matches the red basis' fallback window; a Test ground needs years, not months, for a sample.
      venueWindowMonths: 60,
      ...(await (async () => {
        const d = await withBatIndex(
          // `type` is a required field but is DERIVED inside withBatIndex from the measured index —
          // the seed value here is only the fallback for a ground with no usable Test sample.
          testTour.venues.map((v) => ({
            canonical: v.canonical,
            variants: v.variants,
            type: "balanced" as VenueType,
          })),
          "male",
          "red"
        );
        return {
          venues: d.venues,
          batIndexMedian: d.batIndexMedian,
          batIndexByGround: d.batIndexByGround,
        };
      })()),
      teamSchedule: { ENG: schedule, PAK: schedule },
      homeOf: { ENG: null, PAK: null },
    };
  }

  return null;
}

// Per-team venue summary for the auction header: home ground (+ games + its class) and the
// bat/bowl breakdown across the team's whole schedule (games rounded for display).
export interface TeamVenueSummary {
  neutral: boolean;
  home: string | null; // canonical home ground (null for neutral festivals)
  homeGames: number;
  homeType: VenueType | null;
  // schedule bat/bowl breakdown (rounded game counts by class)
  batGames: number;
  balancedGames: number;
  bowlGames: number;
  // Per-ground detail for the header tooltip: which grounds, how many games at each, and each
  // ground's measured Bat Index. Sorted most-played first.
  breakdown: Array<{
    venue: string; // canonical
    games: number;
    type: VenueType | null;
    batIndex: number | null;
    batIndexMatches: number | null;
  }>;
}

// The team-header chip answers "does THIS team's schedule help batters or bowlers more than the
// other teams' schedules?" — a comparison between grounds in the same tour. The per-ground `type`
// is ABSOLUTE (who out-earns whom at that ground; see venueTypeFromBatIndex), and under Dream11
// scoring bowlers out-earn batters at almost every ground, so for BBL|16 the absolute class read
// "Bowl-friendly"/"Balanced" for all eleven grounds and the chip told you nothing (7 Dec 2026).
// So the chip and the games mix use the ground's Bat Index RELATIVE to the median of this tour's
// own sampled grounds, with the same ±3% "typical" band describeBatIndex uses. A ground with no
// usable sample is null (not counted) — it used to inherit a placeholder "balanced".
const TOUR_RELATIVE_BAND = 0.03;
export function tourRelativeTypes(venues: TourVenue[]): Map<string, VenueType | null> {
  const sampled = venues
    .filter((v) => v.batIndex != null && v.batIndexSource !== "neutral")
    .map((v) => v.batIndex as number)
    .sort((a, b) => a - b);
  const out = new Map<string, VenueType | null>();
  if (sampled.length === 0) {
    for (const v of venues) out.set(v.canonical, null);
    return out;
  }
  const mid = Math.floor(sampled.length / 2);
  const median = sampled.length % 2 ? sampled[mid] : (sampled[mid - 1] + sampled[mid]) / 2;
  for (const v of venues) {
    if (v.batIndex == null || v.batIndexSource === "neutral") {
      out.set(v.canonical, null);
      continue;
    }
    const rel = v.batIndex / median - 1;
    out.set(v.canonical, rel > TOUR_RELATIVE_BAND ? "bat_road" : rel < -TOUR_RELATIVE_BAND ? "bowl_friendly" : "balanced");
  }
  return out;
}

export function buildTeamVenueSummaries(
  ctx: TourVenueContext
): Record<string, TeamVenueSummary> {
  const typeOf = tourRelativeTypes(ctx.venues);
  const idxOf = new Map(ctx.venues.map((v) => [v.canonical, v] as const));
  const out: Record<string, TeamVenueSummary> = {};
  for (const [team, schedule] of Object.entries(ctx.teamSchedule)) {
    let bat = 0, bal = 0, bowl = 0;
    for (const { venue, games } of schedule) {
      const t = typeOf.get(venue);
      if (t === "bat_road") bat += games;
      else if (t === "balanced") bal += games;
      else if (t === "bowl_friendly") bowl += games;
    }
    const home = ctx.homeOf[team] ?? null;
    out[team] = {
      neutral: ctx.neutral,
      home,
      homeGames: home ? (ctx.teamSchedule[team].find((s) => s.venue === home)?.games ?? 0) : 0,
      homeType: home ? (typeOf.get(home) ?? null) : null,
      batGames: Math.round(bat),
      balancedGames: Math.round(bal),
      bowlGames: Math.round(bowl),
      breakdown: [...schedule]
        .sort((a, b) => b.games - a.games)
        .map(({ venue, games }) => {
          const v = idxOf.get(venue);
          return {
            venue,
            games: Math.round(games * 10) / 10, // Hundred away games are fractional
            type: typeOf.get(venue) ?? null,
            batIndex: v?.batIndex != null ? Math.round(v.batIndex * 1000) / 1000 : null,
            batIndexMatches: v?.batIndexMatches ?? null,
          };
        }),
    };
  }
  return out;
}
