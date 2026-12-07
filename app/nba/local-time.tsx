"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** Renders tip-off time in the viewer's timezone (server falls back to ET). */
export function LocalTime({ iso }: { iso: string }) {
  const tz = useSyncExternalStore(
    noop,
    () => undefined, // client: browser's own timezone
    () => "America/New_York", // server
  );
  const text = new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
    timeZoneName: "short",
  });
  return <time dateTime={iso}>{text}</time>;
}
