import { useState } from "react";
import { CONNECTORS, connectorName, HOURS_PER_PERSON, LANE_LABELS, LANES, SECURITY_FINDINGS, TEAMS, type Team } from "../../onboarding/company";
import { useDemo } from "../context";
import { auditDone, connectedSet } from "../setup";
import { int } from "../format";
import { Gate } from "./Gate";

export function CompanyView() {
  const { setup, go } = useDemo();
  const [open, setOpen] = useState<string | null>("finance");
  const connected = connectedSet(setup);
  if (!auditDone(setup)) return <Gate title="Your week, mapped" need="The audit fills in this page." to="audit" action="Go to the audit" />;

  const readTeams = TEAMS.filter((t) => connected.has(t.source));
  const total = readTeams.reduce((s, t) => s + t.people * HOURS_PER_PERSON, 0);
  const lane = (l: (typeof LANES)[number]) => readTeams.reduce((s, t) => s + t.hours[l], 0);
  const widest = Math.max(...TEAMS.map((t) => t.people));
  const findings = SECURITY_FINDINGS.filter((f) => connected.has(f.source));
  const codeRead = connected.has("github");

  return (
    <>
      <header className="page-head">
        <h1>Where Fernhill's week goes</h1>
        <p>
          About {int(total)} hours a week across {readTeams.length} {readTeams.length === 1 ? "team" : "teams"}. Claude counts work by team and never by person. These are estimates until
          each team lead has checked their part.
        </p>
      </header>

      <section>
        <dl className="facts">
          {LANES.map((l) => (
            <div key={l}><dt><i className={`swatch ${l}`} />{LANE_LABELS[l]}</dt><dd>{int(lane(l))} h</dd></div>
          ))}
        </dl>
      </section>

      <section>
        <ul className="teams">
          {TEAMS.map((t) => (
            <TeamRow key={t.id} team={t} read={connected.has(t.source)} widest={widest} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} />
          ))}
        </ul>
      </section>

      <section>
        <div className="section-head">
          <h2>Security baseline</h2>
          <span className="small muted">Ranked by who could reach it. Claude reports these and changes nothing.</span>
        </div>
        <table className="grid">
          <thead><tr><th>Finding</th><th>Who could reach it</th><th>Seen in</th></tr></thead>
          <tbody>
            {findings.map((f) => (
              <tr key={f.id}>
                <td><strong>{f.title}</strong><div className="small muted">{f.detail}</div></td>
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

      <section className="actions">
        <button className="btn" onClick={() => go("start")}>See where Claude would start</button>
        {connected.size < CONNECTORS.length && <button className="btn quiet" onClick={() => go("connect")}>Connect more services</button>}
      </section>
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
