// ============================================================================
// src/render/boardRenderer.js
// VFX APPROACH (v3, generic per attack type — no per-ability art needed):
// - Ranged projectile: the arrow/bolt sprite travels attacker hex -> target
//   hex over ~300ms (anim duration 0.6s, impact triggers at p>=0.50) before
//   damage numbers appear; see the 'projectile'/'arcane_bolt'/'spirit_fire'/
//   'arrow_shot' branch of _drawActiveAbilityVFX.
// - Melee slash: quick diagonal slash/cut overlay on the target hex
//   ('slash'/'slash_bleed'), plus hit shake (shakeTime) on the target visual.
// - Magic burst: radial burst ('magic_burst' + aoe_* styles) expanding rings
//   on the target hex.
// - Floating damage numbers + hit shake already existed and are kept
//   (spawnFloatingEvents / shakeTime). SFX timing in sfx.js matches the same
//   ~0.40s impact moment.
// ============================================================================
// src/render/boardRenderer.js
// Renderizador v5:
// - Realistic AI-Generated Combat Map divided into Chamfered Tactical Hexes!
// - Realistic AI-generated Obstacles, Rubble and Craters with transparent cutout!
// - Dual support for 2D Acrylic Miniatures (Standees) and Classic Tokens!
// ============================================================================
(function (global) {
  'use strict';

  const Hex = global.TacticsHex;
  const Combat = global.TacticsBG3Combat || global.TacticsCombat;

  const THEME_GLAZES = {
    'Ancient Forest Trail': 'rgba(16, 185, 129, 0.10)',
    'Howling Wind Hills': 'rgba(217, 119, 6, 0.06)',
    'Deep Limestone Caverns': 'rgba(100, 116, 139, 0.10)',
    'Wildwood Thicket': 'rgba(34, 197, 94, 0.10)',
    'Stony Hills Ford': 'rgba(180, 130, 60, 0.08)',
    'Abandoned Mine Galleries': 'rgba(220, 38, 38, 0.10)',
    'Highland Palisade': 'rgba(217, 119, 6, 0.08)',
    'Fortified Gorge': 'rgba(239, 68, 68, 0.10)',
    'Iron Crown Sanctum': 'rgba(147, 51, 234, 0.12)'
  };

  class BoardRenderer {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.callbacks = callbacks || {};
      this.hexSize = 40;
      this.baseHexSize = 40;
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
      this._dragState = null;
      this.originX = 0;
      this.originY = 0;
      this.hoverHex = null;
      this.imageCache = new Map();
      this.floatingTexts = [];
      this.animTime = 0;

      this.unitVisuals = new Map();
      this.activeAnim = null;

      this._bindEvents();
      this._startLoop();
    }

    _bindEvents() {
      window.addEventListener('resize', () => this.resize());

      this.canvas.addEventListener('wheel', e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        this.zoom = Math.max(0.75, Math.min(2.25, this.zoom * factor));
        this._recalcCameraTransform();
      }, { passive: false });

      this.canvas.addEventListener('mousedown', e => {
        if (e.button === 1 || e.button === 2) {
          this._dragState = {
            startX: e.clientX,
            startY: e.clientY,
            origPanX: this.panX,
            origPanY: this.panY,
            moved: false
          };
        }
      });

      window.addEventListener('mouseup', () => {
        if (this._dragState) {
          setTimeout(() => { this._dragState = null; }, 0);
        }
      });

      this.canvas.addEventListener('mousemove', e => {
        if (this._dragState) {
          const dx = e.clientX - this._dragState.startX;
          const dy = e.clientY - this._dragState.startY;
          if (Math.hypot(dx, dy) > 5) this._dragState.moved = true;
          if (this._dragState.moved) {
            this.panX = Math.max(-840, Math.min(840, this._dragState.origPanX + dx));
            this.panY = Math.max(-520, Math.min(520, this._dragState.origPanY + dy));
            this._recalcCameraTransform();
            return;
          }
        }

        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left - this.originX;
        const py = e.clientY - rect.top - this.originY;
        const h = Hex.pixelToAxial(px, py, this.hexSize);
        const state = this.callbacks.getState ? this.callbacks.getState() : null;
        if (state && state.board.tiles.has(Hex.hexKey(h.q, h.r))) {
          if (!Hex.hexEquals(this.hoverHex, h)) {
            this.hoverHex = h;
            if (this.callbacks.onHoverHex) this.callbacks.onHoverHex(h);
          }
        } else if (this.hoverHex !== null) {
          this.hoverHex = null;
          if (this.callbacks.onHoverHex) this.callbacks.onHoverHex(null);
        }
      });

      this.canvas.addEventListener('mouseleave', () => {
        this.hoverHex = null;
        if (this.callbacks.onHoverHex) this.callbacks.onHoverHex(null);
      });

      this.canvas.addEventListener('click', e => {
        if (this._dragState?.moved) return;
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left - this.originX;
        const py = e.clientY - rect.top - this.originY;
        const h = Hex.pixelToAxial(px, py, this.hexSize);
        const state = this.callbacks.getState ? this.callbacks.getState() : null;
        if (state && state.board.tiles.has(Hex.hexKey(h.q, h.r))) {
          if (this.callbacks.onClickHex) this.callbacks.onClickHex(h);
        }
      });

      this.canvas.addEventListener('contextmenu', e => {
        e.preventDefault();
        if (!this._dragState?.moved && this.callbacks.onRightClick) {
          this.callbacks.onRightClick();
        }
      });
    }

    resetVisualsForArena(state) {
      this.unitVisuals.clear();
      this.floatingTexts = [];
      this.activeAnim = null;
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
      if (!state) return;
      for (const u of state.units) {
        this.unitVisuals.set(u.uid, {
          displayHp: u.hp,
          trailHp: u.hp,
          overridePx: null,
          shakeTime: 0,
          flashColor: null,
          keepVisibleDuringDeath: false
        });
      }
      this.resize();
    }

    _ensureUnitVisual(unit) {
      if (!this.unitVisuals.has(unit.uid)) {
        this.unitVisuals.set(unit.uid, {
          displayHp: unit.hp,
          trailHp: unit.hp,
          overridePx: null,
          shakeTime: 0,
          flashColor: null,
          keepVisibleDuringDeath: false
        });
      }
      return this.unitVisuals.get(unit.uid);
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth || 800;
      const h = parent.clientHeight || 600;
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const state = this.callbacks.getState ? this.callbacks.getState() : null;
      if (state && state.board.isRect) {
        const colsSpan = (state.board.cols + 0.85) * Math.sqrt(3);
        const rowsSpan = (state.board.rows - 1) * 1.5 + 2.45;
        this.baseHexSize = Math.max(14, Math.min((w - 20) / colsSpan, (h - 32) / rowsSpan));
      } else {
        const radius = state ? state.board.radius : 4;
        const colsSpan = (radius * 2 + 1.5) * Math.sqrt(3);
        const rowsSpan = (radius * 2 + 1) * 1.5 + 1.6;
        const minHex = radius >= 6 ? 19 : 26;
        this.baseHexSize = Math.max(minHex, Math.min((w - 28) / colsSpan, (h - 44) / rowsSpan));
      }
      this._recalcCameraTransform();
    }

    _recalcCameraTransform() {
      const parent = this.canvas.parentElement;
      const w = parent?.clientWidth || this.canvas.clientWidth || 800;
      const h = parent?.clientHeight || this.canvas.clientHeight || 600;
      const state = this.callbacks.getState ? this.callbacks.getState() : null;
      this.hexSize = Math.max(13, Math.round(this.baseHexSize * this.zoom));
      const rectShiftX = state?.board?.isRect ? -this.hexSize * 0.22 * Math.sqrt(3) : 0;
      this.originX = Math.floor(w / 2 + rectShiftX + this.panX);
      this.originY = Math.floor(h / 2 + 10 + this.panY);
    }

    _getImage(src) {
      if (!src) return null;
      if (this.imageCache.has(src)) return this.imageCache.get(src);
      const img = new Image();
      // v3 issue #13: remember broken sources so draw sites can fall back.
      img.onerror = () => { (this._brokenImages = this._brokenImages || new Set()).add(src); };
      img.src = src;
      this.imageCache.set(src, img);
      return img;
    }

    // v3 issue #13: primary image if it loaded (or is still loading),
    // otherwise the unit's fallback image (same race as Warrior).
    _getUnitImage(unit, kind) {
      const primary = kind === 'standee' ? unit.standee : unit.portrait;
      const fallback = kind === 'standee' ? unit.standeeFallback : unit.portraitFallback;
      const broken = this._brokenImages && this._brokenImages.has(primary);
      const img = this._getImage(primary);
      if (broken && fallback) return this._getImage(fallback);
      if (img && img.complete && img.naturalWidth === 0 && fallback) return this._getImage(fallback);
      return img;
    }

    spawnFloatingEvents(events) {
      if (!events || events.length === 0) return;
      events.forEach((ev, idx) => {
        const pos = Hex.axialToPixel(ev.q, ev.r, this.hexSize);
        this.floatingTexts.push({
          x: pos.x,
          y: pos.y - this.hexSize * 0.9 - idx * 17,
          text: ev.text,
          color: ev.color || '#ffffff',
          age: 0,
          duration: 1.55
        });
      });
    }

    playActionSequence(anim) {
      if (!anim) return Promise.resolve();
      const state = this.callbacks.getState ? this.callbacks.getState() : null;
      if (!state) return Promise.resolve();

      if (anim.impacts) {
        for (const imp of anim.impacts) {
          const u = state.units.find(x => x.uid === imp.uid);
          if (u) {
            const vis = this._ensureUnitVisual(u);
            vis.keepVisibleDuringDeath = true;
          }
        }
      }

      if (anim.hiddenInFog) {
        return Promise.resolve();
      }

      // v3: ranged projectiles resolve faster — 0.6s total, impact at p>=0.50
      // (~300ms) is when the arrow/bolt visibly reaches the target hex.
      const isProjectileAnim = ['projectile', 'arcane_bolt', 'spirit_fire', 'arrow_shot'].includes(anim.vfxStyle);
      const duration = anim.kind === 'move'
        ? Math.max(0.32, Math.min(0.75, (anim.path?.length || 1) * 0.16))
        : isProjectileAnim ? 0.6 : 0.88;

      return new Promise(resolve => {
        this.activeAnim = {
          ...anim,
          elapsed: 0,
          duration,
          impactTriggered: false,
          resolve
        };
      });
    }

    // v3: standalone ranged projectile — an arrow/bolt sprite that visibly
    // travels from the attacker hex to the target hex over ~300ms. Thin
    // wrapper over playActionSequence so it shares the same timing/shake/
    // floating-number pipeline. Returns a Promise that resolves on impact.
    playProjectile(fromHex, toHex, style = 'projectile') {
      return this.playActionSequence({
        kind: 'ability',
        vfxStyle: style,
        fromHex: { q: fromHex.q, r: fromHex.r },
        targetHex: { q: toHex.q, r: toHex.r },
        aoeHexes: [{ q: toHex.q, r: toHex.r }],
        impacts: [],
        vfxEvents: []
      });
    }

    _startLoop() {
      let last = performance.now();
      const tick = now => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        this.animTime += dt;
        this._updateAnimations(dt);
        this.render();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    _updateAnimations(dt) {
      const state = this.callbacks.getState ? this.callbacks.getState() : null;

      if (this.activeAnim && state) {
        const a = this.activeAnim;
        a.elapsed += dt;
        const p = Math.min(1, a.elapsed / a.duration);
        const caster = state.units.find(u => u.uid === a.casterUid);
        const casterVis = caster ? this._ensureUnitVisual(caster) : null;

        if (a.kind === 'move' && casterVis && a.path && a.path.length > 0) {
          const waypoints = [a.fromHex, ...a.path];
          const segFloat = p * (waypoints.length - 1);
          const segIdx = Math.min(waypoints.length - 2, Math.floor(segFloat));
          const segT = segFloat - segIdx;
          const p0 = Hex.axialToPixel(waypoints[segIdx].q, waypoints[segIdx].r, this.hexSize);
          const p1 = Hex.axialToPixel(waypoints[segIdx + 1].q, waypoints[segIdx + 1].r, this.hexSize);
          casterVis.overridePx = {
            x: p0.x + (p1.x - p0.x) * segT,
            y: p0.y + (p1.y - p0.y) * segT
          };
        } else if (a.kind === 'ability' && casterVis) {
          const fromPx = Hex.axialToPixel(a.fromHex.q, a.fromHex.r, this.hexSize);
          const targPx = Hex.axialToPixel(a.targetHex.q, a.targetHex.r, this.hexSize);

          if (a.vfxStyle === 'slash' || a.vfxStyle === 'slash_bleed' || a.vfxStyle === 'smash') {
            if (caster && (caster.q !== a.fromHex.q || caster.r !== a.fromHex.r)) {
              const endPx = Hex.axialToPixel(caster.q, caster.r, this.hexSize);
              const slideT = Math.min(1, p / 0.5);
              casterVis.overridePx = {
                x: fromPx.x + (endPx.x - fromPx.x) * slideT,
                y: fromPx.y + (endPx.y - fromPx.y) * slideT
              };
            } else {
              const lunge = p < 0.45 ? (p / 0.45) : Math.max(0, 1 - (p - 0.45) / 0.55);
              casterVis.overridePx = {
                x: fromPx.x + (targPx.x - fromPx.x) * 0.38 * lunge,
                y: fromPx.y + (targPx.y - fromPx.y) * 0.38 * lunge
              };
            }
          }

          if (!a.impactTriggered && p >= 0.50) {
            a.impactTriggered = true;
            if (a.impacts) {
              for (const imp of a.impacts) {
                const u = state.units.find(x => x.uid === imp.uid);
                if (u) {
                  const vis = this._ensureUnitVisual(u);
                  if (imp.isHit) {
                    vis.shakeTime = 0.35;
                    vis.flashColor = imp.isCrit ? '#fde047' : '#ef4444';
                  }
                }
              }
            }
            this.spawnFloatingEvents(a.vfxEvents);
          }
        }

        if (p >= 1) {
          if (casterVis) casterVis.overridePx = null;
          if (a.kind === 'move') {
            this.spawnFloatingEvents(a.vfxEvents);
          }
          if (a.impacts && state) {
            for (const imp of a.impacts) {
              const u = state.units.find(x => x.uid === imp.uid);
              if (u) this._ensureUnitVisual(u).keepVisibleDuringDeath = false;
            }
          }
          const doneCb = a.resolve;
          this.activeAnim = null;
          doneCb();
        }
      }

      if (state) {
        const freezeHpDrain = this.activeAnim && this.activeAnim.kind === 'ability' && !this.activeAnim.impactTriggered;
        for (const u of state.units) {
          const vis = this._ensureUnitVisual(u);
          if (vis.shakeTime > 0) {
            vis.shakeTime = Math.max(0, vis.shakeTime - dt);
            if (vis.shakeTime <= 0) vis.flashColor = null;
          }
          if (!freezeHpDrain) {
            const diff = u.hp - vis.displayHp;
            if (Math.abs(diff) > 0.1) {
              vis.displayHp += diff * Math.min(1, dt * 10);
            } else {
              vis.displayHp = u.hp;
            }
            if (vis.trailHp > vis.displayHp) {
              vis.trailHp = Math.max(vis.displayHp, vis.trailHp - u.maxHp * 0.65 * dt);
            } else {
              vis.trailHp = vis.displayHp;
            }
          }
        }
      }

      for (const ft of this.floatingTexts) {
        ft.age += dt;
        ft.y -= 22 * dt;
      }
      this.floatingTexts = this.floatingTexts.filter(ft => ft.age < ft.duration);
    }

    _traceHex(ctx, cx, cy, r) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 180) * (60 * i - 30);
        const vx = cx + r * Math.cos(angle);
        const vy = cy + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
    }

    render() {
      const ctx = this.ctx;
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      if (!w || !h) return;

      const state = this.callbacks.getState ? this.callbacks.getState() : null;
      const uiState = this.callbacks.getUIState ? this.callbacks.getUIState() : null;
      if (!state) {
        ctx.fillStyle = '#09080f';
        ctx.fillRect(0, 0, w, h);
        return;
      }

      const theme = state.board.theme;
      const unitStyle = uiState?.unitStyle || 'standee';
      const mapSrc = state.board.isRect
        ? (state.board.mapBg || 'assets/maps/map_wilderness.jpg')
        : 'assets/maps/arena_battlemap.jpg';
      const battlemapImg = this._getImage(mapSrc);
      const mapReady = !!(battlemapImg && battlemapImg.complete && battlemapImg.naturalWidth > 0);

      // Dark abyssal background around the hexagonal arena
      const grad = ctx.createRadialGradient(
        this.originX,
        this.originY,
        40,
        this.originX,
        this.originY,
        Math.max(w, h) * 0.72
      );
      grad.addColorStop(0, '#1c1726');
      grad.addColorStop(0.6, '#0c0a12');
      grad.addColorStop(1, '#050408');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(this.originX, this.originY);

      const reachableMap = !this.activeAnim ? (uiState?.reachableMap || null) : null;
      const selectedAbility = !this.activeAnim ? (uiState?.selectedAbility || null) : null;
      const activeUnit = state.turnOrder[state.turnIndex];
      const engine = state.isGW2 && global.TacticsGW2Combat
        ? global.TacticsGW2Combat
        : state.isBG3 && global.TacticsBG3Combat
        ? global.TacticsBG3Combat
        : Combat;
      const aoeSet = new Set();
      let aoeValid = false;
      let areaOddsList = [];

      if (!this.activeAnim && activeUnit && activeUnit.team === 'heroes' && this.hoverHex) {
        let abilityForOdds = selectedAbility;
        if (!abilityForOdds) {
          const hoveredUnit = engine.getUnitAt(state, this.hoverHex.q, this.hoverHex.r);
          if (hoveredUnit && hoveredUnit.team === 'enemies') {
            abilityForOdds = activeUnit.abilities.find(ab => ab.isBasicAttack);
          }
        }
        if (abilityForOdds) {
          const prev = engine.getAbilityAreaPreview(state, activeUnit, abilityForOdds, this.hoverHex);
          aoeValid = prev.valid;
          if (prev.valid) {
            for (const ah of prev.hexes) {
              aoeSet.add(Hex.hexKey(ah.q, ah.r));
            }
            areaOddsList = engine.getAreaHitOdds(state, activeUnit, abilityForOdds, this.hoverHex);
          }
        }
      }

      // 1. 3D Shadow of the Stone Board over the Abyss
      for (const tile of state.board.tiles.values()) {
        const { x, y } = Hex.axialToPixel(tile.q, tile.r, this.hexSize);
        this._traceHex(ctx, x, y + 8, this.hexSize + 1);
        ctx.fillStyle = '#030206';
        ctx.fill();
      }

      // Total size in pixels of the continuous realistic map (Rectangular Widescreen in BG3 mode or Hexagonal in Dark Fantasy!)
      let mapDrawX, mapDrawY, mapDrawW, mapDrawH;
      if (state.board.isRect) {
        const rectLeft = -(state.board.halfCols + 0.65) * this.hexSize * Math.sqrt(3);
        const rectRight = (state.board.halfCols + 1.15) * this.hexSize * Math.sqrt(3);
        const rectTop = -(state.board.halfRows * 1.5 + 1.15) * this.hexSize;
        const rectBottom = (state.board.halfRows * 1.5 + 1.15) * this.hexSize;
        mapDrawX = rectLeft;
        mapDrawY = rectTop;
        mapDrawW = rectRight - rectLeft;
        mapDrawH = rectBottom - rectTop;
      } else {
        const mapWorldHalf = (state.board.radius + 1.15) * this.hexSize * Math.sqrt(3);
        mapDrawX = -mapWorldHalf;
        mapDrawY = -mapWorldHalf;
        mapDrawW = mapWorldHalf * 2;
        mapDrawH = mapWorldHalf * 2;
      }
      const themeGlaze = THEME_GLAZES[theme.name] || theme.tint || 'rgba(0,0,0,0)';

      const tallPropsAndUnits = [];

      // 2. Renders EACH Hex (with Fog of War and Concentration Zone support in BG3 mode!)
      for (const [key, tile] of state.board.tiles.entries()) {
        const { x, y } = Hex.axialToPixel(tile.q, tile.r, this.hexSize);
        const hexR = this.hexSize - 1.1;
        const isVisible = !state.isBG3 || !engine.isHexVisible || engine.isHexVisible(state, tile.q, tile.r);
        const isExplored = !state.isBG3 || !engine.isHexExplored || engine.isHexExplored(state, tile.q, tile.r);

        const isCaptureHex = !!(state.objective?.type === 'capture' && state.objective.hexKeys?.has(key));
        const isCaptureCenter = !!(isCaptureHex && state.objective.centerHex && tile.q === state.objective.centerHex.q && tile.r === state.objective.centerHex.r);

        if (!isExplored) {
          // DENSE UNEXPLORED FOG (Total Fog of War — but shows a golden signal if it is a Capture Point!)
          this._traceHex(ctx, x, y, hexR);
          ctx.fillStyle = isCaptureHex ? 'rgba(234, 179, 8, 0.12)' : '#07060d';
          ctx.fill();
          ctx.lineWidth = isCaptureHex ? 1.9 : 1.1;
          ctx.strokeStyle = isCaptureHex ? 'rgba(250, 204, 21, 0.65)' : 'rgba(148, 163, 184, 0.11)';
          ctx.stroke();

          if (isCaptureCenter) {
            ctx.save();
            ctx.font = `bold ${Math.max(11, Math.round(this.hexSize * 0.42))}px system-ui`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🚩', x, y);
            ctx.restore();
          }

          if (!selectedAbility && reachableMap && reachableMap.has(key)) {
            this._traceHex(ctx, x, y, this.hexSize - 2.5);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          if (this.hoverHex && tile.q === this.hoverHex.q && tile.r === this.hoverHex.r) {
            this._traceHex(ctx, x, y, this.hexSize - 2);
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          continue;
        }

        ctx.save();
        this._traceHex(ctx, x, y, hexR);
        ctx.clip();

        if (tile.terrain === 'water') {
          this._drawWaterHexTile(ctx, x, y, hexR, tile);
        } else {
          if (mapReady) {
            ctx.drawImage(
              battlemapImg,
              0,
              0,
              battlemapImg.naturalWidth,
              battlemapImg.naturalHeight,
              mapDrawX,
              mapDrawY,
              mapDrawW,
              mapDrawH
            );
          } else {
            ctx.fillStyle = theme.floor;
            ctx.fillRect(x - hexR, y - hexR, hexR * 2, hexR * 2);
          }

          ctx.fillStyle = themeGlaze;
          ctx.fillRect(x - hexR, y - hexR, hexR * 2, hexR * 2);

          const bevelGrad = ctx.createLinearGradient(x - hexR, y - hexR, x + hexR, y + hexR);
          bevelGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
          bevelGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
          bevelGrad.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
          ctx.fillStyle = bevelGrad;
          ctx.fillRect(x - hexR, y - hexR, hexR * 2, hexR * 2);

          if (tile.terrain === 'rubble') {
            this._drawRealisticGroundProp(ctx, 'assets/maps/prop_rubble.png', x, y, hexR * 1.65, 0.92);
          } else if (tile.terrain === 'bush') {
            const bushSrc = tile.propVariant === 1 ? 'assets/maps/prop_bramble.png' : 'assets/maps/prop_bush.png';
            this._drawRealisticGroundProp(ctx, bushSrc, x, y, hexR * 1.78, 0.96);
          }
        }

        // Memory Penumbra (Explored but out of current Sight!)
        if (!isVisible) {
          ctx.fillStyle = 'rgba(6, 6, 15, 0.64)';
          ctx.fillRect(x - hexR, y - hexR, hexR * 2, hexR * 2);
        }

        ctx.restore();

        // Strategic Point Zone (Capture Objective 🚩!)
        if (isCaptureHex) {
          const cPulse = 0.20 + 0.10 * Math.sin(this.animTime * 3.8 + tile.q + tile.r);
          this._traceHex(ctx, x, y, hexR - 1.5);
          ctx.fillStyle = `rgba(250, 204, 21, ${cPulse})`;
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          if (isCaptureCenter) {
            ctx.save();
            ctx.font = `800 ${Math.max(10, Math.round(this.hexSize * 0.34))}px system-ui`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(0,0,0,0.9)';
            ctx.lineWidth = 3;
            const capTxt = `🚩 ${state.objective.progress}/${state.objective.targetProgress}`;
            ctx.strokeText(capTxt, x, y + hexR * 0.46);
            ctx.fillStyle = '#fef08a';
            ctx.fillText(capTxt, x, y + hexR * 0.46);
            ctx.restore();
          }
        }

        // Elemental Surfaces and Persistent Concentration Zones (only if Visible!)
        if (isVisible) {
          if (tile.surface === 'fire') {
            const fPulse = 0.28 + 0.12 * Math.sin(this.animTime * 6 + tile.q * 2 + tile.r);
            this._traceHex(ctx, x, y, hexR - 1.5);
            ctx.fillStyle = `rgba(249, 115, 22, ${fPulse})`;
            ctx.fill();
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.9)';
            ctx.lineWidth = 1.8;
            ctx.stroke();

            ctx.save();
            ctx.font = `${Math.max(10, Math.round(this.hexSize * 0.36))}px system-ui`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.globalAlpha = 0.78;
            ctx.fillText('🔥', x, y + hexR * 0.42);
            ctx.restore();
          } else if (tile.surface === 'ice') {
            this._traceHex(ctx, x, y, hexR - 1.5);
            ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.save();
            ctx.font = `${Math.max(10, Math.round(this.hexSize * 0.36))}px system-ui`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.globalAlpha = 0.78;
            ctx.fillText('❄️', x, y + hexR * 0.42);
            ctx.restore();
          }

          if (state.concentrationZones?.length) {
            for (const z of state.concentrationZones) {
              if (!z.hexKeys.has(key)) continue;
              const zm = engine.ZONE_META?.[z.type] || { color: 'rgba(168,85,247,0.35)', stroke: '#c084fc', icon: '✨' };
              const zPulse = 0.82 + 0.18 * Math.sin(this.animTime * 4.5 + tile.q + tile.r);
              this._traceHex(ctx, x, y, hexR - 2);
              ctx.fillStyle = zm.color;
              ctx.fill();
              ctx.strokeStyle = zm.stroke;
              ctx.lineWidth = 1.8 * zPulse;
              ctx.stroke();

              ctx.save();
              ctx.font = `${Math.max(11, Math.round(this.hexSize * 0.42))}px system-ui`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.globalAlpha = 0.78;
              ctx.fillText(zm.icon, x, y);
              ctx.restore();
            }
          }
        }

        // Sulco entalhado dividindo os hexágonos
        this._traceHex(ctx, x, y, hexR);
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(8, 7, 12, 0.78)';
        ctx.stroke();

        this._traceHex(ctx, x, y, hexR - 1.2);
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = isVisible ? 'rgba(255, 238, 190, 0.11)' : 'rgba(148, 163, 184, 0.05)';
        ctx.stroke();

        if (tile.terrain === 'pillar') {
          tallPropsAndUnits.push({ kind: 'pillar', sortY: y, x, y, tile, dimmed: !isVisible });
        } else if (tile.terrain === 'wall') {
          tallPropsAndUnits.push({ kind: 'wall', sortY: y - 1, x, y, tile, dimmed: !isVisible });
        } else if (tile.terrain === 'tree') {
          tallPropsAndUnits.push({ kind: 'tree', sortY: y + 1, x, y, tile, dimmed: !isVisible });
        }

        // Tactical Overlays (Movement, Range, AoE Area and Cursor)
        if (!selectedAbility && reachableMap && reachableMap.has(key)) {
          this._traceHex(ctx, x, y, this.hexSize - 2.5);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.82)';
          ctx.lineWidth = 1.9;
          ctx.stroke();
        }

        if (isVisible && selectedAbility && activeUnit && activeUnit.team === 'heroes' && !tile.blocked) {
          const dist = Hex.hexDistance(activeUnit, tile);
          const maxR = engine.getAbilityRange(activeUnit, selectedAbility);
          const minR = selectedAbility.minRange || 0;
          if (dist <= maxR && dist >= minR && Hex.hasLineOfSight(state.board, activeUnit, tile)) {
            this._traceHex(ctx, x, y, this.hexSize - 2.5);
            ctx.fillStyle = 'rgba(250, 204, 21, 0.10)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        }

        if (aoeValid && aoeSet.has(key)) {
          const isPositive =
            selectedAbility?.targetType === 'ally_or_self' ||
            selectedAbility?.targetType === 'downed_ally' ||
            selectedAbility?.effect?.type === 'teleport' ||
            selectedAbility?.effect?.type === 'teleport_recover_arrow' ||
            selectedAbility?.effect?.type === 'summon';
          this._traceHex(ctx, x, y, this.hexSize - 2);
          ctx.fillStyle = isPositive ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.38)';
          ctx.fill();
          ctx.strokeStyle = isPositive ? '#4ade80' : '#f87171';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }

        if (this.hoverHex && tile.q === this.hoverHex.q && tile.r === this.hoverHex.r) {
          this._traceHex(ctx, x, y, this.hexSize - 2);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
      }

      // 3. Dotted Movement Route
      if (!selectedAbility && reachableMap && this.hoverHex && activeUnit) {
        const hKey = Hex.hexKey(this.hoverHex.q, this.hoverHex.r);
        if (reachableMap.has(hKey)) {
          const path = reachableMap.get(hKey).path;
          ctx.save();
          ctx.beginPath();
          const startPx = Hex.axialToPixel(activeUnit.q, activeUnit.r, this.hexSize);
          ctx.moveTo(startPx.x, startPx.y);
          for (const step of path) {
            const sp = Hex.axialToPixel(step.q, step.r, this.hexSize);
            ctx.lineTo(sp.x, sp.y);
          }
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3.2;
          ctx.setLineDash([6, 5]);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 4. Realistic Units and Obstacles sorted by Y depth (Hiding Enemies in the Fog!)
      for (const unit of state.units) {
        const vis = this._ensureUnitVisual(unit);
        const hideUnit = state.isGW2
          ? (unit.dead || (unit.team === 'enemies' && unit.knockedOut))
          : state.isBG3
          ? (unit.dead || (unit.team === 'enemies' && (unit.knockedOut || (engine.isUnitVisibleToHeroes && !engine.isUnitVisibleToHeroes(state, unit)))))
          : unit.knockedOut;
        if (hideUnit && !vis.keepVisibleDuringDeath) continue;
        const basePx = vis.overridePx || Hex.axialToPixel(unit.q, unit.r, this.hexSize);
        tallPropsAndUnits.push({
          kind: 'unit',
          sortY: basePx.y + 2,
          unit,
          vis,
          isActive: !!(activeUnit && unit.uid === activeUnit.uid)
        });
      }

      tallPropsAndUnits.sort((a, b) => a.sortY - b.sortY);

      for (const item of tallPropsAndUnits) {
        if (item.kind === 'pillar') {
          ctx.save();
          if (item.dimmed) ctx.globalAlpha = 0.45;
          this._drawRealisticObstacle(ctx, item.x, item.y, this.hexSize, item.tile);
          ctx.restore();
        } else if (item.kind === 'wall') {
          ctx.save();
          if (item.dimmed) ctx.globalAlpha = 0.45;
          this._drawWallObstacle(ctx, item.x, item.y, this.hexSize, item.tile);
          ctx.restore();
        } else if (item.kind === 'tree') {
          ctx.save();
          if (item.dimmed) ctx.globalAlpha = 0.48;
          this._drawTreeObstacle(ctx, item.x, item.y, this.hexSize, item.tile);
          ctx.restore();
        } else {
          const isDownedBG3 = !!((state.isBG3 || state.isGW2) && item.unit.knockedOut && !item.unit.dead);
          const hasSpiritGuardians = item.unit.conditions?.some(c => c.id === 'spirit_guardians');
          ctx.save();
          if (isDownedBG3) ctx.globalAlpha = 0.55;
          if (hasSpiritGuardians) {
            const auraPx = item.vis.overridePx || Hex.axialToPixel(item.unit.q, item.unit.r, this.hexSize);
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(auraPx.x, auraPx.y + 4, this.hexSize * 1.95, this.hexSize * 1.25, 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + 0.25 * Math.sin(this.animTime * 4)})`;
            ctx.lineWidth = 3;
            ctx.setLineDash([8, 6]);
            ctx.stroke();
            ctx.restore();
          }
          if (unitStyle === 'standee') {
            this._drawUnitAcrylicStandee(ctx, item.unit, item.vis, item.isActive);
          } else {
            this._drawUnitToken(ctx, item.unit, item.vis, item.isActive);
          }
          ctx.restore();
        }
      }

      // 5. Combat Visual Effects
      if (this.activeAnim && this.activeAnim.kind === 'ability') {
        this._drawActiveAbilityVFX(ctx, this.activeAnim);
      }

      // 6. Hit % plates
      if (areaOddsList.length > 0) {
        for (const odds of areaOddsList) {
          this._drawHitChanceBadge(ctx, odds, unitStyle);
        }
      }

      // 7. Textos Flutuantes
      for (const ft of this.floatingTexts) {
        const alpha = Math.max(0, 1 - ft.age / ft.duration);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '800 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();

      if (this.activeAnim && this.activeAnim.bannerText) {
        this._drawActionBanner(ctx, w, this.activeAnim.bannerText);
      }
    }

    _drawWaterHexTile(ctx, x, y, hexR, tile) {
      const wGrad = ctx.createRadialGradient(x, y - hexR * 0.2, hexR * 0.1, x, y, hexR * 1.05);
      wGrad.addColorStop(0, '#123e52');
      wGrad.addColorStop(0.65, '#0b2836');
      wGrad.addColorStop(1, '#05131c');
      ctx.fillStyle = wGrad;
      ctx.fillRect(x - hexR, y - hexR, hexR * 2, hexR * 2);

      // Ondulações sutis da correnteza
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.24)';
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        const wy = y + i * (hexR * 0.34);
        const shift = Math.sin(this.animTime * 2.4 + tile.q * 1.3 + tile.r * 0.8 + i) * (hexR * 0.16);
        ctx.beginPath();
        ctx.moveTo(x - hexR * 0.45 + shift, wy);
        ctx.quadraticCurveTo(x + shift, wy - 3, x + hexR * 0.45 + shift, wy);
        ctx.stroke();
      }

      // Borda rochosa submersa
      this._traceHex(ctx, x, y, hexR - 1);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(2, 8, 14, 0.72)';
      ctx.stroke();
    }

    _drawRealisticGroundProp(ctx, src, x, y, size, alpha = 1) {
      const img = this._getImage(src);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
        ctx.restore();
      }
    }

    _drawWallObstacle(ctx, x, y, s) {
      const img = this._getImage('assets/maps/prop_wall.png');
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      ctx.beginPath();
      ctx.ellipse(x, y + s * 0.16, s * 0.68, s * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      if (img && img.complete && img.naturalWidth > 0) {
        const drawSz = s * 1.72;
        ctx.drawImage(img, x - drawSz / 2, y - drawSz * 0.58, drawSz, drawSz);
      } else {
        ctx.fillStyle = '#475569';
        ctx.fillRect(x - s * 0.5, y - s * 0.25, s, s * 0.42);
      }
      ctx.restore();
    }

    _drawTreeObstacle(ctx, x, y, s, tile) {
      const src = tile.propVariant % 2 === 1 ? 'assets/maps/prop_tree_2.png' : 'assets/maps/prop_tree_1.png';
      const img = this._getImage(src);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.64)';
      ctx.beginPath();
      ctx.ellipse(x, y + s * 0.16, s * 0.68, s * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      if (img && img.complete && img.naturalWidth > 0) {
        const sway = Math.sin(this.animTime * 1.6 + tile.q * 1.7 + tile.r) * 0.9;
        const drawSz = s * 2.08;
        ctx.drawImage(img, x - drawSz / 2 + sway, y - drawSz * 0.72, drawSz, drawSz);
      } else {
        ctx.beginPath();
        ctx.arc(x, y - s * 0.3, s * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = '#14532d';
        ctx.fill();
      }
      ctx.restore();
    }

    _drawRealisticObstacle(ctx, x, y, s, tile) {
      const src = tile.subBiome === 'cave'
        ? 'assets/maps/prop_stalagmite.png'
        : tile.subBiome === 'hills'
        ? 'assets/maps/prop_boulder.png'
        : (tile.propVariant === 1 ? 'assets/maps/prop_pillar_2.png' : 'assets/maps/prop_pillar_1.png');
      const img = this._getImage(src);

      ctx.save();
      // Realistic shadow projected onto the hex floor
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.beginPath();
      ctx.ellipse(x, y + s * 0.14, s * 0.64, s * 0.40, 0, 0, Math.PI * 2);
      ctx.fill();

      if (img && img.complete && img.naturalWidth > 0) {
        const drawSz = tile.subBiome === 'cave' ? s * 1.82 : tile.subBiome === 'hills' ? s * 1.78 : s * 1.68;
        const yOff = tile.subBiome === 'cave' ? 0.64 : 0.58;
        ctx.drawImage(img, x - drawSz / 2, y - drawSz * yOff, drawSz, drawSz);
      } else {
        this._traceHex(ctx, x, y - 4, s * 0.62);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
      }
      ctx.restore();
    }

    // ==================== MODE 1: 2D ACRYLIC MINIATURE ON BASE ====================
    _drawUnitAcrylicStandee(ctx, unit, vis, isActive) {
      const basePx = vis.overridePx || Hex.axialToPixel(unit.q, unit.r, this.hexSize);
      const shakeX = vis.shakeTime > 0 ? Math.sin(this.animTime * 55) * 5 : 0;
      const shakeY = vis.shakeTime > 0 ? Math.cos(this.animTime * 48) * 3 : 0;
      const x = basePx.x + shakeX;
      const y = basePx.y + shakeY + this.hexSize * 0.18;

      const scale = unit.isBoss ? 1.24 : unit.isMiniBoss || unit.isElite ? 1.12 : 1.0;
      const discRx = this.hexSize * 0.56 * scale;
      const discRy = this.hexSize * 0.27 * scale;
      const discHeight = 6;

      if (isActive) {
        const pulse = 1 + Math.sin(this.animTime * 5) * 0.08;
        ctx.beginPath();
        ctx.ellipse(x, y + 2, discRx * 1.22 * pulse, discRy * 1.28 * pulse, 0, 0, Math.PI * 2);
        ctx.strokeStyle = unit.team === 'heroes' ? '#fde047' : '#fb7185';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.ellipse(x, y + discHeight + 3, discRx * 1.08, discRy * 1.05, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fill();

      const rimColor = unit.isSummon
        ? '#4ade80'
        : unit.team === 'heroes'
        ? '#38bdf8'
        : unit.isBoss
        ? '#facc15'
        : unit.isElite
        ? '#fb7185'
        : '#ef4444';

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(x, y + discHeight, discRx, discRy, 0, 0, Math.PI);
      ctx.lineTo(x - discRx, y);
      ctx.ellipse(x, y, discRx, discRy, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      const topGrad = ctx.createRadialGradient(x, y - 3, 2, x, y, discRx);
      topGrad.addColorStop(0, '#334155');
      topGrad.addColorStop(1, '#111827');
      ctx.fillStyle = topGrad;
      ctx.beginPath();
      ctx.ellipse(x, y, discRx, discRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x - discRx * 0.55, y);
      ctx.lineTo(x + discRx * 0.55, y);
      ctx.stroke();

      const standeeImg = this._getUnitImage(unit, 'standee');
      const figW = this.hexSize * 1.68 * scale;
      const figH = this.hexSize * 1.78 * scale;
      const sway = Math.sin(this.animTime * 2.4 + unit.q) * 1.2;
      const figX = x - figW / 2 + sway * 0.4;
      const figY = y - figH + 5;

      if (standeeImg && standeeImg.complete && standeeImg.naturalWidth > 0) {
        ctx.save();
        const faceLeft = unit.faceLeft !== undefined ? unit.faceLeft : unit.team === 'enemies';
        if (faceLeft) {
          ctx.translate(x * 2, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(standeeImg, figX, figY, figW, figH);

        if (vis.flashColor) {
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = vis.flashColor;
          ctx.beginPath();
          ctx.arc(x, figY + figH * 0.55, figW * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (unit.isElite) {
        ctx.save();
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = unit.isBoss ? '#facc15' : '#fb7185';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        const crown = unit.isBoss ? '👑 BOSS' : unit.isMiniBoss ? '💀 CAMPEÃO' : '★ ELITE';
        ctx.strokeText(crown, x, figY - 2);
        ctx.fillText(crown, x, figY - 2);
        ctx.restore();
      }

      this._drawUnitBarsAndConditions(ctx, unit, vis, x, y + discHeight + 2, figY + 18, discRx);
    }

    // ==================== MODO 2: TOKENS CIRCULARES ====================
    _drawUnitToken(ctx, unit, vis, isActive) {
      const basePx = vis.overridePx || Hex.axialToPixel(unit.q, unit.r, this.hexSize);
      const shakeX = vis.shakeTime > 0 ? Math.sin(this.animTime * 55) * 5 : 0;
      const shakeY = vis.shakeTime > 0 ? Math.cos(this.animTime * 48) * 3 : 0;
      const x = basePx.x + shakeX;
      const y = basePx.y + shakeY;

      const tokenRadius = this.hexSize * (unit.isBoss ? 0.76 : unit.isMiniBoss || unit.isElite ? 0.70 : 0.64);

      if (isActive) {
        const pulseR = tokenRadius + 5 + Math.sin(this.animTime * 5) * 2.5;
        ctx.beginPath();
        ctx.arc(x, y, pulseR, 0, Math.PI * 2);
        ctx.strokeStyle = unit.team === 'heroes' ? '#facc15' : '#fb7185';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(x, y + 4, tokenRadius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, tokenRadius, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - tokenRadius, y - tokenRadius, tokenRadius * 2, tokenRadius * 2);

      const img = this._getUnitImage(unit, 'portrait');
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, x - tokenRadius, y - tokenRadius, tokenRadius * 2, tokenRadius * 2);
      }

      if (vis.flashColor) {
        ctx.fillStyle = vis.flashColor;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x - tokenRadius, y - tokenRadius, tokenRadius * 2, tokenRadius * 2);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(x, y, tokenRadius, 0, Math.PI * 2);
      ctx.lineWidth = unit.isElite ? 3.5 : 2.8;
      ctx.strokeStyle = unit.team === 'heroes' ? '#38bdf8' : (unit.isBoss ? '#facc15' : unit.isElite ? '#fb7185' : '#ef4444');
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, tokenRadius - 3, 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = unit.ringColor || unit.color;
      ctx.stroke();

      if (unit.isElite) {
        ctx.save();
        ctx.font = 'bold 11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = unit.isBoss ? '#facc15' : '#fb7185';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 3;
        const crown = unit.isBoss ? '👑 BOSS' : unit.isMiniBoss ? '💀 CAMPEÃO' : '★ ELITE';
        ctx.strokeText(crown, x, y - tokenRadius - 7);
        ctx.fillText(crown, x, y - tokenRadius - 7);
        ctx.restore();
      }

      this._drawUnitBarsAndConditions(ctx, unit, vis, x, y + tokenRadius - 2, y - tokenRadius + 8, tokenRadius);
    }

    _drawUnitBarsAndConditions(ctx, unit, vis, x, barY, condStartY, sideOffset) {
      const barW = this.hexSize * 1.24;
      const barH = 6.5;
      const barX = x - barW / 2;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

      const trailRatio = Math.max(0, Math.min(1, vis.trailHp / unit.maxHp));
      ctx.fillStyle = '#facc15';
      ctx.fillRect(barX, barY, barW * trailRatio, barH);

      const hpRatio = Math.max(0, Math.min(1, vis.displayHp / unit.maxHp));
      ctx.fillStyle = unit.team === 'heroes' ? '#22c55e' : '#ef4444';
      ctx.fillRect(barX, barY, barW * hpRatio, barH);

      if (unit.shield > 0) {
        const shRatio = Math.min(1, unit.shield / unit.maxHp);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(barX, barY - 3, barW * shRatio, 2.5);
      }

      if (unit.maxBreakbar > 0) {
        const bbRatio = Math.max(0, Math.min(1, (unit.breakbar || 0) / unit.maxBreakbar));
        ctx.fillStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.fillRect(barX - 1, barY + barH + 1, barW + 2, 4.5);
        ctx.fillStyle = bbRatio > 0 ? '#2dd4bf' : '#64748b';
        ctx.fillRect(barX, barY + barH + 1.5, barW * bbRatio, 3.5);
      }

      if (unit.conditions.length > 0) {
        const condDict = unit.isGW2 && global.TacticsGW2Combat
          ? global.TacticsGW2Combat.CONDITION_META
          : unit.isBG3 && global.TacticsBG3Combat
          ? global.TacticsBG3Combat.CONDITION_META
          : Combat.CONDITION_META;
        unit.conditions.slice(0, 3).forEach((cond, idx) => {
          const meta = condDict[cond.id];
          if (!meta) return;
          const cx = x + sideOffset;
          const cy = condStartY + idx * 14;
          ctx.beginPath();
          ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
          ctx.fill();
          ctx.font = '10px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(meta.icon, cx, cy);
        });
      }
    }

    _drawHitChanceBadge(ctx, odds, unitStyle) {
      const { x, y } = Hex.axialToPixel(odds.unit.q, odds.unit.r, this.hexSize);
      const badgeY = unitStyle === 'standee' ? y - this.hexSize * 1.48 : y - this.hexSize * 0.92;
      const textMain = `🎯 ${odds.hitChance}%`;
      const textSub = odds.critChance > 0 ? `Crit ${odds.critChance}% • ${odds.formula}` : odds.formula;

      ctx.save();
      ctx.font = 'bold 12px system-ui';
      const w1 = ctx.measureText(textMain).width;
      ctx.font = '600 10px system-ui';
      const w2 = ctx.measureText(textSub).width;
      const boxW = Math.max(w1, w2) + 16;
      const boxH = 32;
      const bx = x - boxW / 2;
      const by = badgeY - boxH / 2;

      ctx.fillStyle = 'rgba(11, 10, 18, 0.95)';
      ctx.strokeStyle = odds.hitChance >= 70 ? '#4ade80' : odds.hitChance >= 45 ? '#facc15' : '#f87171';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '800 12px system-ui';
      ctx.fillStyle = odds.hitChance >= 70 ? '#4ade80' : odds.hitChance >= 45 ? '#fde047' : '#fca5a5';
      ctx.fillText(textMain, x, by + 13);

      ctx.font = '600 10px system-ui';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(textSub, x, by + 26);
      ctx.restore();
    }

    _drawActiveAbilityVFX(ctx, anim) {
      const p = Math.min(1, anim.elapsed / anim.duration);
      const fromPx = Hex.axialToPixel(anim.fromHex.q, anim.fromHex.r, this.hexSize);
      const targPx = Hex.axialToPixel(anim.targetHex.q, anim.targetHex.r, this.hexSize);
      const style = anim.vfxStyle;

      ctx.save();

      if (style === 'slash' || style === 'slash_bleed') {
        if (p >= 0.28 && p <= 0.85) {
          const sp = (p - 0.28) / 0.57;
          const color = style === 'slash_bleed' ? '#ef4444' : '#fde047';
          const r = this.hexSize * 0.68;

          for (let i = -1; i <= 1; i++) {
            const offset = i * 9;
            ctx.beginPath();
            const sx = targPx.x - r + offset * 0.5;
            const sy = targPx.y - r + offset - 10;
            const ex = sx + r * 2 * Math.min(1, sp * 1.5);
            const ey = sy + r * 2 * Math.min(1, sp * 1.5);
            ctx.moveTo(sx, sy);
            ctx.quadraticCurveTo(targPx.x + offset, targPx.y - 18, ex, ey);
            ctx.strokeStyle = color;
            ctx.lineWidth = i === 0 ? 4.5 : 2.8;
            ctx.globalAlpha = Math.max(0, 1 - Math.max(0, sp - 0.5) * 2);
            ctx.stroke();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        }
      } else if (style === 'smash') {
        if (p >= 0.38) {
          const sp = (p - 0.38) / 0.62;
          for (const h of anim.aoeHexes) {
            const hp = Hex.axialToPixel(h.q, h.r, this.hexSize);
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, this.hexSize * (0.25 + sp * 0.95), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 146, 60, ${1 - sp})`;
            ctx.lineWidth = 5 * (1 - sp * 0.6);
            ctx.stroke();
          }
        }
      } else if (style === 'magic_burst') {
        // v3: radial magic burst on the target hex — expanding rings + core flash.
        const ep = p;
        for (let ring = 0; ring < 3; ring++) {
          const rp = Math.max(0, Math.min(1, (ep - ring * 0.12) / 0.6));
          if (rp <= 0) continue;
          ctx.beginPath();
          ctx.arc(targPx.x, targPx.y - 12, this.hexSize * (0.15 + rp * 0.85), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(168, 85, 247, ${1 - rp})`;
          ctx.lineWidth = 4 * (1 - rp * 0.5);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(targPx.x, targPx.y - 12, this.hexSize * (0.55 - ep * 0.25), 0, Math.PI * 2);
        ctx.fillStyle = '#e9d5ff';
        ctx.globalAlpha = Math.max(0, 1 - ep);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (style === 'projectile' || style === 'arcane_bolt' || style === 'spirit_fire' || style === 'arrow_shot') {
        const colors = { projectile: '#fde047', arcane_bolt: '#a855f7', spirit_fire: '#10b981', arrow_shot: '#fde047' };
        const col = colors[style] || '#fde047';
        if (p < 0.52) {
          const fp = p / 0.52;
          const cx = fromPx.x + (targPx.x - fromPx.x) * fp;
          const cy = (fromPx.y - 14) + ((targPx.y - 14) - (fromPx.y - 14)) * fp;
          const tailFp = Math.max(0, fp - 0.22);
          const tx = fromPx.x + (targPx.x - fromPx.x) * tailFp;
          const ty = (fromPx.y - 14) + ((targPx.y - 14) - (fromPx.y - 14)) * tailFp;

          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(cx, cy);
          ctx.strokeStyle = col;
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cx, cy, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        } else {
          const ep = (p - 0.52) / 0.48;
          ctx.beginPath();
          ctx.arc(targPx.x, targPx.y - 12, this.hexSize * (0.2 + ep * 0.75), 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.globalAlpha = (1 - ep) * 0.55;
          ctx.fill();
        }
      } else if (style === 'arcane_beam') {
        const lastHex = anim.aoeHexes[anim.aoeHexes.length - 1] || anim.targetHex;
        const endPx = Hex.axialToPixel(lastHex.q, lastHex.r, this.hexSize);
        const alpha = p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7;

        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.moveTo(fromPx.x, fromPx.y - 12);
        ctx.lineTo(endPx.x, endPx.y - 12);
        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 16;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 5;
        ctx.stroke();
      } else if (style === 'aoe_fire' || style === 'aoe_roots' || style === 'aoe_void' || style === 'aoe_steel') {
        const palette = {
          aoe_fire: { ring: '#f97316', core: '#fde047' },
          aoe_roots: { ring: '#10b981', core: '#86efac' },
          aoe_void: { ring: '#9333ea', core: '#e879f9' },
          aoe_steel: { ring: '#ef4444', core: '#f8fafc' }
        }[style];

        for (const h of anim.aoeHexes) {
          const hp = Hex.axialToPixel(h.q, h.r, this.hexSize);
          if (p < 0.45) {
            const cp = p / 0.45;
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, this.hexSize * 0.75 * cp, 0, Math.PI * 2);
            ctx.strokeStyle = palette.ring;
            ctx.lineWidth = 2.5;
            ctx.stroke();
          } else {
            const ep = (p - 0.45) / 0.55;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - ep);
            this._traceHex(ctx, hp.x, hp.y, this.hexSize * (0.55 + ep * 0.4));
            ctx.fillStyle = palette.ring;
            ctx.fill();

            ctx.beginPath();
            ctx.arc(hp.x, hp.y - ep * 22, this.hexSize * 0.42 * (1 - ep * 0.5), 0, Math.PI * 2);
            ctx.fillStyle = palette.core;
            ctx.fill();
            ctx.restore();
          }
        }
      } else {
        const col = style === 'blood_pact' ? '#fb7185' : style === 'buff_gold' ? '#fde047' : '#4ade80';
        const alpha = 1 - p;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(targPx.x, targPx.y - 10, this.hexSize * (0.35 + p * 0.65), 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawActionBanner(ctx, canvasWidth, text) {
      ctx.save();
      ctx.font = 'bold 14px system-ui';
      const tw = ctx.measureText(text).width;
      const bw = tw + 34;
      const bh = 34;
      const bx = (canvasWidth - bw) / 2;
      const by = 46;

      ctx.fillStyle = 'rgba(15, 12, 26, 0.94)';
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvasWidth / 2, by + bh / 2);
      ctx.restore();
    }
  }

  global.TacticsBoardRenderer = BoardRenderer;
})(window);
