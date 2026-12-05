"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand, PageShell, PaperCard, btnPrimary, input } from "@/components/ui/Card";
import { householdKey, useHousehold } from "@/lib/household";
import { fridgeCodeSchema } from "@/lib/schemas";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { authEnabled } from "@/lib/supabase/config";

/**
 * Links this device as the household's fridge tablet: an anonymous sign-in plus the one-time
 * code from Settings → Fridge tablet on either phone. The tablet then sees only the shared rooms.
 */
export function FridgeLink() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading } = useHousehold();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // already the fridge tablet → straight to the house
  useEffect(() => {
    if (data?.isFridge) router.replace("/");
  }, [data?.isFridge, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = fridgeCodeSchema.safeParse(code);
    if (!r.success) return setError(r.error.issues[0].message);
    const sb = supabaseBrowser();
    if (!sb) return;
    setBusy(true);
    setError(null);
    try {
      // the tablet signs in without an account (kept on this device until it's removed)
      const { data: s } = await sb.auth.getSession();
      if (!s.session) {
        const { error } = await sb.auth.signInAnonymously();
        if (error) throw error;
      }
      const { error } = await sb.rpc("redeem_fridge_code", { p_code: r.data });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: householdKey });
      router.replace("/");
    } catch (err) {
      const msg = (err as Error).message;
      setError(
        /anonymous/i.test(msg)
          ? "Tablet sign-in isn't switched on yet (Supabase → Authentication → Allow anonymous sign-ins)."
          : msg,
      );
      setBusy(false);
    }
  };

  // a person's phone opened this page by mistake
  if (data?.me && !data.isFridge)
    return (
      <PageShell>
        <Brand />
        <PaperCard>
          <h1 className="m-0 font-serif text-2xl font-semibold">This page is for the fridge</h1>
          <p className="mt-2 mb-4 text-sm text-ink-2">
            You&apos;re signed in as {data.me.display_name}. Open this address on the fridge tablet,
            and get its code from Settings → Fridge tablet here.
          </p>
          <Link href="/settings" className={`${btnPrimary} inline-flex items-center`}>
            Go to Settings
          </Link>
        </PaperCard>
      </PageShell>
    );

  return (
    <PageShell>
      <Brand />
      <PaperCard>
        <h1 className="m-0 font-serif text-2xl font-semibold">Set up the fridge tablet</h1>
        <p className="mt-2 mb-4 text-sm text-ink-2">
          On either phone, open Settings → Fridge tablet → Get a code, then type it here. The tablet
          will show the living room, kitchen, office and wash area.
        </p>
        {authEnabled ? (
          <form onSubmit={submit} noValidate>
            <label htmlFor="code" className="block text-sm font-bold">
              Code
            </label>
            <input
              id="code"
              className={`${input} mt-1 text-center font-mono text-2xl tracking-[0.4em]`}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              aria-invalid={!!error}
              aria-describedby={error ? "code-error" : undefined}
            />
            {error && (
              <p id="code-error" role="alert" className="mt-2 mb-0 text-sm text-urgent">
                {error}
              </p>
            )}
            <button
              type="submit"
              className={`${btnPrimary} mt-4 w-full`}
              disabled={busy || isLoading}
            >
              {busy ? "Linking…" : "Link this tablet"}
            </button>
          </form>
        ) : (
          <p className="text-sm text-ink-2">Sign-in isn&apos;t set up yet.</p>
        )}
      </PaperCard>
    </PageShell>
  );
}
