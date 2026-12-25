# QA findings

Every problem found while cleaning up and testing, and what was done. "Test" names the check that now guards it.

## Bugs that people could run into

| Problem | Cause | Fix | Test |
| --- | --- | --- | --- |
| Signing out sometimes opened the sign-in page instead of the landing page | A request still under way was answered with 401 and its redirect won | Such answers are ignored once signing out has started (`lib/api.js`) | `shell`: account menu |
| A click on a link of the sign-in pages right after loading was sometimes lost (3 of 355) | The router dropped the navigation while the same link was being prefetched | No prefetching on these pages | `auth`: forgot password |
| Firefox logged a security policy error on every page with a form | The validation library tries `eval`, which the policy forbids | That mode is switched off (`lib/validations/common.js`) | all, no console errors |
| Hidden charts could be reached with the keyboard | The chart library makes its drawing focusable | Switched off; the table under each chart holds the same numbers | `pages`: accessible |
| The account button had a name that did not match what it shows | `aria-label` on a button with visible initials | Hidden text instead of the label | `pages`: accessible |
| Links under "Pages used" were 17 px high on touch screens | Plain text links | 44 px on touch screens | `pages`: touch |
| Text in green, amber and red was too pale to read on light panels | One colour used for both fills and text | Separate text colours for each tone | `pages`: accessible |
| Long titles pushed the page wider than the screen | Flex children could not shrink | `min-w-0` where titles sit | `pages`: every size |
| A tapped field zoomed the page on iPhones | Text in fields was smaller than 16 px | 16 px on small screens | none, read in the code |
| "The AI provider returned an error" when it was never reached | Connection and DNS problems had no message of their own | The message names the cause (`python-agent/app/services/llm.py`) | engine: unreachable providers |
| Crash traces in the engine log after a site hung up | Closing a connection twice | Caught in the proxy | engine: connection closed early |

## Duplicates and conflicts

| Problem | Fix |
| --- | --- |
| Two task forms, on Overview and on New task | Only New task has one |
| "New task" in the sidebar, the top bar and the page at the same time | One main button per page, see phase 9 in [DEVELOPMENT_PROGRESS.md](../DEVELOPMENT_PROGRESS.md) |
| Two theme files and a second set of colours | One list of colours in `app/globals.css` |
| Several versions of status badges, empty states, page headers, stat cards and dates | One of each in `components/shared` and `components/ui` |
| Unused base controls: alert, alert dialog, card, separator, tabs, tooltip | Deleted |

## Mistakes in the tests themselves

| Test | Mistake |
| --- | --- |
| Taken address | The test database had no unique index. It now gets its indexes from `npm run db:indexes`, as production does |
| Task page | The seeded events lacked a status, which the engine always sends |
| Provider setting | The label also matched the section title |
| Analytics, last 7 days | Expected 5 completed tasks where the data has 4 |
| Loading and error states | The failure the test causes was counted as an error |

## Limits

- History has no date filter: the list API has no date parameter, and API changes were out of scope.
- Dropdown menus stay small menus on phones; dialogs fill the screen.
