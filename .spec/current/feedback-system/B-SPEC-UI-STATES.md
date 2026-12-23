# B-SPEC-UI-STATES — Sub-Batch B / Task 8.8 (State Pages Component)

**Version:** B-SPEC-UI-STATES v1 (Apr 28, 2026)
**Parent batch:** Sub-Batch B (Public Surface, V3 SPEC §9.2)
**Sibling sub-SPECs:** `B-SPEC-API.md`, `B-SPEC-UI-FORM.md`
**Predecessor handoffs:** `A1-HANDOFF.md`, `A2-HANDOFF.md`
**Authority order:** B-SPEC-UI-STATES > V3.8 PROTECTIONS > V3 SPEC

---

## SECTION 1 — GOAL

Ship `app/r/[token]/StatePages.tsx` exporting four pure-presentational state components (`AlreadySubmittedState`, `InvalidTokenState`, `BookingNotCompleteState`, `SuccessState`) for the customer feedback flow — each rendering brand-consistent Myanmar Unicode messaging via a shared private `StateWrapper` shell.

---

## SECTION 2 — SCOPE

### Files

| Path | Action | Lines | Status |
|---|---|---|---|
| `app/r/[token]/StatePages.tsx` | NEW | ~88 (V3 SPEC §8.8 lines 999–1086) | does not exist |

### Worktree

```
.claude/worktrees/feedback-ui-states
└── feature/feedback-batch-b-ui-states
```

### IN scope
- 4 named exports: `AlreadySubmittedState`, `InvalidTokenState`, `BookingNotCompleteState`, `SuccessState`
- 1 private helper: `StateWrapper({ children })` (NOT exported)
- Inline-style rendering (no Tailwind, no CSS modules — V3 SPEC verbatim)
- Server-component-safe (no `'use client'`, no hooks)
- Brand header: `မြန်အံ့ · Since 2017`

### OUT of scope (sibling sub-SPECs / Batch C / Decision 1)
- `ExpiredState` — **NOT in scope per Strategic Decision 1 (Apr 28)**. V3 SPEC §4.4 has no ExpiredState; "expire ဖြစ်သွားပြီ" text remains inside `InvalidTokenState` body verbatim (V3 SPEC line 1052)
- API route (`B-SPEC-API`)
- Form component / page route (`B-SPEC-UI-FORM`)
- Token TTL logic (no expiry column in current schema)
- Loading state / SubmitError state — handled inline in `FeedbackForm` (B-SPEC-UI-FORM scope)

### NEW directory creation

```bash
mkdir -p "app/r/[token]"
```

(Quote brackets in shell to avoid glob expansion.)

---

## SECTION 3 — CONSTRAINTS

### V3.8 PROTECTIONS PRESERVE

Per V3.7 P1.6 (Tasks 8.7–8.10): **NEW files only, no PRESERVE concerns.**

### Mandatory mitigations

1. **Pattern A2-1 (sed byte-copy) — MANDATORY** — A2-HANDOFF Lesson 9 + Pattern A2-1. This file contains Myanmar Unicode (`မြန်အံ့`, `ကျေးဇူးတင်ပါတယ်ရှင့်`, `Link မှန်ကန်မှု မရှိပါ`, etc.). LLM retyping is FORBIDDEN.
   ```bash
   sed -n '999,1086p' .spec/current/feedback-system/SPEC.md > "app/r/[token]/StatePages.tsx"
   ```
   Verify byte-perfect:
   ```bash
   diff <(sed -n '999,1086p' .spec/current/feedback-system/SPEC.md) "app/r/[token]/StatePages.tsx"
   # Expect EMPTY output
   ```

2. **No new dependencies** — only `React.ReactNode` type from React (already in package.json).

3. **No `console.error` / `console.warn`** — V3.7 P4.4 Item 13 always active.

4. **Server-component compatibility** — file MUST NOT contain `'use client'` directive. Components must be renderable as server components (no hooks, no event handlers, no `window`/`document` references).

### Decision 1 inheritance — 4 components, NOT 5

Strategic Decision 1 (Apr 28, locked): ship 4 components matching V3 SPEC §4.4 verbatim. Reviewer cross-SPEC pass will verify export count = exactly 4 named exports.

### Out-of-bounds files (RED zone reminder)

Per `AGENTS.md`: webhook handlers, pricing calc, auth/middleware, RLS migrations — DO NOT touch. This sub-SPEC has no reason to go near any of them.

---

## SECTION 4 — PRIOR DECISIONS

### A1+A2 lessons inherited

- **Lesson 7** — atomic Write tool save (orchestrator already used for this sub-SPEC; implementor uses for any spec-internal file authoring; **NEVER applies to TypeScript file** — that uses sed byte-copy)
- **Lesson 8** — explicit grep for new identifier names BEFORE create:
  ```bash
  grep -rn "AlreadySubmittedState\|InvalidTokenState\|BookingNotCompleteState\|SuccessState" app/ 2>/dev/null
  # Expect: 0 hits
  ```
- **Lesson 9** — Myanmar Unicode never via LLM retyping. Pattern A2-1 sed byte-copy mandatory (this is the canonical Lesson 9 use case)

### Cross-SPEC contracts

#### Contract B (this sub-SPEC ships) — StatePages exports

This sub-SPEC owns Contract B. Sibling `B-SPEC-UI-FORM` consumes via:
```ts
import { InvalidTokenState, AlreadySubmittedState, BookingNotCompleteState } from './StatePages'
// Plus FeedbackForm.tsx imports SuccessState
import { SuccessState } from './StatePages'
```

**Exports owned (4 named, all default-rendered components, no props):**

```ts
export function AlreadySubmittedState(): JSX.Element
export function InvalidTokenState(): JSX.Element
export function BookingNotCompleteState(): JSX.Element
export function SuccessState(): JSX.Element
```

`StateWrapper` is a private helper (not exported); reviewer verifies it does NOT have an `export` keyword.

### Decisions locked at sub-SPEC author time

1. **No props on any state component** — V3 SPEC §8.8 verbatim. Each component renders fixed copy. Future internationalization or dynamic content is out of Batch B scope.
2. **Inline styles, not Tailwind** — V3 SPEC verbatim choice. Reviewer must NOT flag missing Tailwind classes.
3. **Brand header repeated per state** — by design. Each component is independently mountable; no shared layout file.
4. **No "use client" directive** — components render fine on server (no hooks, no events).

---

## SECTION 5 — TASK BREAKDOWN

### Step 1 — Pre-flight verification

```bash
# Lesson 8 — collision check
ls "app/r" 2>/dev/null && echo "DIR EXISTS — review for collision" || echo "OK clean (will create)"
grep -rn "AlreadySubmittedState\|InvalidTokenState\|BookingNotCompleteState\|SuccessState" app/ 2>/dev/null | grep -v node_modules
# Expect: 0 hits
```

If `app/r/[token]/StatePages.tsx` already exists → HARD STOP, report (Lesson 8 collision protocol).

### Step 2 — Directory create

```bash
mkdir -p "app/r/[token]"
```

### Step 3 — Pattern A2-1 byte-copy (Lesson 9 critical path)

```bash
sed -n '999,1086p' .spec/current/feedback-system/SPEC.md > "app/r/[token]/StatePages.tsx"
```

### Step 4 — Byte-perfect diff verification (Lesson 9 verification gate)

```bash
diff <(sed -n '999,1086p' .spec/current/feedback-system/SPEC.md) "app/r/[token]/StatePages.tsx"
# Expect: EMPTY output (zero diff)
```

If diff non-empty → HARD STOP. Lesson 9 invariant violated.

### Step 5 — Export count audit (Decision 1 verification)

```bash
grep -cE "^export function (AlreadySubmittedState|InvalidTokenState|BookingNotCompleteState|SuccessState)" "app/r/[token]/StatePages.tsx"
# Expect: 4

# Negative check — no ExpiredState
grep -c "ExpiredState" "app/r/[token]/StatePages.tsx"
# Expect: 0

# Negative check — StateWrapper NOT exported
grep -E "^export (function|const) StateWrapper" "app/r/[token]/StatePages.tsx" | wc -l
# Expect: 0
```

### Step 6 — Compile-time verification

```bash
npx tsc --noEmit
# Expect: exit 0
```

### Step 7 — Build verification

```bash
rm -rf .next && npx next build
# Expect: build clean. 2 inherited PayrollClient warnings = baseline.
```

### Step 8 — Myanmar Unicode visual sanity check (Lesson 9 byproduct)

```bash
grep -c "မြန်အံ့" "app/r/[token]/StatePages.tsx"
# Expect: 4 (one per state — brand header in each StateWrapper invocation)

grep -c "ကျေးဇူးတင်ပါတယ်ရှင့်" "app/r/[token]/StatePages.tsx"
# Expect: 2 (AlreadySubmittedState + SuccessState)

grep -c "expire ဖြစ်သွားပြီ" "app/r/[token]/StatePages.tsx"
# Expect: 1 (inside InvalidTokenState — Decision 1 inheritance)
```

If any count differs → HARD STOP. Pattern A2-1 may have miscounted lines OR LLM retyping leaked.

### Step 9 — Commit

```bash
git add "app/r/[token]/StatePages.tsx"
git commit -m "feat(feedback): StatePages 4-component module (Task 8.8)

Sub-Batch B / B-SPEC-UI-STATES. Pattern A2-1 byte-copy from V3 SPEC
§8.8 lines 999-1086. 4 exported state components per Decision 1
(no ExpiredState). Myanmar Unicode preserved byte-perfect.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

### Step 10 — Push to feature branch

```bash
git push origin feature/feedback-batch-b-ui-states
```

Do NOT merge to main. Orchestrator handles merge sequence (UI-STATES merges 2nd, after API).

---

## SECTION 6 — VERIFICATION CRITERIA

### V3.7 P4.4 Batch B 5 ACTIVE items (must all PASS)

| # | Item | Verify |
|---|---|---|
| 1 | Scope | `git diff main --name-only` returns exactly `app/r/[token]/StatePages.tsx` |
| 2 | Deletions | `git diff main --stat` shows 0 deletions |
| 10 | TypeScript | `npx tsc --noEmit` exit 0 |
| 11 | Build | `npx next build` clean (2 inherited PayrollClient warnings = baseline) |
| 13 | No new console.error/warn | `grep -n "console\." "app/r/[token]/StatePages.tsx"` returns 0 hits |

### Sub-SPEC-specific extras

- **Pattern A2-1 verification** — `diff` against SPEC §8.8 lines 999–1086 = EMPTY
- **Decision 1 verification** — exactly 4 exported state components, 0 ExpiredState references
- **Lesson 9 verification** — Myanmar Unicode counts match expected (Step 8)
- **Server-component compatibility** — `grep -c "'use client'" "app/r/[token]/StatePages.tsx"` = 0
- **Private helper** — `grep -E "^function StateWrapper" "app/r/[token]/StatePages.tsx" | wc -l` = 1; `grep -E "^export.*StateWrapper" "app/r/[token]/StatePages.tsx" | wc -l` = 0

---

## SECTION 7 — ACCEPTANCE TEST

### Render check (after merge sequence completes; orchestrator runs)

This sub-SPEC ships components only — they render meaningfully only when `B-SPEC-UI-FORM`'s `page.tsx` mounts them. Standalone unit smoke test:

```bash
# Quick smoke — server-render a state component via tsx
npx tsx -e "
const m = require('./app/r/[token]/StatePages');
console.log('exports:', Object.keys(m).sort().join(', '));
"
# Expect: exports: AlreadySubmittedState, BookingNotCompleteState, InvalidTokenState, SuccessState
```

### Full end-to-end UAT

Performed by `B-SPEC-UI-FORM` acceptance test (browser navigation `/r/INVALID` → InvalidTokenState renders, etc.). This sub-SPEC's components have no independent UAT path.

### V3 SPEC §10.3 UI test scenarios serviced by this sub-SPEC

| Scenario | Component invoked |
|---|---|
| Open invalid token URL | `InvalidTokenState` |
| Refresh after successful submit | `AlreadySubmittedState` |

(Other scenarios — star click, form submit — are `B-SPEC-UI-FORM` scope.)

---

## SECTION 8 — STOP CONDITIONS

Apply all V3.7 P7 stop conditions. Plus sub-SPEC-specific:

| Trigger | Action |
|---|---|
| `app/r/[token]/StatePages.tsx` already exists | HARD STOP. Report. Lesson 8 collision protocol. |
| Pattern A2-1 `diff` non-empty (Step 4) | HARD STOP. Do NOT commit. Lesson 9 invariant violated — re-extract via sed. |
| Step 5 export count ≠ 4 | HARD STOP. Decision 1 violation. Re-extract source range. |
| `ExpiredState` reference detected | HARD STOP. Decision 1 violation. |
| Step 8 Myanmar Unicode counts mismatch | HARD STOP. Lesson 9 violation suspected. Re-extract via sed; do NOT hand-type. |
| `'use client'` directive added | HARD STOP. Server-component contract violated; remove and re-extract. |
| `StateWrapper` exported | HARD STOP. Reviewer cross-SPEC contract Section 4 violated. |
| `npx tsc --noEmit` errors | HARD STOP. Investigate React types. |
| Reviewer Item 1: scope leak | HARD STOP. `git restore` + re-stage. |
| LLM retyping of Myanmar Unicode (any path) | HARD STOP. Lesson 9 absolute prohibition. |
| External merge surprise on `feature/feedback-batch-b-ui-states` | HARD STOP. Verify message + author (A1 Lesson 3). |
| Wrong-paste / off-topic input | HALT and ask (Lesson 6). |

### Reviewer fail-loop budget

3 fix iterations max. After 3 FAILs on the same item → STOP, escalate.

---

End of B-SPEC-UI-STATES v1
