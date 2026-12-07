/* Shared robot face for the Room and Cinder pages. */
(function () {
  const BLINK_MIN_MS = 3000;
  const BLINK_MAX_MS = 6000;
  const BLINK_DOUBLE_CHANCE = 0.17;
  const BLINK_CLOSE_MS = 180;
  const BLINK_FIRST_MS = 1500;
  const BLINK_DOUBLE_GAP_MS = 120;
  const DEBUG = false;
  // DEV ONLY, remove before release: ?blink=fast shortens the random blink delay.
  const fastBlinkPreview = new URLSearchParams(location.search).get('blink') === 'fast';
  const blinkMinMs = fastBlinkPreview ? 600 : BLINK_MIN_MS;
  const blinkMaxMs = fastBlinkPreview ? 1200 : BLINK_MAX_MS;
  const names = ['idle', 'focus', 'paused', 'happy', 'thinking', 'concerned', 'proud', 'warning', 'flat', 'coffee', 'tick'];
  function mount(host, expression, options = {}) {
    const showDots = options.showDots !== false;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('class', 'ft-robot-face');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Robot teacher');
    svg.style.setProperty('--rf-blink-duration', `${BLINK_CLOSE_MS}ms`);
    const cupMap = [
      '.########...',
      '.#......####',
      '.########..#',
      '.########..#',
      '.###########',
      '.########...',
      '..######....',
      '............',
      '##########..',
    ];
    const pixels = cupMap.flatMap((row, y) => [...row].flatMap((pixel, x) => pixel === '#' ? [`<rect x="${32 + x * 3}" y="${39 + y * 3}" width="3" height="3"/>`] : [])).join('');
    const tickMap = [
      '..........##',
      '.........##.',
      '........##..',
      '##.....##...',
      '###...##....',
      '.######.....',
      '..####......',
      '...##.......',
    ];
    const tickPixels = tickMap.flatMap((row, y) => [...row].flatMap((pixel, x) => {
      if (pixel !== '#') return [];
      const shortStroke = (y === 3 && x <= 1) || (y === 4 && x <= 2) || (y === 5 && x >= 1 && x <= 5) || (y === 6 && x >= 2 && x <= 5) || (y === 7 && x >= 3 && x <= 4);
      return [{ x: 32 + x * 3, y: 38 + y * 3, shortStroke }];
    }));
    tickPixels.sort((a, b) => a.shortStroke === b.shortStroke
      ? (a.shortStroke ? a.y - b.y : b.y - a.y) || a.x - b.x
      : a.shortStroke ? -1 : 1);
    const tickRects = tickPixels.map((pixel, order) => {
      return `<rect class="rf-tick-pixel" x="${pixel.x}" y="${pixel.y}" width="3" height="3" style="--tick-delay:${100 + order * 8}ms"/>`;
    }).join('');
    const loadingDots = showDots ? '<g class="rf-loading-dots" aria-hidden="true"><circle class="rf-loading-dot" cx="42" cy="72" r="2.5"/><circle class="rf-loading-dot" cx="50" cy="72" r="2.5"/><circle class="rf-loading-dot" cx="58" cy="72" r="2.5"/></g>' : '';
    svg.innerHTML = `<rect class="rf-shell" x="4" y="4" width="92" height="92" rx="27"/><rect class="rf-screen" x="13" y="17" width="74" height="66" rx="20"/>${loadingDots}<g class="rf-face-content rf-content-focus"><g class="rf-eyes-open"><path class="rf-pixel-eye rf-blink-eye" d="M30 41h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3z"/><path class="rf-pixel-eye rf-blink-eye" d="M61 41h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3z"/></g></g><g class="rf-face-content rf-content-flat"><path class="rf-flat-eye left" d="M27 48h18"/><path class="rf-flat-eye right" d="M55 48h18"/><text class="rf-sleep-z" x="67" y="38">z</text></g><g class="rf-face-content rf-content-coffee"><path class="rf-steam steam-one" d="M45 38q-3-3 0-6t0-6"/><path class="rf-steam steam-two" d="M52 37q3-3 0-6t0-6"/><path class="rf-steam steam-three" d="M58 38q-3-3 0-6t0-6"/><g class="rf-cup-pixels" shape-rendering="crispEdges">${pixels}</g></g><g class="rf-face-content rf-content-tick"><g class="rf-tick-mark" shape-rendering="crispEdges">${tickRects}</g></g><g class="rf-face-content rf-content-paused"><path class="rf-flat-eye left" d="M27 48h18"/><path class="rf-flat-eye right" d="M55 48h18"/></g><g class="rf-face-content rf-content-happy"><path class="rf-pixel-eye" d="M29 48h4v-3h4v3h3v8h-3v3h-8v-3h-3v-5h3zm31 0h4v-3h4v3h3v8h-3v3h-8v-3h-3v-5h3z"/></g><g class="rf-face-content rf-content-proud"><path class="rf-pixel-eye" d="M30 41h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3zm31 0h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3z"/></g><g class="rf-face-content rf-content-thinking"><path class="rf-pixel-eye" d="M30 41h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3zm31 0h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3z"/><text class="rf-thought" x="67" y="36">?</text></g><g class="rf-face-content rf-content-concerned"><path class="rf-flat-eye left" d="m27 50 18-4"/><path class="rf-flat-eye right" d="m55 46 18 4"/></g><g class="rf-face-content rf-content-warning"><path class="rf-pixel-eye" d="M29 48h4v-3h4v3h3v8h-3v3h-8v-3h-3v-5h3zm31 0h4v-3h4v3h3v8h-3v3h-8v-3h-3v-5h3z"/></g><g class="rf-face-content rf-content-idle"><path class="rf-pixel-eye rf-blink-eye" d="M30 41h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3z"/><path class="rf-pixel-eye rf-blink-eye" d="M61 41h3v-3h3v3h3v14h-3v3h-6v-3h-3V44h3z"/></g>`;
    host.replaceChildren(svg);
    let transitionTimer;
    let blinkTimer = null;
    let loadingTimer = null;
    let loadingMode = 'off';
    let currentExpression;
    let transitioning = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function canBlink() {
      if (!svg.isConnected || document.hidden || reducedMotion.matches || !['focus', 'idle'].includes(currentExpression)) return false;
      for (let node = svg; node && node.nodeType === 1; node = node.parentElement) {
        if (node.hidden) return false;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
      }
      return true;
    }
    function clearBlink() {
      if (blinkTimer !== null) window.clearTimeout(blinkTimer);
      blinkTimer = null;
      svg.classList.remove('rf-blinking');
    }
    function scheduleBlink(delay) {
      clearBlink();
      if (transitioning || !canBlink()) return;
      blinkTimer = window.setTimeout(() => {
        blinkTimer = null;
        playBlink(true);
      }, delay);
    }
    function scheduleNextBlink() {
      scheduleBlink(blinkMinMs + Math.random() * (blinkMaxMs - blinkMinMs));
    }
    function playBlink(allowDouble) {
      if (transitioning || !canBlink()) { clearBlink(); return; }
      svg.classList.remove('rf-blinking');
      void svg.getBoundingClientRect();
      svg.classList.add('rf-blinking');
      const doubleBlink = allowDouble && Math.random() < BLINK_DOUBLE_CHANCE;
      blinkTimer = window.setTimeout(() => {
        blinkTimer = null;
        svg.classList.remove('rf-blinking');
        if (doubleBlink) {
          blinkTimer = window.setTimeout(() => { blinkTimer = null; playBlink(false); }, BLINK_DOUBLE_GAP_MS);
        } else scheduleNextBlink();
      }, BLINK_CLOSE_MS);
    }
    function resumeBlinking() {
      if (!transitioning && ['focus', 'idle'].includes(currentExpression) && canBlink() && blinkTimer === null) scheduleBlink(BLINK_FIRST_MS);
    }
    function syncVisibility() {
      if (canBlink()) resumeBlinking();
      else clearBlink();
    }
    const visibilityObserver = new MutationObserver(syncVisibility);
    for (let node = host; node && node.nodeType === 1; node = node.parentElement) {
      visibilityObserver.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    const onVisibilityChange = () => syncVisibility();
    const onMotionChange = () => syncVisibility();
    const onUnload = () => { clearBlink(); clearTimeout(transitionTimer); clearTimeout(loadingTimer); visibilityObserver.disconnect(); };
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener?.('change', onMotionChange);
    window.addEventListener('beforeunload', onUnload, { once: true });
    function setLoading(mode, reason = 'timer', options = {}) {
      if (!showDots) {
        clearTimeout(loadingTimer);
        loadingTimer = null;
        loadingMode = 'off';
        return;
      }
      const requestedMode = ['on', 'boot'].includes(mode) ? mode : 'off';
      if (requestedMode === 'off' && options.instant) {
        clearTimeout(loadingTimer);
        loadingTimer = null;
        loadingMode = 'off';
        svg.classList.remove('rf-loading-off', 'rf-loading-on', 'rf-loading-boot', 'rf-loading-out');
        svg.classList.add('rf-loading-off');
        if (DEBUG) console.log('[robot] dots ->', 'off', reason);
        return;
      }
      if (requestedMode === loadingMode && requestedMode !== 'boot') return;
      if (requestedMode === 'off' && loadingMode === 'off') return;
      if (requestedMode === 'off' && loadingMode === 'out') return;
      clearTimeout(loadingTimer);
      loadingTimer = null;
      if (requestedMode === 'off' && (loadingMode === 'on' || loadingMode === 'boot')) {
        loadingMode = 'out';
        svg.classList.remove('rf-loading-off', 'rf-loading-on', 'rf-loading-boot', 'rf-loading-out');
        svg.classList.add('rf-loading-out');
        if (DEBUG) console.log('[robot] dots ->', 'off', reason);
        loadingTimer = window.setTimeout(() => {
          loadingTimer = null;
          if (loadingMode === 'out') {
            loadingMode = 'off';
            svg.classList.remove('rf-loading-out');
            svg.classList.add('rf-loading-off');
          }
        }, reducedMotion.matches ? 300 : 200);
        return;
      }
      const nextMode = requestedMode === 'boot' && reducedMotion.matches ? 'on' : requestedMode;
      loadingMode = nextMode;
      svg.classList.remove('rf-loading-off', 'rf-loading-on', 'rf-loading-boot', 'rf-loading-out');
      svg.classList.add(`rf-loading-${nextMode}`);
      if (DEBUG) console.log('[robot] dots ->', nextMode === 'off' ? 'off' : 'on', reason);
      if (nextMode === 'boot') {
        loadingTimer = window.setTimeout(() => {
          loadingTimer = null;
          if (loadingMode === 'boot') setLoading('on', 'kick-off-finished');
        }, 1500);
      }
    }
    setLoading('off', 'initial');
    function setExpression(value, options = {}) {
      const state = names.includes(value) ? value : 'idle';
      if (state === 'tick' && options.animate === false) svg.dataset.tickHold = 'true';
      else delete svg.dataset.tickHold;
      if (currentExpression === state) return;
      if (loadingMode === 'boot') setLoading('on', 'expression-changed');
      clearBlink();
      currentExpression = state;
      clearTimeout(transitionTimer);
      if (!svg.dataset.expression) {
        svg.dataset.expression = state;
        svg.setAttribute('aria-label', 'Robot face: ' + state);
        transitioning = false;
        resumeBlinking();
        return;
      }
      transitioning = true;
      svg.classList.add('is-transitioning');
      transitionTimer = setTimeout(() => {
        svg.dataset.expression = state;
        svg.setAttribute('aria-label', 'Robot face: ' + state);
        requestAnimationFrame(() => {
          svg.classList.remove('is-transitioning');
          transitioning = false;
          resumeBlinking();
        });
      }, 120);
    }
    setExpression(expression || host.dataset.expression || 'idle');
    function destroy() {
      onUnload();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener?.('change', onMotionChange);
      window.removeEventListener('beforeunload', onUnload);
    }
    return { element: svg, setExpression, setLoading, destroy };
  }
  window.FlameTechRobotFace = { mount };
  document.querySelectorAll('[data-robot-face]').forEach((host) => { host.robotFace = mount(host, host.dataset.expression); });
})();
