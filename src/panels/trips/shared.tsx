"use client";

import { type BaseRow } from "@/lib/lists/rows";
import {
  type Extra,
  type PackingProfile,
  type Transport,
  type Vibe,
  type VibeLearning,
} from "@/lib/packing";
import { formatDay } from "@/lib/time";

export interface Trip extends BaseRow {
  title: string;
  destination: string | null;
  starts_on: string;
  ends_on: string;
  cover_path: string | null;
  budget_planned: number | null;
  currency: string;
  notes: string | null;
  vibe: Vibe | null;
  transport: Transport | null;
  extras: Extra[];
  dest_lat: number | null;
  dest_lng: number | null;
  dest_place: string | null;
  feedback_by: string[];
}
export interface TripDay extends BaseRow {
  trip_id: string;
  day_date: string;
  at_time: string | null;
  title: string;
  notes: string | null;
}
export type BookingKind = "flight" | "train" | "bus" | "hotel" | "car" | "activity" | "other";
export interface Booking extends BaseRow {
  trip_id: string;
  kind: BookingKind;
  title: string;
  confirmation_no: string | null;
  starts_at: string | null;
  cost: number | null;
  attachment_path: string | null;
  attachment_name: string | null;
  notes: string | null;
}
export interface Expense extends BaseRow {
  trip_id: string;
  title: string;
  amount: number;
  paid_by: string | null;
  spent_on: string | null;
}
export interface PackingItem extends BaseRow {
  trip_id: string;
  owner_id: string | null;
  title: string;
  packed: boolean;
  qty: number;
  packed_count: number;
  rule_key: string | null;
  suggested_qty: number | null;
  edited: boolean;
  reason: string | null;
  category: string | null;
}
export interface TripIdea extends BaseRow {
  title: string;
  destination: string | null;
  vibe: Vibe | null;
  notes: string | null;
}
export interface ProfileRow extends PackingProfile {
  household_id: string;
  labels: { dressy?: string; casual?: string };
  vibes: Partial<Record<Vibe, VibeLearning>>;
  deleted_at: null;
  id?: string;
}

export const KIND_ICON: Record<BookingKind, string> = {
  flight: "✈️",
  train: "🚆",
  bus: "🚌",
  hotel: "🏨",
  car: "🚗",
  activity: "🎟️",
  other: "📎",
};
export const dayLabel = (
  day: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" },
) => formatDay(day, opts);
export const money = (n: number, cur: string) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: cur,
    maximumFractionDigits: n % 1 ? 2 : 0,
  }).format(n);
export const chip = (on: boolean) =>
  `min-h-10 rounded-full border px-3 text-sm font-bold ${on ? "border-teak bg-teak text-white" : "border-line-strong bg-card text-ink"}`;
