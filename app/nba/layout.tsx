import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "NBA · agent/zero",
  description: "Today's NBA games, lines, and betting data.",
};

export default function NbaLayout({ children }: LayoutProps<"/nba">) {
  return children;
}
