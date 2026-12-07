// Tour-level bat-vs-bowl "general stats" — the always-visible auction-header signal that says, for
// THIS tour's format, whether history rewards batting or bowling and by how much. Works for EVERY
// tour (not just the venue-model ones) because it's scoped by format + gender, not by ground.
// T20 tours: Dream11 batting points ÷ bowling points (7 Dec 2026); Hundred / ODI tours: the role split
// (batter/keeper FP vs bowler FP). Reporting only — venue affects no price since 5 Aug 2026.

import { sqlite } from "@/db";
import { BAT_PTS_SQL, BOWL_PTS_SQL, T20_RULE_FORMATS } from "@/lib/venues/discipline-points";
import { WOMENS_T20_WC_2026_NAME } from "@/lib/squads/womens-t20-wc-2026";
import { IND_VS_ENG_T20_2026_NAME } from "@/lib/squads/ind-vs-eng-t20-2026";
import { ENG_SL_IND_AFG_T20_2026_NAME } from "@/lib/squads/eng-sl-ind-afg-t20-2026";
import { IND_VS_WI_T20_2026_NAME } from "@/lib/squads/ind-vs-wi-t20-2026";
import { PAK_SL_IND_WI_T20_2026_NAME } from "@/lib/squads/pak-sl-ind-wi-t20-2026";
import { IRE_VS_WI_W_ODI_2026_NAME } from "@/lib/squads/ire-wi-w-odi-2026";
import { NZ_VS_WI_MEN_ODI_2026_NAME } from "@/lib/squads/nz-wi-men-odi-2026";
import { SA_AUS_ENG_SL_ODI_2026_NAME } from "@/lib/squads/sa-aus-eng-sl-odi-2026";
import { getTriOdiTour } from "@/lib/squads/tri-odi-tours";
import {
  THE_HUNDRED_MEN_2026_NAME,
  THE_HUNDRED_WOMEN_2026_NAME,
} from "@/lib/squads/the-hundred-2026";
import { LPL_2026_NAME } from "@/lib/squads/lpl-2026";
import { CPL_2026_NAME } from "@/lib/squads/cpl-2026";
import { MLC_2026_NAME } from "@/lib/squads/mlc-2026";
import { WBBL_2026_NAME } from "@/lib/squads/wbbl-2026";
import { BBL_2026_NAME } from "@/lib/squads/bbl-2026";

export interface TourStatScope {
  formats: string[];
  gender: "male" | "female";
}

// tournament_name -> the format(s) + gender to read the tour's own conditions from. Each league
// uses its own format code (enough history for a bat/bowl ratio); bilaterals/WCs use T20/ODI.
export function getTourStatScope(name: string): TourStatScope | null {
  if (getTriOdiTour(name)) return { formats: ["ODI"], gender: "male" };
  switch (name) {
    case THE_HUNDRED_MEN_2026_NAME: return { formats: ["HUN"], gender: "male" };
    case THE_HUNDRED_WOMEN_2026_NAME: return { formats: ["HUN"], gender: "female" };
    case LPL_2026_NAME: return { formats: ["LPL"], gender: "male" };
    case CPL_2026_NAME: return { formats: ["CPL"], gender: "male" };
    case MLC_2026_NAME: return { formats: ["MLC"], gender: "male" };
    case WBBL_2026_NAME: return { formats: ["WBBL"], gender: "female" };
    case BBL_2026_NAME: return { formats: ["BBL"], gender: "male" };
    case WOMENS_T20_WC_2026_NAME: return { formats: ["T20"], gender: "female" };
    case IND_VS_ENG_T20_2026_NAME: return { formats: ["T20"], gender: "male" };
    case ENG_SL_IND_AFG_T20_2026_NAME: return { formats: ["T20"], gender: "male" };
    case IND_VS_WI_T20_2026_NAME: return { formats: ["T20"], gender: "male" };
    case PAK_SL_IND_WI_T20_2026_NAME: return { formats: ["T20"], gender: "male" };
    case IRE_VS_WI_W_ODI_2026_NAME: return { formats: ["ODI"], gender: "female" };
    case NZ_VS_WI_MEN_ODI_2026_NAME: return { formats: ["ODI"], gender: "male" };
    case SA_AUS_ENG_SL_ODI_2026_NAME: return { formats: ["ODI"], gender: "male" };
    default:
      // IPL (default tour) + any IPL-named auction
      return name.toLowerCase().includes("ipl") ? { formats: ["IPL"], gender: "male" } : null;
  }
}

export interface TourConsensus {
  lean: "batting" | "bowling" | "balanced";
  marginPct: number; // how much the favoured discipline out-scores the other, %
  // basis "points" (T20 tours, 7 Dec 2026): batFp / bowlFp = Dream11 batting / bowling points per
  // match. basis "role" (Hundred / ODI tours): avg FP of a batter/keeper vs a specialist bowler.
  basis: "points" | "role";
  batFp: number | null;
  bowlFp: number | null;
  matches: number;
  formats: string[];
  gender: "male" | "female";
}

export async function computeTourConsensus(scope: TourStatScope): Promise<TourConsensus> {
  const fmt = scope.formats.map(() => "?").join(",");
  // T20 tours (every format on Dream11 T20 rules) read batting points ÷ bowling points; the Hundred
  // and ODI tours keep the role split. See src/lib/venues/discipline-points.ts.
  const points = scope.formats.every((f) => (T20_RULE_FORMATS as readonly string[]).includes(f));
  const measure = points
    ? `SUM(${BAT_PTS_SQL}) * 1.0 / COUNT(DISTINCT mp.match_id) AS bat_fp,
         SUM(${BOWL_PTS_SQL}) * 1.0 / COUNT(DISTINCT mp.match_id) AS bowl_fp,`
    : `AVG(CASE WHEN p.role IN ('BAT','WK') THEN mp.fantasy_points END) AS bat_fp,
         AVG(CASE WHEN p.role = 'BOWL' THEN mp.fantasy_points END) AS bowl_fp,`;
  const row = await sqlite
    .prepare(
      `SELECT
         ${measure}
         COUNT(DISTINCT mp.match_id) AS matches
       FROM match_performances mp
       JOIN players p ON mp.player_id = p.id
       WHERE mp.format IN (${fmt}) AND p.gender = ? AND mp.match_date >= '2020-01-01'`
    )
    .get(...scope.formats, scope.gender) as {
    bat_fp: number | null;
    bowl_fp: number | null;
    matches: number;
  };
  const b = row.bat_fp, w = row.bowl_fp;
  let lean: TourConsensus["lean"] = "balanced";
  let marginPct = 0;
  if (b && w) {
    marginPct = Math.round((Math.max(b, w) / Math.min(b, w) - 1) * 100);
    lean = marginPct < 3 ? "balanced" : w > b ? "bowling" : "batting";
  }
  return {
    lean,
    marginPct,
    basis: points ? "points" : "role",
    batFp: b != null ? Math.round(b * 10) / 10 : null,
    bowlFp: w != null ? Math.round(w * 10) / 10 : null,
    matches: row.matches,
    formats: scope.formats,
    gender: scope.gender,
  };
}
