import { cacheLife } from "next/cache";
import { espnFetch, parseScoreboard, type Game } from "./nba";

const NFL_SCOREBOARD_URL =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

export type NflWeek = {
  label: string; // "Week 13", "Wild Card", ...
  number: number;
  seasonType: number; // 1 pre, 2 regular, 3 post
  games: Game[];
  byes: string[]; // team abbreviations on bye
};

const POSTSEASON_WEEKS: Record<number, string> = {
  1: "Wild Card",
  2: "Divisional Round",
  3: "Conference Championships",
  4: "Pro Bowl",
  5: "Super Bowl",
};

/** ESPN's current NFL week (its default scoreboard view). */
export async function getNflWeek(): Promise<NflWeek> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const res = await espnFetch(NFL_SCOREBOARD_URL);
  if (!res.ok) throw new Error(`ESPN NFL scoreboard returned ${res.status}`);
  const data = await res.json();
  const n: number = data.week?.number ?? 0;
  const type: number = data.season?.type ?? 2;
  return {
    label:
      type === 3
        ? (POSTSEASON_WEEKS[n] ?? `Postseason week ${n}`)
        : type === 1
          ? `Preseason week ${n}`
          : `Week ${n}`,
    seasonType: type,
    number: n,
    games: parseScoreboard(data).sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    ),
    byes: (data.week?.teamsOnBye ?? []).map(
      (t: { abbreviation: string }) => t.abbreviation,
    ),
  };
}

const NFL_SUMMARY_URL =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary";

export type NflTeamHeader = {
  abbr: string;
  name: string;
  logo?: string;
  record?: string;
  score?: number;
};

export type NflGameHeader = {
  id: string;
  startTime: string;
  state: "pre" | "in" | "post";
  statusText: string;
  venue?: string;
  away: NflTeamHeader;
  home: NflTeamHeader;
};

/** Teams, status and venue for one NFL game (ESPN event id). */
export async function getNflGameHeader(
  eventId: string,
): Promise<NflGameHeader | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const res = await espnFetch(
    `${NFL_SUMMARY_URL}?event=${encodeURIComponent(eventId)}`,
  );
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`ESPN NFL summary returned ${res.status}`);
  const data = await res.json();
  const comp = data.header?.competitions?.[0];
  if (!comp) return null;
  const team = (side: "home" | "away"): NflTeamHeader => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = comp.competitors.find((x: any) => x.homeAway === side);
    return {
      abbr: c.team.abbreviation,
      name: c.team.displayName,
      logo: c.team.logos?.find(
        (l: { rel: string[] }) =>
          l.rel.includes("scoreboard") && !l.rel.includes("dark"),
      )?.href,
      record: c.record?.[0]?.summary,
      score:
        c.score !== undefined && c.score !== "" ? Number(c.score) : undefined,
    };
  };
  return {
    id: eventId,
    startTime: comp.date,
    state: comp.status?.type?.state ?? "pre",
    statusText: comp.status?.type?.shortDetail ?? "",
    venue: data.gameInfo?.venue?.fullName,
    away: team("away"),
    home: team("home"),
  };
}
