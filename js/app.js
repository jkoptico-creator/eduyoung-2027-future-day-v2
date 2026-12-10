/* EduYoung future-day · app.js
   Moment 2: the question visibly becomes a plan (shared-element move of the student's own words).
   Moment 3: the itinerary (prep → departure → arrival week → settling in → next), saved before any contact.
   Consultant step: the issue, what the consultant checks, per-item share switches (all off), honest status. */
(function () {
  'use strict';
  var E = window.EYEngine, d = document;
  if (!E) return;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var store = E.store('plan');
  var L = E.labels;

  var S = { question: '', profile: null, plan: null, diff: {}, edited: null, firstSet: false, reply: null, lastAsk: null, followText: '', questionsForAdviser: [], shares: {}, prepared: false, savedAt: null, scopeAnswer: null, editing: null };

  // ------------------------------------------------------------ helpers
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function josa(w, a, b) { return E.josa(w, a, b); }
  function fmtTime(iso) {
    var t = new Date(iso); var h = t.getHours(), m = t.getMinutes();
    return (t.getMonth() + 1) + '월 ' + t.getDate() + '일 ' + (h < 12 ? '오전 ' : '오후 ') + (h % 12 === 0 ? 12 : h % 12) + ':' + (m < 10 ? '0' : '') + m;
  }
  function todayKo() { var t = E.today(); return t.getFullYear() + '년 ' + (t.getMonth() + 1) + '월 ' + t.getDate() + '일'; }
  // A displayed value with its change mark (MOTION.md §7): swap instantly, keep the previous value struck through.
  function V(k, text, opt) {
    opt = opt || {};
    var df = S.diff[k];
    if (df && df.prev != null && df.prev !== df.next && df.prev !== '—') {
      return '<span class="chg" data-k="' + esc(k) + '"><del class="was">' + esc(df.prev) + '</del><span class="now">' + esc(text) + '</span><span class="lbl">' + (opt.edited ? '바꿈' : '바뀜') + '</span></span>';
    }
    if (df && (df.added || df.prev === '—')) return '<span class="chg" data-k="' + esc(k) + '">' + esc(text) + (/:when$|:note$/.test(k) ? '' : '<span class="lbl lbl--new">새로 추가</span>') + '</span>';
    return '<span data-k="' + esc(k) + '">' + esc(text) + '</span>';
  }
  function PV(k, text) { return '<span data-k="' + esc(k) + '">' + esc(text) + '</span>'; }
  function lastChgHTML() {
    if (!S.lastChange) return '';
    return '<p class="lastchg"><span><b>최근 바뀐 조건</b> · ' + esc(S.lastChange.what + ' · ' + S.lastChange.prev + ' → ' + S.lastChange.next) + '</span><button type="button" data-dismiss-chg>닫기</button></p>';
  }
  function bindLastChg(root) { $$('[data-dismiss-chg]', root).forEach(function (b) { b.addEventListener('click', function () { S.lastChange = null; renderIti(); renderConsult(); var h = $('#itiH'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }); }); }
  function chk(t) { return t ? ' <span class="chk">' + esc(t) + '</span>' : ''; }
  // Split a note ending with "· 학교 확인 필요" into text + check mark
  function splitCheck(note) {
    var m = String(note || '').match(/^(.*?)\s*·\s*(학교 확인 필요|.*확인 필요)$/);
    return m ? { text: m[1], check: m[2] } : { text: note || '', check: '' };
  }

  // ------------------------------------------------------------ composer (hero)
  var form = $('#ask'), ta = $('#q'), err = $('#askErr');
  function grow(el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 240) + 'px'; }
  ta.addEventListener('input', function () { grow(ta); if (!err.hidden && ta.value.trim()) err.hidden = true; });
  ta.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : submitHero(e); }
  });
  form.addEventListener('submit', submitHero);
  function keepComposerVisible() {
    var h = window.visualViewport ? visualViewport.height : window.innerHeight;
    if (h > 640) return;
    var r = form.getBoundingClientRect(), top = window.visualViewport ? visualViewport.offsetTop : 0;
    if (r.top < top + 8 || r.bottom > top + h - 8) form.scrollIntoView({ block: 'center' });
  }
  ta.addEventListener('focus', function () { setTimeout(keepComposerVisible, 60); setTimeout(keepComposerVisible, 360); });
  if (window.visualViewport) visualViewport.addEventListener('resize', function () { if (d.activeElement === ta) keepComposerVisible(); });
  $$('[data-eg]').forEach(function (b) {
    b.addEventListener('click', function () { ta.value = b.textContent.trim(); grow(ta); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
  });
  function submitHero(e) {
    if (e) e.preventDefault();
    var text = ta.value.trim();
    if (!text) { err.hidden = false; ta.focus(); return; }
    finishFlights();
    if (window.EYOpening) window.EYOpening.finish();
    startQuestion(text, { fly: true });
  }

  // ------------------------------------------------------------ question → plan
  function startQuestion(text, opt) {
    var r = E.respond(text, {});
    S.question = text; S.profile = r.profile; S.reply = r; S.lastAsk = r.ask ? r.ask.key : null;
    S.questionsForAdviser = r.questionsForAdviser || []; S.followText = '';
    S.plan = E.buildPlan(S.profile); S.diff = {}; S.edited = null; S.firstSet = true; S.scopeAnswer = null;
    // v2: the student's own conditions start switched on (nothing leaves the device until they send it); the full plan and extra notes start off
    S.shares = { priority: true, question: true, cities: true, field: true, start: true, budget: true, english: true, child: true, accompany: true }; S.prepared = false; S.editing = null; S.lastChange = null;
    renderAll();
    $('#plan').hidden = false;
    var hasPlan = !!S.plan.start;
    $('#itinerary').hidden = !hasPlan;
    try { if (location.hash !== '#plan') history.pushState({ v: 'plan' }, '', '#plan'); } catch (x) {}
    $('#quote').scrollIntoView({ block: 'start', behavior: 'auto' });
    var focusEl = $('#quote .q__label');
    if (focusEl) focusEl.focus({ preventScroll: true });
    if (opt && opt.fly && !RM.matches) requestAnimationFrame(function () { requestAnimationFrame(fly); });
    else revealPending();
  }

  function respondFollow(text) {
    var prevProfile = S.profile;
    var r = E.respond(text, { profile: S.profile, questionsForAdviser: S.questionsForAdviser, lastAsk: S.lastAsk });
    S.reply = r; S.lastAsk = r.ask ? r.ask.key : null; S.questionsForAdviser = r.questionsForAdviser || [];
    S.followText = text;
    var editedKeys = r.changed.filter(function (k) { return k !== 'compare'; });
    commit(r.profile, { edited: editedKeys[0] ? mapEditKey(editedKeys[0]) : null, prevProfile: prevProfile, scope: r.changed.indexOf('budget') > -1 && prevProfile && prevProfile.budget && !prevProfile.budget.scope && r.profile.budget && r.profile.budget.scope });
  }
  function mapEditKey(k) { return { cities: 'cities', city: 'cities', field: 'field', start: 'start', budget: 'budget', english: 'english' }[k] || k; }

  function commit(profile, opt) {
    opt = opt || {};
    finishFlights();
    var prev = S.plan;
    S.profile = profile;
    S.plan = E.buildPlan(profile);
    S.diff = E.diffPlans(prev, S.plan);
    var LABEL = { cities: '도시', field: '분야', start: '시작', budget: '예산', english: '영어' };
    var fk = opt.scope ? 'fact:budgetScope' : ({ cities: 'fact:cities', field: 'fact:field', start: 'fact:start', budget: (S.diff['fact:budget'] ? 'fact:budget' : 'fact:budgetScope'), english: 'fact:english' })[opt.edited];
    if (fk && S.diff[fk] && S.diff[fk].prev != null && S.diff[fk].prev !== '—' && !/\?$/.test(S.diff[fk].prev)) S.lastChange = { what: opt.scope ? '예산 범위' : LABEL[opt.edited], prev: S.diff[fk].prev, next: S.diff[fk].next };
    S.edited = opt.edited || null;
    S.firstSet = false;
    if (opt.scope) S.scopeAnswer = profile.budget.scope;
    if (S.prepared) S.prepared = 'stale';
    renderAll();
    $('#itinerary').hidden = !S.plan.start;
    // count plan items, not raw values (one prep row = one item, one comparison row = one item)
    var seen = {};
    Object.keys(S.diff).forEach(function (k) {
      if (k === 'title' || k === 'issue' || /^fact:(cities|field)$/.test(k) || /^city:/.test(k)) return;
      var g = k.split(':'); seen[g[0] === 'fact' ? k : g.slice(0, 2).join(':')] = 1;
    });
    var n = Object.keys(seen).length;
    var what = { cities: '도시', field: '분야', start: '시작 시기', budget: '예산', english: '영어 상태' }[S.edited] || (opt.scope ? '예산 범위' : '조건');
    if (opt.scope) what = '예산 범위';
    var newVal = { cities: S.plan.facts.cities, field: S.plan.facts.field, start: S.plan.facts.start, budget: S.plan.facts.budget.replace(/^첫해 /, '') + ' · ' + S.plan.facts.budgetScope, english: S.plan.facts.english }[S.edited];
    if (opt.scope) newVal = S.plan.facts.budgetScope;
    var msg = n ? what + josa(what, '을', '를') + (newVal ? ' ‘' + newVal + '’' + E.roJosa(newVal) : '') + ' 바꿔 일정과 확인할 점을 다시 정리했어요' : (opt.edited ? '바꾼 조건으로 달라지는 항목은 없어요.' : '');
    var rc = $('#recalc');
    rc.innerHTML = msg ? esc(msg) + (n ? ' <button type="button" id="clearMarks">이전 값 지우기</button>' : '') : '';
    var cm = $('#clearMarks'); if (cm) cm.addEventListener('click', function () { S.diff = {}; S.edited = null; renderAll(); $('#recalc').textContent = ''; var f = $('.cond'); if (f) f.focus(); });
  }

  // ------------------------------------------------------------ render
  function renderAll() {
    renderQuote(); renderConds(); renderYumi(); renderCmp(); renderRoutes(); renderIti(); renderConsult();
    if (S.editing) openEditor(S.editing, true);
  }

  function renderQuote() {
    var text = S.question, spans = E.locate(text), html = '', at = 0;
    spans.forEach(function (s) {
      var end = s.end;
      if (s.kind === 'english') { while (end < text.length && /[가-힣]/.test(text[end])) end++; }
      html += esc(text.slice(at, s.start)) + '<mark class="tok" data-tok="' + s.kind + '"' + (s.key ? ' data-key="' + s.key + '"' : '') + '>' + esc(text.slice(s.start, end)) + '</mark>';
      at = end;
    });
    html += esc(text.slice(at));
    $('#quote').innerHTML = '<p class="q__label" tabindex="-1">내가 물은 것</p><blockquote class="q__text">' + html + '</blockquote>';
  }

  function condData() {
    var p = S.profile || {}, f = S.plan.facts, out = [];
    out.push({ key: 'cities', k: '도시', v: V('fact:cities', f.cities, { edited: S.edited === 'cities' }), empty: !(p.cities && p.cities.length), tok: 'cities' });
    out.push({ key: 'field', k: '분야', v: V('fact:field', f.field, { edited: S.edited === 'field' }), empty: !p.field, tok: 'field' });
    out.push({ key: 'start', k: '시작', v: V('fact:start', f.start, { edited: S.edited === 'start' }), empty: !p.start, tok: 'start' });
    var b = p.budget && p.budget.amount != null;
    out.push({ key: 'budget', k: '첫해 예산', v: b ? V('fact:budget', f.budget.replace(/^첫해 /, ''), { edited: S.edited === 'budget' }) + ' · ' + V('fact:budgetScope', f.budgetScope, { edited: S.edited === 'budget' }) : esc(f.budget), empty: !b, q: b && !p.budget.scope, tok: 'budget' });
    if (S.plan.level !== 'school' && S.plan.level !== 'english') out.push({ key: 'english', k: '영어', v: V('fact:english', f.english, { edited: S.edited === 'english' }), empty: !p.english, tok: 'english' });
    return out;
  }
  function renderConds() {
    var html = '<p class="sr">유미가 이해한 조건이에요. 눌러서 바꿀 수 있어요.</p>';
    condData().forEach(function (c) {
      html += '<button type="button" class="cond' + (c.empty || c.q ? ' is-q' : '') + '" data-edit="' + c.key + '" aria-expanded="' + (S.editing === c.key) + '" aria-controls="editor">' +
        '<span class="cond__k">' + esc(c.k) + '</span><span class="cond__v" data-land="' + c.tok + '">' + c.v + (S.firstSet && !c.empty ? '<span class="lbl lbl--first">반영됨</span>' : '') + '</span></button>';
    });
    var el = $('#conds');
    el.innerHTML = '<p class="cond-h" style="width:100%;font-size:13px;color:var(--muted);margin:0 0 2px;display:flex;align-items:center;gap:8px">유미가 이해한 조건 · 눌러서 바꿀 수 있어요' + (RM.matches ? '' : '<button type="button" class="replay" id="replayFly">다시 보기</button>') + '</p>' + html;
    var rp = $('#replayFly'); if (rp) rp.addEventListener('click', function () { finishFlights(); $('#quote').scrollIntoView({ block: 'start' }); requestAnimationFrame(function () { requestAnimationFrame(fly); }); });
    $$('.cond', el).forEach(function (b) { b.addEventListener('click', function () { toggleEditor(b.getAttribute('data-edit')); }); });
  }

  function renderYumi() {
    var r = S.reply, p = S.profile, html = '<div class="yumi__who"><img src="brand/eduyoung-symbol-u-color.svg" alt="" width="26" height="26"><b>유미</b> · 에듀영 AI 상담사</div>';
    if (S.followText) html += '<p class="yumi__asked">이어서 물은 것: “' + esc(S.followText) + '”</p><p class="yumi__lead">' + esc(r.lead) + '</p>';
    var notes = (r.notes || []).slice().sort(function (a, b) { return (b.type === 'answer') - (a.type === 'answer'); });
    notes.forEach(function (n) { html += '<p class="yumi__note' + (n.type === 'answer' ? ' yumi__note--answer' : '') + '">' + esc(n.ko) + '</p>'; });
    if (!S.followText && !notes.length && !r.ask) html += '<p class="yumi__note">말씀하신 조건으로 계획을 정리했어요. 위의 조건을 눌러 바꾸면 달라지는 곳을 바로 보여 드려요.</p>';
    // Budget-scope question stays visible with the chosen answer, so the choice can be changed.
    var scopeQ = (r.ask && r.ask.key === 'budgetScope') || S.scopeAnswer;
    if (scopeQ && p.budget && p.budget.amount != null) {
      var amt = E.budgetSpoken(p.budget);
      var opts = [['tuition', '학비만이에요'], ['all', '생활비까지 포함이에요'], ['unknown', '잘 모르겠어요']];
      var chosen = p.budget.scope || null;
      html += '<div class="askbox" role="group" aria-labelledby="scopeQ"><p class="askbox__q" id="scopeQ">' + esc(amt + josa(amt, '은', '는')) + ' 학비만인가요, 생활비까지 포함인가요?</p>' +
        '<p class="askbox__why">어느 쪽이냐에 따라 같은 금액이라도 준비할 일과 상담사가 확인할 내용이 달라져요.</p>' +
        '<div class="chips' + (chosen ? ' chips-dim' : '') + '">' + opts.map(function (o) { return '<button type="button" class="chip" data-scope="' + o[0] + '" aria-pressed="' + (chosen === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
        (chosen ? '<p class="askbox__done" aria-live="polite">' + esc(scopeConsequence(chosen, p)) + '</p>' : '') + '</div>';
    } else if (r.ask) {
      html += '<div class="askbox" role="group" aria-labelledby="nextQ"><p class="askbox__q" id="nextQ">' + esc(r.ask.ko) + '</p>' +
        (r.ask.options && r.ask.options.length ? '<div class="chips">' + r.ask.options.map(function (o) { return '<button type="button" class="chip" data-opt="' + esc(o) + '" data-key="' + r.ask.key + '" aria-pressed="false">' + esc(o) + '</button>'; }).join('') + '</div>' : '') + '</div>';
    }
    var el = $('#yumi'); el.innerHTML = html;
    $$('[data-scope]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-scope');
        if (S.profile.budget.scope === v) return;
        var np = E.edit(S.profile, 'budgetScope', v);
        S.reply = { lead: '', notes: [], ask: null };
        S.lastAsk = null;
        commit(np, { scope: true, edited: 'budget' });
        var nb = $('[data-scope="' + v + '"]'); if (nb) nb.focus();
      });
    });
    $$('[data-opt]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var o = b.getAttribute('data-opt'), key = b.getAttribute('data-key');
        if (E.isSkipOption(o)) { var np = E.skip(S.profile, key); S.reply = { lead: '', notes: [], ask: E.nextQuestion(np) }; commit(np, {}); return; }
        respondFollow(E.optionToText(key, o));
        var f = $('#yumi .chip, #q2'); if (f) f.focus();
      });
    });
  }
  function scopeConsequence(scope, p) {
    var amt = E.budgetLabel(p.budget);
    var two = S.plan && S.plan.cities.length > 1 ? '두 도시에 ' : '';
    if (scope === 'all') return '생활비까지 포함한 금액이군요. 그러면 학교와 숙소를 고를 폭이 좁아질 수 있고, 학생비자 재정 증빙 기준과도 맞춰 봐야 해요. 학비와 생활비를 합쳐 ' + amt + ' 안에 맞는 학교·숙소 조합이 ' + two + '있는지부터 상담사가 확인하고, 준비 단계에 ‘숙소 형태별 생활비 확인’도 넣었어요.';
    if (scope === 'tuition') return '학비로만 쓰실 금액이군요. ' + amt + ' 안에 들어오는 학교를 찾고, 생활비는 따로 준비하는 계획으로 바꿨어요. 생활비 규모는 상담사가 도시별로 함께 확인해요.';
    return '괜찮아요. 두 경우를 모두 열어 두었어요. 상담사가 학비와 생활비를 나눠서 확인해요.';
  }

  function renderCmp() {
    var P = S.plan, f = P.facts, n = P.cities.length;
    var html = '';
    if (n > 1) html += '<h3 class="cmp__h">' + esc(P.cities.map(function (c) { return c.ko; }).join(' · ')) + ', 나란히 보기</h3><p class="cmp__sub">두 도시가 다른 점은 나란히, 같은 점은 아래 ‘두 도시 공통’에 모았어요.</p>';
    else if (n === 1) html += '<h3 class="cmp__h">' + esc(P.cities[0].ko) + ' 유학 계획</h3><p class="cmp__sub">다른 도시와 비교하고 싶으시면 위의 ‘도시’를 눌러 한 곳을 더 넣어 보세요.</p>';
    else html += '<h3 class="cmp__h">도시를 정하면 나란히 비교해 드려요</h3><p class="cmp__sub">위의 ‘도시’를 눌러 한두 곳을 골라 보세요.</p>';
    if (n) {
      html += '<table class="ctable" role="table" style="--n:' + n + '"><thead><tr role="row"><th class="corner" role="columnheader"><span class="sr">항목</span></th>' +
        P.cities.map(function (c) { return '<th role="columnheader" scope="col"><span class="city-h" data-city="' + c.key + '">' + V('city:' + c.key, c.ko) + '<small>' + esc(c.en + ' · ' + c.state) + '</small></span></th>'; }).join('') + '</tr></thead><tbody>';
      var span = function (label, inner) { return '<tr class="span" role="row"><th role="rowheader" scope="row">' + esc(label) + '</th><td role="cell">' + inner + '</td></tr>'; };
      if (P.start) span = span;
      html += span('시작과 준비 기간', P.start ? '<span class="k">' + V('fact:start', f.start) + '</span> · 준비 ' + V('fact:prep', f.prep) + '<br>' + V('fact:tight', f.tight) : '<span class="k">' + V('fact:start', f.start) + '</span> · 시작 시기를 정하면 준비 기간을 계산해 드려요');
      var b = S.profile.budget;
      html += span('예산', b && b.amount != null
        ? '<span class="k">' + V('fact:budget', f.budget) + ' · ' + V('fact:budgetScope', f.budgetScope) + '</span>' + (f.monthly !== '—' ? '<br>' + V('fact:monthly', f.monthly) : '') + '<br>' + V('fact:budgetMeaning', f.budgetMeaning) + (function () { var bc = E.budgetCheck(S.profile, P); return bc ? '<span class="bcheck bcheck--' + bc.tone + '">' + esc(bc.ko) + '</span>' : ''; })()
        : V('fact:budgetMeaning', f.budgetMeaning));
      if (f.whv) html += span('워킹홀리데이', V('fact:whv', f.whv));
      if (P.level === 'higher' || P.level === 'vet') html += span('영어', '<span class="k">' + V('fact:english', f.english) + '</span><br>' + V('fact:englishRoute', f.englishRoute));
      // v2 · the side-by-side space is for what actually differs between the cities
      var per = P.cities.map(function (c) { return E.coursesFor(S.profile, c.key); });
      var anyCourse = per.some(function (l) { return l.length; });
      var whenKo = S.profile.start && S.profile.start.month ? E.formatStart(S.profile.start) : '';
      if (anyCourse) {
        html += '<tr role="row" class="courses"><th role="rowheader" scope="row">에듀영이 소개하는 과정</th>' + per.map(function (list, i) {
          var c0 = P.cities[i];
          if (!list.length) return '<td role="cell"><span class="verify"><b>상담사 확인 질문</b>' + esc(c0.ko + '에서 ' + E.fieldLabel(S.profile) + ' 과정을 ' + (whenKo ? whenKo + '에 ' : '') + '여는 학교와 학비') + '</span></td>';
          return '<td role="cell">' + list.map(function (c) {
            var fit = E.courseFit(c, b);
            var opens = c.opens === false ? ' · ' + c.startMonth + '월 개강 없음' : '';
            return '<span class="course"><b>' + esc(c.school) + '</b><span class="meta" lang="en">' + esc(c.course) + '</span>' +
              '<span class="meta">' + (c.campus ? '캠퍼스 <span lang="en">' + esc(c.campus) + '</span> · ' : '') + esc(c.intake + opens) + '</span>' +
              '<span class="meta">' + esc(c.feeKo) + '</span>' +
              (fit ? '<span class="fit' + (fit.over ? ' fit--over' : '') + '">' + esc(fit.ko) + '</span>' : '') + '</span>';
          }).join('') + '</td>';
        }).join('') + '</tr>';
        html += span('기준', '<span class="basis">에듀영 홈페이지에 소개된 과정, 각 학교 공식 페이지 기준(2026년 12월 10일 확인)이에요. ' + esc((S.profile.start && S.profile.start.year ? S.profile.start.year + '년 ' : '시작하는 해의 ') + '학비와 개강일은 학교 공지가 나오면 담당 상담사가 다시 확인해요. 다른 학교와 과정도 함께 찾아 드려요.') + '</span>');
      }
      var shared = [];
      P.rows.forEach(function (r) {
        if (r.key === 'course' && anyCourse) return;
        var same = n > 1 && r.cells.every(function (c) { return c.text === r.cells[0].text; });
        if (same) { shared.push('<b>' + esc(r.label) + '</b> ' + V(r.cells[0].id, r.cells[0].text)); return; }
        html += '<tr role="row"><th role="rowheader" scope="row">' + esc(r.label) + '</th>' + r.cells.map(function (c) {
          return '<td role="cell">' + V(c.id, c.text) + '</td>';
        }).join('') + '</tr>';
      });
      if (shared.length) html += '<tr class="span shared" role="row"><th role="rowheader" scope="row">두 도시 공통</th><td role="cell">' + shared.join('<br>') + '</td></tr>';
      html += '</tbody></table>';
    }
    if (P.provisional) html = html.replace('</h3>', '</h3><p class="cmp__sub"><b>' + esc(P.facts.provisional) + '</b></p>');
    $('#cmp').innerHTML = html;
  }

  var FIT = { recommended: ['먼저 볼 길', ''], possible: ['같이 볼 길', ''], stretch: ['조건이 맞으면', ' fit--soft'], alternative: ['다른 선택', ' fit--soft'], living: ['생활', ' fit--soft'] };
  function renderRoutes() {
    var P = S.plan;
    if (!P.routes.length) { $('#routes').innerHTML = ''; return; }
    var h = P.level === 'school' ? '학교와 생활 방식' : P.level === 'english' ? '어떤 영어 과정으로 시작할까요' : '어떤 길로 시작할까요';
    var sub = P.level === 'school' ? '가족 계획에 맞춰 상담사가 학교 후보를 좁혀요.' : (S.profile.english && S.profile.english.level === 'none') ? '영어 시험 전이라 점수가 필요 없는 길부터 놓았어요.' : '지금 말씀하신 영어 상태를 기준으로 정리했어요.';
    $('#routes').innerHTML = '<h3>' + esc(h) + '</h3><p class="sub">' + esc(sub) + '</p><ol class="route-list">' + P.routes.map(function (r, i) {
      var fit = FIT[r.fit] || ['', ''];
      return '<li><b>' + V('route:' + i, r.name) + '</b><span class="fit' + fit[1] + '">' + fit[0] + '</span><p>' + V('routewhy:' + i, r.why) + '</p></li>';
    }).join('') + '</ol>';
  }

  // ------------------------------------------------------------ itinerary
  var MONTH_NUM = function (label) { var m = String(label || '').match(/(\d{1,2})월/); return m ? m[1] : ''; };
  function pullFor(ch) {
    var P = S.plan, f = P.facts;
    if (ch.key === 'whv') return '워홀로 지내다 학생비자로 · 바꾸는 시점은 등록 이민 상담사와 정해요';
    if (ch.key === 'prep') return '첫 수업까지 ' + f.prep;
    if (ch.key === 'depart') return '호주의 ' + P.start.month + '월은 ' + E.season(P.start.month) + '이에요';
    if (ch.key === 'settle') { var last = ch.items[ch.items.length - 1]; return last.title + ' · ' + last.when; }
    if (ch.key === 'next') return S.profile.field === 'nursing' ? '졸업 전, 간호사 등록 요건까지 함께 봐요' : '첫 학기 다음에도 에듀영 담당 상담사와 이어서 확인해요';
    return '';
  }
  function renderIti() {
    var V = PV;
    var P = S.plan, f = P.facts, p = S.profile;
    if (!P.start) { $('#itiBody').innerHTML = ''; return; }
    var cities = P.cities;
    var mornings = cities.map(function (c) { return c.ko + ' ' + (E.morning[c.key] ? E.morning[c.key].mode : '대중교통'); }).join(' · ');
    var html = '<header class="cover">' +
      '<div class="cover__issuer"><img src="brand/eduyoung-stacked-core-color.svg" alt="EduYoung 에듀영" width="104" height="58"><p class="cover__date">에듀영 유학 계획<br>' + esc(todayKo()) + ' 작성</p></div>' +
      '<h2 class="cover__title" id="itiH">' + V('title', P.title) + '</h2>' +
      '<ul class="cover__facts">' +
        '<li><span>시작</span>' + V('fact:start', f.start) + '</li>' +
        (p.budget && p.budget.amount != null ? '<li><span>예산</span>' + V('fact:budget', f.budget) + ' · ' + V('fact:budgetScope', f.budgetScope) + '</li>' : '') +
        (f.english !== '—' ? '<li><span>영어</span>' + V('fact:english', f.english) + '</li>' : '') +
        '<li><span>첫 수업까지</span>' + V('fact:prep', f.prep) + '</li>' +
      '</ul>' +
      '<div class="slip slip--doc cover__slip"><p class="slip__cap"><b class="slip__t">오전 7:40</b><span class="slip__p">첫 수업 가는 길</span><span class="slip__step">' + V('chapter:arrival:range', P.startLabel + ' 개강 첫 주') + ' · ' + esc(mornings) + '</span></p></div>' +
      '<p class="cover__q">처음 물은 것 · “' + esc(S.question) + '”</p>' +
      (P.provisional ? '<p class="cover__note"><b>' + esc(f.provisional) + '</b></p>' : '') +
      '<p class="cover__note">◐ 표시는 학교나 상담사가 확인해야 하는 내용이에요. ' + esc((P.start ? P.start.year : '') + '년 학비는 학교 공지 기준으로 담당 상담사가 확인해 드려요.') + '</p>' +
      lastChgHTML() +
      '</header>' +
      '<nav class="pidx" aria-label="계획 단계로 이동"><ol>' + P.chapters.map(function (ch) { return '<li class="' + (ch.key === 'arrival' ? 'is-arr' : '') + '"><a href="#ch-' + ch.key + '" data-ph="' + ch.key + '">' + esc(ch.key === 'whv' ? '워홀' : ch.title) + '</a></li>'; }).join('') + '</ol></nav>' +
      '<ol class="chs">';
    P.chapters.forEach(function (ch) {
      if (ch.key === 'arrival') { html += arrivalHTML(ch); return; }
      var num = ch.key === 'next' ? '+' : ch.key === 'whv' ? 'WH' : (MONTH_NUM(ch.range) ? MONTH_NUM(ch.range) + '월' : '');
      html += '<li class="ch ch--' + ch.key + '" id="ch-' + ch.key + '"><div class="ch__h">' + (num ? '<span class="ch__num" aria-hidden="true">' + esc(num) + '</span>' : '') + '<h3>' + esc(ch.title) + '</h3><span class="ch__en" lang="en">' + esc(ch.en) + '</span><span class="ch__range">' + V('chapter:' + ch.key + ':range', ch.range) + '</span></div>' + (pullFor(ch) ? '<p class="ch__pull">' + esc(pullFor(ch)) + '</p>' : '') + '<ul class="rows">' +
        ch.items.map(function (it) {
          var sc = splitCheck(it.note);
          return '<li><span class="when">' + V(it.id + ':when', it.when) + '</span><span class="t">' + V(it.id + ':title', it.title) + '</span><span class="n">' + V(it.id + ':note', sc.text) + chk(sc.check) + '</span></li>';
        }).join('') + '</ul></li>';
    });
    html += '</ol>';
    html += '<aside class="unc" aria-labelledby="uncH"><h3 id="uncH">확인이 필요한 것</h3><ul>' + P.uncertainties.map(function (u) { return '<li>' + esc(u.ko) + '</li>'; }).join('') + '</ul></aside>';
    html += '<div class="keep" id="keep"><button type="button" class="btn btn--primary" id="saveBtn">계획 저장</button><button type="button" class="btn btn--ghost" id="printBtn">인쇄 · PDF로 저장</button>' +
      '<p class="keep__status" id="saveStatus" aria-live="polite">' + (S.savedAt ? '<b>' + esc(fmtTime(S.savedAt)) + '에 저장했어요</b> · 이 기기에만 보관돼요' : '') + '</p>' +
      '<p class="keep__hint">저장과 인쇄에는 연락처가 필요 없어요. 상담사에게 보낼지는 아래에서 항목별로 고르실 수 있어요.</p></div>';
    $('#itiBody').innerHTML = html;
    $('#saveBtn').addEventListener('click', save);
    $('#printBtn').addEventListener('click', function () { window.print(); });
    bindLastChg($('#itiBody'));
    watchPhases();
  }
  var phaseObs;
  function watchPhases() {
    if (phaseObs) phaseObs.disconnect();
    if (!('IntersectionObserver' in window)) return;
    var links = $$('.pidx a');
    phaseObs = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { var k = e.target.id.replace('ch-', ''); links.forEach(function (a) { a.setAttribute('aria-current', String(a.getAttribute('data-ph') === k)); }); } });
    }, { rootMargin: '-35% 0px -55% 0px' });
    $$('.chs > .ch').forEach(function (c) { phaseObs.observe(c); });
  }
  function arrivalHTML(ch) {
    var V = PV;
    var P = S.plan;
    // v2: the 07:40 entry belongs to the student's own city. A photo only where it is true to that city.
    var PHOTO = {
      sydney: { src: 'img/water-960.webp', w: 960, h: 636, alt: '시드니 하버를 건너는 페리와 오페라 하우스.' },
      brisbane: { src: 'img/river-crossing-1680.webp', w: 1680, h: 800, alt: '흑백 사진. 브리즈번강을 지나는 시티캣 페리.' }
    };
    var withPhoto = P.cities[0] && PHOTO[P.cities[0].key] ? P.cities[0] : null; // only the student's first city
    var capCity = withPhoto || P.cities[0];
    var capHTML = function (c) {
      if (!c) return '<p class="slip__cap"><b class="slip__t">오전 7:40</b><span class="slip__p">첫 수업 가는 길</span><span class="slip__step">도시를 정하면 첫 통학길을 붙여 드려요</span></p>';
      var mo = E.morning[c.key] || { mode: '대중교통' };
      return '<p class="slip__cap"><b class="slip__t">오전 7:40</b><span class="slip__p">' + esc(c.ko) + ', 첫 수업 가는 길</span><span class="slip__step">' + esc(P.startLabel + ' 개강 첫 주 월요일 · ' + mo.mode + E.roJosa(mo.mode) + ' 첫 통학길 미리 가 보기') + '</span></p>';
    };
    var html = '<li class="ch ch--arrival" id="ch-arrival"><div class="arr">' +
      (withPhoto ? '<figure class="arr__photo arr__photo--v2"><img src="' + PHOTO[withPhoto.key].src + '" alt="' + esc(PHOTO[withPhoto.key].alt) + '" width="' + PHOTO[withPhoto.key].w + '" height="' + PHOTO[withPhoto.key].h + '" loading="lazy"><figcaption class="slip slip--photo">' + capHTML(capCity) + '</figcaption></figure>'
        : '<div class="slip slip--doc">' + capHTML(capCity) + '</div>') +
      '<div class="arr__h"><span class="ch__num" aria-hidden="true">' + esc(String(P.start.month)) + '월</span><h3>' + esc(ch.title) + '</h3><span class="ch__en" lang="en">' + esc(ch.en) + '</span><span class="ch__range">' + V('chapter:arrival:range', ch.range) + ' · 날짜는 개강일이 정해지면 알려 드려요</span></div><ol class="days">';
    ch.days.forEach(function (dy) {
      var keys = dy.per ? Object.keys(dy.per) : [];
      var allSame = keys.length > 1 && keys.every(function (k) { return dy.per[k] === dy.per[keys[0]]; });
      var per = !dy.per ? '' : allSame ? '<ul class="day__per"><li>' + V(dy.id + ':' + keys[0], (keys.length === 2 ? '두 도시 모두 ' : '모든 도시에서 ') + dy.per[keys[0]].replace(/^이곳 /, '')) + '</li></ul>'
        : '<ul class="day__per">' + keys.map(function (k) { return '<li>' + (P.cities.length > 1 ? '<b>' + esc(L.CITY[k].ko) + '</b>' : '') + V(dy.id + ':' + k, dy.per[k]) + '</li>'; }).join('') + '</ul>';
      html += '<li class="day"><span class="day__d">' + esc(dy.day) + '</span><div><p class="day__t"><span class="day__time">' + esc(dy.time) + '</span><span class="day__title">' + V(dy.id + ':title', dy.title) + '</span></p>' + per +
        (dy.note ? '<p class="day__note">' + esc(dy.note) + '</p>' : '') + (dy.check ? '<p class="day__note">' + chk(dy.check).trim() + '</p>' : '') + '</div></li>';
    });
    return html + '</ol></div></li>';
  }

  function save() {
    var iso = new Date().toISOString();
    var ok = store.save({ question: S.question, profile: S.profile, questionsForAdviser: S.questionsForAdviser, savedAt: iso, scopeAnswer: S.scopeAnswer, title: S.plan.title });
    var st = $('#saveStatus');
    if (ok) {
      S.savedAt = iso;
      if (!S.planShareTouched) { S.shares.plan = true; renderConsult(); } // a saved plan is offered to the consultant (still nothing is sent)
      st.innerHTML = '<b>' + esc(fmtTime(iso)) + '에 저장했어요</b> · 이 기기에만 보관돼요';
      $('#saveBtn').textContent = '다시 저장';
      $('#navSaved').hidden = false;
    } else {
      st.textContent = '이 브라우저에서는 저장할 수 없었어요. 인쇄 · PDF로 저장을 이용하시거나 상담사에게 바로 문의해 주세요.';
    }
  }

  // ------------------------------------------------------------ consultant step
  function renderConsult() {
    var V = PV;
    var P = S.plan, el = $('#consultBody');
    if (!P) return;
    var items = E.shareItems({ profile: S.profile, plan: P, question: S.question, questionsForAdviser: S.questionsForAdviser });
    var html = '<h2 id="consultH" class="sec-title">상담사와 이야기할 내용</h2>' +
      '<p class="sec-lead">내가 말한 조건과 저장한 계획 중 상담사에게 전달할 내용이에요. 항목마다 켜고 끌 수 있고, 요청을 보내기 전에는 아무것도 전송되지 않아요.</p>' +
      '<p class="sec-note">유미는 에듀영의 AI 상담사예요. 학비·입학·비자 조건은 담당 상담사가 학교 기준으로 다시 확인해 드려요.</p>' +
      '<div class="issue"><b>상담 주제</b><p>' + V('issue', P.issue) + '</p></div>' + lastChgHTML() +
      (function () { var q = E.pickup(S.profile, P); if (!q) return ''; var mine = items.filter(function (it) { return /^(cities|field|start|budget|english|child|priority)$/.test(it.key); });
        return '<div class="pickup"><h3>상담의 핵심 질문</h3><p>' + esc(q) + '</p>' + (mine.length ? '<div class="yours" aria-label="내가 말한 조건">' + mine.map(function (it) { return '<span>' + esc(it.value) + '</span>'; }).join('') + '</div>' : '') + '</div>'; })() +
      '<div class="checks"><h3>상담사가 확인할 것</h3><ol>' + P.checks.map(function (c) { return '<li>' + V(c.id, c.ko) + '</li>'; }).join('') + '</ol>' +
      '<p class="by">에듀영 브리즈번 본사 상담팀이 학교 기준으로 확인하고, 비자는 등록 이민 상담사가 맡아요.</p></div>' +
      '<div class="share"><h3 id="shareH">함께 보낼 내용 고르기</h3><p class="sub">켜 둔 항목만 요청 내용에 들어가요.</p><ul class="sw-list" aria-labelledby="shareH">' +
      items.map(function (it) {
        var on = !!S.shares[it.key];
        return '<li><span class="lab" id="lab-' + it.key + '">' + esc(it.label) + '<span class="val">' + esc(it.value) + '</span></span><span class="sw-cell"><span class="sw-state" aria-hidden="true">' + (on ? '보냄' : '안 보냄') + '</span><button type="button" class="sw" role="switch" aria-checked="' + on + '" aria-labelledby="lab-' + it.key + '" data-share="' + it.key + '"></button></span></li>';
      }).join('') + '</ul></div>' +
      '<div class="prep"><button type="button" class="btn btn--primary" id="prepBtn">상담 요청서 만들기</button><a href="tel:+61730127200" class="btn btn--ghost">전화로 바로 이야기하기</a></div>' +
      '<div id="prepOut" aria-live="polite"></div>';
    el.innerHTML = html;
    $$('[data-share]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-share'); S.shares[k] = !S.shares[k]; if (k === 'plan') S.planShareTouched = true;
        b.setAttribute('aria-checked', String(S.shares[k]));
        b.previousElementSibling.textContent = S.shares[k] ? '보냄' : '안 보냄';
        if (S.prepared) renderPrepared();
      });
    });
    $('#prepBtn').addEventListener('click', function () { S.prepared = true; renderPrepared(true); });
    bindLastChg(el);
    if (S.prepared) renderPrepared();
  }
  function requestText() {
    var P = S.plan, items = E.shareItems({ profile: S.profile, plan: P, question: S.question, questionsForAdviser: S.questionsForAdviser });
    var pq = E.pickup(S.profile, P);
    var lines = ['[에듀영 상담 요청]', '상담 주제: ' + P.issue].concat(pq ? ['상담의 핵심 질문: ' + pq] : [], ['', '상담사가 확인할 것:']);
    P.checks.forEach(function (c, i) { lines.push((i + 1) + '. ' + c.ko); });
    var chosen = items.filter(function (it) { return S.shares[it.key]; });
    lines.push('');
    if (chosen.length) { lines.push('함께 보내는 내용:'); chosen.forEach(function (it) { lines.push('· ' + it.label + ': ' + it.value); }); }
    else lines.push('함께 보내는 내용: 고른 항목 없음');
    if (S.shares.plan) {
      lines.push('', '— ' + P.title + ' —');
      P.chapters.forEach(function (ch) {
        lines.push('[' + ch.title + '] ' + ch.range);
        (ch.items || []).forEach(function (it) { lines.push('  ' + it.when + ' · ' + it.title); });
        (ch.days || []).forEach(function (dy) { lines.push('  ' + dy.day + ' ' + dy.time + ' · ' + dy.title); });
      });
    }
    lines.push('', '작성: ' + todayKo());
    return lines.join('\n');
  }
  function renderPrepared(focus) {
    var out = $('#prepOut');
    var stale = S.prepared === 'stale';
    out.innerHTML = '<div class="status" tabindex="-1" id="statusBox"><p class="status__h">요청 내용이 준비됐어요 · <span>아직 보내지 않았어요</span></p>' +
      (stale ? '<p style="margin-top:6px;font-size:14px">조건이 바뀌어 아래 내용도 새 계획으로 바꿨어요.</p>' : '') +
      '<p style="margin-top:6px;font-size:14px;color:var(--text)">아래 방법 중 하나로 에듀영에 전해 주세요.</p>' +
      '<pre id="reqText" tabindex="0" aria-label="준비한 요청 내용">' + esc(requestText()) + '</pre>' +
      '<ul class="channels"><li><span class="channels__k">전화</span><a href="tel:+61730127200">(+61) 07 3012 7200</a><small>브리즈번 본사</small></li>' +
      '<li><span class="channels__k">문의 남기기</span><a href="https://eduyoung.com/contact-us/" rel="noopener">eduyoung.com 문의하기</a><small>위 내용을 복사해 붙여 넣으시면 돼요</small></li></ul>' +
      '<div class="prep"><button type="button" class="btn btn--dark" id="copyBtn">준비한 내용 복사하기</button><span id="copyStatus" aria-live="polite" style="font-size:14px"></span></div></div>';
    if (S.prepared === 'stale') S.prepared = true;
    $('#copyBtn').addEventListener('click', function () {
      var t = requestText(), st = $('#copyStatus');
      var done = function () { st.textContent = '복사했어요. 문의 페이지에 붙여 넣으시면 돼요.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { selectPre(); st.textContent = '내용을 선택해 두었어요. 길게 눌러 복사해 주세요.'; });
      else { selectPre(); st.textContent = '내용을 선택해 두었어요. 길게 눌러 복사해 주세요.'; }
    });
    if (focus) { var sb = $('#statusBox'); sb.focus({ preventScroll: true }); sb.scrollIntoView({ block: 'nearest' }); }
  }
  function selectPre() { var r = d.createRange(); r.selectNodeContents($('#reqText')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }

  // ------------------------------------------------------------ condition editor
  function toggleEditor(key) {
    if (S.editing === key) { closeEditor(true); return; }
    openEditor(key);
  }
  function monthOptions(cur) {
    var t = E.today(), out = [];
    for (var i = 1; i <= 26; i++) { var dt = new Date(t.getFullYear(), t.getMonth() + i, 1); var v = dt.getFullYear() + '-' + (dt.getMonth() + 1); out.push('<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + dt.getFullYear() + '년 ' + (dt.getMonth() + 1) + '월</option>'); }
    return out.join('');
  }
  function cityOptions(cur, allowNone) {
    return (allowNone ? '<option value="">비교하지 않음</option>' : '') + L.CITY_ORDER.map(function (k) { return '<option value="' + k + '"' + (cur === k ? ' selected' : '') + '>' + L.CITY[k].ko + '</option>'; }).join('');
  }
  function openEditor(key, keep) {
    S.editing = key;
    var p = S.profile || {}, ed = $('#editor'), html = '';
    if (key === 'cities') {
      var c = p.cities || [];
      html = '<h3>도시 바꾸기</h3><div class="f"><label for="edC1">첫 번째 도시</label><select id="edC1">' + cityOptions(c[0] || 'brisbane') + '</select></div>' +
        '<div class="f"><label for="edC2">나란히 비교할 도시</label><select id="edC2">' + cityOptions(c[1] || '', true) + '</select></div>';
    } else if (key === 'field') {
      html = '<h3>분야 바꾸기</h3><div class="f"><label for="edF">공부할 분야</label><select id="edF">' + Object.keys(L.FIELD).map(function (k) { return '<option value="' + k + '"' + (p.field === k ? ' selected' : '') + '>' + L.FIELD[k].study + '</option>'; }).join('') + '</select></div>' +
        '<div class="f"><label for="edD">과정 단계</label><select id="edD"><option value=""' + (!p.degree ? ' selected' : '') + '>정하지 않음</option>' + [['bachelor', '학사'], ['master', '석사'], ['graddip', '대학원 디플로마'], ['diploma', '디플로마']].map(function (o) { return '<option value="' + o[0] + '"' + (p.degree === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
    } else if (key === 'start') {
      var cur = p.start && p.start.month ? p.start.year + '-' + p.start.month : '';
      html = '<h3>시작 시기 바꾸기</h3><div class="f"><label for="edS">시작하고 싶은 달</label><select id="edS">' + monthOptions(cur) + '</select><p class="hint">개강 여부는 학교마다 달라서 상담사가 확인해요.</p></div>';
    } else if (key === 'budget') {
      var b = p.budget || {}, krw = b.currency === 'KRW';
      html = '<h3>첫해 예산 바꾸기</h3><div class="f"><label for="edB">금액 (' + (krw ? '원' : '호주달러') + ')</label><input id="edB" type="number" inputmode="numeric" min="0" step="' + (krw ? 1000000 : 1000) + '" value="' + (b.amount != null ? b.amount : '') + '"></div>' +
        '<fieldset><legend>이 금액에 포함된 것</legend><div class="radios">' + [['tuition', '학비만'], ['all', '생활비까지 포함'], ['unknown', '잘 모르겠어요']].map(function (o) { return '<label><input type="radio" name="edScope" value="' + o[0] + '"' + (b.scope === o[0] ? ' checked' : '') + '>' + o[1] + '</label>'; }).join('') + '</div></fieldset>';
    } else if (key === 'english') {
      var e = p.english, curE = !e ? '' : e.level === 'none' ? 'none' : e.score != null && e.test === 'IELTS' ? String(e.score) : '';
      html = '<h3>영어 상태 바꾸기</h3><div class="f"><label for="edE">지금 영어 시험 상태</label><select id="edE"><option value="none"' + (curE === 'none' ? ' selected' : '') + '>아직 시험 전</option>' +
        ['5.0', '5.5', '6.0', '6.5', '7.0', '7.5'].map(function (s) { return '<option value="' + s + '"' + (curE && parseFloat(curE) === parseFloat(s) ? ' selected' : '') + '>IELTS ' + s + '</option>'; }).join('') + '</select><p class="hint">점수는 학교별 입학 기준과 비교해 상담사가 확인해요.</p></div>';
    }
    html += '<div class="acts"><button type="button" class="btn btn--dark" id="edApply">적용</button><button type="button" class="btn btn--ghost" id="edCancel">취소</button></div>';
    ed.innerHTML = html; ed.hidden = false;
    $$('.cond').forEach(function (b) { b.setAttribute('aria-expanded', String(b.getAttribute('data-edit') === key)); });
    $('#edApply').addEventListener('click', applyEditor);
    $('#edCancel').addEventListener('click', function () { closeEditor(true); });
    ed.onkeydown = function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); closeEditor(true); } if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type === 'number') { ev.preventDefault(); applyEditor(); } };
    if (!keep) { var first = $('select, input', ed); if (first) first.focus(); ed.scrollIntoView({ block: 'nearest' }); }
  }
  function closeEditor(returnFocus) {
    var key = S.editing; S.editing = null;
    var ed = $('#editor'); ed.hidden = true; ed.innerHTML = '';
    $$('.cond').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    if (returnFocus && key) { var b = $('.cond[data-edit="' + key + '"]'); if (b) b.focus(); }
  }
  function applyEditor() {
    var key = S.editing, p = S.profile, np = p;
    if (key === 'cities') { var a = $('#edC1').value, b = $('#edC2').value; np = E.edit(p, 'cities', [a, b].filter(function (x, i, arr) { return x && arr.indexOf(x) === i; })); }
    else if (key === 'field') { np = E.edit(p, 'field', $('#edF').value); np = E.edit(np, 'degree', $('#edD').value); }
    else if (key === 'start') np = E.edit(p, 'start', $('#edS').value);
    else if (key === 'budget') {
      var v = $('#edB').value, sc = $('input[name="edScope"]:checked');
      if (v !== '' && +v > 0) np = E.edit(np, 'budgetAmount', +v);
      if (sc) np = E.edit(np, 'budgetScope', sc.value);
    } else if (key === 'english') np = E.edit(p, 'english', $('#edE').value);
    S.editing = null; $('#editor').hidden = true; $('#editor').innerHTML = '';
    S.reply = { lead: '', notes: [], ask: E.nextQuestion(np), intents: S.reply && S.reply.intents };
    if (key === 'budget' && np.budget && np.budget.scope) S.scopeAnswer = np.budget.scope;
    commit(np, { edited: key });
    var btn = $('.cond[data-edit="' + key + '"]'); if (btn) btn.focus();
  }

  // ------------------------------------------------------------ follow-up composer
  var f2 = $('#follow'), q2 = $('#q2');
  q2.addEventListener('input', function () { grow(q2); });
  q2.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f2.requestSubmit ? f2.requestSubmit() : onFollow(e); } });
  f2.addEventListener('submit', onFollow);
  function onFollow(e) {
    e.preventDefault();
    var t = q2.value.trim(); if (!t) { q2.focus(); return; }
    q2.value = ''; grow(q2);
    respondFollow(t);
    q2.focus();
    var y = $('#yumi'); if (y) y.scrollIntoView({ block: 'nearest' });
  }

  // ------------------------------------------------------------ shared-element move
  var flights = [];
  function finishFlights() { flights.forEach(function (a) { try { a.finish(); } catch (e) {} }); flights = []; $$('.fly').forEach(function (n) { n.remove(); }); revealPending(); }
  function revealPending() { $$('.cond__v.is-pending').forEach(function (n) { n.classList.remove('is-pending'); }); }
  function fly() {
    var toks = $$('#quote .tok');
    var landed = {};
    var jobs = [];
    toks.forEach(function (t) {
      var kind = t.getAttribute('data-tok');
      var target = $('.cond__v[data-land="' + kind + '"]');
      if (!target) return;
      var tr = t.getBoundingClientRect(), gr = target.getBoundingClientRect();
      if (!tr.width || gr.bottom < 0 || gr.top > window.innerHeight + 40) return;
      target.classList.add('is-pending');
      var n = d.createElement('span'); n.className = 'fly'; n.textContent = t.textContent; n.setAttribute('aria-hidden', 'true');
      d.body.appendChild(n);
      var nr = n.getBoundingClientRect();
      var x0 = tr.left - 10, y0 = tr.top + (tr.height - nr.height) / 2;
      var x1 = gr.left - 10 + (landed[kind] || 0), y1 = gr.top + (gr.height - nr.height) / 2;
      landed[kind] = (landed[kind] || 0) + nr.width * 0.5;
      jobs.push({ n: n, x0: x0, y0: y0, x1: x1, y1: y1, target: target });
    });
    var maxEnd = 0;
    jobs.forEach(function (j, i) {
      var delay = i * 150, dur = 1050;
      maxEnd = Math.max(maxEnd, delay + dur);
      var a = j.n.animate([
        { transform: 'translate(' + j.x0 + 'px,' + j.y0 + 'px) scale(1)', opacity: 0 },
        { transform: 'translate(' + j.x0 + 'px,' + (j.y0 - 6) + 'px) scale(1)', opacity: 1, offset: 0.18 },
        { transform: 'translate(' + j.x1 + 'px,' + j.y1 + 'px) scale(.96)', opacity: 1, offset: 0.9 },
        { transform: 'translate(' + j.x1 + 'px,' + j.y1 + 'px) scale(.96)', opacity: 0 }
      ], { duration: dur, delay: delay, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'both' });
      flights.push(a);
      a.finished.then(function () { j.n.remove(); j.target.classList.remove('is-pending'); }, function () { j.n.remove(); j.target.classList.remove('is-pending'); });
    });
    var stop = function () { finishFlights(); ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (t) { window.removeEventListener(t, stop, true); }); };
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (t) { window.addEventListener(t, stop, { capture: true, passive: true }); });
    setTimeout(function () { revealPending(); }, maxEnd + 200);
  }

  // ------------------------------------------------------------ restore saved plan, header state
  function loadSaved(open) {
    var s = store.load(); if (!s || !s.profile) return false;
    S.question = s.question; S.profile = s.profile; S.questionsForAdviser = s.questionsForAdviser || []; S.savedAt = s.savedAt; S.scopeAnswer = s.scopeAnswer || null;
    S.reply = { lead: '', notes: [], ask: E.nextQuestion(s.profile), intents: [] };
    S.lastAsk = S.reply.ask ? S.reply.ask.key : null;
    S.plan = E.buildPlan(S.profile); S.diff = {}; S.edited = null; S.firstSet = false; S.followText = '';
    renderAll();
    $('#plan').hidden = false; $('#itinerary').hidden = !S.plan.start;
    if (open) { var it = $('#itinerary'); if (!it.hidden) it.scrollIntoView({ block: 'start' }); var h = $('#itiH'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }
    return true;
  }
  (function initSaved() {
    var s = store.load();
    if (!s || !s.profile) return;
    $('#navSaved').hidden = false;
    var note = $('#savedNote');
    note.innerHTML = '저장한 계획이 있어요 · ' + esc(s.title || '나의 유학 계획') + ' (' + esc(fmtTime(s.savedAt)) + ' 저장) <a href="#itinerary" id="openSaved">계획 열기</a>';
    note.hidden = false;
    var openIt = function (e) { if (e) e.preventDefault(); if (!S.plan || S.question !== s.question) loadSaved(true); else { $('#itinerary').scrollIntoView({ block: 'start' }); } };
    $('#openSaved').addEventListener('click', openIt);
    $('#navSaved').addEventListener('click', openIt);
    if (location.hash === '#itinerary') loadSaved(true);
  })();
  window.addEventListener('popstate', function () { if (!location.hash) window.scrollTo(0, 0); });
  var hdr = $('#hdr');
  window.addEventListener('scroll', function () { hdr.classList.toggle('is-scrolled', window.scrollY > 8); }, { passive: true });

  // test hook (not used by the interface)
  window.EYApp = { state: S, ask: function (t) { ta.value = t; submitHero(); }, follow: function (t) { respondFollow(t); } };
})();
