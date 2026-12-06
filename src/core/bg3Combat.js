// ============================================================================
// src/core/bg3Combat.js
// Tactical combat engine, BG3-style (Normal Game v2):
// - Applies to EVERYONE (Heroes, Summons and Monsters):
//     🟢 1 Action (●) — Attacks, spells, or Dash (●) to move further!
//     🟠 1 Bonus Action (▲) — Shove, Disengage, buffs, quick heals...
//     🟣 1 Reaction (↺) — Opportunity Attack, Arcane Shield (+5 AC), Riposte,
//        Protective Flame, Supernatural Dodge, Counterspell, Rebuke...
//     👟 Free Movement (5 hex standard — spend ● Dash to move further!)
// - Strict Ranged-Weapons-in-Melee rule (⚠️ THREATENED):
//     Firing with an adjacent enemy suffers DISADVANTAGE (2d20↓), and Bow /
//     Crossbow wielders CANNOT make Opportunity Attacks (↺)!
// - 9 Races in 3 Factions + 9 Classes (3 standard + 2 per faction) + Summons + Fog of War!
// - Modifiers are FIXED per race+class+level+equipment (no attribute point-buy).
// ============================================================================
(function (global) {
  'use strict';

  const Hex = global.TacticsHex;

  // Internal save/attack stat keys. These are FIXED values derived from the
  // class + race fixed modifiers (baseAttack / basePower / baseDC / agilityAC)
  // in data/bg3/*.json — the player never allocates them.
  const STAT_KEYS = ['for', 'des', 'con', 'esp'];
  const STAT_LABELS = {
    for: 'Strength (STR)',
    des: 'Dexterity (DEX)',
    con: 'Constitution (CON)',
    esp: 'Spirit / Magic (SPR)'
  };
  // Save names used by the data files (fortitude / reflex / will) map onto the
  // internal stat keys used by the save engine.
  const SAVE_STAT_MAP = { fortitude: 'con', reflex: 'des', will: 'esp', for: 'for', des: 'des', con: 'con', esp: 'esp' };
  const SAVE_STAT_NAME = { for: 'Strength', des: 'Dexterity', con: 'Constitution', esp: 'Spirit' };
  // Fixed Constitution used for HP: every hero's toughness comes from the
  // class base HP / HP per level and the race bonus HP, never from a stat buy.
  const FIXED_CON = 2;

  // ============================================================================
  // CUMULATIVE LOW-MAGIC TALENT CATALOG (No generic "+1 Attribute"!):
  // Cumulative unlock and random draw at each Even Level (Lv 2, 4, 6, 8, 10),
  // combining General Talents, Race Talents (lineageId) and Class Talents (classId)!
  // At Lv 2 draws from the Lv 2 pool; at Lv 4 from (Lv 2 + Lv 4); at Lv 6 from (Lv 2 + Lv 4 + Lv 6)...
  // ============================================================================
  // ============================================================================
  // CUMULATIVE TALENT CATALOG (no generic +1 attribute talents!):
  // Unlocks cumulatively by level — at Lv 2 draw from the Lv 2 pool; at Lv 4
  // from (Lv 2 + Lv 4); at Lv 6 from (Lv 2 + Lv 4 + Lv 6)... combining
  // General Talents, your Race's Talents (lineageId) and your Class's Talents
  // (classId). Even levels (2,4,6,8,10) grant a Talent; odd levels (3,5,7,9)
  // grant a new class skill. `mods` are generic fixed bonuses applied in
  // computeHeroDerived (attack/damage/ac/hp/speed/init/save/dc/crit/dr/regen).
  // ============================================================================
  const BG3_FEATS = [
    {
      id: 'gwm',
      minLevel: 2,
      featIcon: 'rajada_de_aco',
      name: 'Heavy Weapons Master',
      description: 'Two-handed melee weapons deal +4 extra damage and grant +1 free attack whenever you Crit or slay an enemy!'
    },
    {
      id: 'sharpshooter',
      minLevel: 2,
      featIcon: 'disparo_mortal',
      name: 'Deadeye',
      description: 'Ranged weapon shots gain +1 to hit and +4 extra damage (still suffers Disadvantage while Threatened in melee!).'
    },
    {
      id: 'crossbow_expert',
      minLevel: 2,
      featIcon: 'tiro_perfurante',
      name: 'Close-Quarters Shooting',
      description: 'Removes the DISADVANTAGE (⚠️ Threatened) when using Bows, Crossbows or ranged spells even with enemies right next to you!'
    },
    {
      id: 'alert',
      minLevel: 2,
      featIcon: 'marca_cacador',
      name: 'Battlefield Awareness',
      description: '+4 permanent Initiative and +2 hexes of sight range!'
    },
    {
      id: 'tough',
      minLevel: 2,
      featIcon: 'folego_guerreiro',
      name: 'Iron Constitution',
      description: 'Increases your maximum HP by +3 per level permanently (+6 HP at Lv 2, up to +30 HP at Lv 10)!'
    },
    {
      id: 'mobile',
      minLevel: 2,
      featIcon: 'acelerar_mente',
      name: 'Swift Step',
      description: '+1 hex of Free Movement every turn and ignores Difficult Terrain penalties!'
    },
    {
      id: 'tavern_brawler',
      minLevel: 2,
      featIcon: 'investida_sismica',
      name: 'Brawler',
      description: 'Shove (▲) has Advantage, throws the enemy up to 3 hexes dealing 1d6+STR damage, and grants +1 on melee attacks!'
    },
    {
      id: 'healer_ward',
      minLevel: 2,
      featIcon: 'sopro_restaurador',
      name: 'Field Surgeon',
      description: 'Your heals restore +5 extra HP, cleanse Poison, and grant +5 temporary Shield to the healed ally!'
    },
    {
      id: 'race_human_veteran',
      minLevel: 2,
      featIcon: 'egide_solar',
      lineageId: 'human',
      mods: { save: 1 },
      name: 'Frontier Veteran',
      description: 'Start every battle with +6 temporary Shield and gain +1 on all saving throws!'
    },
    {
      id: 'race_dwarf_forgemaster',
      minLevel: 2,
      featIcon: 'martelo_luz',
      lineageId: 'dwarf',
      mods: { ac: 1 },
      name: 'Master Forgemaster',
      description: '+1 permanent Armor Class; your Blasting Powder Charge deals +1d6 extra damage!'
    },
    {
      id: 'race_forged_livingore',
      minLevel: 2,
      featIcon: 'sobrecarga_nucleo',
      lineageId: 'forged',
      mods: { ac: 1 },
      name: 'Living Ore',
      description: '+1 permanent Armor Class; Memory of the Ore recharges 1 turn faster!'
    },
    {
      id: 'race_orckin_brutality',
      minLevel: 2,
      featIcon: 'ceifa_carmesim',
      lineageId: 'orckin',
      name: 'Orckin Brutality',
      description: 'Your critical hits deal +1d8 extra damage!'
    },
    {
      id: 'race_beastkin_alpha',
      minLevel: 2,
      featIcon: 'salto_predatorio',
      lineageId: 'beastkin',
      name: 'Alpha Predator',
      description: 'Deal +2 damage against already-wounded enemies and recover +5 HP immediately whenever you score a critical hit!'
    },
    {
      id: 'race_ghoulkin_devourer',
      minLevel: 2,
      featIcon: 'pacto_vital',
      lineageId: 'ghoulkin',
      mods: { damage: 1, hpFlat: 4 },
      name: 'Insatiable Devourer',
      description: '+1 damage on all attacks and +4 maximum HP!'
    },
    {
      id: 'race_elf_leafdancer',
      minLevel: 2,
      featIcon: 'acelerar_mente',
      lineageId: 'elf',
      mods: { speed: 1 },
      name: 'Leaf Dancer',
      description: '+1 hex of permanent Movement; Glimmer Step also grants Stealth!'
    },
    {
      id: 'race_woodfolk_thornwarden',
      minLevel: 2,
      featIcon: 'egide_solar',
      lineageId: 'woodfolk',
      mods: { ac: 1 },
      name: 'Thorn Warden',
      description: '+1 permanent Armor Class; Vanish into Foliage recharges 1 turn faster!'
    },
    {
      id: 'race_aetherborn_skywarden',
      minLevel: 2,
      featIcon: 'egide_solar',
      lineageId: 'aetherborn',
      mods: { ac: 1 },
      name: 'Sky Warden',
      description: '+1 permanent Armor Class; Winged Bound recharges 1 turn faster!'
    },
    {
      id: 'cls_engineer_overclock',
      minLevel: 2,
      featIcon: 'sobrecarga_nucleo',
      classId: 'battle_engineer',
      mods: { attack: 1, damage: 1 },
      name: 'Overclocked Arsenal',
      description: '+1 attack and +1 damage with firearms, gadgets and devices!'
    },
    {
      id: 'cls_sparkbearer_conduit',
      minLevel: 2,
      featIcon: 'manto_runico',
      classId: 'sparkbearer',
      mods: { dc: 1, save: 1 },
      name: 'Ore Conduit',
      description: '+1 spell DC and +1 on all saving throws!'
    },
    {
      id: 'cls_warlord_tactician',
      minLevel: 2,
      featIcon: 'julgamento_consagrado',
      classId: 'warlord',
      mods: { attack: 1 },
      name: 'Master Tactician',
      description: '+1 attack; allies inside your command aura deal +1 damage!'
    },
    {
      id: 'cls_druid_wildbond',
      minLevel: 2,
      featIcon: 'raizes_famintas',
      classId: 'druid',
      name: 'Wild Bond',
      description: 'Your war-bear companion gains +8 HP, +1 AC and +2 damage on its attacks!'
    },
    {
      id: 'cls_fleshweaver_harvester',
      minLevel: 2,
      featIcon: 'pacto_vital',
      classId: 'fleshweaver',
      mods: { damage: 1, hpFlat: 4 },
      name: 'Flesh Harvester',
      description: '+1 damage and +4 maximum HP!'
    },
    {
      id: 'cls_oracle_seer',
      minLevel: 2,
      featIcon: 'olhar_abissal',
      classId: 'oracle',
      mods: { dc: 1 },
      name: 'True Seer',
      description: '+1 spell DC!'
    },
    {
      id: 'cls_stalker_ghost',
      minLevel: 2,
      featIcon: 'passo_etereo',
      classId: 'stalker',
      name: 'Ghost of the Grove',
      description: 'Start every battle hidden in Stealth for 2 turns!'
    },
    {
      id: 'cls_paladin_aegis',
      minLevel: 2,
      featIcon: 'egide_solar',
      classId: 'paladin',
      mods: { ac: 1 },
      name: 'Aegis of Dawn',
      description: '+1 permanent Armor Class!'
    },
    {
      id: 'cls_scout_duelist',
      minLevel: 2,
      featIcon: 'golpe_dilacerante',
      classId: 'scout',
      mods: { attack: 1, ac: 1 },
      name: 'Duelist',
      description: '+1 attack and +1 Armor Class!'
    },
    {
      id: 'cls_ritualist_hexmaster',
      minLevel: 2,
      featIcon: 'maldicao_ossos',
      classId: 'ritualist',
      mods: { dc: 1 },
      name: 'Hex Master',
      description: '+1 spell DC!'
    },
    {
      id: 'cls_warrior_ironwall',
      minLevel: 2,
      featIcon: 'egide_solar',
      classId: 'warrior',
      mods: { ac: 1, hpFlat: 4 },
      name: 'Iron Wall',
      description: '+1 Armor Class and +4 maximum HP!'
    },
    {
      id: 'cls_barbarian_bloodfury',
      minLevel: 2,
      featIcon: 'ceifa_carmesim',
      classId: 'barbarian',
      mods: { damage: 2 },
      name: 'Blood Fury',
      description: '+2 damage on melee attacks!'
    },
    {
      id: 'cls_alchemist_masterbrewer',
      minLevel: 2,
      featIcon: 'chama_espiritual',
      classId: 'alchemist',
      mods: { dc: 1 },
      name: 'Master Brewer',
      description: '+1 spell DC!'
    },
    {
      id: 'savage_attacker',
      minLevel: 4,
      featIcon: 'ceifa_carmesim',
      name: 'Relentless Strikes',
      description: 'When you attack with weapons, roll the damage dice TWICE and always take the HIGHER result!'
    },
    {
      id: 'sentinel',
      minLevel: 4,
      featIcon: 'egide_solar',
      name: 'Line Guard',
      description: 'Your Opportunity Attacks (↺) have ADVANTAGE (2d20↑), ignore Disengage, and ZERO the enemy\'s Movement!'
    },
    {
      id: 'war_caster',
      minLevel: 4,
      featIcon: 'manto_runico',
      casterOnly: true,
      requiresConcentration: true,
      name: 'Battle Focus',
      description: 'ADVANTAGE (2d20↑) on Concentration saves when you take damage, +1 spell DC, and Opportunity Attacks (↺) add +1d6!'
    },
    {
      id: 'elemental_adept',
      minLevel: 4,
      featIcon: 'chama_espiritual',
      casterOnly: true,
      name: 'Arcane Adept',
      description: 'All of your offensive spells and rituals deal +1d6 extra damage and ignore the target\'s resistances!'
    },
    {
      id: 'opportunist_hunter',
      minLevel: 4,
      featIcon: 'golpe_dilacerante',
      name: 'Opportunist',
      description: 'Your attacks deal +1d6 extra damage whenever the enemy is Prone, Bleeding, Poisoned, Ensnared or Sundered!'
    },
    {
      id: 'cls4_engineer_siegecraft',
      minLevel: 4,
      featIcon: 'impacto_concussivo',
      classId: 'battle_engineer',
      mods: { attack: 1, dc: 1 },
      name: 'Siege Engineer',
      description: '+1 attack and +1 spell DC!'
    },
    {
      id: 'cls4_sparkbearer_gravity',
      minLevel: 4,
      featIcon: 'singularidade',
      classId: 'sparkbearer',
      mods: { damage: 1, dc: 1 },
      name: 'Gravity Well',
      description: '+1 damage and +1 spell DC!'
    },
    {
      id: 'cls4_warlord_conqueror',
      minLevel: 4,
      featIcon: 'julgamento_consagrado',
      classId: 'warlord',
      mods: { damage: 1, ac: 1 },
      name: 'Conqueror',
      description: '+1 damage and +1 Armor Class!'
    },
    {
      id: 'cls4_druid_apex',
      minLevel: 4,
      featIcon: 'salto_predatorio',
      classId: 'druid',
      mods: { damage: 1, ac: 1 },
      name: 'Apex Predator',
      description: '+1 damage and +1 Armor Class!'
    },
    {
      id: 'cls4_fleshweaver_metamorph',
      minLevel: 4,
      featIcon: 'pacto_vital',
      classId: 'fleshweaver',
      mods: { dr: 1, damage: 1 },
      name: 'Perfect Metamorphosis',
      description: '+1 damage reduction and +1 damage!'
    },
    {
      id: 'cls4_oracle_fatemaster',
      minLevel: 4,
      featIcon: 'olhar_abissal',
      classId: 'oracle',
      mods: { dc: 1, attack: 1 },
      name: 'Fate Master',
      description: '+1 spell DC and +1 attack!'
    },
    {
      id: 'cls4_stalker_assassin',
      minLevel: 4,
      featIcon: 'disparo_mortal',
      classId: 'stalker',
      mods: { damage: 2 },
      name: 'Master Assassin',
      description: '+2 damage with bows and blades!'
    },
    {
      id: 'cls4_paladin_zenith',
      minLevel: 4,
      featIcon: 'martelo_luz',
      classId: 'paladin',
      mods: { damage: 1, dc: 1 },
      name: 'Zenith\'s Wrath',
      description: '+1 damage and +1 spell DC!'
    },
    {
      id: 'cls4_scout_phantom',
      minLevel: 4,
      featIcon: 'golpe_dilacerante',
      classId: 'scout',
      mods: { damage: 2 },
      name: 'Phantom Blade',
      description: '+2 damage with blades!'
    },
    {
      id: 'cls4_ritualist_doomcaller',
      minLevel: 4,
      featIcon: 'maldicao_ossos',
      classId: 'ritualist',
      mods: { dc: 1, damage: 1 },
      name: 'Doomcaller',
      description: '+1 spell DC and +1 damage!'
    },
    {
      id: 'cls4_warrior_champion',
      minLevel: 4,
      featIcon: 'julgamento_consagrado',
      classId: 'warrior',
      name: 'Champion',
      description: 'Critical threshold improved by 1 on all attacks!'
    },
    {
      id: 'cls4_barbarian_titan',
      minLevel: 4,
      featIcon: 'martelo_luz',
      classId: 'barbarian',
      mods: { dr: 1, damage: 1 },
      name: 'Titan\'s Wrath',
      description: '+1 damage reduction and +1 damage!'
    },
    {
      id: 'cls4_alchemist_catalyst',
      minLevel: 4,
      featIcon: 'chama_espiritual',
      classId: 'alchemist',
      mods: { dc: 1, damage: 1 },
      name: 'Crimson Catalyst',
      description: '+1 spell DC and +1 damage!'
    },
    {
      id: 'lucky',
      minLevel: 6,
      featIcon: 'mudar_o_destino',
      name: 'Favored by Fate',
      description: 'Automatically re-roll natural 1s on the d20 and gain +1 permanent to Attacks, AC and Saving Throws!'
    },
    {
      id: 'iron_hide',
      minLevel: 6,
      featIcon: 'egide_solar',
      name: 'Tempered Hide',
      description: 'Gain permanent Damage Reduction 2 against all hits and become immune to Bleeding!'
    },
    {
      id: 'executioner_stride',
      minLevel: 6,
      featIcon: 'execucao_implacavel',
      name: 'Executioner\'s Stride',
      description: 'Once per turn, when you slay an enemy you immediately recover +1 Bonus Action (🟠 ▲) and +2 hexes of Movement!'
    },
    {
      id: 'tactical_reflexes',
      minLevel: 6,
      featIcon: 'sobrecarga_nucleo',
      name: 'Campaign Veteran',
      description: 'Reduce by 1 turn the Cooldown of all your abilities with an original Cooldown of 3 or more turns!'
    },
    {
      id: 'race_human_kingsblood',
      minLevel: 6,
      featIcon: 'decreto_solar',
      lineageId: 'human',
      mods: { attack: 1, dc: 1 },
      name: 'Blood of Ancient Kings',
      description: '+1 to all Attacks and spell DC; start every battle Blessed (+1d4 on attacks and saves for 3 turns)!'
    },
    {
      id: 'race_dwarf_deepbulwark',
      minLevel: 6,
      featIcon: 'egide_solar',
      lineageId: 'dwarf',
      mods: { hpFlat: 8, dr: 1 },
      name: 'Bulwark of the Deep Rock',
      description: '+8 maximum HP, +1 damage reduction, and complete immunity to the Poisoned condition!'
    },
    {
      id: 'race_forged_primordial',
      minLevel: 6,
      featIcon: 'singularidade',
      lineageId: 'forged',
      mods: { attack: 1, save: 1 },
      name: 'Primordial Core',
      description: '+1 to all attacks and saving throws; critical threshold improved by 1!'
    },
    {
      id: 'race_orckin_warchief',
      minLevel: 6,
      featIcon: 'julgamento_consagrado',
      lineageId: 'orckin',
      mods: { damage: 3 },
      name: 'Orckin Warchief',
      description: '+3 damage on melee attacks; Intimidating Roar also sunders the target (-2 AC)!'
    },
    {
      id: 'race_beastkin_ancestral',
      minLevel: 6,
      featIcon: 'salto_predatorio',
      lineageId: 'beastkin',
      name: 'Ancestral Beast',
      description: 'Gain +1 free basic attack on Round 1 of every battle; Predator\'s Instinct recharges 1 turn faster!'
    },
    {
      id: 'race_ghoulkin_adaptation',
      minLevel: 6,
      featIcon: 'pacto_vital',
      lineageId: 'ghoulkin',
      mods: { dr: 2 },
      name: 'Endless Adaptation',
      description: '+2 damage reduction and immunity to Bleeding!'
    },
    {
      id: 'race_elf_starlight',
      minLevel: 6,
      featIcon: 'juizo_firmamento',
      lineageId: 'elf',
      name: 'Starlight Grace',
      description: 'Critical threshold improved by 1; Glimmer Step recharges 1 turn faster!'
    },
    {
      id: 'race_woodfolk_deepgrove',
      minLevel: 6,
      featIcon: 'raizes_famintas',
      lineageId: 'woodfolk',
      mods: { regen: 3 },
      name: 'Deep Grove Regeneration',
      description: 'Regenerate 3 HP at the start of every turn!'
    },
    {
      id: 'race_aetherborn_zenith',
      minLevel: 6,
      featIcon: 'decreto_solar',
      lineageId: 'aetherborn',
      mods: { attack: 1, dc: 1 },
      name: 'Zenith Blood',
      description: '+1 to all attacks and spell DC; start every battle Blessed for 3 turns!'
    },
    {
      id: 'relentless_vanguard',
      minLevel: 8,
      featIcon: 'julgamento_consagrado',
      name: 'Relentless Vanguard',
      description: 'Critical threshold improved by 1 on all attacks/spells and +3 fixed damage with weapons and cantrips!'
    },
    {
      id: 'indomitable_spirit',
      minLevel: 8,
      featIcon: 'decreto_solar',
      name: 'Indomitable Spirit',
      description: 'Gain ADVANTAGE (2d20↑) on ALL saving throws, +10 maximum HP and immunity to Critical Hits!'
    },
    {
      id: 'master_ambusher',
      minLevel: 8,
      featIcon: 'salto_predatorio',
      name: 'Lightning Assault',
      description: 'On Round 1 of every battle you gain +1 whole extra Action (🟢 ●) and +3 hexes of Movement!'
    },
    {
      id: 'blood_drinker',
      minLevel: 8,
      featIcon: 'pacto_vital',
      name: 'Champion\'s Vigor',
      description: 'Whenever you hit with a weapon attack or offensive spell, immediately regenerate +3 HP!'
    },
    {
      id: 'legend_old_earth',
      minLevel: 10,
      featIcon: 'juizo_firmamento',
      mods: { attack: 2, ac: 2, hpFlat: 16 },
      name: 'Legend of the Old World',
      description: '+2 permanent to all Attacks/Spells, +2 Armor Class and +16 maximum HP!'
    },
    {
      id: 'warlord_fury',
      minLevel: 10,
      featIcon: 'cataclismo_rubro',
      name: 'Wrath of Forgotten Kings',
      description: 'All of your weapon attacks and offensive spells deal +1d8 extra damage!'
    },
    {
      id: 'unstoppable_champion',
      minLevel: 10,
      featIcon: 'martelo_luz',
      name: 'Unstoppable Champion',
      description: 'Start battle with +20 temporary Shield, +2 damage reduction, and Haste (+1 Action ●/turn, +2 AC and +2 Move for 2 turns)!'
    },
  ];

  // Low-Magic Controllable Companion Models (Max 1 active Summon per character!)
  const SUMMON_TEMPLATES = {
    lobo_sombrio: {
      name: 'Shadow Wolf',
      icon: '🐺',
      portrait: 'assets/portraits/bg_warg.jpg',
      standee: 'assets/standees/bg_warg.png',
      color: '#22c55e',
      baseHp: 15,
      hpPerLevel: 4,
      ac: 13,
      speed: 6,
      sightRange: 11,
      range: 1,
      damageDice: '1d8',
      vfxStyle: 'slash_bleed',
      reactions: [],
      abilities: [
        {
          id: 'bg_summon_mordida_lobo',
          name: 'Hamstring Bite (● Knocks Prone)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d4',
          saveStat: 'for',
          onFailCondition: { id: 'prone', duration: 1 },
          vfxStyle: 'slash_bleed',
          description: 'Wolf Lunge (● • Cooldown 2t): Bites (+1d4) and knocks the target Prone!'
        }
      ]
    },
    urso_espiritual: {
      name: 'Guardian Brown Bear',
      icon: '🐻',
      portrait: 'assets/portraits/bg_urso.jpg',
      standee: 'assets/standees/bg_urso.png',
      color: '#d97706',
      baseHp: 24,
      hpPerLevel: 6,
      ac: 14,
      speed: 5,
      sightRange: 10,
      range: 1,
      damageDice: '1d10',
      vfxStyle: 'smash',
      reactions: [
        {
          id: 'react_pelo_ferro',
          name: 'Thick Bear Hide (↺ -50% Damage)',
          cooldown: 2,
          trigger: 'on_damaged',
          halveDamage: true,
          description: 'Bear Reaction (↺ • Cooldown 2t): Endures, reducing the damage taken by half!'
        }
      ],
      abilities: [
        {
          id: 'bg_summon_patada_urso',
          name: 'Crushing Paw Swipe (● Knocks Prone)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d6',
          saveStat: 'for',
          onFailCondition: { id: 'prone', duration: 1 },
          vfxStyle: 'smash',
          description: 'Bear Swipe (● • Cooldown 2t): Crushes (+1d6) and knocks the enemy Prone!'
        },
        {
          id: 'bg_summon_rugido_urso',
          name: 'Protective Roar (▲ Shield & Frighten)',
          costType: 'bonus',
          cooldown: 3,
          targetType: 'self',
          effect: { type: 'phalanx_fortify' },
          vfxStyle: 'buff_gold',
          description: 'Bear Bonus Action (▲ • Cooldown 3t): Gains a protective Shield and frightens adjacent enemies!'
        }
      ]
    },
    mastim_guerra: {
      name: 'War Mastiff',
      icon: '🐕',
      portrait: 'assets/portraits/bg_mastim_guerra.jpg',
      standee: 'assets/standees/bg_mastim_guerra.png',
      color: '#d97706',
      baseHp: 20,
      hpPerLevel: 5,
      ac: 14,
      speed: 7,
      sightRange: 11,
      range: 1,
      damageDice: '1d8',
      vfxStyle: 'slash_bleed',
      reactions: [],
      abilities: [
        {
          id: 'bg_summon_mordida_lobo',
          name: 'Hunter Bite (● Knocks Prone & -1 Move)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d6',
          saveStat: 'for',
          onFailCondition: { id: 'prone', duration: 1 },
          secondaryOnHitCondition: { id: 'hamstrung', duration: 2 },
          vfxStyle: 'slash_bleed',
          description: 'Mastiff Lunge (● • Cooldown 2t): Bites (+1d6), tears the tendon (-1 Move) and knocks the enemy Prone!'
        }
      ]
    },
    corvo_agouro: {
      name: 'Omen Raven',
      icon: '🐦‍⬛',
      portrait: 'assets/portraits/bg_corvo_agouro.jpg',
      standee: 'assets/standees/bg_corvo_agouro.png',
      color: '#c084fc',
      baseHp: 14,
      hpPerLevel: 4,
      ac: 14,
      speed: 7,
      sightRange: 12,
      ignoreDifficultTerrain: true,
      range: 1,
      damageDice: '1d6',
      vfxStyle: 'slash',
      reactions: [
        {
          id: 'react_voo_corvo',
          name: 'Shadow Flock (↺ Disadvantage)',
          cooldown: 2,
          trigger: 'on_attacked',
          imposeDisadvantage: true,
          description: "Raven Reaction (↺ • Cooldown 2t): Beats its wings in the attacker's face, forcing Disadvantage!"
        }
      ],
      abilities: [
        {
          id: 'bg_summon_bicada_cega',
          name: 'Eye Peck (● Blinds 1t)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d4',
          onHitCondition: { id: 'blinded', duration: 1 },
          vfxStyle: 'slash_bleed',
          description: 'Familiar Attack (● • Cooldown 2t): Pecks the eyes (+1d4), leaving the enemy Blinded for 1 turn (attacks with Disadvantage and grants Advantage to the party)!'
        }
      ]
    },
    clockwork_turret: {
      name: 'Clockwork Repeating Turret',
      icon: '⚙️',
      portrait: 'assets/portraits/summon_turret.jpg',
      standee: 'assets/standees/summon_turret.png',
      color: '#38bdf8',
      baseHp: 18,
      hpPerLevel: 4,
      ac: 15,
      speed: 0,
      sightRange: 10,
      range: 6,
      damageDice: '1d8',
      vfxStyle: 'projectile',
      reactions: [],
      abilities: [
        {
          id: 'bg_summon_turret_shot',
          name: 'Repeating Shot (●)',
          costType: 'action',
          usesWeapon: true,
          bonusDamageDice: '1d4',
          vfxStyle: 'projectile',
          description: 'Turret Shot (●): Fires a clockwork volley (+1d4). The turret cannot move.'
        }
      ]
    },
    primal_bear: {
      name: 'Primal War-Bear',
      icon: '🐻',
      portrait: 'assets/portraits/bg_urso.jpg',
      standee: 'assets/standees/bg_urso.png',
      color: '#d97706',
      baseHp: 26,
      hpPerLevel: 6,
      ac: 14,
      speed: 5,
      sightRange: 10,
      range: 1,
      damageDice: '1d10',
      vfxStyle: 'smash',
      reactions: [
        {
          id: 'react_bear_hide',
          name: 'Thick Bear Hide (↺ -50% Damage)',
          cooldown: 2,
          trigger: 'on_damaged',
          halveDamage: true,
          description: 'Bear Reaction (↺ • Cooldown 2t): Endures, reducing the damage taken by half!'
        }
      ],
      abilities: [
        {
          id: 'bg_summon_bear_swipe',
          name: 'Crushing Paw Swipe (● Knocks Prone)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d6',
          saveStat: 'for',
          onFailCondition: { id: 'prone', duration: 1 },
          vfxStyle: 'smash',
          description: 'Bear Swipe (● • Cooldown 2t): Crushes (+1d6) and knocks the enemy Prone!'
        }
      ]
    },
    spirit_raven: {
      name: 'Astral Raven Familiar',
      icon: '🐦‍⬛',
      portrait: 'assets/portraits/bg_corvo_agouro.jpg',
      standee: 'assets/standees/bg_corvo_agouro.png',
      color: '#c084fc',
      baseHp: 14,
      hpPerLevel: 4,
      ac: 14,
      speed: 7,
      sightRange: 12,
      ignoreDifficultTerrain: true,
      range: 1,
      damageDice: '1d6',
      vfxStyle: 'slash',
      reactions: [
        {
          id: 'react_raven_flock',
          name: 'Shadow Flock (↺ Disadvantage)',
          cooldown: 2,
          trigger: 'on_attacked',
          imposeDisadvantage: true,
          description: 'Raven Reaction (↺ • Cooldown 2t): Beats its wings in the attacker\'s face, forcing Disadvantage!'
        }
      ],
      abilities: [
        {
          id: 'bg_summon_raven_peck',
          name: 'Eye Peck (● Blinds 1t)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d4',
          onHitCondition: { id: 'blinded', duration: 1 },
          vfxStyle: 'slash_bleed',
          description: 'Familiar Attack (● • Cooldown 2t): Pecks the eyes (+1d4), leaving the enemy Blinded for 1 turn!'
        }
      ]
    },
    briar_hound: {
      name: 'Briar-Hound',
      icon: '🐺',
      portrait: 'assets/portraits/bg_warg.jpg',
      standee: 'assets/standees/bg_warg.png',
      color: '#22c55e',
      baseHp: 18,
      hpPerLevel: 5,
      ac: 13,
      speed: 7,
      sightRange: 11,
      range: 1,
      damageDice: '1d8',
      vfxStyle: 'slash_bleed',
      reactions: [],
      abilities: [
        {
          id: 'bg_summon_hound_bite',
          name: 'Thorn Bite (● Knocks Prone)',
          costType: 'action',
          cooldown: 2,
          usesWeapon: true,
          bonusDamageDice: '1d4',
          saveStat: 'for',
          onFailCondition: { id: 'prone', duration: 1 },
          vfxStyle: 'slash_bleed',
          description: 'Hound Lunge (● • Cooldown 2t): Bites (+1d4) and knocks the target Prone!'
        }
      ]
    }
  };

  const CONDITION_META = {
    sundered: {
      name: 'Sundered Armor (-2 AC)',
      icon: '🔨',
      isDebuff: true,
      color: '#f97316',
      describe: c => `Shattered guard (${c.duration} turn${c.duration === 1 ? '' : 's'}): Defense (AC) reduced by -2!`
    },
    hawkeye: {
      name: 'Deadeye Aim',
      icon: '🎯',
      isDebuff: false,
      color: '#4ade80',
      describe: () => `Next shot has ADVANTAGE (2d20↑) and +1d8 extra damage!`
    },
    prone: {
      name: 'Prone',
      icon: '🔻',
      isDebuff: true,
      color: '#eab308',
      describe: () => `Knocked to the ground: melee attacks against this unit have ADVANTAGE (2d20↑)! Standing up costs half your Movement.`
    },
    paralyzed: {
      name: 'Paralyzed',
      icon: '⛓️',
      isDebuff: true,
      color: '#a855f7',
      describe: c => `Immobilized (${c.duration} turn${c.duration === 1 ? '' : 's'}): cannot act, loses Reactions, and melee hits become AUTOMATIC CRITS (100%)!`
    },
    illuminated: {
      name: 'Illuminated (Advantage)',
      icon: '✨',
      isDebuff: true,
      color: '#fde047',
      describe: c => `Revealed in the Fog — attacks against them roll with ADVANTAGE (2d20↑) (${c.duration} turn${c.duration === 1 ? '' : 's'})!`
    },
    blinded: {
      name: 'Blinded in Darkness',
      icon: '🌑',
      isDebuff: true,
      color: '#64748b',
      describe: () => `Blind: attacks with DISADVANTAGE (2d20↓), loses Reactions, and enemies attack with ADVANTAGE!`
    },
    stealth: {
      name: 'Hidden in Shadows',
      icon: '🌑',
      isDebuff: false,
      color: '#38bdf8',
      describe: () => `Hidden: next attack rolls with ADVANTAGE (2d20↑) and triggers Sneak Attack!`
    },
    hunters_mark: {
      name: "Hunter's Mark",
      icon: '🎯',
      isDebuff: true,
      color: '#22c55e',
      describe: c => `Takes +1d6 extra damage from weapon attacks (${c.duration} turn${c.duration === 1 ? '' : 's'}).`
    },
    hexed: {
      name: 'Hexed',
      icon: '🔮',
      isDebuff: true,
      color: '#c084fc',
      describe: c => `Hexed (${c.duration} turn${c.duration === 1 ? '' : 's'}): takes +1d6 shadow damage on each hit and suffers -1 on saving throws!`
    },
    weakened: {
      name: 'Weakened (-2 Damage)',
      icon: '\u2193',
      isDebuff: true,
      color: '#a78bfa',
      describe: c => `Weakened (${c.duration} turn${c.duration === 1 ? '' : 's'}): all damage it deals is reduced by 2!`
    },
    exposed: {
      name: 'Exposed (Advantage)',
      icon: '\u2728',
      isDebuff: true,
      color: '#fde047',
      describe: c => `Exposed (${c.duration} turn${c.duration === 1 ? '' : 's'}): attacks against them roll with ADVANTAGE (2d20\u2191)!`
    },
    slowed: {
      name: 'Slowed',
      icon: '🐌',
      isDebuff: true,
      color: '#38bdf8',
      describe: c => `Slowed (${c.duration} turn${c.duration === 1 ? '' : 's'}): -1 hex of Movement and -1 on attack rolls!`
    },
    hex_curse: {
      name: 'Hex Curse',
      icon: '🔮',
      isDebuff: true,
      color: '#c084fc',
      describe: c => `Cursed (${c.duration} turn${c.duration === 1 ? '' : 's'}): takes +1d6 shadow damage on each hit and suffers -2 on saving throws!`
    },
    vow_enmity: {
      name: 'Vow of Enmity',
      icon: '⚔️',
      isDebuff: true,
      color: '#ef4444',
      describe: c => `ADVANTAGE (2d20↑) on attacks against this target (${c.duration} turn${c.duration === 1 ? '' : 's'})!`
    },
    bleeding: {
      name: 'Bleeding',
      icon: '🩸',
      isDebuff: true,
      color: '#ef4444',
      describe: c => `Loses 3 HP to bleeding at the start of their turn (${c.duration} turn${c.duration === 1 ? '' : 's'}).`
    },
    poisoned: {
      name: 'Poisoned',
      icon: '🐍',
      isDebuff: true,
      color: '#22c55e',
      describe: c => `Intoxicated (${c.duration} turn${c.duration === 1 ? '' : 's'}): attacks with DISADVANTAGE (2d20↓) and loses 2 HP to poison at the start of the turn!`
    },
    ensnared: {
      name: 'Ensnared',
      icon: '⚙️',
      isDebuff: true,
      color: '#f97316',
      describe: c => `Held by jaw/snare (${c.duration} turn${c.duration === 1 ? '' : 's'}): Defense (AC) reduced by -2 and movement halved!`
    },
    hamstrung: {
      name: 'Hamstrung',
      icon: '🦵',
      isDebuff: true,
      color: '#38bdf8',
      describe: c => `Movement reduced by -1 hex (${c.duration} turn${c.duration === 1 ? '' : 's'}).`
    },
    frightened: {
      name: 'Frightened',
      icon: '😱',
      isDebuff: true,
      color: '#c084fc',
      describe: c => `Has DISADVANTAGE (2d20↓) on all attack rolls (${c.duration} turn${c.duration === 1 ? '' : 's'}).`
    },
    shield_of_faith: {
      name: 'Shield of Faith (+2 AC)',
      icon: '🛡️',
      isDebuff: false,
      color: '#fde047',
      describe: c => `Protected by Concentration: +2 Defense (AC) (${c.duration} turn${c.duration === 1 ? '' : 's'})!`
    },
    blessed: {
      name: 'Blessed (+1d4)',
      icon: '🌟',
      isDebuff: false,
      color: '#fde047',
      describe: c => `Active blessing (${c.duration} turn${c.duration === 1 ? '' : 's'}): adds +1d4 to ALL Attack and Saving Throw rolls!`
    },
    hasted: {
      name: 'Haste',
      icon: '⚡',
      isDebuff: false,
      color: '#38bdf8',
      describe: c => `Hasted (${c.duration} turn${c.duration === 1 ? '' : 's'}): +1 Action (🟢 ●) every turn, +2 AC and +2 Movement!`
    },
    arcane_overload: {
      name: 'Arcane Overload (+1d8)',
      icon: '🐺',
      isDebuff: false,
      color: '#eab308',
      describe: () => `Your next hit (Weapon, Bow or Lore!) deals +1d8 extra damage!`
    },
    spirit_guardians: {
      name: 'Circle of Spears',
      icon: '⚔️',
      isDebuff: false,
      color: '#facc15',
      describe: c => `Cutting Perimeter (${c.duration} turn${c.duration === 1 ? '' : 's'}): automatically wounds adjacent enemies for 2d8 slashing and slows movement!`
    },
    raging: {
      name: 'Raging',
      icon: '💢',
      isDebuff: false,
      color: '#ef4444',
      describe: c => `Wild Fury (${c.duration} turn${c.duration === 1 ? '' : 's'}): takes HALF physical damage, +2 damage on hits and Advantage on Shoves!`
    },
    reckless_exposed: {
      name: 'Reckless Attack',
      icon: '⚔️',
      isDebuff: true,
      color: '#fb923c',
      describe: () => `Dropped their guard to attack with Advantage: enemies have Advantage until their next turn.`
    },
    agathys: {
      name: 'Ashen Mantle & Thorns',
      icon: '🌑',
      isDebuff: false,
      color: '#c084fc',
      describe: () => `While you hold a Shadow Shield, melee attackers take 2d6 shadow damage automatically!`
    },
    concentrating: {
      name: 'Concentrating',
      icon: '🧠',
      isDebuff: false,
      color: '#38bdf8',
      describe: c => `Holding "${c.spellName || 'Spell'}"! Taking damage requires a Constitution saving throw (min DC 10) to keep the effect.`
    },
    quickened: {
      name: 'Quickened Spell',
      icon: '⚡',
      isDebuff: false,
      color: '#fde047',
      describe: () => `Your next Action (●) spell this turn will cost only a Bonus Action (▲)!`
    },
    disengaged: {
      name: 'Disengaged',
      icon: '🛡️',
      isDebuff: false,
      color: '#38bdf8',
      describe: () => `Moves safely this turn without provoking Opportunity Attacks (↺)!`
    },
    downed: {
      name: 'Downed (0 HP)',
      icon: '💀',
      isDebuff: true,
      color: '#ef4444',
      describe: () => `Down at 0 HP! Use an ally Heal / Revive skill to bring them back before the party falls!`
    },
    // --- v3 decision-changing conditions ---
    marked: {
      name: 'Marked (detonates on next hit)',
      icon: '🎯',
      isDebuff: true,
      color: '#f97316',
      describe: c => `Marked (${c.duration} turn${c.duration === 1 ? '' : 's'}): the next hit against this unit detonates the mark for +1d6 bonus damage, then the mark is gone!`
    },
    overloaded: {
      name: 'Overloaded (Action locked)',
      icon: '⚡',
      isDebuff: true,
      color: '#eab308',
      describe: () => `Overloaded: cannot use an Action (●) on the next turn (movement and Bonus Action still work)!`
    },
    adapted: {
      name: 'Adapted (resistance swapped)',
      icon: '🧬',
      isDebuff: false,
      color: '#22c55e',
      describe: c => `Adapted: after taking damage, this unit swapped its resistance to ${c.resistType || 'the last damage type'} (-50% to that type until the resistance swaps again)!`
    }
  };

  const RESIST_LABELS = {
    fire: '🔥 Fire',
    cold: '❄️ Cold',
    poison: '🐍 Poison',
    shadow: '🌑 Shadow',
    arcane: '✨ Arcane',
    radiant: '☀️ Radiant',
    acid: '🧪 Acid'
  };

  // Traps were removed from the game (v2): no trap types, no trap spawns,
  // no passive perception, no Disarm Trap action.

  const ZONE_META = {
    cloud_daggers: { name: 'Cloud of Daggers', icon: '🐦‍⬛', color: 'rgba(148, 163, 184, 0.34)', stroke: '#e2e8f0' },
    hunger_hadar: { name: 'Smoke Bomb', icon: '💨', color: 'rgba(71, 85, 105, 0.56)', stroke: '#cbd5e1', blinds: true },
    darkness: { name: 'Black Lotus Smoke', icon: '🌑', color: 'rgba(15, 23, 42, 0.68)', stroke: '#94a3b8', blinds: true },
    spikes: { name: 'Iron Caltrops', icon: '⚙️', color: 'rgba(120, 113, 108, 0.42)', stroke: '#d6d3d1', difficult: true },
    starfall: { name: 'Starfall Zone', icon: '✨', color: 'rgba(253, 224, 71, 0.30)', stroke: '#fde047' }
  };

  const ARMOR_RANK = { light: 1, medium: 2, heavy: 3 };

  const ARENA_THEMES = [
    { min: 1, max: 3, name: 'Windtop Ruins', bg: '#12100e', floor: '#28231e', alt: '#302923', accent: '#d97706', tint: 'rgba(217, 119, 6, 0.08)', hazardName: 'Burning Pitch' },
    { min: 4, max: 5, name: 'Border Fortress of the Fallen Star', bg: '#180e0e', floor: '#2c1b1b', alt: '#362121', accent: '#ef4444', tint: 'rgba(239, 68, 68, 0.12)', hazardName: 'Forge Embers' },
    { min: 6, max: 8, name: 'Ancient Serpent Temple', bg: '#0c1613', floor: '#182925', alt: '#1e332e', accent: '#eab308', tint: 'rgba(234, 179, 8, 0.10)', hazardName: 'Burning Oil' },
    { min: 9, max: 10, name: 'Throne of Forgotten Kings', bg: '#110d1c', floor: '#221a36', alt: '#2a2042', accent: '#94a3b8', tint: 'rgba(148, 163, 184, 0.14)', hazardName: 'Ancient Fire' }
  ];

  function rollD20(hasLucky = false) {
    let r = Math.floor(Math.random() * 20) + 1;
    if (r === 1 && hasLucky) r = Math.floor(Math.random() * 20) + 1;
    return r;
  }

  function parseDice(diceStr) {
    if (!diceStr || typeof diceStr !== 'string') return { count: 1, sides: 6, avg: 3.5, label: '1d6' };
    const m = diceStr.trim().toLowerCase().match(/^(\d+)d(\d+)$/);
    if (!m) return { count: 1, sides: 6, avg: 3.5, label: '1d6' };
    const count = Math.max(1, Number(m[1]));
    const sides = Math.max(2, Number(m[2]));
    return { count, sides, avg: count * ((sides + 1) / 2), label: `${count}d${sides}` };
  }

  function rollDice(diceStr, savageReroll = false) {
    // v3: accept '+'-joined dice (stacked passive dice, e.g. '1d6+1d4').
    if (typeof diceStr === 'string' && diceStr.includes('+')) {
      let total = 0;
      const rolls = [];
      for (const part of diceStr.split('+')) {
        const r = rollDice(part.trim(), savageReroll);
        total += r.sum;
        rolls.push(...r.rolls);
      }
      return { label: diceStr, rolls, sum: total, count: rolls.length, sides: 6 };
    }
    const { count, sides, label } = parseDice(diceStr);
    const rollOnce = () => {
      const rolls = [];
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const r = Math.floor(Math.random() * sides) + 1;
        rolls.push(r);
        sum += r;
      }
      return { label, rolls, sum, count, sides };
    };
    const r1 = rollOnce();
    if (!savageReroll) return r1;
    const r2 = rollOnce();
    return r2.sum > r1.sum ? r2 : r1;
  }

  function formatDiceFormula(diceStr, mod, extraDiceStr) {
    const { label } = parseDice(diceStr);
    const extra = extraDiceStr ? `+${extraDiceStr}` : '';
    const m = Math.round(mod || 0);
    if (m > 0) return `${label}${extra}+${m}`;
    if (m < 0) return `${label}${extra}${m}`;
    return `${label}${extra}`;
  }

  function getItemById(db, itemId) {
    if (!itemId) return null;
    return db.items.find(i => i.id === itemId) || null;
  }

  function getLineageById(db, id) {
    return db.lineages.find(l => l.id === id) || db.lineages[0];
  }

  function getClassById(db, id) {
    return db.classes.find(c => c.id === id) || db.classes[0];
  }

  function getProfBonus(level) {
    if (level >= 9) return 4;
    if (level >= 5) return 3;
    return 2;
  }

  function getDefaultLearnedSkills(cls) {
    return cls.abilities.filter(a => a.starterAbility !== false).map(a => a.id);
  }

  function canHeroUseItem(db, heroData, item) {
    if (!item) return { ok: false, reason: 'Invalid item' };
    const cls = getClassById(db, heroData.classId);
    if (item.slot === 'armor' && item.armorWeight) {
      const heroRank = ARMOR_RANK[cls.armorProficiency || 'light'] || 1;
      const itemRank = ARMOR_RANK[item.armorWeight] || 1;
      if (itemRank > heroRank) {
        const names = { light: 'Light', medium: 'Medium', heavy: 'Heavy' };
        return { ok: false, reason: `${cls.name} only wears armor up to ${names[cls.armorProficiency]}` };
      }
    }
    return { ok: true };
  }

  const VALID_LINEAGE_IDS = new Set(['human', 'dwarf', 'forged', 'orckin', 'beastkin', 'ghoulkin', 'elf', 'woodfolk', 'aetherborn']);
  const VALID_CLASS_IDS = new Set(['warrior', 'scout', 'ritualist', 'battle_engineer', 'sparkbearer', 'warlord', 'fleshweaver', 'oracle', 'stalker']);

  // v3 issue #13 (2026-12-06): a missing rc_<race>_<class> file used to show
  // a broken image with no fallback. The fallback is the same race as a
  // Warrior — every race has Warrior portrait + standee art in both formats,
  // so a missing combo can never render broken again.
  function getHeroVisualPaths(lineageId, classId) {
    const lId = VALID_LINEAGE_IDS.has(lineageId) ? lineageId : 'human';
    const cId = VALID_CLASS_IDS.has(classId) ? classId : 'warrior';
    return {
      portrait: `assets/portraits/rc_${lId}_${cId}.jpg`,
      standee: `assets/standees/rc_${lId}_${cId}.png`,
      portraitFallback: `assets/portraits/rc_${lId}_warrior.jpg`,
      standeeFallback: `assets/standees/rc_${lId}_warrior.png`
    };
  }

  function resolveEquipmentWithHandRules(db, heroData, newItem) {
    const cls = getClassById(db, heroData.classId);
    const nextEq = { ...heroData.equipment };
    if (newItem.slot === 'weapon') {
      nextEq.weapon = newItem.id;
      if ((newItem.hands || 1) === 2) nextEq.offhand = null;
    } else if (newItem.slot === 'offhand') {
      nextEq.offhand = newItem.id;
      const curWeapon = getItemById(db, nextEq.weapon);
      if (curWeapon && (curWeapon.hands || 1) === 2) {
        nextEq.weapon =
          cls.id === 'oracle' || cls.id === 'ritualist'
            ? 'arcane_staff'
            : cls.id === 'scout' || cls.id === 'stalker'
            ? 'dueling_rapier'
            : 'longsword';
      }
    } else {
      nextEq[newItem.slot] = newItem.id;
    }
    return nextEq;
  }

  function buildWeaponAction() {
    // Bar focused 100% on each Class's (2 Actives ● + 1 Bonus ▲ + 1 Reaction ↺) and Race's unique mechanics!
    return null;
  }

  function buildOpportunityReactionDef(isRangedWeapon) {
    return {
      id: 'react_opportunity',
      name: 'Opportunity Attack (↺)',
      isReaction: true,
      trigger: 'on_enemy_leave_melee',
      requiresMeleeWeapon: true,
      disabledByRangedWeapon: !!isRangedWeapon,
      description: isRangedWeapon
        ? '🔒 BLOCKED: You are using a Ranged Weapon (Bow/Crossbow)! Only melee weapons make Opportunity Attacks (↺).'
        : 'Universal Reaction (↺): When an enemy tries to walk out of your melee reach without using Disengage (●/▲), you strike them for free!'
    };
  }

  function computeHeroDerived(db, heroData) {
    const lineage = getLineageById(db, heroData.lineageId);
    const cls = getClassById(db, heroData.classId);
    const visuals = getHeroVisualPaths(lineage.id, cls.id);
    const level = heroData.level || 1;
    const prof = getProfBonus(level);
    const feats = new Set(heroData.bgFeats || []);
    // --- v3: class-tree node effects (data-driven, tolerant: missing data
    // falls back to plain v2 values) ---
    const treeMods = collectTreeNodeEffects(db, heroData);

    // FIXED MODIFIERS (v2): no attribute point-buy anywhere. Attack, power,
    // spell DC and agility come straight from the class + race fixed
    // modifiers (baseAttack / basePower / baseDC / agilityAC / attackMod /
    // damageMod / dcMod / acMod) in data/bg3/*.json, plus level and gear.
    const fixedAtk = (cls.baseAttack || 3) + (lineage.attackMod || 0);
    const fixedPow = (cls.basePower || 3) + (lineage.damageMod || 0);
    const fixedDcStat = Math.max(0, (cls.baseDC || 13) - 8 - prof) + (lineage.dcMod || 0);
    const fixedAgi = cls.agilityAC !== undefined ? cls.agilityAC : 2;
    const stats = { for: fixedAtk, des: fixedAgi, con: FIXED_CON, esp: fixedDcStat };

    // Generic fixed bonuses from owned talents (see BG3_FEATS `mods`).
    const featMods = { attack: 0, damage: 0, ac: 0, hpPerLevel: 0, hpFlat: 0, speed: 0, init: 0, save: 0, dc: 0, critMin: 0, dr: 0, regen: 0 };
    for (const fid of feats) {
      const fdef = BG3_FEATS.find(x => x.id === fid);
      if (fdef?.mods) for (const k of Object.keys(featMods)) featMods[k] += fdef.mods[k] || 0;
    }

    const weapon = getItemById(db, heroData.equipment?.weapon) || getItemById(db, cls.startingWeapon);
    const isTwoHanded = weapon && (weapon.hands || 1) === 2;
    // Offhand defaults to the class startingOffhand only when the hero has
    // no offhand set at all (undefined) — same fallback weapon/armor already
    // had. An explicit null stays null: the player chose "Free Hand
    // (Versatile)" in the party screen, which must NOT be overridden back
    // to a shield (?? would collapse null too, so test undefined directly).
    const offhandId = heroData.equipment?.offhand === undefined ? cls.startingOffhand : heroData.equipment?.offhand;
    const offhand = !isTwoHanded ? getItemById(db, offhandId) : null;
    const armor = getItemById(db, heroData.equipment?.armor) || getItemById(db, cls.startingArmor);
    const artifact = getItemById(db, heroData.equipment?.artifact);
    const equips = [weapon, offhand, armor, artifact].filter(Boolean);

    let itemHp =
      (feats.has('race_dwarf_deepbulwark') ? 8 : 0) +
      (feats.has('indomitable_spirit') ? 10 : 0);
    let itemDR =
      (lineage.naturalDR || 0) +
      (cls.id === 'warrior' && level >= 8 ? 1 : 0) +
      (feats.has('iron_hide') ? 2 : 0) +
      (feats.has('race_dwarf_deepbulwark') ? 1 : 0) +
      (feats.has('unstoppable_champion') ? 2 : 0) +
      featMods.dr;
    let itemSaveBonus =
      (lineage.universalSaveBonus || 0) +
      (cls.id === 'oracle' && level >= 8 ? 1 : 0) +
      featMods.save;
    let itemSpeed = 0, itemInit = 0, extraSlots = 0, spellSaveB = 0, spellAtkB = 0, itemAcB = 0;
    let critImmunity = feats.has('indomitable_spirit');
    let blessOnHeal = false, summonEmpower = false, itemIgnoreDiff = false;
    let itemCritMin = 20;
    const uniqueTraits = [];
    const condImmunities = [];
    if (feats.has('iron_hide')) condImmunities.push('bleeding');
    if (feats.has('race_dwarf_deepbulwark')) condImmunities.push('poisoned');
    if (feats.has('race_ghoulkin_adaptation')) condImmunities.push('bleeding');
    for (const ci of lineage.condImmunities || []) if (!condImmunities.includes(ci)) condImmunities.push(ci); // v3: Forged bleed/poison immunity lives in lineages.json
    const saveAdvCounts = { for: 0, des: 0, con: 0, esp: 0 };
    const resistSet = new Set(lineage.resistTypes || []);
    if (lineage.resistFire) resistSet.add('fire');
    for (const r of cls.resistTypes || []) resistSet.add(r);
    if (cls.id === 'ritualist') resistSet.add('shadow'); // Occult Ward: -50% shadow
    if (cls.id === 'battle_engineer') resistSet.add('fire'); // Master Artificer: -50% fire
    for (const s of lineage.saveAdvantages || []) saveAdvCounts[SAVE_STAT_MAP[s] || s] = (saveAdvCounts[SAVE_STAT_MAP[s] || s] || 0) + 1;
    for (const s of cls.saveAdvantages || []) saveAdvCounts[SAVE_STAT_MAP[s] || s] = (saveAdvCounts[SAVE_STAT_MAP[s] || s] || 0) + 1;
    if (feats.has('indomitable_spirit')) {
      for (const s of STAT_KEYS) saveAdvCounts[s] = (saveAdvCounts[s] || 0) + 1;
    }
    const condAdvSet = new Set([...(lineage.condAdvantages || []), ...(cls.condAdvantages || [])]);

    for (const eq of equips) {
      itemHp += eq.hpBonus || 0;
      itemDR += eq.damageReduction || 0;
      itemSaveBonus += eq.saveBonus || 0;
      itemAcB += eq.acBonus || 0;
      itemSpeed += eq.speedBonus ? Math.min(1, eq.speedBonus) : 0;
      itemInit += eq.initiativeBonus || 0;
      extraSlots += eq.extraSpellSlot || 0;
      spellSaveB += eq.spellSaveBonus || 0;
      spellAtkB += eq.spellAttackBonus || 0;
      if (eq.critThreshold) itemCritMin = Math.min(itemCritMin, eq.critThreshold);
      if (eq.critImmunity) critImmunity = true;
      if (eq.blessOnHeal) blessOnHeal = true;
      if (eq.summonEmpower) summonEmpower = true;
      if (eq.ignoreDifficultTerrain) itemIgnoreDiff = true;
      if (eq.uniqueTrait) uniqueTraits.push(eq.uniqueTrait);
      for (const s of eq.saveAdvantages || []) saveAdvCounts[SAVE_STAT_MAP[s] || s] = (saveAdvCounts[SAVE_STAT_MAP[s] || s] || 0) + 1;
      for (const r of eq.resistTypes || []) resistSet.add(r);
    }
    if (uniqueTraits.includes('skirmisher_bow')) itemInit += 1;

    const saveAdvantages = STAT_KEYS.filter(k => saveAdvCounts[k] > 0);
    const saveMastery = {};
    for (const k of STAT_KEYS) {
      if (saveAdvCounts[k] >= 2) saveMastery[k] = 2; // Double Advantage source adds +2 Mastery on top of Advantage!
    }
    const resistTypes = Array.from(resistSet);
    const condAdvantages = Array.from(condAdvSet);
    // Passive perception was removed from the game (v2): no perception
    // radius, modifier or advantage anywhere.
    const toughHp = feats.has('tough') ? level * 3 : 0;
    const luckyBonus = feats.has('lucky') ? 1 : 0;

    const maxHp = Math.max(
      8,
      cls.baseHp + (lineage.bonusHp || 0) + stats.con + (cls.hpPerLevel + stats.con) * (level - 1) + itemHp + toughHp + featMods.hpPerLevel * level + featMods.hpFlat + (treeMods.hpFlat || 0)
    );

    const armorAC = armor ? armor.baseAC : 10;
    const dexCap = armor && armor.dexCap !== undefined ? armor.dexCap : 99;
    const dexAC = armorAC >= 16 && dexCap === 0 ? 0 : Math.min(stats.des, dexCap);
    const unarmoredBarbAC = cls.unarmoredConAC ? 10 + stats.des + stats.con : 0;
    const coreArmorAC = Math.max(armorAC + dexAC, unarmoredBarbAC);
    const shieldAC = offhand?.shieldAC || 0;
    const fightingStyleAC = cls.id === 'warrior' ? (level >= 8 ? 2 : 1) : 0;
    const naturalAC = lineage.naturalAC || 0;
    const baseDefense = coreArmorAC + shieldAC + fightingStyleAC + naturalAC + luckyBonus + itemAcB + (lineage.acMod || 0) + featMods.ac;

    // Free Movement (5 hex standard; +1 Barbarian; +1 Swift Step)! Spend ● Dash to move further!
    const barbSpeed = cls.id === 'barbarian' ? 1 : 0;
    const mobileSpeed = feats.has('mobile') ? 1 : 0;
    // v3 bonus_movement passive (Scout Flanker's Exploit: +1 Mov).
    let passiveBonusMove = 0;
    for (const pas of (cls.passives || [])) {
      const eff = pas?.effect;
      const list = eff?.type === 'compound' ? eff.effects : [eff];
      for (const e of list) if (e?.type === 'bonus_movement') passiveBonusMove += e.value || 0;
    }
    const baseSpeed = (lineage.speed || 5) + (cls.speedBonus || 0) + barbSpeed + mobileSpeed + itemSpeed + featMods.speed + passiveBonusMove;
    const sightRange = (lineage.sightRange || 10) + (cls.rangerPrecision ? 1 : 0) + (feats.has('alert') ? 2 : 0) + (uniqueTraits.includes('watchman_eye') ? 2 : 0);

    const initRace = lineage.initBonus || 0;
    const alertInit = feats.has('alert') ? 4 : 0;
    const initiativeBonus = stats.des + initRace + alertInit + itemInit + featMods.init;

    const isRanged = !!weapon?.ranged;
    const atkStat = fixedAtk;
    const enchant = (weapon?.enchantBonus || 0) + (weapon?.attackBonus || 0);
    const rangerAtk = isRanged && cls.rangerPrecision ? cls.rangerPrecision : 0;
    const sharpAtk = feats.has('sharpshooter') && isRanged ? 1 : 0;
    const brawlerAtk = feats.has('tavern_brawler') && !isRanged ? 1 : 0;
    const attackBonus = prof + atkStat + enchant + rangerAtk + sharpAtk + brawlerAtk + luckyBonus + featMods.attack + (treeMods.attack || 0);

    const gwmDmg = feats.has('gwm') && isTwoHanded && !isRanged ? 4 : 0;
    const sharpDmg = feats.has('sharpshooter') && isRanged ? 4 : 0;
    const vanguardDmg = feats.has('relentless_vanguard') ? 3 : 0;
    const doubleStr = weapon?.doubleStrDamage ? Math.max(0, stats.for) : 0;
    const weaponFlat = fixedPow + enchant + (weapon?.powerBonus || 0) + gwmDmg + sharpDmg + vanguardDmg + doubleStr + featMods.damage + (treeMods.damageFlat || 0);

    const weaponDice = weapon?.twoHandDice && !offhand ? weapon.twoHandDice : (weapon?.damageDice || '1d6');
    let weaponRange = weapon?.range || 1;
    // v3 range_bonus passive (Stalker Eagle-Eye Sniper: +1 ranged weapon range).
    if (weapon?.ranged) {
      for (const pas of (cls.passives || [])) {
        const eff = pas?.effect;
        const list = eff?.type === 'compound' ? eff.effects : [eff];
        for (const e of list) {
          if (e?.type === 'range_bonus' && (!e.appliesTo || e.appliesTo.includes('ranged_weapon'))) weaponRange += e.value || 0;
        }
      }
    }
    let baseCritThreshold = Math.min(itemCritMin, lineage.racialCrit19 ? 19 : 20) - (treeMods.critBonus || 0) - ((treeMods.passiveFlags || []).includes('extra_attack_and_crit_19_20') ? 1 : 0);
    if (feats.has('race_elf_starlight')) baseCritThreshold -= 1;
    if (feats.has('race_forged_primordial')) baseCritThreshold -= 1;
    if (feats.has('cls4_warrior_champion')) baseCritThreshold -= 1;
    if (feats.has('relentless_vanguard')) baseCritThreshold -= 1;
    const critThreshold = Math.max(17, baseCritThreshold);

    const spellAttackBonus = prof + stats.esp + spellAtkB + luckyBonus + featMods.attack;
    const spellSaveDC = 8 + prof + stats.esp + spellSaveB + (feats.has('war_caster') ? 1 : 0) + featMods.dc;
    const maxSpellSlots = cls.isSpellcaster ? 2 + Math.floor(level / 2) + extraSlots : 0;

    // Class resources: the v2 classes use cooldowns / charges per battle
    // instead of quiver / combo / morale counters.
    const maxPhalanxWard = 0;
    const maxQuiver = 0;
    const maxCombo = 0;
    const startCombo = 0;
    const maxMorale = 0;
    const startMorale = 0;
    const round1BonusMov =
      (lineage.round1BonusMov || 0) +
      (uniqueTraits.includes('skirmisher_bow') ? 1 : 0) +
      (feats.has('master_ambusher') ? 3 : 0);

    const actions = [
      {
        id: 'basic_attack',
        name: `Attack: ${weapon.name}`, 
        isBasicAttack: true,
        usesWeapon: true,
        usesExtraAttack: true,
        weaponItem: weapon,
        costType: 'action',
        range: weaponRange,
        targetType: 'enemy',
        aoeType: 'single',
        vfxStyle: isRanged ? 'projectile' : weapon.id.includes('martelo') || weapon.id.includes('maca') || weapon.id.includes('hammer') || weapon.id.includes('mace') ? 'smash' : 'slash',
        description: `Action (●): 1d20+${attackBonus} vs AC • Damage ${formatDiceFormula(weaponDice, weaponFlat, weapon.bonusElementalDice)}${isRanged ? ' • ⚠️ Ranged weapons suffer DISADVANTAGE (2d20↓) if an enemy is adjacent to you!' : ''}`
      }
    ];

    if (offhand?.offhandWeaponDice) {
      actions.push({
        id: 'bg_offhand_attack',
        name: 'Off-Hand Attack (▲)',
        costType: 'bonus',
        range: 1,
        targetType: 'enemy',
        isOffhandStrike: true,
        damageDice: offhand.offhandWeaponDice,
        weaponItem: offhand,
        vfxStyle: 'slash',
        description: `Two Weapons (▲ Bonus Action): Strike quickly with your second weapon (${offhand.offhandWeaponDice}+${stats.des})!`
      });
    }

    const wpnAct = buildWeaponAction(weapon);
    if (wpnAct) actions.push(wpnAct);

    // Universal Common Actions (for ALL classes!)
    actions.push(
      {
        id: 'bg_disparada',
        name: 'Dash (●)',
        isCommonAction: true,
        costType: 'action',
        targetType: 'self',
        effect: { type: 'dash' },
        vfxStyle: 'buff_gold',
        description: `Action (●): Spend your Action to gain +${baseSpeed} extra hexes of movement this turn!`
      },
      {
        id: 'bg_desengajar',
        name: 'Disengage (●)',
        isCommonAction: true,
        costType: 'action',
        targetType: 'self',
        effect: { type: 'disengage' },
        vfxStyle: 'buff_shadow',
        description: 'Action (●): Lets you leave the melee reach of enemies this turn WITHOUT provoking Opportunity Attacks (↺)!'
      },
      {
        id: 'bg_empurrar',
        name: 'Shove (●)',
        isCommonAction: true,
        costType: 'action',
        range: 1,
        targetType: 'enemy',
        isShove: true,
        vfxStyle: 'smash',
        description: 'Universal Action (●): Spend your Action to push an adjacent enemy 1 hex (d20 + Athletics vs DC 10 + target STR/DEX) — great for shoving foes into fire and hazards!'
      }
    );

    const learnedIds = heroData.learnedSkills ? [...heroData.learnedSkills] : getDefaultLearnedSkills(cls);

    const raceAbilities = (lineage.abilities || [])
      .filter(a => (a.minLevel || 1) <= level || (heroData.treeUnlockedAbilities || []).includes(a.id))
      .map(a => {
      const copy = { ...a, isRacialAbility: true, sourceLabel: lineage.name };
      if (copy.id === 'racial_dwarf_shrapnel' && feats.has('race_dwarf_forgemaster')) {
        copy.bonusDamageDice = '1d6';
        copy.applyCondition = { id: 'sundered', duration: 2 };
      }
      if (copy.id === 'racial_orckin_roar' && feats.has('race_orckin_warchief')) {
        copy.secondaryApplyCondition = { id: 'sundered', duration: 2 };
      }
      // v3 tree: +damage dice to a named ability rides as an extra dice string
      // (rolled alongside bonusDamageDice in getAbilityRollSummarySpec).
      if (treeMods.damageDiceByAbility?.[copy.id]) copy.treeBonusDice = treeMods.damageDiceByAbility[copy.id];
      return copy;
    });

    const classAbilities = cls.abilities
      .filter(a => (a.minLevel || 1) <= level || (heroData.treeUnlockedAbilities || []).includes(a.id))
      .map(a => {
        const copy = { ...a, sourceLabel: cls.name };
        if (treeMods.damageDiceByAbility?.[copy.id]) copy.treeBonusDice = treeMods.damageDiceByAbility[copy.id];
        return copy;
      });
    // v3 tree ability_upgrade: merge the upgrade fields onto the ability copy
    // (onHitCondition, cleaveTargets, forceAdvantage, ... flow through the
    // existing ability resolution).
    for (const ab of [...raceAbilities, ...classAbilities]) {
      const up = treeMods.treeAbilityUpgrades?.[ab.id];
      if (up) {
        // v3 tree fix: an upgrade that adds a condition (e.g. Wither Hex also
        // Slows) must ADD it as a secondary condition, not overwrite the
        // ability's own applyCondition (Hex). Same for onFailCondition.
        const { applyCondition, onFailCondition, ...restUp } = up;
        Object.assign(ab, restUp);
        if (applyCondition) {
          if (ab.applyCondition && ab.applyCondition.id !== applyCondition.id) ab.secondaryApplyCondition = applyCondition;
          else ab.applyCondition = applyCondition;
        }
        if (onFailCondition) {
          if (ab.onFailCondition && ab.onFailCondition.id !== onFailCondition.id) ab.secondaryOnFailCondition = onFailCondition;
          else ab.onFailCondition = onFailCondition;
        }
      }
    }
    // v3 tree: an unlocked ability joins the equip pool even if not learned.
    for (const uid of treeMods.unlockAbilityIds || []) {
      if (classAbilities.some(a => a.id === uid) || raceAbilities.some(a => a.id === uid)) continue;
      const def = (cls.abilities || []).find(a => a.id === uid) || (lineage.abilities || []).find(a => a.id === uid);
      if (def) classAbilities.push({ ...def, sourceLabel: cls.name, unlockedByTree: true });
    }
    // --- v3 ABILITY SLOTS: only EQUIPPED abilities are usable. The full
    // pools stay available on `derived.abilityPool` for the loadout UI. ---
    const slotState = ensureHeroAbilitySlots(db, heroData);
    const equippedRace = raceAbilities.filter(a => slotState.equippedRaceAbilities.includes(a.id));
    const equippedClass = classAbilities.filter(a => slotState.equippedClassAbilities.includes(a.id));
    const allAbilities = [...actions, ...equippedClass, ...equippedRace];

    // Reactions (🟣 ↺): Universal Opportunity Attack + 1 exclusive Class Reaction!
    const reactions = [
      buildOpportunityReactionDef(isRanged),
      ...(cls.reactions || [])
        .filter(r => (r.minLevel || 1) <= level)
        .map(r => ({ ...r, isReaction: true }))
    ];

    return {
      isBG3: true,
      mechanicId: cls.mechanicId || null,
      portrait: visuals.portrait,
      standee: visuals.standee,
      portraitFallback: visuals.portraitFallback,
      standeeFallback: visuals.standeeFallback,
      prof,
      stats,
      maxHp,
      baseDefense,
      damageReduction: itemDR,
      saveBonus: itemSaveBonus + luckyBonus,
      critImmunity,
      critThreshold,
      baseSpeed,
      round1BonusMov,
      sightRange,
      initiativeBonus,
      weapon,
      offhand,
      armor,
      artifact,
      weaponRange,
      weaponHands: weapon.hands || 1,
      weaponDice,
      weaponFlat,
      bonusElementalDice: weapon.bonusElementalDice || null,
      attackBonus,
      spellAttackBonus,
      spellSaveDC,
      maxSpellSlots,
      maxPhalanxWard,
      maxQuiver,
      maxCombo,
      startCombo,
      maxMorale,
      startMorale,
      hasExtraAttack: !!((cls.extraAttackAt5 && level >= 5) || (treeMods.passiveFlags || []).includes('extra_attack_and_crit_19_20') || (treeMods.passiveFlags || []).includes('extra_attack_and_aura_5_hexes')),
      hasSneakAttack: !!cls.sneakAttack,
      sneakDiceCount: cls.sneakAttack ? (level >= 8 ? 3 : level >= 4 ? 2 : 1) : 0,
      hasDreadAmbusher: !!cls.dreadAmbusher,
      featsList: Array.from(feats),
      condImmunities,
      hasWarCaster: feats.has('war_caster'),
      hasGWM: feats.has('gwm'),
      hasCrossbowExpert: feats.has('crossbow_expert') || uniqueTraits.includes('starlight_bow'),
      hasSavageAttacker: feats.has('savage_attacker'),
      hasSentinel: feats.has('sentinel'),
      hasMobile: feats.has('mobile'),
      ignoreDifficultTerrain: !!(lineage.ignoreDifficultTerrain || itemIgnoreDiff || feats.has('mobile')),
      undyingOnce: !!lineage.undyingOnce,
      knockbackImmune: !!lineage.knockbackImmune,
      hasLucky: feats.has('lucky'),
      hasElementalAdept: feats.has('elemental_adept'),
      hasHealerWard: feats.has('healer_ward'),
      hasTavernBrawler: feats.has('tavern_brawler') || uniqueTraits.includes('giant_belt'),
      blessOnHeal,
      summonEmpower,
      resistFire: resistSet.has('fire'),
      saveAdvantages,
      saveMastery,
      resistTypes,
      condAdvantages,
      evasionDex: !!cls.evasionDex,
      regenPerTurn: (lineage.regenPerTurn || 0) + featMods.regen + ((treeMods.passiveFlags || []).includes('regen_4_hp_per_turn') ? 4 : 0),
      uniqueTraits,
      hasConcentrationSpell: allAbilities.some(a => a.isConcentration),
      cooldownReduction: (treeMods.cooldownReduction || 0),
      abilities: allAbilities,
      abilityPool: { race: raceAbilities, class: classAbilities },
      equippedRaceAbilities: slotState.equippedRaceAbilities,
      equippedClassAbilities: slotState.equippedClassAbilities,
      slotUnlock: { raceSlot2Level: slotState.raceSlot2Level, classSlot3Level: slotState.classSlot3Level, raceSlots: slotState.raceSlots, classSlots: slotState.classSlots },
      treeNodesPurchased: (heroData.treeNodesPurchased || []).slice(),
      treePoints: heroData.treePoints || 0,
      treeFlags: treeMods.passiveFlags || [],
      reactions,
      passives: [
        lineage.passive,
        ...cls.passives.filter(p => p.level <= level),
        ...Array.from(feats).map(fid => {
          const f = BG3_FEATS.find(x => x.id === fid);
          return f ? { name: `Talent: ${f.name}`, description: f.description } : null;
        }).filter(Boolean)
      ]
    };
  }

  // ALTERNATING PROGRESSION RULE (NO GENERIC "+1 ATTRIBUTE"!):
  // - EVEN Levels (Lv 2, 4, 6, 8, 10) => Draw 3 TALENTS from the Cumulative Pool up to that level
  //   (includes General, own-Race Talent and own-Class Talent)!
  // - ODD Levels (Lv 3, 5, 7, 9)      => Choose 1 CLASS SKILL / LORE (from 3 Skills)!
  // v3: the RANDOM TALENT DRAW is REMOVED. Level-ups now grant 1 talent-tree
  // point (see grantLevelUp / purchaseTreeNode); this function is kept only
  // so old callers do not crash — it always returns no choices.
  function generateHeroSkillChoices(db, heroData) {
    return [];
  }

  function applyHeroSkillChoice(db, heroData, choice) {
    // v3: tree-node choices go through purchaseTreeNode (1 point per level-up).
    if (choice && choice.kind === 'tree') {
      purchaseTreeNode(db, heroData, choice.nodeId || choice.abilityId);
      return;
    }
    if (!heroData.learnedSkills) heroData.learnedSkills = getDefaultLearnedSkills(getClassById(db, heroData.classId));
    if (!heroData.bgFeats) heroData.bgFeats = [];

    if (choice.kind === 'skill' && !heroData.learnedSkills.includes(choice.abilityId)) {
      heroData.learnedSkills.push(choice.abilityId);
    } else if (choice.kind === 'feat' && !heroData.bgFeats.includes(choice.featId)) {
      heroData.bgFeats.push(choice.featId);
    }
  }

  function instantiateHeroForArena(db, heroData, idx, pos) {
    const lineage = getLineageById(db, heroData.lineageId);
    const cls = getClassById(db, heroData.classId);
    const derived = computeHeroDerived(db, heroData);
    const visuals = getHeroVisualPaths(lineage.id, cls.id);
    const feats = new Set(derived.featsList || []);

    const extraCharge = derived.uniqueTraits?.includes('istari_staff') ? 1 : 0;
    const charges = {};
    for (const ab of derived.abilities) {
      if (ab.chargesPerArena) {
        let bonusC = extraCharge;
        if (ab.effect?.type === 'summon' && feats.has('cls_druid_wildbond')) bonusC += 1;
        // v3 Twin Turrets (tree second_turret_allowed): a second Deploy
        // charge, so the second turret the node allows can actually be
        // deployed (maxSummons is already 2 with the node — see the summon
        // command check). Without the node the deploy stays 1×/Battle.
        if (ab.id === 'eng_deploy_turret' && (derived.treeFlags || []).includes('second_turret_allowed')) bonusC += 1;
        charges[ab.id] = ab.chargesPerArena + bonusC;
      }
    }
    for (const rc of derived.reactions) {
      if (rc.chargesPerArena) charges[rc.id] = rc.chargesPerArena + extraCharge;
    }

    const startConditions = [];
    if (feats.has('cls_stalker_ghost')) {
      startConditions.push({ id: 'stealth', potency: 1, duration: 2 });
    }
    if (feats.has('race_human_kingsblood') || feats.has('race_aetherborn_zenith')) {
      startConditions.push({ id: 'blessed', potency: 1, duration: 3 });
    }
    if (feats.has('unstoppable_champion')) {
      startConditions.push({ id: 'hasted', potency: 1, duration: 2 });
    }

    const startBonusShield =
      (derived.maxPhalanxWard || 0) +
      (feats.has('race_human_veteran') ? 6 : 0) +
      (feats.has('unstoppable_champion') ? 20 : 0);

    return {
      uid: `hero_${idx}`,
      isBG3: true,
      isSummon: false,
      heroIndex: idx,
      team: 'heroes',
      name: heroData.name,
      subtitle: `${lineage.name} • ${cls.name} Lv ${heroData.level}`,
      portrait: visuals.portrait,
      standee: visuals.standee,
      portraitFallback: visuals.portraitFallback,
      standeeFallback: visuals.standeeFallback,
      equipment: { ...(heroData.equipment || {}) },
      color: cls.color,
      ringColor: lineage.color,
      level: heroData.level,
      lineageId: lineage.id,
      classId: cls.id,
      isSpellcaster: !!cls.isSpellcaster,
      isElite: false,
      isMiniBoss: false,
      isBoss: false,
      q: pos.q,
      r: pos.r,
      hp: derived.maxHp,
      maxHp: derived.maxHp,
      shield: startBonusShield,
      maxPhalanxWard: derived.maxPhalanxWard || 0,
      retaliationReady: false,
      quiverArrows: derived.maxQuiver || 0,
      maxQuiver: derived.maxQuiver || 0,
      comboPoints: derived.startCombo || 0,
      maxCombo: derived.maxCombo || 0,
      moralePoints: derived.startMorale || 0,
      maxMorale: derived.maxMorale || 0,
      mechanicId: derived.mechanicId,
      undyingUsed: false,
      undyingOnce: derived.undyingOnce,
      knockbackImmune: derived.knockbackImmune,
      ignoreDifficultTerrain: derived.ignoreDifficultTerrain,
      round1BonusMov: derived.round1BonusMov || 0,
      knockedOut: false,
      dead: false,
      stats: derived.stats,
      prof: derived.prof,
      baseDefense: derived.baseDefense,
      damageReduction: derived.damageReduction,
      saveBonus: derived.saveBonus,
      critImmunity: derived.critImmunity,
      critThreshold: derived.critThreshold,
      baseSpeed: derived.baseSpeed,
      sightRange: derived.sightRange,
      movLeft: derived.baseSpeed + (derived.round1BonusMov || 0),
      maxMovThisTurn: derived.baseSpeed + (derived.round1BonusMov || 0),
      actionsLeft: 1,
      bonusActionsLeft: 1,
      freeExtraAttacks: 0,
      reactionAvailable: true,
      reactionChargesThisRound: getMaxReactionCharges(),
      reactionMaxPerRound: getMaxReactionCharges(),
      reactionUsedThisRound: false,
      reactionArmedIds: [],
      disabledReactions: [],
      mechanics: collectUnitMechanics(db, heroData, null),
      treeNodesPurchased: (heroData.treeNodesPurchased || []).slice(),
      treePoints: heroData.treePoints || 0,
      treeFlags: (derived.treeFlags || []).slice(),
      damagedUids: [],
      equippedRaceAbilities: (derived.equippedRaceAbilities || []).slice(),
      equippedClassAbilities: (derived.equippedClassAbilities || []).slice(),
      cooldownReduction: derived.cooldownReduction || 0,
      rageBonus: 0,
      attacksMade: 0,
      mechanicUsedOnce: {},
      weapon: derived.weapon,
      offhand: derived.offhand,
      weaponRange: derived.weaponRange,
      weaponDice: derived.weaponDice,
      weaponFlat: derived.weaponFlat,
      bonusElementalDice: derived.bonusElementalDice,
      attackBonus: derived.attackBonus,
      spellAttackBonus: derived.spellAttackBonus,
      spellSaveDC: derived.spellSaveDC,
      spellSlots: derived.maxSpellSlots,
      maxSpellSlots: derived.maxSpellSlots,
      initiativeBonus: derived.initiativeBonus,
      hasExtraAttack: derived.hasExtraAttack,
      hasSneakAttack: derived.hasSneakAttack,
      sneakDiceCount: derived.sneakDiceCount,
      usedSneakThisTurn: false,
      featsList: derived.featsList || [],
      condImmunities: derived.condImmunities || [],
      hasWarCaster: derived.hasWarCaster,
      hasGWM: derived.hasGWM,
      hasCrossbowExpert: derived.hasCrossbowExpert,
      hasSavageAttacker: derived.hasSavageAttacker,
      hasSentinel: derived.hasSentinel,
      hasMobile: derived.hasMobile,
      hasLucky: derived.hasLucky,
      hasElementalAdept: derived.hasElementalAdept,
      hasHealerWard: derived.hasHealerWard,
      hasTavernBrawler: derived.hasTavernBrawler,
      blessOnHeal: derived.blessOnHeal,
      summonEmpower: derived.summonEmpower,
      resistFire: derived.resistFire,
      saveAdvantages: derived.saveAdvantages,
      saveMastery: derived.saveMastery,
      resistTypes: derived.resistTypes,
      condAdvantages: derived.condAdvantages,
      evasionDex: derived.evasionDex,
      regenPerTurn: derived.regenPerTurn || 0,
      uniqueTraits: derived.uniqueTraits,
      walkedThisTurn: 0,
      execRingUsedThisTurn: false,
      execStrideUsedThisTurn: false,
      alchStaffUsedThisRound: false,
      concentration: null,
      charges,
      abilities: derived.abilities,
      reactions: derived.reactions,
      passives: derived.passives,
      cooldowns: {},
      prepLocks: {},
      conditions: startConditions
    };
  }

  function instantiateSummonUnit(state, caster, summonId, pos) {
    const tpl = SUMMON_TEMPLATES[summonId] || SUMMON_TEMPLATES.lobo_sombrio;
    const lvl = caster.level || 1;
    const empower = !!caster.summonEmpower;
    const beastTalent = caster.featsList?.includes('cls_druid_wildbond');
    const loreHp = (caster.classId === 'druid' && lvl >= 5 ? 8 : 0) + (beastTalent ? 8 : 0);
    // v3 Engineer tree turret_plus10_hp_plus1_attack: +10 HP, +1 attack.
    const turretBoost = summonId === 'clockwork_turret' && hasTreeRule(caster, 'turret_plus10_hp_plus1_attack');
    // v3 Engineer Modular Loadout (Reinforced Turret): +5 HP, +1 AC.
    const loadoutTurret = summonId === 'clockwork_turret' && !!caster._loadoutTurret;
    const maxHp = tpl.baseHp + tpl.hpPerLevel * (lvl - 1) + loreHp + (empower ? 6 : 0) + (turretBoost ? 10 : 0) + (loadoutTurret ? 5 : 0);
    const ac = tpl.ac + Math.floor((lvl - 1) / 3) + (empower ? 1 : 0) + (beastTalent ? 1 : 0) + (loadoutTurret ? 1 : 0);
    const pStat = Math.max(caster.stats?.esp || 0, caster.stats?.for || 0, caster.stats?.des || 0);
    const atkBonus = caster.prof + pStat + (turretBoost ? 1 : 0);
    const dmgFlat = pStat + (beastTalent ? 2 : 0);
    const elemDice = tpl.bonusElementalDice || null;
    const isRanged = !!tpl.ranged;

    const basic = {
      id: 'basic_attack',
      name: `Attack: ${tpl.name}`,
      isBasicAttack: true,
      usesWeapon: true,
      costType: 'action',
      range: tpl.range || 1,
      targetType: 'enemy',
      aoeType: 'single',
      vfxStyle: tpl.vfxStyle || 'slash',
      description: `Action (●): 1d20+${atkBonus} vs AC • Damage ${formatDiceFormula(tpl.damageDice, dmgFlat, elemDice)}${isRanged ? ' • ⚠️ Disadvantage if Threatened in melee!' : ''}.`
    };

    const common = [
      {
        id: 'bg_disparada',
        name: 'Dash (●)',
        isCommonAction: true,
        costType: 'action',
        targetType: 'self',
        effect: { type: 'dash' },
        vfxStyle: 'buff_gold',
        description: `Spends the companion's Action (●) to gain +${tpl.speed} hexes of movement!`
      },
      {
        id: 'bg_desengajar',
        name: 'Disengage (●)',
        isCommonAction: true,
        costType: 'action',
        targetType: 'self',
        effect: { type: 'disengage' },
        vfxStyle: 'buff_shadow',
        description: 'Spends ● to move without provoking an Opportunity Attack (↺).'
      }
    ];
    if (!tpl.isSpiritualWeapon) {
      common.push({
        id: 'bg_empurrar',
        name: 'Shove (●)',
        isCommonAction: true,
        costType: 'action',
        range: 1,
        targetType: 'enemy',
        isShove: true,
        vfxStyle: 'smash',
        description: 'Bonus Action (▲): Shoves an adjacent enemy!'
      });
    }

    const abilities = [...common, basic, ...(tpl.abilities || []).map(x => ({ ...x }))];
    const reactions = [
      buildOpportunityReactionDef(isRanged),
      ...(tpl.reactions || []).map(r => ({ ...r, isReaction: true }))
    ];

    const charges = {};
    for (const a of abilities) {
      if (a.chargesPerArena) charges[a.id] = a.chargesPerArena;
    }
    for (const r of reactions) {
      if (r.chargesPerArena) charges[r.id] = r.chargesPerArena;
    }

    state.summonCounter = (state.summonCounter || 0) + 1;
    return {
      uid: `summon_${caster.uid}_${summonId}_${state.summonCounter}`,
      isBG3: true,
      isSummon: true,
      summonType: summonId,
      ownerUid: caster.uid,
      team: 'heroes',
      name: `${tpl.icon || '🐻'} ${tpl.name}`,
      subtitle: `Companion of ${caster.name} • Lv ${lvl}`,
      portrait: tpl.portrait,
      standee: tpl.standee,
      color: tpl.color,
      ringColor: '#22c55e',
      level: lvl,
      isElite: false,
      isMiniBoss: false,
      isBoss: false,
      q: pos.q,
      r: pos.r,
      hp: maxHp,
      maxHp,
      shield: 0,
      knockedOut: false,
      dead: false,
      stats: { ...caster.stats },
      prof: caster.prof,
      baseDefense: ac,
      damageReduction: 0,
      saveBonus: 0,
      critImmunity: false,
      critThreshold: 20,
      ignoreDifficultTerrain: !!tpl.ignoreDifficultTerrain,
      baseSpeed: tpl.speed,
      sightRange: tpl.sightRange || 7,
      movLeft: tpl.speed,
      maxMovThisTurn: tpl.speed,
      actionsLeft: 1,
      bonusActionsLeft: 1,
      freeExtraAttacks: 0,
      reactionAvailable: true,
      disabledReactions: [],
      weapon: { name: tpl.name, ranged: isRanged, range: tpl.range || 1 },
      weaponRange: tpl.range || 1,
      weaponDice: tpl.damageDice,
      weaponFlat: dmgFlat,
      bonusElementalDice: elemDice,
      attackBonus: atkBonus,
      spellAttackBonus: atkBonus,
      spellSaveDC: caster.spellSaveDC,
      spellSlots: 0,
      maxSpellSlots: 0,
      initiative: caster.initiative - 0.1,
      initiativeBonus: caster.stats?.des || 1,
      hasExtraAttack: false,
      saveAdvantages: ['for', 'con'],
      saveMastery: {},
      resistTypes: ['cold'],
      condAdvantages: [],
      uniqueTraits: [],
      walkedThisTurn: 0,
      concentration: null,
      charges,
      abilities,
      reactions,
      passives: [{ name: 'Animal Companion (● / ▲ / ↺ • Keen Senses 2d20↑)', description: `Follows the same Action, Bonus Action, Reaction rules, and has Advantage on Strength/Constitution saves!` }],
      cooldowns: {},
      prepLocks: {},
      conditions: []
    };
  }

  function instantiateEnemyForArena(template, level, idx, pos, isElite, hpScale = 1.0) {
    const prof = getProfBonus(level);
    const rawHp = template.baseHp + template.hpPerLevel * (level - 1) + (isElite && !template.isMiniBoss && !template.isBoss ? 10 : 0);
    const maxHp = Math.max(10, Math.round(rawHp * hpScale));
    const ac = template.ac + Math.floor((level - 1) / 3) + (isElite && !template.isMiniBoss && !template.isBoss ? 1 : 0);
    // v2 enemies carry fixed modifiers (attackBonus / powerBonus / saveDC);
    // fall back to the old derived stats only for legacy templates.
    const tStats = template.stats || {};
    const pStat = template.attackBonus !== undefined ? template.attackBonus : Math.max(tStats.for || 0, tStats.des || 0, tStats.esp || 0);
    const atkBonus = template.attackBonus !== undefined ? template.attackBonus + Math.floor(level / 3) + (isElite && !template.isMiniBoss && !template.isBoss ? 1 : 0) : prof + pStat + Math.floor(level / 3) + (isElite && !template.isMiniBoss && !template.isBoss ? 1 : 0);
    const dmgFlat = template.powerBonus !== undefined ? Math.max(1, template.powerBonus + Math.floor((level - 1) / 3)) : Math.max(1, pStat + Math.floor((level - 1) / 3));
    const isRanged = !!template.ranged;
    const spd = template.speed || 3;
    const startSh = (template.startShield || 0) + (template.startShield ? Math.floor((level - 1) / 2) : 0);

    const basic = {
      id: 'basic_attack',
      name: 'Basic Attack',
      isBasicAttack: true,
      usesWeapon: true,
      costType: 'action',
      range: template.range || 1,
      targetType: 'enemy',
      aoeType: 'single',
      vfxStyle: template.vfxStyle || (isRanged ? 'projectile' : 'slash'),
      description: 'Creature attack.'
    };

    const commonEnemyActions = [
      {
        id: 'bg_disparada',
        name: 'Dash (●)',
        isCommonAction: true,
        costType: 'action',
        targetType: 'self',
        effect: { type: 'dash' },
        vfxStyle: 'buff_gold'
      },
      {
        id: 'bg_desengajar',
        name: 'Disengage (●)',
        isCommonAction: true,
        costType: 'action',
        targetType: 'self',
        effect: { type: 'disengage' },
        vfxStyle: 'buff_shadow'
      },
      {
        id: 'bg_empurrar',
        name: 'Shove (●)',
        isCommonAction: true,
        costType: 'action',
        range: 1,
        targetType: 'enemy',
        isShove: true,
        vfxStyle: 'smash'
      }
    ];

    const abilities = [basic, ...commonEnemyActions, ...(template.abilities || []).map(x => ({ ...x }))];
    const reactions = [
      buildOpportunityReactionDef(isRanged),
      ...(template.reactions || []).map(r => ({ ...r, isReaction: true }))
    ];

    const charges = {};
    for (const a of abilities) {
      if (a.chargesPerArena) charges[a.id] = a.chargesPerArena;
    }
    for (const r of reactions) {
      if (r.chargesPerArena) charges[r.id] = r.chargesPerArena;
    }

    const badge = template.isBoss
      ? `FINAL BOSS • Lv ${level}`
      : template.isMiniBoss
      ? `MINI-BOSS • Lv ${level}`
      : `${isElite ? 'ELITE • ' : ''}Lv ${level}`;

    return {
      uid: `enemy_${idx}`,
      isBG3: true,
      isSummon: false,
      role: template.role || 'frontline',
      team: 'enemies',
      name: `${isElite && !template.isMiniBoss && !template.isBoss ? 'Elite ' : ''}${template.name}`,
      subtitle: badge,
      portrait: template.portrait,
      standee: template.standee,
      color: template.color,
      ringColor: template.isBoss ? '#facc15' : isElite ? '#fb7185' : '#64748b',
      level,
      isElite: !!isElite || !!template.isMiniBoss || !!template.isBoss,
      isMiniBoss: !!template.isMiniBoss,
      isBoss: !!template.isBoss,
      q: pos.q,
      r: pos.r,
      hp: maxHp,
      maxHp,
      shield: startSh,
      maxPhalanxWard: startSh,
      knockedOut: false,
      dead: false,
      stats: { ...tStats },
      prof,
      baseDefense: ac,
      damageReduction: template.damageReduction || 0,
      saveBonus: isElite ? 1 : 0,
      critImmunity: !!template.critImmunity,
      critThreshold: 20,
      knockbackImmune: !!template.knockbackImmune,
      ignoreDifficultTerrain: !!template.ignoreDifficultTerrain,
      baseSpeed: spd,
      sightRange: 11,
      movLeft: spd,
      maxMovThisTurn: spd,
      actionsLeft: 1,
      bonusActionsLeft: 1,
      freeExtraAttacks: 0,
      reactionAvailable: true,
      disabledReactions: [],
      hasSentinel: !!template.hasSentinel,
      hasSneakAttack: !!template.sneakAttack,
      sneakDiceCount: template.sneakAttack ? (level >= 5 ? 2 : 1) : 0,
      usedSneakThisTurn: false,
      phalanxGuard: !!template.phalanxGuard,
      sniperBonus: template.sniperBonus || 0,
      saveAdvantages: [...(template.saveAdvantages || [])].map(x => SAVE_STAT_MAP[x] || x),
      condImmunities: [...(template.condImmunities || [])], // v3: boss paralyzed immunity lives in enemies.json
      saveMastery: {},
      resistTypes: [...(template.resistTypes || [])],
      resistFire: (template.resistTypes || []).includes('fire'),
      condAdvantages: [],
      uniqueTraits: [],
      walkedThisTurn: 0,
      revealedUntilRound: 0,
      weapon: { name: 'Weapon', ranged: isRanged, range: template.range || 1 },
      weaponRange: template.range || 1,
      weaponDice: template.damageDice || '1d8',
      weaponFlat: dmgFlat,
      attackBonus: atkBonus,
      spellAttackBonus: atkBonus,
      spellSaveDC: template.saveDC !== undefined ? template.saveDC : 9 + prof + Math.max(tStats.esp || 0, tStats.for || 0),
      initiativeBonus: tStats.des || 1,
      hasExtraAttack: !!template.extraAttack || (level >= 5 && isElite),
      concentration: null,
      charges,
      abilities,
      reactions,
      passives: [
        ...(template.passives || []),
        ...reactions.filter(r => r.id !== 'react_opportunity').map(r => ({
          name: r.name,
          description: r.description || 'Special creature reaction.'
        }))
      ],
      mechanics: collectUnitMechanics(null, null, template),
      enemyFaction: template.enemyFaction || null,
      enemyFactionId: template.enemyFaction?.id || template.factionId || null,
      reactionChargesThisRound: 1,
      reactionMaxPerRound: 1,
      reactionUsedThisRound: false,
      reactionArmedIds: [],
      rageBonus: 0,
      attacksMade: 0,
      mechanicUsedOnce: {},
      cooldowns: {},
      prepLocks: {},
      conditions: []
    };
  }

  // ==================== FOG OF WAR (NÉVOA DE GUERRA BG3) ====================
  function doesZoneBlindHex(state, q, r) {
    if (!state?.concentrationZones) return false;
    const key = Hex.hexKey(q, r);
    return state.concentrationZones.some(z => ZONE_META[z.type]?.blinds && z.hexKeys.has(key));
  }

  function hasVisionLine(state, observer, targetHex) {
    const line = Hex.hexLine(observer, targetHex);
    for (let i = 1; i < line.length - 1; i++) {
      const k = Hex.hexKey(line[i].q, line[i].r);
      const tile = state.board.tiles.get(k);
      if (!tile || tile.blocked && tile.blocksLos) return false;
      if (tile.blocksLos) return false;
      if (doesZoneBlindHex(state, line[i].q, line[i].r) && (observer.sightRange || 10) < 12) {
        return false;
      }
    }
    return true;
  }

  function recomputeFogOfWar(state) {
    if (!state || !state.isBG3) return;
    if (!state.exploredHexes) state.exploredHexes = new Set();
    const visible = new Set();

    const observers = state.units.filter(u => u.team === 'heroes' && !u.knockedOut && !u.dead);
    for (const obs of observers) {
      const range = obs.sightRange || 10;
      const obsBlind = doesZoneBlindHex(state, obs.q, obs.r) && range < 12;
      const effRange = obsBlind ? 1 : range;

      for (const [key, tile] of state.board.tiles.entries()) {
        const d = Hex.hexDistance(obs, tile);
        if (d <= effRange && hasVisionLine(state, obs, tile)) {
          visible.add(key);
          state.exploredHexes.add(key);
        }
      }
    }

    for (const [key, tile] of state.board.tiles.entries()) {
      if (tile.surface === 'fire') {
        visible.add(key);
        state.exploredHexes.add(key);
      }
    }
    for (const u of state.units) {
      if (!u.dead && !u.knockedOut && (getCondition(u, 'illuminated') || (u.revealedUntilRound && u.revealedUntilRound >= state.round))) {
        const k = Hex.hexKey(u.q, u.r);
        visible.add(k);
        state.exploredHexes.add(k);
      }
    }

    state.visibleHexes = visible;
  }

  function isHexVisible(state, q, r) {
    if (!state || !state.isBG3 || !state.visibleHexes) return true;
    return state.visibleHexes.has(Hex.hexKey(q, r));
  }

  function isHexExplored(state, q, r) {
    if (!state || !state.isBG3 || !state.exploredHexes) return true;
    return state.exploredHexes.has(Hex.hexKey(q, r));
  }

  function isUnitVisibleToHeroes(state, unit) {
    if (!state || !state.isBG3 || !unit) return true;
    if (unit.team === 'heroes') return true;
    if (getCondition(unit, 'illuminated')) return true;
    if (unit.revealedUntilRound && unit.revealedUntilRound >= state.round) return true;
    return isHexVisible(state, unit.q, unit.r);
  }

  // ==================== REGRAS DE AMEAÇADO & REAÇÕES (↺) ====================
  // v3 review: hardened — a unit without a conditions array (hand-built or
  // future summon shapes) must not crash the whole game; it simply has no
  // condition. All spawn paths still initialise conditions: [].
  function getCondition(unit, id) {
    return (unit?.conditions || []).find(c => c.id === id) || null;
  }

  // Checks whether an active enemy is adjacent (1 hex) threatening the unit!
  function isThreatenedInMelee(state, unit) {
    if (!state || !unit) return false;
    return state.units.some(
      u =>
        !u.knockedOut &&
        !u.dead &&
        u.team !== unit.team &&
        !getCondition(u, 'paralyzed') &&
        !(doesZoneBlindHex(state, u.q, u.r) && (u.sightRange || 10) < 12) &&
        Hex.hexDistance(u, unit) <= 1
    );
  }

  // Only a wielder of a Melee Weapon can make an Opportunity Attack!
  function canMakeOpportunityAttack(unit) {
    if (!unit || unit.knockedOut || unit.dead || !unit.reactionAvailable) return false;
    if ((unit.reactionChargesThisRound ?? 1) <= 0) return false;
    if (getCondition(unit, 'paralyzed') || getCondition(unit, 'blinded')) return false;
    if (unit.disabledReactions?.includes('react_opportunity')) return false;
    const isRangedWpn = !!unit.weapon?.ranged;
    return !isRangedWpn;
  }

  function toggleReactionEnabled(unit, reactionId) {
    if (!unit) return;
    if (!unit.disabledReactions) unit.disabledReactions = [];
    const idx = unit.disabledReactions.indexOf(reactionId);
    if (idx >= 0) unit.disabledReactions.splice(idx, 1);
    else unit.disabledReactions.push(reactionId);
  }

  function isReactionUsableNow(unit, r, state) {
    if (!unit || unit.knockedOut || unit.dead || !unit.reactionAvailable) return false;
    if (getCondition(unit, 'paralyzed') || getCondition(unit, 'blinded')) return false;
    if (state && doesZoneBlindHex(state, unit.q, unit.r) && (unit.sightRange || 10) < 12) return false;
    if (unit.disabledReactions?.includes(r.id)) return false;
    if (r.disabledByRangedWeapon) return false;
    if ((unit.cooldowns?.[r.id] || 0) > 0) return false;
    if (r.chargesPerArena && (unit.charges?.[r.id] ?? 0) <= 0) return false;
    // v3: 1 reaction use per ROUND per hero.
    if ((unit.reactionChargesThisRound ?? 1) <= 0) return false;
    if (r.usesSpellSlot && (unit.spellSlots || 0) <= 0) return false;
    if (r.quiverCost && (unit.quiverArrows ?? 0) < r.quiverCost) return false;
    return true;
  }

  function spendReactionCost(unit, r) {
    unit.reactionAvailable = false;
    unit.reactionChargesThisRound = Math.max(0, (unit.reactionChargesThisRound ?? 1) - 1);
    unit.reactionUsedThisRound = true;
    if (r.cooldown) unit.cooldowns[r.id] = r.cooldown;
    if (r.chargesPerArena) unit.charges[r.id] = Math.max(0, (unit.charges[r.id] ?? 0) - 1);
    if (r.usesSpellSlot) unit.spellSlots = Math.max(0, (unit.spellSlots || 0) - 1);
    if (r.quiverCost) unit.quiverArrows = Math.max(0, (unit.quiverArrows || 0) - r.quiverCost);
    if (r.gainCombo && unit.maxCombo > 0) unit.comboPoints = Math.min(unit.maxCombo, (unit.comboPoints || 0) + r.gainCombo);
    if (r.gainMorale && unit.maxMorale > 0) unit.moralePoints = Math.min(unit.maxMorale, (unit.moralePoints || 0) + r.gainMorale);
    if (r.unlocksRetaliation) unit.retaliationReady = true;
    if (r.id === 'react_warrior_parry' && unit.featsList?.includes('cls_warrior_ironwall')) {
      const capWard = Math.max(unit.shield || 0, unit.maxPhalanxWard || 12);
      unit.shield = Math.min(capWard, (unit.shield || 0) + 4);
    }
    if (unit.uniqueTraits?.includes('tower_aegis')) {
      unit.shield = Math.max(unit.shield || 0, 3);
    }
  }

  function findUsableReaction(unit, trigger, state) {
    if (!unit?.reactions) return null;
    return unit.reactions.find(r => r.trigger === trigger && isReactionUsableNow(unit, r, state)) || null;
  }

  function addOrRefreshCondition(unit, condSpec) {
    if (!condSpec) return null;
    // v3 Dwarf Stoneform: ignore the first Prone each arena (tracked;
    // the dwarf's knockback immunity covers later ones).
    if (condSpec.id === 'prone' && hasMechanic(unit, 'dwarf_stoneform') && !unit.mechanicUsedOnce?.dwarf_stoneform_prone) {
      unit.mechanicUsedOnce = unit.mechanicUsedOnce || {};
      unit.mechanicUsedOnce.dwarf_stoneform_prone = true;
      return null;
    }
    // v3 Stalker tree quarry_cannot_hide_or_disengage: a marked quarry
    // cannot gain Stealth or Disengage.
    if ((condSpec.id === 'stealth' || condSpec.id === 'disengaged') && getCondition(unit, 'hunters_mark') && unit._quarryLocked) return null;
    // v3 Ascended Purifying Light: Illuminated units cannot benefit from
    // Stealth; gaining Illuminated strips Stealth.
    if (condSpec.id === 'stealth' && getCondition(unit, 'illuminated')) return null;
    if (condSpec.id === 'illuminated') unit.conditions = unit.conditions.filter(c => c.id !== 'stealth');
    if (condSpec.id === 'prone' && unit.knockbackImmune) return null;
    if (unit.condImmunities && unit.condImmunities.includes(condSpec.id)) return null;
    const duration = condSpec.duration || 1;
    const potency = condSpec.potency || 1;
    const existing = getCondition(unit, condSpec.id);
    if (existing) {
      existing.duration = Math.max(existing.duration, duration);
      if (condSpec.spellName) existing.spellName = condSpec.spellName;
    } else {
      unit.conditions.push({ id: condSpec.id, potency, duration, spellName: condSpec.spellName || null });
    }
    return CONDITION_META[condSpec.id] ? CONDITION_META[condSpec.id].name : condSpec.id;
  }

  // STRICT RULE: at most 1 Concentration Skill/Lore (🧠) active per character at a time!
  // v3 review: Ritualist tree rule 'maintain_2_hexes' (Hex Lord) lets the
  // caster hold TWO hex concentrations at once. Without it, starting a new
  // concentration ends the old one (max 1). With it, a second 'hexed'
  // concentration merges into the same record (targetUids capped at 2: a
  // third hex drops the oldest target's hex). Non-hex concentrations still
  // break the old one, and breaking concentration clears every held hex.
  function startConcentration(state, caster, spellName, data) {
    if (caster.concentration) {
      const prev = caster.concentration;
      const isHexPair = prev.condId === 'hexed' && data.condId === 'hexed';
      if (isHexPair && hasTreeRule(caster, 'maintain_2_hexes')) {
        const merged = [...(prev.targetUids || [])];
        for (const uid of (data.targetUids || [])) if (!merged.includes(uid)) merged.push(uid);
        while (merged.length > 2) {
          const droppedUid = merged.shift();
          const dropped = state?.units?.find(u => u.uid === droppedUid);
          if (dropped) dropped.conditions = (dropped.conditions || []).filter(c => c.id !== 'hexed');
          if (state) state.logs.push(`🔮 ${caster.name}'s oldest Hex fades to make room for the new one!`);
        }
        caster.concentration = { spellName, targetUids: merged, condId: 'hexed', zoneId: null };
        addOrRefreshCondition(caster, { id: 'concentrating', duration: 99, spellName });
        if (state) state.logs.push(`🔮 ${caster.name} maintains Hexes on ${merged.length} enemies at once (Hex Lord)!`);
        return;
      }
      const prevName = prev.spellName;
      breakConcentration(state, caster, false);
      if (state) {
        state.logs.push(`🧠 ${caster.name} ended "${prevName}" (max 1 Concentration at a time) to keep "${spellName}"!`);
      }
    }
    caster.concentration = {
      spellName,
      targetUids: data.targetUids || [],
      condId: data.condId || null,
      zoneId: data.zoneId || null
    };
    addOrRefreshCondition(caster, { id: 'concentrating', duration: 99, spellName });
  }

  function breakConcentration(state, caster, logBreak = false) {
    if (!caster.concentration) return;
    const conc = caster.concentration;
    if (conc.condId && conc.targetUids?.length) {
      for (const uid of conc.targetUids) {
        const t = state.units.find(u => u.uid === uid);
        if (t) t.conditions = t.conditions.filter(c => c.id !== conc.condId);
      }
    }
    if (conc.zoneId && state.concentrationZones) {
      state.concentrationZones = state.concentrationZones.filter(z => z.id !== conc.zoneId);
    }
    caster.conditions = caster.conditions.filter(c => c.id !== 'concentrating');
    if (logBreak && state) {
      state.logs.push(`🧠💔 ${caster.name} lost Concentration on "${conc.spellName}"!`);
    }
    caster.concentration = null;
  }

  function getBerserkerBloodBonus(unit) {
    if (!unit || unit.classId !== 'barbarian') return { dmg: 0, crit: 20 };
    const lv8 = (unit.level || 1) >= 8 ? 2 : 0;
    const ratio = unit.hp / Math.max(1, unit.maxHp);
    if (ratio <= 0.40) return { dmg: 5 + lv8, crit: 18 };
    if (ratio <= 0.75) return { dmg: 2 + lv8, crit: 20 };
    return { dmg: lv8, crit: 20 };
  }

  function hasAlchemicalCondition(state, target) {
    if (!target) return false;
    const debuffIds = ['hamstrung', 'prone', 'bleeding', 'poisoned', 'ensnared', 'paralyzed', 'frightened', 'sundered', 'hex_curse', 'blinded'];
    if (target.conditions?.some(c => debuffIds.includes(c.id))) return true;
    const tile = state?.board?.tiles?.get(Hex.hexKey(target.q, target.r));
    return !!(tile && (tile.surface === 'fire' || tile.surface === 'ice'));
  }

  // v3 Warlord Warband Tactician aura: allies within 3 hexes of a Warlord
  // gain +1 Attack and +1 Damage (tree rules expand the radius to 5 / 6).
  function warlordAuraRadius(holder) {
    if (hasTreeRule(holder, 'extra_attack_and_aura_5_hexes')) return 5;
    return 3;
  }
  // Warlord Warband Tactician aura, now read from the generic aura_stat_bonus
  // effect (attackBonus/damageBonus). Kept as wrappers for callers.
  function hasCaptainAuraBonus(state, unit) {
    if (!state || !unit) return false;
    return auraAttackBonus(state, unit) > 0;
  }

  function getCaptainAuraDamageBonus(state, unit) {
    if (!state || !unit) return 0;
    return auraDamageBonus(state, unit);
  }

  function rollUnitSavingThrow(state, target, stat, options = {}) {
    stat = SAVE_STAT_MAP[stat] || stat;
    const hasStatAdv = !!(target.saveAdvantages && target.saveAdvantages.includes(stat));
    const hasCondAdv = !!(options.condId && target.condAdvantages && target.condAdvantages.includes(options.condId));
    const hasWcAdv = !!(options.isConcentration && target.hasWarCaster);
    const hasAdv = (hasStatAdv || hasCondAdv || hasWcAdv);
    const hasDisadv = false;
    const d1 = rollD20(target.hasLucky);
    const d2 = (hasAdv || hasDisadv) ? rollD20(target.hasLucky) : d1;
    let die = hasAdv ? Math.max(d1, d2) : hasDisadv ? Math.min(d1, d2) : d1;

    // v3 review: 'hexed' (Wither Hex) penalises saves by 1; 'hex_curse' (the
    // jump-target curse) penalises by 2. Both are described as such.
    const hexPen = getCondition(target, 'hex_curse') ? -2 : getCondition(target, 'hexed') ? -1 : 0;
    const blessSave = getCondition(target, 'blessed') ? rollDice('1d4').sum : 0;
    // Generic aura_save_bonus (Oracle Weaver of Fate: +1 saves, allies within 4).
    const auraSave = auraSaveBonus(state, target);
    const masteryB = target.saveMastery?.[stat] || 0;
    const mod = (target.stats?.[stat] || 0) + (target.saveBonus || 0) + masteryB + auraSave + hexPen + blessSave;
    const total = die + mod;
    const rollStr = (hasAdv || hasDisadv) ? `2d20${hasAdv ? '↑' : '↓'}(${d1},${d2})→${die}` : `d20(${die})`;
    return { total, die, d1, d2, mod, hasAdv, rollStr };
  }

  function hasLoremasterBearBond(state, unit) {
    // Druid + war-bear bond: +1 AC / +1 attack while the bear stays within 3 hexes.
    if (!state || !unit || unit.team !== 'heroes') return false;
    if (unit.classId === 'druid') {
      return state.units.some(
        s => s.isSummon && s.ownerUid === unit.uid && !s.knockedOut && !s.dead && Hex.hexDistance(s, unit) <= 3
      );
    }
    if (unit.isSummon && (unit.summonType === 'primal_bear' || unit.summonType === 'briar_hound')) {
      const owner = state.units.find(o => o.uid === unit.ownerUid && o.classId === 'druid' && !o.knockedOut && !o.dead);
      return !!(owner && Hex.hexDistance(owner, unit) <= 3);
    }
    return false;
  }

  function getBaluarteGuardPenalty(state, attacker, target) {
    if (!state || !attacker || !target || attacker.team === target.team) return 0;
    let pen = 0;
    const guarded = state.units.some(
      u =>
        u.team === target.team &&
        (u.classId === 'warrior' || u.phalanxGuard) &&
        u.uid !== target.uid &&
        !u.knockedOut &&
        !u.dead &&
        Hex.hexDistance(u, attacker) <= 1
    );
    if (guarded) pen -= 2;
    if (target.uniqueTraits?.includes('lorien_cloak') && Hex.hexDistance(attacker, target) >= 2) {
      pen -= 2;
    }
    return pen;
  }

  // v3 review: attacker-aware — a Stalker with the Eagle-Eye passive
  // ('ignore_cover') ignores the defender's brush-cover AC. Callers that
  // resolve an attack should pass the attacker; display/AI callers may omit
  // it (cover then applies as before).
  function getEffectiveDefense(unit, state = null, attacker = null) {
    let ac = unit.baseDefense;
    if (getCondition(unit, 'shield_of_faith')) ac += 2;
    if (getCondition(unit, 'hasted')) ac += 2;
    if (getCondition(unit, 'sundered')) ac -= 2;
    if (getCondition(unit, 'ensnared')) ac -= 2;
    if (unit.uniqueTraits?.includes('bloodied_plate') && unit.hp <= Math.ceil(unit.maxHp * 0.6)) ac += 2;
    if (hasLoremasterBearBond(state, unit)) ac += 1;
    if (state) {
      // v3 auras/rules: Warrior Shield Wall & tree "allies_adjacent_gain_plus1_ac".
      for (const al of state.units) {
        if (al.team !== unit.team || al.uid === unit.uid || al.dead || al.knockedOut) continue;
        if (Hex.hexDistance(al, unit) <= 1 && (hasMechanic(al, 'warrior_shield_wall') || hasTreeRule(al, 'allies_adjacent_gain_plus1_ac'))) ac += 1;
      }
    }
    // Generic passive AC: ac_bonus (Warrior Master-at-Arms +1) and
    // conditional_ac_bonus (Fleshweaver Biomorphic carapace; tree rules:
    // both bonuses above 50%, doubled below 25%).
    for (const eff of passiveEffectsOfType(unit, 'ac_bonus')) ac += eff.value || 0;
    for (const eff of passiveEffectsOfType(unit, 'conditional_ac_bonus')) {
      const ratio = (unit.hp || 0) / Math.max(1, unit.maxHp || 1);
      const aboveHalfBoth = ratio >= 0.5 && hasTreeRule(unit, 'adaptation_both_bonuses_above_half_hp');
      if (ratio < 0.25 && hasTreeRule(unit, 'adaptation_bonuses_double_below_quarter_hp')) ac += (eff.acBonus || 0) * 2;
      else if (eff.condition === 'hp_at_or_above_half' && (ratio >= 0.5 || aboveHalfBoth)) ac += eff.acBonus || 0;
      else if (!eff.condition) ac += eff.acBonus || 0;
    }
    if (unit._beastkinAdaptation === 'hide') ac += 1;
    // v3 Ghoulkin Adaptive Feast (+1 AC per feast adaptation chosen).
    if ((unit._feastAC || 0) > 0) ac += unit._feastAC;
    if (state) {
      // Generic aura AC (Sparkbearer Vibrational Lattice +1 within 3) and
      // summon-aura AC (Engineer Master Artificer +1 within 4 of own turret).
      ac += sumAuraStatBonus(state, unit, 'acBonus');
      ac += summonAuraBonusFor(state, unit, 'acBonus');
      // Generic brush cover (Woodfolk stat_modifiers brushCoverAC 2).
      // v3 review: an attacker whose passives include 'ignore_cover'
      // (Stalker Eagle-Eye Sniper) ignores this bonus.
      const brushAC = statModValue(unit, 'brushCoverAC');
      const piercesCover = !!(attacker && passiveEffectsOfType(attacker, 'ignore_cover').length > 0);
      if (brushAC && !piercesCover) {
        const tile = state.board.tiles.get(Hex.hexKey(unit.q, unit.r));
        if (tile && (tile.terrain === 'bush' || tile.terrain === 'rubble')) ac += brushAC;
      }
      // Warlord doctrine Bulwark: allies adjacent to the Warlord gain +1 AC.
      if (state.units.some(u => u.team === unit.team && u.classId === 'warlord' && u._warDoctrine === 'bulwark' && u.uid !== unit.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= 1)) ac += 1;
    }
    return Math.max(8, ac);
  }

  function getEffectiveSpeed(unit) {
    if (getCondition(unit, 'paralyzed')) return 0;
    let spd = unit.baseSpeed;
    if (getCondition(unit, 'hasted')) spd += 2;
    if (getCondition(unit, 'raging')) spd += 1;
    if (getCondition(unit, 'hamstrung')) spd -= 1;
    if (getCondition(unit, 'slowed')) spd -= 1;
    if (getCondition(unit, 'ensnared')) spd = Math.max(1, Math.floor(spd * 0.5));
    return Math.max(1, spd);
  }

  function getAbilityRange(unit, ability) {
    if (ability.usesWeapon && !ability.range) return unit.weaponRange || 1;
    return ability.range ?? 1;
  }

  function getEffectiveCooldown(unit, ability) {
    let cd = ability?.cooldown || 0;
    if (cd <= 0) return 0;
    if (unit?.featsList?.includes('tactical_reflexes') && cd >= 3) cd -= 1;
    if (ability?.id === 'racial_elf_glimmer_step' && unit?.featsList?.includes('race_elf_starlight')) cd -= 1;
    if (ability?.id === 'racial_beastkin_pounce' && unit?.featsList?.includes('race_beastkin_ancestral')) cd -= 1;
    if (ability?.id === 'racial_forged_ore_memory' && unit?.featsList?.includes('race_forged_livingore')) cd -= 1;
    if (ability?.id === 'racial_woodfolk_vanish' && unit?.featsList?.includes('race_woodfolk_thornwarden')) cd -= 1;
    if (ability?.id === 'racial_aetherborn_leap' && unit?.featsList?.includes('race_aetherborn_skywarden')) cd -= 1;
    if (unit?.cooldownReduction) cd -= unit.cooldownReduction;
    return Math.max(1, cd);
  }

  function getMultipleAttackPenalty() {
    return 0;
  }

  function computeAdvantageState(state, attacker, target, isRangedAttack, forceAdv = false) {
    let adv = !!forceAdv;
    let disadv = false;
    let threatenedPenalty = false;

    if (getCondition(attacker, 'stealth')) adv = true;
    // v3 mechanic "ambush": first attack of the arena from stealth has advantage.
    if (hasMechanic(attacker, 'ambush') && (attacker.attacksMade || 0) === 0 && getCondition(attacker, 'stealth')) adv = true;
    if (getCondition(attacker, 'hawkeye') && isRangedAttack) adv = true;
    if (getCondition(target, 'illuminated')) adv = true;
    if (getCondition(target, 'blinded')) adv = true;
    if (getCondition(target, 'paralyzed')) adv = true;
    if (getCondition(target, 'reckless_exposed')) adv = true;
    if (getCondition(target, 'vow_enmity') && attacker.classId === 'paladin') adv = true;
    if (attacker.uniqueTraits?.includes('anduril_flame') && (target.isElite || target.isMiniBoss || target.isBoss)) adv = true;
    // v3: Natural Beasts Pack Hunt — advantage when an ally is adjacent to
    // the target. (The old v2 Warg passive did exactly this and was deleted
    // per Renato's decision 2026-12-05; Pack Hunt is the single source now.
    // Checked by mechanic id, not by the generic on_attack hook, so no
    // other mechanic can gain this by accident.)
    if (state && hasMechanic(attacker, 'natural_beasts_pack_hunt')) {
      const hasPackAlly = state.units.some(
        u => u.team === attacker.team && u.uid !== attacker.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, target) <= 1
      );
      if (hasPackAlly) adv = true;
    }
    if (attacker._wingedReady) adv = true;

    const targetInDark = state && doesZoneBlindHex(state, target.q, target.r) && (target.sightRange || 10) < 12;
    const attackerInDark = state && doesZoneBlindHex(state, attacker.q, attacker.r) && (attacker.sightRange || 10) < 12;
    if (targetInDark && !attackerInDark) adv = true;
    if (attackerInDark) disadv = true;

    if (getCondition(target, 'prone')) {
      if (!isRangedAttack && Hex.hexDistance(attacker, target) <= 2) adv = true;
      else if (isRangedAttack) disadv = true;
    }

    // STRICT RULE: Ranged Weapons / Ranged Lore suffer DISADVANTAGE if Threatened in melee!
    if (isRangedAttack && !attacker.hasCrossbowExpert && isThreatenedInMelee(state, attacker)) {
      disadv = true;
      threatenedPenalty = true;
    }

    if (getCondition(attacker, 'blinded')) disadv = true;
    if (getCondition(attacker, 'frightened')) disadv = true;
    if (getCondition(attacker, 'poisoned')) disadv = true;

    const mode = adv && !disadv ? 'advantage' : disadv && !adv ? 'disadvantage' : 'normal';
    return { mode, threatenedPenalty };
  }

  function canTriggerSneakAttack(state, attacker, target, advMode) {
    if (!attacker.hasSneakAttack || attacker.usedSneakThisTurn || advMode === 'disadvantage') return false;
    if (advMode === 'advantage') return true;
    if (!state) return false;
    return state.units.some(
      u => u.team === attacker.team && u.uid !== attacker.uid && !u.knockedOut && !u.dead && Hex.hexDistance(u, target) <= 1
    );
  }

  function getCasterSaveDC(caster, ability) {
    if (ability.useBestStatForDC) {
      const best = Math.max(caster.stats?.for || 0, caster.stats?.des || 0, caster.stats?.esp || 0);
      return 8 + (caster.prof || 2) + best;
    }
    return caster.spellSaveDC;
  }

  function getAbilityRollSummarySpec(caster, ability, optionalTarget, state) {
    if (
      ability.isHelpAction ||
      ability.isJump ||
      ability.applyBuff ||
      ability.applyAllyAreaBuff ||
      ability.effect?.type === 'summon' ||
      ability.effect?.type === 'teleport' ||
      ability.effect?.type === 'teleport_recover_arrow' ||
      ability.effect?.type === 'phalanx_fortify' ||
      ability.effect?.type === 'unbreakable_bastion' ||
      ability.effect?.type === 'hawkeye_focus' ||
      ability.effect?.type === 'rogue_shadowstep' ||
      ability.effect?.type === 'blood_shield_frenzy' ||
      ability.effect?.type === 'command_ally_strike' ||
      ability.effect?.type === 'commander_strike' ||
      ability.effect?.type === 'dash' ||
      ability.effect?.type === 'disengage' ||
      ability.effect?.type === 'cunning_dash_disengage' ||
      ability.effect?.type === 'indomitable_ward' ||
      ability.effect?.type === 'hide_stealth' ||
      ability.effect?.type === 'action_surge' ||
      ability.effect?.type === 'quicken_spell' ||
      ability.effect?.type === 'rage' ||
      ability.effect?.type === 'armor_agathys' ||
      ability.effect?.type === 'agathys_pact' ||
      ability.effect?.type === 'mass_heal_and_haste' ||
      ability.effect?.type === 'party_mass_heal' ||
      ability.effect?.type === 'single_heal_and_haste' ||
      ability.effect?.type === 'heal_and_action_surge' ||
      ability.effect?.type === 'werebeast_form' ||
      ability.effect?.type === 'woodfolk_camouflage' ||
      ability.effect?.type === 'forged_overcharge' ||
      ability.effect?.type === 'second_wind' ||
      ability.effect?.type === 'teleport_and_hide' ||
      ability.effect?.type === 'leap_strike' ||
      (ability.createZone && !ability.damageDice)
    ) {
      return { isOffensive: false, isHeal: false, dice: null, mod: 0, formula: 'Tático', atkMod: null };
    }
    if (ability.effect?.type === 'tiger_leap' || ability.effect?.type === 'leap_strike') {
      const leapDice = ability.effect?.bonusDice || '1d8';
      return { isOffensive: true, isHeal: false, dice: leapDice, mod: caster.stats?.for || 0, formula: `${leapDice}+${caster.stats?.for || 0}`, atkMod: caster.attackBonus };
    }
    if (ability.effect?.type === 'heal' || ability.effect?.type === 'mass_heal' || ability.effect?.type === 'heal_and_ward' || ability.effect?.type === 'mass_heal_and_haste' || ability.effect?.type === 'party_mass_heal' || ability.effect?.type === 'single_heal_and_haste' || ability.effect?.type === 'heal_and_action_surge') {
      const eff = ability.effect;
      const mod = (eff.addLevel ? caster.level : 0) + (eff.addSpellMod ? (caster.stats?.esp || 0) : 0) + (caster.hasHealerWard ? 5 : 0);
      return { isOffensive: false, isHeal: true, dice: eff.healDice, mod, formula: formatDiceFormula(eff.healDice, mod), atkMod: null };
    }

    const overloadDice = getCondition(caster, 'arcane_overload') ? '1d8' : null;
    const alchDice = caster.classId === 'alchemist' && optionalTarget && hasAlchemicalCondition(state, optionalTarget)
      ? ((caster.level || 1) >= 8 ? '2d6' : '1d6')
      : null;
    const loreLv5Dice = null;
    const ritualistLv5Dice = null;
    const elemAdeptDice = caster.hasElementalAdept ? '1d6' : null;
    const warlordFuryDice = caster.featsList?.includes('warlord_fury') ? '1d8' : null;
    const oppHunterDice = caster.featsList?.includes('opportunist_hunter') && optionalTarget &&
      optionalTarget.conditions?.some(c => ['prone', 'bleeding', 'poisoned', 'ensnared', 'sundered', 'paralyzed'].includes(c.id))
      ? '1d6'
      : null;
    const auraAtk = auraAttackBonus(state, caster) + summonAuraBonusFor(state, caster, 'attackBonus') + (hasLoremasterBearBond(state, caster) ? 1 : 0);
    const passiveFlat = optionalTarget ? computePassiveFlat(state, caster, ability, optionalTarget) : computePassiveFlat(state, caster, ability, null);
    const passiveDice = optionalTarget ? computePassiveBonus(state, caster, ability, optionalTarget).dice : null;
    const slowedAtk = getCondition(caster, 'slowed') ? -1 : 0;
    const atkBonus = ability.attackBonus || 0;
    const guardPen = optionalTarget ? getBaluarteGuardPenalty(state, caster, optionalTarget) : 0;

    if (ability.autoHitZone) {
      const extraZ = [elemAdeptDice, loreLv5Dice, warlordFuryDice, passiveDice].filter(Boolean).join('+');
      return { isOffensive: true, isAutoHit: true, dice: ability.damageDice, passiveDice, mod: passiveFlat, formula: `${ability.damageDice}${extraZ ? `+${extraZ}` : ''} (Zona 🧠)`, atkMod: 99 };
    }
    if (ability.applyCondition && !ability.damageDice && !ability.usesWeapon) {
      const dc = getCasterSaveDC(caster, ability);
      return {
        isOffensive: !!ability.defenseSave,
        isSaveBased: !!ability.defenseSave,
        defenseSave: ability.defenseSave,
        dice: null,
        mod: 0,
        formula: CONDITION_META[ability.applyCondition.id]?.name || 'Effect',
        atkMod: dc,
        casterDC: dc
      };
    }
    if (ability.isShove) {
      const athMod = caster.prof + Math.max(caster.stats?.for || 0, caster.stats?.des || 0) + (caster.hasTavernBrawler ? Math.max(0, caster.stats?.for || 0) : 0);
      const pushDist = caster.hasTavernBrawler ? 3 : 1;
      return { isOffensive: true, isShove: true, dice: null, mod: 0, formula: `Shove ${pushDist} hex`, atkMod: athMod };
    }
    if (ability.autoHit) {
      const extras = [elemAdeptDice, loreLv5Dice, warlordFuryDice, overloadDice, alchDice, passiveDice].filter(Boolean).join('+');
      return { isOffensive: true, isAutoHit: true, dice: ability.damageDice, overloadDice, alchDice, passiveDice, mod: (ability.damageFlat || 0) + passiveFlat, formula: `${formatDiceFormula(ability.damageDice, (ability.damageFlat || 0) + passiveFlat, extras)} (100%)`, atkMod: 99 };
    }
    if (ability.defenseSave) {
      const dc = getCasterSaveDC(caster, ability);
      let scaledDice = ability.damageDice;
      const casterMilestoneDice = scaledDice ? (loreLv5Dice || ritualistLv5Dice) : null;
      // v3 Engineer Modular Loadout (Shrapnel Mix): +1d4 grenade damage.
      const shrapnelDice = (caster._loadoutShrapnel && ability.id === 'eng_shrapnel_grenade') ? '1d4' : null;
      const extraElem = [scaledDice ? elemAdeptDice : null, scaledDice ? warlordFuryDice : null, casterMilestoneDice, alchDice, passiveDice, shrapnelDice].filter(Boolean).join('+');
      return {
        isOffensive: true,
        isSaveBased: true,
        defenseSave: ability.defenseSave,
        halfOnSave: !!ability.halfOnSave,
        dice: scaledDice,
        alchDice,
        casterMilestoneDice,
        passiveDice,
        shrapnelDice,
        mod: passiveFlat,
        formula: scaledDice ? `${scaledDice}${extraElem ? `+${extraElem}` : ''}` : 'Controle',
        atkMod: dc,
        casterDC: dc
      };
    }
    if (ability.isEldritchBlast || ability.isSpellAttack) {
      const beams = ability.isEldritchBlast && caster.level >= 5 ? 2 : 1;
      const scaledDice = ability.damageDice;
      const vanguardSpellFlat = caster.featsList?.includes('relentless_vanguard') ? 3 : 0;
      const mod = (ability.addSpellModToDamage ? (caster.stats?.esp || 0) : 0) + vanguardSpellFlat + passiveFlat - weakenedPenalty(caster);
      const hexExtra = optionalTarget && getCondition(optionalTarget, 'hex_curse') ? '1d6' : null;
      const casterMilestoneDice = loreLv5Dice || ritualistLv5Dice;
      const extraStr = [hexExtra, casterMilestoneDice, elemAdeptDice, warlordFuryDice, oppHunterDice, overloadDice, alchDice, passiveDice].filter(Boolean).join('+');
      const baseF = formatDiceFormula(scaledDice, mod, extraStr);
      const blessAvg = getCondition(caster, 'blessed') ? 2 : 0;
      return {
        isOffensive: true,
        isRanged: true,
        beams,
        dice: scaledDice,
        hexDice: hexExtra,
        alchDice,
        casterMilestoneDice,
        warlordFuryDice,
        oppHunterDice,
        overloadDice,
        passiveDice,
        mod,
        formula: beams > 1 ? `${beams}×(${baseF})` : baseF,
        atkMod: caster.spellAttackBonus + blessAvg + auraAtk + guardPen + atkBonus + slowedAtk + banditSalvageAtk(state, caster)
      };
    }
    if (ability.isOffhandStrike) {
      const mark = optionalTarget && getCondition(optionalTarget, 'hunters_mark') ? '1d6' : null;
      const hexCurse = optionalTarget && getCondition(optionalTarget, 'hex_curse') ? '1d6' : null;
      const advInfo = optionalTarget ? computeAdvantageState(state, caster, optionalTarget, false) : { mode: 'normal' };
      const sneak = optionalTarget && canTriggerSneakAttack(state, caster, optionalTarget, advInfo.mode)
        ? `${caster.sneakDiceCount}d6`
        : null;
      const offhandFullPower = passiveEffectsOfType(caster, 'offhand_full_power').length > 0;
      const offhandMod = (caster.stats?.des || 0) + (offhandFullPower ? (caster.stats?.for || 0) : 0) + passiveFlat;
      const extraOff = [ability.treeBonusDice, warlordFuryDice, oppHunterDice, overloadDice, sneak, mark, hexCurse, passiveDice, (caster.treeFlags?.includes('offhand_attacks_plus_1d4') ? '1d4' : null)].filter(Boolean).join('+');
      return {
        isOffensive: true,
        isRanged: false,
        dice: ability.damageDice,
        sneakDice: sneak,
        markDice: mark,
        hexDice: hexCurse,
        warlordFuryDice,
        oppHunterDice,
        overloadDice,
        passiveDice,
        mod: offhandMod,
        formula: formatDiceFormula(ability.damageDice, offhandMod, extraOff),
        atkMod: caster.attackBonus + (getCondition(caster, 'blessed') ? 2 : 0) + auraAtk + guardPen + atkBonus + slowedAtk + banditSalvageAtk(state, caster)
      };
    }

    const isRanged = !!caster.weapon?.ranged;
    const advInfo = optionalTarget ? computeAdvantageState(state, caster, optionalTarget, isRanged, !!ability.forceAdvantage) : { mode: 'normal' };
    const sneak = optionalTarget && canTriggerSneakAttack(state, caster, optionalTarget, advInfo.mode) ? `${caster.sneakDiceCount}d6` : null;
    const mark = optionalTarget && getCondition(optionalTarget, 'hunters_mark') ? '1d6' : null;
    const hexCurse = optionalTarget && getCondition(optionalTarget, 'hex_curse') ? '1d6' : null;
    const hawkeyeDice = isRanged && getCondition(caster, 'hawkeye') ? '1d8' : null;
    const beastAlphaFlat = caster.featsList?.includes('race_beastkin_alpha') && optionalTarget && optionalTarget.hp < optionalTarget.maxHp ? 2 : 0;
    const bloodAxeFlat = caster.uniqueTraits?.includes('bloodthirst_axe') && optionalTarget && optionalTarget.hp < optionalTarget.maxHp ? 2 : 0;
    const venomFlat = caster.uniqueTraits?.includes('venom_fang') && optionalTarget &&
      (getCondition(optionalTarget, 'bleeding') || getCondition(optionalTarget, 'poisoned') || getCondition(optionalTarget, 'hex_curse')) ? 2 : 0;
    const crusherAtk = caster.uniqueTraits?.includes('armor_crusher') && optionalTarget &&
      (optionalTarget.baseDefense >= 16 || optionalTarget.isElite) ? 1 : 0;
    const rageFlat = !isRanged && getCondition(caster, 'raging') ? 2 : 0;
    const bloodFlat = !isRanged ? getBerserkerBloodBonus(caster).dmg : 0;
    const scoutFar = caster.classId === 'scout' ? ((caster.level || 1) >= 8 ? 3 : 2) : 0;
    const longRangeFlat = isRanged && optionalTarget && Hex.hexDistance(caster, optionalTarget) >= 4
      ? (scoutFar + (caster.sniperBonus || 0))
      : 0;
    // Plain damage abilities (damageDice, no usesWeapon): roll their own dice
    // with the spell mod, NOT the caster's weapon dice (v3 audit fix).
    const isPlainDamageAbility = !ability.usesWeapon && !!ability.damageDice;
    const genericDice = isPlainDamageAbility ? ability.damageDice : (caster.weaponDice || '1d8');
    const totalMod = isPlainDamageAbility
      ? ((ability.addSpellModToDamage ? (caster.stats?.esp || 0) : 0) + (ability.damageFlat || 0) + passiveFlat - weakenedPenalty(caster))
      : ((caster.weaponFlat || 0) + rageFlat + bloodFlat + longRangeFlat + bloodAxeFlat + beastAlphaFlat + venomFlat + passiveFlat - weakenedPenalty(caster));
    const extraParts = [ability.bonusDamageDice, ability.treeBonusDice, (ability.isOffhandStrike && caster.treeFlags?.includes('offhand_attacks_plus_1d4') ? '1d4' : null), warlordFuryDice, oppHunterDice, hawkeyeDice, caster.bonusElementalDice, overloadDice, sneak, mark, hexCurse, passiveDice].filter(Boolean);

    return {
      isOffensive: true,
      isRanged,
      dice: genericDice,
      passiveDice,
      sneakDice: sneak,
      markDice: mark,
      hexDice: hexCurse,
      warlordFuryDice,
      oppHunterDice,
      hawkeyeDice,
      overloadDice,
      bonusDice: ability.bonusDamageDice || null,
      elemDice: caster.bonusElementalDice || null,
      halfDamage: !!ability.halfDamage,
      mod: totalMod,
      formula: formatDiceFormula(genericDice, totalMod, extraParts.join('+')),
      atkMod: caster.attackBonus + crusherAtk + (getCondition(caster, 'blessed') ? 2 : 0) + auraAtk + guardPen + atkBonus + slowedAtk + banditSalvageAtk(state, caster)
    };
  }

  function calculateHitOddsVsTarget(caster, ability, target, state) {
    const spec = getAbilityRollSummarySpec(caster, ability, target, state);
    if (!spec.isOffensive) return null;

    if (spec.isAutoHit) {
      return { unit: target, hitChance: 100, critChance: 0, halfChance: 0, targetDC: 0, defenseLabel: '100% AUTOMÁTICO', formula: spec.formula };
    }

    if (spec.isShove) {
      const atkMod = spec.atkMod;
      const defDC = 10 + Math.max(target.stats?.for || 0, target.stats?.des || 0);
      const hasAdv = !!(caster.hasTavernBrawler || getCondition(caster, 'raging'));
      let wins = 0;
      for (let d1 = 1; d1 <= 20; d1++) {
        if (hasAdv) {
          for (let d2 = 1; d2 <= 20; d2++) {
            if (Math.max(d1, d2) + atkMod >= defDC) wins += 1 / 400;
          }
        } else if (d1 + atkMod >= defDC) {
          wins += 1 / 20;
        }
      }
      return {
        unit: target,
        hitChance: Math.round(wins * 100),
        critChance: 0,
        halfChance: 0,
        targetDC: defDC,
        defenseLabel: hasAdv ? '🎲🎲 ADVANTAGE (Athletics)' : `Athletics vs DC ${defDC}`,
        formula: spec.formula
      };
    }

    if (spec.isSaveBased) {
      // v3 review: 'hexed' (Wither Hex) penalises saves by 1; 'hex_curse' by 2.
      const hexPen = getCondition(target, 'hex_curse') ? -2 : getCondition(target, 'hexed') ? -1 : 0;
      const blessSave = getCondition(target, 'blessed') ? 2 : 0;
      const auraSave = hasCaptainAuraBonus(state, target) ? 1 : 0;
      const masteryB = target.saveMastery?.[spec.defenseSave] || 0;
      const tMod = (target.stats?.[spec.defenseSave] || 0) + (target.saveBonus || 0) + masteryB + auraSave + hexPen + blessSave;
      const hasAdvSave = !!(target.saveAdvantages?.includes(spec.defenseSave));
      const dc = spec.casterDC;
      let failProb = 0;
      if (hasAdvSave) {
        for (let d1 = 1; d1 <= 20; d1++) {
          for (let d2 = 1; d2 <= 20; d2++) {
            if (Math.max(d1, d2) + tMod < dc) failProb += 1 / 400;
          }
        }
      } else {
        for (let d = 1; d <= 20; d++) {
          if (d + tMod < dc) failProb += 1 / 20;
        }
      }
      const hitPct = Math.round(failProb * 100);
      return {
        unit: target,
        hitChance: hitPct,
        critChance: 0,
        halfChance: spec.halfOnSave && !(spec.defenseSave === 'des' && target.evasionDex) ? 100 - hitPct : 0,
        targetDC: dc,
        defenseLabel: `${hasAdvSave ? '🛡️ Advantage ' : ''}${spec.defenseSave.toUpperCase()} Save vs DC ${dc}`,
        formula: spec.formula
      };
    }

    const ac = getEffectiveDefense(target, state, caster);
    const hexForceAdv = !!(ability.lifeLeechHalf && getCondition(target, 'hex_curse'));
    const advInfo = computeAdvantageState(state, caster, target, !!spec.isRanged, !!(ability.forceAdvantage || hexForceAdv));
    const advState = advInfo.mode;
    const autoCritMelee = !!getCondition(target, 'paralyzed') && Hex.hexDistance(caster, target) <= 1;
    const scoutCrit = caster.classId === 'scout' && (caster.level || 1) >= 8 && spec.isRanged && Hex.hexDistance(caster, target) >= 4 ? 19 : 20;
    const ritualistCrit = caster.classId === 'ritualist' && (caster.level || 1) >= 8 && getCondition(target, 'hex_curse') ? 18 : 20;
    const critMin = Math.min(caster.critThreshold || 20, getBerserkerBloodBonus(caster).crit, scoutCrit, ritualistCrit);

    let hitProb = 0;
    let critProb = 0;
    const checkDie = d => {
      const isCrit = !target.critImmunity && (d >= critMin || (autoCritMelee && (d === 20 || (d !== 1 && d + spec.atkMod >= ac))));
      const isHit = d === 20 || (d !== 1 && (d >= critMin || d + spec.atkMod >= ac));
      return { isHit, isCrit };
    };

    if (advState === 'normal') {
      for (let d = 1; d <= 20; d++) {
        const r = checkDie(d);
        if (r.isHit) hitProb += 1 / 20;
        if (r.isCrit) critProb += 1 / 20;
      }
    } else {
      for (let d1 = 1; d1 <= 20; d1++) {
        for (let d2 = 1; d2 <= 20; d2++) {
          const d = advState === 'advantage' ? Math.max(d1, d2) : Math.min(d1, d2);
          const r = checkDie(d);
          if (r.isHit) hitProb += 1 / 400;
          if (r.isCrit) critProb += 1 / 400;
        }
      }
    }

    const advLabel =
      autoCritMelee
        ? `💥 AUTO-CRIT 100% (Paralyzed) • AC ${ac}`
        : advInfo.threatenedPenalty && advState === 'disadvantage'
        ? `⚠️ THREATENED IN MELEE (2d20↓!) • AC ${ac}`
        : advState === 'advantage'
        ? `🎲🎲 ADVANTAGE! • AC ${ac}`
        : advState === 'disadvantage'
        ? `⚠️ DISADVANTAGE (2d20↓) • AC ${ac}`
        : `AC ${ac} • ${target.hp}/${target.maxHp} HP`;

    return {
      unit: target,
      hitChance: Math.round(hitProb * 100),
      critChance: Math.round(critProb * 100),
      halfChance: 0,
      atkMod: spec.atkMod,
      targetDC: ac,
      isOffGuard: advState === 'advantage',
      defenseLabel: advLabel,
      formula: spec.formula
    };
  }

  function getAreaHitOdds(state, caster, ability, targetHex) {
    if (!caster || !ability || !targetHex) return [];
    const prev = getAbilityAreaPreview(state, caster, ability, targetHex);
    if (!prev.valid) return [];
    const results = [];
    for (const h of prev.hexes) {
      const u = getUnitAt(state, h.q, h.r);
      if (!u || u.team === caster.team) continue;
      if (!isUnitVisibleToHeroes(state, u)) continue;
      const odds = calculateHitOddsVsTarget(caster, ability, u, state);
      if (odds) results.push(odds);
    }
    return results;
  }

  function applyDamageToUnit(state, target, rawAmount, options = {}) {
    if (target.dead) return { dealt: 0 };
    // NaN guard (bug fix 2026-12-05): a non-finite damage amount must never
    // poison hp — treat it as the minimum hit (1). A unit whose hp was
    // already poisoned (NaN) by the pre-fix bug is treated as already at 0
    // so the knockout/death check below can fire.
    let amount = Number.isFinite(rawAmount) ? Math.max(1, Math.round(rawAmount)) : 1;
    if (!Number.isFinite(target.hp)) target.hp = 0;
    const ignoreRes = !!options.attacker?.hasElementalAdept || (options.damageType === 'poison' && options.attacker && hasTreeRule(options.attacker, 'poison_ignores_resistance'));
    const vfxEvents = options.vfxEvents || null;

    if (options.damageType && !ignoreRes) {
      const hasRes = (target.resistTypes && target.resistTypes.includes(options.damageType)) || (options.damageType === 'fire' && target.resistFire);
      if (hasRes) {
        amount = Math.max(1, Math.floor(amount * 0.5));
      }
      // v3 condition "adapted": resistance was swapped to the last damage type.
      const adaptedCond = getCondition(target, 'adapted');
      if (adaptedCond && adaptedCond.resistType === options.damageType) {
        amount = Math.max(1, Math.floor(amount * 0.5));
      }
    }
    // v3 Orckin Adaptive Hide: resist the next damage type this round
    // (the first damage type that hits becomes the resisted type).
    if (target._adaptiveHideArmed && target._adaptiveHideRound === (state?.round || 1) && options.damageType) {
      if (!target._adaptiveHideResistedType) target._adaptiveHideResistedType = options.damageType;
      if (target._adaptiveHideResistedType === options.damageType) {
        amount = Math.max(1, Math.floor(amount * 0.5));
      }
    }
    const isMagicalDmg = ['fire', 'radiant', 'lightning', 'cold', 'shadow', 'arcane', 'psychic', 'poison', 'bleeding', 'acid'].includes(options.damageType);
    if (!isMagicalDmg && getCondition(target, 'raging')) {
      amount = Math.max(1, Math.floor(amount * 0.5));
    }
    if (target.damageReduction > 0) {
      amount = Math.max(0, amount - target.damageReduction);
    }
    // v3 generic damage_reduction passive (Warrior Veteran Conditioning:
    // DR 1 vs physical melee/ranged damage).
    for (const eff of passiveEffectsOfType(target, 'damage_reduction')) {
      const kinds = eff.damageKinds || [];
      const isPhysical = !options.damageType || ['piercing', 'bludgeoning', 'slashing'].includes(options.damageType);
      const adj = options.attacker ? Hex.hexDistance(target, options.attacker) <= 1 : false;
      const kindOk = !isPhysical ? false : (!kinds.length || (kinds.includes('melee') && adj) || (kinds.includes('ranged') && !adj));
      if (kindOk) amount = Math.max(0, amount - (eff.value || 0));
    }
    // v3 tree rule: allies within 2 hexes of a rule holder gain that holder's DR.
    if (state && amount > 0) {
      const drAlly = state.units.find(u => u.team === target.team && u.uid !== target.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, target) <= 2 && hasTreeRule(u, 'allies_within_2_gain_your_dr'));
      if (drAlly) amount = Math.max(0, amount - (drAlly.damageReduction || 0));
    }
    // v3 tree rule: first hit each round reduced by 1.
    if (amount > 1 && options.attacker) {
      if (hasTreeRule(target, 'first_hit_each_round_reduced_by_1') && target._firstHitReducedRound !== state?.round) {
        target._firstHitReducedRound = state?.round;
        amount = Math.max(1, amount - 1);
      }
    }

    // Defensive Reactions on Taking Damage (Dodge ↺ -50% / Parry ↺ -1d8-CON)!
    if (amount > 1 && !options.isReactionDmg && options.attacker) {
      const defReact = findReactionToFire(target, 'on_damaged', state, { expectedDamage: amount, attacker: options.attacker });
      if (defReact && (defReact.halveDamage || defReact.reduceDamageFormula)) {
        spendReactionCost(target, defReact);
        if (defReact.halveDamage) {
          amount = Math.max(1, Math.floor(amount * 0.5));
          if (state) state.logs.push(`🟣 ${defReact.name}! ${target.name} used its Reaction (↺) and halved the damage (${amount})!`);
          if (vfxEvents) vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: '↺ DODGE -50%!', color: '#c084fc' });
        } else if (defReact.reduceDamageFormula === '1d8_con') {
          const red = rollDice('1d8').sum + Math.max(0, target.stats?.con || 0);
          amount = Math.max(0, amount - red);
          if (state) state.logs.push(`🟣 ${defReact.name}! ${target.name} parried -${red} damage with its Reaction (↺)!`);
          if (vfxEvents) vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `↺ APAROU -${red}!`, color: '#c084fc' });
        }
      }
    }

    if (amount <= 0) return { dealt: 0 };

    const hadAgathys = target.shield > 0 && !!getCondition(target, 'agathys');
    let remaining = amount;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
      if (target.shield <= 0) {
        target.conditions = target.conditions.filter(c => c.id !== 'agathys');
      }
    }

    // Orckin Racial Passive (1×/Arena automatically survives with 6 + Level HP!) + Relentless Vigor Reaction ↺
    if (target.hp - remaining <= 0 && !target.knockedOut) {
      // v3 mechanic "revive_once": survive a lethal hit at 1 HP, once per arena.
      if (dispatchMechanic(state, 'revive_once', { unit: target, vfxEvents })) {
        return { dealt: amount };
      }
      // v3 real data: "on_drop_to_zero" mechanics (human Second Wind, undead
      // Deathless Hunger) + tree refuse-death rules.
      // The killing damage type is passed so Deathless Hunger can check its
      // radiant/fire exception (preventedByDamageTypes).
      if (dispatchMechanic(state, 'on_drop_to_zero', { unit: target, damageType: options.damageType, vfxEvents })) {
        return { dealt: amount };
      }
      if ((hasTreeRule(target, 'once_per_arena_refuse_death_at_1_hp') || hasTreeRule(target, 'once_per_arena_refuse_death_half_hp')) && !target._treeRefuseDeathUsed) {
        target._treeRefuseDeathUsed = true;
        target.hp = hasTreeRule(target, 'once_per_arena_refuse_death_half_hp') ? Math.max(1, Math.ceil((target.maxHp || 10) / 2)) : 1;
        if (state) state.logs.push(`✨ ${target.name} refuses death and stands at ${target.hp} HP!`);
        return { dealt: amount };
      }
      // v3 Ritualist tree once_per_arena_drain_revive (Abyssal Pact): on
      // dropping to 0 HP, drain 2d8 HP from the nearest enemy and revive
      // with that much HP.
      if (target.classId === 'ritualist' && hasTreeRule(target, 'once_per_arena_drain_revive') && !target._drainReviveUsed && state) {
        const victim = state.units.filter(e => e.team !== target.team && !e.dead && !e.knockedOut).sort((a, b) => Hex.hexDistance(target, a) - Hex.hexDistance(target, b))[0];
        if (victim) {
          target._drainReviveUsed = true;
          const drained = rollDice('2d8').sum;
          applyDamageToUnit(state, victim, drained, { attacker: target, damageType: 'shadow', isReactionDmg: true, vfxEvents });
          target.hp = Math.min(target.maxHp, drained);
          if (state) state.logs.push(`🩸 Abyssal Pact! ${target.name} drained ${drained} HP from ${victim.name} and rose again!`);
          if (vfxEvents) vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: 'ABYSSAL PACT!', color: '#c084fc' });
          return { dealt: amount };
        }
      }
      if (target.undyingOnce && !target.undyingUsed) {
        target.undyingUsed = true;
        const orcBrutal = target.featsList?.includes('race_orckin_brutality');
        target.hp = Math.min(target.maxHp, (orcBrutal ? 12 : 6) + (target.level || 1));
        if (orcBrutal) target.freeExtraAttacks = Math.max(target.freeExtraAttacks || 0, 1);
        if (state) state.logs.push(`🔥🪨 Relentless Blood! ${target.name} refused to fall and stays standing with ${target.hp} HP${orcBrutal ? ' (+1 Free Attack!)' : ''}!`);
        if (vfxEvents) vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: 'RELENTLESS BLOOD!', color: '#fde047' });
        return { dealt: amount };
      }
      const lethalReact = findReactionToFire(target, 'on_lethal', state, { expectedDamage: amount, attacker: options.attacker });
      if (lethalReact) {
        spendReactionCost(target, lethalReact);
        target.hp = Math.min(target.maxHp, 6);
        if (state) state.logs.push(`🟣🪨 ${lethalReact.name}! ${target.name} used their Reaction (↺) to refuse death and stays at ${target.hp} HP!`);
        if (vfxEvents) vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: '↺ RELENTLESS VIGOR!', color: '#fde047' });
        return { dealt: amount };
      }
    }

    if (options.attacker && options.attacker.team !== target.team && target.classId === 'warrior') {
      target.retaliationReady = true;
    }

    target.hp = Math.max(0, target.hp - remaining);
    if (!Number.isFinite(target.hp)) target.hp = 0; // NaN guard: hp must stay finite

    // --- v3 hooks on taking damage (only when damage actually landed) ---
    if (remaining > 0 && !target.knockedOut) {
      // Mechanic "adapt_resist": swap resistance to the damage type just taken.
      if (options.damageType) dispatchMechanic(state, 'adapt_resist', { unit: target, damageType: options.damageType, vfxEvents });
      // Mechanic "rage_on_damage": +1 damage per hit taken, stacks to +3.
      dispatchMechanic(state, 'rage_on_damage', { unit: target, vfxEvents });
      // v3 tree upgrade reflectMeleeDice (Spiked Carapace): melee
      // attackers take the dice back.
      if (target._carapaceReflect && (state?.round || 1) <= (target._carapaceReflectUntilRound || 0) && options.attacker && !options.isReactionDmg && Hex.hexDistance(target, options.attacker) <= 1) {
        const cRes = applyDamageToUnit(state, options.attacker, rollDice(target._carapaceReflect).sum, { damageType: 'piercing', isReactionDmg: true, vfxEvents });
        if (state) state.logs.push(`🦔 Spiked Carapace! ${options.attacker.name} took -${cRes.dealt} HP striking ${target.name}!`);
      }
      // v3 real mechanics on taking damage (orckin adaptation, fleshweaver).
      dispatchMechanic(state, 'on_damaged', { unit: target, damageType: options.damageType, vfxEvents });
    }

    // Retaliação de Manto de Cinzas & Espinhos
    if (hadAgathys && options.attacker && !options.isReactionDmg && Hex.hexDistance(target, options.attacker) <= 1) {
      const thornDmg = rollDice('2d6').sum;
      const cRes = applyDamageToUnit(state, options.attacker, thornDmg, { damageType: 'shadow', isReactionDmg: true, vfxEvents });
      if (state) state.logs.push(`🌑 Ashen Mantle & Thorns! ${options.attacker.name} took -${cRes.dealt} HP striking ${target.name}!`);
      if (vfxEvents) vfxEvents.push({ type: 'hit', q: options.attacker.q, r: options.attacker.r, text: `-${cRes.dealt} ESPINHOS!`, color: '#c084fc' });
    }

    // Concentration check (Constitution vs DC max(10, damage/2), with Race/Class/Talent Advantage)!
    if (target.hp > 0 && target.concentration) {
      const concDC = Math.max(10, Math.floor(amount / 2));
      const svConc = rollUnitSavingThrow(state, target, 'con', { isConcentration: true });
      if (svConc.total < concDC) {
        breakConcentration(state, target, true);
        if (vfxEvents) vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: '💔 CONCENTRATION!', color: '#f87171' });
      } else if (state) {
        state.logs.push(`🧠 ${target.name} held Concentration (${svConc.rollStr}+${svConc.mod} = ${svConc.total} ≥ DC ${concDC})!`);
      }
    }

    // Offensive Reactions on Taking Damage (Hex Gaze ↺, Pain Retaliation ↺)!
    if (target.hp > 0 && options.attacker && !options.isReactionDmg && !options.attacker.knockedOut && !options.attacker.dead) {
      const meleeHit = Hex.hexDistance(target, options.attacker) <= 1;
      const meleeReact = meleeHit ? findReactionToFire(target, 'on_damaged_melee', state, { expectedDamage: amount, attacker: options.attacker }) : null;
      const anyDmgReact = !meleeReact ? findReactionToFire(target, 'on_damaged', state, { expectedDamage: amount, attacker: options.attacker }) : null;
      const retReact = meleeReact || (anyDmgReact?.damageDice ? anyDmgReact : null);

      if (retReact) {
        spendReactionCost(target, retReact);
        if (retReact.counterWeaponStrike) {
          const d = rollD20(target.hasLucky);
          const ac = getEffectiveDefense(options.attacker, state, target);
          if (d === 20 || (d !== 1 && d + target.attackBonus >= ac)) {
            const raw = rollDice(target.weaponDice).sum * (d === 20 ? 2 : 1) + (target.weaponFlat || 0);
            const rRes = applyDamageToUnit(state, options.attacker, raw, { attacker: target, isReactionDmg: true, vfxEvents });
            if (state) state.logs.push(`🟣💢 ${retReact.name}! ${target.name} counter-struck ${options.attacker.name} for ${rRes.dealt} damage!`);
            if (vfxEvents) vfxEvents.push({ type: 'hit', q: options.attacker.q, r: options.attacker.r, text: `↺ REVIDE -${rRes.dealt}!`, color: '#fb923c' });
          } else if (state) {
            state.logs.push(`🟣 ${retReact.name} of ${target.name} missed ${options.attacker.name}!`);
          }
        } else if (retReact.damageDice) {
          const rebDmg = rollDice(retReact.damageDice).sum;
          const rRes = applyDamageToUnit(state, options.attacker, rebDmg, { damageType: retReact.damageType || 'shadow', isReactionDmg: true, vfxEvents });
          if (state) state.logs.push(`🟣🔮 ${retReact.name}! ${target.name} retaliated against ${options.attacker.name} for ${rRes.dealt} damage!`);
          if (vfxEvents) vfxEvents.push({ type: 'hit', q: options.attacker.q, r: options.attacker.r, text: `↺ REAÇÃO -${rRes.dealt}!`, color: '#c084fc' });
        }
      }
    }

    if (target.hp <= 0 && !target.knockedOut) {
      target.knockedOut = true;
      breakConcentration(state, target, false);

      if (target.isSummon) {
        target.dead = true;
        if (state) state.logs.push(`💨 ${target.name} foi dispensado!`);
      } else if (target.team === 'heroes') {
        target.conditions = [{ id: 'downed', potency: 1, duration: 99 }];
        if (state) state.logs.push(`💀 ${target.name} fell DOWNED (0 HP)! Use an ally Heal / Revive skill to bring them back!`);
      } else {
        // v3 fix: the Ritualist's Wither Hex applies 'hexed', not
        // 'hex_curse' (the curse is only the jump target) — every
        // "hexed kill" handler below (Soul Siphon / Malediction Harvest,
        // hex jump, heal_5_on_hexed_kill) must fire on a 'hexed' kill,
        // matching the descriptions and the Malediction Web no-heal check
        // (which already accepts both). Without this, Soul Siphon could
        // never fire: a 'hex_curse' is only ever applied by a hex jump
        // that itself requires a 'hex_curse' kill. NOTE (2026-12-05,
        // Renato's decision): Malediction Harvest heals ONLY on the
        // Ritualist's OWN killing blow — there is no any-kill Hex
        // Harvest heal anymore (the old block was removed).
        const hadHexOnDeath = !!getCondition(target, 'hex_curse') || !!getCondition(target, 'hexed');
        // v3 mechanic "rise_again" (undead): 50% to return at half HP, once per arena.
        if (dispatchMechanic(state, 'rise_again', { unit: target, vfxEvents })) {
          target.knockedOut = false;
          target.conditions = target.conditions.filter(c => c.id !== 'downed');
          recomputeFogOfWar(state);
          return { dealt: amount };
        }
        target.dead = true;
        // v3 real mechanics on a kill / ally death + tree kill rules.
        if (options.attacker) {
          dispatchMechanic(state, 'on_kill', { unit: options.attacker, vfxEvents });
          if (hasTreeRule(options.attacker, 'become_hidden_on_kill')) {
            addOrRefreshCondition(options.attacker, { id: 'stealth', potency: 1, duration: 2 });
            if (state) state.logs.push(`🌑 ${options.attacker.name} melts into shadow after the kill!`);
          }
          if (hasTreeRule(options.attacker, 'extra_attack_on_kill')) options.attacker.freeExtraAttacks = (options.attacker.freeExtraAttacks || 0) + 1;
          if (hasTreeRule(options.attacker, 'kill_restores_reaction_charge')) options.attacker.reactionChargesThisRound = getMaxReactionCharges(options.attacker);
          if (hadHexOnDeath && hasTreeRule(options.attacker, 'heal_5_on_hexed_kill')) healUnit(state, options.attacker, 5);
          if (hadHexOnDeath && hasTreeRule(options.attacker, 'hex_jumps_to_nearest_on_death')) {
            const nextHexVictim = state.units.filter(e => e.team === 'enemies' && !e.dead && !e.knockedOut && !getCondition(e, 'hex_curse')).sort((a, b) => Hex.hexDistance(target, a) - Hex.hexDistance(target, b))[0];
            if (nextHexVictim) {
              addOrRefreshCondition(nextHexVictim, { id: 'hex_curse', duration: 3 });
              if (state) state.logs.push(`🔮 The Hex leapt to ${nextHexVictim.name}!`);
            }
          }
          // v3 Ghoulkin kill feast (stat_modifiers killHealFlat +
          // killHealPerLevel): heal 5 + floor(level/2) on a kill.
          const killHeal = statModValue(options.attacker, 'killHealFlat');
          if (killHeal !== undefined) {
            const perLevel = statModValue(options.attacker, 'killHealPerLevel') || 0;
            const kh = healUnit(state, options.attacker, Math.floor(killHeal + (options.attacker.level || 1) * perLevel));
            if (kh > 0 && state) state.logs.push(`🍖 Adaptive Feast! ${options.attacker.name} recovered +${kh} HP from the kill!`);
          }
          // v3 generic heal_on_hexed_death (Ritualist Malediction Harvest:
          // heal 5 on a Hexed kill, +5 shield if already full).
          for (const eff of passiveEffectsOfType(options.attacker, 'heal_on_hexed_death')) {
            if (hadHexOnDeath) {
              if (options.attacker.hp >= options.attacker.maxHp) {
                options.attacker.shield = Math.max(options.attacker.shield || 0, eff.shieldIfFull || 0);
                if (state) state.logs.push(`🔮 Soul Siphon! ${options.attacker.name} is full — +${eff.shieldIfFull || 0} Shield instead!`);
              } else {
                const sh = healUnit(state, options.attacker, eff.healFlat || 0);
                if (sh > 0 && state) state.logs.push(`🔮 Soul Siphon! ${options.attacker.name} drained +${sh} HP from the cursed kill!`);
              }
            }
          }
          // "*_recharges_on_kill" tree rules: recharge the named ability on
          // a kill. These abilities use chargesPerArena (not a cooldown), so
          // clearing cooldowns alone did nothing — restore the charge too.
          for (const rule of (options.attacker.treeFlags || [])) {
            const m = rule.match(/^(.+)_recharges_on_kill$/);
            if (!m) continue;
            if (options.attacker.cooldowns) {
              for (const cid of Object.keys(options.attacker.cooldowns)) {
                if (cid.includes(m[1])) delete options.attacker.cooldowns[cid];
              }
            }
            if (options.attacker.charges) {
              for (const ab of (options.attacker.abilities || [])) {
                if (ab.id.includes(m[1]) && ab.chargesPerArena) {
                  options.attacker.charges[ab.id] = ab.chargesPerArena;
                  if (state) state.logs.push(`⚡ ${rule}! ${options.attacker.name}'s ${ab.name} is recharged!`);
                }
              }
            }
          }
        }
        for (const ally of state.units) {
          if (ally.team === target.team && ally.uid !== target.uid && !ally.dead && !ally.knockedOut) {
            dispatchMechanic(state, 'on_ally_death', { unit: ally, vfxEvents });
            // v3 Order Bandits Salvage Discipline (hook 'formation' in data):
            // the survivor's +3 mov fires on an ally's death. The 'formation'
            // hook has no other dispatch site, so it is wired here.
            dispatchMechanic(state, 'formation', { unit: ally, vfxEvents });
          }
        }
        if (state) state.logs.push(`⚔️ ${target.name} foi eliminado!`);
        if (options.attacker && options.attacker.hasGWM && options.attacker.team === 'heroes') {
          options.attacker.freeExtraAttacks = Math.max(options.attacker.freeExtraAttacks || 0, 1);
          if (state) state.logs.push(`⚔️ Great Weapon Master! ${options.attacker.name} gained +1 free Extra Attack for the kill!`);
        }
        // Executioner's Impetus Talent (Lv 6+): 1×/turn on a kill recovers +1 Bonus Action (▲) and +2 hex mov!
        if (options.attacker && options.attacker.featsList?.includes('executioner_stride') && !options.attacker.execStrideUsedThisTurn && !options.attacker.knockedOut) {
          options.attacker.execStrideUsedThisTurn = true;
          options.attacker.bonusActionsLeft = (options.attacker.bonusActionsLeft || 0) + 1;
          options.attacker.movLeft = (options.attacker.movLeft || 0) + 2;
          options.attacker.maxMovThisTurn = (options.attacker.maxMovThisTurn || 0) + 2;
          if (state) state.logs.push(`⚡ Executioner's Stride! ${options.attacker.name} recovered +1 Bonus Action (▲) and +2 hexes of movement!`);
          if (vfxEvents) vfxEvents.push({ type: 'heal', q: options.attacker.q, r: options.attacker.r, text: '+1 ▲ & +2 MOV!', color: '#fde047' });
        }
        // Talent Phantom of the Frontier (Scout Lv 4): a kill returns +1 🏹 Special Arrow!
        if (options.attacker && options.attacker.featsList?.includes('cls4_scout_phantom') && options.attacker.maxQuiver > 0) {
          options.attacker.quiverArrows = Math.min(options.attacker.maxQuiver, (options.attacker.quiverArrows || 0) + 1);
          if (vfxEvents) vfxEvents.push({ type: 'heal', q: options.attacker.q, r: options.attacker.r, text: '+1 🏹 ARROW!', color: '#4ade80' });
        }
        // Bloodlust (Barbarian heals 4 + CON + Level÷3 on a kill; +5 with Butcher!)
        if (options.attacker && options.attacker.classId === 'barbarian' && !options.attacker.knockedOut) {
          const butcherBonus = options.attacker.featsList?.includes('cls4_barbarian_titan') ? 5 : 0;
          if (butcherBonus > 0) {
            options.attacker.movLeft = (options.attacker.movLeft || 0) + 2;
            options.attacker.maxMovThisTurn = (options.attacker.maxMovThisTurn || 0) + 2;
          }
          const healGain = healUnit(
            state,
            options.attacker,
            4 + butcherBonus + Math.max(0, options.attacker.stats?.con || 0) + Math.floor((options.attacker.level || 1) / 3)
          );
          if (healGain > 0 && state) {
            state.logs.push(`🩸 Bloodthirst! ${options.attacker.name} recovered +${healGain} HP from the kill!`);
            if (vfxEvents) vfxEvents.push({ type: 'heal', q: options.attacker.q, r: options.attacker.r, text: `+${healGain} BLOODTHIRST`, color: '#22c55e' });
          }
        }
        // Voice of Command (Warlord gains +1 🚩 Morale on any kill).
        // Malediction Harvest heal is NOT here: per Renato's decision
        // (2026-12-05) it heals ONLY when the Ritualist himself lands the
        // killing blow on a Hexed enemy — that is handled by the generic
        // heal_on_hexed_death handler above (attacker-gated). The old
        // "Hex Harvest" block that healed every Ritualist on ANY Hexed
        // death (4 + ESP, regardless of killer) was removed here, along
        // with its Contagious Omen hex-jump: that jump was gated on the
        // legacy v2 feat cls4_ritualist_doomcaller, which no v3 tree node
        // grants (v3 level-up is tree-points only), so it was unreachable;
        // the reachable hex-jump is the Curse Spread tree rule, handled
        // above via hex_jumps_to_nearest_on_death.
        if (state) {
          for (const u of state.units) {
            if (u.team === 'heroes' && !u.knockedOut && !u.dead) {
              if (u.classId === 'warlord' && u.maxMorale > 0) {
                u.moralePoints = Math.min(u.maxMorale, (u.moralePoints || 0) + 1);
              }
            }
          }
        }
      }
      recomputeFogOfWar(state);
    }

    return { dealt: amount };
  }

  function healUnit(state, target, rawAmount, healer = null) {
    if (target.dead) return 0;
    // v3 tree rule: hexed enemies cannot heal while a rule holder opposes them.
    if (state && getCondition(target, 'hex_curse') && state.units.some(u => u.team !== target.team && !u.dead && !u.knockedOut && hasTreeRule(u, 'hexed_enemies_cannot_heal'))) return 0;
    // v3 Ritualist mechanic Malediction Web: Hexed targets cannot regain HP
    // while a conscious Ritualist opposes them.
    if (state && (getCondition(target, 'hex_curse') || getCondition(target, 'hexed')) && state.units.some(u => u.team !== target.team && u.classId === 'ritualist' && !u.dead && !u.knockedOut)) return 0;
    const wasDowned = target.knockedOut;
    // NaN guard (bug fix 2026-12-05): a non-finite heal amount (e.g. a heal
    // modifier computed from a missing stat) must never poison hp — treat
    // it as 0. A target whose hp was already poisoned (NaN) is healed from 0.
    const safeAmount = Number.isFinite(rawAmount) ? rawAmount : 0;
    const amount = Math.max(1, Math.round(safeAmount));
    const before = Number.isFinite(target.hp) ? target.hp : 0;
    target.hp = Math.min(target.maxHp, before + amount);
    if (!Number.isFinite(target.hp)) target.hp = before; // hp must stay finite
    if (healer?.hasHealerWard) {
      target.shield = Math.max(target.shield || 0, 5);
      target.conditions = target.conditions.filter(c => c.id !== 'poisoned');
    }
    if (healer?.blessOnHeal) {
      addOrRefreshCondition(target, { id: 'blessed', duration: 2 });
    }
    if (wasDowned && target.hp > 0) {
      target.knockedOut = false;
      target.conditions = target.conditions.filter(c => c.id !== 'downed');
      if (state) state.logs.push(`✨ ${target.name} rose back to the fight (${target.hp} HP)!`);
      recomputeFogOfWar(state);
    }
    return target.hp - before;
  }

  function getOccupiedMap(state) {
    const map = new Map();
    for (const u of state.units) {
      if (!u.dead && !(u.team === 'enemies' && u.knockedOut)) {
        map.set(Hex.hexKey(u.q, u.r), u);
      }
    }
    return map;
  }

  function getUnitAt(state, q, r, includeDowned = false) {
    return (
      state.units.find(
        u =>
          !u.dead &&
          (includeDowned ? !(u.team === 'enemies' && u.knockedOut) : !u.knockedOut) &&
          u.q === q &&
          u.r === r
      ) || null
    );
  }

  function getAbilityAreaPreview(state, caster, ability, targetHex) {
    const casterHex = { q: caster.q, r: caster.r };
    const dist = Hex.hexDistance(casterHex, targetHex);
    const maxRange = getAbilityRange(caster, ability);
    const minRange = ability.minRange || 0;

    if (ability.targetType === 'self') {
      if (!Hex.hexEquals(casterHex, targetHex)) return { valid: false, hexes: [] };
      const hexes = ability.aoeType === 'burst'
        ? Hex.getHexBurst(state.board, casterHex, ability.aoeRadius || 1)
        : [casterHex];
      return { valid: true, hexes };
    }

    if (dist > maxRange || dist < minRange || (dist === 0 && ability.targetType !== 'ally_or_self' && ability.targetType !== 'any_hex')) {
      return { valid: false, hexes: [] };
    }

    const tile = state.board.tiles.get(Hex.hexKey(targetHex.q, targetHex.r));
    if (!tile || tile.blocked) return { valid: false, hexes: [] };

    if (caster.team === 'heroes' && !isHexVisible(state, targetHex.q, targetHex.r)) {
      return { valid: false, hexes: [] };
    }

    if (ability.effect?.type === 'teleport' || ability.effect?.type === 'teleport_recover_arrow' || ability.effect?.type === 'tiger_leap' || ability.effect?.type === 'summon') {
      if (getUnitAt(state, targetHex.q, targetHex.r, true)) return { valid: false, hexes: [] };
      return { valid: true, hexes: [targetHex] };
    }

    if (ability.targetType === 'downed_ally') {
      const u = getUnitAt(state, targetHex.q, targetHex.r, true);
      if (!u || u.team !== caster.team || !u.knockedOut) return { valid: false, hexes: [] };
      return { valid: true, hexes: [targetHex] };
    }

    if (!Hex.hasLineOfSight(state.board, casterHex, targetHex)) {
      return { valid: false, hexes: [] };
    }

    if (ability.aoeType === 'burst') {
      return { valid: true, hexes: Hex.getHexBurst(state.board, targetHex, ability.aoeRadius || 1) };
    }

    if (ability.targetType === 'ally_only') {
      const u = getUnitAt(state, targetHex.q, targetHex.r, false);
      if (!u || u.team !== caster.team || u.uid === caster.uid) return { valid: false, hexes: [] };
      return { valid: true, hexes: [targetHex] };
    }

    if (ability.targetType === 'ally_or_self') {
      const u = getUnitAt(state, targetHex.q, targetHex.r, !!ability.canTargetDowned);
      if (!u || u.team !== caster.team) return { valid: false, hexes: [] };
      return { valid: true, hexes: [targetHex] };
    }

    if (ability.targetType === 'enemy') {
      const u = getUnitAt(state, targetHex.q, targetHex.r);
      if (!u || u.team === caster.team) return { valid: false, hexes: [] };
      // v3 Stalker Ghost Trail: a Hidden stalker cannot be targeted by
      // ranged attacks from beyond 4 hexes.
      if (getCondition(u, 'stealth') && hasMechanic(u, 'stalker_ghost_trail') && Hex.hexDistance(caster, u) > 4 && (caster.weapon?.ranged || ability.isSpellAttack || (ability.range || 0) > 1)) return { valid: false, hexes: [] };
      if (caster.team === 'heroes' && !isUnitVisibleToHeroes(state, u)) return { valid: false, hexes: [] };
      if (ability.requiresTargetBloodied && u.hp > Math.ceil(u.maxHp * ability.requiresTargetBloodied)) {
        return { valid: false, hexes: [] };
      }
      if (ability.requiresTargetDebuffed) {
        const hasDebuff = u.conditions?.some(c => ['prone', 'sundered', 'bleeding', 'paralyzed', 'hamstrung', 'frightened'].includes(c.id));
        if (!hasDebuff) return { valid: false, hexes: [] };
      }
      return { valid: true, hexes: [targetHex] };
    }

    return { valid: true, hexes: [targetHex] };
  }

  function getAbilityHpCost(caster, ability) {
    const raw = ability?.hpCost || 0;
    if (raw <= 0) return 0;
    if (ability?.id === 'rit_wither_hex' && caster?.featsList?.includes('cls_ritualist_hexmaster')) return 0;
    return raw;
  }

  function getEffectiveCostType(caster, ability, state) {
    if (
      ability.costType === 'action' &&
      (ability.usesSpellSlot || ability.isCantrip) &&
      getCondition(caster, 'quickened')
    ) {
      return 'bonus';
    }
    return ability.costType || 'action';
  }

  function canUseAbility(caster, ability, state) {
    if (caster.knockedOut || caster.dead || getCondition(caster, 'paralyzed')) {
      return { ok: false, reason: 'Unable to act.' };
    }
    if (ability.onlyRound1 && state && state.round > 1) {
      return { ok: false, reason: 'Available only in Round 1!' };
    }
    const cd = caster.cooldowns?.[ability.id] || 0;
    if (cd > 0) {
      return { ok: false, reason: `On cooldown (${cd} turn${cd > 1 ? 's' : ''}).` };
    }
    if (ability.chargesPerArena && (caster.charges?.[ability.id] ?? 0) <= 0) {
      return { ok: false, reason: 'No uses left in this Arena.' };
    }
    if (ability.usesSpellSlot && (caster.spellSlots || 0) <= 0) {
      return { ok: false, reason: 'No Lore Points remaining.' };
    }
    if (ability.quiverCost && (caster.quiverArrows ?? 0) < ability.quiverCost) {
      return { ok: false, reason: `Not enough quiver arrows (requires ${ability.quiverCost} 🏹 Special Arrow).` };
    }
    const effHpCost = getAbilityHpCost(caster, ability);
    if (effHpCost > 0 && caster.hp <= effHpCost) {
      return { ok: false, reason: `Not enough HP for the Blood Cost (requires >${effHpCost} HP).` };
    }
    if (ability.comboCost && (caster.comboPoints ?? 0) < ability.comboCost) {
      return { ok: false, reason: `Requires ${ability.comboCost} 🔮 Dark Omen(s) (current: ${caster.comboPoints || 0}).` };
    }
    if (ability.moraleCost && (caster.moralePoints ?? 0) < ability.moraleCost) {
      return { ok: false, reason: `Exige ${ability.moraleCost} 🚩 Moral de Comando (atual: ${caster.moralePoints || 0}).` };
    }
    if (ability.requiresHitTaken && !caster.retaliationReady) {
      return { ok: false, reason: '🔒 Conditional: unlocks after you are targeted by an enemy attack!' };
    }
    if (ability.requiresSelfWounded && caster.hp > Math.ceil(caster.maxHp * ability.requiresSelfWounded)) {
      return { ok: false, reason: `🔒 Conditional: only unlocks when wounded (≤${Math.round(ability.requiresSelfWounded * 100)}% HP)!` };
    }
    if (state && ability.requiresTargetBloodied) {
      const anyEligible = state.units.some(
        u => u.team !== caster.team && !u.dead && !u.knockedOut && isUnitVisibleToHeroes(state, u) && u.hp <= Math.ceil(u.maxHp * ability.requiresTargetBloodied)
      );
      if (!anyEligible) {
        return { ok: false, reason: `🔒 Conditional: requires a visible enemy with ≤${Math.round(ability.requiresTargetBloodied * 100)}% HP!` };
      }
    }
    if (state && ability.requiresTargetDebuffed) {
      const anyDebuffed = state.units.some(
        u =>
          u.team !== caster.team &&
          !u.dead &&
          !u.knockedOut &&
          isUnitVisibleToHeroes(state, u) &&
          u.conditions?.some(c => ['prone', 'sundered', 'bleeding', 'paralyzed', 'hamstrung', 'frightened', 'hex_curse'].includes(c.id))
      );
      if (!anyDebuffed) {
        return { ok: false, reason: '🔒 Conditional: requires a Prone, Bleeding or Sundered enemy!' };
      }
    }
    if (ability.movCost && caster.movLeft < ability.movCost) {
      return { ok: false, reason: 'Not enough movement to Leap (requires 1 hex of mov).' };
    }

    const effCost = getEffectiveCostType(caster, ability, state);
    if (effCost === 'action') {
      const canUseExtraAtk = ability.usesExtraAttack && caster.freeExtraAttacks > 0;
      if (caster.actionsLeft < 1 && !canUseExtraAtk) {
        return { ok: false, reason: 'No Action (🟢 ●).' };
      }
    } else if (effCost === 'bonus') {
      if (caster.bonusActionsLeft < 1) {
        return { ok: false, reason: 'No Bonus Action (🟠 ▲).' };
      }
    }
    return { ok: true };
  }

  function applyZonesOnEnterOrStart(state, unit, vfxEvents) {
    if (!state?.concentrationZones || unit.knockedOut || unit.dead) return;
    const key = Hex.hexKey(unit.q, unit.r);
    for (const z of state.concentrationZones) {
      if (!z.hexKeys.has(key)) continue;
      if (z.damageDice && (z.type === 'cloud_daggers' || unit.team !== z.casterTeam)) {
        const caster = state.units.find(u => u.uid === z.casterUid);
        const raw = rollDice(z.damageDice).sum;
        const res = applyDamageToUnit(state, unit, raw, { attacker: caster, vfxEvents });
        const meta = ZONE_META[z.type] || { icon: '✨', name: 'Zona' };
        state.logs.push(`${meta.icon} ${unit.name} took ${res.dealt} damage from ${meta.name}!`);
        vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${res.dealt} ${meta.name.toUpperCase()}`, color: '#e2e8f0' });
        if (unit.knockedOut) break;
      }
    }
  }

  // Traps were removed in v2 (see MANUAL.md).
  function applySurfaceOrHazardOnEnter(state, unit, tile, vfxEvents) {
    if (!tile || unit.knockedOut || unit.dead) return;
    if (unit.knockedOut || unit.dead) return;

    if (tile.surface === 'fire') {
      const dmg = rollDice('1d4').sum + 1;
      const res = applyDamageToUnit(state, unit, dmg, { damageType: 'fire', vfxEvents });
      state.logs.push(`🔥 ${unit.name} stepped into the flames and took ${res.dealt} damage!`);
      vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${res.dealt} FIRE`, color: '#f97316' });
    } else if (tile.surface === 'blight') {
      // v3 Unnatural Beasts Meteor Corruption: heroes entering a blighted
      // hex take 1d4 shadow damage.
      if (unit.team === 'heroes') {
        const res = applyDamageToUnit(state, unit, rollDice('1d4').sum, { damageType: 'shadow', vfxEvents });
        state.logs.push(`☄️ ${unit.name} stepped into blight and took ${res.dealt} shadow damage!`);
        vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${res.dealt} BLIGHT`, color: '#a855f7' });
      }
    } else if (tile.surface === 'ice') {
      const svIce = rollUnitSavingThrow(state, unit, 'des', { condId: 'prone' });
      if (svIce.total < 12) {
        const slipped = addOrRefreshCondition(unit, { id: 'prone', duration: 1 });
        if (slipped) {
          unit.movLeft = 0;
          state.logs.push(`❄️ ${unit.name} slipped on the Ice (${svIce.rollStr}+${svIce.mod} = ${svIce.total} < 12) and fell PRONE!`);
          vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: 'SLIPPED!', color: '#38bdf8' });
        } else {
          state.logs.push(`🪨 ${unit.name} kept its balance on the Ice (Unshakable)!`);
        }
      }
    }
    applyZonesOnEnterOrStart(state, unit, vfxEvents);
  }

  function pushTargetBackward(state, pusher, target, steps, vfxEvents) {
    // v3 Dwarf Stoneform: ignore the first forced movement each round.
    if (hasMechanic(target, 'dwarf_stoneform') && target._stoneformRound !== (state?.round || 1)) {
      target._stoneformRound = state?.round || 1;
      if (state) state.logs.push(`🪨 Stoneform! ${target.name} ignored the forced movement!`);
      if (vfxEvents) vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'STONEFORM!', color: '#fde047' });
      return;
    }
    if (target.knockbackImmune || hasMechanic(target, 'ignore_push')) {
      if (state) state.logs.push(`🪨 Forged beneath the Mountain! ${target.name} is immune to Shove!`);
      if (vfxEvents) vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'IMMUNE TO SHOVE!', color: '#fde047' });
      return;
    }
    const dq = Math.sign(target.q - pusher.q);
    const dr = Math.sign(target.r - pusher.r);
    if (dq === 0 && dr === 0) return;

    const colDice = pusher?.uniqueTraits?.includes('giant_belt') ? '2d6' : '1d4';
    for (let s = 0; s < steps; s++) {
      const nq = target.q + dq;
      const nr = target.r + dr;
      const nt = state.board.tiles.get(Hex.hexKey(nq, nr));
      if (!nt || nt.blocked || getUnitAt(state, nq, nr, true)) {
        const col = applyDamageToUnit(state, target, rollDice(colDice).sum, { damageType: 'bludgeoning', attacker: pusher, vfxEvents });
        const obsLabel = nt?.terrain === 'tree'
          ? 'on the tree trunk'
          : nt?.terrain === 'wall'
          ? 'on the barricade'
          : nt?.terrain === 'water'
          ? 'on the rocky riverbank'
          : 'on the obstacle';
        state.logs.push(`💥 ${target.name} slammed ${obsLabel}, taking ${col.dealt} impact damage!`);
        vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: `-${col.dealt} COLLISION`, color: '#fb923c' });
        break;
      }
      target.q = nq;
      target.r = nr;
      applySurfaceOrHazardOnEnter(state, target, nt, vfxEvents);
      if (target.knockedOut) break;
    }
    recomputeFogOfWar(state);
  }

  // v3 Oracle Foreseen Paths: the save target loop, extracted from
  // executeAbility so a failed save can PAUSE for the player's reroll
  // decision and resume afterwards (see resumeForeseenChoice).
  // Returns {paused, choice, firstBanner, affectedUids}.
  function runSaveTargetLoop(state, sctx) {
    const { caster, ability, hitUnits, dc, spec, extraElem, warlordB, milestoneBonus, dmgRoll, vfxEvents, impacts } = sctx;
    const affectedUids = sctx.affectedUids;
    let firstBanner = sctx.firstBanner;
  for (let ti = sctx.startTarget || 0; ti < hitUnits.length; ti++) {
    const target = hitUnits[ti];
    // Per-target save. On a Foreseen resume the save was already rolled
    // (and Grand Prophecy already resolved) — reuse the stored result and
    // only re-roll the save itself on "Yes".
    const resuming = !!(sctx.resumeTarget && ti === sctx.resumeTarget.targetIdx);
    let sv, total, failed;
    if (resuming) {
      sv = sctx.resumeTarget.sv; total = sctx.resumeTarget.total; failed = sctx.resumeTarget.failed;
      if (sctx.resumeTarget.reroll) {
        const sv2 = rollUnitSavingThrow(state, target, ability.defenseSave, { condId: ability.applyCondition?.id, attacker: caster });
        if (sv2.total >= dc) { sv = sv2; total = sv2.total; failed = false; }
      }
    } else {
      sv = rollUnitSavingThrow(state, target, ability.defenseSave, { condId: ability.applyCondition?.id, attacker: caster });
      total = sv.total;
      failed = total < dc;
      // v3 Oracle tree Grand Prophecy: once per arena, force an enemy to
      // reroll a successful saving throw.
      if (!failed && target.team !== caster.team && hasTreeRule(caster, 'once_per_arena_force_enemy_save_reroll') && !caster._grandProphecyUsed) {
        caster._grandProphecyUsed = true;
        sv = rollUnitSavingThrow(state, target, ability.defenseSave, { condId: ability.applyCondition?.id, attacker: caster });
        total = sv.total;
        failed = total < dc;
        state.logs.push(`🔮 Grand Prophecy! ${caster.name} forced ${target.name} to reroll the save (${sv.rollStr}+${sv.mod}=${total} vs DC ${dc})!`);
      }
      // v3 Oracle Foreseen Paths: when an ally would FAIL a save, the PLAYER
      // is asked "Force a reroll?" — the save PAUSES here (no auto-reroll).
      if (failed && target.team === 'heroes') {
        const oracle = findForeseenOracle(state, target);
        if (oracle) {
          const choice = pushPendingChoice(state, {
            choiceId: 'oracle_foreseen_paths',
            unitUid: oracle.uid, unitName: oracle.name,
            title: 'Foreseen Paths',
            description: `${target.name} is about to fail the save against ${ability.name} (${sv.rollStr}+${sv.mod}=${total} vs DC ${dc}). ${oracle.name} foresaw this — force a reroll? (${getForeseenCharges(oracle)} charge${getForeseenCharges(oracle) === 1 ? '' : 's'} left this arena.)`,
            options: [
              { id: 'yes', name: 'Yes — force a reroll', description: `Spend 1 charge and reroll the save (${getForeseenCharges(oracle)} left).` },
              { id: 'no', name: 'No — let it fail', description: 'Keep the charge. The save fails.' },
            ],
            frame: {
              kind: 'foreseen_save',
              sctx: { caster, ability, hitUnits, dc, spec, extraElem, warlordB, milestoneBonus, dmgRoll, affectedUids, vfxEvents, impacts, firstBanner, startTarget: ti, resumeTarget: { targetIdx: ti, sv, total, failed, reroll: false }, createdZoneId: sctx.createdZoneId, originHex: sctx.originHex, targetHex: sctx.targetHex, previewHexes: sctx.previewHexes, vfxStyle: sctx.vfxStyle },
              originHex: sctx.originHex, targetHex: sctx.targetHex, previewHexes: sctx.previewHexes, vfxStyle: sctx.vfxStyle,
            },
          });
          return { paused: true, choice, firstBanner, affectedUids };
        }
      }
    }
    firstBanner = `${caster.name} • ${ability.name}: ${target.name} rolled ${sv.rollStr}+${sv.mod}=${total} vs DC ${dc}`;

    if (!failed && ability.defenseSave === 'des' && target.evasionDex && dmgRoll) {
      state.logs.push(`🗡️✨ Evasion! ${target.name} passed (${sv.rollStr}+${sv.mod} = ${total} ≥ DC ${dc}) and took 0 damage from ${ability.name}!`);
      vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: 'EVASION (0 DAMAGE)!', color: '#4ade80' });
      impacts.push({ uid: target.uid, q: target.q, r: target.r, isMiss: true });
      continue;
    }

    if (dmgRoll) {
      if (failed || ability.halfOnSave) {
        const hexB = getCondition(target, 'hex_curse') ? rollDice('1d6').sum : 0;
        const alchDiceStr = caster.classId === 'alchemist' && hasAlchemicalCondition(state, target)
          ? ((caster.level || 1) >= 8 ? '2d6' : '1d6')
          : null;
        const alchB = alchDiceStr ? rollDice(alchDiceStr).sum : 0;
        // v3: passive dice (spec.mod already carries passive flat).
        const pDice = computePassiveBonus(state, caster, ability, target).dice;
        const passiveB = pDice ? rollDice(pDice).sum : 0;
        // v3 Engineer Modular Loadout (Shrapnel Mix): +1d4 grenade damage.
        const shrapB = spec.shrapnelDice ? rollDice(spec.shrapnelDice).sum : 0;
        const totalBase = dmgRoll.sum + extraElem + warlordB + milestoneBonus + hexB + alchB + (spec.mod || 0) + passiveB + shrapB;
        const raw = failed ? totalBase : Math.max(1, Math.floor(totalBase * 0.5));
        const res = applyDamageToUnit(state, target, raw, { attacker: caster, damageType: getWeaponDamageType(caster, ability), isSpell: true, vfxEvents });
        const extraLogs = [hexB > 0 ? `🔮 Hex +${hexB}` : null, alchB > 0 ? `⚡ Alchemical Reaction +${alchB}` : null].filter(Boolean);
        const hexLog = extraLogs.length ? ` [${extraLogs.join(' • ')}!]` : '';
        state.logs.push(`${failed ? '🔥' : '🛡️'} ${caster.name} (${ability.name}) → ${target.name} ${failed ? 'failed' : 'resisted (half)'} (${sv.rollStr}+${sv.mod}=${total} vs DC ${dc}): ${res.dealt} damage!${hexLog}`);
        vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: `-${res.dealt}${failed ? '' : ' (METADE)'}`, color: failed ? '#f87171' : '#cbd5e1' });
        impacts.push({ uid: target.uid, q: target.q, r: target.r, isHit: true });
        if (ability.lifeLeechPerHit && res.dealt > 0 && !caster.knockedOut) {
          const lHeal = healUnit(state, caster, ability.lifeLeechPerHit);
          if (lHeal > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${lHeal} COLHEITA`, color: '#22c55e' });
        }
        if (failed && ability.pushEnemiesOut && !target.knockedOut) {
          pushTargetBackward(state, caster, target, ability.pushEnemiesOut, vfxEvents);
        }
      } else {
        state.logs.push(`🛡️ ${target.name} dodged ${ability.name} from ${caster.name} (${sv.rollStr}+${sv.mod}=${total} ≥ DC ${dc})!`);
        vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'RESISTED!', color: '#94a3b8' });
        impacts.push({ uid: target.uid, q: target.q, r: target.r, isMiss: true });
      }
    }

    if (failed && ability.applyCondition && !target.knockedOut) {
      const cName = addOrRefreshCondition(target, ability.applyCondition);
      const secName = ability.secondaryApplyCondition ? addOrRefreshCondition(target, ability.secondaryApplyCondition) : null;
      // v3 tree upgrades onFailCondition / secondaryOnFailCondition
      // (extra condition on a failed save).
      const failName = ability.onFailCondition ? addOrRefreshCondition(target, ability.onFailCondition) : null;
      const failName2 = ability.secondaryOnFailCondition ? addOrRefreshCondition(target, ability.secondaryOnFailCondition) : null;
      const appliedNames = [cName, secName, failName, failName2].filter(Boolean);
      if (appliedNames.length > 0) {
        affectedUids.push(target.uid);
        state.logs.push(`⛓️ ${target.name} suffered ${appliedNames.join(' and ')}!`);
        vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: appliedNames[0].toUpperCase(), color: '#fde047' });
        impacts.push({ uid: target.uid, q: target.q, r: target.r, isHit: true });
      } else if (ability.applyCondition.id === 'prone' && target.knockbackImmune) {
        state.logs.push(`🪨 ${target.name} is Unshakable and stayed standing against ${ability.name}!`);
        vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'UNSHAKABLE!', color: '#fde047' });
      } else {
        state.logs.push(`🛡️ ${target.name} is immune to the condition from ${ability.name}!`);
        vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'IMMUNE!', color: '#fde047' });
      }
    } else if (!failed && !dmgRoll) {
      state.logs.push(`🛡️ ${target.name} resisted ${ability.name} (${sv.rollStr}+${sv.mod}=${total} ≥ DC ${dc})!`);
      vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'RESISTED!', color: '#94a3b8' });
      impacts.push({ uid: target.uid, q: target.q, r: target.r, isMiss: true });
    }
    // v3 tree upgrade extraEffect weaken_minus2_damage_2_turns
    // (Grave-Chill Grasp): the target is Weakened on a failed save.
    if (failed && ability.extraEffect === 'weaken_minus2_damage_2_turns' && !target.knockedOut) {
      addOrRefreshCondition(target, { id: 'weakened', duration: 2 });
      state.logs.push(`🥀 ${target.name} is Weakened (-2 damage for 2 turns)!`);
    }
  }
    return { paused: false, firstBanner, affectedUids };
  }

  // v3 save-branch tail (zone + concentration), shared by executeAbility
  // and the Foreseen resume path.
  function finishSaveAbility(state, sctx) {
    const { caster, ability, hitUnits } = sctx;
    // v3 tree upgrade createZoneDice (Celestial Convergence): leaves a
    // 1-hex radiant zone that burns enemies for 1d6 per turn.
    if (ability.createZoneDice && hitUnits.length > 0) {
      if (!state.concentrationZones) state.concentrationZones = [];
      const zHex = { q: hitUnits[0].q, r: hitUnits[0].r };
      state.concentrationZones.push({ id: `zone_${caster.uid}_starfall_${state.round}`, type: 'starfall', casterUid: caster.uid, casterTeam: caster.team, damageDice: ability.createZoneDice, turnsLeft: 2, hexes: [zHex], hexKeys: new Set([Hex.hexKey(zHex.q, zHex.r)]) });
      state.logs.push(`✨ ${caster.name}'s ${ability.name} left a radiant starfall zone (${ability.createZoneDice}/turn)!`);
      recomputeFogOfWar(state);
    }

    if (ability.isConcentration && !sctx.createdZoneId) {
      if (sctx.affectedUids.length > 0) {
        startConcentration(state, caster, ability.name, { targetUids: sctx.affectedUids, condId: ability.applyCondition?.id });
        recomputeFogOfWar(state);
      } else {
        breakConcentration(state, caster, false);
      }
    }
  }

  // v3 Oracle Foreseen Paths: the attack target/beam loop, extracted from
  // executeAbility so a missed roll can PAUSE for the player's reroll
  // decision and resume afterwards (see resumeForeseenChoice). The driver
  // runs the loop from (startTarget, startBeam); on a resume it reuses the
  // paused beam's stored setup and only re-rolls the die on "Yes".
  // Returns {paused, choice, firstBanner, gainedComboFromAttack}.
  function runAttackTargetLoop(state, actx) {
    const { caster, ability, hitUnits, vfxEvents, impacts, wasStealthed, wasHawkeye, hadOverload } = actx;
    let firstBanner = actx.firstBanner;
    let gainedComboFromAttack = actx.gainedComboFromAttack;
  for (let ti = actx.startTarget || 0; ti < hitUnits.length; ti++) {
    const target = hitUnits[ti];
    const spec = getAbilityRollSummarySpec(caster, ability, target, state);
    // v3 multiShot (Cross-Fang Flurry, Twin Fangs: 2 strikes) + tree
    // upgrade extraStrikes (+1 strike).
    const beams = spec.beams || ((ability.multiShot || 1) + (ability.extraStrikes || 0));
    if (caster.team !== target.team && target.classId === 'warrior') {
      target.retaliationReady = true;
    }

    for (let b = (ti === (actx.startTarget || 0) ? (actx.startBeam || 0) : 0); b < beams; b++) {
      if (target.knockedOut || target.dead) break;
      // Per-beam setup. On a Foreseen resume this beam reuses the values
      // computed before the pause (REACTION 1 already fired, the d20 already
      // rolled) — only the die itself is re-rolled on "Yes".
      const resuming = !!(actx.resumeBeam && ti === actx.resumeBeam.targetIdx && b === actx.resumeBeam.beamIdx);
      let ac, advState, flareReaction, d1, d2, die, baseMod, critMin, autoCritMelee, threatLog, doubleFirearm;
      if (resuming) {
        ac = actx.resumeBeam.ac; advState = actx.resumeBeam.advState; flareReaction = actx.resumeBeam.flareReaction;
        d1 = actx.resumeBeam.d1; d2 = actx.resumeBeam.d2; die = actx.resumeBeam.die;
        baseMod = actx.resumeBeam.baseMod; critMin = actx.resumeBeam.critMin; autoCritMelee = actx.resumeBeam.autoCritMelee;
        threatLog = actx.resumeBeam.threatLog; doubleFirearm = actx.resumeBeam.doubleFirearm;
        if (actx.resumeBeam.reroll) {
          const nd1 = rollD20(caster.hasLucky);
          const nd2 = advState !== 'normal' ? rollD20(caster.hasLucky) : nd1;
          d1 = nd1; d2 = nd2;
          die = advState === 'advantage' ? Math.max(nd1, nd2) : advState === 'disadvantage' ? Math.min(nd1, nd2) : nd1;
        }
      } else {
        let ac0 = getEffectiveDefense(target, state, caster);
        ac = ac0;
        const hexForceAdv = !!(ability.lifeLeechHalf && getCondition(target, 'hex_curse'));
        const advInfo = wasStealthed || (wasHawkeye && spec.isRanged)
          ? { mode: 'advantage', threatenedPenalty: false }
          : computeAdvantageState(state, caster, target, !!spec.isRanged, !!(ability.forceAdvantage || hexForceAdv));
        advState = advInfo.mode;

        // REACTION 1: Warning Shout / Covering Shot / Smoke (↺ imposes Disadvantage!)
        flareReaction = null;
        if (advState !== 'disadvantage') {
          flareReaction = findReactionToFire(target, 'on_attacked', state, { attacker: caster, expectedDamage: Math.round(parseDice(spec.dice || '1d6').avg + (spec.mod || 0)) });
          if (flareReaction && flareReaction.imposeDisadvantage) {
            spendReactionCost(target, flareReaction);
            advState = advState === 'advantage' ? 'normal' : 'disadvantage';
            state.logs.push(`🟣✨ ${flareReaction.name}! ${target.name} used their Reaction (↺) to hinder ${caster.name} (forcing Disadvantage)!`);
            vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `↺ ${flareReaction.name.split('(')[0].trim()}!`, color: '#c084fc' });
          }
        }

        d1 = rollD20(caster.hasLucky);
        d2 = advState !== 'normal' ? rollD20(caster.hasLucky) : d1;
        die = advState === 'advantage' ? Math.max(d1, d2) : advState === 'disadvantage' ? Math.min(d1, d2) : d1;
        const blessBonus = getCondition(caster, 'blessed') ? rollDice('1d4').sum : 0;
        const auraAtk = auraAttackBonus(state, caster) + summonAuraBonusFor(state, caster, 'attackBonus') + (hasLoremasterBearBond(state, caster) ? 1 : 0);
        const guardPen = getBaluarteGuardPenalty(state, caster, target);
        const crusherAtk = caster.uniqueTraits?.includes('armor_crusher') && (target.baseDefense >= 16 || target.isElite) ? 1 : 0;
        // v3: ability.attackBonus, Slowed -1 attack.
        baseMod = (ability.isEldritchBlast || ability.isSpellAttack ? caster.spellAttackBonus : caster.attackBonus + crusherAtk) + blessBonus + auraAtk + guardPen + (ability.attackBonus || 0) + (getCondition(caster, 'slowed') ? -1 : 0) + banditSalvageAtk(state, caster);
        // v3 Engineer tree once_per_arena_double_firearm_dice: the next
        // firearm shot rolls its damage dice twice (consumed on firing).
        doubleFirearm = spec.isRanged && caster.weapon?.ranged && hasTreeRule(caster, 'once_per_arena_double_firearm_dice') && !caster._doubleFirearmUsed;
        if (doubleFirearm) caster._doubleFirearmUsed = true;

        autoCritMelee = !!getCondition(target, 'paralyzed') && Hex.hexDistance(caster, target) <= 1;
        const scoutCrit = caster.classId === 'scout' && (caster.level || 1) >= 8 && spec.isRanged && Hex.hexDistance(caster, target) >= 4 ? 19 : 20;
        const ritualistCrit = caster.classId === 'ritualist' && (caster.level || 1) >= 8 && getCondition(target, 'hex_curse') ? 18 : 20;
        const ruleCrit = (hasTreeRule(caster, 'crit_19_20_vs_frightened_or_bloodied') && (getCondition(target, 'frightened') || target.hp <= target.maxHp * 0.5)) ? 19 : 20;
        const allyCrit = state.units.some(u => u.team === caster.team && u.uid !== caster.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, caster) <= 4 && hasTreeRule(u, 'allies_within_4_crit_19_20')) ? 19 : 20;
        critMin = Math.min(caster.critThreshold || 20, getBerserkerBloodBonus(caster).crit, scoutCrit, ritualistCrit, ruleCrit, allyCrit, getPassiveCritMin(state, caster, ability, target));
        threatLog = advInfo.threatenedPenalty ? ' [⚠️ Threatened in Melee]' : guardPen < 0 ? ' [🛡️ Shield Wall -2]' : '';
      }
      let isHit = die === 20 || (die !== 1 && (die >= critMin || die + baseMod >= ac));
      // v3 Oracle Foreseen Paths: when an ally would MISS, the PLAYER is
      // asked "Force a reroll?" — the attack PAUSES here (no auto-reroll).
      // The frame carries everything the resume needs to finish this beam
      // (per-beam values already computed + the epilogue data).
      if (!isHit && !resuming) {
        const oracle = findForeseenOracle(state, caster);
        if (oracle) {
          const choice = pushPendingChoice(state, {
            choiceId: 'oracle_foreseen_paths',
            unitUid: oracle.uid, unitName: oracle.name,
            title: 'Foreseen Paths',
            description: `${caster.name} is about to miss ${target.name} (d20 ${die}+${baseMod} vs AC ${ac}). ${oracle.name} foresaw this — force a reroll? (${getForeseenCharges(oracle)} charge${getForeseenCharges(oracle) === 1 ? '' : 's'} left this arena.)`,
            options: [
              { id: 'yes', name: 'Yes — force a reroll', description: `Spend 1 charge and reroll the attack (${getForeseenCharges(oracle)} left).` },
              { id: 'no', name: 'No — let it miss', description: 'Keep the charge. The attack misses.' },
            ],
            frame: {
              kind: 'foreseen_attack',
              actx: { caster, ability, hitUnits, vfxEvents, impacts, wasStealthed, wasHawkeye, hadOverload, firstBanner, gainedComboFromAttack, startTarget: ti, startBeam: b, resumeBeam: { targetIdx: ti, beamIdx: b, ac, advState, flareReaction, d1, d2, die, baseMod, critMin, autoCritMelee, threatLog, doubleFirearm, reroll: false }, originHex: actx.originHex, targetHex: actx.targetHex, previewHexes: actx.previewHexes, vfxStyle: actx.vfxStyle },
              originHex: actx.originHex, targetHex: actx.targetHex, previewHexes: actx.previewHexes, vfxStyle: actx.vfxStyle,
            },
          });
          return { paused: true, choice, firstBanner, gainedComboFromAttack };
        }
      }

      // REACTION 2: Shield Parry / Pine Flash / Iron Shield (↺ adds +AC when it would turn a Hit into a MISS!)
      if (isHit && die < critMin && !autoCritMelee) {
        const shieldReact = findReactionToFire(target, 'on_hit_by_attack', state, { attacker: caster, expectedDamage: Math.round(parseDice(spec.dice || '1d6').avg + (spec.mod || 0)) });
        if (shieldReact && shieldReact.acBonus && die + baseMod < ac + shieldReact.acBonus) {
          spendReactionCost(target, shieldReact);
          ac += shieldReact.acBonus;
          isHit = false;
          state.logs.push(`🟣🛡️ ${shieldReact.name}! ${target.name} raised their AC to ${ac} with the Reaction (↺) and BLOCKED ${caster.name}!`);
          vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `↺ BLOQUEOU (CA ${ac})!`, color: '#38bdf8' });
        }
      }

      // v3 Warlord tree Death Sentence: a marked enemy is auto-Crit.
      let isCrit = isHit && !target.critImmunity && (die >= critMin || autoCritMelee || !!target._markedAutoCrit);
      // v3 tree rule: first hidden attack per arena auto-crits.
      if (isHit && wasStealthed && hasTreeRule(caster, 'first_hidden_attack_per_arena_auto_crit') && !caster._firstHiddenCritUsed) {
        caster._firstHiddenCritUsed = true;
        isCrit = true;
      }
      const rollNote = advState === 'advantage'
        ? `2d20↑(${d1},${d2})→${die}`
        : advState === 'disadvantage'
        ? `2d20↓(${d1},${d2})→${die}`
        : `d20(${die})`;
      firstBanner = `🎲 ${rollNote}+${baseMod} = ${die + baseMod} vs AC ${ac} → ${isCrit ? '💥 CRITICAL!' : isHit ? 'HIT!' : 'MISSED'}`;

      if (isHit) {
        const mult = isCrit ? 2 : 1;
        const savage = !!caster.hasSavageAttacker && !!ability.usesWeapon;
        const alchDiceStr = caster.classId === 'alchemist' && hasAlchemicalCondition(state, target)
          ? ((caster.level || 1) >= 8 ? '2d6' : '1d6')
          : null;
        const targetHadHex = !!getCondition(target, 'hex_curse');
        let raw = 0;
        let markRolled = 0;
        let hexRolled = 0;
        let ovlRolled = 0;
        let hawkRolled = 0;
        let alchRolled = 0;
        for (let m = 0; m < mult; m++) {
          raw += rollDice(spec.dice, savage).sum;
          // v3: passive dice (Blackpowder, Starlight, Harvest, etc.) and
          // the doubled firearm dice from Big Guns.
          if (spec.passiveDice) raw += rollDice(spec.passiveDice, savage).sum;
          if (doubleFirearm) raw += rollDice(spec.dice, savage).sum;
          if (spec.bonusDice) raw += rollDice(spec.bonusDice, savage).sum;
          if (spec.elemDice) raw += rollDice(spec.elemDice).sum;
          if (spec.casterMilestoneDice && (ability.isSpellAttack || ability.isEldritchBlast)) {
            raw += rollDice(spec.casterMilestoneDice).sum;
          }
          if (wasHawkeye && spec.isRanged && b === 0) {
            const hwr = rollDice('1d8').sum;
            raw += hwr;
            hawkRolled += hwr;
          }
          if (hadOverload && b === 0) {
            const orv = rollDice('1d8').sum;
            raw += orv;
            ovlRolled += orv;
          }
          if (alchDiceStr && (ability.isSpellAttack || ability.isEldritchBlast)) {
            const alr = rollDice(alchDiceStr).sum;
            raw += alr;
            alchRolled += alr;
          }
          if (spec.markDice) {
            const mr = rollDice(spec.markDice).sum;
            raw += mr;
            markRolled += mr;
          }
          if (spec.hexDice) {
            const hr = rollDice(spec.hexDice).sum;
            raw += hr;
            hexRolled += hr;
          }
          if (spec.warlordFuryDice) raw += rollDice(spec.warlordFuryDice).sum;
          if (spec.oppHunterDice) raw += rollDice(spec.oppHunterDice).sum;
          if (caster.hasElementalAdept && (ability.isEldritchBlast || ability.isSpellAttack)) raw += rollDice('1d6').sum;
        }
        if (isCrit && caster.classId === 'barbaro' && (caster.level || 1) >= 8) {
          raw += rollDice('1d10', savage).sum;
        }
        if (isCrit && caster.featsList?.includes('race_orc_quebra_ossos')) {
          raw += rollDice('1d8', savage).sum;
        }
        if (isCrit && caster.hasGWM && caster.team === 'heroes') {
          caster.freeExtraAttacks = Math.max(caster.freeExtraAttacks || 0, 1);
        }

        const bonusNotes = [];
        if (spec.sneakDice && !caster.usedSneakThisTurn) {
          caster.usedSneakThisTurn = true;
          const snk = rollDice(spec.sneakDice).sum * mult;
          raw += snk;
          bonusNotes.push(`🗡️ Sneak +${snk}`);
        }
        if (hawkRolled > 0) bonusNotes.push(`🎯 Mira +${hawkRolled}`);
        if (alchRolled > 0) bonusNotes.push(`⚡ Alchemical Reaction +${alchRolled}`);
        if (hexRolled > 0) bonusNotes.push(`🔮 Hex +${hexRolled}`);
        if (markRolled > 0) bonusNotes.push(`🎯 Marca +${markRolled}`);
        if (ovlRolled > 0) bonusNotes.push(`🐺 Faro +${ovlRolled}`);
        const bonusTagStr = bonusNotes.length ? ` [${bonusNotes.join(' • ')}!]` : '';

        raw += spec.mod;
        if (spec.halfDamage) raw = Math.max(1, Math.floor(raw * 0.5));

        // --- v3: marked detonation and rage bonus ---
        const markedCond = getCondition(target, 'marked');
        if (markedCond && (!markedCond.appliedByUid || markedCond.appliedByUid !== caster.uid)) {
          const det = rollDice('1d6').sum;
          raw += det;
          target.conditions = target.conditions.filter(c => c.id !== 'marked');
          bonusNotes.push(`🎯 Mark detonates +${det}`);
        }
        if ((caster.rageBonus || 0) > 0) {
          raw += caster.rageBonus;
          bonusNotes.push(`💢 Rage +${caster.rageBonus}`);
        }
        // --- v3 real-data damage bonuses ---
        if ((caster._mutationCharges || 0) > 0) {
          raw += caster._mutationCharges;
          bonusNotes.push(`🧬 Mutation +${caster._mutationCharges}`);
          caster._mutationCharges = 0;
        }
        if ((caster._feastDamage || 0) > 0) { raw += caster._feastDamage; bonusNotes.push(`🍖 Feast +${caster._feastDamage}`); }
        if ((caster._feralDamage || 0) > 0) { raw += caster._feralDamage; bonusNotes.push(`🐺 Feral +${caster._feralDamage}`); }
        if (caster._overclockDamageDice) {
          const ov = rollDice(caster._overclockDamageDice).sum;
          raw += ov; bonusNotes.push(`⚡ Overclock +${ov}`);
        }
        if (caster._beastkinAdaptation === 'claws') {
          const cl = rollDice('1d4').sum;
          raw += cl; bonusNotes.push(`🦁 Claws +${cl}`);
        }
        if (wasStealthed && hasTreeRule(caster, 'hidden_attacks_plus_1d6_and_push_1')) {
          const hd = rollDice('1d6').sum;
          raw += hd; bonusNotes.push(`🌑 Hidden +${hd}`);
        }
        if (state.units.some(u => u.team === caster.team && u.uid !== caster.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, caster) <= 5 && hasTreeRule(u, 'aura_allies_plus2_damage_on_assault'))) {
          raw += 2; bonusNotes.push('🚩 Doctrine +2');
        }
        if ((caster.walkedThisTurn || 0) >= 3 && state.units.some(u => u.team === caster.team && !u.dead && !u.knockedOut && u._warDoctrine === 'assault')) {
          raw += 1; bonusNotes.push('🚩 Assault +1');
        }
        // v3 Warlord doctrine Hunt: allies deal +1d4 to Exposed enemies.
        if (getCondition(target, 'exposed') && state.units.some(u => u.team === caster.team && !u.dead && !u.knockedOut && u._warDoctrine === 'hunt')) {
          const hd = rollDice('1d4').sum;
          raw += hd; bonusNotes.push(`🚩 Hunt +${hd}`);
        }
        caster.attacksMade = (caster.attacksMade || 0) + 1;

        const targetWasAlive = !target.dead && !target.knockedOut;
        const res = applyDamageToUnit(state, target, raw, { attacker: caster, damageType: getWeaponDamageType(caster, ability), isSpell: !!(ability.isSpellAttack || ability.isEldritchBlast), vfxEvents });
        // v3 Warlord tree Death Sentence (once_per_arena_mark_auto_crit):
        // the first enemy you damage each arena is marked — all attacks
        // against it automatically Crit until your next turn.
        if (hasTreeRule(caster, 'once_per_arena_mark_auto_crit') && !caster._markAutoCritUsed && !target.knockedOut && !target.dead) {
          caster._markAutoCritUsed = true;
          target._markedAutoCrit = true;
          state.logs.push(`💀 Death Sentence! ${target.name} is marked — all attacks against it automatically Crit until ${caster.name}'s next turn!`);
        }
        state.logs.push(`${isCrit ? '💥 CRITICAL!' : '⚔️'} ${caster.name} → ${ability.name} on ${target.name} (${rollNote}+${baseMod} vs AC ${ac})${threatLog}: ${res.dealt} damage!${bonusTagStr}`);
        vfxEvents.push({
          type: isCrit ? 'crit' : 'hit',
          q: target.q,
          r: target.r,
          text: isCrit ? `CRÍTICO -${res.dealt}!` : `-${res.dealt}`,
          color: isCrit ? '#fde047' : '#f87171'
        });
        impacts.push({ uid: target.uid, q: target.q, r: target.r, isHit: true, isCrit });
        // --- v3 real-data hit hooks (mechanics / tree rules) ---
        if (res.dealt > 0 && !caster.knockedOut) {
          if (caster._wingedReady) {
            caster._wingedReady = false;
            if (!target.knockedOut) pushTargetBackward(state, caster, target, 1, vfxEvents);
          }
          if (wasStealthed && hasTreeRule(caster, 'hidden_attacks_plus_1d6_and_push_1') && !target.knockedOut) {
            pushTargetBackward(state, caster, target, 1, vfxEvents);
          }
          // v3 generic passive hit hooks (class/enemy passive effects).
          for (const eff of passiveEffectsOfType(caster, 'shield_on_hit_vs_condition')) {
            if ((eff.conditions || []).some(c => passiveConditionMet(state, caster, target, c))) {
              caster.shield = Math.max(caster.shield || 0, eff.shieldFlat || 0);
              vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${eff.shieldFlat || 0}🛡️ SPOILS!`, color: '#fde047' });
            }
          }
          for (const eff of passiveEffectsOfType(caster, 'lifesteal_on_hit')) {
            const afflicted = (eff.afflictedConditions || []).some(c => getCondition(target, c));
            const healAmt = afflicted && eff.healFlatVsAfflicted !== undefined ? eff.healFlatVsAfflicted : (eff.healFlat || 0);
            if (healAmt > 0) {
              const lh = healUnit(state, caster, healAmt);
              if (lh > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${lh} SANGUINE!`, color: '#22c55e' });
            }
          }
          for (const eff of passiveEffectsOfType(caster, 'leech_on_hit_vs_condition')) {
            if ((eff.conditions || []).some(c => getCondition(target, c))) {
              const lh = healUnit(state, caster, eff.healFlat || 0);
              if (lh > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${lh} FEAST!`, color: '#22c55e' });
            }
          }
          // Ghoulkin lineage leechOnAfflicted (stat_modifiers): heal on
          // hits vs Bleeding/Poisoned/Hexed targets.
          const ghoulLeech = statModValue(caster, 'leechOnAfflicted');
          if (ghoulLeech && (getCondition(target, 'bleeding') || getCondition(target, 'poisoned') || getCondition(target, 'hex_curse') || getCondition(target, 'hexed'))) {
            const lh = healUnit(state, caster, ghoulLeech);
            if (lh > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${lh} FEAST!`, color: '#22c55e' });
          }
          // v3 Stalker tree once_per_arena_poison_burst_2: the first
          // weapon hit poisons every enemy within 2 hexes of the target.
          if (hasTreeRule(caster, 'once_per_arena_poison_burst_2') && (ability.usesWeapon || ability.isBasicAttack || ability.isOffhandStrike) && !caster._poisonBurstUsed) {
            caster._poisonBurstUsed = true;
            for (const u of state.units.filter(u => u.team !== caster.team && !u.dead && !u.knockedOut && Hex.hexDistance(u, target) <= 2)) {
              addOrRefreshCondition(u, { id: 'poisoned', duration: 2 });
            }
            state.logs.push(`☠️ Poison Burst! ${caster.name}'s strike poisoned every enemy within 2 hexes of ${target.name}!`);
          }
          if (hasTreeRule(caster, 'spell_attacks_heal_25_percent') && (ability.isSpellAttack || ability.isEldritchBlast)) {
            const sh = healUnit(state, caster, Math.max(1, Math.floor(res.dealt * 0.25)));
            if (sh > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${sh} SPELL DRAIN`, color: '#22c55e' });
          }
          // v3 mechanics on a hit: slipstream free move, ascended illumination.
          if (hasMechanic(caster, 'scout_slipstream') && !caster._slipstreamUsedThisTurn) {
            caster._slipstreamUsedThisTurn = true;
            caster.movLeft = (caster.movLeft || 0) + 1;
            caster.maxMovThisTurn = (caster.maxMovThisTurn || 0) + 1;
          }
          if (hasMechanic(caster, 'ascended_extremists_purifying_light') && !target.knockedOut) {
            addOrRefreshCondition(target, { id: 'illuminated', duration: 2 });
          }
          dispatchMechanic(state, 'on_hit', { unit: caster, target, vfxEvents });
          if (!caster._damagedUids) caster._damagedUids = [];
          if (!caster._damagedUids.includes(target.uid)) caster._damagedUids.push(target.uid);
        }

        // Mecânicas Passivas Exclusivas ao Acertar:
        // 1) Warrior: regenerates +3 Guard (+5 at Lv 8!) on every melee hit!
        if (caster.classId === 'warrior' && !spec.isRanged && caster.maxPhalanxWard > 0) {
          const capWard = Math.max(caster.shield || 0, caster.maxPhalanxWard);
          const beforeSh = caster.shield || 0;
          const gainW = (caster.level || 1) >= 8 ? 5 : 3;
          caster.shield = Math.min(capWard, beforeSh + gainW);
          if (caster.shield > beforeSh) {
            vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${caster.shield - beforeSh}🛡️ GUARD`, color: '#38bdf8' });
          }
        }
        // 2) Barbarian: heals 4 + CON + Level÷3 on a Crit (if it has not just healed from a kill) + Drain!
        if (isCrit && caster.classId === 'barbarian' && targetWasAlive && !target.dead) {
          const butcherBonus = caster.featsList?.includes('cls4_barbarian_titan') ? 5 : 0;
          const cHeal = healUnit(state, caster, 4 + butcherBonus + Math.max(0, caster.stats?.con || 0) + Math.floor((caster.level || 1) / 3));
          if (cHeal > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${cHeal} CRÍTICO!`, color: '#22c55e' });
        }
        if (isCrit && caster.featsList?.includes('race_beastkin_alpha') && !caster.knockedOut) {
          const aHeal = healUnit(state, caster, 5);
          if (aHeal > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${aHeal} ALFA!`, color: '#4ade80' });
        }
        if (caster.featsList?.includes('blood_drinker') && !caster.knockedOut && b === 0) {
          const bdHeal = healUnit(state, caster, 3);
          if (bdHeal > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${bdHeal} VIGOR`, color: '#4ade80' });
        }
        if (ability.lifeLeechPerHit && !caster.knockedOut) {
          const lHeal = healUnit(state, caster, ability.lifeLeechPerHit);
          if (lHeal > 0) vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${lHeal} DRAIN`, color: '#22c55e' });
        }
        if (ability.lifeLeechHalf && res.dealt > 0 && !caster.knockedOut) {
          const hHeal = healUnit(state, caster, Math.max(1, Math.floor(res.dealt * 0.5)));
          if (hHeal > 0) {
            state.logs.push(`🔮🩸 ${caster.name} drained +${hHeal} HP from ${target.name}!`);
            vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${hHeal} DRAIN 🔮!`, color: '#c084fc' });
          }
        }
        // v3 lifeLeechFull: heal 100% of the damage dealt.
        if (ability.lifeLeechFull && res.dealt > 0 && !caster.knockedOut) {
          const fHeal = healUnit(state, caster, res.dealt);
          if (fHeal > 0) {
            state.logs.push(`🔮🩸 ${caster.name} drained +${fHeal} HP from ${target.name}!`);
            vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${fHeal} DRAIN 🔮!`, color: '#c084fc' });
          }
        }
        // 3) Ritualist: gains +1 🔮 Dark Omen on rituals with comboGainExtra or when wounding a Hexed target!
        if (caster.maxCombo > 0 && !ability.comboCost && !gainedComboFromAttack) {
          const gainC = (ability.comboGainExtra || 0) + (!ability.comboGainExtra && targetHadHex ? 1 : 0);
          if (gainC > 0) {
            gainedComboFromAttack = true;
            caster.comboPoints = Math.min(caster.maxCombo, (caster.comboPoints || 0) + gainC);
          }
        }
        // 4) Warlord: gains +1 🚩 Morale (or +2 on Herald's Strike) + Company Shield at Lv 7!
        if (caster.maxMorale > 0 && !ability.moraleCost) {
          const gainM = 1 + (ability.moraleGainExtra || 0);
          caster.moralePoints = Math.min(caster.maxMorale, (caster.moralePoints || 0) + gainM);
        }
        if (ability.partyWardOnHit && state) {
          for (const al of state.units) {
            if (al.team === caster.team && !al.dead && !al.knockedOut) {
              al.shield = Math.max(al.shield || 0, ability.partyWardOnHit);
            }
          }
          vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `🚩 +${ability.partyWardOnHit}🛡️ GRUPO!`, color: '#fde047' });
        }

        // 5) Low-Magic Artisanal Equipment effects on Hit / Crit / Miss!
        if (!target.knockedOut) {
          if (ability.onHitCondition) addOrRefreshCondition(target, ability.onHitCondition);
          if (ability.secondaryOnHitCondition) addOrRefreshCondition(target, ability.secondaryOnHitCondition);
          if (isCrit && caster.uniqueTraits?.includes('armor_crusher')) {
            addOrRefreshCondition(target, { id: 'sundered', duration: 2 });
            vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: '🔨 MAIL-BREAKER -2 AC!', color: '#f97316' });
          }
          if (ability.isOffhandStrike && caster.uniqueTraits?.includes('hamstring_offhand')) {
            addOrRefreshCondition(target, { id: 'hamstrung', duration: 1 });
            vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: '-1 MOV!', color: '#38bdf8' });
          }
          if (ability.saveStat && ability.onFailCondition) {
            const sv = rollUnitSavingThrow(state, target, ability.saveStat, { condId: ability.onFailCondition.id, attacker: caster });
            if (sv.total < 8 + caster.prof + Math.max(caster.stats?.for || 0, caster.stats?.des || 0, caster.stats?.esp || 0)) {
              const cn = addOrRefreshCondition(target, ability.onFailCondition);
              if (cn) vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: cn.toUpperCase(), color: '#fde047' });
            }
          }
          if (ability.pushHexes || (ovlRolled > 0 && b === 0)) {
            pushTargetBackward(state, caster, target, ability.pushHexes || 1, vfxEvents);
          }
          // v3 pushTarget (Shield Bash, Concussion Shell, Crater Charge, Magnetized Slam).
          if (ability.pushTarget && !target.knockedOut) {
            pushTargetBackward(state, caster, target, ability.pushTarget, vfxEvents);
          }
          // v3 pullTarget (Lodestone Pull, Tendril Hook).
          if (ability.pullTarget && !target.knockedOut) {
            pullTargetToward(state, caster, target, ability.pullTarget, vfxEvents);
          }
          // v3 tree upgrade chainTarget (Astral Lance): a second enemy
          // within 3 hexes takes half damage.
          if (ability.chainTarget && !target.knockedOut) {
            const chain = state.units.filter(u => u.team !== caster.team && !u.dead && !u.knockedOut && u.uid !== target.uid && Hex.hexDistance(u, target) <= 3).sort((a, b) => Hex.hexDistance(target, a) - Hex.hexDistance(target, b))[0];
            if (chain) {
              const cRes = applyDamageToUnit(state, chain, Math.max(1, Math.floor(res.dealt * 0.5)), { attacker: caster, damageType: getWeaponDamageType(caster, ability), isReactionDmg: true, vfxEvents });
              state.logs.push(`⛓️ Chain! ${chain.name} took -${cRes.dealt} HP from the chained strike!`);
              vfxEvents.push({ type: 'hit', q: chain.q, r: chain.r, text: `-${cRes.dealt} CHAIN!`, color: '#f87171' });
            }
          }
          // v3 tree upgrade poisonAdjacent (Black-Lotus Assassination):
          // enemies adjacent to the target are Poisoned.
          if (ability.poisonAdjacent && !target.knockedOut) {
            for (const n of Hex.hexNeighbors(target)) {
              const u = getUnitAt(state, n.q, n.r);
              if (u && u.team !== caster.team && !u.dead && !u.knockedOut) addOrRefreshCondition(u, { id: 'poisoned', duration: 2 });
            }
          }
          // v3 tree upgrade extraEffect weaken_minus2_damage_2_turns.
          if (ability.extraEffect === 'weaken_minus2_damage_2_turns' && !target.knockedOut) {
            addOrRefreshCondition(target, { id: 'weakened', duration: 2 });
            state.logs.push(`🥀 ${target.name} is Weakened (-2 damage for 2 turns)!`);
          }
        }
      } else {
        state.logs.push(`🛡️ ${caster.name} missed ${target.name} (${rollNote}+${baseMod} < AC ${ac})${threatLog}.`);
        vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'MISSED', color: '#94a3b8' });
        // v3 tree rules: a missed melee attack lets the target move freely.
        if (Hex.hexDistance(target, caster) <= 1) {
          if (hasTreeRule(target, 'on_enemy_melee_miss_free_move_1')) { target.movLeft = (target.movLeft || 0) + 1; target.maxMovThisTurn = (target.maxMovThisTurn || 0) + 1; }
        }
        impacts.push({ uid: target.uid, q: target.q, r: target.r, isMiss: true });

        // Frontier Spiked Shield (Low-Magic: 2 piercing damage when they miss in melee)
        if (Hex.hexDistance(target, caster) <= 1 && !caster.knockedOut && target.uniqueTraits?.includes('spiked_shield')) {
          const rSpk = applyDamageToUnit(state, caster, 2, { attacker: target, damageType: 'piercing', isReactionDmg: true, vfxEvents });
          state.logs.push(`🛡️ Spiked Shield! ${caster.name} cut themself on ${target.name}'s spikes (-${rSpk.dealt} HP)!`);
          vfxEvents.push({ type: 'hit', q: caster.q, r: caster.r, text: `-${rSpk.dealt} SPIKES!`, color: '#ef4444' });
        }
        // Talent Guard Blade-Breaker (Warrior Lv 4): missing in melee suffers -2 AC!
        if (Hex.hexDistance(target, caster) <= 1 && !caster.knockedOut && target.featsList?.includes('cls4_warrior_champion')) {
          const sn = addOrRefreshCondition(caster, { id: 'sundered', duration: 2 });
          if (sn) {
            state.logs.push(`🔨 Guard Blade-Breaker! ${caster.name} opened a gap by missing ${target.name} (-2 AC)!`);
            vfxEvents.push({ type: 'hit', q: caster.q, r: caster.r, text: '🔨 -2 AC!', color: '#f97316' });
          }
        }

        // Covering Fire punishment when the attacker misses!
        if (flareReaction?.punishMissDice && !caster.knockedOut) {
          const pDmg = rollDice(flareReaction.punishMissDice).sum;
          const pRes = applyDamageToUnit(state, caster, pDmg, { attacker: target, damageType: 'piercing', isReactionDmg: true, vfxEvents });
          state.logs.push(`🟣🏹 ${flareReaction.name} punished ${caster.name}'s miss for ${pRes.dealt} damage!`);
          vfxEvents.push({ type: 'hit', q: caster.q, r: caster.r, text: `↺ COBERTURA -${pRes.dealt}`, color: '#4ade80' });
        }

        // REACTION 3: Martial Riposte (↺ counter-attacks when the enemy misses in melee!)
        if (Hex.hexDistance(target, caster) <= 1 && !target.weapon?.ranged && !caster.knockedOut) {
          const riposte = findReactionToFire(target, 'on_missed_melee', state, { attacker: caster });
          if (riposte) {
            spendReactionCost(target, riposte);
            const rd = rollD20(target.hasLucky);
            const rac = getEffectiveDefense(caster, state, target);
            if (rd === 20 || (rd !== 1 && rd + target.attackBonus >= rac)) {
              const rRaw = rollDice(target.weaponDice).sum * (rd === 20 ? 2 : 1) + (target.weaponFlat || 0) + (riposte.bonusDamageDice ? rollDice(riposte.bonusDamageDice).sum : 0);
              const rRes = applyDamageToUnit(state, caster, rRaw, { attacker: target, isReactionDmg: true, vfxEvents });
              state.logs.push(`🟣⚔️ ${riposte.name}! ${target.name} seized the miss and counter-attacked ${caster.name} (-${rRes.dealt} HP)!`);
              vfxEvents.push({ type: 'hit', q: caster.q, r: caster.r, text: `↺ RIPOSTAR -${rRes.dealt}!`, color: '#fde047' });
              impacts.push({ uid: caster.uid, q: caster.q, r: caster.r, isHit: true });
            } else {
              state.logs.push(`🟣 ${riposte.name} of ${target.name} missed ${caster.name}.`);
            }
          }
        }
      }
    }
  }
    return { paused: false, firstBanner, gainedComboFromAttack };
  }

  // Builds the ability animation payload (shared by executeAbility and the
  // Foreseen resume path, which finishes the ability after the prompt).
  function buildAbilityAnim(caster, ability, originHex, targetHex, previewHexes, vfxStyle, firstBanner, impacts, vfxEvents) {
    return {
      kind: 'ability',
      vfxStyle,
      casterUid: caster.uid,
      fromHex: originHex,
      targetHex,
      aoeHexes: previewHexes,
      bannerText: firstBanner || `${caster.name} • ${ability.name}`,
      impacts,
      vfxEvents
    };
  }

  // Resumes a paused Foreseen Paths roll. "Yes" spends 1 oracle charge and
  // re-rolls the die/save; "No" keeps the charge and the original miss/fail
  // stands. A later beam/target may pause again (the app drains in a loop).
  function resumeForeseenChoice(state, choice, selectionId, frame) {
    if (!frame) return { ok: false, reason: 'missing foreseen frame' };
    const oracle = state.units.find(u => u.uid === choice.unitUid);
    if (frame.kind === 'foreseen_attack') {
      const actx = frame.actx;
      if (selectionId === 'yes') {
        if (oracle) {
          oracle._foreseenCharges = getForeseenCharges(oracle) - 1;
          state.logs.push(`🔮 Foreseen Paths! ${oracle.name} forces a reroll of the attack!`);
        }
        actx.resumeBeam.reroll = true;
      }
      const res = runAttackTargetLoop(state, actx);
      if (res.paused) return { ok: true, needsChoicePrompt: res.choice, vfxEvents: actx.vfxEvents };
      recomputeFogOfWar(state);
      checkArenaEnd(state);
      return { ok: true, vfxEvents: actx.vfxEvents, anim: buildAbilityAnim(actx.caster, actx.ability, frame.originHex, frame.targetHex, frame.previewHexes, frame.vfxStyle, res.firstBanner, actx.impacts, actx.vfxEvents) };
    }
    if (frame.kind === 'foreseen_save') {
      const sctx = frame.sctx;
      if (selectionId === 'yes') {
        if (oracle) {
          oracle._foreseenCharges = getForeseenCharges(oracle) - 1;
          state.logs.push(`🔮 Foreseen Paths! ${oracle.name} forces a reroll of the save!`);
        }
        sctx.resumeTarget.reroll = true;
      }
      const res = runSaveTargetLoop(state, sctx);
      if (res.paused) return { ok: true, needsChoicePrompt: res.choice, vfxEvents: sctx.vfxEvents };
      finishSaveAbility(state, sctx);
      recomputeFogOfWar(state);
      checkArenaEnd(state);
      return { ok: true, vfxEvents: sctx.vfxEvents, anim: buildAbilityAnim(sctx.caster, sctx.ability, frame.originHex, frame.targetHex, frame.previewHexes, frame.vfxStyle, res.firstBanner, sctx.impacts, sctx.vfxEvents) };
    }
    return { ok: false, reason: `unknown foreseen kind "${frame.kind}"` };
  }

  function executeAbility(state, caster, ability, targetHex) {
    const check = canUseAbility(caster, ability, state);
    if (!check.ok) return { ok: false, reason: check.reason };

    const preview = getAbilityAreaPreview(state, caster, ability, targetHex);
    if (!preview.valid) return { ok: false, reason: 'Invalid target or hidden in the Fog.' };

    const originHex = { q: caster.q, r: caster.r };
    const faceDx = (targetHex.q + targetHex.r * 0.5) - (originHex.q + originHex.r * 0.5);
    if (Math.abs(faceDx) > 0.25) caster.faceLeft = faceDx < 0;
    const effCost = getEffectiveCostType(caster, ability, state);

    if (effCost === 'action') {
      if (ability.usesExtraAttack && caster.freeExtraAttacks > 0) {
        caster.freeExtraAttacks -= 1;
      } else {
        caster.actionsLeft -= 1;
        if (ability.usesExtraAttack && caster.hasExtraAttack) {
          caster.freeExtraAttacks += 1;
        }
      }
    } else if (effCost === 'bonus') {
      caster.bonusActionsLeft -= 1;
      if (ability.costType === 'action' && getCondition(caster, 'quickened')) {
        caster.conditions = caster.conditions.filter(c => c.id !== 'quickened');
      }
    }

    if (ability.movCost) caster.movLeft = Math.max(0, caster.movLeft - ability.movCost);
    const effCd = getEffectiveCooldown(caster, ability);
    if (effCd > 0) caster.cooldowns[ability.id] = effCd;
    if (ability.chargesPerArena) caster.charges[ability.id] -= 1;
    if (ability.usesSpellSlot) caster.spellSlots -= 1;
    if (ability.quiverCost) caster.quiverArrows = Math.max(0, (caster.quiverArrows || 0) - ability.quiverCost);
    if (ability.comboCost) caster.comboPoints = Math.max(0, (caster.comboPoints || 0) - ability.comboCost);
    if (ability.moraleCost) caster.moralePoints = Math.max(0, (caster.moralePoints || 0) - ability.moraleCost);
    if (ability.requiresHitTaken) caster.retaliationReady = false;
    const effHp = getAbilityHpCost(caster, ability);
    if (effHp > 0 && caster.hp > effHp) {
      caster.hp -= effHp;
    }
    // v3: top-level grantSelfTempHp (war_taunt_challenge: +6 Temp Shield).
    if (ability.grantSelfTempHp) {
      caster.shield = Math.max(caster.shield || 0, ability.grantSelfTempHp);
    }
    // v3: generic shield_on_cast passive (Oracle Weaver of Fate: +3 shield
    // when casting a non-basic, non-common ability).
    if (!ability.isBasicAttack && !ability.isCommonAction) {
      for (const eff of passiveEffectsOfType(caster, 'shield_on_cast')) {
        caster.shield = Math.max(caster.shield || 0, eff.shieldFlat || 0);
      }
    }

    if (caster.team === 'enemies') {
      caster.revealedUntilRound = state.round + 1;
      recomputeFogOfWar(state);
    }

    const vfxEvents = [];
    const impacts = [];
    const vfxStyle = ability.vfxStyle || 'slash';

    // COUNTERSPELL Reaction ↺ when an enemy casts a special ability in sight!
    if (!ability.isBasicAttack && !ability.isCommonAction && isUnitVisibleToHeroes(state, caster)) {
      const counterers = state.units.filter(
        u => u.team !== caster.team && !u.knockedOut && !u.dead && Hex.hexDistance(u, caster) <= 8
      );
      for (const reactor of counterers) {
        const cs = findReactionToFire(reactor, 'on_enemy_ability', state, { caster, ability });
        if (cs) {
          spendReactionCost(reactor, cs);
          state.logs.push(`🟣🌀 ${cs.name}! ${reactor.name} used its Reaction (↺) and NULLIFIED "${ability.name}" from ${caster.name}!`);
          vfxEvents.push({ type: 'miss', q: caster.q, r: caster.r, text: '↺ COUNTERSPELL!', color: '#c084fc' });
          return {
            ok: true,
            vfxEvents,
            anim: {
              kind: 'ability',
              vfxStyle: 'aoe_void',
              casterUid: reactor.uid,
              fromHex: { q: reactor.q, r: reactor.r },
              targetHex: originHex,
              aoeHexes: [originHex],
              bannerText: `🟣 ${reactor.name} • Counterspell nullified ${ability.name}!`,
              impacts,
              vfxEvents
            }
          };
        }
      }
    }

    if (ability.selfCondition) {
      addOrRefreshCondition(caster, ability.selfCondition);
    }

    if (ability.createSurface) {
      for (const h of preview.hexes) {
        const t = state.board.tiles.get(Hex.hexKey(h.q, h.r));
        if (t && !t.blocked) {
          t.surface = ability.createSurface;
          t.surfaceTurns = 2;
        }
      }
      const surfLabel = ability.createSurface === 'fire'
        ? '🔥 Fire Surface (burns whoever steps on it / starts a turn on it!)'
        : '❄️ Ice Surface (slip risk!)';
      state.logs.push(`⚡ ${caster.name} usou ${ability.name} → criou ${surfLabel}!`);
      recomputeFogOfWar(state);
    }

    let createdZoneId = null;
    if (ability.createZone) {
      if (!state.concentrationZones) state.concentrationZones = [];
      createdZoneId = `zone_${caster.uid}_${Date.now()}_${Math.floor(Math.random() * 999)}`;
      const hexKeys = new Set(preview.hexes.map(h => Hex.hexKey(h.q, h.r)));
      state.concentrationZones.push({
        id: createdZoneId,
        type: ability.createZone.type,
        casterUid: caster.uid,
        casterTeam: caster.team,
        damageDice: ability.createZone.damageDice || null,
        turnsLeft: ability.createZone.duration || 3,
        hexes: preview.hexes,
        hexKeys
      });
      if (ability.isConcentration) {
        startConcentration(state, caster, ability.name, { zoneId: createdZoneId });
      }
      const zm = ZONE_META[ability.createZone.type] || { icon: '✨', name: ability.name };
      state.logs.push(`${zm.icon} ${caster.name} conjured the Concentration zone "${zm.name}"!`);
      recomputeFogOfWar(state);
    }

    // 1. Controllable Companion (🐺 STRICT RULE: Limit of 1 active Summon per character!)
    if (ability.effect?.type === 'summon') {
      const summonId = ability.effect.summonId;
      // v3: summon_command maxSummons (Engineer Master Artificer: 1 turret;
      // tree second_turret_allowed raises it to 2).
      const cmdEff = passiveEffectsOfType(caster, 'summon_command').find(e => !e.summonId || e.summonId === summonId);
      const maxSummons = hasTreeRule(caster, 'second_turret_allowed') ? 2 : (cmdEff?.maxSummons || 1);
      const sameType = state.units.filter(u => u.isSummon && u.ownerUid === caster.uid && u.summonType === summonId && !u.dead);
      if (sameType.length >= maxSummons) {
        const old = sameType[0];
        old.dead = true;
        old.knockedOut = true;
        state.logs.push(`🐺 ${caster.name} dismissed ${old.name} (limit of ${maxSummons} companion${maxSummons > 1 ? 's' : ''} per character).`);
      }
      state.turnOrder = state.turnOrder.filter(u => !u.dead);

      const sumUnit = instantiateSummonUnit(state, caster, summonId, targetHex);
      state.units.push(sumUnit);
      const casterTurnIdx = state.turnOrder.findIndex(u => u.uid === caster.uid);
      if (casterTurnIdx >= 0) {
        state.turnOrder.splice(casterTurnIdx + 1, 0, sumUnit);
      } else {
        state.turnOrder.push(sumUnit);
      }

      recomputeFogOfWar(state);
      state.logs.push(`🐺 ${caster.name} summoned ${sumUnit.name} (${sumUnit.maxHp} HP, AC ${sumUnit.baseDefense}, Mov ${sumUnit.baseSpeed})!`);
      vfxEvents.push({ type: 'heal', q: targetHex.q, r: targetHex.r, text: `${sumUnit.name.toUpperCase()}!`, color: '#4ade80' });
      return {
        ok: true,
        vfxEvents,
        anim: {
          kind: 'ability',
          vfxStyle,
          casterUid: caster.uid,
          fromHex: originHex,
          targetHex,
          aoeHexes: [targetHex],
          bannerText: `🐺 Summon: ${sumUnit.name}!`,
          impacts,
          vfxEvents
        }
      };
    }

    // 2. Buffs (Shield of Faith, Haste, Blessing, Spirit Guardians, Runic Overload)
    if (ability.applyBuff) {
      const target = getUnitAt(state, targetHex.q, targetHex.r) || caster;
      const bName = addOrRefreshCondition(target, { ...ability.applyBuff, spellName: ability.name });
      // v3 race ability grave_mist: the Hidden part (its applyBuff
      // disengaged already applied above).
      if (ability.effect?.type === 'grave_mist') {
        addOrRefreshCondition(target, { id: 'stealth', duration: 2 });
        state.logs.push(`🌫️ ${caster.name} vanished into Grave Mist (Hidden)!`);
        vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: 'HIDDEN!', color: '#38bdf8' });
      }
      // v3 grant_shield on abilities that also carry applyBuff
      // (spark_alloy_aegis, oracle_blessing_threads, halo ward).
      if (ability.effect?.type === 'grant_shield' && ability.effect.shieldFlat) {
        target.shield = Math.max(target.shield || 0, ability.effect.shieldFlat);
        state.logs.push(`🛡️ ${caster.name} shielded ${target.name} (+${ability.effect.shieldFlat} Temp Shield)!`);
      }
      if (ability.applyBuff.id === 'hasted' && target.uid === caster.uid) {
        caster.actionsLeft += 1;
        caster.movLeft += 2;
        caster.maxMovThisTurn += 2;
      }
      if (ability.isConcentration) {
        startConcentration(state, caster, ability.name, { targetUids: [target.uid], condId: ability.applyBuff.id });
      }
      if (ability.applyBuff.id === 'spirit_guardians') {
        triggerSpiritGuardiansPulse(state, caster, vfxEvents, impacts);
      }
      state.logs.push(`${ability.isConcentration ? '🧠✨' : '⚙️'} ${caster.name} ativou ${bName} em ${target.name}!`);
      vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: bName.toUpperCase(), color: '#fde047' });
      checkArenaEnd(state);
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle, casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: [targetHex], bannerText: `✨ ${ability.name}`, impacts, vfxEvents } };
    }

    if (ability.applyAllyAreaBuff) {
      const buffedUids = [];
      for (const h of preview.hexes) {
        const u = getUnitAt(state, h.q, h.r);
        if (u && u.team === caster.team) {
          addOrRefreshCondition(u, { ...ability.applyAllyAreaBuff, spellName: ability.name });
          buffedUids.push(u.uid);
          vfxEvents.push({ type: 'heal', q: u.q, r: u.r, text: 'ABENÇOADO +1d4!', color: '#fde047' });
        }
      }
      if (ability.isConcentration) {
        startConcentration(state, caster, ability.name, { targetUids: buffedUids, condId: ability.applyAllyAreaBuff.id });
      }
      state.logs.push(`🌟 ${caster.name} blessed ${buffedUids.length} ally(ies) with Concentration!`);
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle, casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: preview.hexes, bannerText: `🌟 ${ability.name}`, impacts, vfxEvents } };
    }

    // 3. Aid a Downed Ally (●)
    if (ability.isHelpAction) {
      const ally = getUnitAt(state, targetHex.q, targetHex.r, true);
      if (ally) {
        healUnit(state, ally, 1, caster);
        vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: 'LEVANTADO!', color: '#4ade80' });
      }
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle: 'heal_water', casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: [targetHex], bannerText: `🤝 ${caster.name} helped ${ally?.name} up!`, impacts, vfxEvents } };
    }

    // 4. Leap / Leaf Step / Arrow-Recovering Leap / Rending Leap (▲)
    if (ability.effect?.type === 'teleport' || ability.effect?.type === 'teleport_recover_arrow' || ability.effect?.type === 'tiger_leap') {
      caster.q = targetHex.q;
      caster.r = targetHex.r;
      // v3: eff.grantTempHp on teleports (spark_polarity_shift: +6 Shield).
      if (ability.effect?.grantTempHp) {
        caster.shield = Math.max(caster.shield || 0, ability.effect.grantTempHp);
        state.logs.push(`🛡️ ${caster.name} gained +${ability.effect.grantTempHp} Temp Shield from ${ability.name}!`);
      }
      if (ability.comboGainExtra && caster.maxCombo > 0) {
        caster.comboPoints = Math.min(caster.maxCombo, (caster.comboPoints || 0) + ability.comboGainExtra);
      }
      if (ability.id === 'racial_elf_glimmer_step' && caster.featsList?.includes('race_elf_starlight')) {
        addOrRefreshCondition(caster, { id: 'stealth', duration: 2 });
        vfxEvents.push({ type: 'heal', q: targetHex.q, r: targetHex.r, text: '🌑 HIDDEN (ADVANTAGE)!', color: '#38bdf8' });
      }
      if (ability.effect.type === 'teleport_recover_arrow' && caster.maxQuiver > 0) {
        const beforeQ = caster.quiverArrows || 0;
        caster.quiverArrows = Math.min(caster.maxQuiver, beforeQ + 1);
        if (caster.quiverArrows > beforeQ) {
          vfxEvents.push({ type: 'heal', q: targetHex.q, r: targetHex.r, text: '+1 🏹 ARROW!', color: '#4ade80' });
        }
      }
      recomputeFogOfWar(state);
      const destTile = state.board.tiles.get(Hex.hexKey(targetHex.q, targetHex.r));
      applySurfaceOrHazardOnEnter(state, caster, destTile, vfxEvents);

      if (ability.effect.type === 'tiger_leap' && !caster.knockedOut) {
        for (const n of Hex.hexNeighbors(targetHex)) {
          const enemy = getUnitAt(state, n.q, n.r);
          if (enemy && enemy.team !== caster.team) {
            const raw = rollDice('1d8', caster.hasSavageAttacker).sum + (caster.stats?.for || 0) + getBerserkerBloodBonus(caster).dmg;
            const res = applyDamageToUnit(state, enemy, raw, { attacker: caster, vfxEvents });
            addOrRefreshCondition(enemy, { id: 'bleeding', duration: 2 });
            vfxEvents.push({ type: 'hit', q: enemy.q, r: enemy.r, text: `-${res.dealt} SANGRAR!`, color: '#ef4444' });
            impacts.push({ uid: enemy.uid, q: enemy.q, r: enemy.r, isHit: true });
          }
        }
      }

      state.logs.push(`💨 ${caster.name} usou ${ability.name}!`);
      checkArenaEnd(state);
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle: 'teleport', casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: [targetHex], bannerText: `💨 ${caster.name} • ${ability.name}`, impacts, vfxEvents } };
    }

    // 5. Efeitos Puros & Mecânicas Exclusivas de Classe
    if (ability.effect) {
      const eff = ability.effect;
      if (eff.type === 'dash') {
        const gain = getEffectiveSpeed(caster);
        caster.movLeft += gain;
        caster.maxMovThisTurn += gain;
        state.logs.push(`🏃 Dash (●)! ${caster.name} spent their Action to gain +${gain} hexes of movement (${caster.movLeft} hex)!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `DASH +${gain} MOV`, color: '#fde047' });
      } else if (eff.type === 'disengage') {
        addOrRefreshCondition(caster, { id: 'disengaged', duration: 1 });
        state.logs.push(`🛡️ Disengage (●)! ${caster.name} moves without provoking Opportunity Attacks (↺)!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'DISENGAGED!', color: '#38bdf8' });
      } else if (eff.type === 'cunning_dash_disengage') {
        addOrRefreshCondition(caster, { id: 'disengaged', duration: 1 });
        caster.movLeft += 2;
        caster.maxMovThisTurn += 2;
        state.logs.push(`💨 ${ability.name}! ${caster.name} disengaged (no Opportunity ↺) and gained +2 hexes of movement!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'EVASION +2 MOV!', color: '#4ade80' });
      } else if (eff.type === 'phalanx_fortify') {
        const wardMax = caster.maxPhalanxWard || (5 + (caster.level || 1));
        caster.shield = Math.max(caster.shield || 0, wardMax);
        const dc = 8 + (caster.prof || 2) + Math.max(caster.stats?.for || 0, 2);
        let scaredCount = 0;
        for (const n of Hex.hexNeighbors(originHex)) {
          const enemy = getUnitAt(state, n.q, n.r);
          if (enemy && enemy.team !== caster.team) {
            const sv = rollD20(enemy.hasLucky) + (enemy.stats?.esp || 0) + (enemy.saveBonus || 0);
            if (sv < dc) {
              addOrRefreshCondition(enemy, { id: 'frightened', duration: 1 });
              scaredCount++;
              vfxEvents.push({ type: 'hit', q: enemy.q, r: enemy.r, text: 'INTIMIDATED!', color: '#fde047' });
            }
          }
        }
        state.logs.push(`🛡️ ${ability.name}! ${caster.name} restored +${wardMax} Ward${scaredCount > 0 ? ` and frightened ${scaredCount} enemy(ies)` : ''}!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `🛡️ WARD ${wardMax}`, color: '#38bdf8' });
      } else if (eff.type === 'unbreakable_bastion') {
        caster.shield = (caster.shield || 0) + 12;
        caster.retaliationReady = true;
        addOrRefreshCondition(caster, { id: 'shield_of_faith', duration: 3 });
        state.logs.push(`🛡️✨ ${ability.name}! ${caster.name} gained +12 Guard, +2 AC and unlocked Iron Counter-Strike!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: '+12 GUARD & +2 AC!', color: '#fde047' });
      } else if (eff.type === 'hawkeye_focus') {
        addOrRefreshCondition(caster, { id: 'hawkeye', duration: 2 });
        state.logs.push(`🎯 ${ability.name}! ${caster.name}'s next shot has ADVANTAGE (2d20↑) and +1d8 damage!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: '🎯 DEADEYE!', color: '#4ade80' });
      } else if (eff.type === 'rogue_shadowstep') {
        if (caster.maxCombo > 0) caster.comboPoints = Math.min(caster.maxCombo, (caster.comboPoints || 0) + 1);
        addOrRefreshCondition(caster, { id: 'disengaged', duration: 1 });
        addOrRefreshCondition(caster, { id: 'stealth', duration: 2 });
        caster.movLeft += 1;
        caster.maxMovThisTurn += 1;
        state.logs.push(`🔮🌑 ${ability.name}! ${caster.name} gained +1 🔮 Omen, became Disengaged (+1 mov) and Hidden!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: '+1 🔮 & HIDDEN!', color: '#c084fc' });
      } else if (eff.type === 'blood_shield_frenzy') {
        const missing = Math.max(0, caster.maxHp - caster.hp);
        const gainSh = Math.max(5, Math.floor(missing * 0.5));
        caster.shield = Math.max(caster.shield || 0, gainSh);
        caster.freeExtraAttacks = (caster.freeExtraAttacks || 0) + 1;
        state.logs.push(`🩸🔥 ${ability.name}! ${caster.name} turned their wounds into +${gainSh} Shield and gained +1 Free Attack!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${gainSh} SHIELD & +1 ATK!`, color: '#f97316' });
      } else if (eff.type === 'command_ally_strike') {
        const ally = getUnitAt(state, targetHex.q, targetHex.r, false);
        if (ally && ally.team === caster.team) {
          ally.shield = Math.max(ally.shield || 0, 5);
          const allyBasic = ally.abilities.find(a => a.isBasicAttack);
          const inAllyRange = state.units
            .filter(e => e.team !== ally.team && !e.dead && !e.knockedOut && isUnitVisibleToHeroes(state, e))
            .filter(e => Hex.hexDistance(ally, e) <= (ally.weaponRange || 1) && Hex.hasLineOfSight(state.board, ally, e))
            .sort((a, b) => a.hp - b.hp);

          if (allyBasic && inAllyRange.length > 0) {
            const foe = inAllyRange[0];
            const marshalAdv = !!caster.featsList?.includes('cls4_warlord_conqueror');
            const aSpec = getAbilityRollSummarySpec(ally, allyBasic, foe, state);
            const foeAc = getEffectiveDefense(foe, state, ally);
            let d = rollD20(ally.hasLucky);
            if (marshalAdv) d = Math.max(d, rollD20(ally.hasLucky));
            const hit = d === 20 || (d !== 1 && d + aSpec.atkMod >= foeAc);
            if (hit) {
              const isCrit = d === 20 && !foe.critImmunity;
              const marshalExtra = marshalAdv ? rollDice('1d6').sum * (isCrit ? 2 : 1) : 0;
              const raw = rollDice(aSpec.dice, ally.hasSavageAttacker).sum * (isCrit ? 2 : 1) + aSpec.mod + marshalExtra;
              const rStrike = applyDamageToUnit(state, foe, raw, { attacker: ally, vfxEvents });
              state.logs.push(`🚩⚔️ CAPTAIN'S ORDER! ${ally.name} gained +5 Shield and attacked ${foe.name} immediately (-${rStrike.dealt} HP)!`);
              vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: '🚩 TO ARMS!', color: '#fde047' });
              vfxEvents.push({ type: 'hit', q: foe.q, r: foe.r, text: `-${rStrike.dealt} COMMAND!`, color: '#f87171' });
              impacts.push({ uid: foe.uid, q: foe.q, r: foe.r, isHit: true, isCrit });
            } else {
              state.logs.push(`🚩 ${caster.name} commanded ${ally.name} (+5 Shield), but the strike on ${foe.name} missed (${d}+${aSpec.atkMod} < AC ${foeAc}).`);
              vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: '+5 SHIELD!', color: '#fde047' });
              vfxEvents.push({ type: 'miss', q: foe.q, r: foe.r, text: 'MISSED', color: '#94a3b8' });
            }
          } else {
            addOrRefreshCondition(ally, { id: 'blessed', duration: 2 });
            ally.freeExtraAttacks = Math.max(ally.freeExtraAttacks || 0, 1);
            state.logs.push(`🚩 ${caster.name} inspired ${ally.name}: +5 Shield, +1d4 Blessing and +1 Extra Attack on their turn!`);
            vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: '🚩 +1 ATK NEXT TURN!', color: '#fde047' });
          }
          checkArenaEnd(state);
        }
      } else if (eff.type === 'indomitable_ward') {
        const sh = 6 + (caster.level || 1);
        caster.shield = Math.max(caster.shield || 0, sh);
        caster.conditions = caster.conditions.filter(c => !['bleeding', 'poisoned', 'frightened', 'hamstrung', 'sundered', 'hex_curse'].includes(c.id));
        state.logs.push(`🛡️ ${ability.name}! ${caster.name} gained +${sh} Temporary Shield and cleansed debuffs!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${sh} SHIELD!`, color: '#fde047' });
      } else if (eff.type === 'rage') {
        addOrRefreshCondition(caster, { id: 'raging', duration: 3 });
        state.logs.push(`💢🩸 RAGING! ${caster.name} paid in blood to enter Fury (-50% physical damage, +2 damage and +1 mov)!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'RAGING!', color: '#ef4444' });
      } else if (eff.type === 'armor_agathys' || eff.type === 'agathys_pact') {
        const sh = eff.type === 'agathys_pact' ? 10 + (caster.level || 1) : 6 + 2 * (caster.level || 1);
        caster.shield = Math.max(caster.shield || 0, sh);
        addOrRefreshCondition(caster, { id: 'agathys', duration: 3 });
        state.logs.push(`🌑 ${ability.name}! ${caster.name} gained +${sh} retaliatory Shadow Shield (2d6 shadow on melee attackers)!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${sh} MANTO SOMBRIO!`, color: '#c084fc' });
      } else if (eff.type === 'action_surge') {
        caster.actionsLeft += 1;
        state.logs.push(`⚡ ACTION SURGE! ${caster.name} gained +1 Action (🟢 ●) this turn!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: '+1 ACTION ●!', color: '#4ade80' });
      } else if (eff.type === 'quicken_spell') {
        addOrRefreshCondition(caster, { id: 'quickened', duration: 1 });
        state.logs.push(`⚡ Quickened Spell! ${caster.name}'s next spell will cost a Bonus Action (🟠 ▲)!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'QUICKENED SPELL!', color: '#fde047' });
      } else if (eff.type === 'hide_stealth') {
        if (isThreatenedInMelee(state, caster)) {
          state.logs.push(`👁️ ${caster.name} tried to Hide, but is ⚠️ Threatened in melee!`);
          vfxEvents.push({ type: 'miss', q: caster.q, r: caster.r, text: 'THREATENED!', color: '#f87171' });
        } else {
          addOrRefreshCondition(caster, { id: 'stealth', duration: 2 });
          state.logs.push(`🌑 ${caster.name} hid in the shadows (next attack has ADVANTAGE 2d20↑)!`);
          vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'HIDDEN (ADVANTAGE)', color: '#38bdf8' });
        }
      } else if (eff.type === 'heal_and_ward') {
        const target = getUnitAt(state, targetHex.q, targetHex.r, true) || caster;
        const rolled = rollDice(eff.healDice || '1d4');
        const healed = healUnit(state, target, rolled.sum + (caster.stats?.esp || 2), caster);
        const ward = eff.wardAmount || 4;
        target.shield = Math.max(target.shield || 0, ward);
        target.conditions = target.conditions.filter(c => c.id !== 'sundered');
        state.logs.push(`✨ ${caster.name} healed ${target.name} on the front line (+${healed} HP and +${ward} Shield)!`);
        vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `+${healed} HP & +${ward}🛡️`, color: '#fde047' });
      } else if (eff.type === 'heal') {
        const target = getUnitAt(state, targetHex.q, targetHex.r, true) || caster;
        const wasDowned = target.knockedOut;
        const spec = getAbilityRollSummarySpec(caster, ability);
        const rolled = rollDice(spec.dice);
        const healed = healUnit(state, target, rolled.sum + spec.mod, caster);
        target.conditions = target.conditions.filter(c => !['bleeding', 'frightened'].includes(c.id));
        // v3: eff.grantTempHp (eng_field_patch, warlord_rally_horn,
        // flesh_mutate_carapace) and cleanseOneCondition (rally_beacon:
        // remove one debuff from the healed target).
        if (eff.grantTempHp) target.shield = Math.max(target.shield || 0, eff.grantTempHp);
        if (eff.cleanseOneCondition) {
          const debuff = target.conditions.find(c => DEBUFF_CONDITIONS.includes(c.id));
          if (debuff) {
            target.conditions = target.conditions.filter(c => c.id !== debuff.id);
            state.logs.push(`✨ ${caster.name} cleansed ${CONDITION_META[debuff.id]?.name || debuff.id} from ${target.name}!`);
          }
        }
        // v3 tree upgrade reflectMeleeDice (Spiked Carapace): melee
        // attackers take the dice back until the end of the next round.
        const reflectDice = ability.reflectMeleeDice || eff.reflectMeleeDice;
        if (reflectDice) {
          target._carapaceReflect = reflectDice;
          target._carapaceReflectUntilRound = (state.round || 1) + 1;
        }
        // v3 tree upgrade extraTargets (Field Patch): heal extra allies.
        // The caster is not an "extra ally": without excluding them, the
        // extra heal lands on the (usually full-HP) caster and no ally is
        // ever healed.
        if (ability.extraTargets) {
          const others = state.units.filter(u => u.team === caster.team && !u.dead && u.uid !== target.uid && u.uid !== caster.uid && Hex.hexDistance(caster, u) <= (ability.range || 3)).slice(0, ability.extraTargets);
          for (const other of others) healUnit(state, other, rollDice(spec.dice).sum + spec.mod, caster);
        }
        state.logs.push(`🌿 ${caster.name} used ${ability.name} on ${target.name}: +${healed} HP!`);
        vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `+${healed} HP`, color: '#22c55e' });
      } else if (eff.type === 'mass_heal') {
        const spec = getAbilityRollSummarySpec(caster, ability);
        for (const ally of state.units) {
          if (ally.team === caster.team && !ally.dead) {
            const healed = healUnit(state, ally, rollDice(spec.dice).sum + spec.mod, caster);
            if (healed > 0) vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: `+${healed} HP`, color: '#22c55e' });
          }
        }
        state.logs.push(`🌟 ${caster.name} healed the whole party with ${ability.name}!`);
      } else if (eff.type === 'commander_strike') {
        const ally = getUnitAt(state, targetHex.q, targetHex.r, false);
        if (ally && ally.team === caster.team) {
          const allyBasic = ally.abilities.find(a => a.isBasicAttack);
          const inAllyRange = state.units
            .filter(e => e.team !== ally.team && !e.dead && !e.knockedOut && isUnitVisibleToHeroes(state, e))
            .filter(e => Hex.hexDistance(ally, e) <= (ally.weaponRange || 1) && Hex.hasLineOfSight(state.board, ally, e))
            .sort((a, b) => a.hp - b.hp);
          if (allyBasic && inAllyRange.length > 0) {
            const foe = inAllyRange[0];
            const aSpec = getAbilityRollSummarySpec(ally, allyBasic, foe, state);
            const foeAc = getEffectiveDefense(foe, state, ally);
            // v3 tree upgrade forceAdvantage: roll 2, take the max.
            let d = rollD20(ally.hasLucky);
            if (ability.forceAdvantage || eff.forceAdvantage) d = Math.max(d, rollD20(ally.hasLucky));
            const hit = d === 20 || (d !== 1 && d + aSpec.atkMod >= foeAc);
            if (hit) {
              const isCrit = d === 20 && !foe.critImmunity;
              const bonus = rollDice(eff.bonusDice || '1d6').sum * (isCrit ? 2 : 1);
              const raw = rollDice(aSpec.dice, ally.hasSavageAttacker).sum * (isCrit ? 2 : 1) + aSpec.mod + bonus;
              const rStrike = applyDamageToUnit(state, foe, raw, { attacker: ally, vfxEvents });
              state.logs.push(`🚩⚔️ COMMAND! ${ally.name} struck ${foe.name} on ${caster.name}'s order (-${rStrike.dealt} HP)!`);
              vfxEvents.push({ type: 'hit', q: foe.q, r: foe.r, text: `-${rStrike.dealt} COMMAND!`, color: '#f87171' });
              impacts.push({ uid: foe.uid, q: foe.q, r: foe.r, isHit: true, isCrit });
            } else {
              state.logs.push(`🚩 ${caster.name} ordered ${ally.name} to strike, but the blow missed ${foe.name} (${d}+${aSpec.atkMod} < AC ${foeAc}).`);
              vfxEvents.push({ type: 'miss', q: foe.q, r: foe.r, text: 'MISSED', color: '#94a3b8' });
            }
            // v3 Warlord tree commands_affect_2_allies: a second ally
            // strikes too (nearest other ally with a basic attack in range).
            if (hasTreeRule(caster, 'commands_affect_2_allies')) {
              const ally2 = state.units.filter(u => u.team === caster.team && u.uid !== ally.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, caster) <= (ability.range || 5)).sort((a, b) => Hex.hexDistance(a, foe) - Hex.hexDistance(b, foe))[0];
              const ally2Basic = ally2?.abilities.find(a => a.isBasicAttack);
              if (ally2 && ally2Basic && Hex.hexDistance(ally2, foe) <= (ally2.weaponRange || 1)) {
                const a2Spec = getAbilityRollSummarySpec(ally2, ally2Basic, foe, state);
                let d2 = rollD20(ally2.hasLucky);
                if (ability.forceAdvantage || eff.forceAdvantage) d2 = Math.max(d2, rollD20(ally2.hasLucky));
                const hit2 = d2 === 20 || (d2 !== 1 && d2 + a2Spec.atkMod >= foeAc);
                if (hit2) {
                  const isCrit2 = d2 === 20 && !foe.critImmunity;
                  const raw2 = rollDice(a2Spec.dice, ally2.hasSavageAttacker).sum * (isCrit2 ? 2 : 1) + a2Spec.mod + rollDice(eff.bonusDice || '1d6').sum * (isCrit2 ? 2 : 1);
                  const r2 = applyDamageToUnit(state, foe, raw2, { attacker: ally2, vfxEvents });
                  state.logs.push(`🚩⚔️ COMMAND! ${ally2.name} also struck ${foe.name} on ${caster.name}'s order (-${r2.dealt} HP)!`);
                  vfxEvents.push({ type: 'hit', q: foe.q, r: foe.r, text: `-${r2.dealt} COMMAND!`, color: '#f87171' });
                  impacts.push({ uid: foe.uid, q: foe.q, r: foe.r, isHit: true, isCrit: isCrit2 });
                } else {
                  state.logs.push(`🚩 ${caster.name} ordered ${ally2.name} to strike, but the blow missed ${foe.name}.`);
                }
              }
            }
          } else {
            addOrRefreshCondition(ally, { id: 'blessed', duration: 2 });
            ally.freeExtraAttacks = Math.max(ally.freeExtraAttacks || 0, 1);
            state.logs.push(`🚩 ${caster.name} inspired ${ally.name}: +1d4 Blessing and +1 Extra Attack on their turn!`);
            vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: '🚩 +1 ATTACK NEXT TURN!', color: '#fde047' });
          }
          checkArenaEnd(state);
        }
      } else if (eff.type === 'mass_heal_and_haste') {
        const healMod = caster.stats?.esp || 0;
        for (const ally of state.units) {
          if (ally.team === caster.team && !ally.dead) {
            const healed = healUnit(state, ally, rollDice(eff.healDice || '2d6').sum + healMod, caster);
            if (healed > 0) vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: `+${healed} HP`, color: '#22c55e' });
          }
        }
        // v3 tree upgrade grantAllyHaste: haste EVERY ally, not just self.
        if (ability.grantAllyHaste) {
          for (const ally of state.units) if (ally.team === caster.team && !ally.dead) addOrRefreshCondition(ally, { id: 'hasted', duration: 2 });
        } else {
          addOrRefreshCondition(caster, { id: 'hasted', duration: 2 });
        }
        state.logs.push(`⚡ ${caster.name} rallied the party with ${ability.name}: healed allies and gained Haste!`);
      } else if (eff.type === 'werebeast_form') {
        const sh = 8 + (caster.level || 1);
        caster.shield = Math.max(caster.shield || 0, sh);
        addOrRefreshCondition(caster, { id: 'shield_of_faith', duration: 3 });
        addOrRefreshCondition(caster, { id: 'raging', duration: 3 });
        caster.movLeft += 1;
        caster.maxMovThisTurn += 1;
        state.logs.push(`🐺 ${caster.name} shifted into Were-Beast form: +${sh} Temp HP, +2 AC, Fury and +1 movement for 3 turns!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'WERE-BEAST FORM!', color: '#f97316' });
      } else if (eff.type === 'heal_and_action_surge') {
        const healed = healUnit(state, caster, eff.healFlat || 14, caster);
        caster.shield = Math.max(caster.shield || 0, 8);
        caster.actionsLeft += 1;
        // v3 tree upgrade applyBuff (hasted): the surge also hastes you.
        if (ability.applyBuff) addOrRefreshCondition(caster, { ...ability.applyBuff, spellName: ability.name });
        state.logs.push(`🧬 ${caster.name} evolved with ${ability.name}: +${healed} HP, +8 Carapace Shield and +1 Action!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${healed} HP & +1 ACTION!`, color: '#22c55e' });
      } else if (eff.type === 'party_mass_heal') {
        const healMod = caster.stats?.esp || 0;
        for (const ally of state.units) {
          if (ally.team === caster.team && !ally.dead) {
            const healed = healUnit(state, ally, rollDice(eff.healDice || '2d8').sum + healMod, caster);
            if (healed > 0) {
              ally.shield = Math.max(ally.shield || 0, eff.grantTempHp || 6);
              vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: `+${healed} HP`, color: '#22c55e' });
            }
          }
        }
        // v3 tree upgrade grantAllyHaste: haste EVERY ally it heals.
        if (ability.grantAllyHaste) {
          for (const ally of state.units) if (ally.team === caster.team && !ally.dead) addOrRefreshCondition(ally, { id: 'hasted', duration: 2 });
        }
        state.logs.push(`🌟 ${caster.name} renewed the whole party with ${ability.name}!`);
      } else if (eff.type === 'teleport_and_hide') {
        if (!getUnitAt(state, targetHex.q, targetHex.r, true)) {
          caster.q = targetHex.q;
          caster.r = targetHex.r;
          recomputeFogOfWar(state);
        }
        addOrRefreshCondition(caster, { id: 'disengaged', duration: 1 });
        addOrRefreshCondition(caster, { id: 'stealth', duration: 2 });
        state.logs.push(`🌑 ${caster.name} slipped away with ${ability.name} and vanished into Stealth!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'HIDDEN (ADVANTAGE)', color: '#38bdf8' });
      } else if (eff.type === 'leap_strike') {
        const target = getUnitAt(state, targetHex.q, targetHex.r);
        if (target && target.team !== caster.team) {
          let dest = null;
          for (const n of Hex.hexNeighbors(target)) {
            const t = state.board.tiles.get(Hex.hexKey(n.q, n.r));
            if (t && !t.blocked && !getUnitAt(state, n.q, n.r, true)) {
              if (!dest || Hex.hexDistance(caster, n) < Hex.hexDistance(caster, dest)) dest = n;
            }
          }
          if (dest) {
            caster.q = dest.q;
            caster.r = dest.r;
            recomputeFogOfWar(state);
          }
          const basic = caster.abilities.find(a => a.isBasicAttack);
          const spec = basic ? getAbilityRollSummarySpec(caster, basic, target, state) : { dice: '1d8', mod: caster.stats?.for || 0, atkMod: caster.attackBonus };
          let d = rollD20(caster.hasLucky);
          if (eff.forceAdvantage) d = Math.max(d, rollD20(caster.hasLucky));
          const foeAc = getEffectiveDefense(target, state, caster);
          const hit = d === 20 || (d !== 1 && d + spec.atkMod >= foeAc);
          if (hit) {
            const isCrit = d === 20 && !target.critImmunity;
            const raw = rollDice(spec.dice, caster.hasSavageAttacker).sum * (isCrit ? 2 : 1) + spec.mod + rollDice(eff.bonusDice || '1d6').sum * (isCrit ? 2 : 1);
            const rHit = applyDamageToUnit(state, target, raw, { attacker: caster, damageType: 'radiant', vfxEvents });
            if (eff.knockProne) addOrRefreshCondition(target, { id: 'prone', duration: 1 });
            state.logs.push(`💥 ${caster.name} crashed down on ${target.name} with ${ability.name} (-${rHit.dealt} HP${eff.knockProne ? ', knocked Prone' : ''})!`);
            vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: `-${rHit.dealt} LEAP!`, color: '#fde047' });
            impacts.push({ uid: target.uid, q: target.q, r: target.r, isHit: true, isCrit });
          } else {
            state.logs.push(`💨 ${caster.name}'s ${ability.name} missed ${target.name} (${d}+${spec.atkMod} < AC ${foeAc}).`);
            vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'MISSED', color: '#94a3b8' });
            impacts.push({ uid: target.uid, q: target.q, r: target.r, isMiss: true });
          }
          checkArenaEnd(state);
        }
      } else if (eff.type === 'woodfolk_camouflage') {
        addOrRefreshCondition(caster, { id: 'disengaged', duration: 1 });
        addOrRefreshCondition(caster, { id: 'stealth', duration: 2 });
        const sh = eff.grantTempHp || 4;
        caster.shield = Math.max(caster.shield || 0, sh);
        state.logs.push(`🍃 ${caster.name} blended into the surroundings with ${ability.name}: Hidden, Disengaged and +${sh} Shield!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'CAMOUFLAGED!', color: '#4ade80' });
      } else if (eff.type === 'second_wind') {
        const healed = healUnit(state, caster, rollDice('1d10').sum + (caster.stats?.esp || 0) + (caster.level || 1), caster);
        caster.shield = Math.max(caster.shield || 0, 4);
        state.logs.push(`💨 ${caster.name} drew a Second Wind: +${healed} HP and +4 Brace Shield!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${healed} HP`, color: '#22c55e' });
      } else if (eff.type === 'single_heal_and_haste') {
        const target = getUnitAt(state, targetHex.q, targetHex.r, true) || caster;
        const healed = healUnit(state, target, rollDice(eff.healDice || '3d6').sum + (caster.stats?.esp || 0), caster);
        addOrRefreshCondition(target, { id: 'hasted', duration: 2 });
        state.logs.push(`⚗️ ${caster.name} gave ${target.name} ${ability.name}: +${healed} HP and Haste!`);
        vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `+${healed} HP & HASTE!`, color: '#22c55e' });
      } else if (eff.type === 'grant_shield') {
        const target = getUnitAt(state, targetHex.q, targetHex.r, true) || caster;
        target.shield = Math.max(target.shield || 0, eff.shieldFlat || 0);
        state.logs.push(`🛡️ ${caster.name} shielded ${target.name} with ${ability.name} (+${eff.shieldFlat || 0} Temp Shield)!`);
        vfxEvents.push({ type: 'heal', q: target.q, r: target.r, text: `+${eff.shieldFlat || 0}🛡️`, color: '#38bdf8' });
      } else if (eff.type === 'adaptive_hide') {
        caster.shield = Math.max(caster.shield || 0, eff.shieldFlat || 6);
        caster._adaptiveHideArmed = true;
        caster._adaptiveHideRound = state.round || 1;
        state.logs.push(`🦎 ${caster.name} blended into the terrain with ${ability.name}: +${eff.shieldFlat || 6} Shield and resistance to the next damage type this round!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'ADAPTIVE HIDE!', color: '#4ade80' });
      } else if (eff.type === 'temporal_echo') {
        const gain = eff.bonusMovement || 3;
        caster.movLeft = (caster.movLeft || 0) + gain;
        caster.maxMovThisTurn = (caster.maxMovThisTurn || 0) + gain;
        caster._temporalEchoNoOA = true;
        state.logs.push(`⏳ ${caster.name} slipped through time with ${ability.name}: +${gain} movement, no Opportunity Attacks until end of turn!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${gain} MOV (NO OA)!`, color: '#38bdf8' });
      } else if (eff.type === 'root_swap') {
        const ally = getUnitAt(state, targetHex.q, targetHex.r, false);
        if (ally && ally.team === caster.team && ally.uid !== caster.uid) {
          const cq = caster.q, cr = caster.r;
          caster.q = ally.q; caster.r = ally.r;
          ally.q = cq; ally.r = cr;
          recomputeFogOfWar(state);
          state.logs.push(`🌿 ${caster.name} swapped places with ${ally.name} via ${ability.name}!`);
          vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'SWAPPED!', color: '#4ade80' });
        } else {
          state.logs.push(`🌿 ${caster.name} had no ally to swap with for ${ability.name}.`);
        }
      } else if (eff.type === 'sky_hook') {
        const ally = getUnitAt(state, targetHex.q, targetHex.r, false);
        if (ally && ally.team === caster.team && ally.uid !== caster.uid) {
          const pulled = pullTargetToward(state, caster, ally, eff.pullAlly || 3, vfxEvents);
          state.logs.push(`🪝 ${caster.name} pulled ${ally.name} ${pulled} hex(es) closer with ${ability.name}!`);
          vfxEvents.push({ type: 'heal', q: ally.q, r: ally.r, text: 'PULLED!', color: '#38bdf8' });
        } else {
          state.logs.push(`🪝 ${caster.name} had no ally to pull with ${ability.name}.`);
        }
      } else if (eff.type === 'grave_mist') {
        // Fallback if the applyBuff branch is ever removed: mist hides you.
        addOrRefreshCondition(caster, { id: 'disengaged', duration: 1 });
        addOrRefreshCondition(caster, { id: 'stealth', duration: 2 });
        state.logs.push(`🌫️ ${caster.name} vanished into Grave Mist (Hidden, Disengaged)!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: 'HIDDEN!', color: '#38bdf8' });
      } else if (eff.type === 'forged_overcharge') {
        const sh = 5 + (caster.level || 1);
        caster.shield = Math.max(caster.shield || 0, sh);
        addOrRefreshCondition(caster, { id: 'arcane_overload', duration: 2 });
        state.logs.push(`⚙️ ${caster.name} awakened the Memory of the Ore: +${sh} Shield and the next strike deals +1d8!`);
        vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${sh} SHIELD & +1d8!`, color: '#fde047' });
      }
      const hideInFog = caster.team === 'enemies' && !isUnitVisibleToHeroes(state, caster);
      return { ok: true, vfxEvents, anim: { kind: 'ability', hiddenInFog: hideInFog, vfxStyle, casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: [targetHex], bannerText: `✨ ${caster.name} • ${ability.name}`, impacts, vfxEvents } };
    }

    if (ability.createZone && !ability.damageDice) {
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle, casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: preview.hexes, bannerText: `🌑 ${ability.name}`, impacts, vfxEvents } };
    }

    // 6. Shove (▲)
    if (ability.isShove) {
      const target = getUnitAt(state, targetHex.q, targetHex.r);
      if (target) {
        let d = rollD20(caster.hasLucky);
        const hasAdv = !!(caster.hasTavernBrawler || getCondition(caster, 'raging'));
        if (hasAdv) d = Math.max(d, rollD20(caster.hasLucky));
        const athMod = caster.prof + Math.max(caster.stats?.for || 0, caster.stats?.des || 0) + (caster.hasTavernBrawler ? Math.max(0, caster.stats?.for || 0) : 0);
        const total = d + athMod;
        const dc = 10 + Math.max(target.stats?.for || 0, target.stats?.des || 0);
        if (total >= dc) {
          const distPush = caster.hasTavernBrawler ? 3 : 1;
          if (caster.hasTavernBrawler) {
            const bDmg = rollDice('1d6').sum + Math.max(0, caster.stats?.for || 0);
            const rB = applyDamageToUnit(state, target, bDmg, { attacker: caster, damageType: 'bludgeoning', vfxEvents });
            vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: `-${rB.dealt} BRIGÃO!`, color: '#f97316' });
          }
          state.logs.push(`🤚 Shove (${total} vs DC ${dc})! ${caster.name} hurled ${target.name} ${distPush} hex back!`);
          vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: 'SHOVED!', color: '#fde047' });
          if (!target.knockedOut) pushTargetBackward(state, caster, target, distPush, vfxEvents);
          impacts.push({ uid: target.uid, q: target.q, r: target.r, isHit: true });
        } else {
          state.logs.push(`🤚 ${target.name} resisted ${caster.name}'s Shove (${total} < DC ${dc}).`);
          vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'RESISTED', color: '#94a3b8' });
          impacts.push({ uid: target.uid, q: target.q, r: target.r, isMiss: true });
        }
      }
      checkArenaEnd(state);
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle: 'smash', casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: [targetHex], bannerText: `🤚 ${caster.name} • Shove`, impacts, vfxEvents } };
    }

    // 7. Mark / Witchcraft / Vow without a save
    if (ability.applyCondition && !ability.defenseSave && !ability.damageDice) {
      const target = getUnitAt(state, targetHex.q, targetHex.r);
      if (target) {
        const cName = addOrRefreshCondition(target, ability.applyCondition);
        const secName = ability.secondaryApplyCondition ? addOrRefreshCondition(target, ability.secondaryApplyCondition) : null;
        const appliedNames = [cName, secName].filter(Boolean);
        // v3 Stalker tree quarry_cannot_hide_or_disengage: a marked quarry
        // cannot Hide or Disengage while a stalker with the rule lives.
        if (ability.applyCondition?.id === 'hunters_mark' && caster.classId === 'stalker' && hasTreeRule(caster, 'quarry_cannot_hide_or_disengage')) {
          target._quarryLocked = true;
        }
        if (ability.comboGainExtra && caster.maxCombo > 0) {
          caster.comboPoints = Math.min(caster.maxCombo, (caster.comboPoints || 0) + ability.comboGainExtra);
          vfxEvents.push({ type: 'heal', q: caster.q, r: caster.r, text: `+${ability.comboGainExtra} 🔮 OMEN!`, color: '#c084fc' });
        }
        if (ability.isConcentration && appliedNames.length > 0) {
          startConcentration(state, caster, ability.name, { targetUids: [target.uid], condId: ability.applyCondition.id });
        }
        if (appliedNames.length > 0) {
          state.logs.push(`🔮 ${caster.name} applied ${appliedNames.join(' and ')} to ${target.name}!`);
          vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: appliedNames[0].toUpperCase(), color: '#c084fc' });
        } else {
          state.logs.push(`🛡️ ${target.name} is immune to ${ability.name}'s effect!`);
          vfxEvents.push({ type: 'miss', q: target.q, r: target.r, text: 'IMMUNE!', color: '#fde047' });
        }
      }
      return { ok: true, vfxEvents, anim: { kind: 'ability', vfxStyle, casterUid: caster.uid, fromHex: originHex, targetHex, aoeHexes: [targetHex], bannerText: `🔮 ${ability.name}`, impacts, vfxEvents } };
    }

    let hitUnits = [];
    for (const h of preview.hexes) {
      const u = getUnitAt(state, h.q, h.r);
      if (u && u.team !== caster.team) hitUnits.push(u);
    }
    if (ability.maxTargets && hitUnits.length > ability.maxTargets) {
      hitUnits = hitUnits.slice(0, ability.maxTargets);
    }
    // v3 cleaveTargets (Sweeping Steel Arc: up to N adjacent enemies).
    if (ability.cleaveTargets && hitUnits.length > 0) {
      const primary = hitUnits[0];
      const extra = state.units.filter(u => u.team !== caster.team && !u.dead && !u.knockedOut && !hitUnits.includes(u) && Hex.hexDistance(u, primary) <= 1).slice(0, Math.max(0, ability.cleaveTargets - 1));
      hitUnits = hitUnits.concat(extra);
    }
    // v3 tree upgrade extraTargets (Chrono-Stasis Bind): extra enemies in range.
    if (ability.extraTargets && (ability.defenseSave || ability.autoHit || ability.usesWeapon || ability.isSpellAttack)) {
      const extra = state.units.filter(u => u.team !== caster.team && !u.dead && !u.knockedOut && !hitUnits.includes(u) && Hex.hexDistance(caster, u) <= (ability.range || caster.weaponRange || 3)).sort((a, b) => Hex.hexDistance(caster, a) - Hex.hexDistance(caster, b)).slice(0, ability.extraTargets);
      hitUnits = hitUnits.concat(extra);
    }
    // v3 Oracle tree once_per_arena_astral_lance_burst_2: Astral Lance hits
    // every enemy within 2 hexes of the primary target, once per arena
    // (deterministic default: fires on the first Astral Lance of the arena).
    if (ability.id === 'oracle_astral_lance' && hasTreeRule(caster, 'once_per_arena_astral_lance_burst_2') && !caster._astralBurstUsed && hitUnits.length > 0) {
      caster._astralBurstUsed = true;
      const primary = hitUnits[0];
      const extra = state.units.filter(u => u.team !== caster.team && !u.dead && !u.knockedOut && !hitUnits.includes(u) && Hex.hexDistance(u, primary) <= 2);
      hitUnits = hitUnits.concat(extra);
      state.logs.push(`✨ Astral Burst! ${caster.name}'s Astral Lance burst to ${extra.length} extra enem${extra.length === 1 ? 'y' : 'ies'}!`);
    }

    let firstBanner = '';
    const hadOverload = !!getCondition(caster, 'arcane_overload');

    // 8. Automatic Damage (Zones / Ravens)
    if ((ability.autoHit || ability.autoHitZone) && hitUnits.length > 0) {
      if (hadOverload) caster.conditions = caster.conditions.filter(c => c.id !== 'arcane_overload');
      for (const target of hitUnits) {
        const extraElem = caster.hasElementalAdept ? rollDice('1d6').sum : 0;
        const warlordB = caster.featsList?.includes('warlord_fury') ? rollDice('1d8').sum : 0;
        const loreB = caster.classId === 'alchemist' && hasAlchemicalCondition(state, target) ? rollDice((caster.level || 1) >= 8 ? '2d6' : '1d6').sum : 0;
        const hexB = getCondition(target, 'hex_curse') ? rollDice('1d6').sum : 0;
        const ovlB = hadOverload ? rollDice('1d8').sum : 0;
        const rolled = rollDice(ability.damageDice);
        // v3: passive dice/flat via the spec (mod already carries damageFlat,
        // aura damage and passive flat — do not add damageFlat twice).
        const aSpec = getAbilityRollSummarySpec(caster, ability, target, state);
        const passiveB = aSpec.passiveDice ? rollDice(aSpec.passiveDice).sum : 0;
        const res = applyDamageToUnit(state, target, rolled.sum + aSpec.mod + extraElem + warlordB + loreB + hexB + ovlB + passiveB, { attacker: caster, damageType: getWeaponDamageType(caster, ability), isSpell: !!(ability.isSpellAttack || ability.isEldritchBlast), vfxEvents });
        const notes = [];
        if (hexB > 0) notes.push(`🔮 Hex +${hexB}`);
        if (ovlB > 0) notes.push(`🐺 Faro +${ovlB}`);
        firstBanner = '✨ Guaranteed Damage!';
        state.logs.push(`🦅 ${caster.name} → ${ability.name} on ${target.name}: ${res.dealt} damage!${notes.length ? ` [${notes.join(' • ')}!]` : ''}`);
        vfxEvents.push({ type: 'hit', q: target.q, r: target.r, text: `-${res.dealt}`, color: '#38bdf8' });
        impacts.push({ uid: target.uid, q: target.q, r: target.r, isHit: true });
        if (ovlB > 0 && !target.knockedOut) pushTargetBackward(state, caster, target, 1, vfxEvents);
      }
    } else if (ability.autoHitZone) {
      firstBanner = `🧠 Zona "${ability.name}" ativa!`;
    }
    // 9. Saberes, Rituais & Efeitos com Teste de Resistência
    else if (ability.defenseSave) {
      const dc = getCasterSaveDC(caster, ability);
      const spec = getAbilityRollSummarySpec(caster, ability);
      const extraElem = caster.hasElementalAdept && spec.dice ? rollDice('1d6').sum : 0;
      const warlordB = caster.featsList?.includes('warlord_fury') && spec.dice ? rollDice('1d8').sum : 0;
      const milestoneBonus = spec.casterMilestoneDice ? rollDice(spec.casterMilestoneDice).sum : 0;
      const dmgRoll = spec.dice ? rollDice(spec.dice) : null;
      const affectedUids = [];

      if (!ability.createSurface && !ability.createZone) {
        state.logs.push(`✨ ${caster.name} used ${ability.name} (${ability.defenseSave.toUpperCase()} save DC ${dc})!`);
      }

      const sctx = { caster, ability, hitUnits, dc, spec, extraElem, warlordB, milestoneBonus, dmgRoll, affectedUids, vfxEvents, impacts, firstBanner, startTarget: 0, resumeTarget: null, createdZoneId, originHex, targetHex, previewHexes: preview.hexes, vfxStyle };
      const saveRes = runSaveTargetLoop(state, sctx);
      firstBanner = saveRes.firstBanner;
      if (saveRes.paused) {
        return { ok: true, needsChoicePrompt: saveRes.choice, vfxEvents };
      }
      finishSaveAbility(state, sctx);
    }
    // 10. Rolled Attacks + REACTIONS + Exclusive Class Triggers!
    else {
      const wasStealthed = !!getCondition(caster, 'stealth');
      const wasHawkeye = !!getCondition(caster, 'hawkeye');
      if (wasStealthed) caster.conditions = caster.conditions.filter(c => c.id !== 'stealth');
      if (wasHawkeye && (caster.weapon?.ranged || caster.weaponRange > 1)) {
        caster.conditions = caster.conditions.filter(c => c.id !== 'hawkeye');
      }
      if (hadOverload) caster.conditions = caster.conditions.filter(c => c.id !== 'arcane_overload');
      let gainedComboFromAttack = false;

      const actx = { caster, ability, hitUnits, vfxEvents, impacts, wasStealthed, wasHawkeye, hadOverload, firstBanner, gainedComboFromAttack, startTarget: 0, startBeam: 0, resumeBeam: null, originHex, targetHex, previewHexes: preview.hexes, vfxStyle };
      const atkRes = runAttackTargetLoop(state, actx);
      firstBanner = atkRes.firstBanner;
      gainedComboFromAttack = atkRes.gainedComboFromAttack;
      if (atkRes.paused) {
        return { ok: true, needsChoicePrompt: atkRes.choice, vfxEvents };
      }
      recomputeFogOfWar(state);
    }

    checkArenaEnd(state);
    return {
      ok: true,
      vfxEvents,
      anim: buildAbilityAnim(caster, ability, originHex, targetHex, preview.hexes, vfxStyle, firstBanner, impacts, vfxEvents)
    };
  }

  function triggerSpiritGuardiansPulse(state, caster, vfxEvents, impacts = []) {
    if (!getCondition(caster, 'spirit_guardians') || caster.knockedOut) return;
    const dc = caster.spellSaveDC;
    for (const enemy of state.units) {
      if (enemy.team === caster.team || enemy.knockedOut || enemy.dead) continue;
      if (Hex.hexDistance(caster, enemy) <= 1) {
        const d = rollD20() + (enemy.stats?.des || 0) + (enemy.saveBonus || 0);
        const raw = rollDice('2d8').sum;
        const dmg = d < dc ? raw : Math.max(1, Math.floor(raw * 0.5));
        const res = applyDamageToUnit(state, enemy, dmg, { attacker: caster, damageType: 'cortante', vfxEvents });
        addOrRefreshCondition(enemy, { id: 'hamstrung', duration: 1 });
        state.logs.push(`⚔️ Círculo de Lanças feriu ${enemy.name} em ${res.dealt} cortante!`);
        vfxEvents.push({ type: 'hit', q: enemy.q, r: enemy.r, text: `-${res.dealt} LANÇAS`, color: '#fde047' });
        impacts.push({ uid: enemy.uid, q: enemy.q, r: enemy.r, isHit: true });
      }
    }
  }

  // Free Movement (3 hexes standard) + Opportunity Attack ↺ (melee weapons only!)
  function executeMove(state, unit, destHex) {
    if (unit.knockedOut || unit.movLeft < 1 || getCondition(unit, 'paralyzed')) return { ok: false };

    const occ = getOccupiedMap(state);
    const reachable = getBg3ReachableHexes(state, unit, occ);
    const destKey = Hex.hexKey(destHex.q, destHex.r);
    if (!reachable.has(destKey)) return { ok: false };

    const originHex = { q: unit.q, r: unit.r };
    const wasUnitVisible = isUnitVisibleToHeroes(state, unit);
    const info = reachable.get(destKey);
    const vfxEvents = [];

    const previouslySpotted = new Set(
      state.units.filter(e => e.team === 'enemies' && !e.dead && isUnitVisibleToHeroes(state, e)).map(e => e.uid)
    );

    const walkedPath = [];
    let prevStep = { q: unit.q, r: unit.r };

    for (let i = 0; i < info.path.length; i++) {
      const stepHex = info.path[i];

      // Checks Opportunity Attack ↺ (Line Guard ignores Disengage; archers do NOT grant Opportunity!)
      for (const enemy of state.units) {
        if (enemy.team === unit.team || !canMakeOpportunityAttack(enemy)) continue;
        if (doesZoneBlindHex(state, enemy.q, enemy.r) && (enemy.sightRange || 10) < 12) continue;
        // v3: Disengage fails against a Warrior's Shield Wall and against
        // enemies adjacent to an Elf (Aether Field).
        const disengageBlocked = hasMechanic(enemy, 'warrior_shield_wall') || state.units.some(u => u.team === enemy.team && u.lineageId === 'elf' && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= 1);
        if (getCondition(unit, 'disengaged') && !enemy.hasSentinel && !disengageBlocked) continue;

        const oppRange = enemy.weaponRange || 1;
        const wasInMelee = Hex.hexDistance(enemy, prevStep) <= oppRange;
        const leavesMelee = Hex.hexDistance(enemy, stepHex) > oppRange;
        if (wasInMelee && leavesMelee) {
          // v3: some tree rules let the mover ignore Opportunity Attacks.
          if (hasTreeRule(unit, 'move_through_threatened_no_opportunity')) continue;
          // v3 Aetherborn Winged Momentum: move over enemies without
          // provoking Opportunity Attacks.
          if (hasMechanic(unit, 'aetherborn_winged_momentum')) continue;
          // v3 Elf Time Slip (temporal_echo): no OA until end of turn.
          if (unit._temporalEchoNoOA) continue;
          // v3 Scout Slipstream: flanked enemies cannot OA you.
          if (hasMechanic(unit, 'scout_slipstream') && isFlanking(state, unit, enemy)) continue;
          // v3: Opportunity Attacks are reactions — heroes only strike if the
          // player pre-approved/armed it (prompt), enemies only when the AI
          // heuristic says the strike would finish the mover.
          const oppReact = findReactionToFire(enemy, 'on_enemy_leave_melee', state, { mover: unit, expectedDamage: Math.round(parseDice(enemy.weaponDice || '1d8').avg + (enemy.weaponFlat || 0)) });
          if (!oppReact) continue;
          spendReactionCost(enemy, oppReact);
          let d = rollD20(enemy.hasLucky);
          if (enemy.hasSentinel) d = Math.max(d, rollD20(enemy.hasLucky));
          const ac = getEffectiveDefense(unit, state, enemy);
          if (d === 20 || (d !== 1 && d + enemy.attackBonus >= ac)) {
            const wcExtra = enemy.hasWarCaster ? rollDice('1d6').sum : 0;
            // v3 opportunity_attack_bonus (Warrior Master-at-Arms: +1d6 and
            // halt movement on an OA hit).
            const oppBonus = passiveEffectsOfType(enemy, 'opportunity_attack_bonus')[0];
            const oppExtra = oppBonus?.bonusDice ? rollDice(oppBonus.bonusDice).sum : 0;
            const raw = rollDice(enemy.weaponDice).sum * (d === 20 ? 2 : 1) + (enemy.weaponFlat || 0) + wcExtra + oppExtra;
            const res = applyDamageToUnit(state, unit, raw, { attacker: enemy, vfxEvents });
            state.logs.push(`🟣⚡ OPPORTUNITY ATTACK ↺! ${enemy.name} punished ${unit.name}'s retreat (-${res.dealt} HP)!`);
            vfxEvents.push({ type: 'hit', q: prevStep.q, r: prevStep.r, text: `↺ OPORTUNIDADE -${res.dealt}`, color: '#c084fc' });
            if (enemy.hasSentinel || oppBonus?.haltMovement) {
              unit.movLeft = 0;
              state.logs.push(enemy.hasSentinel ? `🛑 Line Guard! ${enemy.name} completely locked ${unit.name}'s movement!` : `🛡️ Opportunity Lock! ${enemy.name} halted ${unit.name}'s movement!`);
              checkArenaEnd(state);
              return { ok: true, path: walkedPath.length ? walkedPath : [originHex], vfxEvents, anim: { kind: 'move', casterUid: unit.uid, fromHex: originHex, path: walkedPath.length ? walkedPath : [originHex], vfxEvents } };
            }
            if (unit.knockedOut) {
              checkArenaEnd(state);
              return { ok: true, path: walkedPath.length ? walkedPath : [originHex], vfxEvents, anim: { kind: 'move', casterUid: unit.uid, fromHex: originHex, path: walkedPath.length ? walkedPath : [originHex], vfxEvents } };
            }
          } else {
            state.logs.push(`🟣 Opportunity Attack ↺ from ${enemy.name} missed ${unit.name}!`);
            vfxEvents.push({ type: 'miss', q: prevStep.q, r: prevStep.r, text: '↺ MISSED', color: '#94a3b8' });
          }
        }
      }

      const stepTile = state.board.tiles.get(Hex.hexKey(stepHex.q, stepHex.r));
      const zoneSpike = state.concentrationZones?.some(z => z.type === 'spikes' && z.hexKeys.has(Hex.hexKey(stepHex.q, stepHex.r)));
      // v3 Elf Aether Field: allies within 3 hexes of an Elf ignore
      // difficult terrain.
      const stepCost = unit.ignoreDifficultTerrain || unit.hasMobile || elfAuraIgnoreTerrain(state, unit)
        ? 1
        : (stepTile?.terrain === 'rubble' || stepTile?.terrain === 'bush' || zoneSpike ? 2 : 1);

      const prevX = prevStep.q + prevStep.r * 0.5;
      const nextX = stepHex.q + stepHex.r * 0.5;
      if (Math.abs(nextX - prevX) > 0.1) unit.faceLeft = nextX < prevX;

      unit.q = stepHex.q;
      unit.r = stepHex.r;
      unit.movLeft = Math.max(0, unit.movLeft - stepCost);
      unit.walkedThisTurn = (unit.walkedThisTurn || 0) + 1;
      walkedPath.push(stepHex);
      prevStep = stepHex;

      applySurfaceOrHazardOnEnter(state, unit, stepTile, vfxEvents);
      recomputeFogOfWar(state);
      if (unit.knockedOut || (i < info.path.length - 1 && unit.movLeft <= 0)) break;

      if (unit.team === 'heroes' && i < info.path.length - 1 && !occ.has(Hex.hexKey(unit.q, unit.r))) {
        const newlySpotted = state.units.filter(
          e => e.team === 'enemies' && !e.dead && !e.knockedOut && !previouslySpotted.has(e.uid) && isUnitVisibleToHeroes(state, e)
        );
        if (newlySpotted.length > 0) {
          state.logs.push(`👁️ Ambush spotted in the Fog: ${newlySpotted.map(x => x.name).join(', ')}!`);
          vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: '👁️ ENEMY SPOTTED!', color: '#fde047' });
          break;
        }
      }
    }

    // v3 on_move mechanics / rules (stalker hidden, aetherborn ready,
    // unnatural blight).
    if (unit.walkedThisTurn >= 3) {
      if (hasMechanic(unit, 'stalker_ghost_trail') || hasTreeRule(unit, 'become_hidden_after_moving_3')) {
        addOrRefreshCondition(unit, { id: 'stealth', potency: 1, duration: 2 });
      }
      if (hasMechanic(unit, 'aetherborn_winged_momentum')) unit._wingedReady = true;
    }
    dispatchMechanic(state, 'on_move', { unit, vfxEvents });
    if (hasMechanic(unit, 'unnatural_beasts_meteor_corruption')) {
      const tile = state.board.tiles.get(Hex.hexKey(originHex.q, originHex.r));
      if (tile && !tile.blocked && tile.surface !== 'blight') { tile.surface = 'blight'; tile.surfaceTurns = 2; }
    }
    // v3 Woodfolk Sylvan Swap (choice): once per turn, when you move, the
    // PLAYER may swap places with a willing ally within 2 hexes — the
    // prompt offers each ally in range plus "No swap". Declining costs
    // nothing and the swap stays available until you move again this turn.
    if (hasMechanic(unit, 'woodfolk_sylvan_swap') && !unit._sylvanSwapUsedThisTurn) {
      const allies = state.units.filter(u => u.team === unit.team && u.uid !== unit.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= 2).sort((a, b) => Hex.hexDistance(unit, a) - Hex.hexDistance(unit, b));
      if (allies.length > 0) {
        const m = (unit.mechanics || []).find(x => x.id === 'woodfolk_sylvan_swap') || {};
        pushPendingChoice(state, {
          choiceId: 'woodfolk_sylvan_swap',
          unitUid: unit.uid, unitName: unit.name,
          title: 'Sylvan Swap',
          description: `${m.description || 'Swap places with a willing ally within 2 hexes?'} (once per turn — declining keeps the swap available until you move again this turn).`,
          options: [
            ...allies.map(a => ({ id: a.uid, name: `Swap with ${a.name}`, description: `${a.name} is ${Hex.hexDistance(unit, a)} hex${Hex.hexDistance(unit, a) === 1 ? '' : 'es'} away.` })),
            { id: 'none', name: 'No swap', description: 'Stay where you are.' },
          ],
        });
      }
    }
    // v3 Sparkbearer Magnetic Polarity (Repel): an enemy that ends its
    // movement adjacent to a sparkbearer with Repel polarity is pushed 1
    // hex away from that sparkbearer.
    if (unit.team === 'enemies' && !unit.knockedOut) {
      const repeller = state.units.find(u => u.team === 'heroes' && !u.dead && !u.knockedOut && hasMechanic(u, 'sparkbearer_magnetic_polarity') && u._polarity === 'repel' && Hex.hexDistance(u, unit) <= 1);
      if (repeller) {
        const pushed = pushTargetBackward(state, repeller, unit, 1, vfxEvents);
        if (pushed > 0) state.logs.push(`🧲 Repel! ${repeller.name}'s polarity pushed ${unit.name} 1 hex away!`);
      }
    }

    if (getCondition(unit, 'spirit_guardians') && !unit.knockedOut) {
      triggerSpiritGuardiansPulse(state, unit, vfxEvents);
    }

    const nowUnitVisible = isUnitVisibleToHeroes(state, unit);
    if (unit.team === 'heroes' || wasUnitVisible || nowUnitVisible) {
      state.logs.push(`👟 ${unit.name} moved (${unit.movLeft} hex left).`);
    }

    checkArenaEnd(state);
    return {
      ok: true,
      path: walkedPath,
      vfxEvents,
      anim: {
        kind: 'move',
        hiddenInFog: unit.team === 'enemies' && !wasUnitVisible && !nowUnitVisible,
        casterUid: unit.uid,
        fromHex: originHex,
        path: walkedPath,
        vfxEvents
      }
    };
  }

  // Tactical BG3 pathfinding: automatically routes around known hazards and flames when a safe route exists!
  function getBg3ReachableHexes(state, unit, occupiedMap) {
    const occ = occupiedMap || getOccupiedMap(state);
    const filteredOcc = new Map();
    for (const [k, u] of occ.entries()) {
      if (unit.team === 'heroes' && u.team === 'enemies' && !isUnitVisibleToHeroes(state, u)) continue;
      filteredOcc.set(k, u);
    }

    const maxMove = unit.movLeft || 0;
    if (maxMove <= 0) return new Map();
    const ignoreDiff = !!(unit.ignoreDifficultTerrain || unit.hasMobile);
    const startKey = Hex.hexKey(unit.q, unit.r);

    // Each state keeps (q, r, movCost, dangerScore, path) to never lose range and always prefer safe detours!
    const frontier = [{ q: unit.q, r: unit.r, mov: 0, score: 0, path: [] }];
    const bestMinMov = new Map([[startKey, 0]]);
    const bestSafeChoice = new Map();

    while (frontier.length > 0) {
      frontier.sort((a, b) => a.score - b.score || a.mov - b.mov);
      const cur = frontier.shift();

      for (const next of Hex.hexNeighbors(cur)) {
        const nKey = Hex.hexKey(next.q, next.r);
        const tile = state.board.tiles.get(nKey);
        if (!tile || tile.blocked) continue;

        const occUnit = filteredOcc.get(nKey);
        if (occUnit && occUnit.team !== unit.team) continue;

        const zoneSpike = state.concentrationZones?.some(z => z.type === 'spikes' && z.hexKeys.has(nKey));
        const stepMov = ignoreDiff
          ? 1
          : (tile.terrain === 'rubble' || tile.terrain === 'bush' || zoneSpike ? 2 : 1);
        const newMov = cur.mov + stepMov;
        if (newMov > maxMove) continue;

        const trapDanger = 0; // Traps removed in v2.
        const fireDanger = tile.surface === 'fire' ? 5 : 0;
        const newScore = cur.score + stepMov + trapDanger + fireDanger;

        const prevMinMov = bestMinMov.get(nKey);
        const prevSafe = bestSafeChoice.get(nKey);
        const improvesMov = prevMinMov === undefined || newMov < prevMinMov;
        const improvesSafety = !prevSafe || newScore < prevSafe.score;

        if (improvesMov || improvesSafety) {
          if (improvesMov) bestMinMov.set(nKey, newMov);
          const nextPath = [...cur.path, { q: next.q, r: next.r }];
          if (improvesSafety) {
            bestSafeChoice.set(nKey, { cost: newMov, score: newScore, path: nextPath });
          }
          frontier.push({ q: next.q, r: next.r, mov: newMov, score: newScore, path: nextPath });
        }
      }
    }

    const reachable = new Map();
    for (const [k, info] of bestSafeChoice.entries()) {
      if (k === startKey) continue;
      if (filteredOcc.has(k)) continue;
      reachable.set(k, { cost: info.cost, path: info.path });
    }
    return reachable;
  }

  function hasAnyActionOrMoveLeft(unit) {
    if (!unit || unit.knockedOut || unit.dead) return false;
    return unit.actionsLeft > 0 || unit.freeExtraAttacks > 0 || unit.bonusActionsLeft > 0 || unit.movLeft > 0;
  }

  function beginUnitTurn(state) {
    if (state.outcome) return [];
    const unit = state.turnOrder[state.turnIndex];
    if (!unit || unit.knockedOut || unit.dead) return [];

    const vfxEvents = [];
    unit.reactionAvailable = true;
    // v3: reaction recharge — 1 use per ROUND per hero (reset at round start /
    // at the start of the unit's turn), plus the reaction's own cooldown.
    unit.reactionChargesThisRound = getMaxReactionCharges(unit);
    unit.reactionUsedThisRound = false;
    unit._slipstreamUsedThisTurn = false;
    unit._sylvanSwapUsedThisTurn = false;
    // v3 Warlord Death Sentence: marks clear at the warlord's next turn.
    if (hasTreeRule(unit, 'once_per_arena_mark_auto_crit')) {
      for (const u of state.units) u._markedAutoCrit = false;
    }
    // v3 condition "overloaded": cannot use an Action next turn.
    if (getCondition(unit, 'overloaded')) {
      unit._overloadedLock = true;
      if (state) state.logs.push(`⚡ ${unit.name} is OVERLOADED and cannot use an Action this turn!`);
      unit.conditions = unit.conditions.filter(c => c.id !== 'overloaded');
    }
    unit.usedSneakThisTurn = false;
    unit.walkedThisTurn = 0;
    unit.execRingUsedThisTurn = false;
    unit.execStrideUsedThisTurn = false;
    unit.alchStaffUsedThisRound = false;
    const r1ExtraAtk =
      (state.round === 1 && unit.classId === 'scout' ? 1 : 0) +
      (state.round === 1 && unit.featsList?.includes('race_beastkin_alpha') ? 1 : 0);
    unit.freeExtraAttacks = r1ExtraAtk + (unit._pendingFreeExtraAttacks || 0);
    unit._pendingFreeExtraAttacks = 0;
    unit.conditions = unit.conditions.filter(c => c.id !== 'reckless_exposed' && c.id !== 'disengaged');

    if (state.round === 1 && unit.classId === 'scout') {
      state.logs.push(`🏹 Trail Ambush! ${unit.name} gains +1 free Basic Attack and +2 hexes of movement in Round 1!`);
    }
    if (state.round === 1 && unit.featsList?.includes('master_ambusher')) {
      state.logs.push(`⚡ Lightning Assault! ${unit.name} gains +1 extra Action (●) and +3 hexes of movement in Round 1!`);
    }

    if (getCondition(unit, 'bleeding')) {
      const res = applyDamageToUnit(state, unit, 3, { damageType: 'bleeding', vfxEvents });
      vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${res.dealt} BLEEDING`, color: '#ef4444' });
    }
    if (!unit.knockedOut && getCondition(unit, 'poisoned')) {
      const resP = applyDamageToUnit(state, unit, 2, { damageType: 'poison', vfxEvents });
      vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${resP.dealt} POISON`, color: '#22c55e' });
      // v3 tree rule: poisoned enemies take +1d4 per turn (from a rule holder).
      if (state.units.some(u => u.team !== unit.team && !u.dead && !u.knockedOut && hasTreeRule(u, 'poisoned_enemies_take_1d4_per_turn'))) {
        const resX = applyDamageToUnit(state, unit, rollDice('1d4').sum, { damageType: 'poison', vfxEvents });
        vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${resX.dealt} VENOM`, color: '#22c55e' });
      }
    }
    const curTile = state.board.tiles.get(Hex.hexKey(unit.q, unit.r));
    if (!unit.knockedOut && curTile?.surface === 'fire') {
      const res = applyDamageToUnit(state, unit, rollDice('1d4').sum, { damageType: 'fire', vfxEvents });
      vfxEvents.push({ type: 'hit', q: unit.q, r: unit.r, text: `-${res.dealt} FLAMES`, color: '#f97316' });
    }
    if (!unit.knockedOut) {
      applyZonesOnEnterOrStart(state, unit, vfxEvents);
    }
    if (!unit.knockedOut && getCondition(unit, 'spirit_guardians')) {
      triggerSpiritGuardiansPulse(state, unit, vfxEvents);
    }

    if (unit.knockedOut) {
      checkArenaEnd(state);
      return vfxEvents;
    }

    if (getCondition(unit, 'paralyzed')) {
      unit.actionsLeft = 0;
      unit.bonusActionsLeft = 0;
      unit.movLeft = 0;
      state.logs.push(`⛓️ ${unit.name} is PARALYZED and loses its turn!`);
      return vfxEvents;
    }

    const baseSpd = getEffectiveSpeed(unit);
    const r1Bonus = state.round === 1 ? (unit.round1BonusMov || 0) : 0;
    let mov = baseSpd + r1Bonus;
    if (getCondition(unit, 'prone')) {
      unit.conditions = unit.conditions.filter(c => c.id !== 'prone');
      mov = Math.max(1, Math.floor(mov * 0.5));
      state.logs.push(`⬆️ ${unit.name} stood up, spending half of their Movement!`);
    }

    if (!unit.knockedOut && (unit.regenPerTurn || 0) > 0 && unit.hp < unit.maxHp) {
      const healedR = healUnit(state, unit, unit.regenPerTurn, unit);
      if (healedR > 0) {
        state.logs.push(`🌿 ${unit.name} regenerated +${healedR} HP!`);
        vfxEvents.push({ type: 'heal', q: unit.q, r: unit.r, text: `+${healedR} REGEN`, color: '#22c55e' });
      }
    }
    const r1ExtraAction = state.round === 1 && unit.featsList?.includes('master_ambusher') ? 1 : 0;
    unit.actionsLeft = (getCondition(unit, 'hasted') ? 2 : 1) + r1ExtraAction;
    if (unit._overloadedLock) { unit.actionsLeft = 0; unit._overloadedLock = false; }
    // v3 tree rule "enemies_within_2_slowed": holders slow nearby enemies.
    if (state) {
      for (const holder of state.units) {
        if (holder.team === unit.team || holder.dead || holder.knockedOut) continue;
        if (hasTreeRule(holder, 'enemies_within_2_slowed') && Hex.hexDistance(holder, unit) <= 2) {
          addOrRefreshCondition(unit, { id: 'slowed', duration: 1 });
        }
      }
    }
    // v3 Sparkbearer tree pulled_enemies_cannot_move_next_turn.
    if (unit._cannotMoveNextTurn) {
      unit._cannotMoveNextTurn = false;
      mov = 0;
      if (state) state.logs.push(`🧲 Iron Grip! ${unit.name} cannot move this turn!`);
    }
    unit.bonusActionsLeft = 1;
    unit.movLeft = mov;
    unit.maxMovThisTurn = mov;
    // v3 mechanics on turn start — AFTER actions/movement are set, so
    // Forged Overclock's +1 bonus action and Beastkin Swift's +2 movement
    // are not overwritten (ordering bug fixed 2026-12-05).
    dispatchMechanic(state, 'on_turn_start', { unit, vfxEvents });
    // v3 choice mechanics at turn start (forged overclock, beastkin, sparkbearer).
    dispatchMechanic(state, 'on_turn_start_choice', { unit, vfxEvents });
    // v3 Oracle tree once_per_arena_extra_full_turn (pending from arena start).
    if (unit._pendingExtraTurn) {
      unit._pendingExtraTurn = false;
      unit.actionsLeft += 1;
      unit.movLeft += unit.baseSpeed;
      unit.maxMovThisTurn += unit.baseSpeed;
      if (state) state.logs.push(`⏳ Time Lord! ${unit.name} takes an additional full turn!`);
    }
    // v3 Engineer tree turret_acts_twice_per_round.
    if (unit.isSummon && unit.summonType === 'clockwork_turret') {
      const owner = state.units.find(u => u.uid === unit.ownerUid);
      if (owner && hasTreeRule(owner, 'turret_acts_twice_per_round')) unit.actionsLeft = 2;
    }
    recomputeFogOfWar(state);
    return vfxEvents;
  }

  function spawnEdgeReinforcements(state, templatesWithScale, bannerPrefix) {
    if (!templatesWithScale || templatesWithScale.length === 0) return [];
    const occ = getOccupiedMap(state);
    const heroes = state.units.filter(u => u.team === 'heroes' && !u.dead);
    const halfC = state.board.halfCols || 8;
    const halfR = state.board.halfRows || 4;

    const candidateHexes = Array.from(state.board.tiles.values())
      .filter(t => !t.blocked && !occ.has(Hex.hexKey(t.q, t.r)))
      .filter(t => {
        const isEdge = Math.abs(t.col || 0) >= halfC - 2 || Math.abs(t.r) >= halfR - 1;
        const minHeroDist = heroes.length ? Math.min(...heroes.map(h => Hex.hexDistance(t, h))) : 6;
        return isEdge && minHeroDist >= 4;
      })
      .sort((a, b) => {
        const da = heroes.length ? Math.min(...heroes.map(h => Hex.hexDistance(a, h))) : 6;
        const db = heroes.length ? Math.min(...heroes.map(h => Hex.hexDistance(b, h))) : 6;
        return db - da + (Math.random() - 0.5) * 2;
      });

    const vfx = [];
    const avgHeroX = heroes.length ? heroes.reduce((s, h) => s + (h.q + h.r * 0.5), 0) / heroes.length : 0;

    for (let i = 0; i < templatesWithScale.length && i < candidateHexes.length; i++) {
      const spec = templatesWithScale[i];
      const pos = candidateHexes[i];
      state.enemyCounter = (state.enemyCounter || 10) + 1;
      const newEnemy = instantiateEnemyForArena(spec.tpl, state.arenaLevel, state.enemyCounter, pos, !!spec.isElite, spec.hpScale || 0.8);
      newEnemy.name = `${newEnemy.name} (${bannerPrefix})`;
      newEnemy.faceLeft = avgHeroX <= (pos.q + pos.r * 0.5);
      newEnemy.initiative = Math.floor(Math.random() * 4) + 1 + (newEnemy.initiativeBonus || 0);
      newEnemy.revealedUntilRound = state.round + 1;
      state.units.push(newEnemy);
      state.turnOrder.push(newEnemy);
      vfx.push({ type: 'hit', q: pos.q, r: pos.r, text: `⚠️ ${bannerPrefix}!`, color: '#fb923c' });
    }
    recomputeFogOfWar(state);
    return vfx;
  }

  function endUnitTurn(state) {
    const unit = state.turnOrder[state.turnIndex];
    if (unit && !unit.knockedOut && !unit.dead) {
      for (const c of unit.conditions) {
        if (c.id !== 'concentrating' && c.id !== 'downed') c.duration -= 1;
      }
      unit.conditions = unit.conditions.filter(c => c.duration > 0);
      if (unit.cooldowns) {
        for (const k of Object.keys(unit.cooldowns)) {
          if (unit.cooldowns[k] > 0) unit.cooldowns[k] -= 1;
          if (unit.cooldowns[k] <= 0) delete unit.cooldowns[k];
        }
      }
      unit.actionsLeft = 0;
      unit.bonusActionsLeft = 0;
      unit.freeExtraAttacks = 0;
      unit.movLeft = 0;
      unit._temporalEchoNoOA = false;
      unit._overclockDamageDice = null;
    }

    checkArenaEnd(state);
    if (state.outcome) return [];

    state.turnOrder = state.turnOrder.filter(u => !u.dead);
    if (state.turnIndex >= state.turnOrder.length) state.turnIndex = 0;

    const roundEvents = [];
    const startIdx = state.turnIndex;
    const total = state.turnOrder.length;
    for (let step = 1; step <= total; step++) {
      const candidateIdx = (startIdx + step) % total;
      if (candidateIdx === 0) {
        state.round += 1;
        state._reactionDeclined = {}; // v3: declined reaction prompts can be asked again next round
        for (const t of state.board.tiles.values()) {
          if (t.surfaceTurns) {
            t.surfaceTurns -= 1;
            if (t.surfaceTurns <= 0) t.surface = null;
          }
        }
        if (state.concentrationZones) {
          for (const z of state.concentrationZones) z.turnsLeft -= 1;
          state.concentrationZones = state.concentrationZones.filter(z => z.turnsLeft > 0);
        }

        // Processes Special Arena Objectives on Round turn-over!
        const obj = state.objective;
        if (obj && !state.outcome) {
          if (obj.type === 'survive') {
            if (state.round > obj.targetRounds) {
              const aliveHeroes = state.units.filter(u => u.team === 'heroes' && !u.isSummon && !u.knockedOut && !u.dead);
              if (aliveHeroes.length > 0) {
                state.outcome = 'victory';
                state.logs.push(`🏆🛡️ OBJECTIVE COMPLETE! Your company survived all ${obj.targetRounds} Rounds of the siege!`);
                return roundEvents;
              }
            } else if ((state.round === 2 || state.round === 4) && obj.reinforceSpecs?.length) {
              const aliveEnemies = state.units.filter(u => u.team === 'enemies' && !u.dead && !u.knockedOut);
              if (aliveEnemies.length < 5) {
                const reinfVfx = spawnEdgeReinforcements(state, obj.reinforceSpecs, `R${state.round}`);
                roundEvents.push(...reinfVfx);
                state.logs.push(`🛡️⚠️ Siege (Round ${state.round}/${obj.targetRounds}): Enemy reinforcements entered from the edges!`);
              }
            }
          } else if (obj.type === 'capture' && obj.hexKeys) {
            const heroesInZone = state.units.filter(
              u => u.team === 'heroes' && !u.isSummon && !u.knockedOut && !u.dead && obj.hexKeys.has(Hex.hexKey(u.q, u.r))
            );
            const enemiesInZone = state.units.filter(
              u => u.team === 'enemies' && !u.knockedOut && !u.dead && obj.hexKeys.has(Hex.hexKey(u.q, u.r))
            );
            if (heroesInZone.length > 0 && enemiesInZone.length === 0) {
              obj.progress += 1;
              state.logs.push(`🚩✨ Strategic Point held (${obj.progress}/${obj.targetProgress})!`);
              roundEvents.push({ type: 'heal', q: obj.centerHex.q, r: obj.centerHex.r, text: `🚩 CAPTURE ${obj.progress}/${obj.targetProgress}!`, color: '#fde047' });
              if (obj.progress >= obj.targetProgress) {
                state.outcome = 'victory';
                state.logs.push(`🏆🚩 OBJECTIVE COMPLETE! Your company captured the Strategic Point (${obj.targetProgress}/${obj.targetProgress})!`);
                return roundEvents;
              }
            } else if (heroesInZone.length > 0 && enemiesInZone.length > 0) {
              state.logs.push(`⚔️🚩 Strategic Point CONTESTED (${obj.progress}/${obj.targetProgress})! Drive the enemies out of the golden zone!`);
              roundEvents.push({ type: 'miss', q: obj.centerHex.q, r: obj.centerHex.r, text: '⚔️ CONTESTED!', color: '#fb923c' });
            }
          }
        }
      }
      const cand = state.turnOrder[candidateIdx];
      if (cand && !cand.knockedOut && !cand.dead) {
        state.turnIndex = candidateIdx;
        break;
      }
    }

    recomputeFogOfWar(state);
    return [...roundEvents, ...beginUnitTurn(state)];
  }

  function getUpcomingTurnQueue(state, maxEntries = 9) {
    if (!state || !state.turnOrder.length) return [];
    const activeUnits = state.turnOrder.filter(u => !u.knockedOut && !u.dead);
    if (activeUnits.length === 0) return [];

    const queue = [];
    let idx = state.turnIndex % state.turnOrder.length;
    let simRound = state.round;
    let safety = 0;
    while (queue.length < maxEntries && safety < 50) {
      safety++;
      const u = state.turnOrder[idx];
      if (u && !u.knockedOut && !u.dead && isUnitVisibleToHeroes(state, u)) {
        queue.push({ unit: u, isCurrent: idx === state.turnIndex && simRound === state.round, orderNum: queue.length + 1, round: simRound });
      }
      idx = (idx + 1) % state.turnOrder.length;
      if (idx === 0) simRound += 1;
    }
    return queue;
  }

  function checkArenaEnd(state) {
    const aliveCoreHeroes = state.units.filter(u => u.team === 'heroes' && !u.isSummon && !u.knockedOut && !u.dead);
    const aliveEnemies = state.units.filter(u => u.team === 'enemies' && !u.knockedOut && !u.dead);

    if (aliveCoreHeroes.length === 0) {
      state.outcome = 'defeat';
      return;
    }

    if (aliveEnemies.length === 0) {
      const obj = state.objective;
      // If it is a WAVES Arena, summons the next Wave immediately WITHOUT restoring heroes' HP or resources!
      if (obj && obj.type === 'waves' && obj.currentWave < obj.totalWaves) {
        obj.currentWave += 1;
        const nextWaveSpecs = obj.waveSpecs?.[obj.currentWave - 2] || [];
        spawnEdgeReinforcements(state, nextWaveSpecs, `Wave ${obj.currentWave}`);
        state.logs.push(`🌊⚔️ WAVE ${obj.currentWave}/${obj.totalWaves}! New enemies advance from the edges (no rest or healing between waves)!`);
        const stillAlive = state.units.filter(u => u.team === 'enemies' && !u.knockedOut && !u.dead);
        if (stillAlive.length > 0) return;
      }
      // If Survival before Round 4 and reinforcements are still pending, brings them early; otherwise victory!
      if (obj && obj.type === 'survive' && state.round < 4 && obj.reinforceSpecs?.length && !obj.earlyWaveSpawned) {
        obj.earlyWaveSpawned = true;
        spawnEdgeReinforcements(state, obj.reinforceSpecs, 'Reforço');
        state.logs.push(`🛡️⚔️ You wiped out the vanguard, but a wave of reinforcements appeared at the edges — hold out until Round ${obj.targetRounds}!`);
        const stillAlive = state.units.filter(u => u.team === 'enemies' && !u.knockedOut && !u.dead);
        if (stillAlive.length > 0) return;
      }
      state.outcome = 'victory';
    }
  }

  // ==================== COMPLETE MONSTER TACTICAL AI (Same ● + ▲ + ↺ Rules, Flanking, Hazards & Focus!) ====================
  function scoreHeroTargetForAI(state, enemy, hero, isRangedEnemy) {
    let sc = 0;
    const estKillThreshold = 8 + (enemy.level || 1) * 2;
    if (hero.hp <= estKillThreshold) sc += 18;
    sc += (1 - hero.hp / Math.max(1, hero.maxHp)) * 12;
    if (hero.concentration) sc += 8;
    const ac = getEffectiveDefense(hero, state, enemy);
    sc -= (ac - 14) * 1.4;
    if ((hero.shield || 0) >= 6) sc -= 4;
    const advInfo = computeAdvantageState(state, enemy, hero, isRangedEnemy);
    if (advInfo.mode === 'advantage') sc += 9;
    if (advInfo.mode === 'disadvantage') sc -= 10;
    return sc;
  }

  function performEnemySingleStep(state, enemy) {
    if (state.outcome || enemy.knockedOut || enemy.dead || getCondition(enemy, 'paralyzed')) {
      return { done: true, vfxEvents: [], anim: null };
    }

    const heroes = state.units.filter(u => u.team === 'heroes' && !u.knockedOut && !u.dead);
    if (heroes.length === 0) return { done: true, vfxEvents: [], anim: null };

    const threatened = isThreatenedInMelee(state, enemy);
    const isRangedEnemy = !!enemy.weapon?.ranged;
    const isHealer = enemy.role === 'healer';
    const sortedTargets = heroes.slice().sort(
      (a, b) => scoreHeroTargetForAI(state, enemy, b, isRangedEnemy) - scoreHeroTargetForAI(state, enemy, a, isRangedEnemy)
    );

    // v3 REACTION PROMPT GATE: before an enemy attacks (or walks out of a
    // hero's melee reach), a hero with a usable reaction is asked via the UI
    // modal ("Use <Reaction>? [Use] [Save]") instead of auto-firing. The step
    // is retried after the player answers; a declined prompt is not re-asked
    // for the same enemy/hero/reaction this round.
    {
      const prompt = checkEnemyStepReactionPrompt(state, enemy, sortedTargets);
      if (prompt) return { done: false, needsReactionPrompt: prompt, vfxEvents: [], anim: null };
    }

    // 1. TACTICAL BONUS ACTIONS (▲) — Evasion, Heal/Shield, Commands, Curses, Secondary Strikes and Shove into Hazards!
    if (enemy.bonusActionsLeft > 0) {
      if (isRangedEnemy && threatened && !getCondition(enemy, 'disengaged')) {
        const escBonus = enemy.abilities.find(a => a.costType === 'bonus' && a.onlyWhenThreatened && canUseAbility(enemy, a, state).ok);
        if (escBonus) {
          const res = executeAbility(state, enemy, escBonus, { q: enemy.q, r: enemy.r });
          if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
        }
        const shoveAb = enemy.abilities.find(a => a.isShove && canUseAbility(enemy, a, state).ok);
        const adjHero = heroes.find(h => Hex.hexDistance(enemy, h) <= 1 && !h.knockbackImmune);
        if (shoveAb && adjHero) {
          const res = executeAbility(state, enemy, shoveAb, { q: adjHero.q, r: adjHero.r });
          if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
        }
      }

      // 1b. Bonus Heal / Shield (▲) prioritizing wounded Front-Line Tanks!
      const bonusHeal = enemy.abilities.find(
        a => a.costType === 'bonus' && (a.effect?.type === 'heal' || a.effect?.type === 'heal_and_ward') && canUseAbility(enemy, a, state).ok
      );
      if (bonusHeal) {
        const woundedAlly = state.units
          .filter(u => u.team === 'enemies' && !u.dead && !u.knockedOut && u.hp / u.maxHp < 0.90 && getAbilityAreaPreview(state, enemy, bonusHeal, { q: u.q, r: u.r }).valid)
          .sort((a, b) => {
            const frontA = a.role === 'frontline' || a.role === 'brute' ? -0.18 : 0;
            const frontB = b.role === 'frontline' || b.role === 'brute' ? -0.18 : 0;
            return (a.hp / a.maxHp + frontA) - (b.hp / b.maxHp + frontB);
          })[0];
        if (woundedAlly) {
          const res = executeAbility(state, enemy, bonusHeal, { q: woundedAlly.q, r: woundedAlly.r });
          if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
        }
      }

      // 1c. Bonus Command Order (▲ e.g. Castellan commanding an ally in range!)
      const cmdBonus = enemy.abilities.find(
        a => a.costType === 'bonus' && a.effect?.type === 'command_ally_strike' && canUseAbility(enemy, a, state).ok
      );
      if (cmdBonus) {
        const readyAlly = state.units.find(
          u =>
            u.team === 'enemies' &&
            u.uid !== enemy.uid &&
            !u.dead &&
            !u.knockedOut &&
            getAbilityAreaPreview(state, enemy, cmdBonus, { q: u.q, r: u.r }).valid &&
            heroes.some(h => Hex.hexDistance(u, h) <= (u.weaponRange || 1))
        );
        if (readyAlly) {
          const res = executeAbility(state, enemy, cmdBonus, { q: readyAlly.q, r: readyAlly.r });
          if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
        }
      }

      // 1d. Buffs & Area Roars as Bonus (▲ Deadly Aim, Shield Wall, Dread Wail!)
      const bonusSelf = enemy.abilities.find(
        a =>
          a.costType === 'bonus' &&
          !a.isCommonAction &&
          !a.onlyWhenThreatened &&
          a.targetType === 'self' &&
          (!a.isConcentration || !enemy.concentration) &&
          canUseAbility(enemy, a, state).ok &&
          (!a.aoeType || heroes.some(hr => Hex.hexDistance(enemy, hr) <= (a.aoeRadius || 1)))
      );
      if (bonusSelf && Hex.hexDistance(enemy, sortedTargets[0]) <= 7) {
        const res = executeAbility(state, enemy, bonusSelf, { q: enemy.q, r: enemy.r });
        if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
      }

      // 1e. Offensive Skills / Debuffs as Bonus Action (▲ Thorn Venom, Sand in the Eyes, Prey Frenzy!)
      const bonusOff = enemy.abilities.filter(
        a => a.costType === 'bonus' && !a.isCommonAction && a.targetType === 'enemy' && canUseAbility(enemy, a, state).ok
      );
      for (const bo of bonusOff) {
        for (const h of sortedTargets) {
          if (bo.applyCondition && getCondition(h, bo.applyCondition.id)) continue;
          if (getAbilityAreaPreview(state, enemy, bo, { q: h.q, r: h.r }).valid) {
            const res = executeAbility(state, enemy, bo, { q: h.q, r: h.r });
            if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
          }
        }
      }

      // 1f. Tactical Shove (▲): throws a hero into a Hazard, Fire, Obstacle or off the Capture Point!
      const shoveAb = enemy.abilities.find(a => a.isShove && canUseAbility(enemy, a, state).ok);
      if (shoveAb && !isRangedEnemy) {
        for (const h of sortedTargets) {
          if (Hex.hexDistance(enemy, h) !== 1 || h.knockbackImmune) continue;
          const dq = Math.sign(h.q - enemy.q);
          const dr = Math.sign(h.r - enemy.r);
          const bx = h.q + dq;
          const br = h.r + dr;
          const behindTile = state.board.tiles.get(Hex.hexKey(bx, br));
          const pushOffCapture = state.objective?.type === 'capture' && state.objective.hexKeys?.has(Hex.hexKey(h.q, h.r));
          if (pushOffCapture || !behindTile || behindTile.blocked || behindTile.surface === 'fire' || behindTile.terrain === 'hazard') {
            const res = executeAbility(state, enemy, shoveAb, { q: h.q, r: h.r });
            if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
          }
        }
      }
    }

    // 2. Archer/Healer retreat when threatened!
    if (isRangedEnemy && threatened && enemy.movLeft >= 1 && (getCondition(enemy, 'disengaged') || isHealer)) {
      const occ = getOccupiedMap(state);
      const reachable = getBg3ReachableHexes(state, enemy, occ);
      let bestKite = null;
      let bestKiteScore = -Infinity;
      for (const [k] of reachable.entries()) {
        const h = Hex.parseHexKey(k);
        const minHeroDist = Math.min(...heroes.map(hr => Hex.hexDistance(h, hr)));
        if (minHeroDist >= 2 && minHeroDist <= Math.max(5, enemy.weaponRange)) {
          const t = state.board.tiles.get(k);
          const sc = minHeroDist * 3 + (t?.surface === 'fire' || t?.terrain === 'hazard' ? -15 : 0);
          if (sc > bestKiteScore) {
            bestKiteScore = sc;
            bestKite = h;
          }
        }
      }
      if (bestKite) {
        const mv = executeMove(state, enemy, bestKite);
        if (mv.ok) return { done: false, vfxEvents: mv.vfxEvents, anim: mv.anim };
      }
    }

    // 2b. HEALER PRIORITY: Uses an Action (●) to heal the front-line warriors!
    const mainHeal = enemy.abilities.find(
      a => (a.costType || 'action') === 'action' && (a.effect?.type === 'heal' || a.effect?.type === 'heal_and_ward') && canUseAbility(enemy, a, state).ok
    );
    if (mainHeal) {
      const woundedFront = state.units
        .filter(u => u.team === 'enemies' && !u.dead && !u.knockedOut && u.hp < u.maxHp - 2 && getAbilityAreaPreview(state, enemy, mainHeal, { q: u.q, r: u.r }).valid)
        .sort((a, b) => {
          const frontA = a.role === 'frontline' || a.role === 'brute' ? -0.2 : 0;
          const frontB = b.role === 'frontline' || b.role === 'brute' ? -0.2 : 0;
          return (a.hp / a.maxHp + frontA) - (b.hp / b.maxHp + frontB);
        })[0];
      if (woundedFront) {
        const res = executeAbility(state, enemy, mainHeal, { q: woundedFront.q, r: woundedFront.r });
        if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
      }
    }

    // 3. Tries an offensive Special Skill as Action (●) on the best target (or biggest AoE cluster!)
    const specials = enemy.abilities.filter(
      a => !a.isBasicAttack && !a.isCommonAction && a.effect?.type !== 'heal' && (a.costType || 'action') === 'action' && canUseAbility(enemy, a, state).ok
    );
    for (const sp of specials) {
      if (sp.isConcentration && enemy.concentration) continue;
      if (sp.targetType === 'self') {
        const hitsAnyone = !sp.aoeType || heroes.some(hr => Hex.hexDistance(enemy, hr) <= (sp.aoeRadius || 1));
        if (hitsAnyone && getAbilityAreaPreview(state, enemy, sp, { q: enemy.q, r: enemy.r }).valid) {
          const res = executeAbility(state, enemy, sp, { q: enemy.q, r: enemy.r });
          if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
        }
      } else {
        const candTargets = sortedTargets
          .filter(h => getAbilityAreaPreview(state, enemy, sp, { q: h.q, r: h.r }).valid)
          .sort((a, b) => {
            if (sp.aoeType === 'burst') {
              const ca = heroes.filter(x => Hex.hexDistance(a, x) <= (sp.aoeRadius || 1)).length;
              const cb = heroes.filter(x => Hex.hexDistance(b, x) <= (sp.aoeRadius || 1)).length;
              if (cb !== ca) return cb - ca;
            }
            return scoreHeroTargetForAI(state, enemy, b, isRangedEnemy) - scoreHeroTargetForAI(state, enemy, a, isRangedEnemy);
          });
        if (candTargets.length > 0) {
          const res = executeAbility(state, enemy, sp, { q: candTargets[0].q, r: candTargets[0].r });
          if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
        }
      }
    }

    // 4. Tries a Basic Attack (● + Extra Attack) picking the most vulnerable/priority target!
    const basic = enemy.abilities.find(a => a.isBasicAttack);
    if (basic && canUseAbility(enemy, basic, state).ok) {
      const inRange = sortedTargets.filter(h => getAbilityAreaPreview(state, enemy, basic, { q: h.q, r: h.r }).valid);
      if (inRange.length > 0) {
        const res = executeAbility(state, enemy, basic, { q: inRange[0].q, r: inRange[0].r });
        if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
      }
    }

    // 5. Tactical Movement (Pack Flanking & Stealth, Avoiding Known Hazards, Healers behind!)
    const focusHero = sortedTargets[0] || heroes[0];
    const nearest = heroes.slice().sort((a, b) => Hex.hexDistance(enemy, a) - Hex.hexDistance(enemy, b))[0];
    const frontAllies = state.units.filter(
      u => u.team === 'enemies' && u.uid !== enemy.uid && !u.dead && !u.knockedOut && (u.role === 'frontline' || u.role === 'brute' || u.isMiniBoss || u.isBoss)
    );

    if (enemy.movLeft >= 1) {
      const occ = getOccupiedMap(state);
      const reachable = getBg3ReachableHexes(state, enemy, occ);

      if (isHealer && frontAllies.length > 0 && reachable.size > 0) {
        const anchor = frontAllies.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        let bestHealHex = null;
        let bestHealScore = -Infinity;
        for (const [k] of reachable.entries()) {
          const h = Hex.parseHexKey(k);
          const t = state.board.tiles.get(k);
          const dAnchor = Hex.hexDistance(h, anchor);
          const dHero = Math.min(...heroes.map(hr => Hex.hexDistance(h, hr)));
          const anchorToHero = Math.min(...heroes.map(hr => Hex.hexDistance(anchor, hr)));
          const staysBehind = dHero > anchorToHero ? 8 : -6;
          const rangeOk = dAnchor >= 2 && dAnchor <= 4 ? 7 : -Math.abs(dAnchor - 3) * 3;
          const hazardPen = (t?.terrain === 'hazard' || t?.surface === 'fire' ? -15 : 0);
          const sc = staysBehind + rangeOk + Math.min(6, dHero) + hazardPen;
          if (sc > bestHealScore) {
            bestHealScore = sc;
            bestHealHex = h;
          }
        }
        if (bestHealHex && !Hex.hexEquals(bestHealHex, enemy)) {
          const curHeroDist = Math.min(...heroes.map(hr => Hex.hexDistance(enemy, hr)));
          const curAnchorDist = Hex.hexDistance(enemy, anchor);
          if (curAnchorDist > 5 || curHeroDist <= 2) {
            const mv = executeMove(state, enemy, bestHealHex);
            if (mv.ok) return { done: false, vfxEvents: mv.vfxEvents, anim: mv.anim };
          }
        }
      } else if (Hex.hexDistance(enemy, nearest) > enemy.weaponRange || !Hex.hasLineOfSight(state.board, enemy, nearest)) {
        if (reachable.size > 0) {
          let bestHex = null;
          const goalHero = Hex.hexDistance(enemy, focusHero) <= enemy.movLeft + 2 ? focusHero : nearest;

          // If it can reach a hero right now, picks the adjacent hex with Flanking and no Hazard!
          if (!isRangedEnemy) {
            let bestMeleeScore = -Infinity;
            for (const [k] of reachable.entries()) {
              const h = Hex.parseHexKey(k);
              const adjTarget = sortedTargets.find(hr => Hex.hexDistance(h, hr) <= enemy.weaponRange);
              if (!adjTarget) continue;
              const t = state.board.tiles.get(k);
              const firePen = t?.terrain === 'hazard' || t?.surface === 'fire' ? -14 : 0;
              const hasFlankAlly = state.units.some(al => al.team === 'enemies' && al.uid !== enemy.uid && !al.dead && !al.knockedOut && Hex.hexDistance(al, adjTarget) <= 1);
              const sc = scoreHeroTargetForAI(state, enemy, adjTarget, false) + (hasFlankAlly ? 8 : 0) + firePen;
              if (sc > bestMeleeScore) {
                bestMeleeScore = sc;
                bestHex = h;
              }
            }
          }

          if (!bestHex) {
            const captureGoal = state.objective?.type === 'capture' && state.objective.centerHex && !isRangedEnemy
              ? state.objective.centerHex
              : goalHero;
            const fullRoute = Hex.findFullPathToward(state.board, enemy, captureGoal, occ, enemy.team);
            if (!isRangedEnemy && fullRoute.length > 0) {
              for (let i = fullRoute.length - 1; i >= 0; i--) {
                const k = Hex.hexKey(fullRoute[i].q, fullRoute[i].r);
                if (reachable.has(k)) {
                  bestHex = fullRoute[i];
                  break;
                }
              }
            }
          }

          if (!bestHex) {
            const desired = isRangedEnemy ? Math.max(4, enemy.weaponRange - 1) : 1;
            let bestScore = -Infinity;
            for (const [k] of reachable.entries()) {
              const h = Hex.parseHexKey(k);
              const t = state.board.tiles.get(k);
              const dist = Hex.hexDistance(h, goalHero);
              const hasLos = Hex.hasLineOfSight(state.board, h, goalHero) ? 6 : 0;
              const capBonus = state.objective?.type === 'capture' && state.objective.hexKeys?.has(k) ? 8 : 0;
              const zoneBad = state.concentrationZones?.some(z => z.damageDice && z.hexKeys.has(k)) ? -14 : 0;
              const score = -Math.abs(dist - desired) * 3 - dist * 0.5 + hasLos + capBonus + zoneBad + (t?.terrain === 'hazard' || t?.surface === 'fire' ? -12 : 0);
              if (score > bestScore) {
                bestScore = score;
                bestHex = h;
              }
            }
          }

          if (bestHex && !Hex.hexEquals(bestHex, enemy)) {
            const mv = executeMove(state, enemy, bestHex);
            if (mv.ok) return { done: false, vfxEvents: mv.vfxEvents, anim: mv.anim };
          }
        }
      }
    }

    // 6. If Free Movement (3 hex) is spent and it is STILL far away, spends ● on DASH!
    if (!isHealer && enemy.actionsLeft > 0 && (Hex.hexDistance(enemy, nearest) > enemy.weaponRange || !Hex.hasLineOfSight(state.board, enemy, nearest))) {
      const dashAb = enemy.abilities.find(a => a.id === 'bg_disparada' && canUseAbility(enemy, a, state).ok);
      if (dashAb) {
        const res = executeAbility(state, enemy, dashAb, { q: enemy.q, r: enemy.r });
        if (res.ok) return { done: false, vfxEvents: res.vfxEvents, anim: res.anim };
      }
    }

    return { done: true, vfxEvents: [], anim: null };
  }

  // ==================== ARENAS RETANGULARES VARIADAS (HEXÁGONOS EM GRADE WIDESCREEN) ====================
  let lastArenaLayoutId = null;

  function offsetToAxial(col, r) {
    return { q: col - Math.floor(r / 2), r };
  }

  function applyTerrainKind(tile, terrain) {
    if (!tile) return;
    tile.terrain = terrain;
    if (terrain === 'tree' || terrain === 'pillar') {
      tile.blocked = true;
      tile.blocksLos = true;
    } else if (terrain === 'wall' || terrain === 'water') {
      // Low Walls and Rivers/Moats block walking, but ALLOW sight/shots and Leaping (▲) over them!
      tile.blocked = true;
      tile.blocksLos = false;
    } else {
      tile.blocked = false;
      tile.blocksLos = false;
    }
  }

  // 7 EXPANDED Arena-Shaped Tactical Arenas (15×13 hexes!) Low-Magic: FORESTS, HILLS and CAVES!
  const BG3_ARENA_LAYOUTS = [
    {
      id: 'floresta_emboscada',
      name: 'Ancient Forest Trail',
      tacticalTag: 'Expanded Forest (15×13) • Flank Ambush, Trees & Bushes',
      mapBg: 'assets/maps/map_forest.jpg',
      subBiome: 'forest',
      wilderness: true,
      heroSpawns: [
        [0, 5],
        [-1, 5],
        [1, 5]
      ],
      enemySpawns: [
        [-5, -3],
        [5, -3],
        [0, -4],
        [-4, 0],
        [4, 0]
      ],
      features: [
        { t: 'tree', p: [[-6, -5], [-6, -3], [-4, -4], [-3, -2], [-6, 3], [-4, 4], [-3, 3], [6, -5], [6, -4], [4, -4], [3, -2], [6, 3], [4, 4], [3, 3], [0, -2], [-3, 1], [3, 1], [-7, 0], [7, 0]] },
        { t: 'wall', p: [[-2, 2], [2, 2], [-2, -3], [2, -3], [0, 2]] },
        { t: 'bush', p: [[-4, 1], [-1, 0], [1, 0], [4, 1], [-2, 4], [2, 4], [0, -1]] }
      ],
      halfCols: 7,
      halfRows: 6
    },
    {
      id: 'colinas_vento_norte',
      name: 'Howling Wind Hills',
      tacticalTag: 'Expanded Hills (15×13) • South → North Climb, Boulders & Ridges',
      mapBg: 'assets/maps/map_hills.jpg',
      subBiome: 'hills',
      wilderness: true,
      heroSpawns: [
        [-1, 5],
        [0, 5],
        [1, 5]
      ],
      enemySpawns: [
        [0, -4],
        [-3, -4],
        [3, -4],
        [-4, -3],
        [4, -3]
      ],
      features: [
        { t: 'pillar', p: [[-3, -2], [3, -2], [-3, 2], [3, 2], [-5, -4], [5, -4], [0, -2], [-4, 1], [4, 1], [-6, -2], [6, -2]] },
        { t: 'wall', p: [[-2, -2], [2, -2], [-1, 3], [1, 3], [-4, 0], [4, 0]] },
        { t: 'tree', p: [[-6, -1], [-6, 4], [6, -1], [6, 4], [-7, -5], [7, -5]] },
        { t: 'rubble', p: [[0, 1], [-2, -3], [2, -3], [-3, 3], [3, 3], [-1, 0], [1, 0]] },
        { t: 'bush', p: [[-3, -1], [3, -1], [-2, 4], [2, 4], [-5, 2], [5, 2]] }
      ],
      halfCols: 7,
      halfRows: 6
    },
    {
      id: 'caverna_estalagmites',
      name: 'Deep Limestone Caverns',
      tacticalTag: 'Expanded Cave (15×13) • Stalagmites, Underground Pits & Passages',
      mapBg: 'assets/maps/map_caves.jpg',
      subBiome: 'cave',
      wilderness: false,
      heroSpawns: [
        [-6, -1],
        [-6, 0],
        [-6, 1]
      ],
      enemySpawns: [
        [4, -3],
        [5, 0],
        [4, 3],
        [3, -4],
        [3, 4]
      ],
      features: [
        { t: 'pillar', p: [[-6, -5], [-6, -4], [-3, -3], [-2, 2], [0, -4], [0, 0], [0, 4], [2, -3], [2, 3], [6, -5], [6, 5], [-6, 5], [-4, 3], [4, -1], [4, 2]] },
        { t: 'water', p: [[-1, -3], [-1, 3], [3, 0], [3, -1]] },
        { t: 'wall', p: [[-4, -1], [-4, 1], [3, -2], [3, 2], [-1, -1], [-1, 1]] },
        { t: 'rubble', p: [[-3, 0], [-1, 0], [1, -1], [1, 1], [3, -3], [3, 3], [-4, -4], [-4, 4], [4, 1]] }
      ],
      halfCols: 7,
      halfRows: 6
    },
    {
      id: 'bosque_sombras_invertido',
      name: 'Wildwood Thicket',
      tacticalTag: 'Expanded Forest (15×13) • East → West Incursion & Stream',
      mapBg: 'assets/maps/map_ascended.jpg',
      subBiome: 'forest',
      wilderness: true,
      heroSpawns: [
        [6, -1],
        [6, 0],
        [6, 1]
      ],
      enemySpawns: [
        [-4, -3],
        [-5, 0],
        [-4, 3],
        [-3, -4],
        [-3, 4]
      ],
      features: [
        { t: 'tree', p: [[-6, -5], [-6, -4], [-2, -3], [-1, -1], [2, -4], [3, -1], [0, 2], [1, 3], [-2, 3], [3, 3], [6, -5], [6, 5], [-6, 5], [0, -5], [0, 5], [4, -3], [4, 3], [-4, -1]] },
        { t: 'water', p: [[0, -4], [0, -3], [-1, 4], [-1, 3]] },
        { t: 'wall', p: [[-3, -2], [-3, 2], [2, 0], [4, 0]] },
        { t: 'bush', p: [[4, -2], [4, 2], [1, -2], [-1, 0], [-3, 0], [-2, -4], [-2, 4], [3, 1], [-4, 2]] }
      ],
      halfCols: 7,
      halfRows: 6
    },
    {
      id: 'vau_colinas_cinzentas',
      name: 'Stony Hills Ford',
      tacticalTag: 'Expanded Hills (15×13) • River Crossing, North Bridge & South Ford',
      mapBg: 'assets/maps/map_wilderness.jpg',
      subBiome: 'hills',
      wilderness: true,
      heroSpawns: [
        [-6, 1],
        [-6, 2],
        [-5, 3]
      ],
      enemySpawns: [
        [4, -3],
        [5, -1],
        [4, 3],
        [5, -4],
        [4, 0]
      ],
      features: [
        { t: 'water', p: [[0, -6], [0, -5], [0, -4], [0, 0], [0, 1], [-1, 1], [0, 5], [0, 6], [1, -5]] },
        { t: 'wall', p: [[-1, -3], [1, -3], [-2, 0], [2, -1], [-3, 2]] },
        { t: 'rubble', p: [[0, 2], [0, 3], [0, 4], [-1, 2], [1, 3], [3, -2], [-3, -1]] },
        { t: 'pillar', p: [[-4, -3], [3, -4], [3, 2], [6, -5], [-6, 5], [4, 1], [-4, 4]] },
        { t: 'tree', p: [[-6, -4], [-3, 5], [6, 4], [3, 5], [-6, 0], [6, -2]] },
        { t: 'bush', p: [[-2, 4], [2, -3], [3, 3], [-4, 0]] }
      ],
      halfCols: 7,
      halfRows: 6
    },
    {
      id: 'abismo_minas_antigas',
      name: 'Abandoned Mine Galleries',
      tacticalTag: 'Expanded Cave (15×13) • North → South Advance, Chasms & Stalagmites',
      mapBg: 'assets/maps/map_caves.jpg',
      subBiome: 'cave',
      wilderness: false,
      heroSpawns: [
        [-1, -5],
        [0, -5],
        [1, -5]
      ],
      enemySpawns: [
        [0, 4],
        [-3, 4],
        [3, 4],
        [-4, 3],
        [4, 3]
      ],
      features: [
        { t: 'water', p: [[-3, -1], [-3, 0], [3, -1], [3, 0], [-4, 0], [4, 0]] },
        { t: 'pillar', p: [[-2, -3], [2, -3], [-2, 2], [2, 2], [-5, 0], [5, 0], [-6, -4], [6, -4], [-6, 4], [6, 4], [0, 1]] },
        { t: 'wall', p: [[0, -2], [-4, -3], [4, -3], [-1, 3], [1, 3]] },
        { t: 'rubble', p: [[-1, 0], [1, 0], [-4, 2], [4, 2], [0, 3], [-3, -2], [3, -2]] }
      ],
      halfCols: 7,
      halfRows: 6
    },
    {
      id: 'palicada_saqueadores',
      name: 'Highland Palisade',
      tacticalTag: 'Expanded Hills (15×13) • Pincer Entry, Fort & Boulders',
      mapBg: 'assets/maps/map_order.jpg',
      subBiome: 'hills',
      wilderness: true,
      heroSpawns: [
        [-6, -4],
        [-5, -4],
        [-6, 3]
      ],
      enemySpawns: [
        [4, 1],
        [5, 3],
        [4, -2],
        [5, 0],
        [3, 4]
      ],
      features: [
        { t: 'wall', p: [[2, -3], [2, -2], [2, 1], [2, 2], [3, -4], [4, -4], [-2, 0]] },
        { t: 'pillar', p: [[2, -4], [2, 4], [-3, 0], [-2, 3], [6, -4], [-4, -2], [4, 2]] },
        { t: 'tree', p: [[-6, -1], [-3, -4], [0, -5], [0, 5], [6, 4], [-6, 5], [6, -2]] },
        { t: 'bush', p: [[-4, -3], [-4, 3], [-1, -1], [0, 2], [3, 0], [-3, 1], [3, -1]] },
        { t: 'rubble', p: [[1, 0], [3, -3], [-3, 2], [1, 3], [-1, -3]] }
      ],
      halfCols: 7,
      halfRows: 6
    }
  ];

  const BG3_MINIBOSS_LAYOUT = {
    id: 'portao_ferro_angmar',
    name: 'Fortified Gorge',
    tacticalTag: 'Mini-Boss in the Hills (15×13) • Moat, Bridge & Boulders',
    mapBg: 'assets/maps/map_ruins.jpg',
    subBiome: 'hills',
    wilderness: true,
    halfCols: 7,
    halfRows: 6,
    heroSpawns: [
      [-6, 0],
      [-6, -1],
      [-6, 1]
    ],
    enemySpawns: [
      [4, 0],
      [5, -2],
      [5, 2],
      [4, -4],
      [4, 4]
    ],
    features: [
      { t: 'water', p: [[1, -6], [1, -5], [1, -3], [1, -2], [1, 2], [1, 3], [1, 5], [1, 6]] },
      { t: 'pillar', p: [[2, -2], [2, 2], [-2, -2], [-2, 2], [5, -4], [5, 4], [-4, -3], [-4, 3]] },
      { t: 'wall', p: [[2, -3], [2, 3], [-1, 0], [4, -1], [4, 1], [-3, 0]] },
      { t: 'tree', p: [[-6, -5], [-4, -5], [-6, 5], [-4, 5], [6, -5], [6, 5], [6, 0]] },
      { t: 'bush', p: [[-3, -2], [-3, 2], [-1, -4], [-1, 4], [2, -1], [2, 1]] },
      { t: 'rubble', p: [[1, -4], [1, 4], [1, 0], [-2, -3], [-2, 3], [3, -2], [3, 2]] }
    ]
  };

  const BG3_FINALBOSS_LAYOUT = {
    id: 'salao_reis_esquecidos',
    name: 'Iron Crown Sanctum',
    tacticalTag: 'Final Boss in the Crater (15×13) • Fallen Star Wreck & Chasms',
    mapBg: 'assets/maps/map_impure.jpg',
    subBiome: 'cave',
    wilderness: false,
    halfCols: 7,
    halfRows: 6,
    heroSpawns: [
      [-6, 1],
      [-6, 0],
      [-5, 2]
    ],
    enemySpawns: [
      [5, 0],
      [4, -2],
      [4, 2],
      [5, -1],
      [5, 1]
    ],
    features: [
      { t: 'water', p: [[-2, -6], [-1, -6], [0, -6], [1, -6], [-2, 6], [-1, 6], [0, 6], [1, 6]] },
      { t: 'pillar', p: [[-3, -3], [-3, 3], [-1, -2], [-1, 2], [2, -2], [2, 2], [5, -4], [5, 4], [-2, 0], [1, -4], [1, 4]] },
      { t: 'wall', p: [[-2, -1], [-2, 1], [2, -1], [2, 1], [4, -3], [4, 3], [-4, -2]] },
      { t: 'rubble', p: [[-2, -2], [-2, 2], [1, -3], [1, 3], [4, 0], [-6, -5], [-6, 5], [6, -5], [6, 5], [0, 0]] }
    ]
  };

  function ensureAllSpawnsConnected(board, originHex, targetHexes) {
    const getReachableSet = () => {
      const visited = new Set([Hex.hexKey(originHex.q, originHex.r)]);
      const queue = [originHex];
      while (queue.length > 0) {
        const cur = queue.shift();
        for (const n of Hex.hexNeighbors(cur)) {
          const nk = Hex.hexKey(n.q, n.r);
          if (visited.has(nk)) continue;
          const tile = board.tiles.get(nk);
          if (tile && !tile.blocked) {
            visited.add(nk);
            queue.push(n);
          }
        }
      }
      return visited;
    };

    let reachable = getReachableSet();
    for (const dest of targetHexes) {
      const dk = Hex.hexKey(dest.q, dest.r);
      if (!reachable.has(dk)) {
        for (const step of Hex.hexLine(originHex, dest)) {
          const t = board.tiles.get(Hex.hexKey(step.q, step.r));
          if (t && t.blocked) applyTerrainKind(t, 'floor');
        }
        reachable = getReachableSet();
      }
    }
  }

  let lastArenaSubBiome = null;
  function pickArenaLayout(arenaLevel) {
    if (arenaLevel === 5) return BG3_MINIBOSS_LAYOUT;
    if (arenaLevel === 10) return BG3_FINALBOSS_LAYOUT;
    let candidates = BG3_ARENA_LAYOUTS.filter(l => l.id !== lastArenaLayoutId && l.subBiome !== lastArenaSubBiome);
    if (candidates.length === 0) candidates = BG3_ARENA_LAYOUTS.filter(l => l.id !== lastArenaLayoutId);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || BG3_ARENA_LAYOUTS[0];
    lastArenaLayoutId = chosen.id;
    lastArenaSubBiome = chosen.subBiome;
    return chosen;
  }

  let lastEncounterFaction = null;
  let lastSpecialObjective = null;
  let lastWasSpecialObj = false;

  // v3 one-faction-per-arena (issue #8): each arena is one "monster
  // family". chooseEncounterFaction picks a faction whose enemies are in
  // range for this arena level (avoiding repeating the last faction when
  // possible); pickFactionEnemy fills roles from within that faction,
  // falling back to same-faction/different-role, then other-faction/
  // same-role. Repeats are allowed (the arena code numbers duplicates).
  function factionEnemiesForLevel(db, arenaLevel) {
    const byFaction = {};
    for (const e of db.enemies) {
      const fid = e.enemyFaction?.id;
      if (!fid || e.isMiniBoss || e.isBoss) continue;
      if ((e.minArena || 1) > arenaLevel || (e.maxArena || 99) < arenaLevel) continue;
      (byFaction[fid] = byFaction[fid] || []).push(e);
    }
    return byFaction;
  }
  function chooseEncounterFaction(db, arenaLevel) {
    const byFaction = factionEnemiesForLevel(db, arenaLevel);
    const fids = Object.keys(byFaction).filter(f => byFaction[f].length >= 2);
    if (!fids.length) return null;
    const avail = fids.filter(f => f !== lastEncounterFaction);
    const picked = (avail.length ? avail : fids)[Math.floor(Math.random() * (avail.length ? avail : fids).length)];
    lastEncounterFaction = picked;
    return { factionId: picked, enemies: byFaction[picked], factionName: byFaction[picked][0]?.enemyFaction?.name || picked };
  }
  function pickFactionEnemy(factionEnemies, allEnemies, roles, usedIds) {
    const roleList = Array.isArray(roles) ? roles : [roles];
    const unused = e => !usedIds.includes(e.id);
    const pickRandom = list => list.length ? list[Math.floor(Math.random() * list.length)] : null;
    for (const role of roleList) {
      const hit = pickRandom(factionEnemies.filter(e => e.encounterRole === role && unused(e))) ||
        pickRandom(factionEnemies.filter(e => e.encounterRole === role));
      if (hit) return hit;
    }
    return pickRandom(factionEnemies.filter(unused)) ||
      pickRandom(factionEnemies) ||
      pickRandom(allEnemies.filter(e => roleList.includes(e.encounterRole))) ||
      pickRandom(allEnemies);
  }

  function pickArenaObjective(arenaLevel, db, board) {
    if (arenaLevel === 5 || arenaLevel === 10) {
      return { type: 'boss', title: arenaLevel === 5 ? '💀 Defeat the Inquisitor & Garrison' : '👑 Defeat the Fallen Star' };
    }

    // v3: waves/survive reinforcements come from the SAME faction as the
    // arena's opening warband (one monster family per arena). The faction
    // is chosen here so buildVariedEncounterSpecs reuses it.
    const factionChoice = chooseEncounterFaction(db, arenaLevel);
    const factionEnemies = factionChoice?.enemies || db.enemies.filter(e => !e.isMiniBoss && !e.isBoss);
    const allEnemies = db.enemies.filter(e => !e.isMiniBoss && !e.isBoss && (e.minArena || 1) <= arenaLevel && (e.maxArena || 99) >= arenaLevel);
    const enemyFactionId = factionChoice?.factionId || null;
    const pickObj = (roles, used) => {
      const t = pickFactionEnemy(factionEnemies, allEnemies, roles, used);
      if (t) used.push(t.id);
      return t || factionEnemies[0];
    };

    // Not every arena has a special objective (~50% do, alternating naturally!)
    const rollSpecial = lastWasSpecialObj ? Math.random() < 0.35 : Math.random() < 0.72;
    if (!rollSpecial) {
      lastWasSpecialObj = false;
      return { type: 'exterminate', title: '⚔️ Tactical Combat: Eliminate the Enemy Warband', enemyFactionId };
    }

    lastWasSpecialObj = true;
    const objPool = ['survive', 'waves', 'capture'].filter(t => t !== lastSpecialObjective);
    const picked = objPool[Math.floor(Math.random() * objPool.length)] || 'waves';
    lastSpecialObjective = picked;

    if (picked === 'survive') {
      const usedS = [];
      return {
        type: 'survive',
        targetRounds: 5,
        earlyWaveSpawned: false,
        enemyFactionId,
        reinforceSpecs: [
          { tpl: pickObj('front', usedS), hpScale: 0.92 },
          { tpl: pickObj('front', usedS), hpScale: 0.95 }
        ],
        title: '🛡️ OBJECTIVE: Survive 5 Rounds of the Siege (or eliminate everyone after the reinforcements)!'
      };
    }

    if (picked === 'waves') {
      // Balance 2026-12-05: 2 waves, not 3 — with 3 waves the objective
      // stacked a full extra warband onto factions whose mechanic already
      // multiplies effective HP (Undead Deathless revives: waves/undead was
      // 1W/6L in the 0.75 full-run diagnostic, every other combo won).
      const totalWaves = 2;
      // Balance 2026-12-05: reinforcement waves arrive at 0.85 HP scale —
      // they are fresh troops joining a fight the party has already been
      // fighting with no recovery between waves.
      const scale = 0.85;
      const used2 = [];
      const wave2 = [
        { tpl: pickObj('front', used2), hpScale: scale },
        { tpl: pickObj('front', used2), hpScale: scale }
      ];
      return {
        type: 'waves',
        currentWave: 1,
        totalWaves,
        enemyFactionId,
        waveSpecs: [wave2],
        waveInitScale: scale,
        title: `🌊 OBJECTIVE: Assault in ${totalWaves} Waves (No HP or resource recovery between waves!)`
      };
    }

    // Objective 'capture': ensures the central landmark (0,0 and neighbors) is passable!
    const centerHex = { q: 0, r: 0 };
    const centerTile = board.tiles.get(Hex.hexKey(0, 0));
    if (centerTile && centerTile.blocked) applyTerrainKind(centerTile, 'floor');
    const burst = Hex.getHexBurst(board, centerHex, 1);
    let openCount = 0;
    for (const h of burst) {
      const t = board.tiles.get(Hex.hexKey(h.q, h.r));
      if (t && !t.blocked) openCount++;
    }
    if (openCount < 4) {
      for (const h of burst) {
        const t = board.tiles.get(Hex.hexKey(h.q, h.r));
        if (t && t.blocked) applyTerrainKind(t, 'floor');
      }
    }
    const captureKeys = new Set(
      burst.filter(h => {
        const t = board.tiles.get(Hex.hexKey(h.q, h.r));
        return t && !t.blocked;
      }).map(h => Hex.hexKey(h.q, h.r))
    );

    return {
      type: 'capture',
      centerHex,
      hexKeys: captureKeys,
      progress: 0,
      targetProgress: 3,
      enemyFactionId,
      title: '🚩 OBJECTIVE: Capture the Central Landmark for 3 Rounds with no enemies in the zone (or eliminate everyone)!'
    };
  }

  function buildVariedEncounterSpecs(db, arenaLevel, objective, subBiome = 'forest') {
    // v3 one-faction-per-arena (issue #8): the opening warband uses the
    // faction the objective already chose (every objective carries
    // enemyFactionId); if none was chosen, pick one now. Boss arenas 5/10
    // keep their scripted compositions (handled in createArenaState).
    let factionId = objective?.enemyFactionId;
    let factionEnemies = null;
    if (factionId) {
      factionEnemies = factionEnemiesForLevel(db, arenaLevel)[factionId];
    }
    if (!factionEnemies || !factionEnemies.length) {
      const choice = chooseEncounterFaction(db, arenaLevel);
      factionId = choice?.factionId || null;
      factionEnemies = choice?.enemies || db.enemies.filter(e => !e.isMiniBoss && !e.isBoss);
    }
    const factionName = factionEnemies[0]?.enemyFaction?.name || factionId || 'Warband';
    const allEnemies = db.enemies.filter(e => !e.isMiniBoss && !e.isBoss && (e.minArena || 1) <= arenaLevel && (e.maxArena || 99) >= arenaLevel);
    const used = [];
    const pick = roles => {
      const t = pickFactionEnemy(factionEnemies, allEnemies, roles, used);
      if (t) used.push(t.id);
      return t || factionEnemies[0];
    };
    const mk = (tpl, front, hpScale, isElite) => ({ tpl, front, hpScale, ...(isElite ? { isElite: true } : {}) });
    const waveScale = objective?.waveInitScale || 0.92;
    // Composition: 2 front + 1 back/archer, + healer at Lv>=4, + extra
    // front at Lv>=8; the first front is Elite at Lv>=2.
    const specs = [
      mk(pick('front'), true, 0.98, arenaLevel >= 2),
      mk(pick('front'), true, 0.95),
      mk(pick(['archer', 'back']), false, 0.95)
    ];
    if (arenaLevel >= 4) {
      const healer = pick('healer');
      if (healer) specs.push(mk(healer, false, 0.95));
    }
    if (arenaLevel >= 8) specs.push(mk(pick('front'), true, 0.95));
    if (objective?.type === 'waves') {
      return {
        formationLabel: `Opening Wave (1/${objective.totalWaves}) — ${factionName}`,
        enemyFactionId: factionId,
        specs: specs.slice(0, 3).map(x => ({ ...x, hpScale: waveScale }))
      };
    }
    return { formationLabel: `${factionName} Warband`, enemyFactionId: factionId, specs };
  }

  function expandAndSortEnemySpawns(board, heroSpawns, baseSpawns, totalNeeded) {
    const used = new Set(heroSpawns.map(h => Hex.hexKey(h.q, h.r)));
    const pool = [];
    for (const s of baseSpawns) {
      const k = Hex.hexKey(s.q, s.r);
      const t = board.tiles.get(k);
      if (t && !t.blocked && !used.has(k)) {
        used.add(k);
        pool.push(s);
      }
    }
    let cursor = 0;
    while (pool.length < totalNeeded && cursor < pool.length) {
      const seedHex = pool[cursor++];
      for (const n of Hex.hexNeighbors(seedHex)) {
        if (pool.length >= totalNeeded) break;
        const nk = Hex.hexKey(n.q, n.r);
        const nt = board.tiles.get(nk);
        const minHeroDist = Math.min(...heroSpawns.map(h => Hex.hexDistance(n, h)));
        if (nt && !nt.blocked && !used.has(nk) && minHeroDist >= 4) {
          used.add(nk);
          pool.push(n);
        }
      }
    }
    // Sorts from CLOSEST to the heroes (Front Line) to FARTHEST (Rearguard / Healers)!
    pool.sort((a, b) => {
      const da = Math.min(...heroSpawns.map(h => Hex.hexDistance(a, h)));
      const db = Math.min(...heroSpawns.map(h => Hex.hexDistance(b, h)));
      return da - db;
    });
    return pool;
  }

  function createArenaState(db, partyHeroes, arenaLevel) {
    const baseTheme = ARENA_THEMES.find(t => arenaLevel >= t.min && arenaLevel <= t.max) || ARENA_THEMES[0];
    const layout = pickArenaLayout(arenaLevel);
    const subBiome = layout.subBiome || (layout.wilderness ? 'forest' : 'slate');
    const halfCols = layout.halfCols || 7;
    const halfRows = layout.halfRows || 6;
    const cols = halfCols * 2 + 1;
    const rows = halfRows * 2 + 1;

    const theme = {
      ...baseTheme,
      name: `${layout.name} (${layout.tacticalTag})`
    };

    const tiles = new Map();
    for (let r = -halfRows; r <= halfRows; r++) {
      for (let col = -halfCols; col <= halfCols; col++) {
        const { q } = offsetToAxial(col, r);
        const seed = Math.abs((q * 73856093) ^ (r * 19349663) ^ (arenaLevel * 83492791)) % 100;
        tiles.set(Hex.hexKey(q, r), {
          q,
          r,
          col,
          terrain: 'floor',
          surface: null,
          surfaceTurns: 0,
          subBiome,
          propVariant: seed % 2,
          blocked: false,
          blocksLos: false,
          seed
        });
      }
    }

    const heroSpawns = layout.heroSpawns.map(([c, r]) => offsetToAxial(c, r));
    const enemySpawns = layout.enemySpawns.map(([c, r]) => offsetToAxial(c, r));

    const reserved = new Set();
    for (const sp of [...heroSpawns, ...enemySpawns]) {
      reserved.add(Hex.hexKey(sp.q, sp.r));
    }

    for (const feat of layout.features) {
      for (const [c, r] of feat.p) {
        const ax = offsetToAxial(c, r);
        const k = Hex.hexKey(ax.q, ax.r);
        if (reserved.has(k)) continue;
        const tile = tiles.get(k);
        if (tile) applyTerrainKind(tile, feat.t);
      }
    }

    const spawnGuard = new Set(reserved);
    for (const sp of [...heroSpawns, ...enemySpawns]) {
      for (const n of Hex.hexNeighbors(sp)) spawnGuard.add(Hex.hexKey(n.q, n.r));
    }
    const freeFloor = Array.from(tiles.values()).filter(t => t.terrain === 'floor' && !spawnGuard.has(Hex.hexKey(t.q, t.r)));
    freeFloor.sort(() => Math.random() - 0.5);
    const extraScatter = subBiome === 'cave'
      ? ['pillar', 'pillar', 'pillar', 'rubble', 'rubble', 'rubble', 'wall']
      : subBiome === 'hills'
      ? ['pillar', 'pillar', 'tree', 'bush', 'bush', 'rubble', 'rubble']
      : subBiome === 'forest'
      ? ['tree', 'tree', 'tree', 'bush', 'bush', 'bush', 'wall']
      : ['pillar', 'pillar', 'rubble', 'rubble', 'bush'];
    for (let i = 0; i < Math.min(extraScatter.length, freeFloor.length); i++) {
      applyTerrainKind(freeFloor[i], extraScatter[i]);
    }

    const board = {
      isRect: true,
      cols,
      rows,
      halfCols,
      halfRows,
      radius: Math.max(halfCols, halfRows),
      mapBg: layout.mapBg,
      subBiome,
      layoutId: layout.id,
      layoutName: layout.name,
      theme,
      hazardName: subBiome === 'cave' ? 'Underground Embers' : baseTheme.hazardName,
      tiles
    };

    const objective = pickArenaObjective(arenaLevel, db, board);
    ensureAllSpawnsConnected(board, heroSpawns[0], [
      ...heroSpawns.slice(1),
      ...enemySpawns,
      ...(objective.centerHex ? [objective.centerHex] : [])
    ]);

    const units = [];
    const avgEnemyX = enemySpawns.reduce((acc, s) => acc + (s.q + s.r * 0.5), 0) / enemySpawns.length;
    const avgHeroX = heroSpawns.reduce((acc, s) => acc + (s.q + s.r * 0.5), 0) / heroSpawns.length;

    partyHeroes.forEach((h, idx) => {
      const u = instantiateHeroForArena(db, h, idx, heroSpawns[idx]);
      const ux = u.q + u.r * 0.5;
      u.faceLeft = avgEnemyX < ux - 0.5;
      units.push(u);
    });

    let formationTitle = '';
    if (arenaLevel === 5) {
      const mb = db.enemies.find(e => e.id === 'miniboss_inquisitor') || db.enemies.find(e => e.isMiniBoss);
      if (mb) mb.isMiniBoss = true;
      const uruk = db.enemies.find(e => e.id === 'crater_brute') || db.enemies[0];
      const healer = db.enemies.find(e => e.id === 'blight_shaman') || uruk;
      const archer = db.enemies.find(e => e.id === 'sylvan_ambusher') || uruk;
      const sortedSpawns = expandAndSortEnemySpawns(board, heroSpawns, enemySpawns, 4);
      units.push(instantiateEnemyForArena(mb, 5, 0, sortedSpawns[0], true, 1.0));
      units.push(instantiateEnemyForArena(uruk, 5, 1, sortedSpawns[1], false, 0.92));
      units.push(instantiateEnemyForArena(healer, 5, 2, sortedSpawns[2], false, 0.92));
      units.push(instantiateEnemyForArena(archer, 5, 3, sortedSpawns[3], false, 0.90));
      formationTitle = 'Inquisitor Garrison + Shaman in the Rear';
    } else if (arenaLevel === 10) {
      const boss = db.enemies.find(e => e.id === 'boss_fallen_star') || db.enemies.find(e => e.isBoss);
      if (boss) boss.isBoss = true;
      const troll = db.enemies.find(e => e.id === 'rogue_automaton') || db.enemies[0];
      const healer = db.enemies.find(e => e.id === 'blight_shaman') || troll;
      const stygian = db.enemies.find(e => e.id === 'ascended_zealot') || troll;
      const sortedSpawns = expandAndSortEnemySpawns(board, heroSpawns, enemySpawns, 4);
      units.push(instantiateEnemyForArena(boss, 10, 0, sortedSpawns[1] || sortedSpawns[0], true, 1.0));
      units.push(instantiateEnemyForArena(troll, 10, 1, sortedSpawns[0], false, 0.95));
      units.push(instantiateEnemyForArena(healer, 10, 2, sortedSpawns[2], false, 0.92));
      units.push(instantiateEnemyForArena(stygian, 10, 3, sortedSpawns[3], false, 0.92));
      formationTitle = 'Court of the Fallen Star (Automaton Guardian + Shaman & Herbalist)';
    } else {
      const enc = buildVariedEncounterSpecs(db, arenaLevel, objective, subBiome);
      formationTitle = enc.formationLabel;
      const sortedSpawns = expandAndSortEnemySpawns(board, heroSpawns, enemySpawns, enc.specs.length);
      const frontSpecs = enc.specs.filter(s => s.front);
      const backSpecs = enc.specs.filter(s => !s.front);
      const orderedSpecs = [...frontSpecs, ...backSpecs];
      for (let i = 0; i < orderedSpecs.length && i < sortedSpawns.length; i++) {
        const sp = orderedSpecs[i];
        units.push(instantiateEnemyForArena(sp.tpl, arenaLevel, i, sortedSpawns[i], !!sp.isElite, sp.hpScale || 1.0));
      }
    }

    for (const u of units) {
      if (u.team === 'enemies') {
        const ux = u.q + u.r * 0.5;
        u.faceLeft = avgHeroX <= ux + 0.5;
      }
    }

    const nameCounts = {};
    for (const u of units) {
      if (u.team === 'enemies') nameCounts[u.name] = (nameCounts[u.name] || 0) + 1;
    }
    const nameSeen = {};
    for (const u of units) {
      if (u.team === 'enemies' && nameCounts[u.name] > 1) {
        nameSeen[u.name] = (nameSeen[u.name] || 0) + 1;
        u.name = `${u.name} #${nameSeen[u.name]}`;
      }
    }

    // Traps were removed in v2 — the arena has no hidden traps.
    const turnOrder = units
      .map(u => {
        u.initiative = Math.floor(Math.random() * 4) + 1 + (u.initiativeBonus || 0);
        return u;
      })
      .sort((a, b) => b.initiative - a.initiative || (a.team === 'heroes' ? -1 : 1));

    const state = {
      isBG3: true,
      arenaLevel,
      board,
      objective,
      formationTitle,
      enemyCounter: units.length + 5,
      units,
      traps: [],
      turnOrder,
      turnIndex: 0,
      round: 1,
      outcome: null,
      summonCounter: 0,
      concentrationZones: [],
      visibleHexes: new Set(),
      exploredHexes: new Set(),
      logs: [
        `🗺️ Arena ${arenaLevel}/10 — ${layout.name} • Encounter: ${formationTitle}!`,
        objective.title
      ]
    };

    // Silver Warhorn relic: +5 Shield for the whole party at the start of the Arena!
    if (units.some(u => u.team === 'heroes' && u.uniqueTraits?.includes('warhorn_start'))) {
      for (const h of units) {
        if (h.team === 'heroes') h.shield = Math.max(h.shield || 0, (h.shield || 0) + 5);
      }
      state.logs.push(`🎺✨ Silver Warhorn! The whole party started the battle with +5 Temporary Shield!`);
    }

    recomputeFogOfWar(state);
    // v3 arena-start mechanic choices (engineer loadout, warlord doctrine).
    for (const u of units) dispatchMechanic(state, 'on_arena_start_choice', { unit: u, vfxEvents: [] });
    beginUnitTurn(state);
    // v3 once-per-arena auto-triggers (deterministic defaults — no
    // player-choice UI exists yet for these tree nodes).
    const firstUnit = state.turnOrder[state.turnIndex];
    for (const u of units) {
      if (u.team !== 'heroes' || u.dead || u.knockedOut) continue;
      // Warlord Warmaster: grant every ally a free weapon attack.
      if (u.classId === 'warlord' && hasTreeRule(u, 'once_per_arena_grant_all_allies_free_attack') && !u._warmasterUsed) {
        u._warmasterUsed = true;
        for (const ally of units) {
          if (ally.team !== 'heroes' || ally.dead || ally.knockedOut) continue;
          if (ally === firstUnit) ally.freeExtraAttacks = (ally.freeExtraAttacks || 0) + 1;
          else ally._pendingFreeExtraAttacks = (ally._pendingFreeExtraAttacks || 0) + 1;
        }
        state.logs.push(`🚩 Warmaster! ${u.name} granted every ally a free weapon attack!`);
      }
      // Oracle Time Lord: immediately take an additional full turn.
      if (u.classId === 'oracle' && hasTreeRule(u, 'once_per_arena_extra_full_turn') && !u._extraTurnUsed) {
        u._extraTurnUsed = true;
        if (u === firstUnit) {
          u.actionsLeft = (u.actionsLeft || 0) + 1;
          u.movLeft = (u.movLeft || 0) + u.baseSpeed;
          u.maxMovThisTurn = (u.maxMovThisTurn || 0) + u.baseSpeed;
        } else {
          u._pendingExtraTurn = true;
        }
        state.logs.push(`⏳ Time Lord! ${u.name} takes an additional full turn!`);
      }
    }
    return state;
  }

  // ==========================================================================
  // v3 SYSTEMS (Chronicles v3) — data-driven, tolerant of missing v3 data:
  // if the data agent has not rewritten a file yet, every helper falls back
  // to the v2 behaviour (starters equipped, legacy feats). Nothing here
  // reads data/*.json directly; it reads the `db`
  // object passed in, so the sibling data rewrite can land without code edits.
  // ==========================================================================

  function hasTreeRule(unit, rule) {
    return (unit?.treeFlags || []).includes(rule);
  }

  // ================= v3 PASSIVE / MECHANIC HELPERS (audit+fix 2026-12-05) ===
  // Class passives are name+description only in classes.json, so they are
  // implemented here keyed by classId/lineageId (explicit and testable).
  // computePassiveBonus returns extra damage dice + flat damage for an
  // attack; it is wired into getAbilityRollSummarySpec (display + rolled
  // attacks) and the save/auto-hit branches of executeAbility.
  const DEBUFF_CONDITIONS = ['sundered', 'slowed', 'bleeding', 'exposed', 'illuminated', 'hexed', 'hex_curse', 'poisoned', 'paralyzed', 'frightened', 'ensnared', 'hamstrung', 'prone', 'blinded'];
  function isDebuffed(unit) {
    return !!unit?.conditions?.some(c => DEBUFF_CONDITIONS.includes(c.id));
  }
  function isFlanking(state, attacker, target) {
    if (!state || !attacker || !target) return false;
    return state.units.some(u => u.team === attacker.team && u.uid !== attacker.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, target) <= 1);
  }
  function isIsolated(state, target) {
    if (!state || !target) return false;
    return !state.units.some(u => u.team === target.team && u.uid !== target.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, target) <= 1);
  }
  function nearOwnTurret(state, unit) {
    if (!state || !unit) return false;
    return state.units.some(u => u.isSummon && u.summonType === 'clockwork_turret' && u.ownerUid === unit.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= 4);
  }
  function weakenedPenalty(caster) {
    return getCondition(caster, 'weakened') ? 2 : 0;
  }
  function getWeaponDamageType(caster, ability) {
    if (ability?.damageType) return ability.damageType;
    const sub = (caster?.weapon?.subCategory || caster?.weapon?.category || '').toLowerCase();
    if (sub.includes('hammer') || sub.includes('mace') || sub.includes('staff') || sub.includes('focus')) return 'bludgeoning';
    if (sub.includes('axe') || sub.includes('blade')) return 'slashing';
    return 'piercing';
  }
  // Extra damage dice from class passives / enemy-faction mechanics / tree
  // rules that add dice on a hit. Returns { dice: '1d6+1d4' | null }.
  function computePassiveBonus(state, caster, ability, target) {
    if (!caster || !target) return { dice: null };
    const dice = [];
    const lvl = caster.level || 1;
    const add = (d, n = 1) => { for (let i = 0; i < n; i++) dice.push(d); };
    // Generic bonus_damage_vs_condition (Blackpowder Calibration, Structural
    // Harmonics, Mark of Starlight, Malediction Harvest, Canopy Ambush).
    // appliesTo restricts the weapon/ability kind; targetAcMin gates on AC.
    for (const eff of passiveEffectsOfType(caster, 'bonus_damage_vs_condition')) {
      if (eff.targetAcMin && (target.baseDefense || 0) < eff.targetAcMin) continue;
      const conds = eff.conditions || [];
      if (conds.length && !conds.some(c => passiveConditionMet(state, caster, target, c))) continue;
      if (eff.appliesTo && eff.appliesTo.length) {
        const ok = eff.appliesTo.some(kind => {
          if (kind === 'firearm') return !!caster.weapon?.ranged;
          if (kind === 'gadget') return !!(ability?.damageDice || ability?.defenseSave || ability?.isSpellAttack);
          if (kind === 'weapon') return !!(ability?.usesWeapon || ability?.isBasicAttack || ability?.isOffhandStrike);
          return true;
        });
        if (!ok) continue;
      }
      const d = passiveDiceForLevel(eff, lvl);
      if (d) add(d);
      // Oracle tree: Mark of Starlight deals +2d6 additional damage.
      if (caster.classId === 'oracle' && hasTreeRule(caster, 'mark_of_starlight_plus_2d6') && (eff.conditions || []).includes('illuminated')) add('1d6', 2);
    }
    // Generic sneak_attack (Scout Flanker's Exploit).
    for (const eff of passiveEffectsOfType(caster, 'sneak_attack')) {
      const conds = eff.conditions || [];
      if (conds.length && !conds.some(c => passiveConditionMet(state, caster, target, c))) continue;
      const d = passiveDiceForLevel(eff, lvl);
      if (d) add(d);
    }
    // Generic conditional_bonus_damage (Fleshweaver Biomorphic Adaptation:
    // +1d6 below 50% HP; tree rules: both bonuses above 50%, doubled below 25%).
    for (const eff of passiveEffectsOfType(caster, 'conditional_bonus_damage')) {
      const ratio = (caster.hp || 0) / Math.max(1, caster.maxHp || 1);
      const belowQuarter = ratio < 0.25;
      const aboveHalfBoth = ratio >= 0.5 && hasTreeRule(caster, 'adaptation_both_bonuses_above_half_hp');
      const dbl = belowQuarter && hasTreeRule(caster, 'adaptation_bonuses_double_below_quarter_hp');
      if (eff.condition === 'hp_below_half' && (ratio < 0.5 || aboveHalfBoth)) add(eff.dice || '1d6', dbl ? 2 : 1);
      else if (eff.condition === 'hp_at_or_above_half' && (ratio >= 0.5 || aboveHalfBoth)) add(eff.dice || '1d6');
    }
    // Generic bonus_damage_vs_flanked (Feral Ghoul Carrion Pack Hunger).
    for (const eff of passiveEffectsOfType(caster, 'bonus_damage_vs_flanked')) {
      if (isFlanking(state, caster, target)) add(eff.dice || '1d6');
    }
    // Ritualist mechanic — Malediction Web: Hexed enemies take +1d6 from any ally's hit.
    if ((getCondition(target, 'hex_curse') || getCondition(target, 'hexed')) && state?.units?.some(u => u.team === caster.team && u.classId === 'ritualist' && !u.dead && !u.knockedOut)) add('1d6');
    // Natural Beasts — Pack Hunt: after moving 4+ hexes, next attack +1d4.
    if (hasMechanic(caster, 'natural_beasts_pack_hunt') && (caster.walkedThisTurn || 0) >= 4) add('1d4');
    // Ascended Extremists — Purifying Light: +1d4 vs Illuminated heroes.
    if (hasMechanic(caster, 'ascended_extremists_purifying_light') && getCondition(target, 'illuminated')) add('1d4');
    // Stalker tree — quarry takes +1d8 from all allies.
    if (getCondition(target, 'hunters_mark') && state?.units?.some(u => u.team === caster.team && u.classId === 'stalker' && hasTreeRule(u, 'quarry_takes_plus_1d8_from_all_allies'))) add('1d8');
    return { dice: dice.length ? dice.join('+') : null };
  }
  // Flat damage from passives: Stalker +2 poison on weapon hits, Warband
  // Tactician +1 damage aura (allies within the warlord's aura).
  function computePassiveFlat(state, caster, ability, target) {
    if (!caster) return 0;
    let flat = 0;
    // Generic bonus_damage_flat (Stalker Canopy Ambush venom: +2 on weapon hits).
    for (const eff of passiveEffectsOfType(caster, 'bonus_damage_flat')) {
      if (eff.appliesTo && eff.appliesTo.length && !eff.appliesTo.some(kind => kind === 'weapon' ? (ability?.usesWeapon || ability?.isBasicAttack || ability?.isOffhandStrike) : true)) continue;
      flat += eff.value || 0;
    }
    // Generic aura damage bonus (Warlord Warband Tactician +1).
    flat += auraDamageBonus(state, caster);
    // Enemy aura damage penalty (Pale Revenant Grave-Chill Aura: -1).
    flat -= auraDamagePenaltyOn(state, caster);
    return flat;
  }
  // Crit threshold improvements that depend on the target.
  function getPassiveCritMin(state, caster, ability, target) {
    if (!caster || !target) return 20;
    let min = 20;
    // Generic crit_threshold (Scout Twin-Blade Tempo: 19-20 vs Isolated/
    // Bleeding). The effect carries no appliesTo, so it is scoped to
    // off-hand strikes per the passive's name.
    if (ability?.isOffhandStrike) {
      for (const eff of passiveEffectsOfType(caster, 'crit_threshold')) {
        const conds = eff.conditions || [];
        if (conds.length && !conds.some(c => passiveConditionMet(state, caster, target, c))) continue;
        min = Math.min(min, eff.value || 19);
      }
    }
    return min;
  }
  // Pull a unit toward the puller by up to `hexes` hexes (Sparkbearer
  // magnetism, tendril hooks, sky hooks). Applies the pulled-damage /
  // cannot-move tree rules when the puller is a Sparkbearer.
  function pullTargetToward(state, puller, target, hexes, vfxEvents) {
    if (!state || !target || target.knockedOut || target.dead || !hexes) return 0;
    // v3 Dwarf Stoneform: ignore the first forced movement (push or pull)
    // each round (tracked per round; the dwarf's knockback immunity covers
    // later ones).
    if (hasMechanic(target, 'dwarf_stoneform') && target._stoneformRound !== (state.round || 1)) {
      target._stoneformRound = state.round || 1;
      if (state) state.logs.push(`🪨 Stoneform! ${target.name} ignored the forced pull!`);
      return 0;
    }
    let moved = 0;
    for (let i = 0; i < hexes; i++) {
      const dq = Math.sign(puller.q - target.q);
      const dr = Math.sign(puller.r - target.r);
      if (dq === 0 && dr === 0) break;
      const nq = target.q + dq;
      const nr = target.r + dr;
      const nt = state.board.tiles.get(Hex.hexKey(nq, nr));
      if (!nt || nt.blocked || getUnitAt(state, nq, nr, true)) break;
      target.q = nq; target.r = nr; moved++;
      if (puller.classId === 'sparkbearer' && hasTreeRule(puller, 'pulled_enemies_take_1d6_per_hex')) {
        const pr = applyDamageToUnit(state, target, rollDice('1d6').sum, { attacker: puller, damageType: 'arcane', isReactionDmg: true, vfxEvents });
        if (state) state.logs.push(`\u{1f9f2} Magnetic drag! ${target.name} took -${pr.dealt} HP being pulled!`);
      }
      if (target.knockedOut || target.dead) break;
    }
    if (moved > 0 && puller.classId === 'sparkbearer' && hasTreeRule(puller, 'pulled_enemies_cannot_move_next_turn')) {
      target._cannotMoveNextTurn = true;
      if (state) state.logs.push(`\u{1f9f2} Iron Grip! ${target.name} cannot move on its next turn!`);
    }
    if (moved > 0) recomputeFogOfWar(state);
    return moved;
  }
  // Oracle Foreseen Paths: 2 charges per arena (4 with the Fate Mastery
  // tree rule). Lazy-init so units built before this fix still get charges.
  function getForeseenCharges(unit) {
    if (unit._foreseenCharges === undefined) unit._foreseenCharges = hasTreeRule(unit, 'foreseen_reroll_affects_2_allies') ? 4 : 2;
    return unit._foreseenCharges;
  }
  function findForeseenOracle(state, ally) {
    if (!state || !ally) return null;
    return state.units.find(u => u.team === ally.team && u.classId === 'oracle' && u.uid !== ally.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, ally) <= 6 && getForeseenCharges(u) > 0) || null;
  }
  // Elf Aether Field: allies within 3 hexes of an Elf ignore difficult terrain.
  function elfAuraIgnoreTerrain(state, unit) {
    if (!state || !unit) return false;
    return state.units.some(u => u.team === unit.team && u.lineageId === 'elf' && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= 3);
  }

  // ---- Generic passive-effect engine (data-driven, 2026-12-05) ----
  // Passives carry {effect:{type,...}} (compound = {type:'compound',effects:[...]}).
  // These read unit.passives (heroes: derived.passives = [lineage.passive,
  // ...class passives]; enemies: template passives), so data-side passive
  // changes work without new hardcoded branches.
  function flattenPassiveEffects(unit) {
    const out = [];
    for (const p of (unit?.passives || [])) {
      const eff = p?.effect;
      if (!eff) continue;
      if (eff.type === 'compound' && Array.isArray(eff.effects)) out.push(...eff.effects);
      else out.push(eff);
    }
    return out;
  }
  function passiveEffectsOfType(unit, type) {
    return flattenPassiveEffects(unit).filter(e => e.type === type);
  }
  // Only the stat_modifiers keys the fixed lineage fields do NOT already
  // cover are read here (killHealFlat, killHealPerLevel, leechOnAfflicted,
  // brushCoverAC, critThreshold). bonusHp/attackMod/damageMod/acMod/dcMod/
  // initBonus/speed/sightRange/regenPerTurn/saveAdvantages/condAdvantages/
  // resistTypes/knockbackImmune/proneImmune/ignoreDifficultTerrain/
  // condImmunities/damageReduction/undyingOnce are already applied from
  // the lineage fixed fields in computeHeroDerived — do NOT re-apply them.
  function statModValue(unit, key) {
    for (const e of flattenPassiveEffects(unit)) {
      if (e.type === 'stat_modifiers' && e[key] !== undefined) return e[key];
    }
    return undefined;
  }
  // Does a passive condition token hold for this attack?
  function passiveConditionMet(state, caster, target, cond) {
    switch (cond) {
      case 'flanking': return isFlanking(state, caster, target);
      case 'hidden': return !!getCondition(caster, 'stealth');
      case 'advantage': {
        const adv = state ? computeAdvantageState(state, caster, target, !!caster.weapon?.ranged) : { mode: 'normal' };
        return adv.mode === 'advantage';
      }
      case 'brush_cover': {
        const tile = state?.board?.tiles?.get(Hex.hexKey(caster.q, caster.r));
        return tile?.terrain === 'bush';
      }
      case 'hexed': return !!(getCondition(target, 'hex_curse') || getCondition(target, 'hexed'));
      case 'debuffed': return isDebuffed(target);
      case 'isolated': return isIsolated(state, target);
      default: return !!getCondition(target, cond);
    }
  }
  function passiveDiceForLevel(effect, level) {
    if ((level || 1) >= 8 && effect.diceAtLevel8) return effect.diceAtLevel8;
    if ((level || 1) >= 5 && effect.diceAtLevel5) return effect.diceAtLevel5;
    return effect.dice || null;
  }
  // Generic aura: sum a numeric key (acBonus/attackBonus/damageBonus) from
  // allies' aura_stat_bonus effects within radius (warlord tree rules expand it).
  function sumAuraStatBonus(state, unit, key) {
    if (!state || !unit) return 0;
    let sum = 0;
    for (const holder of state.units) {
      if (holder.team !== unit.team || holder.dead || holder.knockedOut) continue;
      for (const eff of passiveEffectsOfType(holder, 'aura_stat_bonus')) {
        if (!(eff[key] > 0)) continue;
        let radius = eff.radius || 3;
        if (holder.classId === 'warlord') radius = Math.max(radius, warlordAuraRadius(holder));
        if (Hex.hexDistance(holder, unit) > radius) continue;
        if (eff.target === 'allies' && holder.uid === unit.uid) continue;
        sum += eff[key];
      }
    }
    return sum;
  }
  function auraAttackBonus(state, unit) { return sumAuraStatBonus(state, unit, 'attackBonus'); }
  function auraDamageBonus(state, unit) { return sumAuraStatBonus(state, unit, 'damageBonus'); }
  function auraSaveBonus(state, unit) {
    if (!state || !unit) return 0;
    let sum = 0;
    for (const holder of state.units) {
      if (holder.team !== unit.team || holder.dead || holder.knockedOut) continue;
      for (const eff of passiveEffectsOfType(holder, 'aura_save_bonus')) {
        if (!(eff.saveBonus > 0)) continue;
        if (Hex.hexDistance(holder, unit) > (eff.radius || 4)) continue;
        if (eff.target === 'allies' && holder.uid === unit.uid) continue;
        sum += eff.saveBonus;
      }
    }
    return sum;
  }
  function summonAuraBonusFor(state, unit, key) {
    if (!state || !unit) return 0;
    let sum = 0;
    for (const eff of passiveEffectsOfType(unit, 'summon_aura_bonus')) {
      if (!(eff[key] > 0)) continue;
      const near = state.units.some(u => u.isSummon && u.summonType === eff.summonId && u.ownerUid === unit.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= (eff.radius || 4));
      if (near) sum += eff[key];
    }
    return sum;
  }
  // Order Bandits Salvage Discipline: +1 Attack while adjacent to another
  // Order Bandit.
  function banditSalvageAtk(state, unit) {
    if (!state || !unit || !hasMechanic(unit, 'order_bandits_salvage_discipline')) return 0;
    return state.units.some(u => u.team === unit.team && u.uid !== unit.uid && !u.dead && !u.knockedOut && Hex.hexDistance(u, unit) <= 1) ? 1 : 0;
  }
  function auraDamagePenaltyOn(state, caster) {
    if (!state || !caster) return 0;
    let pen = 0;
    for (const holder of state.units) {
      if (holder.team === caster.team || holder.dead || holder.knockedOut) continue;
      for (const eff of passiveEffectsOfType(holder, 'aura_damage_penalty')) {
        if (Hex.hexDistance(holder, caster) <= (eff.radius || 1)) pen += eff.damagePenalty || 0;
      }
    }
    return pen;
  }

  // ---------------- ABILITY SLOTS ----------------
  function getSlotUnlockLevels(db, heroData) {
    const lineage = getLineageById(db, heroData.lineageId);
    const cls = getClassById(db, heroData.classId);
    const unlock = lineage.slotUnlock || cls.slotUnlock || {};
    return { raceSlot2Level: unlock.raceSlot2Level || 4, classSlot3Level: unlock.classSlot3Level || 6 };
  }

  function getAbilityPool(db, heroData) {
    // v3 pool: every ability whose minLevel is reached (class 3/5/7, race
    // 4/6/8) plus tree-unlocked ones. The v2 learnedSkills list is no longer
    // the gate — minLevel is. Tree-unlocked ids with no ability definition
    // in the data are skipped (data gap, tolerated).
    const lineage = getLineageById(db, heroData.lineageId);
    const cls = getClassById(db, heroData.classId);
    const level = heroData.level || 1;
    const unlocked = heroData.treeUnlockedAbilities || [];
    const classPool = (cls.abilities || [])
      .filter(a => (a.minLevel || 1) <= level || unlocked.includes(a.id))
      .map(a => ({ ...a, sourceLabel: cls.name, isRacialAbility: false }));
    const racePool = (lineage.abilities || [])
      .filter(a => (a.minLevel || 1) <= level || unlocked.includes(a.id))
      .map(a => ({ ...a, isRacialAbility: true, sourceLabel: lineage.name }));
    return { race: racePool, class: classPool };
  }

  function ensureHeroAbilitySlots(db, heroData) {
    const unlock = getSlotUnlockLevels(db, heroData);
    const level = heroData.level || 1;
    const raceSlots = level >= unlock.raceSlot2Level ? 2 : 1;
    const classSlots = level >= unlock.classSlot3Level ? 3 : 2;
    const pool = getAbilityPool(db, heroData);
    let equippedRace = (heroData.equippedRaceAbilities || []).filter(id => pool.race.some(a => a.id === id)).slice(0, raceSlots);
    let equippedClass = (heroData.equippedClassAbilities || []).filter(id => pool.class.some(a => a.id === id)).slice(0, classSlots);
    // Lv1 auto-equip: the starters (2 class + 1 race) are FIXED, not a
    // choice — they always equip. With v2 data (no starterAbility flags on
    // some abilities) the unique-fill below covers a single-ability pool.
    for (const a of pool.race) {
      if (equippedRace.length >= raceSlots) break;
      if (a.starterAbility && !equippedRace.includes(a.id)) equippedRace.push(a.id);
    }
    for (const a of pool.class) {
      if (equippedClass.length >= classSlots) break;
      if (a.starterAbility && !equippedClass.includes(a.id)) equippedClass.push(a.id);
    }
    // v3 issue #11: a newly unlocked slot is left EMPTY (and marked as a
    // pending player choice) when more than one ability is eligible for it
    // — the level-up modal presents the choice (equipAbility fills it).
    // Auto-fill happens ONLY when exactly one eligible ability exists for
    // that slot. Already-equipped abilities are never removed.
    const pendingSlotChoices = [];
    const fillIfUnique = (equipped, poolList, maxSlots, slotKind) => {
      while (equipped.length < maxSlots) {
        const eligible = poolList.filter(a => !equipped.includes(a.id));
        if (eligible.length === 1) {
          equipped.push(eligible[0].id);
        } else {
          if (eligible.length > 1) pendingSlotChoices.push({ slotKind, slotIndex: equipped.length });
          break;
        }
      }
    };
    fillIfUnique(equippedRace, pool.race, raceSlots, 'race');
    fillIfUnique(equippedClass, pool.class, classSlots, 'class');
    heroData.equippedRaceAbilities = equippedRace;
    heroData.equippedClassAbilities = equippedClass;
    heroData.pendingSlotChoices = pendingSlotChoices;
    return { equippedRaceAbilities: equippedRace, equippedClassAbilities: equippedClass, raceSlots, classSlots, raceSlot2Level: unlock.raceSlot2Level, classSlot3Level: unlock.classSlot3Level, pendingSlotChoices };
  }

  // Equip/swap an ability into a slot. slotKind: 'race' | 'class'.
  // slotIndex (0-based) replaces that exact slot; without it, fills a free
  // slot or reports needsReplace when full.
  function equipAbility(db, heroData, abilityId, slotKind, slotIndex) {
    const slot = ensureHeroAbilitySlots(db, heroData);
    const pool = getAbilityPool(db, heroData);
    const poolList = slotKind === 'race' ? pool.race : pool.class;
    if (!poolList.some(a => a.id === abilityId)) return { ok: false, reason: 'Ability is not in this hero\'s pool.' };
    const list = slotKind === 'race' ? slot.equippedRaceAbilities : slot.equippedClassAbilities;
    const max = slotKind === 'race' ? slot.raceSlots : slot.classSlots;
    if (list.includes(abilityId)) return { ok: true, alreadyEquipped: true };
    if (slotIndex !== undefined && slotIndex !== null && slotIndex >= 0 && slotIndex < max) {
      list[slotIndex] = abilityId;
    } else if (list.length < max) {
      list.push(abilityId);
    } else {
      return { ok: false, reason: `No free ${slotKind} slot (max ${max}) — replace one.`, needsReplace: true, equipped: list.slice() };
    }
    if (slotKind === 'race') heroData.equippedRaceAbilities = list;
    else heroData.equippedClassAbilities = list;
    return { ok: true, equippedRaceAbilities: heroData.equippedRaceAbilities.slice(), equippedClassAbilities: heroData.equippedClassAbilities.slice() };
  }

  // ---------------- CLASS-ONLY TALENT TREE ----------------
  // Contract: classes.json talentTree {branches:[{id,name,description,
  // nodes:[{id,name,level,description,effect}]}]} — 3 branches x 5 nodes,
  // 1 tree point per level. Fallback (v2 data): synthesize a tree from the
  // legacy feat catalog so the UI still works before the data rewrite lands.
  function getTalentTree(db, heroData) {
    const cls = getClassById(db, heroData.classId);
    if (cls.talentTree && Array.isArray(cls.talentTree.branches) && cls.talentTree.branches.length) {
      return cls.talentTree;
    }
    const lineage = getLineageById(db, heroData.lineageId);
    const pool = BG3_FEATS.filter(f => (!f.lineageId || f.lineageId === lineage.id) && (!f.classId || f.classId === cls.id));
    pool.sort((a, b) => (a.minLevel || 2) - (b.minLevel || 2));
    const defs = [
      { id: 'might', name: 'Might', description: 'Offense, damage and finishing blows.' },
      { id: 'cunning', name: 'Cunning', description: 'Tricks, mobility and reactions.' },
      { id: 'resolve', name: 'Resolve', description: 'Defense, endurance and recovery.' }
    ];
    const levels = [2, 3, 4, 6, 8];
    return {
      branches: defs.map((b, bi) => ({
        ...b,
        nodes: pool.filter((_, i) => i % 3 === bi).slice(0, 5).map((f, i) => ({
          id: `tree_${f.id}`,
          name: f.name,
          level: levels[i] || f.minLevel || 2,
          description: f.description,
          effect: { type: 'feat', featId: f.id }
        }))
      }))
    };
  }

  function findTreeNode(db, heroData, nodeId) {
    const tree = getTalentTree(db, heroData);
    for (const branch of tree.branches || []) {
      const idx = (branch.nodes || []).findIndex(n => n.id === nodeId);
      if (idx >= 0) return { branch, node: branch.nodes[idx], index: idx };
    }
    return null;
  }

  function getAvailableTreeNodes(db, heroData) {
    const tree = getTalentTree(db, heroData);
    const purchased = new Set(heroData.treeNodesPurchased || []);
    const points = heroData.treePoints || 0;
    const level = heroData.level || 1;
    const out = [];
    for (const branch of tree.branches || []) {
      (branch.nodes || []).forEach((node, i) => {
        let status = 'available';
        let reason = '';
        if (purchased.has(node.id)) { status = 'purchased'; reason = 'Purchased'; }
        else if ((node.level || 1) > level) { status = 'locked'; reason = `Requires level ${node.level}`; }
        else if (i > 0 && !purchased.has(branch.nodes[i - 1].id)) { status = 'locked'; reason = `Buy "${branch.nodes[i - 1].name}" first`; }
        else if (points < 1) { status = 'locked'; reason = 'No tree points (level up to gain one)'; }
        out.push({ branchId: branch.id, branchName: branch.name, node, status, reason });
      });
    }
    return out;
  }

  function purchaseTreeNode(db, heroData, nodeId) {
    const found = findTreeNode(db, heroData, nodeId);
    if (!found) return { ok: false, reason: 'Unknown tree node.' };
    const { branch, node, index } = found;
    const purchased = heroData.treeNodesPurchased || (heroData.treeNodesPurchased = []);
    if (purchased.includes(nodeId)) return { ok: false, reason: 'Node already purchased.' };
    if ((node.level || 1) > (heroData.level || 1)) return { ok: false, reason: `Requires level ${node.level}.` };
    if (index > 0 && !purchased.includes(branch.nodes[index - 1].id)) return { ok: false, reason: `Buy "${branch.nodes[index - 1].name}" first.` };
    if ((heroData.treePoints || 0) < 1) return { ok: false, reason: 'No tree points left.' };
    heroData.treePoints -= 1;
    purchased.push(nodeId);
    const eff = node.effect || {};
    if (eff.type === 'feat' && eff.featId) {
      heroData.bgFeats = heroData.bgFeats || [];
      if (!heroData.bgFeats.includes(eff.featId)) heroData.bgFeats.push(eff.featId);
    }
    if ((eff.type === 'unlock_ability' || eff.type === 'ability_unlock') && eff.abilityId) {
      heroData.treeUnlockedAbilities = heroData.treeUnlockedAbilities || [];
      if (!heroData.treeUnlockedAbilities.includes(eff.abilityId)) heroData.treeUnlockedAbilities.push(eff.abilityId);
    }
    ensureHeroAbilitySlots(db, heroData);
    return { ok: true, node };
  }

  function collectTreeNodeEffects(db, heroData) {
    // Real v3 data effect types: ability_unlock {abilityId},
    // ability_upgrade {abilityId, ...fields merged onto the ability},
    // new_rule {rule} (stored as a flag string, wired where feasible in the
    // combat paths; unmapped rules stay visible as passive flags).
    // The contract's older types (ability_damage_dice, unlock_ability,
    // cooldown_reduction, damage_flat, attack_bonus, hp_flat, crit_bonus,
    // passive_flag, feat) are still honoured for tolerance.
    const out = { attack: 0, damageFlat: 0, hpFlat: 0, critBonus: 0, cooldownReduction: 0, damageDiceByAbility: {}, unlockAbilityIds: [], passiveFlags: [], treeAbilityUpgrades: {} };
    const purchased = heroData.treeNodesPurchased || [];
    if (!purchased.length) return out;
    const tree = getTalentTree(db, heroData);
    const byId = {};
    for (const b of tree.branches || []) for (const n of b.nodes || []) byId[n.id] = n;
    for (const id of purchased) {
      const node = byId[id];
      if (!node) continue;
      const eff = node.effect || {};
      switch (eff.type) {
        case 'ability_damage_dice': {
          const cur = out.damageDiceByAbility[eff.abilityId];
          if (!cur || parseDice(eff.dice).avg > parseDice(cur).avg) out.damageDiceByAbility[eff.abilityId] = eff.dice;
          break;
        }
        case 'unlock_ability':
        case 'ability_unlock': out.unlockAbilityIds.push(eff.abilityId); break;
        case 'ability_upgrade': {
          const cur = out.treeAbilityUpgrades[eff.abilityId] || {};
          const { type, abilityId, ...rest } = eff;
          out.treeAbilityUpgrades[eff.abilityId] = { ...cur, ...rest };
          break;
        }
        case 'new_rule': out.passiveFlags.push(eff.rule || node.id); break;
        case 'cooldown_reduction': out.cooldownReduction += eff.value || 1; break;
        case 'damage_flat': out.damageFlat += eff.value || 0; break;
        case 'attack_bonus': out.attack += eff.value || 0; break;
        case 'hp_flat': out.hpFlat += eff.value || 0; break;
        case 'crit_bonus': out.critBonus += eff.value || 1; break;
        case 'passive_flag': out.passiveFlags.push(eff.flag || node.id); break;
        case 'feat': break; // applied through bgFeats in purchaseTreeNode
        default: out.passiveFlags.push(node.id); break; // effect-less node = new passive flag
      }
    }
    return out;
  }

  // Level-up: +1 tree point (no random draw). Called by the UI on arena victory.
  function grantLevelUp(db, heroData) {
    heroData.treePoints = (heroData.treePoints || 0) + 1;
    const slots = ensureHeroAbilitySlots(db, heroData);
    return { treePoints: heroData.treePoints, slots };
  }

  // ---------------- RACE / CLASS / ENEMY-FACTION MECHANICS ----------------
  // Mechanics are data-driven: a mechanic object is {id, name, description,
  // hook}. `hook` is the event that fires it (on_turn_start, on_damaged,
  // on_kill, on_move, on_attack, on_defend, on_lethal, on_death). Dispatch
  // matches by hook OR by mechanic id, so either convention in the data
  // works. Unknown mechanic ids log a warning once — they never crash.
  const _warnedMechanicIds = new Set();
  const MECHANIC_HANDLERS = {
    revive_once(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.revive_once) return false;
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.revive_once = true;
      u.hp = 1;
      if (state) state.logs.push(`✨ ${u.name} refuses to fall — ${ctx.mechanic?.name || 'Revive Once'} leaves them at 1 HP!`);
      if (ctx.vfxEvents) ctx.vfxEvents.push({ type: 'heal', q: u.q, r: u.r, text: 'REVIVE ONCE! 1 HP', color: '#fde047' });
      return true;
    },
    ignore_push() { return true; }, // consulted via hasMechanic in pushTargetBackward
    adapt_resist(state, ctx) {
      const u = ctx.unit;
      if (!ctx.damageType) return false;
      addOrRefreshCondition(u, { id: 'adapted', duration: 2, resistType: ctx.damageType });
      if (state) state.logs.push(`🧬 ${u.name} adapted — now resists ${ctx.damageType} (-50%)!`);
      return true;
    },
    tech_shield(state, ctx) {
      const u = ctx.unit;
      let n = 0;
      for (const al of state.units) {
        if (al.team !== u.team || al.uid === u.uid || al.dead || al.knockedOut) continue;
        if (Hex.hexDistance(u, al) <= 2) { al.shield = (al.shield || 0) + 2; n++; }
      }
      if (n > 0 && state) state.logs.push(`🛡️ ${u.name}'s Tech Shield grants +2 Shield to ${n} nearby ${n === 1 ? 'ally' : 'allies'}!`);
      return n > 0;
    },
    zone_control(state, ctx) {
      const u = ctx.unit;
      let n = 0;
      for (const other of state.units) {
        if (other.team === u.team || other.dead || other.knockedOut) continue;
        if (Hex.hexDistance(u, other) <= 2) {
          if (addOrRefreshCondition(other, { id: 'slowed', duration: 1 })) n++;
        }
      }
      if (n > 0 && state) state.logs.push(`🕸️ ${u.name}'s Zone Control slows ${n} nearby ${n === 1 ? 'enemy' : 'enemies'}!`);
      return n > 0;
    },
    rage_on_damage(state, ctx) {
      const u = ctx.unit;
      u.rageBonus = Math.min(3, (u.rageBonus || 0) + 1);
      return true;
    },
    rise_again(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.rise_again) return false;
      if (Math.random() >= 0.5) return false;
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.rise_again = true;
      u.hp = Math.max(1, Math.ceil((u.maxHp || 10) / 2));
      if (state) state.logs.push(`🧟 ${u.name} rises again at ${u.hp} HP!`);
      if (ctx.vfxEvents) ctx.vfxEvents.push({ type: 'heal', q: u.q, r: u.r, text: 'RISE AGAIN!', color: '#a855f7' });
      return true;
    },
    ambush() { return false; }, // advantage applied in computeAdvantageState via hasMechanic
    overclock(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.overclock) return false;
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.overclock = true;
      u.actionsLeft = (u.actionsLeft || 0) + 1;
      if (state) state.logs.push(`⚡ ${u.name} overclocks — +1 Action (once per arena)!`);
      return true;
    },
    // ---- Real v3 race/class/enemy-faction mechanics (data agent) ----
    // Human: once per arena, drop to 0 HP -> rally at 6+Level HP, cleanse,
    // adjacent allies +4 Shield.
    human_second_wind_protocol(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.human_second_wind_protocol) return false;
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.human_second_wind_protocol = true;
      u.hp = Math.min(u.maxHp, 6 + (u.level || 1));
      u.conditions = (u.conditions || []).filter(c => c.id === 'downed' || c.id === 'concentrating');
      for (const al of state.units) {
        if (al.team === u.team && al.uid !== u.uid && !al.dead && !al.knockedOut && Hex.hexDistance(u, al) <= 1) {
          al.shield = (al.shield || 0) + 4;
        }
      }
      if (state) state.logs.push(`✨ Healing Device! ${u.name} rallies at ${u.hp} HP and shields nearby allies!`);
      if (ctx.vfxEvents) ctx.vfxEvents.push({ type: 'heal', q: u.q, r: u.r, text: 'HEALING DEVICE!', color: '#fde047' });
      return true;
    },
    // Undead: first time each arena at 0 HP, rise again at half HP —
    // UNLESS the killing blow was radiant or fire (preventedByDamageTypes).
    undead_deathless_hunger(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.undead_deathless_hunger) return false;
      const prevented = ctx.mechanic?.preventedByDamageTypes || ['radiant', 'fire'];
      if (ctx.damageType && prevented.includes(ctx.damageType)) {
        if (state) state.logs.push(`🧟 Deathless Hunger denied! ${u.name} was struck down by ${ctx.damageType} and stays dead!`);
        return false;
      }
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.undead_deathless_hunger = true;
      u.hp = Math.max(1, Math.ceil((u.maxHp || 10) / 2));
      if (state) state.logs.push(`🧟 Deathless Hunger! ${u.name} rises again at ${u.hp} HP!`);
      if (ctx.vfxEvents) ctx.vfxEvents.push({ type: 'heal', q: u.q, r: u.r, text: 'DEATHLESS!', color: '#a855f7' });
      return true;
    },
    // Orckin: first time each arena taking a new damage type, adapt (-50%
    // to that type for the rest of the arena).
    orckin_crater_adaptation(state, ctx) {
      const u = ctx.unit;
      if (!ctx.damageType) return false;
      u._adaptedTypes = u._adaptedTypes || new Set();
      if (u._adaptedTypes.has(ctx.damageType)) return false;
      u._adaptedTypes.add(ctx.damageType);
      u.resistTypes = u.resistTypes || [];
      if (!u.resistTypes.includes(ctx.damageType)) u.resistTypes.push(ctx.damageType);
      if (state) state.logs.push(`🧬 Crater Adaptation! ${u.name} adapted to ${ctx.damageType} (-50% for the rest of the arena)!`);
      return true;
    },
    // Fleshweaver: taking unresisted damage grows a Mutation charge (max 3);
    // each charge adds +1 damage to the next attack (consumed on the hit).
    fleshweaver_adaptive_organs(state, ctx) {
      const u = ctx.unit;
      if (!ctx.damageType) return false;
      if ((u.resistTypes || []).includes(ctx.damageType)) return false;
      u._mutationCharges = Math.min(3, (u._mutationCharges || 0) + 1);
      return true;
    },
    // Ghoulkin: on a kill, devour strengths — the PLAYER chooses +1 AC, +1
    // damage or +2 HP/turn regeneration (max 3 adaptations held) until end
    // of arena. The choice is recorded, not auto-picked.
    ghoulkin_adaptive_feast(state, ctx) {
      const u = ctx.unit;
      if ((u._feastCount || 0) >= 3) return false;
      const m = ctx.mechanic || {};
      pushPendingChoice(state, {
        choiceId: 'ghoulkin_adaptive_feast',
        unitUid: u.uid, unitName: u.name,
        title: 'Adaptive Feast',
        description: `${u.name} devoured the kill — choose which strength to absorb (holds ${(u._feastCount || 0) + 1}/3 adaptations). ${m.description || ''}`,
        options: [
          { id: 'feast_ac', name: '+1 AC', description: 'Thickened hide: +1 AC until the end of the arena.' },
          { id: 'feast_damage', name: '+1 Damage', description: 'Sharpened hunger: +1 damage on all attacks until the end of the arena.' },
          { id: 'feast_regen', name: '+2 HP/turn', description: 'Regeneration: heal +2 HP at the start of each of your turns until the end of the arena.' },
        ],
      });
      return true;
    },
    // Wild Impure: when an ally falls, survivors gain +1 damage and heal 4.
    wild_impure_feral_adaptation(state, ctx) {
      const u = ctx.unit;
      u._feralDamage = (u._feralDamage || 0) + 1;
      const hg = healUnit(state, u, 4);
      if (state) state.logs.push(`🐺 Feral Adaptation! ${u.name} grows hungrier (+1 damage${hg > 0 ? `, +${hg} HP` : ''})!`);
      return true;
    },
    // Forged Overclock Core (choice): once per arena at turn start, the
    // PLAYER is asked "Overclock now?" — Yes: +1 Bonus Action and +1d6 damage
    // until end of turn, then Slowed (consumes the once-per-arena use only
    // on Yes). No: the use is kept and the prompt returns next turn.
    forged_overclock(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.forged_overclock) return false;
      const m = ctx.mechanic || {};
      pushPendingChoice(state, {
        choiceId: 'forged_overclock',
        unitUid: u.uid, unitName: u.name,
        title: 'Overclock Core',
        description: `${m.description || 'Overclock now?'} (once per arena — answering No keeps the use for a later turn).`,
        options: [
          { id: 'yes', name: 'Yes — Overclock!', description: '+1 Bonus Action and +1d6 damage until end of turn, then Slowed for 1 turn.' },
          { id: 'no', name: 'No — hold it', description: 'Keep the once-per-arena Overclock for a later turn.' },
        ],
      });
      return true;
    },
    // Beastkin Primal Metamorphosis (choice): at the start of each turn the
    // PLAYER chooses Swift (+2 mov) / Thick Hide (+1 AC) / Rending Claws
    // (+1d4 damage) until next turn — never the same adaptation twice in a
    // row. The choice is recorded, not auto-rotated.
    beastkin_primal_metamorphosis(state, ctx) {
      const u = ctx.unit;
      const m = ctx.mechanic || {};
      const last = u._beastkinLastAdaptation;
      const all = [
        { id: 'swift', name: 'Swift', description: '+2 Movement until your next turn.' },
        { id: 'hide', name: 'Thick Hide', description: '+1 AC until your next turn.' },
        { id: 'claws', name: 'Rending Claws', description: '+1d4 damage on your attacks until your next turn.' },
      ];
      const options = all.filter(o => o.id !== last);
      pushPendingChoice(state, {
        choiceId: 'beastkin_primal_metamorphosis',
        unitUid: u.uid, unitName: u.name,
        title: 'Primal Metamorphosis',
        description: `${m.description || 'Choose one adaptation for this turn.'}${last ? ` (You cannot pick ${last === 'swift' ? 'Swift' : last === 'hide' ? 'Thick Hide' : 'Rending Claws'} again — you used it last turn.)` : ''}`,
        options,
      });
      return true;
    },
    // Sparkbearer Magnetic Polarity (choice): at the start of each turn the
    // PLAYER chooses Attract or Repel. Attract pulls enemies within 3 hexes
    // 1 hex toward the sparkbearer; Repel pushes enemies that end their
    // movement adjacent to the sparkbearer 1 hex away (see executeMove).
    sparkbearer_magnetic_polarity(state, ctx) {
      const u = ctx.unit;
      // v3 Sparkbearer tree Magnetar (once_per_arena_pull_all_within_4):
      // once per arena, pull ALL enemies within 4 hexes 2 hexes toward you.
      // This is a separate automatic tree effect — it fires here and does NOT
      // replace the polarity choice below (the flag is only consumed when
      // something was actually pulled).
      if (hasTreeRule(u, 'once_per_arena_pull_all_within_4') && !u._magnetarUsed) {
        let n = 0;
        for (const foe of state.units) {
          if (foe.team === u.team || foe.dead || foe.knockedOut) continue;
          if (Hex.hexDistance(u, foe) <= 4) n += pullTargetToward(state, u, foe, 2, ctx.vfxEvents);
        }
        if (n > 0) {
          u._magnetarUsed = true;
          if (state) state.logs.push(`🧲 Magnetar! ${u.name} dragged enemies 2 hexes closer!`);
        }
      }
      const m = ctx.mechanic || {};
      pushPendingChoice(state, {
        choiceId: 'sparkbearer_magnetic_polarity',
        unitUid: u.uid, unitName: u.name,
        title: 'Magnetic Polarity',
        description: m.description || 'Choose a polarity for this turn.',
        options: [
          { id: 'attract', name: 'Attract', description: 'Enemies within 3 hexes are pulled 1 hex toward you.' },
          { id: 'repel', name: 'Repel', description: 'Enemies that end their movement adjacent to you are pushed 1 hex away.' },
        ],
      });
      return true;
    },
    // Battle Engineer Modular Loadout (arena-start choice): the PLAYER
    // chooses one gadget mod for the whole arena — Long Barrels (+1 firearm
    // range), Shrapnel Mix (+1d4 grenade damage) or Reinforced Turret (+5
    // turret HP, +1 turret AC). Never auto-picked.
    engineer_modular_loadout(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.engineer_modular_loadout) return false;
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.engineer_modular_loadout = true;
      const m = ctx.mechanic || {};
      pushPendingChoice(state, {
        choiceId: 'engineer_modular_loadout',
        unitUid: u.uid, unitName: u.name,
        title: 'Modular Loadout',
        description: m.description || 'Choose one gadget mod for the whole arena.',
        options: [
          { id: 'long_barrels', name: 'Long Barrels', description: '+1 firearm range for the whole arena.' },
          { id: 'shrapnel_mix', name: 'Shrapnel Mix', description: 'Shrapnel Frag Grenade deals +1d4 damage for the whole arena.' },
          { id: 'reinforced_turret', name: 'Reinforced Turret', description: 'Your Clockwork Turret gains +5 HP and +1 AC for the whole arena.' },
        ],
      });
      return true;
    },
    // Warlord War Doctrine (arena-start choice): the PLAYER chooses one
    // doctrine for the whole arena — Assault (allies that moved 3+ hexes
    // deal +1 damage), Bulwark (allies adjacent to the Warlord gain +1 AC)
    // or Hunt (allies deal +1d4 damage to Exposed enemies). Never auto-picked.
    warlord_war_doctrine(state, ctx) {
      const u = ctx.unit;
      if (u.mechanicUsedOnce?.warlord_war_doctrine) return false;
      u.mechanicUsedOnce = u.mechanicUsedOnce || {};
      u.mechanicUsedOnce.warlord_war_doctrine = true;
      const m = ctx.mechanic || {};
      pushPendingChoice(state, {
        choiceId: 'warlord_war_doctrine',
        unitUid: u.uid, unitName: u.name,
        title: 'War Doctrine',
        description: m.description || 'Choose a doctrine for the whole arena.',
        options: [
          { id: 'assault', name: 'Assault', description: 'Allies that moved 3+ hexes deal +1 damage.' },
          { id: 'bulwark', name: 'Bulwark', description: 'Allies adjacent to the Warlord gain +1 AC.' },
          { id: 'hunt', name: 'Hunt', description: 'Allies deal +1d4 damage to Exposed enemies.' },
        ],
      });
      return true;
    },
    // Order Bandits Salvage Discipline: when an ally is slain, the survivor
    // immediately moves up to 3 hexes for free. The +1 Attack while adjacent
    // to another Order Bandit lives in banditSalvageAtk (attack bonus).
    order_bandits_salvage_discipline(state, ctx) {
      const u = ctx.unit;
      u.movLeft = (u.movLeft || 0) + 3;
      u.maxMovThisTurn = (u.maxMovThisTurn || 0) + 3;
      if (state) state.logs.push(`🔧 Salvage Discipline! ${u.name} repositions (+3 mov) after an ally fell!`);
      return true;
    },
    // ---- Stubs: these mechanics are handled inline at their trigger point
    // (see the call sites), so dispatch is a no-op rather than a warning. ----
    // Dwarf Stoneform is checked in pushTargetBackward / pullTargetToward /
    // addOrRefreshCondition (it must answer "ignore this?" synchronously).
    dwarf_stoneform() { return false; },
    elf_aether_field() { return false; },
    warrior_shield_wall() { return false; },
    woodfolk_sylvan_swap() { return false; },
    stalker_ghost_trail() { return false; },
    aetherborn_winged_momentum() { return false; },
    unnatural_beasts_meteor_corruption() { return false; },
    oracle_foreseen_paths() { return false; },
    scout_slipstream() { return false; },
    ascended_extremists_purifying_light() { return false; },
    ritualist_malediction_web() { return false; }
  };

  function collectUnitMechanics(db, heroData, template) {
    const out = [];
    const push = (m, source) => {
      if (!m) return;
      const mech = typeof m === 'string' ? { id: m, name: m, description: '', hook: null } : { ...m };
      if (!mech.id) return;
      if (out.some(x => x.id === mech.id)) return;
      out.push({ ...mech, source: source || mech.source || 'unit' });
    };
    if (heroData && db) {
      const lineage = getLineageById(db, heroData.lineageId);
      const cls = getClassById(db, heroData.classId);
      push(lineage.mechanic, 'race');
      push(cls.mechanic, 'class');
      if (cls.mechanicId) push({ id: cls.mechanicId, name: cls.mechanicId, description: '', hook: null }, 'class');
      if (lineage.mechanicId) push({ id: lineage.mechanicId, name: lineage.mechanicId, description: '', hook: null }, 'race');
    }
    if (template) {
      push(template.enemyFaction?.mechanic, 'enemyFaction');
      push(template.mechanic, 'enemy');
    }
    return out;
  }

  function hasMechanic(unit, key) {
    if (!unit || !key) return false;
    if ((unit.mechanics || []).some(m => m.id === key || m.hook === key)) return true;
    return unit.mechanicId === key;
  }

  function hasMechanicHook(unit, hook) {
    return (unit?.mechanics || []).some(m => m.hook === hook);
  }

  function dispatchMechanic(state, hook, ctx) {
    const unit = ctx?.unit;
    if (!unit) return false;
    const matched = (unit.mechanics || []).filter(m => m.hook === hook || m.id === hook);
    let handled = false;
    for (const m of matched) {
      const handler = MECHANIC_HANDLERS[m.id];
      if (!handler) {
        if (!_warnedMechanicIds.has(m.id)) {
          _warnedMechanicIds.add(m.id);
          console.warn(`[v3 mechanic] unknown mechanic "${m.id}" (hook "${m.hook}") on ${unit.name} — no handler, ignoring.`);
        }
        continue;
      }
      try {
        if (handler(state, { ...ctx, mechanic: m }) === true) handled = true;
      } catch (err) {
        console.warn(`[v3 mechanic] handler "${m.id}" failed:`, err);
      }
    }
    return handled;
  }

  // Manual trigger for "overclock" (once per arena, take an extra action).
  function useOverclock(state, unit) {
    if (!unit || !hasMechanic(unit, 'overclock')) return { ok: false, reason: 'No overclock mechanic.' };
    if (unit.mechanicUsedOnce?.overclock) return { ok: false, reason: 'Overclock already used this arena.' };
    unit.mechanicUsedOnce = unit.mechanicUsedOnce || {};
    unit.mechanicUsedOnce.overclock = true;
    unit.actionsLeft = (unit.actionsLeft || 0) + 1;
    if (state) state.logs.push(`⚡ ${unit.name} overclocks — +1 Action (once per arena)!`);
    return { ok: true };
  }

  // ---------------- REACTIONS (prompted, never automatic) ----------------
  // Design (the engine is synchronous, the prompt is a modal):
  //  * Heroes: a reaction fires ONLY if the player pre-approved it — either
  //    by answering [Use] in the prompt modal (sets _reactionApprovedId) or
  //    by arming it on the action bar (reactionArmedIds). findReactionToFire
  //    enforces this everywhere reactions used to auto-fire.
  //  * Enemies: no prompt; decideEnemyReaction (AI) fires only when the
  //    trigger would prevent a kill or save a low-HP ally.
  //  * The UI asks BEFORE the enemy acts: performEnemySingleStep returns
  //    {needsReactionPrompt} when a hero could react to the enemy's next
  //    attack/move; the app shows the modal, calls resolveReactionPrompt,
  //    then retries the step. A declined prompt is not re-asked this round.
  //  * Recharge: 1 use per ROUND per hero (reset in beginUnitTurn) plus the
  //    reaction's own cooldown in turns; "Save" consumes nothing.
  let reactionPromptHandler = null;
  function setReactionPromptHandler(fn) { reactionPromptHandler = typeof fn === 'function' ? fn : null; }
  function getReactionPromptHandler() { return reactionPromptHandler; }

  function getMaxReactionCharges(unit) {
    return 1;
  }

  function decideEnemyReaction(state, unit, reaction, ctx = {}) {
    const expected = Number.isFinite(ctx.expectedDamage) ? ctx.expectedDamage : 0;
    const hpAfter = (unit.hp || 0) + (unit.shield || 0);
    if (reaction.trigger === 'on_ally_damaged') {
      return !!ctx.ally && (ctx.ally.hp / Math.max(1, ctx.ally.maxHp || 1)) <= 0.35;
    }
    if (reaction.trigger === 'on_enemy_ability') return false; // AI saves counterspells
    if (reaction.halveDamage || reaction.reduceDamageFormula || reaction.acBonus) {
      return expected > 0 && expected >= Math.max(1, hpAfter * 0.6); // would kill / nearly kill
    }
    if (reaction.imposeDisadvantage) {
      return expected > 0 && expected >= Math.max(1, hpAfter * 0.5);
    }
    if (reaction.damageDice || reaction.counterWeaponStrike) {
      // Retaliation only when it would finish a low attacker.
      return !!ctx.attacker && (ctx.attacker.hp || 99) <= 12;
    }
    if (reaction.trigger === 'on_enemy_leave_melee') {
      return expected > 0 && expected >= (ctx.mover?.hp || 99); // opportunity only if it kills
    }
    return expected > 0 && expected >= hpAfter;
  }

  function findReactionToFire(unit, trigger, state, ctx = {}) {
    if (!unit?.reactions) return null;
    const r = unit.reactions.find(x => x.trigger === trigger && isReactionUsableNow(unit, x, state));
    if (!r) return null;
    if (unit.team === 'enemies') {
      return decideEnemyReaction(state, unit, r, ctx) ? r : null;
    }
    if (unit._reactionApprovedId === r.id) { delete unit._reactionApprovedId; return r; }
    if ((unit.reactionArmedIds || []).includes(r.id)) {
      unit.reactionArmedIds = unit.reactionArmedIds.filter(id => id !== r.id);
      return r;
    }
    return null; // heroes never auto-fire
  }

  function armReaction(unit, reactionId) {
    if (!unit) return false;
    unit.reactionArmedIds = unit.reactionArmedIds || [];
    const i = unit.reactionArmedIds.indexOf(reactionId);
    if (i >= 0) unit.reactionArmedIds.splice(i, 1);
    else unit.reactionArmedIds.push(reactionId);
    return unit.reactionArmedIds.includes(reactionId);
  }

  // Async helper for the UI: asks the registered prompt handler (hero) or
  // decides with the AI heuristic (enemy). Resolves true = use the reaction.
  function requestReactionPrompt(unit, reaction, ctx = {}) {
    if (!unit || !reaction) return Promise.resolve(false);
    if (unit.team === 'enemies') return Promise.resolve(decideEnemyReaction(null, unit, reaction, ctx));
    if (reactionPromptHandler) {
      try { return Promise.resolve(reactionPromptHandler(unit, reaction, ctx)); } catch (_) { return Promise.resolve(false); }
    }
    return Promise.resolve(false);
  }

  function getPendingReactionForAttack(state, defender, attacker) {
    if (!defender || defender.knockedOut || defender.dead) return null;
    for (const trig of ['on_attacked', 'on_hit_by_attack', 'on_damaged']) {
      const r = (defender.reactions || []).find(x => x.trigger === trig && isReactionUsableNow(defender, x, state));
      if (r) return { unit: defender, reaction: r, trigger: trig, attacker };
    }
    return null;
  }

  function checkEnemyStepReactionPrompt(state, enemy, sortedTargets) {
    const declined = state._reactionDeclined || {};
    const keyFor = (hero, r) => `${enemy.uid}:${hero.uid}:${r.id}:${state.round}`;
    for (const hero of sortedTargets || []) {
      if (hero.knockedOut || hero.dead) continue;
      const basic = enemy.abilities.find(a => a.isBasicAttack);
      const canBasic = basic && getAbilityAreaPreview(state, enemy, basic, { q: hero.q, r: hero.r }).valid;
      const canSpecial = !canBasic && enemy.abilities.some(a => !a.isBasicAttack && !a.isCommonAction && (a.costType || 'action') === 'action' && canUseAbility(enemy, a, state).ok && getAbilityAreaPreview(state, enemy, a, { q: hero.q, r: hero.r }).valid);
      if (!canBasic && !canSpecial) continue;
      for (const trig of ['on_attacked', 'on_hit_by_attack', 'on_damaged']) {
        const r = (hero.reactions || []).find(x => x.trigger === trig && isReactionUsableNow(hero, x, state));
        if (!r) continue;
        const key = keyFor(hero, r);
        if (declined[key] || hero._reactionApprovedId === r.id) continue;
        return { unitUid: hero.uid, unitName: hero.name, reactionId: r.id, reactionName: r.name, description: r.description || '', trigger: trig, attackerUid: enemy.uid, attackerName: enemy.name, key };
      }
    }
    // Opportunity pre-scan: enemy cannot attack anyone in range, has movement,
    // and is standing in a hero's melee reach.
    const basic = enemy.abilities.find(a => a.isBasicAttack);
    const canAttackAnyone = (sortedTargets || []).some(h => basic && getAbilityAreaPreview(state, enemy, basic, { q: h.q, r: h.r }).valid);
    if (!canAttackAnyone && (enemy.movLeft || 0) > 0) {
      const oppHero = state.units.find(u => u.team === 'heroes' && !u.knockedOut && !u.dead && canMakeOpportunityAttack(u) && Hex.hexDistance(u, enemy) <= 1);
      if (oppHero) {
        const r = (oppHero.reactions || []).find(x => x.id === 'react_opportunity' && isReactionUsableNow(oppHero, x, state));
        if (r) {
          const key = keyFor(oppHero, r);
          if (!declined[key] && oppHero._reactionApprovedId !== r.id) {
            return { unitUid: oppHero.uid, unitName: oppHero.name, reactionId: r.id, reactionName: r.name, description: r.description || '', trigger: 'on_enemy_leave_melee', attackerUid: enemy.uid, attackerName: enemy.name, key };
          }
        }
      }
    }
    return null;
  }

  function resolveReactionPrompt(state, unitUid, reactionId, useIt, key) {
    const unit = state?.units?.find(u => u.uid === unitUid);
    if (!unit) return { ok: false, reason: 'Unit not found.' };
    if (useIt) {
      unit._reactionApprovedId = reactionId; // consumed by findReactionToFire on the next trigger
      return { ok: true, used: true };
    }
    state._reactionDeclined = state._reactionDeclined || {};
    if (key) state._reactionDeclined[key] = true;
    return { ok: true, used: false };
  }

  // ---- v3 player-choice prompts (2026-12-05) ----
  // Choice mechanics never auto-pick: when one triggers, its handler records
  // a pending choice on state._pendingChoices (plain data for the UI modal)
  // and the game pauses there. The app drains the queue (drainPendingChoices)
  // after every engine interaction and resolves each choice through
  // resolveChoicePrompt, which applies the chosen effect (or resumes a paused
  // ability roll, for Oracle Foreseen Paths). The frame (live refs the UI
  // never sees) lives in state._choiceFrames[key]. Declining a choice never
  // consumes it: charges / once-per-arena uses are spent only on "Yes" / on
  // picking a real option.
  function pushPendingChoice(state, choice) {
    if (!state) return null;
    state._pendingChoices = state._pendingChoices || [];
    state._choiceFrames = state._choiceFrames || {};
    state._pendingChoiceSeq = (state._pendingChoiceSeq || 0) + 1;
    const key = `${choice.choiceId}:${choice.unitUid}:${state._pendingChoiceSeq}`;
    const full = { ...choice, key };
    delete full.frame;
    state._pendingChoices.push(full);
    if (choice.frame) state._choiceFrames[key] = choice.frame;
    return full;
  }
  function getPendingChoices(state) {
    return (state && state._pendingChoices) || [];
  }
  function resolveChoicePrompt(state, key, selectionId) {
    const list = state._pendingChoices || [];
    const idx = list.findIndex(c => c.key === key);
    if (idx < 0) return { ok: false, reason: 'no such pending choice' };
    const [choice] = list.splice(idx, 1);
    const frame = (state._choiceFrames || {})[key];
    delete (state._choiceFrames || {})[key];
    return applyChoiceSelection(state, choice, selectionId, frame);
  }
  // Applies one resolved choice. Returns {ok, vfxEvents, anim?} — the anim is
  // only set when the choice resumes a paused ability roll (Foreseen).
  function applyChoiceSelection(state, choice, selectionId, frame) {
    const unit = state?.units?.find(u => u.uid === choice.unitUid);
    const vfxEvents = [];
    const log = (msg) => { if (state) state.logs.push(msg); };
    switch (choice.choiceId) {
      case 'engineer_modular_loadout': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (selectionId === 'long_barrels') {
          unit.weaponRange = (unit.weaponRange || 1) + 1;
          log(`🔧 Modular Loadout! ${unit.name} fits Long Barrels (+1 firearm range for the arena)!`);
        } else if (selectionId === 'shrapnel_mix') {
          unit._loadoutShrapnel = true;
          log(`🔧 Modular Loadout! ${unit.name} mixes Shrapnel (+1d4 grenade damage for the arena)!`);
        } else if (selectionId === 'reinforced_turret') {
          unit._loadoutTurret = true;
          log(`🔧 Modular Loadout! ${unit.name} reinforces the Turret (+5 HP, +1 AC for the arena)!`);
        }
        return { ok: true, vfxEvents };
      }
      case 'warlord_war_doctrine': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (['assault', 'bulwark', 'hunt'].includes(selectionId)) {
          unit._warDoctrine = selectionId;
          const label = selectionId === 'assault' ? 'Assault! Allies deal +1 damage after moving 3+ hexes'
            : selectionId === 'bulwark' ? 'Bulwark! Allies adjacent to the Warlord gain +1 AC'
            : 'Hunt! Allies deal +1d4 damage to Exposed enemies';
          log(`🚩 War Doctrine: ${label}!`);
        }
        return { ok: true, vfxEvents };
      }
      case 'sparkbearer_magnetic_polarity': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (selectionId === 'attract' || selectionId === 'repel') {
          unit._polarity = selectionId;
          if (selectionId === 'attract') {
            let n = 0;
            for (const foe of state.units) {
              if (foe.team === unit.team || foe.dead || foe.knockedOut) continue;
              if (Hex.hexDistance(unit, foe) <= 3 && Hex.hexDistance(unit, foe) > 1) {
                n += pullTargetToward(state, unit, foe, 1, vfxEvents);
              }
            }
            if (n > 0) log(`🧲 Magnetic Polarity! ${unit.name} pulls ${n} ${n === 1 ? 'enemy' : 'enemies'} 1 hex closer!`);
            else log(`🧲 Magnetic Polarity! ${unit.name} sets Attract (no enemy in range to pull).`);
          } else {
            log(`🧲 Magnetic Polarity! ${unit.name} sets Repel (enemies ending movement adjacent are pushed 1 hex away).`);
          }
        }
        return { ok: true, vfxEvents };
      }
      case 'beastkin_primal_metamorphosis': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (['swift', 'hide', 'claws'].includes(selectionId)) {
          unit._beastkinAdaptation = selectionId;
          unit._beastkinLastAdaptation = selectionId;
          if (selectionId === 'swift') { unit.movLeft = (unit.movLeft || 0) + 2; unit.maxMovThisTurn = (unit.maxMovThisTurn || 0) + 2; }
          log(`🦁 Primal Metamorphosis! ${unit.name} adapts: ${selectionId === 'swift' ? 'Swift (+2 Movement)' : selectionId === 'hide' ? 'Thick Hide (+1 AC)' : 'Rending Claws (+1d4 damage)'}!`);
        }
        return { ok: true, vfxEvents };
      }
      case 'forged_overclock': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (selectionId === 'yes') {
          unit.mechanicUsedOnce = unit.mechanicUsedOnce || {};
          unit.mechanicUsedOnce.forged_overclock = true;
          unit.bonusActionsLeft = (unit.bonusActionsLeft || 0) + 1;
          unit._overclockDamageDice = '1d6';
          addOrRefreshCondition(unit, { id: 'slowed', duration: 1 });
          log(`⚡ Overclock Core! ${unit.name} gains +1 Bonus Action and +1d6 damage (then overheats: Slowed)!`);
        } else {
          log(`⚡ ${unit.name} holds the Overclock for later this arena.`);
        }
        return { ok: true, vfxEvents };
      }
      case 'ghoulkin_adaptive_feast': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (['feast_ac', 'feast_damage', 'feast_regen'].includes(selectionId)) {
          unit._feastCount = (unit._feastCount || 0) + 1;
          if (selectionId === 'feast_ac') {
            unit._feastAC = Math.min(3, (unit._feastAC || 0) + 1);
            log(`🍖 Adaptive Feast! ${unit.name} devours the kill (+${unit._feastAC} AC)!`);
          } else if (selectionId === 'feast_damage') {
            unit._feastDamage = Math.min(3, (unit._feastDamage || 0) + 1);
            log(`🍖 Adaptive Feast! ${unit.name} devours the kill (+${unit._feastDamage} damage)!`);
          } else {
            unit.regenPerTurn = (unit.regenPerTurn || 0) + 2;
            log(`🍖 Adaptive Feast! ${unit.name} devours the kill (+2 HP/turn regeneration)!`);
          }
        }
        return { ok: true, vfxEvents };
      }
      case 'woodfolk_sylvan_swap': {
        if (!unit) return { ok: false, reason: 'Unit not found.' };
        if (selectionId && selectionId !== 'none') {
          const ally = state.units.find(u => u.uid === selectionId);
          if (ally && ally.team === unit.team && !ally.dead && !ally.knockedOut && Hex.hexDistance(unit, ally) <= 2) {
            unit._sylvanSwapUsedThisTurn = true;
            const uq = unit.q, ur = unit.r;
            unit.q = ally.q; unit.r = ally.r;
            ally.q = uq; ally.r = ur;
            recomputeFogOfWar(state);
            log(`🌿 Sylvan Swap! ${unit.name} swapped places with ${ally.name}!`);
          }
        }
        return { ok: true, vfxEvents };
      }
      case 'oracle_foreseen_paths': {
        return resumeForeseenChoice(state, choice, selectionId, frame);
      }
      default:
        return { ok: false, reason: `unknown choice "${choice.choiceId}"` };
    }
  }

  global.TacticsBG3Combat = {
    isBG3Engine: true,
    STAT_KEYS,
    STAT_LABELS,
    RESIST_LABELS,
    CONDITION_META,
    ZONE_META,
    getHeroVisualPaths,
    parseDice,
    formatDiceFormula,
    canHeroUseItem,
    resolveEquipmentWithHandRules,
    getDefaultLearnedSkills,
    generateHeroSkillChoices,
    applyHeroSkillChoice,
    getEffectiveCooldown,
    computeHeroDerived,
    getBerserkerBloodBonus,
    getAbilityRollSummarySpec,
    calculateHitOddsVsTarget,
    getAreaHitOdds,
    getEffectiveDefense,
    getEffectiveSpeed,
    applyDamageToUnit,
    rollUnitSavingThrow,
    getAbilityRange,
    getMultipleAttackPenalty,
    getOccupiedMap,
    getUnitAt,
    getAbilityAreaPreview,
    getAbilityHpCost,
    getEffectiveCostType,
    canUseAbility,
    executeAbility,
    executeMove,
    getBg3ReachableHexes,
    recomputeFogOfWar,
    isHexVisible,
    isHexExplored,
    isUnitVisibleToHeroes,
    isThreatenedInMelee,
    toggleReactionEnabled,
    isReactionUsableNow,
    hasAnyActionOrMoveLeft,
    endUnitTurn,
    getUpcomingTurnQueue,
    performEnemySingleStep,
    createArenaState,
    // --- v3 exports ---
    getSlotUnlockLevels,
    getAbilityPool,
    ensureHeroAbilitySlots,
    equipAbility,
    getTalentTree,
    getAvailableTreeNodes,
    purchaseTreeNode,
    collectTreeNodeEffects,
    grantLevelUp,
    findTreeNode,
    MECHANIC_HANDLERS,
    collectUnitMechanics,
    hasMechanic,
    hasMechanicHook,
    hasTreeRule,
    dispatchMechanic,
    useOverclock,
    setReactionPromptHandler,
    getReactionPromptHandler,
    getMaxReactionCharges,
    decideEnemyReaction,
    findReactionToFire,
    armReaction,
    requestReactionPrompt,
    getPendingReactionForAttack,
    checkEnemyStepReactionPrompt,
    resolveReactionPrompt,
    getPendingChoices,
    resolveChoicePrompt
  };
})(window);
