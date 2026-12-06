# Chronicles of the Ancient Land

**Crônicas da Terra Antiga** — a single-player, turn-based tactical hex
roguelike, inspired by the Marvel Avengers Alliance style of combat:
pick a party of 3 heroes, fight through 10 arenas, level up, and face the
final boss.

> Work in progress. The game is playable in the browser, but balance and
> content are still being iterated on.

## The game

- **Factions:** Order (technology), Impure (adaptation), Ascended (field
  control and movement) — plus Mercenaries, a random team of 3.
- **9 races, 9 classes:** each race and each class has its own
  mechanic/passive, so no two play the same. Races: Human, Dwarf, Forged,
  Orckin, Beastkin, Ghoulkin, Elf, Woodfolk, Aetherborn. Classes: Warrior,
  Scout, Ritualist, Battle Engineer, Sparkbearer, Warlord, Fleshweaver,
  Oracle, Stalker.
- **Ability loadout:** every hero has 5 ability slots (2 Race + 3 Class)
  on top of a basic attack, Dash and Shove. Each race has 4 abilities
  (equip 2), each class has 6 (equip 3). Starters are fixed at level 1;
  new slots unlock at levels 4 and 6.
- **Class-only talent trees:** 2 archetype branches × 6 nodes per class
  (e.g. Battle Engineer: Demolitions — bombs and gadgets — vs Siegecraft
  — turrets and firearms). One talent point per level-up.
- **Reactions:** prompted, never automatic — choose to Use or Save, with
  one use per round plus each reaction's own cooldown.
- **Combat:** d20 system (1d20 + fixed modifier vs defense, crit on 20,
  fail on 1, d20 saving throws). No attributes — fixed modifiers only.
- **Enemies:** 6 enemy factions (Wild Impure, Order Bandits, Ascended
  Extremists, Natural Beasts, Unnatural Beasts, Undead), each playing like
  heroes, with a mini-boss at arena 5 and the final boss at arena 10.
- **Arenas:** 9 layouts on compact 15×13 hex maps.
- **No loot system yet:** progression is talent tree + ability loadout
  only. A new loot design is coming later.
- **Presentation:** painterly standee art with transparency, generic
  projectile/slash/magic animations, synthesized sound effects and
  licensed music (see below).

## How to play

No build step, no dependencies — the game is plain HTML/CSS/JavaScript.

**Option 1 — double-click:** open `index.html` in any modern browser.
The game works from `file://` (all data is bundled in
`data/data_bundle.js`).

**Option 2 — local server (recommended):**

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Or on Windows, double-click `jogar.bat`.

### Controls

- **Click a hero** to select it; **click a highlighted hex** to move.
- **Click an ability**, then click a target in range.
- **Dash** and **Shove** are generic actions every hero has.
- **Reactions** pop up a Use / Save prompt when triggered.
- **🎵 Music button** toggles music; SFX have their own mute.
- Win an arena to level up: spend your talent point and equip newly
  unlocked abilities before advancing.

## Music

> "Darkness is Coming", "Volatile Reaction", "Strength of the Titans"
> and "Hero Down" by Kevin MacLeod (incompetech.com)
> Licensed under Creative Commons: By Attribution 4.0 License
> http://creativecommons.org/licenses/by/4.0/

- Menu: "Darkness is Coming" (loop)
- Combat: "Volatile Reaction" (loop)
- Victory / defeat: excerpts of "Strength of the Titans" / "Hero Down"

Full track list and sources: see `MUSIC.md`.

## Docs

- `MANUAL.md` — mechanics manual (factions, races, classes, abilities,
  reactions, talent trees, enemies).
- `VALIDATION.md` — what was tested, known limits, and the change log.

## License

Original game code, art and design — all rights reserved.
Music by Kevin MacLeod, CC BY 4.0 (attribution above).
