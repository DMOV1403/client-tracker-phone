// When the hourly water reminder is due. Kept apart from the UI so it can be unit tested.

/** Coming back after this long counts as opening the app again. */
export const AWAY_MS = 10 * 60_000;
export const HOUR_MS = 60 * 60_000;
/** Water reminders only between these hours, so none at night. */
export const AWAKE_FROM = 8;
export const AWAKE_UNTIL = 22;

/** Is a water reminder due? `last` is when the previous one was shown (null: never). */
export function waterDue(now: number, last: number | null, from = AWAKE_FROM, until = AWAKE_UNTIL): boolean {
  if (last === null) return false;
  const h = new Date(now).getHours();
  return now - last >= HOUR_MS && h >= from && h < until;
}

/**
 * Which started tasks to nudge about now. A task is nudged once, then again only after
 * another `hours` have passed. `seen` maps task id to when it was last nudged.
 */
export function nudgeDue(ids: string[], seen: Record<string, number>, now: number, hours: number): string[] {
  if (!hours) return [];
  return ids.filter((id) => !(now - (seen[id] ?? 0) < hours * HOUR_MS));
}
