import { useEffect, useRef, useState } from "react";
import { MODELS, type ModelId } from "../model/types";
import type { Settings } from "./runtime";
import { useDemo } from "./context";

export function SettingsDrawer({ settings, onSave, onClose }: { settings: Settings; onSave: (s: Settings) => void; onClose: () => void }) {
  const { manifest } = useDemo();
  const [draft, setDraft] = useState(settings);
  const key = useRef<HTMLInputElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const recordedModel = manifest?.config.model ?? "claude-opus-5-5";
  const noKey = draft.apiKey.length === 0;
  // Focus moves in once and goes back when the drawer closes.
  useEffect(() => {
    const before = document.activeElement;
    key.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab") return;
      // Keep Tab inside while the drawer covers the page.
      const stops = [...(drawer.current?.querySelectorAll<HTMLElement>("input, select, button, summary") ?? [])].filter((el) => !el.matches(":disabled") && el.checkVisibility());
      const edge = e.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement !== edge && drawer.current?.contains(document.activeElement)) return;
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div ref={drawer} className="drawer" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="settings-title">Settings</h2>
        <p>
          The demo works without any setup. It plays back answers Claude gave on{" "}
          {manifest ? new Date(manifest.recordedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "an earlier date"}. To
          try your own rules, add an Anthropic API key and Claude will answer live. That uses your credit, and you'll see the price before each step.
        </p>
        <div className="field">
          <label htmlFor="key">Anthropic API key</label>
          <input ref={key} id="key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value.trim() })} />
          <span className="hint">The key stays in this tab, goes only to Anthropic, and is forgotten when you close the tab.</span>
        </div>
        <details className="advanced">
          <summary>Advanced</summary>
        <div className="field">
          <label htmlFor="model">Model</label>
          <select id="model" value={noKey ? recordedModel : draft.model} disabled={noKey} onChange={(e) => setDraft({ ...draft, model: e.target.value as ModelId })}>
            {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <span className="hint">The recordings used {recordedModel}. {noKey ? "Add a key to choose another model." : "Any other model runs every step live."}</span>
        </div>
        <label className="check">
          <input type="checkbox" checked={draft.reuseRecorded} onChange={(e) => setDraft({ ...draft, reuseRecorded: e.target.checked })} />
          <span>Use the recorded answer when nothing has changed, so you only pay for what's new.</span>
        </label>
        </details>
        <div className="actions">
          <button className="btn" onClick={() => { onSave(draft); onClose(); }}>Save settings</button>
          <button className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
