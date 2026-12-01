"use client";

import { useState } from "react";
import { live, trashed, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { torontoDayKey } from "@/lib/time";
import { parseAmount } from "@/lib/trips";
import { IconButton, Sec, Trash, TrashIcon, addBtn, inputCls, smallSelect, usePeople } from "../ui";
import { type Booking, type Expense, KIND_ICON, type Trip, money } from "./shared";

export function Budget({ trip }: { trip: Trip }) {
  const { me, members, byId } = usePeople();
  const tm = useRowMutation<Trip>("trips");
  const { data: rows } = useRows<Expense>("trip_expenses");
  const { data: bookings } = useRows<Booking>("trip_bookings");
  const m = useRowMutation<Expense>("trip_expenses");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [planned, setPlanned] = useState(trip.budget_planned?.toString() ?? "");
  const expenses = live(rows).filter((x) => x.trip_id === trip.id);
  const booked = live(bookings).filter((b) => b.trip_id === trip.id && b.cost != null);
  const bookedSum = booked.reduce((s, b) => s + Number(b.cost), 0);
  const spentSum = expenses.reduce((s, x) => s + Number(x.amount), 0);
  const total = bookedSum + spentSum;
  const plan = trip.budget_planned != null ? Number(trip.budget_planned) : null;
  const over = plan != null && total > plan;
  const cur = trip.currency;
  return (
    <Sec title="Budget">
      <div className="mb-2 rounded-lg border border-line bg-card p-2.5 text-sm">
        <div className="flex justify-between">
          <span>Bookings</span>
          <b>{money(bookedSum, cur)}</b>
        </div>
        <div className="flex justify-between">
          <span>Spent there</span>
          <b>{money(spentSum, cur)}</b>
        </div>
        <div className="mt-1 flex justify-between border-t border-line pt-1">
          <span>Total {plan != null && <>of {money(plan, cur)} planned</>}</span>
          <b className={over ? "text-urgent" : ""}>{money(total, cur)}</b>
        </div>
        {plan != null && plan > 0 && (
          <div
            className="mt-1 h-2 overflow-hidden rounded-full bg-track"
            role="img"
            aria-label={`${Math.round((100 * total) / plan)}% of budget used`}
          >
            <div
              className={`h-full ${over ? "bg-urgent" : "bg-brass"}`}
              style={{ width: `${Math.min(100, (100 * total) / plan)}%` }}
            />
          </div>
        )}
        <form
          className="mt-2 flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            tm.update(trip.id, { budget_planned: parseAmount(planned) });
            toast("Budget updated");
          }}
        >
          <input
            className={inputCls}
            inputMode="decimal"
            aria-label={`Planned budget in ${cur}`}
            placeholder={`Planned budget (${cur})`}
            value={planned}
            onChange={(e) => setPlanned(e.target.value)}
          />
          <button type="submit" className={addBtn}>
            Set
          </button>
        </form>
      </div>
      <form
        className="mb-2 grid grid-cols-[1fr_auto_auto] gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const a = parseAmount(amount);
          if (!title.trim() || a === null) return;
          m.insert({
            household_id: trip.household_id,
            trip_id: trip.id,
            title: title.trim().slice(0, 120),
            amount: a,
            paid_by: paidBy || me?.id || null,
            spent_on: torontoDayKey(new Date()),
          });
          setTitle("");
          setAmount("");
        }}
      >
        <input
          className={`${inputCls} col-span-3`}
          placeholder="Add an expense, e.g. Groceries for the cottage"
          aria-label="Expense"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          className={`${inputCls} w-full`}
          inputMode="decimal"
          placeholder="Amount"
          aria-label="Amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <select
          aria-label="Paid by"
          className={smallSelect}
          value={paidBy || me?.id || ""}
          onChange={(e) => setPaidBy(e.target.value)}
        >
          {members.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === me?.id ? "I paid" : `${p.display_name} paid`}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className={addBtn}
          disabled={!title.trim() || parseAmount(amount) === null}
        >
          Add
        </button>
      </form>
      {[
        ...booked.map((b) => ({
          key: `b:${b.id}`,
          title: `${KIND_ICON[b.kind]} ${b.title}`,
          amount: Number(b.cost),
          who: null as string | null,
          del: null as null | (() => void),
        })),
        ...expenses.map((x) => ({
          key: x.id,
          title: x.title,
          amount: Number(x.amount),
          who: x.paid_by,
          del: () => m.remove(x.id, `Removed “${x.title}”`),
        })),
      ].map((r) => (
        <div
          key={r.key}
          className="flex items-center gap-2 border-b border-dashed border-line py-1 text-sm"
        >
          <span className="flex-1">
            {r.title}
            {r.who && (
              <span className="ml-1 text-[11px] text-ink-2">· {byId(r.who)?.display_name}</span>
            )}
          </span>
          <b>{money(r.amount, cur)}</b>
          {r.del ? (
            <IconButton label={`Delete ${r.title}`} onClick={r.del}>
              <TrashIcon />
            </IconButton>
          ) : (
            <span className="w-11" />
          )}
        </div>
      ))}
      <Trash
        rows={trashed(rows).filter((x) => x.trip_id === trip.id)}
        label={(r) => r.title}
        onRestore={m.restore}
      />
    </Sec>
  );
}
