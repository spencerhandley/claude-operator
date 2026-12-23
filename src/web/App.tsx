import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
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
import { ConnectView } from "./views/ConnectView";
import { AuditView } from "./views/AuditView";
import { CompanyView } from "./views/CompanyView";
import { StartView } from "./views/StartView";
import { PlanView } from "./views/PlanView";
import { WeekSevenView } from "./views/WeekSevenView";
import { NextAreaView } from "./views/NextAreaView";
import { SettingsDrawer } from "./SettingsDrawer";
import { INITIAL_SETUP, setupReducer } from "./setup";

interface NavItem {
  id: ViewId;
  title: string;
  sub: string;
}

/** Simulated groups are labeled as such wherever they appear. */
const GROUPS: { name: string; simulated: boolean; views: NavItem[] }[] = [
  {
    name: "Set up",
    simulated: true,
    views: [
      { id: "connect", title: "Connect your tools", sub: "Claude can look, not touch" },
      { id: "audit", title: "Look around", sub: "Claude sees how you work" },
      { id: "company", title: "Where time goes", sub: "What Claude could take on" },
      { id: "start", title: "Where to start", sub: "One small, safe job" },
      { id: "plan", title: "Set your limits", sub: "You decide what it can do" },
    ],
  },
  {
    name: "Teach and test",
    simulated: false,
    views: [
      { id: "history", title: "Past payments", sub: "What Claude learns from" },
      { id: "rules", title: "House rules", sub: "Check what Claude learned" },
      { id: "promotion", title: "Is it ready?", sub: "The test, and what to expect" },
      { id: "trial", title: "Trial week", sub: "A first week, with limits" },
    ],
  },
  {
    name: "Up and running",
    simulated: true,
    views: [
      { id: "week7", title: "Monday update", sub: "Seven weeks in" },
      { id: "next", title: "What's next", sub: "The next job to hand over" },
    ],
  },
];
const ORDER = GROUPS.flatMap((g) => g.views.map((v) => v.id));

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
  const [view, setView] = useState<ViewId>("connect");
  const [setup, dispatch] = useReducer(setupReducer, INITIAL_SETUP);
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
  const ctx = { session, manifest, replay, settings, live, openSettings: () => setDrawer(true), go: setView, setup, dispatch };
  const group = GROUPS.find((g) => g.views.some((v) => v.id === view));
  // The ladder belongs to an area, so it appears once there is one.
  const hasArea = setup.accepted || !["connect", "audit", "company", "start"].includes(view);

  return (
    <Demo.Provider value={ctx}>
      <header className="topbar">
        <span className="wordmark">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="var(--clay)" />
            <path d="M9 23h14M11 18h10M13 13h6M15 8h2" stroke="var(--paper)" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          Claude Operator
        </span>
        <span className="pill">Concept<span className="long"> prototype, not an Anthropic product</span></span>
        <span className="mode">{live ? `Live: ${settings.model}` : "Playing back a recorded run"}</span>
        <div className="actions">
          <button className="btn quiet small" onClick={() => setDrawer(true)}>Settings</button>
          <button className="btn quiet small" onClick={() => { setGeneration((g) => g + 1); dispatch({ type: "reset" }); setView("connect"); }} disabled={state.busy !== null}>
            Reset<span className="long"> demo</span>
          </button>
        </div>
      </header>
      <div className="app">
        <aside className="spine">
          <div className="brand">
            <strong>{COMPANY.name}</strong>
            <span>{hasArea ? COMPANY.area : `${COMPANY.headcount} people, setting up Claude Operator`}</span>
            {hasArea && <span>Owner: {COMPANY.owner.split(",")[0]}</span>}
          </div>
          <nav aria-label="Steps">
            {GROUPS.map((g) => (
              <div key={g.name} className="nav-group">
                <div className="nav-label">
                  <span>{g.name}</span>
                  <span>{g.simulated ? "simulated" : "real Claude answers"}</span>
                </div>
                <ol className="steps">
                  {g.views.map((v) => <NavButton key={v.id} item={v} n={ORDER.indexOf(v.id) + 1} current={view === v.id} onClick={() => setView(v.id)} />)}
                </ol>
              </div>
            ))}
            <ol className="steps">
              <NavButton item={{ id: "calls", title: "AI cost", sub: "What each step used" }} current={view === "calls"} onClick={() => setView("calls")} />
            </ol>
          </nav>
          {hasArea && <div>
            <div className="ladder-label">How much Claude does</div>
            <div className="ladder">
              {(["watching", "drafts", "handles", "off_limits"] as Step[]).map((s) => (
                <div key={s} className={`rung${state.area.step === s ? " here" : ""}${trialStep === s ? " trial" : ""}${s === "off_limits" ? " off" : ""}`}>
                  <span>{STEP_LABELS[s]}</span>
                  {trialStep === s ? <span>on trial</span> : s === "handles" && <span>up to ${state.area.amountLimitUsd}</span>}
                </div>
              ))}
            </div>
          </div>}
        </aside>
        <main>
          {state.busy && (
            <div className="notice ok" role="status" style={{ marginBottom: 20 }}>
              Claude is working. {Math.round((100 * state.busy.done) / Math.max(1, state.busy.total))}% done
              <div className="progress"><div style={{ width: `${(100 * state.busy.done) / Math.max(1, state.busy.total)}%` }} /></div>
            </div>
          )}
          {state.error && <div className="notice stop" role="alert" style={{ marginBottom: 20 }}>{state.error}</div>}
          {group?.simulated && (
            <p className="sim-bar">
              <strong>This is a demo.</strong> {view === "week7" || view === "next"
                ? "This page shows how it could look later, with made-up results."
                : "Nothing here connects to a real account, and the company is made up."}
            </p>
          )}
          {view === "connect" && <ConnectView />}
          {view === "audit" && <AuditView />}
          {view === "company" && <CompanyView />}
          {view === "start" && <StartView />}
          {view === "plan" && <PlanView />}
          {view === "week7" && <WeekSevenView />}
          {view === "next" && <NextAreaView />}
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

function NavButton({ item, n, current, onClick }: { item: NavItem; n?: number; current: boolean; onClick: () => void }) {
  return (
    <li>
      <button aria-current={current ? "step" : undefined} onClick={onClick}>
        <span className="n">{n}</span>
        <span>
          {item.title}
          {current && <small>{item.sub}</small>}
        </span>
      </button>
    </li>
  );
}
