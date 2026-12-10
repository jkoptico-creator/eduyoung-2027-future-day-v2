/*!
 * EduYoung · 유미 consultation engine (future-day build, 2027)
 * --------------------------------------------------------------------------
 * Derived from P/10_concepts-2027/shared/ey-engine.js (v2027.1.1, read-only
 * original). This copy fixes the defects found in the 2026-12-10 review:
 *   - two or more named cities are kept and compared side by side;
 *   - budgets are parsed ("35,000호주달러", "3만5천 달러", "$35k", "A$35,000",
 *     "3천만 원") and kept, with their scope (학비만 / 생활비 포함 / 모름);
 *   - an ambiguous budget scope is asked about before anything else;
 *   - "영어 시험은 아직 안 봤어요" is understood; no score is ever asked for
 *     after that, and an English route is planned instead;
 *   - every plan value has a stable id so a recalculation can show what it
 *     replaced (diffPlans).
 * Customer-facing strings never describe the engine, tests or animation.
 * Disclosures about how this prototype works live in DESIGN-NOTES.md.
 *
 * Content rules: no fees, entry requirements, visa outcomes, adviser names or
 * credentials. Only general, checkable facts (seasons, time zones, public
 * transport systems). Anything school-dependent carries "학교 확인 필요".
 *
 * Usage: <script src="js/ey-engine.js"></script> → window.EYEngine
 *        node: const E = require('./ey-engine.js')
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- labels
  // tz: standard UTC offset (hours); dst: observes daylight saving (Oct–Mar, month level)
  var CITY = {
    brisbane: { ko: '브리즈번', en: 'Brisbane', state: 'QLD', tz: 10, dst: false },
    goldcoast: { ko: '골드코스트', en: 'Gold Coast', state: 'QLD', tz: 10, dst: false },
    sunshinecoast: { ko: '선샤인코스트', en: 'Sunshine Coast', state: 'QLD', tz: 10, dst: false },
    cairns: { ko: '케언즈', en: 'Cairns', state: 'QLD', tz: 10, dst: false },
    sydney: { ko: '시드니', en: 'Sydney', state: 'NSW', tz: 10, dst: true },
    melbourne: { ko: '멜버른', en: 'Melbourne', state: 'VIC', tz: 10, dst: true },
    canberra: { ko: '캔버라', en: 'Canberra', state: 'ACT', tz: 10, dst: true },
    hobart: { ko: '호바트', en: 'Hobart', state: 'TAS', tz: 10, dst: true },
    adelaide: { ko: '애들레이드', en: 'Adelaide', state: 'SA', tz: 9.5, dst: true },
    perth: { ko: '퍼스', en: 'Perth', state: 'WA', tz: 8, dst: false }
  };
  var CITY_ORDER = ['brisbane', 'goldcoast', 'sydney', 'melbourne', 'perth', 'adelaide', 'sunshinecoast', 'cairns', 'canberra', 'hobart'];
  var FIELD = {
    accounting: { ko: '회계', en: 'Accounting', level: 'higher', study: '회계학' },
    nursing: { ko: '간호', en: 'Nursing', level: 'higher', study: '간호학' },
    secondary: { ko: '중·고등학교', en: 'Secondary school', level: 'school', study: '중·고등학교' },
    primary: { ko: '초등학교', en: 'Primary school', level: 'school', study: '초등학교' },
    english: { ko: '영어 과정', en: 'English', level: 'english', study: '어학연수' },
    it: { ko: 'IT', en: 'IT', level: 'higher', study: 'IT' },
    business: { ko: '경영', en: 'Business', level: 'higher', study: '경영학' },
    cookery: { ko: '요리', en: 'Commercial cookery', level: 'vet', study: '요리(커머셜 쿠커리)' },
    hospitality: { ko: '호텔·관광', en: 'Hospitality management', level: 'vet', study: '호텔·관광 경영' },
    hairdressing: { ko: '미용', en: 'Hairdressing', level: 'vet', study: '미용(헤어)' },
    aviation: { ko: '항공정비', en: 'Aircraft maintenance', level: 'vet', study: '항공정비' },
    winemaking: { ko: '와인 양조', en: 'Viticulture & oenology', level: 'higher', study: '와인 양조' },
    other: { ko: '', en: '', level: 'higher', study: '' },
    design: { ko: '디자인', en: 'Design', level: 'higher', study: '디자인' },
    earlychildhood: { ko: '유아교육', en: 'Early childhood education', level: 'vet', study: '유아교육' },
    engineering: { ko: '공학', en: 'Engineering', level: 'higher', study: '공학' },
    socialwork: { ko: '사회복지', en: 'Social work', level: 'higher', study: '사회복지' }
  };
  var APPLICANT = {
    graduate: { ko: '대학 졸업자' },
    student: { ko: '대학생' },
    highschool: { ko: '고등학생' },
    professional: { ko: '직장인' },
    parent: { ko: '학부모' }
  };
  var ENGLISH_LEVEL = { none: '영어 시험 전', low: '영어 기초', mid: '영어 중급', high: '영어 상급' };
  var CHECK = '학교 확인 필요';

  // ---------------------------------------------------------------- clock
  var api = {};
  api.today = function () { return api._today ? new Date(api._today) : new Date(); };
  api.setToday = function (iso) { api._today = iso; };

  function monthsBetween(a, b) { return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()); }
  function addMonths(y, m, delta) { var d = new Date(y, m - 1 + delta, 1); return { year: d.getFullYear(), month: d.getMonth() + 1 }; }
  function ym(o) { return o.year + '년 ' + o.month + '월'; }
  function cmpYM(a, b) { return (a.year - b.year) * 12 + (a.month - b.month); }
  api.formatStart = function (s) { return s && s.month ? ym(s) : s && s.asap ? '가능한 빨리' : s && s.year ? s.year + '년 (달 미정)' : '미정'; };

  // Southern-hemisphere season for a month (general fact)
  function season(month) { return month === 12 || month <= 2 ? '여름' : month <= 5 ? '가을' : month <= 8 ? '겨울' : '봄'; }
  api.season = season;
  // Offset from Seoul (UTC+9). Month-level DST: October–March.
  function offsetFromSeoul(cityKey, month) {
    var c = CITY[cityKey]; if (!c) return null;
    var dst = c.dst && (month >= 10 || month <= 3);
    return c.tz + (dst ? 1 : 0) - 9;
  }
  api.offsetFromSeoul = offsetFromSeoul;
  function hoursKo(h) {
    var a = Math.abs(h), whole = Math.floor(a), half = a - whole >= 0.5;
    return (whole ? whole + '시간' : '') + (half ? (whole ? ' ' : '') + '30분' : '');
  }
  function timeDiffKo(cityKey, month) {
    var c = CITY[cityKey]; if (!c) return '';
    var o = offsetFromSeoul(cityKey, month);
    var base = o === 0 ? '서울과 같은 시간' : '서울보다 ' + hoursKo(o) + (o > 0 ? ' 빨라요' : ' 늦어요');
    if (!c.dst) return base + ' · 서머타임 없음';
    var dstNow = month >= 10 || month <= 3;
    return base + (dstNow ? ' · 서머타임 기간' : ' · 서머타임 아닌 달');
  }
  api.timeDiffKo = timeDiffKo;
  // "19:00 here is HH:MM in Seoul"
  function seoulClock(cityKey, month, hh) {
    var o = offsetFromSeoul(cityKey, month);
    var mins = Math.round((hh - o) * 60);
    mins = ((mins % 1440) + 1440) % 1440;
    var H = Math.floor(mins / 60), M = mins % 60;
    var ampm = H < 12 ? '오전' : '오후';
    var h12 = H % 12 === 0 ? 12 : H % 12;
    return ampm + ' ' + h12 + '시' + (M ? ' ' + M + '분' : '');
  }

  // ---------------------------------------------------------------- parsing
  var RX = {
    city: [
      ['goldcoast', /골드\s*코스트|골코|gold\s*coast/i],
      ['sunshinecoast', /선샤인\s*코스트|sunshine\s*coast/i],
      ['melbourne', /멜버른|멜번|멜본|melbourne/i],
      ['sydney', /시드니|sydney/i],
      ['brisbane', /브리즈번|브리즈베인|브리스번|brisbane/i],
      ['perth', /퍼스(?!트)|perth/i],
      ['adelaide', /애들레이드|에들레이드|adelaide/i],
      ['hobart', /호바트|태즈매니아|타즈매니아|hobart|tasmania/i],
      ['canberra', /캔버라|canberra/i],
      ['cairns', /케언즈|cairns/i]
    ],
    field: [
      ['nursing', /간호|널싱|너싱|nursing|\bRN\b/i],
      ['accounting', /회계|어카운팅|accounting|\bCPA\b|세무/i],
      ['earlychildhood', /유아\s*교육|보육교사|보육\s*(과정|공부|학과)|차일드\s*케어|childcare|early\s*childhood/i],
      ['it', /\bIT\b|아이티|컴퓨터|프로그래밍|소프트웨어|개발자|데이터\s*(사이언스|분석)|사이버|computer|software|data\s*science/i],
      ['cookery', /요리|쿠커리|쿠킹|셰프|커머셜\s*쿠|cookery|cooking|chef|조리/i],
      ['hairdressing', /미용|헤어|hair\s*dress|hairdress|뷰티|beauty|네일|메이크업/i],
      ['aviation', /항공\s*정비|항공기\s*정비|aircraft|aviation|비행기\s*정비/i],
      ['winemaking', /와인|양조|viticulture|oenology|winemaking/i],
      ['hospitality', /호스피탈리티|hospitality|호텔|관광|이벤트\s*경영/i],
      ['design', /디자인|design/i],
      ['engineering', /공학|엔지니어|engineering/i],
      ['socialwork', /사회\s*복지|social\s*work/i],
      ['business', /경영|MBA|비즈니스|마케팅|business|marketing/i],
      ['secondary', /중학|고등학교|(?:^|[^가-힣])(?:중|고)\s*[1-3](?!\d)|중고등|세컨더리|secondary|high\s*school|year\s*(7|8|9|10|11|12)\b|조기\s*유학/i],
      ['primary', /초등|primary\s*school|초\s*[1-6]\s*학년?/i],
      ['english', /어학\s*연수|어학원|영어\s*(과정|공부|코스|만)|ELICOS|general\s*english|어학/i]
    ],
    parent: /학부모|부모(?!님)|우리\s*(아이|애|딸|아들)|자녀|딸(?=[이을의가은도(,\s]|아이|$)|아들(?=[이을의가은도(,\s]|$)|아이가|아이를|아이의|애가|child|my\s*(son|daughter|kid)/i,
    graduate: /졸업(했|생|자|하고|한|예정)|대졸|학사\s*(학위|졸업|있)|학부\s*졸업|전공했|graduat/i,
    professional: /직장|회사|경력|직장인|퇴사|일하고\s*있|근무/i,
    highschool: /고등학생|고3|고2|수능/i,
    student: /대학생|휴학|재학/i,
    englishPrep: /영어\s*(과정|준비|코스|먼저|부터)|어학\s*(과정|연수\s*먼저|먼저)|ELICOS|영어\s*패스웨이/i,
    directEntry: /바로\s*(입학|진학|들어|시작)|직접\s*(입학|진학)|다이렉트|direct\s*entry/i,
    budget: /비용|학비|예산|돈이?\s|저렴|싸|비싸|장학|생활비|cost|fee|budget/i,
    visa: /비자|visa|영주권|이민|PR\b|체류/i,
    work: /알바|아르바이트|일\s*할\s*수|일도\s*하|일하면서|일을\s*하|파트\s*타임|part[\s-]*time/i,
    human: /상담사|사람(이랑|과|하고)|직접\s*상담|전화|통화|카톡|카카오|바로\s*상담|counsel|advis/i,
    accompany: /같이\s*(가|살|지내)|동반|함께\s*(가|살)|엄마도|아빠도|(엄마|아빠|부모)(가|도|랑|와|하고)?\s*(같이|함께)|가디언|guardian/i,
    homestay: /홈스테이|homestay|기숙사|boarding/i,
    unsure: /모르겠|잘\s*몰라|아직\s*(모|안\s*정)|고민|막막|어디서부터/i
  };

  function parseStart(text, now) {
    var t = text.replace(/\s+/g, ' ');
    var month = null, year = null, m;
    var EN = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    if ((m = t.match(/(1[0-2]|[1-9])\s*월/))) month = +m[1];
    else if ((m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i))) month = EN[m[1].toLowerCase()];
    var part = /상반기|봄\s*학기|1\s*학기|semester\s*1|초반|연초|\d\s*년\s*초|내후?년\s*초/i.test(t) ? 'early' : /하반기|가을\s*학기|2\s*학기|semester\s*2|중반/i.test(t) ? 'mid' : null;
    if ((m = t.match(/(20[2-3]\d)\s*년?/))) year = +m[1];
    else if ((m = t.match(/(?:^|[^\d])(2[6-9]|3[0-2])\s*년/))) year = 2000 + +m[1];
    else if (/내후년/.test(t)) year = now.getFullYear() + 2;
    else if (/내년|next\s*year/i.test(t)) year = now.getFullYear() + 1;
    else if (/올해|이번\s*년|this\s*year/i.test(t)) year = now.getFullYear();
    if (!month && !year && !part) {
      if (/최대한\s*빨리|가능한\s*빨리|당장|asap/i.test(t)) return { asap: true };
      return null;
    }
    if (!month && !year && part) year = now.getFullYear() + 1;
    if (!month && year) {
      return part ? { year: year, month: null, part: part } : { year: year, month: null };
    }
    if (!year) {
      var cm = now.getMonth() + 1;
      year = month > cm ? now.getFullYear() : now.getFullYear() + 1;
    }
    return { year: year, month: month };
  }

  // English: score, or "no test yet" (never ask for a score after that)
  var RX_NO_TEST = /(영어\s*)?(시험|점수|성적|아이엘츠|ielts|pte|토플|toefl)\S*\s*(은|는|도|을|를)?\s*(아직\s*)?(한\s*번도\s*)?(안|못)\s*(봤|봄|쳤|본|받았|쳐)|아직\s*(영어\s*)?(시험|점수|성적)|(시험|점수|성적)\S*\s*(은|는|이|가)?\s*아직|(영어\s*)?(점수|성적)\s*(은|는|이|가)?\s*없|노\s*점수|no\s*(ielts|score|test)|haven'?t\s*taken/i;
  function parseEnglish(text) {
    var m;
    if (/(?:아이엘츠|ielts|pte|토플|toefl)[^.,\n]{0,10}?\d+(?:\.\d)?\s*(?:점\s*)?(?:을|를)?\s*(?:목표|따야|받아야|필요|준비\s*중)/i.test(text) && !/(받았|있어|나왔|땄|보유)/.test(text)) return { test: null, score: null, level: 'none', noTest: true };
    if ((m = text.match(/(?:아이엘츠|ielts|아엘)[^0-9\n]{0,14}?([4-9](?:\.[05])?)(?![\d.]*\s*(?:월|년|살|세|주|개|번|회|만|천))/i))) return { test: 'IELTS', score: +m[1], level: +m[1] >= 7 ? 'high' : +m[1] >= 6 ? 'mid' : 'low' };
    if ((m = text.match(/(?:pte)\s*(?:은|는|점수(?:가|는)?)?\s*(\d{2})(?!\s*(?:월|년|만|천))/i))) { var s = +m[1]; return { test: 'PTE', score: s, level: s >= 65 ? 'high' : s >= 50 ? 'mid' : 'low' }; }
    if ((m = text.match(/(?:토플|toefl)\s*(?:은|는|점수(?:가|는)?)?\s*(\d{2,3})(?!\s*(?:월|년|만|천))/i))) { var t = +m[1]; return { test: 'TOEFL iBT', score: t, level: t >= 94 ? 'high' : t >= 79 ? 'mid' : 'low' }; }
    if (RX_NO_TEST.test(text)) return { test: null, score: null, level: 'none', noTest: true };
    if (/영어(를|는|가|도)?\s*(잘\s*못|거의\s*못|많이\s*부족|부족|약|자신\s*없|초급|기초|못\s*해)/i.test(text)) return { test: null, score: null, level: 'low' };
    if (/영어(를|는|가)?\s*(중급|보통|어느\s*정도)|이메일\s*정도/i.test(text)) return { test: null, score: null, level: 'mid' };
    if (/영어(를|는|가)?\s*(잘\s*해|유창|고급|자신\s*있)|원어민/i.test(text)) return { test: null, score: null, level: 'high' };
    return null;
  }

  // Korean number with units: "3만5천" → 35000, "3천만" → 30000000, "35,000" → 35000
  function koNumber(s) {
    s = String(s).replace(/[,\s]/g, '');
    if (/^\d+(\.\d+)?$/.test(s)) return +s;
    var total = 0, chunk = 0, m, rx = /(\d+(?:\.\d+)?)?(억|만|천|백)?/g, any = false;
    var units = { '천': 1000, '백': 100 };
    while ((m = rx.exec(s)) && m[0] !== '') {
      any = true;
      var n = m[1] != null ? +m[1] : 1, u = m[2];
      if (!u) { chunk += n; }
      else if (u === '억' || u === '만') { var mul = u === '억' ? 1e8 : 1e4; total += (m[1] != null ? chunk + n : (chunk || 1)) * mul; chunk = 0; }
      else chunk += n * units[u];
    }
    return any ? total + chunk : NaN;
  }
  api.koNumber = koNumber;

  // Budget: amount + currency + scope ('tuition' | 'all' | 'unknown' | null = not said)
  function parseBudget(text) {
    var t = String(text);
    var NUM = '(\\d[\\d,.]*(?:\\s*[억만천백]+\\s*\\d*[\\d,.]*)*)';
    var found = null, m;
    // A$35,000 · AU$ · AUD 35000 · $35k · $35,000
    if ((m = t.match(/(?:A\$|AU\$|AUD\s*\$?|\$)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|K|천|만)?(?![\d.])/))) {
      var v = +m[1].replace(/,/g, ''); if (m[2] === 'k' || m[2] === 'K' || m[2] === '천') v *= 1000; if (m[2] === '만') v *= 10000;
      found = { amount: v, currency: 'AUD', raw: m[0].trim() };
    }
    // 35,000호주달러 · 3만5천 달러 · 35000불 · 35k AUD · 3천만 원 · 3500만원
    if (!found) {
      var rx = new RegExp(NUM + '\\s*(k|K)?\\s*(호주\\s*달러|호주\\s*불|달러|불|AUD|aud|원)', 'g');
      while ((m = rx.exec(t))) {
        var num = koNumber(m[1]); if (isNaN(num) || num <= 0) continue;
        if (m[2]) num *= 1000;
        var cur = /원/.test(m[3]) ? 'KRW' : 'AUD';
        found = { amount: num, currency: cur, raw: m[0].trim(), assumedAUD: /^(달러|불)$/.test(m[3].replace(/\s/g, '')) };
        break;
      }
    }
    // "예산은 3만5천", "학비 35000 정도" (number after a budget word, no currency)
    if (!found && (m = t.match(/(예산|학비|생활비|비용)\s*(?:은|는|이|가|으로|로)?\s*(?:약|대략|한)?\s*(\d[\d,]*\s*(?:만\s*\d*\s*천?|천|k)?|\d+\s*만\s*\d*\s*천?)(?!\s*(?:년|월|주|개|살|세|시간|%))/))) {
      var n2 = /k$/i.test(m[2].trim()) ? +m[2].replace(/[^\d.]/g, '') * 1000 : koNumber(m[2]);
      if (!isNaN(n2) && n2 >= 1000) found = { amount: n2, currency: n2 >= 1e6 ? 'KRW' : 'AUD', raw: m[0].trim(), assumedAUD: n2 < 1e6 };
    }
    if (!found && (m = t.match(/(?:^|[^\d가-힣])만\s*(호주\s*달러|불|달러)/))) found = { amount: 10000, currency: 'AUD', raw: m[0].trim(), assumedAUD: !/호주/.test(m[1]) };
    if (!found && /비용|예산|학비|유학|1\s*년에|일\s*년에/.test(t) && (m = t.match(/(\d+)\s*천(?!\s*[만백])\s*(?=이면|정도|으로|이요|이에요|이에|까지|원)/))) found = { amount: +m[1] * 1e7, currency: 'KRW', raw: m[0].trim(), assumedKRW: true };
    if (!found && (m = t.match(/(호주\s*달러|달러|불)\s*(?:로|으로)\s*(\d[\d,.]*\s*[만천]?)/))) { var n3 = koNumber(m[2]); if (!isNaN(n3) && n3 >= 1000) found = { amount: n3, currency: 'AUD', raw: m[0].trim(), assumedAUD: !/호주/.test(m[1]) }; }
    if (!found && /비용|예산|학비|생활비|1\s*년에|일\s*년에|연\s/.test(t) && (m = t.match(/(\d+\s*억(?:\s*\d+\s*천)?(?:\s*만)?|\d+\s*천\s*만|\d{2,4}\s*만)\s*(?=정도|이면|으로|까지|은|이|가|쯤)/))) { var n4 = koNumber(m[1]); if (!isNaN(n4) && n4 >= 1e6) found = { amount: n4, currency: 'KRW', raw: m[0].trim(), assumedKRW: true }; }
    var scope = parseBudgetScope(t);
    if (!scope && found && found.raw) { var before = t.slice(Math.max(0, t.indexOf(found.raw) - 10), t.indexOf(found.raw)); if (/학비|등록금/.test(before) && !/생활비/.test(t)) scope = 'tuition'; }
    if (!found && !scope) return null;
    var out = found || {};
    if (scope) out.scope = scope;
    if (/첫\s*해|1\s*년(?:\s*차)?|일\s*년|연간|1년\s*동안/.test(t) && found) out.period = 'firstYear';
    return out;
  }
  function parseBudgetScope(t) {
    if (/생활비\s*(까지|도|를?\s*포함|포함)|생활비\s*랑|생활비\s*와\s*학비|학비\s*(와|랑|하고|\+)\s*생활비|모든\s*비용|전부\s*(해서|포함|다)|총\s*(예산|비용|액)|다\s*합(쳐|해)|합쳐서|모두\s*포함|포함이에요|포함해서|포함된|all\s*in|including\s*living/i.test(t)) return 'all';
    if (/학비\s*(만|로만|만으로|만이에요|만요)|등록금\s*만|tuition\s*only|생활비\s*(는|은)?\s*(따로|별도|제외|빼고)|생활비\s*(미|불)포함/i.test(t)) return 'tuition';
    if (/^\s*(잘\s*)?모르겠|아직\s*몰라|확실하지\s*않|정하지\s*않았/.test(t) && t.length < 30) return 'unknown';
    return null;
  }
  api.parseBudget = parseBudget;

  function parseChild(text) {
    var m, out = {};
    if ((m = text.match(/(?:^|[^가-힣])(초|중|고)\s*([1-6])(?!\d)(?:\s*학년)?/))) {
      var stage = m[1], n = +m[2];
      if (!(stage !== '초' && n > 3)) out.grade = { stage: stage, n: n, ko: (stage === '초' ? '초등학교 ' : stage === '중' ? '중학교 ' : '고등학교 ') + n + '학년' };
    } else if ((m = text.match(/(중학교|고등학교|초등학교|초등|중학)\s*([1-6])\s*학년/))) {
      var st = m[1][0]; var nm = { '초': '초등학교', '중': '중학교', '고': '고등학교' }[st];
      out.grade = { stage: st, n: +m[2], ko: nm + ' ' + m[2] + '학년' };
    } else if ((m = text.match(/year\s*(\d{1,2})/i))) {
      out.grade = { stage: 'AU', n: +m[1], ko: 'Year ' + m[1] };
    }
    if ((m = text.match(/(\d{1,2})\s*(살|세)/))) out.age = +m[1];
    return (out.grade || out.age) ? out : null;
  }

  // Study level the student asks for (not a degree they already hold)
  function parseDegree(text) {
    if (/대학원\s*디플로마|graduate\s*(diploma|certificate)|그래드\s*(서트|디플)|그래쥬?에(잇|이트)\s*(디플로마|서티)|grad\s*cert|grad\s*dip/i.test(text)) return 'graddip';
    if (/석사|대학원|마스터|master|MBA|postgrad|포스트\s*그래드/i.test(text)) return 'master';
    if (/디플로마|diploma|TAFE|테이프|직업\s*교육/i.test(text)) return 'diploma';
    if (/학사(?!\s*(학위|졸업|있|따))|학부\s*(입학|진학|과정)|bachelor|대학교?\s*(입학|진학)/i.test(text)) return 'bachelor';
    return null;
  }
  api.parseDegree = parseDegree;
  var DEGREE_KO = { master: '석사', graddip: '대학원 디플로마', bachelor: '학사', diploma: '디플로마' };

  function parsePriorDegree(text) {
    if (/(회계|경영|경제|무역|세무)(학)?(과|학과|전공)?\s*(을|를)?\s*(졸업|전공)|경영학과|경제학과|회계학과|상경/.test(text)) {
      if (/회계(학)?\s*(과|전공)|회계학과|회계\s*(을|를)?\s*졸업/.test(text) && !/회계\s*전공(은|이)?\s*아니/.test(text)) return 'accounting';
      return 'business';
    }
    if (/회계\s*전공(은|이)?\s*아니|비\s*전공|전공(이|은)?\s*달라|전혀\s*다른\s*전공|문과|이과|공대|인문/.test(text)) return 'other';
    return null;
  }

  // Cities in order of mention, with "X 말고/대신 Y" handled as a replacement.
  function parseCities(text, prevCities) {
    var hits = [];
    RX.city.forEach(function (c) {
      var m = text.match(c[1]); if (m) hits.push({ key: c[0], at: m.index, len: m[0].length });
    });
    hits.sort(function (a, b) { return a.at - b.at; });
    var named = hits.map(function (h) { return h.key; });
    if (!named.length) return null;
    var removed = hits.filter(function (h) { return /^\s*(은|는|을|를)?\s*(말고|대신|빼고|제외)/.test(text.slice(h.at + h.len, h.at + h.len + 8)); }).map(function (h) { return h.key; });
    var keep = named.filter(function (k) { return removed.indexOf(k) < 0; });
    var prev = (prevCities || []).slice();
    if (removed.length && prev.length) {
      var out = prev.slice();
      removed.forEach(function (r, i) {
        var at = out.indexOf(r);
        if (at > -1) { if (keep[i]) out[at] = keep[i]; else out.splice(at, 1); }
      });
      keep.forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
      return { cities: dedupe(out).slice(0, 3), op: 'replace' };
    }
    if (keep.length === 1 && prev.length && prev.indexOf(keep[0]) < 0 && /(은|는)\s*(어때|어떨|요\?)|도\s*(같이|함께|비교|넣어|추가)|추가|비교해/.test(text)) {
      return { cities: dedupe(prev.concat(keep)).slice(0, 3), op: 'add' };
    }
    if (keep.length === 1 && prev.length > 1 && prev.indexOf(keep[0]) > -1 && !/만\s*(볼|할|으로|로|생각)|로\s*정했|으로\s*정했|하나만/.test(text)) {
      return null; // mentioning one of the compared cities is not a change
    }
    return { cities: dedupe(keep).slice(0, 3), op: 'set' };
  }
  function dedupe(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  // "고등학교 졸업했고", "전문대 유아교육과 나왔어요", "디플로마 졸업했는데": background, not the target
  var RX_DONE = /(고등학교|고교|중학교|초등학교|대학교|대학원|대학|전문대|학부|간호대|디플로마|학사)[^.,!?\n]{0,14}?(졸업|나왔|나와서|나오고|마쳤|마치고|수료)/g;
  function maskDone(text) { return text.replace(RX_DONE, function (m) { return ' '.repeat(m.length); }); }
  api.maskDone = maskDone;
  // A study word the engine doesn't know: kept verbatim, never swapped for another field
  var RX_OTHER = /(?:^|[\s,·(])([가-힣A-Za-z]{2,12}?)(?:을|를|은|는)?\s*(?:쪽\s*)?(?:으로\s*|로\s*)?(?:공부|과정|디플로마|학사|석사|전공|배우|자격증)/;
  var NOT_FIELD = /^(영어|호주|유학|어학|대학원|대학|학교|고등학교|중학교|초등학교|일|새로|어떤|무슨|이런|그런|학비|생활비|석사|학사|디플로마|본|진학|입학|연계|과정|현지|한국|나중|먼저|같이|바로|지금|그냥|이|저|그)$/;
  function syncOther(p) { if (p && p.field === 'other') FIELD.other = { ko: p.fieldRaw || '기타', en: '', level: p.degree === 'diploma' ? 'vet' : 'higher', study: p.fieldRaw || '기타 분야' }; return p; }
  api.syncOther = syncOther;

  api.parse = function (text, prev) {
    var now = api.today();
    var p = clone(prev || {});
    var d = {};
    text = String(text || '');
    var i, r;
    var core = maskDone(text);
    var pc = parseCities(text, p.cities || (p.city ? [p.city] : []));
    if (pc) { d.cities = pc.cities; d.cityOp = pc.op; }
    for (i = 0; i < RX.field.length; i++) {
      r = RX.field[i];
      if (r[1].test(core)) {
        if (r[0] === 'english' && (d.field || p.field)) continue;
        if (r[0] === 'business' && /경영학과|경영\s*전공|경영학\s*(을|를)?\s*전공|상경|경영학과를/.test(core) && RX.field.some(function (x) { return x[0] !== 'business' && x[0] !== 'english' && x[1].test(core); })) continue;
        if (r[0] === 'business' && /학부는?\s*경영|경영학?\s*(을|를)?\s*전공했/.test(core)) continue;
        d.field = r[0]; break;
      }
    }
    if (!d.field && !p.field) { var om = core.match(RX_OTHER); if (om && !NOT_FIELD.test(om[1]) && !/(에|에서|부터|까지|월|년|학기)$/.test(om[1]) && !RX.city.some(function (c) { return c[1].test(om[1]); })) { d.field = 'other'; d.fieldRaw = om[1].replace(/(을|를|은|는|이|가|쪽)$/, ''); } }
    if (RX.parent.test(text) && !/부모님(이|께서)?\s*(반대|걱정|지원)/.test(text)) d.applicant = 'parent';
    else if (RX.highschool.test(core)) d.applicant = 'highschool';
    else if (RX.professional.test(text)) d.applicant = 'professional';
    else if (RX.graduate.test(text)) d.applicant = 'graduate';
    else if (RX.student.test(text)) d.applicant = 'student';
    var s = parseStart(text, now); if (s) d.start = s;
    var e = parseEnglish(text); if (e) d.english = e;
    var b = parseBudget(text);
    if (b) {
      var nb = clone(p.budget || {});
      if (b.amount != null) { nb.amount = b.amount; nb.currency = b.currency; nb.raw = b.raw; nb.assumedAUD = !!b.assumedAUD; if (b.period) nb.period = b.period; if (!b.scope && p.budget && p.budget.amount !== b.amount) { /* keep scope */ } }
      if (b.scope) nb.scope = b.scope;
      if (nb.amount != null || nb.scope) d.budget = nb;
    }
    var c = RX.parent.test(text) ? parseChild(core) : null; if (!c && !RX.parent.test(text)) { var own = parseChild(core); if (own && own.grade) d.currentGrade = own.grade.ko; } if (c) { d.child = c; if (!d.applicant && !p.applicant) d.applicant = 'parent'; if (!d.field && !p.field && c.grade) d.field = c.grade.stage === '초' ? 'primary' : 'secondary'; }
    var pd = parsePriorDegree(text); if (pd) { d.priorDegree = pd; if (!d.applicant && !p.applicant) d.applicant = 'graduate'; }
    if (RX.englishPrep.test(text) && RX.directEntry.test(text)) d.compare = ['englishPrep', 'directEntry'];
    else if (RX.englishPrep.test(text) && (d.field || p.field) && (d.field || p.field) !== 'english') d.compare = ['englishPrep', 'directEntry'];
    var dg = parseDegree(core); if (dg) { d.degree = dg; if (/MBA/i.test(text) && !d.field && !p.field) d.field = 'business'; }
    if (/워킹\s*홀리데이|워홀|working\s*holiday|\bWHV\b/i.test(text)) { d.whv = true; var wm = text.match(/(\d+|일|반)\s*년\s*(?:정도|먼저|동안)?/); if (/(\d+)\s*개월/.test(text) && /워홀|워킹/.test(text)) d.whvMonths = +text.match(/(\d+)\s*개월/)[1]; else if (wm && /먼저|동안|일하/.test(text)) d.whvMonths = wm[1] === '반' ? 6 : (wm[1] === '일' ? 12 : +wm[1] * 12); }
    if (RX.accompany.test(text)) d.accompany = true;
    if (RX.homestay.test(text)) d.homestay = true;
    if (/혼자\s*(보내|가|지내)|홈스테이로/.test(text)) d.accompany = false;

    if (/MBA/i.test(text)) p._raw = 'MBA';
    if (/생활비[가를이]?\s*(덜|적게|싸|저렴|적은)|물가[가이]?\s*(낮|싸|저렴)|(싼|저렴한)\s*(도시|곳)/.test(text)) p.costPriority = true;
    var changed = [];
    Object.keys(d).forEach(function (k) {
      if (k === 'cityOp') return;
      if (JSON.stringify(p[k]) !== JSON.stringify(d[k])) {
        if (k === 'start' && d.start && p.start && d.start.month == null && p.start.month) d.start.month = p.start.month;
        p[k] = d[k]; changed.push(k);
      }
    });
    if (p.cities && p.cities.length) p.city = p.cities[0]; // compatibility
    if (d.field && d.field !== 'other') delete p.fieldRaw;
    syncOther(p);
    if (p.field && FIELD[p.field].level === 'school' && !p.applicant) p.applicant = 'parent';
    var intents = [];
    if (RX.visa.test(text)) intents.push('visa');
    if (RX.work.test(text)) intents.push('work');
    if (RX.budget.test(text) || b) intents.push('cost');
    if (RX.human.test(text)) intents.push('human');
    if (RX.unsure.test(text)) intents.push('unsure');
    if (/어디가\s*(더\s*)?(나|좋|맞)|어느\s*(도시|쪽|곳)|중\s*(어디|어느)|비교/.test(text) && (p.cities || []).length > 1) intents.push('compareCities');
    return { profile: p, detected: d, changed: changed, intents: intents };
  };

  // Where in the student's own words each fact was found (for the shared-element move).
  // Returns [{ kind: 'cities'|'field'|'start'|'budget'|'english', start, end }] sorted, non-overlapping.
  api.locate = function (text) {
    text = String(text || '');
    var out = [], m;
    RX.city.forEach(function (c) { var rx = new RegExp(c[1].source, 'ig'); while ((m = rx.exec(text))) out.push({ kind: 'cities', key: c[0], start: m.index, end: m.index + m[0].length }); });
    for (var i = 0; i < RX.field.length; i++) {
      if (RX.field[i][0] === 'english') continue;
      if ((m = text.match(RX.field[i][1]))) { var fs = m.index + (m[0].length - m[0].replace(/^[^가-힣A-Za-z]+/, '').length); out.push({ kind: 'field', start: fs, end: m.index + m[0].length + ((text.slice(m.index + m[0].length).match(/^(학|학과)/) || [''])[0].length) }); break; }
    }
    if ((m = text.match(/((?:20[2-3]\d\s*년|내후년|내년|올해)\s*)?(1[0-2]|[1-9])\s*월/))) out.push({ kind: 'start', start: m.index, end: m.index + m[0].length });
    else if ((m = text.match(/(20[2-3]\d\s*년|내후년|내년)\s*(초|중반|하반기|상반기)?/))) out.push({ kind: 'start', start: m.index, end: m.index + m[0].length });
    var b = parseBudget(text);
    if (b && b.raw) { var bi = text.indexOf(b.raw); if (bi > -1) { var pre = text.slice(Math.max(0, bi - 3), bi); var adj = /첫\s?해\s?$/.test(text.slice(0, bi).slice(-8)) ? 0 : 0; out.push({ kind: 'budget', start: bi - adj, end: bi + b.raw.length }); } }
    if ((m = text.match(/(?:아이엘츠|ielts|아엘)[^0-9\n]{0,14}?[4-9](?:\.[05])?/i))) out.push({ kind: 'english', start: m.index, end: m.index + m[0].length });
    else if ((m = text.match(RX_NO_TEST))) out.push({ kind: 'english', start: m.index, end: m.index + m[0].length });
    out.sort(function (a, z) { return a.start - z.start || z.end - a.end; });
    var res = [], last = -1;
    out.forEach(function (s) { if (s.start >= last) { res.push(s); last = s.end; } });
    return res;
  };

  // Structured edit from a form control. Returns a new profile.
  api.edit = function (profile, key, value) {
    var p = clone(profile || {});
    if (value === '' || value == null) { delete p[key]; if (key === 'cities') delete p.city; return p; }
    if (key === 'start' && typeof value === 'string') { var a = value.split('-'); value = { year: +a[0], month: +a[1] }; }
    if (key === 'english' && typeof value === 'string') {
      if (value === 'none') value = { test: null, score: null, level: 'none', noTest: true };
      else { var n = parseFloat(value); value = isNaN(n) ? { test: null, score: null, level: value } : { test: 'IELTS', score: n, level: n >= 7 ? 'high' : n >= 6 ? 'mid' : 'low' }; }
    }
    if (key === 'degree') { if (value) p.degree = value; else delete p.degree; return p; }
    if (key === 'budgetAmount') { p.budget = clone(p.budget || {}); p.budget.amount = +value; p.budget.currency = p.budget.currency || 'AUD'; p.budget.raw = null; return p; }
    if (key === 'budgetScope') { p.budget = clone(p.budget || {}); p.budget.scope = value; return p; }
    if (key === 'cities' && typeof value === 'string') value = value.split(',').filter(Boolean);
    if (key === 'child' && typeof value === 'string') value = parseChild(value) || { grade: { stage: '?', n: 0, ko: value } };
    p[key] = value;
    if (key === 'cities') p.city = value[0];
    if (key === 'city') p.cities = [value];
    if (key === 'field' && FIELD[value] && FIELD[value].level === 'school') p.applicant = 'parent';
    return p;
  };

  // ---------------------------------------------------------------- questions
  var Q = {
    field: { key: 'field', ko: '어떤 공부를 생각하고 계세요? 분야는 넓게 말씀하셔도 돼요.', options: ['간호', '회계', 'IT', '경영', '영어 과정', '중·고등학교(자녀)', '아직 모르겠어요'] },
    city: { key: 'city', ko: '생각해 두신 도시가 있으세요? 두 곳을 함께 적으시면 나란히 비교해 드려요.', options: ['브리즈번', '골드코스트', '시드니', '멜버른', '아직 미정'] },
    start: { key: 'start', ko: '언제쯤 시작하고 싶으세요? 대략적인 시기만 알려 주셔도 준비 일정을 거꾸로 짜 볼게요.', options: ['2027년 7월', '2028년 2월', '2028년 7월', '최대한 빨리'] },
    startChild: { key: 'start', ko: '자녀가 언제쯤 학교를 시작하면 좋을까요? 호주 학년은 보통 1월 말~2월 초에 시작해요(학교 확인 필요).', options: ['2027년 7월', '2028년 1~2월', '아직 미정'] },
    budgetScope: { key: 'budgetScope', ko: '', options: ['학비만이에요', '생활비까지 포함이에요', '잘 모르겠어요'] },
    budget: { key: 'budget', ko: '첫해 예산을 대략 알려 주시면 그 금액을 기준으로 비교할게요. 학비만인지, 생활비까지 포함인지도 함께 적어 주세요.', options: [] },
    english: { key: 'english', ko: '영어 시험을 보신 적이 있으세요? 아직이면 ‘아직’이라고 하셔도 돼요. 그럼 영어 과정부터 시작하는 길로 같이 짜 볼게요.', options: ['아직 안 봤어요', 'IELTS 5.5', 'IELTS 6.0', 'IELTS 6.5', 'IELTS 7.0 이상'] },
    child: { key: 'child', ko: '자녀가 지금 몇 학년인가요? 학년에 따라 배정 학년과 학교 선택이 달라져요.', options: ['초등학교 6학년', '중학교 1학년', '중학교 2학년', '중학교 3학년', '고등학교 1학년'] },
    priorDegree: { key: 'priorDegree', ko: '학부 전공이 회계나 경영 쪽인가요? 전공에 따라 맞는 과정 종류가 달라져요.', options: ['회계 전공', '경영·경제 전공', '다른 전공'] },
    accompany: { key: 'accompany', ko: '자녀가 혼자 지내나요, 아니면 부모님 한 분이 함께 지내실 계획인가요?', options: ['홈스테이로 혼자', '부모 동반', '아직 고민 중'] },
    applicant: { key: 'applicant', ko: '지금 상황을 알려 주세요. 대학 졸업자, 대학생, 직장인, 학부모 중 어디에 가까우세요?', options: ['대학 졸업자', '대학생', '직장인', '학부모'] }
  };
  api.questions = Q;

  function budgetLabel(b) {
    if (!b || b.amount == null) return '';
    if (b.currency === 'KRW') {
      var man = b.amount / 10000;
      return (man >= 10000 ? (man / 10000) + '억' : man.toLocaleString('ko-KR') + '만') + ' 원';
    }
    return Math.round(b.amount).toLocaleString('en-AU') + '호주달러';
  }
  api.budgetLabel = budgetLabel;
  function budgetSpoken(b) {
    if (!b || b.amount == null) return '';
    if (b.currency === 'KRW') return budgetLabel(b);
    return Math.round(b.amount).toLocaleString('en-AU') + '호주달러';
  }
  api.budgetSpoken = budgetSpoken;
  var SCOPE_KO = { tuition: '학비만', all: '생활비 포함', unknown: '포함 범위는 상담 때 정하기' };

  api.missing = function (p) {
    p = p || {}; syncOther(p);
    var out = [];
    var sk = p.skipped || {};
    if (!p.field) out.push('field');
    if (!p.cities || !p.cities.length) out.push('city');
    if (!p.start || (!p.start.month && !p.start.asap && !p.start.year)) out.push('start');
    else if (p.start.year && !p.start.month && !p.start.asap) out.push('startMonth');
    if (p.budget && p.budget.amount != null && !p.budget.scope) out.push('budgetScope');
    var lvl = p.field && FIELD[p.field] ? FIELD[p.field].level : null;
    if (lvl === 'school') {
      if (!p.child) out.push('child');
      if (p.accompany == null) out.push('accompany');
    } else if (p.field) {
      if (!p.applicant && p.field !== 'nursing' && p.field !== 'english') out.push('applicant');
      if (p.field !== 'english' && !p.english) out.push('english');
      if (p.field === 'accounting' && !p.priorDegree && (p.applicant === 'graduate' || p.applicant === 'professional')) out.push('priorDegree');
    }
    return out.filter(function (k) { return !sk[k]; });
  };
  api.skip = function (profile, key) { var p = clone(profile || {}); p.skipped = p.skipped || {}; p.skipped[key] = true; return p; };
  api.isSkipOption = function (option) { return /^(아직 미정|아직 모르겠어요|아직 고민 중)$/.test(option); };
  api.essentialMissing = function (p) {
    return api.missing(p).filter(function (k) { return k === 'field' || k === 'city' || k === 'start' || k === 'child'; });
  };

  api.nextQuestion = function (p) {
    var m = api.missing(p);
    // The budget scope comes first: it changes how every comparison reads.
    if (m.indexOf('budgetScope') > -1) {
      var amt = budgetSpoken(p.budget);
      return { key: 'budgetScope', ko: amt + josa(amt, '은', '는') + ' 학비만인가요, 생활비까지 포함인가요?', options: Q.budgetScope.options };
    }
    if (m.indexOf('startMonth') > -1 && api.essentialMissing(p).length === 0) {
      var school = p.field && FIELD[p.field] && FIELD[p.field].level === 'school';
      return { key: 'startMonth', ko: p.start.year + '년 몇 월에 시작하고 싶으세요? 학교마다 개강하는 달이 달라요.' + (school ? ' 호주 학교의 1학기는 보통 1월 말~2월 초에 시작해요(학교 확인 필요).' : ''), options: ['1월', '2월', '4월', '7월', '10월', '아직 모르겠어요'], year: p.start.year };
    }
    var k = m.filter(function (x) { return x !== 'startMonth'; })[0];
    if (!k) return null;
    if (k === 'start' && p.field && FIELD[p.field] && FIELD[p.field].level === 'school') return Q.startChild;
    return Q[k] || null;
  };

  // Quick-reply option → text the parser understands
  api.optionToText = function (key, option) {
    var map = {
      '회계 전공': '회계학과 졸업', '경영·경제 전공': '경영학과 졸업', '다른 전공': '다른 전공',
      '홈스테이로 혼자': '홈스테이로 혼자 보내요', '부모 동반': '엄마도 같이 가요', '아직 고민 중': '아직 고민',
      '아직 안 봤어요': '영어 시험은 아직 안 봤어요', 'IELTS 7.0 이상': 'IELTS 7.0', '중·고등학교(자녀)': '자녀 중고등학교',
      '대학 졸업자': '대학 졸업했어요', '대학생': '대학생이에요', '직장인': '직장인이에요', '학부모': '학부모예요',
      '2028년 1~2월': '2028년 1월', '아직 미정': '', '아직 모르겠어요': '',
      '학비만이에요': '학비만이에요', '생활비까지 포함이에요': '생활비까지 포함이에요', '잘 모르겠어요': '잘 모르겠어요'
    };
    return map[option] != null ? map[option] : option;
  };

  // ---------------------------------------------------------------- respond
  api.respond = function (text, state) {
    state = state || {}; syncOther(state.profile);
    var prevProfile = state.profile || {};
    var r = api.parse(text, prevProfile);
    // A bare answer to the scope question ("잘 모르겠어요") only counts as a scope answer
    if (state.lastAsk === 'budgetScope' && r.profile.budget && !r.profile.budget.scope) {
      if (/모르|글쎄|아직/.test(text)) { r.profile.budget.scope = 'unknown'; r.changed.push('budget'); }
    }
    if (state.lastAsk === 'startMonth' && prevProfile.start && prevProfile.start.year && r.detected.start && r.detected.start.month && !/20[2-3]\d|내년|내후년|올해/.test(text)) {
      r.profile.start = { year: prevProfile.start.year, month: r.detected.start.month }; r.detected.start = r.profile.start;
    }
    if (state.lastAsk === 'child' && !r.profile.child) { var ch = parseChild(text); if (ch) { r.profile.child = ch; r.detected.child = ch; r.changed.push('child'); } }
    if (state.lastAsk === 'english' && !r.profile.english && /아직|안\s*봤|없어|없습|못\s*봤/.test(text)) {
      r.profile.english = { test: null, score: null, level: 'none', noTest: true }; r.detected.english = r.profile.english; r.changed.push('english');
    }
    var p = r.profile;
    var notes = [];
    var understood = [];
    var dt = r.detected;
    if (dt.applicant) understood.push(APPLICANT[dt.applicant].ko);
    if (dt.field || dt.degree) understood.push(fieldLabel(p));
    if (dt.whv) understood.push('워킹홀리데이 먼저' + (p.whvMonths ? ' (약 ' + p.whvMonths + '개월)' : ''));
    if (dt.cities) understood.push(dt.cities.length > 1 ? dt.cities.map(cityKo).join('·') + ' 비교' : cityKo(dt.cities[0]));
    if (dt.start) understood.push(dt.start.asap ? '가능한 빨리 시작' : dt.start.month ? ym(dt.start) + ' 시작' : dt.start.year + '년 시작 (달 미정)');
    if (dt.budget && dt.budget.amount != null) understood.push((p.budget.period === 'firstYear' ? '첫해 ' : '예산 ') + budgetLabel(p.budget) + (p.budget.scope ? ' · ' + SCOPE_KO[p.budget.scope] : ''));
    else if (dt.budget && dt.budget.scope) understood.push('예산 ' + SCOPE_KO[dt.budget.scope]);
    if (dt.english) understood.push(engLabel(dt.english));
    if (dt.child) understood.push(dt.child.grade ? dt.child.grade.ko : '자녀 ' + dt.child.age + '세');
    if (dt.priorDegree) understood.push({ accounting: '회계 전공', business: '경영·경제 계열 전공', other: '비상경 전공' }[dt.priorDegree]);
    if (dt.compare) understood.push('영어 과정 먼저와 바로 입학 비교');
    if (dt.accompany === true) understood.push('부모 동반 희망');
    if (dt.accompany === false) understood.push('자녀 단독(홈스테이 등)');

    if (dt.whv) notes.push({ type: 'route', ko: '워킹홀리데이로 먼저 지내다 학생비자로 바꾸는 순서로 이해했어요. 비자를 바꾸는 시점과 조건은 개인별로 달라서 등록 이민 상담사가 확인해 드려요. 계획에는 워킹홀리데이 기간을 따로 두고, 공부 시작부터 날짜를 붙였어요.' });
    if (r.intents.indexOf('visa') > -1 && !dt.whv) notes.push({ type: 'route', ko: '비자 조건은 에듀영의 등록 이민 상담사가 개인 상황에 맞춰 직접 확인해 드려요. 이 질문은 상담 요청에 함께 보낼 수 있게 적어 둘게요.' });
    if (r.intents.indexOf('work') > -1) notes.push({ type: 'route', ko: '학업 중 일할 수 있는 범위는 비자 조건에 따라 달라서 상담사가 최신 기준으로 안내해 드려요.' });
    if (p.budget && p.budget.currency === 'KRW' && dt.budget && dt.budget.amount != null) notes.push({ type: 'info', ko: '원화 예산은 환율에 따라 호주달러 금액이 달라져요. 상담 때 기준 환율을 정해 같이 계산해요.' });
    if (p.budget && p.budget.assumedAUD && dt.budget && dt.budget.amount != null) notes.push({ type: 'info', ko: '달러는 호주달러로 이해했어요. 다른 통화라면 알려 주세요.' });
    if (r.intents.indexOf('human') > -1) notes.push({ type: 'human', ko: '지금 바로 상담사와 이야기할 수도 있어요. 아래에서 함께 보낼 내용만 고르면 돼요.' });
    if (r.intents.indexOf('compareCities') > -1 && p.cities && p.cities.length > 1) {
      notes.push({ type: 'answer', ko: '어느 도시가 예산에 더 맞는지는 학교별 학비와 숙소 견적이 나와야 말씀드릴 수 있어요. 차이는 도시보다 학교와 숙소 형태에서 더 크게 나요. 그래서 두 도시를 같은 기준으로 나란히 놓고, 상담사가 같은 조건으로 견적을 확인하도록 계획에 넣었어요.' });
    }
    var start = p.start && p.start.month ? p.start : null;
    if (start) {
      var mu = monthsBetween(api.today(), new Date(start.year, start.month - 1, 1));
      if (mu < 0) notes.push({ type: 'warn', ko: ym(start) + '은 이미 지났어요. 다음 입학 시기로 볼까요?' });
      else if (mu <= 4 && FIELD[p.field || 'business'].level !== 'english' && (!state.profile || JSON.stringify(state.profile.start) !== JSON.stringify(p.start))) notes.push({ type: 'warn', ko: ym(start) + '까지 약 ' + mu + '개월 남아 일정이 빠듯해요. 지원·서류·비자 준비 기간을 생각해 다음 입학 시기도 함께 보여 드릴게요.' });
    }
    if (dt.english && dt.english.noTest && p.field && FIELD[p.field].level !== 'english' && FIELD[p.field].level !== 'school') {
      notes.push({ type: 'info', ko: '영어 시험 전이라 점수는 묻지 않을게요. 대신 영어 과정부터 시작하는 길과 시험을 보고 바로 입학하는 길을 함께 정리해 뒀어요.' });
    }

    var essential = api.essentialMissing(p);
    var ask = api.nextQuestion(p);
    var ready = essential.length === 0;
    var questionsForAdviser = (state.questionsForAdviser || []).slice();
    if (r.intents.indexOf('visa') > -1 || r.intents.indexOf('work') > -1) questionsForAdviser.push(text);

    var lead;
    if (!understood.length && (!r.intents.length || r.intents.indexOf('unsure') > -1)) lead = '아직 정하지 않은 게 많아도 괜찮아요. 몇 가지만 같이 정리해 볼게요.';
    else if (understood.length) lead = understood.join(' · ') + '(으)로 이해했어요.'.replace('(으)로', roJosa(understood[understood.length - 1]));
    else lead = '네, 말씀하신 내용을 계획에 반영할게요.';
    var textOut = lead;
    notes.forEach(function (n) { textOut += '\n' + n.ko; });
    if (ask) textOut += '\n' + ask.ko;

    return {
      profile: p, detected: r.detected, changed: r.changed, intents: r.intents,
      understood: understood, lead: lead, notes: notes, ask: ask, ready: ready,
      canDraft: !!p.field,
      questionsForAdviser: questionsForAdviser, text: textOut
    };
  };

  function cityKo(k) { return CITY[k] ? CITY[k].ko : k; }

  // ---------------------------------------------------------------- routes (no fees)
  function routes(p) {
    var f = FIELD[p.field] || FIELD.business;
    var lvl = p.english ? p.english.level : null;
    var noScore = !lvl || lvl === 'none';
    var weak = noScore || lvl === 'low';
    var eng = p.english;
    if (f.level === 'school') {
      return [
        { id: 'state', name: '공립학교 국제학생 프로그램', fit: 'recommended', why: '지역 학생과 같은 교실에서 시작해요. 배정과 정원은 시기마다 달라 확인이 필요해요.' },
        { id: 'independent', name: '사립학교(독립·가톨릭 계열)', fit: 'alternative', why: '학교별 특색과 국제학생 지원이 달라요. 입학 절차와 대기 기간은 학교마다 달라 확인이 필요해요.' },
        { id: 'living', name: p.accompany ? '부모 동반 거주' : '홈스테이(학교·기관 배정)', fit: 'living', why: p.accompany ? '부모 체류 조건은 등록 이민 상담사가 확인해요.' : '만 18세 미만은 숙소·보호 요건이 있어 상담사가 확인해요.' }
      ];
    }
    if (f.level === 'english') {
      return [
        { id: 'general', name: '일반 영어', fit: 'recommended', why: '생활 영어와 적응에 집중해요. 시작일이 자주 열리는 편이지만 학교마다 확인이 필요해요.' },
        { id: 'exam', name: '시험 대비(IELTS 등)', fit: 'possible', why: '진학 목표 점수가 있을 때 효율적이에요.' },
        { id: 'eap', name: '진학 영어 → 본 과정', fit: 'alternative', why: '진학할 학교와 연계되면 시험 부담이 줄 수 있어요. 연계 여부는 학교 확인이 필요해요.' }
      ];
    }
    var dg = degreeOf(p);
    if (p.field === 'other' && !dg) dg = 'bachelor';
    var main = dg === 'master' ? (p.field === 'business' && /MBA/i.test(p._raw || '') ? 'MBA' : f.study + ' 석사') : dg === 'graddip' ? f.study + ' 대학원 디플로마' : dg === 'diploma' ? f.study + ' 디플로마' : f.study + ' 학사';
    var out = [];
    out.push({ id: 'pathway', name: '영어 과정 먼저 → ' + main, fit: weak ? 'recommended' : 'possible',
      why: noScore ? (eng ? '시험 점수 없이 시작할 수 있는 길이에요. ' : '영어 점수가 없거나 모자라도 시작할 수 있는 길이에요. ') + '영어 과정 기간은 레벨 진단 후 정해지고, 수료로 입학 영어 조건을 대신할 수 있는지는 학교마다 달라 확인이 필요해요.'
        : '현지 수업 방식에 먼저 적응해요. 연계 조건은 학교마다 달라 확인이 필요해요.' });
    out.push({ id: 'direct', name: main + ' 바로 입학', fit: lvl === 'high' ? 'recommended' : weak ? 'stretch' : 'possible',
      why: noScore ? '시험을 보고 입학 점수를 맞추면 가장 짧아요. ' + (p.field === 'nursing' ? '간호는 영어 요건이 높은 편이에요. ' : '') + '필요한 점수는 학교마다 달라 확인이 필요해요.'
        : '가장 짧은 경로예요. 지금 점수(' + engLabel(p.english) + ')가 입학 기준에 맞는지 학교 확인이 필요해요.' });
    if (dg === 'master') out.push({ id: 'graddip', name: 'Graduate Certificate → ' + main + ' 연계', fit: 'alternative', why: '짧은 대학원 과정으로 시작해 석사로 이어 가는 길이에요. 연계 여부와 학점 인정은 학교 확인이 필요해요.' });
    else if (dg === 'graddip') out.push({ id: 'graddip', name: main + ' → ' + f.study + ' 석사 연계', fit: 'alternative', why: '디플로마를 마친 뒤 석사로 이어지는지는 학교 확인이 필요해요.' });
    else if (dg === 'diploma') out.push({ id: 'diploma', name: main + ' → 학사 연계', fit: 'alternative', why: '디플로마 뒤 학사로 이어 갈 때 학점 인정 범위는 학교마다 달라 확인이 필요해요.' });
    else out.push({ id: 'diploma', name: (p.field === 'nursing' ? '간호' : f.study) + ' 디플로마 → 학사 연계', fit: 'alternative', why: '학점 인정과 연계 조건이 학교마다 크게 달라 확인이 필요해요.' });
    var rank = { recommended: 0, possible: 1, stretch: 2, alternative: 3, living: 9 };
    out.sort(function (a, b) { return rank[a.fit] - rank[b.fit]; });
    return out;
  }

  // Level actually planned: the requested degree, else inferred from the student's situation
  function degreeOf(p) {
    if (p.degree) return p.degree;
    var f = p.field ? FIELD[p.field] : null;
    if (!f || f.level === 'school' || f.level === 'english') return null;
    if (f.level === 'vet') return 'diploma';
    if (p.field !== 'nursing' && (p.applicant === 'graduate' || p.applicant === 'professional' || p.priorDegree)) return 'master';
    return 'bachelor';
  }
  api.degreeOf = degreeOf;
  function fieldLabel(p) {
    syncOther(p);
    if (p.field === 'other') return (p.fieldRaw || '기타 분야') + (p.degree ? ' ' + DEGREE_KO[p.degree] : '') + ' · 상담사 확인';
    var f = p.field ? FIELD[p.field] : null;
    if (!f) return p.degree ? DEGREE_KO[p.degree] + ' (분야 미정)' : '분야 미정';
    return p.degree ? f.study + ' ' + DEGREE_KO[p.degree] : f.study;
  }
  api.fieldLabel = fieldLabel;

  // ---------------------------------------------------------------- city facts (general, checkable)
  var MORNING = {
    brisbane: { place: '브리즈번강, 캥거루 포인트', line: '시티캣 페리·버스·기차가 트랜스링크(Translink) 한 체계로 이어져요.', mode: '시티캣 페리' },
    goldcoast: { place: '숙소 근처 정류장', line: 'G:link 트램이 사우스포트·서퍼스 파라다이스·브로드비치를 잇고, 버스와 함께 트랜스링크 체계예요.', mode: 'G:link 트램' },
    sunshinecoast: { place: '숙소 근처 정류장', line: '버스가 중심이고 트랜스링크 체계예요.', mode: '버스' },
    cairns: { place: '숙소 근처 정류장', line: '버스가 중심이고 트랜스링크 체계예요.', mode: '버스' },
    sydney: { place: '숙소 근처 역이나 선착장', line: '기차·버스·페리·경전철을 오팔(Opal) 카드나 비접촉 결제로 타요.', mode: '기차·페리' },
    melbourne: { place: '숙소 근처 정류장', line: '트램이 도심을 촘촘히 다니고, 도심 일부는 무료 트램 구간이에요. 교통카드는 마이키(myki)예요.', mode: '트램' },
    perth: { place: '숙소 근처 역', line: '트랜스퍼스(Transperth) 기차·버스를 스마트라이더(SmartRider)로 타요.', mode: '기차·버스' },
    adelaide: { place: '숙소 근처 정류장', line: '애들레이드 메트로 트램·버스·기차를 메트로카드(metroCARD)로 타요.', mode: '트램·버스' },
    canberra: { place: '숙소 근처 정류장', line: '경전철과 버스가 다녀요.', mode: '경전철·버스' },
    hobart: { place: '숙소 근처 정류장', line: '버스가 중심이에요.', mode: '버스' }
  };
  api.morning = MORNING;

  function cityColumn(key, p, startYM, provisional) {
    var c = CITY[key], mo = MORNING[key] || { place: '', line: '', mode: '대중교통' };
    var m = startYM ? startYM.month : null;
    return {
      key: key, ko: c.ko, en: c.en, state: c.state,
      season: m ? m + '월 · ' + season(m) + (provisional ? ' (' + m + '월 기준)' : '') : '시작 시기를 정하면 계절을 알려 드려요',
      timeDiff: m ? timeDiffKo(key, m) : timeDiffKo(key, 7).replace(/ · .*/, ''),
      transport: mo.line + ' 노선은 학교와 숙소가 정해지면 확인해요.',
      course: p.field ? (FIELD[p.field].level === 'school' ? '학교 후보와 통학 거리 비교 · ' + CHECK : fieldLabel(p) + ' 과정을 여는 학교와 ' + (m && !provisional ? m + '월 개강 여부 확인 필요' : '개강하는 달 확인 필요')) : '분야를 정하면 학교 후보를 좁혀요',
      living: '생활비는 숙소 형태에 따라 차이가 커서 상담사가 함께 확인해요.',
      morning: { time: '07:40', place: mo.place, mode: mo.mode }
    };
  }

  // ---------------------------------------------------------------- plan
  function timelineRows(p, level, start) {
    var now = api.today();
    var nowYM = { year: now.getFullYear(), month: now.getMonth() + 1 };
    var eng = p.english;
    var noScore = !eng || eng.level === 'none';
    var rows;
    if (level === 'school') {
      rows = [
        [-6, 'compare', '학교 유형·지역 비교', '공립·사립, 통학 거리, 국제학생 지원'],
        [-5, 'docs', '자녀 서류 준비', '최근 성적표·재학증명서 영문본, 여권'],
        [-4, 'apply', '입학 신청', '접수 시기와 정원 · ' + CHECK],
        [-3, 'care', '숙소·보호 방식 정하기', '홈스테이 또는 부모 동반 · 요건은 상담사 확인'],
        [-2, 'visa', '학생비자 준비', '조건·서류는 등록 이민 상담사와 확인'],
        [-1, 'pack', '출국 준비', '교복, 학용품, 항공권, 유학생 보험(OSHC)']
      ];
    } else if (level === 'english') {
      rows = [
        [-3, 'goal', '목표와 기간 정하기', '생활 영어인지, 진학 준비인지'],
        [-2, 'enrol', '어학원 비교·등록', '시작일은 대개 자주 열려요 · ' + CHECK],
        [-1, 'pack', '비자·숙소·항공 준비', '비자 조건은 상담사 확인']
      ];
    } else {
      rows = [
        [-8, 'compare', '도시별 학교 후보 좁히기', p.cities && p.cities.length > 1 ? p.cities.map(cityKo).join('·') + ' 학교를 같은 기준으로 비교하기' : '학교 후보 비교하기'],
        [-7, 'english', !eng ? '영어 수준 확인, 시험 일정 잡기' : noScore ? '영어 레벨 진단, 시험 일정 잡기' : '영어 점수 유효기간 확인', noScore ? '영어 과정부터 할지, 시험 후 바로 입학할지 정하는 기준이 돼요' : '입학 기준 점수는 ' + CHECK],
        [-6, 'docs', '지원 서류 준비', '졸업·성적 증명서 영문본, 여권'],
        [-5, 'apply', '입학 지원', '마감과 처리 기간은 학교마다 달라요'],
        [-3, 'coe', '오퍼 수락, 입학 확인서(CoE) 받기', '보증금·서류는 학교 안내 기준'],
        [-2, 'visa', '학생비자 신청 · 유학생 보험(OSHC) 가입', '재정 증빙 등 조건은 등록 이민 상담사가 최신 기준으로 확인해요'],
        [-1, 'pack', '숙소·항공권 준비', p.budget && p.budget.scope === 'all' ? '학교별 학비와 숙소 형태에 따라 예산이 크게 달라져요' : '숙소 형태부터 정해요']
      ];
    }
    if (p.budget && p.budget.scope === 'all' && level !== 'school') {
      rows.splice(1, 0, [-8, 'living', '숙소 형태별 생활비 확인', '예산에 생활비가 포함돼 있어 학비와 함께 봐야 해요']);
    }
    if (start && monthsBetween(now, new Date(start.year, start.month - 1, 1)) >= 10 && noScore && level === 'higher') {
      rows.push([-4, 'retake', '시험 결과에 따라 경로 다시 정하기', '점수가 나오면 바로 입학도 검토할 수 있어요']);
      rows.sort(function (a, b) { return a[0] - b[0]; });
    }
    // v2: when the English-course route is the one to look at first, the plan shows where it sits
    var weakEng = noScore || (eng && (eng.level === 'low' || eng.level === 'mid'));
    if ((level === 'higher' || level === 'vet') && weakEng && start) {
      rows.push([-1, 'elicos', '영어 과정 먼저 가는 경우: 출국 시기 다시 잡기', '영어 과정 기간만큼 출국과 시작이 앞당겨져요. 기간은 레벨 진단 후 정해져요']);
      rows.sort(function (a, b) { return a[0] - b[0]; });
    }
    return rows.map(function (r) {
      var at = addMonths(start.year, start.month, r[0]);
      var late = cmpYM(at, nowYM) < 0;
      if (late) at = nowYM;
      return { id: 'prep:' + r[1], at: at, when: cmpYM(at, nowYM) === 0 ? ym(at) + ' · 지금' : ym(at), title: r[2], note: r[3], compressed: late };
    });
  }

  function arrivalWeek(p, cols, start) {
    var keys = cols.map(function (c) { return c.key; });
    var m = start ? start.month : 7;
    var per = function (fn) { var o = {}; keys.forEach(function (k) { o[k] = fn(k); }); return o; };
    var school = p.field && FIELD[p.field].level === 'school';
    var noScore = !p.english || p.english.level === 'none';
    var days = [
      { id: 'day:mon', day: '월', time: '07:40', title: school ? '등굣길 같이 걸어 보기' : '첫 통학길 미리 가 보기',
        per: per(function (k) { return MORNING[k] ? MORNING[k].mode + ' · ' + MORNING[k].place : '대중교통'; }),
        check: '노선은 학교·숙소가 정해지면 확인' },
      { id: 'day:tue', day: '화', time: '10:00', title: school ? '학교 오리엔테이션, 교복 받기' : '오리엔테이션, 학생증 만들기', check: '일정 ' + CHECK },
      { id: 'day:wed', day: '수', time: '13:00', title: '은행 계좌, 휴대폰 개통, 교통카드', per: per(function (k) { return { brisbane: '고 카드(go card)', goldcoast: '고 카드(go card)', sunshinecoast: '고 카드(go card)', cairns: '교통카드·비접촉 결제(지역별 확인)', sydney: '오팔(Opal) 카드', melbourne: '마이키(myki)', perth: '스마트라이더(SmartRider)', adelaide: '메트로카드(metroCARD)' }[k] || '교통카드'; }) },
      { id: 'day:thu', day: '목', time: '09:00', title: school ? '첫 수업, 담임·국제학생 담당 만나기' : (p.field && FIELD[p.field].level === 'higher' && noScore ? '반 배정(영어 과정)·수강 신청' : '수강 신청, 시간표 확정'), check: CHECK },
      { id: 'day:fri', day: '금', time: '16:00', title: '첫 주에 생긴 질문 정리하기', note: '에듀영 상담사와 이어서 확인할 일을 적어 두세요.' },
      { id: 'day:weekend', day: '주말', time: '19:00', title: '장보기, 동네 익히기, 집에 안부 전화', per: per(function (k) { var sc = seoulClock(k, m, 19); return '이곳 저녁 7시는 서울 ' + sc + (/분$/.test(sc) ? '이에요' : '예요'); }) }
    ];
    return days;
  }

  function settlingRows(p, start) {
    var level = p.field ? FIELD[p.field].level : 'higher';
    var s = start;
    var r = level === 'school'
      ? [[1, 'settle:m1', '첫 텀 적응', '친구 한두 명, 방과 후 활동 하나'], [2, 'settle:m2', '학부모 상담', '학교 상담 일정 ' + CHECK], [5, 'settle:m5', '다음 학기 준비', '학년·과목 선택']]
      : [[1, 'settle:m1', '첫 과제', '인용 방식과 토론식 수업에 익숙해지기'], [2, 'settle:m2', '학기 중간 점검', '수업·생활 리듬 돌아보기'], [4, 'settle:m4', '첫 학기 끝', '학기 일정 ' + CHECK]];
    return r.map(function (x) { var at = addMonths(s.year, s.month, x[0]); return { id: x[1], at: at, when: ym(at), title: x[2], note: x[3] }; });
  }

  function nextRows(p, start) {
    var level = p.field ? FIELD[p.field].level : 'higher';
    var out = [{ id: 'next:term2', when: '두 번째 학기', title: level === 'school' ? '학년 진급과 다음 해 계획' : '다음 학기 수강 계획', note: '에듀영 담당 상담사와 이어서 확인해요' }];
    if (p.field === 'nursing') out.push({ id: 'next:reg', when: '졸업 전', title: '간호사 등록 요건 확인', note: '대학과는 별도의 기관 기준이라 상담에서 확인해요' });
    if (p.field === 'accounting') out.push({ id: 'next:cpa', when: '과정 중', title: '전문 회계 단체 인증 여부 확인', note: '과정별로 달라요 · ' + CHECK });
    out.push({ id: 'next:after', when: '졸업 후', title: level === 'school' ? '대학 진학 경로' : '진로와 다음 비자', note: '비자는 등록 이민 상담사가 확인해요' });
    return out;
  }

  api.buildPlan = function (p) {
    p = clone(p || {}); syncOther(p);
    var f = p.field ? FIELD[p.field] : null;
    var level = f ? f.level : 'higher';
    var now = api.today();
    var start = p.start && p.start.month ? { year: p.start.year, month: p.start.month } : null;
    if (!start && p.start && p.start.asap) start = addMonths(now.getFullYear(), now.getMonth() + 1, 5);
    var provisional = false;
    if (!start && p.start && p.start.year) { provisional = true; start = { year: p.start.year, month: p.start.part === 'mid' ? 7 : (level === 'school' || level === 'english') ? 1 : 2 }; }
    var cities = (p.cities && p.cities.length ? p.cities : (p.city ? [p.city] : [])).filter(function (k) { return CITY[k]; });
    var cols = cities.map(function (k) { return cityColumn(k, p, start, provisional); });
    var mu = start ? monthsBetween(now, new Date(start.year, start.month - 1, 1)) : null;
    var lead = level === 'school' ? 5 : level === 'english' ? 2 : 6;
    var tight = mu != null && mu < lead;
    var alternatives = [];
    if (tight && level !== 'english') {
      var cand = level === 'school' ? [1, 4, 7, 10] : [2, 3, 7];
      for (var y = start.year; y <= start.year + 1 && alternatives.length < 2; y++) {
        cand.forEach(function (m) {
          if (alternatives.length >= 2) return;
          var mm = monthsBetween(now, new Date(y, m - 1, 1));
          if (mm >= lead && !(y === start.year && m === start.month)) alternatives.push({ year: y, month: m, label: ym({ year: y, month: m }) });
        });
      }
    }
    var b = p.budget || null;
    var eng = p.english || null;
    var noScore = !eng || eng.level === 'none';

    // facts: stable ids → displayed strings (diffPlans compares these)
    var facts = {};
    facts.cities = cols.length ? cols.map(function (c) { return c.ko; }).join(' · ') : '도시 미정';
    facts.field = fieldLabel(p);
    facts.start = provisional ? start.year + '년 (달 미정)' : start ? ym(start) + (p.start && p.start.asap ? '(가능한 빨리)' : '') : '시작 시기 미정';
    facts.season = start ? start.month + '월 · ' + season(start.month) + (provisional ? ' (' + start.month + '월 기준)' : '') : '—';
    facts.prep = mu != null ? (mu < 0 ? '이미 지난 시기예요' : '약 ' + mu + '개월' + (provisional ? ' (' + start.month + '월 기준)' : '')) : '—';
    facts.tight = tight ? ym(start) + '은 빠듯해요 → ' + (alternatives[0] ? alternatives[0].label + '도 함께 검토' : '다음 입학 시기 검토') : (mu != null && mu >= 0 ? '약 ' + mu + '개월이면 서두르지 않고 준비할 수 있어요 · 지원 마감은 학교마다 달라요' : '—');
    facts.budget = b && b.amount != null ? (b.period === 'firstYear' ? '첫해 ' : '') + budgetLabel(b) : '아직 말하지 않았어요';
    facts.budgetScope = b && b.amount != null ? (b.scope ? SCOPE_KO[b.scope] : '학비만? 생활비 포함?') : '—';
    facts.monthly = b && b.amount != null && b.currency === 'AUD' && b.scope === 'all' && (b.period === 'firstYear' || !b.period) ? '학비와 생활비를 합쳐 12개월로 나누면 한 달 약 ' + (Math.round(b.amount / 12 / 10) * 10).toLocaleString('en-AU') + '호주달러' : '—';
    facts.budgetMeaning = !b || b.amount == null ? '예산을 알려 주시면 그 금액을 기준으로 비교해요'
      : b.scope === 'all' ? '학비와 생활비를 모두 이 안에서 해결해야 해서 학교·숙소 선택 폭이 좁아질 수 있어요. 학생비자 재정 증빙 기준과도 맞춰 봐야 해요.'
      : b.scope === 'tuition' ? '이 금액은 학비에만 써요. 생활비는 따로 준비해야 하고, 상담사가 숙소 형태별로 함께 확인해요.'
      : b.scope === 'unknown' ? '두 경우를 모두 열어 두고, 상담사가 학비와 생활비를 나눠서 확인해요.'
      : '학비만인지, 생활비까지인지에 따라 계획이 달라져요.';
    facts.english = eng ? (eng.noTest || eng.level === 'none' ? '영어 시험 전' : engLabel(eng)) : (level === 'school' || level === 'english' ? '—' : '아직 말하지 않았어요');
    facts.englishRoute = level === 'school' ? '학교별 영어 지원 · ' + CHECK : level === 'english' ? '레벨 테스트 후 반 배정' : !eng ? '영어 점수를 알려 주시면 영어 과정부터 할지, 바로 입학할지 같이 볼게요' : noScore
      ? (mu != null && mu >= 10 ? '준비 기간이 ' + facts.prep + '이라 시험을 보고 바로 입학하는 길도 검토할 수 있어요' : '영어 과정 먼저 시작하는 길이 현실적이에요 · 기간은 레벨 진단 후 결정')
      : eng.level === 'high' ? '바로 입학을 먼저 검토해요 · 입학 기준 점수 ' + CHECK : '영어 과정 먼저와 바로 입학을 같이 비교해요 · 기준 점수 ' + CHECK;

    if (p.whv) facts.whv = '워킹홀리데이 먼저' + (p.whvMonths ? ' · 약 ' + p.whvMonths + '개월' : '') + ' → 학생비자로 공부 시작 · 비자 전환 조건은 등록 이민 상담사 확인';
    if (provisional) facts.provisional = start.year + '년 ' + start.month + '월을 기준으로 짰어요. 시작할 달을 고르면 다시 계산해요.';
    var owner = (level === 'school' || p.applicant === 'parent') ? '자녀의 ' : '나의 ';
    var title = (cols.length ? owner + cols.map(function (c) { return c.ko; }).join('·') + ' ' : owner + '호주 ') + (f ? fieldLabel(p) + ' 유학 계획' : '유학 계획');

    var chapters = [];
    if (start && p.whv) {
      chapters.push({ key: 'whv', title: '워킹홀리데이 기간', en: 'Working holiday', range: p.whvMonths ? '약 ' + p.whvMonths + '개월 · 공부 시작 전' : '공부 시작 전',
        items: [{ id: 'whv:visa', when: '출발 전', title: '워킹홀리데이 비자 조건 확인', note: '나이 기준과 신청 조건은 등록 이민 상담사가 확인해요' },
                { id: 'whv:switch', when: '워홀 기간 중', title: '학생비자로 바꾸는 시점 정하기', note: '바꾸는 시점과 조건은 개인별로 달라 확인 필요' },
                { id: 'whv:scope', when: '이 계획', title: '공부를 시작하는 부분부터 날짜를 붙였어요', note: '워홀 일정은 상담 때 함께 맞춰요' }] });
    }
    if (start) {
      chapters.push({ key: 'prep', title: '준비', en: 'Preparation', range: (timelineRows(p, level, start)[0] || {}).when, items: timelineRows(p, level, start) });
      var dep = addMonths(start.year, start.month, -1);
      chapters.push({ key: 'depart', title: '출국', en: 'Departure', range: ym(dep) + ' 말~' + (dep.year === start.year ? start.month + '월' : ym(start)) + ' 초',
        items: [{ id: 'depart:date', when: ym(dep) + ' 말 ~ ' + ym(start) + ' 초', title: '출국일 정하기', note: '오리엔테이션 일정에 맞춰요 · ' + CHECK },
                { id: 'depart:season', when: '짐 싸기', title: '호주는 ' + start.month + '월에 ' + season(start.month) + '이에요', note: season(start.month) === '겨울' ? '한국 여름에 출발해 호주 겨울에 도착해요. 겉옷을 챙기세요.' : season(start.month) === '여름' ? '한국 겨울에 출발해 호주 여름에 도착해요. 여름옷 위주로 챙기세요.' : '서울과 반대 계절이에요' }] });
      chapters.push({ key: 'arrival', title: '도착 첫 주', en: 'Arrival week', range: ym(start) + ' · 개강 전후', days: arrivalWeek(p, cols, start) });
      chapters.push({ key: 'settle', title: '정착', en: 'Settling in', range: ym(addMonths(start.year, start.month, 1)) + ' ~', items: settlingRows(p, start) });
      chapters.push({ key: 'next', title: '그다음', en: 'What comes next', range: '첫 학기 이후', items: nextRows(p, start) });
    }

    var checks = consultantChecks(p, cols, start, level);
    var issue = issueSentence(p, cols, start, level);

    var uncertainties = [
      { id: 'u:fees', ko: (start ? start.year : '해당 연도') + '년 학비는 학교 공지 기준으로 담당 상담사가 확인해 드려요.' },
      { id: 'u:living', ko: '생활비는 도시와 숙소 형태에 따라 차이가 커서 담당 상담사가 함께 확인해 드려요.' },
      { id: 'u:visa', ko: '비자 조건은 에듀영의 등록 이민 상담사가 직접 확인해 드려요.' }
    ];

    return {
      id: 'plan-' + hash(JSON.stringify(p)),
      createdAt: api.today().toISOString(),
      profile: p, title: title, level: level,
      start: start, provisional: provisional, startLabel: start ? (provisional ? start.year + '년' : ym(start)) : null, monthsUntil: mu, tight: tight, alternatives: alternatives,
      cities: cols, facts: facts,
      rows: compareRows(cols, level),
      routes: p.field ? routes(p) : [],
      chapters: chapters, checks: checks, issue: issue, uncertainties: uncertainties,
      complete: api.essentialMissing(p).length === 0, missing: api.missing(p)
    };
  };

  function compareRows(cols, level) {
    var rows = [
      { key: 'season', label: '도착하는 계절', cell: function (c) { return c.season; } },
      { key: 'course', label: level === 'school' ? '학교' : '과정', cell: function (c) { return c.course; } },
      { key: 'transport', label: '통학', cell: function (c) { return c.transport; } },
      { key: 'time', label: '서울과 시차', cell: function (c) { return c.timeDiff; } },
      { key: 'living', label: '생활비', cell: function (c) { return c.living; } }
    ];
    return rows.map(function (r) { return { key: r.key, label: r.label, cells: cols.map(function (c) { return { id: 'cmp:' + r.key + ':' + c.key, city: c.key, text: r.cell(c) }; }) }; });
  }

  // ---------------------------------------------------------------- featured courses (v2)
  // Source: EduYoung's featured courses, each school's official page, accessed 2026-12-10
  // (12_course-research → js/courses.js). Used only as dated, attributable facts; never extrapolated.
  function courseData() { return (root.EY_COURSES && root.EY_COURSES.items) || []; }
  var LV = { bachelor: /bachelor/i, master: /master/i, graddip: /graduate (diploma|certificate)/i, diploma: /diploma|certificate/i };
  function aud(n) { return Math.round(n).toLocaleString('en-AU'); }
  api.coursesFor = function (p, cityKey) {
    if (!p || !p.field || p.field === 'other') return [];
    var dg = degreeOf(p), m = p.start && p.start.month;
    var list = courseData().filter(function (c) { return c.field === p.field && c.cities.indexOf(cityKey) >= 0; });
    if (dg && LV[dg]) { var lv = list.filter(function (c) { return LV[dg].test(c.level + ' ' + c.course); }); if (lv.length) list = lv; }
    list = list.map(function (c) { return { c: c, opens: m && c.months.length ? c.months.indexOf(m) >= 0 : null }; });
    list.sort(function (a, b) { return (b.opens === true) - (a.opens === true) || ((a.c.annual && a.c.fee) || 9e9) - ((b.c.annual && b.c.fee) || 9e9); });
    return list.slice(0, 2).map(function (x) {
      var c = x.c, months = c.months.length ? c.months.map(function (k) { return k + '월'; }).join('·') : null;
      return {
        school: c.school.replace(/\s*\(.*\)\s*$/, ''), course: c.course, campus: c.campusByCity[cityKey] || '',
        intake: months ? (c.feeYear ? String(c.feeYear).slice(0, 4) + '년 기준 ' : '') + months + ' 개강' : '개강 시기 학교 확인 필요',
        opens: x.opens, startMonth: m || null,
        fee: c.annual && c.fee ? c.fee : null, feeYear: c.feeYear, feeKo: c.annual && c.fee ? c.feeYear + '년 학비 연 ' + aud(c.fee) + '호주달러' : '연간 학비는 상담사 확인',
        src: c.src
      };
    });
  };
  // What a published annual fee means for this student's budget (AUD only; arithmetic on the dated fee)
  api.courseFit = function (course, b) {
    if (!course || !course.fee || !b || b.amount == null || b.currency === 'KRW') return null;
    var pct = Math.round(course.fee / b.amount * 100);
    if (b.scope === 'all') return course.fee >= b.amount ? { over: true, ko: '학비만으로 예산 ' + aud(b.amount) + '호주달러를 넘어요' } : { over: pct >= 80, ko: '학비만으로 예산의 ' + pct + '% · 남는 생활비 ' + aud(b.amount - course.fee) + '호주달러' };
    if (b.scope === 'tuition') return course.fee > b.amount ? { over: true, ko: '학비 예산보다 ' + aud(course.fee - b.amount) + '호주달러 많아요' } : { over: false, ko: '학비 예산 안이에요' };
    return { over: pct >= 100, ko: '학비가 예산의 ' + pct + '%예요 · 생활비 포함 여부를 알려 주시면 더 정확해져요' };
  };
  // Honest feasibility for a budget that includes living costs.
  // Figure: student visa (subclass 500) financial capacity, living costs A$29,710 a year (Home Affairs; as cited 2026-12-10).
  var VISA_LIVING = 29710;
  api.visaLiving = VISA_LIVING;
  api.budgetCheck = function (p, plan) {
    var b = p && p.budget; if (!b || b.amount == null) return null;
    if (b.currency === 'KRW') return { tone: 'info', ko: '학생비자 재정 증빙에는 생활비만 연 ' + aud(VISA_LIVING) + '호주달러가 필요해요(내무부 기준). 원화 예산은 상담 때 기준 환율을 정해 학비와 함께 계산해요.' };
    if (b.scope !== 'all') return null;
    var left = b.amount - VISA_LIVING;
    var fees = []; (plan && plan.cities || []).forEach(function (c) { api.coursesFor(p, c.key).forEach(function (x) { if (x.fee) fees.push(x.fee); }); });
    var lo = fees.length ? Math.min.apply(null, fees) : null;
    if (left <= 0) return { tone: 'short', left: left, ko: '학생비자 재정 증빙 기준으로 생활비만 연 ' + aud(VISA_LIVING) + '호주달러예요(내무부 기준). ' + budgetLabel(b) + '로는 생활비 기준도 채우기 어려워서, 예산을 다시 잡아야 해요.' };
    var base = '학생비자 재정 증빙 기준으로 생활비는 연 ' + aud(VISA_LIVING) + '호주달러로 봐요(내무부 기준). 이를 빼면 학비에 쓸 수 있는 금액은 약 ' + aud(left) + '호주달러예요.';
    if (lo != null && lo > left) return { tone: 'short', left: left, ko: base + ' 에듀영이 소개하는 과정의 학비(연 ' + aud(lo) + '호주달러부터)에는 지금 예산으로는 모자라요. 예산을 늘리거나, 학비가 낮은 과정·장학금을 상담사와 함께 찾아봐야 해요.' };
    return { tone: lo != null ? 'ok' : 'info', left: left, ko: base + (lo != null ? ' 소개된 과정 중 이 범위에 드는 곳이 있어요. 숙소 형태에 따라 실제 생활비는 달라져요.' : ' 이 금액에 맞는 학교는 상담사가 함께 찾아 드려요.') };
  };
  // The one question the consultant can pick up straight away
  api.pickup = function (p, plan) {
    if (!plan) return '';
    var cols = plan.cities || [], f = p.field ? fieldLabel(p) : '', b = p.budget;
    var names = cols.map(function (c) { return c.ko; }).join('·');
    var when = p.start && p.start.month ? ym(p.start) : p.start && p.start.year ? p.start.year + '년' : '';
    var per = cols.map(function (c) { return { city: c, list: api.coursesFor(p, c.key) }; });
    var none = per.filter(function (x) { return !x.list.length; }).map(function (x) { return x.city.ko; });
    var fees = []; per.forEach(function (x) { x.list.forEach(function (c) { if (c.fee) fees.push(c.fee); }); });
    var bc = api.budgetCheck(p, plan);
    if (p.costPriority && cols.length > 1) return cols.map(function (c, i) { return i < cols.length - 1 ? c.ko + josa(c.ko, '과', '와') : c.ko; }).join(' ') + ' 중 생활비가 더 적게 드는 곳은 어디인지, ' + (b && b.amount != null ? budgetLabel(b) + (b.scope === 'all' ? '(생활비 포함)' : '') + ' 안에서 ' : '') + (f ? f + ' ' : '') + '첫해가 가능한지 확인해요.' + (bc && bc.tone === 'short' && bc.left > 0 ? ' 학생비자 생활비 기준(연 ' + aud(VISA_LIVING) + '호주달러)을 빼면 학비에 약 ' + aud(bc.left) + '호주달러가 남아요.' : '');
    if (bc && bc.tone === 'short' && bc.left > 0) return '생활비 포함 첫해 ' + budgetLabel(b) + '에서 학생비자 생활비 기준(연 ' + aud(VISA_LIVING) + '호주달러)을 빼면 학비에 약 ' + aud(bc.left) + '호주달러가 남아요. 이 예산으로 ' + names.replace(/·/g, '나 ') + '에서 ' + f + ' 공부를 시작할 방법(학비가 낮은 과정, 장학금, 예산 조정)이 있는지 확인해요.';
    if (bc && bc.tone === 'short') return budgetLabel(b) + '로 학생비자 생활비 기준을 채울 수 있는지, 예산을 어떻게 다시 잡을지 확인해요.';
    if (fees.length && b && b.amount != null && b.currency !== 'KRW' && b.scope === 'all' && Math.min.apply(null, fees) >= b.amount * 0.85) {
      var lo = Math.min.apply(null, fees), hi = Math.max.apply(null, fees);
      return '생활비 포함 첫해 ' + budgetLabel(b) + '로 ' + cols.map(function (c) { return c.ko; }).join('나 ') + '에서 ' + f + ' 공부를 시작할 수 있을지, 학비가 더 낮은 과정으로 시작하는 편이 나을지 확인해요. 참고로 에듀영이 소개하는 과정은 ' + (per[0].list[0] ? per[0].list[0].feeYear : '') + '년 학비만 연 ' + aud(lo) + (hi !== lo ? '~' + aud(hi) : '') + '호주달러예요(학교 공식 페이지 기준).';
    }
    if (f && none.length && none.length < cols.length) return none.join('·') + '에서 ' + f + ' 과정을 ' + (when ? when + '에 ' : '') + '여는 학교가 있는지, 다른 도시 과정과 비교해 확인해요.';
    return plan.checks && plan.checks[0] ? plan.checks[0].ko : '';
  };

  function consultantChecks(p, cols, start, level) {
    var out = [];
    var cn = cols.map(function (c) { return c.ko; });
    var cityList = cn.length > 1 ? cn.slice(0, -1).join(', ') + josa(cn[cn.length - 2] || '', '과', '와') + ' ' + cn[cn.length - 1] : (cn[0] || '희망 도시');
    if (cn.length > 1) cityList = cn.slice(0, -1).map(function (n, i) { return n + (i === cn.length - 2 ? josa(n, '과', '와') : ','); }).join(' ') + ' ' + cn[cn.length - 1];
    var f = p.field ? FIELD[p.field] : null;
    if (f && level !== 'school') out.push({ id: 'chk:intake', ko: cityList + '에서 ' + fieldLabel(p) + ' 과정' + (start && p.start && p.start.month ? '의 ' + ym(start) + ' 개강 여부' : start ? '이 ' + start.year + '년 몇 월에 개강하는지' : '을 여는 학교') + '와 지원 마감' });
    if (p.whv) out.push({ id: 'chk:whv', ko: '워킹홀리데이 비자에서 학생비자로 바꾸는 시점과 조건 (등록 이민 상담사 확인)' });
    if (level === 'school') out.push({ id: 'chk:school', ko: cityList + ' 학교의 국제학생 입학 시기, 정원, 배정 학년' });
    var eng = p.english;
    if (level === 'higher' || level === 'vet') {
      if (!eng) out.push({ id: 'chk:eng', ko: (f ? f.study + ' ' : '') + '입학 영어 기준과, 지금 영어 수준에 맞는 영어 과정 기간' });
      else if (eng.level === 'none') out.push({ id: 'chk:eng', ko: '영어 시험 없이 시작할 수 있는 학교 연계 영어 과정이 있는지, 수료하면 입학 영어 조건을 대신할 수 있는지, 예상 기간' });
      else out.push({ id: 'chk:eng', ko: engLabel(eng) + josa(engLabel(eng), '이', '가') + ' ' + (f ? f.study : '') + ' 입학 영어 기준에 맞는지, 모자라면 필요한 영어 과정 기간' });
    }
    var b = p.budget;
    if (b && b.amount != null) {
      var amt = budgetLabel(b);
      if (b.scope === 'all') out.push({ id: 'chk:budget', ko: '첫해 학비와 생활비를 합쳐 ' + amt + ' 안에 들어오는 학교·숙소 조합이 ' + (cn.length > 1 ? '도시별로 ' : '') + '있는지' });
      else if (b.scope === 'tuition') out.push({ id: 'chk:budget', ko: '첫해 학비가 ' + amt + ' 안에 들어오는 학교, 그리고 별도로 준비할 생활비 규모' + (cn.length > 1 ? '를 도시별로' : '') });
      else out.push({ id: 'chk:budget', ko: amt + '이 학비만인지 생활비 포함인지 함께 정하고, 두 경우 모두 맞는 학교·숙소 조합' });
    } else out.push({ id: 'chk:budget', ko: '첫해 예산의 범위와, 학비·생활비를 나눠 본 견적' });
    out.push({ id: 'chk:visa', ko: '학생비자 재정 증빙 기준과 처리 기간 (등록 이민 상담사 확인)' });
    if (p.field === 'nursing') out.push({ id: 'chk:reg', ko: '졸업 후 간호사 등록에 필요한 영어 기준이 대학 입학 기준과 다른지' });
    if (level === 'school' && p.accompany == null) out.push({ id: 'chk:care', ko: '홈스테이와 부모 동반 중 가능한 방식과 각각의 요건' });
    return out;
  }

  function issueSentence(p, cols, start, level) {
    var cn = cols.map(function (c) { return c.ko; });
    var where = cn.length > 1 ? cn.join('과 ').replace(/과 /g, function (m, i) { return m; }) : cn[0] || '';
    if (cn.length > 1) where = cn.slice(0, -1).map(function (n) { return n + josa(n, '과', '와'); }).join(' ') + ' ' + cn[cn.length - 1] + ' 중';
    var f = p.field ? FIELD[p.field].study : '공부';
    var b = p.budget && p.budget.amount != null ? '첫해 ' + budgetLabel(p.budget) + (p.budget.scope ? '(' + SCOPE_KO[p.budget.scope] + ')' : '') + '에 ' : '';
    var tail = [start ? ym(start) + ' 시작' : '', p.english && p.english.level === 'none' ? '영어 시험 전' : p.english && p.english.score ? engLabel(p.english) : ''].filter(Boolean).join(', ');
    var goal = level === 'school' ? (p.child && p.child.grade ? p.child.grade.ko + ' 자녀의 학교' : '자녀의 학교') : (p.field ? fieldLabel(p) : f) + ' 경로';
    var head;
    if (!cn.length) head = goal + ' 정하기';
    else if (cn.length > 1) head = where + ' ' + b + '맞는 ' + goal + ' 찾기';
    else head = cn[0] + (b ? '에서 ' + b + '맞는 ' : '에서 ') + goal + ' 찾기';
    return head + (tail ? ' · ' + tail : '');
  }

  // ---------------------------------------------------------------- diff
  // Map every displayed value to a stable id, then compare two plans.
  function flatten(plan) {
    var m = {};
    if (!plan) return m;
    Object.keys(plan.facts || {}).forEach(function (k) { m['fact:' + k] = plan.facts[k]; });
    (plan.rows || []).forEach(function (r) { r.cells.forEach(function (c) { m[c.id] = c.text; }); });
    (plan.cities || []).forEach(function (c) { m['city:' + c.key] = c.ko; });
    (plan.chapters || []).forEach(function (ch) {
      m['chapter:' + ch.key + ':range'] = ch.range;
      (ch.items || []).forEach(function (it) { m[it.id + ':when'] = it.when; m[it.id + ':title'] = it.title; m[it.id + ':note'] = it.note || ''; });
      (ch.days || []).forEach(function (d) { m[d.id + ':title'] = d.title; Object.keys(d.per || {}).forEach(function (k) { m[d.id + ':' + k] = d.per[k]; }); });
    });
    (plan.checks || []).forEach(function (c) { m[c.id] = c.ko; });
    m.title = plan.title; m.issue = plan.issue;
    (plan.routes || []).forEach(function (r, i) { m['route:' + i] = r.name; m['routewhy:' + i] = r.why; });
    return m;
  }
  api.flatten = flatten;
  api.diffPlans = function (prev, next) {
    var a = flatten(prev), b = flatten(next), out = {};
    Object.keys(b).forEach(function (k) {
      if (k in a) { if (a[k] !== b[k]) out[k] = { prev: a[k], next: b[k] }; }
      else if (Object.keys(a).length) out[k] = { prev: null, next: b[k], added: true };
    });
    return out;
  };

  // ---------------------------------------------------------------- handover
  // Per-item share switches: every item starts OFF.
  api.shareItems = function (state) {
    state = state || {};
    var p = state.profile || {};
    var plan = state.plan;
    var items = [];
    if (state.question) items.push({ key: 'question', label: '처음 남긴 질문', value: '“' + state.question + '”', def: false });
    if (p.costPriority) items.push({ key: 'priority', label: '중요하게 보는 것', value: '생활비가 덜 드는 도시', def: false });
    if (p.cities && p.cities.length) items.push({ key: 'cities', label: '비교하는 도시', value: p.cities.map(cityKo).join(' · '), def: false });
    if (p.field) items.push({ key: 'field', label: '공부할 분야', value: fieldLabel(p), def: false });
    if (p.start) items.push({ key: 'start', label: '시작 희망 시기', value: api.formatStart(p.start), def: false });
    if (p.budget && p.budget.amount != null) items.push({ key: 'budget', label: '첫해 예산과 범위', value: budgetLabel(p.budget) + ' · ' + (p.budget.scope ? SCOPE_KO[p.budget.scope] : '범위 미정'), def: false });
    if (p.english) items.push({ key: 'english', label: '영어', value: engLabel(p.english), def: false });
    if (p.child) items.push({ key: 'child', label: '자녀 학년', value: p.child.grade ? p.child.grade.ko : p.child.age + '세', def: false });
    if (p.accompany != null) items.push({ key: 'accompany', label: '거주 방식', value: p.accompany ? '부모 동반 희망' : '자녀 단독(홈스테이 등)', def: false });
    if (plan) items.push({ key: 'plan', label: '유학 계획 전체', value: plan.title, def: false });
    if (state.questionsForAdviser && state.questionsForAdviser.length) items.push({ key: 'questions', label: '상담사에게 남긴 질문', value: state.questionsForAdviser.length + '개', def: false });
    return items;
  };

  // ---------------------------------------------------------------- storage
  api.store = function (ns) {
    var key = 'eyfd27v2:' + (ns || 'default');
    return {
      key: key,
      load: function () { try { return JSON.parse(localStorage.getItem(key)) || null; } catch (e) { return null; } },
      save: function (state) { try { localStorage.setItem(key, JSON.stringify(state)); return true; } catch (e) { return false; } },
      clear: function () { try { localStorage.removeItem(key); } catch (e) {} }
    };
  };

  api.scenarios = [
    { id: 'accounting-melbourne', label: '회계 졸업 · 멜버른 3월 시작', text: '경영학과 졸업했는데 멜버른에서 회계 공부하고 싶어요. 3월에 시작할 수 있을까요?' },
    { id: 'parent-goldcoast', label: '중학생 자녀 · 골드코스트 학교', text: '중학교 2학년 딸이 골드코스트에서 학교 다니는 걸 알아보고 있어요.' },
    { id: 'nursing-brisbane', label: '간호학 · 영어 먼저? 바로 입학?', text: '브리즈번에서 간호학 공부하고 싶은데 영어 과정을 먼저 할지 바로 입학할지 고민이에요. 아이엘츠는 6.0이에요.' }
  ];

  api.labels = { CITY: CITY, CITY_ORDER: CITY_ORDER, FIELD: FIELD, APPLICANT: APPLICANT, ENGLISH_LEVEL: ENGLISH_LEVEL, SCOPE_KO: SCOPE_KO };
  api.version = '2027.fd.2';

  // ---------------------------------------------------------------- utils
  function josa(word, withBatchim, without) {
    if (!word) return without;
    var c = word.charCodeAt(word.length - 1);
    if (c >= 48 && c <= 57) { return '013678'.indexOf(word[word.length - 1]) > -1 ? withBatchim : without; }
    if (c < 0xAC00 || c > 0xD7A3) return without;
    return (c - 0xAC00) % 28 ? withBatchim : without;
  }
  api.josa = josa;
  function roJosa(word) {
    var ch = word[word.length - 1], c = word.charCodeAt(word.length - 1);
    if (c >= 48 && c <= 57) return '036'.indexOf(ch) > -1 ? '으로' : '로';
    if (c < 0xAC00 || c > 0xD7A3) return '로';
    var b = (c - 0xAC00) % 28; return b === 0 || b === 8 ? '로' : '으로';
  }
  api.roJosa = roJosa;
  function engLabel(e) { if (!e) return ''; if (e.score != null) return e.test + ' ' + (e.test === 'IELTS' ? Number(e.score).toFixed(1) : e.score); return ENGLISH_LEVEL[e.level] || ''; }
  api.engLabel = engLabel;
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return (h >>> 0).toString(36); }

  root.EYEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
