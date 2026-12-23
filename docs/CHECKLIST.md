# PRD checklist

How to see each item from the brief's testing list, and what checks it automatically.

| Item | Try it | Automated check |
|---|---|---|
| Sign-up and login | Design something while logged out, then continue. The design survives sign-up | `tests/flow`, `scripts/journey` |
| Configuration and live pricing | Change size, material or quantity on any product page | `tests/engine` |
| Volume discount | Go from 99 to 100 labels. The tier table marks the active row | `tests/engine` |
| Designer print-area limits | Drag any element outward. It stops at the dashed line | `tests/engine`, `tests/flow` |
| Proof versions and approval gate | Ask for changes, send v2, approve it. Files appear for staff only then | `tests/flow`, `scripts/journey` |
| Print files and CSV merge | Order race numbers with a list, approve, then Admin > job > Download all | `tests/flow` |
| Reorder | Account > Reorder on a finished job. Once paid, it skips the proof | `tests/flow`, `scripts/journey` |
| Admin pipeline and download | Admin > Pipeline, open a job, mark it complete | `scripts/journey` |
| Responsive | Every screen works from 375 px up, including the designer | Checked by hand |
| Errors and edge cases | Wrong password, disguised file, oversize label, list with a missing column, someone else's order link | `tests/flow`, `tests/edge`, `scripts/journey`, `scripts/edge` |

## Deliverables

- [x] Public URL https://platen-print.vercel.app on Vercel (separate project in an existing account; the brief asked for a new account, but sign-up needs a second phone number)
- [x] New Supabase project connected (Mumbai). All pages and the full order journey pass on it
- [ ] Customer and admin credentials, from `.env.local`, sent with the submission and not stored in the code
- [x] Database schema documented in `docs/DATABASE.md`
- [x] Source code with comments, tests and a README
