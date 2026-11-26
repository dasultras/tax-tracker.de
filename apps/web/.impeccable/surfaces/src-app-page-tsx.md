---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/components/landing"]
---

# Homepage

Scope: `apps/web/src/app/page.tsx` and `apps/web/src/components/landing/*`. Visitor mode: Persuade.

Audience and job: someone who files their own German income tax return and already works with Claude or ChatGPT. They should understand the mechanism (chat captures, server computes, ELSTER receives), trust where their data goes, and either self-host or open the demo web app.

Content fixed by DESIGN.md: hero with name, short description and call to action; "So funktioniert es" with the MCP chat showcase; data safety; installation; FAQ accordion; the StBerG note as a quiet footnote, never a warning banner.

Unresolved: Impressum and Datenschutz pages do not exist yet; DSGVO wording stays limited to what the architecture supports; the Docker Compose flow shown under Installation is planned, not shipped.

## Direction contract

THESIS: A tax return is not a weekend in July, it accumulates all year in small chat messages. The page shows one tax year filling up and ending in a transmitted return. It refuses the split hero with a chat screenshot on the right.

OWN-WORLD: Sovereign Velvet as pinned in DESIGN.md. Alabaster ground, one full-bleed Midnight Plum field carrying the year band, Bordeaux for the primary action and highlighted entries, accent-subtle for the data-safety field. Plus Jakarta Sans for all text, JetBrains Mono only for amounts, field codes, file names and payloads. Floating glass pill navigation.

STORY: The visitor reads what they would say, sees where each amount lands in the year, sees the return transmitted, then learns how the server computes, what the model never sees, and how to install.

FIRST VIEWPORT: Glass pill nav on top. Left-aligned two-sentence headline across roughly seven columns, description and the two actions bottom-aligned in the remaining five. Below, the plum field: three chat quotes tied to their months, twelve month columns with every recorded amount in mono, and an "Abgabe" cap at the right end with the three Anlage sums and the transmitted state. Primary action "Selbst hosten" sits under the description.

FORM: Year band ("Das Steuerjahr"), position 7 of 7 on the ordered structure list, dealt as lead. seed:e04ffb382dfe8c00. Signature interaction: the three steps under "So funktioniert es" mark the matching part of the chat transcript. Motion: the band fills once from January to December on load, nothing else moves on its own.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
