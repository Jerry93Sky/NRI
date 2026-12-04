# NRI Platform contributor rules

## Product principles

- Keep the core system independent of any one tabletop RPG ruleset.
- Prefer a simple first-run path and a modular monolith over premature microservices.
- Treat the server as the authority for identity, permissions, dice, and persistent campaign state.
- Do not send secret GM information to clients without permission. Enforce this at APIs, realtime events, and file access, not only in the UI.
- Preserve campaign data across refreshes, reconnects, restarts, and concurrent edits.
- The core product must work without AI services.
- Use original, procedural, or appropriately licensed assets. Track third-party licenses. Do not select a project-wide source license without the owner's decision.
- Do not implement billing or subscriptions in V0.1.

## User-facing features

Develop each feature across four layers together: server behavior, data and permissions, a finished user interface, and automated and visual verification. Use Hearth for the Ruleset Library and Homebrew Studio. Deliver usable controls for authoring rules and preserve the owner's accepted surfaces.

## Engineering rules

- Use strict TypeScript and shared validated contracts at trust boundaries.
- Validate environment configuration at startup; never commit secrets or use production-default credentials.
- Check campaign membership and role on every protected server operation. A campaign role is scoped to that campaign.
- Use transactions for critical multi-record operations and optimistic versions for mutable tabletop objects.
- Keep modules cohesive and avoid duplicated domain rules between REST and realtime entry points.
- Add migrations for schema changes and document operational requirements.
- Keep development configuration explicitly separate from production configuration.
- Document actual implementation and verification status. Never claim tests, security checks, performance, backup restores, or manual acceptance that were not performed.
- Do not add tests or run test suites unless the task asks for tests or verification.
- Do not merge to `main`, force-push, change repository visibility, or publish secrets.

## Scope discipline

V0.1 covers the project foundation and multiplayer tabletop described in `docs/product/V0_1_SCOPE.md`. Later roadmap items are documentation only until their release is explicitly in scope. Do not create placeholder modules or represent stubs as implemented features.

## Change workflow

- Work on `codex/v0-1-foundation-vtt` for V0.1.
- Use focused commits with conventional prefixes where practical.
- Update `README.md`, `README.en.md`, `CHANGELOG.md`, and relevant canonical docs after substantial changes.
- Keep Russian and English project summaries aligned.
- Mark statuses as `PLANNED`, `IN_PROGRESS`, `IMPLEMENTED`, `AUTOMATED_TESTS_PASSED`, `MANUAL_ACCEPTANCE_PENDING`, `ACCEPTED`, or `BLOCKED` only when evidence supports them.

## Definition of Done · Competitive Depth Gate

- Continue the current Product Maturity cycle. Prioritize a complete workflow in an existing tool. Before starting or closing a substantial slice, update the owning row in the [Competitive Feature Matrix](docs/product/COMPETITIVE_FEATURE_MATRIX.md) and its release evidence. Use the matrix's L0–L5 scale separately from delivery status. Only the owner awards `ACCEPTED` for named scenarios on a named build.
- Exercise the entity lifecycle through ordinary controls. Create, visually select, edit, save, reopen, copy, reuse, link, change properties, handle errors, undo, delete or archive, restore and use the result in another module. Record gaps or explain why an operation does not apply. Text-only inventories, technical-only sheets, coordinate-only placement, uneditable maps or links, API-only automation and decorative screens leave the corresponding workflows open.
- Each new vertical slice needs a server model, authorization, persistence, usable UI, integration with existing entities, error recovery, automated verification, visual evidence and a manual acceptance script. Reuse existing verified mechanisms and identify their scope.
- For important operations measure actions, elapsed time, screen changes, technical input, persistence, error correction and unaided completion. Repeat the same task on the previous build and, when feasible, on a named competitor build. Identify input method, start/end state, observer and missing measurements. Only claim regular-use maturity, competitive parity or an advantage to the extent demonstrated.
- Use official sources and available demos in the matrix. Identify core, paid content and third-party extensions, including Homebrew references. Attribute sources and dates. Distinguish reading documentation from completing the workflow. Use external code, art, marks or styling only with the necessary rights.
- Release reports separately cover functional delivery, workflow depth, maturity, benchmark, remaining scenarios, demonstrated advantages and unverified assumptions. Keep the roadmap and matrix linked as priorities change.
- Before delivery fetch origin and review all branches, worktrees, stashes, unpublished commits and differences. Publish useful code, migrations, tests, docs and cleared assets on the project branch. Record patch-equivalent history and excluded private/runtime artifacts. Keep secrets and user data out of GitHub. Follow the existing main and force-push rules.
