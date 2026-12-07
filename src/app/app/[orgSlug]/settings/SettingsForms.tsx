"use client";

import { useActionState } from "react";
import { TONES, type ModuleKey, type Tone } from "@/lib/modules-shared";
import { renameWorkspace, setFollowupTone, setModuleEnabled, type SettingsState } from "./actions";

function Feedback({ state }: { state: SettingsState }) {
  if (state?.error) {
    return (
      <p role="alert" className="text-sm text-red-600">
        {state.error}
      </p>
    );
  }
  if (state?.saved) return <p className="text-sm text-emerald-700">Saved</p>;
  return null;
}

export function RenameForm({ slug, name }: { slug: string; name: string }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(renameWorkspace.bind(null, slug), undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Workspace name</span>
        <div className="flex gap-2">
          <input name="name" defaultValue={name} required minLength={2} maxLength={80} className="input flex-1" />
          <button type="submit" className="btn-secondary" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </label>
      <Feedback state={state} />
    </form>
  );
}

export function ModuleSwitch({
  slug,
  moduleKey,
  name,
  on,
}: {
  slug: string;
  moduleKey: ModuleKey;
  name: string;
  on: boolean;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(
    setModuleEnabled.bind(null, slug, moduleKey),
    undefined,
  );
  const shown = pending ? !on : on;
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="enabled" value={String(!on)} />
      <button
        type="submit"
        role="switch"
        aria-checked={shown}
        aria-label={`${name}: ${shown ? "on" : "off"}`}
        disabled={pending}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${shown ? "bg-brand" : "bg-line"} disabled:opacity-70`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${shown ? "left-[1.375rem]" : "left-0.5"}`}
        />
      </button>
      {state?.error && (
        <p role="alert" className="text-xs text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function ToneForm({ slug, tone }: { slug: string; tone: Tone }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(setFollowupTone.bind(null, slug), undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Default tone of follow-up emails</legend>
        {TONES.map((t) => (
          <label key={t.value} className="flex items-baseline gap-2 text-sm">
            <input type="radio" name="tone" value={t.value} defaultChecked={t.value === tone} />
            <span className="font-medium">{t.label}</span>
            <span className="text-ink-muted">{t.hint}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <button type="submit" className="btn-secondary" disabled={pending}>
          {pending ? "Saving…" : "Save tone"}
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}
