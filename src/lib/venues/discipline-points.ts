// ============================================================================
// DREAM11 T20 POINTS BY DISCIPLINE — the batting part and the bowling part of a row's points.
// ============================================================================
//
// T20 tours' venue BAT/BOWL read (Bat Index basis "t20", the ground label, the tour-lean banner) is
//
//     total Dream11 BATTING points ÷ total Dream11 BOWLING points   (at a ground / in a tour)
//
// split by what the points were earned FOR, not by who earned them, over T20 matches only. Agreed
// 7 Dec 2026 ("batting/bowling is the way to go", "only T20 for T20 tours"). It replaced the role
// split (avg FP of non-bowlers ÷ avg FP of specialist bowlers), which measured how points are SHARED
// between people — wickets (30 each) go to 4-5 bowlers, runs spread over 7-8 bats — so its neutral
// point sat near 0.87, not 1.0, and almost every ground read "Bowl-friendly" (every BBL|16 ground
// did). It also counted all-rounders' wickets and everyone's catches as "batting". This split has a
// natural neutral at 1.0, so the agreed 0.95 / 1.05 cut-offs mean what they say.
//
// Fielding (catches, stumpings, run-outs) and the +4 announced-XI bonus belong to neither side and
// are left out. The Hundred, ODI and Test tours are NOT on this read — they keep the role split.
//
// Mirrors compute_fantasy_points() in data/etl_cricsheet.py rule-for-rule, so for T20 rows
// bat + bowl + fielding + 4 reproduces the stored fantasy_points exactly. Use ONLY on T20-rule
// formats (T20_RULE_FORMATS): the Hundred and ODI score differently.
//
// Both fragments expect the aliases `mp` (match_performances) and `p` (players: role).

export const T20_RULE_FORMATS = [
  "CPL", "IPL", "BBL", "PSL", "LPL", "SA20", "ILT20", "MLC", "T20", "WBBL", "WPL", "WCPL", "BLAST",
] as const;

const SR = `(mp.bat_runs * 100.0 / mp.bat_balls)`;
const ECON = `(mp.bowl_runs * 6.0 / mp.bowl_balls)`;
const RUNS = `COALESCE(mp.bat_runs, 0)`;
const W = `COALESCE(mp.bowl_wickets, 0)`;

export const BAT_PTS_SQL = `(CASE WHEN COALESCE(mp.bat_balls,0) > 0 OR ${RUNS} > 0 THEN
    ${RUNS} + 4 * COALESCE(mp.bat_4s,0) + 6 * COALESCE(mp.bat_6s,0)
    + (CASE WHEN ${RUNS} >= 100 THEN 16 WHEN ${RUNS} >= 75 THEN 12 WHEN ${RUNS} >= 50 THEN 8 WHEN ${RUNS} >= 25 THEN 4 ELSE 0 END)
    + (CASE WHEN mp.bat_dismissed AND ${RUNS} = 0 AND p.role IN ('BAT','WK','AR') THEN -2 ELSE 0 END)
    + (CASE WHEN COALESCE(mp.bat_balls,0) >= 10 AND COALESCE(p.role,'') != 'BOWL' THEN
         (CASE WHEN ${SR} > 170 THEN 6 WHEN ${SR} > 150 THEN 4 WHEN ${SR} >= 130 THEN 2
               WHEN ${SR} >= 60 AND ${SR} <= 70 THEN -2 WHEN ${SR} >= 50 AND ${SR} < 60 THEN -4
               WHEN ${SR} < 50 THEN -6 ELSE 0 END)
       ELSE 0 END)
  ELSE 0 END)`;

export const BOWL_PTS_SQL = `(CASE WHEN COALESCE(mp.bowl_balls,0) > 0 THEN
    30 * ${W} + 8 * COALESCE(mp.bowl_lbw_bowled,0) + COALESCE(mp.bowl_dots,0) + 12 * COALESCE(mp.bowl_maidens,0)
    + (CASE WHEN ${W} >= 5 THEN 12 WHEN ${W} >= 4 THEN 8 WHEN ${W} >= 3 THEN 4 ELSE 0 END)
    + (CASE WHEN mp.bowl_balls >= 12 THEN
         (CASE WHEN ${ECON} < 5 THEN 6 WHEN ${ECON} < 6 THEN 4 WHEN ${ECON} <= 7 THEN 2
               WHEN ${ECON} >= 10 AND ${ECON} <= 11 THEN -2 WHEN ${ECON} > 11 AND ${ECON} <= 12 THEN -4
               WHEN ${ECON} > 12 THEN -6 ELSE 0 END)
       ELSE 0 END)
  ELSE 0 END)`;
