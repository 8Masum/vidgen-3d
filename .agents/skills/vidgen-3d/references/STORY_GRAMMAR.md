# VidGen 3D — Visual-First Story & Pacing Grammar

All 7 benchmark reels run **53–67 seconds** at **3.1–3.6 words/s** (~185–225 words) and follow an ultra-tight visual narrative architecture. Use Section 1 for full 55–65 s history/science/explainer reels, and Section 2 to compress the exact same retention engine into 15–30 s product/marketing reels (e.g., startup launches, app promos).

---

## 1. Full 8-Beat Story Arc (53–67 s, 185–225 Words)

| Beat | Window | Narrative Function | Visual & Camera Execution |
|---|---|---|---|
| **1. Absurd Paradox Hook** | `0–3 s` | Drop straight into a bizarre, concrete physical action — zero preamble (*"He hammered twelve dry wooden pegs into a cliff, poured water over them, and went to sleep."*). | Start mid-action on a hero MCU or cutaway, then crane/cut to show the paradox scale within 2 s. |
| **2. Stakes & Constraint** | `3–12 s` | State the rule, cost, or deadline in one punchy line so the viewer sees why the hero's action looks crazy. | Use **diegetic 3D signage** (`PAID BY THE TON`, `ROYAL DECREE`, `10 STATIONS / 1 RATION`) + optional cyan X-ray cutaway + dark-glass status pill. |
| **3. Doubting Rival Quote** | `12–20 s` | Introduce a smug rival who mocks the hero in direct quoted dialogue (*"Is that a locomotive or a litter box?"*). | Distinct hat/color silhouette coding (emerald vs. crimson, olive vs. slate); push into rival MCU with grinning/laughing expression. |
| **4. Escalation & Apparent Failure** | `20–36 s` | Three escalating beats where the rival seems to win and the hero's plan looks foolish — until conditions turn (rain, night shift, hill 3, dead stop). | Shift lighting mood (day → overcast autumn / starry night) or use a top progress mini-map (`HILL 1 → 2 → 3`) / day plaques (`102 → 114`). |
| **5. Everyday Analogy Cutaway** | `36–45 s` | Explain the hidden rule in 3–5 s via a relatable everyday experience in a **starkly contrasting room/palette** (*running in socks on kitchen tile; fighting a stuck door after rain; stepping on a toy jack in the dark*). | Hard cut (or match-cut) to the contrasting interior set (`rainDesat`, glossy kitchen tile, moonlit bedroom) with snappy comic physical acting. |
| **6. Holographic X-Ray Mechanism** | `45–52 s` | Prove the exact physical or logical mechanism visually in 3–5 s with zero textbook jargon. | Switch hero object to **Holographic Cyan Fresnel X-Ray** (`#6BD6F9`) + **glowing gold/amber force arrows or flow paths** (`#FFC365` / `#FEF3A4`) or macro glowing rings. |
| **7. Climactic Turnaround** | `52–60 s` | Hero's quiet design wins effortlessly while the rival scrambles, stalls, or stares in disbelief. | Trigger **golden-hour backlighting** (`goldenBacklit`) or impact climax micro-cuts + blooming sparks / 8-bit pixel burst / confetti. |
| **8. Ironic Callback Punchline (+ Optional CTA)** | `60–65 s` | End on a deadpan 1-line twist that **echoes an exact prop or line from Beat 1–3** (*"Sorry — the sand is for the cat."*, *"One slice. Perfectly ripe."*). | Drop music cleanly `0.3 s` before the final line, hold hero deadpan MCU with subtle creep, land final comedy Foley hit, and pop optional user-specified CTA in upper-mid frame (`y = 16–40%`). |

---

## 2. Short Product & Marketing Adaptation (15–30 s, 45–95 Words)

For startup/app reels (such as travel discovery, SaaS, or local marketplaces) — or ultra-short 5–10 s silent visual hooks — compress the 8 beats into **5 high-retention beats** while keeping every VidGen 3D craft signature:

| Beat | 15 s / 30 s Window | Role | Visual Pattern |
|---|---|---|---|
| **1. Relatable Friction Hook** | `0–3 s` / `0–5 s` | Show the user's exact pain physically (e.g., traveler in a new city surrounded by 10 conflicting street signs & confusing booths). | Hero MCU with confused/skeptical decal + quick crane-out revealing cluttered diegetic 3D signs. |
| **2. Contrast & Trust Doubt** | `3–7 s` / `5–11 s` | Escalate the frustration (sketchy unverified booth with cobwebs vs. dead-end alleyway; `TRUST ✗` red dark-glass pill). | Kinetic whip-pan (`10–14 f` blur) between bad options; overcast/cooler lighting shift on doubt beat. |
| **3. Everyday Metaphor / X-Ray Clarity** | `7–11 s` / `11–20 s` | Show *how* the product removes guesswork in 1 visual glance — **Holographic Cyan X-Ray** revealing verified local hosts/routes glowing warm gold inside the city! | Cyan Fresnel overlay over the 3D street + glowing gold path/pins + `VERIFIED ✓` green dark-glass pill. |
| **4. Effortless Payoff** | `11–13.5 s` / `20–26 s` | Warm golden-hour mood shift as the character enjoys the activity smoothly with zero friction. | Smooth crane glide + golden backlight + happy-arcs expression + subtle celebratory confetti/sparkle. |
| **5. Callback Button & Brand CTA** | `13.5–15 s` / `26–30 s` | Quick comedic wink at the opening chaos + clean brand pill/end card supplied by the user. | Deadpan/grin hold creep + `EndCardCta` configured with the user's product name only. |

---

## 3. Show-Don't-Tell Craft Rules

1. **Never narrate what is already obvious on screen:** Let narration state the *meaning, irony, or stakes* while the 3D visuals deliver the comedy gag (e.g., narrate *"no heavier than a piano"* while a literal upright wooden piano sits on the road beside the steel star).
2. **Diegetic 3D Storytelling Beats Floating Paragraphs:** Put rules, prices, countdowns, and labels *inside* the 3D set (weathered wooden signboards, chalk marks on stone walls, coal dipsticks, newspapers, chalkboard counters, cobwebs on unused booths).
3. **0–3 Frame Visual Lead:** Every character expression change, head turn, prop pop, and camera whip-kick lands **0 to 3 frames before** the matching spoken word (`frameAt(wordId, -2)`).
4. **Silence Is a Comedy Instrument:** Cut the music bed cleanly `0.25–0.40 s` before the final callback line so the deadpan delivery and final Foley accent (meow, coin clink, whistle, crunch) hit with maximum punch.
5. **Visual Continuity Through Costume & Props:** Carry hero details across time-skips (a king changing into a nightshirt at midnight, soot smudges accumulating on a fireman's cheeks, a "THIEVES WILL BE HANGED" sign knocked crooked a week later).
