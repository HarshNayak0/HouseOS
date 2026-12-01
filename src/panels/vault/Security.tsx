"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "@/lib/lists/toast";
import { HOME_TZ } from "@/lib/time";
import { addPasskey, callVault, deviceName, passkeysSupported, vaultStatus } from "@/lib/vault";
import { Sec, addBtn, linkBtn, dangerBtn } from "../ui";
import { STATUS_KEY, errMsg } from "./ClosetVault";
import { NewPin } from "./VaultLock";

export function Security() {
  const qc = useQueryClient();
  const { data: status, refetch } = useQuery({
    queryKey: STATUS_KEY,
    queryFn: vaultStatus,
    staleTime: 0,
  });
  const [canPasskey, setCanPasskey] = useState(false);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    passkeysSupported().then(setCanPasskey);
  }, []);
  const add = async () => {
    setBusy(true);
    try {
      await addPasskey(deviceName());
      toast("Passkey added. Next time, unlock with your fingerprint or face");
      refetch();
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (name === "InvalidStateError") toast("This device already has a passkey for the vault");
      else if (name !== "NotAllowedError" && name !== "AbortError")
        toast(errMsg(e), { tone: "error" });
    }
    setBusy(false);
  };
  return (
    <Sec title="Your unlock methods">
      <p className="mt-0 text-xs text-ink-2">These are yours only. Each of you sets up your own.</p>
      {status?.passkeys.map((p) => (
        <div key={p.id} className="flex items-center gap-2 py-1 text-sm">
          <span className="flex-1">
            🔑 {p.name}
            <span className="block text-[11px] text-ink-2">
              added{" "}
              {new Date(p.created_at).toLocaleDateString("en-CA", {
                timeZone: HOME_TZ,
                month: "short",
                day: "numeric",
              })}
              {p.last_used_at &&
                ` · last used ${new Date(p.last_used_at).toLocaleDateString("en-CA", { timeZone: HOME_TZ, month: "short", day: "numeric" })}`}
            </span>
          </span>
          <button
            type="button"
            className={dangerBtn}
            onClick={async () => {
              if (!window.confirm(`Remove the passkey “${p.name}”?`)) return;
              await callVault("passkey/delete", { id: p.id }).catch((e) =>
                toast(errMsg(e), { tone: "error" }),
              );
              qc.invalidateQueries({ queryKey: STATUS_KEY });
            }}
          >
            Remove
          </button>
        </div>
      ))}
      {canPasskey ? (
        <button type="button" className={`${addBtn} mt-1`} onClick={add} disabled={busy}>
          {status?.passkeys.length ? "Add this device too" : "Use fingerprint or face to unlock"}
        </button>
      ) : (
        <p className="m-0 text-xs text-ink-2">
          This browser can&apos;t use passkeys. On iPhone, use Safari or the app added to your Home
          Screen.
        </p>
      )}
      <div className="mt-2">
        {changing ? (
          <>
            <NewPin onDone={() => setChanging(false)} />
            <button type="button" className={`mt-2 ${linkBtn}`} onClick={() => setChanging(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className={linkBtn} onClick={() => setChanging(true)}>
            Change PIN
          </button>
        )}
      </div>
    </Sec>
  );
}
