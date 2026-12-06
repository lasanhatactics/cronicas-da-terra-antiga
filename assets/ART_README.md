# Chronicles v3 — Art README

All art lives in `tactics/assets/` and is in English. v2 art was reused wherever it
still fits the v3 redesign; new art was generated only for gaps. No placeholder art.
No files outside `assets/` were touched.

## Contents at a glance

| Category | Total | Reused (v2) | New (v3) |
|---|---|---|---|
| Portraits (`portraits/`) | 117 | 117 | 0 |
| Standees (`standees/`) | 121 | 121 | 0 |
| Icons (`icons/`) | 144 | 111 | 33 |
| Maps (`maps/`) | 21 (9 maps + 12 props) | 21 | 0 |

## Transparency (mandatory)

**Every board standee is a transparent RGBA PNG — no black-background rectangles.**

- Method used for the v2 standees (inherited, verified by re-audit): flood-fill from
  the corners to find the background colour, chroma-key / luminance-to-alpha removal
  of the near-black background with a 1–2 px feathered edge cleanup, saved as PNG
  with an alpha channel.
- Re-audit 2026-12-05: all 121 standees already had alpha 0 at all four corners and
  a solid opaque subject. No re-keying was performed — re-running a chroma-key over
  already-transparent dark artwork (black armour, shadows, dark fur) would erode
  the art itself.
- Verification: `TRANSPARENCY_CHECK.txt` (per-file results). Rule: all four corner
  pixels alpha 0, and the subject centre opaque (opaque fraction > 5% in the central
  quarter of the subject bounding box — a single centre pixel can fall in a gap
  between legs/arms, so a region test is used).
- Result: **121/121 standees PASS, 0 failed.**
- Portraits and icons are framed UI art and stay opaque (JPG / PNG), as in v2.
  Map backgrounds and props are unchanged v2 files.

## Race portraits (9 races — all reused)

One canonical portrait per race (the Warrior portrait doubles as the race portrait;
each race also has Scout / Ritualist / class portraits in `portraits/rc_*`):

| Race | Portrait |
|---|---|
| Human | `portraits/rc_human_warrior.jpg` |
| Dwarf | `portraits/rc_dwarf_warrior.jpg` |
| Forged | `portraits/rc_forged_warrior.jpg` |
| Orckin | `portraits/rc_orckin_warrior.jpg` |
| Beastkin | `portraits/rc_beastkin_warrior.jpg` |
| Ghoulkin | `portraits/rc_ghoulkin_warrior.jpg` |
| Elf | `portraits/rc_elf_warrior.jpg` |
| Woodfolk | `portraits/rc_woodfolk_warrior.jpg` |
| Aetherborn | `portraits/rc_aetherborn_warrior.jpg` |

No race portrait was missing, so none was generated. (84 `rc_*` race/class portraits
exist in total; the Portuguese-named `rc_anao_*`, `rc_elfo_*`, `rc_humano_*`,
`rc_orconoide_*`, `rc_povo_bestial_*` sets are legacy v2 duplicates and are not used
by v3.)

## Class standees (9 classes — all reused)

| Class | Faction | Standee |
|---|---|---|
| Warrior | Standard | `standees/rc_<race>_warrior.png` (all 9 races) |
| Scout | Standard | `standees/rc_<race>_scout.png` (all 9 races) |
| Ritualist | Standard | `standees/rc_<race>_ritualist.png` (all 9 races) |
| Battle Engineer | Order | `standees/rc_human_battle_engineer.png` |
| Sparkbearer | Order | `standees/rc_forged_sparkbearer.png` |
| Warlord | Impure | `standees/rc_orckin_warlord.png` |
| Fleshweaver | Impure | `standees/rc_ghoulkin_fleshweaver.png` |
| Oracle | Ascended | `standees/rc_elf_oracle.png` |
| Stalker | Ascended | `standees/rc_woodfolk_stalker.png` |

All 9 classes already had a matching v2 standee; all were post-process-verified
transparent (see above). No class standee was generated. Legacy v2 standees not
used by v3 classes (Alchemist, Barbarian, Druid, Paladin, Deepdelver, plus the
Portuguese-named sets) remain in the folder unused.

## Enemies — 12 enemies in 6 factions (all reused)

Every faction had fitting v2 art, so no new enemy art was needed.

| Faction | Enemy | Portrait | Standee |
|---|---|---|---|
| Wild Impure | Feral Troll | `portraits/bg_troll.jpg` | `standees/bg_troll.png` |
| Wild Impure | War Mastiff | `portraits/bg_mastim_guerra.jpg` | `standees/bg_mastim_guerra.png` |
| Order Bandits | Order Fusilier | `portraits/en_order_fusilier.jpg` | `standees/en_order_fusilier.png` |
| Order Bandits | Rogue Automaton | `portraits/en_rogue_automaton.jpg` | `standees/en_rogue_automaton.png` |
| Ascended Extremists | Ascended Zealot | `portraits/en_ascended_zealot.jpg` | `standees/en_ascended_zealot.png` |
| Ascended Extremists | Fallen Star Herald | `portraits/en_boss_fallen_star.jpg` | `standees/en_boss_fallen_star.png` |
| Natural Beasts | Cave Spider | `portraits/bg_aranha_caverna.jpg` | `standees/bg_aranha_caverna.png` |
| Natural Beasts | Dire Bear | `portraits/bg_urso.jpg` | `standees/bg_urso.png` |
| Unnatural Beasts | Stygian Horror | `portraits/bg_stygian.jpg` | `standees/bg_stygian.png` |
| Unnatural Beasts | Omen Crow | `portraits/bg_corvo_agouro.jpg` | `standees/bg_corvo_agouro.png` |
| Undead | Ghoul Scavenger | `portraits/en_ghoul_scavenger.jpg` | `standees/en_ghoul_scavenger.png` |
| Undead | Sorcerer King | `portraits/bg_boss_rei_feiticeiro.jpg` | `standees/bg_boss_rei_feiticeiro.png` |

Boss / miniboss (reused): Archon — `standees/boss_arconte.png`, `portraits/boss.jpg`;
Executioner — `standees/miniboss_carrasco.png`, `portraits/miniboss.jpg`.
Other unused v2 enemy art remains available: Goblin, Uruk, Warg, Omen Crow,
Hill Berserker, Harad Archer, Healer, Castellan, Crater Brute (`bg_*` / `en_*`).

## Rune icons — REMOVED (2026-12-05 redesign)

The 24 rune icons generated for v3 were deleted with the whole rune system
(see MANUAL.md §7 and VALIDATION.md §11). Loot redesign comes later as a
separate brainstorm; nothing replaces runes yet.

## Ability icons

**New (9, one signature ability per class)** — generated for v3, in `icons/`:

| Class | Icon | Ability |
|---|---|---|
| Warrior | `ab_warrior_sundering_blow.png` | Sundering Blow |
| Scout | `ab_scout_deadeye_shot.png` | Deadeye Shot |
| Ritualist | `ab_ritualist_rite_of_embers.png` | Rite of Embers |
| Battle Engineer | `ab_engineer_turret_deploy.png` | Turret Deploy |
| Sparkbearer | `ab_sparkbearer_arc_surge.png` | Arc Surge |
| Warlord | `ab_warlord_war_horn.png` | War Horn |
| Fleshweaver | `ab_fleshweaver_flesh_mend.png` | Flesh Mend |
| Oracle | `ab_oracle_foresight.png` | Foresight |
| Stalker | `ab_stalker_shadowstep.png` | Shadowstep |

**Reused v2 ability icons (111 files)** — generic/slot abilities should map to these
before generating more: `move.jpg`, weapon icons (`wpn_sword_1h`, `wpn_sword_2h`,
`wpn_bow`, `wpn_crossbow`, `wpn_hammer`, `wpn_polearm`, `wpn_staff`, `wpn_totem`),
equipment (`eq_armor_light/medium/heavy`, `eq_shield`, `eq_artifact`), race icons
(`race_forjado`, `race_feralino`, `race_umbral`, `race_abissal`, `race_terrador`,
`race_inato`, `race_destinado`), class icons (`class_combatente`, `class_patrulheiro`,
`class_arcanista`, `class_guardiao_solar`, `class_juramentado`, `class_tecelao_mental`,
`class_xama`), and the combat/spell icons (`golpe_dilacerante`, `chuva_flechas`,
`disparo_mortal`, `tiro_perfurante`, `flecha_imobilizadora`, `marca_cacador`,
`salto_predatorio`, `evasao_cacador`, `investida_sismica`, `impacto_concussivo`,
`quebra_guarda`, `folego_guerreiro`, `execucao_implacavel`, `martelo_luz`,
`toque_solar`, `egide_solar`, `decreto_solar`, `julgamento_consagrado`,
`juizo_firmamento`, `lanca_obelisco`, `nova_runica`, `manto_runico`, `manto_umbral`,
`passo_etereo`, `passo_ilusorio`, `passo_sangue`, `chama_espiritual`, `centelha_inata`,
`acelerar_mente`, `agulha_psiquica`, `ruptura_psiquica`, `prisao_mental`, `olhar_abissal`,
`banquete_abissal`, `pesadelo_area`, `ceifa_carmesim`, `cataclismo_rubro`, `marca_sangue`,
`maldicao_ossos`, `pacto_lamina`, `pacto_vital`, `golpe_ofuscante`, `singularidade`,
`sobrecarga_nucleo`, `pulso_artefato`, `sopro_restaurador`, `tempestade_ancestral`,
`raizes_famintas`, `mudar_o_destino`).

## Maps (9 — all reused)

`maps/map_order.jpg`, `maps/map_impure.jpg`, `maps/map_ascended.jpg`,
`maps/map_forest.jpg`, `maps/map_caves.jpg`, `maps/map_hills.jpg`,
`maps/map_ruins.jpg`, `maps/map_wilderness.jpg`, `maps/arena_battlemap.jpg`,
plus 12 v2 props (`prop_tree_1/2`, `prop_boulder`, `prop_bush`, `prop_bramble`,
`prop_pillar_1/2`, `prop_rubble`, `prop_stalagmite`, `prop_wall`, `prop_campfire`,
`prop_hazard`). No map was missing, so no new map background was generated.

## Fallbacks

**None.** No named character or creature was safety-blocked during this pass — all
9 generated class-ability icons were produced on the first attempt with descriptive prompts, and
all portraits/standees/enemies were reused v2 art. No fallback art is in use.

## Missing art

**Nothing missing.** Race portraits 9/9, class standees 9/9, enemy portraits 12/12,
enemy standees 12/12, class ability icons 9/9, maps 9/9 —
all present on disk and verified (see `TRANSPARENCY_CHECK.txt`).

## Verification summary

- Standees: 121 total, 121 transparent (PASS), 0 failed.
- Referenced files exist: race portraits 9/9, class standees 9/9, enemy art 12/12,
  maps 9/9, ability icons 9/9.
- New files: 9 class ability icons, all 1600×1600 PNG (the 24 rune icons were removed with the rune system, 2026-12-05).
- Reused files: 117 portraits, 121 standees, 111 icons, 9 maps + 12 props.
