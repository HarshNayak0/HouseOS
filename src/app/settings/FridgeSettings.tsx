"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui/Card";
import { householdKey, useHousehold } from "@/lib/household";
import { toast } from "@/lib/lists/toast";
import { useNow } from "@/lib/lists/useNow";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { formatToronto, torontoDayKey } from "@/lib/time";
import { dangerBtn } from "@/panels/ui";
import { Section } from "./AccountSettings";

const CODE_MS = 10 * 60_000;

/** Phones only: link, check on and remove the fridge tablet. */
export function FridgeSettings() {
  const { data } = useHousehold();
  const qc = useQueryClient();
  const [code, setCode] = useState<{ value: string; until: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const fridge = data?.fridge ?? null;

  // the tablet just linked (the members list updates live): put the code away
  const fridgeId = fridge?.id;
  useEffect(() => {
    if (fridgeId && code) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to the live members list
      setCode(null);
      toast("The fridge tablet is linked 🧊");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a (new) tablet appears
  }, [fridgeId]);

  const getCode = async () => {
    setBusy(true);
    const { data: value, error } = (await supabaseBrowser()?.rpc("create_fridge_code")) ?? {};
    setBusy(false);
    if (error || typeof value !== "string")
      return toast(`Couldn't make a code: ${error?.message ?? "try again"}`, { tone: "error" });
    setCode({ value, until: Date.now() + CODE_MS });
  };
  const remove = async () => {
    setBusy(true);
    const { error } = (await supabaseBrowser()?.rpc("remove_fridge")) ?? {};
    setBusy(false);
    setConfirm(false);
    if (error) return toast(`Couldn't remove it: ${error.message}`, { tone: "error" });
    await qc.invalidateQueries({ queryKey: householdKey });
    toast("The fridge tablet is signed out");
  };

  if (!data?.me || data.isFridge) return null;
  return (
    <Section title="Fridge tablet">
      <p className="mt-0 mb-2 text-sm text-ink-2">
        A tablet on the fridge that shows only the living room, kitchen, office and wash area. The
        bedroom, the closet, trips and gifts stay on your phones.
      </p>
      {fridge && (
        <p className="mt-0 mb-2 text-sm">
          <b>Linked</b>
          <LastActive day={fridge.last_seen_on ?? null} />
        </p>
      )}
      {code ? (
        <CodeCard code={code} onDone={() => setCode(null)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={getCode} disabled={busy}>
            {fridge ? "Link a new tablet" : "Get a code"}
          </button>
          {fridge && !confirm && (
            <button type="button" className={dangerBtn} onClick={() => setConfirm(true)}>
              Remove the tablet…
            </button>
          )}
        </div>
      )}
      {confirm && (
        <div
          role="alertdialog"
          aria-labelledby="fridge-remove"
          className="mt-2 rounded-lg border border-alert-line bg-alert p-3"
        >
          <p id="fridge-remove" className="m-0 text-sm">
            Sign the fridge tablet out? It will need a new code to come back. Nothing it added is
            deleted.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={dangerBtn} onClick={remove} disabled={busy}>
              Sign it out
            </button>
            <button type="button" className={btnSecondary} onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}

function LastActive({ day }: { day: string | null }) {
  const now = useNow();
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const today = torontoDayKey(now);
  const yesterday = torontoDayKey(now - 86_400_000);
  const when =
    day === today
      ? "today"
      : day === yesterday
        ? "yesterday"
        : `on ${formatToronto(new Date(`${day}T12:00:00Z`), { month: "short", day: "numeric" })}`;
  return <span className="text-ink-2"> · last used {when}</span>;
}

function CodeCard({
  code,
  onDone,
}: {
  code: { value: string; until: number };
  onDone: () => void;
}) {
  const now = useNow(1000);
  const left = Math.max(0, code.until - now);
  useEffect(() => {
    if (!left) onDone();
  }, [left, onDone]);
  const mins = Math.floor(left / 60_000);
  const secs = Math.floor((left % 60_000) / 1000);
  const host = typeof window === "undefined" ? "" : window.location.host;
  return (
    <div className="rounded-lg border border-brass bg-card-warm p-3 text-sm">
      <p className="m-0">
        On the tablet, open <b>{host}/fridge</b> and type:
      </p>
      <p
        className="my-2 text-center font-mono text-[34px] font-bold tracking-[0.3em] text-ink"
        aria-label={`Code ${code.value.split("").join(" ")}`}
      >
        {code.value}
      </p>
      <p className="m-0 text-center text-xs text-ink-2" aria-live="off">
        Works once, for {mins}:{String(secs).padStart(2, "0")} more
      </p>
      <button type="button" className={`${btnSecondary} mt-2`} onClick={onDone}>
        Done
      </button>
    </div>
  );
}
