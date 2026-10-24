# Data models

Schemas are Mongoose classes. References are ObjectIds unless noted.

| Collection / schema | Main relationships | Important index / purpose |
| --- | --- | --- |
| `users` / `User` | owns groups; participates in groups/pools | email and optional Google identity; auth version and push preference |
| `authsessions`, `refreshtokens` | User | session + hashed refresh-token lifecycle; TTL expiry |
| `recoveryratelimits` | hashed recovery email/IP bucket | password recovery rate control |
| `groups`, `groupMembers` | Group ↔ User | unique `(groupId,userId)`; `owner` or `member` |
| `pools`, `poolMembers`, `poolRounds`, `poolInvites` | Pool → Group/Season; member and enabled-round joins | unique member/round pairs; invite token lifecycle |
| `sports`, `leagues`, `seasons`, `seasonTeams`, `teams`, `rounds` | catalog hierarchy | unique slugs per parent; `Team.goalApiName` is an optional provider-name alias; unique `(seasonId,teamId)` and round number per season |
| `matches` | Season, Round, home/away Team | unique `(roundId,homeTeamId,awayTeamId)`; global actual score/result |
| `predictions` | Pool, User, Match | unique `(poolId,userId,matchId)`; user choice and evaluated points |
| `pushsubscriptions` | User | unique endpoint hash; encrypted subscription envelope |
| `pushdeliveries` | User, Pool, Round | unique reminder delivery window for daily dedupe |
| `custompushes`, `custompushlimits` | sender User and encrypted-free target snapshot | unique `(actorId,idempotencyKey)`; audit, idempotency, frequency limits |
| `userpaymentaccounts` | User | one encrypted Mexican CLABE account per user |

Pool standings are calculated per round from predictions and global Match results; no
general accumulated-standing schema is present. `PoolRound.enabled` determines which
global Round is available to each pool. `Match` remains global across pools.

Security-sensitive values (refresh-token hashes, encrypted subscriptions, encrypted
CLABE and recovery hashes) are intentionally not returned by public serializers.
