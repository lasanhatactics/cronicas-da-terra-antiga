# VALIDATION.md — Chronicles of the Arena (v3)

Final review + delivery validation, run 2026-12-05 in this workspace. Built from the fixed v2 (`extracted/tactics`, NaN HP bug fixed) into `cronicas-v3/tactics`. v2, Star Wars, Marvel and Warhammer copies untouched.

Renato ordered a long, extensive review before delivery ("como vou testar algo que nao existe?" — after finding mechanics that were hidden or text-only in the first v3 build). This document is the review record: every claim below was re-checked by the final review agent with its own harness runs, not copied from the fixing agents' claims.

## 1. Harness results (final review agent's own runs)

| Harness | Result | What it covers |
|---|---|---|
| Engine harness (`/tmp/audit_engine_test.js`, durable copy `~/workspace/audit_engine_test.js`) | **145 PASS, 0 FAIL** (redesign 2026-12-05; was 194 — the rune section and the dropped-rule tests were removed, upgrade-param tests re-pointed to the new node ids, see §11) | Every race/class/enemy mechanic, every passive effect, all 52 kept tree rules, Deathless radiant/fire, one-faction arenas (128/128), reactions prompt+recharge, slots/loadout engine half, NaN guards |
| Final review harness (`~/workspace/final_review_test.js`) | **38 PASS, 2 FAIL** (redesign 2026-12-05; was 43 — A5/B4 rune tests and the C3/C7 rune steps removed; B7 re-pointed to Warrior Iron Hide, see §11) | Section A data/static (duplicate names, cooldowns, Deathless data, bundle deep-match, Orckin Blight) + Section B engine spot-checks (Blackpowder +1d6, Deathless ×3, hexed save, Hex Lord 2-hex, Iron Hide, Eagle-Eye cover, arenas 1–4/6–9 single-faction, Varn arena 5, Herald arena 10, Parry prompt) + Section C playthrough. The 2 failures are C7/C7b only: the full 10-arena engine-driver run, at the SAME baseline as before the redesign (see §5) |
| UI harness (`~/workspace/final_review_ui_test.js`) | **28 PASS, 0 FAIL** (redesign 2026-12-05; was 30 — U11c/U11d rune-equip tests removed; the arena-2 driver now USES prompted reactions instead of always saving them, see §11) | Real app in node vm behind a DOM stub: menu → faction → party screen → class changes → arena 1 won by clicks only → Lv2 reward modal → arena 2 won → Lv3 reward modal. Asserts issues 1, 2, 3, 4, 5, 11 in the running UI plus reaction prompts and choice prompts (U6c: a choice prompt appeared and was answered through a real click) |
| Redesign harness (`~/workspace/redesign_test.js`) | **331 PASS, 0 FAIL** | The redesign itself: all 9 layouts 15×13/195 hexes with valid spawns + BFS reachability; runes fully gone (file, icons, engine/app strings, exports, unit fields, bundle key); trees 2×6 per class, every node's effect has a handler, full branch purchasable in order, 9 points buy at most 9 of 12 nodes, no dropped rule or old branch id remains (see §11) |

Syntax & data integrity (re-run in final review):
- `node --check` passes on **every** `.js` file in the project (src/core, src/ui, src/render, src/audio, data/data_bundle.js, tools/regen_bundle.js).
- `JSON.parse` passes on all 5 `data/bg3/*.json` (lineages, classes, enemies, factions, items — `runes.json` deleted in the redesign, §11).
- Counts: 9 races, 9 classes, 12 enemies in 6 factions (exactly 2 each), 4 factions, 33 fixed-gear items, **no runes**.
- Every race has exactly 4 abilities with exactly 1 starter; every class has 6 slottable abilities with exactly 2 starters + 2 tree-only abilities (minLevel 99, only enter the pool via tree unlock); every class has a mechanic + 2 Lv1 passives + 1 reaction + a 12-node tree (2 branches × 6 archetypes, §11); no `racialClassId` / `exclusiveLineageId` / `deepdelver` remains anywhere in `src/`, `index.html`, `MANUAL.md` or the JSONs; no duplicate ability ids.
- Asset audit (from the v3 delivery pass, unchanged): 112 referenced asset paths, 0 missing (4 apparent misses are dynamic `assets/icons/class_` / `race_` / `assets/portraits/rc_` / `assets/standees/rc_` prefixes resolved through the icon maps, which cover all 9 races and 9 classes).
- HTTP serve: local `python3 -m http.server` — `/`, `index.html`, `bg3Combat.js`, `app.js`, `hex.js`, `boardRenderer.js`, `icons.js`, `sfx.js`, `data_bundle.js`, all 5 `data/bg3/*.json`, `MANUAL.md`, `VALIDATION.md` all HTTP 200.
- Art & transparency (from the v3 delivery pass, minus the removed rune icons): 9 new class-signature ability icons, zero safety blocks, zero fallbacks. **Transparency: 133/133 standees PASS** — corner pixels alpha 0, subject opaque (see `assets/TRANSPARENCY_CHECK.txt`). The 24 rune icons were deleted with the rune system (§11). The 12 previously-missing race x class portraits + standees were added 2026-12-06 (§14), plus an image fallback (same race as Warrior) so a missing file can never show a broken image again.

## 2. The 11 known issues — verification table

Each issue was re-checked in the running game (node vm playthrough), not by grep alone.

| # | Issue (as Renato reported it) | Verdict | Evidence |
|---|---|---|---|
| 1 | Race/class mechanics hidden in UI | **VERIFIED** | UI harness U1a/U1c/U1c2/U1e: party screen shows Race Mechanic + Class Mechanic cards for all 6 mechanics of the test party (Healing Device, Stoneform, Overclock Core, Shield Wall, Modular Loadout, Magnetic Polarity); combat panel shows them too. Engine harness covers the mechanics firing |
| 2 | Human mechanic name duplicated as starter ability name | **VERIFIED** | Human starter ability is now "Field Dressing Protocol" in `lineages.json` and in the UI (U5c/U5d). The Human mechanic was later renamed "Healing Device" per Renato's decision (2026-12-05), so no name is shared anywhere. Residual note: the Warrior class ability "Second Wind (▲ Self-Heal & Brace)" keeps its name — it no longer collides with the mechanic name; see §6 |
| 3 | Fixed modifiers have no breakdown | **VERIFIED** | UI harness U3a/U3b: derived pills carry breakdown tooltips naming sources (race/class/base). Engine: Human Warrior FOR +5 = Warrior baseAttack 4 + Human attackMod 1, now visible |
| 4 | FOR/DES/CON/ESP display must be removed | **VERIFIED** | UI harness U4/U4b: no FOR/DES/CON/ESP codes anywhere on the party screen or in the combat UI. Inspector now shows "AC" (was the Portuguese "CA") |
| 5 | Race tooltip incomplete/outdated (Dwarf) | **VERIFIED** | UI harness U5a/U5b: Dwarf tooltip/passive shows +1 Damage and Prone immunity and the correct starter name "Blasting Powder Charge"; no "Shrapnel Charge" anywhere. Taglines rewritten as full summaries; MANUAL §3 table now lists complete passives |
| 6 | Starter ability strictly dominates basic attack | **VERIFIED** | All 9 class starters have cooldowns (16× CD2, `rit_wither_hex` CD1, `eng_shrapnel_grenade` CD3); race starters CD 2–3, Human Field Dressing 1 charge/arena (`chargesPerArena: 1`, honored by the engine). No "Unlimited" starter text remains. Final-review harness A-section asserts every starter has cooldown ≥ 1 or charges ≥ 1; B-section asserts the cooldown is enforced in combat |
| 7 | Deathless Hunger: radiant/fire exception not implemented | **VERIFIED** | Engine harness + final-review B-section: Undead rises at half HP after a normal kill, and stays dead after a radiant kill and after a fire kill (3 separate tests). Data carries `preventedByDamageTypes: ["radiant","fire"]` |
| 8 | Arena encounters ignore enemy factions (mixed) | **VERIFIED** | Final-review B-section + engine harness (128/128 arenas single-faction): arenas 1–4 and 6–9 are single-faction, including wave specs. Boss arenas 5 (Grand Marshal Varn) and 10 (Herald of the Fallen Star) are scripted mixed encounters by design |
| 9 | Battle Engineer passive Blackpowder Calibration never procs | **VERIFIED** | Final-review B-section: Engineer shooting a Sundered target deals +1d6 (passive now has a real effect object and engine handler). The Sundered condition itself works (−2 AC) |
| 10 | Duplicate runes: Aegis Retaliation vs Thornmail | **SUPERSEDED — runes removed 2026-12-05 (§11)** | The Aegis/Thornmail distinction was verified at the time (Aegis `retaliate_on_miss`, Thornmail `thorns`, 4 trigger tests), but the whole rune system was then removed, so neither rune exists anymore and the issue is moot. |
| 11 | Level-up ability unlocks never appear to equip | **VERIFIED** | Engine: `pendingSlotChoices`, empty slot not auto-filled. UI harness U11a–U11h + U11f2: level-up reward modal has section 2 Ability Loadout with ★ NEW badges; Lv3 modal shows the 2 Lv3 unlocks per class as ★ NEW lines with descriptions (the Lv2 modal has no new pool abilities — its single "★ NEW" occurrence is the intro paragraph text "newly unlocked abilities are marked ★ NEW"); tree node pick and loadout swap work through real clicks/change events in the modal (the old rune-equip tests U11c/U11d were removed with the rune system, §11). Lv6 class slot stays empty with a pending choice and can be filled via `equipAbility` (engine harness) |

## 3. Full audit table

Classification before the fix: **hidden** (exists in engine, never shown) · **text-only** (described, no code) · **broken** (code contradicts the description) · **stale** (left over from v2/an older design) · **missing** (no description where one is needed).

### 3a. Data (`data/bg3/*.json`)

| Item | Before | What was done | Test proving it |
|---|---|---|---|
| Human starter ability name | Stale/duplicate: same name as the Human mechanic | Renamed to "Field Dressing Protocol" (the mechanic was later renamed "Healing Device" per Renato, 2026-12-05) | Final-review A-section; UI U5c/U5d |
| All 18 class passives + 9 race passives | Text-only: name/description only, no effect object | Effect objects added to all 27 passives | Engine harness 194/194 (passive handlers); coverage audit: all effect types present in engine |
| All race/class taglines | Incomplete/outdated (issue #5 pattern) | Rewritten as full summaries incl. mechanic + starter | UI U5a/U5c; MANUAL §3 cross-check |
| All 9 class starters | No cooldown (issue #6) | Cooldown 2 added (rit_wither_hex CD1, eng_shrapnel_grenade CD3) | Final-review A-section (all starters CD ≥ 1 or charges ≥ 1) |
| Deathless Hunger | Text-only exception (radiant/fire) | `preventedByDamageTypes: ["radiant","fire"]` in data + engine exception | Final-review B-section ×3 (rise / radiant stays dead / fire stays dead) |
| Rune of Aegis Retaliation | Duplicate of Thornmail (issue #10) | **SUPERSEDED — whole rune system removed 2026-12-05 (§11).** At the time the effect was changed to `retaliate_on_miss` (1d4 on melee miss) and verified by 4 trigger tests; the rune no longer exists. |
| Enemies | No `encounterRole` | `encounterRole` added (front/back/healer/archer) | Engine harness arena composition tests |
| Orckin passive/tagline | Broken: claimed "−50% Acid/Blight" — Blight is a tile surface, not a damage type; Acid later had zero damage sources | Resistance changed Acid → Poison per Renato 2026-12-05 (see §6(d)) | Final-review A-section (no "Blight" in Orckin resistance text) |
| Fleshweaver tree node "Living Fortress" (`tree_fleshweaver_carapace_4`) | Text-only/vacuous: `temp_shield_cap_doubled` — no shield cap exists anywhere in the engine | Effect REPLACED (not deleted) with implemented rule `first_hit_each_round_reduced_by_1`; description rewritten: "Your living carapace hardens: the first hit against you each round is reduced by 1." — then **moved in the 2026-12-05 redesign (§11)**: the Fleshweaver node is gone; the rule now lives on Warrior Bulwark "Iron Hide" (`tree_warrior_bulwark_2`), and the name "Living Fortress" is now Warrior Bulwark node 6 with a different rule (`on_enemy_melee_miss_free_move_1`). | Final-review B-section B7, re-pointed to the Warrior node (first hit each round −1, measured against the Warrior's innate DR 1: 5 → 3 first hit, 5 → 4 after, vs 4/4 without the node) |
| Sylvan Thorn-Archer passive | Text-only in practice: no enemy had `brushCoverAC`, so Eagle-Eye's `ignore_cover` could never fire | Passive given compound effect `{stat_modifiers, brushCoverAC: 2}` + description "+2 AC in bush/rubble" | Final-review B-section (Eagle-Eye: brush-cover AC 16 vs Scout, 14 vs Stalker) |
| 20 of 27 enemy abilities | Missing: empty descriptions | Short descriptions added, each derived strictly from the ability's own fields (dice, condition, range, cooldown, save) | Final-review A-section dice check (0 mismatches after fix); description sweep §4 |
| `en_shaman_curse` name | Broken: "Meteor-Blight Bolt (● Sunder & Slow)" — fields apply only Slowed, no Sundered | Renamed "Meteor-Blight Bolt (● Slow)" | Verified against fields (applyCondition slowed only) |
| `en_zealot_smite` name | Broken: "Purging Halberd Smite (● Radiant & Expose)" — no radiant damageType in fields; applies `illuminated`, not `exposed` | Renamed "Purging Halberd Smite (● Illuminate)" | Verified against fields (bonusDamageDice 1d6, onHitCondition illuminated 2) |
| 36 unreferenced tree rules + 10 unconsumed upgrade params (listed by data agent) | Text-only (suspected) | All implemented in the engine (see §3b) | Engine harness 194/194 at the time; coverage audit: 74 effect types, 74 tree rules, all 17 `ability_upgrade` params consumed. **Superseded by the 2026-12-05 redesign (§11):** trees rebuilt to 108 nodes (52 kept rules); 26 nodes and 20 rules dropped. |

### 3b. Engine (`src/core/bg3Combat.js`)

| Item | Before | What was done | Test proving it |
|---|---|---|---|
| All 9 race + 9 class + 6 enemy-faction mechanics | Hidden/text-only (various) | Implemented via effect handlers / dispatch | Engine harness 194/194 |
| All 27 passives | Text-only | Implemented via effect handlers | Engine harness 194/194 |
| All 24 runes | Mixed text-only | **SUPERSEDED — whole rune system removed 2026-12-05 (§11).** At the time all 24 were implemented (incl. `damage_redirect`, `reflect_first_spell`, `swap_and_counter_on_ally_down`, teleport rune — all previously "flags only") and verified by the engine harness 194/194 + description-vs-field check (24/24 match). |
| All 74 tree rules (incl. the 36 previously unreferenced) | Text-only | Implemented; 5 sampled by final review and read in code: `allies_adjacent_gain_plus1_ac`, `once_per_arena_refuse_death_at_1_hp`, `allies_within_2_gain_your_dr`, `on_enemy_melee_miss_free_move_1`, `second_turret_allowed` | Engine harness 194/194 at the time. **Superseded by the 2026-12-05 redesign (§11):** 108 nodes now carry 52 kept rules (36 ability unlocks, 20 ability upgrades, 52 new-rule effects); every node's effect has an engine handler (redesign harness 331/331). |
| All 17 `ability_upgrade` params | Unconsumed | Consumed in the engine | Coverage audit (`/tmp/coverage.js`) at the time. Redesign harness (§11) re-verifies every current upgrade param has a handler. |
| Deathless radiant/fire exception | Broken (rose regardless) | Implemented: rise blocked when the killing blow is radiant or fire | Final-review B-section ×3 |
| One-faction-per-arena | Broken (mixed by role) | Encounters built per faction; 128/128 arenas single-faction (levels 1–4, 6–9); boss arenas 5/10 stay scripted | Engine harness; final-review B-section |
| Reactions | Partial (auto-fired / no prompt) | Prompt Use/Save with charges; 1 use/round/hero + per-reaction cooldown | Engine harness; UI U6b (prompts seen in real play) |
| Issue #11 engine half | Missing | `pendingSlotChoices`; newly unlocked slot stays empty instead of auto-fill | Engine harness slots tests |
| `hexed` save penalty | Broken: Wither Hex promised "−1 to Saves" and the `hexed` tooltip said "−2", but only `hex_curse` (−2) was applied | `rollUnitSavingThrow` + hit-odds estimator now give −1 for `hexed`, −2 for `hex_curse`; `hexed` tooltip corrected to −1 | Final-review B-section (hexed −1 save test) |
| Ritualist Hex Lord node `maintain_2_hexes` | Text-only (rule existed, unhandled) | Implemented via concentration: a second `hexed` concentration merges (cap 2 targets; a third hex drops the oldest); non-hex concentrations still break the old one; breaking concentration clears all held hexes | Final-review B-section (1-hex vs 2-hex test) |
| Stalker Eagle-Eye `ignore_cover` | Text-only (rule existed, unhandled) | Implemented: `getEffectiveDefense(unit, state, attacker)` skips brush-cover AC (+2) when the attacker has `ignore_cover`; all 10 attack-resolution call sites pass the attacker | Final-review B-section (brush-cover AC 16 vs Scout / 14 vs Stalker) |
| `getCondition` crash | Broken: a unit without a `conditions` array crashed the game (found by the review driver calling `canUseAbility` with wrong arg order) | Hardened to `(unit?.conditions \|\| []).find(...)` | Final-review harness runs (no exceptions in any playthrough) |
| 6 bugs found by the engine agent's testing | Broken | Fixed: hexed vs hex_curse, formation dispatch, polarity pull path, save attacker param, Soul Siphon, Field Patch extraTargets | Engine harness 194/194 |
| `rit_wither_hex` | Broken: described as a hex but not concentration, so Hex Lord could not apply to it | `isConcentration: true`; renamed "Malediction Hex (▲ 🧠 +1d6 Damage & -1 Save)", description fixed ("+1d6 extra damage from any ally's hit", mentions Concentration and Hex Lord) | Final-review B-section (Hex Lord test uses it) |

### 3c. UI (`src/ui/app.js`)

| Item | Before | What was done | Test proving it |
|---|---|---|---|
| Mechanic visibility (issue #1) | Hidden | Mechanic cards on party screen ("Race Mechanic"/"Class Mechanic") + combat panel | UI U1a/U1c/U1c2/U1e |
| FOR/DES/CON/ESP display (issue #4) | Stale (attributes removed from the game) | Removed from all display; inspector showed Portuguese "CA" — fixed to "AC" | UI U4/U4b |
| Modifier breakdowns (issue #3) | Hidden | Breakdown tooltips on derived pills (Max HP / Attack Bonus, sources named) | UI U3a/U3b |
| Tooltips (issue #5) | Incomplete/outdated | Complete race/class tooltips (full passive text, correct starter names) | UI U5a–U5c |
| Reaction charges | Hidden | Charges shown in the reaction prompt modal | UI U6b; engine harness |
| Level-up reward modal (issue #11) | Missing | Section 2 Ability Loadout (was section 3 before the rune section was removed, §11) reusing `renderLoadoutHtml`, ★ NEW badges, empty-slot choice (`unfillUnchosenNewSlots`) | UI U11a–U11h, U11f2 |
| Stale v2 references | Stale | Default draft `deepdelver` → `warrior`; `buildFactionDrafts` no longer references `lin.racialClassId`; faction chip no longer references `racialClassId` | Grep: no `deepdelver` / `racialClassId` / "14 Classes" in `src/`, `index.html`, `MANUAL.md` |
| Portuguese UI strings | Stale (game must be all-English) | "Nenhuma dádiva ou condição ativa" → "No boons or conditions active"; "Ação Comum/Bônus/Livre" → "Common/Bonus/Free Action"; "Movimento Livre GW2 (Celeridade…)" → "Free Movement (Celerity grants +2 hexes!)" | Grep sweep (§4) |
| `src/core/bg3Combat.js` header + `VALID_CLASS_IDS` + `BG3_FEATS` | Stale v2 (14 classes, `deepdelver` feats) | Header "14 Classes (9 racial + 5 common)" → 9 classes; `VALID_CLASS_IDS` = exactly the 9 v3 classes; 2 `deepdelver` feats removed | Grep; engine harness 194/194 |
| `src/ui/icons.js` | Stale (`deepdelver`/`druid`/`paladin` icon keys, "(9 races x 14 classes)" comment) | Stale keys removed, comment fixed | Grep |

### 3d. Bundle (`data/data_bundle.js` — the offline/file:// fallback)

| Item | Before | What was done | Test proving it |
|---|---|---|---|
| Bundle stale after this turn's JSON changes | Stale: still had old Human starter name/tagline; deep-match failed on lineages/classes/enemies/runes | Regenerated from the CURRENT JSONs. No regeneration script survived, so the review wrote `tools/regen_bundle.js` (reads the current JSONs, writes the bundle with header counts) and regenerated. **Re-run `tools/regen_bundle.js` after any further data change.** | Node vm: bundle deep-matches all 5 current JSONs (final-review A7); bundle header counts 4 factions, 9 lineages, 9 classes, 33 items, 12 enemies (no runes key since the redesign, §11) |

## 4. Description sweep — implementations vs deletions

Every description/tooltip/manual line in data, `app.js` and `MANUAL.md` was swept against code. Ability cooldown/charge numbers in descriptions match their fields (checked programmatically); 5 sampled tree rules were read in the engine (see §3b). (The rune-description check is gone with the rune system, §11.)

**Implemented (were text-only, now work):** `hexed` −1 save penalty · `maintain_2_hexes` (Hex Lord) · `ignore_cover` (Eagle-Eye Sniper, with Sylvan Thorn-Archer `brushCoverAC` added so it can fire) · Living Fortress node effect (replaced, see below) · 20 enemy ability descriptions (were missing) · all 74 tree rules (now 52 kept rules / 108 nodes after the redesign, §11) · all 27 passives. (The "all 24 runes" item is gone with the rune system, §11.)

**Deleted / corrected (could not be made true):**
- Orckin "−50% Acid/Blight" → "−50% Poison" (Blight is a surface, not a damage type; Acid had zero damage sources in the game — Renato 2026-12-05, see §6(d)).
- `tree_fleshweaver_carapace_4` "Living Fortress" old text "maximum Temp Shield doubled" (`temp_shield_cap_doubled`, no shield cap exists) → replaced with the implemented rule "the first hit against you each round is reduced by 1" (replacement, not a bare deletion — flagged for Renato in the delivery report).
- `en_shaman_curse` name "Sunder & Slow" → "Slow" (no Sundered in its fields).
- `en_zealot_smite` name "Radiant & Expose" → "Illuminate" (no radiant damageType; applies `illuminated`, not `exposed`).
- Portuguese user-visible strings → English (11 strings: shove-collision log + obstacle labels, "Reação especial da criatura", "conjurou a zona de Concentração", "Invocação", "Reação Alquímica" ×2, fire-surface "FOGO" → "FIRE", prone stand-up log, "Nenhuma dádiva…", action names, movement tooltip). Remaining Portuguese exists only in code comments (`sfx.js`, `bg3Combat.js` header comments) — not displayed to the player.
- "CA" (Portuguese armor-class label) → "AC" in the combat inspector.
- MANUAL.md: Human starter (old mechanic-shared name) → "Field Dressing Protocol"; Aegis "(1d4 back on melee hit)" → "(1d4 back when an enemy misses you with a melee attack)" (moot since the redesign removed runes, §11); §3 race-passive table expanded to complete summaries (was omitting e.g. Dwarf +1 Damage / Prone immunity, Forged +1 DC / Cold resist, Ghoulkin leech numbers); §5 notes the loadout section in the level-up modal (now section 2); §10 notes arenas 1–4/6–9 are single-faction and boss arenas 5/10 are scripted mixed encounters; §7/§8/§12 rewritten for the redesign (15×13 maps, no runes, 2×6 archetype trees).

**All four former open questions are now decided (Renato 2026-12-05 — see §6):** choice mechanics now prompt the player instead of auto-picking (e); Twin Turrets grants a second Deploy charge (g); Healing Device fires before Abyssal Pact (f); the offhand defaults from `startingOffhand` (i). Earlier decisions: (a) Malediction Harvest own kill only; (b) Master Artificer bonus to the engineer; (c) Pack Hunt kept, Warg old passive deleted; (d) Orckin resistance Acid → Poison; (h) vacuous Warlord node deleted; Human mechanic renamed "Healing Device".

## 5. Playthrough results

> **Superseded by the 2026-12-05 loot-removal + balance pass (§12):** the full 10-arena run is now completed by the driver at both dice levels (final-review harness 40/40). The notes below are the pre-balance record, kept for the diagnosis history.

**Engine-level driver** (deterministic dice, party Human Warrior Aldric / Dwarf Battle Engineer Bruna / Elf Oracle Lyra; focus fire, range-aware movement with LoS scoring, heals at <75% HP, accepts reaction prompts):
- Arena 1: victory. Level-up: tree point + node purchase (no loot — runes removed, §11). Arena 2: victory. Lv6 class slot stays empty with a pending choice and can be filled via `equipAbility`. Scripted arenas 5 (Grand Marshal Varn) and 10 (Herald of the Fallen Star) build and play without exception/NaN.
- **Full 10-arena run NOT completed:** at 0.75 dice the driver is defeated at arena 3 (2/10); at 0.5 average dice it wins arenas 1–6 and is defeated at arena 7 (6/10) — up from arena 4 before the offhand-default fix (heroes now fight with their starting shields, +AC). Diagnosis from arena-3 debug: enemies' big damage dice under 0.75 rolls (e.g. Orckin Vanguard Shield Slam 15 dmg/hit vs heroes 27–35 HP), Blight-Caller heals +10, and the driver is naive (no loadout swaps, no positioning beyond range/LoS). No NaN HP and no exceptions anywhere in play. This is a driver/balance observation, not a crash — a human player with loadout swaps and positioning may go further; balance is untested by humans. (Verified 2026-12-05: the redesign did NOT change this baseline — the same harness run against the pre-redesign zip gives the identical arena 3 / arena 7 defeats, §11.)

**Real-UI playthrough** (node vm, real clicks only — skills-row clicks + canvas clicks, reaction Use/Save clicks):
- Arena 1 won, Lv2 reward modal (tree pick + loadout section), arena 2 won, Lv3 reward modal (★ NEW unlocks listed and equippable). Reaction prompts appeared and were answered in real play. About 70 seconds elapsed for both arenas. (Arena 2 was briefly lost by the old all-Save UI driver after the redesign shifted the random encounter stream — the driver now USES prompted reactions, like the engine driver, and wins; the encounter itself is winnable — the engine driver wins the same Elite Iron-Vanguard encounter at the same dice, 19/21 arena-2 wins overall. See §11.)
- Arenas 3–10 were NOT played through the UI; arenas 5/10 were only verified at engine level (bosses present and playable).

**Not run (pre-balance record):** no live browser playthrough (no browser in this review environment); no full 10-arena run in either driver. — Both limits still apply post-balance except the second: the engine driver now completes 10/10 (see §12); there is still no live browser playthrough.

## 6. Open questions for Renato (do NOT decide — engine recommendations verbatim where given)

(a) **Malediction Harvest kill attribution** — ✅ DECIDED by Renato 2026-12-05: **own kill only** ("Só quando o Ritualista mata"). Implemented: the legacy any-kill "Hex Harvest" heal (every Ritualist healed 4 + ESP on ANY Hexed death) was removed from `bg3Combat.js`, along with its unreachable Contagious Omen hex-jump (gated on v2 feat `cls4_ritualist_doomcaller`, granted by no v3 tree node); the reachable hex-jump is the Curse Spread tree rule, unchanged. Passive description/tagline/combat tooltip/MANUAL now say "when YOU slay a Hexed enemy". Test `~/workspace/malediction_harvest_test.js`: **8/8 PASS** (own Hexed kill +5 HP, full-HP +5 Shield, ally's Hexed kill heals 0, non-Hexed kill heals 0, no NaN, description/tagline wording, no legacy heal string left). The Soul Harvest tree node (+5 on slaying a Hexed enemy) is unchanged — it is a separate, own-kill-only source, so a Ritualist with that node who slays a Hexed enemy heals +5 (passive) + 5 (tree) = +10, and both descriptions say +5.
(b) **Master Artificer aura** — ✅ DECIDED by Renato 2026-12-05: **the ENGINEER** ("ele melhora o equipamento dele"). The engine already granted +1 AC / +1 Attack to the engineer near his own turret (`summonAuraBonusFor`, verified by the audit harness); the passive description and the class tagline were ambiguous ("while within 4 hexes of its creator" read as if the turret got the bonus) and now say explicitly "The Engineer gains +1 AC and +1 Attack while within 4 hexes of his own turret". Test `~/workspace/decisions_batch2_test.js`: **engineer near turret +1 AC / +1 Attack, far away 0, turret itself unchanged**.
(c) **Warg Pack Hunt wording** — ✅ DECIDED by Renato 2026-12-05: **keep Pack Hunt as the Natural Beasts faction mechanic; DELETE the Warg's old v2 passive** ("pode ser, essa é a ideia"). The v2 passive (advantage when another enemy is adjacent to the target) duplicated Pack Hunt's advantage exactly; the only genuinely new part of Pack Hunt is +1d4 after moving 4+ hexes. Removed: the flag and the passive from `briar_warg` in `enemies.json`, the flag-based advantage block and the dead +1d6 hit-path block (it checked for a mechanic id that exists nowhere in the data, so it never fired) from `bg3Combat.js`. The Pack Hunt advantage check is now by mechanic id (`hasMechanic(attacker, 'natural_beasts_pack_hunt')`) instead of the generic `on_attack` hook, so no other mechanic can gain it by accident. Test `~/workspace/decisions_batch2_test.js` §5: **Warg advantage only with a pack ally adjacent to the target, +1d4 after 4+ hexes for Warg and Spider, no trace of the old v2 passive anywhere in the project**.
(d) **Orckin resistance** — ✅ DECIDED by Renato 2026-12-05: **changed Acid → Poison** ("mude a resistencia/passiva pra algo que exista"). Acid had zero damage sources in the game; Poison exists (e.g. spider venom) and fits the Impure/blight theme. Changed in `lineages.json` (top-level `resistTypes`, passive effect `resistTypes`, tagline, passive description) and MANUAL.md. The Orckin MECHANIC Crater Adaptation is unchanged. Test `~/workspace/decisions_batch2_test.js`: **Orckin takes −50% poison damage**.
(e) **Choice-mechanic defaults auto-picked with no UI** — ✅ DECIDED by Renato 2026-12-05: **build the choice UI** ("mande criar a escolha"). All 8 choice mechanics now prompt the player instead of auto-picking: Engineer Modular Loadout and Warlord War Doctrine at arena start; Sparkbearer Magnetic Polarity, Beastkin Primal Metamorphosis and Forged Overclock at turn start; Ghoulkin Adaptive Feast on kill; Woodfolk Sylvan Swap on move; Oracle Foreseen Paths on a miss/failed save. Engine queues pending choices (`pushPendingChoice`/`getPendingChoices`/`resolveChoicePrompt`); the app drains them through a `#choice-modal` reusing the reaction-prompt flow; declining never consumes charges/uses. Test `~/workspace/choice_ui_test.js`: **52/52 PASS** (prompt appears with the right options, each option applies with the described numbers, declining leaves the mechanic unused, old auto-pick paths gone).
(f) **Human Healing Device vs Abyssal Pact drain order** — ✅ DECIDED by Renato 2026-12-05: **Healing Device first, Abyssal Pact after** ("primeiro o healing device, ai ele acaba e fica disponivel o abyssal pact neh?"). CONFIRMED as-is, no behavior change: on drop to 0 HP the `on_drop_to_zero` dispatch (Healing Device, once/arena) fires first and returns early if it rallies; the tree refuse-death rules (incl. Abyssal Pact, `once_per_arena_drain_revive`) are only reached if Healing Device did not fire. Descriptions clarified in `lineages.json` (Healing Device: "It fires before other refuse-death effects (such as Abyssal Pact)") and `classes.json` (Abyssal Pact: "It fires only if no other refuse-death effect (such as Healing Device) saved you from this drop"); the stale `'SECOND WIND!'` combat vfx text was fixed to `'HEALING DEVICE!'`. Test `~/workspace/final3_test.js` F1–F3: **PASS** (first drop → Healing Device rally at 6+Level, Abyssal Pact NOT consumed; second drop same arena → Abyssal Pact drains 2d8 and revives; without the node the second drop stays down).
(g) **Second turret charge gap** — ✅ DECIDED by Renato 2026-12-05, parent chose option (a): **the "Twin Turrets" tree node grants a second charge of Deploy Clockwork Turret**. Option (b) (turret shoots twice, renamed "Dual Barrel Turret") was rejected because it would collide with the existing "Autonomous Arsenal" node (turret acts twice per round) and would change the node's meaning; (a) implements the node exactly as written ("You may deploy and command a second Clockwork Turret"). Implemented in `instantiateHeroForArena`: when `second_turret_allowed` is held, `eng_deploy_turret` gets `chargesPerArena` 2 (the summon cap was already 2 with the node). Ability description updated ("1×/Battle • Max 1 Summon" + "(Twin Turrets node: 2×/Battle, Max 2 Summons.)"). Test `~/workspace/final3_test.js` T1–T4: **PASS** (with the node: 2 charges, two turrets coexist and act in one arena; without: 1 charge, second deploy refused).
(h) **Vacuous Warlord node** — ✅ DECIDED by Renato 2026-12-05: **DELETED** ("apaga o que nao faz nada"). The Warlord Warband node "Rally Mastery" was removed from `classes.json` — the Warlord tree then had 14 nodes (5/4/5) instead of 15 — and the now-dead frightened-cleanse handler was removed from `bg3Combat.js`. Nothing replaces it. Test `~/workspace/decisions_batch2_test.js`: **node id appears nowhere in data, code, MANUAL.md or VALIDATION.md**. Superseded in count only by the 2026-12-05 redesign (§11): all trees are now 2 branches × 6 = 12 nodes.
(i) **Offhand not defaulting from startingOffhand** — ✅ DECIDED by Renato 2026-12-05: **the offhand attack is ONLY for a second WEAPON** (dagger/sword); shields, totems, orbs give their AC/bonus only, no extra attack. Verified in code: the bonus-action offhand attack is added only when `offhand?.offhandWeaponDice` exists (`bg3Combat.js`, hero action build); `items.json` audit: only 3 items carry `offhandWeaponDice` (offhand dagger, engineer's hammer, hand-crossbow) — no shield/totem/orb does. FIXED the engine default gap: `computeHeroDerived` fell back to `startingWeapon`/`startingArmor` when equipment was missing but NOT to `startingOffhand`, so a hero without equipment fought with no offhand (and a versatile longsword two-handed, 1d10). Now the offhand defaults to `cls.startingOffhand` when it is `undefined`; an explicit `null` stays null (the player's deliberate "Free Hand (Versatile)" choice in the party screen is not overridden). All 5 UI creation paths already set `equipment.offhand = cls.startingOffhand`. Test `~/workspace/final3_test.js` O1–O8: **PASS** (warrior shield +2 AC, no offhand attack; free hand loses the +2 AC; scout dagger grants the bonus-action offhand attack; ritualist totem +1 Skill Save DC, no attack; oracle orb +1 AC, no attack; stalker has no offhand). Side effect, harness only: the audit engine harness heroes used to fight with no offhand (longsword 1d10 two-handed); with the fix they fight one-handed with their shield (1d8), so 6 expectations were corrected by −1 per longsword hit (Rend Mark 17→16, Commands 35→33 / 18→17, Death Sentence crit 2d10→2d8, Quarry 24→23 / 17→16) — the game behavior is the correct one, the old expectations were written against the bug.

Plus one review flag (not an engine question): the Warrior class ability "Second Wind (▲ Self-Heal & Brace)" vs the Human race mechanic — ✅ RESOLVED 2026-12-05: Renato renamed the Human mechanic to **"Healing Device"**, so the names no longer collide. The Warrior ability keeps its name.

**Harness maintenance (2026-12-05, not game changes):** the final-review UI harness (`~/workspace/final_review_ui_test.js`) had no handler for the new `#choice-modal`, so its driver stalled at the arena-start Engineer loadout prompt and arena 1 was never won (U6/U7/U11 failing) — the stub DOM's `querySelectorAll` also returned nothing, so the modal's buttons could never be clicked. Fixed the harness only: the stub now materialises `<button data-choice-option>` elements from `innerHTML` and `querySelectorAll('[data-choice-option]')` returns them; the driver answers an active choice modal with its first option in both the arena-1 and arena-2 loops (new test U6c: a choice prompt appeared and was answered through a real click). Three stale assertions in the same harness still used the Human mechanic's old name — updated to "Healing Device" (U1a, U5c, U1e). UI harness is now **28/28 PASS** (was 30/30 before the redesign removed the two rune-equip tests U11c/U11d; the arena-2 driver now USES prompted reactions instead of always saving them — the old all-Save driver lost a winnable arena-2 encounter after the redesign shifted the random encounter stream, see §11).

## 7. Known limitations / honest gaps (updated)

- **No live browser playthrough** — validation is node vm harnesses (engine + real UI clicks) + HTTP serving only. The engine driver now completes the full 10-arena run at both dice levels (see §12), but balance is still untested by humans.
- **Balance is tuned for the naive engine driver, not for humans** (see §12) — the driver uses only basic attacks + starter abilities, never tree-unlocked abilities, never focuses the healer first, and walks into cleaves. A human who uses the full kit will find the tuned game easier than the driver does, especially at average dice.
- **Undead waves at arenas 8–9 is the hardest non-boss fight at high dice** (see §12) — at 0.75 dice the naive driver loses it about half the time (Deathless revives + no recovery between waves); at average dice (0.5) it wins. A human with radiant/fire damage (which blocks Deathless revives) should do better than the driver there.
- **Choice-based mechanics now prompt the player** (choice UI built 2026-12-05, see §6(e)) — the 8 choice mechanics no longer auto-pick.
- **The vacuous Warlord Rally Mastery tree node is deleted** — Renato decided 2026-12-05 ("apaga o que nao faz nada"); all trees now have 12 nodes (2 branches × 6, redesign 2026-12-05, §11). See §6(h).
- **Campaign mode** is explicitly out of scope for v3 (comes later, after the game is polished).
- The Rogue Ore Automaton enemy from v2 was dropped (its niche is covered by the Sparkbearer class); the Pale Revenant (Undead) is new and reuses existing spectre art.
- Portuguese remains only in code comments (`sfx.js`, `bg3Combat.js` headers) — invisible to players.
- **Runes are removed** (2026-12-05, §11) — progression is tree-only until the loot redesign brainstorm.
- **The v2 equipment-loot system is removed** (2026-12-05, §12) — no loot rolls, no mid-run equipment swaps; `items.json` is the starting-equipment catalog only. Progression is talent-tree + ability loadout only until the loot redesign brainstorm.

## 8. History (v3 delivery pass, kept for reference)

> Historical record as written at the time — rune references below describe the game as it was then and are **superseded by the 2026-12-05 removal (§11)**, not silently deleted.

- **Engine smoke test — 40/40 passed** (`/tmp/smoke_v3.js`, node vm, real v3 data): Lv1 slots 2 class + 1 race auto-equipped; Lv4 unlocks race slot 2; Lv6 unlocks class slot 3; equip full → `needsReplace`; swap works. Tree: 1 point per level-up, purchase validates level gate + branch order, re-purchase rejected. Runes: roll 3 → equip 2 → 3rd forces replace. Reactions: 8 prompts offered and resolved (Save) during arena play; 1 reaction charge per round. Arena 1 → round 2 in 28 steps; all HP finite; Shove costs an Action; new conditions (`marked`, `overloaded`, `adapted`) present.
- **Integration test — 9/9 passed** (`/tmp/v3_integration.js`): tree purchase unlocks Iron Challenge, enters the pool, can be equipped. `healUnit(NaN)` does not poison HP (v2 NaN guards still present). 3rd rune rejected with `needsReplace`; 6 enemy factions present; all enemies have a faction mechanic + ≥2 abilities; mini-boss arena 5 / boss arena 10 present.
- **Integration fixes applied by the coordinator (delivery pass):** restored the 18 tree-only abilities from v2 definitions into classes.json as tree-only unlocks; wired runes.json icons to the new `rune_*.png` files.
- **Addendum — launch fix, 2026-12-05:** file:// fallback was the stale v2 bundle — regenerated from v3 JSONs; class picker ignored factions — fixed to offer 3 standard + 2 faction classes; stale v2 text ("14 Classes", "Racial + 5 Common") fixed. Zip rebuilt (390 files).
- **Addendum — audit+fix + final review, 2026-12-05:** this document's §§1–7. The "flags only (no gameplay effect)" and "stale bundle" limitations from the delivery pass are resolved (all rules/runes/passives implemented; bundle regenerated — see §§3b/3d). What remains open is §6 + §7.

## 9. Music — licensed MP3 tracks (2026-12-05)

Renato asked for real music in the dark-fantasy / arena / brutality style,
preferably 80s aesthetic, to replace the two synthesized WebAudio loops
(menu A-minor 76 BPM, combat D-minor 132 BPM — whose choice of key/tempo
was undocumented). All music is by **Kevin MacLeod (incompetech.com)**,
**CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/), attribution in
`MUSIC.md` and `MANUAL.md` §11.

| File | Track | Plays | Size / length |
|---|---|---|---|
| `assets/audio/menu_darkness_is_coming.mp3` | Darkness is Coming | Menu (loop) | 4.4 MB / 2:51 |
| `assets/audio/combat_volatile_reaction.mp3` | Volatile Reaction (7/4, blasting brass, pounding percussion — "suitable for fights, evil") | Combat (loop) | 4.0 MB / 2:45 |
| `assets/audio/stinger_victory.mp3` | Strength of the Titans, opening 20 s excerpt, faded out | Victory (one-shot) | 0.9 MB / 20 s |
| `assets/audio/stinger_defeat.mp3` | Hero Down, opening 20 s excerpt, faded out | Defeat (one-shot) | 0.5 MB / 20 s |

All MP3s 192 kbps, 44.1 kHz stereo, verified with ffprobe (valid headers,
durations as listed). Downloaded from incompetech.com direct MP3 URLs;
no copyrighted commercial music was used.

Integration (`src/audio/sfx.js`): `startMenuMusic`/`startCombatMusic` now
play the licensed MP3s through HTMLAudio (looped, relative paths — works
on http:// and file://); the 🎵 Music mute toggle still works; if a file
fails to load the game falls back to the old synthesized loop, and if a
browser blocks autoplay before the first click/keypress the track resumes
on the next user gesture. Victory fanfare uses the stinger file with the
synthesized fanfare as fallback; defeat now stops combat music and plays
the defeat stinger (`src/ui/app.js`, run-defeat path). SFX are unchanged
(synthesized Foley).

Verification: `node --check` passes on every `.js`; music smoke test
`/tmp/music_smoke_test.js` **20/20 PASS** (file playback, loop, track
switch, stop, mute, missing-file fallback, no-Audio fallback, stingers);
HTTP serve 200 on all 4 MP3s + index + sfx.js + app.js; final-review UI
harness **28/28 PASS** (game boots and plays arena 1–2 through the real
UI with the new music code). No live browser playthrough — the MP3s were
verified by ffprobe + vm, not by listening in a browser.

## 10. Magnetized Slam rework (2026-12-05, test issue #12)

**Problem (found by Renato while testing):** the Forged Lv4 race skill "Magnetized Slam (● Pull 1)" — Action, range 1, CD 2, 2d6 arcane, pull 1 — could never pull. At range 1 the target is already adjacent, and the hex it would be pulled into is the caster's own occupied hex, so `pullTargetToward` moved 0 hexes every time; only the damage worked. Every other pull ability in the game is range 4–5, pull 2.

**Renato's decision:** rework as **melee, push and knock down** — keep range 1, Action, CD 2, 2d6 arcane; replace the pull with push 1 hex away + Prone on a failed Fortitude save.

**Change (data only, engine pattern already existed — same as Orckin Crater Charge):**
- Old: `"Magnetized Slam (● Pull 1)"` — `pullTarget: 1`, `vfxStyle: "arcane_bolt"`, "…strike for 2d6 arcane damage and drag the enemy 1 hex toward you!"
- New: `"Magnetized Slam (● Knockback & Prone)"` — `pushTarget: 1`, `saveStat: "fortitude"`, `onFailCondition: { id: "prone", duration: 1 }`, `vfxStyle: "smash"` (same style as the other knockback abilities), "…strike for 2d6 arcane damage, hurling the enemy 1 hex back and knocking it Prone on a failed Fortitude save!"
- `data_bundle.js` regenerated (contains the reworked ability; no "Pull 1" text remains for it anywhere in data/code/MANUAL.md/VALIDATION.md). Two stale code comments updated (`pushTarget`/`pullTarget` lists in `bg3Combat.js`). MANUAL.md needed no change (it lists the ability by name only, "Magnetized Slam").

**Tests — `~/workspace/magnetized_slam_test.js`: 15/15 PASS**
- D0–D2 (data/bundle): no `pullTarget`, `pushTarget` 1, fort save, prone 1 turn, range 1, 2d6 arcane, Action, CD 2, Lv 4; name/description match; bundle contains the reworked ability, no old pull version.
- T1: open ground, save passes → 2d6 damage lands, target pushed exactly 1 hex away, NOT prone.
- T2: save fails → damage lands, pushed 1 hex, target Prone for 1 turn.
- T3: push blocked by an occupied hex behind the target → no crash, damage lands, target does not move (collision damage applies, as with all pushes).
- T4: Dwarf Stoneform target → damage lands, push ignored (first forced movement of the round), Stoneform round flag consumed.
- Regression: audit engine harness **194/194 PASS** (no harness expectation assumed the old pull behavior); `node --check` passes on every `.js`; `JSON.parse` passes on all 6 JSONs. No live browser playthrough.

## 11. Redesign 2026-12-05 — smaller maps, no runes, archetype trees

Renato's decisions (2026-12-05): cut the maps ~30% and make them more arena-shaped; remove the rune system entirely (loot redesign is a separate, later brainstorm); rebuild the talent trees as 2 branches × 6 nodes, each branch a different archetype. Work done only on the v3 project; v2 and the set-aside private-IP copies untouched. Backup of the pre-redesign project: `~/workspace/redesign-backup-2026-12-05/`.

### 11a. Maps — 15×13 (195 hexes)

Chosen dimensions: **15 columns × 13 rows** (`halfCols` 7, `halfRows` 6 — was 23×13, `halfCols` 11). Regular layouts: 299 → 195 hexes (**−34.8%**); boss layouts: 325 → 195 (**−40.0%**). Aspect ratio 1.77 → **1.15** (noticeably more square/arena-like). All 9 layouts rescaled (column coords × 7/oldHalfCols, rounded, clamped to ±7; rows unchanged; spawn collisions nudged along the row; feature positions deduped, cross-type dupes dropped, spawn hexes skipped). Each layout keeps its theme and tactical idea (forest ambush, hills climb, cave, etc.). `tacticalTag` text updated ("23×13"/"25×13" → "15×13") in every layout. Board renderer and `spawnEdgeReinforcements` are generic (read `board.halfCols`/`halfRows`) and needed no changes.

Verification: `/tmp/map_test.js` — **28/28 PASS** (all 9 layouts build at 15×13/195 tiles, all spawns on real unblocked tiles, every enemy reachable from heroes by BFS). Full arena simulations on the new layouts: engine driver wins arenas 1 and 2 (final-review C2/C4); UI driver wins arenas 1 and 2 through real clicks (§11d).

### 11b. Runes — removed entirely

The whole system is gone, with nothing replacing it yet (loot redesign is a later brainstorm — do not invent one):
- Data: `data/bg3/runes.json` deleted; all 24 `assets/icons/rune_*.png` deleted; `tools/regen_bundle.js` no longer reads runes; bundle has no `runes` key.
- Engine (`src/core/bg3Combat.js`): `RUNE_CATALOG`, `getRunePool`/`getRuneById`/`normalizeRuneIds`/`getHeroRunes`/`runeHasEffect`/`getRuneEffect`/`RUNE_ALIASES`, `rollRuneChoices`/`rollRuneChoicesForHero`/`equipRune`/`removeRune`/`applyRuneKillHooks`, `useBlinkStep`, all rune hooks (thorns, retaliate_on_miss, reflect_first_spell, damage_redirect, revive_once_per_arena, condition_immunity_first, reroll_save_once_per_arena, ignore_armor, reduce_first_hit_per_round, heal_on_kill/move_after_kill/death_zone, lifesteal, push_on_hit, mark_detonate, apply_poison_on_hit, crit_bleed, basic_attack_cleave, burst_attack_once_per_arena, crit_bonus, heal_grants_shield, ac_on_move, no_opportunity_after_damage, teleport_once_per_arena, extra_reaction_charge), rune-derived stats in `computeHeroDerived`, `runes`/`runeEffects`/`burstAttackReady` unit fields. `getMaxReactionCharges` now returns 1 always. Zero "rune" strings remain in `bg3Combat.js`. (The v2 equipment-loot functions `rollLootChoices`/`rollLootChoicesForHero` were left in place at the time — exported but unused by the UI — and were removed later, 2026-12-05, see §12.)
- UI (`src/ui/app.js`): runes.json fetch, the whole "2. Rune Reward" section of the level-up reward modal, rune click handlers, `lootChoicesByHero`/`runeReplacePending` state, "Runes carried" loadout line, tooltip rune texts, level-up intro rune line. The modal is now **talent-tree point + Ability Loadout (section 2) only**. Progression is tree-only. (The remaining v2 equipment-loot UI was removed later, 2026-12-05 — see §12.)
- Docs: Mercenaries faction description reworded (no loot-is-runes line); `assets/ART_README.md` rune-icon section replaced with a removal note; `styles.css` comment updated; MANUAL §7 rewritten (§11e); this document's current-state references updated, historical ones marked superseded.

Verification: no "rune" string in any user-visible UI text; no dead references (no code path reads a rune file/field); game boots, level-up flow works end-to-end (UI harness 28/28). Redesign harness `~/workspace/redesign_test.js` runes section: file/icons/engine/app strings/exports/unit fields/bundle key all gone, `grantLevelUp` grants exactly 1 tree point.

### 11c. Talent trees — 2 branches × 6 nodes, archetype-based

Every class now has **2 branches × 6 nodes = 12 nodes** (108 total: 36 `ability_unlock`, 20 `ability_upgrade`, 52 `new_rule`), levels 2–7 in branch order, 1 point per level-up (9 points, Lv2–10 — go deep in one archetype (6) and dip into the other (3), or split). Every node reuses an existing implemented effect — no text-only nodes (Renato's audit rule). Each branch is a distinct **archetype**, not defense vs offense.

| Class | Branch 1 (archetype) | Nodes | Branch 2 (archetype) | Nodes |
|---|---|---|---|---|
| Warrior | **Juggernaut** — unstoppable force | War Cry, Heavy Blows, Cleave Mastery, Shatterplate, Extra Attack, Champion's Might | **Bulwark** — hold the line | Shield Wall Training, Iron Hide, Fortress Stance, Unbreakable, Bastion Aura, Living Fortress |
| Scout | **Shadowblade** — unseen, untouchable | Smoke Vanish, Ghost Step, Phantom Strike, Unseen, Perfect Ambush, Executioner | **Blade-Dancer** — twin steel | Blinding Cut, Blade-Dancer's Poise, Gap Finder, Twin Fang, Cross-Fang Mastery, Flurry Mastery |
| Ritualist | **Hexmaster** — curses that spread | Hex Mastery, Nightmare Spike, Curse Spread, Doom Mastery, Hex Lord, Undying Hex | **Soul Reaper** — every death feeds you | Blood Pact, Siphon Thread, Soul Harvest, Shadow Hound, Life Leech, Abyssal Pact |
| Battle Engineer | **Demolitions** — bigger booms | Molotov Kit, Concussion Mortar, Shrapnel Mastery, Culverin Barrage, Overclock Gears, Big Guns | **Siegecraft** — the turret is the third arm | Deploy Turret, Field Patch, Turret Mastery, Mass Triage, Twin Turrets, Autonomous Arsenal |
| Sparkbearer | **Magnetist** — iron obeys | Lodestone Mastery, Magnetic Reposition, Alloy Mastery, Magnetic Storm, Iron Grip, Magnetar | **Gravitic** — weight is a weapon | Gravitic Press, Crush Mastery, Singularity, Conduit Aura, Event Horizon, Collapse Mastery |
| Warlord | **Warmaster** — orders are weapons | Press the Advance, Command Mastery, Iron Chieftain, Conquest Banner, Total War, Warmaster | **Executioner** — fear is a tactic | Dread Glare, Merciless Cleave, Morale Surge, Executioner, Decree Mastery, Death Sentence |
| Fleshweaver | **Mutant** — grow what the fight demands | Tendril Hook, Adrenal Surge, Spiked Carapace, Hyper-Adaptation, Apex Form, Perfect Organism | **Devourer** — eat the fallen | Vitae Graft, Gorge, Blood Frenzy, Soul Devourer, Undying Flesh, Apex Mastery |
| Oracle | **Fatemaster** — destiny is a tool | Threads of Clarity, Fate Mastery, Doom Mastery, Grand Prophecy, Time Lord, Weaver of Destiny | **Starlight** — the stars answer | Astral Raven, Starfall Spear, Astral Lance Mastery, Convergence Mastery, Mark Mastery, Supernova |
| Stalker | **Venom** — botanical death | Caltrop Pods, Toxic Mastery, Deadeye, Hemlock Mastery, Master Toxicologist, Plague Arrow | **Hunter** — one quarry, no escape | Canopy Step, Ghost, Quarry Mark, Twin Fangs, Quarry Mastery, Perfect Hunt |

**Dropped nodes (26):** Warrior Rallying Presence, Commanding Aura, Action Surge Mastery; Scout Dirty Tricks, Slippery, Master of the Field; Ritualist Ward Mastery, Bone Armor, Grave Chill Mastery; Engineer Combat Medic, Rivet Armor, Miracle Patch; Sparkbearer Harmonic Mend, Resonant Shield, Voice of the Deep; Warlord Unbreakable Morale, Legion; Fleshweaver Ossified Armor, Thornmail, Living Fortress; Oracle Chrono Mastery, Temporal Mend, Renewal Mastery; Stalker Shadow Strike, Vanish Mastery, Ghost of the Grove. (The Stalker feat `cls_stalker_ghost` "Ghost of the Grove" — stealth at start — is a different thing and stays.)

**Dropped rules (20, now zero references in `src/`):** `second_wind_heals_nearby_allies_2`, `enemies_within_2_disadvantage_vs_allies`, `bleeding_enemies_disadvantage_vs_your_saves`, `on_enemy_miss_free_move_2`, `bonus_action_dash_once_per_turn`, `reaction_grants_plus2_ac_to_adjacent_ally`, `plus1_ac_per_hexed_enemy_max_3`, `heals_cleanse_one_condition`, `healed_allies_gain_plus4_shield`, `once_per_arena_revive_ally_full_hp`, `shield_or_heal_self_plus4_shield`, `heals_and_shields_splash_within_3`, `aura_allies_immune_frightened`, `tactician_aura_6_hexes`, `plus1_ac_while_shielded`, `melee_attackers_take_1d6`, `heals_grant_plus2_movement`, `hidden_attacks_ignore_2_ac`, `kill_grants_hidden_and_free_move_2`, `once_per_arena_untargetable_until_next_turn`. Engine cleanup removed their handlers/flags (`_splashActive`, `_miraclePatchUsed`, `_frightenedImmune`, `_reactionAllyACPending`, `_bonusDashUsedThisTurn`, `_untargetable` all gone).

**Upgrades with no replacement node (tests removed, not fudged):** Time Shackle extraTargets (Oracle), Bone Chill weaken `extraEffect` (Ritualist — no `extraEffect` node remains in any tree), Oracle Decree of Renewal haste (Oracle has no haste node now; the Warlord's Decree Mastery haste via `warlord_total_assault` remains). **Moved:** `first_hit_each_round_reduced_by_1` moved from the old Fleshweaver "Living Fortress" node to Warrior Bulwark "Iron Hide" (`tree_warrior_bulwark_2`); final-review B7 re-pointed to it. **Renamed in text only:** engineer turret nodes "Clockwork Turret" → "Repeating Turret" (old branch name had leaked into descriptions).

### 11d. Harness updates and results (this redesign)

All harnesses in `~/workspace/` were updated for the redesign (rune loads/tests removed; dropped-rule tests removed; upgrade tests re-pointed to the new node ids — see below) and re-run against the rebuilt project:

| Harness | Result | Notes |
|---|---|---|
| Redesign harness (`redesign_test.js`) | **331 PASS, 0 FAIL** | Maps, runes-gone, trees (all 108 nodes) |
| Engine harness (`audit_engine_test.js`) | **145 PASS, 0 FAIL** | Was 194: rune section (~30 tests) + dropped-rule tests removed; 12 upgrade-param tests re-pointed to new node ids (e.g. extraStrikes `tree_scout_blades_3` → `tree_scout_blade_dancer_5`, chainTarget now on `oracle_astral_lance`, Field Patch extraTargets → `tree_battle_engineer_siegecraft_4`, Warlord haste → `tree_warlord_executioner_5`, war_taunt_challenge unlock → `tree_warrior_juggernaut_1`); Time Shackle/Bone Chill/Oracle-haste tests removed (no replacement node); the frightened-cleanse test now documents the deleted node and asserts the base heal strips Frightened |
| Final review (`final_review_test.js`) | **38 PASS, 2 FAIL** | A5/B4 rune tests + C3/C7 rune steps removed; B7 re-pointed to Warrior Iron Hide (measured against the Warrior's innate Veteran Conditioning DR 1: 5 → 3 first hit, 5 → 4 after, vs 4/4 without the node). The 2 failures are C7/C7b only — **unchanged baseline**: verified by running the same harness against the pre-redesign zip (`~/workspace/redesign-backup-2026-12-05/cronicas-v3-pre-redesign.zip`) — identical results there (arena 3 defeat at 0.75 dice, arena 7 at 0.5 dice). The redesign did not make the driver run worse |
| Final review UI (`final_review_ui_test.js`) | **28 PASS, 0 FAIL** | U11c/U11d rune-equip tests removed; U11a/U11b/U11h updated to section 2 loadout, no rune section. The arena-2 driver now USES prompted reactions instead of always saving them: the old all-Save driver lost a winnable arena-2 encounter (Elite Orckin Iron-Vanguard 41 HP + Vanguard + Blight-Caller) after the redesign shifted the random encounter stream — the encounter itself is winnable (competent engine driver wins it at the same 0.75 dice in 4 rounds; 19/21 arena-2 wins across random encounters with the UI party). U11g/U11h/U11f2 failed only as downstream of that defeat (stale Lv2 modal HTML) and pass with the fixed driver |
| Choice UI (`choice_ui_test.js`) | **52 PASS, 0 FAIL** | No changes needed |
| Final-3 decisions (`final3_test.js`) | **18 PASS, 0 FAIL** | Node ids updated: Abyssal Pact `tree_ritualist_soul_drain_5` → `tree_ritualist_soul_reaper_6`; Twin Turrets `tree_battle_engineer_clockwork_4` → `tree_battle_engineer_siegecraft_5` |
| Decisions batch 2 (`decisions_batch2_test.js`) | **24 PASS, 0 FAIL** | (3a) updated to the new tree count (12 nodes, 6/6); (4a) passes once this document no longer contains the old Human mechanic name |
| Malediction Harvest (`malediction_harvest_test.js`) | **8 PASS, 0 FAIL** | No changes needed |
| Magnetized Slam (`magnetized_slam_test.js`) | **15 PASS, 0 FAIL** | No changes needed |

`node --check` passes on every `.js`; `JSON.parse` passes on every `.json`; `data_bundle.js` regenerated via `tools/regen_bundle.js` and vm-verified to deep-match all 5 JSONs. **No live browser playthrough** (same honest limit as before); balance untested by humans.

### 11e. What was cut or changed from the old design (summary)

- Maps: 23×13 (299 hexes) → 15×13 (195 hexes); boss layouts 25×13 (325) → 15×13. Less room to kite; spawns are closer.
- Runes: entire system removed (24 runes, handlers, UI, icons, docs). Progression is tree-only. No replacement loot yet — that is a later brainstorm.
- Trees: 3 branches × 5 nodes (15/class, Warlord 14) → 2 branches × 6 nodes (12/class), archetype-based. 26 nodes and 20 rules dropped (listed above); 3 upgrade effects have no node anymore (Time Shackle extraTargets, Bone Chill weaken, Oracle haste). Node ids all changed to branch-based ids — any external reference to old ids (`tree_*_warband_*`, `tree_*_clockwork_*`, `tree_*_blades_*`, etc.) is stale.
- Power note: heroes lose the rune effects they used to pick up between arenas, so the party is somewhat weaker than before the redesign at the same level — the engine-driver full-run baseline did not move (arena 3 @0.75 / arena 7 @0.5, same as pre-redesign), but a human player will feel the missing loot until the loot redesign lands. **Superseded by the 2026-12-05 loot-removal + balance pass (§12): the remaining v2 equipment-loot system was removed, and combat was rebalanced so the driver now completes 10/10 at both dice levels.**

## 12. Loot removal + combat rebalance (2026-12-05)

Renato: take the loot system out for now (until he thinks of something different), and balance combat now that there is no item. Work done only on the v3 project; v2 and the set-aside private-IP copies untouched.

### 12a. Loot system — removed entirely

Verified before deleting: no code rendered a `[data-equip-item]` button anywhere (party screen uses `data-action="hero-weapon"` / `"hero-offhand"` selects for starting gear; the reward modal shows only Talent Tree + Ability Loadout). The three `[data-equip-item]` handlers were dead code behind a tooltip/comparison pair that only the loot UI used.

Removed:
- Engine (`src/core/bg3Combat.js`): `rollLootChoices` / `rollLootChoicesForHero` (were ~lines 7159–7193) and `compareEquipmentForHero` (~lines 7195–7333), plus their three exports. `rollLootChoices` rolled 3 tiered equipment choices per hero from `items.json`; `compareEquipmentForHero` built the loot-pick tooltip diff.
- UI (`src/ui/app.js`): `rewardState.equippedLootByHero` + `backupEquips` fields (~line 2191), `showEquipTooltip` (~lines 2442–2486), the `[data-equip-item]` branches of the `mouseover` / `mousemove` tooltip handlers (~lines 2573, 2586), and the `[data-equip-item]` block of the reward-modal click handler (~lines 2873–2890, which reset a hero's equipment to `backupEquips` and applied the picked loot item).
- Styles/HTML: `.loot-grid` / `.loot-item-card` / `.loot-item-card.picked` rules removed from `styles.css` (the shared rules survive as `.levelup-grid` / `.lvl-hero-card`); the "MODAL DE LEVEL UP & LOOT" comments in `styles.css` and `index.html` reworded. The `#equip-compare-tooltip` element stays — it is the shared floating tooltip, still used by `[data-tip-title]` tooltips (`showGenericTooltip`).
- Docs: MANUAL §7 now records that the equipment-loot leftovers were removed 2026-12-05 and that `items.json` is the starting-equipment catalog.

Kept deliberately (starting-equipment resolution, not loot): `data/bg3/items.json` (33 items, all `starter: true` — classes/lineages reference `startingWeapon`/`startingArmor`/`startingOffhand` from it, `computeHeroDerived` falls back to those), and the engine equipment primitives `getItemById` / `canHeroUseItem` / `resolveEquipmentWithHandRules` (hand rules for 2H vs offhand; still exported, currently unused by the UI after the loot removal — they are the canonical equipment helpers for the party-screen weapon/offhand selects and any future equipment work, and contain no loot logic: no rolling, no tiers, no choices).

Verification: `grep -ri "loot" src/ data/ index.html styles.css` returns nothing; the only "loot" strings left in the project are historical notes in `MANUAL.md`, this document, and `assets/ART_README.md`. `node --check` passes on every `.js`; all harnesses still pass (see §12d).

### 12b. Balance target

A reasonable party must be able to complete the 10-arena run. The engine-driver harness (final-review C7/C7b — a deliberately naive driver: basic attacks + starter abilities only, no tree-unlocked abilities, no healer focus, no positioning beyond range/LoS, reactions accepted when prompted) must reach arena 10 at standard dice, and arenas 1–9 must be won reliably, not by luck. Early arenas stay easy-ish; boss arenas 5 (mini-boss) and 10 (final boss) stay the hardest but fair. Numbers only: enemy HP/damage/AC, encounter sizes, hero HP/damage. No mechanics, abilities, tree nodes, reactions, or identity changed. No new systems invented.

Dice levels used: 0.5 = average dice (d20 11, damage dice at mean), 0.75 = high dice (d20 16, damage dice near max — the final-review harness's default), 1.0 = max dice (every die maxed/crit — extreme stress, not a tuning target). The probe (`~/workspace/balance_probe.js`, fresh party at arena level, encounter seed varied, combat dice fixed) measures per-arena win rates over 8 seeds plus full-run distributions; the diagnostic (`/tmp/fullrun_diag.js`) logs per-arena objective/faction outcomes of full runs.

### 12c. Tuning log

Baseline (pre-balance, measured 2026-12-05): final review 38/40 (C7 dies arena 3 @0.75, C7b dies arena 7 @0.5). Probe per-arena (8 seeds): @0.5 — A1–A2 8/8, A3–A4 7/8, A5 8/8 (33 rounds, 1 hero left), A6–A9 6/8, A10 0/8; @0.75 — A1–A2 6/8, A3 2/8, A4–A5 0/8, A6–A9 2–3/8, A10 0/8. Full runs: @0.5 0/8 reach 10 (best reach 9), @0.75 0/8 (best reach 4). Diagnosis: hero damage is flat all game (1d8+3) while enemy HP scales +4–7/level; at high dice enemies hit almost always and deal ~10–15/hit vs ~27–35 HP heroes, so the party loses the damage race in 2–3 rounds; arena 5/10 spawn HP (215/410) is unkillable at hero damage output.

- **Round 1** — Enemy `hpPerLevel` down (5→3, 6→4, 7→4, 4→3, Varn 8→5, Herald 9→6), `powerBonus` −1 all, `attackBonus` −1 all, base HP trims (Brute 34→30, Orckin 26→24, Zealot 27→24, Varn 56→50, Herald 115→100), damage dice down (Brute 2d6→1d10, Orckin/Zealot 1d10→1d8, Herald 2d8→2d6, Herald star lance/starfall 3d8→2d8), Shaman heal 2d6→1d6 (descriptions updated to match). Hero `baseHp` +2, `hpPerLevel` +1 (all classes). Encounters: healer joins Lv≥4 (was ≥3); waves 3→2 enemies per wave; survive reinforcements 3→2. Result: C7 dies arena 5 (was 3), C7b dies arena 7 (deeper, 113 steps). Probe @0.5: A1–A5 8/8, A6–A8 7/8, A9 8/8, A10 0/8; full runs 7/8 reach 9. Probe @0.75: A1–A2 8/8, A3 7/8, A4 5/8, A5 0/8, A6–A9 2–3/8, A10 0/8; full runs best reach 4. Harness fallout: Parry tests (audit + final-review B11b) failed — the warg's attack (16+3=19) no longer beats the warrior's effective AC 20 at 0.75 dice, so the "without Parry it hits" premise broke. Fixed in the harnesses only: the Parry block now rolls 0.9 (d20 19: 19+3=22 hits AC 20, Parry +4 → 24 still blocks it), restoring the test's intent.
- **Round 2** — Enemy basic damage dice down one step (1d8→1d6 for warg/spider/fusilier/sylvan/shaman/revenant/orckin/zealot, Brute 1d10→1d8, Herald 2d6→1d10), Herald `powerBonus` 4→3, hero `hpPerLevel` +1 again. Result: C7 dies arena 5, C7b dies arena 10 (was 7). Probe @0.5: A1–A6 8/8, A7–A9 7/8, A10 0/8; full runs 7/8 reach 9. Probe @0.75: A1–A4 8/8, A5 0/8, A6–A7 4/8, A8 5/8, A9 7/8, A10 0/8; full runs best reach 4.
- **Round 3** — Boss arenas: arena-5 Brute no longer Elite (loses the Lv≥5 elite extra attack), arena-10 adds (warg/shaman/zealot) no longer Elite, Herald `powerBonus` 3→2. Result: C7 dies arena 5 (36 steps, barely moved — Varn himself was the wall, not the adds).
- **Round 4** — Varn: basic 2d6→1d8, `powerBonus` 3→2, base HP 50→46, Judgment Cleave bonus +1d8→+1d4, pistol 2d6→1d8 (descriptions updated); Herald sweep cleave +1d8→+1d4. Diagnosis from the arena-5 trace: Varn dealt ~13 (basic) + ~20 (cleave) + extra attack + pistol + Decree free attacks ≈ 55–60/round and one-shot the engineer (61 HP → 11 in round 1). Result: C7 dies arena 7 (was 5), C7b dies arena 10. Probe @0.5: A1–A6 8/8, A7–A9 7/8, A10 0/8 (39 rounds — a grind the party loses); full runs 7/8 reach 9. Probe @0.75: A1–A5 8/8, A6–A7 4/8, A8 5/8, A9 7/8, A10 0/8; full runs reach 5–7.
- **Round 5** — Orckin + Brute `damageReduction` 1→0 (heroes' hits went 9→10 vs them); extra front joins Lv≥8 (was ≥6). Result: C7 dies arena 9 (was 7), C7b dies arena 10. Probe @0.5: A1–A7 8/8, A8 6/8, A9 7/8, A10 0/8; full runs 7/8 reach 9. Probe @0.75: A1–A7 8/8, A8 5/8, A9 7/8, A10 0/8; full runs reach 5–9.
- **Round 6** — Hero `basePower` 3→4 (all classes, +1 damage per weapon hit); enemy `powerBonus` −1 again (floor 1); Herald base HP 100→88, `hpPerLevel` 6→5. Result: **C7 (0.75) 10/10, C7b (0.5) dies arena 10** (110 steps). Audit harness fallout (intentional +1 per weapon hit): 5 expectations updated and documented in `~/workspace/audit_engine_test.js` — Commands 33→35 (dwarf 18 + human 17), Commands-without-node 17→18, Quarry 23→24 / 16→17 (mod 4→5), Canopy Ambush spec.mod assertion re-pointed from `des + 2` to `weaponFlat + 2` (the old form only held while weaponFlat happened to equal des = 3). Diagnosis from the arena-10 trace @0.5: the solo warrior could not hit the Herald at all — attack +9 vs AC 21 needs 12+, average dice roll 11, so 25 rounds of zero damage while Star Lance ground him down.
- **Round 7** — Herald AC 18→15 (effective AC 18 at Lv10: 15 + floor(9/3)). Result: **final review 40/40 — C7 10/10 @0.75 and C7b 10/10 @0.5.** No harness asserts Herald AC numerically, so no fallout.
- **Round 8** — Diagnostic (`/tmp/fullrun_diag.js`, 8 full runs @0.75 with per-arena objective/faction logging): every full-run loss was a `waves` objective vs **Undead** (1W/6L across arenas 4/7/8/9; every other combo won). Cause: Deathless revives multiply Undead effective HP by ~1.5× and waves stacked a second warband on top with no recovery between waves. Fix: `totalWaves` always 2 (was 3 at Lv≥4; the now-dead wave-3 block removed) and wave HP scale 0.92→0.85. Also fixed a real latent bug found while reproducing the case: `isMiniBoss`/`isBoss` existed only as runtime mutations set when arenas 5/10 are built, so an arena 6–9 built before arena 5 in the same session (e.g. a standalone probe run, or the B9 harness which builds 6–9 before 5) drafted Varn as a regular front-line enemy — twice in one wave (the front pool for Order Bandits is Varn alone, so the duplicate fallback returned him again). Fix: `"isMiniBoss": true` / `"isBoss": true` now in `data/bg3/enemies.json`; the engine mutations are redundant no-ops. Result: @0.75 full runs 4/8 reach 10 (was 2/8); A4/A7 waves/undead now won; A8 waves/undead 1W/2L, A9 0W/2L remain. @0.5 full runs 8/8, waves/undead won at every arena.
- **Round 9** — Revenant Soul Drain 2d6→1d6 (description updated; it heals the revenant for 50% of damage dealt, so this also halves its sustain). Result: @0.75 full runs still 4/8; A8 waves/undead 1W/2L, A9 0W/1L, plus one new 5-round loss (A7 survive/undead, seed variance in a chaotic deterministic system — the same encounter was won in the previous run). The cut did not move the combo, so no further Undead cuts were made: gutting Deathless or the ghoul/revenant kit would change faction identity for a driver artifact (a human with radiant/fire damage blocks Deathless revives outright, and the driver never uses tree-unlocked abilities).

Final enemy/hero numbers (before → after):

| Enemy | baseHp/hpPerLevel | AC | Atk | Pow | Basic dice | DR | Other |
|---|---|---|---|---|---|---|---|
| Warg / Spider / Ghoul / Fusilier / Sylvan / Shaman / Revenant | 20/5, 19/5, 16/4, 18/4, 17/4, 18/4, 20/5 → **20/3, 19/3, 16/3, 18/3, 17/3, 18/3, 20/3** | unchanged | +4/+4/+3/+4/+4/+4/+4 → **+3** | +3/+2/+2/+2/+2/+2/+2 → **+1** | 1d8 (ghoul 1d6) → **1d6** | 0 | Shaman heal 2d6→**1d6**; Revenant Soul Drain 2d6→**1d6** |
| Crater Brute | 34/7 → **30/4** | 15 | +5 → **+4** | +4 → **+2** | 2d6 → **1d8** | 1 → **0** | |
| Orckin Iron-Vanguard | 26/6 → **24/4** | 16 | +4 → **+3** | +3 → **+1** | 1d10 → **1d6** | 1 → **0** | |
| Ascended Sun-Zealot | 27/6 → **24/4** | 16 | +5 → **+4** | +3 → **+1** | 1d10 → **1d6** | 0 | |
| Grand Marshal Varn | 56/8 → **46/5** | 17 | +6 → **+5** | +4 → **+1** | 2d6 → **1d8** | 1 | Cleave +1d8→**+1d4**, pistol 2d6→**1d8**, `isMiniBoss` in data |
| Herald of the Fallen Star | 115/9 → **88/5** | 18 → **15** | +7 → **+6** | +5 → **+1** | 2d8 → **1d10** | 2 | Star lance/starfall 3d8→**2d8**, sweep +1d8→**+1d4**, `isBoss` in data |

| Hero class (all 9) | baseHp | hpPerLevel | basePower |
|---|---|---|---|
| Warrior / Warlord | 14 → **16** | 6 → **8** | 3 → **4** |
| Battle Engineer / Sparkbearer / Fleshweaver | 12–13 → **14–15** | 6 → **8** | 3 → **4** |
| Scout / Ritualist / Oracle / Stalker | 10–11 → **12–13** | 5 → **7** | 3 → **4** |

Encounter-size changes (`src/core/bg3Combat.js`): healer joins Lv≥4 (was ≥3); extra front joins Lv≥8 (was ≥6); survive reinforcements 3→2; waves 2 enemies per wave (was 3) and 2 waves total (was 3 at Lv≥4), wave HP scale 0.92→0.85; arena-5 Brute not Elite; arena-10 adds not Elite.

### 12d. Final harness results (2026-12-05, after all rounds)

| Harness | Result |
|---|---|
| Final review (`~/workspace/final_review_test.js`) | **40 PASS, 0 FAIL** — C7 full 10-arena run 10/10 @0.75, C7b 10/10 @0.5 |
| Engine harness (`~/workspace/audit_engine_test.js`) | **145 PASS, 0 FAIL** (5 expectations updated for the intentional basePower 3→4 change, see §12c round 6) |
| UI harness (`~/workspace/final_review_ui_test.js`) | **28 PASS, 0 FAIL** |
| Redesign harness (`~/workspace/redesign_test.js`) | **331 PASS, 0 FAIL** |
| Choice UI / Final-3 / Decisions batch 2 / Malediction / Magnetized Slam | **52 / 18 / 24 / 8 / 15 PASS, 0 FAIL** |

`node --check` passes on every `.js`; `JSON.parse` passes on every `.json`; `data_bundle.js` regenerated via `tools/regen_bundle.js` and vm-verified to deep-match all 5 JSONs (final-review A7). Zip rebuilt (`~/workspace/user/projects/cronicas-v3.zip`, testzip clean). **No live browser playthrough** (same honest limit as before); balance untested by humans.

### 12e. Final probe numbers

Probe (`~/workspace/balance_probe.js`): fresh party at arena level, 8 encounter seeds per arena, combat dice fixed. "Heroes alive" is the average number of heroes standing at the end (win or loss).

| Arena | @0.5 average dice | @0.75 high dice | @1.0 max dice (stress) |
|---|---|---|---|
| 1 | 8/8, 4.1 rounds, 3.00 alive | 8/8, 4.3 rounds, 2.25 alive | 7/8, 2.8 rounds |
| 2 | 8/8, 5.8 rounds, 3.00 alive | 8/8, 5.5 rounds, 2.13 alive | 5/8, 3.1 rounds |
| 3 | 8/8, 6.8 rounds, 3.00 alive | 8/8, 5.9 rounds, 2.25 alive | 5/8, 4.1 rounds |
| 4 | 8/8, 10.4 rounds, 2.63 alive | 8/8, 7.3 rounds, 2.38 alive | 3/8, 4.9 rounds |
| 5 (mini-boss Varn) | 8/8, 12.0 rounds, 2.00 alive | 8/8, 9.0 rounds, 2.00 alive | 0/8, 4.0 rounds |
| 6 | 8/8, 9.4 rounds, 2.75 alive | 8/8, 7.5 rounds, 2.13 alive | 5/8, 5.1 rounds |
| 7 | 8/8, 12.9 rounds, 2.88 alive | 8/8, 7.3 rounds, 2.25 alive | 8/8, 5.9 rounds |
| 8 | 8/8, 18.1 rounds, 2.00 alive | 8/8, 13.6 rounds, 1.38 alive | 5/8, 6.0 rounds |
| 9 | 8/8, 19.8 rounds, 1.75 alive | 7/8, 11.8 rounds, 1.38 alive | 5/8, 6.1 rounds |
| 10 (boss Herald) | 8/8, 34.0 rounds, 1.00 alive | 8/8, 17.0 rounds, 1.00 alive | 0/8, 10.0 rounds |
| **Full 10-arena runs (8 seeds)** | **8/8 reach arena 10** | **4/8 reach arena 10** (reached 6:1, 7:2, 8:1, 10:4) | **0/8** (die at arenas 1–2 mostly) |

Reading: at average dice (0.5) the driver wins everything, everywhere — early arenas with the whole party standing, the final boss by a thread (34 rounds, 1 hero left). At high dice (0.75) every arena standalone is 7–8/8, and the final-review harness run (C7, one fixed encounter stream) completes 10/10; with varied encounters, full runs complete 4/8 — all four losses are Undead waves/survive at arenas 7–9 (Deathless-revive attrition, see §12c rounds 8–9 and §7). At max dice (1.0, every die maxed — every enemy hit a crit-strength max roll) the game is not winnable by the naive driver; that level is an extreme stress case, not a tuning target — a human there would still have reactions, positioning, and tree abilities the driver never uses.

## 13. Music volume fix + volume sliders (2026-12-06)

Renato: the battle music was WAY too loud; then corrected — the menu music is PERFECT (do not touch), EVERY other music track is absurdly loud. Cause: all MP3s played at fixed volumes (tracks 0.4, stingers 0.5) despite very different mastering levels.

Measured loudness (ffmpeg `volumedetect`, mean dB): menu "Darkness is Coming" -18.4 dB, combat "Volatile Reaction" -9.4 dB, victory stinger -13.0 dB, defeat stinger -17.2 dB. New base volumes (element volume at slider 100%), all matched to the menu's perceived loudness: menu 0.4 (UNCHANGED), combat 0.14 (0.4 * 10^(-9/20)), victory stinger 0.21 (0.4 * 10^(-5.4/20)), defeat stinger 0.35 (0.4 * 10^(-1.2/20)).

Volume sliders: Music + SFX, 0–100, next to the 🎵 Music toggle on the party screen (`vol-music-party` / `vol-sfx-party`) and the arena screen (`vol-music-arena` / `vol-sfx-arena`). They apply LIVE (playing track, synth fallback gain, stingers, Foley bus), persist in localStorage via `App.meta` (`musicVolume` / `sfxVolume`), and stay in sync across both screens. Mute is separate from volume: the 🎵 toggle stops/starts the music and remembers the slider level; slider at 0 is silent but keeps the track "on". SFX route through a dedicated `sfxGain` bus so the SFX slider never touches the music.

Tests: volume smoke test `/tmp/volume_test.js` 22/22 (file volumes per track, live slider, clamping, stinger scaling, mute preserves level, SFX bus routing + live gain, synth fallback gain). Regression: audit engine 145/145, UI harness 28/28, redesign 331/331, final review 40/40, choice UI 52/52, malediction 8/8, magnetized slam 15/15. Honest limit unchanged: no live browser playthrough — Renato judges the new levels by ear.

## 14. Missing hero art + image fallback (2026-12-06, test issue #13)

Renato found the Elf Stalker with a broken image on the party screen. Root cause: `getHeroVisualPaths` built `assets/portraits/rc_<race>_<class>.jpg` / `assets/standees/rc_<race>_<class>.png` with NO fallback, and 12 of the 45 valid race x class combos had neither file: human+sparkbearer, dwarf+battle_engineer, dwarf+sparkbearer, forged+battle_engineer, orckin+fleshweaver, beastkin+warlord, beastkin+fleshweaver, ghoulkin+warlord, elf+stalker, woodfolk+oracle, aetherborn+oracle, aetherborn+stalker.

Fix, two halves:
1. **Art generated (24 files):** 12 portraits (256x256 JPG, bust, dark background) + 12 standees (512x512 RGBA PNG), painterly dark fantasy matching the existing rc_ art, each depicting that race as that class. Standees were generated on solid black and keyed out (flood-fill from borders + 1px feather); transparency check 12/12 PASS (corner alpha 0, center opaque 0.59–0.93), recorded in `assets/TRANSPARENCY_CHECK.txt` — now 133/133 standees PASS. Zero safety blocks, zero fallbacks used.
2. **Fallback so it can never happen again:** `getHeroVisualPaths` now also returns `portraitFallback` / `standeeFallback` (same race as Warrior — every race has Warrior art in both formats); carried through `computeHeroDerived` and arena unit objects. UI: a capture-phase `document` error listener swaps any `<img data-fallback="...">` to its fallback once (no loop); all 6 hero `<img>` tags (party builder portrait/standee, turn card, 3 unit cards) carry `data-fallback`. Board renderer: `_getImage` records broken sources, `_getUnitImage(unit, kind)` returns the fallback when the primary is broken or complete-but-empty. No mechanics changed.

Tests: focused harness `~/workspace/issue13_test.js` **14/14 PASS** — all 45 combos have both files on disk; fallbacks correct for all 45 + fallback files exist; real app in node vm (existing UI-harness stub): party screen renders Elf Stalker with the new portrait + standee and both `data-fallback` attributes; error listener swaps a broken img once and never loops; `_getUnitImage` returns primary when healthy, fallback when broken. Regression: UI harness 28/28, audit engine 145/145, `node --check` on every .js, JSON unchanged. Honest limit unchanged: no live browser playthrough — Renato sees the new art in the live game.
