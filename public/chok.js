/* Chok LiYisroel daily app - ajew.org
 * Data (all project-owned, ingested once):
 *   /reader/chok/schedule.json   {weeks:{<parsha>:{slug,days:{<day>:{torah,navi,...}}}}}
 *   /reader/chok/shabbos-map.json [{date,heb,weeks:[parsha]|null(festival)}]
 *   /reader/medooyuk/<slug>.json        pointed text + medooyuk marks
 *   /reader/medooyuk/targum/<slug>.json Aramaic targum (Onkelos etc.)
 */
(function () {
  'use strict';

  var SLUGS = {
    'בראשית':'tanach-bereishit','שמות':'tanach-shemos','ויקרא':'tanach-vayikra',
    'במדבר':'tanach-bamidbar','דברים':'tanach-devarim','יהושע':'tanach-yehoshua',
    'שופטים':'tanach-shoftim','שמואל א':'tanach-shmuel-a','שמואל ב':'tanach-shmuel-b',
    'מלכים א':'tanach-melachim-a','מלכים ב':'tanach-melachim-b','ישעיה':'tanach-yeshayahu',
    'ישעיהו':'tanach-yeshayahu','ירמיה':'tanach-yirmiyahu','ירמיהו':'tanach-yirmiyahu',
    'יחזקאל':'tanach-yechezkel','הושע':'tanach-hoshea','יואל':'tanach-yoel',
    'עמוס':'tanach-amos','עובדיה':'tanach-ovadya','יונה':'tanach-yonah',
    'מיכה':'tanach-michah','נחום':'tanach-nachum','חבקוק':'tanach-havakkuk',
    'צפניה':'tanach-tzefanya','חגי':'tanach-chaggai','זכריה':'tanach-zecharya',
    'מלאכי':'tanach-malachi','תהלים':'tanach-tehillim','תהילים':'tanach-tehillim','משלי':'tanach-mishlei',
    'איוב':'tanach-iyov','שיר השירים':'tanach-shir-hashirim','רות':'tanach-rus',
    'איכה':'tanach-eicha','קהלת':'tanach-koheles','אסתר':'tanach-esther',
    'דניאל':'tanach-daniel','עזרא':'tanach-ezra','נחמיה':'tanach-nechemia',
    'דברי הימים א':'tanach-divrei-hayamim-a','דברי הימים ב':'tanach-divrei-hayamim-b'
  };
  var DAYS = ['יום ראשון','יום שני','יום שלישי','יום רביעי','יום חמישי','ליל שישי','יום שישי'];
  // JS getDay(): 0=Sun..6=Sat -> default tab index into DAYS
  var DAY_DEFAULT = {0:0, 1:1, 2:2, 3:3, 4:4, 5:6, 6:6};
  var ORDER = ['יום ראשון','יום שני','יום שלישי','יום רביעי','יום חמישי','ליל שישי','יום שישי'];
  /* The four year-end weeks (נצבים, וילך, האזינו, וזאת הברכה) have no
     'יום שישי' entry — a Friday must not render an empty page. Fall back to
     the closest earlier day that exists in the week. */
  function availDay(w, day) {
    if (!w || !w.days || w.days[day]) return day;
    var i = DAYS.indexOf(day);
    if (i < 0) return day;
    for (var j = i - 1; j >= 0; j--) { if (w.days[DAYS[j]]) return DAYS[j]; }
    for (var k = i + 1; k < DAYS.length; k++) { if (w.days[DAYS[k]]) return DAYS[k]; }
    return day;
  }

  var TAAMIM = /[\u0591-\u05AF\u05BD\u05C0]/g;
  var NIKUD  = /[\u05B0-\u05BC\u05C1\u05C2\u05C7]/g;

  var state = {
    mode: 'full', medooyuk: true, targum: true, commentary: true, rashi: true,
    tanachen: true, language: 'both',
    day: null, weeks: null, size: 26, theme: 'day',
    sched: null, map: null, bonus: null, mussar: null, dcomm: null, kav: null, kavA: null,
    carryMode: 'daily', kavanaMode: 'closed', kavGeneral: null, focus: null, focusWeek: null,
    bookCache: {}, targCache: {}, rashiCache: {}, enCache: {}, superCache: {}
  };
  var DAY_SLUGS = {'יום ראשון':'yom-rishon','יום שני':'yom-sheni','יום שלישי':'yom-shlishi',
    'יום רביעי':'yom-revii','יום חמישי':'yom-chamishi','ליל שישי':'leil-shishi','יום שישי':'yom-shishi'};
  var TUR_HE = {OC:'אור״ח', YD:'יו״ד', EH:'אה״ע', CM:'חו״מ'};
  var RAMBAT_SLUG = {'תפילה':'tefilah-and-birkat-kohanim','שבת':'shabbos','ברכות':'berachot','מעשה הקרבנות':'maaseh-hakorbonos','תשובה':'teshuvah','קריאת שמע':'kriat-shema','תלמוד תורה':'talmud-torah','איסורי ביאה':'issurei-biah','יסודי התורה':'yesodey-hatorah','עבודה זרה':'avodah-kochavim','פרה אדומה':'parah-adummah','אישות':'ishut','דעות':'deot','שמיטה ויובל':'shemita'};
  function firstweekZHMHalachaSupplementHTML(wk, day, d) {
    if (wk !== 'בראשית' || ['יום ראשון','יום שני','יום שלישי','יום רביעי'].indexOf(day) < 0 || !qualifiedDailyHas(wk,day,'halacha')) return Promise.resolve('');
    var h = d.halacha || {};
    if (h.work !== 'SA' || !h.tur || !h.from) return Promise.resolve('');
    return comm('sa-magen-avraham', 'sa-' + String(h.tur || '').toLowerCase() + '-' + h.from).then(function (md) {
      var ma = md && (md.ch || {})[String(h.from)];
      var maBody = '';
      if (ma && ma.length) {
        maBody = ma.map(function (x) {
          return x ? '<div class="ck-comm-body">' + richText(x) + '</div>' : '';
        }).join('');
      }
      return maBody ? commDetails('מגן אברהם', maBody) : '';
    });
  }

  // Exact native optional SA commentary assets at 964fc26dd00448e6c48ffb2e73a1e7bd531d0d5e.
  var SA_MA_AVAILABLE = {"sa-cm-348":true,"sa-eh-21":true,"sa-oc-1":true,"sa-oc-10":true,"sa-oc-11":true,"sa-oc-12":true,"sa-oc-13":true,"sa-oc-14":true,"sa-oc-15":true,"sa-oc-16":true,"sa-oc-17":true,"sa-oc-18":true,"sa-oc-19":true,"sa-oc-206":true,"sa-oc-21":true,"sa-oc-22":true,"sa-oc-23":true,"sa-oc-24":true,"sa-oc-250":true,"sa-oc-3":true,"sa-oc-307":true,"sa-oc-339":true,"sa-oc-4":true,"sa-oc-5":true,"sa-oc-6":true,"sa-oc-61":true,"sa-oc-7":true,"sa-oc-8":true,"sa-oc-9":true,"sa-yd-113":true,"sa-yd-119":true,"sa-yd-160":true,"sa-yd-181":true,"sa-yd-245":true,"sa-yd-246":true,"sa-yd-253":true,"sa-yd-257":true,"sa-yd-334":true,"sa-yd-335":true};
  function halachaHTML(d) {
    var h = d.halacha || {};
    if (h.work === 'rambam' && h.hilchot && h.from_perek) {
      var sl = RAMBAT_SLUG[h.hilchot];
      if (!sl) return Promise.resolve(null);
      return fetchJSON('/reader/rambam/rambam-' + sl + '.json').then(function (r) {
        var hal = (r.ch || {})[String(h.from_perek)];
        if (!hal || !hal.length) return null;
        var body = hal.map(function (x, k) { return '<div class="ck-halacha-item"><span class="ck-hnum">' + (k + 1) + '. </span>' + richText(x) + '</div>'; }).join('');
        return '<details class="ck-layer ck-halacha" open><summary>רמב״ם — הלכות ' + h.hilchot + ' פרק ' + heNum(h.from_perek) + '</summary>' + body + '</details>';
      }).catch(function () { return null; });
    }
    if (h.work === 'SA' && h.tur && h.from) {
      return fetchJSON('/reader/shulchan/' + h.tur + '.json').then(function (r) {
        var seifim = (r.sim || {})[String(h.from)];
        if (!seifim || !seifim.length) return null;
        var body = seifim.map(function (x, k) { return '<div class="ck-halacha-item"><span class="ck-hnum">' + (k === 0 ? 'סעיף א' : heNum(k + 1)) + '. </span>' + richText(x) + '</div>'; }).join('');
        var maSlug = 'sa-' + String(h.tur || '').toLowerCase() + '-' + h.from;
        var maRequest = Object.prototype.hasOwnProperty.call(SA_MA_AVAILABLE, maSlug)
          ? comm('sa-magen-avraham', maSlug) : Promise.resolve(null);
        return maRequest.then(function (md) {
          var ma = md && (md.ch || {})[String(h.from)];
          var maBody = '';
          if (ma && ma.length) {
            maBody = ma.map(function (x) {
              return x ? '<div class="ck-comm-body">' + richText(x) + '</div>' : '';
            }).join('');
          }
          var extra = maBody ? commDetails('מגן אברהם', maBody) : '';
          return '<details class="ck-layer ck-halacha" open><summary>שולחן ערוך ' + (TUR_HE[h.tur] || h.tur) + ' סימן ' + heNum(h.from) + '</summary>' + body + extra + '</details>';
        });
      }).catch(function () { return null; });
    }
    return Promise.resolve(null);
  }

  var MISHNA_SLUGS = {'ברכות':'mishna-berakhot','פאה':'mishna-peah','דמאי':'mishna-demai',
    'כלאים':'mishna-kilayim','שביעית':'mishna-sheviit','תרומות':'mishna-terumot',
    'מעשרות':'mishna-maasrot','מעשר שני':'mishna-maaser-sheni','חלה':'mishna-challah',
    'ערלה':'mishna-orlah','ביכורים':'mishna-bikkurim','שבת':'mishna-shabbat',
    'עירובין':'mishna-eruvin','פסחים':'mishna-pesachim','שקלים':'mishna-shekalim',
    'יומא':'mishna-yoma','סוכה':'mishna-sukkah','ביצה':'mishna-beitzah','יום טוב':'mishna-beitzah',
    'ראש השנה':'mishna-rosh-hashanah','תענית':'mishna-taanit','מגילה':'mishna-megillah',
    'מועד קטן':'mishna-moed-katan','חגיגה':'mishna-chagigah','יבמות':'mishna-yevamot',
    'כתובות':'mishna-ketubot','נדרים':'mishna-nedarim','נזיר':'mishna-nazir',
    'סוטה':'mishna-sotah','גיטין':'mishna-gittin','קידושין':'mishna-kiddushin',
    'בבא קמא':'mishna-bava-kamma','בבא מציעא':'mishna-bava-metzia','בבא בתרא':'mishna-bava-batra',
    'סנהדרין':'mishna-sanhedrin','מכות':'mishna-makkot','שבועות':'mishna-shevuot',
    'עדיות':'mishna-eduyot','אבות':'mishna-avot','עבודה זרה':'mishna-avodah-zarah',
    'הוריות':'mishna-horayot','זבחים':'mishna-zevachim','מנחות':'mishna-menachot',
    'חולין':'mishna-chullin','בכורות':'mishna-bekhorot','ערכין':'mishna-arakhin',
    'תמורה':'mishna-temurah','כריתות':'mishna-kritot','מעילה':'mishna-meilah',
    'תמיד':'mishna-tamid','מידות':'mishna-middot','קינים':'mishna-kinnim',
    'כלים':'mishna-kelim','אהלות':'mishna-oholot','נגעים':'mishna-negaim',
    'פרה':'mishna-parah','טהרות':'mishna-teharot','מקואות':'mishna-mikvaot',
    'נדה':'mishna-niddah','מכשירין':'mishna-makhshirin','זבים':'mishna-zavim',
    'טבול יום':'mishna-tevul-yom','ידים':'mishna-yadayim','עוקצין':'mishna-uktzin'};
  function normLabel(s) {
    var t = (s || '').replace(/[״'"׳.]/g, '').replace(/^\u05de\u05e1\u05db\u05ea\s+/, '').trim();
    var expand = {'בק':'בבא קמא','במ':'בבא מציעא','בב':'בבא בתרא','רה':'ראש השנה','עז':'עבודה זרה',
      'מק':'מכות','שבועות':'שבועות','קידושין':'קידושין'};
    return expand[t] || t;
  }

  function $(id) { return document.getElementById(id); }
  function esc(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function save() { try { localStorage.setItem('chok-settings', JSON.stringify({
      mode: state.mode, medooyuk: state.medooyuk, targum: state.targum,
      commentary: state.commentary, rashi: state.rashi, tanachen: state.tanachen,
      size: state.size, theme: state.theme, carryMode: state.carryMode, kavanaMode: state.kavanaMode, language: state.language })); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem('chok-settings') || '{}'); } catch (e) { return {}; } }
  function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function localIso(t) { var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()); }

  function applyMode(txt) {
    if (state.mode === 'full') return txt;
    var t = txt;
    if (state.mode === 'nikud') return t.replace(TAAMIM, '');
    if (state.mode === 'taamim') return t.replace(NIKUD, '');
    return t.replace(TAAMIM, '').replace(NIKUD, '');
  }
  function applyWednesdayMode(txt, explicitMode) {
    var mode = explicitMode === undefined ? state.mode : explicitMode;
    if (mode === 'full') return txt;
    var t = txt;
    if (mode === 'nikud') return t.replace(TAAMIM, '');
    if (mode === 'taamim') return t.replace(NIKUD, '');
    return t.replace(TAAMIM, '').replace(NIKUD, '');
  }
  function joinTokens(arr) {
    var out = '';
    for (var i = 0; i < arr.length; i++) {
      if (out && !/[\u05BE\u05C0\u200F]$/.test(out) && out.slice(-1) !== ' ') out += ' ';
      out += arr[i];
    }
    return out;
  }
  /* Split a token into per-letter segments: each base consonant (U+05D0-U+05EA)
     plus the combining marks that follow it. medooyuk letter indexes (li) count
     base consonants exactly this way. */
  function letterSegments(tok) {
    var segs = [], cur = '';
    for (var i = 0; i < tok.length; i++) {
      var cp = tok.charCodeAt(i);
      if (cp >= 0x5D0 && cp <= 0x5EA) {
        if (cur) segs.push(cur);
        cur = tok[i];
      } else {
        cur += tok[i];
      }
    }
    if (cur) segs.push(cur);
    return segs;
  }
  /* Shared COLR paint: preserve the raw consonants, metadata and display mode.
     Only isolated vowel contours are enlarged/colored; no CSS run splitting. */
  // b indices count source tokens BEFORE the boundary; never insert source tokens.
  function paragraphMarkers(verse, index) {
    var seen = {};
    return (verse.b || []).filter(function (b) {
      if (!Array.isArray(b) || b[0] !== index || index < 0 || index > verse.t.length ||
          (b[1] !== 'p' && b[1] !== 's') || seen[b[1]]) return false;
      seen[b[1]] = true; return true;
    }).map(function (b) {
      return '<span class="marked-paragraph-boundary" data-source-role="paragraph-boundary" data-paragraph-kind="' + b[1] +
        '" data-word-boundary="' + index + '" dir="rtl" aria-label="' + (b[1] === 'p' ? 'פרשה פתוחה' : 'פרשה סתומה') + '">' +
        (b[1] === 'p' ? 'פ' : 'ס') + '</span>';
    }).join('');
  }
  // The no-shared-script and UntouchedOriginal paths retain their original word spacing.
  function plainVerse(verse, untouched) {
    var tokens = verse.t.map(function (t) { return esc(untouched ? t : applyMode(t)); });
    if (!(verse.b || []).some(function (b) { return b[1] === 'p' || b[1] === 's'; }))
      return untouched ? esc(verse.t.join(' ')) : joinTokens(tokens);
    var out = '';
    for (var i = 0; i <= tokens.length; i++) {
      if (i && i < tokens.length && (untouched || (!/[\u05BE\u05C0\u200F]$/.test(tokens[i - 1]) && tokens[i - 1].slice(-1) !== ' '))) out += ' ';
      out += paragraphMarkers(verse, i);
      if (i < tokens.length) out += tokens[i];
    }
    return out;
  }
  function coloredVerse(verse, localQere) {
    var visible = { t: verse.t.map(applyMode), m: verse.m || [], k: verse.k || [], b: verse.b || [] };
    if (window.AjewMarkedHebrew) {
      var html = window.AjewMarkedHebrew.renderVerse(visible, { specialNikud: state.medooyuk });
      // Preserve this source qere exactly while using the ordinary reading font for its combining-mark cluster.
      if (localQere && (state.mode === 'full' || state.mode === 'nikud')) {
        var at = verse.t.indexOf('\u05d0\u05bd\u034f\u05b8\u05d4\u05b3\u05dc\u05d5\u05b9\u0599');
        if (at >= 0 && verse.k && verse.k[at] === 1) {
          var marks = visible.m.filter(function (m) { return m[0] === at; });
          var before = '<span class="marked-qere">' + window.AjewMarkedHebrew.renderToken(visible.t[at], marks, undefined, state.medooyuk) + '</span>';
          var after = '<span class="marked-qere ck-qere-readable" style="font-family:Open Sans,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-feature-settings:normal;text-underline-offset:.45em">' + window.AjewMarkedHebrew.renderToken(visible.t[at], [], undefined, false) + '</span>';
          html = html.replace(before, after);
        }
      }
      return html.replace(/<span class="marked-qere">/g, '<span class="marked-qere" title="קרי · Read form">');
    }
    // A failed shared-script load must not masquerade as special-nikud output.
    return (state.medooyuk ? '<span class="ck-marked-unavailable" role="status">הניקוד המיוחד אינו זמין · </span>' : '') +
      plainVerse(verse, false);
  }
  function heNum(n) {
    var G = ['','א','ב','ג','ד','ה','ו','ז','ח','ט'], T = ['','י','כ','ל','מ','נ','ס','ע','פ','צ'], H = ['','ק','ר','ש','ת'];
    function u(x) { return x < 10 ? G[x] : x < 100 ? T[Math.floor(x/10)] + G[x%10] : H[Math.floor(x/100)] + u(x%100); }
    var s = u(n);
    if (s === 'יה') s = 'טו'; if (s === 'יו') s = 'טז';
    return s + "'";
  }
  // Generated references only: never normalize source paragraphs or Names.
  function plainHeNum(n) { return heNum(n).replace(/['\u05f3\u05f4]/g, ''); }
  function refLabelHTML(ref, language) {
    // Writing language, not numeral glyphs or the surrounding UI, controls reading order.
    // Both actual generated callers pass Hebrew explicitly; omitted context keeps legacy LTR.
    var direction = language === 'he' ? 'rtl' : 'ltr';
    return '<bdi class="ck-generated-ref" dir="' + direction + '">' + esc(ref).replace(/[א-ת]+|[0-9]+/g, function (n) {
      return '<bdi dir="' + (/[א-ת]/.test(n) ? 'rtl' : 'ltr') + '">' + n + '</bdi>';
    }) + '</bdi>';
  }
  var __fq = [], __frunning = 0;
  function __fnext() {
    if (__frunning >= 6 || !__fq.length) return;
    __frunning++;
    var job = __fq.shift();
    job.run().then(function (v) { job.done(v); }, function (e) { job.fail(e); })
      .then(function () { __frunning--; __fnext(); });
  }
  function rawJSON(url, raw) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return raw ? r.text() : r.json();
    });
  }
  function fetchJSON(url, raw) {
    // concurrency-limited + one retry: bursts of data fetches were
    // resetting connections and silently dropping whole day sections
    return new Promise(function (resolve, reject) {
      var attempt = 0;
      var run = function () { return rawJSON(url, raw); };
      var go = function () {
        __fq.push({ run: run, done: resolve, fail: function (e) {
          attempt++;
          if (attempt <= 2) { setTimeout(go, 350 * attempt); }
          else reject(e);
        } });
        __fnext();
      };
      go();
    });
  }
  function book(slug) {
    // Psalms coalesces in-flight requests, not an obsolete session-long copy.
    function authenticate(d) {
      if (!window.AjewMarkedHebrew || typeof window.AjewMarkedHebrew.applyBook !== 'function')
        throw Error('Authenticated annotations unavailable');
      return window.AjewMarkedHebrew.applyBook(d, slug);
    }
    if (slug === 'tanach-tehillim') return window.AjewPsalmsData.load().then(authenticate);
    if (!state.bookCache[slug]) state.bookCache[slug] = fetchJSON('/reader/medooyuk/' + slug + '.json' + (slug === 'tanach-bereishit' ? '?v=a2633f304364c9592f2f9637aeee4730a28c52303bc80a508c4af26faa7fba9b' : ''))
      .then(authenticate).catch(function (error) {
        delete state.bookCache[slug]; // Allow explicit day/control retry; never cache unauthenticated data.
        throw error;
      });
    return state.bookCache[slug];
  }
  var ONKELOS_ALIGNMENT_SHA256 = '95672e463af94118b093bb1f91bcfb8986b931ddd02a7b59199e72fc916f69aa';
  var onkelosAlignmentPromise;
  function onkelosHash(text) {
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (digest) {
      return Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }
  function onkelosAlignment() {
    if (!onkelosAlignmentPromise) onkelosAlignmentPromise = fetchJSON('/reader/chok/onkelos-verse-alignment.json?v=' + ONKELOS_ALIGNMENT_SHA256, true).then(function (raw) {
      return onkelosHash(raw).then(function (hash) {
        if (hash !== ONKELOS_ALIGNMENT_SHA256) throw Error('Onkelos verse alignment changed');
        var data = JSON.parse(raw);
        if (data.schema !== 'chok-onkelos-verse-alignment/v1') throw Error('Unknown Onkelos verse alignment');
        return data;
      });
    }).catch(function (error) {
      onkelosAlignmentPromise = null;
      throw error;
    });
    return onkelosAlignmentPromise;
  }
  // The owned Targum groups four short commandments and Numbers26:1;
  // Medooyuk numbers these separately. Select exact source spans, never pad,
  // duplicate a whole grouped reading, or alter the original corpus files.
  function alignedOnkelos(raw, slug, alignment) {
    var spec = alignment.books[slug];
    if (!spec) throw Error('Missing Onkelos alignment');
    return onkelosHash(raw).then(function (hash) {
      if (hash !== spec.sourceSHA256) throw Error('Onkelos source binding changed');
      var source = JSON.parse(raw), result = Object.assign({}, source, { ch: Object.assign({}, source.ch) }), copied = {}, seen = {};
      spec.overrides.forEach(function (row) {
        var target = row.target.split(':'), ref = row.source.split(':'), text = source.ch[ref[0]][ref[1]], chars = Array.from(text), span = row.span;
        if (seen[row.target] || !Array.isArray(span) || span.length !== 2 || !span.every(Number.isSafeInteger) || span[0] < 0 || span[1] <= span[0] || span[1] > chars.length) throw Error('Invalid Onkelos source span');
        seen[row.target] = true;
        if (!copied[target[0]]) { result.ch[target[0]] = Object.assign({}, source.ch[target[0]]); copied[target[0]] = true; }
        result.ch[target[0]][target[1]] = chars.slice(span[0], span[1]).join('');
      });
      return result;
    });
  }
  function targ(slug) {
    if (!state.targCache[slug]) {
      var mapped = ['tanach-shemos', 'tanach-devarim', 'tanach-bamidbar'].indexOf(slug) >= 0;
      state.targCache[slug] = mapped ? Promise.all([fetchJSON('/reader/medooyuk/targum/' + slug + '.json', true), onkelosAlignment()]).then(function (rows) { return alignedOnkelos(rows[0], slug, rows[1]); }).catch(function (error) { delete state.targCache[slug]; throw error; }) : fetchJSON('/reader/medooyuk/targum/' + slug + '.json').catch(function(){ return null; });
    }
    return state.targCache[slug];
  }
  function en(slug) {
    state.enCache[slug] = state.enCache[slug] || fetchJSON('/reader/tanachen/' + slug + '.json').catch(function(){ return null; });
    return state.enCache[slug];
  }
  function rashi(slug) {
    state.rashiCache[slug] = state.rashiCache[slug] || fetchJSON('/reader/rashi/' + slug + '.json').catch(function(){ return null; });
    return state.rashiCache[slug];
  }
  function rashiEn(slug) {
    state.rashiCache['en:' + slug] = state.rashiCache['en:' + slug] || fetchJSON('/reader/rashi/en/' + slug + '.json').catch(function(){ return null; });
    return state.rashiCache['en:' + slug];
  }
  function richText(s) {
    return window.ChokSources.richText(s || '');
  }
  function rashiHTML(slug, c, v, qualifiedDay, otherContext) {
    if (!state.rashi && !(window.ChokOtherLayers && window.ChokOtherLayers.hasAbsence(otherContext,c+':'+v))) return Promise.resolve('');
    return Promise.all([rashi(slug), rashiEn(slug), (window.ChokOtherLayers && window.ChokOtherLayers.hasAbsence(otherContext,c+':'+v) ? fetchJSON('/reader/rashi/'+slug+'.json',true).catch(function(){return null;}) : Promise.resolve(null))]).then(async function (rs) {
      var rd = rs[0], re = rs[1];
      var he = rd && (rd.ch || {})[c] && rd.ch[c][v];
      var en = re && (re.ch || {})[c] && re.ch[c][v];
      if (otherContext) { var absence = await window.ChokOtherLayers.rashiAbsence(otherContext,c+':'+v,rs[2],he,en); if (absence !== null) return absence; }
      if (!state.rashi) return '';
      if (qualifiedDay) return window.ChokSources.rashi(c + ':' + v, he, state.tanachen);
      if ((!he || !he.length) && (!en || !en.length)) return '';
      var body = '';
      if (he && he.length) {
        body = he.map(function (cm, i) {
          var e = (en && en.length === he.length && en[i]) ? en[i] : null;
          var out = '<div class="ck-rbody">' + richText(applyModeStrip(cm)) + '</div>';
          if (e && state.tanachen) out += '<div class="ck-rbody ck-ren" dir="ltr">' + richText(e) + '</div>';
          return out;
        }).join('');
        if (state.tanachen && en && en.length !== he.length) {
          body += '<div class="ck-ren-div"></div>' + en.map(function (e) {
            return '<div class="ck-rbody ck-ren">' + richText(e) + '</div>';
          }).join('');
        }
      } else if (state.tanachen && en && en.length) {
        body = en.map(function (e) {
          return '<div class="ck-rbody ck-ren">' + richText(e) + '</div>';
        }).join('');
      }
      return '<details class="ck-layer ck-rashi"><summary>רש״י · Rashi</summary>' + body + '</details>';
    });
  }
  function applyModeStrip(s) { return s; }
  function comm(source, slug) {
    if (!state.commCache) state.commCache = {};
    var key = source + ':' + slug;
    if (!state.commCache[key]) {
      state.commCache[key] = fetchJSON('/reader/commentary/' + source + '/' +
        encodeURIComponent(slug) + '.json').catch(function () { return null; });
    }
    return state.commCache[key];
  }
  function commDetails(label, body) {
    if (!body) return '';
    return '<details class="ck-layer ck-comm"><summary>' + label + '</summary>' + body + '</details>';
  }
  function rashiSuper(slug, c, v, otherContext, englishEnabled) {
    state.superCache[slug] = state.superCache[slug] || fetchJSON('/reader/commentary/rashi-super/' + slug + '.json').catch(function () { return null; });
    return state.superCache[slug].then(function (d) {
      var row = d && (d.ch || {})[c] && d.ch[c][c + ':' + v];
      if (otherContext) return window.ChokOtherLayers.superHTML(otherContext,c,v,row,englishEnabled,richText);
      if (!row) return '';
      var names = Object.keys(row).filter(function (n) { return (row[n] || []).length; });
      if (!names.length) return '';
      var body = names.map(function (n) {
        return '<div class="ck-sup-name">' + esc(n) + '</div>' +
          (row[n] || []).map(function (p) { return '<div class="ck-sup-body">' + richText(p) + '</div>'; }).join('');
      }).join('');
      if (!body) return '';
      return '<details class="ck-comm ck-super"><summary>על רש״י — ' + esc(names.join(' · ')) + '</summary>' + body + '</details>';
    });
  }
  function kavanaRows(key, indexes) {
    var rows = state.kavA && state.kavA.kavanos && state.kavA.kavanos[key] || [];
    return (indexes || rows.map(function (_, i) { return i; })).filter(function (i) {
      return typeof rows[i] === 'string';
    }).map(function (i) { return { text: rows[i], pointer: 'kavanos-actual.json#/kavanos/' + key + '/' + i }; });
  }
  function kavanaParagraphs(rows) {
    return rows.map(function (row) {
      // Literal escaped text conserves complete public paragraphs, including Names.
      // This is an engineering JSON pointer, not an original-print certification.
      return '<div class="ck-kavana-para" data-source-pointer="' + row.pointer + '">' + esc(row.text) + '</div>';
    }).join('');
  }
  function kavanaDetails(category, title, body, section) {
    return '<details class="ck-kavana" data-kavana-category="' + category + '"' + (section ? ' id="ck-kavana-' + section + '"' : '') +
      (state.kavanaMode === 'always' ? ' open' : '') + '><summary>' + esc(title) +
      '</summary><div class="ck-kavana-body">' + body + '</div></details>';
  }
  function studyOverviewHTML() {
    var general = kavanaRows('torah', [0]);
    var items = state.kavGeneral && state.kavGeneral.arizal && state.kavGeneral.arizal.items || [];
    items.forEach(function (text, i) {
      // Only the known overlapping first paragraph is deduplicated; no text normalization.
      if (typeof text === 'string' && !(i === 0 && general.length && text === general[0].text))
        general.push({ text: text, pointer: 'kavanos-torah.json#/arizal/items/' + i });
    });
    var unavailable = '';
    var missing = '<p><a href="/reader/chok/kavanos/">כוונות לימוד התורה</a></p>';
    var weekly = kavanaRows('torah', [1, 3, 4]);
    return '<section class="ck-section ck-kavana-overview" data-kavana-group="general">' +
      kavanaDetails('general', 'כוונות כלליות ללימוד התורה — תורה לשמה', (general.length ? kavanaParagraphs(general) : unavailable) + missing) +
      '</section><section class="ck-section ck-kavana-overview" data-kavana-group="weekly">' +
      kavanaDetails('weekly', 'כוונות חק לישראל — סדר השבוע כולו', weekly.length ? kavanaParagraphs(weekly) : unavailable) + '</section>';
  }
  function kavanaHTML(secKey, d, repeated) {
    // Prayers stay independent on /reader/chok/tefillos/. Public PEC allocation only.
    // Torah rows retain embedded weekly instructions: do not split their clauses.
    var rows = kavanaRows(secKey, secKey === 'torah' ? [2, 5] : null);
    var preparationTitle = { mishna: 'הכנה ללימוד המשנה — כוונת האריז״ל · Before Mishna study', talmud: 'הכנה ללימוד התלמוד — כוונת האריז״ל · Before Talmud study', kabbala: 'הכנה ללימוד הזוהר — כוונת האריז״ל · Before Zohar study' }[secKey] || 'כוונת הלימוד — האריז״ל';
    return rows.length ? kavanaDetails('section', preparationTitle, repeated ?
      '<a href="#ck-kavana-' + secKey + '">הכוונות המלאות — בחלק הראשון של היום ↑</a>' : kavanaParagraphs(rows), repeated ? null : secKey) : '';
  }
  // Parent-qualified numeric schedule facts only. No prayer/Name publication authority.
  var NACH_COUNTS = [6,4,5,6,5];
  var NACH_RANGE_SHA256 = '796618d27c862a96e194e4c2faf635717f5702e0e4e9f6d501aab6706e2cc30f';
  var NACH_RANGE_POLICY = 'Explicit numeric source boundaries; source-qualified cross-chapter readings retained. Weekday counts 6/4/5/6/5; no prayer/name authority or corpus edits.';
  // Additional source-coordinate pins reject logically plausible wrong same-book units.
  // Order in each week: Sun Navi/Kesuvim, Mon Navi/Kesuvim, ... Thu Navi/Kesuvim.
  var NACH_BOUNDARIES = {"בראשית":[[42,5,42,10],[1,1,1,6],[42,11,42,14],[1,7,1,10],[42,15,42,19],[1,11,1,15],[42,20,42,25],[1,16,1,21],[43,1,43,5],[1,22,1,26]],"נח":[[52,13,53,3],[1,27,1,32],[53,4,53,7],[1,33,2,3],[53,8,53,12],[2,4,2,8],[54,1,54,6],[2,9,2,14],[54,7,54,11],[2,15,2,19]],"לך לך":[[40,27,41,1],[2,20,3,3],[41,2,41,5],[3,4,3,7],[41,6,41,10],[3,8,3,12],[41,11,41,16],[3,13,3,18],[41,17,41,21],[3,19,3,23]],"וירא":[[4,1,4,6],[3,24,3,29],[4,7,4,10],[3,30,3,33],[4,11,4,15],[3,34,4,3],[4,16,4,21],[4,4,4,9],[4,22,4,26],[4,10,4,14]],"חיי שרה":[[1,1,1,6],[4,15,4,20],[1,7,1,10],[4,21,4,24],[1,11,1,15],[4,25,5,2],[1,16,1,21],[5,3,5,8],[1,22,1,26],[5,9,5,13]],"תולדות":[[1,1,1,6],[5,14,5,19],[1,7,1,10],[5,20,5,23],[1,11,2,1],[6,1,6,5],[2,2,2,7],[6,6,6,11],[2,8,2,12],[6,12,6,16]],"ויצא":[[11,7,12,1],[6,17,6,22],[12,2,12,5],[6,23,6,26],[12,6,12,10],[6,27,6,31],[12,11,13,1],[6,32,7,2],[13,2,13,6],[7,3,7,7]],"וישלח":[[1,1,1,6],[7,8,7,13],[1,7,1,10],[7,14,7,17],[1,11,1,15],[7,18,7,22],[1,16,1,21],[7,23,8,1],[1,1,1,5],[8,2,8,6]],"וישב":[[2,6,2,11],[8,7,8,12],[2,12,2,15],[8,13,8,16],[2,16,3,4],[8,17,8,21],[3,5,3,10],[8,22,8,27],[3,11,3,15],[8,28,8,32]],"מקץ":[[3,15,3,20],[8,33,9,2],[3,21,3,24],[9,3,9,6],[3,25,4,1],[9,7,9,11],[4,2,4,7],[9,12,9,17],[4,8,4,12],[9,18,10,4]],"ויגש":[[37,15,37,20],[10,5,10,10],[37,21,37,24],[10,11,10,14],[37,25,38,1],[10,15,10,19],[38,2,38,7],[10,20,10,25],[38,8,38,12],[10,26,10,30]],"ויחי":[[2,1,2,6],[10,31,11,4],[2,7,2,10],[11,5,11,8],[2,11,2,15],[11,9,11,13],[2,16,2,21],[11,14,11,19],[2,22,2,26],[11,20,11,24]],"שמות":[[27,6,27,11],[11,25,11,30],[27,12,28,2],[11,31,12,3],[28,3,28,7],[12,4,12,8],[28,8,28,13],[12,9,12,14],[28,14,28,18],[12,15,12,19]],"וארא":[[28,25,29,4],[12,20,12,25],[29,5,29,8],[12,26,13,1],[29,9,29,13],[13,2,13,6],[29,14,29,19],[13,7,13,12],[29,20,30,3],[13,13,13,17]],"בא":[[46,13,46,18],[13,18,13,23],[46,19,46,22],[13,24,14,2],[46,23,46,27],[14,3,14,7],[46,28,47,5],[14,8,14,13],[47,6,48,3],[14,14,14,18]],"בשלח":[[3,30,4,4],[14,19,14,24],[4,5,4,8],[14,25,14,28],[4,9,4,13],[14,29,14,33],[4,14,4,19],[14,34,15,4],[4,20,4,24],[15,5,15,9]],"יתרו":[[6,1,6,6],[15,10,15,15],[6,7,6,10],[15,16,15,19],[6,11,7,2],[15,20,15,24],[7,3,7,8],[15,25,15,30],[7,9,7,13],[15,31,16,2]],"משפטים":[[34,8,34,13],[16,3,16,8],[34,14,34,17],[16,9,16,12],[34,18,34,22],[16,13,16,17],[35,1,35,6],[16,18,16,23],[35,7,35,11],[16,24,16,28]],"תרומה":[[5,26,5,31],[16,29,17,1],[5,32,6,3],[17,2,17,5],[6,4,6,8],[17,6,17,10],[6,9,6,14],[17,11,17,16],[6,15,6,19],[17,17,17,21]],"תצוה":[[43,10,43,15],[17,22,17,27],[43,16,43,19],[17,28,18,3],[43,20,43,24],[18,4,18,8],[43,25,44,3],[18,9,18,14],[44,4,44,8],[18,15,18,19]],"כי תשא":[[18,20,18,25],[18,20,19,1],[18,26,18,29],[19,2,19,5],[18,30,18,34],[19,6,19,10],[18,35,18,40],[19,11,19,16],[18,41,18,45],[19,17,19,21]],"ויקהל":[[7,13,7,18],[19,22,19,27],[7,19,7,22],[19,28,20,2],[7,23,7,27],[20,3,20,7],[7,28,7,33],[20,8,20,13],[7,34,7,38],[20,14,20,18]],"פקודי":[[7,40,7,45],[20,19,20,24],[7,46,7,49],[20,25,20,28],[7,50,8,3],[20,29,21,3],[8,4,8,9],[21,4,21,9],[8,10,8,14],[21,10,21,14]],"ויקרא":[[43,21,43,26],[21,15,21,20],[43,27,44,2],[21,21,21,24],[44,3,44,7],[21,25,21,29],[44,8,44,13],[21,30,22,4],[44,14,44,18],[22,5,22,9]],"צו":[[7,21,7,26],[22,10,22,15],[7,27,7,30],[22,16,22,19],[7,31,8,1],[22,20,22,24],[8,2,8,7],[22,25,23,1],[8,8,8,12],[23,2,23,6]],"שמיני":[[6,1,6,6],[23,7,23,12],[6,7,6,10],[23,13,23,16],[6,11,6,15],[23,17,23,21],[6,16,6,21],[23,22,23,27],[6,22,7,3],[23,28,23,32]],"תזריע":[[4,42,5,3],[23,33,24,3],[5,4,5,7],[24,4,24,7],[5,8,5,12],[24,8,24,12],[5,13,5,18],[24,13,24,18],[5,19,5,23],[24,19,24,23]],"מצורע":[[7,3,7,8],[24,24,24,29],[7,9,7,12],[24,30,24,33],[7,13,7,17],[24,34,25,4],[7,18,8,3],[25,5,25,10],[8,4,8,8],[25,11,25,15]],"אחרי מות":[[22,1,22,6],[25,16,25,21],[22,7,22,10],[25,22,25,25],[22,11,22,15],[25,26,26,2],[22,16,22,21],[26,3,26,8],[22,22,22,26],[26,9,26,13]],"קדושים":[[20,2,20,7],[26,14,26,19],[20,8,20,11],[26,20,26,23],[20,12,20,16],[26,24,26,28],[20,17,20,22],[27,1,27,6],[20,23,20,27],[27,7,27,11]],"אמור":[[44,15,44,20],[27,12,27,17],[44,21,44,24],[27,18,27,21],[44,25,44,29],[27,22,27,26],[44,30,45,4],[27,27,28,5],[45,5,45,9],[28,6,28,10]],"בהר":[[32,6,32,11],[28,11,28,16],[32,12,32,15],[28,17,28,20],[32,16,32,20],[28,21,28,25],[32,21,32,26],[28,26,29,3],[32,27,32,31],[29,4,29,8]],"בחוקותי":[[16,19,17,3],[29,9,29,14],[17,4,17,7],[29,15,29,18],[17,8,17,12],[29,19,29,23],[17,13,17,18],[29,24,30,2],[17,19,17,23],[30,3,30,7]],"במדבר":[[2,1,2,6],[30,8,30,13],[2,7,2,10],[30,14,30,17],[2,11,2,15],[30,18,30,22],[2,16,2,21],[30,23,30,28],[2,22,3,1],[30,29,30,33]],"נשא":[[13,2,13,7],[31,1,31,6],[13,8,13,11],[31,7,31,10],[13,12,13,16],[31,11,31,15],[13,17,13,22],[31,16,31,21],[13,23,14,2],[31,22,31,26]],"בהעלותך":[[2,14,3,2],[1,1,1,6],[3,3,3,6],[42,1,42,4],[3,7,4,1],[73,1,73,5],[4,2,4,7],[90,1,90,6],[4,8,4,12],[107,1,107,5]],"שלח":[[2,1,2,6],[2,1,2,6],[2,7,2,10],[42,5,42,8],[2,11,2,15],[73,6,73,10],[2,16,2,21],[90,7,90,12],[2,22,3,2],[107,6,107,10]],"קורח":[[11,14,12,4],[2,7,2,12],[12,5,12,8],[42,9,42,12],[12,9,12,13],[73,11,73,15],[12,14,12,19],[90,13,91,1],[12,20,12,24],[107,11,107,15]],"חוקת":[[11,1,11,6],[3,1,3,6],[11,7,11,10],[43,1,43,4],[11,11,11,15],[73,16,73,20],[11,16,11,21],[91,2,91,7],[11,22,11,26],[107,16,107,20]],"בלק":[[5,6,5,11],[3,7,4,3],[5,12,6,1],[43,5,44,3],[6,2,6,6],[73,21,73,25],[6,7,6,12],[91,8,91,13],[6,13,7,1],[107,21,107,25]],"פינחס":[[18,46,19,5],[4,4,4,9],[19,6,19,9],[44,4,44,7],[19,10,19,14],[73,26,74,2],[19,15,19,20],[91,14,92,3],[19,21,20,4],[107,26,107,30]],"מטות":[[13,15,13,20],[5,1,5,6],[13,21,13,24],[44,8,44,11],[13,25,13,29],[74,3,74,7],[13,30,14,2],[92,4,92,9],[14,3,14,7],[107,31,107,35]],"מסעי":[[2,4,2,9],[5,7,5,12],[2,10,2,13],[44,12,44,15],[2,14,2,18],[74,8,74,12],[2,19,2,24],[92,10,92,15],[2,25,2,29],[107,36,107,40]],"דברים":[[1,1,1,6],[5,13,6,5],[1,7,1,10],[44,16,44,19],[1,11,1,15],[74,13,74,17],[1,16,1,21],[92,16,93,5],[1,22,1,26],[107,41,108,2]],"ואתחנן":[[40,1,40,6],[6,6,6,11],[40,7,40,10],[44,20,44,23],[40,11,40,15],[74,18,74,22],[40,16,40,21],[94,1,94,6],[40,22,40,26],[108,3,108,7]],"עקב":[[49,14,49,19],[7,1,7,6],[49,20,49,23],[44,24,44,27],[49,24,50,2],[74,23,75,4],[50,3,50,8],[94,7,94,12],[50,9,51,2],[108,8,108,12]],"ראה":[[54,11,54,16],[7,7,7,12],[54,17,55,3],[45,1,45,4],[55,4,55,8],[75,5,75,9],[55,9,56,1],[94,13,94,18],[56,2,56,6],[108,13,109,3]],"שופטים":[[51,12,51,17],[7,13,7,18],[51,18,51,21],[45,5,45,8],[51,22,52,3],[75,10,76,3],[52,4,52,9],[94,19,95,1],[52,10,52,14],[109,4,109,8]],"כי תצא":[[17,1,17,6],[8,1,8,6],[17,7,17,10],[45,9,45,12],[17,11,17,15],[76,4,76,8],[17,16,17,21],[95,2,95,7],[17,22,17,26],[109,9,109,13]],"כי תבוא":[[60,1,60,6],[8,7,9,2],[60,7,60,10],[45,13,45,16],[60,11,60,15],[76,9,76,13],[60,16,60,21],[95,8,96,2],[60,22,61,4],[109,14,109,18]],"נצבים":[[61,10,62,4],[9,3,9,8],[62,5,62,8],[45,17,46,2],[62,9,63,1],[77,1,77,5],[63,2,63,7],[96,3,96,8],[63,8,63,12],[109,19,109,23]],"וילך":[[14,1,14,6],[9,9,9,14],[14,7,14,10],[46,3,46,6],[55,6,55,10],[77,6,77,10],[55,11,56,3],[96,9,97,1],[56,4,56,8],[109,24,109,28]],"האזינו":[[22,1,22,6],[9,15,9,20],[22,7,22,10],[46,7,46,10],[22,11,22,15],[77,11,77,15],[22,16,22,21],[97,2,97,7],[22,22,22,26],[109,29,110,2]],"וזאת הברכה":[[8,54,8,59],[10,1,10,6],[8,60,8,63],[46,11,47,2],[8,64,9,2],[77,16,77,20],[1,1,1,6],[97,8,98,1],[1,7,1,11],[110,3,110,7]]};
  // Full effective owned-book bodies, after the unchanged source/qatan helper.
  // Occurrence-only qatan packets do not themselves authenticate books with zero rows.
  var NACH_BOOK_HASHES = {"tanach-amos":"066f840cbc9d0e72a57ec70e9ce22067bc987c85e768b014e3e9f0cd7f22f487","tanach-hoshea":"694c820dd623170570ceb742a07d54687b2b855da7b4b7cadeb4d1051d0e1c86","tanach-malachi":"002fe83ae3b50a7cd777418041d9a8bc31c404695b87ed831fac2ea466ded2bc","tanach-melachim-a":"3563e5711cd9fd4c8033cb47c207c7fadd9a7e5b576e507a5fd395c02c9b0abc","tanach-melachim-b":"b9e271a5b92277ad1b3585f1693647f0468947e3a707b082c509080f531d681f","tanach-michah":"4b26112c298efa52a2a4e1441d9855afd020513f3289b25f6e52aa0aab7c0cb9","tanach-mishlei":"12104a7a343fdf75a0bee0bb502f5c818c9a04cf53b8c32b62eb98e5df9fb2b6","tanach-ovadya":"ca34eb4ad0728ae5306d1244c4e20cc735854ea03e4d5179800a86b7c2f8768c","tanach-shmuel-a":"1d03495230445bf7d1043d12823eb1aae966ffa9a6db7b6cb706d447e66af97a","tanach-shmuel-b":"c124fe1df7c3d6affced9b34922a91962511c4b9ac7fcf18dfb2ad58d7e15f90","tanach-shoftim":"21e3956f8a3cc94d32c6ae7b9d62c9a4b1056e3ec8920d8f8f0ec94e4e194bf4","tanach-tehillim":"2720255084dc1c822d31c126cbbff9da71fa96d75e03bfed989c6defd927f881","tanach-yechezkel":"ed1f5590688be6f16d91886dd8254da3c90515464799d355713b044c002a504c","tanach-yehoshua":"e3a99ede0324323a95083fd4e82a18d8d9e8e4b5634e067bee196e532b394ff1","tanach-yeshayahu":"55af3c185febf9001de261cc93e5ed92ab1290513fbd04f3df65976d1b6e1695","tanach-yirmiyahu":"64b026c2358fae2bbbb8fa69aea40b8b21c595c525239bf55fd52e1b52c5b034","tanach-yonah":"6f7631b320020bc2c14474df652ce9bfa9f9febaca37bf6a9825c0505c93d5b6","tanach-zecharya":"84eb0dc093875cd517c8d585f2c253df75a05d1e0f35261295344e8430a38eaa"};
  var nachFactsPromise;
  function exactFields(value, fields) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === fields.length && fields.every(function (k) { return Object.prototype.hasOwnProperty.call(value, k); });
  }
  function validNachRef(ref) {
    return exactFields(ref, ['c','v']) && Number.isSafeInteger(ref.c) && ref.c > 0 && Number.isSafeInteger(ref.v) && ref.v > 0;
  }
  function sameNachRef(a, b) { return a.c === b.c && a.v === b.v; }
  function validateNachFacts(facts) {
    if (!exactFields(facts, ['schemaVersion','policy','weeks']) || facts.schemaVersion !== 1 || facts.policy !== NACH_RANGE_POLICY ||
        !exactFields(facts.weeks, Object.keys(NACH_BOUNDARIES)) || !state.sched || !exactFields(state.sched.weeks, Object.keys(NACH_BOUNDARIES)))
      throw Error('Nach facts: missing or unqualified 54-week coverage');
    var records = 0;
    Object.keys(NACH_BOUNDARIES).forEach(function (wk) {
      var week = facts.weeks[wk], schedule = state.sched.weeks[wk];
      if (!exactFields(week, ['days']) || !exactFields(week.days, DAYS.slice(0,5))) throw Error('Nach facts: incomplete weekday coverage');
      DAYS.slice(0,5).forEach(function (day, i) {
        if (!exactFields(week.days[day], ['navi','kesuvim'])) throw Error('Nach facts: missing section');
        ['navi','kesuvim'].forEach(function (key, j) {
          var r = week.days[day][key], source = (schedule.days[day] || {})[key], pin = NACH_BOUNDARIES[wk][i * 2 + j];
          if (!exactFields(r, ['book','slug','from','to','count','refs']) || !source || !source.from ||
              typeof r.book !== 'string' || r.book !== source.book || !Object.prototype.hasOwnProperty.call(SLUGS, r.book) || r.slug !== SLUGS[r.book] ||
              !validNachRef(r.from) || !validNachRef(r.to) || r.from.c !== source.from.c ||
              r.from.c !== pin[0] || r.from.v !== pin[1] || r.to.c !== pin[2] || r.to.v !== pin[3] ||
              r.count !== NACH_COUNTS[i] || !Array.isArray(r.refs) || r.refs.length !== r.count || !r.refs.every(validNachRef) ||
              !sameNachRef(r.from,r.refs[0]) || !sameNachRef(r.to,r.refs[r.count - 1])) throw Error('Nach facts: rejected source binding or range');
          r.refs.forEach(function (ref, n) {
            if (!n) return;
            var prev = r.refs[n - 1];
            if (!((ref.c === prev.c && ref.v === prev.v + 1) || (ref.c === prev.c + 1 && ref.v === 1)))
              throw Error('Nach facts: rejected ref gap or order');
          });
          records++;
        });
      });
    });
    if (records !== 540) throw Error('Nach facts: rejected slot coverage');
    return facts;
  }
  function loadNachFacts() {
    // One coalesced attempt per page, one bounded transport retry via the six-fetch queue.
    // Missing, corrupt or unqualified data stays failed; never use the old prefix/clamp fallback.
    if (!nachFactsPromise) nachFactsPromise = fetchJSON('/reader/chok/nach-ranges.json?v=explicit-nach-ranges-20261006-r1', true).then(function (raw) {
      if (typeof raw !== 'string' || !window.crypto || !window.crypto.subtle) throw Error('Nach facts: raw hash authentication unavailable');
      return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(function (digest) {
        var hash = Array.from(new Uint8Array(digest)).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        if (hash !== NACH_RANGE_SHA256) throw Error('Nach facts: rejected raw UTF-8 payload hash');
        return validateNachFacts(JSON.parse(raw));
      });
    });
    return nachFactsPromise;
  }
  function nachRange(wk, day, key) {
    var i = DAYS.indexOf(day);
    if (i < 0 || i > 4) return Promise.resolve(null);
    return loadNachFacts().then(function (facts) {
      var week = facts.weeks[wk], record = week && week.days[day] && week.days[day][key];
      if (!record) throw Error('Nach facts: exact week/day/section not qualified');
      return record;
    });
  }
  function validateNachSpan(bd, r) {
    // Authenticate the entire owned book in book() BEFORE any cutting. Then prove
    // every selected unit, chapter ending and crossover, not merely a matching count.
    if (!bd || bd.slug !== r.slug || !Object.prototype.hasOwnProperty.call(NACH_BOOK_HASHES, r.slug) ||
        !window.TikkunBoundaries || window.TikkunBoundaries.boundaryHash(bd) !== NACH_BOOK_HASHES[r.slug])
      throw Error('Nach book data: entire owned-book authentication mismatch');
    var refs = [];
    for (var c = r.from.c; c <= r.to.c; c++) {
      var ch = (bd.ch || {})[c];
      if (!ch || typeof ch !== 'object') throw Error('Nach book data: missing source chapter');
      var keys = Object.keys(ch).map(Number).sort(function (a,b) { return a-b; });
      if (!keys.length || keys.some(function (v,i) { return !Number.isSafeInteger(v) || v !== i + 1; })) throw Error('Nach book data: chapter corpus gap');
      var start = c === r.from.c ? r.from.v : 1, end = c === r.to.c ? r.to.v : keys[keys.length - 1];
      if (start > end || end > keys[keys.length - 1]) throw Error('Nach book data: missing range boundary');
      for (var v = start; v <= end; v++) {
        if (!ch[v] || !Array.isArray(ch[v].t) || !ch[v].t.length) throw Error('Nach book data: missing verse corpus');
        refs.push({c:c,v:v});
      }
    }
    if (refs.length !== r.count || refs.some(function (ref,i) { return !sameNachRef(ref,r.refs[i]); })) throw Error('Nach book data: qualified refs disagree with owned units');
    return r;
  }
  function nachDataError(label, bookLabel, error) {
    return '<p class="ck-error ck-nach-boundary" data-nach-error="book-data" role="status">' + esc(label + ' — ' + (bookLabel || '')) +
      ': נתוני הספר או טווח המקור אינם מאומתים; לא מוצגים פסוקים חלופיים. <span dir="ltr">Nach book data error: ' +
      esc(String(error)) + '. No fallback verses are displayed.</span></p>';
  }
  function kavanosHTML() {
    return fetchJSON('/reader/kavanos/index.json').catch(function () { return null; }).then(function (idx) {
      if (!idx || !idx.gates || !idx.gates.length) return '';
      var items = idx.gates.map(function (g) {
        return '<details class="ck-kav-gate" data-gate="' + g.n + '"><summary>' + esc(g.heName) +
          ' <span class="ck-ref">' + esc(g.name) + (g.chapters ? ' — ' + g.chapters + ' פרקים' : '') + '</span></summary>' +
          '<div class="ck-kav-body"></div></details>';
      }).join('');
      return '<section class="ck-section" id="ck-kavanos" data-sec="kavanos">' + secHead('כוונות — האריז״ל (פרי עץ חיים)') +
        '<p class="ck-kav-link"><a href="/reader/chok/kavanos/">כוונות לימוד תורה לשמה ←</a></p>' +
        '<p class="ck-kav-note">כוונות התפילה והמצות. פתח שער, ופרק לעיון.</p>' + items + '</section>';
    });
  }
  function wireKavanos(root) {
    root.querySelectorAll('.ck-kav-gate:not([data-wired])').forEach(function (d) {
      d.setAttribute('data-wired', '1');
      d.addEventListener('toggle', function () {
        if (!d.open || d.getAttribute('data-loaded')) return;
        d.setAttribute('data-loaded', '1');
        var body = d.querySelector('.ck-kav-body');
        fetchJSON('/reader/kavanos/pec-gate-' + ('0' + d.getAttribute('data-gate')).slice(-2) + '.json')
          .then(function (gd) {
            var chs = Object.keys((gd || {}).ch || {}).map(Number).sort(function (a, b) { return a - b; });
            body.innerHTML = chs.map(function (cn) {
              var paras = gd.ch[cn];
              return '<details class="ck-kav-ch"><summary>פרק ' + heNum(cn) + '</summary>' +
                paras.map(function (p) { return '<div class="ck-kav-para">' + richText(p) + '</div>'; }).join('') + '</details>';
            }).join('') || '<p class="ck-kav-note">עוד לא נטען</p>';
          }).catch(function () { body.innerHTML = '<p class="ck-kav-note">עוד לא נטען</p>'; });
      });
    });
  }
  function verseCommHTML(kind, slug, c, v, otherContext, englishEnabled) {
    // Ramban only on Torah - no Ibn Ezra (Chayei Moharan 410)
    if (kind === 'navi') {
      return comm('navi-metzudas', slug).then(function (d) {
        var metz = d && (d.ch || {})[String(c)] && d.ch[String(c)][v - 1];
      if (otherContext) { var attached = window.ChokOtherLayers.commentary(otherContext,kind,c+':'+v,metz,englishEnabled); if (attached !== null) return attached; }
        return metz ? commDetails('מצודת דוד', '<div class="ck-comm-body">' + richText(metz) + '</div>') : '';
      });
    }
    return comm('torah-ramban', slug).then(function (d) {
      var rb = d && (d.ch || {})[String(c)] && d.ch[String(c)][v - 1];
      if (otherContext) { var attached = window.ChokOtherLayers.commentary(otherContext,kind,c+':'+v,rb,englishEnabled); if (attached !== null) return attached; }
      return rb ? commDetails('רמב״ן', '<div class="ck-comm-body">' + richText(rb) + '</div>') : '';
    });
  }
  var HK_NAMES = { LM: 'ליקוטי מוהר״ן', LM2: 'ליקוטי מוהר״ן ב׳', KLM: 'קיצור ליקוטי מוהר״ן', KLM2: 'קיצור ליקוטי מוהר״ן ב׳', HaMidos: 'ספר המדות', LikHalachos: 'ליקוטי הלכות', LikTefilos: 'ליקוטי תפלות', ChayeyMoharan: 'חיי מוהר״ן', SichosHaRan: 'שיחות הר״ן', ShivchayMoharan: 'שבחי מוהרן', Pirpuros: 'פרפראות לחכמה', BabiHaNachal: 'באבי הנחל', BiurHaLikutim: 'ביאור הליקוטים', OnegShabbos: 'עונג שבת', LikutayEitzos: 'ליקוטי עצות', MeiHaNachal: 'מי הנחל' };
  function hkLine(parsha, c, verse) {
    var hk = state.hk && state.hk.parshiyos && state.hk.parshiyos[parsha];
    var ch = hk && hk[String(c)];
    var refs = ch && ch[String(verse)];
    if (!refs || !refs.length) return '';
    var names = refs.map(function (r) {
      if (!r || r.src === 'EXT') return r ? r.ref : '';
      var nm = HK_NAMES[r.src] || r.src;
      return nm + (r.ref ? ' ' + r.ref : '');
    }).filter(Boolean);
    if (!names.length) return '';
    return '<div class="ck-hk-src">מקורות ברסלב <span class="ck-hk-t">(הלכתא כנחמני)</span>: ' +
      names.join('; ') + '</div>';
  }
  // Only the exact Genesis schedule admits the selected owner carrier.
  var SCHEDULED_BIBLE_WEEKS = ["בראשית","נח","לך לך","וירא","חיי שרה","תולדות","ויצא","וישלח","וישב","מקץ","ויגש","ויחי"];
  var SCHEDULED_BIBLE_SLUGS = ["tanach-amos","tanach-bereishit","tanach-hoshea","tanach-malachi","tanach-melachim-a","tanach-melachim-b","tanach-mishlei","tanach-ovadya","tanach-yechezkel","tanach-yeshayahu","tanach-yonah"];
  var scheduledBibleModulePromise;
  function scheduledBibleModule() {
    if (!scheduledBibleModulePromise) scheduledBibleModulePromise = new Promise(function(resolve,reject) {
      var script=document.createElement('script');
      script.src='/chok-scheduled-bible.js?v=93056aac35b093cdbb7ebc7efa9bf3daa858ad8e0882ca77bb6535a4ac3395af';
      script.integrity='sha256-kwVqrDWwk827frx++pvz2qhYrY4Igsp3u2U1pKwzla8='; script.crossOrigin='anonymous';
      script.onload=function(){window.ChokScheduledBible?resolve(window.ChokScheduledBible):reject(Error('Bible module unavailable'));};
      script.onerror=function(){reject(Error('Bible module unavailable'));};
      document.head.appendChild(script);
    }).catch(function(error){scheduledBibleModulePromise=null;throw error;});
    return scheduledBibleModulePromise;
  }
  function scheduledBible(wk,day,slug,original) {
    if (SCHEDULED_BIBLE_WEEKS.indexOf(wk)<0 || SCHEDULED_BIBLE_SLUGS.indexOf(slug)<0) return Promise.resolve(null);
    return scheduledBibleModule().then(function(api) {
      return api.prepare(wk,day,slug,original,function(url){return fetchJSON(url,true);});
    }).catch(function(){return {unavailable:true};});
  }
  /* CHOK_ALIYAH_BEGIN: standard annual Genesis boundaries, factual locators.
     Hebcal leyning dc3e46a15ccf4e1bdc9802e32d7c807ffb8065b5/src/aliyot.json,
     SHA256 9f71b236ccc2301a6a3f8edd31fe7d10306942dceae133d41a8bddf8dae0fffc.
     Ordinary maftir, not calendar-special readings. Bereshit sixth uses4:23. */
  var CHOK_ALIYAH_STARTS = {"בראשית":[[1,1,"ראשון","1"],[2,4,"שני","2"],[2,20,"שלישי","3"],[3,22,"רביעי","4"],[4,19,"חמישי","5"],[4,23,"ששי","6"],[5,25,"שביעי","7"],[6,5,"מפטיר","M"]],"נח":[[6,9,"ראשון","1"],[7,1,"שני","2"],[7,17,"שלישי","3"],[8,15,"רביעי","4"],[9,8,"חמישי","5"],[9,18,"ששי","6"],[11,1,"שביעי","7"],[11,29,"מפטיר","M"]],"לך לך":[[12,1,"ראשון","1"],[12,14,"שני","2"],[13,5,"שלישי","3"],[14,1,"רביעי","4"],[14,21,"חמישי","5"],[15,7,"ששי","6"],[17,7,"שביעי","7"],[17,24,"מפטיר","M"]],"וירא":[[18,1,"ראשון","1"],[18,15,"שני","2"],[19,1,"שלישי","3"],[19,21,"רביעי","4"],[21,5,"חמישי","5"],[21,22,"ששי","6"],[22,1,"שביעי","7"],[22,20,"מפטיר","M"]],"חיי שרה":[[23,1,"ראשון","1"],[23,17,"שני","2"],[24,10,"שלישי","3"],[24,27,"רביעי","4"],[24,53,"חמישי","5"],[25,1,"ששי","6"],[25,12,"שביעי","7"],[25,16,"מפטיר","M"]],"תולדות":[[25,19,"ראשון","1"],[26,6,"שני","2"],[26,13,"שלישי","3"],[26,23,"רביעי","4"],[26,30,"חמישי","5"],[27,28,"ששי","6"],[28,5,"שביעי","7"],[28,7,"מפטיר","M"]],"ויצא":[[28,10,"ראשון","1"],[29,1,"שני","2"],[29,18,"שלישי","3"],[30,14,"רביעי","4"],[30,28,"חמישי","5"],[31,17,"ששי","6"],[31,43,"שביעי","7"],[32,1,"מפטיר","M"]],"וישלח":[[32,4,"ראשון","1"],[32,14,"שני","2"],[32,31,"שלישי","3"],[33,6,"רביעי","4"],[34,1,"חמישי","5"],[35,12,"ששי","6"],[36,20,"שביעי","7"],[36,40,"מפטיר","M"]],"וישב":[[37,1,"ראשון","1"],[37,12,"שני","2"],[37,23,"שלישי","3"],[38,1,"רביעי","4"],[39,1,"חמישי","5"],[39,7,"ששי","6"],[40,1,"שביעי","7"],[40,20,"מפטיר","M"]],"מקץ":[[41,1,"ראשון","1"],[41,15,"שני","2"],[41,39,"שלישי","3"],[41,53,"רביעי","4"],[42,19,"חמישי","5"],[43,16,"ששי","6"],[43,30,"שביעי","7"],[44,14,"מפטיר","M"]],"ויגש":[[44,18,"ראשון","1"],[44,31,"שני","2"],[45,8,"שלישי","3"],[45,19,"רביעי","4"],[45,28,"חמישי","5"],[46,28,"ששי","6"],[47,11,"שביעי","7"],[47,25,"מפטיר","M"]],"ויחי":[[47,28,"ראשון","1"],[48,10,"שני","2"],[48,17,"שלישי","3"],[49,1,"רביעי","4"],[49,19,"חמישי","5"],[49,27,"ששי","6"],[50,21,"שביעי","7"],[50,23,"מפטיר","M"]]};
  function aliyahHeading(slug, parsha, kind, chapter, verse) {
    if (kind !== 'torah' || slug !== 'tanach-bereishit' || !Object.prototype.hasOwnProperty.call(CHOK_ALIYAH_STARTS, parsha)) return '';
    return CHOK_ALIYAH_STARTS[parsha].filter(function (row) { return row[0] === chapter && row[1] === verse; }).map(function (row) {
      return '<h3 class="ck-aliyah-heading" dir="rtl" lang="he" data-aliyah="' + row[3] + '" data-aliyah-ref="' + chapter + ':' + verse + '">' + row[2] + '</h3>';
    }).join('');
  }
  /* CHOK_ALIYAH_END */
  /* CHOK_FRIDAY_BEGIN: ordinary annual haftara locators from the same pinned
     Hebcal aliyot source as CHOK_ALIYAH_STARTS; no date-specific substitution. */
  var CHOK_FRIDAY_HAFTARA = {"בראשית":[{"book":"ישעיה","slug":"tanach-yeshayahu","from":{"c":42,"v":5},"to":{"c":43,"v":10}}],"נח":[{"book":"ישעיה","slug":"tanach-yeshayahu","from":{"c":54,"v":1},"to":{"c":55,"v":5}}],"לך לך":[{"book":"ישעיה","slug":"tanach-yeshayahu","from":{"c":40,"v":27},"to":{"c":41,"v":16}}],"וירא":[{"book":"מלכים ב","slug":"tanach-melachim-b","from":{"c":4,"v":1},"to":{"c":4,"v":37}}],"חיי שרה":[{"book":"מלכים א","slug":"tanach-melachim-a","from":{"c":1,"v":1},"to":{"c":1,"v":31}}],"תולדות":[{"book":"מלאכי","slug":"tanach-malachi","from":{"c":1,"v":1},"to":{"c":2,"v":7}}],"ויצא":[{"book":"הושע","slug":"tanach-hoshea","from":{"c":12,"v":13},"to":{"c":14,"v":10}}],"וישלח":[{"book":"עובדיה","slug":"tanach-ovadya","from":{"c":1,"v":1},"to":{"c":1,"v":21}}],"וישב":[{"book":"עמוס","slug":"tanach-amos","from":{"c":2,"v":6},"to":{"c":3,"v":8}}],"מקץ":[{"book":"מלכים א","slug":"tanach-melachim-a","from":{"c":3,"v":15},"to":{"c":4,"v":1}}],"ויגש":[{"book":"יחזקאל","slug":"tanach-yechezkel","from":{"c":37,"v":15},"to":{"c":37,"v":28}}],"ויחי":[{"book":"מלכים א","slug":"tanach-melachim-a","from":{"c":2,"v":1},"to":{"c":2,"v":12}}]};
  function fridayNachPlans(week, day, section) {
    if (day !== 'יום שישי' || !Object.prototype.hasOwnProperty.call(CHOK_FRIDAY_HAFTARA, week)) return null;
    if (section === 'navi') return CHOK_FRIDAY_HAFTARA[week];
    if (section === 'kesuvim') return [{book:'תהלים',slug:'tanach-tehillim',from:{c:93,v:1},to:{c:93,v:5},optional:true}];
    return null;
  }
  /* CHOK_FRIDAY_END */
  function versesHTML(slug, from, to, kind, vcomm, parsha, day) {
    var englishEnabled = state.tanachen, capturedLanguage = state.language;
    return book(slug).then(function (d) {
      return Promise.all([targ(slug), englishEnabled ? en(slug) : Promise.resolve(null), scheduledBible(parsha, day, slug, d), (window.ChokOtherLayers && window.ChokOtherLayers.supports(parsha,day) ? targ(slug).then(function(t){return window.ChokOtherLayers.prepare(parsha,day,slug,t,function(u){return fetchJSON(u,true);});}).catch(function(e){ console.warn('Other-layer additions unavailable; retaining original reader',e); return null; }) : Promise.resolve(null)), (window.ChokGenesisEnglish ? window.ChokGenesisEnglish.prepare(parsha,day,kind,slug,targ(slug),function(u){return fetchJSON(u,true);}) : Promise.resolve(null))]).then(function (ts) {
        var tg = ts[0], en = ts[1], selectedBible = ts[2], otherContext = ts[3], genesisEnglish = ts[4];
        var qualifiedDay = window.ChokSources.isTuesday(parsha, day);
        var items = [];
        var c = from.c, v = from.v;
        var guard = 0;
        while (guard++ < 400) {
          var ch = (d.ch || {})[c] || {};
          var keys = Object.keys(ch).map(Number).sort(function (a,b){return a-b;});
          var vv = keys.filter(function (x) { return x >= v; });
          if (!vv.length) break;
          vv.forEach(function (x) {
            if (to && (c > to.c || (c === to.c && x > to.v))) return;
            var verse = ch[x];
            var displayVerse = window.AjewMarkedHebrew && window.AjewMarkedHebrew.readingVerse
              ? window.AjewMarkedHebrew.readingVerse(verse, {book: slug, chapter: c, verse: x}) : verse;
            var row = (capturedLanguage === 'original' ? '<span class="ck-untouched-original">' + plainVerse(displayVerse, true) + '</span>' : coloredVerse(displayVerse, slug === 'tanach-bereishit' && c === 13 && x === 3 && kind === 'torah' && parsha === 'לך לך' && day === 'יום חמישי')) + ' <span class="tk-vnum">' + refLabelHTML(plainHeNum(c) + ':' + plainHeNum(x), 'he') + '</span>';
            var sourceRef = c + ':' + x;
            var sourceSection = kind === 'torah' ? 'torah' : kind;
            var source = qualifiedDay ? window.ChokSources.bound(sourceSection, sourceRef, verse.t.join(' ')) : window.ChokSources.weekUnit(parsha, day, sourceSection, sourceRef, verse.t.join(' '));
            var englishText = source ? source.en : en && (en.ch || {})[String(c)] && en.ch[String(c)][x - 1];
            var generic = selectedBible && !selectedBible.unavailable ? window.ChokScheduledBible.render(selectedBible, sourceRef, verse, source, englishEnabled) : null;
            if (source || generic === null && !(selectedBible && selectedBible.unavailable)) {
              row += window.ChokSources.english(englishText, englishEnabled);
              row += window.ChokSources.meaningNotes(source);
            } else if (generic !== null) row += generic;
            else row += '<p class="ck-source-unavailable" lang="en" dir="ltr">This translation is temporarily unavailable.</p>';
            var tgOriginal = tg && (tg.ch || {})[c] && tg.ch[c][x], existingTargumEnglish = false;
            var selectedTargum = genesisEnglish && window.ChokGenesisEnglish.selected ? window.ChokGenesisEnglish.selected(genesisEnglish,sourceRef,tgOriginal) : null;
            if (genesisEnglish && !otherContext) row += window.ChokGenesisEnglish.render(genesisEnglish,sourceRef,tgOriginal,{english:englishEnabled,targum:state.targum,existingEnglish:true});
            if (state.targum) {
              if (selectedTargum !== null) {
                row += '<div class="ck-targum-reading"><h4>' + (kind === 'torah' ? 'אונקלוס · Onkelos' : 'תרגום · Targum') + '</h4><div class="ck-targum-line">' + window.ChokSources.targumText(applyMode(selectedTargum)) + '</div></div>';
              } else {
              var targumRow = qualifiedDay ? kind === 'torah' ? window.ChokSources.bound('targum', sourceRef, tgOriginal) : window.ChokSources.nachTargum(kind, sourceRef) : window.ChokSources.weekUnit(parsha, day, kind==='torah'?'torahTargum':kind+'Targum', sourceRef, tgOriginal);
              var attachedTargum = otherContext ? window.ChokOtherLayers.targum(otherContext,sourceRef,tgOriginal,englishEnabled) : null;
              existingTargumEnglish = attachedTargum !== null || !!(targumRow && typeof targumRow.en === 'string' && targumRow.en.trim());
              if (attachedTargum !== null) row += attachedTargum;
              else if (targumRow) row += window.ChokSources.targum(targumRow, state.tanachen, kind === 'torah');
              else if (tgOriginal) row += '<div class="ck-targum-reading"><h4>' + (kind === 'torah' ? 'אונקלוס · Onkelos' : 'תרגום · Targum') + '</h4><div class="ck-targum-line">' + window.ChokSources.targumText(applyMode(tgOriginal)) + '</div></div>';
              }
            }

            if (genesisEnglish) row += window.ChokGenesisEnglish.render(genesisEnglish,sourceRef,tgOriginal,{english:englishEnabled,targum:state.targum,existingEnglish:existingTargumEnglish,introduction:!otherContext});
            items.push({ c: c, x: x, row: row });
          });
          if (to && c >= to.c) break;
          c++; v = 1;
        }
        return Promise.all(items.map(function (it) {
          var nightTorah=parsha==='נח' && day==='ליל שישי' && kind==='torah';
          return Promise.all([nightTorah ? Promise.resolve('') : rashiHTML(slug, it.c, it.x, qualifiedDay && kind === 'torah', otherContext),
            !nightTorah && (kind || 'torah') === 'torah' ? rashiSuper(slug, it.c, it.x, otherContext, englishEnabled) : Promise.resolve(''),
            verseCommHTML(kind === 'torah' ? 'torah' : 'navi', slug, it.c, it.x, otherContext, englishEnabled),
            Promise.resolve(vcomm && vcomm.rashi && vcomm.rashi[it.c + ':' + it.x] ?
              voiceLine(vcomm.rashi[it.c + ':' + it.x]) : '')])
            .then(function (parts) {
              var explanation = vcomm && vcomm.verses && vcomm.verses[it.c + ':' + it.x] ? voiceLine(vcomm.verses[it.c + ':' + it.x]) : '';
              return aliyahHeading(slug, parsha, kind, it.c, it.x) + '<article class="ck-verse" data-verse-ref="' + it.c + ':' + it.x + '">' + it.row + parts.join('') + explanation + (kind === 'torah' ? hkLine(parsha, it.c, it.x) + window.ChokSources.verseAccess(slug, it.c, it.x, parsha) : '') + '</article>';
            });
        })).then(function (rows) { return rows.join(''); });
      });
    });
  }
  function dcommFor(wk, day) {
    return (state.dcomm || {})[wk + '|' + day] || null;
  }
  function want(key) { return !state.focus || state.focus === key; }
  function popBtn() {
    if (state.focus) return '';
    return '<button class="ck-popout" title="לימוד החלק הזה בחלון נפרד">↗</button>';
  }
  function focusBar() {
    var back = location.pathname;
    var f = state.focus === 'torah' ? 'חומש' : state.focus === 'navi' ? 'נביא' :
            state.focus === 'kesuvim' ? 'כתובים' : state.focus === 'mishna' ? 'משנה' :
            state.focus === 'talmud' ? 'גמרא' : state.focus === 'zohar' || state.focus === 'kabbala' ? 'זוהר' :
            state.focus === 'halacha' ? 'הלכה' : state.focus === 'mussar' ? 'מוסר' : state.focus;
    return '<div class="ck-focusbar" dir="rtl">לימוד ממוקד — ' + esc(f) +
      ' · <a href="' + back + '">חזרה ליום המלא</a></div>';
  }
  function voiceLine(v) {
    if (!v) return '';
    return '<div class="ck-voice-row"><div class="ck-voice-he">' + richText(v.he || '') +
      '</div><div class="ck-voice-en" dir="ltr">' + esc(v.en || '') + '</div></div>';
  }
  function voiceBox(v, label) {
    if (!v) return '';
    return '<details class="ck-layer ck-voice-layer"><summary>הסבר פשוט' + (label ? ' — ' + label : '') + '</summary>' +
      '<div class="ck-voice">' + voiceLine(v) + '</div></details>';
  }
  function voiceTop(dc) {
    if (!dc) return '';
    var h = '';
    if (dc.carry) h += '<div class="ck-voice-part"><div class="ck-voice-k">מה משך אתמול</div>' + voiceLine(dc.carry) + '</div>';
    if (dc.intro) h += '<div class="ck-voice-part"><div class="ck-voice-k">היום</div>' + voiceLine(dc.intro) + '</div>';
    if (!h) return '';
    var open = carryShouldOpen() ? ' open' : '';
    return '<section class="ck-section ck-voice-top"><details class="ck-layer ck-carry-top"' + open + '>' +
      '<summary>הסבר פשוט — מה משך אתמול ומה היום</summary>' +
      '<div class="ck-voice">' + h + '</div></details></section>';
  }
  function carryShouldOpen() {
    if (state.carryMode === 'always') return true;
    if (state.carryMode === 'never') return false;
    var key = localIso(new Date()) + '|' + ((state.weeks && state.weeks[0]) || '') + '|' + state.day;
    var seen = lsGet('chok-carry-last', null);
    if (seen === key) return false;
    lsSet('chok-carry-last', key);
    return true;
  }
  function presentPrimaryStudy(root) {
    // Source readings are primary; optional commentary and legal credits keep their own state.
    root.querySelectorAll('.ck-section[data-sec]').forEach(function (section) {
      if (['mishna', 'talmud', 'kabbala', 'halacha', 'mussar'].indexOf(section.getAttribute('data-sec')) === -1) return;
      section.querySelectorAll('details.ck-mishna, details.ck-talmud, details.ck-gemara, details.ck-zohar, details.ck-halacha, details.ck-mussar').forEach(function (reading) {
        reading.open = true;
      });
      // Keep every qualification visible, in its original order and at its owning source.
      section.querySelectorAll('.ck-zohar-qualification').forEach(function (note) {
        if (note.closest('.ck-study-notes')) return;
        var group = document.createElement('aside');
        group.className = 'ck-study-notes';
        group.setAttribute('aria-label', 'הערות ללימוד · Study notes');
        var label = document.createElement('div');
        label.className = 'ck-study-notes-label';
        label.textContent = 'הערות ללימוד · Study notes';
        group.appendChild(label);
        note.parentNode.insertBefore(group, note);
        while (note && note.nodeType === 1 && note.classList.contains('ck-zohar-qualification')) {
          var next = note.nextSibling;
          group.appendChild(note);
          note = next;
        }
      });
    });
  }
  function suppressSourceCredits(root) {
    // Only explicit legal-credit carriers are redundant with the static project
    // settings bank. Never classify or remove meaning/safety/uncertainty notes.
    root.querySelectorAll('.ck-source-credits').forEach(function (panel) { panel.remove(); });
  }
  function secHead(title, ref, referenceLanguage) {
    return '<h2 class="ck-sec-head">' + title + (ref ? ' <span class="ck-ref">' + (referenceLanguage ? refLabelHTML(ref, referenceLanguage) : esc(ref)) + '</span>' : '') + '</h2>';
  }
  function refStr(r) {
    if (!r) return '';
    var f = r.from ? plainHeNum(r.from.c) + (r.from.v ? ':' + plainHeNum(r.from.v) : '') : '';
    var t = r.to ? plainHeNum(r.to.c) + (r.to.v ? ':' + plainHeNum(r.to.v) : '') : '';
    return f && t && f !== t ? f + '–' + t : (f || t);
  }
  function card(title, ref, note) {
    return '<div class="ck-card"><span class="ck-card-title">' + esc(title) + '</span> ' +
           (ref ? '<span class="ck-card-ref">' + esc(ref) + '</span>' : '') +
           (note ? '<div class="ck-soon">' + esc(note) + '</div>' : '') + '</div>';
  }

  function resolveWeek() {
    var today = new Date();
    var todayIso = localIso(today);
    // The chok week is anchored by a Shabbos entry and runs through the
    // following Friday (learning days = the Sun-Fri after its anchor Shabbos).
    // Resolve to the LATEST anchor on or before today — HH correction: Thu
    // 2026-09-24 is vezos habracha, though the next shabbos (09-26) opens
    // breishis. Fallback: earliest anchor if none before today.
    var cur = null;
    (state.map || []).forEach(function (e) {
      if (!e.weeks || !e.weeks.length) return;
      if (e.date <= todayIso && (!cur || e.date > cur.date)) cur = e;
    });
    if (!cur) {
      (state.map || []).forEach(function (e) {
        if (!e.weeks || !e.weeks.length) return;
        if (!cur || e.date < cur.date) cur = e;
      });
    }
    return { weeks: cur ? cur.weeks : null, sat: cur ? cur.date : null,
             day: DAYS[DAY_DEFAULT[today.getDay()]] || DAYS[0], today: today };
  }

  document.addEventListener('click', function (event) {
    var button = event.target && event.target.closest('[data-ck-source-lang]');
    var root = button && button.closest('.ck-breslov:not(.ck-source-island)');
    if (!root) return;
    var language = button.getAttribute('data-ck-source-lang');
    if (['he', 'en', 'both'].indexOf(language) < 0) return;
    root.setAttribute('data-language', language);
    Array.prototype.forEach.call(root.querySelectorAll('.ck-he, .ck-en'), function (text) {
      text.hidden = language !== 'both' && !text.classList.contains(language === 'he' ? 'ck-he' : 'ck-en');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-ck-source-lang]'), function (other) { other.setAttribute('aria-pressed', String(other === button)); });
  });

  function commentaryHTML(c) {
    if (!c) return null;
    var carry = null;
    if (c.carry && (c.carry.he || c.carry.en)) {
      carry = '<details class="ck-layer ck-carry" open><summary>המשך מאתמול · Carry from yesterday</summary>' +
        '<div dir="rtl" class="ck-he">' + esc(c.carry.he || '') + '</div>' +
        '<div dir="ltr" class="ck-en">' + esc(c.carry.en || '') + '</div></details>';
    }
    var out = [];
    var items = [];
    (c.verses || []).forEach(function (v) {
      if (!v.he && !v.en) return;
      items.push('<div class="ck-citem"><b class="ck-ref">' + esc(v.ref || '') + '</b>' +
        (v.he ? '<div dir="rtl" class="ck-he">' + esc(v.he) + '</div>' : '') +
        (v.en ? '<div dir="ltr" class="ck-en">' + esc(v.en) + '</div>' : '') + '</div>');
    });
    if (items.length) {
      out.push('<details class="ck-layer" open><summary>ביאורנו · Our commentary</summary>' + items.join('') + '</details>');
    }
    var ritems = [];
    (c.rashi || []).forEach(function (r) {
      if (!r.he && !r.en) return;
      var sup = '';
      if (r.super) {
        sup = Object.keys(r.super).map(function (k) {
          var s = r.super[k] || {};
          if (!s.he && !s.en) return '';
          return '<details class="ck-layer ck-sup"><summary>' + esc(k) + '</summary>' +
            (s.he ? '<div dir="rtl" class="ck-he">' + esc(s.he) + '</div>' : '') +
            (s.en ? '<div dir="ltr" class="ck-en">' + esc(s.en) + '</div>' : '') + '</details>';
        }).join('');
      }
      ritems.push('<div class="ck-citem"><b class="ck-ref">' + esc(r.ref || '') + '</b>' +
        (r.he ? '<div dir="rtl" class="ck-he">' + esc(r.he) + '</div>' : '') +
        (r.en ? '<div dir="ltr" class="ck-en">' + esc(r.en) + '</div>' : '') + sup + '</div>');
    });
    if (ritems.length) {
      out.push('<details class="ck-layer"><summary>על הרש״י · On Rashi</summary>' + ritems.join('') + '</details>');
    }
    // Exact qualified pairs; disclosure is deliberately outside ck-he/ck-en.
    function sourceAttr(value) { return esc(String(value == null ? '' : value)).replace(/"/g, '&quot;'); }
    function qualificationHTML(notes) {
      return (notes || []).map(function (note) {
        var aliases = (note.aliases || []).map(function (a) { return a.id || a.origin || ''; }).join(' · ');
        return '<aside class="ck-source-qualification" dir="ltr" lang="en" data-note-id="' + sourceAttr(note.id) + '" data-note-placement="' + sourceAttr(note.placement) + '"><p>' +
          esc(note.text || '') + '</p></aside>';
      }).join('');
    }
    function sourceRole(b) { return b.sourceKind || b.source_kind || (['main', 'note', 'title', 'aside', 'compiler-aside', 'compiler_aside'].indexOf(b.kind) >= 0 ? b.kind : null); }
    function qualifiedUnitHTML(b, independent) {
      var sourceKind = sourceRole(b);
      var pairs = b.pairs || [];
      var notes = b.qualifications || [];
      var html = '<article class="ck-citem ck-qualified-unit" data-source-id="' + sourceAttr(b.sourceId || b.id) + '"' +
        (independent ? ' data-owner-main-id="' + sourceAttr(b.owner_main_id == null ? b.ownerMainId == null ? 'null' : b.ownerMainId : b.owner_main_id) + '"' : '') +
        (sourceKind ? ' data-source-kind="' + sourceAttr(sourceKind) + '"' : '') +
        (b.allocationScope ? ' data-allocation-scope="' + sourceAttr(b.allocationScope) + '"' : '') + '><b class="ck-ref" dir="ltr">' + esc(b.ref || b.sourceId || b.id || '') + '</b>';
      if (sourceKind) html += '<p class="ck-source-notice" dir="ltr">' + esc(sourceKind === 'main' ? 'Main teaching' : sourceKind === 'note' ? 'Printed note' : ['title', 'title-metadata'].includes(sourceKind) ? 'Source title' : ['aside', 'compiler-aside', 'compiler_aside'].includes(sourceKind) ? 'Compiler aside' : 'Printed apparatus') +
        '</p>';
      pairs.forEach(function (pair) {
        html += '<div class="ck-source-pair" data-pair-id="' + sourceAttr(pair.id) + '">' +
          '<div dir="rtl" lang="he" class="ck-he">' + esc(pair.he || '') + '</div>' +
          '<div dir="ltr" lang="en" class="ck-en">' + esc(pair.en || '') + '</div>' +
          qualificationHTML(notes.filter(function (note) { return note.placement === 'after_pair' && note.pair_id === pair.id; })) + '</div>';
      });
      html += qualificationHTML(notes.filter(function (note) {
        return note.placement !== 'after_pair' || !pairs.some(function (pair) { return pair.id === note.pair_id; });
      }));
      html += '</article>';
      if (sourceKind) {
        var label = sourceKind === 'main' ? 'Main teaching' : sourceKind === 'note' ? 'Printed note' : ['title', 'title-metadata'].includes(sourceKind) ? 'Source title' : ['aside', 'compiler-aside', 'compiler_aside'].includes(sourceKind) ? 'Compiler aside' : 'Printed apparatus';
        return '<details class="ck-layer ck-qualified-disclosure"><summary>' + esc(label + ' · ' + (b.ref || b.sourceId || b.id || '')) + '</summary>' + html + '</details>';
      }
      return html;
    }
    // Breslov on the Parsha layer (retain legacy he/en on unrelated days).
    var bitems = [];
    (c.breslov || []).forEach(function (b) {
      if (Array.isArray(b.pairs)) {
        bitems.push(qualifiedUnitHTML(b, false));
        return;
      }
      if (!b.he && !b.en) return;
      bitems.push('<div class="ck-citem"><b class="ck-ref">' + esc(b.ref || '') + '</b>' +
        (b.summ ? '<div dir="rtl" class="ck-he"><b>' + esc(b.summ) + '</b></div>' : '') +
        (b.he ? '<div dir="rtl" class="ck-he">' + esc(b.he) + '</div>' : '') +
        (b.en ? '<div dir="ltr" class="ck-en">' + esc(b.en) + '</div>' : '') + '</div>');
    });
    var apparatus = (c.breslovApparatus || []).map(function (b) { return qualifiedUnitHTML(b, true); }).join('');
    var context = (c.breslovContext || []).map(function (b) { return qualifiedUnitHTML(b, false); }).join('');
    var actualOwnerRoles = (c.breslovApparatus || []).some(function (b) { return b.sourceKind || b.source_kind || ['note', 'title', 'aside', 'compiler-aside', 'compiler_aside'].indexOf(b.kind) >= 0 || b.owner_main_id != null || b.ownerMainId != null; });
    var globalNotes = qualificationHTML(c.breslovGlobalQualifications);
    if (bitems.length || apparatus || context || c.breslovWeeklySources || globalNotes || c.breslovScopeNotice) {
      var notice = '';
      var independent = apparatus ? '<details class="ck-layer ck-independent-apparatus"><summary>ציונים עצמאיים · Independent weekly apparatus</summary>' +
        apparatus + '</details>' : '';
      var weeklyContext = context ? '<details class="ck-layer ck-breslov-context"><summary>הקשר שבועי · Weekly context</summary>' + context + '</details>' : '';
      var packet = c.breslovWeeklySources;
      var weeklySources = '';
      if (packet && Array.isArray(packet.segments)) {
        weeklySources = '<details class="ck-layer ck-breslov-weekly-sources"><summary>מקורות ללימוד השבועי · Noach weekly source studies</summary><p class="ck-source-notice" dir="ltr">' + esc(packet.description || '') + '</p><p class="ck-source-notice" dir="ltr">Independent Noach-week studies; no daily verse ownership. The recitation concerns the whole Noach portion; Genesis 6:8 closes Biraishis.</p>';
        packet.segments.forEach(function (segment) {
          weeklySources += '<details class="ck-layer ck-weekly-source" data-source-id="' + sourceAttr(segment.sourceBook + ':' + segment.index) + '" data-daily-verse-owner="null"><summary>' + esc(segment.title || segment.sourceRef || '') + '</summary><a href="' + sourceAttr(segment.sourceUrl) + '">' + esc(segment.sourceRef || '') + '</a>' +
            (segment.verse ? '<p class="ck-source-notice" dir="ltr">' + esc(segment.verse) + ' · Closing verse of Biraishis</p>' : '') +
            '<div class="ck-source-pair"><div class="ck-he" lang="he" dir="rtl">' + esc(segment.he || '') + '</div><div class="ck-en" lang="en" dir="ltr">' + esc(segment.en || '') + '</div></div>';
          if (segment.commentary) weeklySources += '<aside class="ck-weekly-source-commentary"><p class="ck-source-notice" dir="ltr">Attached user gematria note · separate from the primary source body</p><div class="ck-he" lang="he" dir="rtl">' + esc(segment.commentary.he || '') + '</div><div class="ck-en" lang="en" dir="ltr">' + esc(segment.commentary.en || '') + '</div></aside>';
          weeklySources += '</details>';
        });
        weeklySources += '</details>';
      }
      var qualified = (c.breslov || []).some(function (b) { return Array.isArray(b.pairs); }) || apparatus || context || weeklySources || globalNotes || c.breslovScopeNotice;
      out.push('<details class="ck-layer' + (qualified ? ' ck-breslov' : '') + '"><summary>ברסלב על הפרשה · Breslov on the Parsha</summary>' + notice + (qualified ? '<nav class="ck-source-languages" aria-label="Source reading language"><button type="button" data-ck-source-lang="he" aria-pressed="false">עברית</button><button type="button" data-ck-source-lang="en" aria-pressed="false">English</button><button type="button" data-ck-source-lang="both" aria-pressed="true">Both</button></nav>' : '') + bitems.join('') + independent + weeklyContext + weeklySources +
        (globalNotes ? '<section class="ck-global-qualifications" dir="ltr"><h4>Global source qualifications</h4>' + globalNotes + '</section>' : '') + '</details>');
    }
    if (!carry && !out.length) return null;
    return { carry: carry, layers: out.length ? out.join('') : null };
  }
  var commentaryAvailabilityFlight = null;
  function freshCommentaryAvailability() {
    // Static build output from the current release, not a live filesystem API.
    // Share only work in flight: even successful membership is never retained.
    if (commentaryAvailabilityFlight) return commentaryAvailabilityFlight;
    var controller, timer;
    var work = Promise.resolve().then(function () {
      controller = new AbortController();
      return fetch('/chok-commentary-availability.json', {
        method: 'GET', mode: 'same-origin', credentials: 'same-origin',
        cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json' },
        signal: controller.signal
      });
    }).then(function (response) {
      if (!response.ok) throw new Error('Optional metadata unavailable');
      return response.text();
    }).then(function (text) {
      if (text.length > 65536) return null;
      var data = JSON.parse(text);
      var script = document.querySelector('script[src^="/chok.js?v="]');
      if (!data || data.schema !== 'chok-optional-commentary/v2' ||
          data.freshness !== 'current-release-response/v1' || !script ||
          !/^[a-f0-9]{64}$/.test(data.clientSHA256) ||
          script.getAttribute('src') !== '/chok.js?v=' + data.clientSHA256 ||
          !Array.isArray(data.files) || !/^[a-f0-9]{64}$/.test(data.filesSHA256)) return null;
      var files = data.files;
      if (files.some(function (name, i) {
        return typeof name !== 'string' || !name.endsWith('.json') ||
          /[\\/\u0000-\u001f]/.test(name) || (i > 0 && files[i - 1] >= name);
      }) || !window.crypto || !window.crypto.subtle) return null;
      return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(files))).then(function (digest) {
        var hash = Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
        return hash === data.filesSHA256 ? files : null;
      });
    }).catch(function () { return null; });
    var deadline = new Promise(function (resolve) {
      // Includes headers, complete body and digest, even if abort is ignored.
      timer = setTimeout(function () { if (controller) controller.abort(); resolve(null); }, 1500);
    });
    commentaryAvailabilityFlight = Promise.race([work, deadline]).then(function (files) {
      clearTimeout(timer);
      commentaryAvailabilityFlight = null;
      return files;
    });
    return commentaryAvailabilityFlight;
  }
  function commentaryKnownAbsent(filename) {
    return freshCommentaryAvailability().then(function (files) {
      return files !== null && files.indexOf(filename) === -1;
    });
  }
  function fetchCommentary(week, day) {
    var slug = DAY_SLUGS[day] || 'yom-rishon';
    return commentaryKnownAbsent(week + '-' + slug + '.json').then(function (absent) {
      if (absent) return null;
      return fetchJSON('/reader/chok/commentary/' + encodeURIComponent(week) + '-' + slug + '.json')
        .catch(function () { return null; });
    });
  }
  function mishnaHTML(masechet, perek, week, day, english) {
    var slug = MISHNA_SLUGS[normLabel(masechet)];
    if (!slug) return Promise.resolve(null);
    return fetchJSON('/reader/mishna/' + slug + '.json').then(function (md) {
      var mishnayos = (md.ch || {})[String(perek)];
      if (!mishnayos || !mishnayos.length) return null;
      var body = mishnayos.map(function (m, i) {
        return '<div class="ck-mishna"><b class="ck-mnum">' + heNum(i + 1) + '</b> ' +
          esc(applyMode(m)) + '</div>';
      }).join('');
      if (noachEnglish && window.ChokNoachEnglish.supports(week,day,slug,perek)) {
        return bartenuraHTML(masechet,perek,week,day,english).then(function(bar) {
          return '<details class="ck-layer ck-mishna" open><summary>משנה — ' + esc(masechet) +
            ' פרק ' + heNum(perek) + '</summary>' + body + '</details>' + bar;
        });
      }
      return comm('mishna-bartenura', slug).then(function (bd) {
        var bar = bd && (bd.ch || {})[String(perek)];
        var barBody = '';
        if (bar && bar.length) {
          barBody = bar.map(function (b, i) {
            if (!b) return '';
            return '<div class="ck-comm-body"><b class="ck-mnum">' + heNum(i + 1) + '</b> ' + richText(b) + '</div>';
          }).join('');
        }
        var extra = barBody ? commDetails('ברטנורא', barBody) : '';
        return '<details class="ck-layer ck-mishna" open><summary>משנה — ' + esc(masechet) +
          ' פרק ' + heNum(perek) + '</summary>' + body + extra + '</details>';
      });
    }).catch(function () { return null; });
  }

  var noachEnglish = window.ChokNoachEnglish ? window.ChokNoachEnglish.create(function(url) { return fetchJSON(url,true); }) : null;
  if (window.ChokNoachEnglish) window.ChokNoachEnglish.installCopyConditions(document);
  function bartenuraHTML(masechet, perek, week, day, english) {
    var slug=MISHNA_SLUGS[normLabel(masechet)];if (!slug) return Promise.resolve('');
    if (noachEnglish && window.ChokNoachEnglish.supports(week,day,slug,perek)) {
      return noachEnglish.load({week:week,day:day,slug:slug,chapter:perek,english:english}).then(function(result) {
        return window.ChokNoachEnglish.render(result,richText);
      }).catch(function() { return bartenuraHTML(masechet,perek); });
    }
    return comm('mishna-bartenura',slug).then(function (bd) {
      var rows=bd && bd.ch && bd.ch[String(perek)];if (!rows) return '';
      return '<details class="ck-layer ck-bartenura" data-classical-chapter="'+esc(slug+' '+perek)+'"><summary>ברטנורא — פירוש המשנה · Bartenura — classical commentary</summary>'+rows.map(function (b,i) { return b?'<article class="ck-comm-body" data-classical-unit="'+(i+1)+'">'+richText(b)+'</article>':''; }).join('')+'</details>';
    });
  }
  var GEMARA_SLUG = {'ברכות':'berakhot','שבת':'shabbat','עירובין':'eruvin','פסחים':'pesachim',
    'ביצה':'beitzah','ראש השנה':'rosh-hashanah','מועד קטן':'moed-katan','חגיגה':'chagigah',
    'יבמות':'yevamot','כתובות':'ketubot','נדרים':'nedarim','נזיר':'nazir','סוטה':'sotah',
    'גיטין':'gittin','קידושין':'kiddushin','בבא קמא':'bava-kamma','בבא מציעא':'bava-metzia',
    'בבא בתרא':'bava-batra','סנהדרין':'sanhedrin','מכות':'makkot','שבועות':'shevuot',
    'עבודה זרה':'avodah-zarah','זבחים':'zevachim','מנחות':'menachot','חולין':'chullin',
    'בכורות':'bekhorot','ערכין':'arakhin','קריתות':'keritut','נדה':'niddah'};
  function normGem(t) {
    var x = (t || '').replace(/[״'"׳.]/g, '').trim();
    var exp = {'בק':'בבא קמא','במ':'בבא מציעא','בב':'בבא בתרא','רה':'ראש השנה','עז':'עבודה זרה',
      'מק':'מכות','מציעא':'בבא מציעא','קדושין':'קידושין'};
    return exp[x] || x;
  }
  /* Private daily source derivative: complete payload bytes are bound below.
     Classical whole owners, every ordered native span and raw body authenticated
     offline against REVIEW.json; source approval is not expert/release approval.
     No fallback to legacy amud text and no external source requests. */
  var ZOHAR_DAILY_SHA256 = '25fc97128a539cfc601d7713530a3bf3d684c43b03893bd38aa7db01f6817e8c';
  var zoharDailyPromise = null;
  function zoharDigest(bytes) {
    if (!window.crypto || !window.crypto.subtle) return Promise.reject(Error('Zohar authentication unavailable'));
    return window.crypto.subtle.digest('SHA-256', bytes).then(function (digest) {
      return Array.prototype.map.call(new Uint8Array(digest), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  }
  function zoharTextDigest(text) { return zoharDigest(new TextEncoder().encode(text)); }
  function zoharAuthenticatedData(bytes) {
    return zoharDigest(bytes).then(function (hash) {
      if (hash !== ZOHAR_DAILY_SHA256) throw Error('Complete Zohar daily data changed');
      var data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (data.schema !== 'chok-zohar-day-passages-v1' || data.wholeCycleComplete !== false ||
          !data.days || Object.keys(data.days).length !== 374 ||
          data.counts.SOURCE_RANGE_APPROVED !== 230 || data.counts.SOURCE_VERIFICATION_PENDING !== 94 ||
          data.counts.NO_ZOHAR_SOURCE_VERIFIED !== 50) throw Error('Zohar daily inventory mismatch');
      return data;
    });
  }
  function zoharDailyData() {
    if (!zoharDailyPromise) zoharDailyPromise = fetch('/reader/chok/zohar-day-passages.json?v=' + ZOHAR_DAILY_SHA256)
      .then(function (r) { if (!r.ok) throw Error('Zohar daily data unavailable'); return r.arrayBuffer(); })
      .then(zoharAuthenticatedData).catch(function (error) {
        zoharDailyPromise = null; // Explicit subsequent selection can retry; never cache unauthenticated data.
        throw error;
      });
    return zoharDailyPromise;
  }
  function zoharRefEqual(a, b) {
    if (a == null || b == null) return a == null && b == null;
    var ak = Object.keys(a).sort(), bk = Object.keys(b).sort();
    return ak.length === bk.length && ak.every(function (k, i) { return k === bk[i] && a[k] === b[k]; });
  }
  function zoharLeafIdentity(s) {
    var ancestorFields = {"html":["class","lang","dir"],"body":["class"],"div":["class","id","aria-labelledby","data-mw-ve-target-container","lang","dir"],"main":["id","class"],"p":[],"span":["class","style"],"a":["href","class","title"],"b":[],"small":[],"i":[]};
    if (!exactFields(s,["ordinal","sourceUnitType","work","volume","daf","amud","stream","nativeParagraphIndex","nativeElementName","nativeBlockIndex","offsetUnit","startOffset","endOffsetExclusive","rawText","sourceSha256","paragraphSha256Utf8","selectedSha256Utf8","entityPolicy","sourceHTMLPointer","sourceHTMLSha256Utf8","actualTitle","sourceRenderingRevision","sourceURL","leaves","leafRecipeSha256Utf8"]) || typeof s.rawText !== 'string' ||
        s.startOffset !== 0 || s.endOffsetExclusive !== Array.from(s.rawText).length ||
        s.paragraphSha256Utf8 !== s.selectedSha256Utf8 || s.entityPolicy !== 'decode') return false;
    if (!Array.isArray(s.leaves) || !s.leaves.length || !/^[a-f0-9]{64}$/.test(s.sourceHTMLSha256Utf8 || '') ||
        !/^[a-f0-9]{64}$/.test(s.leafRecipeSha256Utf8 || '') || typeof s.actualTitle !== 'string' || !s.actualTitle ||
        ['', '/nativeHTML', '/parse/text/*', '/native/parse/text/*'].indexOf(s.sourceHTMLPointer) === -1) return false;
    var last=-1;
    return s.leaves.every(function(l) {
      if (!exactFields(l,['rawHTMLCodepointBounds','rawLeaf','decodedLeaf','selectedCodepointBounds','selectedText','rawLeafSha256Utf8','ancestors']) ||
          !Array.isArray(l.rawHTMLCodepointBounds) || l.rawHTMLCodepointBounds.length!==2 ||
          !l.rawHTMLCodepointBounds.every(Number.isSafeInteger) || l.rawHTMLCodepointBounds[0]<last || l.rawHTMLCodepointBounds[0]<0 ||
          typeof l.rawLeaf!=='string' || /[<>]/.test(l.rawLeaf) || Array.from(l.rawLeaf).length!==l.rawHTMLCodepointBounds[1]-l.rawHTMLCodepointBounds[0] ||
          typeof l.decodedLeaf!=='string' || zoharPresentation(l.rawLeaf)!==l.decodedLeaf ||
          !Array.isArray(l.selectedCodepointBounds) || l.selectedCodepointBounds.length!==2 || !l.selectedCodepointBounds.every(Number.isSafeInteger) ||
          l.selectedCodepointBounds[0]<0 || l.selectedCodepointBounds[1]<=l.selectedCodepointBounds[0] || l.selectedCodepointBounds[1]>Array.from(l.decodedLeaf).length ||
          Array.from(l.decodedLeaf).slice(l.selectedCodepointBounds[0],l.selectedCodepointBounds[1]).join('')!==l.selectedText ||
          !/^[a-f0-9]{64}$/.test(l.rawLeafSha256Utf8||'') || !Array.isArray(l.ancestors) || !l.ancestors.length ||
          l.ancestors.some(function(a){return !Array.isArray(a)||a.length!==2||typeof a[0]!=='string'||!a[1]||typeof a[1]!=='object'||Array.isArray(a[1])||!Object.prototype.hasOwnProperty.call(ancestorFields,a[0])||Object.keys(a[1]).some(function(k){return ancestorFields[a[0]].indexOf(k)===-1||(a[1][k]!==null&&typeof a[1][k]!=='string');})||['script','style','sup'].indexOf(a[0])!==-1||/TooltipSpan|reference-text|mw-editsection/.test(a[1]['class']||'');})) return false;
      last=l.rawHTMLCodepointBounds[1];return true;
    }) && s.leaves.map(function(l){return l.selectedText;}).join('')===s.rawText;
  }
  function zoharQualifiedRow(data, z, wk, day, nativeParagraphJoin) {
    var key = wk + '|' + day, row = data.days[key];
    if (!row || row.key !== key || row.week !== wk || row.day !== day || !zoharRefEqual(row.originalRef, z))
      return Promise.reject(Error('Zohar daily key/reference mismatch'));
    if (row.disposition === 'NO_ZOHAR_SOURCE_VERIFIED') {
      if (row.originalRef != null || row.spans) return Promise.reject(Error('Zohar absence mismatch'));
      return Promise.resolve(row);
    }
    if (row.disposition === 'SOURCE_VERIFICATION_PENDING') {
      if (row.spans || row.rawBodySha256Utf8) return Promise.reject(Error('Held Zohar text is not qualified'));
      return Promise.resolve(row);
    }
    if (row.disposition !== 'SOURCE_RANGE_APPROVED' || row.fieldRole !== 'original-source' ||
        !Array.isArray(row.spans) || !row.spans.length || !/^[a-f0-9]{64}$/.test(row.rawBodySha256Utf8 || ''))
      return Promise.reject(Error('Zohar daily bounds missing'));
    var spanChecks = row.spans.map(function (s, i) {
      var validWork = (s.work === 'Zohar' && [1, 2, 3].indexOf(s.volume) !== -1) ||
        (s.work === 'ZoharChadash' && s.volume === null);
      if (!validWork || s.ordinal !== i || !Number.isInteger(s.daf) || s.daf < 1 ||
          [1, 2].indexOf(s.amud) === -1 || typeof s.stream !== 'string' || !s.stream ||
          !((s.sourceUnitType === undefined && s.nativeElementName === undefined && s.nativeBlockIndex === undefined &&
              Number.isInteger(s.nativeParagraphIndex) && s.nativeParagraphIndex >= 0) ||
            (s.sourceUnitType === 'LiteralNativeParagraphSlice' && s.nativeElementName === 'p' &&
              Number.isInteger(s.nativeParagraphIndex) && s.nativeParagraphIndex >= 0 && Number.isInteger(s.nativeBlockIndex) && s.nativeBlockIndex >= 0) ||
            (s.sourceUnitType === 'LiteralNativeListItemSlice' && s.nativeElementName === 'li' && s.nativeParagraphIndex === null &&
              Number.isInteger(s.nativeBlockIndex) && s.nativeBlockIndex >= 0) ||
            (s.sourceUnitType === 'NativeAncientTextLeafSelectionV1' && s.nativeParagraphIndex === null && s.nativeElementName === null && s.nativeBlockIndex === null && zoharLeafIdentity(s)) ||
            (s.sourceUnitType === 'OwnedWikisourceJSONParagraphSlice' && s.nativeParagraphIndex === null &&
              s.nativeElementName === undefined && s.nativeBlockIndex === undefined &&
              Number.isInteger(s.jsonParagraphIndex) && s.jsonParagraphIndex >= 0 &&
              /^public\/reader\/zohar\/zohar-[^/]+\.json$/.test(s.sourceRelativePath || '') &&
              s.sourceJsonPointer === '/ch/' + s.daf + '/' + (s.amud === 1 ? 'a' : 'b') + '/' + s.jsonParagraphIndex &&
              typeof s.sourceParagraphRaw === 'string' &&
              Array.from(s.sourceParagraphRaw).slice(s.startOffset, s.endOffsetExclusive).join('') === s.rawText)) || s.offsetUnit !== 'Unicode-codepoint' ||
          !Number.isInteger(s.startOffset) || !Number.isInteger(s.endOffsetExclusive) ||
          s.startOffset < 0 || s.endOffsetExclusive <= s.startOffset || typeof s.rawText !== 'string' ||
          Array.from(s.rawText).length !== s.endOffsetExclusive - s.startOffset ||
          !/^[a-f0-9]{64}$/.test(s.sourceSha256 || '') || !/^[a-f0-9]{64}$/.test(s.paragraphSha256Utf8 || '') ||
          !/^[a-f0-9]{64}$/.test(s.selectedSha256Utf8 || '') ||
          ['decode', 'preserve entity spellings'].indexOf(s.entityPolicy) === -1)
        throw Error('Zohar daily span identity/bounds mismatch');
      return function () { return zoharTextDigest(s.rawText).then(function (hash) {
        if (hash !== s.selectedSha256Utf8) throw Error('Zohar daily span changed');
        if (s.sourceUnitType === 'NativeAncientTextLeafSelectionV1') {
          return Promise.all(s.leaves.map(function(l){return zoharTextDigest(l.rawLeaf).then(function(h){if(h!==l.rawLeafSha256Utf8)throw Error('Native leaf hash changed');});})).then(function(){return zoharTextDigest(JSON.stringify(s.leaves));}).then(function(h){if(h!==s.leafRecipeSha256Utf8)throw Error('Native leaf recipe changed');});
        }
        if (s.sourceUnitType === 'OwnedWikisourceJSONParagraphSlice') {
          if (s.endOffsetExclusive > Array.from(s.sourceParagraphRaw).length)
            throw Error('Zohar JSON paragraph bounds changed');
          return zoharTextDigest(s.sourceParagraphRaw).then(function (paragraphHash) {
            if (paragraphHash !== s.paragraphSha256Utf8) throw Error('Zohar JSON paragraph changed');
          });
        }
      }); };
    });
    return Promise.all(spanChecks.map(function (check) { return Promise.resolve().then(check); })).then(function () {
      if (nativeParagraphJoin !== undefined) {
        if ((nativeParagraphJoin !== '\n' && nativeParagraphJoin !== '\n\n') || row.rawJoinSeparator !== undefined ||
            !row.spans.every(function(s){return s.sourceUnitType === 'LiteralNativeParagraphSlice';})) throw Error('Shimos Zohar join recipe changed');
        return zoharTextDigest(row.spans.map(function(s){return s.rawText;}).join(nativeParagraphJoin));
      }
      if (row.rawJoinSeparator !== undefined && (row.rawJoinSeparator !== '\n\n' || !row.spans.every(function(s){return s.sourceUnitType === 'NativeAncientTextLeafSelectionV1';}))) throw Error('Native join recipe changed'); return zoharTextDigest(row.spans.map(function (s) { return s.rawText; }).join(row.rawJoinSeparator === undefined ? '\n' : row.rawJoinSeparator));
    }).then(function (hash) {
      if (hash !== row.rawBodySha256Utf8) throw Error('Zohar daily body changed');
      return row;
    });
  }
  function zoharEscape(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function zoharPresentation(s) {
    // Decode one layer of safe text entities only, NEVER HTML or source markup.
    var named = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', nbsp: '\u00a0' };
    return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|quot|apos|amp|lt|gt|nbsp);/g, function (match, token) {
      if (token[0] !== '#') return named[token];
      var n = token[1] === 'x' ? parseInt(token.slice(2), 16) : parseInt(token.slice(1), 10);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : match;
    });
  }
  function zoharOriginalReference(z) {
    if (z == null) return 'מראה מקום חסר · Original reference missing' + (z === null ? ' (null)' : '');
    if (typeof z !== 'object' || Array.isArray(z)) return 'מראה מקום לא תקין: ' + JSON.stringify(z);
    // A schedule's vol is a SOURCE LABEL, never an inferred classical volume.
    // Convert only genuine numeric references; preserve malformed/missing values.
    var labels = { vol: 'סימון המקור', work: 'חיבור', daf: 'דף', amud: 'עמוד' };
    function value(k) {
      if (!Object.prototype.hasOwnProperty.call(z, k)) return 'חסר · missing';
      var v = z[k];
      if (v === null) return 'חסר (null)';
      if (v === '') return 'ריק ("")';
      if (k === 'daf' && Number.isInteger(v) && v > 0 && v < 1000) return plainHeNum(v);
      if (k === 'amud' && (v === 1 || v === 2)) return v === 1 ? 'א' : 'ב';
      var literal = typeof v === 'string' ? v : JSON.stringify(v);
      if ((k === 'daf' && (!Number.isInteger(v) || v < 1)) ||
          (k === 'amud' && v !== 1 && v !== 2)) literal += ' (ערך לא תקין)';
      return literal;
    }
    var keys = Object.keys(z), parts = keys.map(function (k) {
      return (labels[k] || 'פרט נוסף (' + k + ')') + ': ' + value(k);
    });
    if (!keys.includes('vol') && !keys.includes('work')) parts.unshift('סימון המקור: חסר · missing');
    ['daf', 'amud'].forEach(function (k) { if (!keys.includes(k)) parts.push(labels[k] + ': ' + value(k)); });
    return parts.join(' · ');
  }
  function zoharPendingHTML(z, failed) {
    return '<div class="ck-zohar-pending" role="status" data-field-role="source-verification-pending">' +
      '<p lang="he" dir="rtl">נוסח המקור לקריאת הזוהר ביום זה אינו זמין כאן. מראה המקום מובא להלן.</p>' +
      '<p lang="en" dir="ltr">The source text for this day’s Zohar reading is unavailable here. Its reference is given below.</p>' +
      '<p data-field-role="original-reference">מראה המקום המקורי · Original reference: <bdi>' +
      zoharEscape(zoharOriginalReference(z)) + '</bdi></p></div>';
  }
  function zoharReadingHTML(row, shimosCredit) {
    var identities = [];
    row.spans.forEach(function (s) {
      var label = s.work === 'ZoharChadash' ? 'זוהר חדש' : 'זוהר חלק ' + plainHeNum(s.volume);
      label += ' דף ' + plainHeNum(s.daf) + ' עמוד ' + (s.amud === 2 ? 'ב' : 'א');
      if (identities.indexOf(label) === -1) identities.push(label);
    });
    var body = row.spans.map(function (s) {
      var t = s.entityPolicy === 'preserve entity spellings' ? zoharPresentation(s.rawText) : s.rawText;
      // Source characters/Names/marks are not transformed by Torah display modes.
      return '<div class="ck-zohar-line" data-field-role="original-source" data-stream="' + zoharEscape(s.stream) +
        '" lang="he" dir="rtl" style="white-space:pre-wrap">' + zoharEscape(t) + '</div>';
    }).join('');
    // Documentary/glyph qualifications are never part of the recited source text.
    var q = row.sourceQualification;
    // Keep documentary processing correspondence private; expose the actual
    // source uncertainty in ordinary reading language, without changing data.
    if (row.key==='נח|יום רביעי' && q &&
        q.en==='Native digital wording is preserved unchanged. Complete clause review qualifies this selection; printed glyph W04 remains unassigned. This is not a complete diplomatic transcription of the print or approved interpretation.' &&
        q.he==='נוסח המקור הדיגיטלי נשמר ללא שינוי. בחינת מלוא הסעיפים תומכת בבחירת הקטע; סימן הדפוס W04 לא הוקצה לתו. אין כאן תעתיק דיפלומטי מלא של הדפוס או פירוש מאושר.') {
      q={he:'סימן אחד בנוסח המודפס אינו ברור.',en:'One sign in the printed text is unclear.'};
    }
    var qualification = q ? '<div class="ck-zohar-qualification" data-field-role="source-qualification">' +
      '<p lang="he" dir="rtl">' + zoharEscape(q.he) + '</p><p lang="en" dir="ltr">' + zoharEscape(q.en) + '</p></div>' : '';
    return '<details class="ck-layer ck-zohar" data-field-role="original-source"' + (shimosCredit ? ' data-shimos-zohar' : '') + '><summary>זוהר — נוסח המקור · Original source — ' +
      zoharEscape(identities.join(' ← ')) + '</summary>' + body + '</details>' + qualification;
  }
  function isBiraishisSundayMishna(wk,day) { return (wk==='בראשית'||wk==='ויצא') && day==='יום ראשון'; }
  var biraishisSundayMishnaPromise=null;
  function biraishisSundayMishnaModule() {
    function ready(api) { return api && typeof api.reading==='function' && typeof api.load==='function'; }
    if (ready(window.ChokBiraishisSundayMishna)) return Promise.resolve(window.ChokBiraishisSundayMishna);
    if (!biraishisSundayMishnaPromise) biraishisSundayMishnaPromise=new Promise(function(resolve,reject) {
      var script=document.createElement('script');
      script.src='/chok-biraishis-sunday-mishna.js?v=807fe918ce830f244e93fd2e2253b3c93945ae0919a59c7fa2dc48b2fd0a05f2';
      script.integrity='sha256-gH/pGM6DDyROk/0uIlOzyTlFrgkZpZx/otxIsv0KBfI='; script.crossOrigin='anonymous';
      script.onload=function(){if(ready(window.ChokBiraishisSundayMishna))resolve(window.ChokBiraishisSundayMishna);else reject(Error('Sunday Mishna module unavailable'));};
      script.onerror=function(){reject(Error('Sunday Mishna module unavailable'));};
      document.head.appendChild(script);
    }).catch(function(e){biraishisSundayMishnaPromise=null;throw e;});
    return biraishisSundayMishnaPromise;
  }
  function biraishisSundayMishnaReading(wk,day) {
    var language=state.language,commentary=state.commentary,mode=state.mode;
    var scheduled=((state.sched.weeks[wk]||{}).days||{})[day]||{};
    return biraishisSundayMishnaModule().then(function(module){return module.reading(wk,day,language,commentary,function(url){return fetchJSON(url,true);},scheduled,mode,applyWednesdayMode,window.ChokSources.richText);}).catch(function(){return '<p class="ck-source-unavailable" dir="rtl">משנה וברטנורא — ברכות '+(wk==='ויצא'?'ז':'א')+' · <span lang="en" dir="ltr">This reading is temporarily unavailable.</span></p>';});
  }
  function isBiraishisSundayGemara(wk,day) { return wk==='בראשית' && day==='יום ראשון'; }
  var biraishisSundayGemaraPromise=null;
  function biraishisSundayGemaraModule() {
    function ready(api) { return api && typeof api.reading==='function' && typeof api.load==='function'; }
    if (ready(window.ChokBiraishisSundayGemara)) return Promise.resolve(window.ChokBiraishisSundayGemara);
    if (!biraishisSundayGemaraPromise) biraishisSundayGemaraPromise=new Promise(function(resolve,reject) {
      var script=document.createElement('script');
      script.src='/chok-biraishis-sunday-gemara.js?v=e55a6856e091c040353ee65b20b9fbf02a5c9f2cebca7d7d10351c25f6835e34';
      script.integrity='sha256-5VpoVuCRwEA1PuZbILn78Cpcnyzryn19EDUcJfaDXjQ='; script.crossOrigin='anonymous';
      script.onload=function(){if(ready(window.ChokBiraishisSundayGemara))resolve(window.ChokBiraishisSundayGemara);else reject(Error('Sunday Gemara module unavailable'));};
      script.onerror=function(){reject(Error('Sunday Gemara module unavailable'));};
      document.head.appendChild(script);
    }).catch(function(e){biraishisSundayGemaraPromise=null;throw e;});
    return biraishisSundayGemaraPromise;
  }
  function biraishisSundayGemaraReading(wk,day) {
    var language=state.language,commentary=state.commentary,mode=state.mode;
    var scheduled=((state.sched.weeks[wk]||{}).days||{})[day]||{};
    return biraishisSundayGemaraModule().then(function(module){return module.reading(wk,day,language,commentary,function(url){return fetchJSON(url,true);},scheduled,mode,applyWednesdayMode,window.ChokSources.richText);}).catch(function(){return '<p class="ck-source-unavailable" dir="rtl">גמרא ורש״י — ברכות · <span lang="en" dir="ltr">This reading is temporarily unavailable.</span></p>';});
  }
  function isLechWednesday(wk,day) { return wk==='לך לך' && day==='יום רביעי'; }
  var lechWednesdayModulePromise=null;
  function lechWednesdayModule() {
    function ready(api) { return api && typeof api.reading==='function' && typeof api.load==='function'; }
    if (ready(window.ChokLechWednesday)) return Promise.resolve(window.ChokLechWednesday);
    if (!lechWednesdayModulePromise) lechWednesdayModulePromise=new Promise(function(resolve,reject) {
      var script=document.createElement('script');
      script.src='/chok-lech-wednesday.js?v=e4085b7e2f0e7902e470e9d5f76e90225f7154130d7c768bde273e3ba1e03241';
      script.integrity='sha256-5Ahbfi8OeQLkcOnV926QIl9xVBMNfHaL3ic+O6HgMkE='; script.crossOrigin='anonymous';
      script.onload=function(){if(ready(window.ChokLechWednesday))resolve(window.ChokLechWednesday);else reject(Error('Wednesday module unavailable'));};
      script.onerror=function(){reject(Error('Wednesday module unavailable'));};
      document.head.appendChild(script);
    }).catch(function(e){lechWednesdayModulePromise=null;throw e;});
    return lechWednesdayModulePromise;
  }
  function lechWednesdayReading(wk,day,section) {
    var language=state.language,commentary=state.commentary,mode=state.mode;
    var scheduled=((state.sched.weeks[wk]||{}).days||{})[day]||{};
    return lechWednesdayModule().then(function(module){return module.reading(wk,day,section,language,commentary,function(url){return fetchJSON(url,true);},scheduled,mode,applyWednesdayMode);}).catch(function(){return '<p class="ck-source-unavailable" dir="rtl">'+({mishna:'משנה וברטנורא — בבא קמא ג',talmud:'גמרא ורש״י — בבא קמא לב ע״א–ע״ב',zohar:'זוהר חלק א — פג ע״א'}[section])+' · <span lang="en" dir="ltr">This reading is temporarily unavailable.</span></p>';});
  }
  // Qualified entries are explicitly selected independently of payload schema.
  function qualifiedDailyHas(wk,day,section) {
    var api=window.ChokQualifiedDailySelected;
    return !!(api && typeof api.has==='function' && api.has(wk,day,section));
  }
  function qualifiedDailyHasDay(wk,day) {
    return ['torah','navi','kesuvim','mishna','talmud','zohar','halacha','mussar','prayers','kavanos','breslov'].some(function(s){return qualifiedDailyHas(wk,day,s);});
  }
  function qualifiedDailyReading(wk,day,section,scheduled) {
    var api=window.ChokQualifiedDailySelected;
    var options={language:state.language,mode:state.mode,commentary:state.commentary,optionalRashi:state.rashi,transform:applyWednesdayMode};
    if(window.ChokQualifiedDaily) window.ChokQualifiedDaily.bind(document);
    return api.reading(wk,day,section,options,function(url){return fetchJSON(url,true);},scheduled).then(function(html){
      if(html===null) throw Error('Qualified daily reading unavailable');
      return html;
    });
  }
  // A finite Mishna-only selection above the historic chapter fallback.
  var selectedTwoWeekMishnaKeys=new Set(["וישלח|יום רביעי", "וישב|יום רביעי", "וישב|יום ראשון", "וישלח|יום שישי", "וישב|יום שישי", "וישב|יום שני", "וישב|יום שלישי", "וישלח|יום חמישי", "וישב|יום חמישי"]);
  var selectedTwoWeekMishnaPromise;
  function selectedTwoWeekMishnaReading(wk,day,scheduled) {
    var unavailable='<p class="ck-source-unavailable">הקריאה אינה זמינה כעת · This reading is temporarily unavailable.</p>';
    var options={language:state.language,mode:state.mode,commentary:state.commentary,optionalRashi:state.rashi,transform:applyWednesdayMode};
    if (!selectedTwoWeekMishnaPromise) {
      var pin='f8cfde7444ebdd06fbbd4ddb3dc7bb7fa98e026960cdbc984f56f27c7857a8b4';
      selectedTwoWeekMishnaPromise=fetchJSON('/reader/chok/selected-two-week-mishna-romm-v1.json?v='+pin,true).then(function(raw){
        return onkelosHash(raw).then(function(hash){
          if(hash!==pin) throw Error('Mishna selection digest mismatch');
          var bank=JSON.parse(raw), lib=window.ChokQualifiedDaily;
          if(bank.schema!=='chok-mishna-two-weeks-v1' || bank.entries.length!==selectedTwoWeekMishnaKeys.size ||
             bank.entries.some(function(r){return !selectedTwoWeekMishnaKeys.has(r.key)||Object.keys(r.sections).join()!=='mishna';})) throw Error('Mishna selection scope mismatch');
          return lib.create(bank.entries);
        });
      }).catch(function(e){selectedTwoWeekMishnaPromise=null;throw e;});
    }
    return selectedTwoWeekMishnaPromise.then(function(api){
      window.ChokQualifiedDaily.bind(document);
      return api.reading(wk,day,'mishna',options,function(url){return fetchJSON(url,true);},scheduled);
    }).then(function(html){return html||unavailable;}).catch(function(){return unavailable;});
  }
  function qualifiedDailyOr(wk,day,section,scheduled,legacy) {
    return qualifiedDailyHas(wk,day,section)?qualifiedDailyReading(wk,day,section,scheduled):legacy();
  }
  function isLechThursday(wk,day) { return wk==='לך לך' && day==='יום חמישי'; }
  var lechThursdayModulePromise=null;
  function lechThursdayModule() {
    function ready(api) { return api && typeof api.reading==='function' && typeof api.load==='function'; }
    if (ready(window.ChokLechThursday)) return Promise.resolve(window.ChokLechThursday);
    if (!lechThursdayModulePromise) lechThursdayModulePromise=new Promise(function(resolve,reject) {
      var script=document.createElement('script');
      script.src='/chok-lech-thursday.js?v=cb213a45eb83ac6d5ab9e29dc78951f944c6d53bb7f239990eb4bf0962ef454a';
      script.integrity='sha256-yyE6ReuDrG1aueKdx4lR+UTG1Tu38jmZDrS/CWLvRUo='; script.crossOrigin='anonymous';
      script.onload=function(){if(ready(window.ChokLechThursday))resolve(window.ChokLechThursday);else reject(Error('Thursday module unavailable'));};
      script.onerror=function(){reject(Error('Thursday module unavailable'));};
      document.head.appendChild(script);
    }).catch(function(e){lechThursdayModulePromise=null;throw e;});
    return lechThursdayModulePromise;
  }
  function lechThursdayReading(wk,day,section) {
    var language=state.language,commentary=state.commentary,mode=state.mode;
    var scheduled=((state.sched.weeks[wk]||{}).days||{})[day]||{};
    return lechThursdayModule().then(function(module){return module.reading(wk,day,section,language,commentary,function(url){return fetchJSON(url,true);},scheduled,mode,applyWednesdayMode);}).then(function(html){if(!html)throw Error('Thursday reading unavailable');return html;}).catch(function(){return '<p class="ck-source-unavailable" dir="rtl">'+({mishna:'משנה וברטנורא — זבחים ג',talmud:'גמרא ורש״י — זבחים לב ע״א–ע״ב',zohar:'זוהר חלק א — פה ע״א'}[section])+' · <span lang="en" dir="ltr">This reading is temporarily unavailable.</span></p>';});
  }
  function isLechTuesday(wk, day) { return wk === 'לך לך' && day === 'יום שלישי'; }
  function lechTuesdayReading(wk, day, section) {
    function unavailable() { return '<p class="ck-source-unavailable" dir="rtl">' + (section === 'talmud' ? 'גמרא ורש״י — יבמות ל ע״א' : 'זוהר חלק א — פא ע״ב') + ' · <span lang="en" dir="ltr">This reading is temporarily unavailable.</span></p>'; }
    if (!window.ChokLechTuesday || typeof window.ChokLechTuesday.reading !== 'function') return Promise.resolve(unavailable());
    return Promise.resolve().then(function () {
      var scheduled = ((state.sched.weeks[wk] || {}).days || {})[day] || {};
      return window.ChokLechTuesday.reading(wk, day, section, state.tanachen, function (url) { return fetchJSON(url, true); }, scheduled);
    }).then(function (html) { if (!html) throw Error('Tuesday reading unavailable'); return html; }).catch(unavailable);
  }
  function isLechMonday(wk, day) { return wk === 'לך לך' && day === 'יום שני'; }
  function lechMondayReading(wk, day) {
    var english = state.tanachen;
    function unavailable() { return '<p class="ck-source-unavailable" dir="rtl">גמרא — שבת <bdi dir="ltr">41a</bdi> · <span lang="en" dir="ltr">This reading is temporarily unavailable.</span></p>'; }
    if (!window.ChokLechMonday || typeof window.ChokLechMonday.reading !== 'function') return Promise.resolve(unavailable());
    return Promise.resolve().then(function () {
      return window.ChokLechMonday.reading(wk, day, 'talmud', english, function (url) { return fetchJSON(url, true); });
    }).catch(unavailable);
  }
  function isLechSunday(wk, day) { return wk === 'לך לך' && day === 'יום ראשון'; }
  function lechSundayReading(wk, day, section, originalRef) {
    function unavailable() {
      return section === 'zohar' ? zoharPendingHTML(originalRef, true) : window.ChokSources.unavailable(section);
    }
    if (!window.ChokLechSunday || typeof window.ChokLechSunday.reading !== 'function') return Promise.resolve(unavailable());
    var english = state.tanachen;
    return Promise.resolve().then(function () {
      return window.ChokLechSunday.reading(wk, day, section, english, function (url) { return fetchJSON(url, true); });
    }).catch(unavailable);
  }
  var QUALIFIED_ZOHAR_KEYS = ["חיי שרה|יום ראשון","חיי שרה|יום שני","חיי שרה|יום רביעי","חיי שרה|יום חמישי","חיי שרה|יום שישי","וירא|יום רביעי","וירא|יום שני","וירא|יום שישי","וירא|יום שלישי","בראשית|יום ראשון","בראשית|יום רביעי","בראשית|יום שישי","בראשית|יום שלישי","בראשית|יום שני","בראשית|יום חמישי","וירא|יום חמישי","תולדות|יום ראשון","תולדות|יום שני","תולדות|יום שלישי","לך לך|יום שני","לך לך|יום שישי","נח|יום שלישי","חיי שרה|יום שלישי","ויצא|יום רביעי","וישלח|יום חמישי","וישב|יום שישי","מקץ|יום שישי","ויגש|יום שני","ויחי|יום ראשון","ויגש|יום חמישי","ויגש|יום שלישי","ויחי|יום שני","וישב|יום חמישי","וישב|יום ראשון","וישב|יום שלישי","וישלח|יום שני","תולדות|יום רביעי","לך לך|יום שלישי","וישלח|יום שלישי","וישלח|יום רביעי","ויצא|יום שני","מקץ|יום ראשון","ויחי|יום שלישי","וירא|יום ראשון","תולדות|יום חמישי","ויחי|יום רביעי"];
  function exactQualifiedZohar(wk, day) { return QUALIFIED_ZOHAR_KEYS.indexOf(wk + "|" + day) !== -1; }
  var qualifiedZoharModulePromise = null;
  function qualifiedZoharReady(api) { return api && typeof api.has === 'function' && typeof api.load === 'function' && typeof api.reading === 'function'; }
  function qualifiedZoharModule() {
    if (qualifiedZoharReady(window.ChokQualifiedZohar)) return Promise.resolve(window.ChokQualifiedZohar);
    if (!qualifiedZoharModulePromise) qualifiedZoharModulePromise = new Promise(function (resolve,reject) {
      var script=document.createElement('script');
      script.src='/chok-qualified-zohar.js?v=0bc54ea8f9db892a4c12fe3da366a66770f6b874d7c42fd0b8d3a7774de07365';
      script.integrity='sha256-C8VOqPnbiSpMEv49o2amZ3D2uHTXxC/QuNOnd03gc2U=';
      script.crossOrigin='anonymous';
      script.onload=function () { if (qualifiedZoharReady(window.ChokQualifiedZohar)) resolve(window.ChokQualifiedZohar); else reject(Error('Zohar module unavailable')); };
      script.onerror=function () { reject(Error('Zohar module unavailable')); };
      document.head.appendChild(script);
    }).catch(function (error) { qualifiedZoharModulePromise=null; throw error; });
    return qualifiedZoharModulePromise;
  }
  // Exact original-only cohort. Earlier qualified/bilingual owners retain precedence.
  var SHIMOS_ZOHAR_KEYS = ["שמות|יום שלישי","משפטים|יום רביעי","תרומה|יום רביעי","פקודי|יום ראשון","תצוה|יום רביעי","כי תשא|יום חמישי","פקודי|יום שלישי"];
  var SHIMOS_ZOHAR_SHA256 = '072225821b08d2a7fd93b4e8ba6a04cb13b93823cf6be08e83e2b26949df0587';
  var shimosZoharPromise = null;
  function shimosZoharReading(z, wk, day) {
    if (!shimosZoharPromise) shimosZoharPromise = fetch('/reader/chok/shimos-zohar-originals-v1.json?v=' + SHIMOS_ZOHAR_SHA256)
      .then(function(r){ if (!r.ok) throw Error('Shimos Zohar unavailable'); return r.arrayBuffer(); })
      .then(function(bytes){ return zoharDigest(bytes).then(function(hash){
        if (hash !== SHIMOS_ZOHAR_SHA256) throw Error('Shimos Zohar data changed');
        var data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
        if (!exactFields(data,['schema','days','credits']) || data.schema !== 'chok-shimos-zohar-original-only-v1' ||
            !exactFields(data.days,SHIMOS_ZOHAR_KEYS)) throw Error('Shimos Zohar inventory changed');
        return data;
      }); }).catch(function(error){ shimosZoharPromise=null; throw error; });
    return shimosZoharPromise.then(function(data){
      var row=data.days[wk+'|'+day];
      if (!exactFields(row,['key','week','day','originalRef','fieldRole','disposition','spans','join','rawBodySha256Utf8','sourceQualification']) ||
          !exactFields(row.sourceQualification,['he','en']) || typeof row.sourceQualification.he !== 'string' ||
          typeof row.sourceQualification.en !== 'string' || !row.sourceQualification.he || !row.sourceQualification.en ||
          (row.join !== '\n' && row.join !== '\n\n') || row.disposition !== 'SOURCE_RANGE_APPROVED') throw Error('Shimos Zohar original-only row changed');
      return zoharQualifiedRow(data,z,wk,day,row.join);
    }).then(function(row){return zoharReadingHTML(row,true);}).catch(function(){return zoharPendingHTML(z,true);});
  }
  function linkedZoharEditions(wk, day) {
    switch (wk+'|'+day) {
      case "משפטים|יום חמישי": return "<details class=\"ck-layer ck-zohar-editions\" data-zohar-edition-day=\"משפטים|יום חמישי\"><summary><bdi lang=\"he\" dir=\"rtl\">נוסחי הקריאה לפי מהדורה</bdi> · Readings by edition</summary><p lang=\"he\" dir=\"rtl\">במפעל החק כתוב אעדי; בתורת אמת ובהידברות כתוב אעדו.</p><p lang=\"en\" dir=\"ltr\">Mifal Hachok reads אעדי; Torat Emet and Hidabroot read אעדו.</p><ul><li><a href=\"https://mifalhachok.org/file/download/3402#page=12\">Mifal Hachok — Thursday Zohar (PDF, pp. 12–13)</a></li><li><a href=\"https://www.toratemetfreeware.com/online/f_01671_part_7.html\">Torat Emet — Mishpatim (Thursday Zohar)</a></li><li><a href=\"https://www.hidabroot.org/article/1202517\">Hidabroot — Mishpatim Thursday</a></li></ul></details>";
      case "ויקהל|יום שלישי": return "<details class=\"ck-layer ck-zohar-editions\" data-zohar-edition-day=\"ויקהל|יום שלישי\"><summary><bdi lang=\"he\" dir=\"rtl\">נוסחי הקריאה לפי מהדורה</bdi> · Readings by edition</summary><p lang=\"he\" dir=\"rtl\">במפעל החק עוברים מ־אוטיב וחדי לאתר אחרא היישר ל־וכמה דאיהו מברך. בתורת אמת ובהידברות מובא ביניהם קטע על סעודות שבת ובו נוסח חלופי בסוגריים על בועז.</p><p lang=\"en\" dir=\"ltr\">Mifal Hachok’s shorter reading goes directly from אוטיב וחדי לאתר אחרא to וכמה דאיהו מברך. Torat Emet and Hidabroot include the intervening passage on the Shabbos meals and a parenthetical alternate reading about Boaz.</p><ul><li><a href=\"https://mifalhachok.org/file/download/3421#page=11\">Shorter: Mifal Hachok — Tuesday Zohar (PDF, pp. 11–13)</a></li><li><a href=\"https://www.toratemetfreeware.com/online/f_01728_part_11.html\">Longer: Torat Emet — Vayakhel (Tuesday Zohar)</a></li><li><a href=\"https://www.hidabroot.org/article/1203856\">Longer: Hidabroot — Vayakhel Tuesday</a></li></ul></details>";
      default: return '';
    }
  }
  function zoharHTML(z, wk, day) {
    if (qualifiedDailyHas(wk,day,'zohar')) return qualifiedDailyReading(wk,day,'zohar',((state.sched.weeks[wk]||{}).days||{})[day]);
    if (isLechThursday(wk,day)) return lechThursdayReading(wk,day,'zohar');
    if (exactQualifiedZohar(wk,day)) {
      var english = state.tanachen;
      var zoharOptions={mode:state.language==='original'?'full':state.mode,transform:applyWednesdayMode,projectSource:zoharPresentation};
      return qualifiedZoharModule().then(function (module) {
        if (!module.has(wk+'|'+day)) throw Error('Zohar module unavailable');
        return module.reading(wk+'|'+day,english,function (url) { return fetchJSON(url,true); },zoharOptions);
      }).catch(function () { return zoharPendingHTML(z,true); });
    }
    if (isLechWednesday(wk,day)) return lechWednesdayReading(wk,day,'zohar');
    if (isLechTuesday(wk, day)) return lechTuesdayReading(wk, day, 'zohar');
    // Admit only the exact separately ratified daily key before the old inventory.
    if (isLechSunday(wk, day)) return lechSundayReading(wk, day, 'zohar', z);
    // Only the separately ratified exact Sunday successor bypasses the old
    // public inventory. Every other key follows the unchanged authenticated path.
    try {
      var successor=window.ChokSources.sundayZohar(wk,day,state.tanachen);
      if (successor!==null) return Promise.resolve(successor);
    } catch (_) { return Promise.resolve(zoharPendingHTML(z,true)); }
    if (SHIMOS_ZOHAR_KEYS.indexOf(wk+'|'+day) !== -1) return shimosZoharReading(z,wk,day);
    return zoharDailyData().then(function (data) { return zoharQualifiedRow(data, z, wk, day); }).then(function (row) {
      if (row.disposition === 'NO_ZOHAR_SOURCE_VERIFIED') return '';
      if (row.disposition !== 'SOURCE_RANGE_APPROVED') return zoharPendingHTML(row.originalRef, false);
      var html=zoharReadingHTML(row), s=window.ChokSources.weekSection(wk,day,'zohar');
      if (s) {
        var separator=s.sourceJoinSeparator||'';
        var original=s.units.map(function (u) { return u.he; }).join(separator);
        if (original!==row.spans.map(function (span) { return span.rawText; }).join(separator)) throw Error('Zohar translation source binding changed');
        if (s.units.some(function (u) { return !u.en; })) throw Error('Incomplete Zohar translation');
        html+=s.units.map(window.ChokSources.meaningNotes).join('');
        html+=window.ChokSources.english(s.units.map(function (u) { return u.en; }).join(' '),state.tanachen,'Zohar English translation');
      }
      return html;
    }).catch(function () { return zoharPendingHTML(z, true); });
  }

  function mussarHTML(wk, day) {
    var m = state.mussar && state.mussar.days[wk + '|' + day];
    if (!m) return Promise.resolve('');
    var head = 'מוסר — ' + esc(m.sefer);
    if (m.daf) head += ' דף ' + heNum(m.daf) + (m.amud ? ' ע׳ ' + heNum(m.amud === 2 ? 2 : 1) : '');
    var body = m.text ? '<div class="ck-mussar-text">' + richText(applyMode(m.text)) + '</div>' : '';
    return Promise.resolve('<details class="ck-layer ck-mussar"><summary>' + head + '</summary>' + body + '</details>');
  }

  // Daily spans are selected from owned classical texts, never from the full-amud fallback.
  // This enumerated domain deliberately excludes separately qualified readings.
  var BIRAISHIS_TALMUD_KEYS = new Set(["בראשית|יום רביעי", "בראשית|יום שלישי", "ויגש|יום חמישי", "ויגש|יום ראשון", "ויגש|יום רביעי", "ויגש|יום שישי", "ויגש|יום שלישי", "ויגש|יום שני", "ויחי|יום חמישי", "ויחי|יום ראשון", "ויחי|יום רביעי", "ויחי|יום שישי", "ויחי|יום שלישי", "ויחי|יום שני", "ויצא|יום חמישי", "ויצא|יום רביעי", "וישב|יום חמישי", "וישב|יום ראשון", "וישב|יום רביעי", "וישב|יום שישי", "וישב|יום שלישי", "וישב|יום שני", "וישלח|יום חמישי", "וישלח|יום ראשון", "וישלח|יום רביעי", "וישלח|יום שישי", "וישלח|יום שלישי", "וישלח|יום שני", "מקץ|יום חמישי", "מקץ|יום ראשון", "מקץ|יום רביעי", "מקץ|יום שישי", "מקץ|יום שלישי", "מקץ|יום שני"]);
  var BIRAISHIS_TALMUD_SHA = '2fbbe4fc094eeda8bc0a76661ddc8fbef727281e63b26cb9e06c89b0e83d40af';
  var biraishisTalmudPromise;
  function biraishisTalmudKey(wk, day) {
    var key = wk + '|' + day;
    return BIRAISHIS_TALMUD_KEYS.has(key) ? key : null;
  }
  function biraishisTalmudBank() {
    if (!biraishisTalmudPromise) {
      biraishisTalmudPromise = fetchJSON('/reader/chok/biraishis-talmud-selections.json?v=' + BIRAISHIS_TALMUD_SHA, true).then(function (raw) {
        return onkelosHash(raw).then(function (hash) {
          if (hash !== BIRAISHIS_TALMUD_SHA) throw Error('Daily Talmud bank digest mismatch');
          var bank = JSON.parse(raw);
          if (bank.schema !== 'chok-biraishis-talmud/v1' || !bank.days || Array.isArray(bank.days)) throw Error('Daily Talmud bank shape');
          Object.keys(bank.days).forEach(function (key) {
            var row = bank.days[key];
            if (!BIRAISHIS_TALMUD_KEYS.has(key) || !row || typeof row.reference !== 'string' || !row.reference.trim() ||
                !Array.isArray(row.gemara) || !row.gemara.length || !Array.isArray(row.rashi) || !row.rashi.length ||
                row.gemara.concat(row.rashi).some(function (t) { return typeof t !== 'string' || !t.trim(); })) throw Error('Invalid daily Talmud owner');
          });
          return bank;
        });
      }).catch(function (error) {
        biraishisTalmudPromise = null;
        throw error;
      });
    }
    return biraishisTalmudPromise;
  }
  function biraishisTalmudHTML(key, scheduled) {
    var missing = '<p class="ck-source-unavailable">הקריאה אינה זמינה כעת · This reading is temporarily unavailable.</p>';
    var options = {language:state.language,mode:state.mode,commentary:state.commentary,optionalRashi:state.rashi,transform:applyWednesdayMode};
    return biraishisTalmudBank().then(function (bank) {
      if (key === 'בראשית|יום שלישי' && bank.tuesday) {
        var lib = window.ChokQualifiedDaily;
        lib.bind(document);
        return lib.create([bank.tuesday]).reading('בראשית','יום שלישי','talmud',options,function (url) { return fetchJSON(url,true); },scheduled).then(function (html) { return html || missing; });
      }
      var days = bank.days;
      if (!Object.prototype.hasOwnProperty.call(days, key)) return missing;
      var row = days[key];
      var g = row.gemara.map(function (p) { return '<div class="ck-gemara-line">' + richText(applyMode(p)) + '</div>'; }).join('');
      var r = row.rashi.map(function (p) { return '<div class="ck-comm-body">' + richText(p) + '</div>'; }).join('');
      return '<details class="ck-layer ck-gemara"><summary>' + esc(row.reference) + '</summary>' + g + (r ? commDetails('רש״י על הגמרא', r) : '') + '</details>';
    }).catch(function () { return missing; });
  }

  function isVayetzeiFriday(wk, day) { return wk === 'ויצא' && day === 'יום שישי'; }

  // Exact daily extents, independently witnessed in the historical Vilna folios.
  // Keep the literal inherited schedule pointer separate from the corrected body label.
  var SHIMOS_TALMUD_SELECTIONS = {
    "שמות|יום חמישי": {"scheduled":{"masechet":"זבחים","daf":115,"amud":2},"reference":"גמרא — זבחים דף קי״ח ע״ב","gemara":["כי אתא רב דימי אמר רבי בשלשה מקומות שרתה שכינה על ישראל בשילה ונוב וגבעון ובית עולמים ובכולן לא שרתה אלא בחלק בנימין שנאמר חופף עליו כל היום כל חפיפות לא יהו אלא בחלקו של בנימין","כי אזיל אביי אמרה קמיה דרב יוסף אמר חד ברא הוה ליה לכייליל ולא מיתקן והכתיב ויטש (את) משכן שילה וכתיב וימאס באהל יוסף ובשבט אפרים לא בחר אמר רב אדא מאי קא קשיא ליה דלמא שכינה בחלק בנימין וסנהדרי גדולה בחלק יוסף מדמצינו בבית עולמים דשכינה בחלקו של בנימין וסנהדרין בחלק יהודה אמר ליה הכי השתא התם מיקרבן נחלות גבי הדדי הכא מי מקרבן הכא נמי מקרבן כדאמר רבי חמא בר׳ חנינא רצועה היתה יוצאת מחלקו של יהודה ונכנסת לחלקו של בנימין ובה היה מזבח בנוי והיה בנימין הצדיק מצטער עליה לבלעה ה״נ רצועה היתה יוצאת מחלקו של יוסף לחלקו של בנימין והיינו דכתיב תאנת שילה","כתנאי חופף עליו זה מקדש ראשון כל היום זה מקדש שני ובין כתיפיו שכן אלו ימות המשיח רבי אומר חופף עליו זה העולם הזה כל היום אלו ימות המשיח ובין כתיפיו שכן זה העולם הבא"],"rashi":["חד ברא הוה ליה לכייליל ולא מיתקן — נראה בעיני כי אביו של אביי כייליל שמו","מי מקרבן — שילה וגבול נחלת בנימין","תאנת שילה — על שהיה בנימין מתאונן עליה","העולם הזה — כל מקום ששרתה שכינה ואף שילה ונוב וגבעון"]},
    "יתרו|יום רביעי": {"scheduled":{"masechet":"מציעא","daf":71,"amud":1},"reference":"גמרא — בבא מציעא דף ע״א ע״א–ע״ב","gemara":["תני רב יוסף אם כסף תלוה את עמי את העני עמך עמי ונכרי עמי קודם עני ועשיר עני קודם ענייך ועניי עירך ענייך קודמין עניי עירך ועניי עיר אחרת עניי עירך קודמין אמר מר עמי ונכרי עמי קודם פשיטא אמר רב נחמן אמר לי הונא לא נצרכא דאפילו לנכרי ברבית ולישראל בחנם תניא אמר ר׳ יוסי בא וראה סמיות עיניהם של מלוי ברבית אדם קורא לחבירו רשע יורד עמו לחייו והם מביאין עדים ולבלר וקולמוס ודיו וכותבין וחותמין פלוני זה כפר באלהי ישראל תניא ר׳ שמעון בן אלעזר אומר כל מי שיש לו מעות ומלוה אותם שלא ברבית עליו הכתוב אומר כספו לא נתן בנשך ושוחד על נקי לא לקח עושה אלה לא ימוט לעולם הא למדת שכל המלוה ברבית נכסיו מתמוטטין והא קא חזינן דלא מוזפי ברבית וקא מתמוטטין אמר רבי אלעזר הללו מתמוטטין ועולין והללו מתמוטטין ואינן עולין","תנו רבנן אל תקח מאתו נשך ותרבית אבל אתה נעשה לו ערב","ערב למאן אילימא ערב לישראל והא תנא אלו עוברין בלא תעשה המלוה והלוה הערב והעדים אלא לנכרי וכיון דדיניה דנכרי דאזיל בתר ערבא איהו ניהו דקא שקיל מיניה רביתא אמר רב ששת שקיבל עליו לדון בדיני ישראל אי קיבל עליו לדון בדיני ישראל רבית נמי לא לשקול אמר רב ששת שקיבל עליו לזו ולא קיבל עליו לזו:"],"rashi":["אם כסף תלוה את עמי. עמי ונכרי באין ללות עמי קודם:","ענייך ועניי עירך. עניים שהם קרובין וממשפחתך:","ענייך קודמין. דכתיב עמך הקרובין לך:","עניי עירך קודמין לעניי עיר אחרת. דהנך הוו עמך טפי:","יורד עמו לחייו. רגיל להתקוטט עמו כאילו הכהו וכאילו בא להורגו ואני שמעתי רשאי לירד לתוך אומנותו של חבירו ולמעט מזונותיו של חבירו וקשה בעיני שיתירו חכמים לישראל להנקם ולגמול רעה ועוד דאמרי׳ בכתובות (דף נ.) עד שתים עשרה שנה מתגלגל אדם עם בנו מכאן ואילך יורד עמו לחייו ומאי יורד לתוך אומנותו איכא הא לייסרו ולכופו לתורה קאמר:","פלוני כפר. שהלוה ישראל ברבית:","מתמוטטין. דוק הכי עושה אלה לא ימוט הא אם נתן בנשך ימוט:","הללו מתמוטטין ועולין והללו כו׳. והכי משמע קרא כל עושה אלה לא ימוט לעולם כלומר ואם ימוט אין מוטתו מוטת עולם אבל הנותן בנשך ימוט לעולם:","אבל אתה נעשה לו ערב. ערבו של לוה כנגד המלוה:","ערב למאן. מי הוא המלוה שאני מותר לעשות לו ערב:","אלו עוברין. משום לא תשימון (שמות כב):","והא כיון דנכרי בתר ערבא אזיל. אינו תובע אלא את הערב:","הוא ניהו דשקיל רבית. ערב זה הלוה מן הנכרי וחזר והלוה לישראל:","לדון בדיני ישראל. יתבע מן הלוה תחלה וכשלא ימצא אצלו יגבה מן הערב והשתא אין הערב לוה מתחילה הלכך כי פרע לנכרי ההיא שעתא הוא דאוזפיה לחבריה ומאי דמוזיף ליה שקיל מיניה:"]},
    "כי תשא|יום שישי": {"scheduled":{"masechet":"נדה","daf":89,"amud":1},"reference":"גמרא — נדה דף י״ט ע״ב","gemara":["איזהו אדום כדם המכה: מאי כדם המכה אמר רב יהודה אמר שמואל כדם שור שחוט ולימא כדם שחיטה אי אמר כדם שחיטה הוה אמינא ככולה שחיטה קמ״ל כדם המכה כתחילת הכאה של סכין עולא אמר כדם צפור חיה איבעיא להו חיה לאפוקי שחוט או דלמא לאפוקי כחוש תיקו"],"rashi":["שור. דמו אדום כדאמר בסדר יומא (דף נו:) האי חיור והאי סומק:","דם שחיטה. משתנה והולך:","צפור חיה. דם היוצא מצפור חי ע״י מכה:","או דלמא לאפוקי כחוש. והאי חיה לשון בריאה הוא:"]},
    "פקודי|יום שישי": {"scheduled":{"masechet":"נדה","daf":119,"amud":2},"reference":"גמרא — נדה דף י״ט ע״ב–כ׳ ע״א","gemara":["ר״נ אמר כדם הקזה מיתיבי מעשה ותלה ר״מ","בקילור ורבי תלה בשרף שקמה מאי לאו אאדום לא אשאר דמים אמימר ומר זוטרא ורב אשי הוו יתבי קמיה אומנא שקלי ליה קרנא קמייתא לאמימר חזייה אמר להו אדום דתנן כי האי שקלי ליה אחריתי אמר להו אשתני אמר רב אשי כגון אנא דלא ידענא בין האי להאי לא מבעי לי למחזי דמא:"],"rashi":["רב נחמן. אמתני׳ קאי:","ותלה רבי מאיר. כתם:","בקילור. אנפלשט״ר ואדום הוא ונתעסקה בו אלמא קילור דומה לדם נדות ואע״ג דלא הוי סומק כולי האי וקשיא לכולהו דדייקי בין דם בחור לדם נשוי משום דסומק טפי ובין דם מאכולת של ראש לשאר דם מאכולת:","אומנא. מקיז דם בקרן:","בין האי להאי. בין קמא לבתרא:"]}
  };
  function shimosTalmudSelection(wk, day) {
    var key = wk + '|' + day;
    return Object.prototype.hasOwnProperty.call(SHIMOS_TALMUD_SELECTIONS, key) ? SHIMOS_TALMUD_SELECTIONS[key] : null;
  }
  function gemaraHTML(g, vayetzeiFriday, shimosTalmud) {
    if (shimosTalmud) {
      var scheduled = shimosTalmud.scheduled;
      if (!g || g.masechet !== scheduled.masechet || g.daf !== scheduled.daf || g.amud !== scheduled.amud) {
        return Promise.resolve('<p class="ck-source-unavailable">הקריאה אינה זמינה כעת · This reading is temporarily unavailable.</p>');
      }
      var gemara = shimosTalmud.gemara.map(function (p) { return '<div class="ck-gemara-line">' + richText(applyMode(p)) + '</div>'; }).join('');
      var rashi = shimosTalmud.rashi.map(function (p) { return '<div class="ck-comm-body">' + richText(p) + '</div>'; }).join('');
      return Promise.resolve('<details class="ck-layer ck-gemara"><summary>' + esc(shimosTalmud.reference) + '</summary>' + gemara + commDetails('רש״י על הגמרא', rashi) + '</details>');
    }
    var lbl = normGem(g.masechet);
    var sl = GEMARA_SLUG[lbl];
    var missing = vayetzeiFriday ? '<p class="ck-source-unavailable">הקריאה אינה זמינה כעת · This reading is temporarily unavailable.</p>' : null;
    if (!sl || !g.daf || (vayetzeiFriday && (sl !== 'niddah' || g.daf !== 13 || g.amud !== 2))) return Promise.resolve(missing);
    var letter = g.amud === 2 ? 'b' : 'a';
    return fetchJSON('/reader/gemara/gemara-' + sl + '.json').then(function (md) {
      var lines = ((md.ch || {})[String(g.daf)] || {})[letter];
      if (!lines || !lines.length) return missing;
      if (vayetzeiFriday) {
        // Niddah 13b:13–14 in the Reader's existing folio. Both paragraphs are complete.
        var lead = "<strong><big>גְּמָ'</big></strong> ";
        if (!lines[12] || !lines[12].startsWith(lead + 'חֵרֶשֶׁת') ||
            !lines[13] || !lines[13].endsWith('וְאֵינוֹ מְדַבֵּר.')) return missing;
        lines = [lines[12].slice(lead.length), lines[13]];
      }
      var body = lines.map(function (ln) {
        return '<div class="ck-gemara-line">' + richText(applyMode(ln)) + '</div>';
      }).join('');
      return comm('gemara-rashi', 'gemara-' + sl).then(function (rd) {
        var rashiSegs = rd && (rd.ch || {})[String(g.daf)] && rd.ch[String(g.daf)][letter];
        if (vayetzeiFriday) {
          // The three daily glosses, in order, independent of Gemara array indices.
          if (!rashiSegs || !rashiSegs[11] || !rashiSegs[11].startsWith("גמ' ומראות לה - ") ||
              !rashiSegs[12] || !rashiSegs[12].startsWith('מדברת ואינה שומעת - ') ||
              !rashiSegs[12].endsWith('בכל מקום - להוציא מכלל בן דעת:')) return missing;
          rashiSegs = [rashiSegs[11].slice(4), rashiSegs[12]];
        }
        var rashiBody = '';
        if (rashiSegs && rashiSegs.length) {
          rashiBody = rashiSegs.map(function (x) {
            return x ? '<div class="ck-comm-body">' + richText(x) + '</div>' : '';
          }).join('');
        }
        var extra = rashiBody ? commDetails('רש״י על הגמרא', rashiBody) : '';
        return '<details class="ck-layer ck-gemara"><summary>גמרא — ' + esc(lbl) +
          ' דף ' + heNum(g.daf) + ' ע׳ ' + heNum(letter === 'a' ? 1 : 2) + '</summary>' + body + extra + '</details>';
      });
    }).catch(function () { return missing; });
  }

  function bonusHTML(item) {
    return fetchJSON('/reader/mishna/' + item.slug + '.json').then(function (md) {
      var mishnayos = (md.ch || {})[String(item.perek)];
      if (!mishnayos || !mishnayos.length) return null;
      var body = mishnayos.map(function (m, i) {
        return '<div class="ck-mishna"><b class="ck-mnum">' + heNum(i + 1) + '</b> ' +
          esc(applyMode(m)) + '</div>';
      }).join('');
      return '<details class="ck-layer ck-mishna ck-bonus" data-bonus-kind="' + (item.review === true ? 'review' : 'completion') + '"><summary>' +
        (item.review === true ? 'משנה נוספת לחזרה · Extra Mishna — review: ' : 'משנה נוספת לסיום כל המשנה · To finish the entire Mishna — ') +
        esc(item.he) + ' פרק ' + heNum(item.perek) + '</summary>' + body + '</details>';
    }).catch(function () { return null; });
  }

  function renderDay() {
    var box = $('ck-content');
    var revision = state.renderRevision = (state.renderRevision || 0) + 1;
    var day = state.day;
    var noachEnglishEnabled = state.tanachen;
    var weeks = state.weeks || [];
    if (!weeks.length) { box.innerHTML = '<p class="ck-error">No week selected.</p>'; return; }
    var jobs = weeks.map(function (wk, weekIndex) {
      var w = state.sched.weeks[wk];
      if (!w) return Promise.resolve('<p class="ck-error">No schedule for ' + esc(wk) + '</p>');
      if ((qualifiedDailyHasDay(wk,day) || isLechTuesday(wk, day) || isLechWednesday(wk,day) || isLechThursday(wk,day)) && !w.days[day]) return Promise.resolve('<p class="ck-source-unavailable">This reading is temporarily unavailable.</p>');
      var dayE = availDay(w, day);
      var d = w.days[dayE] || {};
      var qualifiedDay = window.ChokSources.isTuesday(wk, dayE);
      function dayKavana(key, sectionDay) {
        var field = key === 'talmud' ? 'gemara' : key === 'kabbala' ? 'zohar' : key;
        // Display ownership follows week order, never asynchronous fetch timing.
        var repeated = weeks.slice(0, weekIndex).some(function (prior) {
          var previous = state.sched.weeks[prior];
          return previous && (previous.days[availDay(previous, day)] || {})[field];
        });
        return qualifiedDay ? (state.focus?window.ChokSources.globalQualification():'')+window.ChokSources.native('section', key === 'kabbala' ? 'zohar' : key, state.kavanaMode === 'always') : kavanaHTML(key, sectionDay, repeated);
      }
      var dc = dcommFor(wk, dayE);
      var out = [];
      if (state.focus) out.push(focusBar());
      else {
        if (dayE !== day) out.push('<p class="ck-fb-note">אין סדר ל' + esc(day) + ' בשבוע זה — מוצג: ' + esc(dayE) + ' (סוף המחזור)</p>');
        out.push(voiceTop(dc));
      }
      var p = Promise.resolve();
      if (d.torah && d.torah.from && want('torah')) {
        p = p.then(function () {
          return versesHTML(w.slug, d.torah.from, d.torah.to, 'torah', dc, wk, dayE).then(function (vh) {
            out.push('<section class="ck-section" data-sec="torah">' +
              secHead('תורה — ' + wk, refStr(d.torah), 'he') + popBtn() + dayKavana('torah', d) + (vh || '') + '</section>');
          });
        });
      }
      [['navi','נביא'],['kesuvim','כתובים']].forEach(function (pair) {
        p = p.then(function () {
          var fridayPlans = fridayNachPlans(wk, dayE, pair[0]);
          if (fridayPlans) {
            if (!want(pair[0])) return;
            return Promise.all(fridayPlans.map(function (plan) {
              return versesHTML(plan.slug, plan.from, plan.to, pair[0], null, wk, dayE);
            })).then(function (bodies) {
              var title = pair[0] === 'navi' ? 'הפטרה — ' + wk : 'כתובים — תהלים צ״ג (רשות)';
              var body = bodies.join('');
              if (pair[0] === 'kesuvim') body = '<details class="ck-friday-psalm"><summary>' + title + '</summary>' + body + '</details>';
              out.push('<section class="ck-section" data-sec="' + pair[0] + '">' + (pair[0] === 'navi' ? secHead(title, fridayPlans.map(refStr).join('; '), 'he') : '') + popBtn() + body + '</section>');
            });
          }
          var sec = d[pair[0]];
          if (!sec || !sec.book) {
            if (want(pair[0]) && DAYS.indexOf(dayE) >= 0 && DAYS.indexOf(dayE) < 5) {
              out.push(nachDataError(pair[1], '', Error('Nach facts: missing original schedule qualifier')));
              return;
            }
            if (want(pair[0]) && dayE !== 'ליל שישי') out.push('<p class="ck-nach-boundary" data-nach-unavailable="' + pair[0] + '" role="status">' +
              pair[1] + ': לא נקבע פרק בסדר המקור ליום זה; אין טווח יומי להצגה. ' +
              '<span dir="ltr">No chapter scheduled for this section today; the daily study window is unavailable. No other chapter is introduced.</span></p>');
            return;
          }
          var vkey = pair[1] === 'כתובים' ? 'kesuvim' : 'navi';
          if (!want(vkey)) return;
          return nachRange(wk, dayE, vkey).then(function (plan) {
            if (!plan) return;
            var requestedCount = plan.count;
            var policyTag = '<div class="ck-nach-policy">סדר הלימוד היומי: ' + heNum(requestedCount) + ' פסוקים לפי מניין המילוי. ' +
              '<span dir="ltr">Weekday miluy counts: 6 / 4 / 5 / 6 / 5.</span></div>';
            return book(plan.slug).then(function (bd) {
              validateNachSpan(bd, plan);
              return versesHTML(plan.slug, plan.from, plan.to, vkey, null, wk, dayE).then(function (vh) {
                out.push('<section class="ck-section" data-sec="' + vkey + '">' +
                  secHead(pair[1] + ' — ' + sec.book, refStr(plan), 'he') + popBtn() + policyTag + dayKavana(vkey, d) + voiceBox(dc && dc[vkey], pair[1]) + vh + '</section>');
              });
            });
          }).catch(function (error) { out.push(nachDataError(pair[1], sec.book, error)); });
        });
      });
      if ((qualifiedDailyHas(wk,dayE,'mishna') || isLechThursday(wk,dayE) || d.mishna && d.mishna.masechet) && want('mishna')) {
        p = p.then(function () {
          var supplementalMishna=selectedTwoWeekMishnaKeys.has(wk+'|'+dayE) && !qualifiedDailyHas(wk,dayE,'mishna');
          var actual=supplementalMishna || qualifiedDailyHas(wk,dayE,'mishna') || isLechThursday(wk,dayE) ? null : qualifiedDay ? window.ChokSources.reading('mishna',state.tanachen) : window.ChokSources.weekReading(wk,dayE,'mishna',state.tanachen);
          return qualifiedDailyOr(wk,dayE,'mishna',d,function(){
            if(supplementalMishna) return selectedTwoWeekMishnaReading(wk,dayE,d);
            return (isLechThursday(wk,dayE) ? lechThursdayReading(wk,dayE,'mishna') : isBiraishisSundayMishna(wk,dayE) ? biraishisSundayMishnaReading(wk,dayE) : isLechWednesday(wk,dayE) ? lechWednesdayReading(wk,dayE,'mishna') : actual ? bartenuraHTML(d.mishna.masechet,d.mishna.perek,wk,dayE,noachEnglishEnabled).then(function (bar) { return actual+bar; }) : mishnaHTML(d.mishna.masechet, d.mishna.perek,wk,dayE,noachEnglishEnabled));}).then(function (html) { if (qualifiedDailyHas(wk,dayE,'mishna') && html==='') return; html = html || ''; html = dayKavana('mishna', d) + html; html = voiceBox(!supplementalMishna && !qualifiedDailyHas(wk,dayE,'mishna') && !isBiraishisSundayMishna(wk,dayE) && !isLechWednesday(wk,dayE) && !isLechThursday(wk,dayE) && dc && dc.mishna, 'משנה') + html;
            if (html) out.push('<section class="ck-section" data-sec="mishna">' + secHead('משנה וברטנורא · Mishna and Bartenura') + (supplementalMishna||qualifiedDailyHas(wk,dayE,'mishna')||isBiraishisSundayMishna(wk,dayE)||isLechWednesday(wk,dayE)||isLechThursday(wk,dayE)?popBtn():'') + html + '</section>');
          });
        });
      }
      var bonusItems = (state.bonus && state.bonus.weeks[wk] && state.bonus.weeks[wk][dayE]) || null;
      if (bonusItems && want('bonus')) {
        p = p.then(function () {
          var actual=bonusItems.some(function (item) { return item.review === true; }) ? null :
            window.ChokSources.weekReading(wk,dayE,'bonus',state.tanachen);
          return (actual ? Promise.resolve([actual]) : Promise.all(bonusItems.map(bonusHTML))).then(function (parts) {
            var h = parts.filter(Boolean).join('');
            if (h) out.push('<section class="ck-section" data-sec="bonus">' + h + '</section>');
          });
        });
      }
      if ((qualifiedDailyHas(wk,dayE,'talmud') || isLechThursday(wk,dayE) || d.gemara && d.gemara.masechet) && want('talmud')) {
        p = p.then(function () {
          var vayetzeiFriday = isVayetzeiFriday(wk, dayE);
          var biraishisTalmud = biraishisTalmudKey(wk, dayE);
          var shimosTalmud = shimosTalmudSelection(wk, dayE);
          return qualifiedDailyOr(wk,dayE,'talmud',d,function(){return (isLechThursday(wk,dayE) ? lechThursdayReading(wk,dayE,'talmud') : isBiraishisSundayGemara(wk,dayE) ? biraishisSundayGemaraReading(wk,dayE) : isLechWednesday(wk,dayE) ? lechWednesdayReading(wk,dayE,'talmud') : isLechTuesday(wk,dayE) ? lechTuesdayReading(wk,dayE,'talmud') : isLechMonday(wk,dayE) ? lechMondayReading(wk,dayE) : isLechSunday(wk,dayE) ? lechSundayReading(wk,dayE,'talmud') : qualifiedDay ? Promise.resolve(window.ChokSources.reading('talmud', state.tanachen)) : wk==='נח' ? Promise.resolve(window.ChokSources.weekReading(wk,dayE,'talmud',state.tanachen)||window.ChokSources.unavailable('talmud')) : biraishisTalmud ? biraishisTalmudHTML(biraishisTalmud, d) : gemaraHTML(d.gemara, vayetzeiFriday, shimosTalmud));}).then(function (html) { if (qualifiedDailyHas(wk,dayE,'talmud') && html==='') return; html = html || ''; html = dayKavana('talmud', d) + html; html = voiceBox(!shimosTalmud && !biraishisTalmud && !vayetzeiFriday && !qualifiedDailyHas(wk,dayE,'talmud') && !isBiraishisSundayGemara(wk,dayE) && wk!=='נח' && !isLechMonday(wk,dayE) && !isLechTuesday(wk,dayE) && !isLechWednesday(wk,dayE) && !isLechThursday(wk,dayE) && dc && dc.talmud, 'גמרא') + html;
            if (html) out.push('<section class="ck-section" data-sec="talmud">' + secHead('תלמוד — גמרא ורש״י · Talmud — Gemara and Rashi') + (qualifiedDailyHas(wk,dayE,'talmud') || isBiraishisSundayGemara(wk,dayE) || isLechMonday(wk,dayE) || isLechTuesday(wk,dayE) || isLechWednesday(wk,dayE) || isLechThursday(wk,dayE) ? popBtn() : '') + html + '</section>');
          });
        });
      }
      if (want('kabbala')) {
        p = p.then(function () {
          return zoharHTML(d.zohar, wk, dayE).then(function (html) { html = (html || '') + linkedZoharEditions(wk,dayE); if (!html) return; html = dayKavana('kabbala', d) + html + voiceBox(!qualifiedDailyHas(wk,dayE,'zohar') && !exactQualifiedZohar(wk,dayE) && !isLechTuesday(wk,dayE) && !isLechWednesday(wk,dayE) && !isLechThursday(wk,dayE) && dc && dc.kabbala, 'זוהר');
            if (html) out.push('<section class="ck-section" data-sec="kabbala">' + secHead('זוהר · Zohar') + (qualifiedDailyHas(wk,dayE,'zohar') || exactQualifiedZohar(wk,dayE) || isLechTuesday(wk,dayE) || isLechWednesday(wk,dayE) || isLechThursday(wk,dayE) ? popBtn() : '') + html + '</section>');
          });
        });
      }
      if ((qualifiedDailyHas(wk,dayE,'halacha') || d.halacha && d.halacha.work) && want('halacha')) {
        p = p.then(function () {
          return qualifiedDailyOr(wk,dayE,'halacha',d,function(){return (qualifiedDay ? Promise.resolve(window.ChokSources.reading('halacha', state.tanachen)) : wk==='נח' ? Promise.resolve(window.ChokSources.weekReading(wk,dayE,'halacha',state.tanachen)||window.ChokSources.unavailable('halacha')) : halachaHTML(d));}).then(function (html) { return firstweekZHMHalachaSupplementHTML(wk,dayE,d).then(function (extra) { return (html || '') + extra; }); }).then(function (html) { html = html || ''; html = dayKavana('halacha', d) + html; html = voiceBox(!qualifiedDailyHas(wk,dayE,'halacha') && wk!=='נח' && dc && dc.halacha, 'הלכה') + html;
            if (html) out.push('<section class="ck-section" data-sec="halacha">' + html + '</section>');
          });
        });
      }
      p = p.then(function () {
        if (!want('mussar')) return;
        return qualifiedDailyOr(wk,dayE,'mussar',d,function(){return (qualifiedDay ? Promise.resolve(window.ChokSources.reading('mussar', state.tanachen)) : wk==='נח' ? Promise.resolve(dayE==='ליל שישי'?'':window.ChokSources.weekReading(wk,dayE,'mussar',state.tanachen)||window.ChokSources.unavailable('mussar')) : mussarHTML(wk, dayE));}).then(function (html) { html = html || ''; html = voiceBox(!qualifiedDailyHas(wk,dayE,'mussar') && wk!=='נח' && dc && dc.mussar, 'מוסר') + html;
          if (html) out.push('<section class="ck-section" data-sec="mussar">' + html + '</section>');
        });
      });
      /* Keep the separate haftara reference without a redundant preview of
         sections that are presented in full above. */
      p = p.then(function () {
        if (d.haftara && want('extras')) out.push('<section class="ck-section" data-sec="haftara">' + card('הפטרה', (d.haftara.label || '').replace(/B/g,' ')) + '</section>');
      });
      p = p.then(function () {
        if (!want('kavanos')) return;
        return kavanosHTML().then(function (html) {
          if (html) out.push(html);
        });
      });
      return p.then(function () { return out.join(''); });
    });
    box.innerHTML = '<p class="ck-loading">Loading…</p>';
    var comm = state.commentary ? Promise.all(weeks.map(function (wk) {
      return fetchCommentary(wk, availDay(state.sched && state.sched.weeks[wk], day));
    })) : Promise.resolve([]);
    Promise.all(jobs).then(function (weekParts) {
      return comm.then(function (cs) {
        var carryHTML = '', commentHTML = '';
        cs.forEach(function (c, i) {
          if (!c) return;
          if (window.ChokVerseBreslov.has(weeks[i])) c = Object.assign({}, c, { breslov: [], breslovApparatus: [], breslovContext: [], breslovWeeklySources: null, breslovGlobalQualifications: [], breslovScopeNotice: null });
          var h = commentaryHTML(c);
          if (!h) return;
          if (h.carry) carryHTML += h.carry;
          if (h.layers) commentHTML += '<section class="ck-section" dir="rtl">' +
            secHead('ביאור — ' + weeks[i]) + h.layers + '</section>';
        });
        var parts = [];
        if (carryHTML) parts.push(carryHTML);
        parts.push(weekParts.join(''));
        if (commentHTML) parts.push(commentHTML);
        if (revision !== state.renderRevision) return;
        box.innerHTML = parts.join('') || '<p class="ck-error">Nothing to show.</p>';
        window.ChokDisplay.apply(box, state.language);
        presentPrimaryStudy(box);
        suppressSourceCredits(box);
        box.setAttribute('data-language', state.language);
        var root=box.closest('.ck-wrap');root.setAttribute('data-language',state.language);
        $('ck-study-overview-body').innerHTML=state.focus?'':window.ChokSources.isTuesday(weeks[0],availDay(state.sched.weeks[weeks[0]],day))?window.ChokSources.overview(state.kavanaMode==='always'):studyOverviewHTML();
        $('ck-breslov-offering-body').innerHTML=state.focus?'':weeks.some(function(w){return window.ChokVerseBreslov.has(w);})?weeks.map(function(w){return window.ChokSources.weekly(w);}).join(''):'<p><a href="/daily-study">חק ברסלב · Daily Breslov study</a></p>';
        $('ck-breslov-availability').innerHTML=state.focus?'':weeks.map(function(w){return window.ChokVerseBreslov.availability(w);}).join('');
        $('ck-full-parsha').href=window.ChokVerseBreslov.parsha(weeks[0])?'/parsha/'+window.ChokVerseBreslov.parsha(weeks[0])+'/':'/parsha/';
        if (!state.focus && state.kavanaMode==='always') $('ck-study-overview').open=true;
        window.ChokSources.applyLanguages(root);
        if (window.ChokNoachEnglish) window.ChokNoachEnglish.bind(root);
        buildSectionJumps(root);
        wireKavanos(root);
        if (state.focus) {
          Array.prototype.forEach.call(box.querySelectorAll('.ck-section[data-sec] details:not(.ck-kavana)'), function (dtl) { if (!dtl.closest('.ck-qualified-daily') && !dtl.closest('.ck-verse-breslov') && !dtl.classList.contains('ck-onkelos-translation')) dtl.open = true; });
          var el = box.querySelector('.ck-section[data-sec="' + state.focus + '"]');
          if (el && el.scrollIntoView) el.scrollIntoView(); else { box.scrollTop = 0; window.scrollTo(0, 0); }
        } else {
          box.scrollTop = 0; window.scrollTo(0, 0);
        }
      });
    }).catch(function (e) {
      if (revision !== state.renderRevision) return;
      box.innerHTML = '<p class="ck-error">Could not load: ' + esc('' + e) + '</p>';
    });
  }

  function buildSectionJumps(box) {
    var nav = $('ck-jumps');
    if (!nav) return;
    var labels = {torah:'תורה · Torah', navi:'נביא · Prophets', kesuvim:'כתובים · Writings', mishna:'משנה · Mishna', bonus:'משנה נוספת', talmud:'גמרא · Gemara', kabbala:'זוהר · Zohar', halacha:'הלכה · Halacha', mussar:'מוסר · Mussar', breslov:'ברסלב · Breslov', learning:'תפלות וכוונות', kavanos:'ספריית הכוונות', haftara:'הפטרה'};
    nav.innerHTML = '';
    box.querySelectorAll('.ck-section[data-sec]').forEach(function (section, i) {
      var key = section.getAttribute('data-sec');
      section.id = section.id || 'ck-section-' + key + '-' + i;
      var a = document.createElement('a');
      a.href = '#' + section.id; a.textContent = labels[key] || key;
      a.setAttribute('data-ck-open-source',section.id);
      nav.appendChild(a);
    });
  }

  function buildDayTabs() {
    var wrap = $('ck-days');
    wrap.innerHTML = '';
    var select = $('ck-day');
    select.innerHTML = '';
    DAYS.forEach(function (d) {
      var option = document.createElement('option'); option.value = d; option.textContent = d; select.appendChild(option);
      var b = document.createElement('button');
      b.className = 'ck-btn' + (d === state.day ? ' ck-day-on' : '');
      b.textContent = d;
      b.addEventListener('click', function () {
        state.day = d; buildDayTabs(); save(); renderDay();
      });
      wrap.appendChild(b);
    });
    select.value = state.day;
  }
  function buildWeekSelect() {
    var sel = $('ck-parsha');
    sel.innerHTML = '';
    Object.keys(state.sched.weeks).forEach(function (k) {
      var o = document.createElement('option');
      o.value = k; o.textContent = k;
      sel.appendChild(o);
    });
    sel.value = state.weeks[0];
  }

  function setTheme(t) { state.theme = t; document.documentElement.setAttribute('data-theme', t); }

  function init() {
    var st = load();
    ['mode','medooyuk','targum','commentary','rashi','tanachen','size','theme','carryMode','kavanaMode','language'].forEach(function (k) {
      if (st[k] !== undefined) state[k] = st[k];
    });
    if (!st.language && st.tanachen === false) state.language = 'he';
    if (['he','en','both','original'].indexOf(state.language) < 0) state.language = 'both';
    state.tanachen = state.language === 'both' || state.language === 'en';
    if (state.kavanaMode !== 'always') state.kavanaMode = 'closed';
    state.day = DAYS[DAY_DEFAULT[new Date().getDay()]] || DAYS[0];
    if (location.search) {
      try {
        var qp = new URLSearchParams(location.search);
        if (qp.get('sec')) state.focus = qp.get('sec');
        if (qp.get('day')) state.day = qp.get('day');
        if (qp.get('week')) state.focusWeek = qp.get('week');
        if (qp.get('day') || qp.get('sec')) state.dayFromUrl = true;
      } catch (e) {}
    }
    Promise.all([
      fetchJSON('/reader/chok/schedule.json?v=1849b9a7f4df8528f4571905d7be97b343e61fff1fe937932833324783e19b3c'),
      fetchJSON('/reader/chok/shabbos-map.json'),
      fetchJSON('/reader/chok/mishna-bonus-shimos-v1.json?v=70af6920b671106f9a4024d5325612eb18a488ef031e325592bae07cb976b3b8').catch(function () { return null; }),
      fetchJSON('/reader/chok/mussar.json').catch(function(){return null;}),
      fetchJSON('/reader/chok/day-comm.json').catch(function () { return null; }),
      fetchJSON('/reader/chok/kavanos-chok.json').catch(function () { return null; }),
      fetchJSON('/reader/chok/kavanos-actual.json').catch(function () { return null; }),
      fetchJSON('/reader/chok/miluy-kavana.json').catch(function () { return null; }),
      fetchJSON('/reader/chok/hk-verses.json?v=2').catch(function () { return null; }),
      fetchJSON('/reader/chok/kavanos-torah.json').catch(function () { return null; }),
      window.ChokSources.load(function (url) { return fetchJSON(url, true); })
    ]).then(function (res) {
      state.sched = res[0];
      state.map = res[1];
      state.bonus = res[2] || null;
      state.mussar = res[3] || null;
      state.dcomm = res[4] || {};
      state.kav = res[5] || null;
      state.kavA = res[6] || null;
      state.miluy = res[7] || null;
      state.hk = res[8] || null;
      state.kavGeneral = res[9] || null;
      var rr = resolveWeek();
      state.weeks = rr.weeks || ['בראשית'];
      if (state.focusWeek) {
        var fw = state.focusWeek.split(',');
        state.weeks = fw.filter(function (x) { return state.sched.weeks[x]; });
      }
      if (!state.dayFromUrl) state.day = rr.day;
      var heb = (state.map.filter(function (e) { return e.date === rr.sat; })[0] || {}).heb;
      $('ck-date').textContent = rr.today.toDateString() + (heb ? ' · Shabbos: ' + heb.replace(/-/g,' / ') : '');
      $('ck-week').textContent = 'פרשת ' + state.weeks.join(' · ');
      buildWeekSelect();
      buildDayTabs();
      $('ck-mode').value = state.mode;
      $('ck-medooyuk').checked = state.medooyuk;
      $('ck-targum').checked = state.targum;
      $('ck-rashi').checked = state.rashi;
      $('ck-commentary').checked = state.commentary;
      $('ck-tanachen').checked = state.tanachen;
      $('ck-language').value = state.language;
      $('ck-language').addEventListener('change', function () {
        state.language = this.value; state.tanachen = this.value === 'both' || this.value === 'en';
        $('ck-tanachen').checked = state.tanachen; save(); renderDay();
      });
      $('ck-size').value = state.size;
      document.documentElement.style.setProperty('--ck-size', state.size + 'px');
      setTheme(state.theme);
      $('ck-theme').value = state.theme;
      $('ck-theme').addEventListener('change', function () { setTheme(this.value); save(); });
      $('ck-day').addEventListener('change', function () { state.day = this.value; buildDayTabs(); save(); renderDay(); });
      $('ck-legend').hidden = !state.medooyuk;

      $('ck-parsha').addEventListener('change', function () {
        state.weeks = [this.value]; $('ck-week').textContent = 'פרשת ' + state.weeks.join(' · '); renderDay();
      });
      $('ck-mode').addEventListener('change', function () { state.mode = this.value; save(); renderDay(); });
      $('ck-medooyuk').addEventListener('change', function () {
        state.medooyuk = this.checked; $('ck-legend').hidden = !state.medooyuk; save(); renderDay(); });
      $('ck-targum').addEventListener('change', function () { state.targum = this.checked; save(); renderDay(); });
      $('ck-rashi').addEventListener('change', function () { state.rashi = this.checked; save(); renderDay(); });
      $('ck-commentary').addEventListener('change', function () { state.commentary = this.checked; save(); renderDay(); });
      $('ck-tanachen').addEventListener('change', function () { state.tanachen = this.checked; state.language = this.checked ? 'both' : 'he'; $('ck-language').value = state.language; save(); renderDay(); });
      $('ck-carrymode').value = state.carryMode;
      $('ck-carrymode').addEventListener('change', function () {
        state.carryMode = this.value; save(); renderDay(); });
      $('ck-kavanamode').value = state.kavanaMode;
      $('ck-kavanamode').addEventListener('change', function () {
        state.kavanaMode = this.value === 'always' ? 'always' : 'closed'; save(); renderDay(); });
      $('ck-content').addEventListener('click', function (ev) {
        var t = ev.target;
        if (!t || !t.classList || !t.classList.contains('ck-popout')) return;
        var sec = t.closest('.ck-section');
        var key = sec ? (sec.getAttribute('data-sec') || '') : '';
        if (!key) return;
        window.open(location.pathname + '?sec=' + encodeURIComponent(key) +
          '&week=' + encodeURIComponent(state.weeks.join(',')) +
          '&day=' + encodeURIComponent(state.day), '_blank');
      });
      $('ck-size').addEventListener('input', function () {
        state.size = parseInt(this.value, 10);
        document.documentElement.style.setProperty('--ck-size', state.size + 'px'); save();
      });
      Array.prototype.forEach.call(document.querySelectorAll('.ck-theme'), function (b) {
        b.addEventListener('click', function () { setTheme(this.getAttribute('data-t')); save(); });
      });
      renderDay();
    }).catch(function (e) {
      $('ck-content').innerHTML = '<p class="ck-error">Could not load schedule: ' + esc('' + e) + '</p>';
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
