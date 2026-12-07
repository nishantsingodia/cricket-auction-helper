#!/usr/bin/env python3
"""
Fill match_performances.bat_position for every WHITE-BALL row from the raw cricsheet JSON.

etl_cricsheet.py never writes bat_position. The only values that existed came from an old one-off
T20 backfill (which happened to cover WBBL/HUN/WPL/BLAST/T20I up to some point) and, from 15 Oct
2026, backfill_odi_bat_position.py for ODIs. So until 7 Dec 2026 every BBL, IPL, PSL, CPL, SA20,
ILT20, LPL, MLC and WCPL row — and every T20I/Hundred/Blast match ingested after the one-off — had
NULL, and the player modal showed "—" for batting position on those tours.

Position = order of first appearance as batter or non-striker in each innings (cricsheet lists
both openers on the first ball). Super-over innings are skipped. Players are joined through the
match file's own registry (name -> cricsheet_id), never by name. Red-ball folders (tests/cch/ssh)
are skipped: one Test has two batting orders, so a single per-match position is meaningless there.

Only rows whose stored value differs are written, so this is idempotent and cheap to re-run.

Usage:  python3 data/backfill_bat_position.py            # fill + report
        python3 data/backfill_bat_position.py --check    # report disagreements with stored values, write nothing
"""
import json, os, sqlite3, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.environ.get("DB_PATH") or os.path.join(HERE, "..", "db", "cricket-auction.db")
RAW = os.path.join(HERE, "raw")
WHITE_BALL = ["ipl", "t20i", "wpl", "mlc", "hundred", "odi", "lpl", "bbl", "blast", "psl", "sa20",
              "ilt20", "cpl", "wbbl", "wblast", "wcpl"]


def batting_orders(d):
    """{cricsheet_name: position} for one match — first appearance per (non-super-over) innings."""
    pos = {}
    for inn in d.get("innings", []):
        if inn.get("super_over"):
            continue
        order = []
        for ov in inn.get("overs", []):
            for dl in ov["deliveries"]:
                for n in (dl["batter"], dl["non_striker"]):
                    if n not in order:
                        order.append(n)
        for i, n in enumerate(order, 1):
            pos.setdefault(n, i)
    return pos


def main():
    check = "--check" in sys.argv
    db = sqlite3.connect(DB)
    cs2id = {cs: pid for pid, cs in db.execute(
        "SELECT id, cricsheet_id FROM players WHERE cricsheet_id IS NOT NULL")}
    stored = {}
    for mid, pid, bp in db.execute("SELECT match_id, player_id, bat_position FROM match_performances"):
        stored[(mid, pid)] = bp

    matches = set(m for m, _ in stored)
    files = filled = changed = agree = 0
    disagree = []
    updates = []
    for folder in WHITE_BALL:
        path = os.path.join(RAW, folder)
        if not os.path.isdir(path):
            continue
        for f in os.listdir(path):
            if not f.endswith(".json") or f[:-5] not in matches:
                continue
            mid = f[:-5]
            with open(os.path.join(path, f)) as fh:
                d = json.load(fh)
            reg = d["info"].get("registry", {}).get("people", {})
            files += 1
            for name, p in batting_orders(d).items():
                pid = cs2id.get(reg.get(name))
                if pid is None or (mid, pid) not in stored:
                    continue
                old = stored[(mid, pid)]
                if old == p:
                    agree += 1
                    continue
                if old is None:
                    filled += 1
                else:
                    changed += 1
                    if len(disagree) < 10:
                        disagree.append((folder, mid, name, old, p))
                updates.append((p, mid, pid))

    print(f"  bat_position: {files} white-ball matches scanned; {agree} already right, "
          f"{filled} newly filled, {changed} corrected")
    for row in disagree:
        print("    differs:", row)
    if check:
        print("  --check: nothing written")
        return
    db.executemany("UPDATE match_performances SET bat_position=? WHERE match_id=? AND player_id=?", updates)
    db.commit()
    for fmt, total, batted, have in db.execute(
            "SELECT format, COUNT(*), SUM(COALESCE(bat_balls,0)>0), SUM(bat_position IS NOT NULL) "
            "FROM match_performances WHERE format IN ('BBL','IPL','T20','ODI','HUN') GROUP BY format"):
        print(f"    {fmt:4} {have}/{total} rows have a position ({batted} faced a ball)")


if __name__ == "__main__":
    main()
