"""Four-way NBA Elo, refreshed daily from ESPN's keyless public API (stdlib only).

Ratings per team (all updated incrementally; state lives in data/nba_elo.json):
  home_elo  - rating for home games only; updated after each home game.
  away_elo  - rating for road games only; updated after each road game.
  front_elo - frontcourt (F/C) production vs the opponent's frontcourt, every game.
  back_elo  - backcourt (G) production vs the opponent's backcourt, every game.

home/away: result of the game (win/loss, margin-of-victory multiplier) decides the update,
  expected = home_elo[home] vs away_elo[away]. Home ratings start +HFA/2, away -HFA/2.
Recency: K=28 plus an exponential pull toward the base rating (half-life 45 days), so
  results from the last few weeks dominate.
front/back: each side's group score is the sum of player efficiency
  (PTS + REB + AST + STL + BLK - TOV - missed FG - missed FT). The team whose group
  outscored the opposing group "wins" that matchup; margin scales the update.

    python nba_model/nba_elo.py            # process new finals, refresh predictions
    python nba_model/nba_elo.py --reset    # rebuild from --start
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
OUT = Path(__file__).resolve().parent.parent / "data" / "nba_elo.json"

K = 28.0  # higher than classic 20: newer games move ratings more
HALF_LIFE_DAYS = 45.0  # recency bias: ratings drift back toward the base with this half-life
DAILY_DECAY = 0.5 ** (1 / HALF_LIFE_DAYS)
HFA = 70.0  # ~2.5 pts of home court
BASE_ELO = 1500.0
GROUP_MARGIN_SCALE = 8.0  # efficiency points that count as a "typical" group margin
BLEND = {"venue": 0.5, "front": 0.25, "back": 0.25}
DEFAULT_START = "2026-10-15"

FRONT_POS = {"F", "C", "PF", "SF", "FC", "CF", "GF"}  # GF/SF treated as front
BACK_POS = {"G", "PG", "SG"}


def fetch(path: str, attempts: int = 3) -> dict:
    for i in range(1, attempts + 1):
        try:
            req = urllib.request.Request(f"{BASE}/{path}", headers={"Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=20) as r:
                raw = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
                return json.loads(raw)
        except Exception:
            if i == attempts:
                raise
            time.sleep(0.5 * 2 ** i)
    raise RuntimeError("unreachable")


def scoreboard(day: date) -> list[dict]:
    return fetch(f"scoreboard?dates={day:%Y%m%d}").get("events", [])


def parse_made_att(s: str) -> tuple[int, int]:
    m, _, a = s.partition("-")
    return int(m or 0), int(a or 0)


def group_scores(summary: dict) -> dict[str, dict[str, float]]:
    """{team_abbr: {"front": eff, "back": eff}} from a game summary's box score."""
    out: dict[str, dict[str, float]] = {}
    for t in summary["boxscore"]["players"]:
        abbr = t["team"]["abbreviation"]
        grp = {"front": 0.0, "back": 0.0}
        block = t["statistics"][0]
        keys = block["keys"]
        for a in block["athletes"]:
            if a.get("didNotPlay") or not a["stats"]:
                continue
            s = dict(zip(keys, a["stats"]))
            pos = (a["athlete"].get("position") or {}).get("abbreviation", "")
            side = "front" if pos in FRONT_POS else "back" if pos in BACK_POS else None
            if side is None:
                continue
            fgm, fga = parse_made_att(s.get("fieldGoalsMade-fieldGoalsAttempted", "0-0"))
            ftm, fta = parse_made_att(s.get("freeThrowsMade-freeThrowsAttempted", "0-0"))
            eff = (int(s.get("points") or 0) + int(s.get("rebounds") or 0) + int(s.get("assists") or 0)
                   + int(s.get("steals") or 0) + int(s.get("blocks") or 0) - int(s.get("turnovers") or 0)
                   - (fga - fgm) - (fta - ftm))
            grp[side] += eff
        out[abbr] = grp
    return out


def expected(diff: float) -> float:
    return 1 / (1 + 10 ** (-diff / 400))


def mov_mult(margin: float, winner_diff: float) -> float:
    return math.log(abs(margin) + 1) * 2.2 / (winner_diff * 0.001 + 2.2)


def new_team() -> dict[str, float]:
    return {"home_elo": BASE_ELO + HFA / 2, "away_elo": BASE_ELO - HFA / 2,
            "front_elo": BASE_ELO, "back_elo": BASE_ELO, "games": 0}


def decay(teams: dict) -> None:
    """Pull every rating a bit toward its base so old results fade (exponential recency weighting)."""
    for t in teams.values():
        for key, base in (("home_elo", BASE_ELO + HFA / 2), ("away_elo", BASE_ELO - HFA / 2),
                          ("front_elo", BASE_ELO), ("back_elo", BASE_ELO)):
            t[key] = base + (t[key] - base) * DAILY_DECAY


def apply_game(teams: dict, home: str, away: str, hs: int, as_: int, groups: dict | None) -> None:
    h, a = teams.setdefault(home, new_team()), teams.setdefault(away, new_team())
    # Venue Elo: home team's home rating vs away team's road rating.
    diff = h["home_elo"] - a["away_elo"]
    margin = hs - as_
    s = 1.0 if margin > 0 else 0.0
    delta = K * mov_mult(margin, diff if margin > 0 else -diff) * (s - expected(diff))
    h["home_elo"] += delta
    a["away_elo"] -= delta
    h["games"] += 1
    a["games"] += 1
    # Frontcourt / backcourt Elo: each unit vs the opposing unit.
    if groups and home in groups and away in groups:
        for side in ("front", "back"):
            key = f"{side}_elo"
            d = h[key] - a[key]
            gm = groups[home][side] - groups[away][side]
            if gm == 0:
                continue
            sc = 1.0 if gm > 0 else 0.0
            # Group margins are in efficiency points, so rescale to the game-margin range.
            dl = K * mov_mult(gm / GROUP_MARGIN_SCALE * 5, d if gm > 0 else -d) * (sc - expected(d))
            h[key] += dl
            a[key] -= dl


def predict(teams: dict, home: str, away: str) -> dict:
    h, a = teams.get(home) or new_team(), teams.get(away) or new_team()
    venue = h["home_elo"] - a["away_elo"]
    front = h["front_elo"] - a["front_elo"]
    back = h["back_elo"] - a["back_elo"]
    blended = BLEND["venue"] * venue + BLEND["front"] * front + BLEND["back"] * back + 0.5 * HFA
    return {"p_home_venue": round(expected(venue), 4), "p_home_front": round(expected(front), 4),
            "p_home_back": round(expected(back), 4), "p_home": round(expected(blended), 4),
            "elo_spread": round(blended / 25, 2)}  # ~25 Elo per point


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default=DEFAULT_START, help="first day to scan when starting fresh (YYYY-MM-DD)")
    ap.add_argument("--reset", action="store_true")
    args = ap.parse_args()

    state = {"teams": {}, "processed": [], "last_date": None, "decayed_through": ""}
    if OUT.exists() and not args.reset:
        state = json.loads(OUT.read_text())
    teams, processed = state["teams"], set(state["processed"])

    today = datetime.now(timezone.utc).date()
    day = (date.fromisoformat(state["last_date"]) - timedelta(days=1)) if state["last_date"] \
        else date.fromisoformat(args.start)
    new = 0
    while day <= today:
        if state.get("decayed_through", "") < day.isoformat():  # once per calendar day, even on re-scans
            decay(teams)
            state["decayed_through"] = day.isoformat()
        events = sorted(scoreboard(day), key=lambda e: e["date"])
        for e in events:
            comp = e["competitions"][0]
            if e["season"]["type"] not in (2, 3) or not e["status"]["type"]["completed"] or e["id"] in processed:
                continue
            c = {x["homeAway"]: x for x in comp["competitors"]}
            try:
                groups = group_scores(fetch(f"summary?event={e['id']}"))
            except Exception as ex:  # box score missing: still update venue Elo
                print(f"  no box score for {e['id']}: {ex}")
                groups = None
            apply_game(teams, c["home"]["team"]["abbreviation"], c["away"]["team"]["abbreviation"],
                       int(c["home"]["score"]), int(c["away"]["score"]), groups)
            processed.add(e["id"])
            new += 1
        state["last_date"] = day.isoformat()
        day += timedelta(days=1)

    upcoming = []
    for d in (today, today + timedelta(days=1)):
        for e in scoreboard(d):
            if e["status"]["type"]["completed"]:
                continue
            c = {x["homeAway"]: x["team"]["abbreviation"] for x in e["competitions"][0]["competitors"]}
            upcoming.append({"game_id": e["id"], "date": e["date"], "home": c["home"], "away": c["away"],
                             **predict(teams, c["home"], c["away"])})

    state.update(teams=teams, processed=sorted(processed), upcoming=upcoming, games_processed=len(processed),
                 params={"K": K, "HFA": HFA, "half_life_days": HALF_LIFE_DAYS, "blend": BLEND})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(state, indent=1, sort_keys=True) + "\n")

    print(f"{new} new games, {len(processed)} total, {len(upcoming)} upcoming")
    for key in ("home_elo", "away_elo", "front_elo", "back_elo"):
        top = sorted(teams.items(), key=lambda kv: -kv[1][key])
        print(f"{key:9} top3:", ", ".join(f"{t} {v[key]:.0f}" for t, v in top[:3]),
              "| bottom:", f"{top[-1][0]} {top[-1][1][key]:.0f}")


if __name__ == "__main__":
    main()
