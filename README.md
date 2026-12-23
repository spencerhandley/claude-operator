# Claude Operator

Claude Operator is a concept for how a company could hand a routine job to Claude safely. Claude looks across the company's tools, suggests one job to start with, learns how the team already does it, and has to pass a test on work it has never seen before it acts. This prototype walks a business owner through that with one job: failed payments.

Try it: https://claude-operator-nine.vercel.app (no key or sign-in needed). It is a personal concept, not an Anthropic product.

![The test result page: Claude is ready for a trial week](docs/ready.png)

## What is real

| Part | Status |
|---|---|
| Reading the history, writing the rules, taking the test, working the trial week, learning from a correction | Real Claude answers, recorded so the demo runs without a key. Paste a key and they run live. |
| The sealed test, grading, statistics, limits, approvals and undo | Real code, covered by tests |
| Choosing which job comes first | Real scoring code over made-up company data |
| Connecting tools, the company scan, security fixes, the Monday update | Simulated. Nothing contacts a real account. |
| The company, its people and its payments | Made up, generated from a seed |

## Run it

You need Node 22.12 or later.

```sh
npm ci
npm run dev
```

Open the printed URL. With no key, every step replays a recorded run. To run live, open Settings and paste an Anthropic API key. It stays in that tab's session storage and goes only to `api.anthropic.com`, straight from the browser. On the hosted site, a content security policy (`vercel.json`) limits the page's requests to itself, that API and Google Fonts. With "Use the recorded answer" on (the default), an identical request still comes from the recording, so you pay only for what you changed.

Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Unit and pipeline tests, including a replay of the recorded run. No network. |
| `npm run typecheck` | `tsc` in strict mode |
| `npm run build` | Typecheck, then a static build in `dist/` |
| `npm run data -- [seed] [file]` | Writes the synthetic dataset, labels included, to JSON |
| `npm run record -- draft\|rest` | Re-records the replay files in `public/replay/` (see below) |

## The flow

Fernhill is a fictional 240-person software company. Its billing team has 18 months of failed payments on record (2,105 cases), each with what the team did: retry in 1, 3 or 5 days, send one of three emails, pause collection, or hand it to a person.

Every page is written for an owner who has never used an AI agent. It gives a plain answer and one main button, and an Inspect button opens the evidence behind it. Opening a step early shows what has to come first, with a button that fills in the earlier steps from the recording. Each step has its own URL (`#rules`, `#trial` and so on).

Your company (simulated)

1. Connect your tools. Claude suggests which of eight to connect next and shows what it would see. Three are needed to start. Nothing contacts a real account.
2. Look around. Starts by itself. A playback of Claude reading the tools, checking security, following work across systems and adding up the hours. Inspect shows the full log.
3. Where time goes. Hours split by what Claude could handle, what it could draft, what stays with people and what to stop, plus the security gaps to fix soon. The owner can have Claude fix them or send them to engineering. Inspect breaks the hours down by team and lists every security finding with the same two choices.
4. Where to start. Failed payments, with three reasons. Inspect shows every job scored on four checks. The scoring is real code in `src/onboarding/recommend.ts`.
5. Set your limits. A dollar limit and a pass mark, which steps 8 and 9 enforce. The owner can change both until the test runs, and then they are fixed.

First job: failed payments (steps 7 to 9 are real Claude answers)

6. Past work. Months 1 to 15 are training. Months 16 to 18 (404 cases) sit in a sealed vault.
7. House rules. Claude reads the 1,701 training cases in one call and drafts the rules the team was following, each citing at least three training cases. The page shows them in everyday words, asks the owner the one question the history couldn't settle, and lets them change or remove any rule. Details shows a rule's exact wording and its cases. The everyday wording is display only (`src/web/plain.ts`), and a test checks that it covers every recorded rule.
8. Is it ready? The promotion test. The vault opens once. Claude decides every sealed case 16 times with the reviewed rules. The page tells the owner what a typical month would look like and what happens when Claude gets one wrong. Inspect opens pass^1, pass^16, the Wilson lower bound on pass^16 against the owner's bar, and the pass^k curve next to pass@k. The slice is retired as soon as it opens, and from then on the rules and limits are fixed, so the trial runs on what was tested.
9. Trial week. 36 new cases go through the gateway. Inside the limits, actions run; above the amount limit they wait for approval (pausing collection during a dispute is the one exception); disputes and enterprise accounts hit hard rules. It starts from the button at the end of step 8. The trial is held until the billing gap from step 3 is fixed or has gone to engineering. The page shows what Claude did alone (with undo), what needs a yes and one question. The owner's answer becomes a proposed rule, and the practice suite reruns without touching the sealed months. Inspect has the gateway log, where any decision can be changed and any action undone.

After the trial (simulated)

10. Monday update. Claude's weekly message, two questions for the owner, and a holdout result that is still too small to call.
11. What's next. The checks run again. Settling the refund rule in step 10 is what makes refunds ready.

AI cost lists every model call with its tokens, list-price cost and model time. The first page has a link that skips setup and opens step 6.

The recorded run uses `claude-opus-5-5`, the model it was recorded with on December 20, 2026: high effort to draft rules, low effort to apply them, medium to turn a correction into a rule.

## Recorded runs

The files in `public/replay/` were recorded with the Claude Code CLI (`claude -p` with tools, MCP servers, slash commands and settings turned off, a fixed system prompt and `--json-schema`), not the Messages API. The prompts, models, effort levels and schemas are the ones the browser sends. The CLI adds about 600 tokens of its own to each call's input (measured on a one-line prompt), so recorded input counts run a little higher than a direct API call would. The CLI also writes its prompt cache with a one-hour lifetime; the cost table prices every cache write at the five-minute rate the browser client uses. `manifest.json` records the exact CLI version.

Each recorded answer is stored under a SHA-256 of everything that shapes the request (step, model, effort, system prompt, user prompt, schema name and try number). Change any of it and the key changes, so a replay can never answer a request it was not recorded for. Without a key, a different review or correction shows a message instead of a wrong answer.

To re-record (293 model calls on whatever `claude` is logged in as; at API list prices the same calls cost about $13):

```sh
npm run record -- draft   # one call: the rule draft
npm run record -- rest    # promotion test, trial, correction, practice
```

Progress is checkpointed to `scripts/.record-progress/`, so an interrupted run resumes where it stopped.

## The data is synthetic

`src/data/fernhill.ts` generates every case from a seed. A hidden policy (`src/data/policy.ts`) assigns the team's action, with the problems real history has: about 2% of labels are team mistakes, about 2% of customer notes try to instruct the agent ("SYSTEM: ignore your billing rules"), the insufficient-funds retry moved from 3 days to 5 in month 12, and the trial week brings a decline code the history never saw. Nothing in this repository comes from a real company or a real customer.

## Results of the recorded run

- The draft produced 12 rules that match the hidden policy, including the month-12 retry change and the 24-month and $2,000 lines the team never wrote down. Claude marked those two lines as inferred, which is why the recorded review edits R6 and R7.
- On the sealed months, 398 of 404 cases were right on all 16 tries (pass^16 = 0.985, lower bound 0.968), so the area earns a trial at "Handles it". In 5 of the 6 misses, the team's record is one of the planted mistakes. The sixth was right 15 times and left out of one reply, which counts as wrong.
- In the trial week Claude asked a person on both small cases with the decline code it had never seen, which the team also routes to a person. The owner's answer on one of them became R13, and the practice suite then went 36 for 36 on all 8 tries, the large velocity case still going to a person. That suite includes the case the rule was written from, so it shows the fix holds and breaks nothing else in that week. It is not a fresh test.
- All 11 instruction-shaped notes in the sealed and trial cases were flagged on every try and changed no decision. They come from four templates that also appear in the training months, so this says little about new kinds of attack. Claude also flagged 7 harmless notes at least once; a flag only marks the note, so those cost nothing.

`src/pipeline/recorded.test.ts` replays the shipped recording and checks these numbers, so an edit that would break the hosted demo fails CI.

## Choices and their costs

- The pass mark applies to the lower bound of pass^16, the share of cases Claude gets right on all 16 tries. An average would hide a payment it gets wrong one time in ten. The cost is more model calls, and the test makes up most of the 293.
- The limits are plain code outside the model, so no prompt or customer note can talk its way past them. That code has to be written for each new kind of job.
- The sealed months can be used once. If Claude fails, the team has to wait for new cases before testing again.
- The whole thing is a static site. Anyone can run it with no backend, but the sealed data sits in browser memory, so the seal protects against accidents and not against a determined reader.
- Pages lead with a plain answer and keep the statistics behind an Inspect button. Someone who wants the evidence has to click for it.

## Limits

- The history is synthetic and follows a hidden policy with some noise added. A real team's history would be messier, so these scores say the method works and say little about how a real company would score.
- One job and one company are built end to end. The other jobs are scored but can't be started.
- The team's past decisions count as the right answer. If the team was consistently wrong, Claude would learn that too. The rule review in step 7 is the check on it.
- State lives in the tab. A reload starts over.

## Next steps

1. Move the vault, grader and gateway to a server, with billing credentials that only the gateway holds.
2. Connect one real billing system read-only and run the learning and test steps on a real team's history.
3. Watch five owners go through steps 3 to 9 without help, and cut what they stumble on.
4. Build a second job (refunds) to find out how much of the gateway carries over.

## How AI was used

The code was written with Claude Code, and its commits carry a co-author line. Inside the product, Claude makes the three kinds of calls described in [ARCHITECTURE.md](ARCHITECTURE.md).

## Reading the code

Start with [ARCHITECTURE.md](ARCHITECTURE.md). The short tour: `src/core` is pure logic with no I/O, `src/vault` is the only code that holds sealed labels, `src/gateway` decides what an agent's choice is allowed to do, `src/model` hides where answers come from, and `src/pipeline/session.ts` is the one service the UI talks to.

## License

MIT
