# Agent Instructions — Econ99

Before editing any copy, data, or templates in this repository:

1. **Read [`docs/editorial-rules.md`](docs/editorial-rules.md)** and follow every rule strictly:
   - One idea per sentence (≤ 22 words on `Start`, ≤ 25 words across `data/catalog.json`).
   - New idea → new paragraph (max 2 short sentences per `<p>`).
   - Plain Grade 7–8 English on `Start`; cut econ-speak everywhere.
   - Answer questions directly—never deflect with *"Compare..."* or *"Explore..."*.
   - Never bolt a negative (*"The catch is..."*) onto short intros or `Start` answers. Keep tradeoffs in their dedicated sections (`Where it runs into trouble`, `The catch`, `Debates`, `Stories`).
   - Never put catalog inventory counts in prose or headings, and never put specific place names in `Start` starter questions.
2. **Keep layout margins identical across every page:** header, main, and footer share `--container` and `--gutter`. Never add inner `max-width` prose caps (such as `48rem` or `65ch`) that cause short wrapping inside the container.
3. **Run an independent plain-English editorial review** before publishing any new or revised copy.
4. **Run the full verification gate** before pushing to `main`:
   - `npm run build && npm test && npm run check:pin && npm run check:log`
   - Capture and inspect 390px and 1280px screenshots in Light and Dark mode (`docs/E2E.md`).
