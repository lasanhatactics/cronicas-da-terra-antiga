// ============================================================================
// src/core/hex.js
// Matemática pura de Grade Hexagonal (Pointy-Top, Coordenadas Axiais q, r)
// Fully decoupled from DOM/Canvas for easy future porting to Godot.
// ============================================================================
(function (global) {
  'use strict';

  const HEX_DIRS = [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 }
  ];

  function hexKey(q, r) {
    return `${q},${r}`;
  }

  function parseHexKey(key) {
    const [q, r] = key.split(',').map(Number);
    return { q, r };
  }

  function hexEquals(a, b) {
    return !!a && !!b && a.q === b.q && a.r === b.r;
  }

  function hexAdd(a, b) {
    return { q: a.q + b.q, r: a.r + b.r };
  }

  function hexSub(a, b) {
    return { q: a.q - b.q, r: a.r - b.r };
  }

  function hexDistance(a, b) {
    const dq = a.q - b.q;
    const dr = a.r - b.r;
    const ds = (-a.q - a.r) - (-b.q - b.r);
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
  }

  function hexNeighbors(h) {
    return HEX_DIRS.map(d => ({ q: h.q + d.q, r: h.r + d.r }));
  }

  function cubeRound(fq, fr, fs) {
    let q = Math.round(fq);
    let r = Math.round(fr);
    let s = Math.round(fs);
    const qDiff = Math.abs(q - fq);
    const rDiff = Math.abs(r - fr);
    const sDiff = Math.abs(s - fs);

    if (qDiff > rDiff && qDiff > sDiff) {
      q = -r - s;
    } else if (rDiff > sDiff) {
      r = -q - s;
    }
    return { q, r };
  }

  function hexLerp(a, b, t) {
    const aq = a.q + 1e-6;
    const ar = a.r + 1e-6;
    const as = -aq - ar;
    const bq = b.q + 1e-6;
    const br = b.r + 1e-6;
    const bs = -bq - br;
    return cubeRound(
      aq + (bq - aq) * t,
      ar + (br - ar) * t,
      as + (bs - as) * t
    );
  }

  function hexLine(a, b) {
    const N = hexDistance(a, b);
    if (N === 0) return [{ q: a.q, r: a.r }];
    const results = [];
    for (let i = 0; i <= N; i++) {
      results.push(hexLerp(a, b, i / N));
    }
    return results;
  }

  // Returns the unit direction if 'b' lies exactly on one of the 6 cardinal lines from 'a'
  function getStraightLineDir(a, b) {
    const dq = b.q - a.q;
    const dr = b.r - a.r;
    const ds = -dq - dr;
    const dist = hexDistance(a, b);
    if (dist === 0) return null;
    if (dq !== 0 && dr !== 0 && ds !== 0) return null;
    return { q: dq / dist, r: dr / dist };
  }

  function getHexBurst(board, center, radius) {
    const out = [];
    for (let dq = -radius; dq <= radius; dq++) {
      const rMin = Math.max(-radius, -dq - radius);
      const rMax = Math.min(radius, -dq + radius);
      for (let dr = rMin; dr <= rMax; dr++) {
        const h = { q: center.q + dq, r: center.r + dr };
        if (board.tiles.has(hexKey(h.q, h.r))) {
          out.push(h);
        }
      }
    }
    return out;
  }

  // Conversão Pointy-Top Axial <-> Pixel
  function axialToPixel(q, r, size) {
    const x = size * Math.sqrt(3) * (q + r / 2);
    const y = size * (3 / 2) * r;
    return { x, y };
  }

  function pixelToAxial(x, y, size) {
    const fq = (Math.sqrt(3) / 3 * x - 1 / 3 * y) / size;
    const fr = ((2 / 3) * y) / size;
    return cubeRound(fq, fr, -fq - fr);
  }

  function hasLineOfSight(board, a, b) {
    const line = hexLine(a, b);
    for (let i = 1; i < line.length - 1; i++) {
      const tile = board.tiles.get(hexKey(line[i].q, line[i].r));
      if (!tile || tile.blocksLos) return false;
    }
    return true;
  }

  function getTileMoveCost(tile) {
    if (!tile || tile.blocked) return Infinity;
    if (tile.terrain === 'rubble' || tile.terrain === 'bush') return 2;
    if (tile.terrain === 'hazard') return 2;
    return 1;
  }

  // Dijkstra for all hexes reachable within movement (speed)
  function getReachableHexes(board, start, maxMove, occupiedMap, movingTeam, ignoreDifficult = false) {
    const startKey = hexKey(start.q, start.r);
    const frontier = [{ q: start.q, r: start.r, cost: 0 }];
    const bestCost = new Map([[startKey, 0]]);
    const cameFrom = new Map();

    while (frontier.length > 0) {
      frontier.sort((x, y) => x.cost - y.cost);
      const current = frontier.shift();
      const curKey = hexKey(current.q, current.r);
      if (current.cost > bestCost.get(curKey)) continue;

      for (const next of hexNeighbors(current)) {
        const nKey = hexKey(next.q, next.r);
        const tile = board.tiles.get(nKey);
        if (!tile || tile.blocked) continue;

        const occ = occupiedMap.get(nKey);
        // Cannot pass through enemies; can pass through allies but not stop on top of them
        if (occ && occ.team !== movingTeam) continue;

        const stepCost = ignoreDifficult ? 1 : getTileMoveCost(tile);
        const newCost = current.cost + stepCost;
        if (newCost <= maxMove && (!bestCost.has(nKey) || newCost < bestCost.get(nKey))) {
          bestCost.set(nKey, newCost);
          cameFrom.set(nKey, curKey);
          frontier.push({ q: next.q, r: next.r, cost: newCost });
        }
      }
    }

    const reachable = new Map();
    for (const [k, cost] of bestCost.entries()) {
      if (k === startKey) continue;
      if (occupiedMap.has(k)) continue; // Cannot end movement on an ally
      const path = [];
      let cur = k;
      while (cur && cur !== startKey) {
        path.unshift(parseHexKey(cur));
        cur = cameFrom.get(cur);
      }
      reachable.set(k, { cost, path });
    }
    return reachable;
  }

  // A* for the AI to find the best route toward a target across the whole map
  function findFullPathToward(board, start, target, occupiedMap, movingTeam) {
    const startKey = hexKey(start.q, start.r);
    const targetKey = hexKey(target.q, target.r);
    const frontier = [{ q: start.q, r: start.r, g: 0, f: hexDistance(start, target) }];
    const bestG = new Map([[startKey, 0]]);
    const cameFrom = new Map();

    while (frontier.length > 0) {
      frontier.sort((a, b) => a.f - b.f);
      const current = frontier.shift();
      const curKey = hexKey(current.q, current.r);
      if (curKey === targetKey) break;

      for (const next of hexNeighbors(current)) {
        const nKey = hexKey(next.q, next.r);
        const tile = board.tiles.get(nKey);
        if (!tile || tile.blocked) continue;

        const occ = occupiedMap.get(nKey);
        if (occ && nKey !== targetKey && occ.team !== movingTeam) continue;

        const extraHazardPenalty = tile.terrain === 'hazard' ? 2 : 0;
        const stepCost = getTileMoveCost(tile) + extraHazardPenalty;
        const g = current.g + stepCost;
        if (!bestG.has(nKey) || g < bestG.get(nKey)) {
          bestG.set(nKey, g);
          cameFrom.set(nKey, curKey);
          frontier.push({ q: next.q, r: next.r, g, f: g + hexDistance(next, target) });
        }
      }
    }

    if (!cameFrom.has(targetKey)) return [];
    const path = [];
    let cur = targetKey;
    while (cur && cur !== startKey) {
      path.unshift(parseHexKey(cur));
      cur = cameFrom.get(cur);
    }
    return path;
  }

  global.TacticsHex = {
    HEX_DIRS,
    hexKey,
    parseHexKey,
    hexEquals,
    hexAdd,
    hexSub,
    hexDistance,
    hexNeighbors,
    hexLine,
    getStraightLineDir,
    getHexBurst,
    axialToPixel,
    pixelToAxial,
    hasLineOfSight,
    getReachableHexes,
    findFullPathToward
  };
})(window);
