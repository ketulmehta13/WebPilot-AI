# QA progress

Where the clean-up and test work stands, so a new session can continue. The result is in [qa-report.md](qa-report.md), every problem in [qa-findings.md](qa-findings.md).

| Step | State |
| --- | --- |
| 1. Inventory | DONE (below) |
| 2. Remove duplicates | DONE |
| 3. Main action placement | DONE |
| 4. Responsive layout | DONE |
| 5. Browser check, light and dark | IN PROGRESS |
| 6. Tests on every browser, twice in a row | IN PROGRESS |
| 7. Final checks and report | TODO |

## Run the tests

`npm test` runs the unit and component tests. The browser tests (`tests/e2e`, `playwright.config.mjs`) are kept on the developer's machine and are not in the repository:

```
NEXT_PUBLIC_APP_URL=http://localhost:3200 npm run build
npx playwright test --project=chromium      # or firefox, webkit, mobile, tablet, visual
```

They start their own database, a mock engine and the built app. Run one browser at a time: several at once need more than 16 GB of memory, and pages then time out.

## Routes

| Route | Layout | Main component |
| --- | --- | --- |
| `/` | none | `app/(marketing)/page.jsx`, `marketing/flight-plan` |
| `/login`, `/register`, `/forgot-password` | `(auth)`: sends signed-in people to the dashboard | `shared/auth-form`, `shared/account-forms` |
| `/reset-password`, `/verify-email` | `(account)`: for everybody | `shared/account-forms` |
| `/dashboard` | `dashboard`: needs a session | `dashboard/overview` |
| `/dashboard/command` | `dashboard` | `tasks/composer` |
| `/dashboard/browser` | `dashboard` | `browser/session-grid` |
| `/dashboard/history` | `dashboard` | `tasks/history` |
| `/dashboard/tasks/[id]` | `dashboard` | `tasks/task-view` |
| `/dashboard/workflows` | `dashboard` | `workflows/workflows` |
| `/dashboard/analytics` | `dashboard` | `dashboard/analytics` |
| `/dashboard/settings` | `dashboard` | `dashboard/settings` |
| any other address, any crash | root | `app/not-found.jsx`, `app/error.jsx` |

## Shared components

- Shell: `layout/app-shell` (sidebar, rail, drawer, top bar), `layout/profile-menu`, `layout/realtime`.
- Page building blocks: `shared/states` (header, empty, error, loading, pager), `shared/stat-cards`, `shared/date-time`, `shared/avatar`, `shared/logo`, `shared/theme-toggle`, `shared/backdrop`.
- Forms: `shared/field`, `shared/icon-input`, `shared/auth-frame`, `shared/auth-form`, `shared/account-forms`.
- Tasks: `tasks/task-list`, `tasks/status`, `tasks/approval-card`, `tasks/event-log`, `tasks/result-view`, `tasks/changes-view`, `browser/viewport`, `agents/route-line`.
- Base controls: `components/ui/*` (shadcn/ui).

## Buttons that start a task

| Place | Button | Style |
| --- | --- | --- |
| Sidebar, all pages | New task | navigation item |
| Overview, page header | New task | primary, one |
| Overview without tasks | New task, inside the empty state | primary, one, none in the header |
| New task page | Start task | primary, one |
| Browsers and History without tasks | Start your first task | primary, one |
| Finished task | New task, and Run again | primary, secondary |
| Workflow card | Run | small, secondary |
| Top bar, Analytics, Settings, running task | none | |
