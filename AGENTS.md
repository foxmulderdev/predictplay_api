# AGENTS.md — PredictPlay

> Antes de investigar una funcionalidad, consulta [docs/code-map/index.md](docs/code-map/index.md), lee únicamente los documentos relevantes y confirma las rutas con el código actual.

## 1. Project

PredictPlay is a sports prediction / quiniela application.

Primary stack:

### Frontend
- Angular 21
- TypeScript
- PrimeNG
- SCSS
- Angular Signals

### Backend
- NestJS
- TypeScript
- MongoDB
- Mongoose

The application supports:
- Users
- Groups
- Group memberships
- Quinielas / pools
- Pool memberships
- Sports
- Countries
- Leagues
- Seasons
- Teams
- Teams by season
- Rounds / jornadas
- Matches
- Predictions
- User results
- Rankings

Main hierarchy:

User
→ Group
→ Pool
→ Season
→ Round
→ Match
→ Prediction

Example:

PredictPlay
→ Los Compadres
→ Apertura 2026
→ Jornada 10
→ América vs Tigres
→ User prediction

---

# 2. PRIMARY AGENT RULE

Use the minimum amount of context, tokens, file reads, commands, and output necessary to complete the requested task correctly.

Do not explore the repository unnecessarily.
Do not read files "just in case".
Do not inspect unrelated modules.
Do not repeat information already available in the current context.
Prefer targeted searches over opening large files.
Prefer editing known files directly when their location and purpose are already clear.

---

# 3. Context Budget

Context usage is a hard resource constraint.

## Target

Keep context usage below 75%.

Avoid loading:
- Entire directories
- Large generated files
- Lock files
- Build output
- node_modules
- Coverage output
- Large JSON files
- Unrelated source files
- Complete logs when a relevant excerpt is sufficient

When investigating code:

1. Search for the exact symbol, component, route, service, schema, DTO, or method.
2. Read the smallest relevant section.
3. Follow imports only when required.
4. Stop exploring as soon as enough information is available.

Do not repeatedly reopen files already understood.

---

# 4. 75% Context Handoff

When context usage approaches or reaches 75%, DO NOT continue consuming the current context unnecessarily.

Immediately prepare a compact continuation handoff.

The handoff must contain only:
- Current objective
- What has already been completed
- Files modified
- Important architectural decisions
- Relevant commands or errors
- Remaining work
- Exact recommended next action

Do NOT include:
- Long conversation history
- Full source files
- Unrelated decisions
- Repeated explanations
- Large diffs

Preferred format:

## PREDICTPLAY HANDOFF

Objective:
<one or two sentences>

Completed:
- ...
- ...

Modified:
- path/file.ts
- path/file.html

Decisions:
- ...

Remaining:
- ...

Next:
<exact next action>

After producing the handoff, start a new session automatically if the current Codex environment supports session creation/continuation.

The new session must start with the compact handoff as its initial project context so work can continue with a fresh context window.

If automatic session creation is unavailable, stop further implementation and surface the handoff so it can be used immediately in a new session.

Do not continue performing substantial work beyond the 75% threshold.

---

# 5. Package Installation — PROHIBITED

NEVER install, download, upgrade, downgrade, remove, or modify packages unless the user explicitly requests it.

Do not execute:

npm install
npm i
npm update
npm uninstall
npm ci
npx commands that download packages
pnpm install
pnpm add
pnpm update
yarn
yarn add
bun install

Do not modify package versions proactively.

Do not modify:
- package-lock.json
- yarn.lock
- pnpm-lock.yaml

unless explicitly required by the user.

If a required package is missing:
1. Do not install it.
2. Implement everything possible without it.
3. Tell the user which package would be required.

Prefer existing dependencies.

---

# 6. Tests — DO NOT EXECUTE

Do NOT execute tests unless the user explicitly requests them.

Do not automatically run:
- npm test
- ng test
- jest
- vitest
- playwright test
- cypress
- e2e tests
- integration tests
- unit tests

Tests may be created or modified when required by the task, but they must not be executed unless explicitly requested.

Do not spend context investigating unrelated failing tests.

---

# 7. Builds and Expensive Commands

Do not automatically run builds or expensive validation commands.

Avoid unless explicitly requested or strictly necessary:
- ng build
- nest build
- npm run build
- full-project lint
- full-project type checking
- Docker builds
- large database operations

Prefer static reasoning and targeted inspection.

If validation is useful, prefer the smallest available command affecting only the modified area.

Never use validation as an excuse to install dependencies.

---

# 8. Angular 21 Rules

Use modern Angular 21 patterns.

Prefer:
- Standalone components
- Signals
- computed()
- effect() only when appropriate
- inject()
- signal inputs when appropriate
- Reactive Forms
- Typed Forms
- OnPush
- Lazy loading
- Functional guards/interceptors when appropriate
- Modern Angular control flow

Use:
- @if
- @for
- @switch

instead of introducing legacy structural directives into new code.

Avoid unnecessary manual subscriptions.

Prefer:
- signals
- async pipe
- toSignal()

when appropriate.

Do not introduce NgModules unless required by an existing architecture or dependency.

Keep components small.
Business logic should not live in templates.

---

# 9. PrimeNG

PrimeNG is the primary UI component library.

Reuse existing PrimeNG components before creating equivalent infrastructure.

However:
Do not make the application look like stock PrimeNG.

PredictPlay has its own visual identity.

Visual direction:
- Modern
- Minimal
- Sports-oriented
- Dark-first
- Responsive
- Mobile-friendly

Brand:
PredictPlay

Tagline:
"Pon a prueba tu intuición."

Use the project's design tokens rather than scattering colors throughout components.

Primary visual direction:
- Dark navy backgrounds
- Electric/bright green accent
- White primary text
- Muted secondary text
- Minimal gold accents for winners/trophies

---

# 10. Angular Structure

Prefer feature-oriented organization.

Example:

src/app/

core/
shared/
features/

features/
  auth/
  home/
  groups/
  pools/
  leagues/
  seasons/
  teams/
  rounds/
  matches/
  predictions/
  rankings/
  profile/

Do not create unnecessary abstractions.
Do not create generic wrappers around PrimeNG unless there is actual reuse.

---

# 11. NestJS Rules

Use modular NestJS architecture.

Prefer:

modules/
  auth/
  users/
  sports/
  countries/
  leagues/
  seasons/
  teams/
  rounds/
  matches/
  groups/
  pools/
  predictions/
  rankings/

Each feature may contain:
- controller
- service
- schema
- dto
- interfaces/types

Controllers must remain thin.
Business logic belongs in services.
Database concerns belong in the appropriate persistence/schema layer.

Use dependency injection.
Use DTO validation.
Avoid `any`.
Use enums/types for domain concepts.

---

# 12. MongoDB Rules

Primary database:
MongoDB + Mongoose.

Main collections:

sports
countries
leagues
seasons
teams
seasonTeams
rounds
matches

users
groups
groupMembers

pools
poolMembers

predictions

userRoundResults
poolStandings

Do not create giant nested documents containing the entire domain.
Prefer references between major entities.
Do not duplicate sports entities unnecessarily.

Example:

Team
Tigres UANL

must exist once.

Its participation in a season is represented through seasonTeams.

Match results exist once in matches.
They must not be duplicated for every pool.

---

# 13. Groups vs Pools

These concepts MUST remain separate.

## Group

Persistent social container.

Example:
Los Compadres

Members join the group once.

## Pool

A prediction competition created inside a group.

Example:

Los Compadres
→ Apertura 2026

When another pool is created:

Los Compadres
→ Mundial 2026

existing group members can see that pool as available.

Group membership does NOT necessarily mean pool participation.

Pool participation is represented separately through poolMembers.

---

# 14. Predictions

A prediction belongs to:

poolId
userId
matchId

A user may predict differently for the same match in different pools.

Required conceptual unique index:

poolId + userId + matchId

Do not model predictions only as:

userId + matchId

because that would prevent independent predictions between pools.

---

# 15. Results

Actual match results belong to matches.

User prediction results belong to predictions.

Derived round summaries may be stored in:
userRoundResults

Overall pool standings may be stored in:
poolStandings

Do not confuse match result with user prediction result.

---

# 16. Naming

Code identifiers should be in English.

Examples:
- Group
- GroupMember
- Pool
- PoolMember
- Prediction
- Round
- Match
- Season
- League
- Team

UI text may be Spanish.

Example:

Code: round
UI: Jornada

Code: pool
UI: Quiniela

Code: group
UI: Grupo

---

# 17. Changes

When implementing a task:

1. Identify the smallest affected area.
2. Inspect only necessary files.
3. Reuse existing architecture.
4. Make the smallest coherent change.
5. Do not refactor unrelated code.
6. Do not rename unrelated files.
7. Do not format unrelated files.
8. Do not introduce dependencies without approval.

Preserve existing behavior unless the request explicitly changes it.

---

# 18. Git

Keep diffs small.

Do not modify unrelated files.
Do not create commits unless explicitly requested.
Do not push unless explicitly requested.
Do not create branches unless explicitly requested.
Never rewrite Git history unless explicitly requested.

---

# 19. Generated Files

Do not inspect or modify generated files unless required.

Ignore:
- node_modules/
- dist/
- coverage/
- .angular/
- .cache/
- *.log

Avoid reading lock files unless dependency analysis specifically requires them.

---

# 20. Communication

Keep responses concise.

Do not explain obvious code changes at length.

After completing a normal task, report primarily:
- What changed
- Files changed
- Anything requiring user attention

Do not paste large source files into the response unless requested.
Do not produce verbose summaries.

---

# 21. Decision Making

When multiple valid implementations exist:

1. Prefer the simplest.
2. Prefer existing project patterns.
3. Prefer fewer files.
4. Prefer fewer dependencies.
5. Prefer less code.
6. Prefer lower context consumption.
7. Prefer maintainability over clever abstractions.

Do not ask the user questions when the answer can be safely inferred from existing architecture.

Ask only when the decision materially changes product behavior or architecture.

---

# 22. Documentation Lookup

When documentation tools or MCP servers are available:

Prefer authoritative and version-appropriate documentation.

For Angular questions:
prefer Angular 21 documentation/tools.

For NestJS:
prefer official NestJS documentation.

For MongoDB:
prefer official MongoDB documentation.

For PrimeNG:
prefer documentation matching the installed project version.

Do not research APIs already clearly established by the repository.

Documentation lookup must also respect the minimum-context rule.

---

# 23. Final Checklist

Before finishing a task verify mentally:

- Did I modify only what was necessary?
- Did I avoid installing packages?
- Did I avoid running tests?
- Did I avoid unnecessary builds?
- Did I avoid unrelated refactors?
- Did I use modern Angular 21 patterns?
- Did I preserve NestJS module boundaries?
- Did I preserve the Group → Pool distinction?
- Did I avoid unnecessary context usage?
- Is context still below the handoff threshold?

If context is at or above 75%, perform the PREDICTPLAY HANDOFF procedure instead of continuing substantial work.
