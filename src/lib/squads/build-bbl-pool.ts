import { withTransaction, type DbHandle } from "@/db";
import {
  BBL_MEN_2026,
  BBL_NAME_ALIASES,
  BBL_CSID_BRIDGES,
  BBL_NO_DB_RECORD,
  bblAvailability,
  normKey,
  type BblTeam,
} from "./bbl-2026";
import { fuzzyMatchName, normName } from "@/lib/fuzzy-name-match";
import { resolveByName } from "@/lib/registry";

// Builds the auction pool for BBL|16 2026-27 from the researched squads. Same shape as the CPL
// builder (men's multinational franchise league, so matching can't be scoped by country):
//   Pass A — deterministic identity for EVERYONE first: hand-verified csid bridge, exact alias,
//            then the shared registry's cricsheet id.
//   Pass B — fuzzy, only for whoever is still unresolved.
// A player_id already CLAIMED is never reused; the loser of a clash is created statless rather
// than silently dropped by INSERT OR IGNORE, so every squad member stays biddable.
//
// The CANDIDATE pool (identity only) is every male with any 20-over franchise / T20I / Blast row.
// It is deliberately WIDER than the valuation quality set: young Australians often have only a
// handful of BBL games, and a candidate-less player is created as a statless duplicate of a real
// record (the ODI-twin lesson — and `players` ships to the cloud on sync, so duplicates spread).
// Valuation still reads only the engine's quality list.

interface DbPlayer {
  id: number;
  name: string;
  cricsheetId: string | null;
}

interface BuildResult {
  teams: number;
  players: number;
  matched: number;
  created: number;
  unmatched: { team: string; name: string }[];
  teamBreakdown: { team: string; name: string; playerCount: number }[];
}

// Every csid the squad file pins by hand (per-player `csid` + BBL_CSID_BRIDGES), looked up
// directly — a pinned player may have only first-class rows, which no candidate pool carries.
async function bblBridgePool(sqlite: DbHandle, teams: BblTeam[]): Promise<DbPlayer[]> {
  const ids = new Set<string>(Object.values(BBL_CSID_BRIDGES));
  for (const t of teams) for (const sp of t.players) if (sp.csid) ids.add(sp.csid);
  if (ids.size === 0) return [];
  const list = [...ids];
  return (await sqlite
    .prepare(
      `SELECT id, name, cricsheet_id AS cricsheetId FROM players
       WHERE cricsheet_id IN (${list.map(() => "?").join(",")})`
    )
    .all(...list)) as DbPlayer[];
}

export async function bblCandidatePools(sqlite: DbHandle): Promise<DbPlayer[][]> {
  const bblPool = (await sqlite
    .prepare(
      `SELECT DISTINCT p.id, p.name, p.cricsheet_id AS cricsheetId FROM players p
       JOIN career_stats cs ON cs.player_id = p.id AND cs.format = 'BBL'
       WHERE p.gender != 'female' OR p.gender IS NULL`
    )
    .all()) as DbPlayer[];
  const broadPool = (await sqlite
    .prepare(
      `SELECT DISTINCT p.id, p.name, p.cricsheet_id AS cricsheetId FROM players p
       JOIN career_stats cs ON cs.player_id = p.id
         AND cs.format IN ('BBL','IPL','T20','PSL','CPL','LPL','SA20','ILT20','MLC','HUN','BLAST')
       WHERE p.gender != 'female' OR p.gender IS NULL`
    )
    .all()) as DbPlayer[];
  return [bblPool, broadPool];
}

function resolveExact(
  squadName: string,
  csid: string | undefined,
  pools: DbPlayer[][],
  bridgePool: DbPlayer[]
): number | null {
  const key = normName(squadName);
  const bridge = csid ?? BBL_CSID_BRIDGES[normKey(squadName)];
  if (bridge) {
    for (const pool of [bridgePool, ...pools]) {
      const hit = pool.find((p) => p.cricsheetId === bridge);
      if (hit) return hit.id;
    }
  }
  const alias = BBL_NAME_ALIASES[key] ?? BBL_NAME_ALIASES[normKey(squadName)];
  if (alias) {
    const target = normName(alias);
    for (const pool of pools) {
      const found = pool.find((p) => normName(p.name) === target);
      if (found) return found.id;
    }
  }
  const reg = resolveByName(squadName);
  if (reg?.cricsheetId) {
    for (const pool of pools) {
      const byCs = pool.find((p) => p.cricsheetId === reg.cricsheetId);
      if (byCs) return byCs.id;
    }
  }
  return null;
}

function resolveFuzzy(squadName: string, pools: DbPlayer[][]): number | null {
  if (BBL_NO_DB_RECORD.has(normKey(squadName))) return null;
  const resolved = BBL_NAME_ALIASES[normKey(squadName)] ?? squadName;
  for (const pool of pools) {
    const match = fuzzyMatchName(resolved, pool.map((p) => p.name));
    if (match !== null) return pool.find((p) => p.name === match)?.id ?? null;
  }
  return null;
}

export type BblResolvedRow = {
  team: BblTeam;
  sp: BblTeam["players"][number];
  sn: number;
  playerId: number | null;
  via: "exact" | "fuzzy" | null;
};

// Side-effect free, so a dry run (and /api/pool/refresh-meta) resolves exactly as the build does.
export async function resolveBblSquads(
  sqlite: DbHandle,
  teams: BblTeam[] = BBL_MEN_2026
): Promise<BblResolvedRow[]> {
  const pools = await bblCandidatePools(sqlite);
  const bridgePool = await bblBridgePool(sqlite, teams);
  const rows: BblResolvedRow[] = [];
  for (const team of teams) {
    let sn = 1;
    for (const sp of team.players) rows.push({ team, sp, sn: sn++, playerId: null, via: null });
  }
  const claimed = new Set<number>();
  for (const r of rows) {
    if (BBL_NO_DB_RECORD.has(normKey(r.sp.name))) continue;
    const id = resolveExact(r.sp.name, r.sp.csid, pools, bridgePool);
    if (id !== null && !claimed.has(id)) {
      claimed.add(id);
      r.playerId = id;
      r.via = "exact";
    }
  }
  for (const r of rows) {
    if (r.playerId !== null) continue;
    const id = resolveFuzzy(r.sp.name, pools);
    if (id !== null && !claimed.has(id)) {
      claimed.add(id);
      r.playerId = id;
      r.via = "fuzzy";
    }
  }
  return rows;
}

export async function buildBBLPool(
  sqlite: DbHandle,
  opts: { auctionId: number; tournamentId: number; teams?: BblTeam[] }
): Promise<BuildResult> {
  const teams = opts.teams ?? BBL_MEN_2026;
  const rows = await resolveBblSquads(sqlite, teams);

  const result: BuildResult = {
    teams: 0, players: 0, matched: 0, created: 0, unmatched: [], teamBreakdown: [],
  };

  await withTransaction(async (tx) => {
    const insertPool = tx.prepare(
      `INSERT OR IGNORE INTO auction_pool
       (tournament_id, player_id, base_price, status, auction_id, ipl_team, squad_number, efppm, risk_note, availability, news_notes)
     VALUES (?, ?, ?, 'AVAILABLE', ?, ?, ?, ?, ?, ?, ?)`
    );
    // is_overseas is the BBL LIST designation from the squad file — the DB flag reflects whatever
    // context last wrote it (IPL overseas status etc.).
    const updateIsOverseas = tx.prepare(`UPDATE players SET is_overseas = ? WHERE id = ?`);
    const insertPlayer = tx.prepare(
      `INSERT INTO players (name, country, role, is_overseas, gender)
     VALUES (?, 'BBL', ?, ?, 'male')`
    );
    const getEfppm = tx.prepare(
      `SELECT avg_fantasy_points FROM career_stats
     WHERE player_id = ? AND format IN ('BBL','IPL','T20')
     ORDER BY CASE format WHEN 'BBL' THEN 1 WHEN 'IPL' THEN 2 ELSE 3 END
     LIMIT 1`
    );

    for (const r of rows) {
      result.players++;
      let playerId = r.playerId;
      if (playerId !== null) {
        result.matched++;
        await updateIsOverseas.run(r.sp.overseas ? 1 : 0, playerId);
      } else {
        const ins = await insertPlayer.run(r.sp.name, r.sp.role, r.sp.overseas ? 1 : 0);
        playerId = Number(ins.lastInsertRowid);
        result.created++;
        result.unmatched.push({ team: r.team.short, name: r.sp.name });
      }
      const efppmRow = (await getEfppm.get(playerId)) as { avg_fantasy_points: number } | undefined;
      // Availability rides in two columns: the coarse enum the board's Availability panel reads,
      // and the reason as a news note. risk_note carries every seed note regardless.
      const avail = bblAvailability(r.sp);
      const newsNote = avail !== "FIT" ? r.sp.note ?? "" : "";
      await insertPool.run(
        opts.tournamentId, playerId, 0, opts.auctionId,
        r.team.short, r.sn, efppmRow?.avg_fantasy_points || 0, r.sp.note ?? "", avail, newsNote
      );
    }
    for (const team of teams) {
      result.teams++;
      result.teamBreakdown.push({ team: team.short, name: team.name, playerCount: team.players.length });
    }
  });

  return result;
}
