"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { editItem, setItemDone, type ItemState } from "@/app/app/[orgSlug]/action-items/actions";

export type ActionItem = {
  id: string;
  text: string;
  owner_name: string | null;
  due_date: string | null;
  done: boolean;
};

function formatDue(due: string) {
  return new Date(due).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function isOverdue(item: ActionItem) {
  return !item.done && !!item.due_date && item.due_date < new Date().toISOString().slice(0, 10);
}

/**
 * One action item. With the Action tracker on it can be ticked off and edited;
 * otherwise it's read-only. The database enforces the same rule (RLS).
 */
export function ActionItemRow({
  slug,
  item,
  editable,
  recap,
}: {
  slug: string;
  item: ActionItem;
  editable: boolean;
  /** Shown on the Action items page, to link back to the recap. */
  recap?: { id: string; title: string };
}) {
  const [editing, setEditing] = useState(false);
  const [doneState, doneAction, donePending] = useActionState<ItemState, FormData>(
    setItemDone.bind(null, slug, item.id),
    undefined,
  );
  const done = donePending ? !item.done : item.done;

  const meta = (
    <p className={`mt-0.5 text-xs ${isOverdue(item) ? "text-red-600" : "text-ink-muted"}`}>
      {item.owner_name ?? "No owner"}
      {item.due_date && ` · due ${formatDue(item.due_date)}`}
      {isOverdue(item) && " · overdue"}
      {recap && (
        <>
          {" · "}
          <Link href={`/app/${slug}/recaps/${recap.id}`} className="underline-offset-2 hover:underline">
            {recap.title}
          </Link>
        </>
      )}
    </p>
  );

  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      {editable ? (
        <form action={doneAction} className="mt-0.5">
          <input type="hidden" name="done" value={String(!item.done)} />
          <button
            type="submit"
            role="checkbox"
            aria-checked={done}
            aria-label={done ? `Re-open: ${item.text}` : `Mark as done: ${item.text}`}
            disabled={donePending}
            className={`grid size-5 place-items-center rounded border text-xs text-white transition ${
              done ? "border-brand bg-brand" : "border-line hover:border-brand"
            }`}
          >
            {done && "✓"}
          </button>
        </form>
      ) : (
        <span
          aria-label={item.done ? "Done" : "Open"}
          className={`mt-1 size-4 shrink-0 rounded border ${item.done ? "border-brand bg-brand" : "border-line"}`}
        />
      )}

      <div className="min-w-0 flex-1">
        <p className={done ? "text-ink-muted line-through" : ""}>{item.text}</p>
        {editing ? <EditForm slug={slug} item={item} onDone={() => setEditing(false)} /> : meta}
        {doneState?.error && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {doneState.error}
          </p>
        )}
      </div>

      {editable && !editing && (
        <button type="button" onClick={() => setEditing(true)} className="text-xs font-medium text-ink-muted hover:text-ink">
          Edit
        </button>
      )}
    </li>
  );
}

function EditForm({ slug, item, onDone }: { slug: string; item: ActionItem; onDone: () => void }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(async (prev, formData) => {
    const result = await editItem(slug, item.id, prev, formData);
    if (result?.saved) onDone();
    return result;
  }, undefined);

  return (
    <form action={action} className="mt-2 flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-ink-muted">Owner</span>
        <input name="owner" defaultValue={item.owner_name ?? ""} maxLength={120} className="input py-1 text-sm" />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-ink-muted">Due date</span>
        <input type="date" name="due" defaultValue={item.due_date ?? ""} className="input py-1 text-sm" />
      </label>
      <button type="submit" className="btn-primary px-3 py-1 text-sm" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      <button type="button" onClick={onDone} className="btn-secondary px-3 py-1 text-sm" disabled={pending}>
        Cancel
      </button>
      {state?.error && (
        <p role="alert" className="w-full text-xs text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
