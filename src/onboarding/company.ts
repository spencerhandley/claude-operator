import type { RiskTier } from "../core/ladder";

/**
 * Simulated setup data for Fernhill: what each service would hand over, what
 * the audit would find and what the week looks like. Nothing here comes from
 * a model or a real account, and the UI says so. The failed-payment figures
 * must match the generated dataset; onboarding.test.ts checks that.
 */

export type ConnectorId = "stripe" | "zendesk" | "google" | "slack" | "hubspot" | "github" | "netsuite" | "snowflake";

export interface Connector {
  id: ConnectorId;
  name: string;
  kind: string;
  /** The audit can't start without it. */
  required: boolean;
  /** Claude's reason for asking, shown when it suggests this one next. */
  ask: string;
  reads: string;
  leavesAlone: string;
  records: number;
  found: string;
}

/** In the order Claude suggests them. */
export const CONNECTORS: readonly Connector[] = [
  {
    id: "stripe", name: "Stripe", kind: "Billing", required: true,
    ask: "It records what happened to every invoice, so it's the easiest place to check Claude's work against your team's.",
    reads: "Invoices, payments, refunds and account settings",
    leavesAlone: "Card numbers and bank details",
    records: 61_480, found: "61,480 invoices, 2,105 of them failed at least once",
  },
  {
    id: "zendesk", name: "Zendesk", kind: "Support tickets", required: true,
    ask: "Tickets show what customers said and which person stepped in when billing went wrong.",
    reads: "Customer questions, your saved replies and who answered",
    leavesAlone: "Attachments and private staff notes",
    records: 52_900, found: "52,900 tickets over 18 months",
  },
  {
    id: "google", name: "Google Workspace", kind: "Staff list and calendars", required: true,
    ask: "This tells Claude who is on which team and how much of the week goes to meetings.",
    reads: "Names, titles, managers, meeting lengths",
    leavesAlone: "Email, documents, meeting titles marked private",
    records: 240, found: "240 people in 6 teams",
  },
  {
    id: "slack", name: "Slack", kind: "Team chat", required: false,
    ask: "Public channels show who approves what, which rarely gets written down anywhere else.",
    reads: "Public channels only",
    leavesAlone: "Direct messages and private channels",
    records: 318_000, found: "64 public channels, 9 of them used for approvals",
  },
  {
    id: "hubspot", name: "HubSpot", kind: "Sales and renewals", required: false,
    ask: "This lets Claude see your sales and renewals work too.",
    reads: "Deals, who owns them and renewal dates",
    leavesAlone: "Call recordings and personal phone numbers",
    records: 18_700, found: "18,700 deals and renewals",
  },
  {
    id: "github", name: "GitHub", kind: "Code", required: false,
    ask: "This lets Claude check your product for security gaps. Skip it if you don't build software.",
    reads: "Your code and its change history",
    leavesAlone: "Passwords. Claude tells you where one leaked and never copies it",
    records: 41, found: "41 code projects, 12 of them live",
  },
  {
    id: "netsuite", name: "NetSuite", kind: "Accounting", required: false,
    ask: "This shows how long it takes to close the books each month, and what holds it up.",
    reads: "Accounting entries, checklists and approvals",
    leavesAlone: "Payroll",
    records: 96_200, found: "96,200 entries over 18 months",
  },
  {
    id: "snowflake", name: "Snowflake", kind: "Company reports", required: false,
    ask: "Claude uses this to check its numbers against your own reports.",
    reads: "Report names, totals and schedules",
    leavesAlone: "Anything marked as customer data",
    records: 212, found: "212 data tables, 38 regular reports",
  },
];

export const connectorName = (id: ConnectorId): string => CONNECTORS.find((c) => c.id === id)?.name ?? id;

export const KEPT_OUT = ["Direct messages", "HR and payroll", "Legal folders", "Health information", "Board materials"] as const;

export type Lane = "own" | "draft" | "people" | "stop";
export const LANE_LABELS: Record<Lane, string> = {
  own: "Claude could handle",
  draft: "Claude could draft",
  people: "Stays with people",
  stop: "Worth stopping",
};
export const LANES: readonly Lane[] = ["own", "draft", "people", "stop"];

export interface Team {
  id: string;
  name: string;
  people: number;
  /** The service this team's hours are read from, on top of the directory. */
  source: ConnectorId;
  hours: Record<Lane, number>;
  examples: { lane: Lane; work: string; hours: number; evidence: string }[];
}

export const HOURS_PER_PERSON = 38;

export const TEAMS: readonly Team[] = [
  {
    id: "engineering", name: "Engineering", people: 82, source: "github",
    hours: { own: 310, draft: 980, people: 1640, stop: 186 },
    examples: [
      { lane: "own", work: "Routine software updates", hours: 44, evidence: "1,730 updates made" },
      { lane: "draft", work: "First-pass code review", hours: 390, evidence: "Review times on 9,400 code changes" },
      { lane: "stop", work: "Status meetings that repeat the ticket board", hours: 96, evidence: "11 recurring meetings with no linked decisions" },
    ],
  },
  {
    id: "support", name: "Support", people: 48, source: "zendesk",
    hours: { own: 620, draft: 540, people: 560, stop: 104 },
    examples: [
      { lane: "own", work: "First replies to common questions", hours: 410, evidence: "52,900 tickets, 61% answered with a saved reply" },
      { lane: "draft", work: "Replies about bugs and outages", hours: 230, evidence: "Tickets that link to an engineering issue" },
      { lane: "people", work: "Upset or at-risk customers", hours: 210, evidence: "Tickets handed to a team lead" },
    ],
  },
  {
    id: "sales", name: "Sales and marketing", people: 38, source: "hubspot",
    hours: { own: 160, draft: 450, people: 740, stop: 94 },
    examples: [
      { lane: "own", work: "Sending new leads to the right rep", hours: 26, evidence: "610 leads a month, assigned by hand" },
      { lane: "draft", work: "Follow-up emails after a call", hours: 180, evidence: "Email activity on open deals" },
      { lane: "people", work: "Calls and negotiation", hours: 520, evidence: "Calendar time with customers" },
    ],
  },
  {
    id: "success", name: "Customer success", people: 34, source: "hubspot",
    hours: { own: 190, draft: 420, people: 610, stop: 72 },
    examples: [
      { lane: "draft", work: "Renewal outreach", hours: 120, evidence: "140 renewals a month" },
      { lane: "own", work: "Account health summaries", hours: 85, evidence: "Weekly notes copied between two tools" },
      { lane: "people", work: "Onboarding calls", hours: 340, evidence: "Calendar time with new accounts" },
    ],
  },
  {
    id: "finance", name: "Finance and operations", people: 22, source: "stripe",
    hours: { own: 265, draft: 235, people: 296, stop: 40 },
    examples: [
      { lane: "own", work: "Failed payments", hours: 9, evidence: "2,105 failed invoices and what the team did about each" },
      { lane: "own", work: "Matching payments to invoices", hours: 140, evidence: "Entries keyed by hand after a charge settles" },
      { lane: "draft", work: "Refund requests", hours: 11, evidence: "71 a month, checked against tickets" },
    ],
  },
  {
    id: "leadership", name: "Leadership and people", people: 16, source: "google",
    hours: { own: 20, draft: 90, people: 440, stop: 58 },
    examples: [
      { lane: "people", work: "Hiring, pay and performance", hours: 260, evidence: "Marked off limits from the start" },
      { lane: "draft", work: "Board and all-hands updates", hours: 34, evidence: "Recurring meetings with a prep block" },
      { lane: "stop", work: "Weekly report nobody opens", hours: 12, evidence: "Sent to 16 calendars, no follow-up meetings" },
    ],
  },
];

export interface WorkArea {
  id: string;
  name: string;
  team: string;
  needs: ConnectorId[];
  /** Cases in the last three months, which would be sealed for the promotion test. */
  sealedCases: number;
  /** Share of past cases where the team's own answers agree. */
  agreement: number;
  agreementNote: string;
  /** The closed list of actions, or null when the work is free-form. */
  actions: string | null;
  /** What a holdout would measure, or null. */
  result: string | null;
  tier: RiskTier;
  hoursPerWeek: number;
}

export const FAILED_PAYMENTS = "failed-payments";
export const REFUNDS = "refunds";

export const WORK_AREAS: readonly WorkArea[] = [
  {
    id: FAILED_PAYMENTS, name: "Failed payments", team: "Finance", needs: ["stripe", "zendesk"],
    sealedCases: 404, agreement: 0.98, agreementNote: "The team handled matching cases the same way 98% of the time",
    actions: "8 actions: retry, email, pause or ask", result: "Dollars recovered, compared with a group Claude leaves alone",
    tier: "customer_or_money", hoursPerWeek: 9,
  },
  {
    id: REFUNDS, name: "Refund requests", team: "Finance", needs: ["stripe", "zendesk"],
    sealedCases: 214, agreement: 0.84, agreementNote: "Two-currency orders were refunded two ways, 11 and 7",
    actions: "4 actions: full, partial, decline or ask", result: "Refunds reopened, compared with a group Claude leaves alone",
    tier: "customer_or_money", hoursPerWeek: 11,
  },
  {
    id: "lead-routing", name: "Assigning new leads", team: "Sales", needs: ["hubspot"],
    sealedCases: 1830, agreement: 0.81, agreementNote: "Reps swap 19% of leads after they're assigned",
    actions: "6 actions, one for each rep group", result: "Leads that book a call, compared with a group Claude leaves alone",
    tier: "one_click_undo", hoursPerWeek: 26,
  },
  {
    id: "first-replies", name: "First replies to tickets", team: "Support", needs: ["zendesk"],
    sealedCases: 8820, agreement: 0.71, agreementNote: "Tone is a judgment call. Two leads agreed on 71% of a sample",
    actions: null, result: "Reopened tickets, compared with a group Claude leaves alone",
    tier: "customer_or_money", hoursPerWeek: 410,
  },
  {
    id: "dependency-updates", name: "Software updates", team: "Engineering", needs: ["github"],
    sealedCases: 288, agreement: 0.95, agreementNote: "95% of updates were merged without a change",
    actions: "3 actions: merge, hold or ask", result: null,
    tier: "code_or_data", hoursPerWeek: 44,
  },
  {
    id: "renewal-outreach", name: "Renewal outreach", team: "Customer success", needs: ["hubspot"],
    sealedCases: 420, agreement: 0.66, agreementNote: "Each manager runs renewals their own way",
    actions: null, result: "Renewal rate, compared with a group Claude leaves alone",
    tier: "customer_or_money", hoursPerWeek: 120,
  },
  {
    id: "month-end-close", name: "Month-end close", team: "Finance", needs: ["netsuite"],
    sealedCases: 3, agreement: 0.93, agreementNote: "The checklist was followed 93% of the time",
    actions: null, result: null,
    tier: "code_or_data", hoursPerWeek: 70,
  },
  {
    id: "weekly-reports", name: "Weekly reports", team: "Leadership", needs: ["snowflake"],
    sealedCases: 39, agreement: 0.97, agreementNote: "The same queries run every week",
    actions: null, result: null,
    tier: "one_click_undo", hoursPerWeek: 18,
  },
];

export type FindingId = "webhook" | "bucket" | "function" | "keys" | "twostep" | "deps";

export interface SecurityFinding {
  id: FindingId;
  source: ConnectorId;
  reach: "Anyone on the internet" | "Anyone with a login" | "Needs another failure first";
  title: string;
  detail: string;
  /** What to hand the person who fixes it. */
  technical: string;
  /** The tool Claude has to change to close the gap. */
  fixIn: ConnectorId;
  /** What Claude reports once it has closed the gap, and how it checked. */
  fixed: string;
}

/** Ranked by what an outsider could reach. */
export const SECURITY_FINDINGS: readonly SecurityFinding[] = [
  { id: "webhook", source: "stripe", reach: "Anyone on the internet", title: "Someone could fake a payment", detail: "Your billing system accepts “payment received” messages without checking who sent them. This has to be dealt with before the trial week.", technical: "Payment webhook accepts unsigned events", fixIn: "github", fixed: "Your billing system now checks that each message really came from Stripe. Claude sent it a fake one, and it was refused." },
  { id: "bucket", source: "github", reach: "Anyone on the internet", title: "Old invoices are open to anyone", detail: "3,100 invoice files from 2023 can be read without a login.", technical: "Storage bucket with old invoice PDFs is public", fixIn: "github", fixed: "The files now need a login. Claude tried to open one without a login and couldn't." },
  { id: "function", source: "github", reach: "Anyone on the internet", title: "Customer names can be looked up without a login", detail: "Anyone who guesses an account number can see the customer's name and size.", technical: "Export function has no login check", fixIn: "github", fixed: "Looking up a customer now needs a login. Claude tried without one and was turned away." },
  { id: "keys", source: "github", reach: "Anyone with a login", title: "An old password in your code still works", detail: "Someone with access to the code could send email as Fernhill.", technical: "Two keys in the commit history, one of them still active", fixIn: "github", fixed: "The old password no longer works, and the app that sends your email has a new one. Claude sent a test email to check." },
  { id: "twostep", source: "zendesk", reach: "Needs another failure first", title: "Some support logins need only a password", detail: "14 of 48 people, including 2 admins, haven't turned on two-step sign-in.", technical: "Two-step sign-in isn't enforced", fixIn: "zendesk", fixed: "Two-step sign-in is now required. The 14 people without it set it up the next time they log in." },
  { id: "deps", source: "github", reach: "Needs another failure first", title: "Some of your software needs updating", detail: "17 parts have known security problems, and 2 of them face the internet.", technical: "17 dependencies with known vulnerabilities, 2 in request handling", fixIn: "github", fixed: "All 17 parts are up to date. Claude ran your product's own tests afterward, and they passed." },
];

export type StageId = "inventory" | "security" | "link" | "map" | "score";
export const STAGES: readonly { id: StageId; name: string }[] = [
  { id: "inventory", name: "Read your tools" },
  { id: "security", name: "Check security" },
  { id: "link", name: "Follow the work" },
  { id: "map", name: "Add up the hours" },
  { id: "score", name: "Pick where to start" },
];

export interface AuditEvent {
  stage: StageId;
  text: string;
  source?: ConnectorId;
  area?: string;
}

/** The audit's steps for whatever is connected, in the order they play back. */
export function auditEvents(connected: ReadonlySet<ConnectorId>): AuditEvent[] {
  const on = CONNECTORS.filter((c) => connected.has(c.id));
  const areas = WORK_AREAS.filter((a) => a.needs.every((n) => connected.has(n)));
  const teams = TEAMS.filter((t) => connected.has(t.source));
  const findings = SECURITY_FINDINGS.filter((f) => connected.has(f.source));
  return [
    ...on.map((c): AuditEvent => ({ stage: "inventory", source: c.id, text: `${c.name}: ${c.found}` })),
    { stage: "security", text: "Checking what someone outside the company could reach" },
    ...findings.map((f): AuditEvent => ({ stage: "security", source: f.source, text: `Found: ${f.title.charAt(0).toLowerCase()}${f.title.slice(1)}` })),
    ...areas.map((a): AuditEvent => ({ stage: "link", area: a.id, text: `${a.name}: followed through ${a.needs.map(connectorName).join(" and ")}` })),
    { stage: "map", text: `Adding up the week for ${teams.length} of ${TEAMS.length} teams, by team and never by person` },
    { stage: "score", text: `Comparing ${areas.length} kinds of work to find a safe place to start` },
  ];
}

export const OFF_LIMITS = ["Changing prices", "Closing accounts", "Hiring, pay and firing", "Anything a lawyer signs"] as const;

export const PEOPLE = {
  billing: {
    name: "Priya Nair",
    role: "Billing specialist",
    today: "About 9 hours a week on failed payments",
    next: "Fixing annual-invoice errors before they go out",
  },
} as const;

/**
 * Week 7 of the simulated run, five weeks after the first live action. About 89
 * failed payments a month need neither a person nor an enterprise contact, so
 * five weeks bring about 103, one in five of them held out.
 */
export const WEEK_SEVEN = {
  date: "Monday, February 8, 2027",
  weeks: 5,
  handled: 82,
  handledRecovered: 59,
  heldOut: 21,
  heldOutRecovered: 12,
  corrections: 2,
} as const;
