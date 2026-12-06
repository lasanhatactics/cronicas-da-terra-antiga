// ============================================================================
// src/ui/icons.js
// Realistic Icon System (Dark Fantasy 100% Intact + Custom BG3 Mode)
// ============================================================================
(function (global) {
  'use strict';

  const TIER_BORDERS = {
    0: '#64748b',
    1: '#22c55e', // BG3 Uncommon (Green) / Tier 1
    2: '#a855f7', // BG3 Very Rare (Magenta) / Tier 2
    3: '#facc15', // BG3 Legendary (Gold) / Tier 3
    skill: '#eab308',
    lineage: '#cbd5e1',
    class: '#eab308'
  };

  const BG3_LINEAGE_ICON_MAP = {
    human: 'destinado',
    dwarf: 'terrador',
    forged: 'forjado',
    orckin: 'abissal',
    beastkin: 'feralino',
    ghoulkin: 'umbral',
    elf: 'inato',
    woodfolk: 'terrador',
    aetherborn: 'destinado',
    // Legacy
    humano: 'destinado',
    anao: 'terrador',
    elfo: 'inato',
    povo_bestial: 'feralino',
    orconoide: 'abissal'
  };

  const BG3_CLASS_ICON_MAP = {
    battle_engineer: 'tecelao_mental',
    sparkbearer: 'arcanista',
    warlord: 'combatente',
    fleshweaver: 'juramentado',
    oracle: 'tecelao_mental',
    stalker: 'patrulheiro',
    scout: 'patrulheiro',
    ritualist: 'juramentado',
    warrior: 'combatente',
    barbarian: 'combatente',
    alchemist: 'arcanista',
    // Legacy
    senhor_conhecimento: 'arcanista',
    batedor: 'patrulheiro',
    barbaro: 'combatente',
    combatente: 'guardiao_solar',
    capitao: 'xama',
    bruxo: 'juramentado'
  };

  function renderImgBox(src, size = 48, borderKey = 'skill', rounded = false) {
    const borderCol = TIER_BORDERS[borderKey] || borderKey || '#94a3b8';
    const radius = rounded ? '50%' : `${Math.max(5, Math.round(size * 0.15))}px`;
    return `<span class="rpg-icon-frame" style="width:${size}px;height:${size}px;border-radius:${radius};border-color:${borderCol}"><img src="${src}" alt="" loading="eager" draggable="false"/></span>`;
  }

  function getLineageIcon(lineageId, size = 28) {
    const mapped = BG3_LINEAGE_ICON_MAP[lineageId] || lineageId || 'destinado';
    const src = `assets/icons/race_${mapped}.jpg`;
    return renderImgBox(src, size, 'lineage', true);
  }

  function getClassIcon(classId, size = 28) {
    const mapped = BG3_CLASS_ICON_MAP[classId] || classId || 'combatente';
    const src = `assets/icons/class_${mapped}.jpg`;
    return renderImgBox(src, size, 'class', false);
  }

  function resolveItemIconSrc(item) {
    if (!item) return 'assets/icons/eq_artifact.jpg';
    const id = (item.id || '').toLowerCase();
    if (item.slot === 'offhand') {
      if (id.includes('dagger') || id.includes('blade') || id.includes('sword') || id.includes('saber')) return 'assets/icons/wpn_sword_1h.jpg';
      if (id.includes('totem') || id.includes('orb') || id.includes('satchel') || id.includes('grimoire')) return 'assets/icons/wpn_totem.jpg';
      return 'assets/icons/eq_shield.jpg';
    }
    if (item.slot === 'artifact') return 'assets/icons/eq_artifact.jpg';
    if (item.slot === 'armor') {
      const heavy = item.armorWeight === 'heavy' || (item.baseAC || 0) >= 16;
      const medium = item.armorWeight === 'medium' || (item.baseAC || 0) >= 14;
      if (heavy) return 'assets/icons/eq_armor_heavy.jpg';
      if (medium) return 'assets/icons/eq_armor_medium.jpg';
      return 'assets/icons/eq_armor_light.jpg';
    }

    if (id.includes('bow') && !id.includes('crossbow')) return 'assets/icons/wpn_bow.jpg';
    if (id.includes('crossbow')) return 'assets/icons/wpn_crossbow.jpg';
    if (id.includes('carbine') || id.includes('musket') || id.includes('rifle') || id.includes('pistol') || id.includes('slinger') || id.includes('launcher')) return 'assets/icons/wpn_crossbow.jpg';
    if (id.includes('staff') || id.includes('rod') || id.includes('scepter') || id.includes('grimoire') || id.includes('totem') || id.includes('orb')) return 'assets/icons/wpn_staff.jpg';
    if (id.includes('hammer') || id.includes('maul') || id.includes('mace') || id.includes('warpick')) return 'assets/icons/wpn_hammer.jpg';
    if (id.includes('halberd') || (item.range === 2 && !item.ranged)) return 'assets/icons/wpn_polearm.jpg';
    if (id.includes('greataxe') || id.includes('greatsword')) return 'assets/icons/wpn_sword_2h.jpg';
    if ((item.hands || 1) === 2) return 'assets/icons/wpn_sword_2h.jpg';
    return 'assets/icons/wpn_sword_1h.jpg';
  }

  function getItemIcon(item, size = 38) {
    const tier = item ? (item.tier ?? 0) : 0;
    const src = resolveItemIconSrc(item);
    return renderImgBox(src, size, tier, false);
  }

  const EXCLUSIVE_SKILL_ICONS = {
    __move__: 'move',
    // Dark Fantasy (50 original exclusive icons intact)
    golpe_dilacerante: 'golpe_dilacerante',
    impacto_concussivo: 'impacto_concussivo',
    quebra_guarda: 'quebra_guarda',
    rajada_de_aco: 'rajada_de_aco',
    folego_guerreiro: 'folego_guerreiro',
    execucao_implacavel: 'execucao_implacavel',
    chama_espiritual: 'chama_espiritual',
    sopro_restaurador: 'sopro_restaurador',
    pacto_vital: 'pacto_vital',
    maldicao_ossos: 'maldicao_ossos',
    raizes_famintas: 'raizes_famintas',
    tempestade_ancestral: 'tempestade_ancestral',
    pulso_artefato: 'pulso_artefato',
    cataclismo_rubro: 'cataclismo_rubro',
    lanca_obelisco: 'lanca_obelisco',
    manto_runico: 'manto_runico',
    singularidade: 'singularidade',
    juizo_firmamento: 'juizo_firmamento',
    flecha_imobilizadora: 'flecha_imobilizadora',
    marca_cacador: 'marca_cacador',
    tiro_perfurante: 'tiro_perfurante',
    chuva_flechas: 'chuva_flechas',
    evasao_cacador: 'evasao_cacador',
    disparo_mortal: 'disparo_mortal',
    golpe_ofuscante: 'golpe_ofuscante',
    egide_solar: 'egide_solar',
    toque_solar: 'toque_solar',
    julgamento_consagrado: 'julgamento_consagrado',
    martelo_luz: 'martelo_luz',
    decreto_solar: 'decreto_solar',
    agulha_psiquica: 'agulha_psiquica',
    acelerar_mente: 'acelerar_mente',
    prisao_mental: 'prisao_mental',
    pesadelo_area: 'pesadelo_area',
    passo_ilusorio: 'passo_ilusorio',
    ruptura_psiquica: 'ruptura_psiquica',
    ceifa_carmesim: 'ceifa_carmesim',
    nova_runica: 'nova_runica',
    marca_sangue: 'marca_sangue',
    pacto_lamina: 'pacto_lamina',
    passo_sangue: 'passo_sangue',
    banquete_abissal: 'banquete_abissal',
    mudar_o_destino: 'mudar_o_destino',
    centelha_inata: 'centelha_inata',
    passo_etereo: 'passo_etereo',
    investida_sismica: 'investida_sismica',
    salto_predatorio: 'salto_predatorio',
    sobrecarga_nucleo: 'sobrecarga_nucleo',
    olhar_abissal: 'olhar_abissal',
    manto_umbral: 'manto_umbral',

    // Common actions (engine ids)
    bg_offhand_attack: 'golpe_dilacerante',
    bg_empurrar: 'investida_sismica',
    bg_disparada: 'acelerar_mente',
    bg_desengajar: 'evasao_cacador',
    bg_saltar: 'salto_predatorio',
    bg_ajudar_aliado: 'toque_solar',
    bg_passo_cinzas: 'passo_sangue',
    bg_fogo_estelar: 'decreto_solar',
    bg_surto_indomavel: 'folego_guerreiro',
    bg_escuridao_umbral: 'manto_umbral',
    bg_sopro_dragao: 'tempestade_ancestral',
    bg_sobrecarga_runica: 'sobrecarga_nucleo',
    bg_ardilosa_escapar: 'evasao_cacador',

    // Summon attacks
    bg_summon_mordida_lobo: 'ceifa_carmesim',
    bg_summon_patada_urso: 'impacto_concussivo',
    bg_summon_rugido_urso: 'pesadelo_area',
    bg_summon_bicada_cega: 'olhar_abissal',
    bg_summon_bear_swipe: 'ceifa_carmesim',
    bg_summon_hound_bite: 'ceifa_carmesim',
    bg_summon_raven_peck: 'olhar_abissal',
    bg_summon_turret_shot: 'tiro_perfurante',

    // v2 abilities, reactions & racial abilities (9 races x 9 classes)
alch_acid_vial: 'quebra_guarda',
    alch_frost_phial: 'manto_runico',
    alch_healing_draught: 'sopro_restaurador',
    alch_mutagen_tonic: 'centelha_inata',
    alch_panacea: 'sopro_restaurador',
    alch_philosopher_elixir: 'sopro_restaurador',
    alch_venom_ampoule: 'maldicao_ossos',
    alch_volatile_fire: 'cataclismo_rubro',
    barb_adrenaline_roar: 'sopro_restaurador',
    barb_blood_rage: 'marca_sangue',
    barb_crater_leap: 'salto_predatorio',
    barb_guillotine: 'execucao_implacavel',
    barb_pommel_gore: 'ceifa_carmesim',
    barb_reckless_cleave: 'ceifa_carmesim',
    barb_skull_cracker: 'quebra_guarda',
    barb_whirlwind: 'prisao_mental',
    bg_aid_ally: 'toque_solar',
    bg_ash_step: 'passo_sangue',
    bg_cunning_escape: 'evasao_cacador',
    bg_dash: 'acelerar_mente',
    bg_disengage: 'evasao_cacador',
    bg_dragon_breath: 'tempestade_ancestral',
    bg_indomitable_surge: 'folego_guerreiro',
    bg_leap: 'salto_predatorio',
    bg_move: 'move',
    bg_runic_overload: 'sobrecarga_nucleo',
    bg_shove: 'investida_sismica',
    bg_star_fire: 'decreto_solar',
    bg_umbral_darkness: 'manto_umbral',
    delver_abyss_skewering: 'tiro_perfurante',
    delver_iron_lantern_stance: 'egide_solar',
    delver_phosphor_flare: 'centelha_inata',
    delver_pinning_quarrel: 'tiro_perfurante',
    delver_piton_grapple: 'egide_solar',
    delver_sappers_charge: 'impacto_concussivo',
    delver_seismic_breach: 'impacto_concussivo',
    delver_warpick_crack: 'quebra_guarda',
    druid_apex_predator: 'sopro_restaurador',
    druid_call_bear: 'manto_umbral',
    druid_corrupted_sunfire: 'cataclismo_rubro',
    druid_savage_maul: 'ceifa_carmesim',
    druid_strangling_vines: 'raizes_famintas',
    druid_thorn_whip_pull: 'agulha_psiquica',
    druid_werebeast_shift: 'banquete_abissal',
    druid_wild_regrowth: 'sopro_restaurador',
    eng_armor_piercing_shot: 'quebra_guarda',
    eng_concussion_shell: 'tiro_perfurante',
    eng_culverin_barrage: 'tiro_perfurante',
    eng_deploy_turret: 'manto_umbral',
    eng_field_patch: 'sopro_restaurador',
    eng_molotov: 'cataclismo_rubro',
    eng_overclock: 'egide_solar',
    eng_shrapnel_grenade: 'ceifa_carmesim',
    flesh_adrenal_surge: 'acelerar_mente',
    flesh_apex_metamorphosis: 'acelerar_mente',
    flesh_boneclaw_rend: 'ceifa_carmesim',
    flesh_gorge_anomaly: 'pacto_vital',
    flesh_mutate_carapace: 'sopro_restaurador',
    flesh_siphon_essence: 'pacto_vital',
    flesh_tendril_hook: 'ceifa_carmesim',
    flesh_vitae_graft: 'sopro_restaurador',
    oracle_astral_lance: 'lanca_obelisco',
    oracle_blessing_threads: 'egide_solar',
    oracle_decree_renewal: 'sopro_restaurador',
    oracle_mending_light: 'sopro_restaurador',
    oracle_sever_fate: 'quebra_guarda',
    oracle_spirit_raven: 'manto_umbral',
    oracle_starfall_spear: 'lanca_obelisco',
    oracle_time_shackle: 'prisao_mental',
    pal_aegis_faith: 'egide_solar',
    pal_dawn_spear: 'quebra_guarda',
    pal_golden_fetters: 'prisao_mental',
    pal_halo_grace: 'decreto_solar',
    pal_lay_on_hands: 'sopro_restaurador',
    pal_radiant_smite: 'decreto_solar',
    pal_sky_descent: 'salto_predatorio',
    pal_zenith_verdict: 'execucao_implacavel',
    racial_aetherborn_leap: 'salto_predatorio',
    racial_beastkin_pounce: 'salto_predatorio',
    racial_dwarf_shrapnel: 'quebra_guarda',
    racial_elf_glimmer_step: 'passo_etereo',
    racial_forged_ore_memory: 'egide_solar',
    racial_ghoulkin_bite: 'pacto_vital',
    racial_human_second_wind: 'egide_solar',
    racial_orckin_roar: 'pesadelo_area',
    racial_woodfolk_vanish: 'passo_etereo',
    react_alch_smoke: 'evasao_cacador',
    react_barbarian_shrug: 'egide_solar',
    react_briar_carapace: 'egide_solar',
    react_delver_brace: 'egide_solar',
    react_flashbang_fuse: 'golpe_dilacerante',
    react_magnetic_repulse: 'sobrecarga_nucleo',
    react_opportunity: 'golpe_dilacerante',
    react_oracle_prophecy: 'agulha_psiquica',
    react_ossified_plate: 'egide_solar',
    react_paladin_wings: 'egide_solar',
    react_ritual_ward: 'egide_solar',
    react_scout_roll: 'evasao_cacador',
    react_stalker_evade: 'evasao_cacador',
    react_warlord_guard: 'egide_solar',
    react_warrior_parry: 'egide_solar',
    rit_abyssal_doom: 'agulha_psiquica',
    rit_bone_chill: 'manto_runico',
    rit_life_tether: 'pacto_vital',
    rit_mind_shatter: 'quebra_guarda',
    rit_pact_mend: 'sopro_restaurador',
    rit_shadow_hound: 'manto_umbral',
    rit_soul_bolt: 'tiro_perfurante',
    rit_wither_hex: 'agulha_psiquica',
    scout_armor_gap: 'quebra_guarda',
    scout_blinding_gouge: 'golpe_ofuscante',
    scout_cross_slash: 'golpe_dilacerante',
    scout_duelist_poise: 'golpe_dilacerante',
    scout_flank_dash: 'egide_solar',
    scout_hamstring_cut: 'ceifa_carmesim',
    scout_smoke_pellet: 'egide_solar',
    scout_throat_slit: 'passo_etereo',
    spark_acoustic_mend: 'sopro_restaurador',
    spark_alloy_aegis: 'egide_solar',
    spark_conduit_aura: 'juizo_firmamento',
    spark_fault_strike: 'quebra_guarda',
    spark_gravitic_press: 'sobrecarga_nucleo',
    spark_lodestone_pull: 'agulha_psiquica',
    spark_polarity_shift: 'passo_etereo',
    spark_singularity: 'sobrecarga_nucleo',
    stalker_caltrop_pods: 'ceifa_carmesim',
    stalker_canopy_step: 'passo_etereo',
    stalker_deadeye_piercer: 'tiro_perfurante',
    stalker_hemlock_execution: 'maldicao_ossos',
    stalker_prey_mark: 'marca_cacador',
    stalker_snare_shot: 'tiro_perfurante',
    stalker_twin_fangs: 'tiro_perfurante',
    stalker_venom_shot: 'maldicao_ossos',
    war_action_surge: 'acelerar_mente',
    war_armor_breaker: 'quebra_guarda',
    war_champions_blow: 'execucao_implacavel',
    war_second_wind: 'sopro_restaurador',
    war_shield_bash: 'egide_solar',
    war_sweeping_arc: 'ceifa_carmesim',
    war_taunt_challenge: 'egide_solar',
    war_unbreakable_stance: 'egide_solar',
    warlord_command_strike: 'decreto_solar',
    warlord_conquest_banner: 'juizo_firmamento',
    warlord_dread_glare: 'quebra_guarda',
    warlord_merciless_cleave: 'ceifa_carmesim',
    warlord_opening_cut: 'golpe_dilacerante',
    warlord_press_advance: 'egide_solar',
    warlord_rally_horn: 'sopro_restaurador',
    warlord_total_assault: 'sopro_restaurador',
  };

  function getAbilityIcon(ability, size = 54) {
    if (!ability) return renderImgBox('assets/icons/mudar_o_destino.jpg', size, 'skill');

    if (ability.isBasicAttack) {
      if (ability.weaponItem) {
        return renderImgBox(resolveItemIconSrc(ability.weaponItem), size, 1);
      }
      const fallbackSrc = (ability.range || 1) > 1 ? 'assets/icons/wpn_staff.jpg' : 'assets/icons/wpn_sword_1h.jpg';
      return renderImgBox(fallbackSrc, size, 1);
    }

    const iconName = ability.featIcon || EXCLUSIVE_SKILL_ICONS[ability.id] || 'mudar_o_destino';
    return renderImgBox(`assets/icons/${iconName}.jpg`, size, 'skill');
  }

  global.TacticsIcons = {
    getLineageIcon,
    getClassIcon,
    getItemIcon,
    getAbilityIcon
  };
})(window);
