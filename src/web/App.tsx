import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Session } from "../pipeline/session";
import { DEFAULT_AGENT_CONFIG } from "../agent/agent";
import { STEP_LABELS, type Step } from "../core/ladder";
import { COMPANY } from "../data/fernhill";
import type { ReplayClient } from "../model/replay";
import type { ReplayManifest } from "../pipeline/session";
import { buildClient, loadReplay, loadSettings, saveKey, type Settings } from "./runtime";
import { Demo, type ViewId } from "./context";
import { HistoryView } from "./views/HistoryView";
import { RulesView } from "./views/RulesView";
import { PromotionView } from "./views/PromotionView";
import { TrialView } from "./views/TrialView";
import { CallsView } from "./views/CallsView";
import { SettingsDrawer } from "./SettingsDrawer";

const VIEWS: { id: ViewId; title: string; sub: string }[] = [
  { id: "history", title: "History", sub: "18 months of failed payments" },
  { id: "rules", title: "House rules", sub: "Claude drafts, the owner reviews" },
  { id: "promotion", title: "Promotion test", sub: "Sealed months, 16 tries each" },
  { id: "trial", title: "Trial week", sub: "Live cases through the gateway" },
  { id: "calls", title: "Calls and cost", sub: "Every model call, priced" },
];

export function App() {
  const [loaded, setLoaded] = useState<{ replay: ReplayClient; manifest: ReplayManifest | null } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    loadReplay().then(setLoaded, (e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (loadError) return <main><p className="notice stop">Could not load the recorded runs: {loadError}</p></main>;
  if (!loaded) return <main><p className="muted">Loading the recorded runs…</p></main>;
  return <Loaded replay={loaded.replay} manifest={loaded.manifest} />;
}

function Loaded({ replay, manifest }: { replay: ReplayClient; manifest: ReplayManifest | null }) {
  const baseConfig = manifest?.config ?? DEFAULT_AGENT_CONFIG;
  const [settings, setSettings] = useState<Settings>(() => loadSettings(baseConfig.model));
  const [generation, setGeneration] = useState(0);
  const session = useMemo(
    () => new Session(replay, { ...baseConfig, model: settings.model }, manifest?.seed),
    // A new session only on reset; settings changes swap the client in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [generation],
  );
  const [view, setView] = useState<ViewId>("history");
  const [drawer, setDrawer] = useState(false);
  const state = useSyncExternalStore(session.subscribe, session.getState);

  useEffect(() => {
    let current = true;
    void buildClient(replay, settings).then((client) => {
      if (current) session.setClient(client, { ...baseConfig, model: settings.model });
    });
    return () => {
      current = false;
    };
  }, [session, replay, settings, baseConfig]);

  useEffect(() => {
    document.querySelector("main")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [view]);

  const applySettings = (next: Settings) => {
    saveKey(next.apiKey);
    setSettings(next);
  };

  const live = settings.apiKey.length > 0;
  const outcome = session.promotionOutcome();
  const trialStep: Step | null = outcome?.kind === "earns_trial" && !state.trial ? outcome.to : null;
  const ctx = { session, manifest, replay, settings, live, openSettings: () => setDrawer(true), go: setView };

  return (
    <Demo.Provider value={ctx}>
      <div className="app">
        <aside className="spine">
          <div className="brand">
            <strong>{COMPANY.name}</strong>
            <span>{COMPANY.area}</span>
            <span>Owner: {COMPANY.owner}</span>
          </div>
          <nav aria-label="Steps">
            <ol className="steps">
              {VIEWS.map((v, i) => (
                <li key={v.id}>
                  <button aria-current={view === v.id ? "step" : undefined} onClick={() => setView(v.id)}>
                    <span className="n">{i + 1}</span>
                    <span>
                      {v.title}
                      <small>{v.sub}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div>
            <div className="ladder-label">Where this area sits</div>
            <div className="ladder">
              {(["watching", "drafts", "handles", "off_limits"] as Step[]).map((s) => (
                <div key={s} className={`rung${state.area.step === s ? " here" : ""}${trialStep === s ? " trial" : ""}${s === "off_limits" ? " off" : ""}`}>
                  <span>{STEP_LABELS[s]}</span>
                  {trialStep === s ? <span>trial earned</span> : s === "handles" && <span>under ${state.area.amountLimitUsd}</span>}
                </div>
              ))}
            </div>
          </div>
          <div className="spine-foot">
            <span>{live ? `Live: ${settings.model}` : "Replaying recorded runs. No key needed."}</span>
            <div className="actions">
              <button className="btn quiet small" onClick={() => setDrawer(true)}>Settings</button>
              <button className="btn quiet small" onClick={() => { setGeneration((g) => g + 1); setView("history"); }} disabled={state.busy !== null}>
                Reset demo
              </button>
            </div>
          </div>
        </aside>
        <main>
          {state.busy && (
            <div className="notice ok" role="status" style={{ marginBottom: 20 }}>
              {state.busy.label}: {state.busy.done} of {state.busy.total} calls
              <div className="progress"><div style={{ width: `${(100 * state.busy.done) / Math.max(1, state.busy.total)}%` }} /></div>
            </div>
          )}
          {state.error && <div className="notice stop" role="alert" style={{ marginBottom: 20 }}>{state.error}</div>}
          {view === "history" && <HistoryView />}
          {view === "rules" && <RulesView />}
          {view === "promotion" && <PromotionView />}
          {view === "trial" && <TrialView />}
          {view === "calls" && <CallsView />}
        </main>
      </div>
      {drawer && <SettingsDrawer settings={settings} onSave={applySettings} onClose={() => setDrawer(false)} />}
    </Demo.Provider>
  );
}
