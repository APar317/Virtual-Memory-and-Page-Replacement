/**
 * EduVerse — Experiment 7: Interactive Simulation UI Controller
 * Drives Main Step-by-Step Simulator, Belady's Anomaly Lab,
 * Second Chance vs. Clock Sync Lab, and Compare-All Charts.
 */
(function () {
  'use strict';

  const E = window.PageReplacementEngine;

  const state = {
    activeTab: 'main', // 'main' | 'belady' | 'sc-clock' | 'compare'
    algo: 'fifo',
    frameCount: 3,
    refs: [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2],
    trace: null,
    currentStep: -1, // -1 = initial empty memory, 0..N-1 = processed steps
    playing: false,
    speed: 1,
    timerId: null,
    selectedFrame: null,
    showMetaCol: true,
    checkpointAnswered: {},

    // Belady tab state
    beladyRefs: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5],
    beladyFramesA: 3,
    beladyFramesB: 4,
    beladyTraceA: null,
    beladyTraceB: null,
    beladyStep: -1,
    beladyTimer: null,

    // Second Chance vs Clock tab state
    scStep: -1,
    scTimer: null,

    // Interactive 5-Algorithm Frame-vs-Fault Graph state
    curveMinFrames: 1,
    curveMaxFrames: 6,
    curveVisibleAlgos: {
      fifo: true,
      lru: true,
      optimal: true,
      secondChance: true,
      clock: true
    }
  };

  const CURVE_SERIES = [
    { id: 'fifo', label: 'FIFO', color: '#dc2626', dash: '', width: 2.8, dyLabel: -11 },
    { id: 'lru', label: 'LRU', color: '#2563eb', dash: '6,3', width: 2.5, dyLabel: -11 },
    { id: 'optimal', label: 'Optimal', color: '#16a34a', dash: '', width: 2.6, dyLabel: 15 },
    { id: 'secondChance', label: 'Second Chance', color: '#7c3aed', dash: '', width: 3.3, dyLabel: -11 },
    { id: 'clock', label: 'Clock', color: '#ea580c', dash: '5,4', width: 2.2, dyLabel: 15 }
  ];

  const ALGO_COLOR_MAP = CURVE_SERIES.reduce((acc, s) => { acc[s.id] = s.color; return acc; }, {});

  /* ========================================================================
     THEME & HELPERS
     ======================================================================== */
  function initTheme() {
    const btn = document.getElementById('themeToggleBtn');
    const apply = (theme) => {
      document.documentElement.setAttribute('data-theme', theme);
      document.body.classList.remove('light-theme', 'dark-theme');
      document.body.classList.add(theme === 'dark' ? 'dark-theme' : 'light-theme');
      if (btn) btn.textContent = theme === 'dark' ? '🌙 Dark' : '☀️ Light';
    };
    const saved = localStorage.getItem('eduverse_theme');
    apply(saved === 'dark' ? 'dark' : 'light');
    if (btn) {
      btn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme') || 'light';
        const next = cur === 'dark' ? 'light' : 'dark';
        localStorage.setItem('eduverse_theme', next);
        apply(next);
        renderAll();
      });
    }
  }

  function getStepIntervalMs() {
    return Math.round(1150 / state.speed);
  }

  function updateAnimDurationCss() {
    const durMs = Math.round(450 / state.speed);
    document.documentElement.style.setProperty('--anim-dur', `${durMs}ms`);
  }

  function stopMainPlay() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    state.playing = false;
  }

  function stopBeladyPlay() {
    if (state.beladyTimer) {
      clearInterval(state.beladyTimer);
      state.beladyTimer = null;
    }
  }

  function stopScPlay() {
    if (state.scTimer) {
      clearInterval(state.scTimer);
      state.scTimer = null;
    }
  }

  function recomputeMainTrace(resetStep = true) {
    stopMainPlay();
    state.trace = E.runAlgorithm(state.algo, state.refs, state.frameCount);
    if (resetStep) state.currentStep = -1;
    state.selectedFrame = null;
    state.checkpointAnswered = {};
    persistComparisonSummary();
    renderAll();
  }

  function persistComparisonSummary() {
    try {
      const cmp = E.compareAll(state.refs, state.frameCount);
      const summary = E.ALGORITHMS.map(a => ({
        id: a.id,
        name: a.name,
        hits: cmp[a.id].metrics.hits,
        faults: cmp[a.id].metrics.faults,
        replacements: cmp[a.id].metrics.replacements,
        hitPercentage: cmp[a.id].metrics.hitPercentage,
        faultPercentage: cmp[a.id].metrics.faultPercentage
      }));
      localStorage.setItem('exp7_last_comparison', JSON.stringify({
        refs: state.refs,
        frameCount: state.frameCount,
        summary,
        ts: Date.now()
      }));
    } catch (_) {}
  }

  /* ========================================================================
     SHARED CLOCK SVG RENDERER (Used in Main Simulator & SC-vs-Clock Tab)
     ======================================================================== */
  function buildClockSvgHtml(stepObj, frameCount, titleText = 'Circular Frame Ring') {
    const size = 300;
    const cx = 150;
    const cy = 150;
    const radius = 98;
    const frames = stepObj ? stepObj.framesAfter : Array(frameCount).fill(null);
    const refBits = stepObj ? stepObj.refBitsAfter : Array(frameCount).fill(0);
    const hand = stepObj ? stepObj.pointerAfter : 0;
    const moves = stepObj && typeof stepObj.pointerMovesAfter === 'number' ? stepObj.pointerMovesAfter : hand;
    const sweep = stepObj && stepObj.inspectionSweep ? stepObj.inspectionSweep : [];

    const angleFor = (idx) => (-Math.PI / 2) + (2 * Math.PI * idx) / frameCount;
    const handDeg = (360 * moves) / frameCount;

    const nodesSvg = frames.map((pg, idx) => {
      const ang = angleFor(idx);
      const x = cx + radius * Math.cos(ang);
      const y = cy + radius * Math.sin(ang);
      const isHand = idx === hand;
      const isVictim = stepObj && stepObj.isReplacement && stepObj.victimFrame === idx;
      const isHit = stepObj && stepObj.isHit && stepObj.loadedIntoFrame === idx;
      const wasFlipped = sweep.some(s => s.frameIndex === idx && s.action === 'second-chance');

      let fill = 'var(--bg-elevated)';
      let stroke = 'var(--border-color)';
      if (pg === null) {
        fill = 'var(--c-empty-bg)';
        stroke = 'var(--c-empty-bd)';
      } else if (isHit) {
        fill = 'var(--c-hit-bg)';
        stroke = 'var(--c-hit-bd)';
      } else if (isVictim) {
        fill = 'var(--c-in-bg)';
        stroke = 'var(--c-in-bd)';
      } else if (isHand) {
        fill = 'var(--c-ptr-bg)';
        stroke = 'var(--c-ptr-bd)';
      }

      const rVal = pg === null ? '-' : refBits[idx];
      const rColor = rVal === 1 ? 'var(--c-hit-bd)' : (rVal === 0 ? 'var(--c-ptr-bd)' : 'var(--c-empty-bd)');

      return `
        <g>
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="26" fill="${fill}" stroke="${stroke}" stroke-width="${isHand ? 3 : 2}"/>
          <text x="${x.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--text-muted)">F${idx + 1}</text>
          <text x="${x.toFixed(1)}" y="${(y + 9).toFixed(1)}" text-anchor="middle" font-size="16" font-weight="800" font-family="JetBrains Mono, monospace" fill="var(--text-primary)">${pg === null ? '—' : pg}</text>
          <rect x="${(x - 16).toFixed(1)}" y="${(y + 18).toFixed(1)}" width="32" height="15" rx="7" fill="${wasFlipped ? 'var(--c-meta-bg)' : 'var(--bg-surface)'}" stroke="${rColor}" stroke-width="1.3"/>
          <text x="${x.toFixed(1)}" y="${(y + 28.5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="var(--text-primary)">R=${rVal}</text>
        </g>
      `;
    }).join('');

    return `
      <div class="clock-svg-wrap">
        <svg viewBox="0 0 ${size} ${size}" width="275" height="275" aria-label="${titleText}">
          <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="var(--border-soft)" stroke-width="2" stroke-dasharray="5,4"/>
          <!-- Clockwise Direction Arc -->
          <path d="M 150 28 A 122 122 0 0 1 255 88" fill="none" stroke="var(--c-ptr-bd)" stroke-width="1.8" stroke-dasharray="4,3"/>
          <text x="228" y="42" font-size="9.5" font-weight="700" fill="var(--c-ptr-bd)">Clockwise ↻</text>
          <!-- Animated Hand -->
          <g class="clock-hand-group" style="transform: rotate(${handDeg}deg);">
            <line x1="150" y1="150" x2="150" y2="82" stroke="var(--c-ptr-bd)" stroke-width="3.5" stroke-linecap="round"/>
            <polygon points="150,74 144,86 156,86" fill="var(--c-ptr-bd)"/>
          </g>
          <circle cx="150" cy="150" r="10" fill="var(--brand-primary)"/>
          ${nodesSvg}
        </svg>
        <div style="font-size:12px; font-weight:700; color:var(--text-secondary);">
          ${stepObj && stepObj.pointerBefore !== stepObj.pointerAfter
            ? `Clock Hand: Frame ${stepObj.pointerBefore + 1} &rarr; Frame ${hand + 1}`
            : `Clock Hand &rarr; Frame ${hand + 1}`}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     TAB 1: MAIN STEP-BY-STEP SIMULATOR RENDERERS
     ======================================================================== */
  function renderTopBar() {
    const summaryEl = document.getElementById('topStatusSummary');
    const legendEl = document.getElementById('simLegendStrip');
    if (legendEl) {
      legendEl.classList.toggle('hidden', state.activeTab === 'compare');
    }
    if (!summaryEl) return;

    let algoTxt = '';
    let frTxt = '';
    let refTxt = '';
    let stTxt = '';

    if (state.activeTab === 'belady') {
      algoTxt = 'FIFO (Belady Lab)';
      frTxt = `${state.beladyFramesA} vs ${state.beladyFramesB}`;
      refTxt = `${state.beladyRefs.length}`;
      stTxt = state.beladyTimer ? 'Playing' : (state.beladyStep === -1 ? 'Ready' : (state.beladyStep >= state.beladyRefs.length - 1 ? 'Completed' : 'Paused'));
    } else if (state.activeTab === 'sc-clock') {
      algoTxt = 'Second Chance vs Clock';
      frTxt = `${state.frameCount}`;
      refTxt = `${state.refs.length}`;
      stTxt = state.scTimer ? 'Playing' : (state.scStep === -1 ? 'Ready' : (state.scStep >= state.refs.length - 1 ? 'Completed' : 'Paused'));
    } else if (state.activeTab === 'compare') {
      algoTxt = 'Compare All 5 Policies';
      frTxt = `${state.frameCount}`;
      refTxt = `${state.refs.length}`;
      stTxt = 'Calculated';
    } else {
      const algoMeta = E.ALGORITHMS.find(a => a.id === state.algo);
      algoTxt = algoMeta ? algoMeta.name : state.algo;
      frTxt = `${state.frameCount}`;
      refTxt = `${state.refs.length}`;
      stTxt = state.playing ? 'Playing' : (state.currentStep === -1 ? 'Ready' : (state.currentStep >= state.refs.length - 1 ? 'Completed' : 'Paused'));
    }

    summaryEl.innerHTML = `<strong>Algorithm:</strong> ${algoTxt}<br><strong>Frames:</strong> ${frTxt} &nbsp;|&nbsp; <strong>References:</strong> ${refTxt}<br><strong>Status:</strong> ${stTxt}`;
  }

  function renderRefStrip() {
    const strip = document.getElementById('refTokensStrip');
    const prog = document.getElementById('refProgressText');
    const steps = state.trace ? state.trace.steps : [];
    const curStepObj = state.currentStep >= 0 ? steps[state.currentStep] : null;

    // For Optimal, collect future match indices
    const futureMatchIdx = new Set();
    if (state.algo === 'optimal' && curStepObj && curStepObj.futureScanAfter) {
      curStepObj.futureScanAfter.forEach(item => {
        if (item.nextIndex !== null) futureMatchIdx.add(item.nextIndex);
      });
    }

    strip.innerHTML = state.refs.map((page, idx) => {
      let cls = '';
      let sub = `#${idx + 1}`;
      if (idx < state.currentStep) {
        cls = steps[idx].isHit ? 'done-hit' : 'done-fault';
        sub = steps[idx].isHit ? 'HIT' : 'FLT';
      } else if (idx === state.currentStep) {
        cls = 'current';
        sub = 'NOW';
      } else if (futureMatchIdx.has(idx)) {
        cls = 'future-match';
        sub = 'NEXT';
      }
      const arrow = idx < state.refs.length - 1 ? '<span class="ref-arrow">&rarr;</span>' : '';
      return `<button type="button" class="ref-token ${cls}" data-step="${idx}" title="Jump to Step ${idx + 1}">
        <span>${page}</span><small>${sub}</small>
      </button>${arrow}`;
    }).join('');

    strip.querySelectorAll('.ref-token').forEach(btn => {
      btn.addEventListener('click', () => {
        stopMainPlay();
        state.currentStep = parseInt(btn.dataset.step, 10);
        renderAll();
      });
    });

    const curToken = strip.querySelector('.ref-token.current');
    if (curToken) {
      const targetLeft = (curToken.offsetLeft - strip.offsetLeft) - (strip.clientWidth / 2) + (curToken.offsetWidth / 2);
      strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }

    if (state.currentStep === -1) {
      prog.textContent = `Step 0 of ${state.refs.length} (Initial Empty Memory)`;
    } else if (state.currentStep === state.refs.length - 1) {
      prog.textContent = `Completed all ${state.refs.length} references!`;
    } else {
      prog.textContent = `Processing Reference #${state.currentStep + 1} of ${state.refs.length} (Page ${state.refs[state.currentStep]})`;
    }
  }

  function renderFramesAndIO() {
    const stepObj = state.currentStep >= 0 ? state.trace.steps[state.currentStep] : null;
    const grid = document.getElementById('framesGrid');
    const ioLane = document.getElementById('ioLane');
    const liveBadge = document.getElementById('liveResultBadge');

    if (!stepObj) {
      liveBadge.textContent = 'Initial Empty State';
      liveBadge.className = 'status-pill';
      ioLane.innerHTML = `<span style="font-size:13px; color:var(--text-muted);">All ${state.frameCount} physical frames are empty. Press <strong>Next &rarr;</strong> or <strong>Play</strong> to load Page <strong>${state.refs[0]}</strong>.</span>`;
    } else if (stepObj.isHit) {
      liveBadge.textContent = `PAGE HIT (Frame ${stepObj.loadedIntoFrame + 1})`;
      liveBadge.className = 'status-pill green';
      ioLane.innerHTML = `
        <span class="io-chip hit">✓ Page ${stepObj.page} Hit in Frame ${stepObj.loadedIntoFrame + 1}</span>
        <span style="font-size:12.5px; color:var(--text-muted);">No disk fetch or eviction required.</span>
      `;
    } else if (!stepObj.isReplacement) {
      liveBadge.textContent = `PAGE FAULT (Free Frame ${stepObj.loadedIntoFrame + 1})`;
      liveBadge.className = 'status-pill orange';
      ioLane.innerHTML = `
        <span class="io-chip incoming">⬇ Incoming Page ${stepObj.page} &rarr; Frame ${stepObj.loadedIntoFrame + 1}</span>
        <span style="font-size:12.5px; color:var(--text-muted);">Loaded into empty physical frame (0 replacements).</span>
      `;
    } else {
      liveBadge.textContent = `PAGE FAULT · VICTIM: Page ${stepObj.victim}`;
      liveBadge.className = 'status-pill red';
      ioLane.innerHTML = `
        <span class="io-chip incoming">⬇ Incoming Page ${stepObj.page} &rarr; Frame ${stepObj.loadedIntoFrame + 1}</span>
        <span class="io-chip victim">⬆ Evicted Victim: Page ${stepObj.victim}</span>
      `;
    }

    const frames = stepObj ? stepObj.framesAfter : Array(state.frameCount).fill(null);
    const usesRefBit = state.algo === 'secondChance' || state.algo === 'clock';
    const sweep = stepObj && stepObj.inspectionSweep ? stepObj.inspectionSweep : [];

    grid.innerHTML = frames.map((pg, fi) => {
      let stateCls = pg === null ? '' : 'occupied';
      let ptrTag = '';
      if (stepObj) {
        if (stepObj.isHit && stepObj.loadedIntoFrame === fi) stateCls += ' state-hit';
        else if (stepObj.isFault && stepObj.loadedIntoFrame === fi) stateCls += ' state-new';
        else if (stepObj.nextCandidateFrame === fi) stateCls += ' state-victim-next';
      }
      if (state.selectedFrame === fi) stateCls += ' selected';

      if (stepObj && stepObj.nextCandidateFrame === fi) {
        ptrTag = `<span class="ptr-tag">${state.algo === 'clock' ? 'Clock Hand' : 'Next Victim'}</span>`;
      }

      // Algorithm-specific metadata pills (ONLY relevant metadata shown!)
      let metaHtml = '';
      if (pg !== null && stepObj) {
        const replacedBadge = (stepObj.isReplacement && stepObj.victimFrame === fi)
          ? `<span class="meta-pill" style="background:var(--c-fault-bg); border-color:var(--c-fault-bd); color:var(--c-fault-tx);">Evicted: P${stepObj.victim}</span>`
          : '';
        if (state.algo === 'fifo') {
          const qPos = stepObj.fifoQueueAfter.findIndex(q => q.frameIndex === fi);
          metaHtml = `${replacedBadge}<span class="meta-pill">Arrived: Step ${stepObj.arrivalStep[fi]}</span><span class="meta-pill">Queue #${qPos + 1}</span>`;
        } else if (state.algo === 'lru') {
          const lu = stepObj.lastUsedAfter[fi];
          const rankIdx = stepObj.lruRankAfter.findIndex(r => r.frameIndex === fi);
          const rankTag = rankIdx === 0 ? 'MRU' : (rankIdx === stepObj.lruRankAfter.length - 1 ? 'LRU' : `Rank ${rankIdx + 1}`);
          metaHtml = `${replacedBadge}<span class="meta-pill">Last Used: S${lu}</span><span class="meta-pill">${rankTag}</span>`;
        } else if (state.algo === 'optimal') {
          const fu = stepObj.futureScanAfter[fi];
          const nxtTxt = fu.nextIndex === null ? 'Never (∞)' : `Step ${fu.nextIndex + 1} (+${fu.nextIndex - stepObj.stepIndex})`;
          metaHtml = `${replacedBadge}<span class="meta-pill">Next Use: ${nxtTxt}</span>`;
        } else if (usesRefBit) {
          const rBit = stepObj.refBitsAfter[fi];
          const flipped = sweep.some(s => s.frameIndex === fi && s.action === 'second-chance');
          metaHtml = `${replacedBadge}<span class="meta-pill ${rBit === 1 ? 'r1' : 'r0'} ${flipped ? 'flipped' : ''}">R = ${rBit}</span>`;
        }
      }

      return `
        <div class="frame-card ${stateCls}" data-frame="${fi}" tabindex="0" role="button" aria-label="Frame ${fi + 1}">
          ${ptrTag}
          <div class="frame-label">Frame ${fi + 1}</div>
          <div class="frame-page">${pg === null ? '—' : pg}</div>
          <div style="font-size:11px; color:var(--text-muted); font-weight:600;">${pg === null ? 'Empty' : 'Occupied'}</div>
          <div class="frame-badge-row">${metaHtml}</div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.frame-card').forEach(card => {
      const toggleInspect = () => {
        const fi = parseInt(card.dataset.frame, 10);
        state.selectedFrame = state.selectedFrame === fi ? null : fi;
        renderFramesAndIO();
        renderFrameInspector();
      };
      card.addEventListener('click', toggleInspect);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleInspect();
        }
      });
    });

    renderFrameInspector();
  }

  function renderFrameInspector() {
    const box = document.getElementById('frameInspector');
    if (state.selectedFrame === null) {
      box.classList.add('hidden');
      return;
    }
    const fi = state.selectedFrame;
    const stepObj = state.currentStep >= 0 ? state.trace.steps[state.currentStep] : null;
    const pg = stepObj ? stepObj.framesAfter[fi] : null;
    const isNextCand = stepObj && stepObj.nextCandidateFrame === fi;

    box.classList.remove('hidden');
    if (pg === null) {
      box.innerHTML = `<h4>Frame ${fi + 1} Inspector</h4><p>Status: <strong>Empty / Free Frame</strong>. Ready to accept the next incoming page without eviction.</p>`;
      return;
    }

    const parts = [
      `<strong>Frame #:</strong> Frame ${fi + 1}`,
      `<strong>Stored Page:</strong> Page ${pg}`,
      `<strong>Loaded at:</strong> Step ${stepObj.arrivalStep[fi]}`
    ];
    if (state.algo === 'lru') {
      parts.push(`<strong>Last Referenced:</strong> Step ${stepObj.lastUsedAfter[fi]}`);
    }
    if (state.algo === 'secondChance' || state.algo === 'clock') {
      parts.push(`<strong>Reference Bit (\\(R\\)):</strong> \\(${stepObj.refBitsAfter[fi]}\\)`);
    }
    if (state.algo === 'optimal') {
      const fu = stepObj.futureScanAfter[fi];
      parts.push(`<strong>Next Reference:</strong> ${fu.nextIndex === null ? 'Never again (\\(\\infty\\))' : `Step ${fu.nextIndex + 1}`}`);
    }
    parts.push(`<strong>Replacement Candidate Next?</strong> ${isNextCand ? '<span style="color:var(--c-ptr-bd); font-weight:800;">Yes (Currently pointed)</span>' : 'No'}`);

    box.innerHTML = `<h4>Frame ${fi + 1} Detailed Metadata</h4><p>${parts.join(' &nbsp;|&nbsp; ')}</p>`;
    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(box);
  }

  function renderAlgoVisualizer() {
    const titleEl = document.getElementById('algoVizTitle');
    const badgeEl = document.getElementById('algoVizBadge');
    const bodyEl = document.getElementById('algoVisualizerBody');
    const stepObj = state.currentStep >= 0 ? state.trace.steps[state.currentStep] : null;

    if (state.algo === 'fifo') {
      titleEl.textContent = 'FIFO Arrival-Order Queue';
      badgeEl.textContent = 'Oldest → Newest';
      const q = stepObj ? stepObj.fifoQueueAfter : [];
      if (!q.length) {
        bodyEl.innerHTML = `<div class="queue-strip"><span style="font-size:13px; color:var(--text-muted);">Queue is empty.</span></div>`;
        return;
      }
      bodyEl.innerHTML = `
        <p style="font-size:13px; color:var(--text-secondary); margin-top:0;">Front of queue is evicted first when a fault requires replacement. Page hits leave this order unchanged.</p>
        <div class="queue-strip">
          <span style="font-size:11.5px; font-weight:800; color:var(--c-ptr-tx);">OLDEST &rarr;</span>
          ${q.map((item, idx) => `<div class="q-node ${idx === 0 && q.length === state.frameCount ? 'oldest' : ''}">P${item.page} <small>(F${item.frameIndex + 1})</small></div>`).join('<span>&rarr;</span>')}
          <span style="font-size:11.5px; font-weight:800; color:var(--text-muted);">&larr; NEWEST</span>
        </div>
      `;
    } else if (state.algo === 'lru') {
      titleEl.textContent = 'LRU Recency Ranking';
      badgeEl.textContent = 'MRU → ... → LRU';
      const rank = stepObj ? stepObj.lruRankAfter : [];
      if (!rank.length) {
        bodyEl.innerHTML = `<div class="queue-strip"><span style="font-size:13px; color:var(--text-muted);">No occupied frames yet.</span></div>`;
        return;
      }
      bodyEl.innerHTML = `
        <p style="font-size:13px; color:var(--text-secondary); margin-top:0;">Every hit or load promotes that page to MRU (left). Replacement always evicts the rightmost LRU page.</p>
        <div class="queue-strip">
          <span style="font-size:11.5px; font-weight:800; color:var(--c-hit-tx);">MRU</span>
          ${rank.map((item, idx) => {
            const cls = idx === 0 ? 'mru' : (idx === rank.length - 1 && rank.length === state.frameCount ? 'oldest' : '');
            return `<div class="q-node ${cls}">P${item.page} <small>(S${item.lastUsed})</small></div>`;
          }).join('<span>&rarr;</span>')}
          <span style="font-size:11.5px; font-weight:800; color:var(--c-ptr-tx);">LRU</span>
        </div>
      `;
    } else if (state.algo === 'optimal') {
      titleEl.textContent = 'Optimal Future-Use Lookahead Timeline';
      badgeEl.textContent = 'Future Distance';
      if (!stepObj) {
        bodyEl.innerHTML = `<div class="queue-strip"><span style="font-size:13px; color:var(--text-muted);">Step forward to inspect future occurrence distances for each occupied frame.</span></div>`;
        return;
      }
      const rows = stepObj.futureScanAfter.filter(x => x.page !== null).map(x => {
        const isFar = stepObj.nextCandidateFrame === x.frameIndex;
        const distLabel = x.nextIndex === null ? 'Never used again (\\(\\infty\\))' : `Step ${x.nextIndex + 1} (\\(+${x.nextIndex - stepObj.stepIndex}\\) steps)`;
        return `<div class="q-node ${isFar ? 'oldest' : ''}" style="width:100%; justify-content:space-between;">
          <span>Frame ${x.frameIndex + 1}: <strong>Page ${x.page}</strong></span>
          <span>${distLabel}</span>
        </div>`;
      }).join('');
      const rem = state.refs.slice(stepObj.stepIndex + 1);
      bodyEl.innerHTML = `
        <p style="font-size:12.5px; color:var(--text-secondary); margin:0 0 8px 0;">Remaining String: <code>${rem.length ? rem.join(', ') : '(End of reference string)'}</code></p>
        <div style="display:flex; flex-direction:column; gap:6px;">${rows}</div>
      `;
    } else if (state.algo === 'secondChance') {
      titleEl.textContent = 'Second Chance FIFO Queue + R-Bits';
      badgeEl.textContent = 'R-Bit Inspection';
      const q = stepObj ? stepObj.fifoQueueAfter : [];
      const sweep = stepObj ? stepObj.inspectionSweep : [];
      const sweepHtml = sweep.length
        ? `<div style="margin-top:10px; font-size:12.5px;"><strong>Pointer Sweep This Step:</strong> ${sweep.map(s => s.action === 'second-chance' ? `<span class="status-pill purple">P${s.page}: \\(R=1 \\rightarrow 0\\) (Spared)</span>` : `<span class="status-pill red">P${s.page}: \\(R=0\\) (Victim)</span>`).join(' ')}</div>`
        : '';
      bodyEl.innerHTML = `
        <p style="font-size:13px; color:var(--text-secondary); margin-top:0;">Inspects oldest candidate: if \\(R = 1\\), clears \\(R \\leftarrow 0\\) and rotates it to the tail; if \\(R = 0\\), evicts it.</p>
        <div class="queue-strip">
          ${q.length ? q.map((item, idx) => `<div class="q-node ${idx === 0 && q.length === state.frameCount ? 'oldest' : ''}">P${item.page} <span class="meta-pill ${item.refBit ? 'r1' : 'r0'}">R=${item.refBit}</span></div>`).join('<span>&rarr;</span>') : '<span style="font-size:13px; color:var(--text-muted);">Queue empty</span>'}
        </div>
        ${sweepHtml}
      `;
    } else if (state.algo === 'clock') {
      titleEl.textContent = 'Clock Circular Memory & Rotating Hand';
      badgeEl.textContent = 'Circular Ring';
      const sweep = stepObj ? stepObj.inspectionSweep : [];
      const sweepHtml = sweep.length
        ? `<div style="margin-top:6px; font-size:12px; text-align:center;">${sweep.map(s => s.action === 'second-chance' ? `<span class="status-pill purple">F${s.frameIndex + 1} (P${s.page}): \\(1 \\rightarrow 0\\)</span>` : `<span class="status-pill red">F${s.frameIndex + 1} (P${s.page}): Victim</span>`).join(' ')}</div>`
        : '';
      bodyEl.innerHTML = buildClockSvgHtml(stepObj, state.frameCount) + sweepHtml;
    }
    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(bodyEl);
  }

  function renderPlaybackAndExplanation() {
    const prevBtn = document.getElementById('btnPrev');
    const nextBtn = document.getElementById('btnNext');
    const playBtn = document.getElementById('btnPlayPause');
    const ctrPill = document.getElementById('stepCounterPill');
    const expBox = document.getElementById('stepExplanationBox');

    prevBtn.disabled = state.currentStep < 0;
    nextBtn.disabled = state.currentStep >= state.refs.length - 1;
    playBtn.textContent = state.playing ? '⏸ Pause' : '▶ Play';
    ctrPill.textContent = `Step: ${state.currentStep + 1} / ${state.refs.length}`;
    const progBar = document.getElementById('simProgressBar');
    if (progBar) {
      progBar.value = state.refs.length > 0 ? Math.round(((state.currentStep + 1) / state.refs.length) * 100) : 0;
    }

    if (state.currentStep < 0) {
      expBox.className = 'explanation-box';
      expBox.innerHTML = `Memory starts empty (<code>[${Array(state.frameCount).fill('—').join(', ')}]</code>). Click <strong>Next &rarr;</strong> or <strong>Play</strong> to begin.`;
    } else {
      const s = state.trace.steps[state.currentStep];
      expBox.className = `explanation-box ${s.isHit ? 'hit' : 'fault'}`;
      expBox.innerHTML = `
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
          <strong>Step ${s.stepNumber} · Requested Page: ${s.page}</strong>
          <span class="res-badge ${s.isHit ? 'hit' : 'fault'}">${s.isHit ? 'PAGE HIT' : (s.isReplacement ? 'PAGE FAULT (Replacement)' : 'PAGE FAULT (Free Frame)')}</span>
        </div>
        <div><strong>Before:</strong> <code>[${s.framesBefore.map(v => v === null ? '—' : v).join(', ')}]</code> &rarr; <strong>After:</strong> <code>[${s.framesAfter.map(v => v === null ? '—' : v).join(', ')}]</code></div>
        <div style="margin-top:6px;">${s.explanation}</div>
        <div style="margin-top:6px; font-size:12.5px; color:var(--text-muted);">
          Running Totals: <strong>Hits (\\(H\\)) = ${s.hitsSoFar}</strong> &nbsp;|&nbsp; <strong>Faults (\\(F\\)) = ${s.faultsSoFar}</strong> &nbsp;|&nbsp; <strong>Replacements = ${s.replacementsSoFar}</strong>
        </div>
      `;
    }
    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(expBox);
  }

  function renderCheckpoint() {
    const box = document.getElementById('interactiveCheckpointBox');
    const stepObj = state.currentStep >= 0 ? state.trace.steps[state.currentStep] : null;
    let qObj;

    if (!stepObj) {
      qObj = {
        key: 'init',
        q: `Before Step 1 begins, how many Page Faults occur when loading the very first distinct page into an empty frame?`,
        opts: ['0 faults (because a frame was empty)', '1 fault (Compulsory / Cold miss, 0 replacements)', 'Equal to number of frames'],
        ans: 1,
        exp: 'Even when an empty frame is free, the requested page is absent from RAM (\\(V = 0\\)), so it triggers \\(\\mathbf{1}\\) Compulsory Page Fault with \\(\\mathbf{0}\\) victim replacements.'
      };
    } else if (state.algo === 'fifo' && stepObj.isReplacement) {
      qObj = {
        key: `fifo_${stepObj.stepIndex}`,
        q: `Why did FIFO select Page ${stepObj.victim} as the victim in Step ${stepObj.stepNumber}?`,
        opts: [
          `Page ${stepObj.victim} had the smallest page number.`,
          `Page ${stepObj.victim} entered physical memory earliest among the resident pages.`,
          `Page ${stepObj.victim} was used farthest in the future.`
        ],
        ans: 1,
        exp: `FIFO always evicts the oldest resident page in arrival order (head of the FIFO queue), regardless of how recently it was hit.`
      };
    } else if (state.algo === 'lru' && stepObj.isReplacement) {
      qObj = {
        key: `lru_${stepObj.stepIndex}`,
        q: `Why did LRU evict Page ${stepObj.victim} instead of any other frame at Step ${stepObj.stepNumber}?`,
        opts: [
          `Page ${stepObj.victim} had the oldest last-used timestamp among all resident frames.`,
          `Page ${stepObj.victim} arrived first and hits never update LRU order.`,
          `Page ${stepObj.victim} had \\(R = 0\\).`
        ],
        ans: 0,
        exp: `LRU tracks the most recent step each resident page was referenced (including hits) and evicts the page sitting at the Least Recently Used tail.`
      };
    } else if (state.algo === 'optimal') {
      qObj = {
        key: `opt_${stepObj.stepIndex}`,
        q: `Why does Optimal Page Replacement require scanning the remaining future reference string?`,
        opts: [
          `To place pages in numerical sorted order.`,
          `To pick the resident page whose next reference is farthest in the future (or never occurs again).`,
          `To prevent Belady's anomaly in FIFO.`
        ],
        ans: 1,
        exp: `Optimal minimizes future faults by keeping pages needed soonest and evicting whichever page is not needed for the longest time.`
      };
    } else if (state.algo === 'secondChance' || state.algo === 'clock') {
      qObj = {
        key: `sc_${stepObj.stepIndex}`,
        q: `In ${state.algo === 'clock' ? 'Clock' : 'Second Chance'}, what happens when the pointer inspects a resident page with Reference Bit \\(R = 1\\)?`,
        opts: [
          `It evicts the page immediately.`,
          `It clears \\(R\\) from \\(1\\) to \\(0\\), grants the page a second chance, and advances the pointer.`,
          `It stops the simulation.`
        ],
        ans: 1,
        exp: `When \\(R = 1\\), the page was referenced recently, so it gets a second chance: \\(\\mathbf{R: 1 \\rightarrow 0}\\) and the inspection pointer moves to the next candidate.`
      };
    } else {
      qObj = {
        key: `gen_${stepObj.stepIndex}`,
        q: `At Step ${stepObj.stepNumber}, Page ${stepObj.page} resulted in a ${stepObj.isHit ? 'PAGE HIT' : 'PAGE FAULT'}. Does Hits + Faults equal Steps Processed (${stepObj.stepNumber})?`,
        opts: ['Yes, every reference is either a Hit or a Fault (\\(H + F = N\\)).', 'No, cold fills are excluded from \\(N\\).', 'Only in FIFO.'],
        ans: 0,
        exp: `Every page reference strictly increments either Hits or Faults by \\(1\\), so \\(\\mathbf{H + F = ${stepObj.hitsSoFar} + ${stepObj.faultsSoFar} = ${stepObj.stepNumber}}\\) always holds.`
      };
    }

    const picked = state.checkpointAnswered[qObj.key];
    box.innerHTML = `
      <div style="font-size:13.5px; font-weight:700; margin-bottom:8px;">${qObj.q}</div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        ${qObj.opts.map((opt, idx) => {
          let cls = 'quiz-opt';
          if (picked !== undefined) {
            if (idx === qObj.ans) cls += ' correct';
            else if (idx === picked) cls += ' wrong';
          }
          return `<button type="button" class="${cls}" data-idx="${idx}" style="text-align:left;">${opt}</button>`;
        }).join('')}
      </div>
      ${picked !== undefined ? `<div class="quiz-feedback" style="margin-top:8px;"><strong>${picked === qObj.ans ? 'Correct!' : 'Review:'}</strong> ${qObj.exp}</div>` : ''}
    `;

    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(box);

    box.querySelectorAll('button[data-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.checkpointAnswered[qObj.key] = parseInt(btn.dataset.idx, 10);
        renderCheckpoint();
      });
    });
  }

  function renderMetrics() {
    const grid = document.getElementById('metricsGrid');
    const note = document.getElementById('workloadNoteText');
    const stepIdx = state.currentStep;
    const totalProcessed = stepIdx + 1;
    const s = stepIdx >= 0 ? state.trace.steps[stepIdx] : null;
    const hits = s ? s.hitsSoFar : 0;
    const faults = s ? s.faultsSoFar : 0;
    const replacements = s ? s.replacementsSoFar : 0;
    const hitPct = totalProcessed > 0 ? (hits / totalProcessed) * 100 : 0;
    const faultPct = totalProcessed > 0 ? (faults / totalProcessed) * 100 : 0;
    const framesArr = s ? s.framesAfter : Array(state.frameCount).fill(null);
    const occ = framesArr.filter(v => v !== null).length;
    const occPct = (occ / state.frameCount) * 100;

    grid.innerHTML = `
      <div class="metric-card">
        <div class="m-label">References (\\(N\\))</div>
        <div class="m-val">${totalProcessed} <span style="font-size:13px; color:var(--text-muted);">/ ${state.refs.length}</span></div>
        <div style="font-size:11.5px; color:var(--text-muted);">\\(H + F = ${hits} + ${faults}\\)</div>
      </div>
      <div class="metric-card" style="border-color:var(--c-hit-bd);">
        <div class="m-label">Page Hits (\\(H\\))</div>
        <div class="m-val" style="color:var(--c-hit-bd);">${hits}</div>
        <div style="font-size:12px; font-weight:700;">\\(\\text{Hit Ratio } (\\tfrac{H}{N}) =\\) <strong>${(hitPct / 100).toFixed(3)}</strong> (${hitPct.toFixed(1)}%)</div>
        <div class="progress-track"><div class="progress-fill" style="width:${hitPct.toFixed(1)}%; background:var(--c-hit-bd);"></div></div>
      </div>
      <div class="metric-card" style="border-color:var(--c-fault-bd);">
        <div class="m-label">Page Faults (\\(F\\))</div>
        <div class="m-val" style="color:var(--c-fault-bd);">${faults}</div>
        <div style="font-size:12px; font-weight:700;">\\(\\text{Fault Ratio } (\\tfrac{F}{N}) =\\) <strong>${(faultPct / 100).toFixed(3)}</strong> (${faultPct.toFixed(1)}%)</div>
        <div class="progress-track"><div class="progress-fill" style="width:${faultPct.toFixed(1)}%; background:var(--c-fault-bd);"></div></div>
      </div>
      <div class="metric-card" style="border-color:var(--c-in-bd);">
        <div class="m-label">Victim Replacements</div>
        <div class="m-val" style="color:var(--c-in-bd);">${replacements}</div>
        <div style="font-size:11.5px; color:var(--text-muted);">Cold fills: \\(${faults} - ${replacements} =\\) <strong>${faults - replacements}</strong></div>
      </div>
      <div class="metric-card">
        <div class="m-label">Frame Occupancy</div>
        <div class="m-val">${occ} / ${state.frameCount}</div>
        <div style="font-size:12px; font-weight:700;"><strong>${occPct.toFixed(0)}%</strong> occupied</div>
        <div class="progress-track"><div class="progress-fill" style="width:${occPct.toFixed(1)}%; background:var(--brand-primary);"></div></div>
      </div>
    `;
    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(grid);

    if (stepIdx === state.refs.length - 1) {
      const cmp = E.compareAll(state.refs, state.frameCount);
      const algoMeta = E.ALGORITHMS.find(a => a.id === state.algo);
      const algoLabel = algoMeta ? algoMeta.name : state.algo;
      const curF = cmp[state.algo].metrics.faults;
      const optF = cmp.optimal.metrics.faults;
      const fifoF = cmp.fifo.metrics.faults;
      const lruF = cmp.lru.metrics.faults;
      note.textContent = `${algoLabel} finished with ${curF} faults (Optimal: ${optF}, LRU: ${lruF}, FIFO: ${fifoF}). Optimal is a theoretical bound; practical performance varies by workload.`;
    } else {
      note.textContent = 'Metrics update dynamically at every step.';
    }
  }

  function renderTraceTable() {
    const tbl = document.getElementById('traceTable');
    const steps = state.trace ? state.trace.steps : [];
    const frameHeaders = Array.from({ length: state.frameCount }, (_, i) => `<th>Frame ${i + 1}</th>`).join('');
    const metaTh = state.showMetaCol ? '<th>Algorithm Metadata</th>' : '';

    const rows = steps.map((s, idx) => {
      const fCells = s.framesAfter.map(v => `<td>${v === null ? '—' : v}</td>`).join('');
      let metaCell = '';
      if (state.showMetaCol) {
        let txt = '';
        if (state.algo === 'fifo') txt = `Q:[${s.fifoQueueAfter.map(q => q.page).join(',')}]`;
        else if (state.algo === 'lru') txt = `MRU→LRU:[${s.lruRankAfter.map(r => r.page).join(',')}]`;
        else if (state.algo === 'optimal') txt = s.futureScanAfter.filter(x => x.page !== null).map(x => `${x.page}@${x.nextIndex === null ? '∞' : x.nextIndex + 1}`).join(' ');
        else if (state.algo === 'secondChance' || state.algo === 'clock') txt = `R:[${s.refBitsAfter.join(',')}] Ptr:F${s.pointerAfter + 1}`;
        metaCell = `<td style="font-size:11.5px; color:var(--c-meta-tx);">${txt}</td>`;
      }
      return `
        <tr class="${idx === state.currentStep ? 'active-row' : ''}" data-step="${idx}">
          <td>${s.stepNumber}</td>
          <td><strong>${s.page}</strong></td>
          ${fCells}
          <td><span class="res-badge ${s.isHit ? 'hit' : 'fault'}">${s.isHit ? 'Hit' : 'Fault'}</span></td>
          <td>${s.victim === null ? '—' : `<strong style="color:var(--c-fault-bd);">${s.victim}</strong>`}</td>
          ${metaCell}
        </tr>
      `;
    }).join('');

    tbl.innerHTML = `
      <thead><tr><th>Step</th><th>Ref</th>${frameHeaders}<th>Result</th><th>Victim</th>${metaTh}</tr></thead>
      <tbody>${rows}</tbody>
    `;

    tbl.querySelectorAll('tbody tr').forEach(tr => {
      tr.addEventListener('click', () => {
        stopMainPlay();
        state.currentStep = parseInt(tr.dataset.step, 10);
        renderAll();
      });
    });
    const activeRow = tbl.querySelector('tbody tr.active-row');
    const wrap = tbl.closest('.trace-table-wrap');
    if (activeRow && wrap) {
      const targetTop = (activeRow.offsetTop - wrap.offsetTop) - (wrap.clientHeight / 2) + (activeRow.offsetHeight / 2);
      wrap.scrollTop = Math.max(0, targetTop);
    }
  }

  /* ========================================================================
     TAB 2: BELADY'S ANOMALY LAB
     ======================================================================== */
  function recomputeBelady(reset = true) {
    stopBeladyPlay();
    state.beladyTraceA = E.runAlgorithm('fifo', state.beladyRefs, state.beladyFramesA);
    state.beladyTraceB = E.runAlgorithm('fifo', state.beladyRefs, state.beladyFramesB);
    if (reset) state.beladyStep = -1;
    renderBeladyTab();
  }

  function renderBeladySideCard(elId, traceObj, frameCount, label) {
    const el = document.getElementById(elId);
    const step = state.beladyStep >= 0 ? traceObj.steps[state.beladyStep] : null;
    const frames = step ? step.framesAfter : Array(frameCount).fill(null);
    const faults = step ? step.faultsSoFar : 0;
    const hits = step ? step.hitsSoFar : 0;
    const totalFaults = traceObj.metrics.faults;

    const cards = frames.map((pg, fi) => {
      let cls = pg === null ? '' : 'occupied';
      if (step && step.isHit && step.loadedIntoFrame === fi) cls += ' state-hit';
      else if (step && step.isFault && step.loadedIntoFrame === fi) cls += ' state-new';
      return `<div class="frame-card ${cls}" style="padding:10px;">
        <div class="frame-label">Frame ${fi + 1}</div>
        <div class="frame-page" style="font-size:22px;">${pg === null ? '—' : pg}</div>
      </div>`;
    }).join('');

    el.innerHTML = `
      <div class="stage-card-title">
        <span>${label} (${frameCount} Frames)</span>
        <span class="status-pill ${step && step.isHit ? 'green' : (step ? 'red' : '')}">${step ? (step.isHit ? 'HIT' : `FAULT (Victim: ${step.victim === null ? 'None' : step.victim})`) : 'Ready'}</span>
      </div>
      <div class="frames-grid" style="grid-template-columns:repeat(auto-fit, minmax(90px, 1fr));">${cards}</div>
      <div style="display:flex; justify-content:space-between; margin-top:12px; font-size:13.5px; font-weight:700;">
        <span>Hits so far: <strong style="color:var(--c-hit-bd);">${hits}</strong></span>
        <span>Faults so far: <strong style="color:var(--c-fault-bd);">${faults}</strong></span>
        <span>Full-Run Faults: <strong>${totalFaults}</strong></span>
      </div>
    `;
  }

  function buildCurveInsightHtml(pts, anomalies, highlightFrames, activeAlgos) {
    if (!pts.length) {
      return '<strong>No Data:</strong> Enter a valid integer reference string to compute the Frame-vs-Fault curve.';
    }
    const minF = pts[0].frames;
    const maxF = pts[pts.length - 1].frames;
    const focusF = highlightFrames && highlightFrames.length ? highlightFrames[0] : minF;
    const focusPt = pts.find(p => p.frames === focusF) || pts[0];

    // Total faults across all plotted frame counts & at focusF
    const totals = activeAlgos.map(s => ({
      ...s,
      sum: pts.reduce((acc, p) => acc + p[s.id], 0),
      atFocus: focusPt[s.id],
      start: pts[0][s.id],
      end: pts[pts.length - 1][s.id]
    }));

    const minFocus = Math.min(...totals.map(t => t.atFocus));
    const maxFocus = Math.max(...totals.map(t => t.atFocus));
    const bestNames = totals.filter(t => t.atFocus === minFocus).map(t => `<strong>${t.label}</strong>`).join(', ');
    const worstNames = totals.filter(t => t.atFocus === maxFocus).map(t => `<strong>${t.label}</strong>`).join(', ');

    const reductions = totals
      .map(t => `${t.label}: \\(${t.start} \\rightarrow ${t.end}\\)`)
      .join(' &nbsp;|&nbsp; ');

    let beladyHtml = '';
    if (anomalies.length > 0) {
      const details = anomalies
        .map(a => `<strong>${a.algoName}</strong> increased from \\(\\mathbf{${a.fromFaults}}\\) faults (${a.fromFrames}F) to \\(\\mathbf{${a.toFaults}}\\) faults (${a.toFrames}F, \\(\\Delta F = +${a.delta}\\))`)
        .join('; ');
      beladyHtml = `<div style="margin-top:6px; color:var(--c-fault-tx);"><strong>Belady's Anomaly Detected:</strong> ${details}. Because FIFO (and FIFO-ordered scans) ignore stack inclusion, adding a frame shifted eviction order and increased faults.</div>`;
    } else {
      beladyHtml = `<div style="margin-top:6px;"><strong>Belady's Anomaly Check:</strong> <strong>Not observed</strong> across \\(${minF} \\text{–} ${maxF}\\) frames on this reference string (note that FIFO can still trigger Belady's Anomaly on strings such as <code>1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5</code>).</div>`;
    }

    return `
      <div><strong>Analytical Interpretation (Frames \\(${minF} \\text{–} ${maxF}\\)):</strong>
      At \\(\\mathbf{F = ${focusPt.frames}}\\) frames, ${bestNames} achieved the fewest faults (<strong>\\(${minFocus}\\)</strong>), while ${worstNames} incurred the most (<strong>\\(${maxFocus}\\)</strong>).</div>
      <div style="margin-top:5px;"><strong>Effect of Adding Frames (\\(${minF}F \\rightarrow ${maxF}F\\)):</strong> ${reductions}. <strong>LRU</strong> and <strong>Optimal</strong> never rise because they satisfy the stack inclusion property \\(C(m,t) \\subseteq C(m+1,t)\\); <strong>Second Chance &amp; Clock</strong> use a binary Reference Bit \\(R\\) and yield identical fault counts between FIFO and true LRU/Optimal.</div>
      ${beladyHtml}
    `;
  }

  function renderInteractiveFrameFaultGraph({ boxId, insightId, pillId, refs, highlightFrames }) {
    const box = document.getElementById(boxId);
    const insightBox = document.getElementById(insightId);
    const pill = pillId ? document.getElementById(pillId) : null;
    if (!box) return;

    if (!Array.isArray(refs) || refs.length === 0) {
      box.innerHTML = `<div class="input-error">Enter a valid page reference string to plot the Frame-vs-Page-Fault curve.</div>`;
      if (insightBox) insightBox.innerHTML = '';
      if (pill) { pill.textContent = 'Invalid Input'; pill.className = 'status-pill red'; }
      return;
    }

    const effMax = Math.max(state.curveMaxFrames, ...(highlightFrames || [3]));
    const effMin = Math.min(state.curveMinFrames, effMax - 1);
    const pts = E.computeFrameCurve(refs, effMin, effMax);
    const anomalies = E.detectAnomaliesInCurve(pts);
    const activeSeries = CURVE_SERIES.filter(s => state.curveVisibleAlgos[s.id]);

    if (pill) {
      if (anomalies.length > 0) {
        const first = anomalies[0];
        pill.textContent = `Belady Detected: ${first.algoName} ${first.fromFaults}→${first.toFaults}`;
        pill.className = 'status-pill red';
      } else {
        pill.textContent = 'Monotonic (No Anomaly Here)';
        pill.className = 'status-pill green';
      }
    }

    const controlsHtml = `
      <div class="curve-controls-bar">
        <div class="curve-range-group">
          <label for="${boxId}_minF">Frames:</label>
          <select id="${boxId}_minF" class="curve-range-select">
            ${[1, 2, 3].map(v => `<option value="${v}" ${v === effMin ? 'selected' : ''}>${v}F</option>`).join('')}
          </select>
          <span>to</span>
          <select id="${boxId}_maxF" class="curve-range-select">
            ${[4, 5, 6, 7, 8, 10].map(v => `<option value="${v}" ${v === effMax ? 'selected' : ''}>${v}F</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm" id="${boxId}_resetBtn" title="Reset frame range and show all 5 algorithms">&#8634; Reset Graph</button>
        </div>
        <div class="algo-toggle-group" aria-label="Toggle Algorithms">
          ${CURVE_SERIES.map(s => `
            <label class="algo-toggle-chip ${state.curveVisibleAlgos[s.id] ? '' : 'is-off'}">
              <input type="checkbox" data-curve-algo="${s.id}" ${state.curveVisibleAlgos[s.id] ? 'checked' : ''}>
              <span class="swatch-dot" style="background:${s.color};"></span>
              <span>${s.label}</span>
            </label>
          `).join('')}
        </div>
      </div>
    `;

    const w = 720;
    const h = 295;
    const padL = 54;
    const padR = 26;
    const padT = 36;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const vals = [];
    pts.forEach(p => activeSeries.forEach(s => vals.push(p[s.id])));
    const maxY = Math.max(...vals, 2);

    const xPos = (idx) => pts.length <= 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
    const yPos = (val) => padT + plotH - (val / maxY) * plotH;

    const yTicks = Array.from(new Set([0, 0.25, 0.5, 0.75, 1].map(fr => Math.round(maxY * fr)))).sort((a, b) => a - b);
    const gridLines = yTicks.map(val => {
      const y = yPos(val);
      return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--border-soft)" stroke-width="1"/>
              <text x="${padL - 9}" y="${y + 4}" text-anchor="end" font-size="11" font-weight="600" fill="var(--text-muted)">${val}</text>`;
    }).join('');

    const highlightSet = new Set(highlightFrames || []);
    const activeColLines = pts.map((p, i) => {
      if (!highlightSet.has(p.frames)) return '';
      const x = xPos(i);
      return `<line x1="${x}" y1="${padT}" x2="${x}" y2="${h - padB}" stroke="var(--brand-primary)" stroke-width="1.5" stroke-dasharray="4,3" opacity="0.65"/>`;
    }).join('');

    const xLabels = pts.map((p, i) => {
      const isAct = highlightSet.has(p.frames);
      return `<text x="${xPos(i)}" y="${h - 17}" text-anchor="middle" font-size="11.5" font-weight="${isAct ? '800' : '700'}" fill="${isAct ? 'var(--brand-primary)' : 'var(--text-secondary)'}">${p.frames}F${isAct ? '*' : ''}</text>`;
    }).join('');

    const polylines = activeSeries.map(s => {
      const ptsStr = pts.map((p, i) => `${xPos(i).toFixed(1)},${yPos(p[s.id]).toFixed(1)}`).join(' ');
      const dashAttr = s.dash ? `stroke-dasharray="${s.dash}"` : '';
      return `<polyline fill="none" stroke="${s.color}" stroke-width="${s.width}" ${dashAttr} stroke-linejoin="round" stroke-linecap="round" points="${ptsStr}"/>`;
    }).join('');

    // Belady anomaly visual highlight rings + labels for visible algorithms
    const anomalySvg = anomalies
      .filter(a => state.curveVisibleAlgos[a.algoId])
      .map(a => {
        const i1 = pts.findIndex(p => p.frames === a.fromFrames);
        const i2 = pts.findIndex(p => p.frames === a.toFrames);
        if (i1 === -1 || i2 === -1) return '';
        const x1 = xPos(i1), y1 = yPos(a.fromFaults);
        const x2 = xPos(i2), y2 = yPos(a.toFaults);
        return `
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#dc2626" stroke-width="5" opacity="0.22"/>
          <circle cx="${x2}" cy="${y2}" r="9" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="3,2"/>
          <rect x="${(x2 - 42).toFixed(1)}" y="${Math.max(2, y2 - 40).toFixed(1)}" width="84" height="16" rx="4" fill="#fee2e2" stroke="#dc2626" stroke-width="1"/>
          <text x="${x2.toFixed(1)}" y="${Math.max(13, y2 - 29).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#991b1b">Belady +${a.delta}</text>
        `;
      }).join('');

    // Data circles & collision-aware value labels
    const dotsSvg = pts.map((p, i) => {
      const cx = xPos(i);
      const yGroups = new Map();
      activeSeries.forEach(s => {
        const v = p[s.id];
        if (!yGroups.has(v)) yGroups.set(v, []);
        yGroups.get(v).push(s);
      });

      const circles = activeSeries.map((s, idxOrder) => {
        const cy = yPos(p[s.id]);
        const r = s.id === 'clock' && state.curveVisibleAlgos.secondChance ? 3.8 : 5;
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${s.color}" stroke="var(--bg-surface)" stroke-width="1.4"/>`;
      }).join('');

      // Sort unique y-levels at column i so nearby labels spread cleanly
      const sortedVals = Array.from(yGroups.keys()).sort((a, b) => a - b);
      const labels = sortedVals.map((val, gIdx) => {
        const group = yGroups.get(val);
        const cy = yPos(val);
        const dy = gIdx % 2 === 0 ? -9 : 14;
        const primaryColor = group.length === 1 ? group[0].color : 'var(--text-primary)';
        return `<text x="${cx.toFixed(1)}" y="${Math.min(h - padB - 3, Math.max(13, cy + dy)).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${primaryColor}">${val}</text>`;
      }).join('');

      return circles + labels;
    }).join('');

    const colWidth = pts.length > 1 ? plotW / (pts.length - 1) : plotW;
    const hoverCols = pts.map((p, i) => {
      const hx = Math.max(padL - 12, xPos(i) - colWidth / 2);
      const hw = Math.min(w - padR - hx + 12, colWidth);
      return `<rect class="curve-hover-col" data-fidx="${i}" x="${hx.toFixed(1)}" y="${padT}" width="${hw.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:crosshair;"/>`;
    }).join('');

    const legendHtml = `
      <div class="curve-legend-row">
        ${CURVE_SERIES.filter(s => state.curveVisibleAlgos[s.id]).map(s => `
          <span style="display:inline-flex; align-items:center; gap:5px;">
            <span class="swatch-dot" style="background:${s.color};"></span>
            <span style="color:${s.color};">${s.label}</span>
          </span>
        `).join('')}
        ${pts.some(p => highlightSet.has(p.frames)) ? `<span style="color:var(--text-muted); font-weight:600;">(* Current Selected Frame Count)</span>` : ''}
      </div>
    `;

    box.innerHTML = `
      ${controlsHtml}
      <div class="curve-svg-wrap" id="${boxId}_svgWrap">
        <svg viewBox="0 0 ${w} ${h}" style="width:100%; max-width:760px; display:block; margin:0 auto;" role="img" aria-label="Frame count versus page faults comparison line graph">
          ${gridLines}
          ${activeColLines}
          <line id="${boxId}_hoverLine" x1="-10" y1="${padT}" x2="-10" y2="${h - padB}" stroke="var(--text-muted)" stroke-width="1.2" stroke-dasharray="3,3" visibility="hidden"/>
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="var(--border-color)" stroke-width="1.6"/>
          <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="var(--border-color)" stroke-width="1.6"/>
          ${xLabels}
          <text x="${w / 2}" y="${h - 2}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text-muted)">Number of Physical Frames (X-Axis)</text>
          <text x="15" y="${padT + plotH / 2}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--text-muted)" transform="rotate(-90, 15, ${padT + plotH / 2})">Total Page Faults (Y-Axis)</text>
          ${polylines}
          ${anomalySvg}
          ${dotsSvg}
          ${hoverCols}
        </svg>
        <div id="${boxId}_tooltip" class="curve-tooltip hidden"></div>
      </div>
      ${legendHtml}
    `;

    // Bind range, toggle, reset, and hover tooltip handlers
    const minSel = document.getElementById(`${boxId}_minF`);
    const maxSel = document.getElementById(`${boxId}_maxF`);
    const resetBtn = document.getElementById(`${boxId}_resetBtn`);

    if (minSel) {
      minSel.addEventListener('change', () => {
        state.curveMinFrames = parseInt(minSel.value, 10) || 1;
        if (state.curveMinFrames >= state.curveMaxFrames) state.curveMaxFrames = Math.min(10, state.curveMinFrames + 1);
        renderAll();
      });
    }
    if (maxSel) {
      maxSel.addEventListener('change', () => {
        state.curveMaxFrames = parseInt(maxSel.value, 10) || 6;
        if (state.curveMaxFrames <= state.curveMinFrames) state.curveMinFrames = Math.max(1, state.curveMaxFrames - 1);
        renderAll();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.curveMinFrames = 1;
        state.curveMaxFrames = Math.max(6, state.frameCount);
        state.curveVisibleAlgos = { fifo: true, lru: true, optimal: true, secondChance: true, clock: true };
        renderAll();
      });
    }
    box.querySelectorAll('input[data-curve-algo]').forEach(chk => {
      chk.addEventListener('change', () => {
        const algoId = chk.dataset.curveAlgo;
        const checkedCount = Object.values(state.curveVisibleAlgos).filter(Boolean).length;
        if (!chk.checked && checkedCount <= 1) {
          chk.checked = true; // Keep at least one series visible
          return;
        }
        state.curveVisibleAlgos[algoId] = chk.checked;
        renderAll();
      });
    });

    const wrap = document.getElementById(`${boxId}_svgWrap`);
    const tip = document.getElementById(`${boxId}_tooltip`);
    const hoverLine = document.getElementById(`${boxId}_hoverLine`);
    const svgEl = wrap ? wrap.querySelector('svg') : null;

    box.querySelectorAll('.curve-hover-col').forEach(col => {
      const idx = parseInt(col.dataset.fidx, 10);
      const showTip = (clientX, clientY) => {
        const p = pts[idx];
        if (!p || !tip || !wrap || !svgEl) return;
        const cx = xPos(idx);
        if (hoverLine) {
          hoverLine.setAttribute('x1', cx);
          hoverLine.setAttribute('x2', cx);
          hoverLine.setAttribute('visibility', 'visible');
        }
        const anomHere = anomalies.filter(a => a.toFrames === p.frames && state.curveVisibleAlgos[a.algoId]);
        tip.innerHTML = `
          <div style="font-weight:800; margin-bottom:4px; border-bottom:1px solid var(--border-soft); padding-bottom:3px;">${p.frames} Physical Frame${p.frames > 1 ? 's' : ''}</div>
          ${activeSeries.map(s => `<div style="display:flex; justify-content:space-between; gap:12px;"><span style="color:${s.color}; font-weight:700;">● ${s.label}</span><strong>${p[s.id]} faults</strong></div>`).join('')}
          ${anomHere.length ? `<div style="margin-top:4px; color:#dc2626; font-weight:800;">▲ Belady Anomaly (+${anomHere[0].delta} vs ${anomHere[0].fromFrames}F)</div>` : ''}
        `;
        tip.classList.remove('hidden');
        const wr = wrap.getBoundingClientRect();
        const leftPx = Math.min(wr.width - 190, Math.max(6, (cx / w) * svgEl.getBoundingClientRect().width + 10));
        const topPx = Math.max(6, (clientY ? (clientY - wr.top - 30) : 20));
        tip.style.left = `${leftPx}px`;
        tip.style.top = `${Math.min(Math.max(8, topPx), Math.max(12, wr.height - 130))}px`;
      };

      col.addEventListener('mouseenter', (e) => showTip(e.clientX, e.clientY));
      col.addEventListener('mousemove', (e) => showTip(e.clientX, e.clientY));
      col.addEventListener('click', (e) => showTip(e.clientX, e.clientY));
    });

    if (wrap) {
      wrap.addEventListener('mouseleave', () => {
        if (tip) tip.classList.add('hidden');
        if (hoverLine) hoverLine.setAttribute('visibility', 'hidden');
      });
    }

    if (insightBox) {
      insightBox.innerHTML = buildCurveInsightHtml(pts, anomalies, highlightFrames, activeSeries);
      if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(insightBox);
    }
  }

  function renderBeladyChart() {
    renderInteractiveFrameFaultGraph({
      boxId: 'beladyChartBox',
      insightId: 'beladyGraphInsightBox',
      pillId: 'beladyAnomalyPill',
      refs: state.beladyRefs,
      highlightFrames: [state.beladyFramesA, state.beladyFramesB]
    });
  }

  function renderBeladyTab() {
    document.getElementById('beladyStepPill').textContent = `Step: ${state.beladyStep + 1} / ${state.beladyRefs.length}`;
    document.getElementById('beladyPlayBtn').textContent = state.beladyTimer ? '⏸ Pause' : '▶ Play Sync';
    document.getElementById('beladyPrevBtn').disabled = state.beladyStep < 0;
    document.getElementById('beladyNextBtn').disabled = state.beladyStep >= state.beladyRefs.length - 1;

    const strip = document.getElementById('beladyRefStrip');
    const stA = state.beladyTraceA ? state.beladyTraceA.steps : [];
    const stB = state.beladyTraceB ? state.beladyTraceB.steps : [];
    strip.innerHTML = `<div class="ref-tokens-scroll">${state.beladyRefs.map((p, idx) => {
      let cls = '';
      let sub = `#${idx + 1}`;
      if (idx < state.beladyStep) {
        const aHit = stA[idx] && stA[idx].isHit;
        const bHit = stB[idx] && stB[idx].isHit;
        cls = (aHit && bHit) ? 'done-hit' : ((!aHit && !bHit) ? 'done-fault' : 'future-match');
        sub = `${aHit ? 'H' : 'F'}/${bHit ? 'H' : 'F'}`;
      } else if (idx === state.beladyStep) {
        cls = 'current';
        sub = 'NOW';
      }
      return `<button type="button" class="ref-token ${cls}" data-bstep="${idx}" title="Jump to Belady Step ${idx + 1}">${p}<small>${sub}</small></button>`;
    }).join('<span class="ref-arrow">&rarr;</span>')}</div>`;

    strip.querySelectorAll('[data-bstep]').forEach(btn => {
      btn.addEventListener('click', () => {
        stopBeladyPlay();
        state.beladyStep = parseInt(btn.dataset.bstep, 10);
        renderBeladyTab();
      });
    });

    renderBeladySideCard('beladyLeftCard', state.beladyTraceA, state.beladyFramesA, 'Left FIFO');
    renderBeladySideCard('beladyRightCard', state.beladyTraceB, state.beladyFramesB, 'Right FIFO');

    const fA = state.beladyTraceA.metrics.faults;
    const fB = state.beladyTraceB.metrics.faults;
    const banner = document.getElementById('beladyVerdictBanner');
    if (state.beladyFramesB > state.beladyFramesA && fB > fA) {
      const diff = fB - fA;
      banner.className = 'explanation-box fault';
      banner.innerHTML = `<strong>Belady's Anomaly Confirmed!</strong> Increasing frames from \\(\\mathbf{${state.beladyFramesA}}\\) to \\(\\mathbf{${state.beladyFramesB}}\\) <em>increased</em> FIFO page faults from \\(\\mathbf{${fA}}\\) to \\(\\mathbf{${fB}}\\) (\\(\\Delta F = +${diff}\\) extra ${diff === 1 ? 'fault' : 'faults'})!`;
    } else {
      banner.className = 'explanation-box hit';
      banner.innerHTML = `<strong>Result Summary:</strong> Left (\\(${state.beladyFramesA}\\) frames) = <strong>\\(${fA}\\) faults</strong> &nbsp;|&nbsp; Right (\\(${state.beladyFramesB}\\) frames) = <strong>\\(${fB}\\) faults</strong>. Try the classic preset <code>1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5</code> with \\(3\\) vs. \\(4\\) frames to observe \\(9\\) vs. \\(10\\) faults.`;
    }
    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(banner);
    renderBeladyChart();
  }

  /* ========================================================================
     TAB 3: SECOND CHANCE VS CLOCK SYNC
     ======================================================================== */
  function renderScClockTab() {
    const scTrace = E.runAlgorithm('secondChance', state.refs, state.frameCount);
    const clkTrace = E.runAlgorithm('clock', state.refs, state.frameCount);
    const stepIdx = Math.min(state.scStep, state.refs.length - 1);

    document.getElementById('scStepPill').textContent = `Step: ${stepIdx + 1} / ${state.refs.length}`;
    document.getElementById('scPlayBtn').textContent = state.scTimer ? '⏸ Pause' : '▶ Play Sync';
    document.getElementById('scPrevBtn').disabled = stepIdx < 0;
    document.getElementById('scNextBtn').disabled = stepIdx >= state.refs.length - 1;

    const scStepObj = stepIdx >= 0 ? scTrace.steps[stepIdx] : null;
    const clkStepObj = stepIdx >= 0 ? clkTrace.steps[stepIdx] : null;

    const left = document.getElementById('scLeftQueueCard');
    const q = scStepObj ? scStepObj.fifoQueueAfter : [];
    left.innerHTML = `
      <div class="stage-card-title">
        <span>Left: Second Chance Queue (${state.frameCount} Frames)</span>
        <span class="status-pill ${scStepObj ? (scStepObj.isHit ? 'green' : 'red') : ''}">${scStepObj ? (scStepObj.isHit ? 'HIT' : `FAULT (Victim: ${scStepObj.victim === null ? 'None' : scStepObj.victim})`) : 'Ready'}</span>
      </div>
      <div class="queue-strip" style="min-height:80px;">
        ${q.length ? q.map((item, idx) => `<div class="q-node ${idx === 0 && q.length === state.frameCount ? 'oldest' : ''}">P${item.page} <span class="meta-pill ${item.refBit ? 'r1' : 'r0'}">R=${item.refBit}</span></div>`).join('<span>&rarr;</span>') : '<span style="font-size:13px; color:var(--text-muted);">Queue empty (Step forward)</span>'}
      </div>
      <div style="margin-top:12px; font-size:13px;">
        <strong>Faults:</strong> ${scStepObj ? scStepObj.faultsSoFar : 0} / Total ${scTrace.metrics.faults} |
        <strong>Hits:</strong> ${scStepObj ? scStepObj.hitsSoFar : 0} / Total ${scTrace.metrics.hits}
      </div>
      <div class="explanation-box" style="margin-top:10px; font-size:13px;">
        ${scStepObj ? scStepObj.explanation : 'Press Next or Play to compare Second Chance queue shifting with Clock circular hand rotation.'}
      </div>
    `;

    const right = document.getElementById('scRightClockCard');
    right.innerHTML = `
      <div class="stage-card-title">
        <span>Right: Clock Circular Frames (${state.frameCount} Frames)</span>
        <span class="status-pill ${clkStepObj ? (clkStepObj.isHit ? 'green' : 'red') : ''}">${clkStepObj ? (clkStepObj.isHit ? 'HIT' : `FAULT (Victim: ${clkStepObj.victim === null ? 'None' : clkStepObj.victim})`) : 'Ready'}</span>
      </div>
      ${buildClockSvgHtml(clkStepObj, state.frameCount, 'Clock Circular Sync')}
      <div style="margin-top:6px; font-size:13px; text-align:center;">
        <strong>Faults:</strong> ${clkStepObj ? clkStepObj.faultsSoFar : 0} / Total ${clkTrace.metrics.faults} |
        <strong>Hits:</strong> ${clkStepObj ? clkStepObj.hitsSoFar : 0} / Total ${clkTrace.metrics.hits}
      </div>
    `;

    const identical = scTrace.metrics.faults === clkTrace.metrics.faults &&
      scTrace.steps.every((s, i) => s.victim === clkTrace.steps[i].victim);
    document.getElementById('scClockVerifyPill').textContent = identical
      ? `Identical Victims & Faults (${scTrace.metrics.faults})`
      : 'Check initial state';
  }

  /* ========================================================================
     TAB 4: COMPARE ALL 5 ALGORITHMS
     ======================================================================== */
  function renderCompareAllTab() {
    const cmp = E.compareAll(state.refs, state.frameCount);
    document.getElementById('compareInfoPill').textContent = `${state.refs.length} References · ${state.frameCount} Frames`;

    const tbl = document.getElementById('compareTable');
    const rows = E.ALGORITHMS.map(a => {
      const m = cmp[a.id].metrics;
      const dotColor = ALGO_COLOR_MAP[a.id] || 'var(--brand-primary)';
      return `
        <tr>
          <td style="text-align:left;"><span class="swatch-dot" style="background:${dotColor}; margin-right:6px; vertical-align:middle;"></span><strong>${a.fullName}</strong></td>
          <td style="color:var(--c-hit-bd); font-weight:700;">${m.hits}</td>
          <td style="color:var(--c-fault-bd); font-weight:700;">${m.faults}</td>
          <td>${m.replacements}</td>
          <td>${m.hitRatio.toFixed(3)} (${m.hitPercentage.toFixed(1)}%)</td>
          <td>${m.faultRatio.toFixed(3)} (${m.faultPercentage.toFixed(1)}%)</td>
          <td>${m.occupiedFrames}/${m.frameCount} (${m.occupancyPercentage.toFixed(0)}%)</td>
          <td><button type="button" class="btn btn-sm inspect-algo-btn" data-algo="${a.id}">Inspect &rarr;</button></td>
        </tr>
      `;
    }).join('');

    tbl.innerHTML = `
      <thead><tr><th style="text-align:left;">Algorithm</th><th>Hits (\\(H\\))</th><th>Faults (\\(F\\))</th><th>Replacements</th><th>Hit Ratio (\\(H/N\\))</th><th>Fault Ratio (\\(F/N\\))</th><th>Occupancy</th><th>Trace</th></tr></thead>
      <tbody>${rows}</tbody>
    `;
    if (window.VLabUI && window.VLabUI.renderMath) window.VLabUI.renderMath(tbl);

    tbl.querySelectorAll('.inspect-algo-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.algo = btn.dataset.algo;
        document.getElementById('algoSelect').value = state.algo;
        switchTab('main');
        recomputeMainTrace(true);
      });
    });

    // Dynamic Bar Charts
    const maxRefs = Math.max(1, state.refs.length);
    const countBox = document.getElementById('compareCountCharts');
    countBox.innerHTML = E.ALGORITHMS.map(a => {
      const m = cmp[a.id].metrics;
      const fW = (m.faults / maxRefs) * 100;
      const hW = (m.hits / maxRefs) * 100;
      return `
        <div style="margin-bottom:10px;" title="${a.fullName}: ${m.faults} Faults, ${m.hits} Hits (${m.faultPercentage.toFixed(1)}% Fault Rate)">
          <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700;">
            <span>${a.name}</span>
            <span>Faults: ${m.faults} | Hits: ${m.hits}</span>
          </div>
          <div class="progress-track" style="height:10px; margin-top:4px;">
            <div class="progress-fill" style="width:${fW.toFixed(1)}%; background:var(--c-fault-bd);"></div>
          </div>
          <div class="progress-track" style="height:8px; margin-top:3px;">
            <div class="progress-fill" style="width:${hW.toFixed(1)}%; background:var(--c-hit-bd);"></div>
          </div>
        </div>
      `;
    }).join('');

    const pctBox = document.getElementById('comparePctCharts');
    pctBox.innerHTML = E.ALGORITHMS.map(a => {
      const m = cmp[a.id].metrics;
      return `
        <div style="margin-bottom:10px;" title="${a.fullName}: Hit ${m.hitPercentage.toFixed(1)}%, Fault ${m.faultPercentage.toFixed(1)}%, Occupancy ${m.occupancyPercentage.toFixed(0)}%">
          <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700;">
            <span>${a.name}</span>
            <span>Hit: ${m.hitPercentage.toFixed(1)}% · Fault: ${m.faultPercentage.toFixed(1)}% · Occ: ${m.occupancyPercentage.toFixed(0)}%</span>
          </div>
          <div class="progress-track" style="height:12px; margin-top:4px; display:flex;">
            <div style="width:${m.hitPercentage.toFixed(1)}%; background:var(--c-hit-bd); height:100%;"></div>
            <div style="width:${m.faultPercentage.toFixed(1)}%; background:var(--c-fault-bd); height:100%;"></div>
          </div>
        </div>
      `;
    }).join('');

    const optF = cmp.optimal.metrics.faults;
    const fifoF = cmp.fifo.metrics.faults;
    const lruF = cmp.lru.metrics.faults;
    const clkF = cmp.clock.metrics.faults;
    document.getElementById('compareConclusionBox').innerHTML = `
      <strong>Analytical Interpretation:</strong> On this \\(N = ${state.refs.length}\\)-reference workload with \\(${state.frameCount}\\) frames,
      Optimal achieves the theoretical minimum of <strong>\\(${optF}\\) faults</strong>; LRU yields <strong>\\(${lruF}\\) faults</strong>;
      Second Chance &amp; Clock both yield <strong>\\(${clkF}\\) faults</strong>; and FIFO yields <strong>\\(${fifoF}\\) faults</strong>.
      ${lruF < fifoF ? `LRU produced fewer faults than FIFO here (\\(${lruF} < ${fifoF}\\)) due to temporal locality, though this does not guarantee LRU beats FIFO on every possible workload.` : `Notice how relative rankings depend directly on the workload's locality pattern and frame count.`}
    `;
    if (window.VLabUI && window.VLabUI.renderMath) {
      window.VLabUI.renderMath(document.getElementById('tabCompare'));
    }

    renderInteractiveFrameFaultGraph({
      boxId: 'compareCurveChartBox',
      insightId: 'compareGraphInsightBox',
      pillId: 'compareAnomalyPill',
      refs: state.refs,
      highlightFrames: [state.frameCount]
    });
  }

  /* ========================================================================
     TAB SWITCHING & EVENT BINDING
     ======================================================================== */
  function switchTab(tabId) {
    stopMainPlay();
    stopBeladyPlay();
    stopScPlay();
    state.activeTab = tabId;
    document.querySelectorAll('.mode-tab-btn').forEach(b => {
      const isAct = b.dataset.tab === tabId;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    const cfgCard = document.getElementById('mainConfigCard');
    if (cfgCard) cfgCard.classList.toggle('hidden', tabId === 'belady');
    document.getElementById('tabMain').classList.toggle('hidden', tabId !== 'main');
    document.getElementById('tabBelady').classList.toggle('hidden', tabId !== 'belady');
    document.getElementById('tabScClock').classList.toggle('hidden', tabId !== 'sc-clock');
    document.getElementById('tabCompare').classList.toggle('hidden', tabId !== 'compare');
    renderAll();
  }

  function renderAll() {
    renderTopBar();
    if (state.activeTab === 'main') {
      renderRefStrip();
      renderFramesAndIO();
      renderAlgoVisualizer();
      renderPlaybackAndExplanation();
      renderCheckpoint();
      renderMetrics();
      renderTraceTable();
    } else if (state.activeTab === 'belady') {
      renderBeladyTab();
    } else if (state.activeTab === 'sc-clock') {
      renderScClockTab();
    } else if (state.activeTab === 'compare') {
      renderCompareAllTab();
    }
  }

  function bindEvents() {
    const refInput = document.getElementById('refStringInput');
    const refErr = document.getElementById('refErrorMsg');
    const frameSel = document.getElementById('frameCountSelect');
    const customFrame = document.getElementById('customFrameInput');
    const algoSel = document.getElementById('algoSelect');
    const presetSel = document.getElementById('presetSelect');

    // Reference string live validation
    refInput.addEventListener('input', () => {
      const parsed = E.parseReferenceString(refInput.value);
      if (!parsed.valid) {
        refErr.textContent = parsed.error;
        refErr.classList.remove('hidden');
      } else {
        refErr.classList.add('hidden');
        state.refs = parsed.refs;
        state.scStep = -1;
        if (presetSel) presetSel.value = 'custom';
        recomputeMainTrace(true);
      }
    });

    document.getElementById('randomRefBtn').addEventListener('click', () => {
      const rnd = E.generateRandomRefs(14, 6);
      refInput.value = rnd.join(', ');
      refErr.classList.add('hidden');
      state.refs = rnd;
      state.scStep = -1;
      if (presetSel) presetSel.value = 'custom';
      recomputeMainTrace(true);
    });

    const frameErr = document.getElementById('frameErrorMsg');

    frameSel.addEventListener('change', () => {
      if (frameErr) frameErr.classList.add('hidden');
      if (frameSel.value === 'custom') {
        customFrame.classList.remove('hidden');
        const rawN = Number(customFrame.value);
        if (!Number.isInteger(rawN) || rawN < 1 || rawN > 10) {
          if (frameErr) {
            frameErr.textContent = 'Frame count must be an integer between 1 and 10.';
            frameErr.classList.remove('hidden');
          }
          return;
        }
        state.frameCount = rawN;
      } else {
        customFrame.classList.add('hidden');
        state.frameCount = parseInt(frameSel.value, 10);
      }
      state.scStep = -1;
      recomputeMainTrace(true);
    });

    customFrame.addEventListener('input', () => {
      const raw = customFrame.value.trim();
      const rawN = Number(raw);
      if (!raw || !Number.isInteger(rawN) || rawN < 1 || rawN > 10) {
        if (frameErr) {
          frameErr.textContent = 'Invalid frame count. Enter an integer from 1 to 10.';
          frameErr.classList.remove('hidden');
        }
        return;
      }
      if (frameErr) frameErr.classList.add('hidden');
      state.frameCount = rawN;
      state.scStep = -1;
      recomputeMainTrace(true);
    });

    algoSel.addEventListener('change', () => {
      if (algoSel.value === 'compareAll') {
        switchTab('compare');
        algoSel.value = state.algo;
        return;
      }
      state.algo = algoSel.value;
      if (state.activeTab === 'compare' || state.activeTab === 'belady') {
        switchTab('main');
      }
      recomputeMainTrace(true);
    });

    // Preset dropdown (Load Example)
    if (presetSel) {
      presetSel.addEventListener('change', () => {
        const key = presetSel.value;
        if (key === 'custom') {
          refInput.focus();
          return;
        }
        const p = E.PRESETS[key];
        if (!p) return;
        refInput.value = p.refs;
        refErr.classList.add('hidden');
        state.refs = E.parseReferenceString(p.refs).refs;
        state.frameCount = p.frames;
        frameSel.value = String(p.frames);
        customFrame.classList.add('hidden');
        if (key === 'belady') {
          state.algo = 'fifo';
          algoSel.value = 'fifo';
          state.beladyRefs = state.refs.slice();
          document.getElementById('beladyRefInput').value = p.refs;
          recomputeBelady(true);
        } else if (key === 'secondChance') {
          state.algo = 'secondChance';
          algoSel.value = 'secondChance';
        }
        state.scStep = -1;
        recomputeMainTrace(true);
      });
    }

    // Mode tabs
    document.querySelectorAll('.mode-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Playback controls (Main)
    const stepNext = () => {
      if (state.currentStep < state.refs.length - 1) {
        state.currentStep++;
        renderAll();
      } else {
        stopMainPlay();
        renderAll();
      }
    };

    document.getElementById('btnNext').addEventListener('click', () => { stopMainPlay(); stepNext(); });
    document.getElementById('btnPrev').addEventListener('click', () => {
      stopMainPlay();
      if (state.currentStep >= 0) {
        state.currentStep--;
        renderAll();
      }
    });
    document.getElementById('btnReset').addEventListener('click', () => {
      stopMainPlay();
      state.currentStep = -1;
      state.selectedFrame = null;
      renderAll();
    });
    document.getElementById('btnRunAll').addEventListener('click', () => {
      stopMainPlay();
      state.currentStep = state.refs.length - 1;
      renderAll();
    });
    document.getElementById('btnPlayPause').addEventListener('click', () => {
      if (state.playing) {
        stopMainPlay();
        renderAll();
        return;
      }
      if (state.currentStep >= state.refs.length - 1) state.currentStep = -1;
      state.playing = true;
      stepNext();
      state.timerId = setInterval(stepNext, getStepIntervalMs());
      renderAll();
    });

    // Speed buttons
    document.querySelectorAll('.speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.speed-btn').forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
        state.speed = parseFloat(btn.dataset.speed) || 1;
        updateAnimDurationCss();
        if (state.playing) {
          clearInterval(state.timerId);
          state.timerId = setInterval(stepNext, getStepIntervalMs());
        }
      });
    });

    document.getElementById('toggleMetaCol').addEventListener('change', (e) => {
      state.showMetaCol = e.target.checked;
      renderTraceTable();
    });

    // Belady controls
    const beladyInput = document.getElementById('beladyRefInput');
    const beladyFA = document.getElementById('beladyFrameA');
    const beladyFB = document.getElementById('beladyFrameB');
    const beladyErr = document.getElementById('beladyErrorMsg');
    const syncBeladyInputs = () => {
      const p = E.parseReferenceString(beladyInput.value);
      const nA = Number(beladyFA.value.trim());
      const nB = Number(beladyFB.value.trim());
      if (!p.valid) {
        if (beladyErr) { beladyErr.textContent = p.error; beladyErr.classList.remove('hidden'); }
        return;
      }
      if (!beladyFA.value.trim() || !Number.isInteger(nA) || nA < 1 || nA > 8 ||
          !beladyFB.value.trim() || !Number.isInteger(nB) || nB < 1 || nB > 8) {
        if (beladyErr) { beladyErr.textContent = 'Left and Right frame counts must be integers between 1 and 8.'; beladyErr.classList.remove('hidden'); }
        return;
      }
      if (beladyErr) beladyErr.classList.add('hidden');
      state.beladyRefs = p.refs;
      state.beladyFramesA = nA;
      state.beladyFramesB = nB;
      recomputeBelady(true);
    };
    window.addEventListener('pagehide', () => {
      stopMainPlay();
      stopBeladyPlay();
      stopScPlay();
    });
    beladyInput.addEventListener('input', syncBeladyInputs);
    beladyFA.addEventListener('input', syncBeladyInputs);
    beladyFB.addEventListener('input', syncBeladyInputs);

    const stepBelady = () => {
      if (state.beladyStep < state.beladyRefs.length - 1) {
        state.beladyStep++;
        renderBeladyTab();
      } else {
        stopBeladyPlay();
        renderBeladyTab();
      }
    };
    document.getElementById('beladyNextBtn').addEventListener('click', () => { stopBeladyPlay(); stepBelady(); });
    document.getElementById('beladyPrevBtn').addEventListener('click', () => {
      stopBeladyPlay();
      if (state.beladyStep >= 0) { state.beladyStep--; renderBeladyTab(); }
    });
    document.getElementById('beladyResetBtn').addEventListener('click', () => { stopBeladyPlay(); state.beladyStep = -1; renderBeladyTab(); });
    document.getElementById('beladyRunAllBtn').addEventListener('click', () => { stopBeladyPlay(); state.beladyStep = state.beladyRefs.length - 1; renderBeladyTab(); });
    document.getElementById('beladyPlayBtn').addEventListener('click', () => {
      if (state.beladyTimer) { stopBeladyPlay(); renderBeladyTab(); return; }
      if (state.beladyStep >= state.beladyRefs.length - 1) state.beladyStep = -1;
      stepBelady();
      state.beladyTimer = setInterval(stepBelady, getStepIntervalMs());
      renderBeladyTab();
    });
    document.getElementById('beladyRestorePresetBtn').addEventListener('click', () => {
      beladyInput.value = E.PRESETS.belady.refs;
      beladyFA.value = 3;
      beladyFB.value = 4;
      syncBeladyInputs();
    });

    // Second Chance vs Clock controls
    const stepSc = () => {
      if (state.scStep < state.refs.length - 1) {
        state.scStep++;
        renderScClockTab();
      } else {
        stopScPlay();
        renderScClockTab();
      }
    };
    document.getElementById('scNextBtn').addEventListener('click', () => { stopScPlay(); stepSc(); });
    document.getElementById('scPrevBtn').addEventListener('click', () => {
      stopScPlay();
      if (state.scStep >= 0) { state.scStep--; renderScClockTab(); }
    });
    document.getElementById('scResetBtn').addEventListener('click', () => { stopScPlay(); state.scStep = -1; renderScClockTab(); });
    document.getElementById('scRunAllBtn').addEventListener('click', () => { stopScPlay(); state.scStep = state.refs.length - 1; renderScClockTab(); });
    document.getElementById('scPlayBtn').addEventListener('click', () => {
      if (state.scTimer) { stopScPlay(); renderScClockTab(); return; }
      if (state.scStep >= state.refs.length - 1) state.scStep = -1;
      stepSc();
      state.scTimer = setInterval(stepSc, getStepIntervalMs());
      renderScClockTab();
    });
    document.getElementById('scLoadExampleBtn').addEventListener('click', () => {
      const p = E.PRESETS.secondChance;
      refInput.value = p.refs;
      state.refs = E.parseReferenceString(p.refs).refs;
      state.frameCount = p.frames;
      frameSel.value = String(p.frames);
      state.scStep = -1;
      recomputeMainTrace(true);
    });
  }

  function applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const presetKey = params.get('preset');
    const algoKey = params.get('algo');
    const tabKey = params.get('tab');

    if (presetKey && E.PRESETS[presetKey]) {
      const p = E.PRESETS[presetKey];
      document.getElementById('refStringInput').value = p.refs;
      state.refs = E.parseReferenceString(p.refs).refs;
      state.frameCount = p.frames;
      document.getElementById('frameCountSelect').value = String(p.frames);
      state.algo = p.algo;
      document.getElementById('algoSelect').value = p.algo;
      document.getElementById('presetNote').textContent = p.note;
      document.querySelectorAll('.preset-chip').forEach(c => {
        c.classList.toggle('active', c.dataset.preset === presetKey);
      });
    }
    if (algoKey && E.ALGORITHMS.some(a => a.id === algoKey)) {
      state.algo = algoKey;
      document.getElementById('algoSelect').value = algoKey;
    }
    if (tabKey && ['main', 'belady', 'sc-clock', 'compare'].includes(tabKey)) {
      state.activeTab = tabKey;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    updateAnimDurationCss();
    bindEvents();
    applyQueryParams();
    state.beladyTraceA = E.runAlgorithm('fifo', state.beladyRefs, state.beladyFramesA);
    state.beladyTraceB = E.runAlgorithm('fifo', state.beladyRefs, state.beladyFramesB);
    switchTab(state.activeTab);
    recomputeMainTrace(true);
    const stepParam = parseInt(new URLSearchParams(window.location.search).get('step'), 10);
    if (!Number.isNaN(stepParam) && stepParam >= 0 && stepParam < state.refs.length) {
      state.currentStep = stepParam;
      state.scStep = stepParam;
      state.beladyStep = Math.min(stepParam, state.beladyRefs.length - 1);
      renderAll();
    }
  });
})();
