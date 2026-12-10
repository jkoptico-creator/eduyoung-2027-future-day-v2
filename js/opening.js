/* EduYoung Future Day v2 · opening sequence: "07:40, on the way to the first class" (WAAPI, no library)
   Three panels of one route strip trade places — the crossing, George Street, the campus — so the
   composition itself changes: the open panel narrows into a "passed" panel on the left while the next
   one opens. The caption stays anchored bottom-left; only its step text swaps. At the end the caption
   grows upward into a fragment of the plan (start month, two cities, the next thing to confirm).
   Total 4.5 s, then still. Frame 0 is a finished composition; the question box works from frame 0.
   Any pointer, key, wheel, touch, scroll or focus jumps to the end state (plain CSS).
   Reduced motion: never plays; the end state is the composed still. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var route = d.getElementById('route');
  if (!route || !route.animate) { root.classList.remove('seq'); return; }
  var P = Array.prototype.slice.call(route.querySelectorAll('.route__p'));
  var block = route.querySelector('.slip__block'), stepEl = d.getElementById('slipStep');
  var dots = Array.prototype.slice.call(route.querySelectorAll('.slip__dots i'));
  var replay = d.getElementById('replay');
  var RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var STEPS = ['페리로 하버 건너기', '조지 스트리트 지나기', '캠퍼스 도착'];

  // The three states of the strip, as CSS (same strings as v2.css so the end state is exact)
  var s = 'var(--s)', g = 'var(--g)';
  var CLIP = [
    ['inset(0 calc(2 * ' + s + ' + 2 * ' + g + ') 0 0)', 'inset(0 calc(' + s + ' + ' + g + ') 0 calc(100% - 2 * ' + s + ' - ' + g + '))', 'inset(0 0 0 calc(100% - ' + s + '))'],
    ['inset(0 calc(100% - ' + s + ') 0 0)', 'inset(0 calc(' + s + ' + ' + g + ') 0 calc(' + s + ' + ' + g + '))', 'inset(0 0 0 calc(100% - ' + s + '))'],
    ['inset(0 calc(100% - ' + s + ') 0 0)', 'inset(0 calc(100% - 2 * ' + s + ' - ' + g + ') 0 calc(' + s + ' + ' + g + '))', 'inset(0 0 0 calc(2 * ' + s + ' + 2 * ' + g + '))']
  ];
  // translate of each panel's image so its subject is centred in the panel (centre of panel − 50%)
  var TX = [
    ['translateX(calc(-1 * ' + s + ' - ' + g + '))', 'translateX(calc(50% - 1.5 * ' + s + ' - ' + g + '))', 'translateX(calc(50% - ' + s + ' / 2))'],
    ['translateX(calc(' + s + ' / 2 - 50%))', 'translateX(0px)', 'translateX(calc(50% - ' + s + ' / 2))'],
    ['translateX(calc(' + s + ' / 2 - 50%))', 'translateX(calc(1.5 * ' + s + ' + ' + g + ' - 50%))', 'translateX(calc(' + s + ' + ' + g + '))']
  ];
  // timeline (ms)
  var T = 4500, C1 = 1500, C1e = 2150, C2 = 2950, C2e = 3600, R0 = 3750, R1 = 4250;
  var EASE = 'cubic-bezier(0.65, 0, 0.35, 1)', OUT = 'cubic-bezier(0.2, 0, 0, 1)';
  var anims = [], timers = [], playing = false, ended = false;
  window.EYOpening = { playing: function () { return playing; }, finish: finish, play: play };

  function setStep(i) {
    if (stepEl) stepEl.textContent = STEPS[i];
    dots.forEach(function (el, k) { el.classList.toggle('on', k === i); });
  }
  function o(ms) { return ms / T; }

  function play() {
    if (RM.matches) return;
    stop(true);
    root.classList.add('seq');
    playing = true;
    if (replay) replay.hidden = true;
    setStep(0);
    P.forEach(function (p, i) {
      var m = p.querySelector('.route__m'), img = p.querySelector('img');
      anims.push(p.animate([
        { clipPath: CLIP[0][i], offset: 0 }, { clipPath: CLIP[0][i], offset: o(C1), easing: EASE },
        { clipPath: CLIP[1][i], offset: o(C1e) }, { clipPath: CLIP[1][i], offset: o(C2), easing: EASE },
        { clipPath: CLIP[2][i], offset: o(C2e) }, { clipPath: CLIP[2][i], offset: 1 }
      ], { duration: T, fill: 'both' }));
      anims.push(m.animate([
        { transform: TX[0][i], offset: 0 }, { transform: TX[0][i], offset: o(C1), easing: EASE },
        { transform: TX[1][i], offset: o(C1e) }, { transform: TX[1][i], offset: o(C2), easing: EASE },
        { transform: TX[2][i], offset: o(C2e) }, { transform: TX[2][i], offset: 1 }
      ], { duration: T, fill: 'both' }));
    });
    // inside the open panel: a slow push, and the ferry keeps crossing (image drifts right)
    var im = P.map(function (p) { return p.querySelector('img'); });
    anims.push(im[0].animate([{ transform: 'translateX(-2.5%) scale(1.1)' }, { transform: 'translateX(0) scale(1)' }], { duration: C1e, easing: OUT, fill: 'both' }));
    anims.push(im[1].animate([{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: C2e - C1 + 400, delay: C1, easing: OUT, fill: 'both' }));
    anims.push(im[2].animate([{ transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: T - C2 + 300, delay: C2, easing: OUT, fill: 'both' }));
    // the caption becomes an entry of a plan: the plan fragment rises out of it
    if (block) anims.push(block.animate([{ clipPath: 'inset(calc(100% - var(--tab-h)) 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: R1 - R0, delay: R0, easing: OUT, fill: 'both' }));
    timers.push(setTimeout(function () { setStep(1); }, C1 + 320));
    timers.push(setTimeout(function () { setStep(2); }, C2 + 320));
    var last = anims[0];
    last.finished.then(function () { if (playing) finish(); }, function () {});
    try { sessionStorage.setItem('eyfd27v2:opening', '1'); } catch (e) {}
  }

  function stop(silent) {
    timers.forEach(clearTimeout); timers = [];
    anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
    anims = [];
    if (!silent) root.classList.remove('seq');
  }
  // Jump to the end state: the plain CSS composition
  function finish() {
    var was = playing || root.classList.contains('seq');
    playing = false;
    stop(false);
    setStep(2);
    if (replay && was && !RM.matches) replay.hidden = false;
  }

  // Input wins over motion, at once
  var EVTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focusin'];
  function onInput(e) {
    if (!playing && !root.classList.contains('seq')) return;
    if (e && e.target === replay) return;
    ended = true;
    finish();
  }
  EVTS.forEach(function (t) { d.addEventListener(t, onInput, { passive: true, capture: true }); });
  window.addEventListener('scroll', function () { if (playing && window.scrollY > 4) finish(); }, { passive: true });
  if (replay) replay.addEventListener('click', function () { ended = false; play(); });
  if (RM.addEventListener) RM.addEventListener('change', function () { if (RM.matches) finish(); });

  if (root.classList.contains('seq')) {
    setStep(0);
    // wait for the three images so a cut never waits on the network; never longer than 3 s (slow network → the composed still)
    var imgs = P.map(function (p) { return p.querySelector('img'); });
    var ready = Promise.all(imgs.map(function (im) { return im.decode ? im.decode().catch(function () {}) : Promise.resolve(); }));
    var started = false;
    var go = function () { if (started || ended) return; started = true; if (root.classList.contains('seq')) play(); };
    ready.then(go);
    setTimeout(function () { if (!started) { started = true; finish(); } }, 3000);
  } else {
    setStep(2);
  }
})();
