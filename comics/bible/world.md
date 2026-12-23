# *No Charge* — World & Writing Bible

## The Premise
***No Charge*** is both the title of the comic strip and the name of the sunlit neighborhood **Co-op 2000s Museum & Repair Shop** run together by **Nora, Zora, Bram, and Biscuit**.

The name carries three quiet puns:
1. Everything in the repair shop and museum is free (**no charge**).
2. The comic gently roasts the early 2000s (2000–2030), when humanity charged fees for almost everything—shelter, health, water, even software you already bought.
3. **Bram** is an android who runs the repair bench (battery + electrical wordplay).

## Core World Rules
- **Equal citizens, zero owners:** None of the four owns another. Bram is a full legal person and co-op partner who fixes things because he loves how objects work. Biscuit wears a voice-translator collar and considers himself a full housemate and shop co-founder (though he still dodges dish duty). Zora moved to Earth *after* humanity sorted out its economic rules. Nora is the resident 2000s relic hunter.
- **Era target: 2000+ (real history & funny misunderstandings):** Comics draw on real events, habits, and artifacts from 2000 onward—never invented strawmen. Future characters can also hilariously *misunderstand* 2000s slang or rituals (e.g., assuming "Black Friday" was a solemn mourning holiday or that "crypto miners" wore tiny hard hats).
- **Warm, never smug:** The cast are affectionate, goofy, ordinary neighbors—never preachy sci-fi angels lecturing the past.
- **Real-world payoff under every strip:** Each published strip pairs the 4-panel comedy with a single quiet link below the comic pointing to the real Econ99 Story or Explore rule showing how that "future trick" already works somewhere on Earth.

## Thoughtful Future Tech Rules
- **Calm, repairable future:** Everyday 2075 tools are matte, durable, modular, and quiet—no cluttered cyberpunk holograms, neon clutter, or sealed black rectangles.
- **Visual signatures that scream "future" effortlessly:**
  - Matching soft mint-cyan (`#6CE0CF`) **Commons Band** on Nora's wrist and **Translator Collar** on Biscuit's neck.
  - Hovering ceramic tea mug with a faint mint ring under it (Zora's favorite).
  - Curved timber-and-glass shop window looking out onto solar roofs, lush greenery, and a sleek quiet monorail.
- **Clunky 2000s relics belong on the shelves & bench:** Paper receipts, plastic credit cards, disposable drills, tangled dongles, medical bills, and rent checks stand out immediately against the calm future shop.

## Comic Writing Rules
1. **Short bubbles only:** Aim for **5–8 words per speech bubble** (max 10). Never write paragraphs inside a panel.
2. **Use silent beats:** Let a wordless stare, a raised eyebrow, or a tilted dog head carry Panel 3 or Panel 4 whenever possible.
3. **2–3 characters per panel:** Keeps visual framing clean and character references rock-solid.
4. **Show the future casually:** Never explain "in our post-capitalist utopia." Just let a Tool Library sign, a Co-op Courtyard, or a free repair bench sit casually in frame.

## Production & Visual Consistency Guidelines (Batch 1 Learnings)
1. **Full-bleed walls, never "empty top box":** Ask for a tall natural cream wall above characters' heads—never phrase it as "leave the top 28% empty," or the image model draws a literal horizontal header bar or inner border.
2. **Frame heads in the lower two-thirds:** Keep Zora's tall antennae and Bram's hovering head comfortably below the top 22% bubble zone so speech bubbles never clip them.
3. **Guard against 2-character feature bleed:** When Nora and Zora share a panel, explicitly restate their distinct species silhouettes (human bun + glasses vs. bald sage-green head + two green antennae) so features never cross over.
4. **Keep Bram grounded unless using maglev:** Specify Bram standing normally on both feet on the shop floor unless a panel explicitly calls for floating a hand or lifting his head in shock.
5. **Inspect every assembled strip before marking ready:** Always inspect rendered `strip.jpg` files for bubble padding, tail alignment, prop spelling, and character drift—and re-roll single panels with `gen-strip.mjs --panel N --force`.
6. **Draft Stash → Promote with Companion Article:** All new comics incubate in `comics/drafts/`. Only strips that earn a genuine laugh *and* teach one crisp post-capitalist takeaway get promoted to `comics/published/` alongside a short companion article and `certifiable.media` reader feedback box.
7. **Never end a strip on a policy proposal (Swarm v1 learning):** Let the 4-panel strip land the human laugh or absurdity (e.g., *"So getting better... was the bug?"*), and let the short companion article underneath pitch the real-world policy solution (drug prize funds, CLTs, worker co-ops, tool libraries).
8. **Subtle self-standing signage:** Where natural, include a quiet `NO CHARGE · Est. 2075` sign or window decal in backgrounds so any shared strip makes sense even to a first-time viewer.
9. **Aim for 7–8/10 NYT / *xkcd* reader intelligence:** Skip broad surface-level memes and trust smart readers to connect the final 10% themselves. Target surprising real structural paradoxes (GDP counting disasters/excluding care, tying jobs to survival during automation, unearned transit land windfalls, paywalled public R&D).
10. **Punchline Factory workflow (beat AI predictability):** Never settle for the first logical punchline. Generate 6–12 wildly different comedic swings per premise across distinct engines (literal escalation, misdirection, physical visual gags, deadpan understatement, species/role flips), discard 90%, and let the human showrunner remix the winners before drawing a single panel.



