import Image from "next/image";
import { ViewTransition } from "react";
import Link from "next/link";
import type { Game, Team } from "@/lib/nba";
import {
  parseLine,
  parseOdds,
  type GameModel,
  type League,
  type Leg,
} from "@/lib/parlay-math";
import type { Confidence, ConfidenceTier } from "@/lib/projection";
import { eloHomeWinProb, type GameElo } from "@/lib/nba-elo";
import { PickCell } from "@/app/parlay/pick-cell";
import { LocalTime } from "./local-time";

type Verdict = "value" | "lean";

/** Which line cells to highlight: value → green, lean → yellow. */
export type BetHighlights = {
  spread?: { side: "home" | "away"; verdict: Verdict };
  total?: { side: "over" | "under"; verdict: Verdict };
  moneyline?: { side: "home" | "away"; verdict: Verdict };
};

/**
 * A game's teams, status and lines. The card links to `href`; each line cell is a
 * button that adds it to the parlay slip (pre-game only, when `league` is set).
 * Cells named in `highlights` are tinted green (value) or yellow (lean); `model`
 * gives the parlay slip our probability for each cell.
 */
export function GameCard({
  game,
  href,
  highlights = {},
  league,
  model,
  elo,
  confidence,
}: {
  game: Game;
  href?: string;
  highlights?: BetHighlights;
  league?: League;
  model?: GameModel;
  elo?: GameElo;
  confidence?: Confidence;
}) {
  const { home, away, odds, state } = game;
  const showScore = state !== "pre";
  const { spread: hs, total: ht, moneyline: hm } = highlights;
  const pick = <T,>(h: { side: T; verdict: Verdict } | undefined, side: T) =>
    h?.side === side ? h.verdict : undefined;

  // Parlay legs for each cell (only bettable before tip-off).
  const matchup = `${away.abbr} @ ${home.abbr}`;
  const mkLeg = (
    market: Leg["market"],
    side: Leg["side"],
    line: number | null | undefined,
    price: string | undefined,
    label: string,
  ): Leg | undefined => {
    const o = parseOdds(price);
    if (!league || state !== "pre" || o === null) return undefined;
    if (market !== "Moneyline" && (line === null || line === undefined))
      return undefined;
    return {
      league,
      gameId: game.id,
      matchup,
      market,
      side,
      line: line ?? undefined,
      odds: o,
      label,
    };
  };
  const spreadLeg = (side: "home" | "away", t: Team, s?: string, o?: string) =>
    mkLeg("Spread", side, parseLine(s), o, `${t.abbr} ${s ?? ""}`.trim());
  const total = odds?.total?.line;

  const legs = {
    away: {
      spread: spreadLeg(
        "away",
        away,
        odds?.spread?.away,
        odds?.spread?.awayOdds,
      ),
      total: mkLeg(
        "Total",
        "over",
        total,
        odds?.total?.overOdds,
        `Over ${total}`,
      ),
      ml: mkLeg(
        "Moneyline",
        "away",
        null,
        odds?.moneyline?.away,
        `${away.abbr} ML`,
      ),
    },
    home: {
      spread: spreadLeg(
        "home",
        home,
        odds?.spread?.home,
        odds?.spread?.homeOdds,
      ),
      total: mkLeg(
        "Total",
        "under",
        total,
        odds?.total?.underOdds,
        `Under ${total}`,
      ),
      ml: mkLeg(
        "Moneyline",
        "home",
        null,
        odds?.moneyline?.home,
        `${home.abbr} ML`,
      ),
    },
  };

  return (
    <ViewTransition name={`game-${game.id}`} share="morph" default="none">
      <article
        className={`relative block surface-3d rounded-2xl border bg-white p-4 dark:bg-zinc-950 ${
          confidence
            ? OUTLINE[confidence.tier]
            : "border-black/5 dark:border-white/10"
        } ${href ? "tilt-3d hover:border-emerald-500/40" : ""}`}
      >
        {confidence && (
          <ConfidenceTag
            confidence={confidence}
            team={confidence.side === "home" ? home.abbr : away.abbr}
          />
        )}
        {/* Stretched link: the whole card opens the game, except the line buttons above it. */}
        {href && (
          <Link
            href={href}
            className="absolute inset-0 rounded-2xl"
            aria-label={`${matchup} details`}
          />
        )}
        <div className="pointer-events-none relative">
          <div className="mb-3 flex items-center justify-between text-xs">
            <Status game={game} />
            <span className="truncate pl-4 text-zinc-500">
              {game.broadcasts.slice(0, 2).join(" · ")}
            </span>
          </div>

          <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-4 gap-y-3 text-sm">
            <span className="text-xs uppercase tracking-wide text-zinc-500">
              Team
            </span>
            <span className="w-16 text-right text-xs uppercase tracking-wide text-zinc-500">
              Spread
            </span>
            <span className="w-16 text-right text-xs uppercase tracking-wide text-zinc-500">
              Total
            </span>
            <span className="w-16 text-right text-xs uppercase tracking-wide text-zinc-500">
              ML
            </span>

            <TeamRow
              gameId={game.id}
              team={away}
              showScore={showScore}
              winning={showScore && (away.score ?? 0) > (home.score ?? 0)}
              spread={odds?.spread?.away}
              spreadOdds={odds?.spread?.awayOdds}
              total={total ? `o${total}` : undefined}
              totalOdds={odds?.total?.overOdds}
              ml={odds?.moneyline?.away}
              hl={{
                spread: pick(hs, "away"),
                total: pick(ht, "over"),
                ml: pick(hm, "away"),
              }}
              legs={legs.away}
              model={model}
            />
            <TeamRow
              gameId={game.id}
              team={home}
              showScore={showScore}
              winning={showScore && (home.score ?? 0) > (away.score ?? 0)}
              spread={odds?.spread?.home}
              spreadOdds={odds?.spread?.homeOdds}
              total={total ? `u${total}` : undefined}
              totalOdds={odds?.total?.underOdds}
              ml={odds?.moneyline?.home}
              hl={{
                spread: pick(hs, "home"),
                total: pick(ht, "under"),
                ml: pick(hm, "home"),
              }}
              legs={legs.home}
              model={model}
            />
          </div>

          {elo && <EloStrip game={game} elo={elo} />}

          <div className="mt-4 flex justify-between text-xs text-zinc-500">
            <span className="truncate">{game.venue}</span>
            {odds && <span className="pl-4">Lines: {odds.provider}</span>}
          </div>
        </div>
      </article>
    </ViewTransition>
  );
}

/** Away/home Elo side by side: venue (away rating vs home rating), frontcourt, backcourt, win chance. */
function EloStrip({ game, elo }: { game: Game; elo: GameElo }) {
  const pHome = eloHomeWinProb(elo);
  const cols = [
    { label: "Venue", a: elo.away.away_elo, h: elo.home.home_elo },
    { label: "Front", a: elo.away.front_elo, h: elo.home.front_elo },
    { label: "Back", a: elo.away.back_elo, h: elo.home.back_elo },
  ];
  const rows = [
    {
      abbr: game.away.abbr,
      vals: cols.map((c) => c.a),
      p: 1 - pHome,
      other: cols.map((c) => c.h),
    },
    {
      abbr: game.home.abbr,
      vals: cols.map((c) => c.h),
      p: pHome,
      other: cols.map((c) => c.a),
    },
  ];
  return (
    <div className="mt-4 rounded-xl bg-black/[.03] px-3 py-2.5 text-xs dark:bg-white/[.04]">
      <div className="grid grid-cols-[1fr_repeat(4,3.5rem)] items-center gap-y-1">
        <span className="uppercase tracking-wide text-zinc-500">Elo</span>
        {[...cols.map((c) => c.label), "Win %"].map((l) => (
          <span
            key={l}
            className="text-right uppercase tracking-wide text-zinc-500"
          >
            {l}
          </span>
        ))}
        {rows.map((r) => (
          <EloRow key={r.abbr} {...r} />
        ))}
      </div>
    </div>
  );
}

function EloRow(props: {
  abbr: string;
  vals: number[];
  other: number[];
  p: number;
}) {
  return (
    <>
      <span className="font-medium">{props.abbr}</span>
      {props.vals.map((v, i) => (
        <span
          key={i}
          className={`text-right font-mono tabular-nums ${
            v > props.other[i]
              ? "font-semibold text-emerald-600 dark:text-emerald-400"
              : "text-zinc-500"
          }`}
        >
          {Math.round(v)}
        </span>
      ))}
      <span
        className={`text-right font-mono tabular-nums ${
          props.p >= 0.5
            ? "font-semibold text-emerald-600 dark:text-emerald-400"
            : "text-zinc-500"
        }`}
      >
        {(props.p * 100).toFixed(0)}%
      </span>
    </>
  );
}

/** Green outline that gets stronger with confidence. */
const OUTLINE: Record<ConfidenceTier, string> = {
  medium: "border-emerald-500/40 outline outline-1 outline-emerald-500/25",
  high: "border-emerald-500/70 outline outline-2 outline-emerald-500/40",
  max: "border-emerald-400 outline outline-[3px] outline-emerald-400/60 drop-shadow-[0_0_18px_rgb(52_211_153/0.4)]",
};

const TAG: Record<
  ConfidenceTier,
  { emoji: string; label: string; cls: string }
> = {
  medium: {
    emoji: "💪",
    label: "Medium",
    cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  },
  high: {
    emoji: "🔥",
    label: "High",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
  },
  max: { emoji: "📈", label: "Max", cls: "bg-emerald-500 text-white" },
};

/** Top-right tag: confidence tier, the side it backs, and how many signals agree. */
function ConfidenceTag({
  confidence,
  team,
}: {
  confidence: Confidence;
  team: string;
}) {
  const t = TAG[confidence.tier];
  const detail = confidence.votes
    .map((v) => `${v.signal}: ${v.side ?? "–"}`)
    .join(", ");
  return (
    <span
      aria-label={`${t.label} confidence in ${team}: ${confidence.agree} of 5 signals agree (${detail})`}
      className={`pointer-events-none absolute -top-3 right-4 z-10 inline-flex items-center gap-1 rounded-full border border-emerald-500/40 px-2.5 py-0.5 text-xs font-semibold shadow-md backdrop-blur ${t.cls}`}
    >
      <span aria-hidden>{t.emoji}</span>
      {t.label} · {team} · {confidence.agree}/5
    </span>
  );
}

function Status({ game }: { game: Game }) {
  if (game.state === "in") {
    return (
      <span className="flex items-center gap-1.5 font-medium text-red-500">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
        {game.statusText}
      </span>
    );
  }
  if (game.state === "post") {
    return <span className="font-medium text-zinc-500">{game.statusText}</span>;
  }
  return (
    <span className="font-medium">
      <LocalTime iso={game.startTime} />
    </span>
  );
}

function TeamRow(props: {
  gameId: string;
  team: Team;
  showScore: boolean;
  winning: boolean;
  spread?: string;
  spreadOdds?: string;
  total?: string;
  totalOdds?: string;
  ml?: string;
  hl: { spread?: Verdict; total?: Verdict; ml?: Verdict };
  legs: { spread?: Leg; total?: Leg; ml?: Leg };
  model?: GameModel;
}) {
  const { team, hl, legs, model } = props;
  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        {team.logo ? (
          <ViewTransition
            name={`logo-${props.gameId}-${team.abbr}`}
            share="morph"
            default="none"
          >
            <Image
              src={team.logo}
              alt=""
              width={32}
              height={32}
              className="h-8 w-8"
            />
          </ViewTransition>
        ) : (
          <div className="h-8 w-8 rounded-full bg-black/5 dark:bg-white/10" />
        )}
        <div className="min-w-0">
          <div className="truncate font-medium">{team.name}</div>
          {team.record && (
            <div className="text-xs text-zinc-500">{team.record}</div>
          )}
        </div>
        {props.showScore && (
          <span
            className={`ml-auto pl-2 font-mono text-lg tabular-nums ${
              props.winning ? "font-semibold" : "text-zinc-500"
            }`}
          >
            {team.score}
          </span>
        )}
      </div>
      {/* Line buttons opt back into pointer events above the stretched card link. */}
      <div className={legs.spread ? "pointer-events-auto" : ""}>
        <PickCell
          value={props.spread}
          odds={props.spreadOdds}
          verdict={hl.spread}
          leg={legs.spread}
          model={model}
          className="w-16"
        />
      </div>
      <div className={legs.total ? "pointer-events-auto" : ""}>
        <PickCell
          value={props.total}
          odds={props.totalOdds}
          verdict={hl.total}
          leg={legs.total}
          model={model}
          className="w-16"
        />
      </div>
      <div className={legs.ml ? "pointer-events-auto" : ""}>
        <PickCell
          value={props.ml}
          verdict={hl.ml}
          leg={legs.ml}
          model={model}
          className="w-16"
        />
      </div>
    </>
  );
}
