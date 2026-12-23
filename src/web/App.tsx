import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { Session } from "../pipeline/session";
import { DEFAULT_AGENT_CONFIG } from "../agent/agent";
import { CLIMB, STEP_LABELS, type Step } from "../core/ladder";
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
import { auditDone, canAudit, INITIAL_SETUP, setupReducer } from "./setup";
import { GROUPS, isView, ORDER, prerequisite, stepDone, stepNumber, stepTitle, type Progress, type StepItem } from "./steps";
import { Gate } from "./views/Gate";
import { dollars } from "./plain";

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
  const live = settings.apiKey.length > 0;
  const client = useMemo(() => buildClient(replay, settings), [replay, settings]);
  // Without a key only the recorded model has answers, whatever Settings says.
  const config = useMemo(() => ({ ...baseConfig, model: live ? settings.model : baseConfig.model }), [baseConfig, live, settings.model]);
  const newSession = () => new Session(client, config, manifest?.seed);
  // A new session only on reset; settings changes swap the client in place.
  const [{ session, run }, setRun] = useState(() => ({ session: newSession(), run: 0 }));
  const [view, setView] = useState<ViewId>(viewFromUrl);
  const [visited, setVisited] = useState<ReadonlySet<ViewId>>(() => new Set());
  const [menu, setMenu] = useState(false);
  const [setup, dispatch] = useReducer(setupReducer, INITIAL_SETUP);
  const [drawer, setDrawer] = useState(false);
  const state = useSyncExternalStore(session.subscribe, session.getState);

  // A layout effect, so the client is in place before any view's effect or click can start a call.
  useLayoutEffect(() => session.setClient(client, config), [session, client, config]);

  // Each step has its own address, so the browser's Back button goes back a step.
  const go = useCallback((next: ViewId) => {
    if (viewFromUrl() !== next) history.pushState(null, "", `#${next}`);
    setView(next);
    setMenu(false);
  }, []);
  useEffect(() => {
    const onPop = () => setView(viewFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // A new step starts at the top, without the last step's error, and with focus where a screen reader can pick it up.
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    session.clearError();
    if (!first.current) main.current?.focus({ preventScroll: true });
    first.current = false;
  }, [view, session]);
  // Errors show above the step, which can be out of sight.
  useEffect(() => {
    if (state.error) window.scrollTo({ top: 0 });
  }, [state.error]);

  const applySettings = (next: Settings) => {
    saveKey(next.apiKey);
    setSettings(next);
  };

  const outcome = session.promotionOutcome();
  const earned = outcome?.kind === "earns_trial";
  const trialRun = (state.trial?.entries.length ?? 0) > 0;
  const progress: Progress = {
    connected: canAudit(setup),
    audited: auditDone(setup),
    accepted: setup.accepted,
    limitsSet: setup.limitsSet,
    drafted: state.draft !== null,
    reviewed: state.reviews.length > 0 && state.reviews.every((r) => r.verdict !== "pending"),
    tested: state.promotion !== null,
    earned,
    trialRun,
    refundsSettled: setup.week7.refundRule !== "open",
    refundsStarted: setup.refundsStarted,
    visited,
  };
  const gate = prerequisite(view, progress);
  const open = gate === null;
  useEffect(() => {
    if (open) setVisited((v) => (v.has(view) ? v : new Set(v).add(view)));
  }, [view, open]);

  // The owner's limits are what the test and the gateway enforce.
  useEffect(() => {
    session.setBar(setup.bar);
    session.setAmountLimit(setup.amountLimitUsd);
  }, [session, setup.bar, setup.amountLimitUsd]);

  /** Fill in every step before this one with the recorded answers. Never runs with a key, because then it would cost money. */
  const catchUp = async (to: ViewId) => {
    dispatch({ type: "fill", upTo: stepNumber(to) });
    session.setBar(setup.bar);
    session.setAmountLimit(setup.amountLimitUsd);
    const at = stepNumber(to);
    const now = session.getState;
    if (at > stepNumber("rules") && manifest) {
      if (!now().draft) await session.draft();
      const draft = now().draft;
      if (draft && session.ruleSetKey() !== manifest.reviewedRuleSetKey) session.applyRecordedReview(manifest.script, draft.original);
      session.keepRemaining();
    }
    if (at > stepNumber("promotion") && !now().promotion) await session.promotionTest();
    if (at > stepNumber("trial") && !now().trial) await session.startTrial();
  };

  const reset = () => {
    setRun({ session: newSession(), run: run + 1 });
    dispatch({ type: "reset" });
    setVisited(new Set());
    go("connect");
  };

  const ctx = { session, manifest, replay, settings, live, openSettings: () => setDrawer(true), go, catchUp, reset, setup, dispatch };
  // Claude only watches and learns until the owner has approved its house rules.
  const step: Step = progress.reviewed ? (session.demotion()?.to ?? state.area.step) : "watching";
  const paused = setup.week7.paused;
  const note = demoNote(view, live, session.demotion() !== null);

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
        <span className="mode">{live ? `Using your API key, ${settings.model}` : ""}</span>
        <div className="actions">
          <button className="btn quiet small" onClick={() => setDrawer(true)}>Settings</button>
          <button className="btn quiet small" onClick={reset} disabled={state.busy !== null}>
            Reset<span className="long"> demo</span>
          </button>
        </div>
      </header>
      <div className="app">
        <aside className="spine">
          <div className="brand">
            <strong>{COMPANY.name}</strong>
            <span>{COMPANY.headcount} people</span>
          </div>
          <button className="btn quiet nav-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <span>{view === "calls" ? "AI cost" : `Step ${stepNumber(view)} of ${ORDER.length}: ${stepTitle(view)}`}</span>
            <span className="muted">{menu ? "Close" : "All steps"}</span>
          </button>
          <div className={menu ? "nav-body open" : "nav-body"}>
            <nav aria-label="Steps">
              {GROUPS.map((g) => (
                <div key={g.id} className="nav-group">
                  <div className="nav-label">
                    <span>{g.name}{g.id === "job" && setup.accepted ? ": failed payments" : ""}</span>
                  </div>
                  <ol className="steps">
                    {g.views.map((v) => (
                      <NavButton
                        key={v.id}
                        item={v}
                        n={stepNumber(v.id)}
                        current={view === v.id}
                        done={stepDone(v.id, progress)}
                        later={prerequisite(v.id, progress) !== null}
                        onClick={() => go(v.id)}
                      />
                    ))}
                  </ol>
                </div>
              ))}
            </nav>
            {setup.accepted && (
              <div className="job">
                <div className="nav-label"><span>What Claude can do now</span></div>
                <div className="ladder">
                  {CLIMB.map((s) => (
                    <div key={s} className={`rung${step === s && !paused ? " here" : ""}${earned && !trialRun && s === "handles" ? " trial" : ""}`}>
                      <span>{STEP_LABELS[s]}</span>
                      {s === "handles" && <span>{earned && !trialRun ? "up next" : `up to ${dollars(state.area.amountLimitUsd)}`}</span>}
                    </div>
                  ))}
                </div>
                <p className="small muted">{paused ? "Paused. Your team is handling these." : `${COMPANY.owner.split(",")[0]} is in charge of this job.`}</p>
              </div>
            )}
            <ol className="steps aside">
              <NavButton item={{ id: "calls", title: "AI cost", sub: "What Claude's work costs" }} current={view === "calls"} onClick={() => go("calls")} />
            </ol>
          </div>
        </aside>
        <main key={run} ref={main} tabIndex={-1}>
          {state.busy && (
            <div className="notice ok" role="status" style={{ marginBottom: 20 }}>
              Claude is working. {Math.round((100 * state.busy.done) / Math.max(1, state.busy.total))}% done
              <div className="progress"><div style={{ width: `${(100 * state.busy.done) / Math.max(1, state.busy.total)}%` }} /></div>
            </div>
          )}
          {state.error && <div className="notice stop" role="alert" style={{ marginBottom: 20 }}>{state.error}</div>}
          {gate && <Gate view={view} gate={gate} />}
          {open && note && (
            <p className="sim-bar">
              {note}{" "}
              {view === "connect" && !progress.limitsSet && (
                <button className="link" onClick={() => { void catchUp("history"); go("history"); }}>Skip setup and see Claude work</button>
              )}
            </p>
          )}
          {open && <>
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
          </>}
        </main>
      </div>
      {drawer && <SettingsDrawer settings={settings} onSave={applySettings} onClose={() => setDrawer(false)} />}
    </Demo.Provider>
  );
}

/** One line on every step that says what is made up and what is real. */
function demoNote(view: ViewId, live: boolean, steppedBack: boolean): string | null {
  switch (view) {
    case "calls":
      return null;
    case "connect": case "audit": case "company": case "start": case "plan":
      return "This is a demo. Nothing connects to a real account, and the company is made up.";
    case "history":
      return "Fernhill's records are made up. From the next step to the trial week, Claude's answers are real.";
    case "rules": case "promotion": case "trial":
      return `The company is made up, but these are Claude's real answers${live ? "." : ", recorded earlier."}`;
    case "week7": case "next":
      return steppedBack
        ? "Claude went back to asking you every time. This preview shows a few weeks later if the trial week had gone well, with made-up results."
        : "This page is a preview of a few weeks later, with made-up results.";
  }
}

function viewFromUrl(): ViewId {
  const id = location.hash.slice(1);
  return isView(id) ? id : "connect";
}

function NavButton({ item, n, current, done = false, later = false, onClick }: { item: StepItem; n?: number; current: boolean; done?: boolean; later?: boolean; onClick: () => void }) {
  return (
    <li>
      <button aria-current={current ? "step" : undefined} className={later && !current ? "later" : undefined} onClick={onClick}>
        <span className="n">
          {done ? (
            <svg viewBox="0 0 16 16" role="img" aria-label="Done"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          ) : n}
        </span>
        <span>
          {item.title}
          {current && <small>{item.sub}</small>}
        </span>
      </button>
    </li>
  );
}
