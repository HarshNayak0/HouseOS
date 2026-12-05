"use client";

import { useEffect, useRef } from "react";
import { PERSON_COLORS, textOn } from "@/lib/colors";
import { useHousehold } from "@/lib/household";
import { answerWho, useWhoAsking } from "@/lib/whoDidIt";

/** The one-tap "Who did it?" sheet on the fridge tablet (mounted once, in Providers). */
export function WhoPicker() {
  const asking = useWhoAsking();
  const { data } = useHousehold();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!asking) return;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && answerWho(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking]);
  if (!asking || !data?.isFridge) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 p-4 pb-[max(16px,env(safe-area-inset-bottom))] min-[721px]:items-center"
      onClick={(e) => e.target === e.currentTarget && answerWho(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="who-title"
        className="w-full max-w-sm rounded-xl border border-brass bg-paper p-4 shadow-[0_8px_30px_rgba(59,36,24,0.25)]"
      >
        <h2 id="who-title" className="m-0 text-center font-serif text-xl font-semibold">
          Who did it?
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {data.members.map((m, i) => {
            const hex = PERSON_COLORS[m.color]?.hex ?? PERSON_COLORS.teak.hex;
            return (
              <button
                key={m.id}
                ref={i === 0 ? first : undefined}
                type="button"
                onClick={() => answerWho(m.id)}
                style={{ background: hex, color: textOn(hex) }}
                className="min-h-16 rounded-xl px-3 text-lg font-bold shadow-sm active:scale-[0.97]"
              >
                {m.display_name}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => answerWho(null)}
          className="mt-2.5 min-h-11 w-full rounded-lg text-sm font-bold text-ink-2"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
