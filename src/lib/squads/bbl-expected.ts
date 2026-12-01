// BBL|16: map each auction_pool row back to its squad-file entry, so per-player availability caps,
// stand-in floors and form overrides reach the engine. Split out of bbl-2026.ts so the squad file
// stays importable by the points bot's bare-Node seed extractor (which cannot resolve `@/` imports).
//
// Resolution is TEAM-SCOPED and runs over the pool rows themselves — never a global name lookup.
// The first version keyed on the shared registry's cricsheet id + the announced name; 87 of 137
// squad players have no cricsheet id in the registry and their DB spelling ("AT Carey") is not
// their announced name, so 14 availability caps / overrides silently never applied. Within one
// club (~17 rows) a name match is unambiguous, and each row can be claimed only once.
// Never keyed on squad_number: that is edited lineup order, and a board reorder must not move
// one player's availability onto another.
import { resolveByName } from "@/lib/registry";
import { fuzzyMatchName, normName } from "@/lib/fuzzy-name-match";
import {
  BBL_MEN_2026,
  BBL_NAME_ALIASES,
  BBL_CSID_BRIDGES,
  bblPositionalMatches,
  bblAvailabilityCap,
  normKey,
  type BblSquadPlayer,
} from "./bbl-2026";

export interface BblPoolRow {
  id: number; // auction_pool.id
  csid: string | null;
  name: string; // players.name (DB spelling)
  ipl_team: string;
}

export function buildBblEntryMap(rows: BblPoolRow[]): {
  byPoolId: Map<number, BblSquadPlayer>;
  unmatched: string[]; // squad entries carrying an override that matched no pool row
} {
  const byPoolId = new Map<number, BblSquadPlayer>();
  const unmatched: string[] = [];
  for (const team of BBL_MEN_2026) {
    const teamRows = rows.filter((r) => r.ipl_team === team.short);
    const claimed = new Set<number>();
    const pending: BblSquadPlayer[] = [];
    const take = (sp: BblSquadPlayer, row: BblPoolRow | undefined) => {
      if (!row) return false;
      claimed.add(row.id);
      byPoolId.set(row.id, sp);
      return true;
    };
    // Pass 1 — identity: pinned csid, verified bridge, registry csid.
    for (const sp of team.players) {
      const csid =
        sp.csid ?? BBL_CSID_BRIDGES[normKey(sp.name)] ?? resolveByName(sp.name)?.cricsheetId ?? null;
      const row = csid ? teamRows.find((r) => !claimed.has(r.id) && r.csid === csid) : undefined;
      if (!take(sp, row)) pending.push(sp);
    }
    // Pass 2 — exact spelling: the verified alias, or the announced name itself (statless rows are
    // created under it).
    const stillPending: BblSquadPlayer[] = [];
    for (const sp of pending) {
      const targets = [normName(sp.name)];
      const alias = BBL_NAME_ALIASES[normKey(sp.name)];
      if (alias) targets.push(normName(alias));
      const row = teamRows.find((r) => !claimed.has(r.id) && targets.includes(normName(r.name)));
      if (!take(sp, row)) stillPending.push(sp);
    }
    // Pass 3 — name match among this club's unclaimed rows only.
    for (const sp of stillPending) {
      const free = teamRows.filter((r) => !claimed.has(r.id));
      const hit = fuzzyMatchName(sp.name, free.map((r) => r.name));
      const row = hit !== null ? free.find((r) => r.name === hit) : undefined;
      if (!take(sp, row)) {
        const carries = sp.league != null || sp.cover != null || sp.noFinals || sp.efppm != null;
        if (carries && teamRows.length > 0) unmatched.push(`${team.short}:${sp.name}`);
      }
    }
  }
  return { byPoolId, unmatched };
}

export function bblExpectedMatchesForEntry(sp: BblSquadPlayer | undefined, squadNumber: number): number {
  let m = bblPositionalMatches(squadNumber);
  if (!sp) return m;
  const cap = bblAvailabilityCap(sp);
  if (cap != null) m = Math.min(m, cap);
  if (sp.cover != null) m = Math.max(m, sp.cover);
  return m;
}
