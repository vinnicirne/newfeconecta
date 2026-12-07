import type { FeEvent } from "./types";

type Count = { count: number }[];

export type EventListRow = FeEvent & {
  event_attendees: Count;
  event_items: Count;
};

export function uniqueEventsForListing(rows: EventListRow[]): FeEvent[] {
  const eventKey = (event: FeEvent) => JSON.stringify([
    event.author_id, event.church_id, event.title, event.description, event.cover_url,
    event.location, event.online_link, event.starts_at, event.ends_at, event.is_public,
  ]);
  // Preserve every event that has its own RSVPs or contribution items.
  const hasActivity = (event: EventListRow) =>
    event.event_attendees[0]?.count > 0 || event.event_items[0]?.count > 0;
  const seen = new Set(rows.filter(hasActivity).map(eventKey));
  const unique: FeEvent[] = [];

  for (const row of rows) {
    const key = eventKey(row);
    if (hasActivity(row) || !seen.has(key)) {
      const { event_attendees, event_items, ...event } = row;
      unique.push(event);
      seen.add(key);
    }
  }
  return unique;
}
