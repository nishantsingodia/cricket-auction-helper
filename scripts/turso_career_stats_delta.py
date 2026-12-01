#!/usr/bin/env python3
"""Refresh the CLOUD's career_stats for players whose local career rows changed — the companion to
turso_refdata_delta.py, which tops up match_performances only.

Why it exists: turso_refdata_delta.py brings new matches to the cloud, so prices (which read
match_performances) are right, but the player modal's career tab reads career_stats, a DERIVED table
the ETL rebuilds locally. Without this, a cloud player card lags by every match since the last full
sync (1 Dec 2026: Marsh 86 vs 88 T20Is, Allen 59 vs 64).

career_stats is ETL-owned (no app route writes it), so replacing a player's rows wholesale is safe.
Players are mapped local->cloud by CRICSHEET_ID only (ids drift between the two copies); a player
the cloud does not have is skipped (run turso_refdata_delta.py first — it inserts missing players).
Each player's DELETE + INSERTs run inside one BEGIN/COMMIT, so a failure cannot leave him empty.

Scope: players with a local match on/after SINCE (default 2026-10-25) in FORMATS (default T20,ILT20).
Dry run by default. APPLY=1 to write.
Env: TURSO_DB_URL, TURSO_DB_TOKEN (token: `turso db tokens create cricket-auction`).
"""
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(__file__))
from turso_refdata_delta import pipeline, q, in_chunks  # noqa: E402

LOCAL = os.path.join(os.path.dirname(__file__), "..", "db", "cricket-auction.db")
SINCE = os.environ.get("SINCE", "2026-10-25")
FORMATS = [f.strip() for f in os.environ.get("FORMATS", "T20,ILT20").split(",") if f.strip()]
APPLY = os.environ.get("APPLY") == "1"
PER_REQUEST = 20  # players per HTTP pipeline


def main():
    loc = sqlite3.connect(LOCAL)
    cols = [r[1] for r in loc.execute("PRAGMA table_info(career_stats)") if r[1] != "id"]
    fmt_ph = ",".join("?" * len(FORMATS))
    players = loc.execute(
        f"""SELECT DISTINCT p.id, p.cricsheet_id FROM match_performances mp JOIN players p ON p.id = mp.player_id
            WHERE mp.match_date >= ? AND mp.format IN ({fmt_ph}) AND p.cricsheet_id IS NOT NULL""",
        [SINCE, *FORMATS],
    ).fetchall()
    cs_to_local = {cs: pid for pid, cs in players}

    cs_to_cloud = {}
    for chunk in in_chunks(cs_to_local):
        for pid, cs in q(f"SELECT id, cricsheet_id FROM players WHERE cricsheet_id IN ({','.join('?' * len(chunk))})", chunk):
            cs_to_cloud[cs] = int(pid)
    todo = [(cs_to_local[cs], cs_to_cloud[cs]) for cs in cs_to_local if cs in cs_to_cloud]
    missing = len(cs_to_local) - len(todo)
    nrows = sum(loc.execute("SELECT COUNT(*) FROM career_stats WHERE player_id = ?", (lp,)).fetchone()[0] for lp, _ in todo)
    print(f"players with a {'/'.join(FORMATS)} match since {SINCE}: {len(cs_to_local)}; in cloud: {len(todo)}; "
          f"not in cloud (skipped): {missing}; career rows to write: {nrows}")
    if not APPLY:
        print("DRY RUN — nothing written. Re-run with APPLY=1.")
        return

    ins = f"INSERT INTO career_stats ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})"
    pid_idx = cols.index("player_id")
    for i in range(0, len(todo), PER_REQUEST):
        stmts = [("BEGIN", [])]
        for lp, cp in todo[i : i + PER_REQUEST]:
            stmts.append(("DELETE FROM career_stats WHERE player_id = ?", [cp]))
            for row in loc.execute(f"SELECT {','.join(cols)} FROM career_stats WHERE player_id = ?", (lp,)):
                row = list(row)
                row[pid_idx] = cp
                stmts.append((ins, row))
        stmts.append(("COMMIT", []))
        pipeline(stmts)
    print(f"wrote career_stats for {len(todo)} players ({nrows} rows)")


if __name__ == "__main__":
    main()
