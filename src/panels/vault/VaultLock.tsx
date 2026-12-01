"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { live, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { torontoDayKey } from "@/lib/time";
import { daysBetween } from "@/lib/trips";
import {
  passkeysSupported,
  setPin,
  unlockWithPasskey,
  unlockWithPin,
  vaultStatus,
  type VaultItemRow,
  type VaultStatus,
} from "@/lib/vault";
import { SECTIONS, pinProblem } from "../../../supabase/functions/_shared/vault";
import { Sec, addBtn, inputCls, linkBtn } from "../ui";
import { STATUS_KEY, errMsg } from "./ClosetVault";

export function Renewals() {
  const { data } = useRows<VaultItemRow>("vault_items");
  const today = torontoDayKey(new Date());
  const soon = live(data)
    .filter((i) => i.renewal_date && i.renewal_date >= today)
    .sort((a, b) => (a.renewal_date! < b.renewal_date! ? -1 : 1))
    .slice(0, 4);
  if (!soon.length) return null;
  return (
    <Sec title="Renewals">
      {soon.map((i) => {
        const d = daysBetween(today, i.renewal_date!);
        return (
          <div
            key={i.id}
            className={`mb-1.5 flex items-center gap-2 rounded-lg border px-2.5 py-2 text-sm ${d <= 30 ? "border-callout-line bg-callout" : "border-line bg-card"}`}
          >
            <span aria-hidden="true">{d <= 30 ? "🔔" : SECTIONS[i.section].icon}</span>
            <span className="flex-1 font-bold">{i.label}</span>
            <span className="text-xs text-ink-2">
              {d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`}
            </span>
          </div>
        );
      })}
    </Sec>
  );
}

// ---------- locked ----------
export function VaultLock() {
  const {
    data: status,
    error,
    isLoading,
    refetch,
  } = useQuery({ queryKey: STATUS_KEY, queryFn: vaultStatus, staleTime: 0, retry: false });
  const [resetting, setResetting] = useState(false);
  if (isLoading) return <p className="text-sm text-ink-2">Checking the lock…</p>;
  if (error || !status)
    return (
      <Sec title="Home vault">
        <p className="text-sm text-urgent">{errMsg(error)}</p>
        <button type="button" className={`mt-2 ${linkBtn}`} onClick={() => refetch()}>
          Try again
        </button>
      </Sec>
    );
  if (!status.pin_set || resetting) {
    return (
      <Sec title={status.pin_set ? "Reset your PIN" : "Set up the vault"}>
        <Explainer />
        {status.signed_in_recently ? (
          <NewPin onDone={() => setResetting(false)} />
        ) : (
          <SignInAgain
            why={
              status.pin_set
                ? "To reset your PIN, first confirm it's you by signing in with Google again."
                : "First, confirm it's you by signing in with Google again. Then you'll pick a 6-digit PIN."
            }
          />
        )}
        {resetting && (
          <button type="button" className={linkBtn} onClick={() => setResetting(false)}>
            Cancel
          </button>
        )}
      </Sec>
    );
  }
  return <Unlock status={status} onForgot={() => setResetting(true)} />;
}

function Explainer() {
  return (
    <p className="mt-0 text-sm text-ink-2">
      The closet keeps Wi-Fi passwords, contacts, the lease, insurance, appliance manuals and shared
      accounts. Everything inside is encrypted, and opening it needs your fingerprint or face (a
      passkey) or your own 6-digit PIN. It locks itself after 5 minutes.
    </p>
  );
}

function SignInAgain({ why }: { why: string }) {
  return (
    <form method="post" action="/auth/signout?next=/closet" className="mt-2">
      <p className="m-0 mb-2 text-sm">{why}</p>
      <button type="submit" className={addBtn}>
        Sign in again
      </button>
    </form>
  );
}

function PinField({
  value,
  onChange,
  label,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold tracking-wider text-ink-2 uppercase">{label}</span>
      <input
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        data-1p-ignore
        data-lpignore="true"
        maxLength={6}
        autoFocus={autoFocus}
        aria-label={label}
        className={`${inputCls} block w-full text-center font-mono text-2xl tracking-[0.6em]`}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
    </label>
  );
}

export function NewPin({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);
  const problem = a.length === 6 ? pinProblem(a) : null;
  const mismatch = b.length === 6 && a !== b;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a.length !== 6 || problem || a !== b) return;
    setBusy(true);
    try {
      await setPin(a);
      toast("PIN saved. The vault is open");
      qc.invalidateQueries({ queryKey: STATUS_KEY });
      onDone();
    } catch (err) {
      toast(errMsg(err), { tone: "error" });
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <PinField label="Choose a 6-digit PIN" value={a} onChange={setA} autoFocus />
      {problem && <p className="m-0 text-xs text-urgent">{problem}</p>}
      <PinField label="Type it again" value={b} onChange={setB} />
      {mismatch && <p className="m-0 text-xs text-urgent">The two PINs don&apos;t match</p>}
      <p className="m-0 text-xs text-ink-2">This PIN is yours alone: each of you sets your own.</p>
      <button
        type="submit"
        className={addBtn}
        disabled={busy || a.length !== 6 || !!problem || a !== b}
      >
        {busy ? "Saving…" : "Save PIN and open"}
      </button>
    </form>
  );
}

function Unlock({ status, onForgot }: { status: VaultStatus; onForgot: () => void }) {
  const qc = useQueryClient();
  const [pin, setPinValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canPasskey, setCanPasskey] = useState(false);
  useEffect(() => {
    passkeysSupported().then(setCanPasskey);
  }, []);
  const hasPasskey = status.passkeys.length > 0 && canPasskey;
  const tryPin = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      await unlockWithPin(value);
    } catch (e) {
      setError(errMsg(e));
      setPinValue("");
      qc.invalidateQueries({ queryKey: STATUS_KEY });
    }
    setBusy(false);
  };
  const passkey = async () => {
    setBusy(true);
    setError(null);
    try {
      await unlockWithPasskey();
    } catch (e) {
      const name = (e as { name?: string }).name;
      setError(
        name === "NotAllowedError" || name === "AbortError"
          ? "Cancelled. Try again or use your PIN"
          : errMsg(e),
      );
    }
    setBusy(false);
  };
  return (
    <Sec title="Home vault">
      <div className="rounded-lg border border-line bg-card p-4 text-center">
        <p className="m-0 text-3xl" aria-hidden="true">
          🔒
        </p>
        <p className="m-0 font-serif text-lg font-semibold">The closet is locked</p>
        {hasPasskey && (
          <button
            type="button"
            className={`${addBtn} mt-3 w-full`}
            onClick={passkey}
            disabled={busy}
          >
            Unlock with fingerprint or face
          </button>
        )}
        <form
          className="mt-3 text-left"
          onSubmit={(e) => {
            e.preventDefault();
            if (pin.length === 6) tryPin(pin);
          }}
        >
          <PinField
            label={hasPasskey ? "Or your PIN" : "Your PIN"}
            value={pin}
            autoFocus={!hasPasskey}
            onChange={(v) => {
              setPinValue(v);
              if (v.length === 6 && !busy) tryPin(v);
            }}
          />
        </form>
        {status.locked_until && !error && (
          <p className="m-0 mt-2 text-xs text-urgent">
            Too many wrong PINs. The PIN is paused for now
            {hasPasskey ? "; your passkey still works" : ""}.
          </p>
        )}
        {error && (
          <p role="alert" className="m-0 mt-2 text-sm text-urgent">
            {error}
          </p>
        )}
        <button type="button" className={`mt-3 ${linkBtn}`} onClick={onForgot}>
          Forgot your PIN?
        </button>
      </div>
    </Sec>
  );
}

// ---------- unlocked ----------
export function useCountdown(until: number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!until) return "";
  const s = Math.max(0, Math.round((until - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
