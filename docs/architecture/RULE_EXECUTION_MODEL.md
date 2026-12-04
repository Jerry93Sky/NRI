# Rule execution and recovery

1. Resolve the caller from the current session, then check campaign membership and access to the actor and any target.
2. Resolve the exact pinned definition and check input shape, action eligibility, revisions and resource availability.
3. Evaluate on an in-memory character snapshot. Live dice originate at the server. Record each draw together with the rule and its version.
4. Calculate-only returns a receipt. Confirmation reuses the saved outcome and checks current rights and revisions again. Automatic application follows the campaign policy.
5. Apply allowed effects and persist the outcome atomically. Repeated commands refer to the committed receipt. Resource changes and the action audit share the transaction. Realtime notifications follow commit. Readers hydrate through current access checks.

The sandbox supplies a local test context with a reproducible random source. Validation bounds graph size, depth, references, dice, effects and work per run. Simulation statistics describe the sampled runs. Persistent actions and the free dice roller retain separate user intents.

[Execution architecture](UNIVERSAL_RULES_ENGINE.md) · [Existing authorization matrix](../security/COMMAND_AUTHORIZATION_MATRIX.md)
