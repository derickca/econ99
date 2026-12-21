# Econ99 Editorial Rules

Every page, card, question, and answer on Econ99 must follow these rules.

## 1. Core Writing Rules

- **One idea per sentence.** Aim for 10–16 words. Hard caps enforced in CI: max 22 words on `Start`, max 25 words everywhere in `data/catalog.json`.
- **New idea, new paragraph.** Never cram multiple distinct ideas into one paragraph. Keep paragraphs to 1–2 short sentences so readers can scan effortlessly.
- **Plain everyday words.** Target Grade 7–8 reading level on `Start` and approachable plain English everywhere else. Replace econ jargon (*speculation*, *outpaces*, *output slows*, *allocation*, *soft budget constraints*) with concrete everyday words—or define a term immediately in plain English.
- **Answer the exact question.** When a button or heading asks a question, answer it directly in the first sentence. Never deflect with tour-guide copy like *"Compare X with Y"* or *"Look at City A and City B"*.
- **Do not bolt a downside onto every statement.** On `Start`, `Quiz` options, taglines, and short intros, state each idea cleanly—never append `", even if..."`, `"trading X for Y"`, or `"The catch is..."` to force fake balance. Keep documented real-world struggles in their dedicated sections (`What can go wrong`, `Where it struggled or failed`, `The catch`) and base them strictly on real evidence, not stereotypes.
- **No catalog counts in prose.** Never write *"11 families"*, *"46 models"*, or *"54 stories"* inside sentences, headings, or buttons. Live counts belong only in search and filter UI (`All (54)`, `12 of 54 matching`).
- **No specific place names in `Start` questions.** Hook questions on `/` must be universal. Specific cities and countries belong inside examples, family pages, and `Stories`.
- **Zero AI-slop words.** Follow `agents-policy/standards/how-we-work/writing.html` (enforced by `tests/writing.test.mjs`).
- **Calm, non-partisan tone.** No Occupy or activist slogans. Steel-man standard capitalism fairly alongside alternatives.
- **Fiction models grant their premise up front.** Every Fiction model lists its starting `assumptions` (2–3 concrete tech or social premises) in its header card. Strengths and Risks must examine human, social, and economic dynamics inside that world—never repeat an assumption as a Strength or fault unproven tech as a Risk.

## 2. Automated CI Guardrails (`tests/writing.test.mjs`)

`npm test` blocks builds that violate:
- Zero bolted-on downside/counterpoint clauses (`even if`, `even when`, `even though`, `even without`, `trading ... for`, `the catch is`, etc.) in `Start` answers, `Quiz` options/blurbs, and model taglines.
- Max 18 words per `Quiz` option, max 22 words per sentence on `Start` (`/`), max 25 words everywhere in `data/catalog.json` and `data/explore.json`.
- Max 2 sentences per `<p>` paragraph on `Start` and family `dailyLife` sections.
- Flesch-Kincaid reading grade ≤ 8.5 on `Start` prose.
- Zero semicolons in `Start` copy.
- Zero specific place names in `Start` question buttons.
- Zero catalog inventory counts in prose/headings.
- Zero AI-slop watchlist words.

## 3. Mandatory Editorial Review Before Publishing

Automated checks catch length and grade level, not whether copy actually answers the question or feels natural. Before committing new or edited copy:

1. Run an independent plain-English editorial review (separate agent or human reader) against this file.
2. Verify every question directly answers its promise, every new idea starts a new paragraph, and no unnecessary jargon or tacked-on negatives slipped in.
3. Run `npm run build && npm test` and verify 390px and 1280px light/dark screenshots.
