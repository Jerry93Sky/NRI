# Integration plan — 2026-12-03

## Git topology observed

- `main` remains `de31738`; it is not the active integration target.
- `codex/v0-1-foundation-vtt` is the integration branch. Its current head `ba6ec45` contains V0.1.1, V0.2 PR 1–2, hardening, V0.3 Character Core and Character Persistence.
- PR #2 and #3 have already merged into the integration branch. PR #4 was based exactly on `552783d`, passed CI #226, and has now been integrated as a fast-forward to `ba6ec45`.
- PR #1 stays open, draft and unmerged against `main`. No default-branch change, force push, branch deletion or release tag is authorized.
- `feature/v0-3-character-core`, `feature/v0-3-character-persistence` and `fix/platform-integration-hardening` remain remote refs for provenance. Their useful commits are already ancestors of the integration branch.

## Next change sequence

1. V0.2 PR 3: implement deterministic LOS and recipient-specific server projections in line with `VISIBILITY_MODEL.md`. Start with pure geometry golden cases and a canonical projection service, then cover REST, initial snapshot, realtime delta and reconnect under two Players with different token ownership/vision.
2. Add audience revision/cache invalidation before persistent exploration. A secret may not leak through event payloads, stale client snapshots, object IDs, asset URLs, thumbnails, initiatives or geometry metadata.
3. Keep P4 exploration behind the accepted LOS projection contract. Use compact scene/recipient regions, not large texture blobs in PostgreSQL.
4. P5 lighting consumes only server-authorized projections. Keep rendered light separate from data authorization and profile long frames/texture release before expanding effects.
5. P6 adds narrow Player door commands with explicit authorization and idempotent, versioned state transitions; unknown secret geometry must stay unknown.
6. V0.3 PR 03 follows the character persistence API: field-level edit policy, revision-checked campaign sheet changes, idempotency and concurrent edit tests. Add user-facing authoring only after the stable persistence/API contract.
7. Integrate character ↔ token projection after per-Player visibility rules are stable. Keep campaign character and tabletop token state consistent through one server contract and authenticated audience projections.
8. Complete product experience screen by screen against existing design documents; don't introduce a parallel navigation or visual system.

## Integration gates

- Run additive migration clean install and upgrade checks from the last accepted migration; preserve existing campaign, scene and asset data.
- Use separate isolated PostgreSQL databases for each destructive/fixture profile. Do not run restore or destructive seed against `nri_dev` or an owner database.
- Keep `pnpm audit`, secret scan, typecheck, unit, PostgreSQL integration, API smoke, build and Chromium CI required on the exact candidate SHA.
- Merge only a verified dependent feature into `codex/v0-1-foundation-vtt`; never merge PR #1 into `main`.
- Update the matrix, release report and execution state after each integrated vertical slice.
