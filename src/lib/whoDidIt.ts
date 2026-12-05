"use client";

/**
 * "Who did it?" on the fridge tablet: chores and tasks done there ask Harsh or Prerna with one tap,
 * and the answer is remembered for a minute (so ticking off three things asks once).
 * On a phone it's always the person holding it, so nothing is asked.
 */
import { useSyncExternalStore } from "react";

const REMEMBER_MS = 60_000;

interface Ask {
  resolve: (memberId: string | null) => void;
}

let pending: Ask | null = null;
let remembered: { id: string; at: number } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Ask who did it (null = cancelled). Resolves at once when someone answered in the last minute. */
export function askWho(): Promise<string | null> {
  if (remembered && Date.now() - remembered.at < REMEMBER_MS) {
    remembered.at = Date.now();
    return Promise.resolve(remembered.id);
  }
  pending?.resolve(null); // a newer question replaces an unanswered one
  return new Promise((resolve) => {
    pending = { resolve };
    emit();
  });
}

/** The picker's answer (or null to cancel). */
export function answerWho(memberId: string | null) {
  if (memberId) remembered = { id: memberId, at: Date.now() };
  pending?.resolve(memberId);
  pending = null;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Is the picker waiting for an answer? */
export const useWhoAsking = () =>
  useSyncExternalStore(
    subscribe,
    () => pending !== null,
    () => false,
  );
