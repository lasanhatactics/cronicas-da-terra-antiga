# Chronicles of the Arena — v3 Mechanics Manual

> **Chronicles v3** — a full redesign of the v2 game. Same d20 core, new identity: race and class mechanics, ability slots, a class-only talent tree, prompted reactions, and enemy factions that play like heroes. There is no loot system right now (runes removed 2026-12-05 — see §7).

## 1. The d20 core (unchanged from v2)

- Attack: roll 1d20 + fixed modifier vs the target's defense. Natural 20 = critical hit, natural 1 = automatic miss.
- Saving throws: 1d20 + fixed modifier vs a DC.
- **No attributes.** Modifiers are fixed per race + class + level (gear is fixed starter gear — see §5).
- Combat is turn-based on a 15×13 hex grid, 3-hero party, 10 arenas, fog of war, waves and objectives (eliminate / survive / capture / boss).

## 2. Factions — identity is mechanical now

| Faction | Identity | How it plays |
|---|---|---|
| **The Order** | Technology | Drones, turrets, shields, gadgets, overclock. Strength in formation and gear. |
| **The Impure** | Adaptation | Mutations, feasts, rage, war doctrines. Grows stronger from damage and kills. |
| **The Ascended** | Field control & movement | Blinks, swaps, zones, fate. Wins by being where the enemy is not. |
| **Mercenaries** | Random team | A random party of 3 from any faction/class — enters the game directly. |

## 3. Races — mechanic + passive + 4 abilities

Every race has its own **mechanic** (always-on, rule-changing) and a passive, plus 4 active abilities. You equip **2** of the 4.

| Race | Faction | Mechanic | Passive |
|---|---|---|---|
| Human | Order | **Healing Device** — once per arena, rally at 6+Lv HP, cleanse, allies +4 shield | Imperial Discipline (+3 HP, +1 Atk, +2 Init, Will/Fear Adv., −50% Shadow) |
| Dwarf | Order | **Stoneform** — ignore the first push/pull each round, first Prone each arena | Deep-Stone Constitution (+5 HP, +1 Damage, DR 1, Knockback/Prone Immune, Fortitude Adv., −50% Poison & Fire) |
| Forged | Order | **Overclock Core** — once per arena: extra bonus action + +1d6, then Slowed 1 turn | Awakened Ore Chassis (+4 HP, +1 AC, +1 DC, Bleed & Poison Immune, Fortitude Adv., −50% Cold) |
| Orckin | Impure | **Crater Adaptation** — first hit of each new damage type per arena grants −50% resistance to it | Crater-Hardened Blood (+5 HP, +1 Damage, Fortitude Adv., −50% Poison, Undying 1×/battle at 6+Lv HP) |
| Beastkin | Impure | **Primal Metamorphosis** — choose Swift / Thick Hide / Rending Claws each turn | Feral Regeneration & Claws (6 Mov, +2 HP/turn, Crit 19–20, Reflex Adv., −50% Cold) |
| Ghoulkin | Impure | **Adaptive Feast** — on kill choose +1 AC / +1 dmg / +2 HP-per-turn (max 3) | Ravenous Metabolism (+3 HP, +1 Damage, heal 5+Lv÷2 on kill, +2 HP leech vs afflicted, Fortitude Adv., −50% Shadow & Poison) |
| Elf | Ascended | **Aether Field** — adjacent enemies can't Disengage/bonus-move; allies in 3 ignore difficult terrain | Innate Soulcraft (+1 HP, +1 Atk/DC, +1 Init, 12 Sight, Will & Paralysis Adv., −50% Arcane) |
| Woodfolk | Ascended | **Sylvan Swap** — once per turn, swap places with an ally within 2 when you move | Living Bark & Sylvan Adaptation (+2 HP, +2 HP/turn, ignores terrain, +2 AC in Brush/Rubble, Reflex Adv., −50% Poison) |
| Aetherborn | Ascended | **Winged Momentum** — after moving 3+, next attack has Advantage + pushes 1; move over enemies/obstacles | Ascended Wings & Grace (+3 HP, +1 AC, +1 Init, Will & Reflex Adv., −50% Radiant & Shadow) |

Race abilities (starter is fixed at Lv1; the other three unlock at Lv4 / Lv6 / Lv8):
- **Human:** Field Dressing Protocol (starter) · Tactical Uplink · Suppressing Fire Protocol · Rally Beacon
- **Dwarf:** Blasting Powder Charge (starter) · Seismic Stomp · Iron Wall Stance · Blast-Furnace Jet
- **Forged:** Memory of the Ore (starter) · Magnetized Slam · Repair Nanite Swarm · Overclock Burst
- **Orckin:** Intimidating Roar (starter) · Blood Frenzy · Crater Charge · Adaptive Hide
- **Beastkin:** Predator's Instinct (starter) · Feral Leap · Pack Howl · Rending Maul
- **Ghoulkin:** Devour Vitality (starter) · Flesh Mend · Paralytic Spit · Grave Mist
- **Elf:** Glimmer Step (starter) · Fate Thread · Star Shard · Temporal Echo
- **Woodfolk:** Vanish into Foliage (starter) · Thorn Wall · Sylvan Mend · Root Swap
- **Aetherborn:** Winged Bound (starter) · Radiant Dive · Halo Ward · Sky Hook

## 4. Classes — mechanic + passive + 6 abilities + tree

Every class has its own **mechanic**, 2 passives at Lv1, 1 reaction, and 6 active abilities. You equip **3** of the 6.

### Standard classes (shared by all factions)
- **Warrior** — Mechanic: **Shield Wall**. Branches: **Juggernaut** (unstoppable force — taunt the field, then break it) / **Bulwark** (hold the line — shields, armor, refusing to fall). Starters: Shield Bash Knockdown, Sweeping Steel Arc.
- **Scout** — Mechanic: **Slipstream**. Branches: **Shadowblade** (unseen and untouchable — smoke, ghosts, perfect ambushes) / **Blade-Dancer** (twin steel — gaps, flurries, duelist poise). Starters: Tendon Slash, Vault Behind Guard.
- **Ritualist** — Mechanic: **Malediction Web**. Passive **Malediction Harvest**: +1d6 Shadow vs Hexed/debuffed, and +5 HP (+5 Shield if full) when YOU slay a Hexed enemy — an ally's kill does not heal you. Branches: **Hexmaster** (curses that spread, deepen and refuse to lift) / **Soul Reaper** (every death feeds you — harvests, leeches, dark bargains). Starters: Soul-Rending Bolt, Malediction Hex.

### Faction classes (2 per faction — unmistakably theirs)
- **Order — Battle Engineer** — Mechanic: **Modular Loadout** (arena-start gadget choice). Branches: **Demolitions** (bigger booms — molotovs, mortars, grapeshot) / **Siegecraft** (the turret is the third arm — deploy, upgrade, multiply). Starters: Armor-Piercing Shot, Shrapnel Frag Grenade.
- **Order — Sparkbearer** — Mechanic: **Magnetic Polarity** (Attract/Repel each turn). Branches: **Magnetist** (iron obeys — pulls, storms, grips) / **Gravitic** (weight is a weapon — crush, slow, collapse). Starters: Resonant Fault Pulse, Lodestone Attraction.
- **Impure — Warlord** — Mechanic: **War Doctrine** (arena-start Assault/Bulwark/Hunt). Branches: **Warmaster** (orders are weapons — strikes, advances, banners) / **Executioner** (fear is a tactic — dread, cleaves, death sentences). Starters: Tactical Opening Slash, Command: Strike Now!
- **Impure — Fleshweaver** — Mechanic: **Adaptive Organs** (mutation charges from unresisted damage). Branches: **Mutant** (grow what the fight demands — hooks, surges, spikes) / **Devourer** (eat the fallen — grafts, gorges, frenzy). Starters: Bone-Scythe Rend, Consume Essence.
- **Ascended — Oracle** — Mechanic: **Foreseen Paths** (2 forced rerolls per arena). Branches: **Fatemaster** (destiny is a tool — threads, prophecies, rewritten outcomes) / **Starlight** (the stars answer — ravens, lances, supernovas). Starters: Astral Lance, Soul-Light Mend.
- **Ascended — Stalker** — Mechanic: **Ghost Trail**. Branches: **Venom** (botanical death — poisons that spread, bite, bloom) / **Hunter** (one quarry, no escape — steps, ghosts, marks). Starters: Neurotoxin Arrow, Briar-Snare Shot.

Each class also has 4 more abilities that unlock at Lv3 / Lv3 / Lv5 / Lv7, plus 2 **tree-only** abilities that only appear when bought in the talent tree (e.g. Warrior's Iron Challenge and Fortress Stance, Engineer's Molotov Incendiary, Oracle's Celestial Convergence).

## 5. Ability slots — abilities are equipment

- Each hero has **5 slots**: 2 Race + 3 Class. Generic actions stay outside slots: **Basic Attack, Dash, Shove**.
- **Lv1 (fixed starters):** 2 class abilities + 1 race ability equipped (3 of 5 slots filled). Starters are FIXED — customization comes later.
- **Lv4:** 2nd race slot unlocks. **Lv6:** 3rd class slot unlocks.
- Unlockable abilities enter the pool at Lv3 / Lv5 / Lv7 (class) and Lv4 / Lv6 / Lv8 (race). Swap equipped abilities in the party/loadout screen — and in the level-up reward modal, which has its own Ability Loadout section (section 2) where newly unlocked abilities are marked ★ NEW and can be equipped into empty slots.
- **Shove** is a universal action: costs your Action, d20 vs DC 10 + target STR/DEX, pushes the target 1 hex.

## 6. Reactions — use it or save it

Reactions **never fire automatically**. When a trigger happens (attacked, damaged, ally damaged, enemy moves away…), the game pauses and asks: **Use <reaction>? [Use] [Save]** — with the reaction's description and remaining charges.

- **Recharge:** 1 reaction use per round per hero (resets at round start), plus the reaction's own cooldown in turns.
- Saving costs nothing and you can be asked again next round.
- You can also pre-arm a reaction from the action bar (fires once, then disarms).
- Enemies use reactions too, only when it would prevent a kill or save an ally, and they spend the same per-round charge.

## 7. Loot — removed for now

**No weapon upgrades at all.** Weapons and armor are fixed per class/race and define the basic attack (an Orckin Warrior always uses an axe). **There is no loot system in v3 right now:** the rune system (24 runes, max 2 per hero, picked on level-up) was removed on 2026-12-05 — it was not doing a good job, and the random-loot feel of v2 is missed. The last v2 equipment-loot leftovers (rolling 3 equipment choices per hero after an arena, equipping loot mid-run) were removed on 2026-12-05 as well: nothing rolls or equips loot anymore, and the level-up reward modal is talent-tree point + Ability Loadout only. `data/bg3/items.json` is now purely the **starting-equipment catalog** (each class/race references its starting weapon/armor/offhand from it). Progression is **talent-tree + ability loadout only** until the loot redesign happens (a separate brainstorm, later). Nothing replaces loot yet.

## 8. Talent tree — class-only, no lottery

Level-ups give **1 tree point** (no random talent draws anymore). Spend it in your class's tree: **2 branches × 6 nodes = 12 nodes per class**, bought in order, gated by level (nodes at Lv 2–7; 9 points for 12 nodes, so choices matter — go deep in one archetype (6 nodes) and dip into the other (3), or split). Each branch is a different **archetype** — a distinct playstyle, not defense vs offense (e.g. Battle Engineer: **Demolitions** bombs/gadgets vs **Siegecraft** turret/firearms). Nodes unlock abilities, upgrade abilities (push, cleave, conditions, AoE, extra strikes), or add new rules (crit 19–20, extra attack, regen, kill-restores-reaction…). Every node works in the engine — no text-only nodes.

## 9. Buffs & debuffs — effects that change decisions

Generic +2/−2 buffs were replaced where possible with rule-changing effects: **Marked** (detonates +1d6 when an ally hits the marked enemy), **Overloaded** (locks your Action next turn), **Adapted** (resistance swapped to the last damage type taken), pushes out of zones, marks, overloads, resistance swaps.

## 10. Enemy factions — they play like heroes

Enemies have a basic attack, a **faction mechanic**, and 2–3 abilities — the same structure as heroes. Arenas 1–4 and 6–9 are single-faction (one enemy faction per arena); the boss arenas are scripted mixed encounters: arena 5 is Grand Marshal Varn with a mixed retinue, arena 10 is the Herald of the Fallen Star with a mixed retinue.

| Enemy faction | Mechanic | Enemies |
|---|---|---|
| **Wild Impure** | Feral Adaptation — survivors gain +1 dmg, heal 4 when an ally falls | Orckin Iron-Vanguard, Impure Blight-Caller |
| **Order Bandits** | Salvage Discipline — +1 Atk in formation; survivor free-moves 3 on ally death | Order Flintlock Fusilier, **Grand Marshal Varn (mini-boss, arena 5)** |
| **Ascended Extremists** | Purifying Light — hits mark Illuminated; +1d4 vs Illuminated, no Stealth | Ascended Sun-Zealot, Ascended Thorn-Archer |
| **Natural Beasts** | Pack Hunt — Advantage when an ally is adjacent; +1d4 after moving 4+ | Mutated Crater-Warg, Deep-Vein Giant Spider |
| **Unnatural Beasts** | Meteor Corruption — hexes left behind become blighted (1d4 shadow) | Meteor Crater Brute, **Herald of the Fallen Star (boss, arena 10)** |
| **Undead** | Deathless Hunger — first 0 HP per arena revives at half HP unless killed by radiant/fire | Feral Ghoul Scavenger, Pale Revenant |

## 11. Animations & sound — generic, per type

- **Ranged:** a projectile (arrow/bolt) visibly flies from attacker to target (~300 ms) before the hit lands.
- **Melee:** a quick diagonal slash/cut overlay on the target, plus hit shake and floating damage numbers.
- **Magic:** a radial burst on the target.
- **Sound:** sound effects are synthesized WebAudio (Foley engine — bow twang/whoosh, sword swoosh + thud, zap, hit, death). Music is licensed MP3 files in `assets/audio/` (see `MUSIC.md` for full credits): menu "Darkness is Coming" and combat "Volatile Reaction" by Kevin MacLeod (CC BY 4.0), plus victory/defeat stingers (excerpts of "Strength of the Titans" / "Hero Down"). Volume: Music and SFX sliders (0–100) sit next to the 🎵 Music toggle on the party and arena screens; they apply live, persist between sessions, and mute is separate from volume (muting remembers the slider level). Track levels are measured, not guessed (ffmpeg volumedetect mean dB): menu -18.4 dB at volume 0.4, combat -9.4 dB at 0.14, victory stinger -13.0 dB at 0.21, defeat stinger -17.2 dB at 0.35 — all matched to the same perceived loudness. Mute via the 🎵 Music button (SFX mute is separate). If an MP3 fails to load, the game falls back to the old synthesized WebAudio loop (menu A-minor 76 BPM, combat D-minor 132 BPM). The game works silently if audio is unavailable.
- **Art:** all board standees are transparent PNGs (alpha channel, no black rectangles). Portraits are framed and opaque. New art in v3: 9 class-signature ability icons (the 24 rune icons were removed with the rune system — see §7); race portraits, class standees, enemy art and maps are reused from v2 where they fit. The 12 race x class combos that had no art (e.g. Elf Stalker) got portraits + standees on 2026-12-06, and every hero image now has a same-race Warrior fallback, so a missing file can never show a broken image.

## 12. What is NOT in v3

- **Campaign mode** — comes later, only after the whole game is polished.
- Weapon/armor upgrades — removed by design; progression is the class tree only, no loot system for now (see §7).

## 13. Balance (2026-12-05)

The game is tuned so a reasonable party can complete all 10 arenas: early arenas are easy-ish, the difficulty climbs steadily, and the boss arenas — 5 (Grand Marshal Varn) and 10 (Herald of the Fallen Star) — are the hardest fights but fair. There is no loot and no equipment upgrades (see §7): progression is the class talent tree + ability loadout, and enemies were tuned around that (lower enemy damage/HP scaling, smaller reinforcement waves). Full tuning log in `VALIDATION.md` §12. Balance was verified with automated playthroughs only, not by human playtesting yet — if a fight feels too easy or too brutal, that is still useful feedback.
