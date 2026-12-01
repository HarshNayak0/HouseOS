"use client";

import { useEffect, useRef, useState } from "react";
import { callCalendar } from "@/lib/calendar";
import { live, trashed, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { EmptyState, Sec, Tabs, Trash, addBtn, linkBtn, smallSelect } from "../ui";
import { AddIdea } from "./AddIdea";
import { IdeaCard, IdeaCardView } from "./IdeaCard";
import { Memories, MemoryForm } from "./Memories";
import { ScheduleSheet } from "./Schedule";
import { COST, DURATION, type DateIdea, type Tab } from "./shared";

export function DateIdeas() {
  const { data: rows, isLoading } = useRows<DateIdea>("date_ideas");
  const m = useRowMutation<DateIdea>("date_ideas");
  const [tab, setTab] = useState<Tab>("wishlist");
  const [maxCost, setMaxCost] = useState(4);
  const [duration, setDuration] = useState<string>("any");
  const [picked, setPicked] = useState<string | null>(null);
  const [spinning, setSpinning] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<DateIdea | null>(null);
  // the form opens where you tapped: under the uruli's pick, or under the idea in the list
  const [fromUruli, setFromUruli] = useState(false);
  const [memoryFor, setMemoryFor] = useState<DateIdea | null>(null);
  const ideas = live(rows);
  const matches = (d: DateIdea) =>
    d.cost <= maxCost && (duration === "any" || d.duration === duration);
  const wishlist = ideas.filter((d) => d.status === "wishlist" && matches(d));
  const planned = ideas
    .filter((d) => d.status === "planned")
    .sort((a, b) => ((a.planned_for ?? "") < (b.planned_for ?? "") ? -1 : 1));
  const spin = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => void (spin.current && clearInterval(spin.current)), []);

  const surprise = () => {
    if (!wishlist.length) return toast("No wishlist ideas match those filters");
    setPicked(null);
    setTab("wishlist");
    if (spin.current) clearInterval(spin.current);
    const final = wishlist[Math.floor(Math.random() * wishlist.length)];
    const until = Date.now() + 1200; // ends on time even if the phone is busy rendering
    spin.current = setInterval(() => {
      if (Date.now() >= until) {
        clearInterval(spin.current!);
        setSpinning(null);
        setPicked(final.id);
        return;
      }
      setSpinning(wishlist[Math.floor(Math.random() * wishlist.length)].id);
    }, 110);
  };

  return (
    <>
      <Sec
        title="Our dates"
        right={
          <button
            type="button"
            onClick={surprise}
            className="min-h-9 rounded-full border border-brass bg-card px-3 text-xs font-bold tracking-normal text-teak normal-case"
          >
            🌼 Surprise me
          </button>
        }
      >
        <Tabs
          label="Date ideas"
          value={tab}
          onChange={setTab}
          tabs={[
            ["wishlist", `Wishlist (${ideas.filter((d) => d.status === "wishlist").length})`],
            ["planned", `Planned (${planned.length})`],
            ["memories", "Memories"],
          ]}
        />

        {picked &&
          tab === "wishlist" &&
          (() => {
            const d = ideas.find((x) => x.id === picked);
            if (!d) return null;
            return (
              <div
                className="mb-3 rotate-[-1deg] rounded-md border border-callout-line bg-callout p-3 shadow-md"
                role="status"
              >
                <p className="m-0 text-[11px] font-bold tracking-wider text-callout-ink uppercase">
                  From the uruli 🌼
                </p>
                <p className="m-0 mt-1 font-serif text-lg font-semibold">{d.title}</p>
                <p className="m-0 text-xs text-ink-2">
                  {[COST[d.cost], DURATION[d.duration], d.location].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className={addBtn}
                    onClick={() => (setFromUruli(true), setMemoryFor(null), setSchedule(d))}
                  >
                    Plan it
                  </button>
                  <button type="button" className={linkBtn} onClick={surprise}>
                    Draw again
                  </button>
                </div>
                {fromUruli && schedule?.id === d.id && (
                  <ScheduleSheet d={schedule} onClose={() => setSchedule(null)} />
                )}
              </div>
            );
          })()}

        {tab === "wishlist" && (
          <>
            <div className="mb-2 flex flex-wrap gap-1.5">
              <select
                aria-label="Budget"
                className={smallSelect}
                value={maxCost}
                onChange={(e) => setMaxCost(Number(e.target.value))}
              >
                <option value={4}>Any budget</option>
                {COST.slice(0, 4).map((c, i) => (
                  <option key={c} value={i}>
                    Up to {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Time needed"
                className={smallSelect}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              >
                <option value="any">Any length</option>
                {Object.entries(DURATION).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <AddIdea />
            {!isLoading && ideas.length === 0 && (
              <EmptyState
                title="Start a wishlist"
                hint="Jot down dates you'd like to go on. “Surprise me” draws one from the brass uruli when you can't decide."
                example={
                  <div className="rounded-lg border border-line bg-card p-2.5">
                    <IdeaCardView
                      d={{
                        title: "Sunset walk at the Bluffs",
                        cost: 0,
                        duration: "evening",
                        tags: ["Outdoors"],
                        location: "Scarborough Bluffs",
                      }}
                    />
                  </div>
                }
              />
            )}
            {wishlist.map((d) => (
              <div key={d.id}>
                <IdeaCard
                  d={d}
                  highlight={spinning === d.id || picked === d.id}
                  onPlan={() => (setFromUruli(false), setMemoryFor(null), setSchedule(d))}
                  onDone={() => (setSchedule(null), setMemoryFor(d))}
                  onDelete={() => m.remove(d.id, `Removed “${d.title}”`)}
                />
                {sheetsFor(d)}
              </div>
            ))}
            <Trash rows={trashed(rows)} label={(r) => r.title} onRestore={m.restore} />
          </>
        )}
        {tab === "planned" &&
          (planned.length ? (
            planned.map((d) => (
              <div key={d.id}>
                <IdeaCard
                  d={d}
                  onPlan={() => (setFromUruli(false), setMemoryFor(null), setSchedule(d))}
                  onDone={() => (setSchedule(null), setMemoryFor(d))}
                  onUnplan={() => unplan(d)}
                  onDelete={() => m.remove(d.id, `Removed “${d.title}”`)}
                />
                {sheetsFor(d)}
              </div>
            ))
          ) : (
            <p className="text-sm text-ink-2">
              Nothing planned yet. Pick something from the wishlist, or let the uruli choose.
            </p>
          ))}
        {tab === "memories" && <Memories />}
      </Sec>
    </>
  );

  /** The schedule form or the "we did it" form, right under the idea they're for (not at the bottom of a long list). */
  function sheetsFor(d: DateIdea) {
    return (
      <>
        {!fromUruli && schedule?.id === d.id && (
          <ScheduleSheet d={schedule} onClose={() => setSchedule(null)} />
        )}
        {memoryFor?.id === d.id && (
          <MemoryForm
            d={memoryFor}
            onClose={() => setMemoryFor(null)}
            onSaved={() => (setMemoryFor(null), setTab("memories"))}
          />
        )}
      </>
    );
  }

  async function unplan(d: DateIdea) {
    if (d.calendar_event_id && d.calendar_source_id) {
      await callCalendar("event", {
        op: "delete",
        source_id: d.calendar_source_id,
        event_id: d.calendar_event_id,
      }).catch(() => {});
    }
    m.update(d.id, {
      status: "wishlist",
      planned_for: null,
      calendar_event_id: null,
      calendar_source_id: null,
    });
  }
}
