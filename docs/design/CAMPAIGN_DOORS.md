# Campaign Doors

**Status: IN_PROGRESS.** The [Private Alpha catalogue](../releases/PRODUCT_EXPERIENCE_ALPHA_REPORT.md) implements illustrated private campaign doors and lobby entry. The recovery branch adds persistent Door Studio controls. The owner evaluates this complete route in the recovery build.

## Campaign collection

Campaigns appear like folders in Windows, arranged in a simple responsive grid of large illustrated doors. Do not build a virtual three-dimensional corridor or camera navigation through a space. Each door has its own appearance. Under it, show the campaign title and a one- or two-line description. Keep the page atmospheric while preserving a useful amount of information on screen. The surrounding page remains an ordinary, usable themed website.

The host can customize the door while creating a campaign, in its catalogue details or in its lobby. A genre is optional. The host can apply its suggested starting composition and then choose a planked, panelled or bulkhead construction, frame, material, handle, decoration, symbol and colors. Timber, brushed metal and frosted glass have their own procedural textures. The preview has opening and closing states and a light intensity control.

The host can also choose an illustrated door or upload PNG, JPEG or WebP imagery. Uploaded artwork is re-encoded as WebP and displayed at its original aspect ratio. Its opening transition crossfades into the light. The server stores door appearance and a version per campaign. Image reads check active membership and return private, uncached media. Migration 0043 preserves the existing illustrated selection for each previous campaign.

## Interaction direction

- On hover, a door opens slightly and light begins to pass through the gap. The light color may differ by campaign. A subtle glow beneath the door is also allowed.
- Hovering a campaign title reveals a short story phrase. Clicking the title opens a modal with full adventure information.
- Clicking an available door plays the opening transition, darkens the screen, and opens that campaign's lobby. It does not enter the game table directly.
- A separate, plain, slightly crooked door creates a campaign. Its caption is **«Создать новое приключение»**.
- Dust in light beams and rare black-cat or bird animations are optional decorative details. They must not interfere with interaction. Provide a way to disable decoration and honor reduced motion. Do not run costly animations continuously. Exact durations and performance budget remain undecided.

## Campaign Lobby

The lobby is a standalone pre-session campaign page, not the live tabletop or primary world editor. Its owner-approved top-down table, prepared widgets and materials, participant/character flow, session readiness, chat, shared audio direction, and between-session access are specified in [Campaign Lobby](CAMPAIGN_LOBBY.md). Master Studio prepares the content that the GM places in the lobby.

## Adventure Keys and access

Keys are a future visual metaphor for server-side access rights. Private campaigns are not listed publicly; the GM invites named players, and an invitee then gains access to that campaign door. Public campaigns may appear in a catalog. A GM may grant free access; paid access is a possible later concept. A key never replaces authentication or authorization and must not become a transferable bearer credential without a separate security design.

## Public GM marketplace

The later concept includes public GMs and adventures, player/GM discovery, free or paid sessions, ratings, reviews of GMs and players, and granting or acquiring adventure access. Private friend groups must be able to use the platform without public listing or mandatory public ratings.

Payments, GM payouts, cancellations, refunds, fees, moderation, terms of service, and commercial rules need separate product, legal, operational, and security design. No financial operation is approved here.

## Delivery boundary

Adventure Keys and marketplace remain `PLANNED`. The Door Studio demonstration and remaining acceptance checks are tracked in the [Core Experience Recovery report](../releases/CORE_EXPERIENCE_RECOVERY_REPORT.md).
