# Ruleset exchange and exact pins

A publication has a package ID, release version, format version, evaluator semantics and digest. A campaign pins all five. Publication freezes the validated definition. Creating a successor or archiving a personal project must preserve readers of earlier versions. An import validates the complete bounded document before creating any records. Definition text is rendered as text and referenced provenance is metadata.

Format 1 remains the historical sheet contract. Format 2 adds authored display groups, typed expressions, conditions, actions, costs, outcomes and explicit effects. Stable IDs identify references within a form. Reordering or translating a field preserves its ID. Changing calculation or presentation produces a fresh publication. The document carries author, language, origin and licensing metadata through import and export.

[Registry architecture](RULESET_ARCHITECTURE.md) · [Ruleset licensing strategy](../product/RULESET_LICENSING_STRATEGY.md)

## Format 2

A single JSON document contains packageId, version, formatVersion, semanticsVersion, name, description, author, language, origin, license, forms, actions and states. Both version counters are 2. A form has stable field IDs and ordered groups. Its field entries carry a default, bounds where applicable, edit and read audiences, formula permission and optional display mode. The same renderer handles the preparation and compact views. The SHA-256 digest covers canonical JSON with sorted object keys and preserved array order. The digest is stored with the publication and the campaign pin.

Expressions contain a typed operator and operands. Numeric expressions support add, subtract, multiply, divide, minimum, maximum, clamp, round and absolute value. Equality, ordering, Boolean operators and a conditional determine availability and outcomes. Named actor fields, conditions, difficulty, a permitted target value and the current score have explicit scopes. The compiler checks types, references, cycles and audience propagation. Outcomes are ordered, with an unconditional final case. A ruleset can define its own result labels and tie handling.

A dice node declares count, sides, optional highest or lowest selection, optional single reroll below a threshold and an optional inclusive success threshold. Raw draws, replacements and kept indices explain the result. A new random draw cannot replace the saved outcome during confirmation. Stored bounded fields and numeric literals use integers. Authors can express 1.25 as 5 divided by 4. Derived and intermediate numeric calculations use signed thousandths within ±1,000,000. Multiplication and division truncate toward zero at each operation. Rounding halves moves away from zero. Out-of-range and zero-divisor errors abort the calculation.

A package is limited to 128 KiB and 1,024 expression nodes with maximum expression depth 12. One execution allows 2,048 evaluated nodes, 128 draws and at most 16 effects in a selected outcome. A sandbox request accepts at most 200 trials. These are execution budgets for the private alpha. [Contract implementation](../../packages/contracts/src/rules.ts)
