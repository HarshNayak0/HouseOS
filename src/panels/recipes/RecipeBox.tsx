"use client";

import { useEffect, useState } from "react";
import { PHOTO_BUCKET, useSignedUrl } from "@/lib/files";
import { type RecipeDraft } from "@/lib/recipes";
import { Sec, linkBtn } from "../ui";
import { ImportBox } from "./ImportBox";
import { RecipeDetail } from "./RecipeDetail";
import { RecipeEditor } from "./RecipeEditor";
import { RecipeList } from "./RecipeList";

type View =
  | { mode: "list" }
  | { mode: "detail"; id: string }
  | { mode: "edit"; id?: string; draft?: RecipeDraft; jobId?: string; photo?: Blob }
  | { mode: "import"; text?: string };

/** The kitchen's recipe box (list → recipe → edit / import). */
export function RecipeBox() {
  const [view, setView] = useState<View>({ mode: "list" });
  // Arriving from "Share to Veedu" (/kitchen?import=…) opens the importer with the shared text.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("import");
    if (!q) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hand-off from the share target
    setView({ mode: "import", text: q });
    history.replaceState(null, "", location.pathname);
  }, []);
  return (
    <Sec
      title="Recipe box"
      right={
        view.mode === "list" ? (
          <span className="flex gap-3 normal-case tracking-normal">
            <button type="button" className={linkBtn} onClick={() => setView({ mode: "import" })}>
              Import
            </button>
            <button type="button" className={linkBtn} onClick={() => setView({ mode: "edit" })}>
              + New
            </button>
          </span>
        ) : (
          <button
            type="button"
            className={`${linkBtn} normal-case tracking-normal`}
            onClick={() => setView({ mode: "list" })}
          >
            ← All recipes
          </button>
        )
      }
    >
      {view.mode === "list" && <RecipeList onOpen={(id) => setView({ mode: "detail", id })} />}
      {view.mode === "detail" && (
        <RecipeDetail
          id={view.id}
          onEdit={() => setView({ mode: "edit", id: view.id })}
          onDeleted={() => setView({ mode: "list" })}
        />
      )}
      {view.mode === "edit" && (
        <RecipeEditor
          id={view.id}
          draft={view.draft}
          jobId={view.jobId}
          initialPhoto={view.photo}
          onSaved={(id) => setView({ mode: "detail", id })}
        />
      )}
      {view.mode === "import" && (
        <ImportBox
          initial={view.text}
          onDraft={(draft, jobId, photo) => setView({ mode: "edit", draft, jobId, photo })}
        />
      )}
    </Sec>
  );
}

export function Thumb({ path, className }: { path: string | null; className: string }) {
  const { data: url } = useSignedUrl(PHOTO_BUCKET, path);
  // eslint-disable-next-line @next/next/no-img-element -- signed URL to a private, already-compressed photo
  if (url) return <img src={url} alt="" className={`${className} object-cover`} />;
  return (
    <div
      className={`${className} bg-[radial-gradient(circle_at_40%_40%,#f3e2b0,#d9a74a_55%,#a5662a)]`}
      aria-hidden="true"
    />
  );
}
