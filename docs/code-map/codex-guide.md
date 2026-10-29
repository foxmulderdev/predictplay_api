# Codex navigation guide

1. Open [index.md](index.md), choose one feature row, then read only its files from
   [modules.md](modules.md) and any linked flow in [dependencies.md](dependencies.md).
2. Confirm live paths before editing: `rg -n "Symbol|route" src` and
   `rg --files src/<feature>`.
3. Trace controller → service → injected models/other services. Open DTO/schema only
   when changing input, response, persistence, validation, or index behavior.
4. Before shared-flow edits, search callers: `rg -n "methodName" src`.
5. Do not inspect `.env`, generated directories, lockfiles, or `node_modules` for normal
   feature work. Use `package.json`, `main.ts`, and module files for configuration shape.

## Task → first files

| Task | First read |
| --- | --- |
| Login, token, cookies, Google | `auth.controller.ts`, `auth.service.ts`, `sessions.service.ts`, guards |
| Password email | `password-recovery.service.ts`, `users.service.ts` |
| Owner/member access | `groups.service.ts`, `group-member.schema.ts`, target service |
| Pool lifecycle/ranking | `pools.service.ts`, pool schemas, `round-lock.utils.ts` |
| Prediction or result | `predictions.service.ts`, `matches.service.ts`, Match/Prediction schemas |
| Push/reminders/custom send | `push.service.ts`, `custom-push.service.ts`, Push schemas |
| Payment account | `payment-accounts.service.ts`, account schema |
| Deploy/CORS/Swagger | `main.ts`, `app.module.ts`, `vercel.json` |

## Incremental maintenance

- New route: update the relevant table in `endpoints.md` and feature row in `modules.md`.
- New schema/index: update its row in `data-models.md`.
- New cross-module call or security boundary: update only its bullet in `dependencies.md`.
- New top-level feature: add it to `index.md`, then create a compact row in the other
  relevant documents. Do not regenerate the map or record every internal call.
- If a documented path no longer exists, correct the map in the same change after an
  `rg --files` check.
