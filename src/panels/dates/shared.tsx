"use client";

import { type BaseRow } from "@/lib/lists/rows";

export interface DateIdea extends BaseRow {
  title: string;
  notes: string | null;
  link: string | null;
  location: string | null;
  tags: string[];
  cost: number;
  duration: "quick" | "evening" | "half-day" | "full-day" | "weekend";
  status: "wishlist" | "planned" | "done";
  planned_for: string | null;
  calendar_source_id: string | null;
  calendar_event_id: string | null;
}
export interface Memory extends BaseRow {
  date_idea_id: string | null;
  title: string;
  happened_on: string;
  photo_path: string | null;
  memory_note: string | null;
}
export interface DateRating {
  household_id: string;
  memory_id: string;
  member_id: string;
  rating: number;
  deleted_at: string | null;
  id?: string;
}

export const COST = ["Free", "$", "$$", "$$$", "$$$$"];
export const DURATION: Record<DateIdea["duration"], string> = {
  quick: "An hour or so",
  evening: "An evening",
  "half-day": "Half a day",
  "full-day": "A full day",
  weekend: "A weekend",
};
export type Tab = "wishlist" | "planned" | "memories";
/** How long each kind of date takes, for the calendar event and for finding a free slot. */
export const HOURS: Record<DateIdea["duration"], number> = {
  quick: 1,
  evening: 3,
  "half-day": 4,
  "full-day": 8,
  weekend: 24,
};
