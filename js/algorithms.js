/**
 * EduVerse — Experiment 7: Virtual Memory & Page Replacement
 * Deterministic Algorithm Engine (FIFO, LRU, Optimal, Second Chance, Clock)
 * Zero DOM dependencies — produces complete step-by-step traces for animation,
 * comparison charts, Belady's anomaly sweeps, and Second Chance vs Clock sync.
 */
(function (global) {
  'use strict';

  const ALGORITHMS = [
    { id: 'fifo', name: 'FIFO', fullName: 'First In First Out (FIFO)', usesRefBit: false },
    { id: 'lru', name: 'LRU', fullName: 'Least Recently Used (LRU)', usesRefBit: false },
    { id: 'optimal', name: 'Optimal', fullName: 'Optimal (Belady MIN)', usesRefBit: false },
    { id: 'secondChance', name: 'Second Chance', fullName: 'Second Chance (Queue)', usesRefBit: true },
    { id: 'clock', name: 'Clock', fullName: 'Clock (Circular Second Chance)', usesRefBit: true }
  ];

  const PRESETS = {
    basic: {
      id: 'basic',
      label: 'Basic Page Replacement',
      algo: 'fifo',
      frames: 3,
      refs: '7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2',
      note: 'Classic 13-reference sequence ideal for observing cold fills, hits, and replacements.'
    },
    fifo: {
      id: 'fifo',
      label: 'FIFO Standard Example',
      algo: 'fifo',
      frames: 3,
      refs: '7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1',
      note: '20-reference Silberschatz textbook trace (FIFO yields 15 faults with 3 frames).'
    },
    lru: {
      id: 'lru',
      label: 'LRU Locality Example',
      algo: 'lru',
      frames: 4,
      refs: '7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1',
      note: 'Demonstrates recency updates on hits and LRU victim selection with 4 frames (8 faults).'
    },
    optimal: {
      id: 'optimal',
      label: 'Optimal Benchmark Example',
      algo: 'optimal',
      frames: 3,
      refs: '7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1',
      note: 'Lookahead benchmark achieving minimum possible faults (9 faults with 3 frames).'
    },
    secondChance: {
      id: 'secondChance',
      label: 'Second Chance Example',
      algo: 'secondChance',
      frames: 3,
      refs: '2, 3, 2, 1, 5, 2, 4, 5, 3, 2, 5, 2',
      note: 'Highlights R=1 second-chance promotions (R: 1 → 0) before victim eviction.'
    },
    clock: {
      id: 'clock',
      label: 'Clock Circular Example',
      algo: 'clock',
      frames: 3,
      refs: '2, 3, 2, 1, 5, 2, 4, 5, 3, 2, 5, 2',
      note: 'Same trace rendered on a circular frame ring with animated clock hand sweeps.'
    },
    belady: {
      id: 'belady',
      label: "Belady's Anomaly Example",
      algo: 'fifo',
      frames: 4,
      refs: '1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5',
      note: 'Famous anomaly string: FIFO gives 9 faults with 3 frames, but 10 faults with 4 frames!'
    },
    custom: {
      id: 'custom',
      label: 'Custom Reference String',
      algo: 'lru',
      frames: 3,
      refs: '4, 2, 0, 1, 2, 6, 1, 4, 0, 1, 0, 2, 3, 5, 7',
      note: 'Edit any comma or space separated integers (0–99) and choose 2–8 frames.'
    }
  };

  function parseReferenceString(raw) {
    if (typeof raw !== 'string' || !raw.trim()) {
      return { valid: false, refs: [], error: 'Please enter at least one page reference integer.' };
    }
    const tokens = raw
      .trim()
      .split(/[\s,;]+/)
      .filter(Boolean);

    if (tokens.length === 0) {
      return { valid: false, refs: [], error: 'Reference string cannot be empty.' };
    }
    if (tokens.length > 60) {
      return { valid: false, refs: [], error: 'Please keep reference string length at most 60 references for smooth step-by-step visualization.' };
    }

    const refs = [];
    for (let i = 0; i < tokens.length; i++) {
      if (!/^\d+$/.test(tokens[i])) {
        return {
          valid: false,
          refs: [],
          error: `Invalid token "${tokens[i]}" at position ${i + 1}. Use non-negative integers (e.g., 7, 0, 1, 2).`
        };
      }
      const val = parseInt(tokens[i], 10);
      if (val < 0 || val > 999) {
        return { valid: false, refs: [], error: `Page number "${val}" must be between 0 and 999.` };
      }
      refs.push(val);
    }
    return { valid: true, refs, error: null };
  }

  function generateRandomRefs(length = 14, maxPage = 6) {
    const len = Math.max(6, Math.min(30, Number(length) || 14));
    const maxP = Math.max(3, Math.min(12, Number(maxPage) || 6));
    const out = [];
    for (let i = 0; i < len; i++) {
      // Slight locality bias so hits naturally occur alongside faults
      if (i > 1 && Math.random() < 0.25) {
        out.push(out[Math.max(0, i - 1 - Math.floor(Math.random() * 2))]);
      } else {
        out.push(Math.floor(Math.random() * (maxP + 1)));
      }
    }
    return out;
  }

  function cloneArray(arr) {
    return arr.slice();
  }

  function buildFinalMetrics(steps, frameCount) {
    const total = steps.length;
    const last = total > 0 ? steps[total - 1] : null;
    const hits = last ? last.hitsSoFar : 0;
    const faults = last ? last.faultsSoFar : 0;
    const replacements = last ? last.replacementsSoFar : 0;
    const finalFrames = last ? last.framesAfter.slice() : Array(frameCount).fill(null);
    const occupied = finalFrames.filter(v => v !== null).length;
    const hitRatio = total > 0 ? hits / total : 0;
    const faultRatio = total > 0 ? faults / total : 0;
    return {
      totalReferences: total,
      frameCount,
      hits,
      faults,
      replacements,
      coldFills: faults - replacements,
      hitRatio,
      faultRatio,
      hitPercentage: hitRatio * 100,
      faultPercentage: faultRatio * 100,
      finalFrames,
      occupiedFrames: occupied,
      occupancyPercentage: frameCount > 0 ? (occupied / frameCount) * 100 : 0
    };
  }

  function runFIFO(refs, frameCount) {
    const frames = Array(frameCount).fill(null);
    const arrivalStep = Array(frameCount).fill(null);
    const queue = []; // stores frame indices in FIFO arrival order
    const steps = [];
    let hits = 0;
    let faults = 0;
    let replacements = 0;

    for (let i = 0; i < refs.length; i++) {
      const page = refs[i];
      const framesBefore = cloneArray(frames);
      const queueBefore = queue.map(fi => ({ frameIndex: fi, page: framesBefore[fi] }));
      const hitIdx = frames.indexOf(page);

      let isHit = false;
      let isReplacement = false;
      let victim = null;
      let victimFrame = null;
      let loadedIntoFrame = null;
      let explanation = '';

      if (hitIdx !== -1) {
        isHit = true;
        hits++;
        loadedIntoFrame = hitIdx;
        explanation = `Page ${page} is already loaded in Frame ${hitIdx + 1}. FIFO does not change arrival order on a hit.`;
      } else {
        faults++;
        const emptyIdx = frames.indexOf(null);
        if (emptyIdx !== -1) {
          frames[emptyIdx] = page;
          arrivalStep[emptyIdx] = i + 1;
          queue.push(emptyIdx);
          loadedIntoFrame = emptyIdx;
          explanation = `Page ${page} is not in memory (Page Fault). Free Frame ${emptyIdx + 1} is available, so Page ${page} is loaded without eviction.`;
        } else {
          isReplacement = true;
          replacements++;
          victimFrame = queue.shift();
          victim = frames[victimFrame];
          frames[victimFrame] = page;
          arrivalStep[victimFrame] = i + 1;
          queue.push(victimFrame);
          loadedIntoFrame = victimFrame;
          explanation = `Page ${page} is not in memory and all ${frameCount} frames are full. Under FIFO, Page ${victim} (Frame ${victimFrame + 1}) entered earliest, so it is evicted and replaced by Page ${page}.`;
        }
      }

      const framesAfter = cloneArray(frames);
      const queueAfter = queue.map(fi => ({ frameIndex: fi, page: framesAfter[fi] }));
      const nextVictimFrame = queue.length === frameCount ? queue[0] : null;

      steps.push({
        stepIndex: i,
        stepNumber: i + 1,
        page,
        framesBefore,
        framesAfter,
        isHit,
        isFault: !isHit,
        isReplacement,
        loadedIntoFrame,
        victim,
        victimFrame,
        fifoQueueBefore: queueBefore,
        fifoQueueAfter: queueAfter,
        nextCandidateFrame: nextVictimFrame,
        arrivalStep: cloneArray(arrivalStep),
        hitsSoFar: hits,
        faultsSoFar: faults,
        replacementsSoFar: replacements,
        explanation
      });
    }

    return { algorithm: 'fifo', steps, metrics: buildFinalMetrics(steps, frameCount) };
  }

  function runLRU(refs, frameCount) {
    const frames = Array(frameCount).fill(null);
    const arrivalStep = Array(frameCount).fill(null);
    const lastUsed = Array(frameCount).fill(null);
    const steps = [];
    let hits = 0;
    let faults = 0;
    let replacements = 0;

    const getRecencyRank = (frArr, luArr) => {
      const occupied = [];
      for (let f = 0; f < frArr.length; f++) {
        if (frArr[f] !== null) {
          occupied.push({ frameIndex: f, page: frArr[f], lastUsed: luArr[f] });
        }
      }
      occupied.sort((a, b) => b.lastUsed - a.lastUsed); // MRU -> LRU
      return occupied;
    };

    for (let i = 0; i < refs.length; i++) {
      const page = refs[i];
      const framesBefore = cloneArray(frames);
      const lastUsedBefore = cloneArray(lastUsed);
      const rankBefore = getRecencyRank(framesBefore, lastUsedBefore);
      const hitIdx = frames.indexOf(page);

      let isHit = false;
      let isReplacement = false;
      let victim = null;
      let victimFrame = null;
      let loadedIntoFrame = null;
      let explanation = '';

      if (hitIdx !== -1) {
        isHit = true;
        hits++;
        lastUsed[hitIdx] = i + 1;
        loadedIntoFrame = hitIdx;
        explanation = `Page ${page} hit in Frame ${hitIdx + 1}. Its last-used timestamp updates to Step ${i + 1}, moving it to the Most Recently Used (MRU) position.`;
      } else {
        faults++;
        const emptyIdx = frames.indexOf(null);
        if (emptyIdx !== -1) {
          frames[emptyIdx] = page;
          arrivalStep[emptyIdx] = i + 1;
          lastUsed[emptyIdx] = i + 1;
          loadedIntoFrame = emptyIdx;
          explanation = `Page ${page} missed and is loaded into free Frame ${emptyIdx + 1} with last-used timestamp Step ${i + 1}.`;
        } else {
          isReplacement = true;
          replacements++;
          let lruFrame = 0;
          for (let f = 1; f < frameCount; f++) {
            if (lastUsed[f] < lastUsed[lruFrame]) {
              lruFrame = f;
            }
          }
          victimFrame = lruFrame;
          victim = frames[lruFrame];
          const oldTs = lastUsed[lruFrame];
          frames[lruFrame] = page;
          arrivalStep[lruFrame] = i + 1;
          lastUsed[lruFrame] = i + 1;
          loadedIntoFrame = lruFrame;
          explanation = `Page ${page} missed with all frames occupied. Comparing last-used timestamps, Page ${victim} (Frame ${lruFrame + 1}, last used at Step ${oldTs}) is the Least Recently Used and is replaced by Page ${page}.`;
        }
      }

      const framesAfter = cloneArray(frames);
      const lastUsedAfter = cloneArray(lastUsed);
      const rankAfter = getRecencyRank(framesAfter, lastUsedAfter);
      const nextVictimFrame = rankAfter.length === frameCount ? rankAfter[rankAfter.length - 1].frameIndex : null;

      steps.push({
        stepIndex: i,
        stepNumber: i + 1,
        page,
        framesBefore,
        framesAfter,
        isHit,
        isFault: !isHit,
        isReplacement,
        loadedIntoFrame,
        victim,
        victimFrame,
        lastUsedBefore,
        lastUsedAfter,
        lruRankBefore: rankBefore,
        lruRankAfter: rankAfter,
        nextCandidateFrame: nextVictimFrame,
        arrivalStep: cloneArray(arrivalStep),
        hitsSoFar: hits,
        faultsSoFar: faults,
        replacementsSoFar: replacements,
        explanation
      });
    }

    return { algorithm: 'lru', steps, metrics: buildFinalMetrics(steps, frameCount) };
  }

  function runOptimal(refs, frameCount) {
    const frames = Array(frameCount).fill(null);
    const arrivalStep = Array(frameCount).fill(null);
    const steps = [];
    let hits = 0;
    let faults = 0;
    let replacements = 0;

    const computeNextUses = (frArr, fromIdx) => {
      return frArr.map((p, fi) => {
        if (p === null) return { frameIndex: fi, page: null, nextIndex: null, distance: null };
        let found = null;
        for (let k = fromIdx; k < refs.length; k++) {
          if (refs[k] === p) {
            found = k;
            break;
          }
        }
        return {
          frameIndex: fi,
          page: p,
          nextIndex: found,
          distance: found === null ? Infinity : (found - fromIdx + 1)
        };
      });
    };

    for (let i = 0; i < refs.length; i++) {
      const page = refs[i];
      const framesBefore = cloneArray(frames);
      const futureScanBefore = computeNextUses(framesBefore, i + 1);
      const hitIdx = frames.indexOf(page);

      let isHit = false;
      let isReplacement = false;
      let victim = null;
      let victimFrame = null;
      let loadedIntoFrame = null;
      let explanation = '';

      if (hitIdx !== -1) {
        isHit = true;
        hits++;
        loadedIntoFrame = hitIdx;
        explanation = `Page ${page} is already in Frame ${hitIdx + 1} (Page Hit). No future scan replacement needed.`;
      } else {
        faults++;
        const emptyIdx = frames.indexOf(null);
        if (emptyIdx !== -1) {
          frames[emptyIdx] = page;
          arrivalStep[emptyIdx] = i + 1;
          loadedIntoFrame = emptyIdx;
          explanation = `Page ${page} is absent from memory (Page Fault). Loaded into free Frame ${emptyIdx + 1}.`;
        } else {
          isReplacement = true;
          replacements++;
          let tieInfCount = 0;
          for (let f = 0; f < frameCount; f++) {
            if (futureScanBefore[f].nextIndex === null) tieInfCount++;
          }
          let bestFrame = 0;
          let maxNext = -1;
          for (let f = 0; f < frameCount; f++) {
            const nxt = futureScanBefore[f].nextIndex;
            if (nxt === null) {
              bestFrame = f;
              maxNext = Infinity;
              break;
            }
            if (nxt > maxNext) {
              maxNext = nxt;
              bestFrame = f;
            }
          }
          victimFrame = bestFrame;
          victim = frames[bestFrame];
          frames[bestFrame] = page;
          arrivalStep[bestFrame] = i + 1;
          loadedIntoFrame = bestFrame;
          const reason = maxNext === Infinity
            ? (tieInfCount > 1
              ? `is never referenced again (selected among ${tieInfCount} unused pages by lowest frame index)`
              : `is never referenced again in the remaining string`)
            : `has the farthest next use at Step ${maxNext + 1} (${maxNext - i} steps ahead)`;
          explanation = `Page ${page} missed with full frames. Scanning future references, Page ${victim} (Frame ${bestFrame + 1}) ${reason}, so it is chosen as the Optimal victim.`;
        }
      }

      const framesAfter = cloneArray(frames);
      const futureScanAfter = computeNextUses(framesAfter, i + 1);
      let nextCandidateFrame = null;
      if (framesAfter.indexOf(null) === -1) {
        let bestF = 0;
        let maxN = -1;
        for (let f = 0; f < frameCount; f++) {
          const nxt = futureScanAfter[f].nextIndex;
          if (nxt === null) { bestF = f; break; }
          if (nxt > maxN) { maxN = nxt; bestF = f; }
        }
        nextCandidateFrame = bestF;
      }

      steps.push({
        stepIndex: i,
        stepNumber: i + 1,
        page,
        framesBefore,
        framesAfter,
        isHit,
        isFault: !isHit,
        isReplacement,
        loadedIntoFrame,
        victim,
        victimFrame,
        futureScanBefore,
        futureScanAfter,
        nextCandidateFrame,
        arrivalStep: cloneArray(arrivalStep),
        hitsSoFar: hits,
        faultsSoFar: faults,
        replacementsSoFar: replacements,
        explanation
      });
    }

    return { algorithm: 'optimal', steps, metrics: buildFinalMetrics(steps, frameCount) };
  }

  /**
   * Shared circular-pointer Second Chance / Clock core.
   * Because Second Chance (dequeue head with R=1 -> set R=0 -> re-enqueue at tail)
   * and Clock (inspect frame at hand -> if R=1 set R=0 and advance hand clockwise)
   * traverse the exact same cyclic candidate order, both return identical hits, faults,
   * victims, and reference-bit transitions while tracking both queue view and circular hand view!
   */
  function runSecondChanceOrClock(refs, frameCount, mode) {
    const frames = Array(frameCount).fill(null);
    const refBits = Array(frameCount).fill(0);
    const arrivalStep = Array(frameCount).fill(null);
    const queue = []; // frame indices in cyclic FIFO order (front = clock hand position)
    let hand = 0;
    let handMoves = 0; // cumulative clockwise advances for smooth forward rotation
    const steps = [];
    let hits = 0;
    let faults = 0;
    let replacements = 0;

    for (let i = 0; i < refs.length; i++) {
      const page = refs[i];
      const framesBefore = cloneArray(frames);
      const refBitsBefore = cloneArray(refBits);
      const pointerBefore = hand;
      const pointerMovesBefore = handMoves;
      const queueBefore = queue.map(fi => ({
        frameIndex: fi,
        page: framesBefore[fi],
        refBit: refBitsBefore[fi]
      }));

      const hitIdx = frames.indexOf(page);
      let isHit = false;
      let isReplacement = false;
      let victim = null;
      let victimFrame = null;
      let loadedIntoFrame = null;
      const inspectionSweep = [];
      let explanation = '';

      if (hitIdx !== -1) {
        isHit = true;
        hits++;
        const prevBit = refBits[hitIdx];
        refBits[hitIdx] = 1;
        loadedIntoFrame = hitIdx;
        explanation = prevBit === 0
          ? `Page ${page} hit in Frame ${hitIdx + 1}. Its Reference Bit R updates from 0 → 1 (granting it a second chance if inspected).`
          : `Page ${page} hit in Frame ${hitIdx + 1}. Its Reference Bit R remains 1 and the pointer does not advance.`;
      } else {
        faults++;
        const emptyIdx = frames.indexOf(null);
        if (emptyIdx !== -1) {
          frames[emptyIdx] = page;
          refBits[emptyIdx] = 1;
          arrivalStep[emptyIdx] = i + 1;
          queue.push(emptyIdx);
          loadedIntoFrame = emptyIdx;
          // If this fills the last free slot, hand sits at Frame 0 (oldest)
          explanation = `Page ${page} missed (Page Fault). Loaded into free Frame ${emptyIdx + 1} with initial Reference Bit R = 1.`;
        } else {
          isReplacement = true;
          replacements++;
          let secondChancesGiven = 0;

          while (true) {
            const candFrame = hand;
            const candPage = frames[candFrame];
            if (refBits[candFrame] === 1) {
              inspectionSweep.push({
                frameIndex: candFrame,
                page: candPage,
                oldBit: 1,
                newBit: 0,
                action: 'second-chance'
              });
              refBits[candFrame] = 0;
              // Mirror queue rotation: move head to tail
              const headIdx = queue.shift();
              queue.push(headIdx);
              hand = (hand + 1) % frameCount;
              handMoves++;
              secondChancesGiven++;
            } else {
              inspectionSweep.push({
                frameIndex: candFrame,
                page: candPage,
                oldBit: 0,
                newBit: 1,
                action: 'victim'
              });
              victimFrame = candFrame;
              victim = candPage;
              frames[candFrame] = page;
              refBits[candFrame] = 1;
              arrivalStep[candFrame] = i + 1;
              const headIdx = queue.shift();
              queue.push(headIdx);
              hand = (hand + 1) % frameCount;
              handMoves++;
              loadedIntoFrame = candFrame;
              break;
            }
          }

          if (secondChancesGiven === 0) {
            explanation = `Page ${page} missed. Pointer inspected Frame ${victimFrame + 1} (Page ${victim}), found R = 0 immediately, replaced it with Page ${page} (R = 1), and advanced to Frame ${hand + 1}.`;
          } else {
            const skippedList = inspectionSweep
              .filter(s => s.action === 'second-chance')
              .map(s => `Page ${s.page} (R:1→0)`)
              .join(', ');
            explanation = `Page ${page} missed. Granted second chance to ${skippedList}, then found Page ${victim} (Frame ${victimFrame + 1}) with R = 0, replaced it with Page ${page} (R = 1), and advanced pointer to Frame ${hand + 1}.`;
          }
        }
      }

      const framesAfter = cloneArray(frames);
      const refBitsAfter = cloneArray(refBits);
      const queueAfter = queue.map(fi => ({
        frameIndex: fi,
        page: framesAfter[fi],
        refBit: refBitsAfter[fi]
      }));

      steps.push({
        stepIndex: i,
        stepNumber: i + 1,
        page,
        framesBefore,
        framesAfter,
        refBitsBefore,
        refBitsAfter,
        pointerBefore,
        pointerAfter: hand,
        pointerMovesBefore,
        pointerMovesAfter: handMoves,
        fifoQueueBefore: queueBefore,
        fifoQueueAfter: queueAfter,
        inspectionSweep,
        isHit,
        isFault: !isHit,
        isReplacement,
        loadedIntoFrame,
        victim,
        victimFrame,
        nextCandidateFrame: framesAfter.indexOf(null) === -1 ? hand : null,
        arrivalStep: cloneArray(arrivalStep),
        hitsSoFar: hits,
        faultsSoFar: faults,
        replacementsSoFar: replacements,
        explanation
      });
    }

    return { algorithm: mode, steps, metrics: buildFinalMetrics(steps, frameCount) };
  }

  function runAlgorithm(algoId, refs, frameCount) {
    const f = Math.max(1, Math.min(10, parseInt(frameCount, 10) || 3));
    const list = Array.isArray(refs) ? refs : [];
    switch (algoId) {
      case 'fifo': return runFIFO(list, f);
      case 'lru': return runLRU(list, f);
      case 'optimal': return runOptimal(list, f);
      case 'secondChance': return runSecondChanceOrClock(list, f, 'secondChance');
      case 'clock': return runSecondChanceOrClock(list, f, 'clock');
      default: return runFIFO(list, f);
    }
  }

  function compareAll(refs, frameCount) {
    const results = {};
    for (const algo of ALGORITHMS) {
      results[algo.id] = runAlgorithm(algo.id, refs, frameCount);
    }
    return results;
  }

  function computeFrameCurve(refs, maxFramesOrMin = 7, optionalMax) {
    let minF = 1;
    let maxF = 7;
    if (typeof optionalMax === 'number') {
      minF = Math.max(1, Math.min(9, parseInt(maxFramesOrMin, 10) || 1));
      maxF = Math.max(minF + 1, Math.min(10, parseInt(optionalMax, 10) || 7));
    } else {
      maxF = Math.max(2, Math.min(10, parseInt(maxFramesOrMin, 10) || 7));
    }
    if (!Array.isArray(refs) || refs.length === 0) return [];
    const points = [];
    for (let f = minF; f <= maxF; f++) {
      points.push({
        frames: f,
        fifo: runFIFO(refs, f).metrics.faults,
        lru: runLRU(refs, f).metrics.faults,
        optimal: runOptimal(refs, f).metrics.faults,
        secondChance: runSecondChanceOrClock(refs, f, 'secondChance').metrics.faults,
        clock: runSecondChanceOrClock(refs, f, 'clock').metrics.faults
      });
    }
    return points;
  }

  function detectAnomaliesInCurve(points) {
    const anomalies = [];
    if (!Array.isArray(points) || points.length < 2) return anomalies;
    for (const algo of ALGORITHMS) {
      for (let i = 0; i < points.length - 1; i++) {
        const cur = points[i];
        const nxt = points[i + 1];
        if (nxt[algo.id] > cur[algo.id]) {
          anomalies.push({
            algoId: algo.id,
            algoName: algo.name,
            fromFrames: cur.frames,
            toFrames: nxt.frames,
            fromFaults: cur[algo.id],
            toFaults: nxt[algo.id],
            delta: nxt[algo.id] - cur[algo.id]
          });
        }
      }
    }
    return anomalies;
  }

  global.PageReplacementEngine = {
    ALGORITHMS,
    PRESETS,
    parseReferenceString,
    generateRandomRefs,
    runAlgorithm,
    compareAll,
    computeFrameCurve,
    detectAnomaliesInCurve
  };
})(window);
