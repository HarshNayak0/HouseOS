"use client";

/** The household's chore gauges (live), and logging / undoing a chore. */
import { useQueryClient } from "@tanstack/react-query";
import {
  CHORES,
  gaugeFor,
  nextInterval,
  type ChoreGaugeRow,
  type ChoreKey,
  type Gauge,
} from "./chores";
import { celebrate } from "./feel";
import { householdKey, type HouseholdState } from "./household";
import { askWho } from "./whoDidIt";
import { rowsKey, useRows } from "./lists/rows";
import { toast } from "./lists/toast";
import { useNow } from "./lists/useNow";
import { supabaseBrowser } from "./supabase/browser";

export function useChoreGauges(): { gauges: Gauge[]; rows: ChoreGaugeRow[]; ready: boolean } {
  const { data, isFetched } = useRows<ChoreGaugeRow>("chore_gauges");
  const now = useNow(60_000);
  const rows = (data ?? []) as ChoreGaugeRow[];
  return { gauges: rows.map((r) => gaugeFor(r, now)), rows, ready: isFetched };
}

export function useLogChore() {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all(
      (["chore_gauges", "chore_gauge_logs"] as const).map((t) =>
        qc.invalidateQueries({ queryKey: rowsKey(t) }),
      ),
    );
  return async (key: ChoreKey) => {
    const sb = supabaseBrowser();
    if (!sb) return;
    // on the fridge tablet: whose chore was it? (one tap, remembered for a minute)
    const isFridge = qc.getQueryData<HouseholdState>(householdKey)?.isFridge;
    const by = isFridge ? await askWho() : null;
    if (isFridge && !by) return;
    // show it as done straight away, with the rhythm the database will learn (so the number doesn't jump)
    const prev = qc.getQueryData<ChoreGaugeRow[]>(rowsKey("chore_gauges"));
    const logs =
      qc.getQueryData<{ key: string; deleted_at: string | null }[]>(rowsKey("chore_gauge_logs")) ??
      [];
    const hasPriorLog = logs.some((l) => l.key === key && !l.deleted_at);
    const now = Date.now();
    qc.setQueryData<ChoreGaugeRow[]>(rowsKey("chore_gauges"), (old = []) =>
      old.map((r) =>
        r.key === key
          ? {
              ...r,
              interval_days: nextInterval(r, now, hasPriorLog),
              last_done_at: new Date(now).toISOString(),
            }
          : r,
      ),
    );
    celebrate("chore");
    const { data: logId, error } = await sb.rpc(
      "log_chore",
      by ? { p_key: key, p_by: by } : { p_key: key },
    );
    if (error) {
      qc.setQueryData(rowsKey("chore_gauges"), prev);
      return toast(`Couldn't save: ${error.message}`, { tone: "error" });
    }
    await refresh();
    toast(`${CHORES[key].done} ✓`, {
      action: {
        label: "Undo",
        run: async () => {
          await sb.rpc("undo_chore_log", { p_log: logId });
          await refresh();
        },
      },
    });
  };
}
