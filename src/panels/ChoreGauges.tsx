"use client";

import { CHORES, gaugeColor, rhythmText, type Gauge } from "@/lib/chores";
import { useChoreGauges, useLogChore } from "@/lib/useChores";
import { formatToronto } from "@/lib/time";
import { EmptyState, Sec, usePeople } from "./ui";

/** The round gauge: a brass-ringed dial that empties as the chore comes due. */
export function GaugeRing({ g, size = 50 }: { g: Gauge; size?: number }) {
  const R = 18,
    C = 2 * Math.PI * R;
  return (
    <span
      className="relative flex flex-none items-center justify-center rounded-full border-[1.5px] border-brass bg-paper/92 shadow-[0_2px_8px_rgba(59,36,24,0.25)]"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="absolute inset-[3px]">
        <circle
          cx="20"
          cy="20"
          r={R}
          fill="none"
          stroke="rgba(184,137,59,0.22)"
          strokeWidth="3.2"
        />
        <circle
          cx="20"
          cy="20"
          r={R}
          fill="none"
          stroke={gaugeColor(g.left)}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={`${C * g.left} ${C}`}
          transform="rotate(-90 20 20)"
          style={{ transition: "stroke-dasharray 700ms cubic-bezier(.2,.8,.2,1), stroke 400ms" }}
        />
      </svg>
      <b className="text-center text-[13px] leading-none text-ink">
        {g.due ? "!" : g.daysLeft}
        <small className="mt-px block text-[8.5px] font-bold text-ink-2">
          {g.due ? "today" : g.daysLeft === 1 ? "day" : "days"}
        </small>
      </b>
    </span>
  );
}

/** The ✓ log button that sits above a gauge (same medallion as the house markers). */
export function LogButton({ g, onLog }: { g: Gauge; onLog: () => void }) {
  return (
    <button
      type="button"
      onClick={onLog}
      aria-label={`Log ${CHORES[g.key].label.toLowerCase()} as done (${g.due ? "due today" : `${g.text} left`})`}
      title={`${CHORES[g.key].label}: done`}
      className="flex h-9 w-9 items-center justify-center rounded-full"
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-brass bg-paper/90 text-[13px] font-extrabold text-leaf shadow-[0_2px_8px_rgba(59,36,24,0.25),inset_0_0_0_2.5px_var(--color-paper),inset_0_0_0_3.5px_rgba(184,137,59,0.35)] transition-transform duration-150 hover:scale-105 active:scale-90">
        ✓
      </span>
    </button>
  );
}

/** The wash area as a list (the 2D floor plan, or no 3D): the same gauges and log buttons. */
export function ChoreGaugeList() {
  const { gauges, rows, ready } = useChoreGauges();
  const log = useLogChore();
  const { byId } = usePeople();
  const sorted = [...gauges].sort((a, b) => b.level - a.level);
  return (
    <Sec title="Chores">
      {ready && !gauges.length && (
        <EmptyState
          title="Setting up the chores"
          hint="The eight gauges appear once the latest update to the database has been run."
        />
      )}
      <p className="m-0 mb-2 text-xs text-ink-2">
        No schedules: each gauge runs down until the chore needs doing again, and learns how often
        you really do it.
      </p>
      {sorted.map((g) => {
        const row = rows.find((r) => r.key === g.key)!;
        const by = byId(row.last_done_by);
        return (
          <div
            key={g.key}
            className="flex min-h-14 items-center gap-3 border-b border-dashed border-line py-1.5 last:border-b-0"
          >
            <GaugeRing g={g} size={44} />
            <div className="min-w-0 grow text-sm">
              <b>
                {CHORES[g.key].icon} {CHORES[g.key].label}
              </b>
              <span className="block text-xs text-ink-2">
                {g.due ? "Due now" : `${g.text} left`} · {rhythmText(g.every)}
                {by
                  ? ` · last by ${by.display_name}, ${formatToronto(row.last_done_at, { month: "short", day: "numeric" })}`
                  : ""}
              </span>
            </div>
            <LogButton g={g} onLog={() => log(g.key)} />
          </div>
        );
      })}
    </Sec>
  );
}

/** The chore capsule in the house: a small ring, the chore's name and time left, and a ✓ to log it. */
export function GaugeCapsule({ g, onLog }: { g: Gauge; onLog: () => void }) {
  const R = 18,
    C = 2 * Math.PI * R;
  return (
    <span className="flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-brass bg-paper/95 py-0 pr-1 pl-1 whitespace-nowrap shadow-[0_2px_8px_rgba(59,36,24,0.25)]">
      <span
        className="relative flex h-7 w-7 flex-none items-center justify-center text-[10.5px] font-extrabold text-ink"
        aria-hidden="true"
      >
        <svg viewBox="0 0 40 40" className="absolute inset-0">
          <circle
            cx="20"
            cy="20"
            r={R}
            fill="none"
            stroke="rgba(184,137,59,0.22)"
            strokeWidth="3.6"
          />
          <circle
            cx="20"
            cy="20"
            r={R}
            fill="none"
            stroke={gaugeColor(g.left)}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeDasharray={`${C * g.left} ${C}`}
            transform="rotate(-90 20 20)"
            style={{ transition: "stroke-dasharray 700ms cubic-bezier(.2,.8,.2,1), stroke 400ms" }}
          />
        </svg>
        {g.due ? "!" : g.daysLeft}
      </span>
      <span className="text-[12.5px] leading-tight font-extrabold text-ink">
        {CHORES[g.key].short}
        <small className="block text-[9.5px] font-bold text-ink-2">
          {g.due ? "due today" : `${g.text} left`}
        </small>
      </span>
      <button
        type="button"
        onClick={onLog}
        aria-label={`Log ${CHORES[g.key].label.toLowerCase()} as done (${g.due ? "due today" : `${g.text} left`})`}
        className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-leaf text-[13px] font-extrabold text-white transition-transform duration-150 active:scale-90"
      >
        ✓
      </button>
    </span>
  );
}
