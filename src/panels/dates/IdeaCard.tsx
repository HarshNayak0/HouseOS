"use client";

import { dueLabel } from "@/lib/lists/dates";
import { smallBtn, smallDangerBtn, usePeople } from "../ui";
import { COST, DURATION, type DateIdea } from "./shared";

export function IdeaCardView({
  d,
}: {
  d: Pick<DateIdea, "title" | "cost" | "duration" | "tags" | "location"> & { link?: string | null };
}) {
  return (
    <>
      <b className="text-sm">{d.title}</b>
      <div className="mt-0.5">
        {[COST[d.cost], DURATION[d.duration], ...d.tags].map((t) => (
          <span
            key={t}
            className="mr-1 inline-block rounded-full bg-sunken px-2 py-px text-[10.5px] font-bold text-teak"
          >
            {t}
          </span>
        ))}
      </div>
      {d.location && <p className="m-0 mt-0.5 text-xs text-ink-2">📍 {d.location}</p>}
    </>
  );
}

export function IdeaCard({
  d,
  highlight,
  onPlan,
  onDone,
  onUnplan,
  onDelete,
}: {
  d: DateIdea;
  highlight?: boolean;
  onPlan: () => void;
  onDone: () => void;
  onUnplan?: () => void;
  onDelete: () => void;
}) {
  const { byUser } = usePeople();
  return (
    <div
      className={`mb-2 rounded-lg border bg-card p-2.5 transition-[transform,box-shadow] duration-200 ${highlight ? "scale-[1.02] border-brass shadow-[0_0_0_2px_#B8893B]" : "border-line"}`}
    >
      <IdeaCardView d={d} />
      {d.planned_for && (
        <p className="m-0 mt-1 text-xs font-bold text-red-oxide">
          🗓 {dueLabel(d.planned_for, true)}
        </p>
      )}
      {d.link && (
        <a href={d.link} target="_blank" rel="noopener noreferrer" className="text-xs underline">
          Link
        </a>
      )}
      {byUser(d.created_by) && (
        <p className="m-0 text-[10.5px] text-ink-2">
          added by {byUser(d.created_by)!.display_name}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className={smallBtn} onClick={onPlan}>
          {d.status === "planned" ? "Reschedule" : "Schedule"}
        </button>
        <button type="button" className={smallBtn} onClick={onDone}>
          We did it ✓
        </button>
        {onUnplan && (
          <button type="button" className={smallBtn} onClick={onUnplan}>
            Back to wishlist
          </button>
        )}
        <button type="button" className={smallDangerBtn} onClick={onDelete}>
          Delete
        </button>
      </div>
    </div>
  );
}

/** Pick a date and time; adds an event to the Us calendar (or yours) when one is connected. */
/** Bring a form that just opened into view (gently), so it's never off-screen in a long list. */
