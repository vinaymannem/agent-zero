"""Prediction layer: deliberately simple arithmetic, no fitted machine learning.

For each team, expected pass EPA = mean(own pass-offense EPA, opponent pass-defense EPA);
same for the run; blended by the team's own pass rate. Expected points =
22.5 + EPA/play × 64 plays. Win probability = Φ(margin / 13.5).

    newt --app-type python exec python predict_matchups.py --week 14
"""

from __future__ import annotations

import argparse
import math

import pandas as pd

from nfl_starter_pull import DATA, SEASON, load_pbp, load_schedule, matchups, team_splits

LEAGUE_PTS = 22.5
PLAYS = 64
MARGIN_SD = 13.5
ELITE, WEAK = 8, 25  # top-8 unit vs bottom-8 unit (ranks 25–32)


def phi(z: float) -> float:
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def expected_points(off: dict, opp: dict) -> float:
    pass_epa = (off["off_pass_epa"] + opp["def_pass_epa"]) / 2
    rush_epa = (off["off_rush_epa"] + opp["def_rush_epa"]) / 2
    pr = off["pass_rate"]
    return LEAGUE_PTS + (pr * pass_epa + (1 - pr) * rush_epa) * PLAYS


def mismatches(off: dict, opp: dict, team: str) -> list[str]:
    flags = []
    if off["rank_off_pass"] <= ELITE and opp["rank_def_pass"] >= WEAK:
        flags.append(f"{team} pass O (#{off['rank_off_pass']}) vs pass D #{opp['rank_def_pass']}")
    if off["rank_off_rush"] <= ELITE and opp["rank_def_rush"] >= WEAK:
        flags.append(f"{team} rush O (#{off['rank_off_rush']}) vs rush D #{opp['rank_def_rush']}")
    return flags


def predict(m: pd.DataFrame) -> pd.DataFrame:
    out = []
    for g in m.to_dict("records"):
        A = {k.removeprefix("away_"): v for k, v in g.items() if k.startswith("away_")}
        H = {k.removeprefix("home_"): v for k, v in g.items() if k.startswith("home_")}
        if pd.isna(A.get("off_pass_epa")) or pd.isna(H.get("off_pass_epa")):
            continue  # a team with no prior plays (week 1)
        pa, ph = expected_points(A, H), expected_points(H, A)
        margin = ph - pa
        flags = mismatches(A, H, g["away_team"]) + mismatches(H, A, g["home_team"])
        out.append({
            "game_id": g["game_id"], "week": g["week"], "away_team": g["away_team"], "home_team": g["home_team"],
            "pred_away": pa, "pred_home": ph, "pred_margin": margin, "pred_total": pa + ph,
            "p_home": phi(margin / MARGIN_SD),
            # nflverse spread_line = expected home margin (positive = home favored).
            "spread_line": g["spread_line"], "total_line": g["total_line"],
            "spread_edge": margin - g["spread_line"], "total_edge": pa + ph - g["total_line"],
            "mismatch": "ELITE vs WEAK: " + "; ".join(flags) if flags else "",
            "result": g["result"], "total": g["total"],
        })
    return pd.DataFrame(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--week", type=int, required=True, help="week to predict (uses plays through week-1)")
    ap.add_argument("--season", type=int, default=SEASON)
    a = ap.parse_args()
    pbp, sched = load_pbp(a.season), load_schedule(a.season)
    preds = predict(matchups(team_splits(pbp, a.week - 1), sched, a.week))
    preds.to_csv(DATA / f"predictions_week{a.week}.csv", index=False)
    show = preds.assign(
        pick=lambda d: d.apply(lambda r: f"{r.home_team if r.spread_edge > 0 else r.away_team} ATS", axis=1),
        winner=lambda d: d.apply(lambda r: r.home_team if r.pred_margin > 0 else r.away_team, axis=1),
    )
    cols = ["away_team", "home_team", "pred_away", "pred_home", "p_home", "spread_line", "spread_edge",
            "total_line", "total_edge", "winner", "pick", "mismatch"]
    print(show[cols].round(2).to_string(index=False))


if __name__ == "__main__":
    main()
