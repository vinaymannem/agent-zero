import Image from "next/image";
import Link from "next/link";
import type { Game, Team } from "@/lib/nba";
import { LocalTime } from "./local-time";

type Verdict = "value" | "lean";

/** Which line cells to highlight: value → green, lean → yellow. */
export type BetHighlights = {
  spread?: { side: "home" | "away"; verdict: Verdict };
  total?: { side: "over" | "under"; verdict: Verdict };
  moneyline?: { side: "home" | "away"; verdict: Verdict };
};

const CELL: Record<Verdict, string> = {
  value:
    "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-400",
  lean: "bg-amber-400/20 text-amber-700 ring-1 ring-amber-400/50 dark:text-amber-300",
};

/**
 * A game's teams, status and lines. Clickable when `href` is given. Line cells
 * named in `highlights` are tinted green (value) or yellow (lean).
 */
export function GameCard({
  game,
  href,
  highlights = {},
}: {
  game: Game;
  href?: string;
  highlights?: BetHighlights;
}) {
  const { home, away, odds, state } = game;
  const showScore = state !== "pre";
  const card =
    "block rounded-2xl border border-black/5 bg-white p-5 dark:border-white/10 dark:bg-zinc-950";
  const { spread: hs, total: ht, moneyline: hm } = highlights;
  const pick = <T,>(h: { side: T; verdict: Verdict } | undefined, side: T) =>
    h?.side === side ? h.verdict : undefined;

  const content = (
    <>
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
          total={odds?.total?.line ? `o${odds.total.line}` : undefined}
          totalOdds={odds?.total?.overOdds}
          ml={odds?.moneyline?.away}
          hl={{
            spread: pick(hs, "away"),
            total: pick(ht, "over"),
            ml: pick(hm, "away"),
          }}
        />
        <TeamRow
          team={home}
          showScore={showScore}
          winning={showScore && (home.score ?? 0) > (away.score ?? 0)}
          spread={odds?.spread?.home}
          spreadOdds={odds?.spread?.homeOdds}
          total={odds?.total?.line ? `u${odds.total.line}` : undefined}
          totalOdds={odds?.total?.underOdds}
          ml={odds?.moneyline?.home}
          hl={{
            spread: pick(hs, "home"),
            total: pick(ht, "under"),
            ml: pick(hm, "home"),
          }}
        />
      </div>

      <div className="mt-4 flex justify-between text-xs text-zinc-500">
        <span className="truncate">{game.venue}</span>
        {odds && <span className="pl-4">Lines: {odds.provider}</span>}
      </div>
    </>
  );
  return href ? (
    <Link
      href={href}
      className={`${card} transition-colors hover:border-emerald-500/40`}
    >
      {content}
    </Link>
  ) : (
    <article className={card}>{content}</article>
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
}) {
  const { team, hl } = props;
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
      <Line
        value={props.spread}
        odds={props.spreadOdds}
        className="w-16"
        verdict={hl.spread}
      />
      <Line
        value={props.total}
        odds={props.totalOdds}
        className="w-16"
        verdict={hl.total}
      />
      <Line value={props.ml} className="w-16" verdict={hl.ml} />
    </>
  );
}

function Line({
  value,
  odds,
  className,
  verdict,
}: {
  value?: string;
  odds?: string;
  className: string;
  verdict?: Verdict;
}) {
  return (
    <div
      // Fixed box so highlighted cells match whether or not there's a price line.
      className={`flex h-11 flex-col items-end justify-center rounded-md px-1.5 text-right font-mono tabular-nums ${className} ${
        verdict ? CELL[verdict] : ""
      }`}
      title={verdict ? (verdict === "value" ? "Value bet" : "Lean") : undefined}
    >
      <div className={verdict ? "font-semibold" : ""}>{value ?? "—"}</div>
      {odds && (
        <div className={`text-xs ${verdict ? "" : "text-zinc-500"}`}>
          {odds}
        </div>
      )}
    </div>
  );
}
