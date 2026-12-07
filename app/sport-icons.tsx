type IconProps = { className?: string };

export function BasketballIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      aria-hidden
      className={className}
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 2.5v19M2.5 12h19" />
      <path d="M5.3 5.3a9.5 9.5 0 0 1 0 13.4M18.7 5.3a9.5 9.5 0 0 0 0 13.4" />
    </svg>
  );
}

export function FootballIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <g transform="rotate(-45 12 12)">
        <ellipse cx="12" cy="12" rx="10" ry="6" />
        <path d="M8 12h8M10 10.5v3M12 10.5v3M14 10.5v3" />
        <path d="M4.5 9.5v5M19.5 9.5v5" />
      </g>
    </svg>
  );
}

export const leagueIcons = {
  "/nba": BasketballIcon,
  "/nfl": FootballIcon,
} as const;
