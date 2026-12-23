# Architecture

The demo is a static site. The whole pipeline (data, model calls, grading, gateway) runs in the browser, which lets anyone run it with nothing but a key, and lets the recorded runs replay with no key at all. The code is laid out so the same pieces would move to a server without changing shape.

```
src/
  core/       pure logic: types, statistics, the ladder, grading, evidence checks
  data/       the synthetic company and its hidden policy
  vault/      the only code that holds sealed labels
  agent/      prompts, schemas and the three agent calls
  model/      where answers come from: API, recording or replay
  gateway/    what an agent's decision is allowed to do, and the month forecast
  pipeline/   repeated evaluation, and Session, the service the UI uses
  onboarding/ simulated company data for the setup and week 7 screens, plus the scoring that picks an area
  web/        React views, step order, setup state and the everyday wording
scripts/      Node-only: the recorder and a Claude Code CLI client
```

Imports point one way. `web` imports `pipeline`, `pipeline` imports the folders above it, `agent` uses `model` and `vault`, and everything may use `core`, which imports nothing outside itself. Nothing in `core` touches the network, the clock or the DOM, so it is tested with plain inputs.

## The simulated stages

Setup (steps 1 to 5) and the later screens (steps 10 and 11) run on made-up data in `src/onboarding/company.ts`. No service is contacted, and a line at the top of the page says it is a demo. The security fixes are part of this: each gap moves from open to fixing to fixed, or goes to engineering, in `src/web/setup.ts`. The trial waits until the billing gap has been dealt with either way.

Two parts of them are real code. `src/onboarding/recommend.ts` scores every area on four checks (case volume, team agreement, a closed set of actions, a measurable result) and reads the week 7 holdout with a confidence interval. The limits from step 5 are also real: an effect in `App.tsx` passes them to `Session.setBar` and `Session.setAmountLimit`, and the promotion test and gateway enforce them. `Session` ignores a new bar, a new limit or a rule change once the sealed months are open, so the trial runs what was tested.

Setup state is a reducer, separate from `Session`. `src/web/steps.ts` combines the two to decide which steps are open and what a locked step needs first.

## The vault

Evaluation is only worth something if the model never saw the test. `src/vault/vault.ts` holds that line in code:

- The rule writer gets a `HistoryView`, which holds the 15 training months and nothing else. The prompt builder cannot reach a sealed case because it is never handed one.
- `SealedVault.openForPromotion` returns cases without labels plus a `grade` function that closes over the labels. Decision prompts are built from those label-free cases.
- Opening a slice retires it, before a single call runs. A second open throws `SliceRetiredError`. Every open is logged with its purpose, and the Past work page shows the log under Inspect.
- Labels are private class fields (`#`), so they are out of reach at runtime as well as at type-check time.

`src/pipeline/session.test.ts` checks the two properties that matter: no sealed case id appears in the draft prompt, and no decision prompt contains a label.

This is a boundary between modules in one process. In a browser the whole dataset is in memory and a determined reader can find it; the point is that the pipeline cannot leak it by accident. A production version would keep the vault and grader on a server the agent's runtime cannot call.

Two places outside the vault read labels on purpose, and both are marked:

- The promotion results include each case's expected answer once grading is done, so the misses table can show what the team did. By then the slice is retired.
- `Session.teamAnswer` gives the trial week's ground truth. It stands in for the owner reviewing those decisions later, which the demo cannot wait a week for.

## The agent

Three calls, each with a zod schema converted to JSON Schema and enforced with structured outputs (`src/agent/schemas.ts`):

| Call | Input | Output | Effort |
|---|---|---|---|
| Draft rules | all 1,701 training cases, one line each | rules with when, then, rationale and cited case ids; observations | high |
| Decide | the reviewed rules, a batch of cases (25 in the test, 12 in the trial) | one action and reason per case, and whether a customer note tried to instruct it | low |
| Codify | the rules, one case, the owner's correction and reason | a new or replacement rule | medium |

Customer notes are written into each case as an escaped JSON string on a line marked `note (untrusted)`, and the system prompts for drafting rules and deciding cases say notes are data. The prompt that turns a correction into a rule has no such line. Its output is only a proposed rule, which the owner sees and which has to pass a new sealed test before it counts. The synthetic history plants instruction-shaped notes so the eval measures whether that holds.

A drafted rule must cite at least three cases, all from training (`src/core/evidence.ts`). A rule that fails carries a warning on the review page.

Decisions run in batches of 25 because every call repeats the instructions and rules: in the recording, one case per call would send roughly 12 times the input tokens. Whether single-case calls would answer differently is untested. A case left out of a reply, or a reply that is declined, cut off or malformed, counts as wrong. To keep batch position from hiding errors, each try shuffles the cases with its own seed (`try 3` gets a different order from `try 4`).

## Model clients

`ModelClient` has one method, `call(request)`, which returns a response. Everything above it is unaware of which implementation it holds:

- `AnthropicClient` calls the Messages API from the browser with adaptive thinking, `output_config.effort`, a JSON-schema output format and the system prompt marked for caching.
- `ReplayClient` answers from recorded bundles and throws `ReplayMissError` for anything else.
- `ReplayFirstClient` tries the recording and falls through to a live client.
- `RecordingClient` (used in tests) passes through and keeps what it saw.

A request's replay key is a SHA-256 over step, model, effort, system prompt, user prompt, schema name and try index (`src/model/key.ts`). The try index matters: 16 tries of the same batch are 16 separate samples, and a cache that collapsed them would turn pass^16 into pass^1.

Every response goes through `CostLedger`, which records tokens, latency and whether the answer was live or replayed. Prices are list prices in `src/model/pricing.ts`, with the page and date they were checked.

## The ladder and the numbers

`src/core/ladder.ts` holds the policy; `src/core/stats.ts` holds the math.

- pass^k is estimated without bias from n tries per case as C(c, k) / C(n, k), where c is the number right. With n = k it is the share right every time.
- The owner's bar applies to the Wilson 95% lower bound on pass^k. It covers the luck of which cases were drawn, and it assumes future cases look like the sealed ones. 48 of 50 is 96%, but its lower bound is about 0.87.
- k is set by what a mistake costs: 8 when one click undoes it, 16 when it reaches a customer or moves money, 32 when it changes code or data. Failed payments are the middle tier.
- Asking counts as right only on cases a person decided, so an agent that asks about everything gets no credit for the rest.
- The trial has to stay inside what pass^1 predicts: the most errors allowed is the exact binomial 95% upper limit at the predicted error rate, over a sample sized in advance to catch a doubled rate (one-sided 95%, 80% power). At the recorded error rate that sample is 677 decisions, so the 36-case trial week can only catch a large jump. The errors are counted once, at the end of the week; a deployment that checked every week would need a stricter limit to keep false alarms at 5%. Then the owner says yes. Crossing the limit steps the area back down, and a hard-rule break does it from the next case on.

The slider under Inspect is a what-if: it shows what another bar would have decided, from stored results. It changes nothing and never reopens the vault.

## The gateway

The model proposes; `PolicyGateway` disposes. It is plain code with no model in it, and it routes every decision in a fixed order:

1. Area off limits: blocked.
2. No answer: asked.
3. Hard rule broken (open dispute must pause or escalate; enterprise must escalate or pause): blocked.
4. Escalate: asked.
5. Watching: logged only.
6. Drafts for you: waits for approval.
7. Handles it, over the amount limit: waits for approval, unless it pauses collection during an open dispute.
8. Otherwise: runs against the billing system.

If the owner picks a different action for a waiting decision, the original is declined and can't be approved later. `FakeBilling` keeps a journal so every executed action can be undone. `forecast.ts` runs the sealed test's answers through the same rules to estimate a typical month. A real deployment would put this gateway in front of the billing API with the agent holding no credentials of its own.

## Session

`src/pipeline/session.ts` is the application service: one object that owns the dataset, vault, gateway, ledger and the owner's actions (draft, review, run the test, start the trial, approve, undo, change, rerun practice). Its state is an immutable snapshot with `subscribe`/`getState`, which React reads through `useSyncExternalStore`. The views keep only what is local to the page, such as open panels and form fields.

Model calls run through a small pool (`src/pipeline/pool.ts`) that starts nothing new after the first failure, since each call can cost money.

`src/web/plain.ts` turns rules and action codes into everyday words. It affects the screen only. Claude always sees the exact wording.

The recorder (`scripts/record.ts`) drives the same Session with a client that shells out to `claude -p`, so the recordings exercise the exact code path the browser runs.

## Tests

`npm test` runs without a network. `session.test.ts` drives the whole flow with a scripted model that parses each prompt and answers with the hidden policy, then checks the vault, gateway, replay and practice behavior end to end. `recorded.test.ts` does the same with the shipped recording and checks the results the README quotes. The gateway, vault, pool, ledger, statistics, scoring, setup and step order have their own unit tests. CI (`.github/workflows/ci.yml`) runs the tests, the typecheck and the build on every pull request.
