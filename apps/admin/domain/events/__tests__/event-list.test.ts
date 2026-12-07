import { describe, expect, it } from "vitest";
import { uniqueEventsForListing, type EventListRow } from "../event-list";

const first: EventListRow = {
  id: "first",
  author_id: "author",
  church_id: "church",
  title: "Café da manhã",
  description: "Encontro de comunhão",
  cover_url: null,
  location: null,
  online_link: null,
  starts_at: "2026-09-12T08:00:00Z",
  ends_at: null,
  is_public: true,
  created_at: "2026-09-12T07:30:00Z",
  updated_at: "2026-09-12T07:30:00Z",
  event_attendees: [{ count: 0 }],
  event_items: [{ count: 0 }],
};

describe("uniqueEventsForListing", () => {
  it("keeps one copy of identical events and keeps events with a different date", () => {
    const duplicate = { ...first, id: "duplicate", created_at: "2026-09-12T07:31:00Z" };
    const otherDay = { ...first, id: "other-day", starts_at: "2026-09-19T08:00:00Z" };
    expect(uniqueEventsForListing([first, duplicate, otherDay]).map(event => event.id))
      .toEqual(["first", "other-day"]);
  });

  it("preserves copies with confirmations or contribution items", () => {
    const withAttendees = { ...first, id: "attendees", event_attendees: [{ count: 1 }] };
    const withItems = { ...first, id: "items", event_items: [{ count: 1 }] };
    expect(uniqueEventsForListing([first, withAttendees, withItems]).map(event => event.id))
      .toEqual(["attendees", "items"]);
  });
});
