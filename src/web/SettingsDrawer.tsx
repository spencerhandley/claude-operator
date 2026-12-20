import { useState } from "react";
import { MODELS, type ModelId } from "../model/types";
import type { Settings } from "./runtime";
import { useDemo } from "./context";

export function SettingsDrawer({ settings, onSave, onClose }: { settings: Settings; onSave: (s: Settings) => void; onClose: () => void }) {
  const { manifest } = useDemo();
  const [draft, setDraft] = useState(settings);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="settings-title">Settings</h2>
        <p className="small muted">
          Without a key, every step replays a run recorded on {manifest ? new Date(manifest.recordedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "(no recording found)"}. Add a key to change the rules, the
          review or a correction and run the result live.
        </p>
        <div className="field">
          <label htmlFor="key">Anthropic API key</label>
          <input id="key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value.trim() })} />
          <span className="hint">Kept in this tab's session storage and sent only to api.anthropic.com, straight from your browser. Closing the tab forgets it.</span>
        </div>
        <div className="field">
          <label htmlFor="model">Model</label>
          <select id="model" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value as ModelId })}>
            {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <span className="hint">The recordings used {manifest?.config.model ?? "claude-opus-5-5"}. Another model runs everything live.</span>
        </div>
        <label className="check">
          <input type="checkbox" checked={draft.reuseRecorded} onChange={(e) => setDraft({ ...draft, reuseRecorded: e.target.checked })} />
          <span>Reuse a recorded answer when the request is identical, and call the API only for what changed.</span>
        </label>
        <div className="actions">
          <button className="btn" onClick={() => { onSave(draft); onClose(); }}>Save settings</button>
          <button className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
