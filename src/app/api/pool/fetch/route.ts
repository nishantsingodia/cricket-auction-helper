import { NextRequest, NextResponse } from "next/server";
import { db, sqlite, withTransaction } from "@/db";
import { auctionPool, players } from "@/db/schema";
import {
  fetchAllIPLSquads,
  normalizeName,
  type ScrapedPlayer,
  type ScrapedTeam,
} from "@/lib/scrapers/ipl-squads";
import { buildWomensWCPool } from "@/lib/squads/build-womens-pool";
import { buildMLCPool } from "@/lib/squads/build-mlc-pool";
import { initializeValuations } from "@/lib/valuation/engine";
import {
  WOMENS_T20_WC_2026,
  WOMENS_T20_WC_2026_NAME,
} from "@/lib/squads/womens-t20-wc-2026";
import { MLC_2026, MLC_2026_NAME } from "@/lib/squads/mlc-2026";
import {
  IND_VS_ENG_T20_2026,
  IND_VS_ENG_T20_2026_NAME,
} from "@/lib/squads/ind-vs-eng-t20-2026";
import { buildBilateralT20Pool } from "@/lib/squads/build-bilateral-t20-pool";
import {
  IND_VS_WI_T20_2026,
  IND_VS_WI_T20_2026_NAME,
  IND_WI_CSID,
  IND_WI_MATCH_FORMATS,
} from "@/lib/squads/ind-vs-wi-t20-2026";
import {
  ENG_SL_IND_AFG_T20_2026,
  ENG_SL_IND_AFG_T20_2026_NAME,
  ENG_SL_IND_AFG_CSID,
  TWIN_MATCH_FORMATS,
} from "@/lib/squads/eng-sl-ind-afg-t20-2026";
import {
  PAK_SL_IND_WI_T20_2026,
  PAK_SL_IND_WI_T20_2026_NAME,
  PAK_SL_IND_WI_CSID,
  PAK_SL_IND_WI_MATCH_FORMATS,
} from "@/lib/squads/pak-sl-ind-wi-t20-2026";
import {
  SA_AUS_ENG_SL_ODI_2026,
  SA_AUS_ENG_SL_ODI_2026_NAME,
  SA_AUS_ENG_SL_ODI_CSID,
  TWIN_ODI_MATCH_FORMATS,
} from "@/lib/squads/sa-aus-eng-sl-odi-2026";
import { getTriOdiTour, TRI_ODI_MATCH_FORMATS } from "@/lib/squads/tri-odi-tours";
import {
  IRE_VS_WI_W_ODI_2026,
  IRE_VS_WI_W_ODI_2026_NAME,
} from "@/lib/squads/ire-wi-w-odi-2026";
import { buildWomensOdiPool } from "@/lib/squads/build-womens-odi-pool";
import {
  NZ_VS_WI_MEN_ODI_2026,
  NZ_VS_WI_MEN_ODI_2026_NAME,
} from "@/lib/squads/nz-wi-men-odi-2026";
import { buildMensOdiPool } from "@/lib/squads/build-mens-odi-pool";
import {
  THE_HUNDRED_MEN_2026_NAME,
  THE_HUNDRED_WOMEN_2026_NAME,
  HUNDRED_MEN_2026,
  HUNDRED_WOMEN_2026,
} from "@/lib/squads/the-hundred-2026";
import { buildHundredPool } from "@/lib/squads/build-hundred-pool";
import { LPL_2026, LPL_2026_NAME } from "@/lib/squads/lpl-2026";
import { buildLPLPool } from "@/lib/squads/build-lpl-pool";
import { CPL_2026, CPL_2026_NAME } from "@/lib/squads/cpl-2026";
import { WCPL_2026, WCPL_2026_NAME } from "@/lib/squads/wcpl-2026";
import { ETPL_2026, ETPL_2026_NAME } from "@/lib/squads/etpl-2026";
import { getTestTour } from "@/lib/squads/test-tours";
import { buildTestPool } from "@/lib/squads/build-test-pool";
import { buildCPLPool } from "@/lib/squads/build-cpl-pool";
import { buildWCPLPool } from "@/lib/squads/build-wcpl-pool";
import { WBBL_2026, WBBL_2026_NAME } from "@/lib/squads/wbbl-2026";
import { buildWBBLPool } from "@/lib/squads/build-wbbl-pool";
import { BBL_MEN_2026, BBL_2026_NAME } from "@/lib/squads/bbl-2026";
import { buildBBLPool } from "@/lib/squads/build-bbl-pool";
import { buildETPLPool } from "@/lib/squads/build-etpl-pool";
import { eq } from "drizzle-orm";

export async function POST(request: NextRequest) {
  try {
    const { auctionId, teamsFilter } = await request.json();
    if (!auctionId) {
      return NextResponse.json(
        { error: "auctionId is required" },
        { status: 400 }
      );
    }

    // Look up the auction so we can branch the pool source on its tournament.
    const auctionRow = await sqlite
      .prepare("SELECT id, tournament_id, tournament_name FROM auctions WHERE id = ?")
      .get(auctionId) as
      | { id: number; tournament_id: number | null; tournament_name: string }
      | undefined;

    if (!auctionRow) {
      return NextResponse.json({ error: "Auction not found" }, { status: 404 });
    }

    // A brand-new auction has no tournament row yet. ONLY then do we seed its
    // lineup from the most recent earlier auction of the same tour (see
    // carryOverPreviousLineups). On any later fetch (adding teams, re-fetch of a
    // live auction) tournament_id is already set, so carry-over is skipped and
    // existing lineups / sold rows are never disturbed.
    const isFirstBuild = auctionRow.tournament_id == null;

    // ---- Women's T20 World Cup 2026: build pool from announced squads in DB ----
    if (auctionRow.tournament_name === WOMENS_T20_WC_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'CUSTOM', 'T20', 120, 25)`
          )
          .run(WOMENS_T20_WC_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      // Optional: restrict to specific teams (by short code) so new teams can
      // be added to a live auction without re-touching existing rows.
      // Insertion is INSERT OR IGNORE, so existing pool rows are never altered.
      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? WOMENS_T20_WC_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildWomensWCPool(sqlite, {
        auctionId,
        tournamentId,
        teams,
      });

      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });

      // Auto-run valuation so prices are never left empty after a pool build.
      // Re-valuing only writes val_expected/efppm — never sold rows or purses —
      // so this is safe even when teams are added to a live auction.
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- MLC 2026: build pool from announced squads in DB ----
    if (auctionRow.tournament_name === MLC_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'CUSTOM', 'T20', 100, 18)`
          )
          .run(MLC_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? MLC_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildMLCPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- India vs England Men's T20 2026 (bilateral T20I series) ----
    if (auctionRow.tournament_name === IND_VS_ENG_T20_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'T20', 100, 17)`
          )
          .run(IND_VS_ENG_T20_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? IND_VS_ENG_T20_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildBilateralT20Pool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- India vs West Indies Men's T20I 2026 (single bilateral series) ----
    if (auctionRow.tournament_name === IND_VS_WI_T20_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'T20', 100, 18)`
          )
          .run(IND_VS_WI_T20_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? IND_VS_WI_T20_2026.filter((t) => teamsFilter.includes(t.short))
        : IND_VS_WI_T20_2026;

      const built = await buildBilateralT20Pool(sqlite, {
        auctionId,
        tournamentId,
        teams,
        aliases: {},
        // India ids reused from the hand-verified twin-T20 map; WI ids verified the same way.
        csidBridge: IND_WI_CSID,
        // WI players' T20 record is mostly CPL — keep it in the candidate set or they are
        // re-created as statless duplicates.
        matchFormats: IND_WI_MATCH_FORMATS,
      });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- ENG v SL + IND v AFG T20I 2026 (TWIN bilateral: 2 concurrent series, 4 teams) ----
    if (auctionRow.tournament_name === ENG_SL_IND_AFG_T20_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        // max_squad_size 16 = the larger of the four announced squads (ENG and SL are 16, IND and
        // AFG 15). Same 'BILATERAL' / 'T20' shape as the single-series tour — the fact that there
        // are two series lives in the engine's opposition factor, not in the tournament row.
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'T20', 100, 16)`
          )
          .run(ENG_SL_IND_AFG_T20_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? ENG_SL_IND_AFG_T20_2026.filter((t) => teamsFilter.includes(t.short))
        : ENG_SL_IND_AFG_T20_2026;

      const built = await buildBilateralT20Pool(sqlite, {
        auctionId,
        tournamentId,
        teams,
        // Identity is anchored on hand-verified cricsheet ids with NO fuzzy fallback: this pool
        // holds three "Rashid Khan" rows and a set of surnames that fuzzy matching reliably gets
        // wrong (Abhishek Sharma -> RG Sharma, Eshan Malinga -> Lasith). See ENG_SL_IND_AFG_CSID.
        csidBridge: ENG_SL_IND_AFG_CSID,
        noFuzzy: true,
        // Explicitly EMPTY, not omitted: omitting it falls back to the IND v ENG spelling aliases,
        // which overlap this pool by ~24 players. They happen to agree today, but that is luck —
        // the id bridge above is the single source of identity for this tour and nothing should be
        // able to resolve a player behind its back.
        aliases: {},
        // The candidate pool MUST span the franchise leagues, not just IPL + T20I — cricsheet
        // withholds Afghanistan men's matches, so franchise rows are the only record those
        // players have.
        matchFormats: TWIN_MATCH_FORMATS,
      });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- PAK v SL + IND v WI T20I 2026 (TWIN bilateral #2: 2 concurrent series, 4 teams) ----
    if (auctionRow.tournament_name === PAK_SL_IND_WI_T20_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        // max_squad_size 16 = West Indies (PAK, SL and IND are 15).
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'T20', 100, 16)`
          )
          .run(PAK_SL_IND_WI_T20_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? PAK_SL_IND_WI_T20_2026.filter((t) => teamsFilter.includes(t.short))
        : PAK_SL_IND_WI_T20_2026;

      const built = await buildBilateralT20Pool(sqlite, {
        auctionId,
        tournamentId,
        teams,
        // Same identity discipline as the first twin: hand-verified ids, no fuzzy, no aliases.
        // Three "Abdul Samad" rows (the Indian one has the most games), six SL Mendises/Fernandos.
        csidBridge: PAK_SL_IND_WI_CSID,
        noFuzzy: true,
        aliases: {},
        matchFormats: PAK_SL_IND_WI_MATCH_FORMATS,
      });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- ODI tri-series (tri-odi-tours.ts registry: AFG/BAN/ZIM, PAK/ENG/SL, ...) ----
    const triTour = getTriOdiTour(auctionRow.tournament_name);
    if (triTour) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'ODI', 100, 16)`
          )
          .run(triTour.name);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? triTour.teams.filter((t) => teamsFilter.includes(t.short))
        : triTour.teams;

      const built = await buildBilateralT20Pool(sqlite, {
        auctionId,
        tournamentId,
        teams,
        csidBridge: triTour.csid,
        noFuzzy: true,
        aliases: {},
        matchFormats: TRI_ODI_MATCH_FORMATS,
      });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
      });
    }

    // ---- SA v AUS + ENG v SL ODI 2026 (TWIN bilateral, ODI: 2 concurrent series, 4 teams) ----
    if (auctionRow.tournament_name === SA_AUS_ENG_SL_ODI_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        // match_format 'ODI' is what scopes the engine's form queries and the player modal's
        // Recent Matches to 50-over cricket — the one field that must not be copied from the T20
        // twin. All four announced squads are 16, so max_squad_size 16 is exact, not a ceiling.
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'ODI', 100, 16)`
          )
          .run(SA_AUS_ENG_SL_ODI_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? SA_AUS_ENG_SL_ODI_2026.filter((t) => teamsFilter.includes(t.short))
        : SA_AUS_ENG_SL_ODI_2026;

      const built = await buildBilateralT20Pool(sqlite, {
        auctionId,
        tournamentId,
        teams,
        // Identity is anchored on hand-verified cricsheet ids with NO fuzzy fallback. This pool
        // holds two Jansen brothers, two squad Mendises against three more in the DB, and the
        // Malinga / Rathnayake / Fernando surnames that SL initials make unresolvable by name.
        csidBridge: SA_AUS_ENG_SL_ODI_CSID,
        noFuzzy: true,
        // Explicitly EMPTY, not omitted: omitting it falls back to the IND v ENG spelling aliases,
        // which overlap this pool. The id bridge above is the single source of identity here and
        // nothing should be able to resolve a player behind its back.
        aliases: {},
        // ODI only — unlike the T20 twin there is no withheld-data problem to work around, and
        // every player in this pool is a top-8 international.
        matchFormats: TWIN_ODI_MATCH_FORMATS,
      });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- Test series (RED-BALL bilateral) — every tour registered in test-tours.ts ----
    const testTour = getTestTour(auctionRow.tournament_name);
    if (testTour) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        // match_format 'TEST' is what scopes the engine's form queries and the player modal to
        // red ball; max_squad_size = the larger of the two announced squads.
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'TEST', 100, ?)`
          )
          .run(testTour.name, Math.max(...testTour.teams.map((tm) => tm.players.length)));
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? testTour.teams.filter((t) => teamsFilter.includes(t.short))
        : testTour.teams;

      const built = await buildTestPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: 0, // csid-anchored: the builder throws rather than inventing a statless player
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- Ireland vs West Indies Women's ODI 2026 (women's ODI bilateral) ----
    if (auctionRow.tournament_name === IRE_VS_WI_W_ODI_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'ODI', 100, 14)`
          )
          .run(IRE_VS_WI_W_ODI_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? IRE_VS_WI_W_ODI_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildWomensOdiPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- New Zealand vs West Indies Men's ODI 2026 (men's ODI bilateral) ----
    if (auctionRow.tournament_name === NZ_VS_WI_MEN_ODI_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'BILATERAL', 'ODI', 100, 16)`
          )
          .run(NZ_VS_WI_MEN_ODI_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? NZ_VS_WI_MEN_ODI_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildMensOdiPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- The Hundred 2026 (Men / Women) — franchise league on the D11 Hundred scale ----
    if (
      auctionRow.tournament_name === THE_HUNDRED_MEN_2026_NAME ||
      auctionRow.tournament_name === THE_HUNDRED_WOMEN_2026_NAME
    ) {
      const isWomen = auctionRow.tournament_name === THE_HUNDRED_WOMEN_2026_NAME;
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
             VALUES (?, 'CUSTOM', 'T20', 100, 16)`
          )
          .run(auctionRow.tournament_name);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const allTeams = isWomen ? HUNDRED_WOMEN_2026 : HUNDRED_MEN_2026;
      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? allTeams.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildHundredPool(sqlite, {
        auctionId,
        tournamentId,
        gender: isWomen ? "female" : "male",
        teams,
      });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- LPL 2026 (Lanka Premier League) — franchise T20, modelled like MLC ----
    if (auctionRow.tournament_name === LPL_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size, max_overseas)
             VALUES (?, 'CUSTOM', 'T20', 100, 18, 4)`
          )
          .run(LPL_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? LPL_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildLPLPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- CPL 2026 (Caribbean Premier League) — franchise T20, modelled like LPL/MLC ----
    if (auctionRow.tournament_name === CPL_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            // 7 franchises, squads of 17–19 (JAM carry 19), CPL caps the XI at 4 overseas.
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size, max_overseas)
             VALUES (?, 'CUSTOM', 'T20', 100, 19, 4)`
          )
          .run(CPL_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? CPL_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildCPLPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- WCPL 2026 (Women's Caribbean Premier League) — women's franchise T20 ----
    // 4 franchises, 8 matches, every one at Kensington Oval. Squads of 14–15 and the same
    // 4-overseas XI cap the men's CPL uses (assumed — see the note in wcpl-2026.ts).
    if (auctionRow.tournament_name === WCPL_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size, max_overseas)
             VALUES (?, 'CUSTOM', 'T20', 100, 15, 4)`
          )
          .run(WCPL_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? WCPL_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildWCPLPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- WBBL|12 2026 (Women's Big Bash League) — women's franchise T20 ----
    // 8 franchises, 10 league games each + 3 finals. Squads of 13–15, max 3 overseas on the list
    // (so the XI overseas cap never binds). See wbbl-2026.ts.
    if (auctionRow.tournament_name === WBBL_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size, max_overseas)
             VALUES (?, 'CUSTOM', 'T20', 100, 15, 3)`
          )
          .run(WBBL_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? WBBL_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildWBBLPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- BBL|16 2026-27 (men's Big Bash League) — men's franchise T20 ----
    // 8 clubs, 10 league games each + 4 finals; max 3 overseas in an XI (enforced by squad ORDER).
    // See bbl-2026.ts.
    if (auctionRow.tournament_name === BBL_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size, max_overseas)
             VALUES (?, 'CUSTOM', 'T20', 100, 18, 3)`
          )
          .run(BBL_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? BBL_MEN_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildBBLPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- ETPL 2026 (European T20 Premier League) — INAUGURAL season, franchise T20 ----
    // 6 franchises across NED/SCO/IRE, squads of 17 (ROT 16 and GLA 15 pending replacements).
    // max_overseas = 4, and note that ETPL's definition of "overseas" is narrower than any other
    // league here: it means a Full Member / Test-nation player only. Host-nation (NED/SCO/IRE) AND
    // associate players all count as LOCAL for XI selection.
    if (auctionRow.tournament_name === ETPL_2026_NAME) {
      let tournamentId = auctionRow.tournament_id;
      if (!tournamentId) {
        const t = await sqlite
          .prepare(
            `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size, max_overseas)
             VALUES (?, 'CUSTOM', 'T20', 100, 17, 4)`
          )
          .run(ETPL_2026_NAME);
        tournamentId = Number(t.lastInsertRowid);
        await sqlite
          .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
          .run(tournamentId, auctionId);
      }

      const teams = Array.isArray(teamsFilter) && teamsFilter.length
        ? ETPL_2026.filter((t) => teamsFilter.includes(t.short))
        : undefined;

      const built = await buildETPLPool(sqlite, { auctionId, tournamentId, teams });
      if (isFirstBuild)
        await carryOverPreviousLineups({
          tournamentName: auctionRow.tournament_name,
          tournamentId,
          auctionId,
        });
      await initializeValuations(tournamentId);

      return NextResponse.json({
        success: true,
        teams: built.teams,
        players: built.players,
        matched: built.matched,
        created: built.created,
        unmatched: built.unmatched,
        teamBreakdown: built.teamBreakdown,
      });
    }

    // ---- Default: IPL squads scraped from iplt20.com ----
    // Fetch squads from iplt20.com
    const teams = await fetchAllIPLSquads();

    // Get all existing players for fuzzy matching
    const existingPlayers = await db
      .select({ id: players.id, name: players.name })
      .from(players)
      .all();

    // Build name→id lookup
    const nameMap = new Map<string, number>();
    for (const p of existingPlayers) {
      nameMap.set(normalizeName(p.name), p.id);
    }

    // Use or create a tournament for this auction
    let tournamentId = auctionRow.tournament_id;
    if (!tournamentId) {
      const result = await sqlite
        .prepare(
          `INSERT INTO tournaments (name, format, match_format, purse_per_team, max_squad_size)
           VALUES ('IPL 2026', 'IPL', 'T20', 120, 25)`
        )
        .run();
      tournamentId = Number(result.lastInsertRowid);
      await sqlite
        .prepare("UPDATE auctions SET tournament_id = ? WHERE id = ?")
        .run(tournamentId, auctionId);
    }

    let totalPlayers = 0;
    let matched = 0;
    let created = 0;

    await withTransaction(async (tx) => {
      const insertPool = tx.prepare(
        `INSERT OR IGNORE INTO auction_pool
       (tournament_id, player_id, base_price, status, auction_id, ipl_team, squad_number, efppm)
       VALUES (?, ?, ?, 'AVAILABLE', ?, ?, ?, ?)`
      );

      const insertPlayer = tx.prepare(
        `INSERT INTO players (name, country, role, is_overseas)
       VALUES (?, ?, ?, ?)`
      );

      // Get EFPPM from career stats
      const getEfppm = tx.prepare(
        `SELECT avg_fantasy_points FROM career_stats
       WHERE player_id = ? AND format IN ('IPL', 'T20')
       ORDER BY CASE format WHEN 'IPL' THEN 1 WHEN 'T20' THEN 2 END
       LIMIT 1`
      );

      const teamsData: ScrapedTeam[] = teams;
      for (const team of teamsData) {
        for (const player of team.players) {
          totalPlayers++;

          // Try to match player to existing DB
          let playerId = findPlayerId(player, nameMap);

          if (playerId) {
            matched++;
          } else {
            // Create new player
            const result = await insertPlayer.run(
              player.name,
              player.country,
              player.role,
              player.isOverseas ? 1 : 0
            );
            playerId = Number(result.lastInsertRowid);
            nameMap.set(normalizeName(player.name), playerId);
            created++;
          }

          // Get EFPPM from career stats
          const efppmRow = (await getEfppm.get(playerId)) as {
            avg_fantasy_points: number;
          } | undefined;
          const efppm = efppmRow?.avg_fantasy_points || 0;

          // Insert into auction pool
          await insertPool.run(
            tournamentId,
            playerId,
            player.price || 0,
            auctionId,
            team.team,
            player.squadNumber,
            efppm
          );
        }
      }
    });

    if (isFirstBuild)
      await carryOverPreviousLineups({
        tournamentName: auctionRow.tournament_name,
        tournamentId,
        auctionId,
      });

    // Auto-run valuation so prices are never left empty after a pool build.
    await initializeValuations(tournamentId);

    return NextResponse.json({
      success: true,
      teams: teams.length,
      players: totalPlayers,
      matched,
      created,
      teamBreakdown: teams.map((t) => ({
        team: t.team,
        name: t.teamFullName,
        playerCount: t.players.length,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Pool fetch error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function findPlayerId(
  player: ScrapedPlayer,
  nameMap: Map<string, number>
): number | null {
  const normalized = normalizeName(player.name);

  // Exact match
  if (nameMap.has(normalized)) {
    return nameMap.get(normalized)!;
  }

  // Try partial matching — last name + first initial
  const parts = normalized.split(" ");
  if (parts.length >= 2) {
    const lastName = parts[parts.length - 1];
    const firstInitial = parts[0][0];

    for (const [key, id] of nameMap) {
      const keyParts = key.split(" ");
      if (keyParts.length >= 2) {
        const keyLast = keyParts[keyParts.length - 1];
        const keyFirst = keyParts[0][0];
        if (keyLast === lastName && keyFirst === firstInitial) {
          return id;
        }
      }
    }
  }

  return null;
}

/**
 * Replicate the user's lineup edits into repeat auctions of the SAME tour.
 *
 * The user tweaks each auction's Playing-XI order (`squad_number`) by feel, and
 * wants those tweaks to carry forward when they spin up another auction of the
 * same tournament — instead of resetting to the squad-file default order.
 *
 * Copies ONLY `squad_number`, and only for players present in BOTH pools. It
 * never touches sold status / price / purses (those are per-auction). Players
 * new to this edition (swaps / additions) keep their squad-file default slot.
 * Callers gate this to a FRESH pool build (first fetch for the auction) so it
 * can never clobber a live or hand-edited auction.
 *
 * "Previous" = the most recent EARLIER auction of the same tournament_name that
 * has a pool built, so each new auction inherits the latest accumulated edits.
 */
async function carryOverPreviousLineups(opts: {
  tournamentName: string;
  tournamentId: number;
  auctionId: number;
}): Promise<{ sourceAuctionId: number | null; updated: number }> {
  const { tournamentName, tournamentId, auctionId } = opts;

  const prev = await sqlite
    .prepare(
      `SELECT a.id AS auction_id, a.tournament_id AS tournament_id
         FROM auctions a
        WHERE a.tournament_name = ?
          AND a.id <> ?
          AND a.tournament_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM auction_pool p WHERE p.tournament_id = a.tournament_id
          )
        ORDER BY a.id DESC
        LIMIT 1`
    )
    .get(tournamentName, auctionId) as
    | { auction_id: number; tournament_id: number }
    | undefined;

  if (!prev) return { sourceAuctionId: null, updated: 0 };

  const res = await sqlite
    .prepare(
      `UPDATE auction_pool
          SET squad_number = (
            SELECT prev.squad_number FROM auction_pool prev
             WHERE prev.tournament_id = ?
               AND prev.player_id = auction_pool.player_id
          )
        WHERE tournament_id = ?
          AND EXISTS (
            SELECT 1 FROM auction_pool prev
             WHERE prev.tournament_id = ?
               AND prev.player_id = auction_pool.player_id
          )`
    )
    .run(prev.tournament_id, tournamentId, prev.tournament_id);

  console.log(
    `[pool/fetch] Carried over ${res.changes} lineup slot(s) from auction ${prev.auction_id} (${tournamentName})`
  );
  return { sourceAuctionId: prev.auction_id, updated: res.changes };
}
