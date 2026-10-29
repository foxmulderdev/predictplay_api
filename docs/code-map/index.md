# PredictPlay backend map

NestJS 12 + TypeScript/ESM + Mongoose. `src/main.ts` is both the local bootstrap
and the cached Vercel handler. All API routes use `/api`; `AppModule` composes the
feature modules and provides MongoDB through `ConfigService`.

Start here, then read only the linked page that matches the task:

- [Modules](modules.md): module ownership and primary files.
- [Endpoints](endpoints.md): existing HTTP surface and guards.
- [Data models](data-models.md): MongoDB collections, references and indexes.
- [Dependencies](dependencies.md): high-risk flows and shared services.
- [Codex guide](codex-guide.md): low-context navigation procedure.

## Feature index

| Task area | Start files |
| --- | --- |
| Bootstrap, CORS, Swagger, Vercel | `src/main.ts`, `src/app.module.ts`, `vercel.json` |
| Auth, Google, cookies, sessions | `src/auth/` |
| Password recovery and Brevo | `src/auth/password-recovery.service.ts` |
| Users and public identity | `src/users/` |
| Groups and owners | `src/groups/` |
| Pools, members, rounds, invites, standings | `src/pools/` |
| Sports catalog | `src/sports/`, `src/leagues/`, `src/seasons/`, `src/teams/`, `src/rounds/` |
| Matches/results/start state | `src/matches/` |
| Prediction writes/evaluation | `src/predictions/` |
| Home aggregation/champion | `src/home/` |
| Web Push/reminders/custom messages | `src/push/` |
| Payment accounts | `src/payment-accounts/` |

No API-Football module or synchronization endpoint exists in the current source.

## Update rule

When a task changes an endpoint, model, module relationship, or critical flow,
update only the matching heading in this directory and confirm paths with `rg`.
