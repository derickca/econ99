# *No Charge* — Econ99 Comic Studio

This directory holds the style bible, world notes, locked character sheets (standalone pose plates), strip scripts, and generation/compositing tools for ***No Charge***—a 4-panel post-capitalist comic strip set in a sunlit future **Co-op 2000s Museum & Repair Shop** run together by **Nora, Zora, Bram, and Biscuit**.

## Studio Structure

```text
comics/
  bible/
    style.json          # Frozen Clean-Line Solarpunk (Ligne Claire) style & HEX palette
    world.md            # World rules, relationships, future-tech discipline, writing rules
  characters/
    nora/               # Human relic hunter — profile.json, anchor.jpg, poses/*.jpg
    zora/               # Alien dry roaster — profile.json, anchor.jpg, poses/*.jpg
    bram/               # Equal-citizen maglev android — profile.json, anchor.jpg, poses/*.jpg
    biscuit/            # Talking dog blunt innocent — profile.json, anchor.jpg, poses/*.jpg
  drafts/               # In-development stash — iterate freely before promoting to Econ99
    001-<slug>/
      strip.json        # Panel specs, cast pose refs, editable vector bubbles, Econ99 link
      panels/           # Individual raw panel images (p1.jpg .. p4.jpg, clean top space)
      strip.svg / .png  # Assembled 4-panel strip with crisp vector speech bubbles
  published/            # Only polished strips promoted here go live on Econ99 with companion articles
  tools/
    gen-image.mjs       # Calls Gemini image API ($GEMINI_API_KEY) with frozen style + standalone refs
    gen-poses.mjs       # Generates standalone pose & expression plates directly from each anchor.jpg
    gen-strip.mjs       # Generates all panels (or --panel N) for a strip.json using standalone pose refs
    assemble-strip.mjs  # Composites raw panels + crisp SVG speech bubbles + Econ99 footer
    render-png.py       # Renders assembled strip.svg files to 2x crisp strip.png files via Playwright
```

## Consistency & Iteration Playbook

1. **One Canonical Anchor First (`anchor.jpg`):** Lock one clean full-body 3/4 portrait per character on a plain warm cream background (`#FBF8F1`).
2. **Standalone Poses Derived ONLY From `anchor.jpg`:** Never chain edits off later outputs. Every standalone pose (`poses/*.jpg`) is generated directly from `anchor.jpg` + the frozen `identityDna` string in `profile.json` via `node comics/tools/gen-poses.mjs`.
3. **Panel-by-Panel Generation (`gen-strip.mjs`):** Generate each panel separately (`p1.jpg` .. `p4.jpg`) passing only the canonical/pose refs of the 2–3 characters in that panel. Re-rolling one panel takes seconds (`node comics/tools/gen-strip.mjs <strip.json> --panel 3 --force`).
4. **Vector Speech Bubbles in Code (`assemble-strip.mjs`):** Leave the top ~28% of every panel clean and uncluttered, and render bubbles + text from `strip.json`. Editing a joke takes 2 seconds with zero image regeneration, zero typos, and built-in accessible transcripts.
5. **Draft Stash → Promote to Published:** New comics incubate in `comics/drafts/`. Once a strip delivers a real laugh with a clear post-capitalist takeaway, promote it to `comics/published/` alongside a short companion article and wire it into the live site.
