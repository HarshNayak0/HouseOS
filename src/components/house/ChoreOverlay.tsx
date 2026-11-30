"use client";

import { useEffect } from "react";
import { CHORES } from "@/lib/chores";
import { useChoreGauges, useLogChore } from "@/lib/useChores";
import type { HouseController } from "@/scene/camera/controller";
import { GaugeRing, LogButton } from "@/panels/ChoreGauges";

/**
 * Keeps the 3D chores (the laundry pile, dishes, bin, dust…) in step with the gauges, and, in the wash
 * area's view, floats each gauge (with its ✓ above it) next to its object. Positions are written by the
 * controller every frame.
 */
export function ChoreOverlay({ ctrl, active, onBack }: { ctrl: HouseController; active: boolean; onBack: () => void }) {
  const { gauges } = useChoreGauges();
  const log = useLogChore();
  const key = gauges.map((g) => `${g.key}:${g.level.toFixed(3)}`).join(",");
  useEffect(() => {
    ctrl.setChoreLevels(Object.fromEntries(gauges.map((g) => [g.key, g.level])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the levels change
  }, [ctrl, key]);
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[3]" aria-hidden={!active}>
        {gauges.map((g) => (
          <div
            key={g.key}
            ref={(el) => ctrl.registerChoreGauge(g.key, el)}
            role="group"
            aria-label={CHORES[g.key].label}
            style={{ opacity: 0, visibility: "hidden" }}
            className="absolute top-0 left-0 flex origin-bottom flex-col items-center transition-opacity duration-300 max-[720px]:scale-[0.72]"
          >
            <LogButton g={g} onLog={() => log(g.key)} />
            <GaugeRing g={g} />
          </div>
        ))}
      </div>
      {active && (
        <button
          type="button"
          onClick={onBack}
          className="fixed bottom-[max(20px,calc(env(safe-area-inset-bottom)+14px))] left-1/2 z-20 min-h-11 -translate-x-1/2 rounded-full border border-brass bg-paper px-4 text-sm font-bold text-ink shadow-[0_4px_16px_rgba(59,36,24,0.25)]"
        >
          ← Back to the house
        </button>
      )}
    </>
  );
}
