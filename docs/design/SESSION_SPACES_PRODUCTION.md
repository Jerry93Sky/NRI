# Session spaces

The Campaign Lobby places the active scene and character dossier on a cartographer's table. The chart opens the existing tabletop. The dossier opens the campaign's Character Studio or the applications tab. The scene image on the chart is a permission-checked GM thumbnail. Players see a compass on the chart, including when fog is enabled. The gathering panel lists actual members and links the GM to the invitation flow. Shared and private messages use the campaign chat service.

Each member can mark or clear their own readiness during preparation. The GM can start a session at any readiness level, return to the lobby during play, then end the session to begin gathering again. Ending resets the ready flags. Opening the table independently allows preparation and retains existing campaign access and active-scene rules. The two supported arrangements swap the positions of the chart and dossier. Both clients read the saved arrangement from the server. Additional layout templates, imported handouts, and admission to parallel scenes remain planned.

Migration `0029_lobby_table` adds four columns with constant defaults. Existing campaigns begin in preparation with the chart first. The authenticated campaign-scoped lobby endpoint uses strict shared contracts, role and membership checks and a transaction with the campaign row locked. Shared layout and session edits require the displayed revision. Readiness applies to the authenticated user and current gathering. A scoped invalidation prompts members to reread the live state.

Character Studio groups formula results, resources and other fields from the authoritative sheet schema. Character cards use monograms until the user opens a sheet from a linked token carrying an authorized image. That token image can be displayed on the linked sheet. Editability and derived fields follow the returned form. Compact mode is the default from the tabletop, while lobby preparation opens the expanded layout. Both allow switching density.

The GM instrument strip provides named tools, icons and keyboard focus. Canvas tools use a vertical palette. The player’s scene takes the remaining canvas area alongside their own resources, nearby doors, initiative, chat and rolls. The player sidebar can collapse and the group can enter fullscreen. Nameplates, selection rings and resource changes use the delivered token projection. Decorative feedback on confirmed rolls and initiative changes respects reduced motion and the global decorative effects switch.

Scene atmosphere can later subscribe to the confirmed roll, initiative, player-door, and active-scene updates. Each audio cue must honor the listener's authorized projection and playback preference.

## Artwork provenance

New art for EVERDOOR was generated with the built-in OpenAI ImageGen tool from original text prompts in this cycle. No uploaded photographs, reference images, fonts or third-party assets were used as inputs. Commercial use follows the applicable OpenAI output terms. Original line icons and interface compositions were drawn in the project. No third-party artwork license is bundled.

| Delivered asset | Production treatment |
|---|---|
| `apps/web/public/everdoor/cartographer-table.webp` | 1536 × 1024 original overhead environment, Sharp WebP export |
| `apps/web/public/everdoor/ember-journal.webp` | Left cover from a generated pair, cropped and resized to 440 × 440 |
| `apps/web/public/everdoor/tide-journal.webp` | Right cover from the pair, cropped and resized to 440 × 440 |
| `apps/web/src/features/experience/InstrumentIcon.tsx` | Original project-authored SVG paths for the live controls |

### Text prompts

> Use case: stylized-concept. Production background for an original premium tabletop adventure lobby, landscape 3:2. A perfectly perpendicular overhead view of an old ship cartographer's broad walnut drafting table. Warm honey-colored raking firelight along the top left, finely grained rich dark honey wood, matte warm-black oiled-leather writing mat inset on the lower half, a small antique brass dividers and two rolled blank maps partly cropped at the extreme upper left, copper lantern with a soft amber glow partly cropped at the far upper right. Place these props only in narrow outermost 12% margins. All remaining surface empty for live UI; attractive tactile material patina. Rich, cinematic editorial still life, legible even as a darkened background, incredibly detailed, realistic physical materials. No words, writing, pseudo-text, fake buttons, heraldry, heads, hands, fantasy figures, modern tech, charts or decorative frames.

> Use case: stylized-concept. A production artwork atlas with TWO precisely equal square panels arranged left and right edge to edge, seamless wide image 2:1, no gutter or border between panels. Ornately engraved original adventure field journals viewed straight overhead: left panel a wine red and mahogany oxblood tooled leather book cover embossed with a generous copper phoenix feather and tiny sparks, right panel a deep ocean teal worn leather field notebook embossed with a silver nautilus spiral and etched wave marks. One larger intricate central emblem per square; engraved optical shading, mottled leather grain. Both physical books fill the entire squares, no tabletop visible, natural soft raking light from top left, stylish tactile cut-in detail, darkened outer edges, evocative bookplate art for a premium adventure tabletop product. Absolutely no text, pseudo-letters, numbers, watermarks or brand marks.
