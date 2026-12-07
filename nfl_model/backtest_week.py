"""No-lookahead backtest: each week is predicted from prior weeks' plays only, then
graded straight-up, against the spread and on totals at the closing lines (−110).

    newt --app-type python exec python backtest_week.py --weeks 2-13
"""

from __future__ import annotations

import argparse

import numpy as np
import pandas as pd

from nfl_starter_pull import DATA, SEASON, load_pbp, load_schedule, matchups, team_splits
from predict_matchups import predict


def su_record(res: pd.Series) -> str:
    w, l = int((res > 0).sum()), int((res < 0).sum())
    return f"{w}-{l} ({w / (w + l):.1%})" if w + l else "—"


def record(res: pd.Series) -> str:
    """res: +1 win, −1 loss, 0 push."""
    w, l, p = int((res > 0).sum()), int((res < 0).sum()), int((res == 0).sum())
    n = w + l + p
    roi = (w * 100 / 110 - l) / n if n else float("nan")
    pct = w / (w + l) if w + l else float("nan")
    return f"{w}-{l}" + (f"-{p}" if p else "") + f" ({pct:.1%}, ROI {roi:+.1%})" if n else "—"


def run(weeks: list[int], season: int = SEASON) -> pd.DataFrame:
    pbp, sched = load_pbp(season), load_schedule(season)
    frames = []
    for wk in weeks:
        p = predict(matchups(team_splits(pbp, wk - 1), sched, wk))
        frames.append(p[p.result.notna()])
    return pd.concat(frames, ignore_index=True)


def grade(b: pd.DataFrame) -> pd.DataFrame:
    b = b.copy()
    b["su"] = np.where(np.sign(b.pred_margin) == np.sign(b.result), 1, -1)
    # Home covers if result > spread_line (spread_line = expected home margin).
    b["ats"] = np.sign(b.result - b.spread_line) * np.sign(b.spread_edge)
    b["ou"] = np.sign(b.total - b.total_line) * np.sign(b.total_edge)
    return b


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--weeks", default="2-13", help="e.g. 2-13 or 2-8")
    ap.add_argument("--season", type=int, default=SEASON)
    a = ap.parse_args()
    lo, hi = (int(x) for x in a.weeks.split("-"))
    b = grade(run(list(range(lo, hi + 1)), a.season))
    b.to_csv(DATA / f"backtest_weeks{lo}-{hi}.csv", index=False)

    mkt_su = (np.sign(b.spread_line) == np.sign(b.result))[b.spread_line != 0].mean()
    print(f"Weeks {lo}–{hi}: {len(b)} games")
    print(f"  Straight up   {su_record(b.su)}   (market favorite {mkt_su:.1%})")
    print(f"  Margin MAE    model {np.abs(b.pred_margin - b.result).mean():.2f}   market {np.abs(b.spread_line - b.result).mean():.2f}")
    print(f"  Total MAE     model {np.abs(b.pred_total - b.total).mean():.2f}   market {np.abs(b.total_line - b.total).mean():.2f}")
    print(f"  ATS (all)     {record(b.ats)}")
    for t in (1.5, 3, 4.5):
        print(f"  ATS gap ≥{t:<4} {record(b.ats[b.spread_edge.abs() >= t])}")
    print(f"  Totals (all)  {record(b.ou)}")
    for t in (2.5, 4, 6):
        print(f"  Totals gap ≥{t:<3} {record(b.ou[b.total_edge.abs() >= t])}")
    print("  By week (SU / ATS / O-U):")
    for wk, g in b.groupby("week"):
        print(f"    wk {wk:>2}: {su_record(g.su):<14} {record(g.ats):<26} {record(g.ou)}")


if __name__ == "__main__":
    main()
