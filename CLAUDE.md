# Holistic Health

Health app: nutrition and workout logging, an AI coach, and form check.
Roadmap and architecture: `docs/specs/2026-11-11-roadmap-design.md`. Implementation plans: `docs/plans/`.

## Layout

- `apps/mobile`: Expo SDK 58 app (Expo Router, TypeScript). Read `apps/mobile/AGENTS.md` before touching Expo APIs.
- `apps/web`: Next.js 16 on Vercel. API routes under `src/app/api`, plus public pages.
- `packages/shared`: Zod schemas and types used by both apps.
- `packages/ai`: all Claude calls, prompts, and cost math. No host-specific code.
- `supabase/`: SQL migrations and security tests.

## Commands (from the repo root)

- `npm test`: all unit tests
- `npm run typecheck`: all type checks
- `npm run dev -w @hh/web`: API on http://localhost:3100
- `cd apps/mobile && npx expo run:ios`: build and run the iOS dev client
  - From a script or agent shell, set `LANG=en_US.UTF-8` first. Without a UTF-8 locale, CocoaPods crashes with "Unicode Normalization not appropriate for ASCII-8BIT".
- `cd apps/mobile && npx expo install <package>`: add an Expo or native package at the SDK-compatible version

## Rules

- Every table has row-level security. Every schema change is a migration in `supabase/migrations` with a matching check in `supabase/tests`.
- The mobile app never calls Claude directly. It calls `apps/web`, which verifies the user's Supabase token.
- Claude is called only through `@anthropic-ai/sdk` in `packages/ai`. Every call records tokens and cost in `ai_usage`.
- Secrets live in `.env.local` files and Vercel settings, never in git. Values named `EXPO_PUBLIC_*` ship inside the app, so only public values go there.
- Workspace packages export TypeScript source. Use extensionless relative imports inside them.
- Write the failing test first for logic in `packages/*` and `apps/web/src/lib`.
