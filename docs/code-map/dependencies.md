# Dependencies and change impact

## Critical flows

```mermaid
flowchart LR
  Auth[AuthGuard + DB User] --> Groups
  Auth --> Pools
  Groups --> Pools
  Pools --> Predictions
  Catalog[Season > Round > Match] --> Pools
  Catalog --> Predictions
  Matches -->|finished transaction| Predictions
  Predictions --> RoundStandings[Pools/Home round standings]
  Push --> Users
  Push --> Groups
  Push --> Pools
```

- Authentication: AuthService creates sessions; SessionsService rotates refresh tokens;
  AuthGuard validates access credentials and reloads the user. Password reset increments
  the user's session version. Changing these paths affects cookie/Bearer compatibility.
- Authorization: `UserRole.Admin` is global only. Group ownership comes exclusively from
  `GroupMember.role`; Pool operations must not infer ownership from `Pool.createdBy` or
  global admin status unless the service explicitly permits it.
- Predictions: `PredictionsService.save` checks PoolMember, enabled PoolRound and
  `getRoundLocks`. A locked round blocks every write. Preserve this before any new
  prediction endpoint.
- Results: MatchesService writes final outcomes in a transaction then calls
  `PredictionsService.evaluateMatch`; reverting a result resets evaluations. Do not
  score provisional `in_progress` matches.
- Football sync: the cron acquires a MongoDB lease, reads only linked unfinished
  Matches from GOAL API, and delegates final results to MatchesService.
- Push: subscriptions are encrypted in PushService. CustomPushService snapshots allowed
  devices, rechecks membership/preference before individual sends, and records outcomes.
  Reminder delivery dedupe is separate in PushDelivery and must remain separate.
- Payment accounts: the account service owns encryption and authorization; callers must
  never decrypt or cache account data.

## External boundaries

- Google Identity token verification: AuthService.
- Brevo HTTP email: PasswordRecoveryService.
- Browser Web Push/VAPID: PushService.
- Vercel invokes the default handler in `main.ts`; its cached Nest app and Mongo client
  are reused within a warm function instance.

## Configuration categories

Configuration is read through ConfigService. Read variable names from the owning file;
do not read or document values. Core categories: MongoDB/CORS/bootstrap, JWT/sessions,
Google, Brevo/frontend recovery URL, VAPID/subscription encryption/cron, payment-account
encryption, Swagger, and optional custom-push global switch.
