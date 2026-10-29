# Modules

| Feature | Controller(s) | Service(s) | DTO / schema location | Key dependencies |
| --- | --- | --- | --- | --- |
| Auth | `auth/auth.controller.ts` | `auth.service`, `sessions.service`, `password-recovery.service` | `auth/dto`, `session.schema.ts`, `recovery-rate-limit.schema.ts` | Users, JWT, Mongo transactions, Google, Brevo |
| Users | — | `users.service.ts` | `users/schemas/user.schema.ts` | Auth, Push |
| Groups | `groups.controller.ts` | `groups.service.ts` | `groups/dto`, `groups/schemas` | Push; group owners gate pool actions |
| Pools | `pools.controller.ts`, `pool-invites.controller.ts` | `pools.service.ts`, `pool-invites.service.ts` | `pools/dto`, `pools/schemas` | Groups, Seasons, Predictions, Matches |
| Catalog | sport/league/season/team/round controllers | corresponding services | each feature's `dto/` and `schemas/` | parent catalog services; Seasons owns SeasonTeam |
| Matches | `matches.controller.ts`, `matches-sync.controller.ts` | `matches.service.ts` | `matches/dto`, `match.schema.ts` | Predictions, Rounds, Seasons, Teams |
| Football sync | `football-sync.controller.ts` | `football-sync.service.ts`, `goal-api.service.ts` | `football-sync/schemas` | Matches; GOAL API; CRON_SECRET |
| Predictions | `predictions.controller.ts` | `predictions.service.ts` | `save-prediction.dto.ts`, `prediction.schema.ts` | Pool membership, PoolRound, Match locking |
| Home | `home.controller.ts` | `home.service.ts` | no own schema | Pools, pool/round/match/prediction models |
| Push | `push.controller.ts`, `custom-push.controller.ts` | `push.service.ts`, `custom-push.service.ts` | `push/dto`, `push/schemas` | Users, groups, pools, catalog; Web Push |
| Payment accounts | `payment-accounts.controller.ts` | `payment-accounts.service.ts` | `put-payment-account.dto.ts`, `user-payment-account.schema.ts` | GroupMember, PoolMember, Pool |

`AppModule` imports every row above. `AuthModule` exports `AuthGuard` and
`AdminGuard`; `PushModule` exports `PushService`; `Groups`, `Pools`, `Seasons`,
`Matches`, `Predictions`, and catalog modules export their domain services where
needed.

Shared helpers: `src/common/catalog.utils.ts`, `src/common/match-outcome.ts`, and
`src/rounds/round-lock.utils.ts`. Guards live in `src/auth/guards/`; cookie Origin
validation is `src/auth/cookie-origin.guard.ts`; cron authorization is owned by
the Push and Football Sync modules.
