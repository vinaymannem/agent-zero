"""Feature layer: compress nflverse play-by-play into one row per team.

    newt --app-type python exec python nfl_starter_pull.py --through-week 13 [--refresh]

Writes data/team_splits_<season>_wk<N>.csv (ratings using plays through week N)
and data/matchups_week<N+1>.csv (next week's games, both teams' splits side by side).
"""

from __future__ import annotations

import argparse
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).parent
DATA = ROOT / "data"
SEASON = 2026
HALF_LIFE_WEEKS = 3.0
RELEASES = "https://github.com/nflverse/nflverse-data/releases/download"


def download(url: str, dest: Path, refresh: bool) -> Path:
    if refresh or not dest.exists():
        DATA.mkdir(exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        urllib.request.urlretrieve(url, tmp)
        tmp.replace(dest)
    return dest


def load_pbp(season: int = SEASON, refresh: bool = False) -> pd.DataFrame:
    path = download(f"{RELEASES}/pbp/play_by_play_{season}.csv.gz", DATA / f"play_by_play_{season}.csv.gz", refresh)
    cols = ["game_id", "week", "season_type", "posteam", "defteam", "home_team", "pass", "rush", "epa",
            "success", "run_location", "run_gap", "qb_kneel", "qb_spike", "play_type"]
    pbp = pd.read_csv(path, usecols=cols, low_memory=False)
    # Regular-season scrimmage plays with an EPA; kneels and spikes don't reflect offense.
    p = pbp[(pbp.season_type == "REG") & pbp.epa.notna() & pbp.posteam.notna()
            & ((pbp["pass"] == 1) | (pbp.rush == 1))
            & (pbp.qb_kneel != 1) & (pbp.qb_spike != 1)].copy()
    p["is_pass"] = p["pass"] == 1
    p["is_rush"] = (p.rush == 1) & ~p.is_pass
    # Run gap: center/guard = inside, tackle/end = outside.
    p["inside"] = p.is_rush & ((p.run_location == "middle") | (p.run_gap == "guard"))
    p["outside"] = p.is_rush & p.run_gap.isin(["tackle", "end"])
    p["at_home"] = p.posteam == p.home_team
    return p


def load_schedule(season: int = SEASON, refresh: bool = False) -> pd.DataFrame:
    path = download(f"{RELEASES}/schedules/games.csv", DATA / "games.csv", refresh)
    g = pd.read_csv(path, low_memory=False)
    return g[(g.season == season) & (g.game_type == "REG")].copy()


def _wmean(values: pd.Series, weights: pd.Series) -> float:
    w = weights[values.notna()]
    v = values[values.notna()]
    return float(np.average(v, weights=w)) if w.sum() > 0 else np.nan


def team_splits(pbp: pd.DataFrame, through_week: int, half_life: float = HALF_LIFE_WEEKS) -> pd.DataFrame:
    """Recency-weighted ratings as of the end of `through_week` (no later plays used)."""
    p = pbp[pbp.week <= through_week].copy()
    p["w"] = 0.5 ** ((through_week - p.week) / half_life)
    rows = []
    for team in sorted(set(p.posteam) | set(p.defteam)):
        off, de = p[p.posteam == team], p[p.defteam == team]
        r = {"team": team, "games": int(off.game_id.nunique())}
        for side, d in (("off", off), ("def", de)):
            r[f"{side}_epa"] = _wmean(d.epa, d.w)
            r[f"{side}_pass_epa"] = _wmean(d.epa[d.is_pass], d.w[d.is_pass])
            r[f"{side}_rush_epa"] = _wmean(d.epa[d.is_rush], d.w[d.is_rush])
            # Home/away: offense at home = team at home; defense at home = opponent on the road.
            home_mask = d.at_home if side == "off" else ~d.at_home
            r[f"{side}_epa_home"] = _wmean(d.epa[home_mask], d.w[home_mask])
            r[f"{side}_epa_away"] = _wmean(d.epa[~home_mask], d.w[~home_mask])
            for gap in ("inside", "outside"):
                m = d[gap]
                r[f"{side}_{gap}_run_epa"] = _wmean(d.epa[m], d.w[m])
                r[f"{side}_{gap}_run_success"] = _wmean(d.success[m], d.w[m])
        # Season pass rate (kneels/spikes already removed).
        r["pass_rate"] = float(off.is_pass.mean()) if len(off) else np.nan
        r["plays"] = len(off)
        rows.append(r)
    s = pd.DataFrame(rows)
    # Unit ranks (1 = best). Defense EPA allowed: lower is better.
    s["rank_off_pass"] = s.off_pass_epa.rank(ascending=False).astype(int)
    s["rank_off_rush"] = s.off_rush_epa.rank(ascending=False).astype(int)
    s["rank_def_pass"] = s.def_pass_epa.rank(ascending=True).astype(int)
    s["rank_def_rush"] = s.def_rush_epa.rank(ascending=True).astype(int)
    return s


def matchups(splits: pd.DataFrame, schedule: pd.DataFrame, week: int) -> pd.DataFrame:
    g = schedule[schedule.week == week][["game_id", "week", "gameday", "away_team", "home_team",
                                          "spread_line", "total_line", "result", "total"]]
    a = splits.add_prefix("away_")  # "team" → "away_team"
    h = splits.add_prefix("home_")
    return g.merge(a, on="away_team", how="left").merge(h, on="home_team", how="left")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--through-week", type=int, required=True)
    ap.add_argument("--season", type=int, default=SEASON)
    ap.add_argument("--refresh", action="store_true", help="re-download nflverse files")
    a = ap.parse_args()
    pbp, sched = load_pbp(a.season, a.refresh), load_schedule(a.season, a.refresh)
    s = team_splits(pbp, a.through_week)
    s.to_csv(DATA / f"team_splits_{a.season}_wk{a.through_week}.csv", index=False)
    m = matchups(s, sched, a.through_week + 1)
    m.to_csv(DATA / f"matchups_week{a.through_week + 1}.csv", index=False)
    print(f"{len(s)} teams through week {a.through_week} → team_splits_{a.season}_wk{a.through_week}.csv; "
          f"{len(m)} week-{a.through_week + 1} matchups → matchups_week{a.through_week + 1}.csv")


if __name__ == "__main__":
    main()
