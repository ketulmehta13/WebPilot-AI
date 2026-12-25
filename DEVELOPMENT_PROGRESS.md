# Development progress

The repository was empty when this architecture was adopted, so nothing was migrated.

| Phase | Scope | Status |
|---|---|---|
| 1 | Next.js foundation, MongoDB models and indexes, authentication, user API | Done |
| 2 | Task, workflow, approval, analytics APIs; signed agent callbacks | In progress |
| 3 | Python agent engine: queue, LangGraph agents, Playwright, signed events | Not started |
| 4 | Dashboard UI and live updates | Not started |
| 5 | End-to-end verification, Docker, deployment docs | Not started |

## Phase 1

- Next.js 16 App Router (JavaScript), Tailwind v4, shadcn/ui.
- Cached Mongoose connection for serverless, 13 models, `npm run db:indexes` for production indexes.
- Sessions: random token in an HTTP-only cookie, only its HMAC in MongoDB; scrypt password hashes.
- Every API route goes through `lib/route.js`: origin check, auth, rate limit, Zod validation, error mapping.
- Tests: 9 passing against a real `mongod` (`npm test`). Build and lint clean.
