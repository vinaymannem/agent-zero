import Image from "next/image";
import Link from "next/link";
import type { Game, Team } from "@/lib/nba";
import {
  parseLine,
  parseOdds,
  type GameModel,
  type League,
  type Leg,
} from "@/lib/parlay-math";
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
}: {
  game: Game;
  href?: string;
  highlights?: BetHighlights;
  league?: League;
  model?: GameModel;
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
    <article
      className={`relative block rounded-2xl border border-black/5 bg-white p-5 dark:border-white/10 dark:bg-zinc-950 ${
        href ? "transition-colors hover:border-emerald-500/40" : ""
      }`}
    >
      {/* Stretched link: the whole card opens the game, except the line buttons above it. */}
      {href && (
        <Link
          href={href}
          className="absolute inset-0 rounded-2xl"
          aria-label={`${matchup} details`}
        />
      )}
      <div className="pointer-events-none relative">
        <div className="mb-4 flex items-center justify-between text-xs">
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

        <div className="mt-4 flex justify-between text-xs text-zinc-500">
          <span className="truncate">{game.venue}</span>
          {odds && <span className="pl-4">Lines: {odds.provider}</span>}
        </div>
      </div>
    </article>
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
          <Image
            src={team.logo}
            alt=""
            width={32}
            height={32}
            className="h-8 w-8"
          />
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
