# Econ99 Editorial Rules

Every page, card, question, and answer on Econ99 must follow these rules.

## 1. Core Writing Rules

- **One idea per sentence.** Aim for 10–16 words. Hard caps enforced in CI: max 22 words on `Start`, max 25 words everywhere in `data/catalog.json`.
- **New idea, new paragraph.** Never cram multiple distinct ideas into one paragraph. Keep paragraphs to 1–2 short sentences so readers can scan effortlessly.
- **Plain everyday words.** Target Grade 7–8 reading level on `Start` and approachable plain English everywhere else. Replace econ jargon (*speculation*, *outpaces*, *output slows*, *allocation*, *soft budget constraints*) with concrete everyday words—or define a term immediately in plain English.
- **Answer the exact question.** When a button or heading asks a question, answer it directly in the first sentence. Never deflect with tour-guide copy like *"Compare X with Y"* or *"Look at City A and City B"*.
- **Do not tack a negative onto every intro.** On `Start` and short intros, answer the question cleanly and invite curiosity. Keep honest failures and tradeoffs in their dedicated sections (`Where it runs into trouble`, `The catch`, `Debates`, and `Stories`) instead of bolting *"The catch is..."* onto the end of every answer.
- **No catalog counts in prose.** Never write *"11 families"*, *"46 models"*, or *"54 stories"* inside sentences, headings, or buttons. Live counts belong only in search and filter UI (`All (54)`, `12 of 54 matching`).
- **No specific place names in `Start` questions.** Hook questions on `/` must be universal. Specific cities and countries belong inside examples, family pages, and `Stories`.
- **Zero AI-slop words.** Follow `agents-policy/standards/how-we-work/writing.html` (enforced by `tests/writing.test.mjs`).
- **Calm, non-partisan tone.** No Occupy or activist slogans. Steel-man standard capitalism fairly alongside alternatives.

## 2. Automated CI Guardrails (`tests/writing.test.mjs`)

`npm test` blocks builds that violate:
- Max 22 words per sentence on `Start` (`/`).
- Max 25 words per sentence across `data/catalog.json`.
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
