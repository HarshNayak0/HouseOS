"use client";

import { useEffect, useState } from "react";
import { INSTANCE } from "@/lib/instance";
import { sunTimes } from "@/lib/sun";
import { LOOK_CHANGED } from "@/lib/look";
import { formatToronto, torontoDayKey } from "@/lib/time";
import {
  prefersReducedMotion,
  readEveningPref,
  readMotionPref,
  writeEveningPref,
  readViewPref,
  writeMotionPref,
  writeViewPref,
  type EveningPref,
  type MotionPref,
  type ViewPref,
} from "@/lib/view-pref";

export function ViewSetting() {
  const [pref, setPref] = useState<ViewPref | "auto">("auto");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads per-device storage after mount
    setPref(readViewPref() ?? "auto");
  }, []);
  const choose = (v: ViewPref | "auto") => {
    setPref(v);
    writeViewPref(v === "auto" ? null : v);
  };
  const opts: { v: ViewPref | "auto"; label: string; hint: string }[] = [
    {
      v: "auto",
      label: "Automatic",
      hint: "3D, unless this device prefers reduced motion or can't run it",
    },
    { v: "3d", label: "3D house", hint: "Always show the 3D house" },
    { v: "2d", label: "2D floor plan", hint: "A flat map of the same rooms; lighter and faster" },
  ];
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 font-bold">House view on this device</legend>
      {opts.map((o) => (
        <label key={o.v} className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
          <input
            type="radio"
            name="view"
            checked={pref === o.v}
            onChange={() => choose(o.v)}
            className="mt-1 h-[18px] w-[18px] accent-red-oxide"
          />
          <span>
            <span className="block text-sm font-bold">{o.label}</span>
            <span className="block text-xs text-ink-2">{o.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function MotionSetting() {
  const [pref, setPref] = useState<MotionPref>("system");
  const [systemReduce, setSystemReduce] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads per-device storage after mount
    setPref(readMotionPref());
    setSystemReduce(prefersReducedMotion());
  }, []);
  const choose = (v: MotionPref) => {
    setPref(v);
    writeMotionPref(v);
  };
  const opts: { v: MotionPref; label: string; hint: string }[] = [
    {
      v: "system",
      label: "Follow this device's setting",
      hint: `Reduce motion is ${systemReduce ? "on" : "off"} here, so the camera ${systemReduce ? "jumps instead of flying" : "flies between rooms"}`,
    },
    {
      v: "always",
      label: "Always fly the camera",
      hint: "Smooth camera flights and the slow drift outside, even with reduce motion on",
    },
  ];
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 font-bold">Camera animations</legend>
      {opts.map((o) => (
        <label key={o.v} className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
          <input
            type="radio"
            name="motion"
            checked={pref === o.v}
            onChange={() => choose(o.v)}
            className="mt-1 h-[18px] w-[18px] accent-red-oxide"
          />
          <span>
            <span className="block text-sm font-bold">{o.label}</span>
            <span className="block text-xs text-ink-2">{o.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function EveningSetting() {
  const [pref, setPref] = useState<EveningPref>("auto");
  const [today, setToday] = useState<{ sunset: string; sunrise: string } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads per-device storage after mount
    setPref(readEveningPref());
    const s = sunTimes(torontoDayKey(new Date()));
    const t = (d: Date) => formatToronto(d, { hour: "numeric", minute: "2-digit" });
    setToday({ sunset: t(s.sunset), sunrise: t(s.sunrise) });
  }, []);
  const choose = (v: EveningPref) => {
    setPref(v);
    writeEveningPref(v);
    window.dispatchEvent(new Event(LOOK_CHANGED));
  };
  const opts: { v: EveningPref; label: string; hint: string }[] = [
    {
      v: "auto",
      label: `Follows the sun in ${INSTANCE.city}`,
      hint: today
        ? `Bright in the morning, warm amber at dusk (sunset today ${today.sunset}), dark teak at night; lamps light at dusk and go out after sunrise (${today.sunrise})`
        : "Bright in the morning, warm amber at dusk, dark teak at night",
    },
    {
      v: "day",
      label: "Always day",
      hint: "Daylight look and sky all day; the Evening button still switches it for a while",
    },
    { v: "evening", label: "Always night", hint: "Dark panels, dusk sky and lit lamps all day" },
  ];
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-2 font-bold">Look</legend>
      {opts.map((o) => (
        <label key={o.v} className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
          <input
            type="radio"
            name="evening"
            checked={pref === o.v}
            onChange={() => choose(o.v)}
            className="mt-1 h-[18px] w-[18px] accent-red-oxide"
          />
          <span>
            <span className="block text-sm font-bold">{o.label}</span>
            <span className="block text-xs text-ink-2">{o.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
