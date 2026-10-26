# Endpoints

All routes below are prefixed `/api`. `Auth` means `AuthGuard`; `Admin` means
`AuthGuard` plus global `AdminGuard`; owner and membership checks are in services.

## Public / auth

| Method | Route | Guard / service |
| --- | --- | --- |
| GET | `/` | AppController |
| POST | `/auth/forgot-password`, `/auth/reset-password` | PasswordRecoveryService |
| POST | `/auth/register`, `/auth/login`, `/auth/google`, `/auth/logout`, `/auth/refresh` | CookieOriginGuard; AuthService |
| GET | `/auth/me` | Auth; AuthService |

## Groups, pools and predictions

| Method | Route | Service |
| --- | --- | --- |
| POST / GET | `/groups`, `/groups/join` | GroupsService |
| GET | `/groups/:id`, `/groups/:id/members` | GroupsService (owner controls member listing) |
| POST / GET | `/groups/:groupId/pools` | PoolsService |
| GET / PATCH | `/pools/:id`, `/pools/:poolId/status` | PoolsService |
| POST / GET | `/pools/:id/join`, `/pools/:id/members` | PoolsService |
| GET | `/pools/:poolId/standings`, `/pools/:poolId/rounds`, `/pools/:poolId/rounds/:roundId/standings` | PoolsService |
| POST / DELETE | `/pools/:poolId/rounds/:roundId` | PoolsService |
| POST | `/pools/:poolId/invite` | PoolInvitesService |
| GET / POST | `/invites/:token`, `/invites/:token/accept` | PoolInvitesService; accept is Auth |
| GET / PUT | `/pools/:poolId/predictions`, `/pools/:poolId/matches/:matchId/prediction` | PredictionsService |
| GET | `/home` | HomeService; Auth |

## Catalog and matches

All catalog reads require Auth; writes are Admin. Each has standard list/detail/create/update
as implemented by its controller: `/sports`, `/leagues`, `/teams`, `/seasons`, `/rounds`.
Season team routes are `/seasons/:id/teams`; round list/create is `/seasons/:seasonId/rounds`.
Match reads are Auth: `/rounds/:roundId/matches`, `/matches/:id`; the administrative season/team query is
`/seasons/:seasonId/matches?teamId=:teamId`. Match creation and updates,
including `/matches/:id/status`, `/matches/:id/result`, and `/matches/:id/result/reset`, are Admin.

## Push and payment accounts

| Method | Route | Guard / service |
| --- | --- | --- |
| GET / PATCH | `/push/preferences` | Auth; PushService |
| POST / DELETE | `/push/subscriptions` | Auth; PushService |
| GET / POST | `/pools/:poolId/push/participants`, `/pools/:poolId/participants/:userId/push-test` | Auth; PushService (admin/owner check) |
| GET | `/push/custom/recipients`, `/push/custom/pools/:poolId/recipients`, `/push/custom/:id` | Auth; CustomPushService |
| POST | `/push/custom` | Auth; CustomPushService; confirmation/idempotency/rate limits |
| GET / PUT / DELETE | `/profile/payment-account` | Auth; PaymentAccountsService; group owner required |
| GET | `/pools/:poolId/payment-account` | Auth; Pool membership required |

## Internal jobs

| Method | Route | Guard / service |
| --- | --- | --- |
| POST | `/internal/matches/sync-started` | PushCronGuard; initializes scheduled matches at kickoff |
| POST | `/internal/push/pending-predictions` | PushCronGuard; PushService reminders |
| GET | `/cron/football-sync` | FootballSyncCronGuard; GOAL API result synchronization |
| POST | `/admin/football-sync` | no guard; manually runs the same GOAL API synchronization |

`PushCronGuard` expects the existing cron secret as a Bearer credential. Swagger is
available at `/api/docs` only when enabled by configuration.
