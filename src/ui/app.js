// ============================================================================
// src/ui/app.js
// Main Controller — Chronicles of the Ancient Earth (Low-Magic Tactical RPG):
// 1. "Normal Game": Low-Magic Hexagonal Tactical Engine (9 Races × 6 Classes = 54 Arts,
//    🟢 Action ● + 🟠 Bonus Action ▲ + 🟣 Reaction ↺ + 👟 Short Free Movement,
//    Grounded Equipment & Level-Up Focused Progression!).
// 2. "Arena": On hold ("Coming Soon").
// 3. "QUIT": Exits the game.
// ============================================================================
(function (global) {
  'use strict';

  const Hex = global.TacticsHex;
  const BG3Combat = global.TacticsBG3Combat;
  const Icons = global.TacticsIcons;
  const SFX = global.TacticsSFX;
  const BoardRenderer = global.TacticsBoardRenderer;

  const STORAGE_KEY = 'arena_hex_roguelike_meta_v5';
  const STORAGE_KEY_BG3 = 'arena_hex_bg3_custom_v2';

  const App = {
    gameMode: 'normal',
    dbBg3: null,
    db: null,
    meta: {
      bestArenaBg3: 0,
      sfxEnabled: true,
      musicVolume: 1,
      sfxVolume: 1,
      unitStyle: 'standee'
    },
    partyDraftBg3: [],
    partyDraft: [],
    selectedFactionId: null,
    run: null,
    ui: {
      selectedAbilityId: null,
      hoverHex: null,
      reachableMap: null,
      aiBusy: false,
      animBusy: false,
      rewardState: null
    },
    renderer: null
  };

  // v3 issue #13 (2026-12-06): any <img data-fallback="..."> that fails to load
  // swaps to its fallback once instead of showing a broken image. The
  // capture-phase listener catches img errors (they do not bubble).
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.dataset && t.dataset.fallback && !t.dataset.fallbackUsed) {
      t.dataset.fallbackUsed = '1';
      t.src = t.dataset.fallback;
    }
  }, true);

  function getEngine() {
    return BG3Combat;
  }

  function isBG3() {
    return true;
  }

  function isGW2() {
    return false;
  }

  async function loadSingleDb(folderPath, embeddedKey) {
    try {
      const [lineages, classes, items, enemies, factions] = await Promise.all([
        fetch(`${folderPath}/lineages.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }),
        fetch(`${folderPath}/classes.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }),
        fetch(`${folderPath}/items.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }),
        fetch(`${folderPath}/enemies.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }),
        fetch(`${folderPath}/factions.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }),
      ]);
      return { lineages, classes, items, enemies, factions };
    } catch (_) {
      return global[embeddedKey];
    }
  }

  function clamp01(v) {
    v = Number(v);
    if (!isFinite(v)) return 1;
    return Math.max(0, Math.min(1, v));
  }

  function loadMeta() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.sfxEnabled !== undefined) App.meta.sfxEnabled = parsed.sfxEnabled;
        if (parsed.musicVolume !== undefined) App.meta.musicVolume = clamp01(parsed.musicVolume);
        if (parsed.sfxVolume !== undefined) App.meta.sfxVolume = clamp01(parsed.sfxVolume);
        if (parsed.unitStyle) App.meta.unitStyle = parsed.unitStyle;
      }
      const rawBg = localStorage.getItem(STORAGE_KEY_BG3);
      if (rawBg) {
        const parsedBg = JSON.parse(rawBg);
        if (parsedBg.bestArenaBg3 !== undefined) App.meta.bestArenaBg3 = parsedBg.bestArenaBg3;
      }
    } catch (_) {}
  }

  function saveMeta() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(App.meta));
      localStorage.setItem(STORAGE_KEY_BG3, JSON.stringify({ bestArenaBg3: App.meta.bestArenaBg3 || 0 }));
    } catch (_) {}
  }

  function showScreen(screenId) {
    hideFloatingTooltip();
    for (const el of document.querySelectorAll('.screen')) {
      el.classList.toggle('active', el.id === screenId);
    }
    document.getElementById('reward-modal').classList.remove('active');
  }

  function selectGameMode() {
    App.gameMode = 'normal';
    App.db = App.dbBg3;
    App.partyDraft = App.partyDraftBg3;
    renderFactionScreen();
    showScreen('faction-screen');
  }

  // ==================== FACTION SELECTION ====================
  function getFactionLineages(factionId) {
    const fac = (App.db.factions || []).find(f => f.id === factionId);
    if (!fac) return App.db.lineages;
    return App.db.lineages.filter(l => (fac.races || []).includes(l.id));
  }

  function getClassesForLineage(lineageId) {
    // v3: no racial classes. A hero may take the 3 standard classes (factionId
    // null) or the 2 classes of its own race's faction — never another faction's.
    const lineage = App.db.lineages.find(l => l.id === lineageId);
    const factionId = lineage ? lineage.factionId : null;
    return App.db.classes.filter(c => !c.factionId || c.factionId === factionId);
  }

  function buildFactionDrafts(factionId) {
    const lineages = getFactionLineages(factionId);
    const names = ['Aldric', 'Lirael', 'Thrain'];
    App.partyDraftBg3 = lineages.slice(0, 3).map((lin, i) => {
      // v3: no racial classes — first valid class for the race's faction.
      const cls = getClassesForLineage(lin.id)[0];
      return {
        name: names[i] || lin.name,
        level: 1,
        lineageId: lin.id,
        classId: cls.id,
        bgFeats: [],
        learnedSkills: BG3Combat.getDefaultLearnedSkills(cls),
        equipment: {
          weapon: cls.startingWeapon,
          offhand: cls.startingOffhand || null,
          armor: cls.startingArmor,
          artifact: null
        }
      };
    });
    App.partyDraft = App.partyDraftBg3;
  }

  function renderFactionScreen() {
    const container = document.getElementById('faction-grid');
    const factions = App.db.factions || [];
    container.innerHTML = factions.map(f => {
      const races = (f.races || []).map(rid => App.db.lineages.find(l => l.id === rid)).filter(Boolean);
      return `
        <button class="faction-card ornate-window ornate-corners" data-faction-id="${f.id}" style="--faction-color:${f.color || '#facc15'}">
          <div class="faction-card-head">
            ${Icons.getClassIcon(f.emblemClass || 'warrior', 40)}
            <div>
              <strong>${f.name}</strong>
              <span>${f.tagline || ''}</span>
            </div>
          </div>
          <p>${f.description || ''}</p>
          <div class="faction-races">
            ${races.map(l => `<span class="faction-race-chip">${Icons.getLineageIcon(l.id, 22)} ${l.name}</span>`).join('')}
          </div>
          <div class="faction-card-cta">${f.isRandomMercenary ? '🎲 Generate Random Party & Deploy!' : 'Choose this Faction →'}</div>
        </button>
      `;
    }).join('');
    const sub = document.getElementById('faction-subtitle');
    if (sub) sub.textContent = '9 Races in 3 Factions + Mercenaries • 3 Standard Classes + 2 Faction Classes per faction • Fixed modifiers per race + class (no attribute points)';
  }

  function chooseFaction(factionId) {
    App.selectedFactionId = factionId;
    if (factionId === 'mercenaries') {
      generateMercenaryParty();
      startNewRun();
      return;
    }
    buildFactionDrafts(factionId);
    renderPartyScreen();
    showScreen('party-screen');
  }

  function generateMercenaryParty() {
    const names = ['Rook', 'Vex', 'Mara'];
    const shuffledLineages = App.db.lineages.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    App.partyDraftBg3 = shuffledLineages.map((lin, i) => {
      const options = getClassesForLineage(lin.id);
      const cls = options[Math.floor(Math.random() * options.length)] || App.db.classes[0];
      return {
        name: names[i] || lin.name,
        level: 1,
        lineageId: lin.id,
        classId: cls.id,
        bgFeats: [],
        learnedSkills: BG3Combat.getDefaultLearnedSkills(cls),
        equipment: {
          weapon: cls.startingWeapon,
          offhand: cls.startingOffhand || null,
          armor: cls.startingArmor,
          artifact: null
        }
      };
    });
    App.partyDraft = App.partyDraftBg3;
  }

  function isLineageUnlocked() {
    return true;
  }

  function isClassUnlocked() {
    return true;
  }

  function escapeAttr(str) {
    return String(str || '').split('"').join('&quot;');
  }

  function formatSigned(n) {
    const v = Number(n || 0);
    return v >= 0 ? `+${v}` : `${v}`;
  }

  // ==================== v3 UI FIX: MECHANICS, BREAKDOWNS, COMPLETE TOOLTIPS ===
  // Race/class mechanics exist in data (lineage.mechanic / cls.mechanic) and
  // fire in the engine, but were never shown anywhere. These helpers render
  // them VERBATIM from data — no paraphrasing, no invented text — and give
  // every shown number a source breakdown derived from the same data the
  // engine uses in computeHeroDerived (never hardcoded per race/class).
  // The FOR/DES/CON/ESP attribute codes are never displayed: save advantages
  // are shown with their player-facing save names instead.
  const SAVE_DISPLAY_NAMES = { for: 'Strength', des: 'Reflex', con: 'Fortitude', esp: 'Will' };
  function saveDisplayName(key) {
    return SAVE_DISPLAY_NAMES[key] || String(key || '').toUpperCase();
  }
  function saveAdvantagesLabel(list, mastery) {
    return (list || []).map(s => `${saveDisplayName(s)}${mastery && mastery[s] ? '(+2)' : ''}`).join(' • ');
  }

  // One mechanic card, same visual style as the existing "Racial:" block.
  function mechanicCardHtml(kind, mechanic) {
    if (!mechanic || !mechanic.name) return '';
    return `
      <div style="margin-top:4px">
        ⚙️ <strong>${kind} Mechanic: ${escapeAttr(mechanic.name)}</strong>
        <span style="color:#fde68a">${escapeAttr(mechanic.description || '')}</span>
      </div>
    `;
  }

  // Both mechanic cards (race + class) for one hero. Reads lineage.mechanic
  // and cls.mechanic straight from data, so any data-side rename flows through.
  function renderMechanicCardsHtml(lineage, cls) {
    const race = mechanicCardHtml('Race', lineage && lineage.mechanic);
    const klass = mechanicCardHtml('Class', cls && cls.mechanic);
    if (!race && !klass) return '';
    return race + klass;
  }

  // Complete race tooltip: tagline + full passive + full mechanic + the
  // starter ability's REAL name from data (never the tagline alone — the
  // tagline omits details and can name abilities wrongly).
  function buildRaceTooltipBody(lineage) {
    if (!lineage) return '';
    const parts = [];
    if (lineage.tagline) parts.push(escapeAttr(lineage.tagline));
    if (lineage.passive && lineage.passive.name) {
      parts.push(`<br><strong>Passive — ${escapeAttr(lineage.passive.name)}:</strong> ${escapeAttr(lineage.passive.description || '')}`);
    }
    if (lineage.mechanic && lineage.mechanic.name) {
      parts.push(`<br><strong>Mechanic — ${escapeAttr(lineage.mechanic.name)}:</strong> ${escapeAttr(lineage.mechanic.description || '')}`);
    }
    const starter = (lineage.abilities || []).find(a => a.starterAbility);
    if (starter) parts.push(`<br><strong>Starter ability:</strong> ${escapeAttr(starter.name)}`);
    return parts.join('');
  }

  // Complete class tooltip: tagline + full mechanic + class passives
  // (only those unlocked at the hero's current level, matching the sheet).
  function buildClassTooltipBody(cls, level) {
    if (!cls) return '';
    const parts = [];
    if (cls.tagline) parts.push(escapeAttr(cls.tagline));
    if (cls.mechanic && cls.mechanic.name) {
      parts.push(`<br><strong>Mechanic — ${escapeAttr(cls.mechanic.name)}:</strong> ${escapeAttr(cls.mechanic.description || '')}`);
    }
    const passives = (cls.passives || []).filter(p => (p.level || 1) <= (level || 1));
    for (const p of passives) {
      parts.push(`<br><strong>Passive — ${escapeAttr(p.name)}:</strong> ${escapeAttr(p.description || '')}`);
    }
    return parts.join('');
  }

  // --- Fixed-modifier breakdowns (hover tooltips) ---
  // Each returns "<br>"-separated lines naming the source of every point,
  // computed from lineage/cls data + the derived stats the engine already
  // produced. "Other" is the remainder vs the engine total, so the lines
  // always add up to the number shown on screen.
  function weaponEnchant(derived) {
    const w = derived.weapon || {};
    return (w.enchantBonus || 0) + (w.attackBonus || 0);
  }

  function attackBreakdownTip(lineage, cls, level, derived) {
    const prof = derived.prof || 0;
    const enchant = weaponEnchant(derived);
    const classBase = cls.baseAttack || 0;
    const raceMod = lineage.attackMod || 0;
    const other = (derived.attackBonus || 0) - (classBase + raceMod + prof + enchant);
    const lines = [
      `Class base (${escapeAttr(cls.name)}): ${formatSigned(classBase)}`,
      raceMod ? `Race (${escapeAttr(lineage.name)}): ${formatSigned(raceMod)}` : null,
      `Proficiency (Lv ${level || 1}): ${formatSigned(prof)}`,
      enchant ? `Weapon (${escapeAttr((derived.weapon && derived.weapon.name) || 'weapon')}): ${formatSigned(enchant)}` : null,
      other ? `Other (talents / tree): ${formatSigned(other)}` : null,
      `Total attack bonus: ${formatSigned(derived.attackBonus || 0)}`
    ].filter(Boolean);
    return lines.join('<br>');
  }

  function damageBreakdownTip(lineage, cls, derived) {
    const w = derived.weapon || {};
    const weaponPart = weaponEnchant(derived) + (w.powerBonus || 0);
    const classBase = cls.basePower || 0;
    const raceMod = lineage.damageMod || 0;
    const other = (derived.weaponFlat || 0) - (classBase + raceMod + weaponPart);
    const lines = [
      `Class base power (${escapeAttr(cls.name)}): ${formatSigned(classBase)}`,
      raceMod ? `Race damage (${escapeAttr(lineage.name)}): ${formatSigned(raceMod)}` : null,
      weaponPart ? `Weapon (${escapeAttr(w.name || 'weapon')}): ${formatSigned(weaponPart)}` : null,
      other ? `Other (talents / tree): ${formatSigned(other)}` : null,
      `Total flat damage: ${formatSigned(derived.weaponFlat || 0)} — damage is ${BG3Combat.formatDiceFormula(derived.weaponDice, derived.weaponFlat)}`
    ].filter(Boolean);
    return lines.join('<br>');
  }

  function spellDcBreakdownTip(lineage, cls, level, derived) {
    const prof = derived.prof || 0;
    const classFocus = Math.max(0, (cls.baseDC || 13) - 8 - prof);
    const raceMod = lineage.dcMod || 0;
    const other = (derived.spellSaveDC || 0) - (8 + prof + classFocus + raceMod);
    const lines = [
      'Base: 8',
      `Proficiency (Lv ${level || 1}): ${formatSigned(prof)}`,
      `Class focus (${escapeAttr(cls.name)}, base DC ${cls.baseDC || 13}): ${formatSigned(classFocus)}`,
      raceMod ? `Race (${escapeAttr(lineage.name)}): ${formatSigned(raceMod)}` : null,
      other ? `Other (equipment / talents): ${formatSigned(other)}` : null,
      `Total spell DC: ${derived.spellSaveDC || 0}`
    ].filter(Boolean);
    return lines.join('<br>');
  }

  function acBreakdownTip(lineage, cls, level, derived, totalAc) {
    const armor = derived.armor || null;
    const armorAC = armor ? (armor.baseAC || 10) : 10;
    const dexCap = armor && armor.dexCap !== undefined ? armor.dexCap : 99;
    const agi = derived.stats ? (armorAC >= 16 && dexCap === 0 ? 0 : Math.min(derived.stats.des || 0, dexCap)) : 0;
    const shield = (derived.offhand && derived.offhand.shieldAC) || 0;
    const style = cls.id === 'warrior' ? ((level || 1) >= 8 ? 2 : 1) : 0;
    const race = lineage.acMod || 0;
    const natural = lineage.naturalAC || 0;
    const total = totalAc !== undefined ? totalAc : derived.baseDefense;
    const other = (total || 0) - (armorAC + agi + shield + style + race + natural);
    const lines = [
      `Armor (${escapeAttr(armor ? armor.name : 'no armor')}): ${armorAC}`,
      `Agility bonus: ${formatSigned(agi)}`,
      shield ? `Shield: ${formatSigned(shield)}` : null,
      style ? `Fighting style (${escapeAttr(cls.name)}): ${formatSigned(style)}` : null,
      race ? `Race (${escapeAttr(lineage.name)}): ${formatSigned(race)}` : null,
      natural ? `Natural armor (${escapeAttr(lineage.name)}): ${formatSigned(natural)}` : null,
      other ? `Other (equipment / talents / auras): ${formatSigned(other)}` : null,
      `Total AC: ${total || 0}`
    ].filter(Boolean);
    return lines.join('<br>');
  }

  function hpBreakdownTip(lineage, cls, level, derived) {
    const base = cls.baseHp || 0;
    const race = lineage.bonusHp || 0;
    // Engine: maxHp = baseHp + bonusHp + 2 (fixed vitality) +
    // (hpPerLevel + 2) * (level - 1) + equipment / talents.
    const growth = 2 + ((cls.hpPerLevel || 0) + 2) * ((level || 1) - 1);
    const other = (derived.maxHp || 0) - (base + race + growth);
    const lines = [
      `Class base HP (${escapeAttr(cls.name)}): ${base}`,
      race ? `Race bonus HP (${escapeAttr(lineage.name)}): ${formatSigned(race)}` : null,
      `Level growth (Lv ${level || 1}): ${formatSigned(growth)}`,
      other ? `Other (equipment / talents): ${formatSigned(other)}` : null,
      `Total max HP: ${derived.maxHp || 0}`
    ].filter(Boolean);
    return lines.join('<br>');
  }

  function speedBreakdownTip(lineage, cls, derived) {
    const race = lineage.speed || 5;
    const clsBonus = cls.speedBonus || 0;
    const other = (derived.baseSpeed || 0) - race - clsBonus;
    const lines = [
      `Race base speed (${escapeAttr(lineage.name)}): ${race} hex`,
      clsBonus ? `Class (${escapeAttr(cls.name)}): ${formatSigned(clsBonus)} hex` : null,
      other ? `Other (talents / equipment): ${formatSigned(other)} hex` : null,
      `Total free movement: ${derived.baseSpeed || 0} hex`
    ].filter(Boolean);
    return lines.join('<br>');
  }

  // Reaction charges line for the hero panel: "Ready • 1/1" / "Used • 0/1",
  // plus a tooltip listing each reaction and its remaining charges.
  function reactionChargesTip(unit) {
    const charges = unit.reactionChargesThisRound ?? 1;
    const max = unit.reactionMaxPerRound ?? 1;
    const lines = [`Reaction charges this round: ${charges}/${max} (1 use per round + each reaction's own cooldown)`];
    for (const r of unit.reactions || []) {
      const left = unit.charges && unit.charges[r.id] !== undefined ? unit.charges[r.id] : null;
      lines.push(`<br>↺ ${escapeAttr(r.name)}${left !== null ? ` — ${left}× left this arena` : ''}${r.cooldown ? ` (CD ${r.cooldown}t)` : ''}`);
    }
    return lines.join('');
  }

  function updateUnitStyleButtons() {
    const label = App.meta.unitStyle === 'standee'
      ? '♟️ Pieces: 2D Miniatures (Acrylic)'
      : '🪙 Pieces: Classic Tokens';
    const b1 = document.getElementById('btn-toggle-unit-style-party');
    const b2 = document.getElementById('btn-toggle-unit-style-arena');
    if (b1) b1.textContent = label;
    if (b2) b2.textContent = label;

    if (SFX) SFX.setEnabled(App.meta.sfxEnabled !== false);
    const sLabel = App.meta.sfxEnabled !== false ? '🔊 Sound: On' : '🔇 Sound: Muted';
    const s1 = document.getElementById('btn-toggle-sfx-party');
    const s2 = document.getElementById('btn-toggle-sfx-arena');
    if (s1) s1.textContent = sLabel;
    if (s2) s2.textContent = sLabel;

    const sbBtn = document.getElementById('btn-toggle-sandbox');
    if (sbBtn) sbBtn.style.display = 'none';
  }

  function toggleUnitStyle() {
    if (SFX) SFX.playUiClick();
    App.meta.unitStyle = App.meta.unitStyle === 'standee' ? 'token' : 'standee';
    saveMeta();
    updateUnitStyleButtons();
  }

  function toggleSfx() {
    App.meta.sfxEnabled = !(App.meta.sfxEnabled !== false);
    if (SFX) SFX.setEnabled(App.meta.sfxEnabled);
    if (App.meta.sfxEnabled && SFX) SFX.playUiClick();
    saveMeta();
    updateUnitStyleButtons();
  }

  function updateMusicButtons() {
    const on = App.meta.musicEnabled !== false;
    const label = on ? '🎵 Music: On' : '🎵 Music: Off';
    const b1 = document.getElementById('btn-toggle-music-party');
    const b2 = document.getElementById('btn-toggle-music-arena');
    if (b1) b1.textContent = label;
    if (b2) b2.textContent = label;
  }

  // Volume sliders (2026-12-06): one pair on the party screen, one on the
  // arena screen; both pairs stay in sync. Moving a slider applies live
  // (no restart), persists via saveMeta (localStorage), and never touches
  // the mute toggles — mute stops the music and remembers the slider level.
  function updateVolumeSliders() {
    const mv = String(Math.round(clamp01(App.meta.musicVolume ?? 1) * 100));
    const sv = String(Math.round(clamp01(App.meta.sfxVolume ?? 1) * 100));
    for (const id of ['vol-music-party', 'vol-music-arena']) {
      const el = document.getElementById(id);
      if (el) el.value = mv;
    }
    for (const id of ['vol-sfx-party', 'vol-sfx-arena']) {
      const el = document.getElementById(id);
      if (el) el.value = sv;
    }
  }

  function onMusicVolumeInput(e) {
    const v = clamp01((Number(e.target.value) || 0) / 100);
    App.meta.musicVolume = v;
    if (SFX && SFX.setMusicVolume) SFX.setMusicVolume(v);
    saveMeta();
    updateVolumeSliders();
  }

  function onSfxVolumeInput(e) {
    const v = clamp01((Number(e.target.value) || 0) / 100);
    App.meta.sfxVolume = v;
    if (SFX && SFX.setSfxVolume) SFX.setSfxVolume(v);
    saveMeta();
    updateVolumeSliders();
  }

  function onSfxVolumeChange() {
    // Let the player hear the level they just picked.
    if (App.meta.sfxEnabled !== false && SFX) SFX.playUiClick();
  }

  function toggleMusic() {
    App.meta.musicEnabled = !(App.meta.musicEnabled !== false);
    if (SFX && SFX.setMusicEnabled) SFX.setMusicEnabled(App.meta.musicEnabled);
    if (App.meta.musicEnabled && SFX) {
      const arenaActive = document.getElementById('arena-screen')?.classList.contains('active');
      if (arenaActive && SFX.startCombatMusic) SFX.startCombatMusic();
      else if (SFX.startMenuMusic) SFX.startMenuMusic();
    }
    saveMeta();
    updateMusicButtons();
  }

  function createDefaultPartyDrafts() {
    const bgDefaults = [
      { name: 'Aldric', lineageId: 'human', classId: 'battle_engineer' },
      { name: 'Lirael', lineageId: 'elf', classId: 'oracle' },
      { name: 'Thrain', lineageId: 'dwarf', classId: 'warrior' }
    ];
    App.partyDraftBg3 = bgDefaults.map(d => {
      const cls = App.dbBg3.classes.find(c => c.id === d.classId) || App.dbBg3.classes[0];
      return {
        name: d.name,
        level: 1,
        lineageId: d.lineageId,
        classId: cls.id,
        bgFeats: [],
        learnedSkills: BG3Combat.getDefaultLearnedSkills(cls),
        equipment: {
          weapon: cls.startingWeapon,
          offhand: cls.startingOffhand || null,
          armor: cls.startingArmor,
          artifact: null
        }
      };
    });

    App.db = App.dbBg3;
    App.partyDraft = App.partyDraftBg3;
  }

  function renderEquipSlotsHtml(equipment) {
    const slots = [
      { key: 'weapon', emptyLabel: 'Weapon' },
      { key: 'offhand', emptyLabel: 'Off-Hand' },
      { key: 'armor', emptyLabel: 'Armor' },
      { key: 'artifact', emptyLabel: 'Field Gear' }
    ];

    return `
      <div class="equip-slots-strip">
        ${slots.map(s => {
          const item = equipment && equipment[s.key] ? App.db.items.find(i => i.id === equipment[s.key]) : null;
          if (!item) {
            return `
              <div class="equip-slot-box" style="opacity:0.45" data-tip-title="Slot: ${s.emptyLabel}" data-tip-body="No item equipped in this slot.">
                ${Icons.getItemIcon({ slot: s.key, tier: 0 }, 30)}
                <span>${s.emptyLabel}</span>
              </div>
            `;
          }
          return `
            <div class="equip-slot-box" data-tip-title="${escapeAttr(item.name)}" data-tip-body="${escapeAttr(item.description)}">
              ${Icons.getItemIcon(item, 30)}
              <span>${item.name}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // ==================== PARTY BUILDING SCREEN ====================
  function renderPartyScreen() {
    updateUnitStyleButtons();
    const crestEl = document.getElementById('brand-crest');
    if (crestEl) crestEl.innerHTML = Icons.getClassIcon('warrior', 44);

    const hTitle = document.getElementById('party-header-title');
    const hSub = document.getElementById('party-header-subtitle');
    const fHint = document.getElementById('party-footer-hint');
    const startBtn = document.getElementById('btn-start-run');

    const fac = (App.db.factions || []).find(f => f.id === App.selectedFactionId);
    if (hTitle) hTitle.textContent = 'Chronicles of the Ancient Earth — Normal Game (Low-Magic)';
    if (hSub) hSub.textContent = `${fac ? `${fac.name} • ` : ''}9 Races × 6 Classes (54 Exclusive Arts) • Level-Focused Progression • 🟢 Action (●) + 🟠 Bonus (▲) + 🟣 Reaction (↺)`;
    if (fHint) fHint.innerHTML = '⚔️ <strong>Low-Magic Tactical:</strong> Every <strong>Race + Class</strong> combination has an exclusive portrait and standee! On Even Levels you choose <strong>Talents</strong>, and on Odd Levels <strong>Skills / Lore</strong>! Modifiers are fixed per race + class + level + equipment.';
    if (startBtn) startBtn.textContent = 'Begin Expedition (Battle 1) ⚔️';
    renderPartyScreenBG3();
  }

  // v3 loadout: 5 ability slots — 2 race, 3 class. Only equipped abilities
  // appear on the action bar. Slot 2 (race) unlocks at Lv 4, slot 3 (class)
  // at Lv 6 (read from the race data, default 4/6).
  // opts.inRewardModal (issue #11): render inside the level-up reward modal.
  // In that mode ensureHeroAbilitySlots is NEVER called here — it silently
  // auto-fills a newly unlocked slot, and the modal must present a real
  // choice instead. Slot counts are derived from the level, equipped lists
  // are read as-is (an unchosen new slot stays empty, shown with a
  // "— Choose an ability —" placeholder), newly unlocked abilities get a
  // ★ NEW label, and ids equipped in another slot of the same kind are
  // hidden from a slot's options so the player cannot equip a duplicate.
  function renderLoadoutHtml(hero, idx, derived, opts) {
    const Combat = getEngine();
    if (!Combat.getAbilityPool) return '';
    const pool = Combat.getAbilityPool(App.db, hero);
    const inReward = !!(opts && opts.inRewardModal);
    let slots;
    if (inReward) {
      const unlock = Combat.getSlotUnlockLevels ? Combat.getSlotUnlockLevels(App.db, hero) : { raceSlot2Level: 4, classSlot3Level: 6 };
      const lvl = hero.level || 1;
      const raceSlots = lvl >= (unlock.raceSlot2Level || 4) ? 2 : 1;
      const classSlots = lvl >= (unlock.classSlot3Level || 6) ? 3 : 2;
      slots = {
        raceSlots, classSlots,
        raceSlot2Level: unlock.raceSlot2Level || 4,
        classSlot3Level: unlock.classSlot3Level || 6,
        equippedRaceAbilities: (hero.equippedRaceAbilities || []).filter(id => pool.race.some(a => a.id === id)).slice(0, raceSlots),
        equippedClassAbilities: (hero.equippedClassAbilities || []).filter(id => pool.class.some(a => a.id === id)).slice(0, classSlots)
      };
    } else {
      if (!Combat.ensureHeroAbilitySlots) return '';
      slots = Combat.ensureHeroAbilitySlots(App.db, hero);
    }
    const newIds = new Set((opts && opts.newAbilityIds) || []);
    const newSlot = (opts && opts.newSlot) || { race: false, class: false };
    const label = a => `${a.name}${newIds.has(a.id) ? ' ★ NEW' : ''}`;
    const opt = (list, selectedId, excludeIds) => list
      .filter(a => !excludeIds || !excludeIds.includes(a.id) || a.id === selectedId)
      .map(a => `<option value="${a.id}" ${a.id === selectedId ? 'selected' : ''}>${label(a)}</option>`).join('');
    const firstUnequipped = (list, equipped) => list.find(a => !equipped.includes(a.id));
    const raceSelects = [];
    for (let i = 0; i < slots.raceSlots; i++) {
      const sel = slots.equippedRaceAbilities[i];
      const others = slots.equippedRaceAbilities.filter((_, j) => j !== i);
      raceSelects.push(`<select data-action="slot-race" data-slot-idx="${i}" data-idx="${idx}" title="Race ability slot ${i + 1}">${!sel && inReward ? '<option value="" selected>— Choose an ability —</option>' : ''}${opt(pool.race, sel, inReward ? others : null)}</select>`);
      if (inReward && !sel) {
        const sug = firstUnequipped(pool.race, slots.equippedRaceAbilities);
        raceSelects.push(`<div style="font-size:0.72rem;color:#fbbf24">${i === slots.raceSlots - 1 && newSlot.race ? `🆕 New Race slot ${i + 1}! ` : 'Empty Race slot — '} ${sug ? `If you advance without choosing, <strong>${sug.name}</strong> will be auto-equipped.` : 'Pick an ability above.'}</div>`);
      }
    }
    if (slots.raceSlots < 2) raceSelects.push(`<div class="slot-locked">🔒 Race slot 2 unlocks at Lv ${slots.raceSlot2Level}</div>`);
    const classSelects = [];
    for (let i = 0; i < slots.classSlots; i++) {
      const sel = slots.equippedClassAbilities[i];
      const others = slots.equippedClassAbilities.filter((_, j) => j !== i);
      classSelects.push(`<select data-action="slot-class" data-slot-idx="${i}" data-idx="${idx}" title="Class ability slot ${i + 1}">${!sel && inReward ? '<option value="" selected>— Choose an ability —</option>' : ''}${opt(pool.class, sel, inReward ? others : null)}</select>`);
      if (inReward && !sel) {
        const sug = firstUnequipped(pool.class, slots.equippedClassAbilities);
        classSelects.push(`<div style="font-size:0.72rem;color:#fbbf24">${i === slots.classSlots - 1 && newSlot.class ? `🆕 New Class slot ${i + 1}! ` : 'Empty Class slot — '} ${sug ? `If you advance without choosing, <strong>${sug.name}</strong> will be auto-equipped.` : 'Pick an ability above.'}</div>`);
      }
    }
    if (slots.classSlots < 3) classSelects.push(`<div class="slot-locked">🔒 Class slot 3 unlocks at Lv ${slots.classSlot3Level}</div>`);
    return `
      <div class="loadout-box">
        <div class="loadout-title">🎒 Ability Loadout — 5 slots (only equipped abilities are usable)</div>
        <div class="field-group"><label>Race Abilities (🧬 ${slots.raceSlots} slot${slots.raceSlots > 1 ? 's' : ''})</label>${raceSelects.join('')}</div>
        <div class="field-group"><label>Class Abilities (⚔️ ${slots.classSlots} slot${slots.classSlots > 1 ? 's' : ''})</label>${classSelects.join('')}</div>
      </div>
    `;
  }

  // v3 issue #11: undo the engine's silent auto-fill of a newly unlocked
  // slot. grantLevelUp / purchaseTreeNode call ensureHeroAbilitySlots, which
  // fills a new slot with the first pool ability (the engine is not edited).
  // The UI empties any newly unlocked slot the player has not chosen yet, so
  // the reward modal presents a real choice. The slot is only auto-filled
  // when the player advances (arena creation runs ensureHeroAbilitySlots)
  // or picks an ability into it. Called before every reward-modal render and
  // after every equip inside the modal (equipAbility runs ensure internally).
  function unfillUnchosenNewSlots() {
    const Combat = getEngine();
    const rw = App.ui.rewardState;
    if (!rw || !App.run || !App.run.heroes) return;
    App.run.heroes.forEach((h, hIdx) => {
      const newSlot = rw.newSlotByHero && rw.newSlotByHero[hIdx];
      if (!newSlot) return;
      const chosen = (rw.playerChosenByHero && rw.playerChosenByHero[hIdx]) || { race: [], class: [] };
      const unlock = Combat.getSlotUnlockLevels ? Combat.getSlotUnlockLevels(App.db, h) : { raceSlot2Level: 4, classSlot3Level: 6 };
      const lvl = h.level || 1;
      const raceSlots = lvl >= (unlock.raceSlot2Level || 4) ? 2 : 1;
      const classSlots = lvl >= (unlock.classSlot3Level || 6) ? 3 : 2;
      // ensureHeroAbilitySlots appends, so a silent fill is always the last
      // entry; drop it unless the player chose that ability into the slot.
      if (newSlot.race && (h.equippedRaceAbilities || []).length >= raceSlots) {
        const last = h.equippedRaceAbilities[h.equippedRaceAbilities.length - 1];
        if (!chosen.race.includes(last)) h.equippedRaceAbilities = h.equippedRaceAbilities.slice(0, raceSlots - 1);
      }
      if (newSlot.class && (h.equippedClassAbilities || []).length >= classSlots) {
        const last = h.equippedClassAbilities[h.equippedClassAbilities.length - 1];
        if (!chosen.class.includes(last)) h.equippedClassAbilities = h.equippedClassAbilities.slice(0, classSlots - 1);
      }
    });
  }

  // v3 issue #11: per-hero loadout block inside the level-up reward modal.
  // Newly unlocked abilities = current pool minus the pool snapshot taken
  // before this level-up (covers minLevel unlocks AND tree-unlocked
  // abilities bought in this modal, since the snapshot predates them).
  function renderRewardLoadoutHtml(hero, hIdx) {
    const Combat = getEngine();
    const rw = App.ui.rewardState;
    const pool = Combat.getAbilityPool ? Combat.getAbilityPool(App.db, hero) : { race: [], class: [] };
    const prevIds = new Set(((rw && rw.prevPoolIdsByHero && rw.prevPoolIdsByHero[hIdx]) || []));
    const newAbilities = prevIds.size ? [...pool.race, ...pool.class].filter(a => !prevIds.has(a.id)) : [];
    const newSlot = (rw && rw.newSlotByHero && rw.newSlotByHero[hIdx]) || { race: false, class: false };
    return `
      <div style="margin-bottom:12px">
        <div style="font-weight:800;color:var(--gold-bright);font-size:0.85rem;margin-bottom:4px">
          ${Icons.getClassIcon(hero.classId, 20)} ${hero.name} (Lv ${hero.level})
          ${newSlot.race ? '<span style="color:#fbbf24"> • 🆕 Race slot 2 unlocked!</span>' : ''}
          ${newSlot.class ? '<span style="color:#fbbf24"> • 🆕 Class slot 3 unlocked!</span>' : ''}
        </div>
        ${newAbilities.length ? `
          <div style="font-size:0.78rem;color:#fde047;margin-bottom:4px">★ NEW abilities unlocked at Lv ${hero.level} — equip them below:</div>
          ${newAbilities.map(a => `<div style="font-size:0.78rem;color:#e2e8f0;margin-bottom:3px;line-height:1.35">★ <strong style="color:#fde047">${a.name}</strong>${a.isRacialAbility ? ' <span style="color:#94a3b8">(Race)</span>' : ' <span style="color:#94a3b8">(Class)</span>'} — ${a.description || ''}</div>`).join('')}
        ` : `<div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:6px">No new abilities at this level — you can still swap equipped abilities below.</div>`}
        ${renderLoadoutHtml(hero, hIdx, null, { inRewardModal: true, newAbilityIds: newAbilities.map(a => a.id), newSlot })}
      </div>
    `;
  }

  function renderPartyScreenBG3() {
    const container = document.getElementById('party-grid');
    const starterWeapons = App.db.items.filter(i => i.slot === 'weapon' && i.starter);
    const starterOffhands = App.db.items.filter(i => i.slot === 'offhand' && i.starter);
    const factionLineages = getFactionLineages(App.selectedFactionId);

    container.innerHTML = App.partyDraft.map((hero, idx) => {
      const lineage = App.db.lineages.find(l => l.id === hero.lineageId) || App.db.lineages[0];
      const cls = App.db.classes.find(c => c.id === hero.classId) || App.db.classes[0];
      hero.lineageId = lineage.id;
      hero.classId = cls.id;
      hero.learnedSkills = BG3Combat.getDefaultLearnedSkills(cls);
      const derived = BG3Combat.computeHeroDerived(App.db, hero);
      const visuals = BG3Combat.getHeroVisualPaths(lineage.id, cls.id);
      const curWeapon = App.db.items.find(i => i.id === hero.equipment.weapon);
      const is1H = curWeapon && (curWeapon.hands || 1) === 1;
      const basicFormula = BG3Combat.formatDiceFormula(derived.weaponDice, derived.weaponFlat);
      const classOptions = getClassesForLineage(lineage.id);

      return `
        <div class="hero-builder-card ornate-window ornate-corners">
          <div class="builder-portrait-row">
            <img class="builder-portrait" src="${visuals.portrait}" alt="${lineage.name} ${cls.name}"
              data-fallback="${visuals.portraitFallback}"
              data-tip-title="${lineage.name} • ${cls.name}"
              data-tip-body="Exclusive art for this Race + Class combination!">
            <img src="${visuals.standee}" alt="Standee ${lineage.name} ${cls.name}"
              data-fallback="${visuals.standeeFallback}"
              style="width:52px;height:58px;object-fit:contain;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.85))"
              data-tip-title="2D Standee in Combat"
              data-tip-body="Exclusive tactical piece of ${lineage.name} (${cls.name}) on the board!">
            <div class="builder-identity">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <label style="font-size:0.7rem;color:var(--gold-bright);font-weight:800">HERO ${idx + 1}</label>
                <div class="builder-badges">
                  <span data-tip-title="Race: ${lineage.name}" data-tip-body="${buildRaceTooltipBody(lineage)}">${Icons.getLineageIcon(lineage.id, 24)}</span>
                  <span data-tip-title="Class: ${cls.name}" data-tip-body="${buildClassTooltipBody(cls, hero.level || 1)}">${Icons.getClassIcon(cls.id, 24)}</span>
                </div>
              </div>
              <input type="text" maxlength="18" value="${hero.name}" data-action="hero-name" data-idx="${idx}">
            </div>
          </div>

          <div class="icon-select-row">
            ${Icons.getLineageIcon(lineage.id, 36)}
            <div class="field-group">
              <label>Race (${factionLineages.length} Peoples of your Faction)</label>
              <select data-action="bg3-lineage" data-idx="${idx}">
                ${factionLineages.map(l => `<option value="${l.id}" ${l.id === lineage.id ? 'selected' : ''}>${l.name}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="icon-select-row">
            ${Icons.getClassIcon(cls.id, 36)}
            <div class="field-group">
              <label>Class (3 Standard + 2 Faction)</label>
              <select data-action="bg3-class" data-idx="${idx}">
                ${classOptions.map(c => `<option value="${c.id}" ${c.id === cls.id ? 'selected' : ''}>${c.name} (HP ${c.baseHp})${c.exclusiveLineageId ? ' ★ Racial' : ''}</option>`).join('')}
              </select>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:8px">
            <div class="field-group">
              <label>Starting Weapon</label>
              <select data-action="hero-weapon" data-idx="${idx}">
                ${starterWeapons.map(w => `<option value="${w.id}" ${w.id === hero.equipment.weapon ? 'selected' : ''}>${w.name} (${w.hands}H • ${w.damageDice})</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label>Off-Hand</label>
              <select data-action="hero-offhand" data-idx="${idx}" ${!is1H ? 'disabled' : ''}>
                ${is1H
                  ? `<option value="" ${!hero.equipment.offhand ? 'selected' : ''}>Free Hand (Versatile)</option>
                     ${starterOffhands.map(o => `<option value="${o.id}" ${hero.equipment.offhand === o.id ? 'selected' : ''}>${o.name}</option>`).join('')}`
                  : `<option value="">Occupied (2 Hands)</option>`}
              </select>
            </div>
          </div>

          ${renderEquipSlotsHtml(hero.equipment)}

          ${renderLoadoutHtml(hero, idx, derived)}

          ${/* v3 UI fix: the FOR/DES/CON/ESP attribute row was removed — the
            player never touches attributes, only the numbers below. */''}

          <div class="derived-strip">
            <div class="derived-pill" style="cursor:help" data-tip-title="Max HP" data-tip-body="${hpBreakdownTip(lineage, cls, hero.level || 1, derived)}"><span>HP</span><strong>${derived.maxHp} HP</strong></div>
            <div class="derived-pill" style="cursor:help" data-tip-title="Armor Class (AC)" data-tip-body="${acBreakdownTip(lineage, cls, hero.level || 1, derived)}"><span>DEFENSE</span><strong>AC ${derived.baseDefense}</strong></div>
            <div class="derived-pill" style="cursor:help" data-tip-title="Free Movement" data-tip-body="${speedBreakdownTip(lineage, cls, derived)}"><span>FREE MOV</span><strong>${derived.baseSpeed} hex</strong></div>
            <div class="derived-pill" style="cursor:help" data-tip-title="${cls.isSpellcaster ? 'Spell Save DC' : 'Attack Bonus'}" data-tip-body="${cls.isSpellcaster ? spellDcBreakdownTip(lineage, cls, hero.level || 1, derived) : `${attackBreakdownTip(lineage, cls, hero.level || 1, derived)}<br>${damageBreakdownTip(lineage, cls, derived)}`}"><span>${cls.isSpellcaster ? 'SPELL DC' : 'ATTACK'}</span><strong>${cls.isSpellcaster ? `DC ${derived.spellSaveDC}` : `+${derived.attackBonus} (${basicFormula})`}</strong></div>
          </div>

          <div style="background:rgba(15,23,42,0.72);border:1px solid rgba(56,189,248,0.35);border-radius:7px;padding:6px 8px;font-size:0.71rem;line-height:1.35;color:#e2e8f0">
            <div>
              🛡️ <strong>Save Advantage:</strong>
              <span style="color:#fde047;font-weight:700">${(derived.saveAdvantages || []).length ? saveAdvantagesLabel(derived.saveAdvantages, derived.saveMastery) : 'None'}</span>
              ${derived.evasionDex ? ' • <span style="color:#c084fc">Evasion (0 damage on a successful Reflex save)</span>' : ''}
            </div>
            <div>
              🔥 <strong>Resistances (-50%):</strong>
              <span style="color:#bae6fd">${(derived.resistTypes || []).length ? derived.resistTypes.map(r => BG3Combat.RESIST_LABELS?.[r] || r).join(' • ') : 'Standard'}</span>
            </div>
            <div>
              🧬 <strong>Racial:</strong> <span style="color:#e2e8f0">${escapeAttr(lineage.passive?.name || '')}${lineage.passive?.description ? ` — ${escapeAttr(lineage.passive.description)}` : ''}</span>
            </div>
            ${renderMechanicCardsHtml(lineage, cls)}
          </div>

          <div class="ability-mini-icons">
            ${derived.abilities.filter(a => !a.isBasicAttack && !a.isCommonAction).map(a => {
              const costTag = a.costType === 'bonus' ? '🟠 ▲' : a.costType === 'free' ? '◇ Free' : '🟢 ●';
              return `
                <div class="mini-skill-chip"
                  data-tip-title="${escapeAttr(a.name)} (${costTag})"
                  data-tip-body="${escapeAttr(a.description)}">
                  ${Icons.getAbilityIcon(a, 24)}
                  <span>${a.name}</span>
                </div>
              `;
            }).join('')}
            ${(derived.reactions || []).map(r => `
              <div class="mini-skill-chip" style="border-color:rgba(192,132,252,0.55)"
                data-tip-title="${escapeAttr(r.name)} (🟣 ↺ Reaction)"
                data-tip-body="${escapeAttr(r.description)}">
                ${Icons.getAbilityIcon(r, 24)}
                <span style="color:#e9d5ff">↺ ${r.name.replace(/\s*\(↺.*\)/, '')}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');

    const fac = (App.db.factions || []).find(f => f.id === App.selectedFactionId);
    document.getElementById('meta-progress-label').textContent =
      `Best Normal Game Run: Battle ${App.meta.bestArenaBg3 || 0}/10 • 9 Races × 6 Classes (54 Exclusive Arts!)${fac ? ` • Faction: ${fac.name}` : ''}`;
  }


  // ==================== ARENA & COMBAT LOOP ====================
  function startNewRun() {
    const Combat = getEngine();
    const heroesCopy = JSON.parse(JSON.stringify(App.partyDraft));
    heroesCopy.forEach(h => {
      const cls = App.db.classes.find(c => c.id === h.classId) || App.db.classes[0];
      h.level = 1;
      h.learnedSkills = Combat.getDefaultLearnedSkills(cls);
      h.bgFeats = [];
      // v3 state: no tree points yet, starters auto-equipped into slots.
      h.treePoints = 0;
      h.treeNodesPurchased = [];
      h.treeUnlockedAbilities = [];
      if (Combat.ensureHeroAbilitySlots) Combat.ensureHeroAbilitySlots(App.db, h);
    });
    App.run = {
      arenaLevel: 1,
      heroes: heroesCopy,
      arenaState: null
    };
    enterArena(1);
  }

  function enterArena(arenaLevel) {
    const Combat = getEngine();
    hideFloatingTooltip();
    updateUnitStyleButtons();
    App.run.arenaLevel = arenaLevel;
    App.run.arenaState = Combat.createArenaState(App.db, App.run.heroes, arenaLevel);
    App.ui.selectedAbilityId = null;
    App.ui.aiBusy = false;
    App.ui.animBusy = false;

    showScreen('arena-screen');
    if (SFX && SFX.startCombatMusic) SFX.startCombatMusic();
    App.renderer.resetVisualsForArena(App.run.arenaState);

    setTimeout(async () => {
      App.renderer.resize();
      refreshCombatUI();
      // v3 choice UI: arena-start choices (Engineer Loadout, Warlord
      // Doctrine) — and the first unit's turn-start choices — prompt before
      // the first turn begins.
      await drainPendingChoices();
      refreshCombatUI();
      checkIfEnemyTurnNeedsToRun();
    }, 30);
  }

  function getActiveUnit() {
    const st = App.run?.arenaState;
    if (!st) return null;
    return st.turnOrder[st.turnIndex] || null;
  }

  function getSelectedAbility(unit) {
    if (!unit || !App.ui.selectedAbilityId) return null;
    return unit.abilities.find(a => a.id === App.ui.selectedAbilityId) || null;
  }

  function recomputeReachable() {
    const Combat = getEngine();
    const st = App.run?.arenaState;
    const active = getActiveUnit();

    if (isGW2()) {
      if (!st || !active || active.team !== 'heroes' || active.knockedOut || active.movLeft < 1 || App.ui.selectedAbilityId || App.ui.animBusy) {
        App.ui.reachableMap = null;
        return;
      }
      App.ui.reachableMap = Combat.getGw2ReachableHexes
        ? Combat.getGw2ReachableHexes(st, active)
        : Hex.getReachableHexes(st.board, active, active.movLeft, Combat.getOccupiedMap(st), active.team);
      return;
    }

    if (isBG3()) {
      if (!st || !active || active.team !== 'heroes' || active.knockedOut || active.movLeft < 1 || App.ui.selectedAbilityId || App.ui.animBusy) {
        App.ui.reachableMap = null;
        return;
      }
      App.ui.reachableMap = Combat.getBg3ReachableHexes
        ? Combat.getBg3ReachableHexes(st, active)
        : Hex.getReachableHexes(st.board, active, active.movLeft, Combat.getOccupiedMap(st), active.team);
      return;
    }

    if (
      !st ||
      !active ||
      active.team !== 'heroes' ||
      active.actionsLeft < 1 ||
      App.ui.selectedAbilityId ||
      App.ui.animBusy
    ) {
      App.ui.reachableMap = null;
      return;
    }
    const occ = Combat.getOccupiedMap(st);
    const spd = Combat.getEffectiveSpeed(active);
    App.ui.reachableMap = Hex.getReachableHexes(st.board, active, spd, occ, active.team);
  }

  function refreshCombatUI() {
    const Combat = getEngine();
    const st = App.run?.arenaState;
    if (!st) return;

    recomputeReachable();
    const active = getActiveUnit();

    document.getElementById('arena-title').textContent = `Arena ${st.arenaLevel}/10 — ${st.board.theme.name}`;
    if (isGW2()) {
      document.getElementById('arena-subtitle').textContent = `Round ${st.round} • 🐉 ${st.formationTitle || 'Tactical Combat GW2'}`;
    } else if (isBG3() && st.objective) {
      const obj = st.objective;
      const objSummary =
        obj.type === 'survive'
          ? `🛡️ OBJECTIVE: Survive Round ${Math.min(st.round, obj.targetRounds)}/${obj.targetRounds}`
          : obj.type === 'waves'
          ? `🌊 OBJECTIVE: Wave ${obj.currentWave}/${obj.totalWaves} (No rest between waves!)`
          : obj.type === 'capture'
          ? `🚩 OBJECTIVE: Hold Central Point (${obj.progress}/${obj.targetProgress} Rounds)`
          : `⚔️ ${st.formationTitle || 'Eliminate the Enemy Squad'}`;
      document.getElementById('arena-subtitle').textContent = `Round ${st.round} • ${objSummary}`;
    } else {
      document.getElementById('arena-subtitle').textContent = `Round ${st.round} • Turn Order`;
    }

    const queue = Combat.getUpcomingTurnQueue(st, 9);
    const track = document.getElementById('turn-track');
    let prevRound = st.round;
    const queueHtml = [];

    queue.forEach(entry => {
      if (entry.round > prevRound) {
        queueHtml.push(`<div class="turn-round-divider">↻ Round ${entry.round}</div>`);
        prevRound = entry.round;
      }
      const u = entry.unit;
      const hpPct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
      queueHtml.push(`
        <div class="turn-portrait-card ${u.team} ${entry.isCurrent ? 'current' : ''}"
          data-tip-title="${escapeAttr(u.name)} (${escapeAttr(u.subtitle)})"
          data-tip-body="Initiative: ${u.initiative} • HP: ${u.hp}/${u.maxHp} • ${isGW2() ? `Armor: ${Combat.getEffectiveDefense(u)}%` : `AC: ${Combat.getEffectiveDefense(u)}`}">
          <div class="turn-portrait-wrap">
            <img src="${u.portrait}" alt="${u.name}" data-fallback="${u.portraitFallback || 'assets/portraits/rc_human_warrior.jpg'}">
            <span class="turn-step-badge">${entry.isCurrent ? 'NOW' : `${entry.orderNum}`}</span>
          </div>
          <div>
            <div style="font-weight:700;font-size:0.76rem;white-space:nowrap">
              ${u.name} ${u.isBoss ? '👑' : u.isElite ? '★' : ''}
            </div>
            <div style="font-size:0.67rem;color:var(--text-muted)">${u.hp}/${u.maxHp} HP</div>
            <div class="turn-mini-hp"><div class="turn-mini-hp-fill" style="width:${hpPct}%"></div></div>
          </div>
        </div>
      `);
    });
    track.innerHTML = queueHtml.join('');

    const banner = document.getElementById('board-hint-banner');
    if (st.outcome) {
      banner.textContent = st.outcome === 'victory' ? '🏆 Arena Won!' : '💀 All Heroes Have Fallen!';
    } else if (active?.team === 'enemies') {
      const seen = !isBG3() || !Combat.isUnitVisibleToHeroes || Combat.isUnitVisibleToHeroes(st, active);
      banner.textContent = seen
        ? `⏳ Enemy Turn: ${active.name} is acting...`
        : '🌑 Movement hidden in the shadows of the Fog of War...';
    } else if (active) {
      const selAb = getSelectedAbility(active);
      if (selAb) {
        banner.textContent = `🎯 Aiming "${selAb.name}" — Point at visible targets (ESC / Right-click cancels • Mouse wheel zooms)`;
      } else if (isGW2()) {
        banner.textContent = `🐉 ${active.name}'s Turn: 👟 ${active.movLeft} hex Free • ◆ ${active.actionsLeft}/${active.maxActions || 2} Actions • [F] Free Mechanic (Wheel: Zoom)`;
      } else if (isBG3()) {
        banner.textContent = `🔥 ${active.name}'s Turn: 👟 ${active.movLeft} hex • 🟢 ${active.actionsLeft} Action • 🟠 ${active.bonusActionsLeft} Bonus${active.freeExtraAttacks > 0 ? ' • ⚔️ EXTRA ATTACK!' : ''} (Wheel: Zoom)`;
      } else {
        banner.textContent = `👣 ${active.name}'s Turn: Click a blue hex to Move (◆) or pick a Skill Icon`;
      }
    }

    renderLeftUnitPanel(active);
    renderRightInspectorAndLog(st, active);
    renderBottomActionBar(st, active);
  }

  function renderConditionBadgeHtml(cond) {
    const Combat = getEngine();
    const meta = Combat.CONDITION_META[cond.id] || { icon: '•', name: cond.id, describe: () => '' };
    const desc = meta.describe ? meta.describe(cond) : '';
    const stackPrefix = (cond.potency || 1) > 1 ? `${cond.potency}× ` : '';
    return `
      <span class="cond-badge"
        data-tip-title="${meta.icon} ${stackPrefix}${meta.name}"
        data-tip-body="${escapeAttr(desc)}">
        ${meta.icon} ${stackPrefix}${meta.name} ${cond.duration < 50 ? `(${cond.duration}t)` : ''}
      </span>
    `;
  }

  // v3 UI fix: hero mechanics, shown in the combat side panel.
  // The race + class mechanics come VERBATIM from data (lineage.mechanic /
  // cls.mechanic) — they exist in the engine and fire, but were never shown.
  // The class-specific live-state lines below them (current shield, ready
  // counter-strike, deployed companion, ...) are kept as-is.
  function renderClassMechanicBoxHtml(unit, st) {
    if (!unit || !unit.isBG3 || unit.team !== 'heroes' || unit.isSummon) return '';
    const lineage = App.db.lineages.find(l => l.id === unit.lineageId);
    const cls = App.db.classes.find(c => c.id === unit.classId);
    const parts = [];
    if (lineage && lineage.mechanic && lineage.mechanic.name) {
      parts.push(`🧬 <strong>Race Mechanic — ${escapeAttr(lineage.mechanic.name)}:</strong> ${escapeAttr(lineage.mechanic.description || '')}`);
    }
    if (cls && cls.mechanic && cls.mechanic.name) {
      parts.push(`⚔️ <strong>Class Mechanic — ${escapeAttr(cls.mechanic.name)}:</strong> ${escapeAttr(cls.mechanic.description || '')}`);
    }
    if (unit.classId === 'barbarian') {
      const bb = BG3Combat.getBerserkerBloodBonus ? BG3Combat.getBerserkerBloodBonus(unit) : { dmg: 0, crit: 20 };
      parts.push(`🩸 <strong>Blood Fury:</strong> ${bb.dmg > 0 ? `+${bb.dmg} Damage Active${bb.crit < 20 ? ` & Crit ${bb.crit}–20` : ''}!` : 'Activates at ≤75% HP (+2) and ≤40% HP (+5)!'}`);
    }
    if (unit.classId === 'warrior') {
      parts.push(`🛡️ <strong>Iron Wall:</strong> ${unit.shield || 0} Guard • <strong style="color:${unit.retaliationReady ? '#fde047' : '#94a3b8'}">${unit.retaliationReady ? '⚡ COUNTER-STRIKE READY!' : '🔒 Be targeted to unlock Counter-Strike'}</strong>`);
    }
    if (unit.classId === 'warlord') {
      parts.push(`🚩 <strong>Command Aura:</strong> nearby allies +1 Attack & +1 AC (3 hex at Lv 8) • Command: Strike Now! (●) orders an ally to attack!`);
    }
    if (unit.classId === 'druid') {
      const compAlive = st?.units?.some(x => x.isSummon && x.ownerUid === unit.uid && !x.dead && !x.knockedOut);
      parts.push(`🐻 <strong>War-Bear Bond:</strong> ${compAlive ? 'Companion in the field (+1 AC/Atk within 3 hex)' : 'Call Primal War-Bear (▲)'} • Were-Beast Form (▲) for +Temp HP & Fury!`);
    }
    if (unit.classId === 'alchemist') {
      const alchD = (unit.level || 1) >= 8 ? '2d6' : '1d6';
      parts.push(`⚗️ <strong>Alchemical Reaction:</strong> +${alchD} damage vs weakened (debuffed) targets!`);
    }
    if (unit.classId === 'ritualist') {
      parts.push(`🔮 <strong>Malediction Hex:</strong> +1d6 damage & -1 save on the hexed target • Malediction Harvest heals +5 HP when YOU slay a Hexed enemy!`);
    }
    if (unit.classId === 'oracle') {
      const compAlive = st?.units?.some(x => x.isSummon && x.ownerUid === unit.uid && !x.dead && !x.knockedOut);
      parts.push(`🔮 <strong>Oracle Foresight:</strong> ${compAlive ? 'Spirit Raven in the field' : 'Call Astral Raven (▲)'} • Arcane heals & smites!`);
    }
    if (unit.classId === 'battle_engineer') {
      const compAlive = st?.units?.some(x => x.isSummon && x.ownerUid === unit.uid && !x.dead && !x.knockedOut);
      parts.push(`⚙️ <strong>Engineer Arsenal:</strong> ${compAlive ? 'Clockwork Turret deployed' : 'Deploy Clockwork Turret (▲)'} • Grenades & Molotovs (1×/Battle)!`);
    }
    if (unit.regenPerTurn > 0) {
      parts.push(`🌿 <strong>Regeneration:</strong> +${unit.regenPerTurn} HP at the start of each turn!`);
    }
    if (parts.length === 0) return '';
    const color = { barbarian: 'rgba(249,115,22,0.16)', warrior: 'rgba(239,68,68,0.14)', warlord: 'rgba(250,204,21,0.14)', druid: 'rgba(56,189,248,0.14)', alchemist: 'rgba(34,197,94,0.14)', ritualist: 'rgba(192,132,252,0.15)', oracle: 'rgba(56,189,248,0.14)', battle_engineer: 'rgba(250,204,21,0.14)' }[unit.classId] || 'rgba(148,163,184,0.12)';
    return `
      <div style="background:${color};border:1px solid rgba(148,163,184,0.45);border-radius:7px;padding:5px 8px;font-size:0.73rem;color:#e2e8f0">
        ${parts.join('<br>')}
      </div>
    `;
  }


  function renderLeftUnitPanel(unit) {
    const Combat = getEngine();
    const el = document.getElementById('left-unit-panel');
    if (!unit) {
      el.innerHTML = '';
      return;
    }

    const st = App.run?.arenaState;
    const effDef = Combat.getEffectiveDefense(unit, st);
    const effSpd = Combat.getEffectiveSpeed(unit);
    const pct = Math.max(0, Math.min(100, (unit.hp / unit.maxHp) * 100));
    const basicAb = unit.abilities.find(a => a.isBasicAttack);
    const basicSpec = basicAb ? Combat.getAbilityRollSummarySpec(unit, basicAb, null, st) : null;

    if (isGW2()) {
      const critPct = Math.round(Math.min(0.95, (unit.critChance || 0.15) + (unit.conditions?.some(c => c.id === 'fury') ? 0.20 : 0)) * 100);
      const bbPct = unit.maxBreakbar > 0 ? Math.max(0, Math.min(100, ((unit.breakbar || 0) / unit.maxBreakbar) * 100)) : 0;

      el.innerHTML = `
        <div class="unit-card-header">
          <img src="${unit.portrait}" alt="${unit.name}" data-fallback="${unit.portraitFallback || 'assets/portraits/rc_human_warrior.jpg'}" style="border-color:${unit.team === 'heroes' ? '#2dd4bf' : 'var(--crimson)'}">
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
              <strong style="font-size:0.96rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${unit.name}</strong>
              <div style="display:flex;gap:4px">
                ${unit.lineageId ? Icons.getLineageIcon(unit.lineageId, 22) : ''}
                ${unit.classId ? Icons.getClassIcon(unit.classId, 22) : ''}
              </div>
            </div>
            <div style="font-size:0.72rem;color:#5eead4">${unit.subtitle}</div>
          </div>
        </div>

        <div class="hp-bar-large">
          <div class="hp-bar-fill ${unit.team === 'enemies' ? 'enemy' : ''}" style="width:${pct}%"></div>
          <div class="hp-bar-text">${unit.hp} / ${unit.maxHp} HP ${unit.shield > 0 ? `(+${unit.shield} 🛡️ Barrier)` : ''}</div>
        </div>

        ${unit.maxBreakbar > 0 ? `
          <div class="hp-bar-large" style="height:18px;border-color:rgba(45,212,191,0.55)">
            <div class="hp-bar-fill" style="width:${bbPct}%;background:linear-gradient(90deg,#0d9488,#2dd4bf)"></div>
            <div class="hp-bar-text" style="font-size:0.69rem">💎 Challenge Bar: ${unit.breakbar || 0}/${unit.maxBreakbar}</div>
          </div>
        ` : ''}

        <div class="derived-strip">
          <div class="derived-pill" data-tip-title="Armor Mitigation" data-tip-body="Reduces direct damage by ${effDef}%. Conditions ignore Armor!"><span>ARMOR</span><strong>${effDef}%</strong></div>
          <div class="derived-pill" data-tip-title="Critical Chance" data-tip-body="Crits deal 150% damage!"><span>CRITICAL</span><strong>${critPct}%</strong></div>
          <div class="derived-pill"><span>MOV</span><strong>${unit.movLeft ?? effSpd}/${effSpd}</strong></div>
          <div class="derived-pill"><span>WEAPON [1]</span><strong>${basicSpec ? basicSpec.formula : '-'}</strong></div>
        </div>

        ${unit.team === 'heroes' && unit.equipment ? `
          <div class="rpg-divider">Weapon, Armor & Relic Set</div>
          ${renderEquipSlotsHtml(unit.equipment)}
        ` : ''}

        <div class="rpg-divider">Dádivas (Boons) & Condições</div>
        <div class="cond-list">
          ${unit.conditions.length === 0
            ? '<span style="font-size:0.74rem;color:var(--text-muted)">No boons or conditions active</span>'
            : unit.conditions.map(c => renderConditionBadgeHtml(c)).join('')}
        </div>

        <div class="rpg-divider">Passivas & Especializações</div>
        <div style="display:flex;flex-direction:column;gap:5px">
          ${(unit.passives || []).map(p => `
            <div class="lore-hint" style="font-size:0.72rem">
              <strong>${p.name}:</strong> ${p.description}
            </div>
          `).join('')}
        </div>
      `;
      return;
    }

    if (isBG3()) {
      if (unit.team === 'enemies' && st && Combat.isUnitVisibleToHeroes && !Combat.isUnitVisibleToHeroes(st, unit)) {
        el.innerHTML = `
          <div class="rpg-divider">Fog of War</div>
          <div class="lore-hint" style="text-align:center;padding:18px 10px">
            <strong style="color:var(--cyan);font-size:0.9rem">🌑 Hidden Presence</strong>
            <div style="margin-top:6px;color:var(--text-muted);font-size:0.76rem">
              Something moves in the shadows beyond your party's Darkvision...
            </div>
          </div>
        `;
        return;
      }

      // v3 UI fix: hero lineage/class + a derived-like view for the
      // breakdown tooltips (combat units carry weapon/offhand but not armor).
      const combatLineage = unit.lineageId ? App.db.lineages.find(l => l.id === unit.lineageId) : null;
      const combatCls = unit.classId ? App.db.classes.find(c => c.id === unit.classId) : null;
      const combatDerivedLike = {
        ...unit,
        armor: (unit.equipment && App.db.items.find(i => i.id === unit.equipment.armor))
          || (combatCls && App.db.items.find(i => i.id === combatCls.startingArmor)) || null
      };

      el.innerHTML = `
        <div class="unit-card-header">
          <img src="${unit.portrait}" alt="${unit.name}" data-fallback="${unit.portraitFallback || 'assets/portraits/rc_human_warrior.jpg'}" style="border-color:${unit.isSummon ? '#4ade80' : unit.team === 'heroes' ? 'var(--cyan)' : 'var(--crimson)'}">
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
              <strong style="font-size:0.96rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${unit.name}</strong>
              <div style="display:flex;gap:4px">
                ${unit.lineageId ? Icons.getLineageIcon(unit.lineageId, 22) : ''}
                ${unit.classId ? Icons.getClassIcon(unit.classId, 22) : ''}
              </div>
            </div>
            <div style="font-size:0.72rem;color:var(--cyan)">${unit.subtitle} • 👁️ ${unit.sightRange || 7} hex</div>
          </div>
        </div>

        <div class="hp-bar-large">
          <div class="hp-bar-fill ${unit.team === 'enemies' ? 'enemy' : ''}" style="width:${pct}%"></div>
          <div class="hp-bar-text">${unit.hp} / ${unit.maxHp} HP ${unit.shield > 0 ? `(+${unit.shield} Shield)` : ''}</div>
        </div>

        ${renderClassMechanicBoxHtml(unit, st)}

        ${unit.concentration ? `
          <div style="background:rgba(56,189,248,0.14);border:1px solid rgba(56,189,248,0.5);border-radius:7px;padding:5px 8px;font-size:0.73rem;color:#e0f2fe">
            🧠 <strong>Concentrating:</strong> ${unit.concentration.spellName}
          </div>
        ` : ''}

        ${st && Combat.isThreatenedInMelee && Combat.isThreatenedInMelee(st, unit) && !unit.hasCrossbowExpert && (unit.weapon?.ranged || unit.isSpellcaster) ? `
          <div style="background:rgba(249,115,22,0.16);border:1px solid rgba(251,146,60,0.6);border-radius:7px;padding:5px 8px;font-size:0.72rem;color:#fed7aa">
            ⚠️ <strong>THREATENED IN MELEE:</strong> Ranged shots and attacks have <strong>DISADVANTAGE (2d20↓)</strong>! Use Shove (▲) or Disengage (●)!
          </div>
        ` : ''}

        <div class="derived-strip">
          <div class="derived-pill" style="cursor:help" data-tip-title="Armor Class (AC)" data-tip-body="${combatLineage && combatCls ? acBreakdownTip(combatLineage, combatCls, unit.level || 1, combatDerivedLike, effDef) : 'Difficulty to hit this unit.'}"><span>DEFENSE</span><strong>AC ${effDef}</strong></div>
          <div class="derived-pill" style="cursor:help" data-tip-title="Free Movement" data-tip-body="${combatLineage && combatCls ? speedBreakdownTip(combatLineage, combatCls, combatDerivedLike) : ''}"><span>MOV</span><strong>${unit.movLeft ?? effSpd}/${effSpd}</strong></div>
          <div class="derived-pill" style="cursor:help" data-tip-title="Reaction (↺)" data-tip-body="${unit.team === 'heroes' ? reactionChargesTip(unit) : '1 reaction per round.'}"><span>REACTION ↺</span><strong style="color:${unit.reactionAvailable ? '#4ade80' : '#94a3b8'}">${unit.reactionAvailable ? 'Ready' : 'Used'}${unit.team === 'heroes' ? ` • ${unit.reactionChargesThisRound ?? 1}/${unit.reactionMaxPerRound ?? 1}` : ''}</strong></div>
          <div class="derived-pill" style="cursor:help" data-tip-title="Basic Attack" data-tip-body="${combatLineage && combatCls ? `${attackBreakdownTip(combatLineage, combatCls, unit.level || 1, combatDerivedLike)}<br>${damageBreakdownTip(combatLineage, combatCls, combatDerivedLike)}` : ''}"><span>WEAPON</span><strong>${basicSpec ? basicSpec.formula : '-'}</strong></div>
        </div>

        ${/* v3 UI fix: the FOR/DES/CON/ESP attribute row was removed here too —
          the player never touches attributes. Save advantages are shown below
          with their save names (Fortitude / Reflex / Will). */''}

        <div style="background:rgba(15,23,42,0.65);border:1px solid rgba(148,163,184,0.28);border-radius:7px;padding:5px 8px;font-size:0.70rem;line-height:1.32;color:#cbd5e1">
          <div>🛡️ <strong>Save Adv.:</strong> <span style="color:#fde047">${unit.saveAdvantages?.length ? saveAdvantagesLabel(unit.saveAdvantages, unit.saveMastery) : '—'}</span>${unit.evasionDex ? ' • Evasion (0 damage on a successful Reflex save)' : ''} • <strong>-50%:</strong> <span style="color:#bae6fd">${unit.resistTypes?.length ? unit.resistTypes.map(r => BG3Combat.RESIST_LABELS?.[r] || r).join(', ') : '—'}</span></div>
          ${unit.regenPerTurn > 0 ? `<div>🌿 <strong>Regeneration:</strong> <span style="color:#4ade80">+${unit.regenPerTurn} HP / turn</span></div>` : ''}
        </div>

        ${unit.team === 'heroes' && !unit.isSummon && unit.equipment ? `
          <div class="rpg-divider">Equipment</div>
          ${renderEquipSlotsHtml(unit.equipment)}
        ` : ''}

        <div class="rpg-divider">Conditions & Concentration</div>
        <div class="cond-list">
          ${unit.conditions.length === 0
            ? '<span style="font-size:0.74rem;color:var(--text-muted)">No active conditions</span>'
            : unit.conditions.map(c => renderConditionBadgeHtml(c)).join('')}
        </div>

        <div class="rpg-divider">Passives & Talents</div>
        <div style="display:flex;flex-direction:column;gap:5px">
          ${(unit.passives || []).map(p => `
            <div class="lore-hint" style="font-size:0.72rem">
              <strong>${p.name}:</strong> ${p.description}
            </div>
          `).join('')}
        </div>
      `;
      return;
    }

    // Modo Dark Fantasy (100% original intacto)
    const cdRed = Math.floor(Math.max(0, unit.stats.mente) / 2);
    el.innerHTML = `
      <div class="unit-card-header">
        <img src="${unit.portrait}" alt="${unit.name}" data-fallback="${unit.portraitFallback || 'assets/portraits/rc_human_warrior.jpg'}" style="border-color:${unit.team === 'heroes' ? 'var(--cyan)' : 'var(--crimson)'}">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
            <strong style="font-size:0.96rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${unit.name}</strong>
            <div style="display:flex;gap:4px">
              ${unit.lineageId ? Icons.getLineageIcon(unit.lineageId, 22) : ''}
              ${unit.classId ? Icons.getClassIcon(unit.classId, 22) : ''}
            </div>
          </div>
          <div style="font-size:0.73rem;color:var(--gold-bright)">${unit.subtitle}</div>
        </div>
      </div>

      <div class="hp-bar-large">
        <div class="hp-bar-fill ${unit.team === 'enemies' ? 'enemy' : ''}" style="width:${pct}%"></div>
        <div class="hp-bar-text">${unit.hp} / ${unit.maxHp} HP ${unit.shield > 0 ? `(+${unit.shield} Shield)` : ''}</div>
      </div>

      <div class="derived-strip">
        <div class="derived-pill" style="cursor:help" data-tip-title="🛡️ Armor Class (AC)" data-tip-body="Difficulty to hit this unit. Exceeding AC by +10 results in a Critical Success (doubled damage)!">
          <span>DEFENSE</span><strong>AC ${effDef}</strong>
        </div>
        <div class="derived-pill" style="cursor:help" data-tip-title="🪨 Damage Reduction (DR)" data-tip-body="Subtracts ${unit.damageReduction} from every hit taken (minimum 1).">
          <span>RD</span><strong>${unit.damageReduction}</strong>
        </div>
        <div class="derived-pill"><span>MOV</span><strong>${effSpd}</strong></div>
        <div class="derived-pill"><span>WEAPON</span><strong>${basicSpec ? basicSpec.formula : '-'}</strong></div>
      </div>

      <div class="derived-strip" style="grid-template-columns:repeat(3,1fr)">
        <div class="derived-pill" style="cursor:help" data-tip-title="🔥 Power" data-tip-body="+1 Damage/Healing per point | +1 Hit Chance every 2 points.">
          <span>PODER</span><strong>${unit.stats.poder}</strong>
        </div>
        <div class="derived-pill" style="cursor:help" data-tip-title="🛡️ Vigor" data-tip-body="+2 Max HP per point | +1 AC every 2 points.">
          <span>VIGOR</span><strong>${unit.stats.vigor}</strong>
        </div>
        <div class="derived-pill" style="cursor:help" data-tip-title="🔮 Mind" data-tip-body="+2 Initiative per point | -1 Cooldown every 2 points (current: -${cdRed}t, min. 1).">
          <span>MENTE</span><strong>${unit.stats.mente}</strong>
        </div>
      </div>

      ${unit.team === 'heroes' && unit.equipment ? `
        <div class="rpg-divider">Equipment</div>
        ${renderEquipSlotsHtml(unit.equipment)}
      ` : ''}

      <div class="rpg-divider">Condições</div>
      <div class="cond-list">
        ${unit.conditions.length === 0
          ? '<span style="font-size:0.74rem;color:var(--text-muted)">No active conditions</span>'
          : unit.conditions.map(c => renderConditionBadgeHtml(c)).join('')}
      </div>

      <div class="rpg-divider">Passivas</div>
      <div style="display:flex;flex-direction:column;gap:5px">
        ${(unit.passives || []).map(p => `
          <div class="lore-hint" style="font-size:0.72rem">
            <strong>${p.name}:</strong> ${p.description}
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderRightInspectorAndLog(st, active) {
    const Combat = getEngine();
    const inspectorEl = document.getElementById('target-inspector');
    const hHex = App.ui.hoverHex;
    const hexExplored = !isBG3() || !hHex || !Combat.isHexExplored || Combat.isHexExplored(st, hHex.q, hHex.r);
    const hexVisible = !isBG3() || !hHex || !Combat.isHexVisible || Combat.isHexVisible(st, hHex.q, hHex.r);
    const rawUnit = hHex ? Combat.getUnitAt(st, hHex.q, hHex.r, isBG3()) : null;
    const hoveredUnit = rawUnit && (!isBG3() || !Combat.isUnitVisibleToHeroes || Combat.isUnitVisibleToHeroes(st, rawUnit))
      ? rawUnit
      : null;
    const hoveredTile = hHex ? st.board.tiles.get(Hex.hexKey(hHex.q, hHex.r)) : null;

    let abilityToPreview = active && active.team === 'heroes' ? getSelectedAbility(active) : null;
    if (!abilityToPreview && active && active.team === 'heroes' && hoveredUnit && hoveredUnit.team === 'enemies') {
      abilityToPreview = active.abilities.find(a => a.isBasicAttack);
    }

    const areaOdds = hHex && abilityToPreview
      ? Combat.getAreaHitOdds(st, active, abilityToPreview, hHex)
      : [];

    let html = '';
    if (areaOdds.length > 0) {
      const spec = Combat.getAbilityRollSummarySpec(active, abilityToPreview, areaOdds[0].unit, st);
      const topRight = isGW2()
        ? `Est. Damage: ${spec.formula}`
        : spec.isSaveBased
        ? `CD ${spec.casterDC} (${spec.formula})`
        : `${spec.atkMod >= 0 ? `+${spec.atkMod}` : spec.atkMod} (${spec.formula})`;
      html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <strong style="color:var(--gold-bright);font-size:0.82rem">🎯 ${abilityToPreview.name} (${areaOdds.length})</strong>
          <span style="font-size:0.76rem;color:var(--cyan);font-weight:800">${topRight}</span>
        </div>
        ${areaOdds.map(o => {
          const hitCol = o.hitChance >= 70 ? '#4ade80' : o.hitChance >= 45 ? '#fde047' : '#f87171';
          const subText = o.defenseLabel || `AC ${o.targetDC} • ${o.unit.hp}/${o.unit.maxHp} HP`;
          return `
            <div class="aoe-odds-row">
              <div>
                <div style="font-weight:700">${o.unit.name}</div>
                <div style="font-size:0.69rem;color:${o.isOffGuard ? '#4ade80' : 'var(--text-muted)'}">${subText}</div>
              </div>
              <div style="text-align:right">
                <div style="font-weight:800;color:${hitCol}">${o.hitChance}% Hit</div>
                <div style="font-size:0.69rem;color:#cbd5e1">
                  Crit ${o.critChance}%${o.halfChance > 0 ? ` • Half ${o.halfChance}%` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
        ${hoveredUnit && hoveredUnit.conditions.length > 0 ? `
          <div class="cond-list" style="margin-top:6px">
            ${hoveredUnit.conditions.map(c => renderConditionBadgeHtml(c)).join('')}
          </div>
        ` : ''}
      `;
    } else if (hoveredUnit) {
      const def = Combat.getEffectiveDefense(hoveredUnit);
      const uBasic = hoveredUnit.abilities.find(a => a.isBasicAttack);
      const uSpec = uBasic ? Combat.getAbilityRollSummarySpec(hoveredUnit, uBasic) : null;
      const defLabel = isGW2()
        ? `Armor ${def}%${hoveredUnit.maxBreakbar > 0 ? ` • 💎 ${hoveredUnit.breakbar}/${hoveredUnit.maxBreakbar}` : ''}`
        : `AC ${def}`;
      html = `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${hoveredUnit.name} ${hoveredUnit.knockedOut ? '(💀 Downed)' : ''}</strong>
          <span style="font-size:0.75rem;color:var(--gold)">${hoveredUnit.hp}/${hoveredUnit.maxHp} HP • ${defLabel}</span>
        </div>
        <div style="font-size:0.73rem;color:var(--text-muted);margin-top:2px">
          ${hoveredUnit.subtitle} ${uSpec ? `• ${isGW2() ? `Damage: ${uSpec.formula}` : `+${uSpec.atkMod} (${uSpec.formula})`}` : ''}
        </div>
        ${hoveredUnit.conditions.length > 0 ? `
          <div class="cond-list" style="margin-top:6px">
            ${hoveredUnit.conditions.map(c => renderConditionBadgeHtml(c)).join('')}
          </div>
        ` : ''}
      `;
    } else if (hoveredTile && !hexExplored) {
      html = `
        <strong>🌑 Hex (${hoveredTile.q}, ${hoveredTile.r}) — Unexplored Fog</strong>
        <div style="font-size:0.76rem;color:var(--text-muted);margin-top:3px">Advance your heroes or Summons (🐺) to reveal this region with Darkvision!</div>
      `;
    } else if (hoveredTile) {
      const surfText = hexVisible && hoveredTile.surface === 'fire'
        ? ' • 🔥 Burning Surface (1d4 fire!)'
        : hexVisible && hoveredTile.surface === 'ice'
        ? ' • ❄️ Icy Surface (may slip and fall Prone!)'
        : '';
      let zoneText = '';
      if (hexVisible && st.concentrationZones?.length) {
        const hk = Hex.hexKey(hoveredTile.q, hoveredTile.r);
        const zs = st.concentrationZones.filter(z => z.hexKeys.has(hk));
        if (zs.length > 0) {
          zoneText = ' • ' + zs.map(z => {
            const zm = Combat.ZONE_META?.[z.type] || { icon: '🧠', name: z.type };
            return `${zm.icon} Zone: ${zm.name} (${z.turnsLeft}t)`;
          }).join(' ');
        }
      }
      const fogTag = !hexVisible ? ' • 🌑 Out of Current Sight (Dim Light)' : '';
      const trapHtml = ''; // Traps were removed in v2.
      const pillarDesc = hoveredTile.subBiome === 'cave'
        ? '🪨 Cave Stalagmite (Blocks movement and sight)'
        : hoveredTile.subBiome === 'hills'
        ? '🪨 Rocky Hills Boulder (Blocks movement and sight)'
        : '🪨 Ancient Column / Rock (Blocks movement and sight)';
      const terrainDesc = {
        floor: `Passable Ground (Cost: 1 mov)${surfText}${zoneText}${fogTag}`,
        pillar: pillarDesc,
        tree: '🌲 Ancient Tree (Blocks movement and sight/shots!)',
        wall: '🧱 Low Wall / Barricade (Blocks walking, but allows shooting over it!)',
        water: '🌊 River / Deep Chasm (Impassable on foot — use bridges/fords; allows shots over it!)',
        bush: `🌿 Bushes & Thorns (Difficult Terrain: costs 2 mov)${surfText}${zoneText}${fogTag}`,
        rubble: `Rubble (Difficult Terrain: costs 2 mov)${surfText}${zoneText}${fogTag}`,
        hazard: `${st.board.hazardName} (Damages you when stepped on!)${surfText}${zoneText}${fogTag}`
      };
      html = `
        <strong>Hex (${hoveredTile.q}, ${hoveredTile.r})</strong>
        <div style="font-size:0.76rem;color:var(--text-muted);margin-top:3px">${terrainDesc[hoveredTile.terrain]}</div>
        ${trapHtml}
      `;
    } else {
      html = `<span style="font-size:0.76rem;color:var(--text-muted)">Hover the icons in the bottom bar, conditions, or units for tactical details!</span>`;
    }
    inspectorEl.innerHTML = html;

    const logEl = document.getElementById('combat-log');
    logEl.innerHTML = st.logs.slice(-40).map(l => `<div class="log-entry">${l}</div>`).join('');
    logEl.scrollTop = logEl.scrollHeight;
  }

  // ==================== BARRA TÁTICA ====================
  function getBg3ResourceBadge(unit, ab) {
    if (!unit.isBG3) return '';
    if (ab.quiverCost) return `<span class="slot-resource-badge">🏹${unit.quiverArrows ?? 0}</span>`;
    if (ab.hpCost) return `<span class="slot-resource-badge" style="color:#fca5a5">🩸${ab.hpCost}</span>`;
    if (ab.comboCost) return `<span class="slot-resource-badge">🔮${ab.comboCost}</span>`;
    if (ab.moraleCost) return `<span class="slot-resource-badge">🚩${ab.moraleCost}</span>`;
    if (ab.requiresHitTaken) return `<span class="slot-resource-badge">${unit.retaliationReady ? '⚡' : '🔒'}</span>`;
    if (ab.isCantrip) return `<span class="slot-resource-badge">∞</span>`;
    if (ab.usesSpellSlot) return `<span class="slot-resource-badge">🔮${unit.spellSlots}</span>`;
    if (ab.chargesPerArena && ab.chargesPerArena < 50) {
      return `<span class="slot-resource-badge">${unit.charges?.[ab.id] ?? 0}×</span>`;
    }
    return '';
  }

  function renderBottomActionBar(st, active) {
    const Combat = getEngine();
    const clusterWrap = document.getElementById('resource-cluster-wrap');
    const skillsRow = document.getElementById('skills-row');
    const endTurnBtn = document.getElementById('btn-end-turn');

    if (isGW2()) {
      const ap = active && active.team === 'heroes' ? active.actionsLeft : 0;
      const maxAp = active && active.team === 'heroes' ? Math.max(2, active.maxActions || 2) : 2;
      const movCur = active && active.team === 'heroes' ? active.movLeft : 0;
      const movMax = active && active.team === 'heroes' ? Math.max(1, active.maxMovThisTurn || active.baseSpeed) : 4;
      const movPct = Math.max(0, Math.min(100, (movCur / movMax) * 100));

      clusterWrap.innerHTML = `
        <div class="bg3-resource-dock">
          <div style="display:flex;align-items:center;justify-content:center;gap:6px">
            <span style="font-size:0.62rem;color:#5eead4;font-weight:800;text-transform:uppercase">Ações</span>
            <div class="ap-diamonds" style="gap:4px">
              ${Array.from({ length: maxAp }, (_, i) => `<span class="ap-diamond ${i + 1 <= ap ? 'filled' : ''}" style="font-size:0.95rem">◆</span>`).join('')}
            </div>
          </div>
          <div class="bg3-mov-track" title="Free Movement (Celerity grants +2 hexes!)">
            <div class="bg3-mov-fill" style="width:${movPct}%;background:linear-gradient(90deg,#0d9488,#2dd4bf)"></div>
            <div class="bg3-mov-label">👟 ${movCur}/${movMax} hex</div>
          </div>
        </div>
      `;
    } else if (isBG3()) {
      const hasAct = active && active.team === 'heroes' && (active.actionsLeft > 0 || active.freeExtraAttacks > 0);
      const hasBon = active && active.team === 'heroes' && active.bonusActionsLeft > 0;
      const hasReact = active && active.team === 'heroes' && active.reactionAvailable;
      const movCur = active && active.team === 'heroes' ? active.movLeft : 0;
      const movMax = active && active.team === 'heroes' ? Math.max(1, active.maxMovThisTurn || active.baseSpeed) : 5;
      const movPct = Math.max(0, Math.min(100, (movCur / movMax) * 100));

      clusterWrap.innerHTML = `
        <div class="bg3-resource-dock">
          <div class="bg3-pips-row">
            <span class="bg3-pip action ${hasAct ? 'ready' : ''}" title="Common Action (●)">${active?.actionsLeft > 1 ? '●●' : '●'} ${active?.freeExtraAttacks > 0 ? '⚔️' : ''}</span>
            <span class="bg3-pip bonus ${hasBon ? 'ready' : ''}" title="Bonus Action (▲)">▲</span>
            <span class="bg3-pip reaction ${hasReact ? 'ready' : ''}" title="Round Reaction (↺)">↺</span>
          </div>
          <div class="bg3-mov-track" title="Remaining Free Movement (spend ● Dash to walk further!)">
            <div class="bg3-mov-fill" style="width:${movPct}%"></div>
            <div class="bg3-mov-label">👟 ${movCur}/${movMax} hex</div>
          </div>
        </div>
      `;
    } else {
      const ap = active && active.team === 'heroes' ? active.actionsLeft : 0;
      clusterWrap.innerHTML = `
        <span style="font-size:0.66rem;color:var(--gold-bright);text-transform:uppercase;font-weight:800;letter-spacing:0.6px">Ações</span>
        <div id="ap-diamonds" class="ap-diamonds">
          ${[1, 2, 3].map(i => `<span class="ap-diamond ${i <= ap ? 'filled' : ''}">◆</span>`).join('')}
        </div>
      `;
    }

    skillsRow.classList.toggle('bg3-segmented-row', isBG3() || isGW2());

    if (!active || active.team !== 'heroes' || active.knockedOut || App.ui.aiBusy || App.ui.animBusy || st.outcome) {
      skillsRow.innerHTML = `<div style="color:var(--text-muted);font-size:0.86rem;padding:0 28px">Executing actions in combat...</div>`;
      endTurnBtn.disabled = true;
      return;
    }

    endTurnBtn.disabled = false;

    const moveSelected = !App.ui.selectedAbilityId;
    const canMove = (isBG3() || isGW2()) ? active.movLeft >= 1 : active.actionsLeft >= 1;

    if (isGW2()) {
      const iconSize = 44;
      const moveSlotHtml = `
        <button class="mmo-skill-slot bg3-slot cost-move ${moveSelected ? 'selected' : ''}" data-skill-id="__move__" ${!canMove ? 'disabled' : ''}
          data-mmo-skill="__move__">
          ${Icons.getAbilityIcon({ id: '__move__' }, iconSize)}
          <span class="slot-hotkey">M</span>
          <span class="slot-ap-gems"><span style="color:#5eead4">👟</span></span>
        </button>
      `;

      const renderGw2Slot = (ab, hk) => {
        if (!ab) return '';
        const check = Combat.canUseAbility(active, ab, st);
        const isSel = App.ui.selectedAbilityId === ab.id;
        const cd = active.cooldowns?.[ab.id] || 0;
        const locked5 = !!ab.lockedUntil5 && (active.level || 1) < 5;
        const gemHtml = ab.actionCost === 0
          ? '<span style="color:#fde047">◇</span>'
          : `<span style="color:#5eead4">${'◆'.repeat(ab.actionCost)}</span>`;
        const comboBadge = ab.comboField
          ? `<span class="slot-resource-badge">${Combat.ZONE_META?.[ab.comboField]?.icon || '✨'}</span>`
          : ab.comboFinisher === 'blast'
          ? `<span class="slot-resource-badge">💥</span>`
          : ab.comboFinisher === 'leap'
          ? `<span class="slot-resource-badge">🦘</span>`
          : '';

        return `
          <button class="mmo-skill-slot bg3-slot ${ab.actionCost === 0 ? 'cost-free' : 'cost-action'} ${isSel ? 'selected' : ''}"
            data-skill-id="${ab.id}"
            data-mmo-skill="${ab.id}"
            ${hk ? `data-hotkey-key="${hk}"` : ''}
            ${!check.ok ? 'disabled' : ''}>
            ${Icons.getAbilityIcon(ab, iconSize)}
            ${hk ? `<span class="slot-hotkey">${hk.toUpperCase()}</span>` : ''}
            ${comboBadge}
            <span class="slot-ap-gems">${gemHtml}</span>
            ${locked5 ? `<div class="slot-lock-lvl5"><span>🔒</span><span>Lv 5</span></div>` : cd > 0 ? `<div class="slot-cd-overlay"><span class="slot-cd-num">${cd}</span></div>` : ''}
          </button>
        `;
      };

      const profAb = active.abilities.find(a => a.slotType === 'profession');
      const wpnAbs = active.abilities.filter(a => a.slotType === 'weapon1' || a.slotType === 'weapon2');
      const healAb = active.abilities.find(a => a.slotType === 'heal');
      const utilAbs = active.abilities.filter(a => a.slotType === 'utility');
      const eliteAb = active.abilities.find(a => a.slotType === 'elite');

      skillsRow.innerHTML = `
        <div class="bg3-action-group gw2-prof">
          <div class="bg3-group-header" style="color:#fde047">⚡ Mov & [F]</div>
          <div class="bg3-group-slots">${moveSlotHtml}${renderGw2Slot(profAb, 'f')}</div>
        </div>
        <div class="bg3-action-group gw2-wpn">
          <div class="bg3-group-header" style="color:#fca5a5">⚔️ Weapon [1–2]</div>
          <div class="bg3-group-slots">${wpnAbs.map((a, i) => renderGw2Slot(a, String(i + 1))).join('')}</div>
        </div>
        <div class="bg3-action-group gw2-heal">
          <div class="bg3-group-header" style="color:#86efac">💚 Heal [3]</div>
          <div class="bg3-group-slots">${renderGw2Slot(healAb, '3')}</div>
        </div>
        <div class="bg3-action-group gw2-util">
          <div class="bg3-group-header" style="color:#5eead4">🛠️ Utilidade [4–5]</div>
          <div class="bg3-group-slots">${utilAbs.map((a, i) => renderGw2Slot(a, String(i + 4))).join('')}</div>
        </div>
        <div class="bg3-action-group gw2-elite">
          <div class="bg3-group-header" style="color:#f0abfc">👑 Ultimate [6]</div>
          <div class="bg3-group-slots">${renderGw2Slot(eliteAb, '6')}</div>
        </div>
      `;
      return;
    }

    if (isBG3()) {
      const iconSize = 42;
      const HOTKEY_SEQ = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
      let hkCursor = 0;

      const moveSlotHtml = `
        <button class="mmo-skill-slot bg3-slot cost-move ${moveSelected ? 'selected' : ''}" data-skill-id="__move__" ${!canMove ? 'disabled' : ''}
          data-mmo-skill="__move__">
          ${Icons.getAbilityIcon({ id: '__move__' }, iconSize)}
          <span class="slot-hotkey">M</span>
          <span class="slot-ap-gems"><span style="color:#fde047">👟</span></span>
        </button>
      `;

      const renderBg3Slot = ab => {
        const check = Combat.canUseAbility(active, ab, st);
        const isSel = App.ui.selectedAbilityId === ab.id;
        const resBadge = getBg3ResourceBadge(active, ab);
        const cd = active.cooldowns?.[ab.id] || 0;
        const effCost = Combat.getEffectiveCostType ? Combat.getEffectiveCostType(active, ab) : (ab.costType || 'action');
        const hk = hkCursor < HOTKEY_SEQ.length ? HOTKEY_SEQ[hkCursor++] : '';

        const gemHtml = effCost === 'bonus'
          ? '<span style="color:#fb923c">▲</span>'
          : effCost === 'free'
          ? '<span style="color:#38bdf8">◇</span>'
          : '<span style="color:#4ade80">●</span>';

        return `
          <button class="mmo-skill-slot bg3-slot cost-${effCost} ${isSel ? 'selected' : ''}"
            data-skill-id="${ab.id}"
            data-mmo-skill="${ab.id}"
            ${hk ? `data-hotkey-key="${hk}"` : ''}
            ${!check.ok ? 'disabled' : ''}>
            ${Icons.getAbilityIcon(ab, iconSize)}
            ${hk ? `<span class="slot-hotkey">${hk}</span>` : ''}
            ${resBadge}
            <span class="slot-ap-gems">${gemHtml}</span>
            ${cd > 0 ? `<div class="slot-cd-overlay"><span class="slot-cd-num">${cd}</span></div>` : ''}
          </button>
        `;
      };

      const renderBg3ReactionSlot = r => {
        const isLockedRanged = !!r.disabledByRangedWeapon;
        const isManuallyOff = !!(active.disabledReactions && active.disabledReactions.includes(r.id));
        const rCd = active.cooldowns?.[r.id] || 0;
        const hasCharges = !r.chargesPerArena || (active.charges?.[r.id] ?? 0) > 0;
        const hasSlot = !r.usesSpellSlot || (active.spellSlots || 0) > 0;
        const hasQuiver = !r.quiverCost || (active.quiverArrows ?? 0) >= r.quiverCost;
        const readyNow = active.reactionAvailable && !isLockedRanged && !isManuallyOff && rCd <= 0 && hasCharges && hasSlot && hasQuiver;
        const resBadge = r.quiverCost
          ? `<span class="slot-resource-badge">🏹${active.quiverArrows ?? 0}</span>`
          : r.usesSpellSlot
          ? `<span class="slot-resource-badge">🔮${active.spellSlots}</span>`
          : r.chargesPerArena
          ? `<span class="slot-resource-badge">${active.charges?.[r.id] ?? 0}×</span>`
          : '';
        const stateTag = isLockedRanged
          ? '🔒'
          : isManuallyOff
          ? 'OFF'
          : 'AUTO';

        return `
          <button class="mmo-skill-slot bg3-slot cost-reaction ${readyNow ? 'react-ready' : 'react-dim'} ${isManuallyOff ? 'react-off' : ''}"
            type="button"
            data-reaction-id="${r.id}"
            data-mmo-skill="__react__:${r.id}"
            ${isLockedRanged ? 'disabled' : ''}>
            ${Icons.getAbilityIcon(r, iconSize)}
            <span class="slot-hotkey" style="color:${isLockedRanged ? '#f87171' : isManuallyOff ? '#94a3b8' : '#e9d5ff'}">${stateTag}</span>
            ${resBadge}
            <span class="slot-ap-gems"><span style="color:#c084fc">↺</span></span>
            ${rCd > 0 ? `<div class="slot-cd-overlay"><span class="slot-cd-num">${rCd}</span></div>` : ''}
          </button>
        `;
      };

      const commonAbilities = active.abilities.filter(a => a.isCommonAction);
      const mainActions = active.abilities.filter(a => {
        if (a.isCommonAction) return false;
        const eff = Combat.getEffectiveCostType ? Combat.getEffectiveCostType(active, a) : (a.costType || 'action');
        return eff !== 'bonus';
      });
      const bonusActions = active.abilities.filter(a => {
        if (a.isCommonAction) return false;
        const eff = Combat.getEffectiveCostType ? Combat.getEffectiveCostType(active, a) : (a.costType || 'action');
        return eff === 'bonus';
      });
      const unitReactions = active.reactions || [];

      const hasAct = active.actionsLeft > 0 || active.freeExtraAttacks > 0;
      const hasBon = active.bonusActionsLeft > 0;
      const hasReact = active.reactionAvailable;

      const commonSlotsHtml = moveSlotHtml + commonAbilities.map(renderBg3Slot).join('');
      const actionSlotsHtml = mainActions.length
        ? mainActions.map(renderBg3Slot).join('')
        : `<span class="bg3-empty-group">—</span>`;
      const bonusSlotsHtml = bonusActions.length
        ? bonusActions.map(renderBg3Slot).join('')
        : `<span class="bg3-empty-group">—</span>`;
      const reactionSlotsHtml = unitReactions.length
        ? unitReactions.map(renderBg3ReactionSlot).join('')
        : `<span class="bg3-empty-group">—</span>`;

      skillsRow.innerHTML = `
        <div class="bg3-action-group group-common">
          <div class="bg3-group-header">⚙️ Common Actions</div>
          <div class="bg3-group-slots">${commonSlotsHtml}</div>
        </div>
        <div class="bg3-action-group group-action ${hasAct ? 'resource-ready' : 'resource-spent'}">
          <div class="bg3-group-header"><span class="pip-dot">●</span> Action</div>
          <div class="bg3-group-slots">${actionSlotsHtml}</div>
        </div>
        <div class="bg3-action-group group-bonus ${hasBon ? 'resource-ready' : 'resource-spent'}">
          <div class="bg3-group-header"><span class="pip-tri">▲</span> Bonus Action</div>
          <div class="bg3-group-slots">${bonusSlotsHtml}</div>
        </div>
        <div class="bg3-action-group group-reaction ${hasReact ? 'resource-ready' : 'resource-spent'}">
          <div class="bg3-group-header"><span class="pip-react">↺</span> Reactions</div>
          <div class="bg3-group-slots">${reactionSlotsHtml}</div>
        </div>
      `;
      return;
    }

    const moveSlotHtml = `
      <button class="mmo-skill-slot ${moveSelected ? 'selected' : ''}" data-skill-id="__move__" ${!canMove ? 'disabled' : ''}
        data-mmo-skill="__move__">
        ${Icons.getAbilityIcon({ id: '__move__' }, 54)}
        <span class="slot-hotkey">M</span>
        <span class="slot-ap-gems">◆</span>
      </button>
    `;

    const abilitySlots = active.abilities.map((ab, idx) => {
      const check = Combat.canUseAbility(active, ab, st);
      const cd = active.cooldowns[ab.id] || 0;
      const isPrepLocked = !!(active.prepLocks && active.prepLocks[ab.id] && cd > 0);
      const isSel = App.ui.selectedAbilityId === ab.id;
      const gemHtml = '◆'.repeat(ab.actionCost);

      return `
        <button class="mmo-skill-slot ${isSel ? 'selected' : ''}"
          data-skill-id="${ab.id}"
          data-mmo-skill="${ab.id}"
          ${!check.ok ? 'disabled' : ''}>
          ${Icons.getAbilityIcon(ab, 54)}
          <span class="slot-hotkey">${idx < 9 ? idx + 1 : ''}</span>
          ${ab.upgradeRank ? `<span class="slot-stars">★${ab.upgradeRank}</span>` : ''}
          <span class="slot-ap-gems">${gemHtml}</span>
          ${cd > 0 ? `
            <div class="slot-cd-overlay">
              <span class="slot-cd-num ${isPrepLocked ? 'prep' : ''}">${isPrepLocked ? `⏳${cd}` : cd}</span>
            </div>
          ` : ''}
        </button>
      `;
    }).join('');

    skillsRow.innerHTML = moveSlotHtml + abilitySlots;
  }

  function showMmoSkillTooltip(slotBtn) {
    const Combat = getEngine();
    const st = App.run?.arenaState;
    const active = getActiveUnit();
    if (!active) return;
    const skillId = slotBtn.dataset.mmoSkill;
    const tip = document.getElementById('equip-compare-tooltip');

    if (skillId && skillId.startsWith('__react__:')) {
      const rId = skillId.slice('__react__:'.length);
      const r = (active.reactions || []).find(x => x.id === rId);
      if (!r) return;
      const isOff = !!(active.disabledReactions && active.disabledReactions.includes(r.id));
      const statusHtml = r.disabledByRangedWeapon
        ? `<div style="margin-top:6px;font-size:0.74rem;color:#f87171;font-weight:700">🔒 Blocked: switch to a Melee Weapon to use Opportunity Attacks!</div>`
        : `<div style="margin-top:6px;font-size:0.74rem;color:${isOff ? '#94a3b8' : '#c084fc'};font-weight:700">${isOff ? '⏸️ Reaction disabled' : (active.reactionArmedIds || []).includes(r.id) ? '🟣 ARMED — fires once on the next trigger (click to disarm)' : active.reactionAvailable ? '🟣 Click to ARM this reaction for the next trigger. Enemy attacks also ask you with a Use/Save prompt.' : '⏳ Reaction (↺) already spent this round (recharges at round start)'}</div>`;

      tip.innerHTML = `
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px;border-bottom:1px solid var(--border-subtle);padding-bottom:6px">
          ${Icons.getAbilityIcon(r, 42)}
          <div style="flex:1">
            <div style="font-weight:800;color:#e9d5ff;font-size:0.9rem">${r.name}</div>
            <div style="font-size:0.72rem;color:#c084fc">🟣 Reaction (↺ 1 per round)${r.chargesPerArena ? ` • ${active.charges?.[r.id] ?? 0}× left` : r.usesSpellSlot ? ` • Costs 1 Slot (🔮${active.spellSlots})` : ' • No charge limit'}</div>
          </div>
        </div>
        <div style="font-size:0.76rem;color:#e2e8f0">${r.description}</div>
        ${statusHtml}
      `;
    } else if (skillId === '__move__') {
      const spd = (isBG3() || isGW2()) ? active.movLeft : Combat.getEffectiveSpeed(active);
      tip.innerHTML = `
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px">
          ${Icons.getAbilityIcon({ id: '__move__' }, 40)}
          <div>
            <div style="font-weight:800;color:var(--gold-bright);font-size:0.9rem">${isGW2() ? 'Free Movement GW2 [M]' : isBG3() ? 'Free Movement [M]' : 'Move [Shortcut: M]'}</div>
            <div style="font-size:0.74rem;color:var(--cyan)">${isGW2() ? `Remaining this turn: ${spd} hexes (Celerity adds +2 hex!)` : isBG3() ? `Remaining this turn: ${spd} hexes (to move further, use ● Dash!)` : `Cost: ◆ (1 Action) • Range: ${spd} hexes`}</div>
          </div>
        </div>
        <div style="font-size:0.77rem;color:#cbd5e1">
          ${isGW2()
            ? 'In GW2 mode you move freely before or after using your ◆◆ 2 Actions per turn!'
            : isBG3()
            ? 'Base free movement is 5 hexes (6 for the Barbarian). To cross long distances in the same turn, spend your Action on Dash (●)!'
            : 'Moves the hero across the blue-highlighted hexes on the map.'}
        </div>
      `;
    } else {
      const ab = active.abilities.find(a => a.id === skillId);
      if (!ab) return;
      const spec = Combat.getAbilityRollSummarySpec(active, ab, null, st);
      const effMaxCd = Combat.getEffectiveCooldown(active, ab);
      const cd = active.cooldowns[ab.id] || 0;
      const isPrep = !!(active.prepLocks && active.prepLocks[ab.id] && cd > 0);
      const range = Combat.getAbilityRange(active, ab);
      const hpCost = Combat.getAbilityHpCost(active, ab);
      const check = Combat.canUseAbility(active, ab, st);

      let costDesc = '';
      if (isGW2()) {
        const slotNames = {
          profession: '⚡ Mecânica [F1]',
          weapon1: '⚔️ Weapon [1]',
          weapon2: '⚔️ Weapon [2]',
          heal: '💚 Heal [3]',
          utility: '🛠️ Utilidade [4/5]',
          elite: '👑 Ultimate [6]'
        };
        const comboInfo = ab.comboField
          ? ` • Cria ${Combat.ZONE_META?.[ab.comboField]?.icon || '✨'} Campo`
          : ab.comboFinisher === 'blast'
          ? ' • 💥 Finalizador Explosão'
          : ab.comboFinisher === 'leap'
          ? ' • 🦘 Finalizador Salto'
          : '';
        const bbInfo = ab.breakbarDamage ? ` • 💎 -${ab.breakbarDamage} Breakbar` : '';
        costDesc = `${slotNames[ab.slotType] || 'Skill'} • ${ab.actionCost === 0 ? '◇ Free Action' : `${'◆'.repeat(ab.actionCost)} (${ab.actionCost} Action)`}${comboInfo}${bbInfo}`;
      } else if (isBG3()) {
        const effCost = Combat.getEffectiveCostType ? Combat.getEffectiveCostType(active, ab) : (ab.costType || 'action');
        const catPrefix = ab.isCommonAction ? '⚙️ Common • ' : '';
        const concSuffix = ab.isConcentration ? ' • 🧠 Concentration' : ab.effect?.type === 'summon' ? ' • 🐺 Summon' : '';
        costDesc = effCost === 'bonus'
          ? `${catPrefix}🟠 Bonus Action (▲)${concSuffix}`
          : effCost === 'free'
          ? `${catPrefix}◇ Free Action${concSuffix}`
          : `${catPrefix}🟢 Action / Main (●)${concSuffix}`;
      } else {
        costDesc = `${'◆'.repeat(ab.actionCost)} (${ab.actionCost} Action)`;
      }

      let rollLine = 'Tactical Skill';
      if (isGW2()) {
        if (spec.isOffensive && spec.isHeal) {
          rollLine = `Base Damage: <strong>${spec.formula}</strong> • Heals Allies!`;
        } else if (spec.isOffensive) {
          rollLine = `Direct Damage: <strong>${spec.formula}</strong> (reduced by the target's Armor)`;
        } else if (spec.isHeal) {
          rollLine = `Direct Healing: <strong>${spec.formula}</strong>`;
        } else {
          rollLine = 'Boons, Combo Field or Tactical Mobility';
        }
      } else if (spec.isSaveBased) {
        rollLine = `DC ${spec.casterDC} • Effect: <strong>${spec.formula}</strong>`;
      } else if (spec.isOffensive) {
        rollLine = `Roll: <strong>${spec.isAutoHit ? '100% Unmissable' : formatSigned(spec.atkMod)}</strong> • Damage: <strong>${spec.formula}</strong>`;
      } else if (spec.isHeal) {
        rollLine = `Restoration: <strong>${spec.formula} HP</strong>`;
      }

      tip.innerHTML = `
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px;border-bottom:1px solid var(--border-subtle);padding-bottom:6px">
          ${Icons.getAbilityIcon(ab, 42)}
          <div style="flex:1">
            <div style="font-weight:800;color:var(--gold-bright);font-size:0.9rem">${ab.name}</div>
            <div style="font-size:0.72rem;color:var(--cyan)">
              ${costDesc} • Alcance ${range}${ab.aoeRadius ? ` • Área ${ab.aoeRadius}` : ''}
              ${effMaxCd > 0 ? ` • CD ${effMaxCd}t` : ''}
              ${hpCost > 0 ? ` • <span style="color:#fb7185">Cost ${hpCost} HP</span>` : ''}
            </div>
          </div>
        </div>
        <div style="font-size:0.78rem;color:#38bdf8;margin-bottom:4px">${rollLine}</div>
        <div style="font-size:0.76rem;color:#e2e8f0">${ab.description}</div>
        ${cd > 0 ? `<div style="margin-top:5px;font-size:0.74rem;color:${isPrep ? '#fde047' : '#f87171'};font-weight:700">
          ${isPrep ? `⏳ In initial Preparation (${cd} turn left)` : `⏳ On Cooldown (${cd} turn left)`}
        </div>` : !check.ok ? `<div style="margin-top:5px;font-size:0.74rem;color:#f87171;font-weight:700">⚠️ ${check.reason}</div>` : ''}
      `;
    }

    tip.style.display = 'block';
    const rect = slotBtn.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(12, Math.min(window.innerWidth - tipRect.width - 12, left));
    const top = Math.max(12, rect.top - tipRect.height - 12);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  // ==================== EXECUTION WITH ANIMATION ====================
  async function onBoardClickHex(hex) {
    const Combat = getEngine();
    const st = App.run?.arenaState;
    if (!st || st.outcome || App.ui.aiBusy || App.ui.animBusy) return;
    const active = getActiveUnit();
    if (!active || active.team !== 'heroes' || active.knockedOut) return;

    const selectedAb = getSelectedAbility(active);
    if (selectedAb) {
      const res = Combat.executeAbility(st, active, selectedAb, hex);
      if (res.ok) {
        App.ui.selectedAbilityId = null;
        let anim = res.anim;
        // v3 choice UI: a paused ability (Oracle Foreseen Paths) finishes
        // only after the player answers — drain first, play its anim.
        if (!anim || (Combat.getPendingChoices && Combat.getPendingChoices(st).length)) {
          const settled = await drainPendingChoices();
          if (!anim) anim = settled.anim;
        }
        await playAndSettlePlayerAction(anim);
      }
      return;
    }

    const clickedUnit = Combat.getUnitAt(st, hex.q, hex.r);
    if (clickedUnit && clickedUnit.team === 'enemies') {
      const basic = active.abilities.find(a => a.isBasicAttack);
      if (basic && Combat.canUseAbility(active, basic, st).ok) {
        const prev = Combat.getAbilityAreaPreview(st, active, basic, hex);
        if (prev.valid) {
          const res = Combat.executeAbility(st, active, basic, hex);
          if (res.ok) {
            let anim = res.anim;
            // v3 choice UI: a paused basic attack (Oracle Foreseen Paths)
            // finishes only after the player answers — drain first.
            if (!anim || (Combat.getPendingChoices && Combat.getPendingChoices(st).length)) {
              const settled = await drainPendingChoices();
              if (!anim) anim = settled.anim;
            }
            await playAndSettlePlayerAction(anim);
          }
          return;
        }
      }
    }

    const moveRes = Combat.executeMove(st, active, hex);
    if (moveRes.ok) {
      await playAndSettlePlayerAction(moveRes.anim);
    }
  }

  async function playAndSettlePlayerAction(anim) {
    const Combat = getEngine();
    hideFloatingTooltip();
    App.ui.animBusy = true;
    refreshCombatUI();
    if (anim) {
      if (SFX) SFX.playForActionAnim(anim);
      await App.renderer.playActionSequence(anim);
    }
    App.ui.animBusy = false;

    const st = App.run?.arenaState;
    if (!st) return;

    // v3 choice UI: choices triggered by the action (Ghoulkin Feast on a
    // kill, Woodfolk Sylvan Swap after a move) prompt after the animation.
    await drainPendingChoices();

    if (st.outcome) {
      refreshCombatUI();
      setTimeout(() => handleArenaOutcome(), 450);
      return;
    }

    const active = getActiveUnit();
    const exhausted = (isBG3() || isGW2())
      ? !Combat.hasAnyActionOrMoveLeft(active)
      : (!active || active.knockedOut || active.actionsLeft <= 0);

    if (exhausted) {
      advanceTurn();
    } else {
      refreshCombatUI();
    }
  }

  async function advanceTurn() {
    const Combat = getEngine();
    hideFloatingTooltip();
    const st = App.run?.arenaState;
    if (!st || st.outcome) return;
    App.ui.selectedAbilityId = null;
    const startEvents = Combat.endUnitTurn(st);
    App.renderer.spawnFloatingEvents(startEvents);
    refreshCombatUI();

    if (st.outcome) {
      setTimeout(() => handleArenaOutcome(), 550);
      return;
    }
    // v3 choice UI: the next unit's turn-start choices (Sparkbearer
    // Polarity, Beastkin Metamorphosis, Forged Overclock) prompt before
    // that unit acts.
    await drainPendingChoices();
    refreshCombatUI();
    checkIfEnemyTurnNeedsToRun();
  }

  function checkIfEnemyTurnNeedsToRun() {
    const st = App.run?.arenaState;
    if (!st || st.outcome) return;
    const active = getActiveUnit();
    if (!active) return;

    if (active.knockedOut) {
      advanceTurn();
      return;
    }

    if (active.team === 'enemies') {
      App.ui.aiBusy = true;
      refreshCombatUI();
      runEnemyStepLoop(active);
    } else {
      App.ui.aiBusy = false;
      refreshCombatUI();
    }
  }

  function runEnemyStepLoop(enemy, stepCount = 0) {
    const Combat = getEngine();
    setTimeout(async () => {
      try {
        const st = App.run?.arenaState;
        if (!st || st.outcome) {
          App.ui.aiBusy = false;
          refreshCombatUI();
          if (st?.outcome) handleArenaOutcome();
          return;
        }

        if (stepCount >= 12) {
          App.ui.aiBusy = false;
          advanceTurn();
          return;
        }

        const stepRes = Combat.performEnemySingleStep(st, enemy);
        // v3: the enemy is about to trigger a hero reaction — ask the player
        // ("Use <Reaction>? [Use] [Save]") instead of auto-firing, then retry.
        if (stepRes.needsReactionPrompt) {
          const prompt = stepRes.needsReactionPrompt;
          const useIt = await showReactionPrompt(prompt);
          if (Combat.resolveReactionPrompt) Combat.resolveReactionPrompt(st, prompt.unitUid, prompt.reactionId, useIt, prompt.key);
          refreshCombatUI();
          runEnemyStepLoop(enemy, stepCount);
          return;
        }
        // v3 choice UI: the step may have paused for a hero choice (Oracle
        // Foreseen Paths on a failed hero save) — answer it, then play the
        // animation the resolution produced. The step itself is complete
        // (the ability finished during the resolve), so the loop continues
        // with the enemy's next step instead of retrying this one.
        let stepAnim = stepRes.anim;
        if (Combat.getPendingChoices && Combat.getPendingChoices(st).length) {
          const settled = await drainPendingChoices();
          if (!stepAnim) stepAnim = settled.anim;
          refreshCombatUI();
        }
        if (stepAnim && !stepAnim.hiddenInFog) {
          if (SFX) SFX.playForActionAnim(stepAnim);
          await App.renderer.playActionSequence(stepAnim);
        } else if (!stepAnim?.hiddenInFog) {
          App.renderer.spawnFloatingEvents(stepRes.vfxEvents);
        }
        refreshCombatUI();

        if (st.outcome) {
          App.ui.aiBusy = false;
          setTimeout(() => handleArenaOutcome(), 550);
          return;
        }

        if (stepRes.done || enemy.knockedOut) {
          App.ui.aiBusy = false;
          advanceTurn();
        } else {
          runEnemyStepLoop(enemy, stepCount + 1);
        }
      } catch (err) {
        console.error('Error during enemy turn (recovering turn):', err);
        App.ui.aiBusy = false;
        refreshCombatUI();
        advanceTurn();
      }
    }, 260);
  }

  // ==================== REWARDS AT EACH LEVEL (NO GOLD / NO SHOP) ====================
  function handleArenaOutcome() {
    const Combat = getEngine();
    const st = App.run.arenaState;
    if (!st) return;

    if (st.outcome === 'victory') {
      if (SFX) SFX.playVictoryFanfare();
      const wonArena = st.arenaLevel;
      const newUnlocks = [];

      if (wonArena > (App.meta.bestArenaBg3 || 0)) App.meta.bestArenaBg3 = wonArena;
      saveMeta();

      if (wonArena >= 10) {
        showEndOfRunModal(true, newUnlocks);
        return;
      }

      const nextLevel = wonArena + 1;

      // v3 level-up: +1 talent-tree point per hero (no random talent draw),
      // ability slots unlock at Lv 4 (race 2) / Lv 6 (class 3).
      // Issue #11: snapshot each hero's ability pool BEFORE levelling, so the
      // reward modal can highlight what just unlocked, and record which
      // slots unlock at this level so the modal offers them as a choice
      // instead of silently auto-filling them (grantLevelUp already ran
      // ensureHeroAbilitySlots — unfillUnchosenNewSlots below undoes the
      // silent fill for slots the player has not chosen yet).
      const prevPoolIdsByHero = App.run.heroes.map(h => {
        const pool = Combat.getAbilityPool ? Combat.getAbilityPool(App.db, { ...h, level: wonArena }) : { race: [], class: [] };
        return [...pool.race, ...pool.class].map(a => a.id);
      });
      App.run.heroes.forEach(h => {
        h.level = nextLevel;
        if (Combat.grantLevelUp) Combat.grantLevelUp(App.db, h);
      });
      const newSlotByHero = App.run.heroes.map(h => {
        const unlock = Combat.getSlotUnlockLevels ? Combat.getSlotUnlockLevels(App.db, h) : { raceSlot2Level: 4, classSlot3Level: 6 };
        const race2 = unlock.raceSlot2Level || 4;
        const class3 = unlock.classSlot3Level || 6;
        return {
          race: wonArena < race2 && nextLevel >= race2,
          class: wonArena < class3 && nextLevel >= class3
        };
      });

      App.ui.rewardState = {
        wonArena,
        newUnlocks,
        prevPoolIdsByHero,
        newSlotByHero,
        playerChosenByHero: App.run.heroes.map(() => ({ race: [], class: [] })),
        selectedTreeNodeId: [null, null, null],
        backupTreeState: App.run.heroes.map(h => ({
          treeNodesPurchased: JSON.parse(JSON.stringify(h.treeNodesPurchased || [])),
          treePoints: h.treePoints || 0,
          bgFeats: JSON.parse(JSON.stringify(h.bgFeats || [])),
          treeUnlockedAbilities: JSON.parse(JSON.stringify(h.treeUnlockedAbilities || []))
        })),
      };

      // Issue #11: grantLevelUp already auto-filled any newly unlocked slot
      // — empty it again so the modal below offers a real choice.
      unfillUnchosenNewSlots();
      reapplyDraftSelections();
      renderRewardModal();
      document.getElementById('reward-modal').classList.add('active');
    } else {
      if (SFX) { SFX.stopMusic(); SFX.playDefeatStinger(); }
      showEndOfRunModal(false, []);
    }
  }

  function reapplyDraftSelections() {
    const Combat = getEngine();
    const rw = App.ui.rewardState;
    if (!rw) return;
    App.run.heroes.forEach((h, hIdx) => {
      const bk = rw.backupTreeState[hIdx];
      if (!bk) return;
      h.treeNodesPurchased = JSON.parse(JSON.stringify(bk.treeNodesPurchased));
      h.treePoints = bk.treePoints;
      h.bgFeats = JSON.parse(JSON.stringify(bk.bgFeats || []));
      h.treeUnlockedAbilities = JSON.parse(JSON.stringify(bk.treeUnlockedAbilities || []));
      const nodeId = rw.selectedTreeNodeId[hIdx];
      if (nodeId && Combat.purchaseTreeNode) Combat.purchaseTreeNode(App.db, h, nodeId);
    });
  }

  function findAbilityDefForDraft(hero, abilityId) {
    if (isGW2()) {
      const cls = App.db.classes.find(c => c.id === hero.classId);
      const lin = App.db.lineages.find(l => l.id === hero.lineageId);
      const allGw2 = [
        cls?.professionSkill,
        ...(cls?.healSkills || []),
        ...(cls?.utilitySkills || []),
        cls?.eliteSkill,
        lin?.healSkill,
        ...(lin?.utilitySkills || []),
        lin?.eliteSkill
      ].filter(Boolean);
      return allGw2.find(a => a.id === abilityId) || cls?.professionSkill;
    }
    const cls = App.db.classes.find(c => c.id === hero.classId);
    const lin = App.db.lineages.find(l => l.id === hero.lineageId);
    return cls.abilities.find(a => a.id === abilityId) || (lin?.abilities || []).find(a => a.id === abilityId);
  }

  function renderRewardModal() {
    const Combat = getEngine();
    const rw = App.ui.rewardState;
    if (!rw) return;
    // Issue #11: a tree-node pick above re-runs purchaseTreeNode, whose
    // ensureHeroAbilitySlots may have silently refilled an unchosen new
    // slot — empty it again before every render so the choice stays real.
    unfillUnchosenNewSlots();
    const modalContent = document.getElementById('reward-modal-body');
    const newLvl = rw.wonArena + 1;

    modalContent.innerHTML = `
      <div>
        <h2 style="color:var(--gold-bright);font-size:1.4rem">🏆 Arena ${rw.wonArena} Won! Party leveled up to Level ${newLvl}!</h2>
        <p style="color:var(--text-muted);font-size:0.84rem;margin-top:3px">
          Level ${newLvl}: each hero gains <strong>1 talent-tree point</strong> (spend it below — nodes unlock in order, gated by level).
          ${newLvl === 4 ? '🎯 <strong>Race slot 2 unlocked!</strong>' : ''}${newLvl === 6 ? '🎯 <strong>Class slot 3 unlocked!</strong>' : ''}
          New abilities and slots are equipped in section 2 below — newly unlocked abilities are marked ★ NEW.
        </p>
      </div>

      ${rw.newUnlocks.map(u => `<div class="unlock-banner">${u}</div>`).join('')}

      <div>
        <div class="rpg-divider" style="margin-bottom:8px">1. Talent Tree — 1 point per hero (class-only tree, no random draw)</div>
        ${App.run.heroes.map((h, idx) => renderTreePanelHtml(h, idx)).join('')}
      </div>

      <div>
        <div class="rpg-divider" style="margin-bottom:8px">2. Ability Loadout — equip newly unlocked abilities (only equipped abilities are usable in combat)</div>
        ${App.run.heroes.map((h, hIdx) => renderRewardLoadoutHtml(h, hIdx)).join('')}
      </div>

      <div style="display:flex;justify-content:flex-end;gap:12px">
        <button class="btn btn-primary" id="btn-next-arena">
          Advance to Arena ${rw.wonArena + 1} ${rw.wonArena + 1 === 5 ? '(MINI-BOSS 💀)' : rw.wonArena + 1 === 10 ? '(FINAL BOSS 👑)' : '⚔️'}
        </button>
      </div>
    `;
  }


  // ==================== v3 REACTION PROMPT ====================
  // Shows "Use <Reaction name>? [Use] [Save]" with the reaction's description
  // and remaining charges. Resolves true (Use) or false (Save); Save consumes
  // nothing — the reaction stays available for a later trigger this round.
  function showReactionPrompt(prompt) {
    return new Promise(resolve => {
      const modal = document.getElementById('reaction-modal');
      const body = document.getElementById('reaction-modal-body');
      if (!modal || !body) { resolve(false); return; }
      const st = App.run?.arenaState;
      const unit = st?.units?.find(u => u.uid === prompt.unitUid);
      const charges = unit ? (unit.reactionChargesThisRound ?? 1) : 1;
      const maxCharges = unit ? (unit.reactionMaxPerRound ?? 1) : 1;
      body.innerHTML = `
        <div>
          <h2 style="color:#c084fc;font-size:1.25rem">🟣 Reaction Triggered!</h2>
          <p style="color:var(--text-muted);font-size:0.84rem;margin-top:4px">
            ${prompt.attackerName ? `<strong>${prompt.attackerName}</strong> triggered a reaction on ` : ''}<strong>${prompt.unitName}</strong>
            ${prompt.trigger ? `<span style="color:#94a3b8">(${prompt.trigger.replace(/_/g, ' ')})</span>` : ''}
          </p>
        </div>
        <div style="background:rgba(15,23,42,0.72);border:1px solid rgba(192,132,252,0.5);border-radius:8px;padding:12px;margin:12px 0">
          <div style="font-weight:800;font-size:1rem;color:#e9d5ff">${prompt.reactionName}</div>
          <div style="font-size:0.82rem;color:#cbd5e1;margin-top:4px;line-height:1.4">${prompt.description || 'A reaction your hero can use right now.'}</div>
          <div style="font-size:0.76rem;color:#c084fc;margin-top:8px;font-weight:700">Reaction charges this round: ${charges}/${maxCharges} • 1 use per round + the reaction's own cooldown</div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:12px">
          <button class="btn" id="btn-reaction-save" style="padding:10px 18px">💾 Save (keep it for later)</button>
          <button class="btn btn-primary" id="btn-reaction-use" style="padding:10px 18px">🟣 Use Reaction</button>
        </div>
      `;
      modal.classList.add('active');
      App.ui.reactionPromptResolve = resolve;
      const finish = (val) => {
        modal.classList.remove('active');
        App.ui.reactionPromptResolve = null;
        resolve(val);
      };
      document.getElementById('btn-reaction-use').addEventListener('click', () => { if (SFX) SFX.playUiClick(); finish(true); }, { once: true });
      document.getElementById('btn-reaction-save').addEventListener('click', () => { if (SFX) SFX.playUiClick(); finish(false); }, { once: true });
    });
  }

  // v3 player-choice prompts (2026-12-05): choice mechanics (Engineer
  // Loadout, Warlord Doctrine, Sparkbearer Polarity, Beastkin
  // Metamorphosis, Forged Overclock, Ghoulkin Feast, Woodfolk Sylvan Swap,
  // Oracle Foreseen Paths) never auto-pick — the engine records a pending
  // choice and the game asks the player with this modal, mirroring the
  // reaction prompt. Resolves to the selected option id.
  function showChoicePrompt(choice) {
    return new Promise(resolve => {
      const modal = document.getElementById('choice-modal');
      const body = document.getElementById('choice-modal-body');
      if (!modal || !body) { resolve(choice.options?.[0]?.id || null); return; }
      const opts = choice.options || [];
      body.innerHTML = `
        <div>
          <h2 style="color:#fbbf24;font-size:1.25rem">✨ ${choice.title || 'Choose!'}</h2>
          <p style="color:var(--text-muted);font-size:0.84rem;margin-top:4px">
            <strong>${choice.unitName || ''}</strong>
          </p>
        </div>
        <div style="background:rgba(15,23,42,0.72);border:1px solid rgba(251,191,36,0.5);border-radius:8px;padding:12px;margin:12px 0">
          <div style="font-size:0.82rem;color:#cbd5e1;line-height:1.4">${choice.description || 'Choose one.'}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${opts.map((o, i) => `
            <button class="btn ${i === 0 ? 'btn-primary' : ''}" data-choice-option="${o.id}" style="padding:10px 14px;text-align:left">
              <strong>${o.name}</strong>${o.description ? `<span style="display:block;font-size:0.78rem;opacity:0.85;font-weight:400;margin-top:2px">${o.description}</span>` : ''}
            </button>`).join('')}
        </div>
      `;
      modal.classList.add('active');
      const finish = (val) => {
        modal.classList.remove('active');
        resolve(val);
      };
      body.querySelectorAll('[data-choice-option]').forEach(btn => {
        btn.addEventListener('click', () => { if (SFX) SFX.playUiClick(); finish(btn.dataset.choiceOption); }, { once: true });
      });
    });
  }

  // Drains the engine's pending-choice queue, one modal at a time, and
  // returns the first animation a resolution produced (a Foreseen reroll
  // finishes the paused attack and returns its anim). Call after every
  // engine interaction that can prompt (arena start, turn start, moves,
  // abilities, enemy steps). A choice that pauses again is drained by the
  // same loop, so chained prompts (e.g. reroll kill -> feast) just work.
  async function drainPendingChoices() {
    const Combat = getEngine();
    const st = App.run?.arenaState;
    if (!st || !Combat.getPendingChoices || !Combat.resolveChoicePrompt) return { anim: null };
    let anim = null;
    let guard = 0;
    while (guard++ < 20) {
      const pending = Combat.getPendingChoices(st);
      if (!pending.length) break;
      const choice = pending[0];
      const selection = await showChoicePrompt(choice);
      const res = Combat.resolveChoicePrompt(st, choice.key, selection);
      if (res && res.anim && !anim) anim = res.anim;
      if (res && res.vfxEvents && res.vfxEvents.length) App.renderer.spawnFloatingEvents(res.vfxEvents);
      refreshCombatUI();
    }
    return { anim };
  }

  // v3 talent-tree panel HTML for one hero (used by the reward modal).
  function renderTreePanelHtml(hero, hIdx) {
    const Combat = getEngine();
    const nodes = Combat.getAvailableTreeNodes ? Combat.getAvailableTreeNodes(App.db, hero) : [];
    const tree = Combat.getTalentTree ? Combat.getTalentTree(App.db, hero) : { branches: [] };
    const points = hero.treePoints || 0;
    return `
      <div style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="color:var(--gold-bright)">${Icons.getClassIcon(hero.classId, 20)} ${hero.name} (Lv ${hero.level})</strong>
          <span style="font-size:0.74rem;color:${points > 0 ? '#4ade80' : '#94a3b8'};font-weight:700">🌳 Tree points: ${points}</span>
        </div>
        <div class="tree-branches">
          ${(tree.branches || []).map(br => `
            <div class="tree-branch">
              <div class="tree-branch-name">${br.name}</div>
              <div style="font-size:0.66rem;color:var(--text-muted);margin-bottom:5px">${br.description || ''}</div>
              ${(br.nodes || []).map(n => {
                const info = nodes.find(x => x.node.id === n.id);
                const status = info?.status || 'locked';
                const picked = App.ui.rewardState?.selectedTreeNodeId?.[hIdx] === n.id;
                return `
                  <button class="tree-node ${status} ${picked ? 'picked' : ''}" ${status !== 'available' ? 'disabled' : ''}
                    data-tree-node="${n.id}" data-hero-idx="${hIdx}"
                    title="${(n.description || '').replace(/"/g, '&quot;')}${info?.reason ? ` — ${info.reason}` : ''}">
                    <span class="tree-node-lvl">Lv ${n.level || 1}</span>
                    <span class="tree-node-name">${status === 'purchased' ? '✅ ' : ''}${n.name}</span>
                    <span class="tree-node-desc">${n.description || ''}</span>
                    ${status === 'locked' ? `<span class="tree-node-lock">${info?.reason || 'Locked'}</span>` : ''}
                  </button>`;
              }).join('')}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // ==================== TOOLTIPS FLUTUANTES ====================
  function showGenericTooltip(title, body, clientX, clientY) {
    const tip = document.getElementById('equip-compare-tooltip');
    tip.innerHTML = `
      <div style="font-weight:800;color:var(--gold-bright);font-size:0.84rem;margin-bottom:4px">${title}</div>
      <div style="font-size:0.76rem;color:#e2e8f0">${body}</div>
    `;
    tip.style.display = 'block';
    positionFloatingTooltip(clientX, clientY);
  }

  function positionFloatingTooltip(clientX, clientY) {
    const tip = document.getElementById('equip-compare-tooltip');
    if (tip.style.display !== 'block') return;
    tip.style.left = '0px';
    tip.style.top = '0px';
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY - rect.height - 10;
    if (left + rect.width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - rect.width - 12);
    if (top < 12) top = clientY + 18;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function hideFloatingTooltip() {
    const tip = document.getElementById('equip-compare-tooltip');
    if (tip) tip.style.display = 'none';
  }

  function showEndOfRunModal(isVictory, newUnlocks) {
    hideFloatingTooltip();
    const modalContent = document.getElementById('reward-modal-body');
    const lvl = App.run.arenaLevel;

    modalContent.innerHTML = `
      <div style="text-align:center;padding:12px 0">
        <h2 style="font-size:1.8rem;color:${isVictory ? 'var(--gold-bright)' : 'var(--crimson)'}">
          ${isVictory ? '👑 SUPREME VICTORY ACROSS ALL 10 ARENAS!' : `💀 Fall in Arena ${lvl}/10`}
        </h2>
        <p style="color:#cbd5e1;margin-top:8px;font-size:0.95rem">
          ${isVictory
            ? 'Your company triumphed in all 10 Tactical Battles of the Ancient Earth and broke the Fallen Star!'
            : 'All companions fell in combat. Your progress remains saved!'}
        </p>
      </div>

      ${newUnlocks.map(u => `<div class="unlock-banner">${u}</div>`).join('')}

      <div style="display:flex;justify-content:center;gap:12px;margin-top:8px">
        <button class="btn" id="btn-end-main-menu">Main Menu</button>
        <button class="btn btn-primary" id="btn-return-party">Back to Party Building</button>
      </div>
    `;
    document.getElementById('reward-modal').classList.add('active');
  }

  // ==================== EVENTOS DOM E TECLADO ====================
  function bindDOMEvents() {
    const btnNormal = document.getElementById('btn-menu-normal');
    if (btnNormal) {
      btnNormal.addEventListener('click', () => {
        if (SFX) SFX.playUiClick();
        selectGameMode('normal');
      });
    }

    const btnArena = document.getElementById('btn-menu-arena');
    if (btnArena) {
      btnArena.addEventListener('click', e => {
        e.preventDefault();
      });
    }

    document.getElementById('btn-menu-quit').addEventListener('click', () => {
      if (SFX) SFX.playUiClick();
      try { window.close(); } catch (_) {}
      showScreen('quit-screen');
    });

    document.getElementById('btn-reopen-menu').addEventListener('click', () => {
      if (SFX) SFX.playUiClick();
      showScreen('main-menu-screen');
    });

    document.getElementById('btn-back-main-menu').addEventListener('click', () => {
      if (SFX) SFX.playUiClick();
      showScreen('main-menu-screen');
    });

    document.body.addEventListener('mouseover', e => {
      const mmoSlot = e.target.closest('[data-mmo-skill]');
      if (mmoSlot) {
        showMmoSkillTooltip(mmoSlot);
        return;
      }
      const tipEl = e.target.closest('[data-tip-title]');
      if (tipEl) {
        showGenericTooltip(tipEl.dataset.tipTitle, tipEl.dataset.tipBody, e.clientX, e.clientY);
      }
    });

    document.body.addEventListener('mousemove', e => {
      if (e.target.closest('[data-mmo-skill]')) return;
      const tipEl = e.target.closest('[data-tip-title]');
      if (tipEl) {
        positionFloatingTooltip(e.clientX, e.clientY);
      } else {
        hideFloatingTooltip();
      }
    });

    document.getElementById('btn-toggle-unit-style-party').addEventListener('click', toggleUnitStyle);
    document.getElementById('btn-toggle-unit-style-arena').addEventListener('click', toggleUnitStyle);
    document.getElementById('btn-toggle-sfx-party').addEventListener('click', toggleSfx);
    document.getElementById('btn-toggle-sfx-arena').addEventListener('click', toggleSfx);
    const musicBtnParty = document.getElementById('btn-toggle-music-party');
    if (musicBtnParty) musicBtnParty.addEventListener('click', toggleMusic);
    const musicBtnArena = document.getElementById('btn-toggle-music-arena');
    if (musicBtnArena) musicBtnArena.addEventListener('click', toggleMusic);
    for (const id of ['vol-music-party', 'vol-music-arena']) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', onMusicVolumeInput);
    }
    for (const id of ['vol-sfx-party', 'vol-sfx-arena']) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', onSfxVolumeInput);
        el.addEventListener('change', onSfxVolumeChange);
      }
    }

    // Attribute point-buy was removed in v2: modifiers are fixed per race + class.

    document.getElementById('party-grid').addEventListener('input', e => {
      const t = e.target;
      const idx = Number(t.dataset.idx);
      if (t.dataset.action === 'hero-name') {
        App.partyDraft[idx].name = t.value || `Hero ${idx + 1}`;
      }
    });

    document.getElementById('party-grid').addEventListener('change', e => {
      const Combat = getEngine();
      const t = e.target;
      const idx = Number(t.dataset.idx);
      const hero = App.partyDraft[idx];
      if (!hero) return;

      // v3 ability-slot swap: the select IS the slot — picking an ability
      // equips it into that exact slot.
      if (t.dataset.action === 'slot-race' || t.dataset.action === 'slot-class') {
        const kind = t.dataset.action === 'slot-race' ? 'race' : 'class';
        if (t.value && Combat.equipAbility) Combat.equipAbility(App.db, hero, t.value, kind, Number(t.dataset.slotIdx));
        renderPartyScreen();
        return;
      }

      if (t.dataset.action === 'hero-lineage' || t.dataset.action === 'bg3-lineage') {
        hero.lineageId = t.value;
        // v3: if the current class belongs to another faction, switch to the
        // first class valid for the new race (a standard class).
        const curCls = App.db.classes.find(c => c.id === hero.classId);
        const newLin = App.db.lineages.find(l => l.id === t.value);
        if (curCls && curCls.factionId && newLin && curCls.factionId !== newLin.factionId) {
          const fallback = getClassesForLineage(t.value)[0];
          if (fallback) {
            hero.classId = fallback.id;
            hero.learnedSkills = Combat.getDefaultLearnedSkills(fallback);
            hero.equipment.weapon = fallback.startingWeapon;
            hero.equipment.offhand = fallback.startingOffhand || null;
            hero.equipment.armor = fallback.startingArmor;
            hero.equipment.artifact = null;
          }
        }
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-lineage') {
        hero.lineageId = t.value;
        GW2Combat.normalizeHeroSkillBar(App.db, hero);
        renderPartyScreen();
      } else if (t.dataset.action === 'hero-class' || t.dataset.action === 'bg3-class') {
        hero.classId = t.value;
        const cls = App.db.classes.find(c => c.id === t.value);
        hero.learnedSkills = Combat.getDefaultLearnedSkills(cls);
        hero.equipment.weapon = cls.startingWeapon;
        hero.equipment.offhand = cls.startingOffhand || null;
        hero.equipment.armor = cls.startingArmor;
        hero.equipment.artifact = null;
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-class') {
        hero.classId = t.value;
        const cls = App.db.classes.find(c => c.id === t.value);
        hero.learnedSkills = Combat.getDefaultLearnedSkills(cls);
        hero.equipment.armor = cls.startingArmor;
        hero.equipment.offhand = null;
        hero.equipment.artifact = null;
        hero.gw2Bar = {};
        GW2Combat.normalizeHeroSkillBar(App.db, hero);
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-weapon') {
        hero.equipment.weapon = t.value;
        hero.equipment.offhand = null;
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-slot-heal') {
        hero.gw2Bar = hero.gw2Bar || {};
        hero.gw2Bar.healId = t.value;
        GW2Combat.normalizeHeroSkillBar(App.db, hero);
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-slot-util1') {
        hero.gw2Bar = hero.gw2Bar || {};
        hero.gw2Bar.util1Id = t.value;
        GW2Combat.normalizeHeroSkillBar(App.db, hero);
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-slot-util2') {
        hero.gw2Bar = hero.gw2Bar || {};
        hero.gw2Bar.util2Id = t.value;
        GW2Combat.normalizeHeroSkillBar(App.db, hero);
        renderPartyScreen();
      } else if (t.dataset.action === 'gw2-slot-elite') {
        hero.gw2Bar = hero.gw2Bar || {};
        hero.gw2Bar.eliteId = t.value;
        GW2Combat.normalizeHeroSkillBar(App.db, hero);
        renderPartyScreen();
      } else if (t.dataset.action === 'hero-weapon') {
        const w = App.db.items.find(i => i.id === t.value);
        hero.equipment.weapon = t.value;
        if (w && (w.hands || 1) === 2) hero.equipment.offhand = null;
        renderPartyScreen();
      } else if (t.dataset.action === 'hero-offhand') {
        hero.equipment.offhand = t.value || null;
        renderPartyScreen();
      }
    });

    document.getElementById('btn-start-run').addEventListener('click', () => {
      if (SFX) SFX.playUiClick();
      startNewRun();
    });

    const factionGrid = document.getElementById('faction-grid');
    if (factionGrid) {
      factionGrid.addEventListener('click', e => {
        const card = e.target.closest('[data-faction-id]');
        if (!card) return;
        if (SFX) SFX.playUiClick();
        chooseFaction(card.dataset.factionId);
      });
    }

    const btnBackToMenu = document.getElementById('btn-back-to-menu');
    if (btnBackToMenu) {
      btnBackToMenu.addEventListener('click', () => {
        if (SFX) SFX.playUiClick();
        showScreen('main-menu-screen');
      });
    }

    const btnBackFaction = document.getElementById('btn-back-to-faction');
    if (btnBackFaction) {
      btnBackFaction.addEventListener('click', () => {
        if (SFX) SFX.playUiClick();
        renderFactionScreen();
        showScreen('faction-screen');
      });
    }

    document.getElementById('btn-toggle-sandbox').addEventListener('click', () => {
      if (SFX) SFX.playUiClick();
      App.meta.unlockAllSandbox = !App.meta.unlockAllSandbox;
      renderPartyScreen();
    });

    document.getElementById('skills-row').addEventListener('click', async e => {
      const Combat = getEngine();
      if (App.ui.animBusy || App.ui.aiBusy) return;
      const btn = e.target.closest('.mmo-skill-slot');
      if (!btn || btn.disabled) return;
      if (SFX) SFX.playUiClick();

      // Click a BG3 Reaction (🟣 ↺): v3 — ARMS it for the next trigger (fires
      // once, then disarms). Reactions never fire automatically; enemy attacks
      // also ask via the Use/Save prompt modal. Click again to disarm.
      if (btn.dataset.reactionId && isBG3() && Combat.armReaction) {
        const active = getActiveUnit();
        if (active) {
          Combat.armReaction(active, btn.dataset.reactionId);
          if (SFX) SFX.playUiClick();
          refreshCombatUI();
          showMmoSkillTooltip(btn);
        }
        return;
      }

      const skillId = btn.dataset.skillId;

      if (skillId === '__move__') {
        App.ui.selectedAbilityId = null;
      } else {
        const active = getActiveUnit();
        const ab = active?.abilities.find(a => a.id === skillId);
        if (ab && ab.targetType === 'self' && (isBG3() || isGW2() || App.ui.selectedAbilityId === skillId)) {
          const res = Combat.executeAbility(App.run.arenaState, active, ab, { q: active.q, r: active.r });
          if (res.ok) {
            App.ui.selectedAbilityId = null;
            let anim = res.anim;
            // v3 choice UI: a paused self ability finishes after the prompt.
            if (!anim || (Combat.getPendingChoices && Combat.getPendingChoices(App.run.arenaState).length)) {
              const settled = await drainPendingChoices();
              if (!anim) anim = settled.anim;
            }
            await playAndSettlePlayerAction(anim);
            return;
          }
        }
        App.ui.selectedAbilityId = App.ui.selectedAbilityId === skillId ? null : skillId;
      }
      refreshCombatUI();
    });

    document.getElementById('btn-end-turn').addEventListener('click', () => {
      const active = getActiveUnit();
      if (active && active.team === 'heroes' && !App.ui.aiBusy && !App.ui.animBusy) {
        if (SFX) SFX.playUiClick();
        advanceTurn();
      }
    });

    document.getElementById('btn-retreat-run').addEventListener('click', () => {
      if (SFX) SFX.playUiClick();
      showScreen('party-screen');
      renderPartyScreen();
    });

    const rewardBody = document.getElementById('reward-modal-body');

    rewardBody.addEventListener('change', e => {
      const Combat = getEngine();
      // v3 issue #11: loadout swaps inside the level-up reward modal — the
      // SAME Combat.equipAbility the party screen uses, applied to the run
      // heroes instead of the party draft. Picking an ability marks it as
      // player-chosen, so unfillUnchosenNewSlots() below will not empty it.
      const slotSel = e.target.closest ? e.target.closest('[data-action="slot-race"], [data-action="slot-class"]') : null;
      if (slotSel && !isGW2()) {
        const kind = slotSel.dataset.action === 'slot-race' ? 'race' : 'class';
        const hIdx = Number(slotSel.dataset.idx);
        const hero = App.run && App.run.heroes ? App.run.heroes[hIdx] : null;
        if (hero && slotSel.value && Combat.equipAbility) {
          const res = Combat.equipAbility(App.db, hero, slotSel.value, kind, Number(slotSel.dataset.slotIdx));
          if (res && res.ok) {
            const rw = App.ui.rewardState;
            const chosen = rw && rw.playerChosenByHero && rw.playerChosenByHero[hIdx];
            if (chosen && !chosen[kind].includes(slotSel.value)) chosen[kind].push(slotSel.value);
            if (SFX) SFX.playUiClick();
          }
        }
        // equipAbility runs ensureHeroAbilitySlots internally, which may
        // have silently refilled an unchosen new slot — undo that again.
        unfillUnchosenNewSlots();
        renderRewardModal();
        return;
      }
      if (!isGW2()) return;
      const sel = e.target.closest('[data-reward-gw2-slot]');
      if (!sel) return;
      const hIdx = Number(sel.dataset.idx);
      const slotField = sel.dataset.rewardGw2Slot;
      const hero = App.run?.heroes?.[hIdx];
      if (!hero) return;
      if (SFX) SFX.playUiClick();
      hero.gw2Bar = hero.gw2Bar || {};
      hero.gw2Bar[slotField] = sel.value;
      GW2Combat.normalizeHeroSkillBar(App.db, hero);
      renderRewardModal();
    });

    rewardBody.addEventListener('click', e => {
      const Combat = getEngine();
      const treeBtn = e.target.closest('[data-tree-node]');
      if (treeBtn && !treeBtn.disabled) {
        if (SFX) SFX.playUiClick();
        const hIdx = Number(treeBtn.dataset.heroIdx);
        App.ui.rewardState.selectedTreeNodeId[hIdx] = treeBtn.dataset.treeNode;
        reapplyDraftSelections();
        renderRewardModal();
        return;
      }

      const statBtn = e.target.closest('[data-reward-stat]');
      if (statBtn && !statBtn.disabled) {
        const idx = Number(statBtn.dataset.idx);
        const sk = statBtn.dataset.rewardStat;
        const hero = App.run.heroes[idx];
        if (hero && hero.freePoints > 0) {
          if (SFX) SFX.playUiClick();
          hero.baseStats[sk] += 1;
          hero.freePoints -= 1;
          renderRewardModal();
        }
        return;
      }

      if (e.target.closest('#btn-next-arena')) {
        if (SFX) SFX.playUiClick();
        hideFloatingTooltip();
        enterArena(App.ui.rewardState.wonArena + 1);
        return;
      }

      if (e.target.closest('#btn-return-party')) {
        if (SFX) SFX.playUiClick();
        showScreen('party-screen');
        renderPartyScreen();
        return;
      }

      if (e.target.closest('#btn-end-main-menu')) {
        if (SFX) SFX.playUiClick();
        showScreen('main-menu-screen');
      }
    });

    window.addEventListener('keydown', e => {
      const Combat = getEngine();
      if (!document.getElementById('arena-screen').classList.contains('active')) return;
      if (document.getElementById('reward-modal').classList.contains('active')) return;
      const active = getActiveUnit();
      if (!active || active.team !== 'heroes' || active.knockedOut || App.ui.aiBusy || App.ui.animBusy) return;

      if (e.key === 'Escape' || e.key.toLowerCase() === 'm') {
        App.ui.selectedAbilityId = null;
        refreshCombatUI();
      } else if (e.code === 'Space') {
        e.preventDefault();
        advanceTurn();
      } else if (isGW2() && (e.key.toLowerCase() === 'f' || (e.key >= '1' && e.key <= '6'))) {
        const hkKey = e.key.toLowerCase();
        const hkBtn = document.querySelector(`#skills-row .mmo-skill-slot[data-hotkey-key="${hkKey}"]`);
        if (hkBtn && !hkBtn.disabled) {
          hkBtn.click();
        }
      } else if (e.key >= '0' && e.key <= '9') {
        if (isBG3()) {
          const hkBtn = document.querySelector(`#skills-row .mmo-skill-slot[data-hotkey-key="${e.key}"]`);
          if (hkBtn && !hkBtn.disabled) {
            const skillId = hkBtn.dataset.skillId;
            App.ui.selectedAbilityId = App.ui.selectedAbilityId === skillId ? null : skillId;
            refreshCombatUI();
          }
        } else if (e.key >= '1' && e.key <= '9') {
          const idx = Number(e.key) - 1;
          const ab = active.abilities[idx];
          if (ab && Combat.canUseAbility(active, ab, App.run.arenaState).ok) {
            App.ui.selectedAbilityId = App.ui.selectedAbilityId === ab.id ? null : ab.id;
            refreshCombatUI();
          }
        }
      }
    });
  }

  async function init() {
    const dbBg3 = await loadSingleDb('./data/bg3', 'TacticsEmbeddedDataBG3');
    App.dbBg3 = dbBg3;

    loadMeta();
    createDefaultPartyDrafts();

    const menuCrest = document.getElementById('menu-crest');
    if (menuCrest) menuCrest.innerHTML = Icons.getClassIcon('warrior', 64);

    const canvas = document.getElementById('board-canvas');
    App.renderer = new BoardRenderer(canvas, {
      getState: () => App.run?.arenaState || null,
      getUIState: () => ({
        reachableMap: App.ui.reachableMap,
        selectedAbility: getSelectedAbility(getActiveUnit()),
        unitStyle: App.meta.unitStyle
      }),
      onHoverHex: h => {
        App.ui.hoverHex = h;
        if (App.run?.arenaState) {
          renderRightInspectorAndLog(App.run.arenaState, getActiveUnit());
        }
      },
      onClickHex: h => onBoardClickHex(h),
      onRightClick: () => {
        if (!App.ui.animBusy) {
          App.ui.selectedAbilityId = null;
          refreshCombatUI();
        }
      }
    });

    bindDOMEvents();
    if (SFX) {
      if (SFX.setMusicVolume) SFX.setMusicVolume(App.meta.musicVolume ?? 1);
      if (SFX.setSfxVolume) SFX.setSfxVolume(App.meta.sfxVolume ?? 1);
      if (SFX.startMenuMusic) SFX.startMenuMusic();
      if (SFX.setMusicEnabled) SFX.setMusicEnabled(App.meta.musicEnabled !== false);
      updateMusicButtons();
    }
    updateVolumeSliders();
    // v3: engine asks the UI for reaction decisions through this handler.
    if (BG3Combat.setReactionPromptHandler) {
      BG3Combat.setReactionPromptHandler((unit, reaction, ctx) => showReactionPrompt({
        unitUid: unit.uid, unitName: unit.name, reactionId: reaction.id,
        reactionName: reaction.name, description: reaction.description || '',
        trigger: reaction.trigger || '', attackerName: ctx?.attacker?.name || ''
      }));
    }
    showScreen('main-menu-screen');
  }

  window.addEventListener('DOMContentLoaded', init);
})(window);
