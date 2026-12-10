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
  // A separate authored study layer. The original and classical HTML stay with their owners.
  var CHOK_AUTHORED_PILOT = Object.freeze({"שמות|יום חמישי":{"mishna":["mishna-zevachim",13,"95076c5c082bb97b15d2f6fc9c26c88e2f6ef5b391ab54c9dc3d2cc797f34183",[["שני מעשים בחוץ","Two acts outside",["הפרק פותח בהבחנה בין שני מעשים: שחיטת קרבן מחוץ למקום הראוי והעלאתו בחוץ. לדעה הראשונה, גם אדם אחד שעשה את שניהם בהעלם אחד מתחייב על כל מעשה בנפרד. רבי יוסי הגלילי שואל אם הייתה לקרבן שעת הכושר: אם נשחט כדין בפנים, הייתה לו; אם נשחט בחוץ, לא הייתה לו, ולכן במקרה זה הוא פוטר רק על ההעלאה. החכמים משיבים שגם הקרבן שנשחט בפנים נפסל ביציאתו. החכמים טוענים שמכיוון שבכל זאת חייבים על העלאתו בחוץ, כך הדין גם כשנשחט בחוץ."],["The chapter opens by separating two acts: slaughtering a consecrated animal outside the permitted precinct and offering it up outside. The first opinion counts them separately even when one person does both in a single lapse of awareness. Rabbi Yosi HaGelili asks whether the offering was ever fit: if it was slaughtered properly inside, it once was; if slaughtered outside, it never was, so he exempts only the second act in that case. The Sages reply that even the first offering becomes unfit when taken outside. The Sages argue that since offering it outside still incurs liability, the same should hold when it was slaughtered outside."]],["מה נטמא תחילה?","Which became impure first?",["כאן יש להבחין בין מצבו של האוכל למצב הבשר. לחכמים, אדם טמא מתחייב בחיוב הנידון כאן בין שאכל בשר קודש טהור ובין שאכל בשר טמא. רבי יוסי הגלילי מחלק ביניהם. ברטנורא מצמצם את המחלוקת למקרה שהבשר נטמא תחילה: לחכמים, מתוך שאיסור טומאת הגוף אוסר על האוכל גם בשר טהור שהיה מותר לו, הוא חל אף על הבשר הטמא; רבי יוסי חולק. החכמים מצביעים על כך שאדם טמא מטמא בנגיעתו גם בשר טהור. אם הגוף נטמא לפני הבשר, הכול מודים בחיוב. לעומת זאת, טהור שאכל בשר טמא פטור מכרת משום כך, אבל אין האכילה מותרת."],["Now separate the status of the eater from the status of the meat. The Sages hold that an impure person incurs the liability discussed here whether the consecrated meat is pure or impure. Rabbi Yosi HaGelili distinguishes them. Bartenura narrows the dispute to meat that became impure first: the Sages say that by forbidding the eater to eat previously permitted pure meat, the new prohibition also extends to impure meat; Rabbi Yosi disagrees. The Sages point out that an impure eater makes even pure meat impure by touching it. If the eater became impure before the meat did, all agree there is liability. Conversely, a pure person eating impure meat is exempt from karet on this account, not free to eat it."]],["כוונה, שותפים, חזרה ומקום","Intention, partners, repetition and place",["אין מעשה אחד חמור מחברו בכל צד. שחיטה לצורך אכילת אדם אינה פוטרת מחיוב שחיטת חוץ, אבל העלאה לצורך אדם ולא לשם ה׳ פוטרת מחיוב העלאת חוץ. שניים שעשו יחד את השחיטה פטורים, ועל העלאה משותפת הם חייבים. אחר כך המשנה שואלת מה נחשב מעשה העלאה נפרד: רבי שמעון מחייב על כל העלאה חוזרת מאותה בהמה כשנודע לו בין העלאה להעלאה, ואף על העלאה על סלע; רבי יוסי מחייב אחת במקרה הנידון ודורש העלאה לראש מזבח. כדאי לעקוב בנפרד אחר ארבע השאלות: כוונה, שותפים, חזרה ומקום."],["Neither act is stricter in every respect. Slaughtering for a person to eat still incurs outside-slaughter liability; offering up for a person rather than for G-d does not incur outside-offering liability. Two acting together are exempt for the joint slaughter but liable for the joint offering. Then the Mishna asks what counts as a separate act of offering: Rabbi Shimon counts successive offerings from the same animal separately when the offerer becomes aware in between and includes offering on a rock; Rabbi Yosi counts one liability in the case presented and requires the top of an altar. Keep intention, joint action, repetition, and place as four different tests."]],["חלק, שארית או חיסרון קודם?","A portion, a remainder or a prior loss?",["לא כל פסול מבטל את חיוב החוץ. יש קרבנות שנפסלו בקודש, ובכל זאת ברטנורא מסביר שאם עלו על המזבח בפנים לא ירדו. מעמד זה עדיין נחשב. חצי זית מן העולה וחצי זית מן האימורים מצטרפים לחיוב בחוץ. בהמשך יש שלושה מצבים: הקטרת כזית מפריט שלם, השלמת ההקטרה בחוץ בכזית שנשאר לאחר תחילתה בפנים, והקטרת פריט שכבר חסר קודם ההקטרה. במקרה הראשון לחכמים די בכזית, ואילו רבי אלעזר דורש להקטיר את כל הפריט; במקרה השני הכול מודים בחיוב על ההשלמה. אפילו חיסרון כלשהו לפני ההקטרה פוסל את הפריטים האלה ופוטר על הקטרתם בחוץ; אין זה כזית שנשאר בעקבות ההקטרה."],["Not every defect removes outside liability. Some offerings became disqualified within the sacrificial process, yet Bartenura explains that if they went up on the altar inside they would not be taken down. That residual status matters. Half an olive-bulk from a burnt offering and half from altar portions can combine for liability outside. The Mishna then separates three cases: offering an olive-sized portion from an intact item, completing the service outside with an olive-sized remainder after starting inside, and using an item already deficient before offering. In the first case the Sages count an olive-bulk, while Rabbi Elazar requires the whole of the listed item; all agree on completing the service with the remainder in the second. Even a slight loss before the service disqualifies these items and exempts their outside offering; this is not a remainder created by the service."]],["מה משתנה עם הפרשת הקומץ?","What changes when the handful is separated?",["המקרה הראשון עוסק באימורים, החלקים המיועדים למזבח, כשהם עדיין מחוברים לבשר: החיוב הוא על האימורים, שכן הבשר המחובר אינו חוצץ בינם לבין האש. דין המנחה מראה מדוע סדר ההכנה קובע. לפני שהופרש הקומץ, המנחה אינה ראויה להקטרה בפנים. אם הופרש הקומץ ואחר כך נתערב בשיירי המנחה, הדין שונה: אין להקטיר את התערובת לכתחילה, אבל ברטנורא מציין שהקטרת התערובת בפנים כשרה בדיעבד. לכן לפני הקמיצה אין חיוב על הקטרתה בחוץ, ואחרי הקמיצה והעירוב יש חיוב. התערובת יכולה להיראות זהה בשני המקרים, ומעמדה שונה."],["The first case concerns the portions assigned to the altar while they are still attached to the meat: liability is for those portions, since the attached meat does not count as a barrier between them and the fire. The flour offering shows why the order of preparation matters. Before its handful is removed it is not fit for offering inside. If the handful was removed and then became mixed back into the remainder, the result is different: although one should not burn the mixture, Bartenura notes that burning the mixture inside would be valid after the fact. Thus before separation there is no liability for offering it outside; after separation and remixing there is. The visible mixture can look the same while its ritual status differs."]],["כשהמעשה השני משלים את העבודה","When the second act completes the service",["הקומץ והלבונה יחד מתירים את שיירי מנחת הנדבה באכילה; שני בזיכי הלבונה ממלאים תפקיד מקביל בלחם הפנים. לדעה הראשונה יש חיוב גם על אחד מן הזוג שהוקרב בחוץ; רבי אלעזר דורש השלמה. אם הראשון הוקרב בפנים והשני בחוץ, השני משלים את הזוג ולכן חייב. לאחר מכן המשנה מביאה דינים נפרדים בדם ובניסוך: יש חיוב על זריקת מקצת הדם בחוץ; רבי אלעזר מוסיף חיוב על ניסוך בחוץ בחג של מים שנשאבו לשם ניסוך מי החג, ורבי נחמיה מוסיף את שיירי הדם. ברטנורא מסביר שלרבי נחמיה שיירי הדם של העבודות הפנימיות מעכבים. גם רבי נחמיה מודה שאין חיוב על נתינת שיירי הדם של המזבח החיצון בחוץ."],["The handful and frankincense together permit the remainder of the voluntary flour offering to be eaten; the two frankincense bowls play a parallel role for the showbread. The first opinion counts one of the pair offered outside; Rabbi Elazar requires completion. If the first was offered inside and the second outside, the second completes the pair, so there is liability. The Mishna then gives separate blood and libation cases: a partial blood application outside incurs liability; Rabbi Elazar adds liability for pouring water drawn for the festival libation outside during the festival, and Rabbi Nechemiah adds the remaining blood. Bartenura explains that Rabbi Nechemiah treats the remaining blood of inner rites as indispensable. He agrees that applying the outer altar’s remaining blood outside incurs no liability."]],["עוף: שחיטה לעומת מליקה","A bird: slaughter versus the Temple rite",["בקרבן עוף יש להבחין בין מליקה, העבודה שנקבעה לו במקדש, לבין שחיטה. כשההעלאה נעשית בחוץ, מליקה בפנים מביאה לחיוב ומליקה בחוץ אינה מביאה לחיוב. בשחיטה התוצאות מתהפכות: שחיטה בפנים אינה מכשירה את העוף, אבל שחיטה בחוץ ולאחריה העלאה בחוץ מחייבת גם על המעשה השני, כפי שמסביר ברטנורא. רבי שמעון לומד מן המקרה שבחוץ על המקביל לו בפנים: כשם שהשוחט קרבן בהמה בלילה בחוץ ומעלה בחוץ חייב, כך השוחט אותו בלילה בפנים ומעלה בחוץ חייב על ההעלאה. שחיטת עוף בפנים והעלאתו בחוץ נשארות חריג."],["For a bird offering, distinguish melikah, the prescribed Temple rite, from ordinary slaughter. When the later offering is outside, melikah inside leads to liability and melikah outside does not. With slaughter the outcomes reverse: slaughter inside does not qualify the bird, but slaughter outside followed by offering outside does incur liability even for the second act, as Bartenura explains. Rabbi Shimon carries liability from the outside case to its inside counterpart: if slaughtering an animal offering at night outside and then offering it outside incurs liability, slaughtering it at night inside and then offering it outside also incurs liability for the offering. Slaughtering a bird inside and offering it outside remains an exception."]],["כוס אחת, שתי כוסות וסדר העבודה","One cup, two cups, and the order of service",["בכוס דם אחת המשנה מחייבת על הנתינה בחוץ בשני הסדרים; ברטנורא מייחס את הדין כשהנתינה בפנים קדמה לשיטת רבי נחמיה ששיירי הדם מעכבים, וקובע שאין הלכה כך. בשתי כוסות הסדר משנה את מעמד הכוס השנייה: נתינה כשרה בפנים דוחה את הכוס האחרת, ודמה אפילו אינו נחשב לשיירי הדם, ועל נתינתה אחר כך בחוץ פטור. אם נתן תחילה בחוץ, הכוס עדיין הייתה ראויה לפנים, ולכן חייב על המעשה בחוץ, והכוס השנייה עדיין יכולה לכפר בפנים. שתי החטאות, שהראשונה אבדה ונמצאה לאחר שהופרשה אחרת תחתיה, מדגימות אותו סדר: לאחר שהאחת כיפרה, חברתה אינה עומדת עוד לאותה עבודה. כששתיהן נשחטו בפנים, זריקת דמה של האחת מוציאה את בשרה ואת בשר חברתה מידי מעילה, אבל בשר חברתה נשאר אסור בהנאה."],["With one cup of blood, the Mishna counts the outside application in either order; Bartenura identifies the inside-first ruling with Rabbi Nechemiah’s view that applying the remaining blood is indispensable, and says this is not the accepted ruling. With two cups, order changes the second cup’s status: a valid application inside first displaces the other cup, whose blood does not even count as leftover blood, so the later outside application is exempt. Outside first, that cup was still fit for use inside, so the outside act incurs liability, and the second cup can still effect atonement inside. The two sin offerings—one lost, replaced, and then found—illustrate the same order: once one has atoned, its counterpart no longer stands for the same service. When both were slaughtered inside, applying the blood of one removes both its own meat and the other’s from the law of misuse of sacred property. Benefit from the other offering’s meat is still prohibited."]]]],"talmud":["גמרא — זבחים דף קי״ח ע״ב","a90b69f632ab48c417820f045e9062f156c4e3187ca86f139e61627d1432ac2e",[["שלושה מקומות להשראת השכינה","Three resting places",["רב דימי מביא את דברי רבי: השכינה שרתה בשילה, בנוב ובגבעון, ובבית עולמים. במניין של שלושה נוב וגבעון נזכרים יחד. הטענה אינה רק שבמקומות אלה התקיימה העבודה, אלא שבכל אחד מהם שרתה השכינה דווקא בחלקו של בנימין. רבי דורש את החפיפה החוזרת המשתמעת מן הכתוב ״חופף עליו כל היום״ ביחס לבנימין. שימו לב: הטענה בתחילה נוגעת להשראת השכינה, ועדיין לא למקום מושבה של הסנהדרין."],["Rav Dimi reports Rabbi’s teaching: the Divine Presence rested in Shiloh, in Nov and Givon, and in the permanent Temple. The passage counts Nov and Givon together in its list of three. The claim is not merely that these were centers of worship, but that in each case the resting of the Presence was specifically in Benjamin’s portion. Rabbi reads the repeated sheltering implied by ‘He shelters him all day’ as pointing to Benjamin each time. Notice that this opening claim is about the Presence, not yet about where the court sat."]],["מדוע הכתוב קושר את שילה ליוסף?","Why does Scripture associate Shiloh with Joseph?",["כשאביי חוזר על הדברים, רב יוסף מקשה: בתהלים נאמר שה׳ נטש את משכן שילה, מאס באוהל יוסף ולא בחר בשבט אפרים. רש״י משער שכייליל, הנזכר בדברי הפתיחה העוקצניים של רב יוסף, היה אביו של אביי."," רב אדא מפריד בין שני עניינים: ייתכן שהשכינה שרתה בחלק בנימין והסנהדרין הגדולה ישבה בחלק יוסף, כמו בבית עולמים, שבו השכינה בחלק בנימין והסנהדרין בחלק יהודה."," הקושיה היא גאוגרפית: האם שילה סמוכה לגבול נחלת בנימין?"," הגמרא עונה באמצעות רצועת קרקע: כשם שרצועה מיהודה נכנסה לשטח בנימין במקום המזבח, ובנימין השתוקק לספחה, כך נכנסה רצועה מחלק יוסף לשטח בנימין בשילה. רש״י קושר את ״תאנת שילה״ להתאוננותו של בנימין על הרצועה."],["When Abaye repeats the teaching, Rav Yosef objects: the psalm says that G-d abandoned the Tabernacle at Shiloh, rejected Joseph’s tent, and did not choose the tribe of Ephraim. Rashi suggests that Kailil, named in Rav Yosef’s opening rebuke, was Abaye’s father."," Rav Ada then separates the location of the Presence from that of the court: perhaps the Presence was in Benjamin while the Great Sanhedrin sat in Joseph’s portion, just as at the permanent Temple the Presence was in Benjamin’s portion and the court sat in Judah’s."," The objection is geographical: is Shiloh close to the border of Benjamin’s portion?"," The Gemara answers with a narrow strip. As a strip of Judah entered Benjamin’s territory at the altar and Benjamin longed to absorb it, so a strip of Joseph entered Benjamin’s territory at Shiloh. Rashi connects ‘Taanas Shiloh’ with Benjamin’s lament over it."]],["פסוק אחד, שני סדרי זמנים","One verse, two timelines",["מחלוקת הסיום קוראת את אותם שלושה חלקי פסוק כשני סדרי זמנים שונים. לתנא הראשון, ״חופף עליו״ הוא מקדש ראשון, ״כל היום״ הוא מקדש שני, ו״בין כתפיו שכן״ הם ימות המשיח. רבי דורש אותם על העולם הזה, ימות המשיח והעולם הבא. רש״י מסביר ש״העולם הזה״ כולל גם את המקומות המוקדמים, כגון שילה, נוב וגבעון. דרשת רבי אינה אפוא רשימה אחרת של בניינים: היא מרחיבה את היקף הביטוי הראשון, ואת האחרון מביאה מעבר לימות המשיח."],["The closing dispute reads the same three phrases as two different timelines. The first opinion takes ‘He shelters him’ as the First Temple, ‘all day’ as the Second Temple, and ‘between his shoulders He dwells’ as the days of Mashiach. Rabbi assigns them to this world, the days of Mashiach, and the World to Come. Rashi explains that ‘this world’ includes the earlier sites, such as Shiloh, Nov and Givon. So Rabbi’s final reading is not merely another list of buildings: it changes the scale of the first phrase and extends the last one beyond the messianic era."]]]]},"פקודי|יום שישי":{"mishna":["mishna-yadayim",1,"23911b3198a1ced40779995eff04aea3d4a101d704c8fa5cbcf9f8294705d330",[["כמה מים, ולאיזו שפיכה?","How much water, and for which pour?",["תחילה המשנה שואלת כמה מים צריכים להיות בכלי כשכמה אנשים נוטלים ממנו. לפי פירוש ברטנורא, רביעית בתחילה יכולה להספיק לשניים בזה אחר זה: השני נוטל מן המים שנותרו לאחר שכבר היה בהם השיעור. הרמב״ם מפרש שהקלה זו נאמרה במים השניים ולא בשפיכה הראשונה של כל אחד. לשלושה או לארבעה המשנה נותנת חצי לוג, ולחמישה, לעשרה ואף למאה — לוג. ברטנורא מסביר מדוע אין מסתפקים לכתחילה לשלושה ברביעית וחצי: כל אחד עלול לחסוך מים לחברו ולא להגיע עד הפרק. אבל אם לאחר נטילת הראשון נותרה רביעית שלמה, היא מספיקה לשניים האחרונים. רבי יוסי דורש שתישאר רביעית בכלי לאחרון; ברטנורא אינו פוסק כמותו. בסוף המשנה עוברים לשאלה אחרת. השפיכה הראשונה מטהרת את הידיים, אבל המים שעליהן עלולים לטמא; השפיכה השנייה מטהרת את המים האלה. אם השניים לא הגיעו לכל המקום הנדרש, אפשר להוסיף שם מים. אם הראשונים לא הגיעו עד הפרק, מנגבים ושופכים מחדש בבת אחת."],["The first question is how much water the vessel needs when several people wash from it. On Bartenura’s reading, a quarter-log at the start can serve two people in sequence: the second uses what remains of water that already met the initial measure. Rambam reads that allowance as applying to the second rinse, not to each person’s first pour. The Mishna gives half a log for three or four and a log for five, ten or even a hundred. Bartenura explains why three should start with more than one and a half quarter-logs: each may hold back water for the next and fail to wash up to the required joint. But if a full quarter-log remains after the first person washes, it suffices for the last two. Rabbi Yosi would require a quarter-log still in the vessel for the last person; Bartenura does not rule like him. The last line asks a different question. The first pour purifies the hands but leaves water on them that can transmit impurity; the second rinse purifies that water. If the second rinse misses part of the required area, add water there. If the first pour falls short, dry the hands and redo it in one pour."]],["לא כל דבר שמחזיק מים נחשב כלי","A vessel is not just something that holds water",["לנטילת ידיים צריך כלי ראוי לשימוש, אבל אין צורך שיהיה מסוג הכלים המקבלים טומאה. לכן כלי גללים, אבן ואדמה כשרים, ואילו דופן שנשברה, תחתית כלי שנשברה ומכסה שנעשה לכיסוי ולא לקבלה אינם כשרים. גם חופניו של אדם אינם תחליף לכלי. המשנה משווה זאת לשלושה שלבים במי חטאת: מילוי המים החיים, נתינת האפר וטבילת האזוב לקראת ההזאה. שני הדינים האחרונים עוסקים בהצלה מטומאה, לא בנטילה. שברי חרס הסגורים בצמיד פתיל אינם מצילים על תכולתם באוהל המת. גם שברים שבתוך תנור חרס אינם מגינים על האוכל שבתוכם מטומאת שרץ שבתנור. ברטנורא מוסיף שאדם וכלים שלמים אינם נטמאים בעצמם מעצם הימצאותם באוויר כלי חרס."],["For washing the hands a serviceable vessel is required, but it need not be a kind of vessel that contracts impurity. Thus vessels of dung, stone or unfired earth are included, but detached walls, the broken bottom of a jar, and a lid made to cover rather than contain are excluded. A person’s cupped hands are not a substitute. The Mishna compares the vessel requirement to three stages involving purification water: drawing the spring water, adding the ashes, and dipping the hyssop to sprinkle. The two final cases concern protection from impurity rather than washing. Broken pottery with a tight seal cannot protect its contents in a tent with a corpse. Likewise, shards placed inside an earthenware oven do not shield food in them from the impurity of a creeping thing in the oven. Bartenura adds that a person and intact vessels do not themselves contract impurity merely from the airspace of earthenware."]],["מתי המים נפסלים?","When water ceases to qualify",["תחילה מפרידים בין נטילה לטבילה. מים שנפסלו משתיית בהמה מחמת סירחון אינם ראויים לנטילה מכלי. את ההיתר בקרקע ברטנורא מפרש כטבילת הידיים במקווה כשר; מים שנפסלו מחמת טיט פסולים לשיטתו אף שם. שינוי מראה הוא מבחן נפרד: חומרי הצביעה המנויים פוסלים כשהם משנים את מראה המים. גם שימוש במים למלאכה, כגון שריית פת, פוסל. שמעון התמני מכשיר את המים שבהם נפלה הפת בטעות כשהתכוון לשרות אותה במים אחרים: לא התכוון להשתמש במים שאליהם נפלה לשרייה. ברטנורא אינו פוסק כמותו."],["First distinguish pouring from immersion. Water that became unfit even for an animal to drink because of its smell cannot be poured from a vessel for handwashing; Bartenura explains that the same foul-smelling water may still be used to immerse the hands if it is in an otherwise valid immersion pool. He excludes water made unfit by mud even there. A separate test is a visible change: the listed coloring substances disqualify the water if they alter its appearance. Using the water for a task, such as soaking bread, is another ground for disqualification. Shimon of Timnah says the water remains fit if the person meant to soak the bread in one batch and it accidentally fell into another: he never intended to use the second batch for soaking. Bartenura does not rule like him."]],["האם ההדחה עשתה מלאכה?","Was the rinse doing useful work?",["המקרים בודקים את ההבדל בין עשיית מלאכה במים לבין הדחה של דבר שכבר נקי. מים שהדיחו בהם כלים מלוכלכים או הסירו בהם לחלוחית דבוקה מכלי המידה נפסלים. הדעה הראשונה מתירה את המים שבהם הדיחו כלים מודחים או חדשים. רבי יוסי חולק בחדשים: גם כשהם נראים נקיים, רגילים להדיחם לפני השימוש הראשון, ולכן יש תועלת בהדחה זו. ברטנורא אינו פוסק כאן כרבי יוסי."],["The cases test the difference between doing work with the water and merely rinsing something that is already clean. Water used to wash dirty utensils or scrub out material stuck to measuring vessels is disqualified. The first opinion treats rinsing clean or new vessels differently and allows the water. Rabbi Yosi disagrees about new vessels: even when they look clean, people normally rinse them before first use, so that rinse counts as useful work. Bartenura does not rule like Rabbi Yosi here."]],["מה שימש למלאכה ומה גרם לשפיכה?","What touched the water, and what made it flow?",["כשהנחתום טובל את הכיכרות במים, נעשתה מלאכה במים שבכלי. כשהוא לוקח מים בחופניו, מדיח בהם את ידיו ומורח בעזרת מה שלקח את הכיכרות, המים שנותרו בכלי לא שימשו למלאכה זו. מכאן המשנה עוברת מן המים אל כוח השפיכה. קטן ושאר האנשים שנמנו יכולים לתת מים. כשהברכיים מסייעות לשפוך מן החבית, זה כוח האדם עצמו ואין כאן מחלוקת. הדעה הראשונה מכשירה את הזרימה הנמשכת מחבית שהוטתה: ברטנורא מסביר שהיא עדיין באה מכוח האדם שהטה אותה. היא מכשירה גם קוף ששופך, מפני שצריך כוח נותן, אך לאו דווקא כוח אדם. רבי יוסי פוסל את שניהם: כוחו של הקוף אינו כוח אדם, והזרימה הנמשכת מן החבית אינה נחשבת בעיניו לכוח אדם. ברטנורא אינו פוסק כמותו."],["When the baker dips the loaves directly, work has been done with the water in the vessel. If he takes water in his hands, rinses them and uses what he took to moisten the loaves, the water remaining in the vessel has not been used for that work. Then the Mishna turns from the water to the pouring. A child and the other people listed can pour. Using the knees to help pour from a barrel held between them counts as a person’s direct force and is not disputed here. The first opinion accepts the continuing flow from a tilted barrel: Bartenura explains that the flow is still due to the person who tipped it. It also accepts a monkey’s pouring, because the force that delivers the water need not be human. Rabbi Yosi rejects both: the monkey’s force is not human, and he does not count the barrel’s continuing flow as a person’s force. Bartenura does not rule like him."]]]],"talmud":["גמרא — נדה דף י״ט ע״ב–כ׳ ע״א","68c77fff95259a4e541dd0a1eb41d4e411df9ffa2562e30c56d02daddce0a053",[["דוגמה מוצעת למראה האדום","A proposed standard for red",["רב נחמן ממשיך לפרש את האדום שבמשנה, ולא פותח נושא חדש: הוא משווה את המראה לדם הקזה. הגמרא מתחילה להקשות ממעשה שבו רבי מאיר תלה כתם בסיבה אחרת. המעשה מתחיל בסוף העמוד, והקטע הבא משלים במה תלה את הכתם; צריך לקרוא את שני חלקיו יחד."],["Rav Nachman is still explaining the Mishna’s category of red, not starting a new topic. He compares the shade to blood drawn in bloodletting. The Gemara starts an objection from a case in which Rabbi Meir attributed a stain to another cause. The case begins at the end of this folio and the next passage supplies the substance to which he attributed it; read the two together."]],["הקושיה, התירוץ וגבול ההבחנה","The objection, the reply, and the limits of judgment",["רבי מאיר תלה כתם בקילור, ורבי תלה כתם בשרף שקמה. הקושיה מניחה שהמעשים עוסקים במראה האדום שבמשנה. רש״י מסביר את הקושי: האישה התעסקה בקילור אדום, שאינו אדום כל כך. אם אפשר לתלות בו כתם מן המראה הזה, מדוע מדקדקים כל כך בין גוונים? הגמרא משיבה שהמעשים נוגעים למראות דם אחרים, ולכן אינם מכריעים לגבי גוון זה. המעשה הבא ממחיש את הקושי. אמימר מזהה את הדם שהקיזו ממנו בקרן הראשונה כאדום שבמשנה, ואומר שהדם שבקרן השנייה נראה אחרת. רב אשי אינו קובע גוון חדש; הוא אומר שמי שכמותו אינו מבחין בין הדגימה הראשונה לשנייה, לא ראוי שיבוא להכריע במראות כאלה."],["Rabbi Meir attributed a stain to a plaster, and Rabbi attributed one to sycamore sap. The objection assumes these cases concern the Mishna’s category of red. Rashi explains the difficulty: the woman had handled a red medicinal plaster that was not especially deep red. If it could account for a stain in that category, why insist on such fine distinctions between shades? The Gemara answers: no, these cases concern other blood appearances. The next scene puts the difficulty into practice. Ameimar identifies the blood drawn from him into the first horn as the Mishna’s red, then says the blood drawn into the second horn is a different shade. Rav Ashi does not announce a new color rule; he says that someone like himself, who cannot distinguish the first sample from the second, should not undertake to judge such appearances."]]]]}});
  function authoredPilot(key, section, selector, rows, language) {
    var empty = [];
    if (language === 'original' || !Object.prototype.hasOwnProperty.call(CHOK_AUTHORED_PILOT,key)) return Promise.resolve(empty);
    var e=CHOK_AUTHORED_PILOT[key][section], slot=e.length-2;
    if (selector.length!==slot || selector.some(function (v,i) { return v!==e[i]; }) || !Array.isArray(rows) || rows.length!==e[slot+1].length) return Promise.resolve(empty);
    return Promise.resolve().then(function () { return zoharTextDigest(JSON.stringify(rows)); }).then(function (digest) {
      if (digest!==e[slot]) return empty;
      return e[slot+1].map(function (u,i) {
        function part(title,beats,lang,dir) {
          return '<div lang="'+lang+'" dir="'+dir+'"><strong>'+esc(title)+'</strong>'+beats.map(function (p) { return '<p>'+esc(p)+'</p>'; }).join('')+'</div>';
        }
        var he=language!=='en', en=language!=='he';
        var label=(he?'<bdi lang="he" dir="rtl">ביאור הלימוד</bdi>':'')+(he&&en?' · ':'')+(en?'<bdi lang="en" dir="ltr">Guided explanation</bdi>':'');
        return '<aside class="ck-study-notes ck-authored-pilot" data-field-role="authored-study-aid" data-guide-unit="'+(i+1)+'"><div class="ck-study-notes-label">'+label+'</div>'+(he?part(u[0],u[2],'he','rtl'):'')+(en?part(u[1],u[3],'en','ltr'):'')+'</aside>';
      });
    }).catch(function () { return empty; });
  }
  function mishnaHTML(masechet, perek, week, day, english) {
    var language=state.language;
    var slug = MISHNA_SLUGS[normLabel(masechet)];
    if (!slug) return Promise.resolve(null);
    return fetchJSON('/reader/mishna/' + slug + '.json').then(function (md) {
      var mishnayos = (md.ch || {})[String(perek)];
      if (!mishnayos || !mishnayos.length) return null;
      return authoredPilot(week+'|'+day,'mishna',[slug,perek],mishnayos,language).then(function (guides) {
      var body = mishnayos.map(function (m, i) {
        return '<div class="ck-mishna"><b class="ck-mnum">' + heNum(i + 1) + '</b> ' +
          esc(applyMode(m)) + '</div>' + (guides[i] || '');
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
  // Authored study support; never a source witness, translation, or commentary.
  var SHIMOS_REVIEWED_AIDS = Object.freeze({"בא|יום חמישי":["qualified-daily-spans","689868811ef6f25063d44ef9ea9abb163f4916c29e1fcf21adbbf604baf5df98",["3b8a5281a79e34018d07ced5c820050c96136363ce0dd863619236a7c5b4427b","0cb34b5bbfa7ea9f949e9bfd654902fbd042bfcddd85a21f04c4451bde0e8d3a","2611e145bbe3f7ffedf06b2fd5789debe113a13fb37bc49450eb4b125db5beba","ec6f49cab473c0f0a7c385f053f9b51def89a041fc8fa07927a62c606f51214d","9960c81cd72bb8e48ec98bbfeea2153be196b9324aa56060df21bf351c4a4d4e","f77bab7da5307e7e55436c18922575266fae348ea5c02268600f5698913cdbd4"],[["הזוהר פותח בייחוד הנאמר בכל יום בפסוק ״שמע ישראל״. שלושת השמות נקראים ״אחד״, אך הזוהר שואל כיצד שלושה הם אחד. הוא מתאר את ההכרה באחדותם כחזיון של רוח הקודש, בראייה של עין סתומה.","The Zohar opens with the unity declared each day in “Hear, O Israel.” The three names are called “one,” but the Zohar asks how three are one. It describes knowing their unity through a vision of the holy spirit, with the sight of a closed eye."],["הזוהר מדמה את הייחוד לקול שנשמע כאחד, אף שיש בו שלושה גוונים: אש, רוח ומים. כך שלושת השמות הם אחד. בקול שמשמיע האדם בייחוד הוא מכוון את רצונו באחדות הכול, מאין סוף עד סוף הכול. הזוהר אומר שיש דרכים אמיתיות שונות לייחוד, ומבחין כאן בייחוד שמתעורר מלמטה בסוד הקול האחד. זהו הכלל, שאחריו בא הפרט.","The Zohar compares this unity to a single audible voice made up of three elements: fire, air, and water. So too the three names are one. In sounding the voice of the declaration, a person directs his will to the unity of all, from the Infinite to the end of all things. The Zohar allows for several true ways of declaring unity and singles out the one we awaken from below through the mystery of the single voice. This is the general statement; the particulars follow."],["בדיונו בתפילין של ראש הזוהר קושר את הפרשה הרביעית לפסוק ״השמרו לכם״ ולסוד הדין הקשה. גם בתפילין של יד יש ארבע פרשיות, והן בבית אחד. קשר תפילין של ראש הוא בצורת דל״ת ומקומו מאחור; הזוהר קושר זאת ל״וראית את אחורי״ ואומר שהכול נקשר שם בקשר אחד. הוא מתאר גם התקשרות נוספת בסוד הברית הקדושה בהנחת תפילין של יד. כל אלה הם סוד אחד.","In discussing the head Tefillin, the Zohar links the fourth passage to the verse “Take heed” and to the mystery of severe judgment. The four passages are also in the arm Tefillin, in a single compartment. The knot of the head Tefillin takes the form of a dalet and sits at the back; the Zohar connects this to “You shall see My back” and says that everything is bound there with one knot. It also describes a further binding, in the mystery of the holy covenant, when the arm Tefillin are put on. These are all one mystery."],["הזוהר משבח את ישראל היודעים את הסוד הזה. על האדם להניח תפילין בכל יום כדי לעמוד בדמות העליונה. עליו נאמר שעמי הארץ יראו ששם ה׳ נקרא עליו וייראו ממנו. לאחר ציון סיום רעיא מהימנא באה ברכת החתימה: ״ברוך ה׳ לעולם אמן ואמן״.","The Zohar praises Israel for knowing this mystery. A person should put on Tefillin each day so as to bear the supernal likeness. Of that person it says that the peoples of the earth will see that G-d’s name is called upon him and will be in awe of him. After the closing marker of the discourse comes the blessing: “Blessed is G-d forever, amen and amen.”"]]],"בא|יום ראשון":["qualified-daily-spans","23a218761c6b63609140845f611f927d350823db78983ed253ce1e2458508a6b",["42d1c2696fa42c6c0d74fc468c860a419f2a6f809156050c3da28ca15df4230a","c08300cea1824632189fc2a65c4607a18efc264d99afd82276a7df2cc7372c38"],[["הקריאה נפתחת בדברי ה׳ למשה לבוא אל פרעה, ובלשון הכתוב ה׳ הוא שהכביד את לב פרעה. רבי יהודה פותח בפסוק ״אשרי העם יודעי תרועה״. הוא מתאר את ההולכים בדרך הישר, שומרים את מצוות התורה ויראים את בוראם כמי שזוכים לעולם הבא וניצלים מן המקטרגים שלמעלה ושלמטה. כנגדם עומדים מליצי זכות למעלה; הפסוקים מאיוב מציבים זה לצד זה את המלאך המליץ ואת החנינה המצילה מירידה לשחת.","The reading opens with G-d telling Moshe to go to Pharaoh and declaring that He has hardened Pharaoh’s heart. Rabbi Yehuda begins his teaching with the psalm that calls blessed the people who know the sound of the blast. He describes those who walk uprightly and keep the Torah’s commandments in awe of their Maker as meriting the world to come and being rescued from accusers above and below. They have advocates above; the verses from Job put the angelic advocate alongside the act of mercy that spares a person from descent into the pit."],["רבי חייא שואל מדוע נדרש מלאך מליץ, אם ה׳ עצמו שומר על האדם ורואה את כל מעשיו, טובים ורעים. רבי יהודה אינו חולק על כך; הוא מביא את סיפור איוב כדי להראות שניתנה רשות לצד האחר לקטרג ושאפשר להימסר בידו. דרכי המשפט הללו מתוארות כנסתרות: בני אדם אינם רשאים לחקור אותן, חוץ מצדיקי אמת היודעים את סודות התורה והולכים בדרך החכמה.","Rabbi Chiya asks why an angelic advocate is needed if G-d Himself guards a person and sees everything they do, good or bad. Rabbi Yehuda does not dispute that. He turns to Job to show that the Other Side has been given permission to accuse and that a person can be handed over to it. These ways of judgment are hidden: the text says that people are not permitted to probe them, except for the truly righteous who know the Torah’s secrets and walk the path of wisdom."]]],"בא|יום רביעי":["qualified-daily-spans","637c5bdea4a8aea3fcaddb07f439cbeae16f2f7b875b05c45a198fbc0d694292",["a6a96140e352a324ac1fb809c21cc72c73d6b6b16be615745a47c691c3b69b9c","07d6e2353b68a3c7ed0c7a56579bbe9a8f00e1c69e5810efa6657244d3f96015","0f5df8a35c6a7d29a71adebac3c2199ac4bb39c3ddb537a9c4a9a576096b8ed6","236ded9f00586a36c906d73d565ade643786a15f101e775eee0c72379beb451b"],[["הזוהר קורא את הפסוק על האות שעל היד והטוטפות שבין העיניים כפתח למצוות תפילין, ומדגיש שכאן הן נקראות ״קדושה״ ולא ״מצווה״. תפילין של יד ושל ראש מוצגות כעיטור של פאר ויופי בגוונים עליונים, ומשום כך הן נקראות ״טוטפות״. את לשון הפאר קושר הזוהר ל״ישראל אשר בך אתפאר״, ומבחין בין ״ישראל הקטן״ שבפסוק ״כי נער ישראל ואוהבהו״ ובין ״ישראל הזקן״ שב״שמע ישראל״. כך הוא מציב את יופי הגוונים למעלה ולמטה.","The Zohar takes the verse about the sign on the arm and the frontlets between the eyes as its opening to Tefillin, which it calls “holiness,” not “commandment,” here. The arm and head Tefillin are an adornment of splendor and beauty in supernal colors. That splendor is why they are called “frontlets.” The Zohar connects that splendor to “Israel, in whom I take pride,” and distinguishes the younger Israel of “When Israel was a youth, I loved him” from the elder Israel of “Hear, O Israel.” It describes the beauty of these colors above and below."],["יוסף מתעטר בשני גוונים, והזוהר מונה אותם לפי סדרם: תחילה הוא נקרא ״נער״ ולבסוף ״צדיק״. ב״יפה תואר ויפה מראה״ קורא הזוהר כפילות מכוונת: ליוסף יופי בשני צדדים, בשתי מדרגות ובשני גוונים, למעלה ולמטה.","Yosef is adorned with two colors, which the Zohar sets out in order: first he is called a youth, and in the end a righteous man. The Zohar reads the two descriptions of his beauty, “handsome in form and handsome in appearance,” as beauty on two sides, on two levels, and in two colors, above and below."],["הזוהר דורש את ״ועשית הישר והטוב״, ומזהה את ״הישר״ עם תפילין של יד שנועדו להתאחד עם תפילין של ראש. של יד קודמות לשל ראש, ואין להפריד ביניהן. מי שמתעטר בתפילין עומד בסוד הגוון העליון, וכן בשני ההיבטים שהזוהר זיהה ביוסף, נער וצדיק, המתוארים כאן גם כסוד העבד הנאמן וכסוד הבן היחיד. שני הסודות הללו מקבילים לתפילין של יד ולתפילין של ראש, שהן אחדות אחת.","In reading “You shall do what is right and good,” the Zohar identifies “what is right” with the arm Tefillin, which are to be joined as one with the head Tefillin. The arm Tefillin come first, with no separation between the two. The person adorned with Tefillin stands within the mystery of the supernal color and also takes part in the two aspects the Zohar identified in Yosef, youth and righteous man, described here also as the mysteries of the faithful servant and the only son. These two mysteries correspond to the arm and head Tefillin, which form a single unity."],["ארבע הפרשיות שבתפילין של ראש נתונות בארבעה בתים; אותן ארבע פרשיות נתונות בתפילין של יד בבית אחד. הזוהר מדמה את הקבלה הזאת לים שאליו הולכים כל הנחלים: לתפילין של יד אין משלהן אלא מה שהן מקבלות מלמעלה. בקבלת הפרשיות הן נקראות ״תפלה״ ומתקדשות בקדושת הפרשיות. המכלול נקרא ״קדושה״ ו״תפלה״, ואז הוא נקרא ״מלכות״ — מלכות שמים שלימה.","The head Tefillin hold the four passages in four compartments; the arm Tefillin hold those same four passages in one compartment. The Zohar pictures that act of receiving as the sea into which all rivers flow: the arm Tefillin have nothing of their own beyond what they receive from above. In receiving the passages, they are called tefillah and are sanctified by the holiness of the passages. The whole is called “holiness” and tefillah, and then it is called “kingship”—the kingship of Heaven in its fullness."]]],"בא|יום שישי":["qualified-daily-spans","a04da236737ad625873048ca82df3530a3b7e578c4a3a3a60762a019714799c4",["a04da236737ad625873048ca82df3530a3b7e578c4a3a3a60762a019714799c4"],[["רבי אלעזר שואל את אביו כיצד מסודרות שלוש סעודות השבת. אביו משיב שסעודת ליל שבת, שהזוהר קושר ל״והרכבתיך על במתי ארץ״, היא סעודת המטרוניתא: באותו לילה מתברכים המטרוניתא, כל שדות התפוחים ושולחנו של האדם, ונוספת נשמה. זהו ליל שמחתה, והאדם נקרא לשמוח בשמחתה ולאכול מסעודתה. ביום השבת, בסעודה השנייה, הזוהר מדגיש את המילה ״על״ ב״אז תתענג על ה׳״: עתיקא קדישא מתגלה, כל העולמות שרויים בשמחה ובשלמות, הסועדים משתתפים בשמחתו, והסעודה היא סעודתו. הסעודה השלישית, שהזוהר קושר ל״והאכלתיך נחלת יעקב אביך״, היא סעודת זעיר אנפין כשהוא בשלמותו, ומשלמות זו מתברכים ששת ימי החול. הזוהר קורא לשמוח בסעודה זו ולהשלים את כל שלוש הסעודות. הוא מתאר אותן כסעודות האמונה השלמה של זרע ישראל הקדוש, מייחד להם את האמונה העליונה הזאת ולא לאומות שהוא מכנה עובדות עבודה זרה, ומשום כך מביא את הפסוק ״ביני ובין בני ישראל״.","Rabbi Elazar asks his father how the three Shabbos meals are arranged. His father replies by linking the Shabbos-night meal to “I will make you ride upon the heights of the earth.” It is the Matron’s meal: that night the Matron, all the apple fields, and a person’s table are blessed, and an additional soul is added. That night is her time of joy, and a person is called to rejoice in her joy and eat her meal. On Shabbos day, at the second meal, the Zohar stresses “upon” in “Then you shall delight upon G-d.” The Holy Ancient One is revealed, all worlds are filled with joy and fullness, and those at the meal share in His joy. The second meal is His meal. The Zohar links the third meal to “I will feed you the inheritance of your father Yaakoav.” This is the meal of Ze’eir Anpin in his fullness; from that fullness all six weekdays are blessed. The Zohar calls on a person to rejoice in this meal and complete all three. It describes them as meals of the complete faith of the holy seed of Israel. It says that this higher faith belongs to them, not to nations it describes as idol worshippers. For this reason it quotes “between Me and the children of Israel.”"]]],"בא|יום שלישי":["qualified-daily-spans","addf5e9c3e4651f79554ac9881e98f2ecf41ec230167159226f6803263919a35",["9a60aa9fef5e99da66b926b55591df611469615ca7f5bf748bf305ed5dbee183","04c0646f8ad42783a03590301aa86045c175b18e6411067b20507ba343ca0167","4707fee27565c116eb58799506dd41221b86a0b9c909950ab238a8ae79a6852d","a951e87fd352f895459ca814d9092386d6d00d9da4f3ef631b2b47231ee4eef8","f138048a10c77ce66e9c560cde156f2d2f67adad027dbea0b496ed7c3a70ec7e","8ab10dfc52014a2b2876dbb720ec6c0424c1f23ef16eaa72b615a6973831bf56"],[["הקטע פותח בפסוק על הבצק שנשא העם בטרם החמיץ. לאחר הפסוק מובאת מצווה נוספת: לספר בשבח יציאת מצרים. הזוהר מציג את הסיפור בשבח הגאולה כחובה לדורות.","The reading opens with the verse about the people carrying their dough before it could rise. It then takes up a further commandment: to tell of the Exodus in praise of the deliverance. The Zohar presents recounting that praise as an enduring obligation."],["המספר בשמחה ביציאת מצרים עתיד, לדברי הזוהר, לשמוח בשכינה בעולם הבא. גם הקב״ה שמח בסיפור ומזמין את פמלייתו לשמוע את בניו שמחים בגאולתו. הפמליה מצטרפת לישראל ומודה על הנסים והגבורות ועל העם הקדוש ששמח בגאולתו. הזוהר אומר שבסיפור הזה ישראל נותנים כוח לאדונם. במשל, המלך מתעצם בכוח ובגבורה כשמשבחים את גבורתו ומודים לו. הכול יראים מפניו, וכבודו מתעלה על כולם.","The Zohar says that one who recounts the Exodus with joy will rejoice in the Divine Presence in the world to come. G-d, too, rejoices in the telling and invites His heavenly retinue to hear His children rejoicing in His deliverance. The retinue joins Israel and gives thanks for the miracles and mighty deeds and for the holy people rejoicing in that deliverance. The Zohar says that by telling this story Israel gives strength to their Master. In the comparison, the king grows in strength and might when people praise his might and thank him. All stand in awe of him, and his honor rises above them all."],["מכאן עובר הזוהר לחובה לספר תדיר לפני ה׳ את מעשי הנס שלו ולפרסם אותם. הוא שואל לשם מה לספר זאת לפני ה׳, היודע מה שהיה ומה שיהיה. הסיפור אינו נועד ליידע אותו: הדברים עולים, פמליית מעלה מתכנסת ורואה אותם, הכול מודים לקב״ה, וכבודו מתעלה למעלה ולמטה.","The Zohar likewise calls on a person to tell of G-d’s miracles regularly before Him and make them known. Why tell Him, if He already knows what has happened and what will happen? The telling is not to inform Him: the words rise, the heavenly retinue gathers and sees them, all give thanks to G-d, and His glory is exalted above and below."],["הזוהר מציב לצד סיפור הנסים דיבור אחר לפני ה׳: פירוט החטאים. המקטרג עומד לתבוע דין, ודרכו לתבוע דין תחילה ורק אחר כך לפרט את המעשים. מי שמקדים ומפרט את חטאיו אחד לאחד אינו משאיר לו פתח לתבוע דין, והמקטרג מסתלק. אבל הווידוי אינו במקום תשובה: אם האדם אינו שב, המקטרג חוזר וטוען שהאדם שבא לפני ה׳ בעזות פנים מרד באדונו. התכלית היא להימצא עבד נאמן לפני הקב״ה.","The Zohar places another kind of speech before G-d alongside the telling of miracles: naming one’s sins. The accuser normally demands judgment first and then spells out the deeds. When a person names their sins one by one before the accuser speaks, they leave the accuser no opening to demand judgment, and the accuser withdraws. But confession is no substitute for repentance: if the person does not repent, the accuser returns and claims that the person approached G-d brazenly and defied their Master. The aim is to be found a faithful servant before G-d."]]],"בא|יום שני":["qualified-daily-spans","5c26d00193eea72682c8732310e3acbf0b54fe438f26b56d64a28660f2cd0930",["eb3bb363790b289716d16a710b31634b7e603105b964967332ebe743e66fdad9","13f59e0013cad1c47c0c25493dc06808b2a924bba42cc7d517b85f445947aa34","bec252fba05861007590b6ab390e6c8eccebd078768cd69cbef8dc2eb77b73fd"],[["הזוהר מתאר את יציאת מצרים גם כמעבר משלטון לשלטון. ישראל לא יצאו עד שנשבר שלטונן של כל הרשויות הממונות למעלה. הם יצאו מרשותן, נכנסו לרשותו הקדושה של הקב״ה ונקשרו בו. כך הוא קורא את הפסוק ״כי לי בני ישראל עבדים״: הם עבדיו מפני שהוא הוציא אותם מרשות אחרת והכניסם לרשותו.","The Zohar describes the Exodus as a change of dominion. Israel did not leave Egypt until the rule of all the powers above was broken. Israel left their domain, entered G-d’s holy domain, and became bound to Him. This is how the passage reads “For the children of Israel are servants to Me”: they are His servants because He took them out of another domain and brought them into His own."],["רבי שמעון קורא את השאור, המחמצת והחמץ כסמלים של רשות אחת, הרשות האחרת. הרשות האחרת היא הכוחות הממונים על שאר העמים, והזוהר קורא לכוחות האלה בין השאר ״יצר הרע״ ו״אל נכר״. השבתת השאור מבטאת אפוא את החירות משעבוד זה. רבי יהודה שואל: אם כך, למה שבעה ימים ולא כל השנה? המשל משיב: אדם שהמלך העלה לגדולה לובש בגדי כבוד בימי עלייתו, ואחר כך חוזר ולובש אותם באותם ימים בכל שנה. כך דווקא בזמן שנועד להראות שהוא בן חורין נדרש ממנו לבטא את חירותו.","Rabbi Shimon reads three expressions for leaven and leavened food as signs of one domain, the other dominion. The other dominion consists of the powers appointed over the other peoples. The Zohar calls those powers, among other names, “the evil inclination” and “a foreign god.” Removing leaven thus expresses freedom from that bondage. Rabbi Yehuda asks: if so, why seven days rather than all year? The answer is a parable: a man raised to high rank by a king wears robes of honor on the days of his advancement and wears them again on those days each year. Likewise, a person is called to show that they are free at the time set aside for doing so."],["הזוהר מחיל את המשל על ישראל: שבעת הימים בלי שאור הם ימי שמחה על הכבוד שזכו לו כשיצאו משעבוד אחר ונכנסו לרשות הקדושה. ישראל שומרים את הימים האלה בכל שנה. לכך מצרפת הדרשה את הציווי החיובי: ״שבעת ימים מצות תאכלו״.","The Zohar applies the parable to Israel: the seven days without leaven are days of joy at the honor Israel gained by leaving another power’s bondage and entering the holy domain. Israel observes these days each year. Alongside the absence of leaven the teaching sets the positive command: “Seven days you shall eat unleavened bread.”"]]],"בשלח|יום חמישי":["qualified-daily-spans","a454cde84a8147ee362fa1c60aaf18eb2a0bea33e2f1335d1dc7f65898238e55",["a386d1ace1ec5616e868cdd12789f900bb14c408c80b4993e74b9603bd04be20","46625701e02663935a80481cb036af3dad85350539538862f9b17b8e3a2d9666","23a59e90106acdf81e838c82cff0b9bdc414ed98bbcd07a2646e9ce0a195209c"],[["רבי יהודה מלמד שכל אחד מששת הימים מקבל ברכה מן היום השביעי ומוסר אותה ביומו שלו. אין יום נותן או משאיל לחברו, ואין יום שולט ביומו של האחר. הזוהר תולה בכך את הוראת משה שלא להותיר מן עד הבוקר. בחמישה ימים נמצאת הברכה שקיבלו, ואילו ביום השישי נמצא חלק נוסף.","Rabbi Yehudah teaches that each of the six days receives blessing from the seventh and gives that blessing on its own day. One day does not give or lend to another, and no day rules over another’s time. The Zohar connects this with Moshe’s instruction not to leave any manna until morning. The first five days have the blessing they received; the sixth has an additional share."],["רבי אלעזר דורש את הלשון המיוחדת ״יום השישי״. ביום הזה המטרוניתא מתחברת (ובנוסח אחר: מזדמנת בו) כדי להכין את שולחן המלך. משום כך יש ביום הזה שני חלקים: אחד ליומו ואחד להכנות לשמחת המלך עם המטרוניתא. בליל שבת המלך והמטרוניתא שמחים ומתחברים, וששת הימים מתברכים, כל אחד בפני עצמו. הזוהר קושר לכך את עריכת השולחן בליל שבת: הברכה אינה שורה על שולחן ריק. את עונת תלמידי החכמים מערב שבת לערב שבת הוא קושר לאותו סוד של חיבור.","Rabbi Elazar interprets the distinctive wording ‘the sixth day.’ On that day the Matron is joined (a variant says that she comes on that day) in order to prepare the King’s table. That is why the day has two shares: one for itself and one for the preparations for the joy of the King with the Matron. On Shabbos night the King and the Matron rejoice and unite, and the six days are blessed, each on its own. The Zohar connects this with setting the Shabbos-night table, saying that blessing does not rest on an empty table. It links the marital union of Torah scholars from Shabbos eve to Shabbos eve to the same mystery of union."]]],"בשלח|יום ראשון":["qualified-daily-spans","9570e316f0772fcf9ce247c116c367102ad58238c7bbe825e2a3f9a15142d431",["b87e80a6ff02c7032ac250371d39352eaba58cc4ce408ec32ebc7afcb453ef49","5f99a0e8b7801be02c23ac5bbc7268db87cbd0d84ef6138ee1512c122a1ea3a0","c84d21d377d00c883067a7d1797807bd47f16b286a03e91b30c9c7705399e613"],[["מן הפסוק על ה׳ ההולך לפני ישראל ביום עובר רבי יוסי לפתיחת המזמור ״למנצח על אילת השחר״. הוא מדגיש את חביבות התורה: העוסק בה אהוב למעלה ולמטה, והקב״ה מקשיב לדבריו ואינו עוזב אותו, לא בעולם הזה ולא בעולם הבא.","From the verse about G-d going ahead of Israel by day, Rabbi Yosi turns to the psalm that opens with “the hind of the dawn.” He stresses how precious Torah is: the one who labors in Torah is beloved above and below, and G-d listens to that person’s words and does not forsake them in this world or the next."],["הזוהר קושר לימוד ביום ובלילה לשלמות השם הקדוש אצל הלומד. כשם שהיום והלילה משלימים זה את זה, כך התורה צריכה ללוות את האדם בשניהם. גם המחצית הראשונה נחשבת לילה, אך עיקר הלילה מתחיל בחצות. אז הקב״ה נכנס לגן עדן להשתעשע עם הצדיקים, ואז ראוי לאדם לקום ולעסוק בתורה. הקב״ה והצדיקים שבגן עדן מקשיבים לקולו. ב״היושבת בגנים״ הזוהר רואה את כנסת ישראל, המשבחת את הקב״ה בתורה בלילה; אשרי מי שמצטרף אליה לשבח את הקב״ה בתורה.","The Zohar links learning by day and by night to the holy Name being present in its fullness with the learner. Just as day and night complete one another, Torah should accompany a person through both. The first half still counts as night, but the principal part of the night begins at midnight. That is when G-d enters Gan Eden to delight with the righteous, and when a person should rise and study Torah. G-d and the righteous in Gan Eden listen to the learner’s voice. The Zohar reads “you who dwell in the gardens” as the Community of Israel, who praises G-d through Torah at night. Fortunate is the one who joins her in praising G-d through Torah."],["עם בוא הבוקר באה כנסת ישראל להשתעשע עם הקב״ה, והוא מושיט לה שרביט של חסד. החסד מגיע גם אל המצטרפים אליה בלילה. הזוהר מחבר את התמונה לפסוק ״יומם יצוה ה׳ חסדו ובלילה״. משום כך כנסת ישראל נקראת ״אילת השחר״.","At daybreak the Community of Israel comes to delight with G-d, and He extends a scepter of kindness to her. That kindness reaches those who joined her at night as well. The Zohar links this image to the psalm that speaks of G-d commanding His kindness by day and then mentions the night. That is why the Community of Israel is called “the hind of the dawn.”"]]],"בשלח|יום רביעי":["qualified-daily-spans","d3d270fe9055a1e9094434041df896b04f5ee773e615acef734bf8981ca54bca",["259c0778c2e1d0aa043f4d97e898a15612356f64c5bb8a9f3b18e7c64b7e39eb","ce38c9975273299ffe95764fc03e08da25e5aa86748e4ca6600d1ee6fa9a9a7f","ad8c66b6e0ab960b707209ba863c426b2d771f727a2b096c4063a602342c4b3b","ebfa14d50d668804dd8b70cb45fc25c7b102e12734c3465303009a50782caa69"],[["בעקבות הפסוק ״ה׳ ילחם לכם ואתם תחרישון״ רבי אבא פותח בדברי ישעיהו על השבת. מתוך אהבתו לישראל קירב אותם הקב״ה ונתן להם תורה ושבת. השבת היא יום של קדושה, מנוחה ושמחה; הזוהר אומר שהיא שקולה כנגד התורה כולה, והשומר אותה כאילו שמר את התורה כולה.","After the verse ‘G-d will fight for you, and you will keep silent,’ Rabbi Abba opens with Yeshayahu’s words about Shabbos. Out of love for Israel, G-d drew them close and gave them Torah and Shabbos. Shabbos is a day of holiness, rest, and joy. The Zohar says that it weighs as much as the whole Torah, so keeping Shabbos is like keeping the whole Torah."],["הזוהר קורא ״וקראת לשבת עונג״ גם כלשון הזמנה. מקבלים את השבת כאורח שמכינים לו בית ושולחן, אוכל ומשקה, מבעוד יום. העונג שייך לגוף ולנפש, לעליונים ולתחתונים. את ״לקדוש ה׳ מכובד״ מפרש הקטע על יום הכיפורים, ומתאר את שני הימים כשניים שהם אחד.","The Zohar hears an invitation in ‘call Shabbos a delight.’ One welcomes Shabbos like a guest, preparing the home and table, food and drink, before the day begins. The delight is for body and soul, for those above and below. The passage reads ‘the holy day of G-d, honored’ as referring to Yom Kippur and describes the two days as two that are one."],["הזוהר מתאר את הדיבור היוצא מן הפה כעולה ומעורר דבר למעלה, לטוב או לרע. כשם שמי שהזמין אורח נותן לו את תשומת לבו, מי ששמח בשבת אינו פונה לדיבור של חול, שלפי הזוהר פוגם ביום הקדוש. בכל יום ראוי לעורר את מה ששייך לו, ובשבת לפנות בדיבור לענייני שמים ולקדושת היום.","The Zohar describes a spoken word rising and stirring something above, for good or ill. As a host attends to the guest they invited, a person enjoying Shabbos does not turn to weekday talk, which the Zohar says impairs the holy day. Each day calls for what suits it; on Shabbos the passage directs speech to matters of Heaven and the holiness of the day."]]],"בשלח|יום שישי":["qualified-daily-spans","66d7d046f061f5b7b16e6c99f4f8621f647b8761ce8279d535bf8c94585e497b",["1c18d20fb8265e81578ad1d60a4c74831249fcb424265fb55a3af547ad20148f","03dafc91a3c690c984eeff43a18c73d249e61640a34570950dcfd2bcc8284f93","ccc757fb62d7c7205d2693cab43ee1275e93dca4b6a4076f65f53831d62efea3"],[["לפי הזוהר, בשלוש הסעודות ניכרים ישראל כבני המלך, בני היכלו ובני האמונה. הפוגם באחת מהן מראה פגם למעלה ומראה על עצמו, לפי לשון הזוהר, שאינו מבני המלך העליון, מבני היכלו או מזרע ישראל הקדוש; הזוהר מזכיר שלושה עונשים חמורים, ובהם דין גיהנם.","In the Zohar’s account, these three meals mark Israel as children of the King, of His palace, and of faith. Failing in even one meal shows a blemish above and, in the Zohar’s language, shows the person as not belonging to the children of the King above, His palace, or the holy seed of Israel. The passage warns of three severe punishments, including the judgment of Gehinnom."],["בשאר המועדים הזוהר דורש מן האדם לשמוח ולשמח את העניים. הוא מזהיר שמי ששמח לבדו ואינו נותן להם נענש בחומרה. על שבת הוא אומר שאין מטילים על מי ששמח ולא נתן לאחר את אותו עונש שמטילים בשאר המועדים. ההבחנה נשענת על ״פרש חגיכם״ ועל ״חדשיכם ומועדיכם״, שאינם מזכירים את השבת. הזוהר קושר זאת ל״ביני ובין בני ישראל״, ומלמד שבשבת, שבה שורה האמונה כולה, נותנים לאדם נשמה נוספת עליונה, שיש בה שלמות כדוגמת העולם הבא. ״שבת״ היא, בלשונו, שם של הקדוש ברוך הוא, ושם זה שלם מכל צדדיו.","At all other appointed times and festivals, the Zohar calls on a person to rejoice and bring joy to the poor. It warns of severe punishment for rejoicing alone without giving to them. On Shabbos it says that one who rejoices without giving to another does not incur the same punishment as at those appointed times and festivals. It distinguishes “the refuse of your festivals” and “your new moons and appointed times,” neither of which names Shabbos, and connects this distinction to “between Me and the children of Israel.” Because all faith is found in Shabbos, it says, a person is given an additional, higher soul, complete as in the World to Come. In the Zohar’s account, Shabbos is a Name of the Holy One, blessed be He, and that Name is complete on every side."],["רבי יוסי מסכים ומזהיר שלא להחסיר משמחת המלך הקדוש. הוא מזהה את שמחתו עם שלוש סעודות האמונה, שבהן כלולות סעודות אברהם, יצחק ויעקב. השמחה מצטרפת לשמחה, והאמונה שלמה מכל צד.","Rabbi Yosay agrees and warns against leaving the Holy King’s joy incomplete. He identifies that joy with the three meals of faith, which include the meals of Avruhum, Yeetzchuk, and Yaakoav. They are joy upon joy, faith complete on every side."]]],"בשלח|יום שלישי":["qualified-daily-spans","662322461b8a0b5f863260c5751a9082f5f018455a76fd48972acb0b5369f84b",["fc228418ffb38912991cfd35a59419df94f1f13f61d92ccb5ab6536bb84f753f","642c77a10a4c7d30d256a811e5c4af441f583b1241a984323213e601d7f437f6"],[["״ממעמקים קראתיך״ מתחיל בתפילה מעומק הלב, בלב שלם ובכוונה המחברת את הלב ואת הרצון. הזוהר שואל מה מוסיף ״ממעמקים״ על ״בכל לבי דרשתיך״. תשובתו מפנה את הכוונה אל מקור הברכות עצמו, אל עומק הבאר שממנו נובע הנהר. הנהר היוצא מעדן ממחיש את תחילת המשכת הברכה מלמעלה למטה.","‘Out of the depths I called to You’ begins with prayer from deep in the heart, with an undivided heart and with heart and will directed together. The Zohar asks what ‘out of the depths’ adds to ‘with all my heart I sought You.’ Its answer directs the person praying to the source of blessing itself, the depth of the well from which the river flows. The river flowing out of Eden pictures the beginning of blessing flowing from above to below."],["רבי חזקיה אומר שכאשר העתיק הנסתר מבקש להעניק ברכות לעולמות, הוא מכנס את הכול בעומק העליון. הבאר שואבת מאותו עומק (בנוסח אחר נזכר כאן נהר במקום באר), וממנה נמשכים וניזונים הנחלים והמעיינות. כך גם המתפלל מכוון את הלב והרצון למשוך ברכה מאותו עומק, כדי שתתקבל תפילתו וייעשה רצונו.","Rabbi Chizkiyah says that when the Hidden Ancient One wishes to bestow blessings on the worlds, He gathers all into the upper depth. The well draws from that depth (“river” in the variant) and in turn feeds the streams and springs that flow from it. In the same way, the person praying directs heart and will to draw blessing from that depth, so that the prayer will be accepted and the request fulfilled."]]],"בשלח|יום שני":["qualified-daily-spans","24830a880fce8719ade77c68af87f95f3cdc65d63fee14bf3b751b280c2e55c9",["217cf8d3c7f0309db0a692d1a2303e6e34dc8d9bd609bf2024143691db2c9ebf","9df90b2d6ad73fa4749d4852b94700bd33aed995a48f2a4adb93239a7ce53e88","1f16d81dd092e4dbbb47570c39b8846c58d9b6a73561ccb9dd1c75281abe4049","6796fc674da55fd9bfa87ee409f32639b38e129a50635601e2aa0fa93591a3af","f36053a381c50fb88603448b29456859e29fd31c4f25fd6578b6cf498f8fc28f"],[["למה נאמר שה׳ שומע אל אביונים? רבי שמעון אינו קורא זאת כאילו ה׳ אינו שומע לאחרים, אלא מסביר שהאביונים קרובים יותר למלך. הוא מביא את הפסוק על הלב הנשבר והנדכה ומוסיף דימוי: שאר בני האדם נראים לפני הקב״ה בגוף ובנפש, ואילו העני בנפש בלבד. הקב״ה קרוב לנפש יותר מלגוף.","Why does Scripture say that G-d hears the needy? Rabbi Shimon does not take it to mean that G-d hears no one else. He explains that the poor are closer to the King and cites the verse about the broken and crushed heart. He then offers another image: others appear before G-d with body and soul, but the poor person appears with the soul alone, and G-d is closer to the soul than to the body."],["עני ביישן בשכנותו של רבי ייסא לא זכה לתשומת לב. כשחלה בא אליו רבי ייסא ושמע קול האומר שנפשו פורחת בטרם הגיע זמנו, ומאשים את בני העיר שלא נמצא בהם מי שישיב את נפשו. רבי ייסא טיפל בו ורוחו שבה אליו. העני סיפר שנפשו הגיעה לפני כיסא המלך ורצתה להישאר שם, אך הקב״ה ביקש לזכות את רבי ייסא. בהכרזה נאמר שרבי ייסא עתיד לעלות ברוחו ולהיקשר באדרא קדושה שהחברים עתידים לכנס בארץ, וששלושה כיסאות הוכנו לו ולחברו. מאז החלו בני העיר להשגיח בעני.","A poor man who lived near Rabbi Yisa was too ashamed to press others, and no one looked after him. When he fell ill, Rabbi Yisa came and heard a voice saying that the man’s soul was leaving before his time and reproaching the townspeople because none had come to revive him. Rabbi Yisa helped him and his spirit returned. The man said that his soul had reached the King’s throne and had wanted to remain there, but G-d wished to grant Rabbi Yisa merit. The proclamation said that Rabbi Yisa was destined to ascend in spirit and join a sacred assembly that the companions would convene on earth, and that three seats had been prepared for him and his companion. From then on the townspeople looked after the man."],["עני אחר ביקש מרבי יצחק עזרה לו, לבניו ולבנותיו. לרבי יצחק הייתה רק חצי מעה. העני אמר שיוכל להשלים את הסכום בחצי מעה משלו, ורבי יצחק נתן לו את מחציתו. בחלום עבר רבי יצחק על שפת הים הגדול וביקשו להשליכו לתוכו. הוא ראה את רבי שמעון מושיט אליו את ידיו; העני בא, חילץ את רבי יצחק ומסר אותו לידי רבי שמעון, וכך ניצל. כשהקיץ עלה בפיו הפסוק ״אשרי משכיל אל דל ביום רעה ימלטהו ה׳״.","Another poor man asked Rabbi Yitzchak for help for himself, his sons, and his daughters. Rabbi Yitzchak had only half a ma’ah. The poor man said he could make up the amount with his own half, so Rabbi Yitzchak gave him his half. In a dream, Rabbi Yitzchak was passing along the shore of the Great Sea when some sought to throw him in. He saw Rabbi Shimon stretch out his hands toward him. The poor man came, pulled Rabbi Yitzchak away, and placed him in Rabbi Shimon’s hands, and he was saved. When he awoke, the verse came to his lips: ‘Fortunate is one who considers the poor; on a day of trouble G-d will rescue him.’"]]],"וארא|יום חמישי":["qualified-daily-spans","e98ccd019e872b75eb04fd03bb36439a3fdb58a7a5395d4adfcf6c5de1d7c639",["5387a36bf119f33f437f22f231e1a521c28741984d89ec9fc17679e374dac755","fad718916a0772e696895e077b00f6129515719247cc9b78e0c6d9aa32ae660a","d07c4a03175189ede99da849d966da292d70a45e77bc5f679dbc95ee5fe7efe4","cb7a32cdc5f49738f81044c35a02a69d78784f91ae06b2061ab4bdcf12b2417f","57993c28270bff0099f58859c83d88db79308ee3cda5e6a443ae143d196fe4c7"],[["הזוהר מתאר את הממונה על בני ישמעאל עומד לפני הקב״ה ארבע מאות שנה ושואל מדוע אין לישמעאל חלק כיצחק, אף שגם הוא נימול. התשובה מבדילה בין צורת המילה וזמנה אצל יצחק ובין זו של ישמעאל, אך הממונה מוסיף לשאול אם בכל זאת ראוי שכר למעשה. הזוהר מספר שהקב״ה הרחיק את בני ישמעאל מן הדבקות שלמעלה ונתן להם בזכות מילתם חלק למטה, בארץ הקדושה. לפי תיאורו, הם עתידים לשלוט בה זמן רב כשהיא ריקה, כנגד מילתם, המתוארת כחסרה, ולעכב את שובם של ישראל למקומם עד שתגיע זכות זו לקיצה.","The Zohar depicts the heavenly prince of the children of Yishmael standing before G-d for four hundred years and asking why Yishmael does not have a share like Yitzchak, since he too was circumcised. The answer distinguishes the manner and timing of Yitzchak’s circumcision from Yishmael’s, but the prince still asks whether the act merits a reward. The Zohar says that G-d distanced the children of Yishmael from attachment above and granted them a share below in the Holy Land on account of their circumcision. In its account they are to rule there for a long time while the land is empty, corresponding to what it describes as the incompleteness of their circumcision, and to delay Israel’s return to its place until that merit runs its course."],["בהמשך הזוהר מתאר כיצד בני ישמעאל עתידים לעורר מלחמות ובני אדום נאספים להילחם בהם, אך אומר שהארץ הקדושה לא תימסר לבני אדום. אחר כך מתואר עם מקצות הארץ שנלחם ברומי שלושה חודשים. עמים נאספים שם, ולבסוף נאספים שם כל בני אדום; אז הקב״ה מתערב נגדם. לאחר מכן הוא מסלק את בני ישמעאל מן הארץ ושובר את הכוחות שלמעלה, עד שנשאר למעלה כוחו של ישראל בלבד. את הימין הזוהר קושר לשם הקדוש ולתורה, ואומר שיש להרים את הימין מעל השמאל. לאחר מכן הזוהר מביא את ההבטחה שה׳ ייתן לעמים לשון ברורה כדי שכולם יקראו בשמו ויעבדו אותו יחד, ואת הפסוק על היום שבו יהיה ה׳ אחד ושמו אחד. אחר כך באה הברכה ״ברוך ה׳ לעולם אמן ואמן״.","The Zohar next pictures future wars stirred up by the children of Yishmael, with the children of Edom gathering to fight them, but says the Holy Land will not be handed over to Edom. It then describes a people from the ends of the earth fighting Rome for three months. Peoples gather there, and finally all the children of Edom gather there; then G-d acts against them. Afterward He removes the children of Yishmael from the land and breaks the heavenly powers until only Israel’s heavenly power remains. The Zohar connects the right hand with the holy Name and the Torah and says to raise the right hand above the left. The Zohar then cites the promise that G-d will give the peoples clear speech so that they all call on His Name and serve Him together, and the verse about the day when G-d will be one and His Name one. It closes with the blessing, ‘Blessed is G-d forever; amen and amen.’"]]],"וארא|יום ראשון":["qualified-daily-spans","fc24e32787b4782bad7603975bb0a5dbf9c5afca3d55c9194b92795b6eb79a9b",["63b60550995f600891b78e8d338ca5eabf99026e2b8163537fa487d1425330fc","4a5693d4bff2e3935d35c2b4555b1d4c986f6086257422b27f95806caeb4b16c","49bcb809f99bddd6e63de31b1ff86a3334a94cdd03a9af808e79383a857a6749"],[["רבי שמעון קורא את אזהרת איוב מפני החרב לצד החרב ״נוקמת נקם ברית״ שבספר ויקרא. הוא מציין את הכתיב ״שדין״ וקורא את החרב כמי שנפרעת מן המפר את הברית. הטעם לכך, לפי הדרשה, הוא שהמפר מנתק את התשוקה: מי שאמור לקבל אינו מקבל, ומה שאמור להינתן למקומו אינו ניתן לו, מפני שאין התעוררות כלפי אותו מקום.","Rabbi Shimon reads Job’s warning to fear the sword alongside the sword in Leviticus that exacts vengeance for the covenant. He notes the written form שדין and reads the sword as exacting punishment from one who breaks the covenant. The Zohar gives the reason: the breach cuts off desire. The one meant to receive does not receive, and nothing is passed on to its proper place, because there is no awakening toward that place."],["כנגד ההפרה, שמירת הברית מעוררת אותה כלפי מקומה ומביאה ברכה לעליונים ולתחתונים; הזוהר קושר את ההתעוררות הזאת להימצאות צדיקים בעולם. בהבטחת ארץ כנען המילה ״מגוריהם״ מציינת מגורים, והדרשה שומעת בה גם את הפחד שבקריאה ״גורו לכם״: המקום עצמו מטיל מורא בעולם. לפי הזוהר, בלי היראה הזאת לא יירא האדם מן הקב״ה בשמירת שאר מצוותיו.","By contrast, keeping the covenant awakens it toward its proper place and brings blessing above and below. The Zohar links that awakening to the presence of righteous people in the world. In the promise of Canaan, “their dwelling places” also echoes, in Hebrew, Job’s warning to fear the sword: the place itself instills fear in the world. In the Zohar’s reading, without that awe a person will not fear G-d in keeping His other commandments."],["ישראל מתעוררים מלמטה ופונים אל הקב״ה בזעקה. הזוהר שומע את המענה ב״ואזכור את בריתי״: עם הזכירה מתעוררת התשוקה לקשור את הכול בקשר אחד; כשהברית מתעוררת, הקשר המאחד עצמו מתעורר. הזוהר חוזר אל ״ואזכור את בריתי״ ומסביר את תכלית הזכירה: להתחבר עם הברית במקומה. משום כך באה ההכרזה ״לכן אמור לבני ישראל אני ה׳״.","Israel takes the first step from below and cries out to G-d. The Zohar hears the response in “I remembered My covenant”: at that remembrance, desire stirs to bind everything in one bond; when the covenant awakens, the bond that holds everything together itself awakens. The Zohar returns to “I remembered My covenant” and explains the purpose of the remembrance: to unite with the covenant in its place. This is why the verse continues, “Therefore say to the children of Israel: I am G-d.”"]]],"וארא|יום רביעי":["qualified-daily-spans","0fdf42b3451854314964783a26db6a1a94191ac7e542bc9e0f32b831a26fe0e5",["768d960339caeeab2d2184d527a7b71251dcd9f16aea21b94b9e6d2e3ebe88b2","b4816839300fbdea48fc9f7c0c2fe1f5b8395616dbc3108853eaa3fe57936981","6899b96b49bcfc4503576ae1d7ca9ec03476e727d04d361ef0b51e66309d4112"],[["הזוהר מבחין בין ״דרכים״ ל״נתיבות״ ובין ״נועם״ ל״שלום״. תחילה הוא מפרש ״דרך״ על פי ״הנותן בים דרך״: דרך פתוחה לכל. הדרכים שמן האבות נכנסות בים הגדול ונפתחות לכל עבר. הנועם יוצא מן העולם הבא ומאיר לכל המאורות, והאורות מתפשטים לכל עבר. הטוב והאור שהאבות יונקים משם הם הנקראים ״נועם״. לפי נוסח חלופי, כל המאורות מאירים מן העולם הבא.","The Zohar distinguishes ‘ways’ from ‘paths’ and ‘pleasantness’ from ‘peace.’ It begins with the way that G-d makes in the sea: a way is open to everyone. The ways that come from the patriarchs enter the Great Sea and open in every direction. ‘Pleasantness’ comes from the World to Come and illumines all the lights, and rays spread in every direction. The goodness and light the patriarchs draw from there are what the passage calls ‘pleasantness.’ A variant says that all the lights shine from the World to Come."],["בקריאה נוספת העולם הבא עצמו נקרא ״נועם״: כשהוא מתעורר, מתעוררים טוב, שמחה, אור וחירות. אפילו הנידונים בגיהינום זוכים למנוחה בשבת. בצאת השבת הזוהר קורא לעורר את השמחה העליונה כדי להינצל מן הדין המתחדש, ולומר ״ויהי נועם ה׳ אלהינו עלינו״. את ״נתיבותיה שלום״ הוא מפרש על השבילים היוצאים מלמעלה: הברית האחת, הנקראת שלום הבית, אוספת אותם ומכניסה אותם לים הגדול ומעניקה לו שלמות.","In another reading the World to Come itself is called ‘pleasantness’: when it stirs, goodness, joy, light, and freedom stir with it. Even those undergoing punishment in Gehinnom rest on Shabbos. As Shabbos ends, the Zohar calls for awakening joy from above to escape the punishment that resumes, and for saying, ‘May the pleasantness of G-d our G-d be upon us.’ The ‘paths of peace’ come from above; the single covenant, called the peace of the house, gathers them, brings them into the Great Sea, and gives it wholeness."]]],"וארא|יום שישי":["qualified-daily-spans","611b3d33ffbc3914a673b4392b0e551066c7310c4707f297e92d4f11897f22dd",["f5b3b1b06706917c18c7259d1e9d8c6fc4f3fbec307ba477cc3a410321a9cc95","e0dfaefba1b0d76f109cb6685b6305d05ff4bec6d97d7ceb21a6736eaa7097e0","a0268d3781ef85b93498b0b0ead5c7d932d0c4f24a59476f9705d20c0f11ecd3"],[["רבי אבא, ולפי נוסח אחר רב המנונא סבא, שמח בכל אחת מסעודות השבת והכריז על עניינה: על אחת אמר שהיא סעודתו הקדושה של עתיקא קדישא הנסתר מכול, ועל אחרת שהיא סעודת הקב״ה. לאחר שהשלים את סעודותיו קרא להשלים את סעודות האמונה. הלשון מציגה את השמחה וההכרזה כחלק מאופן ישיבתו בכל סעודה.","Rabbi Abba, or Rav Hamnuna Saba in the variant printed here, rejoiced in each Shabbos meal and named what it honored. Of one he said that it was the sacred meal of the Holy Ancient One, hidden from all; of another, the meal of the Holy One, blessed be He. After completing his meals he called for completing the meals of faith. The narrative shows him bringing both joy and spoken acknowledgment to the table."],["כשהיה בא לסעודה, רבי שמעון היה אומר: ״הכינו את סעודת האמונה העליונה, הכינו את סעודת המלך״, ואז היה יושב ושמח. לאחר שהשלים את הסעודה השלישית הוכרזו עליו שלוש ההבטחות מישעיהו: עונג על ה׳, רכיבה על במתי הארץ ואכילה מנחלת יעקב.","When Rabbi Shimon came to the meal, he would say, ‘Prepare the meal of higher faith; prepare the King’s meal,’ and would sit and rejoice. After he completed the third meal, the three promises from Yeshayahu were proclaimed over him: delight in G-d, riding on the heights of the earth, and eating from the inheritance of Yaakov."]]],"וארא|יום שלישי":["qualified-daily-spans","aa0b85185cc4a61b8b0bf89d6fedacc84b76aeb530791933707d2f87f32c02af",["e8df93c89cc44652fa01d16097720e92e4911d06265f8857386f3889712e36d4","7d75c8f7b859b0d1eee72326d354c4423d40194f329c09cfe54a74aff7d26154"],[["רבי חייא קם בלילה ללמוד תורה, ורבי יוסי הצעיר עמו. הוא פותח בקריאה פשוטה של הפסוק בקהלת על לחם בשמחה ויין בלב טוב: כשהאדם הולך בדרכי הקב״ה, הקב״ה מקרב אותו ונותן לו שלווה ומנוחה. שמחת הלב באכילה ובשתייה באה כאן מתוך רצונו של הקב״ה במעשי האדם.","Rabbi Chiya rises at night to study Torah with the young Rabbi Yosay. He first reads the verse in Ecclesiastes about bread eaten with joy and wine drunk with a glad heart in terms of a person’s conduct: when someone walks in G-d’s ways, G-d draws that person near and grants peace and rest. In this reading, the joy at the meal follows from G-d taking pleasure in the person’s deeds."],["הנער שואל היכן חכמת שלמה בפסוק, ומביא דבר ששמע מאביו. הלחם והשמחה שייכים לימין והיין לשמאל. שלמה מדריך את האדם לעטר את כנסת ישראל בשמחת הימין. האדם יתעטר בשמחה ואחר כך ביין של השמאל, כדי להימצא באמונת הכול. השמחה שלמה כששני הצדדים מצטרפים, ואז הברכות שורות בעולם; גם כאן התנאי הוא שהקב״ה רוצה במעשי בני האדם. רבי חייא נושק לנער ורואה בדבריו סימן שהקב״ה מבקש לעטר אותו בתורה.","The boy asks where Shlomo’s wisdom lies in the verse and recalls a teaching he heard from his father. Bread and joy belong to the right, and wine to the left. Shlomo urges a person to adorn the Assembly of Israel with the joy of the right. The person is to be adorned with joy and then with the wine of the left, so as to be found within the faith of all. Joy is complete when both sides come together, and blessings then rest upon the world. Here too, the condition is that G-d takes pleasure in people’s deeds. Rabbi Chiya kisses the boy and takes his words as a sign that G-d wishes to adorn him with Torah."]]],"וארא|יום שני":["qualified-daily-spans","79138b9dd8a2a64a96894ad2640db971ed12766bc1d1bccd3c94f04b9d8aa93a",["bfa1f9d212dac988b383a16def8a256541cdfde3bb0870dbde7f5e4c89e0a23b","b6eaa646f5670f4fd1dedf0a329b09df913ef926d43070a02f43bbbcc52b3c2d","5738478fb73fb6b49f1decc060043094af4a81c8d9af4ba2e16529c8abe9bb78","a8e3ea9ca7f4c5b7e0d75d6120a79778bd078a5b8bed8e699bbf310dbe9c19ba"],[["הפסוק מחבקוק על האבן הזועקת מן הקיר והעץ העונה לה משיב לשאלה: מי יעיד על חטא נסתר? לפי הזוהר, אבני הבית וקורותיו עשויות להעיד, והקב״ה אף עושה לפעמים שליחות בדברים כאלה. במטה אהרן נראות שתי שליחויות: הוא בלע את התנינים שלהם בעודו עץ יבש, והוא גם נעשה לפי שעה ברייה חיה.","Habakkuk’s picture of a stone crying out from the wall and a piece of wood answering it addresses a question: Who will testify to a hidden sin? In the Zohar’s reading, the stones and timbers of one’s house can testify, and G-d sometimes sends such things on a mission. Aharon’s staff serves in two ways: it swallows their serpents as dry wood, and it also becomes a living creature for a time."],["רבי אלעזר פונה אל מי ששוללים את תחיית המתים. הוא לומד מן המטה בקל וחומר: אם הקב״ה הפך לשעה את מטה העץ היבש של אהרן לברייה אחרת, בעלת רוח וגוף, כל שכן שכאשר העולם ישמח, הקב״ה יחדש את גופם של מי ששכנו בהם רוחות ונשמות קדושות, שמרו את מצוות התורה ועסקו בה יומם ולילה, וגופם נטמן בעפר.","Rabbi Elazar answers those who deny that G-d will revive the dead. He argues from the lesser case to the greater: if G-d turned Aharon’s dry wooden staff for a time into a different creature with spirit and body, then all the more will He renew those bodies when the world rejoices. Those who kept the Torah’s commandments and studied it day and night once housed holy spirits and souls in those bodies, which G-d has hidden in the dust."],["רבי חייא מדגיש שהגוף שהיה הוא שיקום: ישעיה אומר ״יחיו מתיך״, לא שייבראו. הזוהר מדמה את העצם שנותרה בעפר לשאור בעיסה: היא מתרככת, מתפשטת וממנה נבנים הגוף ואיבריו; רק אחר כך הקב״ה נותן בו רוח. רבי אלעזר מזהה את מה שמרכך את העצם: הטל שבפסוק ״כי טל אורות טלך״.","Rabbi Chiya stresses that the body that existed is the one that will rise: Yeshaya says “Your dead shall live,” not that they will be created. The Zohar compares the bone left in the dust to leaven in dough: it softens and spreads, the body and its limbs are rebuilt from it, and only then does G-d give the body spirit. Rabbi Elazar identifies what softens the bone: the dew in the verse “For Your dew is a dew of lights.”"]]],"יתרו|יום חמישי":["qualified-daily-spans","4e8df775ac5c6215b59e7b5836af3f23165f4df90dca0bedc31ccc8f2e964cd4",["9c1c47e04277e06d882285260046d8a54466adcfee70c6bfef720028793187a6","f9dc946f6a005636a741791f779a0787e0f6c87129aced11617f5a3fdaab26ab","6757b60c9738329c3fb9b9262d466358885d28eb07e4f75ab04a244c47334195"],[["מדוע הפסוק מתחיל ב״ונתתי להם״ ומסיים ב״שם עולם אתן לו״? הזוהר קושר את הבית ואת החומות למקראות אחרים. בדרשת ״יד ושם״ נמשכות נשמות קדושות מן המקום הזה, וה״יד״ מתוארת כחלק שלם. בקריאה הראשונה ״לו״ מוסב על החלק השלם, והשם אינו נכרת מדור לדור. בקריאה השנייה ״לו״ מוסב על מי שיודע את הסוד ומכוון כפי הנדרש.","Why does the verse begin with ‘I will give them’ and end with ‘I will give him an everlasting name’? The Zohar connects the house and walls with other verses. In its reading of ‘a monument and a name,’ holy souls are drawn from that place, and the monument is described as a full share. In the first reading ‘him’ points to that full share, with a name that is not cut off through the generations. In the second reading ‘him’ points to the person who knows the mystery and directs his intention accordingly."],["רבי שמעון קושר את איסור הבערת אש בשבת לכך שהדין אינו נראה ביום הזה. ההגבלה ״בכל מושבותיכם״ מבחינה בין אש במושבות ישראל לבין אש העולה לגבוה. אש המזבח, אומר הזוהר, אוכלת אש אחרת ומכניעה דין אחר. בשבת מתגלה עתיקא קדישא; הדין אינו שולט, והעליונים והתחתונים שרויים בשמחה שלמה.","Rabbi Shimon connects the prohibition of kindling fire on Shabbos with judgment not appearing on that day. ‘In all your dwellings’ distinguishes fire in Israel’s dwellings from fire offered to G-d. The Zohar says that the altar fire consumes another fire and subdues another judgment. On Shabbos the Holy Ancient One is revealed; judgment does not rule, and those above and below are in complete joy."],["הזוהר מדגיש שהכתוב אומר ״ששת ימים עשה ה׳״ ולא ״בששת ימים״. הוא קורא את הימים האלה כימים קדושים עליונים: השם הקדוש כלול בהם והם כלולים בו. החתימה עוברת ממעשה הבריאה לדבקות ישראל בה׳, שעליה נאמר ״חיים כולכם היום״.","The Zohar emphasizes that Scripture says ‘six days G-d made,’ not ‘in six days.’ It speaks of supernal holy days: the holy Name is encompassed in them and they in it. The closing line turns from creation to Israel’s attachment to G-d, citing ‘You who cleave to G-d your G-d are all alive today.’"]]],"יתרו|יום ראשון":["qualified-daily-spans","0ab9b292b0631ba350e3ed226de67e14b50b5e7f19264062e0979306c6427137",["0625808b1bad071477f2853d3e0c9b54cab81855e4b596b54dcdad8265698db4","f71fe803a302b985fadd5e9554507026b18c3c76a37a9864fbe8fa8c4274ef2b","effd1e3542c95afe7ab4c95e74c5fc19288145ce382d36a9b19eab2f6468cba1"],[["רבי יצחק שואל כיצד נתברך היום השביעי אם לא ירד בו מן. תשובת הזוהר היא שכל הברכות שלמעלה ושלמטה תלויות ביום השביעי. ממנו מתברכים ששת הימים העליונים, וכל אחד מהם נותן מזון למטה ביומו מכוח אותה ברכה. משום כך הזוהר מדריך לערוך בליל שבת שולחן בלחם ובמזון ולתקן סעודה: השולחן מתברך לששת הימים, והברכה אינה שורה על שולחן ריק.","Rabbi Yeetzchuk asks how the seventh day was blessed if no manna fell on it. The Zohar answers that all blessings above and below depend on the seventh day. The six days above draw their blessing from it, and each gives nourishment below on its own day from that blessing. The Zohar therefore urges setting the table with bread and food for the Shabbos-night meal, so the table will be blessed through the six days. Blessing does not rest on an empty table."],["רבי יצחק מוסיף שגם ביום השבת עורכים את השולחן. רבי יהודה קורא להתענג בשבת ולאכול שלוש סעודות כדי שיהיו שובע ועונג בעולם ביום הזה. רבי אבא אומר שכך מכינים ברכה לימים העליונים, המתברכים מיום השבת: יום השבת ממלא את ראש זעיר אנפין בטל היורד מעתיקא קדישא, הסתום מכול, ומזעיר אנפין מוטל הטל אל שדה התפוחים הקדושים שלוש פעמים מכניסת השבת, כדי שיתברכו כולם כאחד.","Rabbi Yeetzchuk adds that this applies during Shabbos day as well. Rabbi Yihooduh calls for delighting in Shabbos and eating three meals so there will be satisfaction and delight in the world that day. Rabbi Abba says that this prepares blessing for the days above, which are blessed from Shabbos: Shabbos fills the head of Ze’eir Anpin with dew descending from the Holy Ancient One, the most hidden of all, and from Ze’eir Anpin the dew is cast into the field of holy apples three times from the onset of Shabbos, so that all are blessed together."],["הזוהר אומר שהאמונה העליונה בעתיקא קדישא, בזעיר אנפין ובשדה התפוחים תלויה בכך שמתענגים בשלוש הפעמים האלה. הוא קורא לשמוח ולהתענג בשלוש הסעודות ומזהיר שהמחסיר אחת מהן מראה פגם למעלה ועונשו חמור. משום כך יש לערוך את השולחן שלוש פעמים מכניסת השבת.","The Zohar says that higher faith in the Holy Ancient One, Ze’eir Anpin, and the field of apples depends on taking delight on all three occasions. It calls for delight and joy at all three meals, and warns that omitting one shows a blemish above and carries severe punishment. For this reason, a person is to set the table three times from the onset of Shabbos."]]],"יתרו|יום רביעי":["qualified-daily-spans","30d39c4940c43f539e5af866af440595eae4b6fccdbf99f3fd682f96e0e78dd7",["cfdfede40303fee73b8682d1f15d5922f600cd09510c6ce2bbd713250df797c4","f40508357632251977cb083631b882c6a2392f080ba4972716914b8d91b87262","aaad60244da7520a417c50ee8d6b86746117b97f6bbbff10a052719a92aad6c2"],[["הזוהר דורש את ״סריסים״ שבפסוק ככינוי לחברים העוסקים בתורה ונמנעים מחיי אישות בששת ימי החול בציפייה לליל שבת, ולא כסירוס ממש. את ״ישמרו״ הוא קורא כלשון המתנה, כמו ״ואביו שמר את הדבר״. החברים היודעים את הסוד מזדרזים להזדווג בליל שבת, בשעה שבה מתואר זיווג המטרוניתא עם המלך. הם מכוונים את לבם לאמונה בבוראם ומתברכים בפרי בטנם באותו לילה. הזוהר דורש את ״באשר חפצתי״ על זיווג המטרוניתא וקושר אליו גם את ההחזקה בברית.","The Zohar applies the verse’s word ‘eunuchs’ figuratively to companions who study Torah and abstain from marital relations during the six weekdays as they wait for Shabbos night. It reads ‘keep’ in the sense of waiting, as in ‘his father kept the matter in mind.’ The companions who know the mystery hasten to have marital relations on Shabbos night, at the hour pictured as the Matron’s union with the King. They direct their hearts toward faith in their Maker and are blessed in their offspring that night. The Zohar reads ‘what I desire’ as the Matron’s union and links holding fast to the covenant to that same union."],["מן ההבחנה בין ״כל מלאכתך״ בששת הימים ל״שבת לה׳״ עובר הזוהר להבחנה בין מלאכת בני אדם לפעולתו של הקב״ה. לפי דרשה זו, החברים מזדווגים רק בליל שבת, שעה שאין בה מלאכת בני אדם אלא פעולת הקב״ה: זיווג המטרוניתא עם המלך, שממנו יוצאות נשמות קדושות לעולם. החברים היודעים את הסוד מתקדשים בקדושת בוראם ומכוונים את לבם; ילדיהם מתוארים כבנים קדושים שאינם סוטים לימין או לשמאל, בני המלך והמטרוניתא. הוא מתאר את העולם כמתקיים בזכותם: כשהעולם עולה בדין, הקב״ה מביט בבניו ומרחם על העולם.","The contrast between ‘all your work’ on the six days and ‘a Shabbos to G-d’ becomes a contrast between human work and G-d’s work. In this reading, the companions have marital relations only on Shabbos night, a time not of human work but of G-d’s work: the Matron’s union with the King, which brings holy souls into the world. The companions who know the mystery sanctify themselves in their Maker’s holiness and direct their hearts. Their children are described as holy children who turn neither right nor left, children of the King and the Matron. The Zohar says the world endures on their account: when the world comes up for judgment, G-d looks upon His children and has compassion on the world."]]],"יתרו|יום שישי":["qualified-daily-spans","68f3b3522d566b024181e5e1c4e25af01bccc2bbb82a625fd143700c91ba3c57",["3368de4f52e6067b850a3f4c9ad042f514d1ae836254b97d92788af305c764c7","ab8597093276e3dfbdc14f1869c9bfba213a11713fa188ce8f29b4cdf5e05888"],[["רבי יוסי מזהה את שמחת המלך הקדוש עם שלוש ״סעודות האמונה״ של שבת, ואומר: אוי למי שאינו משלים שמחה זו. סעודות אברהם, יצחק ויעקב כלולות בהן. בשבת האבות מתעטרים וכל הבנים יונקים שפע, באופן שאין בשאר המועדים. גם הנידונים בגיהינום נחים, הדינים נכנעים ואינם מתעוררים בעולם, והתורה מתעטרת. הזוהר מתאר את קול השמחה והעונג כנשמע במאתיים וחמישים עולמות.","Rabbi Yosi identifies the holy King’s joy with the three Shabbos ‘meals of faith’ and says: Woe to the person who does not complete that joy. They include the meals of Avraham, Yitzchak, and Yaakov. On Shabbos the patriarchs are crowned and all the children draw nourishment in a way not found at the other festivals. Even those under judgment in Gehinnom rest; judgments are subdued and do not stir in the world, and the Torah is crowned. The Zohar pictures the sound of joy and delight carrying through two hundred and fifty worlds."]]],"יתרו|יום שלישי":["qualified-daily-spans","e5e613f638bd165eb934efe12296777eca9020487d23346fb422b650aa7b7eea",["5849250432e2fc832bd2a3c40748039cf3dc01d46b1758eae61d6833cf8b88ef","1c18d20fb8265e81578ad1d60a4c74831249fcb424265fb55a3af547ad20148f","0588bbfcd21c9350842d756390f151d7e3cd9585c682e603e36e837fa90ea813"],[["רבי אלעזר שואל את אביו כיצד מסדרים את הסעודות. אביו קושר את סעודת ליל שבת ל״והרכבתיך על במתי ארץ״: בלילה מתברכים המטרוניתא, כל שדה התפוחים ושולחנו של האדם, ונוספת נשמה. זהו ליל שמחתה, ועל האדם לשמוח בשמחתה ולאכול את סעודתה. בסעודה השנייה ביום השבת, כנגד ״אז תתענג על ה׳״, עתיקא קדישא מתגלה, כל העולמות בשמחה ובשלמות, וזו סעודתו. הסעודה השלישית, כנגד ״והאכלתיך נחלת יעקב אביך״, היא סעודת זעיר אנפין בשלמותו, ומשלמות זו מתברכים ששת הימים. האב קורא להשלים את סעודות האמונה. הוא מייחס את האמונה העליונה הזאת לזרע ישראל הקדוש, ולא לעמים הקרויים כאן עובדי עבודה זרה, ומשום כך מביא את ״ביני ובין בני ישראל״.","Rabbi Elazar asks his father how the meals are arranged. His father links the Shabbos-night meal to “I will make you ride upon the high places of the earth.” That night the Matron, the whole field of apples, and a person’s table are blessed, and an additional soul is given. This is the night of her joy; a person is to rejoice in her joy and eat her meal. At the second meal, on Shabbos day, “Then you shall delight in G-d” points to the revelation of the Holy Ancient One: all worlds are in joy and fullness, and the meal is his. The third meal, “I will feed you the inheritance of Yaakoav your father,” is the meal of Ze’eir Anpin in his fullness, and the six days are blessed from that fullness. His father calls for completing these meals of faith. He ascribes this higher faith to the holy seed of Israel, not to the nations the passage calls idol worshippers, and for this reason quotes “between Me and the children of Israel.”"],["בסעודות האלה ניכרים ישראל כבני המלך, כבני היכלו וכבני האמונה. הפוגם באחת מראה פגם למעלה, ומראה על עצמו שאינו מבני המלך העליון, מבני היכלו או מזרע ישראל הקדוש. הזוהר מזהיר כאן מפני עונש חמור, ומזכיר את דין גיהנם.","These meals mark Israel as children of the King, of His palace, and of faith. Failing in even one shows a blemish above and shows the person as not belonging to the higher King’s children, His palace, or the holy seed of Israel. The passage warns of severe punishment and names the judgment of Gehinnom."],["בשאר המועדים על האדם לשמוח ולשמח את העניים; מי ששמח לבדו ואינו נותן להם נענש בחומרה. על כך מביא הזוהר את ״פרש חגיכם״. הזוהר מדגיש שבשבת אין מטילים על מי ששמח ולא נתן לאחר את אותו עונש של שאר המועדים. הוא חוזר על ״פרש חגיכם״ ומביא את ״חדשיכם ומועדיכם שנאה נפשי״: הכתובים מדברים על המועדים, ואינם מזכירים את השבת. לכך הוא קושר את ״ביני ובין בני ישראל״.","On the other festivals a person is to rejoice and bring joy to the poor; one who rejoices alone and gives them nothing is severely punished. For that case, the Zohar cites “the refuse of your festivals.” The Zohar distinguishes Shabbos: one who rejoices without giving to another does not incur the same punishment as on the other festivals. It returns to “the refuse of your festivals” and cites “My soul hates your new moons and appointed times”: these verses speak of festivals without naming Shabbos. The passage connects this distinction to “between Me and the children of Israel.”"]]],"יתרו|יום שני":["qualified-daily-spans","b765ca24b331945fd8585428d278942021106722a9d11557ccf3040944a78df6",["9af70556b6f1c832912cf5bd6df1c220912f6d757e47849e0efe051c7231a524","f5b3b1b06706917c18c7259d1e9d8c6fc4f3fbec307ba477cc3a410321a9cc95","e0dfaefba1b0d76f109cb6685b6305d05ff4bec6d97d7ceb21a6736eaa7097e0","8d73592e277a452f5e9e792c3babe127b9b1486cad405a7cb2c4f9684f21725a"],[["רבי שמעון קורא להתענג ולשמוח בכל אחת משלוש הסעודות, ומנמק זאת באמונה שלמה. הוא קושר את שלושת חלקי הפסוק בישעיהו לסעודות: ״אז תתענג על ה׳״ כנגד עתיקא קדישא; ״והרכבתיך על במתי ארץ״ כנגד שדה התפוחים הקדושים; ו״והאכלתיך נחלת יעקב אביך״ כנגד השלמות שבזעיר אנפין. הזוהר אומר שהשבת נכבדת מכל שאר הזמנים והחגים מפני שהכול נמצא בה, ואינו נמצא כך בשאר הזמנים והחגים. רבי חייא קושר לכך את שלוש הופעותיו של היום השביעי בבראשית: כילוי המלאכה, השביתה והברכה.","Rabbi Shimon calls for delight and joy in each of the three Shabbos meals, grounding this in complete faith. He pairs the three parts of the verse in Isaiah with the meals: “Then you shall delight in G-d” corresponds to the Holy Ancient One; “I will make you ride upon the high places of the earth” to the field of holy apples; and “I will feed you the inheritance of Yaakoav your father” to the fullness of Ze’eir Anpin. The Zohar says that Shabbos is honored above all other times and festivals because all is found in it and is not found in the same way at the other appointed times and festivals. Rabbi Chiya connects this to three mentions of the seventh day in Genesis: the work’s completion, the rest, and the blessing."],["רבי אבא — ובנוסח אחר רב המנונא סבא — שמח בכל סעודת שבת. הוא כינה סעודה אחת סעודתו הקדושה של עתיקא קדישא, הסתום מכול, ואחרת סעודתו של הקדוש ברוך הוא; כך נהג בכל הסעודות. בסיום סעודותיו קרא להשלים את סעודות האמונה.","Rabbi Abba—or Rav Hamnuna Saba in an alternate reading—rejoiced at each Shabbos meal. He called one the holy meal of the Holy Ancient One, the most hidden of all, and another the meal of the Holy One, blessed be He. He did this at each meal. When he finished his meals, he called for completing the meals of faith."],["רבי שמעון קרא להכין את סעודת האמונה העליונה ואת סעודת המלך, וישב ושמח. לאחר שהשלים את הסעודה השלישית, הכריזו עליו את שלושת חלקי הפסוק בישעיהו.","Rabbi Shimon called for preparing the meal of higher faith, the King’s meal, and sat and rejoiced. When he finished the third meal, the three parts of the verse in Isaiah were proclaimed over him."]]],"משפטים|יום ראשון":["qualified-daily-spans","07f1c0c7897942f0df54d3efd75e166aeda562bf9f3d470442a66ba6e6fe35aa",["4b94ab33c0eee71e94fe090c2dacca1eafeb6d7b6adbe9c1d2a813d441956fc9","469f8c62f72cd33a2185f45d834c85ffbfe6b38d77767a20e2c412da7ed6f426","5d9f43b12dbb148b235eee073c6a1f5622701323d8abfd171e6227fbef53eeb1"],[["מפני שישראל נקראים קודש, הזוהר אומר שאסור לקרוא לחבר בשם גנאי או לתת לו כינוי מבזה. הוא קושר זאת ל״נצור לשונך מרע״, ואומר שדיבור רע מביא רעות לעולם. רבי יוסי מוסיף שמי שמייחס לזולתו גנאי שאינו בו נתפס בעצמו במה שאין בו. לפי המאמר המובא בהמשך, הקורא לחברו ״רשע״ מורידים אותו לגיהינום; המאמר מתיר לקרוא כך למי שמעיזים פנים כלפי התורה.","Because Israel is called holy, the Zohar says one must not call another person by a degrading name or give them an insulting nickname. It connects this with ‘Guard your tongue from evil,’ saying that evil speech brings evils into the world. Rabbi Yosi adds that one who falsely ascribes a fault to another is held to account for what is not in him. The teaching quoted next says that one who calls another person ‘wicked’ is brought down to Gehinnom; it permits calling those brazen toward the Torah ‘wicked.’"],["כשרבי ייסא עבר ליד אדם שקילל את חברו, אמר לו ״כרשע עשית״. הוא הסביר לרבי יהודה שדבריו של האיש נשמעו כדברי רשע, אבל לא אמר שהאיש עצמו רשע. רבי אלעזר קובע שרבי ייסא לא התחייב על כך, ומביא את ״כאויב״ ואת ״כאלמנה״ מאיכה: הדימוי אינו זהות, ו״כאלמנה״ הוא דימוי לאשה שבעלה מעבר לים והיא מצפה לו. רבי חייא מביא את ״כמראה אדם״ ביחזקאל כדוגמה העיקרית; רבי יצחק מביא את ״כתפוח״ בשיר השירים ומצביע על גווניו.","When Rabbi Yisa passed by a man who cursed another, he told him, ‘You acted like a wicked man.’ He explained to Rabbi Yehuda that the man’s words sounded like those of a wicked man, but that he had not called the man himself wicked. Rabbi Elazar rules that Rabbi Yisa incurred no liability and cites ‘like an enemy’ and ‘like a widow’ from Eicha: likeness is not identity. Here ‘like a widow’ pictures a woman waiting for her husband who is overseas. Rabbi Chiya cites ‘like the appearance of a human’ in Yechezkel as the key example; Rabbi Yitzchak cites ‘like an apple tree’ in Shir HaShirim and points to its colors."]]],"משפטים|יום רביעי":["shimos-original","66c1ad9f61f6abe73df393b6e85639b6fe0e505f071b50d354c331a4e001b86f",["7a8d34ac345b17b59cf9faad61f723594f93a668b9796121eeb775c7b93f978e","258b7f50f784fbf62f8a1c5832be7d339e67971a51a2230927929d4e47ea1db4","43424912f6ea0f859ce98bdd351165f69618f1d2d7ccfb640cd00b4e3ab9232d","642cd35e302f94a14baf2585c25de1f5083666a00aac2a2898716de4b5ac6849"],[["הקטע פותח בפסוקים שקוראים לישראל עם סגולה, עם קדוש ובנים. כנגד הקדושה הזאת מתאר הזוהר את אכילת בשר וחלב יחד — באותה שעה או באותה סעודה — כמעשה המעורר דינים. הוא קושר את הטומאה המתוארת כאן לכתיב החסר של ״ונטמתם בם״ ומעמיד מולה את ״והתקדשתם והייתם קדושים״.","The passage opens with verses that call Israel a treasured people, a holy people, and children of G-d. Against that holiness, the Zohar depicts eating meat and milk at the same time or in the same meal as an act that awakens judgments. It links the impurity described here to the missing alef in the written form of 'you will become impure through them,' and sets it against the call to sanctify oneself and be holy."],["רבי ייסא שואל על עוף בגבינה או בחלב. רבי שמעון משיב שהדבר אסור, ומזהיר שלא לפתוח אפילו פתח לכוחות המזיקים. הוא משווה את ההרחקה להרחקת נזיר מן הכרם. זו הדרך שבה הזוהר מסביר את ההרחקה בקטע הזה; אין כאן מדריך לפסיקת הלכה למעשה.","Rabbi Yisa asks about poultry with cheese or milk. Rabbi Shimon answers that it is forbidden and warns not to give harmful forces even an opening. He compares this precaution to keeping a nazir away from a vineyard. That is the passage's explanation of the safeguard, not a guide to practical rulings."]]],"משפטים|יום שלישי":["qualified-daily-spans","b8089965766a759e169c1570dc3c43c5c6d2de0ca641ec596e9b834a8bbafdeb",["04892d952d234d2fe1bb5d6d747351c149141fbab94132c0bff26488103da7ac","f44ed5be482b6841de2056ad456df13bd4ddeacc3d21aa4589d7c58f0e7f861f","b18b27b3f10a10b6605d6a8ce0bf432174da3f6c46082c55f95e8b9660c5f91b","6e8f333c92cdcc30e1633120689c96c369545e3f1cb14f594e0ac7f0acaf444a","6bc65cdf43abcd7431cfc40ec19196b07612b612fc7094499aa0c7b0ee5bbdfc","724ad88938258bec40cc73189d122e7fcd7c111d2d4741b96dc7b32fcaa9a4fd"],[["רבי יהודה פותח בפסוקים שאמר דוד ברוח הקודש. האזהרות המרובות בתורה הן לטובת האדם, כדי שישמור את מצוותיה. מי ששומר את דרכיה ועוסק בה כאילו עוסק בשם הקדוש: התורה כולה היא שם קדוש אחד, הכולל את כל השמות. גריעת אות נחשבת כפגם בשם; הזוהר קושר לכך את האיסור להוסיף על התורה או לגרוע ממנה.","Rabbi Yehudah opens with verses spoken by Dovid through Divine inspiration. Torah’s repeated warnings are for a person’s benefit, so that they will keep its commandments. To follow Torah’s ways and study it is like engaging with the holy Name: all of Torah is one holy Name that encompasses all the Names. Removing one letter is likened to damaging that Name. The Zohar connects this to the prohibition on adding to or subtracting from Torah."],["רבי חייא מפרש כאן את ״ושם אלהים אחרים״ על העיסוק בספרים שאינם מצד התורה. הוא קורא את ״לא ישמע על פיך״ כאזהרה אף מהזכרתם ומלימוד טעם מהם, וכל שכן שאין ללמוד מהם טעם בתורה.","Rabbi Chiya reads “the name of other gods” here as referring to engagement with books that do not come from the side of Torah. He reads “Let it not be heard on your lips” as a warning even against mentioning them or learning an explanation from them, all the more so when it comes to drawing an explanation of Torah from them."],["רבי יהודה שואל מדוע השמירה על חג המצות באה מיד אחרי האיסור להזכיר את שם אלהים אחרים. לדבריו, מי שאינו שומר את החג כאילו אינו שומר את האמונה בה׳, מפני שהאמונה קשורה בו. רבי יצחק מרחיב זאת לשאר הזמנים והחגים: כולם קשורים בשם הקדוש העליון. כך הוא מסביר את ״שלש פעמים בשנה״, שהאמונה תלויה בהן.","Rabbi Yehudah asks why the command to keep the Festival of Unleavened Bread follows the warning about the name of other gods. In his reading, failing to keep that festival is like failing to guard faith in G-d, because faith is bound up with it. Rabbi Yitzchok extends this to the other appointed times and festivals: all are bound to the holy Name above. He explains “three times a year” by saying that faith depends on the three pilgrimage festivals."],["רבי אלעזר מפרש ״יראה כל זכורך״ כפשוטו, על כל הזכרים. הוא מסביר שהם מקבלים ברכה ממקור הנחל, ולומד מכאן שעל כל בן ישראל שנימול להיראות לפני המלך הקדוש כדי לקבל ברכה ממעיינות הנחל. הקטע מביא את ״כברכת ה׳ אלהיך אשר נתן לך״.","Rabbi Elazar takes “all your males shall appear” literally. He says they receive blessing from the wellspring of the river, and teaches that every circumcised Israelite is to appear before the holy King to receive blessing from the river’s springs. The selected reading cites “according to the blessing of G-d your G-d which He has given you.”"]]],"משפטים|יום שני":["qualified-daily-spans","a556466e9769fd7e8b28d5759470314a3f0d78c06f59eef1fb09b18a1388caf6",["d5c638562f7a4a40245693b0c7222c6388f3f508df11bffd56faefcb617b71e6","ddca54a53d0be4e473b3d41991f032518e81516fee577cf631ce1ef22199af19","d6cf27916390d1b32944d71d4c9562f89c63bde45d7d1bce184f44972fff6576"],[["רבי אבא מדגיש שהקב״ה קרא לישראל ״קודש״ ממש, ולא רק ״כקודש״. הוא לומד זאת מן הפסוק ״קודש ישראל לה׳״, ומשום קדושה זו כל מי שאוכל את ישראל נושא באשמה.","Rabbi Abba stresses that G-d calls Israel holy, rather than merely likening Israel to something holy. He reads this in “Israel is holy to G-d”; because of that holiness, all who devour Israel incur guilt."],["רבי יוסי שואל מדוע ניתנו הדינים אחרי עשרת הדיברות. התורה ניתנה מצד הגבורה, ולכן הקב״ה ביקש להשכין שלום בין ישראל כדי שהתורה תהיה שמורה מכל צדדיה. רבי אבא אומר בשם רבי יצחק שהעולם אינו עומד בלי דין: בדין נברא ובדין הוא מתקיים.","Rabbi Yosay asks why the laws were given after the Ten Commandments. Torah was given from the side of might, so G-d sought to establish peace among Israel so that Torah would be guarded on every side. Rabbi Abba reports in Rabbi Yitzchok’s name that the world cannot stand without judgment: it was created through judgment and is sustained through it."],["רבי אבא שואל אם ״דינו לבקר משפט״ מגביל את הדין לבוקר. הוא מסביר שהדיינים צריכים לדון לפני שיאכלו וישתו, וקורא כך את האזהרה ״לא תאכלו על הדם״. מי שדן לאחר אכילה ושתייה אינו דיין אמת: אפילו בדיני ממונות, נחשב הדבר כאילו פסק שדמו של אדם מגיע לאחר, שהרי בפועל הוא מעביר את ממונו של אותו אדם לאחר; קל וחומר שעל הדיינים להיזהר בדיני נפשות. הקטע נחתם בפסוק על החסד, המשפט והצדקה שבהם ה׳ חפץ.","Rabbi Abba asks whether “Judge justly in the morning” limits judgment to the morning. He explains that judges should render judgment before they eat or drink, reading “Do not eat over the blood” as a warning to them. A judge who renders judgment after eating and drinking is not a true judge. Even in a monetary case, it is as though the judge had declared one person’s very blood owed to another, since the judge actually awards the first person’s money to the other; all the more reason for judges to take care in capital cases. The reading closes with the verse about the kindness, justice and righteousness in which G-d delights."]]],"פקודי|יום חמישי":["qualified-daily-spans","8424bf05eb4215e602cfdf812655ac29b5fce25db50ba6d6d811476accd1172f",["8424bf05eb4215e602cfdf812655ac29b5fce25db50ba6d6d811476accd1172f"],[["בהמשך לדיון בווידוי ובקרבן, הזוהר אומר שכל הקרבן שייך לצד הקדושה; לצד האחר ניתן רק חלק החטאים שעליהם התוודה האדם. מכאן הוא עובר לשלמות התפילה: מחשבה, רצון הלב, קול ומילה בפה נקשרים זה בזה. יחד הם נעשים מרכבה אחת, והם עצמם ארבעת התומכים שעליהם נשענת השכינה.","Continuing the discussion of confession and offerings, the Zohar says that the whole offering belongs to the holy side; only the confessed wrongs are assigned to the Other Side. It then describes what makes prayer whole: thought, the heart’s intention, voice, and spoken word are bound together. In the Zohar’s image, together they become a single chariot, and they are themselves the four supports on which the Divine Presence rests."]]],"פקודי|יום רביעי":["qualified-daily-spans","a40bf8aba3425e27e93550c18b3a6390c8a4390eaff5c092a5cb97419baafe9f",["917d53324839d638d2f32e9e43c0155776532cbb389efd6377ba4fe2570b86d7","9f4859eb44bd2f484cd1b001088fb0ab3c66ae2c9e3312b5522d1f92162b2a0c"],[["לאחר סיום התפילה עומד המתפלל להתוודות, כדי שלא לתת למקטרג פתח. הזוהר קושר בין כוונת התפילה ובין ההודאה בחטאים. הוא קורא את חלוקת המנות בפסוק ״ותתן טרף לביתה וחק לנערותיה״ כרמז לכך שגם לצד האחר ניתן חלק נפרד: החטאים שעליהם התוודה האדם.","When prayer ends, the person stands to confess, leaving the accuser no opening. The Zohar ties focused prayer to admitting one's wrongs. It reads the distribution of portions in Mishlai as a hint that the Other Side receives a separate portion: the wrongs the person has confessed."],["השעיר שעליו מתוודים בתורה מדגים את אותה חלוקה: הוא נושא את העוונות שהאדם מודה בהם. לפי הזוהר, החוזר על מעשיו הקודמים כאילו נוטל את העוונות בחזרה ופותח שוב פתח לקטרוג. בסוף הקטע הזוהר חוזר לווידוי ולחלוקת החלקים: האדם מתוודה על חטאיו על הקרבן כדי שיינתן החלק למי שהוא מיועד לו.","The goat over which confession is made in the Torah illustrates the same division: it bears the wrongs that have been confessed. In the Zohar’s image, a person who returns to those deeds takes the wrongs back and allows the accusation to return. At the end, the Zohar returns to confession and allotment: a person confesses their wrongs over the offering so that the allotted share goes to its proper recipient."]]],"פקודי|יום שישי":["qualified-daily-spans","2409fa5710d6040e52a9b5cac18e0e40f160f14490b633afcc7b203dad957936",["f9dc946f6a005636a741791f779a0787e0f6c87129aced11617f5a3fdaab26ab","6757b60c9738329c3fb9b9262d466358885d28eb07e4f75ab04a244c47334195"],[["בנוסח החלופי המוצג כאן, רבי שמעון קורא את איסור הבערת האש ״בכל מושבותיכם״ על רקע השבת כיום שאין הדין שולט בו. הוא מבדיל בין אש במושבות לאש המזבח, המתוארת כמכניעה אש אחרת. הקטע הבא מבחין בין ״ששת ימים״ ל״בששת ימים״ וקושר את הימים העליונים לשם הקדוש. הוא מסיים בפסוק הקושר דבקות בה׳ לחיים.","In the alternate recension shown here, Rabbi Shimon reads the ban on kindling fire 'in all your dwelling places' against the Shabbos theme that judgment does not rule that day. He distinguishes fire in people's dwellings from the altar fire, pictured as subduing another fire. The next paragraph notices that Scripture says 'six days,' not 'in six days,' and connects the days above to the holy Name. It closes with the verse that links cleaving to G-d with life."]]],"פקודי|יום שני":["qualified-daily-spans","cf728fce4f475c188248c7b57d1f83511918bf8871f08a92d488407d77c26270",["40cf6130c46a7662dc5a44e67746af61e5dc2cb376117b683910e8103a3cdc6e","6abb73511900fdd1d8dfcfaf43e7d7291e632b0724c8173f661b3a49b22fbaea","5bf0360ea1975c9ac384d739c18753fed6281cadd6748c8e369f4ed84236dd6f","614ff1ca4623198a048db14b7d5fb62cf5734e4dfe5986e7aec366e11252cf24"],[["הזוהר מתאר מקום בתוך ההיכל ובו ארבעה פתחים, ועשרה ממונים בכל פתח. בין מעשי הדיבור שעליהם הם מגיבים נמצא המעבר מדיבור שלא לצורך לדברי תורה באותו הפה. בתמונת ההיכל, כל עוד האדם לא שב, תפילתו אינה נכנסת; לאחר תשובתו הממונים מתירים את הנידוי ותפילתו שבה להיכנס.","The Zohar pictures a place within the palace with four entrances, each with ten appointed guardians. One offense they respond to is using the same mouth first for needless speech and then for words of Torah. In the palace image, a person’s prayer remains shut out until the person repents. The guardians then lift the ban and the prayer can enter again."],["הזוהר קורא את ״תא הרצים״ שבספר מלכים ואת הרצים שבמגילת אסתר כתמונות של כוחות מנוגדים הממהרים לפעול. כך הוא מציב זו מול זו את שושן הנבוכה ואת שושן השמחה. לבסוף הכוחות המגינים מתלכדים למגן אחד, והזוהר מצביע על ההבטחה לאברהם: ״אנכי מגן לך״.","The Zohar brings together the guards' chamber in Melachim and the couriers in the Book of Esther as images of opposing forces racing to act. It sets bewildered Shushan against rejoicing Shushan. The protecting forces finally become a single shield, recalling G-d's promise to Avraham: 'I am a shield for you.'"]]],"שמות|יום חמישי":["qualified-daily-spans","d4fd76827c54393654d7df3c06c51100549216a44093ffd2a8e001f940145ee6",["b7edaf694bb5c4d1aa3d01d68c66672d4dfa4ab5a2826814823e5191e7ff39b4","2d8de98aa7f85722ffe2b05d74379a480213295d63f47098d646c9e718e723ee","4ec8bf02a2654702e9f9f480a42fb6904602745d59c474e68ae6ae5f32248e84","bf189855c9f3b98f4800dd34b8f19e1c0c966c357f9474b6ae4d7f8865ad83f7","cd3df3c9457544402d2ac72b41952c673845160e9e9e3547d4448c11e51d660e"],[["מן הפסוק על משה הרועה את צאן חותנו עובר הזוהר ל״ה׳ רועי לא אחסר״. רועה טוב מביא את הצאן למרעה ולמים, מרחיק אותו מן הגזל ומחזיק שבט כדי שלא יסטה. כך מתוארת הנהגת ה׳ את ישראל: דאגה לצורכיהם והולכה בדרך ישרה, בצדק ובמשפט.","From Moshe tending his father-in-law’s flock, the Zohar turns to ‘G-d is my shepherd; I shall not lack.’ A good shepherd leads the flock to pasture and water, keeps it from grazing on what belongs to others, and holds a staff to keep it from straying. So the passage pictures G-d’s shepherding of Israel: providing what the flock needs and leading it straight, with justice."],["רועה היודע לנהל את צאנו בחוכמה מוכן לקבל עול מלכות שמים. דוד רעה את צאנו כדין וכשורה, ולכן הקב״ה עשהו למלך על ישראל. ישראל נמשלו לצאן: כשם שהמקריב צאן על המזבח זוכה לחיי העולם הבא, כך זוכה מי שמנהיג את ישראל כדין וכשורה. כשם שהרועה נושא את הטלאים שלא יתייגעו, כך על המנהיג לנהוג בישראל ברחמים ולא באכזריות. וכשם שרועה טוב מציל את צאנו מטורפים, מנהיג טוב מציל את ישראל מעובדי אלילים ומן הדין של מטה ושל מעלה, ומדריכם לחיי העולם הבא.","A shepherd wise in tending his flock is ready to accept the yoke of Heaven’s kingship. David tended his flock as he should, and for that reason G-d made him king over Israel. Israel is compared to a flock: just as the one who offers sheep on the altar merits life in the World to Come, so does one who leads Israel justly. A shepherd carries the lambs so they do not tire; likewise, a leader should govern Israel with compassion, not cruelty. Just as a good shepherd saves the flock from predators, a good leader saves Israel from idolaters and from judgment below and above, and guides them toward life in the World to Come."],["החתימה חוזרת למשה כרועה נאמן. הוא נהג בצאן לפי מה שהיה ראוי לכל סוג, והקב״ה ראה שהוא ראוי להנהיג גם את ישראל באותה דרך. הכתוב אומר ״צאן יתרו״, והזוהר מדגיש שלא היה זה צאנו של משה עצמו.","The ending returns to Moshe as a faithful shepherd. He gave different members of the flock the care each needed, and G-d saw that he was fit to shepherd Israel with the same discernment. The verse calls it “Yisro’s flock”; the Zohar points out that it was not Moshe’s own."]]],"שמות|יום ראשון":["qualified-daily-spans","b6cd56f1a42c73eb8e957d5f15a06323729bc044feca631c9c6966c3f478e1ee",["2b71abb334f9e1938ee73a35e565618cb34a8982d0a21472caeeee00353737ab","a471226010777370281221be25e3ed1d22e8387cd6d6c4bec1317a61ad777bb6","9580011928474b7aeda7b672eaf2926e58b84d57adbecf7426b1cf463fb66dd1","8d5b592f7491088edbd3b04c71f90f4cac8136f569b7ded09fb22b109afbb63c"],[["הזוהר פותח בשלושה מעשים שלדבריו דוחים את השכינה, עד שבני אדם זועקים וקולם אינו נשמע. בקריאה שלפנינו נידונים שני הראשונים. בראשון הוא מתאר איש המקיים יחסים עם אישה בטומאת נידתה, בעקבות הכתוב ״ותהי נדתה עליו״. לפי התיאור, האיש והמתקרבים אליו נטמאים, והוולד שנוצר באותה שעה נשאר בטומאה כל ימיו. בשני הוא דן בקיום יחסים עם מי שהכתוב מכנה ״בת אל נכר״, ומתאר זאת כהכנסת הברית הקדושה לרשות אחרת. הזוהר אומר שהברית מקיימת את השם הקדוש והיא סוד האמונה.","The Zohar opens with three acts that, in its account, drive away the Divine Presence, so that people cry out and are not heard. This day’s reading discusses the first two. The first is a man having relations with a woman during her menstrual impurity, in light of the verse “her menstrual impurity shall be upon him.” In the Zohar’s account, the man and those who come close to him become impure, and an offspring conceived in that act remains impure for life. The second is having relations with someone Scripture calls “the daughter of a foreign god,” which the Zohar depicts as bringing the holy covenant into another domain. It describes the covenant as sustaining the holy Name and as the mystery of faith."],["במעשה בעל פעור הזוהר מדגיש שמנהיגים שידעו ולא מחו נענשו תחילה. רבי אבא קורא את ״נגד השמש״ כרמז לברית. בדרשתו על ״כי שמש ומגן ה׳ אלהים״ השמש והַמגן מציירים שתי פעולות של הברית: היא מאירה את גופו של האדם ומגינה על השומר אותה.","In the episode of Baal Peor, the Zohar stresses that leaders who knew and did not protest were punished first. Rabbi Abba reads ‘before the sun’ as an allusion to the covenant. In his reading of ‘for G-d is a sun and a shield,’ the sun and shield picture two effects of the covenant: it illuminates a person's body and protects the one who keeps it."],["הזוהר אומר שבכל דור מנהיגים שיודעים על הפגיעה בברית ואינם פועלים נגדה נושאים באחריות. הוא קושר את הפגיעה בברית ללשון הקנאה שבאיסור לעבוד אלוהים אחרים, ומדמה את הברית החקוקה בבשר לחותם המלך: הבוגד בחותם בוגד במלך עצמו. בסיום הוא מזהיר שלמפר את הברית אין חלק באלוהי ישראל, אלא בכוחה של תשובה מתמדת.","The Zohar says that in every generation, leaders who know of a breach of the covenant and do not act against it are held accountable. It links the breach to the language of Divine jealousy in the prohibition against serving other gods. It compares the covenant impressed in the flesh to a king’s seal: betraying the seal betrays the king himself. It closes by warning that one who betrays the covenant has no share in the G-d of Israel except through the power of continual repentance."]]],"שמות|יום רביעי":["qualified-daily-spans","601e5819bedfc1cc9ddd8bf844ea74ab135fcbed03e71361c8cf51022a7ae7d1",["2c332d01c0a06948c2b8edc13cb38eee909de47f8e39769d8fa0400b41d8a524","600d41af2396989f67c41f1f6f00259591f5a1923a2b14ea5810c8bda68b25f2","2004638db90034425a523e614cd8d89495b0514758a26436d39f960d50280e12","0b2a0377ff6eb96ea1d050446c872efda39abcbd97166021e10cf1d5213e8cb0","043ea0cbca37ddc625cb19c814967f708ddfbbe7026e5ba5d17e1419c3ec08d4"],[["הזוהר קורא את ״הרועה בשושנים״ כתיאור הנהגת העולם. השושן האדום נעשה לבן וריחו נשאר; כך גם הפסוק מדמה את הלבנת החטאים לשלג. הקרבן ניתן באש האדומה, והדם נזרק סביב המזבח, ואילו העשן עולה לבן. המעבר מאדום ללבן ממחיש את הפיכת מידת הדין למידת הרחמים.","The Zohar reads ‘who tends among the lilies’ as a description of how G-d governs the world. The red flower turns white but keeps its fragrance, and Scripture likewise pictures scarlet sins becoming white as snow. The offering is placed in the red fire, and blood is dashed around the altar, while the smoke rises white. The change from red to white pictures the turning of judgment into compassion."],["הזוהר מבחין בין האודם הנדרש מצד הדין ובין הריח העולה מן האדום ומן הלבן כאחד. את פציעת נביאי הבעל הוא מביא כדוגמה לניסיונם להשיג את מבוקשם מצד הדין באמצעות הדם. בקרבן ובקטורת שני הגוונים מצטרפים: הלבונה לבנה ומר דרור אדום, והפסוק מצרף חלב ודם.","The Zohar distinguishes the red required on the side of judgment from the fragrance that rises from both red and white. It brings the prophets of Baal cutting themselves as an example of their attempt to get what they wanted from judgment through blood. Both colors contribute to the fragrance of the offering and the incense: frankincense is white and myrrh is red, and the cited verse pairs the fat and the blood."],["הדיון מעביר את דימוי הקרבן אל התענית והתפילה. חלבו ודמו של המתענה נמשלים לקרבן, והחום הנלווה לחולשת הגוף נמשל לאש המזבח. רבי אלעזר מבקש שהריח העולה מפיו יהיה כריח הקרבן באש המזבח, ושה׳ יקבל ברצון את רבי אלעזר עצמו. הזוהר מתאר תפילה המכפרת במקום הקרבן, בתנאי שהמתפלל יכוון להקבלה לקרבן שתוארה כאן.","The passage carries the image of the offering into fasting and prayer. The fasting person’s fat and blood are likened to the offering, and the heat that accompanies bodily weakness to the altar fire. Rabbi Elazar asks that the fragrance rising from his mouth be like that of the offering on the altar fire, and that G-d accept him. The Zohar presents prayer as bringing atonement in place of sacrifice, provided the person praying keeps in mind the parallel with sacrifice described here."]]],"שמות|יום שישי":["qualified-daily-spans","ac82b618c096231936e92cb2cc194c6cece8781ef044894e864873622c3ca304",["ac82b618c096231936e92cb2cc194c6cece8781ef044894e864873622c3ca304"],[["רבי שמעון קושר את שלוש סעודות השבת לשלוש ההבטחות שבפסוק מישעיהו: ״אז תתענג על ה׳״ לעתיקא קדישא, ״והרכבתיך על במתי ארץ״ לשדה התפוחים הקדושים, ו״והאכלתיך נחלת יעקב אביך״ לשלמות שבזעיר אנפין. לדבריו, יש להשלים את שלוש הסעודות כנגד שלושת ההיבטים האלה. כשאדם משלים אותן, יוצא קול ומכריז עליו את ההבטחות האלה. הוא מדגיש עונג ושמחה בכל סעודה, וקורא לכך אמונה שלמה. הוא מסביר שבשבת נמצאים שלושת ההיבטים יחד, בשונה משאר המועדים. רבי חייא מסביר שמפני ששלושתם נמצאים בשבת, היום השביעי נזכר שלוש פעמים בבראשית, בלשונות השלמת המלאכה, השביתה והברכה.","Rabbi Shimon connects the three Shabbos meals to the three promises in the verse from Yeshayahu: delight in G-d corresponds to the Holy Ancient One; riding on the heights of the earth to the Field of Holy Apples; and eating the inheritance of Yaakov to the completeness attained in Ze’ir Anpin. He says to complete the three meals corresponding to these three aspects. When someone completes them, a voice proclaims these promises over that person. He emphasizes delight and joy at each meal and calls this complete faith. He explains that Shabbos brings all three aspects together, setting it apart from the other festivals. Rabbi Chiya says that this is why the seventh day is mentioned three times in Biraishis, in the verses about completion, rest, and blessing."]]],"שמות|יום שלישי":["shimos-original","890de9e1fad2fc0896e3b2fb8e920b3261375221cdeda512f57b09962e59057e",["795e2e790590935738b2f329f4a900b114816a88f25fc7fe19c6ec5cb5374b5b","94f792e7306b2edaf9d6044d00d689c15f22c4d6a5d4dd1a3ca164bc6ea7983f","c143b8b237a6fe2f1bf3e6aa46acc0b4b652168fda6d55e1e80aff938260bedf","b673171194155f7a53a3d3ad4afd1636f6b2d6198c2ed1a296da9500abed2d99","f62a7ed6ab9a47bc33fae0d3cf499bc9cf1020180c9d3ed54ccf83bf0d5737a1"],[["הזוהר קורא את הפסוק על האיש מבית לוי בשתי דרכים. תחילה האיש הוא גבריאל ובת לוי היא הנשמה. גבריאל מקבל את הנשמה שבגן ומביא אותה לגופו של הצדיק הנולד, והוא מופקד לשמור עליה. הזוהר מקשה: המלאך הממונה על רוחות הצדיקים הרי נקרא לילה; כיצד אפוא אתה אומר שהוא גבריאל? תשובתו קושרת את הכינוי לילה לצד שמאל, שממנו בא גבריאל לפי קריאה זו.","The Zohar reads the verse about the man from the house of Levi in two ways. First, the man is Gabriel and the daughter of Levi is the soul. Gabriel takes the soul from the garden, brings it to the newborn righteous person, and is charged with guarding it. The Zohar objects: the angel appointed over the spirits of the righteous is called Night, so how can this be Gabriel? Its answer connects that name with the left side, from which Gabriel comes in this reading."],["בקריאה השנייה האיש הוא עמרם ובת לוי היא יוכבד. בת קול מבשרת שזמן גאולת ישראל על ידי בנם מתקרב. הזוהר קושר את השראת השכינה אצל ההורים ואת דבקותה במשה לרצונם המשותף להתקדש ולהידבק בה. רבי יצחק מרחיב את הדברים: הדבקות של הצדיקים בקב״ה נענית בדבקות מצדו, והקשר בין עמרם למשה ממחיש זאת.","In the second reading, the man is Amram and the daughter of Levi is Yocheved. A heavenly voice announces that the time is drawing near for their son to redeem Israel. The Zohar links the Divine Presence with the parents and its abiding with Moshe to their shared desire to sanctify themselves and hold fast to it. Rabbi Yitzchok extends the point: when the righteous cleave to G-d, He cleaves to them in return. The passage illustrates this through Amram and Moshe."]]],"שמות|יום שני":["qualified-daily-spans","f7a65b653c752a6ef13842b00f19f08568d2a678413af5fde4de9afa511e28cf",["22bcd7a057b8e67290e826b5ec5c73530dc1717bca1354ea09898b1893fca347","72b266565fb1f4770292d32b0821bcb73b6369eab9d64476b8999198f8525743","a319d18d3790455ef7a0c58296b4a0f72aefff206b0ff61ea97a59041212c06f","8568b314a1e0ef8ce1fb315561482eac83efe92aae685992e4fa1fa2bae27378","3c30d06e332442dcf0de0b869ae9f27fef0098b8fe2ca63c696235869d5f9b3b"],[["הזוהר מפרש את שכחת ה׳ כהזנחת ברית המילה: מלו ולא פרעו. את לשון ״בפרוע פרעות״ בשירת דבורה הוא קושר לעידודה את ישראל לחזור לפריעה. לאחר מכן דן הזוהר במי שגורם להמתת העובר שבמעי אשתו. במעשה אחד הוא מונה שלוש פגיעות: הריגת ילדיו, הריסת בניינו של המלך ודחיית השכינה. הזוהר מתאר עולם שמתמוטט בהדרגה בלי שיבחינו בכך, עד שבאים עליו חרב, רעב ומגפה, ושכינה הנודדת בו ואינה מוצאת מנוחה.","The Zohar reads Israel’s forgetting G-d as neglect of the covenant of circumcision: they performed the cut but not the second step, uncovering. It hears an echo of that second step in Deborah’s song and describes her urging Israel to resume it. The passage then speaks of a man who causes the death of the fetus in his wife’s womb. It counts three injuries in the act: killing his children, tearing down the King’s building, and driving away the Divine Presence. The Zohar pictures the world crumbling little by little without anyone noticing, visited by sword, famine, and pestilence, while the Divine Presence wanders without rest."],["הזוהר מעמיד מול התיאור הזה את ישראל במצרים. גם בגלות נזהרו ישראל בענייני נידה, נמנעו מקשר עם בת אל נכר, ולא המיתו עובר במעי אמו, וכל שכן שלא הרגו ולד לאחר לידתו. על אף הגזרה להשליך את הבנים ליאור, הם עסקו בגלוי בפרייה וברבייה. הזוהר מונה את השמירה הזאת כזכות שעמדה להם ביציאה מן הגלות.","The Zohar sets Israel in Egypt against that account. Even in exile, Israel observed the restrictions concerning menstrual impurity, avoided unions with women of foreign worship, and did not kill a child in the womb, much less after birth. Despite the decree to throw the boys into the Nile, they openly sought to have children. The Zohar counts that conduct as a merit through which they left exile."],["הזוהר מפתח את שבח ישראל בעזרת כמה מקראות. המראות שמהן נעשה הכיור מזכירות את הנשים שאחרי טהרתן התקשטו ועוררו את בעליהן לפרייה ורבייה. לשון ״עדות לישראל״ נקראת כעדות על ייחוסם; הבן לאב מצרי מתואר כמקרה יחיד שהכתוב ציין במפורש. ״ובני ישראל פרו וישרצו וירבו״ מעיד על ריבוים. החתימה חוזרת לזהותם: בני ישראל נכנסו ובני ישראל יצאו.","The passage develops its praise of Israel through Scripture. The mirrors used for the basin recall the women who adorned themselves after purification and encouraged their husbands to have children. The phrase ‘a testimony to Israel’ is read as testimony about Israel’s parentage; the son of an Egyptian father is treated as a single exception explicitly identified in Scripture. ‘The children of Israel were fruitful and multiplied’ attests to their increase. The closing line returns to their identity: they entered as the children of Israel and left as the children of Israel."]]],"תרומה|יום חמישי":["qualified-daily-spans","714c4fdcec969f90543411201b205979ffc8758c37af12042a39b62e27a96cc1",["7177622ba6ebe90b6fc4af2bf4e9ec5cad47ff7698d1377880f2355a349bdcc5","5ff3bb907b56d1492701fffd69d67e3e09a33c635366219a158c5aafa033bdca","6fe38fd25a35df29d3623aeeefe87e353cc7a2161f17bd47da4c937326a416dc","4e5a78b1513ad6e2e73f181091b16ce3b2c51fb8c378bc235e5eb48f047a487f","d800d36426d8b079fd7273c88b982b8412c4f639ee82adaa2035564d61819c7a"],[["הילד פותח בשאלה: כאשר ישראל היו בארץ ובאו לפני הקדוש ברוך הוא במקדש, מובן כיצד אכלו ושמחו לפני ה׳; כיצד מתקיימים הפסוקים עכשיו? הוא פונה אל האדם היושב לאכול ואל ברכת הלחם, ושואל מדוע אומרים ״המוציא״ בה״א, שלא כלשונות ״בורא השמים״ ו״עושה ארץ״.","The boy opens with a question: when Israel lived in the Land and appeared before G-d in the Temple, eating and rejoicing before Him made sense. How can those verses be fulfilled now? He turns to a person sitting down to eat and asks why the blessing over bread says “Who brings forth” with an initial Hebrew heh, unlike the expressions “Who creates the heavens” and “Who makes the earth.”"],["בתשובתו, היעדר הה״א רומז להסתר של העולם העליון, ואילו נוכחותה רומזת לעולם התחתון, המתגלה יותר. גם כאן לשון ״המוציא״ מיוחסת לעולם התחתון לפי הקריאה המתארת אותה כנסתרת; הקריאה החלופית מתארת אותה כגלויה.","In his answer, the absence of the heh points to the concealment of the upper world; its presence points to the lower world, which is more revealed. Here too, the blessing’s “Who brings forth” is traced to the lower world in the reading that describes the wording as concealed; the alternate reading describes it as revealed."],["לאחר שאדם מברך, אומר הזוהר, השכינה באה לפניו. כך השולחן נעשה מקום לדבר בו דברי תורה, ולא שיחה בטלה. מי שאוכל לפני מלכו נדרש גם לתת מאכל לעניים, כשם שאדונו נותן לו לאכול, ולהימנע מבלענות. הזוהר רואה בקריאתו של עשו ״הלעיטני נא״ דוגמה לבלענות השייכת לצד האחר. משום כך מדגיש הפסוק שהאכילה היא לפני ה׳, ולא לפני הצד האחר. כשאדם אומר דברי תורה על שולחנו, הוא נותן כוח לאדונו, בלשון הזוהר.","The Zohar says that when a person recites the blessing, the Divine Presence comes before him. The table is then a place for words of Torah rather than idle talk. A person eating before his King should also give food to the poor, just as his Master gives him food to eat, and avoid gluttony. The Zohar takes Esau’s demand to be fed as an example of gluttony, which it associates with the Other Side. That is why the verse says to eat before G-d, not before the Other Side. The Zohar says that when a person speaks words of Torah at the table, he gives strength to his Master."]]],"תרומה|יום שישי":["qualified-daily-spans","5694a3dd49f914fa2dff5410def2cff156c12af3d6f2e7becbde44b7f8837c21",["5694a3dd49f914fa2dff5410def2cff156c12af3d6f2e7becbde44b7f8837c21"],[["הקטע מצייר את עיטורי התורה ביום הזה כענפי אור: המצוות, הגזרות והעונשים נזכרים לצד שבעים הענפים המאירים מכל צד. כל הענפים אחוזים בחמשת הענפים הקיימים באילן, והשערים הנפתחים מאירים באור שאינו פוסק. בתוך המראה הזה נשמעת קריאה לקדושים העליונים ולעם הקדוש שנבחר למעלה ולמטה. הקריאה מזמינה להתעורר בשמחה שלמה לפני אדונם, להיכון בשלוש השמחות של שלושת האבות ולבוא לפני האמונה, שמחת כל השמחות. הזוהר מתאר שמחה זו במסגרת חלקם המיוחד של ישראל בעולם הזה ובעולם הבא.","The passage pictures the Torah’s adornments on this day in images of light. It names commandments, decrees, and punishments alongside seventy branches shining in every direction. All the branches hold to five branches within the tree, and the opening gates shine with a light that never ceases. In that scene a proclamation calls to the holy ones above and to the holy people chosen above and below. It urges them to awaken in full joy before their Master, to make ready with the three joys of the three patriarchs, and to come before Faith, the joy of all joys. The Zohar places that joy within Israel’s distinct portion in this world and in the World to Come."]]],"תרומה|יום רביעי":["shimos-original","d403023970b5c63de0b2f66eadaa2979d125d2f40d8a2d468136871e5d648257",["5400760e2029d45f29fad69a24eb7bfc63622e9f998d6b96344570730881918d","00fc8913557959185581e1f78cf3208e136c038f1223531cbe97b13c8bc367ea","5cd437b41ecc5400d8af892506a9ef00d4640648bb30f7191322e2884023348a","4fa3d36aa1f1b5cd91da39a6d125c24a22aa734ff5a38bfa927f4d3996f605af"],[["הזוהר מתאר את ״אל ברוך״ כחלק מסידור התפילה של כנסת ישראל, בדימוי של בנות לוויה הבאות עם המלכה אל המלך. הוא מבדיל בין קדושה בלשון הקודש הנאמרת בציבור לבין קדושה בתרגום הנאמרת ביחידות, ומביא את ״שנים מקרא ואחד תרגום״ כרמז להבדל שבין רבים ליחיד.","The Zohar treats 'G-d, blessed' as part of the order of Israel's prayer, picturing attendants who accompany the queen to the king. It distinguishes sanctification in Hebrew, said in a congregation, from sanctification in Aramaic, said by an individual. It reads the formula 'twice Scripture and once translation' as a hint to that distinction."],["ההבחנה בין ישיבה לעמידה מבטאת את ההבחנה בין העולם התחתון לעליון. הקדושה הנאמרת בישיבה שייכת למרכבה התחתונה, וקדושת חזרת התפילה בעמידה שייכת לעליונה וממשיכה את קדושתה למטה. לאחר התפילה מתוארת קדושה נוספת: הציבור מתקדש יחד בקטע העברי, והתרגום מאפשר לכל יחיד להשתתף בתוספת הקדושה. זהו ביאור למהלך הקטע, ולא הוראת תפילה מעשית.","Sitting and standing correspond to the lower and upper worlds. The sanctification said seated belongs to the lower chariot; the one in the standing repetition belongs to the upper chariot and draws its holiness below. The passage describes a further sanctification after the prayer: the congregation is sanctified together in the Hebrew passage, and the Aramaic lets an individual share in that added holiness. This explains the passage, rather than giving practical prayer instructions."]]],"משפטים|יום שישי":["qualified-daily-spans","5e559f0cce518ad9a469150f3754893b41a932a99991de41362869d5a9a12651",["e36fc19f59952b1842ee1b9a03ef5372726d28f7690c7f66a13405a16df4a925","58384878dbc507cc41a0389d3647d11db959335b87e13eabc762caaba6f9566a"],[["אותה שעה מקבלת אופי אחר בשבת: בימות החול, בשעת מנחה, הדין מתחזק; במנחת שבת מתגלה הרצון של מי שהזוהר מכנה ״העתיק הקדוש״, הדינים נכנעים ומתפשטת שמחה. על רקע ההבדל הזה הזוהר מספר על מותו של משה: הוא לא הסתלק בשלטון הדין, אלא נשמתו יצאה ונגנזה באותו רצון. כך הזוהר קושר את הפסוק על קברו הלא־נודע של משה להסתר הזה: כשם שהעתיק הקדוש נסתר מן העליונים ומן התחתונים, כך נסתרת נשמת משה, והדין אינו שולט בו.","The same hour has a different character on Shabbos. At weekday afternoon prayer, strict judgment takes hold. At Shabbos afternoon prayer, the One the Zohar calls the “Holy Ancient One” reveals His favor, judgment yields, and joy spreads. This contrast frames Moshe’s death: he did not depart under the rule of judgment. His soul went out and was hidden in that Divine favor. The Zohar links that hiddenness to the verse about Moshe’s unknown grave: just as the Holy Ancient One is hidden from those above and below, Moshe’s soul is hidden, and judgment has no power over him."]]],"תרומה|יום שני":["qualified-daily-spans","c8ae85ee650501d73345319fe4e5fcf8e9da33717925f30ff541efea1a58dcab",["8a3cf6504d2bd2f06c388a6b09612efa9360946293abe61ac8677449e59104b7","67f69393f7cb76d007b145418ba7784dbc7b593eaf008f19bb5c88e30156ce5b","011b44b613b5218df72614f93caa595882df74c50ccee661dc06ca62d2926d54","94edaa4da94d07a2fc91f99087c3d566dbbeb50283ab8a0540b9d64f1e129a71","4df22349959970945ebf4bf5add8bdd0710d25e587abaaab552f6c443bf8554c","f0c64426743184bd825d8c92a07bd3c6d3721b02e981c0cb8190fb21aca87856"],[["הזוהר מציב זו מול זו שתי דרכי דיבור בבית הכנסת בבוקר. שירי דוד שבתפילה מעוררים אהבה למעלה ולמטה, מכינים את מה שצריך לעמוד בסדרו ומעוררים שמחה; לשירת הלוויים היה תפקיד דומה בעוררה אהבה ושמחה למעלה. שיחת חולין, לעומת זאת, מוצגת כביטוי של פירוד וכפגיעה באמונה: בעיני הזוהר היא נוהגת כאילו הקב״ה אינו נוכח ומזלזלת במה שנבנה למעלה. מול הפירוד הזה באה תמונת ההתכנסות: בשעה שישראל מסדרים את השבחים ואת התפילה, שלוש קבוצות של מלאכים מתקבצות.","The Zohar sets two kinds of speech in the synagogue against each other. The morning songs of Dovid awaken love above and below, put things in order, and awaken joy; the Levites’ singing likewise awakened love and joy above. Ordinary conversation, by contrast, shows separation and weakens faith: the Zohar treats it as acting as though G-d were not present and making light of what is being set in order above. Against that picture of separation stands a gathering: as Israel sets out its songs and prayers, three groups of angels assemble."],["לכל אחת משלוש הקבוצות תפקיד אחר. הראשונה קשורה לשבח של היום ומצטרפת לשירת ישראל, לעומת מלאכים אחרים שמשבחים בלילה. השנייה נוכחת בכל פעם שישראל מקדשים למטה; העומדים להתעורר ברקיעים בעקבות תפילת ישראל נתונים למרותה. הקבוצה השלישית, הגבוהה מכולן, מתוארת כעלמות שמתכוננות עם המלכה ומכינות אותה לבוא לפני המלך.","Each of the three groups has a different part. The first is connected with daytime praise and joins Israel in song, as distinct from other angels who praise at night. The second is present whenever Israel proclaims G-d’s holiness below; those stirred in the heavens through Israel’s prayer are under this group’s authority. The third and highest group is pictured as young attendants who make themselves ready with the Queen and prepare her to enter before the King."],["סדר התפילה של ישראל למטה מכין את כל שלוש הקבוצות, אבל הזוהר אינו מתאר את כולן כשרות יחד עם ישראל. כשהשלוש מוכנות וישראל מתחילים לשיר לפני הקב״ה, דווקא קבוצת השבח של היום מצטרפת לקולם; יחד הם שרים את שבחי דוד המלך.","Israel’s songs and prayers below put all three groups in readiness, but the Zohar does not say that all three sing with Israel. Once the groups are ready and Israel begins to sing before G-d, it is the group assigned to daytime praise that joins in. Together they sing the praises of King Dovid."]]],"תרומה|יום שלישי":["qualified-daily-spans","aae2579f5c3583033ba092e818edd6ed7a7066168e634f58ba98c8dbdc41c056",["5655e16d8ab51fe46b5de23e1be06948d53ad3241a722991b5ac4f3faa8e5d45","509718322638bec0679b42ae888c3c3c0e15d7e58e8c5574912469e2d816b468","98c82aa74b7fa40ec2697fb2af1f0d100d859f311a7627a21070f6c45dc8083b","e217ad7474b7f98c670267faba470f5591b23ce11dc352ee6bbd44481fe26d04","5c0300e815da365007692a00899f5a8adf0e8524a972ba5fabaea1903f7d3807","41f29d9c903f1e8e0c60706eef59473a97dcb12e735bde9f1bcc6e035f80e2a3","c390c43c7e7ce2ed6ce8af4cc4fd3fa8a79cb6dc957a8a15da3e4f821f89c860","718209ab2725efd9a23ccceded133f482acb69ee8901177ddee19d89e323a9a5"],[["מדוע שירת הים באה אחרי שבחי דוד, אם התורה שבכתב קודמת לתורה שבעל פה, לנביאים ולכתובים? הזוהר מביט בתפקיד השירה בסדר התפילה: כנסת ישראל מתכוננת דווקא מכוח התורה שבכתב, ושירת הים מכינה אותה יותר מכל שיר שבח אחר. לכן היא מופיעה כאן בתהליך ההכנה, סמוך לתפילה הנאמרת בישיבה. בשעת השירה כנסת ישראל מתעטרת בכתר שחקוקים בו שמות קדושים, זכר לכתר שהתעטר בו הקב״ה במעבר הים, כשצבא פרעה ופרשיו טבעו. זה גם הכתר המיועד למלך המשיח. מכאן חשיבות הכוונה בשירה: הזוהר קושר את הזכות בשירה בעולם הזה לזכות לראות את המשיח עטור בכתר וחגור בכלי מלחמתו, ולשיר את השירה שם.","Why does the Song at the Sea follow Dovid’s praises if the Written Torah comes before the Oral Torah, the Prophets, and the Writings? The Zohar looks at what the song does in the order of prayer. The community of Israel draws its preparation from the Written Torah alone, and no other song of praise prepares it as this one does. That is its place in the preparation, close to the prayer said while seated. As the song is said, the community is crowned with a crown engraved with sacred names, recalling G-d’s own crowning when Israel crossed the sea and Pharaoh’s troops and horsemen drowned. This is also the crown set aside for the Messiah. That gives meaning to the Zohar’s emphasis on putting one’s heart into the song: it links the merit of the song in this world with seeing the Messiah wearing that crown and girded with his weapons, and with singing the song there."],["בישתבח הקב״ה מציב את הכתר לפניו, וכנסת ישראל מתחילה להתכונן לבוא לפני המלך. הזוהר קושר את הברכה שהיא מקבלת לשלוש עשרה מידות רחמים, שהוא מדמה לבשמים שבשיר השירים: הוא מונה תחילה שנים עשר לשונות שבח, ואחריהם מצרף את ״ומלכות״. כך המלכות, המזוהה כאן עם כנסת ישראל, מתברכת מן השאר. על הרקע הזה מודגשת רציפות השבח, בלב מכוון ובלי דיבור שמפסיק אותו. הלהבה שמתחת לכנפי הכרובים ממחישה את חומרת ההפסקה: היא מכריזה שמי שקוטע את שבח גדולתו של הקב״ה ייכרת ולא יראה את גדולתו.","At Yishtabach, G-d sets the crown before Him, and the community of Israel begins preparing to come before the King. The Zohar links the blessing it receives to thirteen measures of mercy, likened to the spices in Song of Songs. It counts twelve expressions of praise first, then adds “and kingship.” Kingship, identified here with the community of Israel, receives blessing from the others. This is why the passage stresses keeping heart and attention on the praise without breaking it with speech. The flame under the wings of the cherubs shows how gravely the Zohar views such a break: it declares that the person who cuts off the praise of G-d’s majesty will be cut off and will not see that majesty."],["ב״אל ההודאות״ מוקד הדברים עובר לכיוון אחר. השבחים הקודמים ליוו את כנסת ישראל בשבחה עם הקבוצה שלמטה; עכשיו הזוהר מדבר על המלך העליון, שהשלום כולו שלו. כך הוא שומע במילים ״אשר לשלמה״ רמז למלך שהשלום שלו. מן המילים ״יוצר אור ובורא חושך״ והלאה, הקטע כבר מצביע על סדר התיקון של העולם העליון.","At “G-d of thanksgivings,” the focus shifts. The earlier praises belonged to the community of Israel as it sang with the company below; now the Zohar speaks of the King above, to whom all peace belongs. It hears that link to peace in the words “which is Shlomo’s” from Song of Songs. With “Who forms light and creates darkness,” the passage begins to speak of what is set in order in the world above."]]],"תצוה|יום ראשון":["qualified-daily-spans","95560f8fccea61c1a352c276c5d8bfa3397136444241febed738905e4a1b1266",["d6a63b558c8fa62cfb9c8a3111fcc1286f2eb6cfd53560241aa36ddc683d143c","f67573fdfb7528cc3fb3f3d71e9537af9ffc73fb028b2bb68f361aa48addb3a9","2693b61e91ca456e12b696c90411516783e13d0fe270067b2f1f7ebda4792861","949c425c823767747d16bb9cdd58df912c0723936291074fdf97b5b02bb5b1fd","ccbf0fb12a7fe397b3284f3f5a0a11eec8e08bd7f80ba287e0c8f22ca3746fc1"],[["רבי חייא שואל למה התורה חוזרת על הלשון ״ואתה״ בציוויים למשה: לצוות את ישראל, לקרב את אהרן, לדבר אל חכמי הלב ולקחת בשמים. לדבריו, ה״ואתה״ כולל את השכינה. רבי יצחק מסביר שהמילה מציינת את האור העליון והאור התחתון יחד, כמו ב״ואתה מחיה את כולם״. הזוהר מתאר זאת כשמש השורה בלבנה, והשניים מתחברים כדי לשרות על מלאכת המשכן.","Rabbi Chiya asks why the commands to Moshe Rabbainu keep saying “And you”: when he is told to command Israel, bring Aharon near, speak to the skilled workers, and take spices. He says the words “And you” include the Divine Presence. Rabbi Yitzchok says they name the upper and lower lights together, as in “And You give life to them all.” The Zohar pictures the sun dwelling in the moon, the two joining so that they may rest on the work of the Tabernacle."],["רבי אלעזר מצביע על הפסוק שבו ה׳ נותן חכמה ותבונה לעושי המלאכה. רבי שמעון מדגיש שלשון הפסוק היא ״אשר מלאתיו״ ולא ״אשר מלאתים״: הלב הוא שמתמלא ברוח חכמה. הוא משווה זאת לרוח החכמה השורה בפסוק בישעיה, וקושר את הלשון הזאת לשריית השמש בלבנה בשלמות.","Rabbi Elazar points to the verse where G-d gives the workers wisdom and understanding. Rabbi Shimon notices that the verse says “whom I have filled” in the singular, not the plural: it is the heart that is filled with a spirit of wisdom. He compares this to the spirit of wisdom that rests in the verse in Yeshaya, and connects the wording to the sun dwelling in the moon in fullness."],["רבי אלעזר שואל איך ההסבר מתאים לכל ציווי. ״ואתה הקרב אליך״ נקשר לקירוב ולייחוד של סוד השם הקדוש. ״ואתה תדבר אל כל חכמי לב״ נקשר לרוח הקודש: היא מדברת בתוך עושי המלאכה ולוחשת להם, ורק אז הם עושים את המלאכה.","Rabbi Elazar asks how this reading fits each command. “And you, bring near to yourself” is linked to bringing near and uniting the mystery of the holy Name. “And you, speak to all the skilled workers” is linked to the holy spirit: it speaks within the workers and whispers to them before they do the work."]]],"תצוה|יום שישי":["qualified-daily-spans","625e7d612ec455157d980e9a61364e21648ef6a99ddb121e8318a407c9156df0",["fb47fb32042fb14f5a486d16a2584e5843543d118ff8cdb1d1ea1a49cb26f295","588b5c159f48b8fc60a96dddab8d5fb1797ce97c91db9fe1cb9d895e20961be4"],[["רבי יהודה מחבר בין שלושה פסוקים: לזכור את השבת ולקדש אותה, להיות קדושים כי ה׳ קדוש, ולקרוא לשבת עונג וליום הקדוש של ה׳ מכובד. כך נקשרים בפתיחת הקטע קדושת השבת, הכבוד והעונג שלה.","Rabbi Yehuda brings together three verses: remember Shabbos and keep it holy; be holy because G-d is holy; and call Shabbos a delight and G-d’s holy day honored. The opening thus links the holiness of Shabbos with its honor and delight."],["הזוהר מתאר את נשמות הצדיקים מתענגות בעונג של עתיקא קדישא, הנסתר מכל נסתר. רוח מאותו עונג פושטת בכל העולמות ומגיעה לשומרי התורה, והם נחים מנוחה שלמה, בלי לזכור את הרוגז, הדינים והעבודה הקשה. הקטע קושר זאת לפסוק בישעיה על מנוחה מעצב, מרוגז ומעבודה קשה, ומשווה את שמירת השבת לשמירת התורה כולה.","The Zohar describes the souls of the righteous sharing in the delight of the Holy Ancient One, the most hidden of all. A spirit from that delight spreads through all worlds and reaches those who keep Torah. They rest fully, forgetting troubles, judgments, and hard labor. The passage links this rest to Yeshaya’s verse about relief from sorrow, trouble, and hard labor, and likens keeping Shabbos to keeping the whole Torah."]]],"כי תשא|יום שלישי":["qualified-daily-spans","e2ef76ce0af84c2424ec5e449fe2686061fd4648a98bb2df642efe2799bac0be",["7376882772819ed4d65b95226c8c5a3fb33e27f574fc3520ea1f988cb949be55","b1ce7908de390ee35c964e1f1aa881e130c35780e0e8b332b960e12c728a3eb2","1318223283b03a3d12f273fc820d85241e5cdaa5ca790819484097c35919e3c7","d6c426dfa4d71af538c0182bf602e14142cc029ce98d25a3fd11f64df87a47b1","cd4cb4337be4dd758136e65ee5992157bcbcb62815cab047e6de33e2b059a882"],[["הפסוק ״כשושנה בין החוחים כן רעיתי בין הבנות״ פותח את המשל. הקדוש ברוך הוא רצה שישראל יהיו למטה כשושנה שבדוגמה של מעלה. דווקא שושנה שגדלה בין הקוצים מעלה ריח ונבחרת מבין שאר השושנים. הוא זרע אפוא שבעים זוגות, המתוארים כאן כשבעים נפש, והכניס אותם בין הקוצים. מיד צמחו לקוצים ענפים ועלים, והם שלטו בעולם; אז פרחה השושנה ביניהם.","The verse “Like a rose among thorns, so is my beloved among the daughters” opens the image. G-d wanted Israel to be a rose on earth like the one above. The rose that grows among thorns gives off fragrance and is singled out from the other roses. So He planted seventy pairs, described here as seventy souls, and put them among the thorns. The thorns at once sprouted branches and leaves and ruled the world; then the rose blossomed among them."],["כשהקדוש ברוך הוא ביקש לקטוף את השושנה ולהוציא אותה מבין הקוצים, הקוצים יבשו, הושלכו וכלו, ולא נחשבו עוד לכלום. קטיפת השושנה מתוארת גם כהוצאת הבן הבכור: המלך יצא בין חילות רבים, גדולים ובעלי כוח, עם דגלים פרושים. במעשי גבורה רבים הוציא את בנו בכורו, הביא אותו להיכלו, והבן ישב זמן רב בבית המלך.","When G-d set out to pick the rose and take it from among the thorns, the thorns withered, were thrown aside and destroyed, and counted for nothing. Picking the rose is also pictured as bringing out the firstborn son. The king went among many great and powerful forces with banners unfurled, brought his firstborn out with many mighty deeds, and took him to his palace. The son stayed a long time in the king’s house."],["כשחטא הבן לאביו, האב הוכיח והעניש אותו, כפי שמתאר הפסוק על מסירת ישראל בידי שוסים. כשהבן חזר למרוד, האב הוציא אותו מביתו. ישראל התפזרו בבבל, התערבו בעמים, נשאו נשים נכריות והולידו מהן ילדים. בכל זאת האם הקדושה נשארה להם לאפוטרופוס. הקדוש ברוך הוא אמר שמאחר שהבן המיט בושה וחילל את כבודו, ישוב בכוחות עצמו; אין זה ראוי שהאב ילך להוציאו בניסים ובגבורות כבעבר. הם שבו אל היכל המלך בלי העזרה שהייתה ראויה להם ובלי פלאים וניסים: הם היו מפוזרים ויגעים בעוני, ושבו בבושה. האם הקדושה הייתה ערבה להם.","When the son sinned against his father, his father rebuked and punished him, as in the verse about Israel being handed over to plunderers. When the son rebelled again, the father sent him out of his house. Scattered in Babylonia, the Israelites mingled with the nations, married foreign women, and had children with them. Even so, the holy mother remained their guardian. G-d said that because the son had brought shame and dishonored Him, he must come back on his own; it was not fitting for the Father to go and bring him out with miracles and mighty deeds as before. They returned to the king’s palace without the help that would have been fitting for them and without wonders or miracles: scattered, worn down by poverty, and ashamed. The holy mother was their guarantor."],["ישראל חטאו שוב, והקדוש ברוך הוא הוציא את הבן מהיכלו כבעבר, אבל הפעם שלח איתו גם את אמו. מעתה האם ובנה יסבלו את הצרות יחד, ככתוב ״ובפשעיכם שלחה אמכם״. הזוהר מזהה את ״אחרית הימים״ שבפסוק ״בצר לך ומצאוך כל הדברים האלה באחרית הימים״ עם האם הקדושה עצמה: איתה סבלו ישראל את כל מה שעבר עליהם בגלות.","Israel sinned again, and G-d sent the son out of His palace as before, but this time the mother went with him. From then on mother and son would suffer their hardships together, as the verse says, “For your transgressions your mother was sent away.” In the verse about distress finding Israel “in the latter days,” the Zohar identifies “the latter days” with the holy mother herself: she shared all that Israel suffered in exile."],["אם ישראל יחזרו בתשובה, אפילו צרה אחת או צער אחד שיעברו עליהם ייחשבו להם כאילו סבלו הכול. אם לא ישובו, הקץ וכל הדורות השייכים לו יישארו נסתרים. הזוהר מביא את דברי המאור הקדוש ואת הפסוק ״לצמיתות לקונה אותו לדורותיו״, ומסיים שכל הדבר תלוי בתשובה.","If Israel returns in repentance, even a single hardship or sorrow they suffer will count as though they had suffered it all. If they do not return, the end and all the generations bound up with it remain concealed. The Zohar invokes the holy luminary’s teaching and the verse about something belonging to its buyer in perpetuity, throughout his generations. It closes by saying that the whole matter depends on repentance."]]],"כי תשא|יום שישי":["qualified-daily-spans","5bcf00e91413fcae54569eb0a9341a191ca1588bbec052e66c2cf1a9a7ad3830",["5bcf00e91413fcae54569eb0a9341a191ca1588bbec052e66c2cf1a9a7ad3830"],[["רבי יודאי פוגש את רבי שמעון בדרך ושואל על הפסוק שבו ה׳ מדבר מפי ישעיהו אל הסריסים שישמרו את שבתותיו, ומבטיח להם ״ונתתי להם בביתי ובחומותי״. רבי שמעון פונה אליו כאיש קפוטקיה ואומר לו לקשור את חמורו ולרדת ממנו, כי דבר תורה דורש בהירות; או שיסתובב, ילך אחריו ויכוון את לבו. רבי יודאי משיב שבשביל רבו יצא לדרך, ובהליכה אחריו יביט בשכינה.\n\nרבי שמעון אומר שהחברים כבר עסקו בפסוק אך לא ביארו אותו. ״סריסים״ הם כאן החברים העמלים בתורה ונמנעים מחיי אישות בששת ימי החול. בליל שבת הם מזדרזים לקיים חיי אישות, בשעה שהמלכה מתייחדת עם המלך. היודעים את הסוד העליון מכוונים את לבם לאמונה באדונם ומתברכים בפרי בטנם באותו לילה.\n\n״אשר ישמרו״ פירושו כאן גם שיחכו, כמו ״ואביו שמר את הדבר״. הם נקראים סריסים מפני שהם מחכים לשבת כדי לזכות ברצון אדונם. ״ובחרו באשר חפצתי״ מתייחס לייחוד המלכה עם המלך, ו״ומחזיקים בבריתי״ שייך לאותו עניין: ״בריתי״ נאמר בלי פירוט. הזוהר מסיים בשבח מי שמתקדש בקדושה הזאת ויודע את סודה.","Rabbi Yudai meets Rabbi Shimon on the road and asks about the verse in which G-d speaks through Yeshaya to the eunuchs who keep His Sabbaths and promises, “I will give them, in My house and within My walls…” Rabbi Shimon addresses him as a Cappadocian and tells him to tether his donkey and get down, since a matter of Torah requires clarity; or he can turn around, follow him, and focus his heart. Rabbi Yudai says that it was for his teacher’s sake that he took this road, and that by following him he will behold the Divine Presence.\n\nRabbi Shimon says the companions have already discussed the verse but have not explained it. The “eunuchs” here are companions who labor in Torah and abstain from marital relations on the six weekdays. On Shabbos night they make a point of coming together with their wives, at the time when the queen joins the king. Those who know this higher mystery turn their hearts in faith to their Master and are blessed in their offspring that night.\n\n“Who keep” also means “who wait” here, as in “his father kept the matter in mind.” They are called eunuchs because they wait for Shabbos to find their Master’s favor. “Who choose what I desire” refers to the queen’s union with the king. “Who hold fast to My covenant” belongs to the same teaching: “My covenant” is stated without further specification. The Zohar closes by calling fortunate the one who sanctifies himself with this holiness and knows its mystery."]]],"ויקהל|יום חמישי":["qualified-daily-spans","de39f90067699374e96d345fa810f7d9a55203c0d5a903e34871e30f651bbb03",["b8bcd31ae5eda943794194769f94e134bad15ddacda9632e736ea8eb0b9f2b76","fc516b64dd926c8f6aacf914869742ca772b2c0eb81dfe460b6ab8a08b99ba34","fe4e65ae2e7d9fdff10bf2141477dcf2343ffcf7c128a5aa801be9ea1d0579cf","0953682abe1f0ac260c37d392bdd22cd057d877b011b18416097ee0d9318e48c"],[["הזוהר שואל מדוע נאמר ״מזבח מקטר קטרת״ ולא די במילה ״מזבח״. הוא נותן שלושה הסברים: מן המזבח היו נוטלים לשם ההקטרה, כפי שעשה אהרן; המזבח עצמו מתקדש בקטורת; והלשון ״מקטר קטרת״ מתפרשת כ״לאקטרא קטרת״, כלומר שלהקטרה מיועד המקום הזה ולא מקום אחר. בהסבר האחרון מזכיר הקטע את מחתת יום הכיפורים כיוצא מן הכלל.","The Zohar asks why the verse calls it an “altar for burning incense” instead of just an altar. It offers three readings: something was taken from the altar for the burning, as Aharoan did; the altar itself is sanctified by the incense; and the wording means “to burn incense,” setting this place apart for that purpose. In the last reading, the passage names the Day of Atonement fire pan as the exception."],["לפי הזוהר, הקטורת מסייעת לסילוק הדין ממי שהדין רודף אחריו, לצד תשובתו לפני ה׳. הוא קושר את הזכרת הקטורת בבוקר ובערב לקיום העולם למטה ולמעלה. במקום שאינו מזכיר את מעשה הקטורת בכל יום, הוא מתאר דינים, מגפות ושלטון של עמים אחרים. אף שהוא מתאר את התפילה כנעלה מכול, הוא מדגיש את חביבותה היתרה של הקטורת, העומדת תמיד לפני ה׳.","According to the Zohar, the incense helps lift judgment from a person pursued by it, alongside that person’s return to G-d. It links remembering the incense in the morning and evening to sustaining the world below and above. Where the incense service is not recalled daily, it describes judgments, plagues, and rule by other peoples. Although it calls prayer the highest of all, it stresses how dear the incense is to G-d, standing before Him continually."],["התפילה, אומר הזוהר, הותקנה במקום הקרבנות, שלפי הזוהר אינם נחשבים כקטורת. התפילה מתקנת את הטעון תיקון, ולקטורת הוא מייחס יותר מכך: היא מחברת, מאירה ומסלקת זוהמה. כשהמשכן נטהר, הכול מאיר, נתקן ונקשר יחד. כך מסביר הקטע את מקומה של פרשת הקטורת לפני התפילה: סילוק הזוהמה מן העולם מוצג כתיקון יומי, בדומה לקרבן החביב לפני ה׳.","Prayer, the Zohar says, was established in place of the offerings, which do not rank with the incense. Prayer sets right what needs to be set right; the Zohar assigns more to incense: it joins things together, gives light, and removes impurity. When the Tabernacle is cleansed, everything is lit, set right, and joined. This is how the passage explains placing the incense reading before prayer: clearing impurity from the world is pictured as a daily act of setting things right, like the offering dear to G-d."],["הזוהר שואל מה מיוחד כאן בלשון ״קח לך״ שנאמרה למשה. הוא קורא אותה כלשון של הנאה ותועלת למשה, ומסביר זאת בדימוי שבו טהרת האישה היא הנאה לבעלה. את לקיחת הסמים הוא קושר לסילוק הזוהמה ולהתקדשות האישה בחיבורה עם בעלה. הקטע מסתיים בשבח חלקו של משה.","The Zohar asks what is distinctive here about the words “Take for yourself” spoken to Moshe. It reads them as pointing to Moshe’s own enjoyment and benefit, using the image of a wife’s cleansing bringing her husband joy. It links taking the spices with removing impurity and with the wife becoming sanctified in union with her husband. The passage ends by calling Moshe’s lot fortunate."]]],"ויקהל|יום שישי":["qualified-daily-spans","00f14dc385a066dc3a70c47a84c9b405577249ac44f23208d7ec981315a14653",["f40508357632251977cb083631b882c6a2392f080ba4972716914b8d91b87262","84a28f0368089012b2f45c620aeab962da1efa2e1614187122756cd0c38f1edf"],[["הזוהר קורא את ״כל מלאכתך״ כמלאכת בני האדם בששת הימים. הוא מתאר את ליל שבת, שבו מלאכת האדם אינה מצויה, כזמן היחיד שבו החברים מתחברים בזיווג, ומעמיד מולה את מלאכת הקב״ה: חיבור עם המטרוניתא להוצאת נשמות קדושות לעולם. החברים מתקדשים בקדושת ריבונם ומכוונים את לבם לסוד הזה. הזוהר מתאר את הילדים הנולדים כילדים קדושים שאינם סוטים ימינה או שמאלה, וקורא להם בני המלך והמטרוניתא בדרשתו על ״בנים אתם״. החברים היודעים את הסוד הזה דבקים בו במחשבתם, והזוהר קושר דבקות זו לכך שהילדים נקראים בני הקב״ה.","The Zohar reads “all your work” as the work people do during the six days. It describes Shabbos night, when human work is absent, as the only time when the companions come together in marital union, and contrasts human work with G-d’s work: union with the royal lady to bring holy souls into the world. The companions sanctify themselves with their Master’s holiness and direct their hearts toward this mystery. The Zohar describes the children born as holy children who veer neither right nor left. It reads the verse’s words “You are children” as referring to children of the King and the royal lady. The companions who know this mystery cleave to it in their thoughts, and the Zohar connects this devotion with the children being called G-d’s children."]]],"פקודי|יום שלישי":["shimos-original","e10c3023ad4c90ef068d2cce65044b16aef54330499daa89d4ef06d8778a4311",["e10c3023ad4c90ef068d2cce65044b16aef54330499daa89d4ef06d8778a4311"],[["הקטע מבחין בין סידור שבחו של הקב״ה ובין הבקשות הבאות אחריו. בראש הבקשות האדם מבקש להכיר את קונו, להראות את תשוקתו אליו ולא להיפרד ממנו. רק אחר כך הוא נפרד מעט מעט ופונה לבקש על צרכיו בתחנונים. דימויי האש והמים והכיוונים הנקשרים זה בזה מסבירים כיצד חלקי התפילה וההיכלות מתחברים לייחוד אחד.","The passage distinguishes arranging praise of G-d from making the requests that follow. At the start of the requests, a person seeks to know G-d, show longing for Him, and remain attached to Him. Only afterward does the person draw back little by little and turn to pleading for particular needs. The images of fire and water and of directions joining one another show how the parts of prayer and the palaces are brought together in one union."]]],"תצוה|יום שני":["qualified-daily-spans","3ec027c211a5d2f9020aa55ee60411b8948f837bec253a506b448289c5d9cf55",["4508082ab8aae9133ecdbedf2bf9d2c73bdcf64765944fe15a160a6512aac7c4","5194fa85ec7a6a86e475ca6da20f39595452d353b1f0cbfb29c1ebde759a999c","5e9cfeba5218168a3a53f1fac2fe21d6d4b4bebf473cae9c9fdd8ae8578ce0d3","00636ef08bbd11067f03e5730aaf07509f81a945675651b9c819239f65fe937d","cb3bfcdae1e0341e9943af895e897f3447ffd8d6a79affc847d751b5ed63bd4f"],[["רבי שמעון מתאר את עבודתו של משה עם הלבנה לאחר שנכלל מכל צדדיו בסוד האות ו׳. נוסחים חלופיים מזכירים כאן את השמש. הוא מדגיש את ״לכהנו לי״, ולא ״לכהן לי״: בלשון הארוכה הוא שומע רמז לשירותו, ואת ״לי״ הוא מקשר לאות ה׳. האות ו׳ משמשת באות ה׳ כדי שהכול יהיה לאחד. רבי שמעון משבח את ישראל שיודעים את דרכי התורה ויודעים ללכת בדרך אמת.","Rabbi Shimon describes Moshe Rabbainu serving with the moon only after he was included on all sides in the mystery of the letter vav. Alternate readings here mention the sun. He hears a hint of “serving him” in the longer Hebrew form for “to serve Me as priest,” and connects “for Me” to the letter heh. Vav serves in heh so that all may become one. Rabbi Shimon praises Israel for knowing the paths of Torah and how to walk a path of truth."],["למה נאמר ״מתוך בני ישראל״? לפי הזוהר, ישראל פותחים דרכים, מאירים שבילים ומדליקים נרות למטה. הם מקרבים את הכול מלמטה למעלה כדי שיהיה לאחד. לכך הוא קושר את הפסוק ״ואתם הדבקים בה׳״.","Why does the verse say “from among the children of Israel”? In the Zohar’s account, Israel opens roads, lights paths, and kindles lamps below. They bring everything together from below to above so that all may be one. The passage connects this to the verse about Israel clinging to G-d."],["רבי שמעון קושר את הקרבן לייחוד ולעבודת ה׳. כשהקרבן נעשה כראוי, הכול מתקרב יחד, אור הפנים ניכר בבית המקדש, הצד האחר נכנע ומוסתר, וצד הקדושה שולט באור ובשמחה. כשהקרבן או הייחוד אינם כראוי, הפנים נעצבות, האור נעדר, הלבנה נסתרת והצד האחר שולט. הזוהר תולה זאת בכך שאין מי שיודע לייחד את השם הקדוש כראוי. נוסח חלופי מזכיר כאן, בלשון מקוצרת, את חורבן המקדש.","Rabbi Shimon links the offering to unification and service of G-d. When the offering is made as it should be, all draws near together, the radiance of faces appears in the Temple, the other side is subdued and hidden, and the side of holiness holds sway in radiance and joy. When the offering or the unification is not as it should be, faces grow sad, radiance is absent, the moon is hidden, and the other side rules. The passage traces this to no one knowing how to unite the holy Name properly. An abbreviated alternate reading mentions the destruction of the Temple here."],["רבי שמעון מבחין בין מה שאירע לאיוב לבין הניסיון של אברהם. באברהם נאמר במפורש שה׳ ניסה אותו, והוא עצמו קירב את בנו היחיד לה׳. איוב לא מסר דבר לה׳ ולא נאמר לו דבר; הוא נמסר למקטרג בדין ה׳. בדרך כלל המקטרג בא מעצמו לקטרג על בני אדם, ואילו כאן ה׳ מפנה את תשומת לבו לאיוב. הזוהר מסיים שזהו סוד עמוק.","Rabbi Shimon distinguishes what happened to Job from the test of Avruhum. Scripture explicitly says that G-d tested Avruhum, who himself brought his only son near to G-d. Job handed nothing over to G-d and was told nothing; he was handed over to the accuser by G-d’s judgment. The accuser normally comes on his own to accuse people, but here G-d draws his attention to Job. The Zohar closes by calling this a deep mystery."]]],"תצוה|יום חמישי":["qualified-daily-spans","b6a03813d73fe49dc9c9ac7d04f5c424fefccbda175adddc446c403c180f6ab1",["ad77e05f7fbdc3ca00cd3dbfcf9dc76346e2f299bd6955e2cce88e2cfe1cbd90","d1c995fe0062d038975e4a366b8a444fbeb9b4298d456167661c0d1d5b8dc561","e6b478eb5da8c162b75f84df8fd89d729e0ec267d1a14ec0d09f234074378f21","f550c4b2ddf35414fa4fa6cd1804583bdfbc0f8d0f2d9b46e57f0d4b53e1e7aa","0591eb5328ee5e3bc7d5b905b1a07a4c7851ba6f90bf714f82ba9f80fdb2ab62"],[["הזוהר מציב זה לצד זה שני לחמים שאכלו ישראל: מצה, לחם עוני ביציאה ממצרים, ולחם מן השמים במדבר. בסוגריים נזכרים פסח ושבועות. בהמשך הלחם עומד במרכז קרבן היום, ושאר הקרבנות באים עמו. הזוהר קושר את הלחם הזה לחכמה העליונה של התורה ולכניסה לדרכיה.","The Zohar sets two breads eaten by Israel side by side: matzah, the bread of poverty at the Exodus, and bread from heaven in the wilderness. A parenthesis mentions Pesach and Shuvoo'oas. Bread then stands at the center of the day’s offering, with the other offerings brought alongside it. The Zohar links this bread to the higher wisdom of Torah and to entering its paths."],["בפסח החמץ נדחה מפני כבודה של המצה. מכאן השאלה: אם ישראל זכו עכשיו ללחם נעלה יותר, מדוע הלחם של הקרבן נאפה דווקא חמץ? הזוהר מחדד את השאלה: זהו היום שבו היצר הרע מתבטל והתורה, הנקראת חירות, נמצאת.","On Pesach, leaven is set aside out of regard for matzah. This raises the question: if Israel has now received a higher bread, why is the bread of the offering baked with leaven? The Zohar sharpens the question: on this day the evil inclination is set aside, and Torah, which is called freedom, is present."],["במשל, בנו היחיד של מלך חולה. עד שיאכל את התרופה אין בבית מזון אחר; לאחר מכן הוא יכול לאכול בלי שיינזק. כך המצה מתוארת כתרופה שנתנה לישראל כניסה לסוד האמונה. לאחר שאכלו אותה, החמץ יכול לחזור בלי להזיק להם, ובשבועות הלחם העליון מתואר כתרופה שלמה. בתיאור הזוהר מובאים שני לחמים נוספים יחד, החמץ נשרף באש המזבח ואינו יכול לשלוט בישראל או להזיק להם. הקטע מסיים בדבקות ישראל בה׳ באמצעות רפואת התורה.","In the parable, a king’s only son is ill. No other food is kept in the house until he takes the remedy. Afterward he can eat without harm. Matzah is likewise described as the remedy that gave Israel entry into the mystery of faith. Once they had eaten it, leaven could return without harming them, and on Shuvoo'oas the higher bread is described as a complete remedy. In the Zohar’s account, two other breads are brought together, the leaven is burned in the altar fire, and it cannot rule over or harm Israel. The passage closes with Israel clinging to G-d through the healing of Torah."]]],"כי תשא|יום ראשון":["qualified-daily-spans","e54235a75c8fadd44c09cd2a540ffbabff95817747df91927109b3b976bb1748",["0aba017232c7796eb953ec5d90c0b45b515af89e6265e3fce4f9aa109cf29993","115e59dd234ddae32e2a6d9de254975b091f45ada3226ce091a3a8a89ca38588","878be885c38906a3bce44b445b7859d593252bf004566119a774b8e955313e83","4b6849435e88953743148036b05ddf2efe21793f11e547acbb77e2a140f2e801","95ca5350a8765bc46188fda3c12b9db7179e133080a6ba8b00ab92fc3dd82585","aa957eac8f1f52c3692e01e6786a4482db2cde197a32b1a3071fad6cc3e6b7f4"],[["הזוהר קורא את הפסוק ״שפת אמת תכון לעד ועד ארגיעה לשון שקר״ כהבחנה בין הכוכבים ואורות השמים, שהם אמיתיים, לבין מי שקוראים להם אלוהים. ה׳ אינו מבטל את מעשיו בגלל עבודתם של בני האדם; בעתיד יאבדו העובדים להם, לא הכוכבים. ״שפת אמת״ היא אמירת ישראל שה׳ אחד וחתימתם ב״אמת״. הזוהר שומע ב״ארגיעה״, ולא ב״רגע״, לשון מנוחה מן העבודה הקשה הזאת, ואז תכלה לשון השקר.","Reading the verse about truth enduring and falsehood lasting only briefly, the Zohar distinguishes between the stars and lights of heaven, which are real, and the people who call them gods. G-d does not undo His works because people worship them. In the future it is the worshippers who perish, not the stars. Israel is the “lip of truth” in declaring that G-d is one and ending with “truth.” The Zohar hears “I will find rest” in the Hebrew, rather than “for a moment”: with relief from this harsh worship, the lying tongue will come to an end."],["הגמון טוען ששלטונם הממושך של בני עמו מדור לדור מוכיח, לפי הפסוק, שאמונתם ותורתם אמת, ואילו מלכות ישראל הקצרה מוכיחה שאמונת ישראל ותורתם שקר. רבי אלעזר גוער בו ומצביע על ״תכון״: הפסוק אינו אומר ששפת האמת כבר עומדת, אלא שהיא עתידה לעמוד. כעת השקר עומד והאמת שוכבת בעפר; כשתצמח האמת מן הארץ, יתקיים הפסוק. ההגמון משבח את רבי אלעזר ואת העם שירש תורת אמת, והמספר אומר ששמע כעבור זמן שההגמון התגייר.","A governor argues from the verse that his people’s long rule proves their faith and teaching true, while Israel’s brief rule proves Israel’s faith and Torah false. Rabbi Elazar rebukes him and points to the future tense: the verse does not say that the lip of truth is already established, but that it will be. For now falsehood stands and truth lies in the dust. When truth springs from the earth, the verse will be fulfilled. The governor praises Rabbi Elazar and the people who inherited a Torah of truth. The narrator says he later heard that the governor converted."],["החבורה מגיעה לשדה ומתפללת. לאחר התפילה הם אומרים שמכאן ואילך יתחברו לשכינה, ימשיכו בדרכם ויעסקו בתורה.","The companions reach a field and pray. Afterward they say that from then on they will join with the Divine Presence, continue on their way, and study Torah."]]],"כי תשא|יום שני":["qualified-daily-spans","fd861a91e9691a892a418f7304381e32dc302962d5f167b4fc7ec1e860afcf6e",["97ff07197f4fa565b8f8f89e98b81c48467af3b7a278934a94cc47d4e503b26d","a21c54685a35864868cba3ba0036d46e0f165e3199605dd4d1b74415d9c9d1f5","61921f0e2c9307174df9b857a0311ce98f6c7b5115af9f5c3ac03c2a55bc171e","e008f50f80cd2d23e67381ca0cc90c20d62874386343867a9fe780d7ec340ae1","0e3e8c6a2ff25fe7a9b3b02fd9d0c2578b5db494cb714ebac26776f746de3cea","7f13adfc63101178573a7de891f7dc908d572e943ab16e7d2e3b1538b1c4e80d","24c7cd53138b501d51bb3af861e7dc1350e9474c9fd2b56d420089a7d9907501"],[["רבי יוסי פותח בפסוק ״הן יבושו ויכלמו כל הנחרים בך״. הקדוש ברוך הוא עתיד לקיים לישראל את כל הטובות שהבטיח להם מפי נביאי האמת. ישראל סובלים צרות רבות בגלות, ובלי התקווה לטובות האלה לא היו יכולים לעמוד בה. הם נכנסים לבתי המדרש, פותחים ספרים, קוראים בתורה את ההבטחות שהם מחכים לקיומן ומתנחמים בגלותם.","Rabbi Yosay opens with the verse that says all who are angry with Israel will be ashamed and disgraced. G-d will bring Israel all the good He promised through the true prophets. Israel suffers many hardships in exile and could not endure it without the hope of that promised good. They go to the study houses, open the books, see in the Torah what G-d promised and what they are waiting for, and take comfort in exile."],["שאר העמים מחרפים את ישראל: איפה אלוהיכם, ואיפה הטובות שאתם מצפים להן? וכי כל העמים יתביישו מפניכם? על רקע זה הזוהר קורא את הפסוק ״שמעו דבר יהו״ה החרדים אל דברו״. החרדים הם אלה שסבלו צרות ושמעו שמועות קשות, זו על גבי זו וזו אחר זו. כמו שנאמר ״קול חרדה שמענו פחד ואין שלום״, כך הם חרדים לדברו בכל פעם שנעשה דין.","The other nations taunt Israel: Where is your G-d, and where are the good things you expect? Will all the nations really be put to shame before you? Against this background, the Zohar reads the verse that calls on those who tremble at G-d’s word to listen. They have suffered hardships and heard alarming reports, one on top of another and one after another. As the verse says, “We heard a sound of trembling; there is fear and no peace.” They tremble at His word whenever judgment is carried out."],["הזוהר מזהה את ״אחיכם שונאיכם״ עם בני עשו. את ״מנדיכם״ הוא מסביר בעזרת הקריאה ״סורו טמא״: לדבריו, אין עם שמבזה את ישראל ויורק בפניהם כבני אדום, האומרים שכולם טמאים כנידה. כך הזוהר מפרש את ההרחקה שבפסוק.","The Zohar identifies “your brothers who hate you” as the descendants of Esau. It explains “those who cast you out” through the cry “Away, unclean!” It says that no people insults Israel to their faces and spits in their faces as the people of Edom do, saying that all of them are ritually impure like a woman during menstruation. That is how the Zohar reads the rejection in the verse."],["הזוהר שם בפי הלועגים את הפסוק ״למען שמי יכבד יהו״ה״. הם טוענים שהם בני האל החי, ששמו יתכבד בהם, ושהם שולטים בעולם בזכות עשו שנקרא ״בנו הגדול״. גם הקדוש ברוך הוא נקרא ״גדול״; על סמך הכינוי המשותף הם מייחסים לעצמם את הכבוד שבפסוק. לעומת זאת הם מכנים את ישראל הקטנים מכולם, על שם ״יעקב בנה הקטן״. הם שואלים איפה אלוהי ישראל ואיפה הטובות שיביישו את העמים לנוכח שמחת ישראל, ואומרים בלעג: הלוואי שנראה את שמחתכם, כמו שאתם אומרים!","The Zohar puts the words “For the sake of My name, let G-d be glorified” in the mockers’ mouths. They claim to be children of the living G-d, to bring honor to His name, and to rule the world because Esau is called “his elder son.” G-d too is called “great,” and they use the shared Hebrew word to claim the verse’s honor for themselves. By contrast they call Israel the least of all, pointing to “Jacob her younger son.” They ask where Israel’s G-d is and where the blessings are that will shame the nations when Israel rejoices. They jeer, “If only we could see your joy, as you say!”"],["על דברי הלעג משיבה רוח הקודש: ״והם יבושו״. הלועגים הטילו ספק בציפיית ישראל שהעמים יתביישו; התשובה מחזירה את הקללה אל הלועגים עצמם. לכך חוזר הזוהר לפסוק ״הן יבושו ויכלמו כל הנחרים בך״: אלה שנחיריהם התרחבו מרוב כעס על ישראל בגלות הזאת הם שיתביישו כשיראו את הטובות שישראל זוכים להן.","The Holy Spirit answers the taunt: “But they will be ashamed.” The mockers had scoffed at Israel’s expectation that the nations would be ashamed; the reply turns the curse back on the mockers themselves. The Zohar returns to the opening verse about those who are angry with Israel: the ones whose nostrils flared in anger at Israel in this exile will themselves be ashamed and disgraced when they see the good that comes to Israel."]]],"תצוה|יום רביעי":["shimos-original","4e00ae16db2a3cbb06d584e5561094f4d922df8eb75ea05be0fd7193df8137b4",["9dd88a83ba7946673ef321ccf6f83c80b01d0e2b1935819d7223e3c169a632f1","649682acd0032a20c0647b645b7920645ec75a4acfd8593b529b84fa97451875","16bae6975af772a15522c4056495fe29ab13dd61a3739eea7e6cc628f9df0321","7ebae8937f570c5feec67b354a711c5810986985549bdf21a62dfd62e53856d3","59f7a41deb32188c8fbdc60427d4ba80c580c232498c6af5a38b69fdeb6e9574"],[["הזוהר מבדיל בין רוגזם של חכמים לכבוד התורה לבין כעס בעניינים אחרים. הוא מתאר את הכעס מן הסוג השני כאילו האדם מפנה מקום בנפשו לאל זר. גם לאחר שהאדם מיטהר לגמרי, עוקר את האל הזר לתמיד ומשתדל להתקדש ולמשוך עליו קדושה, ההתקדשות מחדש אינה מובטחת; הקדושה שעזבה אינה חוזרת למקומה.","The Zohar distinguishes the sages' anger for the honor of Torah from anger over other matters. It depicts the second kind as making room in the soul for a foreign god. The question is therefore not just whether the feeling has passed. Even after the person purifies themselves completely, uproots the foreign god for good, and strives to become holy and draw holiness upon themselves, renewed sanctification is not assured; the holiness that fled does not return to its place."],["לפי ההבחנה שבקטע, טומאות אחרות פוגעות בגוף מבחוץ, ואילו הכעס הזה מתואר כפוגע בגוף מבפנים ומבחוץ וגם בנפש. הזוהר קורא את האזהרה ״חדלו לכם מן האדם אשר נשמה באפו״ כרמז לכך שהקדושה נדחקת ממקומה מחמת הכעס, ובסוף מעמיד זה מול זה את האיסור לעשות אלוהי מסכה ואת הציווי לשמור את חג המצות.","The passage distinguishes other impurities, which affect the body from outside, from this anger, which affects the body within and without and reaches the soul. It reads the warning about a person 'whose breath is in his nostrils' as a hint that holiness is displaced because of anger. At the end it sets the prohibition on making molten gods alongside the command to keep the Festival of Matzos."]]],"פקודי|יום ראשון":["shimos-original","d29d0ff299954544aec75ca24c9302ac5731b38d6ed014eab01a9ec83a78521b",["dbb76ffeb39f3323ebdae02914ffffa4ed3e05da837b16692fb0feb60e4cd2de","cdd27e710de747f96c166cebadba9350c50a887d7c3368475a1efca9b0ed130f","8253524bc520740e24b5c0ba2c0dddaddb6a95da0f73561c72b215d314d31c18"],[["רבי ייסא שואל מדוע היה צורך למנות את מלאכת המשכן לאחר שהחכמים כבר עשו אותה. המניין, לפי הזוהר, לא רק תיעד את העבודה אלא קיים כל מעשה במקומו. ישראל רצו בחשבון כשם שרצו בנדבה, וקיום המלאכה נקשר לרצונם גם בסופה.","Rabbi Yisa asks why the work of the Tabernacle had to be counted after the craftsmen had already done it. In the Zohar's reading, the count does not just record the work; it establishes each item in its place. Israel embraces the accounting as it embraced the giving, and the work is sustained by that willingness at its end as well as at its beginning."],["ישעיהו קושר אמונה לעתים. הזוהר קורא זאת על קביעת עתים לתורה בכוונה לשם שמים, ומתאר את יראת ה׳ כאוצר שממנו יוצאים הדברים הגנוזים במניין; גם ההוצאה במניין נקראת אמונה. אם כאן היה צריך להראות נאמנות, על אחת כמה וכמה בשאר ענייני העולם. מכאן חוזר הקטע למשכן: הקב״ה גילה לכל ישראל את סוד נאמנותם בכל מה שעשו.","Yeshaya connects faithfulness with times. The Zohar reads this as setting times for Torah study with one's intention directed to Heaven. It pictures fear of G-d as a treasury whose hidden contents come forth by count, and calls this faithfulness. If faithfulness had to be shown here, all the more so in ordinary affairs. The passage thus returns to the Tabernacle: G-d made known to all Israel the mystery of their faithfulness in everything they had done."]]],"כי תשא|יום חמישי":["shimos-original","700f2c71c610949fa2e251d6f80e85654a01a600afcd9cee6d801f7090be4650",["6b3e31c38b2e17dfc74188e2b85f0fd1a4a7a80d7496e71a618df6713d2561b4","4494907a2c353da162bbc2e2ea934435d32b2c035d5be27bea3e276cd8ed35ec","aa4c7bafc8e18bc52a3081a6c72c7381d5ebace7dc5f04c2114f3ea97f8601f4","6353b2d68c1f29d9d108d8d86d3425f9dfdf984e61481c3422f7a2c8b585ca6e","94b71afa342e9a496cbbf33b4af5ced62dd66849eaaaec7e4992ab296c770734","7a8f5f8aa6222aa319dbd5ff0ba51ed3d8fccf55b59bd862022af87852c44227"],[["שני חכמים קוראים אחרת את השם ״אהל מועד״. רבי אלעזר שומע במועד יום שמחה שבו מתווספת ללבנה קדושה, ורואה בשם רמז לאוהל שהורחק ולא נפגם. רבי אבא שומע במועד הגבלת זמן. האוהל נועד קודם להעניק חיים בלי קץ, שאין המוות שולט בהם; עתה הוא נפגם, ולחיים בעולם נקצב זמן. חיבור הלבנה והשמש נעשה מעתה מזמן לזמן.","Two sages read the name 'Tent of Meeting' differently. Rabbi Elazar hears in 'meeting' a joyful festival when the moon receives added holiness, and sees the name as a hint to a tent withdrawn unharmed. Rabbi Abba hears instead an appointed limit. The tent was formerly for granting unending life beyond death’s reach. Now it is impaired and life in the world is allotted a fixed span. The moon and sun now unite from time to time."],["הזוהר נותן להבחנה הזאת תמונה נוספת. השמאל שבקדושה מעורר אהבה ומחבר את הלבנה למקור אורה, ואילו השמאל שלמטה מושך אותה משם. אורה מחשיך והיא נדבקת בנחש; מפני שהיא דבקה בו והתרחקה מעץ החיים, הלבנה מושכת את המוות למטה, לכול. הזוהר קושר זאת לטומאת המקדש: הלבנה נשארת חשוכה עד הזמן הקצוב, שבו היא נתקנת ושבה להאיר. זהו ״אהל מועד״. אפילו יהושע, שלא מש מתוך האוהל, מת רק בעטיו של הנחש, שהתקרב ופגם במשכן כבתחילה. כשם שנפגמה הלבנה, כך נפגם גם הוא. הקטע חותם בשבח הצדיקים היודעים את סודות התורה, דבקים בה ומקיימים ״והגית בו יומם ולילה״; בזכותה יזכו לחיי העולם הבא.","The Zohar develops the distinction through another image. The holy left awakens love and joins the moon to its source of light, while the lower left draws it away from that source. The moon’s light darkens, and the moon clings to the serpent. Because the moon clings to the serpent and has withdrawn from the Tree of Life, it draws death down to all. The Zohar links this to the defilement of the Sanctuary: the moon remains dark until the appointed time, when it is restored and shines again. This is the “Tent of Meeting.” Even Yehoshua, who did not leave the tent, died only through the agency of the serpent, which drew near and blemished the Tabernacle as before. Just as the moon was blemished, so was he. The passage closes by praising the righteous who know Torah’s secrets, hold fast to it, and fulfill ‘meditate on it day and night’; through Torah they will merit life in the World to Come."]]],"תרומה|יום ראשון":["qualified-daily-spans","9d170849aafbaf045110e861ed6fa8213f27ff7905d50927fa09ac499fe0fe88",["624524d80eda6a6e75cb13cd5d1c8ccd45c776a40b09b388a9548e6f75aca598","ecb46ca54fd6b61356ceadf2f983d0fdd851d60de81ad55110b070c645299eb1","82fecbb09bf3537c55a231f4ad22a3bc3bf4f6553bae1402829689a4b6c8edb0","970a245d479f1ab1dd4ffecb157418bbaa3adcbbaa0a0c98232a18457b5f0a15","0b06a013737434d327872a240eb8449ba0ce3594e9ddf93eef0166dda90c0c4f"],[["הקטע מתחיל בהזמנה: הקב״ה קורא לישראל להתקרב, והם מתכנסים בבית הכנסת. הזוהר קורא את ״ומשחרי ימצאנני״ על מי שמגיע ראשון וממתין: הוא זוכה לעמוד לצד השכינה במדרגת צדיק. מכאן עולה שאלה: איך מתיישבת הקרבה לאדם אחד עם הכעס שמתואר כשאין עשרה בבית הכנסת?","The passage starts with an invitation: G-d calls Israel to draw near, and they gather in the synagogue. The Zohar reads “Those who seek me early will find me” in light of the person who arrives first and waits. This person stands alongside the Divine Presence in what the Zohar calls “the rank of a righteous person.” That raises a question: how can one person enjoy this closeness if G-d is said to be angry when He finds fewer than ten there?"],["המשל מבחין בין איחור לבין מצב שבו איש אינו בא. מלך מזמין את אנשי העיר למקום ולזמן שקבע. אחד מקדים ומספר למלך שהשאר בדרך; המלך יושב ומשוחח איתו, והוא נעשה לידידו. כשכולם באים, המלך מתפייס איתם ומשלח אותם לשלום. בתמונה ההפוכה, אנשי העיר אינם באים ואין אפילו מקדים שיוכל לדבר בשמם; אז המלך כועס.","The parable distinguishes between a delay and no one coming at all. A king summons the townspeople to meet him at a set time and place. One arrives early and says the rest are on their way. The king sits and talks with him, and he becomes the king’s friend. When everyone arrives, the king is reconciled with them and sends them off in peace. In the opposite case, the people do not come, and no one has arrived early to speak for them; then the king is angry."],["בנמשל, השכינה מוצאת את המקדים שמחכה לאחרים, ובזכות ההמתנה הזאת נחשב כאילו כולם כבר שם. זה הדגש בקריאת ״מדוע באתי ואין איש״: לא נאמר ״ואין עשרה״, אלא חסר אותו אדם שיכול להתחבר לשכינה ולעמוד לצדה. הלשון ״איש האלוהים״ ממחישה כאן את העמידה לצד השכינה במדרגת צדיק. הקשר נמשך: אם אותו אדם אינו בא ביום אחר, השכינה שואלת עליו.","In the Zohar’s application of the parable, the Divine Presence finds the early arrival waiting for the others. Because this person is waiting for them, it is as though they were all already there. That is the point of the question “Why did I come and find no one?” The verse does not say “and there was no group of ten”; it singles out the absence of someone who could join the Divine Presence and stand alongside it. The Zohar invokes “man of G-d” to illustrate standing alongside the Divine Presence in the rank of a righteous person. The bond continues: if the person fails to come another day, the Divine Presence asks about him."]]],"ויקהל|יום שני":["qualified-daily-spans","fb4b876ae43bf957a6bbca3f7ea875eac89755b834b2af702070cd06e4aa3153",["eb692f96078324dd94078da4cfc80f0e6801e0b7d07a17faac51e9d37b0d83dc","399f392ca45e5bfc479066fcebe1b6b9d4f7b669b9542e8f23a77c33fd25d737","6bac91a0580d792ab5f8d04cf7b3cbd594e08d2ed4eae695163e72cd6f12cf44","01417fd641dff261072786b724082653729129af7d1cf96d3a901fc9f75cadd8","4e665770c89da41005a8dc033b0e4ef1f023b0c8688ef06e70fcc6268828a0e9"],[["הדובר אומר ששמע את הסוד מן המאור הקדוש ושניתנה לו רשות לגלותו רק לחסידים שאליהם הוא מדבר. בשעה שהמטרוניתא מקבלת נפשות ורוחות בדבקות אחת, אדם מכוון לכך את לבו ואת רצונו ומוסר את נפשו כדי שתיכלל באותה דבקות. אם נפשו מתקבלת אז עם הנפשות, הרוחות והנשמות שהיא מקבלת, הוא נקשר בצרור החיים בעולם הזה ובעולם הבא.","The speaker says he heard this secret from the holy lamp and was allowed to reveal it only to the devout people he is addressing. When the royal lady receives souls and spirits in a single bond, a person directs heart and will toward it and entrusts their soul so it can be included in that bond. If the soul is received with the souls, spirits, and breaths of life she is gathering, that person is bound in the bond of life in this world and in the world to come."],["הזוהר מתאר את חיבור המלך והמטרוניתא מכל הצדדים ואת המטרוניתא המתעטרת בנשמות מלמעלה ומלמטה. אדם שמכוון לכך ומוסר את נפשו בדבקות נקרא בפי הקב״ה ״שלום״ למטה, בדומה ל״שלום״ שלמעלה, המברך את המטרוניתא, כולל אותה בחיבור ומעטר אותה. הזוהר דורש את לשון הפסוק ״ויקרא לו״ ואת הכינוי ״שלום״, ואומר שהאדם נקרא כך למעלה כל ימיו מפני שגם מלמטה פועל את החיבור ואת העיטור הזה.","The Zohar describes the King and the royal lady being joined from all sides, and the royal lady being crowned with souls from above and below. G-d calls a person who directs heart and will toward this and entrusts their soul in devotion “Peace” below, in the likeness of the “Peace” above, who blesses the royal lady, draws her into the union, and crowns her. The Zohar takes the verse’s wording about calling him “Peace” in this sense, and says that the person is called this above throughout life for bringing about that joining and crowning from below."],["לפי הזוהר, כשאדם זה נפטר, נשמתו עולה ובוקעת דרך כל הרקיעים בלי שיעכבו אותה. הקב״ה קורא לה בלשון ״יבא שלום״, החוזרת לכינוי ״שלום״, והשכינה מדברת בלשון של מנוחה על המשכבות. שלושה עשר הרים של אפרסמון טהור נפתחים לפניה, ואיש אינו מעכב אותה. הזוהר משבח את מי שמכוון לכך את לבו ואת רצונו וחוזר לפסוק על נדיב הלב המביא את התרומה אל המלך העליון.","The Zohar says that when this person dies, their soul rises and breaks through all the heavens unhindered. G-d calls to the soul, “Let Peace come.” The call echoes the name “Peace,” and the Divine Presence speaks of resting on their beds. Thirteen mountains of pure balsam open before the soul, and no one holds it back. The Zohar praises the person who directs heart and will toward this and returns to the verse about a person whose heart moves them to bring the offering to the heavenly King."],["רבי אבא אומר שרבי שמעון עדיין בחיים, ושהוא בוכה לא עליו אלא על החברים ועל העולם. הוא מדמה את רבי שמעון לנר המאיר למעלה ולמטה: מאורו שלמטה מאירים כל בני העולם. הוא שואל מי יאיר לעולם באור התורה כשהאור שלמטה יסתלק אל האור שלמעלה. אחר כך הוא קם ונושק לרבי חייא, אומר לו שהדברים האלה היו בידו, ורואה זכות בכך שהקב״ה שלח אותו להצטרף אליהם.","Rabbi Abba says that Rabbi Shimon is still alive and that he weeps not for him, but for the companions and for the world. He likens Rabbi Shimon to a lamp that shines above and below: its light below illuminates everyone in the world. He asks who will give the world the light of Torah when the light below departs into the light above. He then gets up and kisses Rabbi Chiya, tells him that he had these teachings in his keeping, and counts it a privilege that G-d sent him to join them."]]],"תצוה|יום שלישי":["qualified-daily-spans","c7ca1c8af7a6280e4610bc3cebda9dc35dd04e8c51f81b429e83d8282e05ea44",["c5539b86ae9099deadbfa64adf1522cb0d9ec13409ffa4e2f86e4d26adb35f96","ac8503d8ffc349e677d66bb29263818ff85cc7963104febe88ff900d969fcc3d","0547b5626b3e1976b6e69bee98190b182161aa1c383e74bb75f0f4ccf060bf3d","b1f9d1a20adf1260fe2c9447fdd1eb50b0eb2bf0bdb3a848fec4318e820e9182","47821d387f9fefec07e60256bfa4361877ff47561c616337bc740cea37f156d7"],[["רבי יהודה פותח באזהרת ישעיה להתרחק מן האדם ״אשר נשמה באפו״. הזוהר קושר זאת לאנשים שסרו מדרך טובה ומטמאים את נפשם. ה׳ ברא את האדם בדמות עליונה ונפח בו רוח קדושה — בנוסח אחר, נשמה קדושה. הנשמה היא העליונה מבין השלוש, והיא מאפשרת להכיר את מצוות ה׳ ולשמור אותן. מי שמפנה אותה לעבודה אחרת מטמא אותה ויוצא מעבודת ה׳, שכן נפש, רוח ונשמה מצטרפות והן אחד.","Rabbi Yehuda opens with Yeshaya’s warning to keep away from the person “whose breath is in his nostrils.” The Zohar connects this to people who have turned from a good path and defile their souls. G-d formed the person in an upper likeness and breathed a holy spirit into him, or a holy soul in an alternate reading. The soul is the highest of the three; it enables a person to know and keep G-d’s commandments. Whoever puts the soul to use in alien worship defiles it and leaves G-d’s service, because nefesh, roo'ach, and nishumuh join together as one."],["איך אפשר להכיר אדם ולדעת אם להתקרב אליו או להתרחק ממנו? הזוהר מציע להתבונן בו בשעת כעס: אם הוא שומר על נשמתו הקדושה ואינו עוקר אותה כדי להכניס אל זר במקומה, הוא מתואר כעבד נאמן וכאדם שלם. נוסח חלופי מדגיש גם את הלימוד מדרכיו של אדם כזה.","How can one tell whether to draw close to a person or keep away? The Zohar looks at the person in a moment of anger. If he guards his holy soul and does not uproot it to let a foreign god take its place, the passage describes him as a faithful servant of G-d and a person who is whole. An alternate wording also emphasizes learning from such a person’s ways."],["על הצד ההפוך מביא הזוהר את הפסוק מאיוב ״טורף נפשו באפו״. הוא קורא את ״באפו״ בישעיה כלשון כעס: האדם עוקר ומטמא את נשמתו בכעסו, ובמקום הקדושה שורה בו אל זר. לכן הזוהר מדמה התחברות לאדם כזה ואף דיבור עמו להתחברות לעבודה זרה. את ההימנעות מהסתכלות בפניו הוא קושר בהשוואה נפרדת לכתוב ״אל תפנו אל האלילים״.","For the opposite case, the Zohar invokes the verse in Job about a person tearing his own soul in his anger. It hears “in his anger” in Yeshaya’s words that can mean “in his nostrils”: the person uproots and defiles his soul in anger, and a foreign god takes the place of holiness. The passage therefore likens keeping company with such a person, even speaking with him, to association with idolatry. In a separate analogy it connects not looking at his face with the verse “Do not turn to idols.”"],["הקטע מבחין בין הכעס שתואר קודם לבין כעסם של חכמים. הוא מתאר את כעס החכמים כדבר טוב שמקורו באש התורה, ומביא את דברי ירמיה שבהם ה׳ מדמה את דברו לאש.","The passage distinguishes the anger just described from the anger of Torah sages. It calls the sages’ anger good and traces it to the fire of Torah, citing Yirmeya’s verse in which G-d compares His word to fire."]]],"כי תשא|יום רביעי":["qualified-daily-spans","655a4c4989d698633a5fddbc58217af73b987125f67f7ea6bbf7a92a6d550311",["c91c1ea7e6c72f4fbcb11a97b441c343a1a03c2413cd0f747ce7f3fcde715bbc","a5f5330b10893cfd8bd7195f6e9f3dce584c54ba00eb160954ad6bb316e7651c","a5f54913cf128f3c42bc9bba2c0568da2bddf1c58c93214b2bb930b212bb0ed8","b71fbe55fa952dd855e4e691da5e6cfb45ac0b75ccb4889437c04ee1c15a880f"],[["מובא כאן נוסח חלופי של המקור; ייתכנו הבדלי לשון מן הנוסח שבחק לישראל.\n\nכשישראל עמדו על הר סיני, לפני שחטאו, עברה מהם זוהמת הנחש, שכן היצר הרע בטל אז מן העולם וישראל דחו אותו מעליהם. הם נאחזו בעץ החיים, עלו ולא ירדו; הם ידעו וראו מראות עליונים, עיניהם הוארו, והם שמחו לדעת ולשמוע. הקדוש ברוך הוא חגר אותם בחגורות העשויות מאותיות השם הקדוש, כדי שהנחש לא יוכל לשלוט בהם ולטמא אותם כבתחילה.","An alternative recension of the source is given here; its wording may differ from the recension in Chok LiYisroel.\n\nBefore Israel sinned, when they stood at Mount Sinai, the serpent’s impurity left them, for the evil inclination was then gone from the world and Israel drove it away from themselves. They held fast to the Tree of Life, rose and did not descend. They attained knowledge and beheld heavenly visions; their eyes lit up, and they rejoiced in knowing and hearing. G-d girded them with belts made of the letters of the holy Name, so the serpent could not rule over them and make them impure as before."],["בחטא העגל איבדו ישראל את המדרגות והאורות העליונים ואת חגורות המגן שבהן התעטרו מכוח השם הקדוש העליון. הם משכו על עצמם שוב את הנחש הרע והביאו מוות לעולם כולו. הזוהר מציב זה מול זה את מה שראו לפני החטא ואת מה שלא יכלו לראות אחריו: קודם ראו את היד הגדולה, וכולם ראו את האורות העליונים והוארו באספקלריה המאירה. הזוהר מזכיר גם ש״כל העם רואים את הקולות״. על הים ראו ולא פחדו, ואמרו ״זה אלי ואנוהו״. אחרי החטא לא יכלו אפילו להביט בפני משה המתווך: אהרן וישראל ראו שעור פניו קורן ופחדו לגשת אליו.","Through the sin of the calf, Israel lost the higher levels and lights and the protective belts that had adorned them from the holy Name above. They drew the evil serpent back upon themselves and brought death to the whole world. The Zohar contrasts what they saw before the sin with what they could no longer see afterward. Before it they saw the great hand, and all saw the heavenly radiance and were lit up through a shining mirror. The Zohar also cites “All the people saw the sounds.” At the sea they saw without fear and said, “This is my G-d, and I will glorify Him.” Afterward they could not even look at the face of Moshe, their intermediary: Aharon and Israel saw the skin of his face shine and were afraid to approach him."],["הזוהר קורא את הסרת העדי שקיבלו בהר חורב כאובדן המגן שקיבלו בסיני כדי שהנחש הרע לא ישלוט בהם. רבי אלעזר שואל מדוע מיד אחר כך מסופר שמשה נטה את האוהל הרחק מן המחנה. משה הבין שהמגן העליון הוסר ומעתה הנחש הרע יבוא לשכון בין ישראל. אם המקדש יעמוד בתוכם, הוא ייטמא. לכן העביר משה מיד את האוהל אל מחוץ למחנה, הרחק ממנו: הוא ראה שעכשיו הנחש יוכל לשלוט, בניגוד למצב שקדם לכך.","The Zohar reads the removal of the ornaments they had received at Mount Horeb as the loss of the protection Israel received at Sinai so the evil serpent could not rule over them. Rabbi Elazar asks why the next verse tells of Moshe pitching the tent far outside the camp. Moshe realized that the heavenly protection was gone and that the evil serpent would now come to dwell among Israel. If the sanctuary were to stand among them, it would become impure. So Moshe immediately moved the tent far outside the camp: he saw that the serpent would now be able to rule, unlike before."]]],"ויקהל|יום ראשון":["qualified-daily-spans","d621d7218a39f0873e9afa9275e97da37e577caab4d87edb7b116422af0d4780",["33de8b67853129bbd260f0bbc6c945df355743f2347fa57b2d1d9405def1a8b3","1257945284194ec2fb03e40f46286f39a802effb7681079d2a5181ccf6f1e2a5","f4af74fe52c4b12e6b791d74b790898dcfdc35a92a2c1ef6d64b3a08bd8ed0c6"],[["הזוהר שואל מה מלמדת המילה ״יביאה״ בפסוק על תרומת נדיב הלב. תשובתו עוסקת בתפילה: יראת ה׳ וכוונת הלב והרצון פועלות תיקון למעלה. בדימוי שבקטע, האישה מתקשטת לקראת בעלה באמצעות שירת המלאכים למעלה ותשבחות ישראל למטה. בחלק של התפילה שנאמר בישיבה מכינים את נערותיה ואת כל השייכים לה, וכולם מתקשטים עמה. כשמגיעים ל״אמת ויציב״, נשלמת הכנתן של האישה ונערותיה; ובהגיעם ל״גאל ישראל״ מתואר השלב שבו כולם צריכים לעמוד.","The Zohar asks what the word “bring” teaches in the verse about the offering brought by someone whose heart moves them to give. It answers by turning to prayer: when people revere G-d and direct their hearts and wills in prayer, they set things in order above. In the image, the woman adorns herself for her husband through the angels’ song above and Israel’s praises below. In the part of the prayer said while seated, her attendants and all who belong to her are prepared, and they all adorn themselves alongside her. When they reach “True and firm,” she and her attendants are made ready; at “Who redeemed Israel,” the passage reaches the point when all are to stand."],["ב״אמת ויציב״ נערותיה מוליכות אותה אל המלך העליון, וב״גאל ישראל״ המלך יוצא לקראתה. הזוהר מתאר את העמידה לפניו ביראה וברעדה ואת המפגש ביניהם: תחילה יד ימין, אחר כך יד שמאל מתחת לראשה, ואז חיבוק ונשיקה. אלה שלוש הברכות הראשונות. בתוך הסדר הזה הפה, הלב והרצון מכוונים יחד. כשהמלך והמטרוניתא שמחים בחיבורם, הזוהר מתאר זאת כשעת רצון לבקשות.","At “True and firm,” her attendants escort her toward the heavenly King. At “Who redeemed Israel,” the King comes out to meet her. The Zohar pictures standing before him in fear and trembling, and describes their meeting: first he holds out his right hand, then places his left under her head, then an embrace and a kiss. These are the first three blessings. In this order of prayer, mouth, heart, and will are directed together. When the King and the royal lady delight in their union, the Zohar calls it a favorable time to make requests."],["אחרי הבקשות באות שלוש הברכות האחרונות. הן מעוררות שמחה נסתרת, והמטרוניתא מתברכת בדבקות אחרת. המתפלל מתכונן לצאת מלפני המלך והמטרוניתא ולהשאירם בשמחתם, ובכל זאת רוצה שהנמצאים למטה יתברכו מן הברכות של השמחה הזאת. הזוהר קושר את נפילת הפנים למסירת הנפש בין הנפשות שהמטרוניתא מקבלת באותה שעה, ואומר שזו השעה שבה צרור החיים עומד כראוי.","After the requests come the last three blessings. They awaken a hidden joy, and the royal lady is blessed in a different union. The person praying prepares to leave the King and the royal lady to their joy, while still wishing that those below receive the blessings of that joy. The Zohar links falling on one’s face with entrusting one’s soul among the souls the royal lady receives at that moment, and says that this is when the bond of life is as it should be."]]],"ויקהל|יום רביעי":["qualified-daily-spans","4f0a7e1eeff69e26949c8752c4c64ae2dc5617998e9a72f1047c08d8a2fd64ae",["f3ee2a355cf8666fb6925404e23861afc60fb7dcd02b399ed0ef29778508edd7","d447cc276a592f0756b08acac24dbb72b0756c456b78c3026c19c6e00797ef90","b696ddbdd9b3e6ddc9480ff8075102deaf02dd7442f860b520895bf60b3fd7cd","fe9a0eb6ad26bf8541ec5dcab7d524f6d8b443b13ec6a180e3d9c6252d81c5fc","3013c3512e3fdfaa8d49c3d92401ea03183e52c6acd722ed16a77f0b14e49f88"],[["הזוהר שואל מדוע, כשהחל הנגף, נאמר לקחת מחתה, לשים בה אש מן המזבח ולתת עליה קטורת. הפסוק מספר שהקצף יצא מלפני ה׳ והנגף החל; הזוהר מסביר שרק הקטורת שוברת את כוח הצד האחר. לדבריו אין דבר חביב לפני הקב״ה כקטורת. הוא משווה אותה לקטורת שעושים בני אדם: אם ריחה ועשנה מבטלים כשפים ודברים רעים בבית, על אחת כמה וכמה הקטורת שבפסוק.","The Zohar asks why, when the plague began, the verse called for a fire pan, fire from the altar, and incense. The verse says that wrath had gone out from before G-d and the plague had begun; the Zohar explains that incense alone breaks the power of the Other Side. It says that nothing is as dear to G-d as incense, and compares it with incense that people make: if its scent and smoke can drive sorcery and harmful things from a home, how much more so the incense in the verse."],["הזוהר מציג כגזרה העומדת לפני הקב״ה את ההגנה על מי שמתבונן בפרשת הקטורת וקורא אותה בכל יום בכוונה: מפני דברים רעים וכשפים, פגעים, מחשבות רעות, דין רע ומגפה. לפי הזוהר, אותו אדם לא יינזק כל אותו יום, מפני שהצד האחר אינו יכול לשלוט בו. רבי שמעון אומר שאילו ידעו בני האדם את מעלת מעשה הקטורת לפני הקב״ה, היו שמים כל מילה ממנה על ראשם ככתר זהב. לדבריו, מי שעוסק בפרשה צריך להתבונן במעשה הקטורת. אם הוא מכוון בה בכל יום, יש לו חלק בעולם הזה ובעולם הבא, המגפה מסתלקת ממנו ומן העולם, והוא ניצל מדיני העולם הזה, מכוחות הרע, מדין גיהינום ומדין המלכות האחרת.","The Zohar presents this as a standing decree before G-d: a person who reflects on the incense passage and reads it each day with attention is protected from harmful things, sorcery, misfortunes, evil thoughts, adverse judgment, and plague. The Zohar adds that the person will not be harmed throughout that day, because the Other Side cannot rule over them. Rabbi Shimon says that if people knew how exalted the incense rite is before G-d, they would wear each word of the passage like a gold crown. He says that whoever studies the passage needs to reflect on the incense rite. If they direct their intent to it each day, they have a share in this world and the world to come, plague withdraws from them and the world, and they are delivered from the judgments of this world, from evil forces, from judgment in the place of punishment after death, and from the judgment of the other kingdom."],["כשהעשן עולה בעמוד, הכהן רואה את אותיות סוד השם הקדוש פורחות באוויר ועולות בעמוד. לאחר מכן מרכבות קדושות מקיפות את עמוד העשן מכל צד עד שהוא עולה באור ובשמחה, והוא משמח את מי ששמח. הזוהר מתאר את הקטורת כקושרת קשרים למעלה ולמטה כדי לאחד את הכול, ואומר שבכך מתכפר על יצר הרע ועל עבודה זרה. הלשון ״דאיהו סטרא אחרא״ (״שהוא הצד האחר״) באה מיד אחר כך, בלי לפרש למה מוסב ״הוא״.","As the smoke rises in a column, the priest sees the letters of the mystery of the holy Name flying in the air and rising in the column. Afterward, holy chariots surround the smoke column on every side until it rises in light and joy; it gladdens those who rejoice. The Zohar portrays the incense as making bonds above and below to unite everything. It says that this atones for the evil inclination and idol worship. The source immediately adds “which is the Other Side,” without spelling out the referent."]]]});
  function shimosReviewedStudyAid(row, route, language) {
    if (language === 'original' || !Object.prototype.hasOwnProperty.call(SHIMOS_REVIEWED_AIDS,row.key) ||
        row.fieldRole !== 'original-source' || row.disposition !== 'SOURCE_RANGE_APPROVED') return '';
    var entry=SHIMOS_REVIEWED_AIDS[row.key], bankPin=route==='shimos-original' ? SHIMOS_ZOHAR_SHA256 : ZOHAR_DAILY_SHA256;
    if (entry[0]!==route || bankPin!==(route==='shimos-original' ? '072225821b08d2a7fd93b4e8ba6a04cb13b93823cf6be08e83e2b26949df0587' : '25fc97128a539cfc601d7713530a3bf3d684c43b03893bd38aa7db01f6817e8c') ||
        row.rawBodySha256Utf8!==entry[1] || row.spans.length!==entry[2].length ||
        row.spans.some(function (s,i) { return s.ordinal!==i || s.selectedSha256Utf8!==entry[2][i]; })) return '';
    return '<aside class="ck-study-notes" data-field-role="authored-study-aid" aria-label="Study aid">' +
      '<div class="ck-study-notes-label"><bdi lang="he" dir="rtl">עזר ללימוד</bdi> · <bdi lang="en" dir="ltr">Study aid</bdi></div>' +
      '<p lang="he" dir="rtl">עזר ללימוד בלבד — לא תרגום ולא פירוש קלאסי.</p>' +
      '<p lang="en" dir="ltr">A study aid, not a translation or classical commentary.</p>' +
      entry[3].map(function (u) {
        return '<div data-study-aid-unit><p lang="he" dir="rtl">' + zoharEscape(u[0]) +
          '</p><p lang="en" dir="ltr">' + zoharEscape(u[1]) + '</p></div>';
      }).join('') + '</aside>';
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
    var studyAidLanguage=state.language;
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
    }).then(function(row){return zoharReadingHTML(row,true)+shimosReviewedStudyAid(row,'shimos-original',studyAidLanguage);}).catch(function(){return zoharPendingHTML(z,true);});
  }
  function linkedZoharEditions(wk, day) {
    switch (wk+'|'+day) {
      case "משפטים|יום חמישי": return "<details class=\"ck-layer ck-zohar-editions\" data-zohar-edition-day=\"משפטים|יום חמישי\"><summary><bdi lang=\"he\" dir=\"rtl\">נוסחי הקריאה לפי מהדורה</bdi> · Readings by edition</summary><p lang=\"he\" dir=\"rtl\">במפעל החק כתוב אעדי; בתורת אמת ובהידברות כתוב אעדו.</p><p lang=\"en\" dir=\"ltr\">Mifal Hachok reads אעדי; Torat Emet and Hidabroot read אעדו.</p><ul><li><a href=\"https://mifalhachok.org/file/download/3402#page=12\">Mifal Hachok — Thursday Zohar (PDF, pp. 12–13)</a></li><li><a href=\"https://www.toratemetfreeware.com/online/f_01671_part_7.html\">Torat Emet — Mishpatim (Thursday Zohar)</a></li><li><a href=\"https://www.hidabroot.org/article/1202517\">Hidabroot — Mishpatim Thursday</a></li></ul></details>";
      case "ויקהל|יום שלישי": return "<details class=\"ck-layer ck-zohar-editions\" data-zohar-edition-day=\"ויקהל|יום שלישי\"><summary><bdi lang=\"he\" dir=\"rtl\">נוסחי הקריאה לפי מהדורה</bdi> · Readings by edition</summary><p lang=\"he\" dir=\"rtl\">במפעל החק עוברים מ־אוטיב וחדי לאתר אחרא היישר ל־וכמה דאיהו מברך. בתורת אמת ובהידברות מובא ביניהם קטע על סעודות שבת ובו נוסח חלופי בסוגריים על בועז.</p><p lang=\"en\" dir=\"ltr\">Mifal Hachok’s shorter reading goes directly from אוטיב וחדי לאתר אחרא to וכמה דאיהו מברך. Torat Emet and Hidabroot include the intervening passage on the Shabbos meals and a parenthetical alternate reading about Boaz.</p><ul><li><a href=\"https://mifalhachok.org/file/download/3421#page=11\">Shorter: Mifal Hachok — Tuesday Zohar (PDF, pp. 11–13)</a></li><li><a href=\"https://www.toratemetfreeware.com/online/f_01728_part_11.html\">Longer: Torat Emet — Vayakhel (Tuesday Zohar)</a></li><li><a href=\"https://www.hidabroot.org/article/1203856\">Longer: Hidabroot — Vayakhel Tuesday</a></li></ul></details>";
      default: return '';
    }
  }
  var LIVORNO_ORIGINALS = {"ויקהל|יום שלישי":{"schedule":{"vol":"ויקהל","daf":218,"amud":1},"edition":"Chok LiYisroel, Shimos — Livorno 1850–51 (Iraqi Jewish Archive, IJA 385)","proof":"1c20e49d0d51fcf81ee7dc9c4e49752290fe905c5bd5b8ffdae1f6be8eebcc2b","printedReference":"זוהר ויקהל דף רי״ח ע״א","join":" ","lines":["רבי יוסי פתח ואמר ויאכל בעז וישת וייטב לבו מהו וייטב","לבו · דבריך על מזוניה ואוקמוה · ודא הוא רזא דמאן","דמבריך על מזוניה דא אוטיב ללביה ומאן איהו דכתיב לך אמר","לבי · וכתיב צור לבבי וגו׳ · ובגין דברכת מזונא חביבא קמי","קב״ה כל מאן דבריך על שבעא אוטיב וחדי לאתר אחרא ·","וכמה דאיהו מברך בחדוה ובעינא טבא הכי יהבין ליה בחדוה","ובעינא טבא · ובגין כך לא ישתכח עציב כלל אלא בחדוה","ובמלין דאורייתא וישוי לביה ורעותיה למיהב ברכה דא ברזא","דאצטריך רזא הכא לארבע רתיכין שליטין בארבע סטרין ומשריין","אתזנו מההיא ברכתא דשבעא ובאינון מלין דבריך אדם אתהני","ואתרבי ואתעטר ביה · ומאן דמברך אצטריך רעותא בחדוה","ובעינא טבא ועל דא כתיב טוב עין הוא יברך · והכא שפיל","לסיפיה דקרא דכתיב כי נתן מלחמו לדל · דאי לא תימא הכי","האי קרא לאו רישיה סיפיה ולאו סיפיה רישיה · אלא טוב עין","כמה דאוקימנא הוא יברך ודאי בעינא טבא בחדוה · ולאו איהו","למגנא לברכא בחדוה דהא מההיא ברכתא ומההוא חדו נתן","מלחמו לדל אתר דאצטריך לאתזנא מכל סטרין · אתר דלית ליה","מגרמיה כלום אתר דאתהני מכל סטרין ואתכליל מכל סטרין ·","מלין אלין לא אתמסרו אלא לחכימין דידעין רזין עלאין וארחין","דאורייתא · ת״ח בעז טב עינא הוה ותוקפא דמלתא לא הוה ביה","לעלמא · מה כתיב ויבא לשכב בקצה הערמה רזא דכתיב בטנך","ערמת חטים מהכא אוליפנא כל מאן דמברך ברכת מזונא","כדקא יאות בחדוה ברעותא דלבא כד סליק מהאי עלמא אתר","אתתקנא ליה גו רזין עלאין בהיכלין קדישין · זכאה איהו בר נש","דנטיר פקודי דמאריה וידע רזא דלהון דלית לך פקודא ופקודא","באורייתא דלא תליין ביה רזין עלאין ונהורין וזיוין עלאין ובני","נשא לא ידעין ולא משגיחין ביקרא דמאריהון · זכאה חולקהון","דצדיקיא אינון דמשתדלי באורייתא זכאין אינון בעלמא דין","ובעלמא דאתי :"],"count":29,"bodySHA256":"91459ab13e2af108a8274ce5dfece607bc2d8918b68cda0ab5f88046e85e6f8c","inventorySHA256":"8ef75d291c2f4d5467278510674b83d1fd63cfdf572b90670f904a2937022761","archivePage":161},"משפטים|יום חמישי":{"schedule":{"vol":"משפטים","daf":123,"amud":2},"edition":"Chok LiYisroel, Shimos — Livorno 1850–51 (Iraqi Jewish Archive, IJA 385)","proof":"1f5e68749e646044ec3ea238ae877ee199671343d494a1055113e9675f78eb2d","printedReference":"זוהר משפטים דף קכ״ה ע״ב","join":" ","lines":["תאנא כמה זכו דניאל חנניה מישאל ועזריה דאשתזיבו","מאינון נסיוני אלא בגין דלא אסתאבו במיכליהון ·","אמר רבי יהודה כתיב וישם דניאל על לבו אשר לא יתגאל בפת","בג המלך וגו׳ ותאנא בסתימא דמתניתין מיכלא דההוא רשע","בשרא בחלבא הוה וגבינה עם בשרא בר מיכלן אחרנין ודא","סליק ליה בפתוריה בכל יומא · ודניאל דאסתמר מהאי כד רמו","יתיה לגובא דארייוותא אשתלים בצולמא דמאריה ולא שני צולמיה","לצולמא אחרא ועל דא דחילו ארייוותא מניה ולא חכלוהו ·","וההוא רשע בשעתא דמלכותא אתעדי מניה ועם חיות ברא הוה","מדוריה אעדי צולמא דאנפוי מניה ומההוא יומא לא אתחזי","צולמיה צולמא דב״נ · וכל בעירא דאתי אתחזי ליה צולמא","דזיניה ונוקביה והוו אתיין עליה כלהו ובכמה זמנין הוו אכלין","ליה חיוות ברא כד דאתגזר האי עונשא עליה בגין דכתיב והוא","במלכים יתקלס בג״כ כלא יתקלסו ביה כל ההוא זמנא · תא חזי","מה כתיב ולמקצת ימים עשרה נראה מראיהם טוב מכל הילדים","האוכלים את פת בג המלך · נראה מראיהן טוב דצולמא דמאריהון","לא אעדיאו מנהון ומאחריני אעדיאו · מאן גרים האי · בגין","דלא אתגעלו בגיעולי מיכליהון · זכאה חולקיהון דישראל דכתיב","בהו ואנשי קדש תהיון לי :"],"count":19,"bodySHA256":"ea9e00a3a50dec2e498316113f09c2edb65324ef4cb0a8519c0a8d3611c5c2f1","inventorySHA256":"9fa9bb7f830f5cb748d430c5e605541af2a9fa508f94b24b5059d64b1cde62e6","archivePage":102}};
  var LIVORNO_AIDS = {"ויקהל|יום שלישי":{"edition":"Chok LiYisroel, Shimos — Livorno 1850–51 (Iraqi Jewish Archive, IJA 385)","sourceProof":"1c20e49d0d51fcf81ee7dc9c4e49752290fe905c5bd5b8ffdae1f6be8eebcc2b","join":" ","count":29,"bodySHA256":"91459ab13e2af108a8274ce5dfece607bc2d8918b68cda0ab5f88046e85e6f8c","inventorySHA256":"8ef75d291c2f4d5467278510674b83d1fd63cfdf572b90670f904a2937022761","units":[{"en":"Rabbi Yosi reads “his heart was glad” as referring to the blessing Boaz said after eating. The Zohar says that one who blesses after eating his fill benefits and gladdens another realm. As he blesses joyfully and with a generous eye, so what he receives is given with joy and a generous eye.","he":"רבי יוסי קורא את ״וייטב לבו״ על ברכתו של בעז לאחר שאכל. הזוהר מסביר שהמברך לאחר ששבע מיטיב ומשמח מקום אחר. כפי שהוא מברך בשמחה ובעין טובה, כך נותנים לו בשמחה ובעין טובה.","spans":[0,1,2,3,4,5,6]},{"en":"The Zohar adds that joy and words of Torah accompany the blessing and that the person blessing directs his heart and will toward it. It describes four chariots ruling the four directions and camps nourished by the blessing after satiation, and speaks of benefit, growth, and adornment through the words of blessing. “One with a generous eye will bless” connects the blessing with joy and generosity.","he":"הזוהר מוסיף שהשמחה ודברי התורה מלווים את הברכה, ושהמברך נותן אליה את לבו ורצונו. הוא מתאר ארבע מרכבות השולטות בארבעת הצדדים ומחנות הניזונים מברכת השובע, ומתאר כיצד דברי הברכה מביאים הנאה, גידול ועיטור. ״טוב עין הוא יברך״ קושר את הברכה לשמחה ולעין טובה.","spans":[7,8,9,10,11,12]},{"en":"The Zohar reads the two halves of the verse together: from the blessing and its joy the giver shares his own bread with the poor. It identifies the poor here with a realm that has nothing of its own, needs nourishment from every direction, and is integrated from all sides. It says these teachings are entrusted only to sages who know higher mysteries and the ways of Torah, then returns to Boaz as a man with a generous eye.","he":"לפי הזוהר, שני חלקי הפסוק קשורים זה בזה: מתוך הברכה והשמחה הנותן חולק מלחמו עם הדל. הזוהר מזהה כאן את הדל עם מקום שאין לו דבר מעצמו, הזקוק להזנה מכל הצדדים ונכלל מכל הצדדים. הדברים האלה נמסרו רק לחכמים היודעים סודות עליונים ואת דרכי התורה. הזוהר שב ומציג את בעז כבעל עין טובה.","spans":[13,14,15,16,17,18,19,20]},{"en":"The Zohar connects the heap of grain in the story of Boaz with the verse “Your belly is a heap of wheat.” For one who blesses over food properly, with joy and willingness of heart, a place is prepared among the higher mysteries, in the holy palaces, when that person leaves this world. The passage closes by praising those who keep their Master’s commandments and know their mysteries. It calls the righteous who engage in Torah fortunate in this world and in the world to come.","he":"הזוהר קושר את ערמת התבואה שבסיפור בעז לפסוק ״בטנך ערמת חטים״. למי שמברך על מזונו כראוי, בשמחה וברצון הלב, מוכן מקום בין הסודות העליונים, בהיכלות הקדושים בצאתו מן העולם. בסיום הזוהר משבח את מי ששומר את מצוות אדונו ויודע את סודן. על הצדיקים העוסקים בתורה הוא אומר: אשריהם בעולם הזה ובעולם הבא.","spans":[21,22,23,24,25,26,27,28]}]},"משפטים|יום חמישי":{"edition":"Chok LiYisroel, Shimos — Livorno 1850–51 (Iraqi Jewish Archive, IJA 385)","sourceProof":"1f5e68749e646044ec3ea238ae877ee199671343d494a1055113e9675f78eb2d","join":" ","count":19,"bodySHA256":"ea9e00a3a50dec2e498316113f09c2edb65324ef4cb0a8519c0a8d3611c5c2f1","inventorySHA256":"9fa9bb7f830f5cb748d430c5e605541af2a9fa508f94b24b5059d64b1cde62e6","units":[{"en":"The Zohar asks how Daniel, Chananya, Mishael, and Azarya merited to be saved from those trials. It answers that they did not defile themselves with their food.","he":"הזוהר שואל כיצד זכו דניאל, חנניה, מישאל ועזריה להינצל מן הניסיונות. תשובתו היא שלא נטמאו במאכליהם.","spans":[0,1]},{"en":"Rabbi Yehuda cites Daniel’s decision not to defile himself with the king’s food. The Zohar describes what was served at the king’s table, including meat in milk and cheese with meat. When Daniel, who had kept away from this food, was thrown into the lions’ den, he was made whole in his Master’s image, and his image did not change into another. That is why the lions feared him.","he":"רבי יהודה מביא את החלטתו של דניאל שלא להתגאל במאכלי המלך. הזוהר מתאר מה הוגש בשולחנו של המלך, ובכלל זה בשר בחלב וגבינה עם בשר. כשדניאל, שנשמר מן המאכל הזה, נזרק לבור האריות, הוא נשלם בצלם אדונו וצלמו לא השתנה לצלם אחר. משום כך פחדו ממנו האריות.","spans":[2,3,4,5,6,7]},{"en":"By contrast, the wicked king lost his kingdom, dwelt among wild animals, and lost the human image from his face. The Zohar describes how each animal that came saw in him the image of its own kind, and how the females of its kind all came upon him. It links his punishment to the verse “He scoffs at kings”: because he mocked kings, all mocked him throughout that time.","he":"לעומת דניאל, הרשע איבד את מלכותו, ישב בין חיות השדה, וצלם האדם סר מפניו. הזוהר מתאר כיצד כל חיה שבאה ראתה בו צלם בן מינה וכיצד באו עליו כל הנקבות ממינה. הוא קושר את עונשו לפסוק ״והוא במלכים יתקלס״: משום שלעג למלכים, הכול לעגו לו כל אותו הזמן.","spans":[8,9,10,11,12,13]},{"en":"After ten days, Daniel and his companions looked better than the youths who ate the king’s food. The Zohar reads the difference this way: their Master’s image did not leave them, though it left others. It attributes this to their not defiling themselves with impure foods and closes in praise of Israel: “You shall be holy people to Me.”","he":"כעבור עשרה ימים נראה מראם של דניאל וחבריו טוב ממראה הילדים שאכלו ממאכלי המלך. הזוהר קורא את ההבדל כך: צלם אדונם לא סר מהם, ומאחרים סר. הוא מייחס זאת לכך שלא נטמאו במאכלים המטמאים, וחותם בשבח ישראל: ״ואנשי קדש תהיון לי״.","spans":[14,15,16,17,18]}]}};
// Independently transcribed Livorno print only; comparative links remain separate.
  function livornoExactReading(z, key, language) {
    if (!Object.prototype.hasOwnProperty.call(LIVORNO_ORIGINALS, key)) return null;
    var row=LIVORNO_ORIGINALS[key];
    if (!exactFields(z,['vol','daf','amud']) || z.vol!==row.schedule.vol || z.daf!==row.schedule.daf || z.amud!==row.schedule.amud ||
        row.join!==' ' || row.lines.length!==row.count || row.lines.some(function(line){return !line || line.trim()!==line || /[\r\n□]/.test(line);}))
      return Promise.resolve(zoharPendingHTML(z,true));
    var encode=new TextEncoder(), body=row.lines.join(row.join);
    return Promise.all([zoharDigest(encode.encode(body)),zoharDigest(encode.encode(row.lines.join('\n')+'\n'))]).then(function(hashes){
      if (hashes[0]!==row.bodySHA256 || hashes[1]!==row.inventorySHA256) return zoharPendingHTML(z,true);
      var original='<details class="ck-layer ck-zohar" data-field-role="original-source" data-ck-livorno><summary>זוהר — נוסח המקור · Original source — ' + zoharEscape(row.printedReference) + '</summary>' +
        '<div class="ck-zohar-line" data-field-role="original-source" data-stream="livorno-ija385" lang="he" dir="rtl" style="white-space:pre-wrap">' + zoharEscape(body) + '</div></details>';
      var credit='<div class="ck-zohar-qualification" data-field-role="source-qualification"><p lang="he" dir="rtl">חק לישראל ספר שמות, ליוורנו 1850–51, ארכיון יהודי עיראק, IJA 385.</p>' +
        '<p lang="en" dir="ltr">Original Zohar text in the Livorno 1850–51 edition of Chok LiYisroel, Shimos, printed by Yaʻaḳov Tuviyana. Historical printed text only, independently transcribed. Printed locator: ' + zoharEscape(row.printedReference) + '; Reader schedule: ' + zoharEscape(zoharOriginalReference(z)) + '; archive PDF page ' + row.archivePage + '.</p>' +
        '<a href="https://www.ijarchive.org/s/iraqi-jewish-archive/item/13601">Iraqi Jewish Archive, IJA 385 — catalogue</a></div>';
      return original+credit+livornoBoundAid(row,key,language,hashes);
    }).catch(function(){return zoharPendingHTML(z,true);});
  }
  function livornoBoundAid(row,key,language,hashes) {
    if (language==='original' || !Object.prototype.hasOwnProperty.call(LIVORNO_AIDS,key)) return '';
    var aid=LIVORNO_AIDS[key];
    if (aid.edition!==row.edition || aid.sourceProof!==row.proof || aid.join!==row.join || aid.count!==row.count ||
        aid.bodySHA256!==hashes[0] || aid.inventorySHA256!==hashes[1] || aid.units.length!==4) return '';
    return '<aside class="ck-study-notes" data-field-role="authored-study-aid" data-ck-livorno-study-aid aria-label="Study aid">' +
      '<div class="ck-study-notes-label"><bdi lang="he" dir="rtl">עזר ללימוד</bdi> · <bdi lang="en" dir="ltr">Study aid</bdi></div>' +
      '<p lang="he" dir="rtl">עזר ללימוד בלבד — לא תרגום ולא פירוש קלאסי.</p><p lang="en" dir="ltr">A study aid, not a translation or classical commentary.</p>' +
      aid.units.map(function(u){return '<div data-study-aid-unit><p lang="he" dir="rtl">'+zoharEscape(u.he)+'</p><p lang="en" dir="ltr">'+zoharEscape(u.en)+'</p></div>';}).join('')+'</aside>';
  }

  function zoharHTML(z, wk, day) {
    var studyAidLanguage=state.language;
    var livorno=livornoExactReading(z,wk+'|'+day,studyAidLanguage);
    if (livorno!==null) return livorno;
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
      return html+shimosReviewedStudyAid(row,'qualified-daily-spans',studyAidLanguage);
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
  function gemaraHTML(g, vayetzeiFriday, shimosTalmud, authoredKey) {
    if (shimosTalmud) {
      var scheduled = shimosTalmud.scheduled;
      if (!g || g.masechet !== scheduled.masechet || g.daf !== scheduled.daf || g.amud !== scheduled.amud) {
        return Promise.resolve('<p class="ck-source-unavailable">הקריאה אינה זמינה כעת · This reading is temporarily unavailable.</p>');
      }
      return authoredPilot(authoredKey,'talmud',[shimosTalmud.reference],shimosTalmud.gemara,state.language).then(function (guides) {
      var gemara = shimosTalmud.gemara.map(function (p,i) { return '<div class="ck-gemara-line">' + richText(applyMode(p)) + '</div>' + (guides[i] || ''); }).join('');
      var rashi = shimosTalmud.rashi.map(function (p) { return '<div class="ck-comm-body">' + richText(p) + '</div>'; }).join('');
      return '<details class="ck-layer ck-gemara"><summary>' + esc(shimosTalmud.reference) + '</summary>' + gemara + commDetails('רש״י על הגמרא', rashi) + '</details>';
      });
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
          return qualifiedDailyOr(wk,dayE,'talmud',d,function(){return (isLechThursday(wk,dayE) ? lechThursdayReading(wk,dayE,'talmud') : isBiraishisSundayGemara(wk,dayE) ? biraishisSundayGemaraReading(wk,dayE) : isLechWednesday(wk,dayE) ? lechWednesdayReading(wk,dayE,'talmud') : isLechTuesday(wk,dayE) ? lechTuesdayReading(wk,dayE,'talmud') : isLechMonday(wk,dayE) ? lechMondayReading(wk,dayE) : isLechSunday(wk,dayE) ? lechSundayReading(wk,dayE,'talmud') : qualifiedDay ? Promise.resolve(window.ChokSources.reading('talmud', state.tanachen)) : wk==='נח' ? Promise.resolve(window.ChokSources.weekReading(wk,dayE,'talmud',state.tanachen)||window.ChokSources.unavailable('talmud')) : biraishisTalmud ? biraishisTalmudHTML(biraishisTalmud, d) : gemaraHTML(d.gemara, vayetzeiFriday, shimosTalmud, wk+'|'+dayE));}).then(function (html) { if (qualifiedDailyHas(wk,dayE,'talmud') && html==='') return; html = html || ''; html = dayKavana('talmud', d) + html; html = voiceBox(!shimosTalmud && !biraishisTalmud && !vayetzeiFriday && !qualifiedDailyHas(wk,dayE,'talmud') && !isBiraishisSundayGemara(wk,dayE) && wk!=='נח' && !isLechMonday(wk,dayE) && !isLechTuesday(wk,dayE) && !isLechWednesday(wk,dayE) && !isLechThursday(wk,dayE) && dc && dc.talmud, 'גמרא') + html;
            if (html) out.push('<section class="ck-section" data-sec="talmud">' + secHead('תלמוד — גמרא ורש״י · Talmud — Gemara and Rashi') + (qualifiedDailyHas(wk,dayE,'talmud') || isBiraishisSundayGemara(wk,dayE) || isLechMonday(wk,dayE) || isLechTuesday(wk,dayE) || isLechWednesday(wk,dayE) || isLechThursday(wk,dayE) ? popBtn() : '') + html + '</section>');
          });
        });
      }
      if (want('kabbala')) {
        p = p.then(function () {
          return zoharHTML(d.zohar, wk, dayE).then(function (html) { html = (html || '') + linkedZoharEditions(wk,dayE); if (!html) return; html = dayKavana('kabbala', d) + html + voiceBox(!qualifiedDailyHas(wk,dayE,'zohar') && !exactQualifiedZohar(wk,dayE) && !isLechTuesday(wk,dayE) && !isLechWednesday(wk,dayE) && !isLechThursday(wk,dayE) && !Object.prototype.hasOwnProperty.call(LIVORNO_ORIGINALS,wk+'|'+dayE) && dc && dc.kabbala, 'זוהר');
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
