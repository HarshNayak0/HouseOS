"use client";

import { useVaultSession } from "@/lib/vault";
import { Renewals, VaultLock } from "./VaultLock";
import { VaultOpen } from "./VaultOpen";

export const STATUS_KEY = ["vault-status"] as const;
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

export function ClosetVault() {
  const session = useVaultSession();
  return (
    <>
      <Renewals />
      {session ? <VaultOpen /> : <VaultLock />}
    </>
  );
}

/** Upcoming lease and insurance renewals: visible without unlocking (labels and dates aren't secret). */
