# Everdoor project state — 2026-12-03

## Snapshot

- Repository: `Jerry93Sky/NRI`; local checkout `C:\Users\Admin\Desktop\DND`.
- Integration branch: `codex/v0-1-foundation-vtt` at `ba6ec457e87ebaa3482eec9425703daf886838d2`.
- `main`: `de31738af620359f59cd49baf2e3064c634bd9ee`; no release branch or tag is used for this cycle.
- Draft PR #1 is **open, draft, unmerged**, base `main`, head `ba6ec45` at audit time.
- PR #2 (V0.3 Character Core), PR #3 (integration hardening), and PR #4 (V0.3 Character Persistence) are closed as merged into the integration branch. PR #4 integration is commit `ba6ec45`; it was fast-forwarded from a direct child of base `552783d` after CI #226 passed.
- CI #225 passed on `552783d`; CI #226 passed on the proposed `ba6ec45` integration (73 recorded job steps, with failure-diagnostics preservation skipped because the run succeeded).
- The prior local texture lifecycle commit `0186064` is an ancestor of the current head; CI #188 passed for that exact commit.
- At audit time the worktree was clean after the PR #4 fast-forward, with 24 tracked SQL migrations through `0023_character_persistence`. The current LOS working tree adds migrations `0024_scene_visibility` and `0025_scene_vision_bounds`; they are not yet committed.

## Release status

| Release | Status | Evidence and remaining boundary |
| --- | --- | --- |
| V0.1.1 foundation | `IN_PROGRESS` | [Final readiness](../../releases/V0.1.1_FINAL_READINESS.md) retains the GPU profile, deployment, restore, Windows recovery and owner-session gates. The owner has not performed the remaining target-environment session. |
| V0.2 Tactical Tabletop | `IN_PROGRESS` | Geometry and movement are implemented. LOS is partially connected to Player snapshots, events, initiative, pointers and direct media access; local PostgreSQL scenarios passed. Exploration/fog, partial map delivery, lighting, Player door commands, exact-head CI and full acceptance remain. See [implementation plan](../../releases/V0.2_IMPLEMENTATION_PLAN.md). |
| V0.3 Character Studio | `IN_PROGRESS` | Core schema contracts/packages and persistence/admission APIs are integrated and passed CI. Character authoring UI, campaign sheet edits, token link, realtime sheet updates and broader acceptance remain. See [PR 01](../../releases/V0.3_PR_01_RESULT.md) and [PR 02](../../releases/V0.3_PR_02_RESULT.md). |
| EVERDOOR Product Experience | `DESIGN_COMPLETE` / implementation partial | Brand and screen designs exist. The current React `App.tsx` still combines many application flows; a finished Campaign Doors/Lobby experience is not evidenced. |

## Next execution point

Continue V0.2 PR 3: review and publish the current server-authoritative line-of-sight projection, then complete exact-head CI and browser coverage. Preserve V0.1.1 acceptance gates. Do not expose hidden geometry or entities to Players to simplify rendering.

## Authority and limitations

This snapshot is an audit of repository and GitHub state on 2026-12-03. It is not owner acceptance, a security clearance, a release, or evidence that local runtime profiles were repeated during this audit. Historical measured results remain attributed to their original reports and hardware.
