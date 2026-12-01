"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { formatDay, HOME_TZ, torontoDayKey } from "@/lib/time";
import { daysBetween } from "@/lib/trips";
import {
  attachFile,
  deleteItem,
  fileLink,
  listItems,
  lockVault,
  removeFile,
  saveItem,
  useVaultSession,
  VaultError,
  type VaultItem,
  type VaultItemRow,
} from "@/lib/vault";
import {
  SECTION_ORDER,
  SECTIONS,
  type FieldDef,
  type VaultSection,
} from "../../../supabase/functions/_shared/vault";
import {
  EmptyState,
  Sec,
  addBtn,
  inputCls,
  linkBtn,
  dangerBtn,
  smallSelect,
  usePeople,
  smallBtn,
  toggleBtn,
  Chevron,
} from "../ui";
import { errMsg } from "./ClosetVault";
import { Security } from "./Security";
import { useCountdown } from "./VaultLock";

export function VaultOpen() {
  const session = useVaultSession();
  const left = useCountdown(session?.expiresAt);
  const { data: rows } = useRows<VaultItemRow>("vault_items");
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ section: VaultSection; item?: VaultItem } | null>(null);
  // reload when either of you changes something (realtime updates the label rows). gcTime 0: the
  // decrypted items are dropped from memory as soon as this view closes (lock, timeout, leaving the room).
  const version = (rows ?? []).map((r) => r.id + r.updated_at + (r.deleted_at ?? "")).join("|");
  const { data, error } = useQuery({
    queryKey: ["vault-items", version],
    queryFn: listItems,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const items = data ?? null;
  const load = useCallback(() => void qc.invalidateQueries({ queryKey: ["vault-items"] }), [qc]);
  useEffect(() => {
    if (error && !(error instanceof VaultError && error.status === 423))
      toast(errMsg(error), { tone: "error" });
  }, [error]);

  const liveItems = (items ?? []).filter((i) => !i.deleted_at);
  const trash = (items ?? []).filter((i) => i.deleted_at);
  return (
    <>
      <div className="sticky top-0 z-10 mb-2 flex items-center gap-2 rounded-lg border border-ok-line bg-ok px-3 py-2 text-sm">
        <span aria-hidden="true">🔓</span>
        <span className="flex-1">
          <b>Open</b> · locks in <span className="tabular-nums">{left}</span>
        </span>
        <button type="button" className={`${addBtn} min-h-9`} onClick={() => lockVault()}>
          Lock
        </button>
      </div>
      {items === null && <p className="text-sm text-ink-2">Opening…</p>}
      {items !== null && liveItems.length === 0 && !editing && (
        <EmptyState
          title="The closet is empty"
          hint="Start with the Wi-Fi password, the landlord's number and your tenant insurance. Lease and insurance renewal dates show up on the calendar and the dashboard."
        />
      )}
      {editing && (
        <ItemForm
          section={editing.section}
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
      {items !== null &&
        SECTION_ORDER.map((sec) => {
          const def = SECTIONS[sec];
          const list = liveItems
            .filter((i) => i.section === sec)
            .sort((a, b) => a.label.localeCompare(b.label));
          return (
            <Sec
              key={sec}
              title={`${def.icon} ${def.title}`}
              right={
                <button
                  type="button"
                  className={`${smallBtn} normal-case tracking-normal`}
                  onClick={() => setEditing({ section: sec })}
                >
                  + Add
                </button>
              }
            >
              {list.length === 0 && <p className="m-0 text-xs text-ink-2">Nothing here yet.</p>}
              {list.map((i) => (
                <ItemCard
                  key={i.id}
                  item={i}
                  onEdit={() => setEditing({ section: sec, item: i })}
                  onChanged={load}
                />
              ))}
            </Sec>
          );
        })}
      {trash.length > 0 && (
        <details className="group mb-3">
          <summary className={`${toggleBtn} list-none [&::-webkit-details-marker]:hidden`}>
            <Chevron />
            Recently deleted ({trash.length})
          </summary>
          {trash.map((i) => (
            <div key={i.id} className="flex items-center justify-between py-1 text-sm">
              {i.label}
              <button
                type="button"
                className={linkBtn}
                onClick={async () => {
                  await deleteItem(i.id, true).catch((e) => toast(errMsg(e), { tone: "error" }));
                  load();
                }}
              >
                Restore
              </button>
            </div>
          ))}
        </details>
      )}
      <Security />
    </>
  );
}

function summaryOf(i: VaultItem) {
  const def = SECTIONS[i.section];
  const first = def.fields.find((f) => !f.secret && f.type !== "multiline" && i.fields[f.key]);
  return first ? i.fields[first.key] : "";
}

function ItemCard({
  item,
  onEdit,
  onChanged,
}: {
  item: VaultItem;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const { byUser } = usePeople();
  const [open, setOpen] = useState(false);
  const def = SECTIONS[item.section];
  const today = torontoDayKey(new Date());
  const shown = def.fields.filter((f) => item.fields[f.key]);
  return (
    <div className="mb-2 rounded-lg border border-line bg-card">
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2 px-2.5 py-2 text-left"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="min-w-0 flex-1">
          <b className="text-sm">{item.label}</b>
          {summaryOf(item) && (
            <span className="block truncate text-xs text-ink-2">{summaryOf(item)}</span>
          )}
        </span>
        {item.renewal_date && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${item.renewal_date >= today && daysBetween(today, item.renewal_date) <= 30 ? "bg-callout text-callout-ink" : "bg-sunken text-teak"}`}
          >
            {item.renewal_date < today
              ? "renewal passed"
              : `renews ${formatDay(item.renewal_date)}`}
          </span>
        )}
        <span aria-hidden="true" className="text-ink-2">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open && (
        <div className="border-t border-dashed border-line px-2.5 pt-1 pb-2">
          {item.broken && (
            <p className="text-sm text-urgent">
              This item can&apos;t be decrypted. Was the vault key changed?
            </p>
          )}
          {shown.map((f) => (
            <FieldRow key={f.key} def={f} value={item.fields[f.key]} />
          ))}
          {item.has_attachment && <Attachment item={item} onChanged={onChanged} />}
          <p className="m-0 mt-1 text-[10.5px] text-ink-2">
            Updated by {byUser(item.updated_by)?.display_name ?? "?"} ·{" "}
            {new Date(item.updated_at).toLocaleDateString("en-CA", {
              timeZone: HOME_TZ,
              month: "short",
              day: "numeric",
            })}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={linkBtn} onClick={onEdit}>
              Edit
            </button>
            <button
              type="button"
              className={dangerBtn}
              onClick={async () => {
                try {
                  await deleteItem(item.id);
                  onChanged();
                  toast(`Deleted “${item.label}”`, {
                    action: {
                      label: "Undo",
                      run: () => void deleteItem(item.id, true).then(onChanged),
                    },
                  });
                } catch (e) {
                  toast(errMsg(e), { tone: "error" });
                }
              }}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`);
  } catch {
    toast("Couldn't copy on this device", { tone: "error" });
  }
}

function FieldRow({ def, value }: { def: FieldDef; value: string }) {
  const [show, setShow] = useState(false);
  const masked = def.secret && !show;
  let body: React.ReactNode = value;
  if (!masked && def.type === "tel")
    body = (
      <a href={`tel:${value.replace(/[^\d+]/g, "")}`} className="underline">
        {value}
      </a>
    );
  if (!masked && def.type === "email")
    body = (
      <a href={`mailto:${value}`} className="underline">
        {value}
      </a>
    );
  if (!masked && def.type === "url")
    body = (
      <a href={value} target="_blank" rel="noopener noreferrer" className="break-all underline">
        {value}
      </a>
    );
  if (!masked && def.type === "date")
    body = formatDay(value, { month: "long", day: "numeric", year: "numeric" });
  return (
    <div className="flex items-start gap-2 border-b border-dashed border-line py-1.5 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[10.5px] font-bold tracking-wider text-ink-2 uppercase">
          {def.label}
        </p>
        {/* masked values are never put in the page, only dots */}
        <p
          className={`m-0 text-sm break-words ${def.secret ? "font-mono" : ""} ${def.type === "multiline" ? "whitespace-pre-wrap" : ""}`}
        >
          {masked ? "••••••••" : body}
        </p>
      </div>
      {def.secret && (
        <button
          type="button"
          className={`${linkBtn} min-w-11`}
          onClick={() => setShow((v) => !v)}
          aria-label={`${show ? "Hide" : "Show"} ${def.label}`}
        >
          {show ? "Hide" : "Show"}
        </button>
      )}
      {def.type !== "multiline" && (
        <button
          type="button"
          className={`${linkBtn} min-w-11`}
          onClick={() => copy(value, def.label)}
          aria-label={`Copy ${def.label}`}
        >
          Copy
        </button>
      )}
    </div>
  );
}

function Attachment({ item, onChanged }: { item: VaultItem; onChanged: () => void }) {
  const openFile = async () => {
    // open the tab first (inside the tap) so phone browsers don't block it, then point it at the link
    const w = window.open("", "_blank");
    try {
      const url = await fileLink(item.id);
      if (w) w.location.href = url;
      else window.location.href = url;
    } catch (e) {
      w?.close();
      toast(errMsg(e), { tone: "error" });
    }
  };
  return (
    <div className="flex items-center gap-3 py-1.5 text-sm">
      <button type="button" className={smallBtn} onClick={openFile}>
        📄 {item.attachment_name ?? "Attachment"}
      </button>
      <button
        type="button"
        className={dangerBtn}
        onClick={async () => {
          if (!window.confirm("Remove this file from the vault?")) return;
          await removeFile(item.id).catch((e) => toast(errMsg(e), { tone: "error" }));
          onChanged();
        }}
      >
        Remove file
      </button>
    </div>
  );
}

const ATTACH: VaultSection[] = ["lease", "insurance", "appliance"];

function ItemForm({
  section,
  item,
  onClose,
  onSaved,
}: {
  section: VaultSection;
  item?: VaultItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const def = SECTIONS[section];
  const [label, setLabel] = useState(item?.label ?? "");
  const [renewal, setRenewal] = useState(item?.renewal_date ?? "");
  const [fields, setFields] = useState<Record<string, string>>(item?.fields ?? {});
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // braces matter: newer Chrome returns a Promise here, and React would treat it as a cleanup function
    void ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { id } = await saveItem({
        id: item?.id,
        section,
        label,
        renewal_date: renewal || null,
        fields,
      });
      if (file) await attachFile(id, file);
      toast(item ? "Saved" : `Added to ${def.title}`);
      onSaved();
      onClose();
    } catch (err) {
      toast(errMsg(err), { tone: "error" });
    }
    setBusy(false);
  };
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`${item ? "Edit" : "Add"} ${def.title}`}
      className="mb-3 rounded-lg border border-brass bg-card-warm p-3"
    >
      <p className="m-0 mb-2 font-bold">
        {def.icon} {item ? `Edit “${item.label}”` : `New in ${def.title}`}
      </p>
      <form onSubmit={submit} className="space-y-2" autoComplete="off">
        <label className="block text-[11px] font-bold tracking-wider text-ink-2 uppercase">
          {def.labelName}
          <input
            className={`${inputCls} block w-full normal-case`}
            placeholder={def.labelPlaceholder}
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        {def.renewal && (
          <label className="block text-[11px] font-bold tracking-wider text-ink-2 uppercase">
            {def.renewal}
            <input
              type="date"
              className={`${smallSelect} block w-full`}
              value={renewal}
              onChange={(e) => setRenewal(e.target.value)}
            />
          </label>
        )}
        {def.fields.map((f) => (
          <label
            key={f.key}
            className="block text-[11px] font-bold tracking-wider text-ink-2 uppercase"
          >
            {f.label}
            {f.secret && (
              <span className="ml-1 font-normal normal-case">(hidden until you tap Show)</span>
            )}
            {f.type === "multiline" ? (
              <textarea
                rows={3}
                maxLength={2000}
                className="block w-full rounded-lg border border-line-strong bg-card p-2 text-[15px] font-normal tracking-normal normal-case"
                value={fields[f.key] ?? ""}
                onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })}
              />
            ) : (
              <input
                type={
                  f.type === "date"
                    ? "date"
                    : f.type === "tel"
                      ? "tel"
                      : f.type === "email"
                        ? "email"
                        : f.type === "url"
                          ? "url"
                          : "text"
                }
                className={`${inputCls} block w-full font-normal tracking-normal normal-case ${f.secret ? "font-mono" : ""}`}
                placeholder={f.placeholder}
                maxLength={500}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                value={fields[f.key] ?? ""}
                onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })}
              />
            )}
          </label>
        ))}
        {ATTACH.includes(section) && (
          <label className="flex min-h-11 flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-ink-2">
              {item?.has_attachment
                ? "Replace the file"
                : section === "appliance"
                  ? "Manual (PDF or photo, up to 5 MB)"
                  : "Document (PDF or photo, up to 5 MB)"}
            </span>
            <input
              type="file"
              accept="application/pdf,image/*"
              aria-label="Attachment"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
        )}
        <div className="flex gap-2">
          <button type="submit" className={addBtn} disabled={busy || !label.trim()}>
            {busy ? "Encrypting…" : "Save"}
          </button>
          <button type="button" className={linkBtn} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
