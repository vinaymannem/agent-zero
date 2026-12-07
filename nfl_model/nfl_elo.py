"""Parallel Elo (a second opinion next to the EPA numbers).

All teams start at 1500. K = 20, home field +48 Elo (≈1.9 pts), FiveThirtyEight-style
margin-of-victory multiplier; 25 Elo points ≈ 1 point of spread.

    newt --app-type python exec python nfl_elo.py --through-week 13
"""

from __future__ import annotations

import argparse
import math

import pandas as pd

from nfl_starter_pull import DATA, SEASON, load_schedule

K, HFA, ELO_PER_PT = 20.0, 48.0, 25.0


def run_elo(sched: pd.DataFrame, through_week: int) -> tuple[dict[str, float], pd.DataFrame]:
    elo: dict[str, float] = {}
    log = []
    games = sched[(sched.week <= through_week) & sched.result.notna()].sort_values(["week", "gameday", "gametime"])
    for g in games.itertuples():
        h, a = elo.setdefault(g.home_team, 1500.0), elo.setdefault(g.away_team, 1500.0)
        hfa = 0.0 if getattr(g, "location", "Home") == "Neutral" else HFA
        diff = h + hfa - a
        exp_h = 1 / (1 + 10 ** (-diff / 400))
        s = 1.0 if g.result > 0 else 0.0 if g.result < 0 else 0.5
        win_diff = diff if g.result > 0 else -diff
        mult = math.log(abs(g.result) + 1) * 2.2 / (win_diff * 0.001 + 2.2)
        delta = K * mult * (s - exp_h)
        log.append({"week": g.week, "game_id": g.game_id, "elo_spread": diff / ELO_PER_PT, "result": g.result,
                    "spread_line": g.spread_line})
        elo[g.home_team], elo[g.away_team] = h + delta, a - delta
    return elo, pd.DataFrame(log)


def predict_week(elo: dict[str, float], sched: pd.DataFrame, week: int) -> pd.DataFrame:
    g = sched[sched.week == week].copy()
    hfa = g.location.eq("Neutral").map({True: 0.0, False: HFA}) if "location" in g else HFA
    g["elo_home"] = g.home_team.map(elo).fillna(1500)
    g["elo_away"] = g.away_team.map(elo).fillna(1500)
    g["elo_spread"] = (g.elo_home + hfa - g.elo_away) / ELO_PER_PT
    g["p_home"] = 1 / (1 + 10 ** (-(g.elo_home + hfa - g.elo_away) / 400))
    return g[["game_id", "away_team", "home_team", "elo_away", "elo_home", "elo_spread", "p_home", "spread_line"]]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--through-week", type=int, required=True)
    ap.add_argument("--season", type=int, default=SEASON)
    a = ap.parse_args()
    sched = load_schedule(a.season)
    elo, log = run_elo(sched, a.through_week)
    pd.Series(elo, name="elo").sort_values(ascending=False).rename_axis("team").to_csv(
        DATA / f"elo_{a.season}_wk{a.through_week}.csv")
    nxt = predict_week(elo, sched, a.through_week + 1)
    nxt.to_csv(DATA / f"elo_predictions_week{a.through_week + 1}.csv", index=False)
    top = sorted(elo.items(), key=lambda kv: -kv[1])
    print("Elo top 5:", ", ".join(f"{t} {v:.0f}" for t, v in top[:5]), "| bottom 3:",
          ", ".join(f"{t} {v:.0f}" for t, v in top[-3:]))
    print(nxt.round(2).to_string(index=False))


if __name__ == "__main__":
    main()
