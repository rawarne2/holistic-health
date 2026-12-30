# Holistic Health

Health app: nutrition and workout logging, an AI coach, and form check.
Roadmap and architecture: `docs/specs/2026-11-11-roadmap-design.md`. Implementation plans: `docs/plans/`.
Launch-only work goes in `docs/pre-release-checklist.md`.
`docs/` is a separate local-only git repo (no remote, never pushed) and is gitignored here. Every worktree reaches it through a `docs` link, so read `docs/STATUS.md` first and commit docs changes inside it with `git -C docs`.

## Layout

- `apps/mobile`: Expo SDK 58 app (Expo Router, TypeScript). Read `apps/mobile/AGENTS.md` before touching Expo APIs.
- `apps/web`: Next.js 16 on Vercel. API routes under `src/app/api`, plus public pages.
- `packages/shared`: Zod schemas and types used by both apps.
- `packages/ai`: all AI model calls, prompts, and cost math. One file per provider in `src/providers` (Gemini is the default for captures, Claude is kept; the coach runs on Ollama). No host-specific code.
- `supabase/`: SQL migrations and security tests.

## Commands (from the repo root)

- `npm test`: all unit tests
- `npm run typecheck`: all type checks
- `npm run dev -w @hh/web`: API on http://localhost:3100
- `cd apps/mobile && npx expo run:ios`: build and run the iOS dev client
  - From a script or agent shell, set `LANG=en_US.UTF-8` first. Without a UTF-8 locale, CocoaPods crashes with "Unicode Normalization not appropriate for ASCII-8BIT".
- `cd apps/mobile && npx expo install <package>`: add an Expo or native package at the SDK-compatible version
- `cd apps/mobile && npx expo start --dev-client`: start the JavaScript bundler for an already-built dev client

## Toolchain

- Expo SDK 58 needs Xcode 26.4 or newer, which needs macOS Tahoe 26.2 or newer. On Xcode 26.3 the build fails inside `expo-modules-jsi` with a Swift concurrency error. Last verified with Xcode 27.2 on macOS 27.3.
- The mobile app is native-only (`platforms` in `apps/mobile/app.json` lists iOS and Android). Do not open the bundler's address (localhost:8081) in a web browser: Expo then tries to render the app as a website and the bundler crashes with "window is not defined".

## Rules

- Every table has row-level security. Every schema change is a migration in `supabase/migrations` with a matching check in `supabase/tests`.
- The mobile app never calls an AI model directly. It calls `apps/web`, which verifies the user's Supabase token.
- AI models are called only from `packages/ai`, through the provider's official SDK. `AI_PROVIDER` in `apps/web/.env.local` picks `gemini` (default) or `claude` for captures. Every call records tokens and list-price cost in `ai_usage`.
- Every AI call except the coach's goes through `callWithinBudget` (`apps/web/src/lib/ai-budget.ts`, limit `AI_DAILY_CALLS`), which counts it in `ai_usage` before it is made. A new kind of call needs its name in `BudgetedRoute` and in the database function `reserve_ai_call`. The coach is never limited there: its safety check must always run.
- The Gemini key in `apps/web/.env.local` is on the free tier with no billing. The cost in `ai_usage` is list price, not a charge, and bulk Gemini calls (measurement scripts, seeding) must stay inside free-tier rate limits.
- The coach runs on Ollama on this Mac, never on Gemini: `OLLAMA_HOST` (blank is `http://localhost:11434`) and `OLLAMA_COACH_MODEL` (blank is `gemma4:12b-mlx`) in `apps/web/.env.local`. The consent screen says so: another computer or a hosted model needs new consent text and asking again.
- Coach safety is app code in `packages/ai` (`coach-safety.ts` before the model, `coach-check.ts` after it), each backed by a second look from the model. Change a rule, a prompt or the model only with `npx tsx packages/ai/scripts/coach-eval.ts` run afterwards: every safety case must pass. `coach-checks.ts messages` and `coach-checks.ts reviews` are quicker measurements.
- The workout plan is never changed because of nutrition data together with how someone answered a prompt (patent rule).
- Sign-in is email + password for now. Emailed codes need a custom Supabase email template (a paid feature); codes and Sign in with Apple are launch work.
- Secrets live in `.env.local` files and Vercel settings, never in git. Values named `EXPO_PUBLIC_*` ship inside the app, so only public values go there.
- Workspace packages export TypeScript source. Use extensionless relative imports inside them.
- Write the failing test first for logic in `packages/*` and `apps/web/src/lib`.
