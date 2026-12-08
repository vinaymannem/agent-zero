import Image from "next/image";
import type { GameDetail, Period, TeamDetail } from "@/lib/nba";
import { PERIOD_QUARTERS } from "@/lib/period";
import {
  gameFlow,
  type FinalProjection,
  type GameFlow,
} from "@/lib/projection";

const AWAY = "#38bdf8"; // sky-400
const HOME = "#10b981"; // emerald-500
const W = 640;
const H = 280;
const PAD = { l: 40, r: 28, t: 28, b: 34 };
/** Keeps the first/last points (and their labels) clear of the axis labels. */
const INSET = 44;

/** Overlaid projected-scoring curves for both teams, quarter by quarter. */
export async function GameFlowTracker({
  game,
  proj,
  period = "full",
}: {
  game: GameDetail;
  proj: FinalProjection;
  period?: Period;
}) {
  const n = Math.min(4, PERIOD_QUARTERS[period]); // quarters shown
  const flow = await gameFlow(
    game.away,
    game.home,
    { away: proj.away, home: proj.home },
    n,
  ).catch(() => null);
  if (!flow) return null;
  const { away, home } = game;

  // Running totals, starting from 0 at tip-off, so the lines only ever climb.
  const cum = (qs: number[]) =>
    qs.reduce<number[]>((acc, v) => [...acc, acc[acc.length - 1] + v], [0]);
  const cumAway = cum(flow.away);
  const cumHome = cum(flow.home);
  const STEPS = n; // tip-off + n quarters
  const peakTotal = Math.max(...cumAway, ...cumHome);
  const step = peakTotal <= 45 ? 10 : 20;
  const hi = Math.ceil(peakTotal / step) * step;
  const x = (i: number) =>
    PAD.l + INSET + (i * (W - PAD.l - PAD.r - 2 * INSET)) / STEPS;
  const y = (v: number) => PAD.t + ((hi - v) * (H - PAD.t - PAD.b)) / hi;
  const ticks = Array.from({ length: hi / step + 1 }, (_, i) => i * step);

  const edge = (i: number) => flow.home[i] - flow.away[i];
  // Home margin after each quarter (cumHome - cumAway, skipping tip-off).
  const cumulative = cumHome.slice(1).map((h, i) => h - cumAway[i + 1]);

  return (
    <section className="mt-5">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          Projected game flow
        </h2>
        <span className="text-xs text-zinc-500">
          Cumulative points · offense vs. opposing defense
        </span>
      </div>
      <div className="surface-3d rounded-2xl border border-black/5 bg-white p-5 dark:border-white/10 dark:bg-zinc-950">
        <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Legend team={away} color={AWAY} peak={flow.awayPeak} flow={flow} />
          <Legend team={home} color={HOME} peak={flow.homePeak} flow={flow} />
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Projected cumulative points after each quarter: ${away.abbr} ${cumAway
            .slice(1)
            .map((v) => v.toFixed(1))
            .join(", ")}; ${home.abbr} ${cumHome
            .slice(1)
            .map((v) => v.toFixed(1))
            .join(", ")}`}
          className="w-full overflow-visible"
        >
          <defs>
            {[
              ["away", AWAY],
              ["home", HOME],
            ].map(([id, c]) => (
              <linearGradient
                key={id}
                id={`flow-${id}`}
                x1="0"
                x2="0"
                y1="0"
                y2="1"
              >
                <stop offset="0%" stopColor={c} stopOpacity="0.28" />
                <stop offset="100%" stopColor={c} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={y(v)}
                y2={y(v)}
                stroke="currentColor"
                strokeOpacity="0.08"
              />
              <text
                x={PAD.l - 8}
                y={y(v) + 4}
                textAnchor="end"
                className="fill-zinc-500 text-[10px]"
              >
                {v}
              </text>
            </g>
          ))}
          {["Tip", "Q1", "Q2", "Q3", "Q4"].slice(0, n + 1).map((label, i) => (
            <text
              key={label}
              x={x(i)}
              y={H - 10}
              textAnchor="middle"
              className="fill-zinc-500 text-[11px] font-medium"
            >
              {label}
            </text>
          ))}

          <Series
            id="away"
            values={cumAway}
            color={AWAY}
            x={x}
            y={y}
            base={H - PAD.b}
          />
          <Series
            id="home"
            values={cumHome}
            color={HOME}
            x={x}
            y={y}
            base={H - PAD.b}
          />

          <Peak
            cx={x(flow.awayPeak + 1)}
            cy={y(cumAway[flow.awayPeak + 1])}
            color={AWAY}
          />
          <Peak
            cx={x(flow.homePeak + 1)}
            cy={y(cumHome[flow.homePeak + 1])}
            color={HOME}
          />

          {cumAway.map((v, i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(v)} r="4" fill={AWAY}>
                <title>
                  {`${away.abbr} ${i ? `through Q${i}` : "tip-off"}: ${v.toFixed(1)} pts`}
                </title>
              </circle>
              <circle cx={x(i)} cy={y(cumHome[i])} r="4" fill={HOME}>
                <title>
                  {`${home.abbr} ${i ? `through Q${i}` : "tip-off"}: ${cumHome[i].toFixed(1)} pts`}
                </title>
              </circle>
              {i > 0 && (
                <text
                  x={x(i)}
                  y={y(Math.max(v, cumHome[i])) - 12}
                  textAnchor="middle"
                  className="fill-current font-mono text-[10px]"
                  opacity="0.7"
                >
                  {v >= cumHome[i]
                    ? `${v.toFixed(1)} / ${cumHome[i].toFixed(1)}`
                    : `${cumHome[i].toFixed(1)} / ${v.toFixed(1)}`}
                </text>
              )}
            </g>
          ))}
        </svg>

        <div
          className="mt-2 grid gap-2 text-center text-xs"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
        >
          {flow.away.map((_, i) => (
            <div
              key={i}
              className="rounded-xl bg-black/[.03] px-2 py-2 dark:bg-white/[.04]"
            >
              <div className="text-zinc-500">Q{i + 1}</div>
              <div
                className="font-mono font-semibold"
                style={{ color: edge(i) >= 0 ? HOME : AWAY }}
              >
                {edge(i) >= 0 ? home.abbr : away.abbr} +
                {Math.abs(edge(i)).toFixed(1)}
              </div>
              <div className="font-mono text-zinc-500">
                after: {cumulative[i] >= 0 ? home.abbr : away.abbr} +
                {Math.abs(cumulative[i]).toFixed(1)}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-zinc-500">
          Lines are running totals. Each quarter adds the average of what the
          team scores and what its opponent allows in that quarter this season
          (play-by-play, overtime excluded), scaled so each team&apos;s quarters
          add up to its projected final score. Rings mark the quarter where a
          team&apos;s edge over its opponent is biggest. Based on{" "}
          {flow.games.away} {away.abbr} and {flow.games.home} {home.abbr} games.
        </p>
      </div>
    </section>
  );
}

function Legend({
  team,
  color,
  peak,
  flow,
}: {
  team: TeamDetail;
  color: string;
  peak: number;
  flow: GameFlow;
}) {
  const mine = team.side === "home" ? flow.home : flow.away;
  const theirs = team.side === "home" ? flow.away : flow.home;
  return (
    <div className="flex items-center gap-2">
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={{ background: color }}
      />
      {team.logo && (
        <Image
          src={team.logo}
          alt=""
          width={20}
          height={20}
          className="h-5 w-5"
        />
      )}
      <span className="font-medium">{team.abbr}</span>
      <span className="text-zinc-500">
        strongest in Q{peak + 1} ({mine[peak] - theirs[peak] >= 0 ? "+" : ""}
        {(mine[peak] - theirs[peak]).toFixed(1)} vs opp)
      </span>
    </div>
  );
}

/** Smooth curve through the points with a soft fill beneath. */
function Series({
  id,
  values,
  color,
  x,
  y,
  base,
}: {
  id: string;
  values: number[];
  color: string;
  x: (i: number) => number;
  y: (v: number) => number;
  base: number;
}) {
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  // Catmull-Rom -> cubic Bezier
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const t = 0.18;
    d += ` C${p1[0] + (p2[0] - p0[0]) * t},${p1[1] + (p2[1] - p0[1]) * t} ${p2[0] - (p3[0] - p1[0]) * t},${p2[1] - (p3[1] - p1[1]) * t} ${p2[0]},${p2[1]}`;
  }
  const area = `${d} L${pts[pts.length - 1][0]},${base} L${pts[0][0]},${base} Z`;
  return (
    <>
      <path d={area} fill={`url(#flow-${id})`} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
        style={{ filter: `drop-shadow(0 4px 6px ${color}66)` }}
      />
    </>
  );
}

function Peak({ cx, cy, color }: { cx: number; cy: number; color: string }) {
  return (
    <circle
      cx={cx}
      cy={cy}
      r="9"
      fill="none"
      stroke={color}
      strokeWidth="2"
      opacity="0.8"
    />
  );
}
