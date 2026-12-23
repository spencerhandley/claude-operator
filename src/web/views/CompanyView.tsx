import { useState } from "react";
import { CONNECTORS, connectorName, HOURS_PER_PERSON, LANE_LABELS, LANES, SECURITY_FINDINGS, TEAMS, type Lane, type Team } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, connectedSet } from "../setup";
import { int } from "../format";
import { Inspect } from "../Inspect";
import { Gate } from "./Gate";

const LANE_PLAIN: Record<Lane, string> = {
  own: "Routine work with clear rules, such as failed payments.",
  draft: "Claude writes the first version and your team finishes it.",
  people: "Conversations, judgment calls and anything you keep off limits.",
  stop: "Work nobody seems to use, such as a report no one opens.",
};

export function CompanyView() {
  const { setup, go } = useDemo();
  const [open, setOpen] = useState<string | null>("finance");
  const connected = connectedSet(setup);
  if (!auditDone(setup)) return <Gate title="Where the time goes" need="Claude fills in this page after it looks around." to="audit" action="Let Claude look around" />;

  const readTeams = TEAMS.filter((t) => connected.has(t.source));
  const total = readTeams.reduce((s, t) => s + t.people * HOURS_PER_PERSON, 0);
  const lane = (l: Lane) => readTeams.reduce((s, t) => s + t.hours[l], 0);
  const widest = Math.max(...TEAMS.map((t) => t.people));
  const findings = SECURITY_FINDINGS.filter((f) => connected.has(f.source));
  const urgent = findings.filter((f) => f.reach === "Anyone on the internet");
  const codeRead = connected.has("github");

  return (
    <>
      <header className="page-head">
        <h1>Claude could take on about {int(lane("own"))} hours of work a week</h1>
        <p>
          Your {readTeams.length === TEAMS.length ? "teams work" : `${readTeams.length} connected teams work`} about {int(total)} hours a week. This is Claude's estimate of who could do what. You decide what it
          gets to do, and it starts with one small job.
        </p>
      </header>

      <section>
        <span className="lanes whole" role="img" aria-label={LANES.map((l) => `${LANE_LABELS[l]} ${int(lane(l))} hours`).join(", ")}>
          {LANES.map((l) => <i key={l} className={l} style={{ flexGrow: lane(l) }} />)}
        </span>
        <ul className="expect pairs">
          {LANES.map((l) => (
            <li key={l}><span className="n">{int(lane(l))}<small> hours</small></span><strong><i className={`swatch ${l}`} />{LANE_LABELS[l]}</strong><p>{LANE_PLAIN[l]}</p></li>
          ))}
        </ul>
      </section>

      {urgent.length > 0 && (
        <section>
          <div className="section-head"><h2>{urgent.length === 1 ? "One security gap to fix soon" : `${urgent.length} security gaps to fix soon`}</h2></div>
          <ul className="plain-list">
            {urgent.map((f) => <li key={f.id}><div><strong>{f.title}</strong><p>{f.detail}</p></div></li>)}
          </ul>
          <p className="small muted" style={{ marginTop: 10 }}>Send these to whoever looks after your systems. Claude hasn't touched them.</p>
        </section>
      )}

      <section className="actions">
        <button className="btn" onClick={() => go("start")}>See where Claude would start</button>
      </section>

      <Inspect label="Inspect the hours and security checks">
        <section>
          <div className="section-head"><h2>Hours by team</h2><span className="small muted">Counted by team, never by person. Select a team for examples.</span></div>
          <ul className="teams">
            {TEAMS.map((t) => (
              <TeamRow key={t.id} team={t} read={connected.has(t.source)} widest={widest} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} />
            ))}
          </ul>
          {connected.size < CONNECTORS.length && <p style={{ marginTop: 12 }}><button className="btn quiet small" onClick={() => go("connect")}>Connect more tools</button></p>}
        </section>
        <section>
          <div className="section-head"><h2>Every security finding</h2><span className="small muted">Ranked by who could reach it</span></div>
          <table className="grid">
            <thead><tr><th>Finding</th><th>Who could reach it</th><th>Seen in</th></tr></thead>
            <tbody>
              {findings.map((f) => (
                <tr key={f.id}>
                  <td><strong>{f.title}</strong><div className="small muted">{f.technical}</div></td>
                  <td>{f.reach}</td>
                  <td>{connectorName(f.source)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted" style={{ marginTop: 8 }}>
            {codeRead
              ? "Checked and clean: no database table can be read without a login."
              : "GitHub isn't connected, so the code, storage and leaked-key checks didn't run."}
          </p>
        </section>
      </Inspect>
    </>
  );
}

function TeamRow({ team, read, widest, open, onToggle }: { team: Team; read: boolean; widest: number; open: boolean; onToggle: () => void }) {
  const total = team.people * HOURS_PER_PERSON;
  const summary = LANES.map((l) => `${LANE_LABELS[l]} ${team.hours[l]} hours`).join(", ");
  return (
    <li>
      <button className="team-row" onClick={onToggle} aria-expanded={open} disabled={!read}>
        <span><strong>{team.name}</strong><small>{team.people} people</small></span>
        {read ? (
          <span className="lanes" style={{ width: `${(100 * team.people) / widest}%` }} role="img" aria-label={summary}>
            {LANES.map((l) => <i key={l} className={l} style={{ flexGrow: team.hours[l] }} title={`${LANE_LABELS[l]}: ${int(team.hours[l])} h`} />)}
          </span>
        ) : (
          <span className="small muted">Not read. Connect {connectorName(team.source)} to include this team.</span>
        )}
        <span className="num">{read ? `${int(total)} h` : ""}</span>
      </button>
      {open && read && (
        <table className="grid team-detail">
          <thead><tr><th>Work</th><th>Suggestion</th><th className="num">Hours a week</th><th>Based on</th></tr></thead>
          <tbody>
            {team.examples.map((e) => (
              <tr key={e.work}>
                <td>{e.work}</td>
                <td><i className={`swatch ${e.lane}`} />{LANE_LABELS[e.lane]}</td>
                <td className="num">{e.hours}</td>
                <td className="muted">{e.evidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  );
}
