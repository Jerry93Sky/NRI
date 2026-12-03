# EVERDOOR brand vision

**Product Experience: IN_PROGRESS.** The current Hearth implementation is tracked in the [Private Alpha report](../releases/PRODUCT_EXPERIENCE_ALPHA_REPORT.md). This document records the approved direction and open design choices. “NRI Platform” remains the technical name of the project.

## Owner-approved direction

| Decision | Approved direction |
| --- | --- |
| Product name | **EVERDOOR** |
| Tagline | **Every door, a new adventure** |
| Primary symbol | A stylized opening door, usable across tabletop genres; an ordinary polyhedral die is not the primary brand symbol |
| Logo status | The artistic execution is not yet approved |
| Base theme | Working name **Hearth**: a welcoming place from which larger adventures begin |
| Visual character | Warm pastels, wood, copper and bronze, tactile large-scale textures, a cozy hearth, and anticipation of travel; combine a usable professional interface with RPG atmosphere |
| Genre scope | Do not constrain the identity to medieval fantasy |
| Motion and sound | Avoid excess decoration; keep animation polished and cost-bounded with an option to disable decorative effects. Do not require a door-opening animation on the landing page and do not autoplay landing-page music. A short door-opening transition is planned when entering the campaign lobby. |
| Main journey | Landing → Campaign Doors → Campaign Lobby → Adventure |
| GM and Player priorities | GM: preparation, creation, and campaign operation. Player: immersion, atmosphere, adventure, and convenient play actions. |

## Planned experience concepts

The [Player Tabletop](PLAYER_TABLETOP.md) describes the player experience around the central scene. The [GM Screen](GM_SCREEN.md) remains the GM workspace. NPC conversations use spoken roleplay and the future [group attitude](../architecture/SOCIAL_RELATIONS.md) concept.

### Landing and Campaign Doors

The landing may use a classic game menu or a themed site. Campaign Doors use a responsive grid of large, individually illustrated doors, presented like folders in Windows rather than a 3D corridor. Show each campaign title and a one- or two-line description beneath its door. Hover may crack the door open and reveal colored light; title hover shows a short story phrase, title click opens full details, and door click transitions into the campaign lobby. A separate crooked, plain door is captioned «Создать новое приключение». See [Campaign Doors](CAMPAIGN_DOORS.md) for the approved direction and open choices.

### Campaign Lobby

The lobby is a pre-session top-down table with a participant sidebar, selected characters, GM-placed prepared materials, saved layouts, readiness, chat, and a route into the session. It returns after play and supports published read-only material between sessions. The owner-approved requirements and unresolved choices are recorded in [Campaign Lobby](CAMPAIGN_LOBBY.md). Its exact artwork and widget catalog remain open. A single future multitrack audio concept should span the lobby and play scenes; see [Sound & Atmosphere](../architecture/SCENE_AUDIO.md).

### Themes and Personal Haven

Manual campaign theme selection is a future concept; a theme is not inferred from the game system. Possible settings include cozy adventure fantasy, dark fantasy, Victorian, cyberpunk, science fiction, and post-apocalypse. Alternative themes are a possible later expanded offering. Do not add a theme subscription, shop, or theme marketplace now.

Personal Haven is a future personal room or study for both GMs and Players, potentially including interior choices, decorations, bookshelves, trophies, and campaign mementos. The commercial shape and customization limits remain open.

### Community

Player and GM discovery, campaign listings, friends, and social interaction are late-stage concepts and are not part of current implementation.

## Open design questions

- Final logo artwork, proportions, typography, and icon family.
- Landing-page structure and campaign-door layout, filters, and interaction model.
- Lobby composition, interaction set, audio controls, accessibility, and performance budget.
- Hearth palette tokens, material treatment, and the balance between atmosphere and dense GM workflows.
- Theme catalog, if any, and how users preview themes before a campaign chooses one.
- Personal Haven scope, privacy, customization inventory, and commercial packaging.
- Name, domain, and trademark clearance before commercial launch.

## Delivery boundaries

The [Private Alpha report](../releases/PRODUCT_EXPERIENCE_ALPHA_REPORT.md) records the implemented parts of Landing, Campaign Doors, Campaign Lobby and role-aware tabletop. Door Studio, Adventure Keys, marketplace, audio and advanced workspace configurations remain `PLANNED`. Final logo artwork still requires owner review.

