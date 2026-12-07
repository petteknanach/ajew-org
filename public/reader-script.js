/**
 * AJEW.ORG - Sefaria-Style Text Reader
 * Client-side interactive logic for the bilingual text reader.
 */

(function() {
  'use strict';

  const lh18 = document.querySelector('.lh18-reader[data-lh-publication]');

  // --- Accessibility: ensure Hebrew elements have lang attribute ---
  document.querySelectorAll('.segment-he:not([lang]), .hebrew-title:not([lang])').forEach(function(el) {
    el.setAttribute('lang', 'he');
    if (!el.getAttribute('dir')) el.setAttribute('dir', 'rtl');
  });

  // --- English-friendly numbering ---
  // Some older reader JSON titles are only Hebrew siman letters (e.g. לו). Keep
  // the Hebrew in .hebrew-title, but make the visible English title readable for
  // English users by showing the regular URL number.
  function isHebrewOnlyNumber(text) {
    const t = (text || '').trim().replace(/[\s.\-–—:()\[\]״"׳'›‹>]+/g, '');
    return !!t && /^[\u05D0-\u05EA]+$/.test(t) && t.length <= 6;
  }

  function getReaderUrlNumber() {
    const parts = window.location.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    return /^\d+$/.test(last) ? last : '';
  }

  function fixEnglishReaderNumbers() {
    const n = getReaderUrlNumber();
    if (!n) return;
    const h1 = document.querySelector('.reader-header h1');
    if (h1 && isHebrewOnlyNumber(h1.textContent)) h1.textContent = 'Section ' + n;

    const container = document.querySelector('.reader-container');
    if (container) {
      const title = container.getAttribute('data-torah-title') || '';
      if (isHebrewOnlyNumber(title.split(' - ')[0])) {
        container.setAttribute('data-torah-title', title.replace(/^\s*[^-]+/, 'Section ' + n));
      }
    }

    const crumb = document.querySelector('.reader-breadcrumb');
    if (crumb) {
      const walker = document.createTreeWalker(crumb, NodeFilter.SHOW_TEXT);
      let node, lastText = null;
      while ((node = walker.nextNode())) lastText = node;
      if (lastText && isHebrewOnlyNumber(lastText.textContent)) lastText.textContent = ' Section ' + n;
    }

    if (document.title && isHebrewOnlyNumber(document.title.split(' - ')[0])) {
      document.title = document.title.replace(/^\s*[^-]+/, 'Section ' + n);
    }
  }
  fixEnglishReaderNumbers();

  // Private Prayer Reader boundary: both route and owning template must agree.
  function isPrayerReader() {
    return /^\/reader\/likutay-tefilos\/[12]\/\d+\/?$/.test(window.location.pathname) &&
      document.querySelector('.reader-container')?.dataset.book === 'likutay-tefilos';
  }

  // --- State ---
  const PREFS_KEY = 'ajew-reader-prefs';
  let state = {
    mode: 'hebrew',       // 'hebrew' | 'english' | 'both'
    nikud: false,         // Show nikud (vowel marks) - off by default
    fontSize: 18,
    fontFamily: "frank",
    theme: 'day',         // 'day' | 'sepia' | 'night'
    fullscreen: false,
    tocOpen: false,
    searchOpen: false,
    bookmarks: {}
  };

  // Load saved preferences
  function loadPrefs() {
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        state = { ...state, ...parsed };
      }
    } catch (e) { /* ignore */ }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(state));
    } catch (e) { /* ignore */ }
  }

  // --- Nikud Toggle ---
  function stripNikud(text) {
    return text.replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]/g, '');
  }

  function applyNikud() {
    document.querySelectorAll('.segment-he [data-nikud]').forEach(el => {
      const original = el.getAttribute('data-nikud');
      const prayer = isPrayerReader();
      const value = prayer && !state.nikud && el.hasAttribute('data-original-he')
        ? el.getAttribute('data-original-he')
        : (state.nikud ? original : stripNikud(original));
      // Preserve existing source Text nodes when a Prayer mode change needs no text change.
      if (!prayer || el.textContent !== value) el.textContent = value;
    });
    // Update button state
    const btn = document.getElementById('btn-nikud');
    if (btn) btn.classList.toggle('active', state.nikud);
  }

  // Prayer fragments are source coordinates, never cross-projection ordinals.
  function getPrayerCoordinate() {
    if (!isPrayerReader()) return null;
    const match = /^#(seg|aligned)-([1-9]\d*)$/.exec(window.location.hash);
    if (!match) return null;
    const target = document.getElementById(match[0].slice(1));
    const aligned = match[1] === 'aligned';
    const wrapper = document.querySelector(aligned
      ? '.reader-content-aligned' : '.reader-content-original');
    if (!target || !wrapper || !target.classList.contains('reader-segment-pair') ||
        target.closest(aligned ? '.reader-content-aligned' : '.reader-content-original') !== wrapper) return null;
    return { target, aligned };
  }

  function getPrayerAligned() {
    const coordinate = getPrayerCoordinate();
    return coordinate ? coordinate.aligned : state.prayerAligned === true;
  }

  function togglePrayerAligned() {
    if (!isPrayerReader()) return;
    const aligned = !getPrayerAligned();
    if (getPrayerCoordinate()) {
      // An actual UI action supersedes its incompatible explicit coordinate.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
    setState('prayerAligned', aligned);
  }

  function setupPrayerNavigation() {
    if (!isPrayerReader()) return;
    window.addEventListener('hashchange', () => {
      applyMode();
      const coordinate = getPrayerCoordinate();
      if (coordinate) scrollToReaderArrival(coordinate.target, false, true);
    });
  }

  // Prayer alone has a shared keyboard owner and typing/modifier policy.
  function ignorePrayerShortcut(e) {
    const target = e.target;
    if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        target.isContentEditable || target.closest?.('[contenteditable]:not([contenteditable="false"])'))) return true;
    return !!(e.altKey || ((e.ctrlKey || e.metaKey) && e.key !== 'f'));
  }

  // --- Language Mode ---
  function applyMode() {
    const content = document.querySelector('.reader-content');
    if (!content) return;
    content.classList.remove('mode-hebrew', 'mode-english', 'mode-both');
    content.classList.add('mode-' + state.mode);

    // Three-view system: swap content for "both" mode if aligned_segments available
    var alignedEl = document.getElementById('aligned-segments-data');
    var originalContent = document.querySelector('.reader-content-original');
    var alignedContent = document.querySelector('.reader-content-aligned');

    if (isPrayerReader() && originalContent && alignedContent) {
      // Language and segmentation are separate choices. No ordinal correspondence.
      const aligned = getPrayerAligned();
      originalContent.style.display = aligned ? 'none' : 'contents';
      alignedContent.style.display = aligned ? 'block' : 'none';
      const btn = document.getElementById('btn-align');
      if (btn) btn.classList.toggle('active', aligned);
      const toc = document.querySelector('.reader-toc-list');
      const heading = document.querySelector('.reader-toc h3');
      const segments = document.querySelectorAll(aligned
        ? '.reader-content-aligned .reader-segment-pair'
        : '.reader-content-original .reader-segment-pair');
      if (toc && segments.length) {
        if (heading) heading.textContent = aligned ? 'SEGMENTS' : 'PARAGRAPHS';
        toc.innerHTML = Array.from(segments).map(seg => {
          const idx = seg.querySelector('.segment-number')?.textContent || '';
          return `<li><a href="#${seg.id}" data-index="${idx}">${aligned ? idx : 'Paragraph ' + idx}</a></li>`;
        }).join('');
      }
    } else if (alignedEl && alignedContent) {
      if (state.mode === 'both') {
        // Show aligned version, hide original
        if (originalContent) originalContent.style.display = 'none';
        alignedContent.style.display = 'block';
        content.classList.add('mode-both');
      } else {
        // Show original, hide aligned
        if (originalContent) originalContent.style.display = 'block';
        alignedContent.style.display = 'none';
      }
    }

    // Update buttons
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === state.mode);
    });
  }

  // --- Font Controls ---
  var FONT_OPTIONS = {
    'frank': { label: 'Frank Ruhl', family: "'Frank Ruhl Libre', serif" },
    'taamey': { label: 'Taamey Frank', family: "'Taamey Frank CLM', serif" },
    'keter': { label: 'Keter YG', family: "'Keter YG', serif" },
    'david': { label: 'David Libre', family: "'David Libre', serif" },
    'noto': { label: 'Noto Serif', family: "'Noto Serif Hebrew', serif" },
    'suez': { label: 'Suez One', family: "'Suez One', serif" },
    'drugulin': { label: 'Drugulin', family: "'Drugulin CLM', serif" },
    'stam': { label: 'Shlomo Stam', family: "'Shlomo Stam', serif" },
    'heebo': { label: 'Heebo', family: "'Heebo', sans-serif" },
    'assistant': { label: 'Assistant', family: "'Assistant', sans-serif" },
    'rubik': { label: 'Rubik', family: "'Rubik', sans-serif" },
  };

  function applyFontFamily() {
    var container = document.querySelector('.reader-container');
    if (!container) return;
    var opt = FONT_OPTIONS[state.fontFamily] || FONT_OPTIONS['frank'];
    container.style.setProperty('--reader-font-family', opt.family);
    // Update selector if exists
    var sel = document.getElementById('font-family-select');
    if (sel) sel.value = state.fontFamily;
  }

  function applyFontSize() {
    const container = document.querySelector('.reader-container');
    if (container) {
      container.style.setProperty('--reader-font-size', state.fontSize + 'px');
    }
    const slider = document.getElementById('font-size-slider');
    if (slider) slider.value = state.fontSize;
  }

  // --- Theme ---
  function applyTheme() {
    const container = document.querySelector('.reader-container');
    if (!container) return;
    container.removeAttribute('data-theme');
    if (state.theme === 'sepia') container.setAttribute('data-theme', 'sepia');
    if (state.theme === 'night') container.setAttribute('data-theme', 'night');

    document.querySelectorAll('[data-theme-btn]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeBtn === state.theme);
    });
  }

  // --- Fullscreen ---
  function toggleFullscreen() {
    state.fullscreen = !state.fullscreen;
    const container = document.querySelector('.reader-container');
    const navbar = document.querySelector('.navbar');
    const footer = document.querySelector('footer');

    if (container) container.classList.toggle('fullscreen', state.fullscreen);
    if (navbar) navbar.style.display = state.fullscreen ? 'none' : '';
    if (footer) footer.style.display = state.fullscreen ? 'none' : '';

    const btn = document.getElementById('btn-fullscreen');
    if (btn) btn.textContent = state.fullscreen ? 'Exit Fullscreen' : 'Fullscreen';
  }

  // --- Progress Bar ---
  function updateProgress() {
    const bar = document.querySelector('.reader-progress');
    if (!bar) return;
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    bar.style.width = progress + '%';
  }

  // --- TOC ---
  function toggleToc() {
    state.tocOpen = !state.tocOpen;
    const toc = document.querySelector('.reader-toc');
    if (toc) toc.classList.toggle('open', state.tocOpen);
  }

  // --- In-text Search ---
  function toggleSearch() {
    state.searchOpen = !state.searchOpen;
    const bar = document.querySelector('.reader-search-bar');
    if (bar) {
      bar.classList.toggle('open', state.searchOpen);
      if (state.searchOpen) {
        // On mobile, Find is itself the open tool, not a second stacked panel.
        lh18?.closest('.reader-container')?.querySelector('#reader-tools-toggle[aria-expanded="true"]:not([hidden])')?.click();
        const input = bar.querySelector('input');
        if (input) input.focus();
        if (lh18 && input?.value) performSearch(input.value);
      } else {
        clearSearchHighlights();
        if (lh18) updateSearchInfo('');
        if (window.AjewReaderEdition) window.AjewReaderEdition.paint(state, '');
      }
    }
  }

  function clearSearchHighlights() {
    document.querySelectorAll('.search-highlight').forEach(el => {
      const parent = el.parentNode;
      parent.replaceChild(document.createTextNode(el.textContent), el);
      parent.normalize();
    });
  }

  // Mirror search normalization: marks/abbreviation quotes are ignorable,
  // but a word separator must consume at least one real boundary character.
  function readerSearchPattern(query) {
    const normalized = String(query || '').normalize('NFD')
      .replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7\u0300-\u036f״"׳']/g, '')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!normalized) return '(?!)';
    const ignored = '[\\u0591-\\u05BD\\u05BF\\u05C1-\\u05C2\\u05C4-\\u05C5\\u05C7\\u0300-\\u036f״"׳\']*';
    const boundary = '[^\\p{L}\\p{N}\\u0591-\\u05BD\\u05BF\\u05C1-\\u05C2\\u05C4-\\u05C5\\u05C7\\u0300-\\u036f״"׳\']';
    return [...normalized].map(char => {
      if (char === ' ') return '(?:' + boundary + ignored + ')+';
      return char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ignored;
    }).join('');
  }

  function performSearch(query) {
    clearSearchHighlights();
    if (window.AjewReaderEdition) window.AjewReaderEdition.paint(state, query);
    query = String(query || '').trim();
    const quotePairs = [['"', '"'], ['“', '”'], ["'", "'"], ['‘', '’'], ['״', '״']];
    for (const [open, close] of quotePairs) {
      if (query.length > 2 && query.startsWith(open) && query.endsWith(close)) {
        query = query.slice(open.length, -close.length).trim();
        break;
      }
    }
    if (!query || query.length < 2) {
      updateSearchInfo('');
      return;
    }

    const pattern = readerSearchPattern(query);
    const regex = new RegExp(pattern, 'giu');
    if (lh18) {
      findLh18(regex);
      return;
    }
    let count = 0;
    const segments = document.querySelectorAll('.reader-segment p, .lh-publication .lh-translator-notes p');

    segments.forEach(p => {
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      let node;
      while (node = walker.nextNode()) textNodes.push(node);

      textNodes.forEach(textNode => {
        const text = textNode.textContent;
        if (!regex.test(text)) return;
        regex.lastIndex = 0;

        const frag = document.createDocumentFragment();
        let lastIdx = 0;
        let match;
        while ((match = regex.exec(text)) !== null) {
          // Fail closed if a future pattern change admits an empty match.
          if (!match[0].length) break;
          if (match.index > lastIdx) {
            frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
          }
          const mark = document.createElement('span');
          mark.className = 'search-highlight';
          mark.textContent = match[0];
          frag.appendChild(mark);
          count++;
          lastIdx = regex.lastIndex;
        }
        if (lastIdx < text.length) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        }
        textNode.parentNode.replaceChild(frag, textNode);
      });
    });

    updateSearchInfo(count > 0 ? `${count} found` : 'No results');

    // Scroll to first match
    const first = document.querySelector('.search-highlight');
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function updateSearchInfo(text) {
    const info = document.querySelector('.search-info');
    if (info) info.textContent = text;
  }

  function findLh18(regex) {
    let count = 0;
    const lang = state.mode === 'hebrew' ? 'he' : state.mode === 'english' ? 'en' : null;
    const blocks = lh18.querySelectorAll('.lh18-numbered > .lh18-side > [data-lh18-block][data-lh18-role="numbered_source_paragraph"]');
    for (const block of blocks) {
      if (lang && block.parentElement.lang !== lang) continue;
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, node => {
        if (node.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
        if (node.matches('a.mark, a.call, button, script, style')) return NodeFilter.FILTER_REJECT;
        return node.matches('br') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      });
      let text = '', node;
      const pieces = [];
      while ((node = walker.nextNode())) {
        if (node.nodeType === 3) pieces.push({ node, start: text.length, end: text.length + node.length });
        text += node.nodeType === 3 ? node.data : '\n';
      }
      const matches = Array.from(text.matchAll(regex));
      count += matches.length;
      for (const piece of pieces) {
        const ranges = matches.filter(m => m.index < piece.end && m.index + m[0].length > piece.start);
        if (!ranges.length) continue;
        const frag = document.createDocumentFragment();
        let last = 0;
        for (const match of ranges) {
          const start = Math.max(0, match.index - piece.start);
          const end = Math.min(piece.node.length, match.index + match[0].length - piece.start);
          frag.append(piece.node.data.slice(last, start));
          const mark = document.createElement('span');
          mark.className = 'search-highlight';
          mark.textContent = piece.node.data.slice(start, end);
          frag.append(mark);
          last = end;
        }
        frag.append(piece.node.data.slice(last));
        piece.node.replaceWith(frag);
      }
    }
    updateSearchInfo(count ? `${count} found` : 'No results');
    const addressed = document.getElementById(location.hash.slice(1))?.closest('.lh18-row');
    const first = addressed?.querySelector('.search-highlight') || lh18.querySelector('.search-highlight');
    if (first) {
      first.scrollIntoView({ behavior: 'instant', block: 'center' });
      const box = first.getBoundingClientRect();
      let edge = 0;
      for (const chrome of document.querySelectorAll('.mobile-header,.navbar,.reader-toolbar,.reader-search-bar')) {
        const rect = chrome.getBoundingClientRect();
        const { position } = getComputedStyle(chrome);
        if ((position === 'sticky' || position === 'fixed') && rect.height &&
            rect.left < box.right && rect.right > box.left && rect.top <= box.bottom) edge = Math.max(edge, rect.bottom);
      }
      if (box.top < edge + 12) window.scrollBy({ top: box.top - edge - 12, behavior: 'instant' });
    }
  }


  // --- Bookmark ---
  function saveBookmark() {
    const torahId = document.querySelector('.reader-container')?.dataset.torahId;
    if (!torahId) return;

    state.bookmarks[torahId] = {
      scrollY: window.scrollY,
      timestamp: Date.now(),
      url: window.location.pathname,
      title: document.title.replace(' | A Jew', '')
    };
    savePrefs();

    const btn = document.getElementById('btn-bookmark');
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = 'Saved!';
      btn.classList.add('active');
      setTimeout(() => {
        btn.textContent = orig;
        btn.classList.remove('active');
      }, 1500);
    }
  }

  function restoreBookmark() {
    if (lh18 && location.hash) return;
    const torahId = document.querySelector('.reader-container')?.dataset.torahId;
    if (!torahId || !state.bookmarks[torahId]) return;
    window.scrollTo({ top: state.bookmarks[torahId].scrollY, behavior: 'smooth' });
  }

  // --- Copy with Attribution ---
  function setupCopyAttribution() {
    document.addEventListener('copy', (e) => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) return;

      const container = document.querySelector('.reader-container');
      if (!container || !container.contains(selection.anchorNode)) return;

      const torahTitle = (container.dataset.torahTitle || '') + (window.AjewReaderEdition ? ' — ' + window.AjewReaderEdition.label() : '');
      const torahId = container.dataset.torahId || '';
      const attribution = `\n\n--- ${torahTitle} (${torahId}) - ajew.org/reader ---`;

      const text = selection.toString() + attribution;
      e.clipboardData.setData('text/plain', text);
      e.preventDefault();
    });
  }

  // --- Keyboard Shortcuts ---
  function setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (isPrayerReader() && ignorePrayerShortcut(e)) return;
      // Don't trigger when typing in inputs
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      switch(e.key) {
        case '?':
          toggleShortcuts();
          break;
        case 'h':
          setState('mode', 'hebrew');
          break;
        case 'e':
          setState('mode', 'english');
          break;
        case 'b':
          setState('mode', 'both');
          break;
        case 'n':
          setState('nikud', !state.nikud);
          break;
        case 'f':
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleSearch();
          } else {
            toggleFullscreen();
          }
          break;
        case 't':
          toggleToc();
          break;
        case 's':
          saveBookmark();
          break;
        case 'ArrowLeft': {
          const prev = document.querySelector('.reader-nav a[data-dir="prev"]');
          if (prev && !prev.classList.contains('disabled')) window.location.href = prev.href;
          break;
        }
        case 'ArrowRight': {
          const next = document.querySelector('.reader-nav a[data-dir="next"]');
          if (next && !next.classList.contains('disabled')) window.location.href = next.href;
          break;
        }
        case '+':
        case '=':
          setState('fontSize', Math.min(state.fontSize + 2, 32));
          break;
        case '-':
          setState('fontSize', Math.max(state.fontSize - 2, 12));
          break;
        case 'l':
          toggleSpeaking();
          break;
        case 'p':
          window.print();
          break;
        case 'g': {
          const favBtn = document.getElementById('btn-fav');
          if (favBtn) favBtn.click();
          break;
        }
        case 'j':
        case 'ArrowDown': {
          if (e.key === 'ArrowDown' && (e.ctrlKey || e.metaKey)) break; // Don't hijack ctrl+down
          const segs = document.querySelectorAll('.reader-segment-pair');
          const current = Array.from(segs).findIndex(s => {
            const rect = s.getBoundingClientRect();
            return rect.top >= 0 && rect.top < window.innerHeight / 2;
          });
          const next = current >= 0 && current < segs.length - 1 ? segs[current + 1] : segs[0];
          if (next) next.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
        case 'k':
        case 'ArrowUp': {
          if (e.key === 'ArrowUp' && (e.ctrlKey || e.metaKey)) break;
          const segsUp = document.querySelectorAll('.reader-segment-pair');
          const curUp = Array.from(segsUp).findIndex(s => {
            const rect = s.getBoundingClientRect();
            return rect.top >= 0 && rect.top < window.innerHeight / 2;
          });
          const prev = curUp > 0 ? segsUp[curUp - 1] : segsUp[segsUp.length - 1];
          if (prev) prev.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
        case 'Escape':
          if (ttsState.speaking) stopSpeaking();
          if (state.searchOpen) toggleSearch();
          if (state.tocOpen) toggleToc();
          if (state.fullscreen) toggleFullscreen();
          closeShortcuts();
          break;
      }
    });
  }

  function toggleShortcuts() {
    const overlay = document.querySelector('.reader-shortcuts-overlay');
    if (overlay) overlay.classList.toggle('open');
  }

  function closeShortcuts() {
    const overlay = document.querySelector('.reader-shortcuts-overlay');
    if (overlay) overlay.classList.remove('open');
  }

  // --- State Management ---
  const prayerToolbarModeEvents = new WeakMap();
  function consumePrayerToolbarMode(event, mode) {
    const applied = event && prayerToolbarModeEvents.get(event);
    if (!applied || !event.isTrusted || event.type !== 'click' || applied.mode !== mode ||
        event.currentTarget !== applied.button || !applied.button.contains(event.target) ||
        applied.button.dataset.mode !== mode || state.mode !== mode || !isPrayerReader()) return false;
    prayerToolbarModeEvents.delete(event);
    return true;
  }

  function setState(key, value) {
    if (key === 'mode' && window.AjewReaderEdition?.edition() === 'uxlc') return;
    state[key] = value;
    savePrefs();
    applyAll();
  }

  function applyAll() {
    applyMode();
    applyNikud();
    applyFontSize();
    applyFontFamily();
    applyTheme();
    if (window.AjewReaderEdition || (lh18 && document.querySelector('.reader-search-bar.open'))) {
      performSearch(state.searchOpen ? document.querySelector('.reader-search-bar input')?.value : '');
    }
  }

  // --- Scroll Spy for TOC ---
  function setupScrollSpy() {
    const segments = document.querySelectorAll('.reader-segment[data-index]');
    const tocLinks = document.querySelectorAll('.reader-toc-list a');
    if (!segments.length || !tocLinks.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const idx = entry.target.dataset.index;
          tocLinks.forEach(link => {
            link.classList.toggle('active', link.dataset.index === idx);
          });
        }
      });
    }, { rootMargin: '-20% 0px -70% 0px' });

    segments.forEach(seg => observer.observe(seg));
  }

  // --- Auto-advance prompt at end of page ---
  function setupAutoAdvance() {
    const nextLink = document.querySelector('.reader-nav a[data-dir="next"]:not(.disabled)');
    if (!nextLink) return;

    let shown = false;
    const banner = document.createElement('div');
    banner.className = 'auto-advance-banner';
    banner.innerHTML = `<span>Finished? </span><a href="${nextLink.href}" class="advance-link">Continue to next →</a>`;
    banner.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:var(--reader-accent,#c4a265);color:white;text-align:center;padding:12px;font-weight:600;transform:translateY(100%);transition:transform 0.3s;z-index:50;font-size:0.95em;';
    banner.querySelector('.advance-link').style.cssText = 'color:white;text-decoration:underline;margin-left:8px;';
    document.body.appendChild(banner);

    window.addEventListener('scroll', () => {
      const scrolledToBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 200);
      if (scrolledToBottom && !shown) {
        banner.style.transform = 'translateY(0)';
        shown = true;
      } else if (!scrolledToBottom && shown) {
        banner.style.transform = 'translateY(100%)';
        shown = false;
      }
    }, { passive: true });
  }

  // --- Reading Time Estimate ---
  function addReadingTime() {
    const header = document.querySelector('.reader-header');
    if (!header) return;
    const originalContent = document.querySelector('.reader-content-original');
    const segments = originalContent
      ? originalContent.querySelectorAll(':scope > .reader-segment-pair')
      : document.querySelectorAll('.reader-segment-pair');
    const totalChars = Array.from(segments).reduce((sum, seg) => {
      const he = seg.querySelector('.segment-he p')?.textContent?.length || 0;
      const en = seg.querySelector('.segment-en p')?.textContent?.length || 0;
      return sum + he + en;
    }, 0);
    // Hebrew: ~150 words/min, ~5 chars/word = ~750 chars/min
    // English: ~200 words/min, ~5 chars/word = ~1000 chars/min
    // Estimate average
    const minutes = Math.max(1, Math.round(totalChars / 850));
    const badge = document.createElement('div');
    badge.className = 'reading-time-badge';
    badge.textContent = minutes + ' min read · ' + segments.length + ' segments';
    badge.style.cssText = 'font-size:0.8em;color:var(--reader-text-secondary,#888);margin-top:8px;';
    header.appendChild(badge);
  }

  // --- Scroll Position Memory ---
  function restoreScrollPosition() {
    const key = 'ajew-scroll-' + window.location.pathname;
    try {
      const saved = sessionStorage.getItem(key);
      if (saved && !window.location.hash) {
        const pos = parseInt(saved);
        if (pos > 100) {
          setTimeout(() => window.scrollTo(0, pos), 100);
        }
      }
    } catch(e) {}
  }

  function saveScrollPosition() {
    const key = 'ajew-scroll-' + window.location.pathname;
    let ticking = false;
    window.addEventListener('scroll', () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          try { sessionStorage.setItem(key, String(window.scrollY)); } catch(e) {}
          ticking = false;
        });
        ticking = true;
      }
    }, { passive: true });
  }

  // --- Reading Streak ---
  function updateStreak() {
    const STREAK_KEY = 'ajew-reading-streak';
    try {
      const data = JSON.parse(localStorage.getItem(STREAK_KEY) || '{}');
      const today = new Date().toDateString();
      const yesterday = new Date(Date.now() - 86400000).toDateString();

      if (data.lastDate === today) return; // Already counted today

      if (data.lastDate === yesterday) {
        data.streak = (data.streak || 0) + 1;
      } else if (data.lastDate !== today) {
        data.streak = 1; // Reset streak
      }
      data.lastDate = today;
      data.totalDays = (data.totalDays || 0) + 1;
      data.longestStreak = Math.max(data.longestStreak || 0, data.streak);
      localStorage.setItem(STREAK_KEY, JSON.stringify(data));
    } catch(e) {}
  }

  // --- Reading History ---
  function saveToHistory() {
    const HISTORY_KEY = 'ajew-reading-history';
    const MAX_HISTORY = 30;
    try {
      const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      const entry = {
        url: window.location.pathname,
        title: document.title.replace(' | A Jew', ''),
        timestamp: Date.now(),
        progress: 0
      };
      // Remove duplicate
      const filtered = history.filter(h => h.url !== entry.url);
      filtered.unshift(entry);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(filtered.slice(0, MAX_HISTORY)));
    } catch (e) { /* ignore */ }

    // Update progress on scroll
    window.addEventListener('scroll', () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.round((window.scrollY / docHeight) * 100) : 100;
      try {
        const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
        const idx = history.findIndex(h => h.url === window.location.pathname);
        if (idx !== -1 && progress > (history[idx].progress || 0)) {
          history[idx].progress = progress;
          localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
        }
      } catch(e) {}
    }, { passive: true });
  }

  // --- Initialize ---
  function init() {
    loadPrefs();
    if (lh18) state.searchOpen = false; // A new document has a closed Find bar.
    applyAll();
    restoreBookmark();
    setupCopyAttribution();
    setupKeyboard();
    setupPrayerNavigation();
    setupScrollSpy();
    setupNotes();
    saveToHistory();
    updateStreak();
    restoreScrollPosition();
    saveScrollPosition();
    addReadingTime();
    setupAutoAdvance();
    setupRelatedTeachings();

    // Add "Report Typo" link at bottom
    const lastNav = document.querySelectorAll('.reader-nav');
    const bottomNav = lastNav[lastNav.length - 1];
    if (bottomNav) {
      const reportLink = document.createElement('div');
      reportLink.style.cssText = 'text-align:center;margin-top:8px;';
      const pageTitle = document.title.replace(' | A Jew', '');
      const mailto = 'mailto:naanaach@gmail.com?subject=Typo Report: ' + encodeURIComponent(pageTitle) + '&body=' + encodeURIComponent('Page: ' + window.location.href + '\n\nDescription of issue:\n');
      reportLink.innerHTML = '<a href="' + mailto + '" style="color:var(--reader-text-secondary,#888);font-size:0.8em;text-decoration:none;">Found a typo? Report it →</a>';
      bottomNav.parentNode.insertBefore(reportLink, bottomNav.nextSibling);
    }
    setupSelectionPopup();
    setupSegmentShareActions();
    setupSegmentHighlight();
    setupCopyButtons();
    setupFavorites();

    // Scroll to segment from URL hash (e.g. #seg-5)
    if (!lh18 && window.location.hash) {
      const target = isPrayerReader() ? getPrayerCoordinate()?.target : document.getElementById(window.location.hash.substring(1));
      if (target) {
        scrollToReaderArrival(target, true);
        setTimeout(() => {
          scrollToReaderArrival(target);
          target.style.outline = '2px solid var(--reader-accent)';
          setTimeout(() => target.style.outline = '', 3000);
        }, 300);
      }
    }
    setupSourceRefs();

    // Bind toolbar buttons
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', e => {
        // Toolbar-only ownership; never arm/reset the independent startup guard.
        const previous = init.prayerToolbarTransaction;
        if (previous) previous.cancel();
        const mode = btn.dataset.mode, modes = ['hebrew', 'english', 'both'];
        let tx = null;
        function shown(el) { if (!el?.isConnected) return false; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility !== 'visible' || s.contentVisibility === 'hidden' || s.opacity === '0') return false; } return true; }
        function chrome(line) { const bars = Array.from(document.querySelectorAll('.mobile-header, .navbar, .reader-toolbar, .reader-search-bar, .reader-progress')).filter(shown).map(el => ({ s: getComputedStyle(el), r: el.getBoundingClientRect() })).filter(({ r }) => r.height > 0 && r.right > line.left && r.left < line.right); let bottom = 0; bars.forEach(({ s, r }) => { const top = parseFloat(s.top); if (s.position === 'sticky' && Number.isFinite(top)) bottom = Math.max(bottom, top + r.height); }); for (let i = 0; i < bars.length; i++) bars.forEach(({ s, r }) => { if (s.position === 'fixed' && r.top <= bottom && r.bottom > 0) bottom = Math.max(bottom, r.bottom); }); return bottom; }
        function openings(ps, selectedMode) { const sides = selectedMode === 'both' ? ['he', 'en'] : [selectedMode === 'english' ? 'en' : 'he']; const lines = []; for (const side of sides) { const source = ps.find(item => item.side === side && /\S/u.test(item.p.textContent)); if (!source || !shown(source.p) || !source.p.getClientRects().length) return null; const walker = document.createTreeWalker(source.p, NodeFilter.SHOW_TEXT); let text, match; while ((text = walker.nextNode())) { match = /\S/u.exec(text.data); if (match) break; } if (!text || !match || !shown(text.parentElement)) return null; const range = document.createRange(), start = match.index; range.setStart(text, start); range.setEnd(text, start + (text.data.codePointAt(start) > 0xffff ? 2 : 1)); const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0); if (rects.length !== 1) return null; const line = rects[0]; if (![line.top, line.bottom, line.left, line.right].every(Number.isFinite) || line.right <= 0 || line.left >= window.innerWidth) return null; lines.push({ p: source.p, text, line, edge: chrome(line) }); } return lines.sort((a, b) => a.line.top - b.line.top || a.line.left - b.line.left); }
        function begin() {
          if (!e.isTrusted || e.currentTarget !== btn || !btn.matches('button[data-mode]') || btn.disabled || !btn.contains(e.target) || !btn.closest('.reader-toolbar') || !shown(btn) || !btn.getClientRects().length || !isPrayerReader() || !modes.includes(mode) || !modes.includes(state.mode) || mode === state.mode || typeof MutationObserver !== 'function') return null;
          const body = document.body, container = document.querySelector('.reader-container'), href = window.location.href;
          const wrapper = document.querySelector('.reader-content-original'), content = document.querySelector('.reader-content');
          const match = /^#seg-([1-9]\d*)$/.exec(window.location.hash), searchInput = document.querySelector('.reader-search-bar input');
          if (!match || window.location.search || href.split('#')[0].includes('?') || state.searchOpen || searchInput?.value || document.querySelector('.reader-search-bar.open') || state.prayerAligned === true || getPrayerAligned() || !shown(wrapper) || !body?.isConnected || !container?.contains(wrapper) || !content?.contains(wrapper) || !container.contains(btn) || wrapper.querySelector('.search-highlight')) return null;
          const pair = document.getElementById(match[0].slice(1)), path = window.location.pathname, hash = window.location.hash, query = window.location.search;
          if (!pair?.isConnected || !pair.classList.contains('reader-segment-pair') || pair.closest('.reader-content-original') !== wrapper || document.querySelectorAll('[id="' + pair.id + '"]').length !== 1 || pair.querySelectorAll('.segment-he').length !== 1 || pair.querySelectorAll('.segment-en').length !== 1) return null;
          const ps = Array.from(pair.querySelectorAll('.segment-he p, .segment-en p')).map(p => ({ p, side: p.closest('.segment-he') ? 'he' : 'en', source: p.closest('.segment-he, .segment-en'), text: p.textContent }));
          const before = openings(ps, state.mode), opening = before?.[0];
          if (!opening || ps.some(item => item.p.closest('.reader-segment-pair') !== pair) || opening.line.top < opening.edge || opening.line.top > opening.edge + 24 || opening.line.bottom > window.innerHeight || !opening.p.contains(document.elementFromPoint(Math.max(0, Math.min(window.innerWidth - 1, (opening.line.left + opening.line.right) / 2)), (opening.line.top + opening.line.bottom) / 2))) return null;
          const settings = () => JSON.stringify([state.fontFamily, state.fontSize, state.nikud, state.theme, state.fullscreen, state.prayerAligned, state.searchOpen]), savedSettings = settings();
          const sx = window.scrollX, sy = window.scrollY, deadline = performance.now() + 5000;
          const fonts = document.fonts;
          const signature = p => { const s = getComputedStyle(p); return JSON.stringify([s.fontFamily, s.fontSize, s.fontStyle, s.fontWeight, s.fontStretch, s.lineHeight, s.letterSpacing, s.wordSpacing, s.fontFeatureSettings, s.fontVariationSettings, s.fontKerning, s.fontOpticalSizing, s.writingMode]); };
          const signatures = ps.map(item => signature(item.p));
          // Only these exact applyNikud rewrites may replace pre-commit Text.
          const rewrites = Array.from(pair.querySelectorAll('.segment-he [data-nikud]'))
            .filter(el => ps.some(item => item.p === el || item.p.contains(el)))
            .map(el => ({
              el, before: Array.from(el.childNodes),
              value: !state.nikud && el.hasAttribute('data-original-he') ? el.getAttribute('data-original-he') :
                (state.nikud ? el.getAttribute('data-nikud') : stripNikud(el.getAttribute('data-nikud')))
            }));
          let closed = false, timer = 0, task = 0, raf = 0, ready = null, pins = null, modeDirections = null, fontsDone = false, frames = 0;
          const anchorNeeded = state.mode === 'hebrew' && mode === 'both';
          const anchorRoot = anchorNeeded ? document.documentElement : null, anchorHead = anchorNeeded ? document.head : null;
          const anchorCSS = ':root { overflow-anchor: none !important; }';
          let anchorNode = null, anchorText = null, anchorSheet = null, anchorRule = null;
          const anchorOK = () => !anchorNeeded || (!closed && document.documentElement === anchorRoot && document.head === anchorHead && document.scrollingElement === anchorRoot && anchorRoot?.isConnected && anchorHead?.isConnected && anchorHead.parentNode === anchorRoot && anchorNode?.ownerDocument === document && anchorNode.isConnected && anchorNode.parentNode === anchorHead && anchorNode.attributes.length === 0 && anchorNode.childNodes.length === 1 && anchorNode.firstChild === anchorText && anchorText?.nodeType === Node.TEXT_NODE && anchorText.data === anchorCSS && anchorNode.disabled === false && anchorNode.media === '' && anchorNode.type === '' && anchorSheet && anchorNode.sheet === anchorSheet && anchorSheet.ownerNode === anchorNode && anchorSheet.disabled === false && anchorSheet.href === null && anchorSheet.media.mediaText === '' && anchorSheet.cssRules.length === 1 && anchorSheet.cssRules[0] === anchorRule && anchorRule?.type === 1 && anchorRule.parentStyleSheet === anchorSheet && anchorRule.parentRule === null && anchorRule.selectorText === ':root' && anchorRule.style.parentRule === anchorRule && anchorRule.style.length === 1 && anchorRule.style[0] === 'overflow-anchor' && anchorRule.style.getPropertyValue('overflow-anchor') === 'none' && anchorRule.style.getPropertyPriority('overflow-anchor') === 'important');
          const releaseAnchor = () => { if (anchorNode) anchorNode.remove(); };
          const legacyClose = () => { if (closed) return; closed = true; clearTimeout(timer); clearTimeout(task); cancelAnimationFrame(raf); observer.disconnect(); ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll', 'pagehide', 'hashchange', 'popstate'].forEach(type => window.removeEventListener(type, close, true)); if (init.prayerToolbarTransaction === session) init.prayerToolbarTransaction = null; };
          const detach = () => {
            if (closed) return;
            closed = true;
            let failed = false, fault;
            const actions = [() => clearTimeout(timer), () => clearTimeout(task), () => cancelAnimationFrame(raf), () => observer.disconnect(), ...['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll', 'pagehide', 'hashchange', 'popstate'].map(type => () => window.removeEventListener(type, close, true)), () => { if (init.prayerToolbarTransaction === session) init.prayerToolbarTransaction = null; }];
            actions.forEach(action => { try { action(); } catch (error) { if (!failed) { failed = true; fault = error; } } });
            if (failed) throw fault;
          };
          const close = () => { if (!anchorNeeded) return legacyClose(); try { detach(); } finally { releaseAnchor(); } };
          const anchorWork = action => { if (!anchorNeeded) return action(); try { return action(); } catch (error) { try { close(); } catch (_) {} throw error; } };
          const valid = () => { if (closed || init.prayerToolbarTransaction !== session || performance.now() >= deadline || document.body !== body || !body.isConnected || document.querySelector('.reader-container') !== container || document.querySelector('.reader-content') !== content || document.querySelector('.reader-content-original') !== wrapper || !container.isConnected || !container.contains(wrapper) || !content.contains(wrapper) || !shown(wrapper) || !pair.isConnected || pair.closest('.reader-content-original') !== wrapper || document.getElementById(hash.slice(1)) !== pair || document.querySelectorAll('[id="' + hash.slice(1) + '"]').length !== 1 || window.location.href !== href || window.location.pathname !== path || window.location.hash !== hash || window.location.search !== query || !isPrayerReader() || state.mode !== mode || !content.classList.contains('mode-' + mode) || state.prayerAligned === true || getPrayerAligned() || state.searchOpen || document.querySelector('.reader-search-bar.open') || document.querySelector('.reader-search-bar input')?.value || wrapper.querySelector('.search-highlight') || settings() !== savedSettings || document.fonts !== fonts || (ready && fonts && fonts.ready !== ready) || window.scrollX !== sx || window.scrollY !== sy) return false; const current = Array.from(pair.querySelectorAll('.segment-he p, .segment-en p')); if (current.length !== ps.length || ps.some((item, i) => current[i] !== item.p || !item.p.isConnected || item.p.closest('.segment-he, .segment-en') !== item.source || item.p.textContent !== item.text || signature(item.p) !== signatures[i])) return false; if (modeDirections && ps.some((item, i) => getComputedStyle(item.p).direction !== modeDirections[i])) return false; if (pins) { const fresh = openings(ps, mode); if (!fresh || fresh.length !== pins.length || pins.some(pin => !fresh.some(item => item.p === pin.p && item.text === pin.text))) return false; } return !anchorNeeded || anchorOK(); };
          const owned = [body, container, content, wrapper, pair, ...ps.flatMap(item => [item.source, item.p]), ...(anchorNeeded ? [anchorRoot, anchorHead] : [])];
          const removedOwned = records => records.some(record => (anchorNode && (record.target === anchorNode || record.target === anchorText)) || Array.from(record.removedNodes).some(node => [...owned, ...(anchorNode ? [anchorNode, anchorText] : []), ...(pins ? pins.map(item => item.text) : [])].some(item => node === item || node.contains(item))));
          const sameNodes = (a, b) => a.length === b.length && Array.from(a).every((node, i) => node === b[i]);
          const coreRecordsOK = records => {
            if (removedOwned(records)) return false;
            const seen = new Set();
            for (const record of records) {
              if (!ps.some(item => record.target === item.p || item.p.contains(record.target))) continue;
              const write = rewrites.find(item => item.el === record.target);
              if (record.type !== 'childList' || !write || seen.has(write) || !sameNodes(record.removedNodes, write.before) || !sameNodes(record.addedNodes, write.el.childNodes)) return false;
              seen.add(write);
            }
            return rewrites.every(write => write.el.isConnected && write.el.textContent === write.value && (write.value ? write.el.childNodes.length === 1 && write.el.firstChild.nodeType === Node.TEXT_NODE : !write.el.childNodes.length) && (seen.has(write) || (!write.before.length && !write.value)));
          };
          const check = () => anchorWork(() => pins !== null && !removedOwned(observer.takeRecords()) && valid());
          // A callback before commit is not authority to acquire new Text identities.
          const observer = new MutationObserver(records => anchorWork(() => { if (!pins || removedOwned(records) || !check()) close(); }));
          const tick = () => anchorWork(() => { raf = 0; if (!check() || (fontsDone && fonts && fonts.status !== 'loaded')) { close(); return; } if (!fontsDone || ++frames < 2) { raf = requestAnimationFrame(tick); return; } const fresh = openings(ps, mode), selected = fresh?.[0]; if (!selected || !check() || selected.edge + 8 + selected.line.height > window.innerHeight) { close(); return; } const top = window.scrollY + selected.line.top - selected.edge - 8; if (!anchorNeeded) { close(); window.scrollTo({ top, behavior: 'instant' }); } else { try { detach(); window.scrollTo({ top, behavior: 'instant' }); } finally { releaseAnchor(); } } });
          const session = {
            cancel: close,
            commitCoreMutation() {
              if (closed || pins) return false;
              if (!coreRecordsOK(observer.takeRecords()) || !valid()) { close(); return false; }
              pins = openings(ps, mode);
              modeDirections = ps.map(item => getComputedStyle(item.p).direction);
              if (!check()) { close(); return false; }
              return true;
            },
            settle() {
              if (closed || task) return;
              if (!check()) { close(); return; }
              task = setTimeout(() => anchorWork(() => { if (!check()) { close(); return; } ready = fonts ? fonts.ready : Promise.resolve(); Promise.resolve(ready).then(() => anchorWork(() => { if (!check() || (fonts && fonts.status !== 'loaded')) { close(); return; } fontsDone = true; frames = 0; }), close); raf = requestAnimationFrame(tick); }), 0);
            }
          };
          init.prayerToolbarTransaction = session;
          if (anchorNeeded) {
            if (!anchorRoot?.isConnected || !anchorHead?.isConnected || anchorHead.parentNode !== anchorRoot || document.scrollingElement !== anchorRoot || typeof CSS === 'undefined' || !CSS.supports('overflow-anchor', 'none')) { close(); return null; }
            anchorNode = document.createElement('style');
            anchorText = document.createTextNode(anchorCSS);
            anchorNode.appendChild(anchorText);
            anchorHead.appendChild(anchorNode);
            anchorSheet = anchorNode.sheet;
            anchorRule = anchorSheet?.cssRules[0];
            if (!anchorOK()) { close(); return null; }
          }
          ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll', 'pagehide', 'hashchange', 'popstate'].forEach(type => window.addEventListener(type, close, { capture: true, passive: true }));
          observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
          timer = setTimeout(close, 5000);
          return session;
        }
        try { tx = begin(); } catch (_) { init.prayerToolbarTransaction?.cancel(); }
        try { setState('mode', mode); } catch (error) { if (tx) tx.cancel(); throw error; }
        if (tx) {
          try {
            if (tx.commitCoreMutation()) {
              prayerToolbarModeEvents.set(e, { button: btn, mode });
              tx.settle();
            }
          } catch (_) { tx.cancel(); }
        }
      });
    });

    const nikudBtn = document.getElementById('btn-nikud');
    if (nikudBtn) {
      // Check every Hebrew segment: introductory headings often have no vowels
      // even when later source text contains meaningful niqqud.
      const hasRealNikud = Array.from(document.querySelectorAll('.segment-he [data-nikud]')).some(el =>
        /[\u05B0-\u05BD\u05BF-\u05C7]/.test(el.getAttribute('data-nikud') || '')
      );
      if (hasRealNikud) {
        nikudBtn.addEventListener('click', () => setState('nikud', !state.nikud));
      } else {
        nikudBtn.style.opacity = '0.3';
        nikudBtn.title = 'Nikud not available for this text';
      }
    }

    const fsBtn = document.getElementById('btn-fullscreen');
    if (fsBtn) fsBtn.addEventListener('click', toggleFullscreen);

    const tocToggle = document.querySelector('.reader-toc-toggle');
    if (tocToggle) tocToggle.addEventListener('click', toggleToc);

    const tocClose = document.querySelector('.reader-toc-close');
    if (tocClose) tocClose.addEventListener('click', toggleToc);

    const bookmarkBtn = document.getElementById('btn-bookmark');
    if (bookmarkBtn) bookmarkBtn.addEventListener('click', saveBookmark);

    const searchBtn = document.getElementById('btn-search');
    if (searchBtn) searchBtn.addEventListener('click', toggleSearch);

    const listenBtn = document.getElementById('btn-listen');
    if (listenBtn) {
      listenBtn.removeAttribute('onclick');
      listenBtn.addEventListener('click', toggleSpeaking);

      // TTS speed control
      const speedWrap = document.createElement('span');
      speedWrap.className = 'tts-speed-ctrl';
      speedWrap.style.cssText = 'display:inline-flex;gap:1px;margin-left:2px;';
      const speeds = [{label:'½×', val:'0.6'}, {label:'1×', val:'1'}, {label:'1.5×', val:'1.5'}];
      const currentSpeed = localStorage.getItem('ajew-tts-speed') || '1';
      speeds.forEach(s => {
        const btn = document.createElement('button');
        btn.className = 'reader-btn reader-btn-icon' + (s.val === currentSpeed ? ' active' : '');
        btn.textContent = s.label;
        btn.title = 'TTS speed ' + s.label;
        btn.style.cssText = 'padding:2px 5px;font-size:0.6em;min-width:auto;';
        btn.addEventListener('click', () => {
          localStorage.setItem('ajew-tts-speed', s.val);
          speedWrap.querySelectorAll('button').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          // Restart if currently speaking
          if (ttsState.speaking) { stopSpeaking(); toggleSpeaking(); }
        });
        speedWrap.appendChild(btn);
      });
      listenBtn.parentNode.insertBefore(speedWrap, listenBtn.nextSibling);
    }

    // Share button - add to toolbar if not present
    const toolbarGroups = document.querySelectorAll('.reader-toolbar-group');
    const lastToolGroup = toolbarGroups[toolbarGroups.length - 1];
    if (lastToolGroup && !document.getElementById('btn-share')) {
      const shareBtn = document.createElement('button');
      shareBtn.className = 'reader-btn reader-btn-icon';
      shareBtn.id = 'btn-share';
      shareBtn.textContent = lh18 ? 'Share link' : 'Share';
      shareBtn.title = 'Share this page';
      shareBtn.addEventListener('click', shareCurrentPage);
      lastToolGroup.insertBefore(shareBtn, lastToolGroup.querySelector('#btn-fullscreen'));

      const printBtn = document.createElement('button');
      printBtn.className = 'reader-btn reader-btn-icon';
      printBtn.id = 'btn-print';
      printBtn.textContent = 'Print';
      printBtn.title = 'Print this page (P)';
      printBtn.addEventListener('click', () => window.print());
      lastToolGroup.insertBefore(printBtn, lastToolGroup.querySelector('#btn-fullscreen'));
    }

    const searchInput = document.querySelector('.reader-search-bar input');
    if (searchInput) {
      let timeout;
      searchInput.addEventListener('input', () => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          if (!lh18 || state.searchOpen) performSearch(searchInput.value);
        }, 300);
      });
    }

    const searchClose = document.querySelector('.reader-search-bar .search-close');
    if (searchClose) searchClose.addEventListener('click', toggleSearch);

    // Font size slider + presets
    const slider = document.getElementById('font-size-slider');
    if (slider) {
      slider.addEventListener('input', () => setState('fontSize', parseInt(slider.value)));
      // Add preset buttons next to slider
      const group = slider.closest('.reader-toolbar-group');
      if (group) {
        const presets = [
          { label: 'S', size: 14, title: 'Small' },
          { label: 'M', size: 18, title: 'Medium' },
          { label: 'L', size: 24, title: 'Large' },
        ];
        const presetWrap = document.createElement('span');
        presetWrap.className = 'font-presets';
        presetWrap.style.cssText = 'display:inline-flex;gap:2px;margin-left:4px;';
        presets.forEach(p => {
          const btn = document.createElement('button');
          btn.className = 'reader-btn reader-btn-icon font-preset-btn';
          btn.textContent = p.label;
          btn.title = p.title + ' font';
          btn.style.cssText = 'padding:2px 6px;font-size:0.65em;min-width:auto;';
          btn.addEventListener('click', () => {
            setState('fontSize', p.size);
            slider.value = String(p.size);
          });
          presetWrap.appendChild(btn);
        });
        group.appendChild(presetWrap);
      }
    }

    // Font family selector - inject dynamically
    var fontGroup = slider ? slider.closest('.reader-toolbar-group') : document.querySelector('.reader-toolbar-group');
    if (fontGroup) {
      var fontSelect = document.createElement('select');
      fontSelect.id = 'font-family-select';
      fontSelect.style.cssText = 'font-size:0.75em; padding:2px 4px; border-radius:4px; border:1px solid var(--reader-border,#ccc); background:var(--reader-bg,#fff); color:var(--reader-text,#333); cursor:pointer; margin-left:8px;';
      fontSelect.title = 'Hebrew Font / גופן עברי';
      Object.keys(FONT_OPTIONS).forEach(function(key) {
        var opt = document.createElement('option');
        opt.value = key;
        opt.textContent = FONT_OPTIONS[key].label;
        fontSelect.appendChild(opt);
      });
      fontSelect.value = state.fontFamily || 'frank';
      fontSelect.addEventListener('change', function() { setState('fontFamily', fontSelect.value); });
      fontGroup.appendChild(fontSelect);
    }
    applyFontFamily();

    // Theme buttons
    document.querySelectorAll('[data-theme-btn]').forEach(btn => {
      btn.addEventListener('click', () => setState('theme', btn.dataset.themeBtn));
    });

    // Progress bar on scroll
    window.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();

    // Shortcuts overlay close on click outside
    window.AjewReader = { setState: setState, getState: function () { return state; }, refresh: applyAll, setupSegmentShareActions: setupSegmentShareActions };
    if (isPrayerReader()) {
      window.AjewReader.savePrefs = savePrefs;
      window.AjewReader.getPrayerAligned = getPrayerAligned;
      window.AjewReader.togglePrayerAligned = togglePrayerAligned;
      window.AjewReader.consumePrayerToolbarMode = consumePrayerToolbarMode;
    }
    document.dispatchEvent(new Event('ajew-reader-ready'));

    const shortcutsOverlay = document.querySelector('.reader-shortcuts-overlay');
    if (shortcutsOverlay) {
      shortcutsOverlay.addEventListener('click', (e) => {
        if (e.target === shortcutsOverlay) closeShortcuts();
      });
    }
  }

  // --- Notes / Annotations ---
  const NOTES_KEY = 'ajew-reader-notes';

  function loadNotes() {
    try {
      return JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    } catch (e) { return {}; }
  }

  function saveNotes(notes) {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch (e) { /* ignore */ }
  }

  function getTorahId() {
    return document.querySelector('.reader-container')?.dataset.torahId || '';
  }

  function getNoteKey(segIndex) {
    return getTorahId() + ':' + segIndex;
  }

  function setupNotes() {
    const torahId = getTorahId();
    if (!torahId) return;

    const notes = loadNotes();
    const pairs = document.querySelectorAll('.reader-segment-pair');

    pairs.forEach(pair => {
      const segId = pair.id; // e.g. "seg-5"
      const segIndex = segId.replace('seg-', '');
      const noteKey = getNoteKey(segIndex);

      // Add note indicator button
      const indicator = document.createElement('button');
      indicator.className = 'note-indicator ' + (notes[noteKey] ? 'has-note' : 'empty');
      indicator.textContent = notes[noteKey] ? '\u270E' : '+';
      indicator.title = notes[noteKey] ? 'Edit note' : 'Add note';
      indicator.addEventListener('click', () => toggleNoteEditor(pair, segIndex));
      pair.appendChild(indicator);

      // Add note editor (hidden by default)
      const editor = document.createElement('div');
      editor.className = 'note-editor';
      editor.dataset.segIndex = segIndex;
      editor.innerHTML = `
        <textarea placeholder="Write your note here..." dir="auto">${notes[noteKey] || ''}</textarea>
        <div class="note-editor-actions">
          <button class="delete-note" style="${notes[noteKey] ? '' : 'display:none'}">Delete</button>
          <button class="cancel-note">Cancel</button>
          <button class="save-note">Save</button>
        </div>
      `;
      pair.appendChild(editor);

      // Save button
      editor.querySelector('.save-note').addEventListener('click', () => {
        const text = editor.querySelector('textarea').value.trim();
        const allNotes = loadNotes();
        if (text) {
          allNotes[noteKey] = text;
          indicator.className = 'note-indicator has-note';
          indicator.textContent = '\u270E';
          indicator.title = 'Edit note';
          editor.querySelector('.delete-note').style.display = '';
        } else {
          delete allNotes[noteKey];
          indicator.className = 'note-indicator empty';
          indicator.textContent = '+';
          indicator.title = 'Add note';
        }
        saveNotes(allNotes);
        editor.classList.remove('open');
      });

      // Delete button
      editor.querySelector('.delete-note').addEventListener('click', () => {
        const allNotes = loadNotes();
        delete allNotes[noteKey];
        saveNotes(allNotes);
        editor.querySelector('textarea').value = '';
        editor.querySelector('.delete-note').style.display = 'none';
        indicator.className = 'note-indicator empty';
        indicator.textContent = '+';
        indicator.title = 'Add note';
        editor.classList.remove('open');
      });

      // Cancel button
      editor.querySelector('.cancel-note').addEventListener('click', () => {
        editor.querySelector('textarea').value = notes[noteKey] || loadNotes()[noteKey] || '';
        editor.classList.remove('open');
      });
    });

    // Bind the existing Notes button, or create one only on legacy pages that lack it.
    const toolbarGroups = document.querySelectorAll('.reader-toolbar-group');
    const lastGroup = toolbarGroups[toolbarGroups.length - 1];
    let notesBtn = document.getElementById('btn-notes');
    if (!notesBtn && lastGroup) {
      notesBtn = document.createElement('button');
      notesBtn.className = 'reader-btn reader-btn-icon';
      notesBtn.id = 'btn-notes';
      notesBtn.textContent = 'Notes';
      lastGroup.insertBefore(notesBtn, lastGroup.querySelector('#btn-fullscreen'));
    }
    if (notesBtn && notesBtn.dataset.readerNotesBound !== '1') {
      notesBtn.dataset.readerNotesBound = '1';
      notesBtn.addEventListener('click', toggleNotesPanel);
    }

    // Create notes panel
    const panel = document.createElement('div');
    panel.className = 'notes-panel';
    panel.id = 'notes-panel';
    panel.innerHTML = `
      <div class="notes-panel-header">
        <h3>My Notes</h3>
        <button class="notes-panel-close">&times;</button>
      </div>
      <div class="notes-panel-content"></div>
    `;
    document.body.appendChild(panel);
    panel.querySelector('.notes-panel-close').addEventListener('click', toggleNotesPanel);
  }

  function toggleNoteEditor(pair, segIndex) {
    const editor = pair.querySelector('.note-editor');
    if (!editor) return;

    // Close any other open editors
    document.querySelectorAll('.note-editor.open').forEach(e => {
      if (e !== editor) e.classList.remove('open');
    });

    editor.classList.toggle('open');
    if (editor.classList.contains('open')) {
      const textarea = editor.querySelector('textarea');
      textarea.focus();
    }
  }

  function toggleNotesPanel() {
    const panel = document.getElementById('notes-panel');
    if (!panel) return;
    panel.classList.toggle('open');

    if (panel.classList.contains('open')) {
      renderNotesPanel();
    }
  }

  function renderNotesPanel() {
    const panel = document.getElementById('notes-panel');
    if (!panel) return;
    const content = panel.querySelector('.notes-panel-content');
    const torahId = getTorahId();
    const notes = loadNotes();

    // Get notes for current page
    const pageNotes = Object.entries(notes)
      .filter(([key]) => key.startsWith(torahId + ':'))
      .sort(([a], [b]) => {
        const numA = parseInt(a.split(':')[1]);
        const numB = parseInt(b.split(':')[1]);
        return numA - numB;
      });

    if (pageNotes.length === 0) {
      content.innerHTML = '<div class="notes-panel-empty">No notes yet.<br>Click the + icon next to any verse to add a note.</div>';
      return;
    }

    content.innerHTML = pageNotes.map(([key, text]) => {
      const segIndex = key.split(':')[1];
      return `<div class="notes-panel-item" data-seg="${segIndex}">
        <div class="note-seg-ref">Segment ${segIndex}</div>
        <div class="note-text">${text.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
      </div>`;
    }).join('');

    // Click to scroll to segment
    content.querySelectorAll('.notes-panel-item').forEach(item => {
      item.addEventListener('click', () => {
        const seg = document.getElementById('seg-' + item.dataset.seg);
        if (seg) {
          seg.scrollIntoView({ behavior: 'smooth', block: 'center' });
          seg.style.outline = '2px solid var(--reader-accent)';
          setTimeout(() => seg.style.outline = '', 2000);
        }
        panel.classList.remove('open');
      });
    });
  }

  // --- Text-to-Speech ---
  let ttsState = { speaking: false, paused: false, currentSeg: 0 };
  let ttsVoices = [];          // cached voice list
  let ttsVoicesReady = false;  // voices loaded
  let ttsEnglishVoice = null;  // best English voice found
  let ttsErrorCount = 0;

  // Load voices eagerly on page load (not just on first speak)
  function preloadVoices() {
    const voices = speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      ttsVoices = voices;
      ttsVoicesReady = true;
      pickEnglishVoice();
    }
  }
  preloadVoices();
  // Chrome loads voices asynchronously — wait for the event
  speechSynthesis.addEventListener('voiceschanged', () => {
    ttsVoices = speechSynthesis.getVoices();
    ttsVoicesReady = true;
    pickEnglishVoice();
  });

  function pickEnglishVoice() {
    // Prefer high-quality English voices in order
    const preferred = [
      'Google US English', 'Microsoft David', 'Samantha', 'Alex',
      'Daniel', 'Karen', 'Google UK English Female', 'Google UK English Male'
    ];
    for (const name of preferred) {
      const v = ttsVoices.find(v => v.lang.startsWith('en') && v.name.includes(name));
      if (v) { ttsEnglishVoice = v; return; }
    }
    // Fallback: any English voice
    ttsEnglishVoice = ttsVoices.find(v => v.lang.startsWith('en')) || null;
  }

  // Split long text into sentence-sized chunks (fixes Chrome Android 200-char silent-fail bug)
  function chunkText(text) {
    if (text.length <= 200) return [text];
    // Split on sentence boundaries
    const parts = text.match(/[^.!?;]+[.!?;]*\s*/g);
    if (!parts || parts.length <= 1) return [text];
    const chunks = [];
    let current = '';
    for (const part of parts) {
      if ((current + part).length > 200 && current.length > 0) {
        chunks.push(current.trim());
        current = part;
      } else {
        current += part;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks.length > 0 ? chunks : [text];
  }

  // Show a non-intrusive toast notification
  function showTtsToast(message, duration) {
    duration = duration || 4000;
    let toast = document.getElementById('tts-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'tts-toast';
      toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);'
        + 'background:#2d3748;color:#fff;padding:10px 20px;border-radius:8px;font-size:0.9em;'
        + 'z-index:9999;opacity:0;transition:opacity 0.3s;pointer-events:none;'
        + 'font-family:"Open Sans",sans-serif;max-width:90vw;text-align:center;';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.style.opacity = '1';
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => { toast.style.opacity = '0'; }, duration);
  }

  function getTextSegments() {
    const mode = state.mode;
    const segments = [];
    document.querySelectorAll('.reader-segment-pair').forEach(pair => {
      const textFor = side => lh18?.contains(pair)
        ? window.lh18SpeechText?.(pair.querySelector(`${side} > [data-lh18-role="numbered_source_paragraph"]`))
        : pair.querySelector(`${side} p`)?.textContent?.trim();
      const he = textFor('.segment-he');
      const en = textFor('.segment-en');
      if (mode === 'english' && en && en !== 'Translation not yet available') {
        segments.push({ text: en, lang: 'en-US' });
      } else if (mode === 'both') {
        if (he) segments.push({ text: he, lang: 'he-IL' });
        if (en && en !== 'Translation not yet available') segments.push({ text: en, lang: 'en-US' });
      } else {
        if (he) segments.push({ text: he, lang: 'he-IL' });
      }
    });
    return segments;
  }

  function highlightSegment(index) {
    document.querySelectorAll('.reader-segment-pair').forEach((pair, i) => {
      pair.classList.toggle('tts-active', i === index);
    });
  }

  function speakChunks(segments, segIndex, chunkIdx, chunks) {
    // Called after each chunk completes — move to next chunk or next segment
    if (!chunks) {
      // First call for this segment — chunk the text
      const seg = segments[segIndex];
      const needsChunking = seg.lang === 'en-US' && seg.text.length > 200;
      chunks = needsChunking ? chunkText(seg.text) : [seg.text];
      chunkIdx = 0;
    }

    if (chunkIdx >= chunks.length) {
      // All chunks for this segment done
      if (ttsState.speaking && !ttsState.paused) {
        speakSegments(segIndex + 1);
      }
      return;
    }

    const seg = segments[segIndex];
    const text = chunks[chunkIdx];
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = seg.lang;

    // Use picked English voice if available
    if (seg.lang === 'en-US' && ttsEnglishVoice) {
      utterance.voice = ttsEnglishVoice;
    }

    const speedPref = parseFloat(localStorage.getItem('ajew-tts-speed') || '1');
    utterance.rate = (seg.lang === 'he-IL' ? 0.85 : 0.9) * speedPref;

    utterance.onend = () => {
      if (ttsState.speaking && !ttsState.paused) {
        speakChunks(segments, segIndex, chunkIdx + 1, chunks);
      }
    };

    utterance.onerror = (event) => {
      if (event.error === 'canceled' || event.error === 'interrupted') return; // user action, not a bug
      ttsErrorCount++;
      console.warn('TTS error:', event.error, event.utterance?.text?.substring(0, 60));
      if (ttsErrorCount === 1) {
        showTtsToast('⚠ Speech may not be available on this device. Trying to continue...', 5000);
      }
      if (ttsState.speaking) {
        speakChunks(segments, segIndex, chunkIdx + 1, chunks);
      }
    };

    speechSynthesis.speak(utterance);
  }

  function speakSegments(startFrom) {
    const segments = getTextSegments();
    if (startFrom >= segments.length) {
      stopSpeaking();
      return;
    }

    ttsState.currentSeg = startFrom;
    ttsErrorCount = 0; // reset per run
    const seg = segments[startFrom];

    // Highlight the current segment pair
    const pairIndex = Math.floor(startFrom / (state.mode === 'both' ? 2 : 1));
    highlightSegment(pairIndex);

    // Scroll into view
    const pairs = document.querySelectorAll('.reader-segment-pair');
    if (pairs[pairIndex]) {
      pairs[pairIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    speakChunks(segments, startFrom, 0, null);
  }

  function toggleSpeaking() {
    const btn = document.getElementById('btn-listen');
    if (!btn) return;

    if (ttsState.speaking && !ttsState.paused) {
      // Pause
      speechSynthesis.pause();
      ttsState.paused = true;
      btn.textContent = 'Resume';
      btn.classList.add('active');
    } else if (ttsState.paused) {
      // Resume
      speechSynthesis.resume();
      ttsState.paused = false;
      btn.textContent = 'Pause';
      btn.classList.add('active');
    } else {
      // Start — check if English voice is available first
      if (!ttsVoicesReady) {
        // Voices haven't loaded yet — trigger load and retry
        ttsVoices = speechSynthesis.getVoices();
        if (ttsVoices.length > 0) {
          ttsVoicesReady = true;
          pickEnglishVoice();
        } else {
          // Schedule a retry after voices load
          showTtsToast('Loading speech voices...', 2000);
          const onReady = () => {
            speechSynthesis.removeEventListener('voiceschanged', onReady);
            ttsVoices = speechSynthesis.getVoices();
            ttsVoicesReady = true;
            pickEnglishVoice();
            toggleSpeaking(); // retry
          };
          speechSynthesis.addEventListener('voiceschanged', onReady);
          return;
        }
      }

      ttsState.speaking = true;
      ttsState.paused = false;
      btn.textContent = 'Pause';
      btn.classList.add('active');
      speakSegments(0);
    }
  }

  function stopSpeaking() {
    speechSynthesis.cancel();
    ttsState.speaking = false;
    ttsState.paused = false;
    ttsState.currentSeg = 0;
    ttsErrorCount = 0;
    highlightSegment(-1);
    const btn = document.getElementById('btn-listen');
    if (btn) {
      btn.textContent = 'Listen';
      btn.classList.remove('active');
    }
  }

  // --- Related Teachings ---
  function setupRelatedTeachings() {
    const container = document.querySelector('.reader-container');
    if (!container) return;
    const nav = document.querySelectorAll('.reader-nav');
    const lastNav = nav[nav.length - 1];
    if (!lastNav) return;

    // Get all Hebrew text to find concepts
    const heTexts = Array.from(document.querySelectorAll('.segment-he p'))
      .map(p => p.textContent || '').join(' ');
    const stripped = heTexts.replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '');

    // Key concepts to detect
    const concepts = [
      { he: 'תשובה', en: 'Repentance' }, { he: 'שמחה', en: 'Joy' },
      { he: 'אמונה', en: 'Faith' }, { he: 'תפילה', en: 'Prayer' },
      { he: 'צדיק', en: 'Righteous One' }, { he: 'התבודדות', en: 'Meditation' },
      { he: 'תיקון', en: 'Repair' }, { he: 'נשמה', en: 'Soul' },
      { he: 'גאולה', en: 'Redemption' }, { he: 'צדקה', en: 'Charity' },
      { he: 'ענווה', en: 'Humility' }, { he: 'דביקות', en: 'Attachment' },
    ];

    const found = concepts.filter(c => stripped.includes(c.he));
    if (found.length === 0) return;

    // Show concept tags
    const section = document.createElement('div');
    section.className = 'related-teachings';
    section.innerHTML = `
      <h3 style="font-size:0.95em;color:var(--reader-text-secondary,#666);margin:16px 0 8px;">
        Concepts in this teaching:
      </h3>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${found.map(c => `<a href="/search-enhanced?q=${encodeURIComponent(c.he)}"
          style="padding:3px 10px;background:var(--reader-surface,#f0ebe0);border-radius:12px;
          color:var(--reader-text,#1a365d);text-decoration:none;font-size:0.85em;
          font-family:'Frank Ruhl Libre',serif;border:1px solid var(--reader-border,#e0d6c2);"
          title="Search for ${c.en}">${c.he} (${c.en})</a>`).join('')}
      </div>
    `;
    lastNav.parentNode.insertBefore(section, lastNav);
  }

  // --- Favorites ---
  function setupFavorites() {
    const FAV_KEY = 'ajew-favorites';
    const container = document.querySelector('.reader-container');
    if (!container) return;
    const url = window.location.pathname;
    const title = document.title.replace(' | A Jew', '');

    // Load favorites
    let favorites = [];
    try { favorites = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch(e) {}
    const isFav = favorites.some(f => f.url === url);

    // Add favorite button to toolbar
    const toolbarGroups = document.querySelectorAll('.reader-toolbar-group');
    const lastGroup = toolbarGroups[toolbarGroups.length - 1];
    if (!lastGroup) return;

    const favBtn = document.createElement('button');
    favBtn.className = 'reader-btn reader-btn-icon' + (isFav ? ' active' : '');
    favBtn.id = 'btn-fav';
    favBtn.textContent = isFav ? '★' : '☆';
    favBtn.title = isFav ? 'Remove from favorites' : 'Add to favorites';
    favBtn.addEventListener('click', () => {
      let favs = [];
      try { favs = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch(e) {}
      const idx = favs.findIndex(f => f.url === url);
      if (idx !== -1) {
        favs.splice(idx, 1);
        favBtn.textContent = '☆';
        favBtn.classList.remove('active');
        favBtn.title = 'Add to favorites';
      } else {
        favs.unshift({ url, title, timestamp: Date.now() });
        favBtn.textContent = '★';
        favBtn.classList.add('active');
        favBtn.title = 'Remove from favorites';
      }
      try { localStorage.setItem(FAV_KEY, JSON.stringify(favs.slice(0, 50))); } catch(e) {}
    });
    lastGroup.insertBefore(favBtn, lastGroup.querySelector('#btn-fullscreen'));
  }

  // --- Copy Segment Button ---
  function setupCopyButtons() {
    document.querySelectorAll('.reader-segment-pair').forEach(pair => {
      if (lh18?.contains(pair)) return;
      const btn = document.createElement('button');
      btn.className = 'seg-copy-btn';
      btn.textContent = 'Copy';
      btn.title = 'Copy this segment';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const he = pair.querySelector('.segment-he p')?.textContent?.trim() || '';
        const en = pair.querySelector('.segment-en p')?.textContent?.trim() || '';
        let text = he;
        if (en && en !== 'Translation not yet available') text += '\n\n' + en;
        text += '\n\n— ' + document.title.replace(' | A Jew', '') + ' (ajew.org)';
        navigator.clipboard.writeText(text).then(() => {
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
        }).catch(() => {});
      });
      pair.appendChild(btn);
    });
  }

  // --- Double-click to Highlight Segment ---
  function setupSegmentHighlight() {
    const container = document.querySelector('.reader-container');
    if (!container) return;
    const HIGHLIGHTS_KEY = 'ajew-highlights-' + (container.dataset.torahId || window.location.pathname);

    // Load saved highlights
    let highlights = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(HIGHLIGHTS_KEY) || '[]');
      highlights = new Set(saved);
      // Apply saved highlights
      highlights.forEach(id => {
        const seg = document.getElementById(id);
        if (seg) seg.classList.add('user-highlighted');
      });
    } catch(e) {}

    container.addEventListener('dblclick', (e) => {
      const seg = e.target.closest('.reader-segment-pair');
      if (!seg || !seg.id) return;
      // Don't highlight if user is selecting text
      const sel = window.getSelection();
      if (sel && sel.toString().length > 0) return;

      seg.classList.toggle('user-highlighted');
      if (seg.classList.contains('user-highlighted')) {
        highlights.add(seg.id);
      } else {
        highlights.delete(seg.id);
      }
      try {
        localStorage.setItem(HIGHLIGHTS_KEY, JSON.stringify([...highlights]));
      } catch(e) {}
    });
  }

  // --- Text Selection Popup ---
  function setupSelectionPopup() {
    const container = document.querySelector('.reader-container');
    if (!container) return;

    // Create popup
    const popup = document.createElement('div');
    popup.className = 'selection-popup';
    popup.style.cssText = 'display:none;position:absolute;z-index:100;background:var(--reader-bg,#fffdf7);border:1px solid #d1c8b0;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,0.15);padding:4px;';
    popup.innerHTML = `
      <button class="sel-btn" data-action="copy" title="Copy">Copy</button>
      <button class="sel-btn" data-action="share" title="Share">Share</button>
      <button class="sel-btn" data-action="mysefer" title="Add to My Sefer">+ My Sefer</button>
    `;
    document.body.appendChild(popup);

    // Style buttons
    popup.querySelectorAll('.sel-btn').forEach(btn => {
      btn.style.cssText = 'background:none;border:none;padding:6px 12px;cursor:pointer;font-size:0.85em;color:var(--reader-text,#333);border-radius:4px;';
      btn.addEventListener('mouseenter', () => btn.style.background = 'var(--reader-surface,#f0ebe0)');
      btn.addEventListener('mouseleave', () => btn.style.background = 'none');
    });

    document.addEventListener('mouseup', (e) => {
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !container.contains(sel.anchorNode)) {
          popup.style.display = 'none';
          return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        popup.style.display = 'flex';
        popup.style.top = (rect.top + window.scrollY - 40) + 'px';
        popup.style.left = (rect.left + rect.width / 2 - 60) + 'px';
      }, 10);
    });

    popup.querySelector('[data-action="copy"]').addEventListener('click', () => {
      const text = window.getSelection().toString();
      navigator.clipboard.writeText(text).catch(() => {});
      popup.style.display = 'none';
    });

    popup.querySelector('[data-action="share"]').addEventListener('click', () => {
      const text = window.getSelection().toString();
      const title = document.title.replace(' | A Jew', '');
      if (navigator.share) {
        navigator.share({ title, text, url: window.location.href }).catch(() => {});
      } else {
        const full = text + '\n\n— ' + title + '\n' + window.location.href;
        navigator.clipboard.writeText(full).catch(() => {});
      }
      popup.style.display = 'none';
    });

    // Add to My Sefer
    popup.querySelector('[data-action="mysefer"]').addEventListener('click', () => {
      const text = window.getSelection().toString();
      const title = document.title.replace(' | A Jew', '');
      const source = title + ' (' + window.location.pathname.split('/').pop() + ')';
      // Save to My Sefer localStorage
      try {
        const SEFER_KEY = 'ajew-my-sefer';
        const saved = JSON.parse(localStorage.getItem(SEFER_KEY) || '{"sections":[]}');
        saved.sections.push({
          id: 'sel-' + Date.now(),
          title: source,
          content: text,
          source: window.location.href,
          addedAt: new Date().toISOString()
        });
        localStorage.setItem(SEFER_KEY, JSON.stringify(saved));
        const btn = popup.querySelector('[data-action="mysefer"]');
        btn.textContent = 'Added!';
        setTimeout(() => { btn.textContent = '+ My Sefer'; }, 2000);
      } catch(e) {}
      popup.style.display = 'none';
    });

    document.addEventListener('mousedown', (e) => {
      if (!popup.contains(e.target)) popup.style.display = 'none';
    });
  }

  // --- Segment Share / My Sefer Actions ---
  function absoluteShareUrl(hash, extra) {
    var url = new URL(window.location.href);
    url.searchParams.delete('t');
    if (window.AjewReaderEdition) url.searchParams.set('edition', window.AjewReaderEdition.edition());
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] != null) url.searchParams.set(k, extra[k]); });
    if (hash) url.hash = hash.charAt(0) === '#' ? hash : '#' + hash;
    return url.toString();
  }

  function segmentTitle(seg) {
    var title = document.title.replace(' | A Jew', '');
    var n = (seg.id || '').replace(/^seg-/, '').replace(/^segment-/, '').replace(/^aligned-/, '');
    return title + (n ? ' — Teaching ' + n : '') + (window.AjewReaderEdition ? ' — ' + window.AjewReaderEdition.label() : '');
  }

  function segmentPlainText(seg) {
    if (window.AjewReaderEdition) return window.AjewReaderEdition.segmentText(seg);
    var clone = seg.cloneNode(true);
    clone.querySelectorAll('.ajew-segment-actions,.ajew-suno-segment-player,audio,button,select').forEach(function (el) { el.remove(); });
    return clone.textContent.replace(/\s+/g, ' ').trim();
  }

  function saveSegmentToMySefer(seg) {
    var text = segmentPlainText(seg);
    var title = segmentTitle(seg);
    var url = absoluteShareUrl(seg.id);
    try {
      var SEFER_KEY = 'ajew-my-sefer';
      var saved = JSON.parse(localStorage.getItem(SEFER_KEY) || '{"sections":[]}');
      if (!Array.isArray(saved.sections)) saved.sections = [];
      saved.sections.push({ id: 'seg-' + Date.now(), title: title, content: text, source: url, addedAt: new Date().toISOString() });
      localStorage.setItem(SEFER_KEY, JSON.stringify(saved));
      return true;
    } catch(e) { return false; }
  }

  function shareOrCopy(title, text, url, btn) {
    var payload = (text ? text + '\n\n— ' : '') + title + '\n' + url;
    if (navigator.share) {
      navigator.share({ title: title, text: text || title, url: url }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).then(function () {
        if (btn) { var old = btn.textContent; btn.textContent = 'Copied!'; setTimeout(function () { btn.textContent = old; }, 1500); }
      }).catch(function () { window.prompt('Copy link:', payload); });
    } else {
      window.prompt('Copy link:', payload);
    }
  }

  function setupSegmentShareActions() {
    document.querySelectorAll('.reader-segment-pair').forEach(function (seg) {
      if (!seg.id || lh18?.contains(seg) || seg.querySelector(':scope > .ajew-segment-actions')) return;
      var bar = document.createElement('div');
      bar.className = 'ajew-segment-actions';
      bar.style.cssText = 'display:flex;gap:.35rem;align-items:center;flex-wrap:wrap;margin:.35rem 0 .15rem;font-family:system-ui,-apple-system,sans-serif;';
      function makeBtn(label, title) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ajew-segment-action-btn';
        b.textContent = label;
        b.title = title || label;
        b.style.cssText = 'background:#2a4a6a;color:#fff;border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:.18rem .55rem;cursor:pointer;font-size:.78em;font-weight:700;';
        return b;
      }
      var share = makeBtn('↗ Share teaching', 'Share this teaching');
      share.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); shareOrCopy(segmentTitle(seg), segmentPlainText(seg), absoluteShareUrl(seg.id), share); });
      var add = makeBtn('+ My Sefer', 'Add this whole teaching to My Sefer');
      add.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (saveSegmentToMySefer(seg)) { add.textContent = 'Added!'; setTimeout(function () { add.textContent = '+ My Sefer'; }, 1500); } });
      var copy = makeBtn('Copy teaching', 'Copy this teaching');
      copy.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); var text = segmentPlainText(seg); if (navigator.clipboard) navigator.clipboard.writeText(text + '\n\n— ' + segmentTitle(seg) + '\n' + absoluteShareUrl(seg.id)); copy.textContent = 'Copied!'; setTimeout(function () { copy.textContent = 'Copy teaching'; }, 1500); });
      bar.appendChild(share); bar.appendChild(add); bar.appendChild(copy);
      seg.insertBefore(bar, seg.firstChild);
    });
  }

  // --- Share ---
  function shareCurrentPage() {
    var title = document.title.replace(' | A Jew', '') + (window.AjewReaderEdition ? ' — ' + window.AjewReaderEdition.label() : '');
    var url = window.AjewReaderEdition ? absoluteShareUrl() : window.location.href;
    var text = title + ' - ' + url;

    // Check if share dropdown already exists
    var existing = document.querySelector('.share-dropdown');
    if (existing) { existing.remove(); return; }

    var dropdown = document.createElement('div');
    dropdown.className = 'share-dropdown';
    dropdown.innerHTML =
      '<a href="https://wa.me/?text=' + encodeURIComponent(text + '\n\nNa Nach Nachma Nachman Meuman') + '" target="_blank" rel="noopener" class="share-option share-whatsapp">WhatsApp</a>' +
      '<a href="https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(title) + '" target="_blank" rel="noopener" class="share-option share-telegram">Telegram</a>' +
      '<a href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(title) + '&url=' + encodeURIComponent(url) + '" target="_blank" rel="noopener" class="share-option share-twitter">X / Twitter</a>' +
      '<a href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url) + '" target="_blank" rel="noopener" class="share-option share-facebook">Facebook</a>' +
      '<button class="share-option share-copy">Copy Link</button>' +
      (navigator.share ? '<button class="share-option share-native">More...</button>' : '');

    var btn = document.getElementById('btn-share');
    if (btn) {
      btn.parentNode.style.position = 'relative';
      btn.parentNode.appendChild(dropdown);
    }

    // Copy link
    dropdown.querySelector('.share-copy').addEventListener('click', function() {
      navigator.clipboard.writeText(url).then(function() {
        dropdown.querySelector('.share-copy').textContent = 'Copied!';
        setTimeout(function() { dropdown.remove(); }, 1500);
      });
    });

    // Native share
    var nativeBtn = dropdown.querySelector('.share-native');
    if (nativeBtn) {
      nativeBtn.addEventListener('click', function() {
        navigator.share({ title: title, url: url }).catch(function() {});
        dropdown.remove();
      });
    }

    // Close on click outside
    setTimeout(function() {
      document.addEventListener('click', function closeShare(e) {
        if (!dropdown.contains(e.target) && e.target !== btn) {
          dropdown.remove();
          document.removeEventListener('click', closeShare);
        }
      });
    }, 100);
  }

  // --- Source Reference Popups ---
  // Detect Hebrew source citations in parentheses and make them clickable
  const SOURCE_PATTERNS = [
    // Tanach books
    { re: /בראשית/g, book: 'Genesis' },
    { re: /שמות/g, book: 'Exodus' },
    { re: /ויקרא/g, book: 'Leviticus' },
    { re: /במדבר/g, book: 'Numbers' },
    { re: /דברים/g, book: 'Deuteronomy' },
    { re: /תהלים|תהילים/g, book: 'Psalms' },
    { re: /משלי/g, book: 'Proverbs' },
    { re: /ישעיהו|ישעיה/g, book: 'Isaiah' },
    { re: /ירמיהו|ירמיה/g, book: 'Jeremiah' },
    { re: /יחזקאל/g, book: 'Ezekiel' },
    { re: /איוב/g, book: 'Job' },
    { re: /שיר השירים/g, book: 'Song of Songs' },
    { re: /קהלת/g, book: 'Ecclesiastes' },
    { re: /דניאל/g, book: 'Daniel' },
    { re: /שופטים/g, book: 'Judges' },
    { re: /שמואל/g, book: 'I Samuel' },
    { re: /מלכים/g, book: 'I Kings' },
    { re: /יהושע/g, book: 'Joshua' },
    { re: /רות/g, book: 'Ruth' },
    { re: /איכה/g, book: 'Lamentations' },
    { re: /אסתר/g, book: 'Esther' },
    // Talmud
    { re: /ברכות/g, book: 'Berakhot' },
    { re: /שבת/g, book: 'Shabbat' },
    { re: /סנהדרין/g, book: 'Sanhedrin' },
    { re: /בבא בתרא/g, book: 'Bava Batra' },
    { re: /בבא קמא/g, book: 'Bava Kamma' },
    { re: /בבא מציעא/g, book: 'Bava Metzia' },
  ];

  function setupSourceRefs() {
    // Create popup element
    const popup = document.createElement('div');
    popup.id = 'source-popup';
    popup.className = 'source-ref-popup';
    popup.innerHTML = '<div class="source-popup-header"><span class="source-popup-title"></span><button class="source-popup-close">&times;</button></div><div class="source-popup-body"></div><a class="source-popup-link" href="#">Read full chapter &rarr;</a>';
    popup.style.display = 'none';
    document.body.appendChild(popup);

    popup.querySelector('.source-popup-close').addEventListener('click', () => {
      popup.style.display = 'none';
    });
    document.addEventListener('click', (e) => {
      if (!popup.contains(e.target) && !e.target.classList.contains('source-ref-link')) {
        popup.style.display = 'none';
      }
    });

    // Find all parenthesized references in Hebrew text
    document.querySelectorAll('.segment-he p').forEach(p => {
      if (lh18?.contains(p)) return; // Preserve this edition's own exact links.
      const html = p.innerHTML;
      // Match references in parentheses: (תהלים קי"ט) or (בראשית כ"ה, י')
      const refRegex = /\(([^)]*?(?:בראשית|שמות|ויקרא|במדבר|דברים|תהלים|תהילים|משלי|ישעיהו|ישעיה|ירמיהו|ירמיה|יחזקאל|איוב|שיר השירים|קהלת|דניאל|שופטים|שמואל|מלכים|יהושע|רות|איכה|אסתר|ברכות|שבת|סנהדרין|בבא בתרא|בבא קמא|בבא מציעא)[^)]*?)\)/g;

      const newHtml = html.replace(refRegex, (match, inner) => {
        return `(<span class="source-ref-link" data-ref="${inner}">${inner}</span>)`;
      });

      if (newHtml !== html) {
        p.innerHTML = newHtml;
      }
    });

    // Handle clicks on source refs
    document.addEventListener('click', (e) => {
      const link = e.target.closest('.source-ref-link');
      if (!link) return;

      const ref = link.dataset.ref;
      showSourcePopup(ref, link, popup);
    });
  }

  function showSourcePopup(heRef, anchor, popup) {
    const title = popup.querySelector('.source-popup-title');
    const body = popup.querySelector('.source-popup-body');
    const linkEl = popup.querySelector('.source-popup-link');

    title.textContent = heRef;
    body.innerHTML = '<span style="color:#888;">Loading...</span>';
    linkEl.style.display = 'none';

    // Position popup near the clicked reference
    const rect = anchor.getBoundingClientRect();
    popup.style.display = 'block';
    popup.style.top = (rect.bottom + window.scrollY + 8) + 'px';
    popup.style.left = Math.max(16, Math.min(rect.left, window.innerWidth - 340)) + 'px';

    // Fetch the verse from our API
    fetch('/api/verse-lookup?ref=' + encodeURIComponent(heRef))
      .then(r => r.json())
      .then(data => {
        if (data.error) {
          body.innerHTML = '<span style="color:#888;">' + heRef + '</span>';
          return;
        }
        let html = '';
        if (data.heRef) html += '<div style="font-family:\'Frank Ruhl Libre\',serif;direction:rtl;font-size:1.1em;line-height:1.8;margin-bottom:8px;">' + data.he + '</div>';
        if (data.en) html += '<div style="font-size:0.9em;color:#555;line-height:1.6;">' + data.en + '</div>';
        body.innerHTML = html || heRef;

        if (data.localUrl) {
          linkEl.href = data.localUrl;
          linkEl.style.display = 'block';
        } else if (data.sefariaUrl) {
          linkEl.href = data.sefariaUrl;
          linkEl.target = '_blank';
          linkEl.style.display = 'block';
        }
      })
      .catch(() => {
        body.innerHTML = '<span style="color:#888;">' + heRef + '</span>';
      });
  }

  // --- Cross-Reference Links ---
  // Scan English and Hebrew text for references to other books and make them clickable

  // Hebrew number conversion (shared between English and Hebrew patterns)
  const _hebrewNums = {'א':1,'ב':2,'ג':3,'ד':4,'ה':5,'ו':6,'ז':7,'ח':8,'ט':9,'י':10,
    'יא':11,'יב':12,'יג':13,'יד':14,'טו':15,'טז':16,'יז':17,'יח':18,'יט':19,'כ':20,
    'כא':21,'כב':22,'כג':23,'כד':24,'כה':25,'כו':26,'כז':27,'כח':28,'כט':29,'ל':30,
    'לא':31,'לב':32,'לג':33,'לד':34,'לה':35,'לו':36,'לז':37,'לח':38,'לט':39,'מ':40,
    'מא':41,'מב':42,'מג':43,'מד':44,'מה':45,'מו':46,'מז':47,'מח':48,'מט':49,'נ':50,
    'נא':51,'נב':52,'נג':53,'נד':54,'נה':55,'נו':56,'נז':57,'נח':58,'נט':59,'ס':60,
    'סא':61,'סב':62,'סג':63,'סד':64,'סה':65,'סו':66,'סז':67,'סח':68,'סט':69,'ע':70,
    'עא':71,'עב':72,'עג':73,'עד':74,'עה':75,'עו':76,'עז':77,'עח':78,'עט':79,'פ':80,
    'פא':81,'פב':82,'פג':83,'פד':84,'פה':85,'פו':86,'פז':87,'פח':88,'פט':89,'צ':90,
    'צא':91,'צב':92,'צג':93,'צד':94,'צה':95,'צו':96,'צז':97,'צח':98,'צט':99,
    'ק':100,'קא':101,'קב':102,'קג':103,'קד':104,'קה':105,'קו':106,'קז':107,'קח':108,'קט':109,
    'קי':110,'קיא':111,'קיב':112,'קיג':113,'קיד':114,'קטו':115,'קטז':116,'קיז':117,'קיח':118,'קיט':119,
    'קכ':120,'קל':130,'קמ':140,'קנ':150,'ר':200,'רא':201,'רב':202,'רג':203,'רד':204,'רה':205,
    'רו':206,'רז':207,'רח':208,'רט':209,'רי':210,'רכ':220,'רל':230,'רמ':240,'רנ':250,
    'רס':260,'רע':270,'רפ':280,'רצ':290,'ש':300,'ת':400};

  function _parseHebrewNum(s) {
    if (!s) return 0;
    s = s.replace(/['"״׳"]/g, '').trim();
    if (_hebrewNums[s]) return _hebrewNums[s];
    // Try compound: decompose letter by letter from highest to lowest
    let total = 0;
    let remaining = s;
    // Sort keys by value descending, longest key first for same value
    const sorted = Object.entries(_hebrewNums).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
    for (const [k, v] of sorted) {
      while (remaining.startsWith(k)) { total += v; remaining = remaining.substring(k.length); }
    }
    return total || parseInt(s) || 0;
  }

  // Frozen source/file membership at 26b8a2dc7: LM I 1..286, II 1..125.
  // An unqualified number is never evidence for a second-volume reference.
  function _lmUrl(num, part) {
    num = Number(num);
    part = part === 2 ? 2 : 1;
    if (!Number.isInteger(num) || num < 1 || num > (part === 2 ? 125 : 286)) return null;
    return '/reader/likutay-moharan/' + part + '/' + num + '/';
  }

  // Only canonical Hebrew numerals in these affected reference families.
  // Do not reuse the permissive parser's partial word sums as source citations.
  function _xrefHebrewNum(s) {
    // A complete quoted numeral may carry stray trailing Hebrew pointing.
    // Never remove internal pointing (ordinary חַלֶק is not a numeral).
    if (/^[א-ת"״׳']+[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]+$/.test(s) && /["״׳']/.test(s)) {
      s = s.replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]+$/, '');
    }
    s = s.replace(/['"״׳]/g, '');
    var n = _parseHebrewNum(s);
    if (!n || n > 400) return 0;
    var rest = n, canonical = '';
    for (var value of [400, 300, 200, 100]) {
      if (rest >= value) { canonical += ['', 'ק', 'ר', 'ש', 'ת'][value / 100]; rest -= value; }
    }
    if (rest === 15 || rest === 16) canonical += rest === 15 ? 'טו' : 'טז';
    else canonical += ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'][Math.floor(rest / 10)] + ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'][rest % 10];
    return s === canonical ? n : 0;
  }

  // Complete-token guard: no formatted-number prefix or hidden Cf suffix.
  // Preserve only the first existing anchor of unambiguous member lists/ranges;
  // never expand a range, infer a volume, or interpret slash notation.
  function _xrefEnglishNum(s, tail, max) {
    if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s))) return 0;
    tail = tail || '';
    if (/^\s*\/\s*\d/.test(tail) || /^[,'’\u066C]\d{3}(?!\d)/u.test(tail) || /^[ \u00A0\u202F]+0\d{2}(?!\d)/u.test(tail)) return 0;
    var range = tail.match(/^\s*[-–—]\s*(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/u);
    if (range) {
      var end = range[1], endpoint = end.length < s.length ? Number(s.slice(0, s.length - end.length) + end) : Number(end);
      if (!/^\d+$/.test(end) || endpoint < Number(s) || endpoint > max) return 0;
    }
    var list = tail.match(/^,\s*(\d[\p{L}\p{N}\p{M}\p{Cf}_]*)/u);
    if (list && (!/^\d+$/.test(list[1]) || Number(list[1]) < 1 || Number(list[1]) > max)) return 0;
    return Number(s);
  }

  // A free prose word ("Moharan in Torah 56") is not a volume. Unknown
  // number words, a Part label, or a colon explicitly claim a volume and fail
  // closed; Tinyana explicitly names the existing second volume.
  function _xrefExplicitPart(volume, partLabel, citation) {
    if (/^(?:Two|II|2|Tinyana)$/i.test(volume)) return 2;
    if (/^(?:One|I|1)$/i.test(volume)) return 1;
    if (partLabel || /[\p{Cf}]/u.test(volume) || /^\d/.test(volume) || /^(?:[IVX]+|Zero|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Unknown)$/i.test(volume) || new RegExp('\\b' + volume + '\\s*:', 'i').test(citation)) return 0;
    return -1;
  }

  // HTML5 tag/attribute state only; do not turn citation-like attribute bytes
  // (including malformed source angle-bracket annotations) into visible links.
  function _xrefInsideTag(html, offset) {
    if (html.indexOf('<') === -1) return false;
    for (var start = html.indexOf('<'); start !== -1 && start <= offset; start = html.indexOf('<', end + 1)) {
      if (!/[A-Za-z/!?]/.test(html[start + 1] || '')) { var end = start; continue; }
      if (html.slice(start, start + 4) === '<!--') {
        end = html.indexOf('-->', start + 4); end = end < 0 ? html.length : end + 2;
      } else {
        var quote = '', value = false;
        for (end = start + 1; end < html.length; end++) {
          var ch = html[end];
          if (quote) { if (ch === quote) quote = ''; continue; }
          if (ch === '>') break;
          if (value && /\s/.test(ch)) continue;
          if (value && (ch === '"' || ch === "'")) quote = ch;
          value = ch === '=';
        }
      }
      if (offset <= end) return true;
    }
    return false;
  }

  // Only explicit LM-volume citations may cross these inline tags. A text-only
  // recognition shadow carries exact source offsets; emitted text is ALWAYS the
  // original source slice. Only NBSP entities project as spaces; block tags
  // and other entities are barriers. Never serialize this recognition shadow.
  // Unbalanced/incomplete inline spans are protected, not linked across tags.
  function _xrefMarkupVolumes(html, english, keepReference, makeLink) {
    if (!/[<&]/.test(html)) return html;
    var text = '', offsets = [], last = 0;
    var tags = /<(?:[^"'<>]|"[^"]*"|'[^']*')*>|&(?:#\w+|\w+);/g, tag;
    function append(a, b) { for (var i = a; i < b; i++) { text += html[i]; offsets.push(i); } }
    while ((tag = tags.exec(html))) {
      append(last, tag.index);
      if (/^&(?:nbsp|#160|#x0*a0);$/i.test(tag[0])) { text += ' '; offsets.push(tag.index); }
      else if (!/^<\/?(?:b|strong|em|i|u|span|small|sup|sub|mark|abbr|cite|code|s|del|ins|kbd|samp|var|q|time|bdi|bdo|ruby|rt|rp)(?=\s|>)/i.test(tag[0])) { text += '\u0001'; offsets.push(tag.index); }
      last = tags.lastIndex;
    }
    append(last, html.length);
    var pattern = english
      ? /(?<![\p{L}\p{N}\p{M}\p{Cf}_])(Likut[ae]y?\s*Moharan|LM)\s*(Part\s*)?([A-Za-z0-9][\p{L}\p{N}\p{M}\p{Cf}_]*)(?:\s*[,:;]\s*|\s+)((?:Torah|Lesson|Siman)\s*)?(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)|(?<![\p{L}\p{N}\p{M}\p{Cf}_])(Tinyana)\s*[,:;]?\s+(?:(?:Torah|Lesson|Siman)\s*)?(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu
      : /לי?קוטי\s*מוהר[""״]?ן\s*תנינא\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][\p{L}\p{N}\p{M}\p{Cf}_""״׳']*)/gu;
    var match, replacements = [];
    while ((match = pattern.exec(text))) {
      if (english && match[6]) { match[1] = match[6]; match[2] = ''; match[3] = 'Two'; match[4] = ''; match[5] = match[7]; }
      if (english && /^\d+$/.test(match[3]) && !match[2] && !match[4] && (match[1].toUpperCase() === 'LM' || !/^[12]$/.test(match[3]))) continue;
      var start = offsets[match.index], end = offsets[match.index + match[0].length - 1] + 1;
      if (_xrefInsideTag(html, start)) continue;
      var raw = html.slice(start, end);
      if (!/[<&]/.test(raw)) continue;
      var stack = [], balanced = true, inner;
      var inline = /<\/?(b|strong|em|i|u|span|small|sup|sub|mark|abbr|cite|code|s|del|ins|kbd|samp|var|q|time|bdi|bdo|ruby|rt|rp)(?=\s|>)(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
      while ((inner = inline.exec(raw))) {
        if (inner[0][1] === '/') { if (stack.pop() !== inner[1].toLowerCase()) balanced = false; }
        else stack.push(inner[1].toLowerCase());
      }
      while (stack.length) {
        var close = html.slice(end).match(/^<\/(b|strong|em|i|u|span|small|sup|sub|mark|abbr|cite|code|s|del|ins|kbd|samp|var|q|time|bdi|bdo|ruby|rt|rp)\s*>/i);
        if (!close || close[1].toLowerCase() !== stack.pop()) { balanced = false; break; }
        end += close[0].length;
      }
      var part = english ? _xrefExplicitPart(match[3], match[2], match[0]) : 2;
      if (part < 0) continue;
      var n = english ? _xrefEnglishNum(match[5], text.slice(pattern.lastIndex), part === 2 ? 125 : 286) : _xrefHebrewNum(match[1]);
      var url = part ? _lmUrl(n, part) : null;
      raw = html.slice(start, end);
      replacements.push({start:start, end:end, value:keepReference(url && balanced ? makeLink(url, raw, english ? undefined : 'LM II:' + n) : raw)});
    }
    for (var j = replacements.length - 1; j >= 0; j--) {
      var r = replacements[j]; html = html.slice(0, r.start) + r.value + html.slice(r.end);
    }
    return html;
  }

  // Linkify English text references
  function linkifyEnglish(html) {
    // Guard: skip if already contains cross-ref links
    if (html.indexOf('cross-ref') !== -1) return html;

    var changed = false;
    var LINK_CLS = 'cross-ref';
    var references = [], referenceMarker = '\u0000xref';
    while (html.indexOf(referenceMarker) !== -1) referenceMarker += 'x';
    function keepReference(text) {
      return referenceMarker + (references.push(text) - 1) + referenceMarker;
    }

    function makeLink(url, text, title) {
      changed = true;
      return '<a href="' + url + '" class="' + LINK_CLS + '" target="_blank" title="' + (title || 'Open in reader') + '">' + text + '</a>';
    }

    html = _xrefMarkupVolumes(html, true, keepReference, makeLink);

    // ORDER MATTERS: more specific patterns must come before general ones

    // --- Explicit LM volume (before every unqualified/contextual pass) ---
    // Consume the whole number token, including rejected word/decimal suffixes.
    // Unknown explicit volumes are protected, never reinterpreted as volume I.
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])(Likut[ae]y?\s*Moharan|LM)\s*(Part\s*)?([A-Za-z0-9][\p{L}\p{N}\p{M}\p{Cf}_]*)(?:\s*[,:;]\s*|\s+)((?:Torah|Lesson|Siman)\s*)?(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, book, partLabel, volume, numberLabel, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      // A bare short "LM 22:11" is teaching 22, section 11, not volume 22.
      // Keep the existing long-name numeric I/II forms; require a label for
      // otherwise ambiguous short numeric volume syntax.
      if (/^\d+$/.test(volume) && !partLabel && !numberLabel && (book.toUpperCase() === 'LM' || !/^[12]$/.test(volume))) return match;
      var part = _xrefExplicitPart(volume, partLabel, match);
      if (part < 0) return match;
      var url = part ? _lmUrl(_xrefEnglishNum(num, whole.slice(offset + match.length), part === 2 ? 125 : 286), part) : null;
      return keepReference(url ? makeLink(url, match) : match);
    });

    // --- Tinyana is an explicit second-volume reference too ---
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])Tinyana\s*[,:;]?\s+(?:(?:Torah|Lesson|Siman)\s*)?(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      var url = _lmUrl(_xrefEnglishNum(num, whole.slice(offset + match.length), 125), 2);
      return keepReference(url ? makeLink(url, match) : match);
    });

    // --- General LM references ---
    // "Likutay Moharan 22" / "Likutey Moharan, Torah 22" / "LM 22"
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])(?:Likut[ae]y?\s*Moharan\s*[,:;]?\s*(?:Torah\s*)?|LM\s+)(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      // Skip if already linked
      if (match.indexOf('cross-ref') !== -1) return keepReference(match);
      var url = _lmUrl(_xrefEnglishNum(num, whole.slice(offset + match.length), 286));
      if (!url) return keepReference(match);
      return keepReference(makeLink(url, match));
    });

    // --- "Torah 5" / "Lesson 5" (contextual - default to LM) ---
    // Only match when preceded by certain contexts or standalone
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])(?:Torah|Lesson)\s+(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      if (match.indexOf('cross-ref') !== -1) return keepReference(match);
      var url = _lmUrl(_xrefEnglishNum(num, whole.slice(offset + match.length), 286));
      if (!url) return keepReference(match);
      return keepReference(makeLink(url, match, 'Likutay Moharan ' + num));
    });

    // --- "Siman 5" (default to LM) ---
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])Siman\s+(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      var url = _lmUrl(_xrefEnglishNum(num, whole.slice(offset + match.length), 286));
      if (!url) return keepReference(match);
      return keepReference(makeLink(url, match, 'Likutay Moharan ' + num));
    });

    // --- Kitzur Likutay Moharan ---
    // "Kitzur 5" / "Kitzur LM 5" / "Kitzur Likutay Moharan 5"
    html = html.replace(/\bKitzur\s*(?:Likut[ae]y?\s*Moharan\s*|LM\s*)?(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/kitzur-likutay-moharan/part-1/torah-' + n, match);
    });

    // --- Likutay Tefilos ---
    // "Prayer 5" / "Tefila 5" / "Likutay Tefilos 5" / "Likutey Tefilot 5"
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])(?:Likut[ae]y?\s*Tefil[lo][st]\s*|Prayer\s+|Tefil[la]h?\s+)(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      var n = _xrefEnglishNum(num, whole.slice(offset + match.length), 151);
      if (!n || n < 1 || n > 151) return keepReference(match);
      return keepReference(makeLink('/reader/likutay-tefilos/1/' + n + '/', match));
    });

    // --- Tehillim / Psalms ---
    // "Tehillim 23" / "Psalm 23" / "Psalms 23"
    html = html.replace(/\b(?:Tehill?im|Psalms?)\s+(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1 || n > 150) return match;
      return makeLink('/reader/tanach-tehillim/part-1/torah-' + n, match);
    });

    // --- Sichos HaRan ---
    // "Sichos HaRan 44" / "Sicha 44" / "Sichot HaRan 44"
    html = html.replace(/\b(?:Sichos?\s*(?:Ha)?Ran|Sich[oa]h?)\s*[#]?\s*(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/sichos-haran/sicha-' + n, match);
    });

    // --- Sefer HaMidos ---
    // "Sefer HaMidos" / "Sefer HaMiddos" / "Book of Traits"
    html = html.replace(/\bSefer\s*Ha\s*Mi?d[do]s\b/gi, function(match) {
      return makeLink('/reader/sefer-hamidos/topic-1', match);
    });

    // --- Meshivas Nefesh ---
    // "Meshivas Nefesh 5" / "Meshivat Nefesh, Section 5" / "Restore the Soul 5"
    html = html.replace(/\b(?:Meshivas?\s*Nefesh|Restore\s*the\s*Soul)\s*[,:;]?\s*(?:Section\s*)?(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/meshivas-nefesh/section-' + n, match);
    });

    // --- Hashtatfchus HaNefesh / Outpouring of the Soul ---
    html = html.replace(/\b(?:Hashtatf?chus\s*(?:Ha)?Nefesh|Outpouring\s*(?:of\s*(?:the\s*)?)?Soul)\s*[,:;]?\s*(?:Section\s*)?(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/hashtatfchus-hanefesh/section-' + n, match);
    });

    // --- Sipurey Maasiyos / Stories ---
    // "Sipurey Maasiyos, Story 5" / "Rabbi Nachman's Stories 5"
    html = html.replace(/(?<![\p{L}\p{N}\p{M}\p{Cf}_])(?:Sipure[iy]\s*Ma?asiy?os|Rabbi\s*Nachman'?s?\s*Stories?)\s*[,:;]?\s*(?:Story\s*)?(\d[\p{L}\p{N}\p{M}\p{Cf}_]*(?:\.\d+)?)/giu, function(match, num, offset, whole) {
      if (_xrefInsideTag(whole, offset)) return keepReference(match);
      var n = _xrefEnglishNum(num, whole.slice(offset + match.length), 15);
      if (!n || n < 1 || n > 15) return keepReference(match);
      return keepReference(makeLink('/reader/sipurey-maasiyos/1/' + n + '/', match));
    });

    // --- Likutay Eitzos ---
    // "Likutay Eitzos" / "Likutey Etzot"
    html = html.replace(/\bLikut[ae]y?\s*(?:Eitz[oa][st]|Etz[oa]t)\s*[,:;]?\s*(?:Topic\s*)?(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/likutay-eitzos/topic-' + n, match);
    });

    // --- Shivchay HaRan ---
    html = html.replace(/\bShivch[ae]y?\s*(?:Ha)?Ran\s*[,:;]?\s*(?:Section\s*)?(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/shivchay-haran/section-' + n, match);
    });

    // --- Chayey Moharan ---
    html = html.replace(/\bCha[iy]e[iy]\s*Moharan\s*[,:;]?\s*(?:Section\s*)?(\d+)/gi, function(match, num) {
      var n = parseInt(num);
      if (!n || n < 1) return match;
      return makeLink('/reader/chayey-moharan/section-' + n, match);
    });

    // --- Likutay Halachos (general reference, no specific halacha number easy to link) ---
    // "Likutay Halachos" without a specific number - link to index
    html = html.replace(/\bLikut[ae]y?\s*Hal[ao]ch[oa]s?\b(?!\s*\d)/gi, function(match) {
      if (match.indexOf('cross-ref') !== -1) return match;
      return makeLink('/reader/likutay-halachos/part-1/halacha-1', match, 'Likutay Halachos');
    });

    return changed ? html.replace(new RegExp(referenceMarker + '(\\d+)' + referenceMarker, 'g'), function(_, i) { return references[i]; }) : null;
  }

  // Linkify Hebrew text references
  function linkifyHebrew(html) {
    if (html.indexOf('cross-ref') !== -1) return html;

    var changed = false;
    var LINK_CLS = 'cross-ref';
    var references = [], referenceMarker = '\u0000xref';
    while (html.indexOf(referenceMarker) !== -1) referenceMarker += 'x';
    function keepReference(text) {
      return referenceMarker + (references.push(text) - 1) + referenceMarker;
    }

    function makeLink(url, text, title) {
      changed = true;
      return '<a href="' + url + '" class="' + LINK_CLS + '" target="_blank" title="' + (title || 'Open in reader') + '">' + text + '</a>';
    }

    html = _xrefMarkupVolumes(html, false, keepReference, makeLink);

    // --- ליקוטי מוהר"ן תנינא (Part 2 - must come before Part 1) ---
    html = html.replace(/לי?קוטי\s*מוהר[""״]?ן\s*תנינא\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][\p{L}\p{N}\p{M}\p{Cf}_""״׳']*)/gu, function(match, numStr) {
      var n = _xrefHebrewNum(numStr);
      var url = _lmUrl(n, 2);
      if (!url) return keepReference(match);
      return keepReference(makeLink(url, match, 'LM II:' + n));
    });

    // --- ליקוטי מוהר"ן (Part 1) ---
    html = html.replace(/לי?קוטי\s*מוהר[""״]?ן\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][\p{L}\p{N}\p{M}\p{Cf}_""״׳']*)/gu, function(match, numStr) {
      var n = _xrefHebrewNum(numStr);
      if (!n || n < 1) return keepReference(match);
      var url = _lmUrl(n);
      if (!url) return keepReference(match);
      return keepReference(makeLink(url, match, 'LM ' + n));
    });

    // --- סימן with a number (default to LM in context) ---
    html = html.replace(/סימן\s+([א-ת][\p{L}\p{N}\p{M}\p{Cf}_""״׳']*)/gu, function(match, numStr) {
      if (match.indexOf('cross-ref') !== -1) return keepReference(match);
      var n = _xrefHebrewNum(numStr);
      if (!n || n < 1) return keepReference(match);
      var url = _lmUrl(n);
      if (!url) return keepReference(match);
      return keepReference(makeLink(url, match, 'LM ' + n));
    });

    // --- תהלים / תהילים ---
    html = html.replace(/תהי?לים\s+(?:פרק\s+)?([א-ת][א-ת""״׳']*)/g, function(match, numStr) {
      var n = _parseHebrewNum(numStr);
      if (!n || n < 1 || n > 150) return match;
      return makeLink('/reader/tanach-tehillim/part-1/torah-' + n, match, 'Tehillim ' + n);
    });

    // --- ליקוטי תפילות ---
    html = html.replace(/לי?קוטי\s*תפי?לות\s*(?:תפילה\s*)?([א-ת][\p{L}\p{N}\p{M}\p{Cf}_""״׳']*)/gu, function(match, numStr) {
      var n = _xrefHebrewNum(numStr);
      if (!n || n < 1 || n > 151) return keepReference(match);
      return keepReference(makeLink('/reader/likutay-tefilos/1/' + n + '/', match, 'Prayer ' + n));
    });

    // --- שיחות הר"ן ---
    html = html.replace(/שיחות\s*הר[""״]?ן\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][א-ת""״׳']*)/g, function(match, numStr) {
      var n = _parseHebrewNum(numStr);
      if (!n || n < 1) return match;
      return makeLink('/reader/sichos-haran/sicha-' + n, match, 'Sichos HaRan ' + n);
    });

    // --- קיצור ליקוטי מוהר"ן ---
    html = html.replace(/קי?צור\s*(?:לי?קוטי\s*)?מוהר[""״]?ן?\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][א-ת""״׳']*)/g, function(match, numStr) {
      var n = _parseHebrewNum(numStr);
      if (!n || n < 1) return match;
      return makeLink('/reader/kitzur-likutay-moharan/part-1/torah-' + n, match, 'Kitzur LM ' + n);
    });

    // --- ספר המידות ---
    html = html.replace(/ספר\s*המי?דות/g, function(match) {
      return makeLink('/reader/sefer-hamidos/topic-1', match, 'Sefer HaMidos');
    });

    // --- השתפכות הנפש ---
    html = html.replace(/השתפכות\s*הנפש\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][א-ת""״׳']*)/g, function(match, numStr) {
      var n = _parseHebrewNum(numStr);
      if (!n || n < 1) return match;
      return makeLink('/reader/hashtatfchus-hanefesh/section-' + n, match);
    });

    // --- משיבת נפש ---
    html = html.replace(/משיבת?\s*נפש\s*(?:סי(?:מן|[׳'])?\s*)?([א-ת][א-ת""״׳']*)/g, function(match, numStr) {
      var n = _parseHebrewNum(numStr);
      if (!n || n < 1) return match;
      return makeLink('/reader/meshivas-nefesh/section-' + n, match);
    });

    // --- סיפורי מעשיות ---
    html = html.replace(/סיפורי\s*מעשי?ות\s*(?:מעשה\s*)?([א-ת][\p{L}\p{N}\p{M}\p{Cf}_""״׳']*)/gu, function(match, numStr) {
      var n = _xrefHebrewNum(numStr);
      if (!n || n < 1 || n > 15) return keepReference(match);
      return keepReference(makeLink('/reader/sipurey-maasiyos/1/' + n + '/', match));
    });

    return changed ? html.replace(new RegExp(referenceMarker + '(\\d+)' + referenceMarker, 'g'), function(_, i) { return references[i]; }) : null;
  }

  function addCrossReferenceLinks() {
    // Process English segments
    document.querySelectorAll('.segment-en p').forEach(function(p) {
      if (lh18?.contains(p)) return;
      // Skip if already processed
      if (p.dataset.xrefDone) return;
      var result = linkifyEnglish(p.innerHTML);
      if (result) {
        p.innerHTML = result;
        p.dataset.xrefDone = '1';
      }
    });

    // Process Hebrew segments
    document.querySelectorAll('.segment-he p').forEach(function(p) {
      if (lh18?.contains(p)) return;
      if (p.dataset.xrefDone) return;
      var result = linkifyHebrew(p.innerHTML);
      if (result) {
        p.innerHTML = result;
        p.dataset.xrefDone = '1';
      }
    });
  }

  // --- Add permalink buttons to segments with share IDs ---
  function addShareAnchors() {
    var pairs = document.querySelectorAll('.reader-segment-pair');
    pairs.forEach(function(pair) {
      var segNum = pair.querySelector('.segment-number');
      if (!segNum) return;
      var idx = segNum.textContent.trim();
      if (!idx) return;
        
      // Check if there's embedded share data
      var shareData = window.__readerShareData__;
      if (shareData && shareData[idx]) {
        var shareId = shareData[idx];
        pair.setAttribute('data-share-id', shareId);
          
        // Add link button
        var btn = document.createElement('button');
        btn.className = 'seg-permalink-btn';
        btn.title = 'Copy link to this siman';
        btn.innerHTML = '🔗';
        btn.style.cssText = 'position:absolute;right:4px;top:2px;background:none;border:none;cursor:pointer;font-size:0.8em;opacity:0;transition:opacity 0.2s;padding:2px 6px;';
        btn.addEventListener('click', function(e) {
          e.stopPropagation();
          var url = window.location.href.split('#')[0] + '#' + shareId;
          navigator.clipboard.writeText(url).then(function() {
            btn.innerHTML = '✓';
            setTimeout(function() { btn.innerHTML = '🔗'; }, 1500);
          }).catch(function() {});
        });
        pair.style.position = 'relative';
        pair.appendChild(btn);
          
        pair.addEventListener('mouseenter', function() { btn.style.opacity = '0.6'; });
        pair.addEventListener('mouseleave', function() { btn.style.opacity = '0'; });
      }
    });
      
    // Handle hash navigation to share ID
    var hash = window.location.hash.slice(1);
    if (hash) {
      var target = document.querySelector('[data-share-id=\"' + hash + '\"]');
      if (target) {
        setTimeout(function() {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.style.background = 'rgba(212, 165, 116, 0.2)';
          setTimeout(function() { target.style.background = ''; }, 2000);
        }, 500);
      }
    }
  }

  // Load share data from window.__readerShareData__ if set by template
  window.addEventListener('DOMContentLoaded', function() {
    setTimeout(addShareAnchors, 300);
  });
  // Also run when aligned view is toggled
  var origToggleAligned = window.toggleAligned;
  window.toggleAligned = function() {
    if (origToggleAligned) origToggleAligned();
    setTimeout(addShareAnchors, 100);
  };

  // --- Add to My Sefer ---
  function setupMySefer() {
    var container = document.querySelector('.reader-container');
    if (!container || lh18) return;

    var torahId = container.dataset.torahId || '';
    var torahTitle = container.dataset.torahTitle || document.title.replace(' | A Jew', '');
    var url = window.location.pathname;

    function loadSefer() {
      try {
        var raw = localStorage.getItem(SEFER_KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return { name: '', passages: [], createdAt: Date.now(), updatedAt: Date.now() };
    }

    function saveSefer(sefer) {
      sefer.updatedAt = Date.now();
      try { localStorage.setItem(SEFER_KEY, JSON.stringify(sefer)); } catch(e) {}
    }

    function showToast(msg, duration) {
      var existing = document.getElementById('sefer-toast');
      if (existing) existing.remove();
      var toast = document.createElement('div');
      toast.id = 'sefer-toast';
      toast.textContent = msg;
      toast.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#1a365d;color:white;padding:10px 20px;border-radius:8px;font-size:0.95em;z-index:10000;box-shadow:0 4px 12px rgba(0,0,0,0.25);font-family:"Open Sans",sans-serif;transition:opacity 0.3s;';
      document.body.appendChild(toast);
      setTimeout(function() {
        toast.style.opacity = '0';
        setTimeout(function() { toast.remove(); }, 300);
      }, duration || 2000);
    }

    function getSegmentData(segPair) {
      var hePara = segPair.querySelector('.segment-he p');
      var enPara = segPair.querySelector('.segment-en p');
      var nikudAttr = hePara ? hePara.getAttribute('data-nikud') : '';
      var he = hePara ? hePara.textContent.trim() : '';
      var en = enPara ? enPara.textContent.trim() : '';
      if (en === 'Translation not yet available') en = '';
      var idx = segPair.id ? segPair.id.replace('seg-', '') : '';
      return { he: he, en: en, he_nikud: nikudAttr || he, segmentIndex: idx };
    }

    function addPassageToSefer(data) {
      var sefer = loadSefer();
      // Check if already added (by URL + segment)
      var key = url + '#' + (data.segmentIndex || 'all');
      var exists = sefer.passages.some(function(p) { return p._key === key; });
      if (exists) {
        showToast('Already in your Sefer');
        return false;
      }

      // Determine Hebrew reference from breadcrumb or title
      var breadcrumb = container.querySelector('.reader-breadcrumb');
      var refEn = torahTitle;
      var refHe = '';
      var heTitle = container.querySelector('.hebrew-title');
      if (heTitle) refHe = heTitle.textContent.trim();
      if (data.segmentIndex && data.segmentIndex !== 'all') {
        refEn += ', Paragraph ' + data.segmentIndex;
        if (refHe) refHe += ' \u05D0\u05D5\u05EA ' + data.segmentIndex;
      }

      sefer.passages.push({
        _key: key,
        ref: refEn,
        refHe: refHe,
        book: torahId,
        he: data.he,
        en: data.en,
        he_nikud: data.he_nikud || data.he,
        segmentIndex: data.segmentIndex || '',
        readerUrl: data.segmentIndex ? url + '#seg-' + data.segmentIndex : url,
        addedAt: Date.now(),
        note: '',
        tag: ''
      });
      saveSefer(sefer);
      return true;
    }

    // Add toolbar button
    var toolbarGroups = document.querySelectorAll('.reader-toolbar-group');
    var lastGroup = toolbarGroups[toolbarGroups.length - 1];
    if (!lastGroup) return;

    var seferBtn = document.createElement('button');
    seferBtn.className = 'reader-btn reader-btn-icon';
    seferBtn.id = 'btn-add-sefer';
    seferBtn.textContent = 'My Sefer';
    seferBtn.title = 'Add this teaching to your personal Sefer';
    seferBtn.addEventListener('click', function() {
      // Collect all segments as one passage (the entire teaching)
      var segments = container.querySelectorAll('.reader-segment-pair');
      var allHe = [];
      var allEn = [];
      var allNikud = [];
      segments.forEach(function(seg) {
        var d = getSegmentData(seg);
        if (d.he) allHe.push(d.he);
        if (d.en) allEn.push(d.en);
        if (d.he_nikud) allNikud.push(d.he_nikud);
      });

      var added = addPassageToSefer({
        he: allHe.join('\n'),
        en: allEn.join('\n'),
        he_nikud: allNikud.join('\n'),
        segmentIndex: 'all'
      });
      if (added) {
        showToast('Added to your Sefer!');
        seferBtn.textContent = 'Added!';
        setTimeout(function() { seferBtn.textContent = 'My Sefer'; }, 2000);
      }
    });
    lastGroup.insertBefore(seferBtn, lastGroup.querySelector('#btn-fullscreen'));

    // Add per-segment "Add to Sefer" buttons via the copy button area
    container.querySelectorAll('.reader-segment-pair').forEach(function(pair) {
      var addBtn = document.createElement('button');
      addBtn.className = 'seg-copy-btn seg-add-sefer-btn';
      addBtn.textContent = '+Sefer';
      addBtn.title = 'Add this paragraph to your Sefer';
      addBtn.style.cssText = 'margin-left:4px;';
      addBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        var d = getSegmentData(pair);
        var added = addPassageToSefer(d);
        if (added) {
          showToast('Paragraph added to your Sefer!');
          addBtn.textContent = 'Added!';
          setTimeout(function() { addBtn.textContent = '+Sefer'; }, 1500);
        }
      });
      pair.appendChild(addBtn);
    });
  }

  // --- Commentary Panel for Likutay Moharan ---
  // Shows related commentaries: Parparos, Biur, Kitzur, Chochma UTvuna, LH, Tefilos
  var commentaryState = { open: false, loaded: {}, activeTab: null, chainData: null };

  function isLmPage() {
    var p = window.location.pathname;
    return /^\/reader\/likutay-moharan\/\d+\/\d+/.test(p);
  }

  function getLmParts() {
    var m = window.location.pathname.match(/^\/reader\/likutay-moharan\/(\d+)\/(\d+)/);
    if (!m) return null;
    return { part: parseInt(m[1]), torah: parseInt(m[2]) };
  }

  // Get the current book/part/torah from URL
  function getReaderContext() {
    var path = window.location.pathname.replace(/^\/reader\//, '').replace(/\/$/, '');
    var parts = path.split('/');
    if (parts.length < 3) return null;
    return { bookId: parts[0], part: parseInt(parts[1]) || 1, torah: parseInt(parts[2]) || 1 };
  }

  function getCommentarySources(bookId, part, torah) {
    var sources = [];

    if (bookId === 'likutay-moharan') {
      // Kitzur LM (same numbering as LM)
      sources.push({
        id: 'kitzur',
        label: 'Kitzur',
        labelHe: 'קיצור ליקו"מ',
        url: '/reader/kitzur-likutay-moharan/part-' + part + '/torah-' + torah + '.json',
        readerUrl: '/reader/kitzur-likutay-moharan/' + part + '/' + torah,
        type: 'summary'
      });

      // Parparos LeChochma (section = torah, Part 1 only, sections 1-135)
      if (part === 1 && torah <= 135) {
        sources.push({
          id: 'parparos',
          label: 'Parparos',
          labelHe: 'פרפראות לחכמה',
          url: '/reader/parparos-lechochma/section-' + torah + '.json',
          readerUrl: '/reader/parparos-lechochma/1/' + torah,
          type: 'commentary'
        });
      }

      // Biur HaLikutim (section = torah, Part 1 only, sections 1-77)
      if (part === 1 && torah <= 77) {
        sources.push({
          id: 'biur',
          label: 'Biur',
          labelHe: 'ביאור הליקוטים',
          url: '/reader/biur-halikutim/section-' + torah + '.json',
          readerUrl: '/reader/biur-halikutim/1/' + torah,
          type: 'explanation'
        });
      }

      // Chochma UTvuna (section = torah, Part 1 only, sections 1-25)
      if (part === 1 && torah <= 25) {
        sources.push({
          id: 'chochma',
          label: 'Chochma',
          labelHe: 'חכמה ותבונה',
          url: '/reader/chochma-utvuna/section-' + torah + '.json',
          readerUrl: '/reader/chochma-utvuna/1/' + torah,
          type: 'explanation'
        });
      }

    }

    // Sipurey Maasiyos gets Rimzei HaMaasiyos + Likutay Nanach
    if (bookId === 'sipurey-maasiyos' && torah <= 13) {
      sources.push({
        id: 'rimzei',
        label: 'Rimzei',
        labelHe: 'רמזי המעשיות',
        url: '/reader/rimzei-hamaasiyos/story-' + torah + '.json',
        readerUrl: '/reader/rimzei-hamaasiyos/1/' + torah,
        type: 'commentary'
      });
      // LN commentary on story 9
      if (torah === 9) {
        sources.push({
          id: 'likutay-nanach',
          label: 'Na Nach',
          labelHe: 'ליקוטי נ נח',
          url: '/reader/likutay-nanach/volume-4/chapter-25.json',
          readerUrl: '/reader/likutay-nanach/4/25',
          type: 'commentary'
        });
      }
    }

    // Sichos HaRan gets per-siman Likutay Nanach commentary
    if (bookId === 'sichos-haran') {
      var lnSichosMap = {1:"\u05d0",2:"\u05d1",3:"\u05d2",4:"\u05d3",5:"\u05d4",6:"\u05d5",7:"\u05d6",8:"\u05d7",9:"\u05d8",10:"\u05d9",11:"11",16:"16",20:"\u05db",23:"23",24:"\u05db\u05d3",26:"26",30:"\u05dc",32:"\u05dc\u05d1",35:"\u05dc\u05d4",36:"\u05dc\u05d5",40:"\u05de",44:"\u05de\u05d3",47:"47",48:"48",49:"\u05de\u05d8",50:"\u05e0",51:"\u05e0\u05d0",54:"\u05e0\u05d3",56:"\u05e0\u05d5",58:"58",59:"\u05e0\u05d8",60:"60",62:"\u05e1\u05d1",64:"\u05e1\u05d3",73:"73",75:"75",76:"76",77:"\u05e2\u05d6",79:"\u05e2\u05d8",93:"\u05e6\u05d3",95:"95",96:"\u05e6\u05d5",101:"101",103:"103",104:"\u05e7\u05d3",109:"\u05e7\u05d8",112:"112",116:"116",118:"118",122:"122",126:"126",137:"137",139:"139",140:"140",141:"\u05e7\u05de\u05d0",143:"143",145:"\u05e7\u05de\u05d4",146:"\u05e7\u05de\u05d5",152:"\u05e7\u05e0\u05d1",153:"153",154:"154",155:"\u05e7\u05e0\u05d4",158:"158",160:"160",161:"161",165:"165",166:"166",167:"167",172:"172",175:"175",176:"176",179:"179",181:"\u05e7\u05e4\u05d0",184:"184",185:"\u05e7\u05e4\u05d4",192:"\u05e7\u05e6\u05d1",198:"198",199:"199",219:"219",220:"220",228:"228",233:"233",235:"235",237:"237",241:"241",243:"243",247:"\u05e8\u05de\u05d6",248:"248",249:"249",255:"\u05e8\u05e0\u05d4",258:"258",259:"\u05e8\u05e0\u05d8",265:"265",268:"268",269:"269",273:"273",279:"279",280:"280",284:"\u05e8\u05e4\u05d3",293:"293",296:"\u05e8\u05e6\u05d5",301:"\u05e9\u05d0",308:"\u05e9\u05d7"};
      var sichosFile = lnSichosMap[torah];
      if (sichosFile) {
        sources.push({
          id: 'ln-sichos',
          label: 'Na Nach',
          labelHe: '\u05dc\u05d9\u05e7\u05d5\u05d8\u05d9 \u05e0 \u05e0\u05d7',
          url: '/reader/likutay-nanach/volume-4/sichos-' + sichosFile + '.json?v=20260728-debt',
          type: 'commentary'
        });
      }
    }

    // Chayey Moharan gets Likutay Nanach
    if (bookId === 'chayey-moharan') {
      var lnChayey = { 5: 8, 7: 9, 10: 18, 11: 19, 2: 7 };
      if (lnChayey[torah]) {
        sources.push({
          id: 'likutay-nanach',
          label: 'Na Nach',
          labelHe: 'ליקוטי נ נח',
          url: '/reader/likutay-nanach/volume-4/chapter-' + lnChayey[torah] + '.json',
          readerUrl: '/reader/likutay-nanach/4/' + lnChayey[torah],
          type: 'commentary'
        });
      }
      // Blog commentary on Chayey Moharan (all chapters)
      sources.push({
        id: 'blog-chayey',
        label: 'פתק',
        labelHe: 'הקפדת רבינו',
        url: '/reader/blog-commentary/chayey-moharan-travelers.json',
        type: 'commentary'
      });
    }

    // Shivchey HaRan gets Likutay Nanach
    if (bookId === 'shivchey-haran' && torah === 50) {
      sources.push({
        id: 'likutay-nanach',
        label: 'Na Nach',
        labelHe: 'ליקוטי נ נח',
        url: '/reader/likutay-nanach/volume-4/chapter-34.json',
        readerUrl: '/reader/likutay-nanach/4/34',
        type: 'commentary'
      });
    }

    // Likutay Halachos gets Likutay Nanach
    if (bookId === 'likutay-halachos' && torah === 11) {
      sources.push({
        id: 'likutay-nanach',
        label: 'Na Nach',
        labelHe: 'ליקוטי נ נח',
        url: '/reader/likutay-nanach/volume-4/chapter-26.json',
        readerUrl: '/reader/likutay-nanach/4/26',
        type: 'commentary'
      });
    }

    // Kitzur LM gets the full LM it summarizes
    if (bookId === 'kitzur-likutay-moharan') {
      sources.push({
        id: 'lm-full',
        label: 'Full LM',
        labelHe: 'ליקו"מ המלא',
        url: '/reader/likutay-moharan/part-' + part + '/torah-' + torah + '.json',
        readerUrl: '/reader/likutay-moharan/' + part + '/' + torah,
        type: 'source'
      });
    }

    // Likutay Eitzos gets the full LM source for each eitza
    if (bookId === 'likutay-eitzos') {
      sources.push({
        id: 'lm-source',
        label: 'Full LM',
        labelHe: 'ליקו"מ המלא',
        url: '/reader/likutay-moharan/part-1/torah-' + torah + '.json',
        readerUrl: '/reader/likutay-moharan/1/' + torah,
        type: 'source'
      });
    }


        // === Likutay Nanach Vol 4 — LM & Tinyana per-torah commentary ===
    var ln4Lookup={"likutay-moharan-tinyana_1":{v:4,c:180},"likutay-moharan-tinyana_10":{v:4,c:187},"likutay-moharan-tinyana_100":{v:4,c:234},"likutay-moharan-tinyana_101":{v:4,c:235},"likutay-moharan-tinyana_108":{v:4,c:236},"likutay-moharan-tinyana_109":{v:4,c:237},"likutay-moharan-tinyana_11":{v:4,c:188},"likutay-moharan-tinyana_110":{v:4,c:238},"likutay-moharan-tinyana_12":{v:4,c:189},"likutay-moharan-tinyana_15":{v:4,c:190},"likutay-moharan-tinyana_17":{v:4,c:191},"likutay-moharan-tinyana_18":{v:4,c:192},"likutay-moharan-tinyana_19":{v:4,c:193},"likutay-moharan-tinyana_2":{v:4,c:181},"likutay-moharan-tinyana_23":{v:4,c:194},"likutay-moharan-tinyana_24":{v:4,c:195},"likutay-moharan-tinyana_25":{v:4,c:196},"likutay-moharan-tinyana_29":{v:4,c:197},"likutay-moharan-tinyana_3":{v:4,c:182},"likutay-moharan-tinyana_32":{v:4,c:198},"likutay-moharan-tinyana_33":{v:4,c:199},"likutay-moharan-tinyana_34":{v:4,c:201},"likutay-moharan-tinyana_36":{v:4,c:200},"likutay-moharan-tinyana_37":{v:4,c:202},"likutay-moharan-tinyana_39":{v:4,c:203},"likutay-moharan-tinyana_4":{v:4,c:183},"likutay-moharan-tinyana_5":{v:4,c:184},"likutay-moharan-tinyana_7":{v:4,c:185},"likutay-moharan-tinyana_8":{v:4,c:186},"likutay-moharan-tinyana_93":{v:4,c:232},"likutay-moharan-tinyana_95":{v:4,c:233},"likutay-moharan_1":{v:4,c:5},"likutay-moharan_10":{v:4,c:14},"likutay-moharan_101":{v:4,c:91},"likutay-moharan_107":{v:4,c:92},"likutay-moharan_108":{v:4,c:93},"likutay-moharan_109":{v:4,c:94},"likutay-moharan_11":{v:4,c:15},"likutay-moharan_12":{v:4,c:16},"likutay-moharan_13":{v:4,c:17},"likutay-moharan_14":{v:4,c:18},"likutay-moharan_15":{v:4,c:19},"likutay-moharan_16":{v:4,c:20},"likutay-moharan_17":{v:4,c:21},"likutay-moharan_18":{v:4,c:22},"likutay-moharan_19":{v:4,c:23},"likutay-moharan_193":{v:4,c:130},"likutay-moharan_194":{v:4,c:131},"likutay-moharan_195":{v:4,c:132},"likutay-moharan_196":{v:4,c:133},"likutay-moharan_2":{v:4,c:6},"likutay-moharan_20":{v:4,c:24},"likutay-moharan_21":{v:4,c:25},"likutay-moharan_22":{v:4,c:26},"likutay-moharan_23":{v:4,c:27},"likutay-moharan_24":{v:4,c:28},"likutay-moharan_25":{v:4,c:29},"likutay-moharan_26":{v:4,c:30},"likutay-moharan_27":{v:4,c:31},"likutay-moharan_28":{v:4,c:32},"likutay-moharan_29":{v:4,c:33},"likutay-moharan_3":{v:4,c:7},"likutay-moharan_30":{v:4,c:34},"likutay-moharan_31":{v:4,c:35},"likutay-moharan_32":{v:4,c:36},"likutay-moharan_33":{v:4,c:37},"likutay-moharan_34":{v:4,c:38},"likutay-moharan_35":{v:4,c:39},"likutay-moharan_36":{v:4,c:40},"likutay-moharan_37":{v:4,c:41},"likutay-moharan_38":{v:4,c:42},"likutay-moharan_39":{v:4,c:43},"likutay-moharan_4":{v:4,c:8},"likutay-moharan_40":{v:4,c:44},"likutay-moharan_5":{v:4,c:9},"likutay-moharan_6":{v:4,c:10},"likutay-moharan_7":{v:4,c:11},"likutay-moharan_8":{v:4,c:12},"likutay-moharan_9":{v:4,c:13},"likutay-moharan_92":{v:4,c:85},"likutay-moharan_93":{v:4,c:86},"likutay-moharan_94":{v:4,c:87},"likutay-moharan_95":{v:4,c:88},"likutay-moharan_98":{v:4,c:89},"likutay-moharan_99":{v:4,c:90}};

    // Disabled malformed duplicate LN4 map; ln4Lookup above is the canonical map. (function(){ var ln4Map = {"k":"likutay-moharan_1","v":4,"c":5},{"k":"likutay-moharan_2","v":4,"c":6},{"k":"likutay-moharan_3","v":4,"c":7},{"k":"likutay-moharan_4","v":4,"c":8},{"k":"likutay-moharan_5","v":4,"c":9},{"k":"likutay-moharan_6","v":4,"c":10},{"k":"likutay-moharan_7","v":4,"c":11},{"k":"likutay-moharan_8","v":4,"c":12},{"k":"likutay-moharan_9","v":4,"c":13},{"k":"likutay-moharan_10","v":4,"c":14},{"k":"likutay-moharan_11","v":4,"c":15},{"k":"likutay-moharan_12","v":4,"c":16},{"k":"likutay-moharan_13","v":4,"c":17},{"k":"likutay-moharan_14","v":4,"c":18},{"k":"likutay-moharan_15","v":4,"c":19},{"k":"likutay-moharan_16","v":4,"c":20},{"k":"likutay-moharan_17","v":4,"c":21},{"k":"likutay-moharan_18","v":4,"c":22},{"k":"likutay-moharan_19","v":4,"c":23},{"k":"likutay-moharan_20","v":4,"c":24},{"k":"likutay-moharan_21","v":4,"c":25},{"k":"likutay-moharan_22","v":4,"c":26},{"k":"likutay-moharan_23","v":4,"c":27},{"k":"likutay-moharan_24","v":4,"c":28},{"k":"likutay-moharan_25","v":4,"c":29},{"k":"likutay-moharan_26","v":4,"c":30},{"k":"likutay-moharan_27","v":4,"c":31},{"k":"likutay-moharan_28","v":4,"c":32},{"k":"likutay-moharan_29","v":4,"c":33},{"k":"likutay-moharan_30","v":4,"c":34},{"k":"likutay-moharan_31","v":4,"c":35},{"k":"likutay-moharan_32","v":4,"c":36},{"k":"likutay-moharan_33","v":4,"c":37},{"k":"likutay-moharan_34","v":4,"c":38},{"k":"likutay-moharan_35","v":4,"c":39},{"k":"likutay-moharan_36","v":4,"c":40},{"k":"likutay-moharan_37","v":4,"c":41},{"k":"likutay-moharan_38","v":4,"c":42},{"k":"likutay-moharan_39","v":4,"c":43},{"k":"likutay-moharan_40","v":4,"c":44},{"k":"likutay-moharan_41","v":4,"c":45},{"k":"likutay-moharan_42","v":4,"c":46},{"k":"likutay-moharan_43","v":4,"c":47},{"k":"likutay-moharan_44","v":4,"c":48},{"k":"likutay-moharan_47","v":4,"c":49},{"k":"likutay-moharan_48","v":4,"c":50},{"k":"likutay-moharan_49","v":4,"c":51},{"k":"likutay-moharan_50","v":4,"c":52},{"k":"likutay-moharan_51","v":4,"c":53},{"k":"likutay-moharan_52","v":4,"c":54},{"k":"likutay-moharan_53","v":4,"c":55},{"k":"likutay-moharan_54","v":4,"c":56},{"k":"likutay-moharan_55","v":4,"c":57},{"k":"likutay-moharan_56","v":4,"c":58},{"k":"likutay-moharan_57","v":4,"c":59},{"k":"likutay-moharan_58","v":4,"c":60},{"k":"likutay-moharan_59","v":4,"c":61},{"k":"likutay-moharan_60","v":4,"c":62},{"k":"likutay-moharan_61","v":4,"c":63},{"k":"likutay-moharan_92","v":4,"c":85},{"k":"likutay-moharan_93","v":4,"c":86},{"k":"likutay-moharan_94","v":4,"c":87},{"k":"likutay-moharan_95","v":4,"c":88},{"k":"likutay-moharan_98","v":4,"c":89},{"k":"likutay-moharan_99","v":4,"c":90},{"k":"likutay-moharan_101","v":4,"c":91},{"k":"likutay-moharan_107","v":4,"c":92},{"k":"likutay-moharan_108","v":4,"c":93},{"k":"likutay-moharan_109","v":4,"c":94},{"k":"likutay-moharan_111","v":4,"c":95},{"k":"likutay-moharan_112","v":4,"c":96},{"k":"likutay-moharan_115","v":4,"c":97},{"k":"likutay-moharan_117","v":4,"c":98},{"k":"likutay-moharan_118","v":4,"c":99},{"k":"likutay-moharan_119","v":4,"c":100},{"k":"likutay-moharan_121","v":4,"c":101},{"k":"likutay-moharan_125","v":4,"c":102},{"k":"likutay-moharan_129","v":4,"c":103},{"k":"likutay-moharan_136","v":4,"c":104},{"k":"likutay-moharan_246","v":4,"c":156},{"k":"likutay-moharan_247","v":4,"c":157},{"k":"likutay-moharan_250","v":4,"c":158},{"k":"likutay-moharan_251","v":4,"c":159},{"k":"likutay-moharan_252","v":4,"c":160},{"k":"likutay-moharan_256","v":4,"c":161},{"k":"likutay-moharan_259","v":4,"c":162},{"k":"likutay-moharan_260","v":4,"c":163},{"k":"likutay-moharan_262","v":4,"c":164},{"k":"likutay-moharan_265","v":4,"c":165},{"k":"likutay-moharan_266","v":4,"c":166},{"k":"likutay-moharan_269","v":4,"c":167},{"k":"likutay-moharan_271","v":4,"c":168},{"k":"likutay-moharan_272","v":4,"c":169},{"k":"likutay-moharan_273","v":4,"c":170},{"k":"likutay-moharan_274","v":4,"c":171},{"k":"likutay-moharan_270","v":4,"c":172},{"k":"likutay-moharan_280","v":4,"c":173},{"k":"likutay-moharan_281","v":4,"c":174},{"k":"likutay-moharan_282","v":4,"c":175},{"k":"likutay-moharan_283","v":4,"c":177},{"k":"likutay-moharan_284","v":4,"c":178},{"k":"likutay-moharan-tinyana_1","v":4,"c":180},{"k":"likutay-moharan-tinyana_2","v":4,"c":181},{"k":"likutay-moharan-tinyana_3","v":4,"c":182},{"k":"likutay-moharan-tinyana_4","v":4,"c":183},{"k":"likutay-moharan-tinyana_5","v":4,"c":184},{"k":"likutay-moharan-tinyana_7","v":4,"c":185},{"k":"likutay-moharan-tinyana_8","v":4,"c":186},{"k":"likutay-moharan-tinyana_10","v":4,"c":187},{"k":"likutay-moharan-tinyana_11","v":4,"c":188},{"k":"likutay-moharan-tinyana_12","v":4,"c":189},{"k":"likutay-moharan-tinyana_15","v":4,"c":190},{"k":"likutay-moharan-tinyana_17","v":4,"c":191},{"k":"likutay-moharan-tinyana_18","v":4,"c":192},{"k":"likutay-moharan-tinyana_19","v":4,"c":193},{"k":"likutay-moharan-tinyana_23","v":4,"c":194},{"k":"likutay-moharan-tinyana_24","v":4,"c":195},{"k":"likutay-moharan-tinyana_25","v":4,"c":196},{"k":"likutay-moharan-tinyana_29","v":4,"c":197},{"k":"likutay-moharan-tinyana_32","v":4,"c":198},{"k":"likutay-moharan-tinyana_33","v":4,"c":199},{"k":"likutay-moharan-tinyana_36","v":4,"c":200},{"k":"likutay-moharan-tinyana_34","v":4,"c":201},{"k":"likutay-moharan-tinyana_37","v":4,"c":202},{"k":"likutay-moharan-tinyana_39","v":4,"c":203},{"k":"likutay-moharan-tinyana_44","v":4,"c":204},{"k":"likutay-moharan-tinyana_46","v":4,"c":205},{"k":"likutay-moharan-tinyana_48","v":4,"c":206},{"k":"likutay-moharan-tinyana_49","v":4,"c":207},{"k":"likutay-moharan-tinyana_50","v":4,"c":208},{"k":"likutay-moharan-tinyana_52","v":4,"c":209},{"k":"likutay-moharan-tinyana_54","v":4,"c":210},{"k":"likutay-moharan-tinyana_57","v":4,"c":212},{"k":"likutay-moharan-tinyana_58","v":4,"c":213},{"k":"likutay-moharan-tinyana_59","v":4,"c":214},{"k":"likutay-moharan-tinyana_61","v":4,"c":215},{"k":"likutay-moharan-tinyana_93","v":4,"c":232},{"k":"likutay-moharan-tinyana_95","v":4,"c":233},{"k":"likutay-moharan-tinyana_100","v":4,"c":234},{"k":"likutay-moharan-tinyana_101","v":4,"c":235},{"k":"likutay-moharan-tinyana_108","v":4,"c":236},{"k":"likutay-moharan-tinyana_109","v":4,"c":237},{"k":"likutay-moharan-tinyana_110","v":4,"c":238},{"k":"likutay-moharan-tinyana_111","v":4,"c":239},{"k":"likutay-moharan-tinyana_112","v":4,"c":240},{"k":"likutay-moharan-tinyana_116","v":4,"c":241},{"k":"likutay-moharan-tinyana_117","v":4,"c":242},{"k":"likutay-moharan-tinyana_118","v":4,"c":243},{"k":"likutay-moharan-tinyana_119","v":4,"c":244},{"k":"likutay-moharan-tinyana_120","v":4,"c":245},{"k":"likutay-moharan-tinyana_121","v":4,"c":246},{"k":"likutay-moharan-tinyana_122","v":4,"c":247},{"k":"likutay-moharan-tinyana_123","v":4,"c":248},{"k":"likutay-moharan-tinyana_124","v":4,"c":249},{"k":"likutay-moharan-tinyana_125","v":4,"c":250},{"k":"sipurey-maasiyos_0","v":4,"c":254},{"k":"sipurey-maasiyos_0","v":4,"c":255},{"k":"sipurey-maasiyos_0","v":4,"c":256},{"k":"sipurey-maasiyos_0","v":4,"c":257},{"k":"sipurey-maasiyos_0","v":4,"c":258},{"k":"sipurey-maasiyos_0","v":4,"c":259},{"k":"sipurey-maasiyos_0","v":4,"c":260},{"k":"sipurey-maasiyos_0","v":4,"c":261},{"k":"sipurey-maasiyos_0","v":4,"c":262},{"k":"sipurey-maasiyos_0","v":4,"c":263},{"k":"sipurey-maasiyos_0","v":4,"c":264},{"k":"sipurey-maasiyos_0","v":4,"c":265},{"k":"sipurey-maasiyos_0","v":4,"c":266},{"k":"chayey-moharan_0","v":4,"c":268},{"k":"sichos-haran_0","v":4,"c":272}};; for (var k in d) ln4Lookup[k] = d[k]; })();
    function getLN4Commentary(bookId, torah) {
      var key = bookId + '_' + torah;
      var ch = ln4Lookup[key];
      if (!ch) return [];
      return [{id:'ln',label:'Na Nach',labelHe:'ליקוטי נ נח',
        url:'/reader/likutay-nanach/volume-'+ch.v+'/chapter-'+ch.c+'.json',
        readerUrl:'/reader/likutay-nanach/'+ch.v+'/'+ch.c,type:'commentary'}];
    }
    // Run only after the lookup table above has been initialized.
    if (bookId === 'likutay-moharan') {
      var ln4sources = getLN4Commentary(bookId, torah);
      for (var li = 0; li < ln4sources.length; li++) sources.push(ln4sources[li]);
    }

    // === Likutay Nanach Vol 1-3 — Chumash/Neviim/Mishna commentary lookup ===
    var lnVolMap = {"mishna-arachin":{3:[51]},"mishna-avodah-zarah":{3:[41,42,74]},"mishna-avot":{3:[44,45,82]},"mishna-bava-batra":{3:[36]},"mishna-bava-kamma":{3:[34]},"mishna-bava-metzia":{3:[59]},"mishna-brachot":{3:[4,65]},"mishna-chagigah":{3:[26]},"mishna-chullin":{3:[49]},"mishna-demai":{3:[6,11]},"mishna-eduyot":{3:[43]},"mishna-eruvin":{3:[16]},"mishna-gittin":{3:[32,35]},"mishna-keilim":{3:[54]},"mishna-ketubot":{3:[28]},"mishna-kiddushin":{3:[33]},"mishna-makkot":{3:[39]},"mishna-megillah":{3:[24]},"mishna-menachot":{3:[48]},"mishna-middot":{3:[57]},"mishna-mikvaot":{3:[61]},"mishna-moed-katan":{3:[25]},"mishna-nedarim":{3:[29]},"mishna-peah":{3:[5]},"mishna-pesachim":{3:[17,18]},"mishna-rosh-hashanah":{3:[22]},"mishna-sanhedrin":{3:[38]},"mishna-shabbat":{3:[15,19,20,21,27,40,60,62,69,78,81]},"mishna-shekalim":{3:[30]},"mishna-sotah":{3:[31]},"mishna-taanit":{3:[23,58]},"mishna-tamid":{3:[56]},"mishna-temurah":{3:[52]},"mishna-yoma":{3:[77]},"mishna-zevachim":{3:[46]},"talmud-bavli-brachot":{3:[3,37]},"tanach-bamidbar":{1:[38,39,41,42,43,44,46,47]},"tanach-bereishit":{1:[6,7,8,9,10,11,12,13,14,15,16,45]},"tanach-daniel":{2:[31]},"tanach-devarim":{1:[48,49,50,51,53,54,55,56,57,58]},"tanach-divrei-hayamim":{2:[34]},"tanach-eicha":{2:[28]},"tanach-esther":{2:[30]},"tanach-ezra":{2:[32]},"tanach-iyov":{2:[25]},"tanach-kohelet":{2:[29]},"tanach-melachim":{2:[7,26]},"tanach-mishlei":{2:[23]},"tanach-nechemya":{2:[33]},"tanach-rut":{2:[17,19,27]},"tanach-shemos":{1:[17,18,19,20,21,22,23,24,25,26,27]},"tanach-shmuel":{2:[5,6,12]},"tanach-shofetim":{2:[4]},"tanach-tehillim":{2:[24]},"tanach-trei-asar":{2:[11,13]},"tanach-vayikra":{1:[28,29,30,31,32,33,35,36,37]},"tanach-yechezkel":{2:[10]},"tanach-yehoshua":{2:[3]},"tanach-yeshayahu":{2:[8]},"tanach-yirmiyahu":{2:[9]},"zohar-bereishit":{3:[63]}};
    function getLNVolumeCommentary(bookId) {
      var volMap = lnVolMap[bookId];
      if (!volMap) return [];
      var sources = [];
      for (var volNum in volMap) {
        var chapters = volMap[volNum];
        if (chapters && chapters.length > 0) {
          sources.push({
            id: 'ln-vol-' + volNum, label: 'Na Nach', labelHe: 'ליקוטי נ נח',
            readerUrl: '/reader/likutay-nanach/' + volNum,
            type: 'reference', isVolumeIndex: true, volumeNum: parseInt(volNum),
            chapterCount: chapters.length
          });
        }
      }
      return sources;
    }

// === Likutay Nanach Vol 2 — Tehillim chapter-by-chapter (10 chapters) ===
    if (bookId === 'tanach-tehillim') {
      var tehillimMap = {12:2, 16:3, 32:4, 41:5, 42:6, 59:7, 77:8, 90:9, 105:10, 137:11};
      if (tehillimMap[torah]) {
        sources.push({id:'ln-tehillim',label:'Na Nach',labelHe:'ליקוטי נ נח',
          url:'/reader/likutay-nanach/volume-2/chapter-'+tehillimMap[torah]+'.json',
          readerUrl:'/reader/likutay-nanach/2/'+tehillimMap[torah],type:'commentary'});
      }
    }

    // === Blog Commentary — per-torah verses ===
    if (bookId === 'tanach-bereishit' && torah === 37) {
      sources.push({id:'blog-vayeshev',label:'פתק',labelHe:'קמה אלמתי',
        url:'/reader/blog-commentary/vayeshev-sheaf.json',
        type:'commentary'});
    }
    if (bookId === 'tanach-bamidbar' && torah === 13) {
      sources.push({id:'blog-shelach',label:'פתק',labelHe:'יוסף במרגלים',
        url:'/reader/blog-commentary/shelach-spies.json',
        type:'commentary'});
    }
    if (bookId === 'talmud-bavli-chulin' || bookId === 'mishna-chulin' || bookId === 'mishna-chullin') {
      sources.push({id:'blog-chulin',label:'פתק',labelHe:'חולין נ נח',
        url:'/reader/blog-commentary/chulin-nanach.json',
        type:'commentary'});
      if (bookId === 'talmud-bavli-chulin' && torah === 166) {
        sources.push({id:'blog-chulin-debt',label:'Na Nach',labelHe:'מתי יש ללוות',
          url:'/reader/blog-commentary/chulin-debt.json?v=20260728-debt',
          type:'commentary'});
      }
    }

    // === Breslov on the Parsha — all Breslov teachings on each Torah verse ===
    var bpChapters = { bereishit: [1, 2, 8] }; // reviewed selections, not full chapters
    if (bookId.indexOf('tanach-') === 0) {
      var bpBook = bookId.substring(7);
      if (bpChapters[bpBook] && bpChapters[bpBook].indexOf(torah) >= 0 && !(bpBook === 'bereishit' && part === 1 && torah >= 1 && torah <= 17)) {
        sources.push({ id: 'breslov-parsha', label: 'Breslov', labelHe: 'ברסלב על הפרשה',
          url: '/reader/breslov-parsha/' + bpBook + '-' + torah + '.json',
          type: 'commentary' });
      }
    }

    // A distinct qualified edition; chapter coverage comes only from its index.
    var matches = bookId === 'tanach-bereishit' && part === 1 ? qualifiedNamespaces.filter(function (namespace) {
      return qualifiedParshaIndexes[namespace] && qualifiedParshaIndexes[namespace].chapters[String(torah)];
    }) : [];
    if (matches.length) {
      var urls = matches.map(function (namespace) {
        var index = qualifiedParshaIndexes[namespace], url = index.chapters[String(torah)].url;
        return url + (url.indexOf('?') < 0 ? '?' : '&') + 'v=' + encodeURIComponent(index.revision);
      });
      sources.push({id: 'breslov-parsha-' + matches[0], label: 'Qualified Breslov', labelHe: 'ברסלב — ליקוטים מסויגים',
        url: urls[0], qualifiedUrls: urls, type: 'commentary'});
    }

    // === Likutay Nanach Vol 1-3 — volume-level commentary for all books ===
    var lnVolSources = getLNVolumeCommentary(bookId);
    for (var vi = 0; vi < lnVolSources.length; vi++) {
      var vs = lnVolSources[vi];
      if (vs.chapterCount > 0) {
        sources.push({
          id: vs.id, label: vs.label + " V" + vs.volumeNum,
          labelHe: vs.labelHe + " \u05db\u05e8\u05da " + vs.volumeNum,
          readerUrl: vs.readerUrl, url: vs.readerUrl + "/index.json",
          type: vs.type
        });
      }
    }
    return sources;
  }

  var qualifiedNamespaces = ['qualified-1-109', 'qualified-110-171', 'qualified-172-269'];
  var qualifiedParshaIndexes = {};
  var qualifiedParshaIndexAttempted = false;
  function setupCommentaryPanel() {
    // A server-rendered CommentarySidebar is authoritative. Do not create a
    // second legacy panel or prefetch duplicate/stale source URLs.
    if (document.getElementById('commentary-sidebar-data')) return;
    var ctx = getReaderContext();
    if (ctx && ctx.bookId === 'tanach-bereishit' && !qualifiedParshaIndexAttempted) {
      qualifiedParshaIndexAttempted = true;
      Promise.all(qualifiedNamespaces.map(function (namespace) {
        return fetch('/data/breslov-parsha/' + namespace + '/index.json?v=parsha-author-20261018-r1')
          .then(function (r) { if (!r.ok) throw new Error('Qualified index unavailable'); return r.json(); })
          .then(function (index) {
            if (index.schema !== 'qualified-parsha-three-consumer-index/v1') return;
            qualifiedParshaIndexes[namespace] = index;
          }).catch(function () { /* Other editions and unrelated commentary remain independent. */ });
      })).then(setupCommentaryPanel);
      return;
    }
    var sources = [];
    var partNum, torahNum;

    // LM pages use the existing isLmPage logic
    if (isLmPage()) {
      var lm = getLmParts();
      if (!lm) return;
      partNum = lm.part;
      torahNum = lm.torah;
      sources = getCommentarySources('likutay-moharan', partNum, torahNum);
    } else if (ctx) {
      // All other books
      partNum = ctx.part;
      torahNum = ctx.torah;
      sources = getCommentarySources(ctx.bookId, partNum, torahNum);
    }

    if (sources.length === 0) return;

    // Add Commentary button to toolbar
    var toolbarGroups = document.querySelectorAll('.reader-toolbar-group');
    var lastGroup = toolbarGroups[toolbarGroups.length - 1];
    if (!lastGroup) return;

    var commentaryBtn = document.createElement('button');
    commentaryBtn.className = 'reader-btn reader-btn-icon';
    commentaryBtn.id = 'btn-commentary';
    commentaryBtn.textContent = 'Commentary';
    commentaryBtn.title = 'Show related commentaries';
    commentaryBtn.addEventListener('click', toggleCommentaryPanel);
    lastGroup.insertBefore(commentaryBtn, lastGroup.querySelector('#btn-fullscreen'));

    // Create the commentary panel
    var panel = document.createElement('div');
    panel.className = 'commentary-panel';
    panel.id = 'commentary-panel';

    panel.innerHTML =
      '<div class="commentary-header">' +
        '<h3>Commentary</h3>' +
        '<button class="commentary-close">&times;</button>' +
      '</div>' +
      '<div class="commentary-tabs" id="commentary-tabs"></div>' +
      '<div class="commentary-body" id="commentary-body">' +
        '<div class="commentary-placeholder">Select a commentary above to view</div>' +
      '</div>';

    document.body.appendChild(panel);

    panel.querySelector('.commentary-close').addEventListener('click', toggleCommentaryPanel);

    // Build tabs from available sources + chain-of-light data
    buildCommentaryTabs(partNum, torahNum, sources);
  }

  function buildCommentaryTabs(part, torah, sources) {
    var tabsEl = document.getElementById('commentary-tabs');
    if (!tabsEl) return;

    // First add the static sources (try fetching headers to see if they exist)
    var pendingSources = sources.slice();
    var validSources = [];
    var checked = 0;

    function addTab(source) {
      var tab = document.createElement('button');
      tab.className = 'commentary-tab';
      tab.dataset.sourceId = source.id;
      tab.innerHTML = '<span class="tab-he">' + source.labelHe + '</span><span class="tab-en">' + source.label + '</span>';
      tab.title = source.label;
      tab.addEventListener('click', function() {
        loadCommentary(source);
        document.querySelectorAll('.commentary-tab').forEach(function(t) { t.classList.remove('active'); });
        tab.classList.add('active');
      });
      tabsEl.appendChild(tab);
    }

    // Check each source exists by attempting fetch (HEAD or small fetch)
    pendingSources.forEach(function(source) {
      fetchCommentarySource(source)
        .then(function(r) {
          if (r.ok) {
            return r.json().then(function(data) {
              // Cache the data
              commentaryState.loaded[source.id] = data;
              // Check if it has actual content (segments with text)
              if (data && ((data.segments && data.segments.length > 0) || (data.schema === 'qualified-parsha-chapter-commentary/v1' && data.units && data.units.length))) {
                validSources.push(source);
              }
              checked++;
              if (checked === pendingSources.length) finalize();
            });
          } else {
            checked++;
            if (checked === pendingSources.length) finalize();
          }
        })
        .catch(function() {
          checked++;
          if (checked === pendingSources.length) finalize();
        });
    });

    // Also load chain-of-light for LH and Tefilos connections
    fetch('/chain-of-light.json')
      .then(function(r) { return r.json(); })
      .then(function(data) {
        commentaryState.chainData = data;
        var partKey = 'part-' + part;
        var torahKey = String(torah);
        if (data.connections && data.connections[partKey] && data.connections[partKey][torahKey]) {
          var conns = data.connections[partKey][torahKey].connections || [];
          // Group LH connections
          var lhConns = conns.filter(function(c) { return c.book === 'likutay-halachos'; });
          var ltConns = conns.filter(function(c) { return c.book === 'likutay-tefilos'; });

          if (lhConns.length > 0) {
            validSources.push({
              id: 'lh-chain',
              label: 'Lik. Halachos',
              labelHe: 'ליקוטי הלכות',
              type: 'chain',
              connections: lhConns
            });
          }
          if (ltConns.length > 0) {
            validSources.push({
              id: 'lt-chain',
              label: 'Lik. Tefilos',
              labelHe: 'ליקוטי תפילות',
              type: 'chain',
              connections: ltConns
            });
          }
        }
      })
      .catch(function() {})
      .finally(function() {
        // Re-check finalization - chain data loaded
        if (checked === pendingSources.length) finalize();
      });

    function finalize() {
      // Sort: kitzur, parparos, biur, chochma, lh, lt
      var order = ['kitzur', 'parparos', 'biur', 'chochma', 'lh-chain', 'lt-chain'];
      validSources.sort(function(a, b) {
        return order.indexOf(a.id) - order.indexOf(b.id);
      });
      tabsEl.innerHTML = '';
      if (validSources.length === 0) {
        tabsEl.innerHTML = '<div style="padding:8px;color:var(--reader-text-secondary);font-size:0.85em;">No commentaries available for this torah</div>';
        // Hide the button or dim it
        var btn = document.getElementById('btn-commentary');
        if (btn) {
          btn.style.opacity = '0.4';
          btn.title = 'No commentaries available for this torah';
        }
        return;
      }
      validSources.forEach(addTab);

      // Auto-open first tab
      var firstTab = tabsEl.querySelector('.commentary-tab');
      if (firstTab) firstTab.click();
    }
  }

  function fetchCommentarySource(source) {
    if (!source.qualifiedUrls) return fetch(source.url);
    return Promise.all(source.qualifiedUrls.map(function (url) {
      return fetch(url).then(function (r) {
        if (!r.ok) throw Error('Qualified source unavailable');
        return r.json();
      });
    })).then(function (rows) {
      var units = new Map(), notes = new Map();
      rows.forEach(function (row) {
        if (row.schema !== 'qualified-parsha-chapter-commentary/v1') throw Error('Invalid qualified source');
        (row.units || []).concat(row.apparatus || []).forEach(function (unit) {
          if (units.has(unit.id) && JSON.stringify(units.get(unit.id)) !== JSON.stringify(unit)) throw Error('Conflicting qualified owner');
          units.set(unit.id, unit);
        });
        (row.globalQualifications || []).forEach(function (note) {
          if (notes.has(note.id) && JSON.stringify(notes.get(note.id)) !== JSON.stringify(note)) throw Error('Conflicting qualified note');
          notes.set(note.id, note);
        });
      });
      var data = Object.assign({}, rows[0], {units: Array.from(units.values()), apparatus: [],
        globalQualifications: Array.from(notes.values()),
        scopeNotice: Array.from(new Set(rows.map(function (r) { return r.scopeNotice; }).filter(Boolean))).join('\n\n'),
        apparatusScopeNotice: Array.from(new Set(rows.map(function (r) { return r.apparatusScopeNotice; }).filter(Boolean))).join('\n\n')});
      return {ok: true, json: function () { return Promise.resolve(data); }};
    });
  }

  function loadCommentary(source) {
    var body = document.getElementById('commentary-body');
    if (!body) return;

    commentaryState.activeTab = source.id;

    // Chain-of-light connections (LH, Tefilos)
    if (source.type === 'chain') {
      var html = '<div class="commentary-connections">';
      source.connections.forEach(function(conn) {
        html += '<a href="' + conn.url + '" class="commentary-connection-item" target="_blank">' +
          '<div class="conn-book">' + (conn.bookHebrew || conn.bookTitle) + '</div>' +
          '<div class="conn-snippet">' + (conn.snippet || '').substring(0, 120) + (conn.snippet && conn.snippet.length > 120 ? '...' : '') + '</div>' +
          '<div class="conn-type">' + (conn.typeHebrew || conn.typeLabel || '') + '</div>' +
        '</a>';
      });
      html += '</div>';
      body.innerHTML = html;
      return;
    }

    // Cached JSON data
    if (commentaryState.loaded[source.id]) {
      renderCommentaryContent(body, commentaryState.loaded[source.id], source);
      return;
    }

    body.innerHTML = '<div class="commentary-loading">Loading...</div>';

    fetchCommentarySource(source)
      .then(function(r) { return r.json(); })
      .then(function(data) {
        commentaryState.loaded[source.id] = data;
        if (commentaryState.activeTab === source.id) {
          renderCommentaryContent(body, data, source);
        }
      })
      .catch(function() {
        if (commentaryState.activeTab === source.id) {
          body.innerHTML = '<div class="commentary-placeholder">Failed to load commentary</div>';
        }
      });
  }

  // Fallback panels have no QualifiedParsha component script; delegate locally.
  document.addEventListener('click', function (event) {
    var button = event.target && event.target.closest('[data-qualified-lang]');
    var root = button && button.closest('.qualified-source-content');
    if (!root) return;
    var language = button.getAttribute('data-qualified-lang');
    if (['he', 'en', 'both'].indexOf(language) < 0) return;
    root.setAttribute('data-language', language);
    Array.prototype.forEach.call(root.querySelectorAll('[data-qualified-text]'), function (text) {
      text.hidden = language !== 'both' && text.getAttribute('data-qualified-text') !== language;
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-qualified-lang]'), function (other) { other.setAttribute('aria-pressed', String(other === button)); });
  });

// BEGIN source-bound note89/v1 (identical in the three owning adapters)
function note89Binding(units) {
  var b = {"schema":"qualified-note-end-binding/v1","mainId":"b-p146-m01","noteId":"b-p146-n01","parsha":"vayeitzei","verseRef":{"book":"bereishit","chapter":28,"verse":12},"number":"89","position":"end","pair":{"id":"146-body","kind":"body","he":"עִקַּר כָּל הַתִּקּוּנִים הֵם עַל יְדֵי אִתְעָרוּתָא דִּלְתַתָּא, כִּי ה' יִתְבָּרַךְ רוֹצֶה שֶׁדַּיְקָא אֲנַחְנוּ נַעֲבֹד אוֹתוֹ מִזֶּה הָעוֹלָם, וּכְמוֹ שֶׁאָמַר אֲדוֹנֵנוּ מוֹרֵנוּ וְרַבֵּנוּ לְכַמָּה מֵאֲנָשָׁיו, אִם הָיָה הַקָּדוֹשׁ בָּרוּךְ הוּא רוֹצֶה לַעֲבֹד אֶת עַצְמוֹ בְּעַצְמוֹ לֹא הָיָה צָרִיךְ אוֹתְךָ וְכוּ'.","en":"The essential part of all the rectifications is through an awakening from below, for Hashem, blessed be He, wants specifically us to serve Him from this world. And as our master, teacher, and Rebbe said to several of his followers: If the Holy One, blessed be He, wanted to serve Himself by Himself, He would not need you, etc."},"fieldSha256":{"he":"e6ba145bb3be5c33f3382fc306977ff1edf09cf757dabe6661a5c428eb70eb91","en":"af358ad38ed73db3d4eef9fe70ca0b104a35d4df1dfc45bb8a299f6f18b8f415"},"notePairs":[{"id":"89-146-right","kind":"note_body","he":"פט. בחיי מוהר\"ן (סימן ש\"ל): אמר אני יכול לעשות מכלכם צדיקים גמורים נוראים, אבל מה יהיה אם כן יעבוד השם יתברך בעצמו את עצמו (כלומר שרצונו הוא שאנחנו בעצמנו נתיגע בכחו ועצותיו הקדושים להשיג עבודת השם. אבל לא שהוא יתן הכל לגמרי). וכן שמעתי עוד בכמה לשונות שאמר, אני יכול לתן יראה להאדם עד שיצא מחייו ויתבטל במציאות. ופעם אחת בקש מאתו אחד מאנשי שלומנו הרבה בענין זה שיתן לו יראה. (וכמדומה לי הכותב שזה היה ר' שמעון המשמש שלו (מכת\"י)) ודבר עמו רבנו זכרונו לברכה דברים כעין הנ\"ל שבודאי יכול לתן [לו] יראה עצומה רק שאין זה תכלית, כי אם כן יתבטל במציאות. והאיש הנ\"ל היה משתוקק אף על פי כן שיאיר עליו יראה עצומה, ואחר כך יצא האיש מלפניו ונפל עליו יראה עצומה ומפלגת מאד, והתחיל לצעק להשם יתברך בקולות משנות מה שלא","en":"89. In Chayay Moharan (item 330): He said, I can make all of you into awesome, consummate righteous people, but what would happen? In that case Hashem, blessed be He, would serve Himself. (That is, [Rabbainu's] will is that we ourselves exert ourselves through his strength and his holy counsels to attain the service of Hashem, but not that he give everything entirely.) And I also heard in several expressions that he said, I can give a person fear to the point that he departs from his life and is nullified in existence. And once, one of our fellowship begged him greatly concerning this, that he give him fear. (And it seems to me, the writer, that this was Rabbi Shimon, his attendant (from a manuscript).) And Rabbainu, of blessed memory, spoke with him in terms such as those above: that he certainly could give [him] tremendous fear, but that this is not the ultimate purpose, for if so he would be nullified in existence. And that man nevertheless longed for tremendous fear to shine upon him. And afterward the man went out from before him, and tremendous, exceedingly extraordinary fear fell upon him. And he began to cry out to Hashem, blessed be He, in strange cries such as he had never"},{"id":"89-146-left","kind":"note_body","he":"היה רגיל בכך עד שכמעט יצא מחיותו. ונמשך כך עד למחרתו. ולמחרת נכנס אצלו ושאל אותו רבנו זכרונו לברכה אם הגיע אליו יראה, השיב לו האיש הנ\"ל שוב איני רוצה בזה, ובקש מאתו שיקח ממנו זאת וחזר ולקח ממנו ושב לקדמותו. וכן אמר לאחד אם הייתי מעביר ידי על עיניך היית רואה גדולות ונפלאות, אבל איני רוצה בזה, רק שאתה בעצמך תתיגע בעבודת השם עד שתזכה למה שתזכה. וכן אמר לי פעם אחת בענין זה אם היה השם יתברך בעצמו רוצה, שהוא יתברך בעצמו יעבד את עצמו, אם כן לא היה צריך אותך. (כלומר שהצדיק יכול להמשיך רצון השם יתברך שיעוררהו בעבודתו אף על פי שיעשה מה שיעשה וראוי לרחקו אף על פי כן יכול הצדיק לעורר רחמי השם יתברך עליו שיקרבהו לעבודתו אבל לא שהשם יתברך יעשה הכל בעצמו). ע\"כ. ובליקוטי הלכות (דברים הנוהגים בסעודה הלכה ד' אות י\"ד):","en":"been accustomed to, until he almost departed from his vitality. And this continued until the following day. And on the following day he entered his presence, and Rabbainu, of blessed memory, asked him whether fear had reached him. That man answered him, I no longer want this, and begged him to take this away from him. And he again took it away from him, and he returned to his former state. And he also said to one: If I were to pass my hand over your eyes, you would see great and wondrous things, but I do not want this; rather, you yourself should exert yourself in the service of Hashem until you attain what you attain. And he also once said to me concerning this: If Hashem, blessed be He, Himself wanted Himself to serve Himself, then He would not need you. (That is, the righteous person can draw forth the will of Hashem, blessed be He, that He awaken him in His service—even though he does what he does and deserves to be distanced, nevertheless the righteous person can arouse Hashem's mercy upon him, that He draw him near to His service; but not that Hashem do everything Himself.) End of quotation. And in Likutay Halachos (Dvurim HaNoahagim BaS'ooduh [Practices at a Meal], Halacha 4, item 14):"},{"id":"89-147-right","kind":"note_body","he":"ובודאי יש כח ביד הצדיק לטול הבחירה מהאדם ולהחזירו בתשובה, אבל אין זה תיקון מאחר שאינו עושה תשובה בבחירתו. ע\"כ. ועי' בספר בן לאשרי להרה\"ק רבי יצחק הכהן זצ\"ל (סוף חלק ג' בקונטרס \"מקבילות הלולאות\" אות","en":"And certainly the righteous person has the power to take away a person's free choice and bring him back in repentance, but this is not a rectification, since he does not repent by his own choice. End of quotation. And see the book Ben L'Ashray, by the holy Rabbi Yitzchak HaKoahain, of blessed righteous memory (at the end of Part 3, in the booklet \"מקבילות הלולאות\" [Parallel Loops], item"},{"id":"89-147-left","kind":"note_body","he":"א') שכתב בשם האור החיים הק' \"משה רבינו ע\"ה שהיה רבו הפרטי של יהושע, להכלל ישראל היה רב כללי, ועל כן היה כחו של משה רבינו ע\"ה לטול מן יהושע את הבחירה שלא יהיה בעצת מרגלים\" ע\"כ.","en":"1), who wrote in the name of the holy Oar HaChayim: \"Moshe Rabbainu, peace be upon him, who was Yehoshua's personal teacher, was a general teacher for the collective of Israel. And therefore Moshe Rabbainu, peace be upon him, had the power to take away Yehoshua's free choice, so that he would not participate in the counsel of the spies.\" End of quotation."}]};
  if (!Array.isArray(units)) return null;
  var mains = units.filter(function(u) { return u && u.id === b.mainId; });
  var notes = units.filter(function(u) { return u && u.id === b.noteId; });
  if (mains.length !== 1 || notes.length !== 1) return null;
  var main = mains[0], note = notes[0];
  var role = function(u) { return u.sourceKind || u.source_kind || (u.kind === 'apparatus' ? 'note' : u.kind); };
  if (role(main) !== 'main' || role(note) !== 'note' || main.parsha !== b.parsha || note.parsha !== b.parsha ||
      note.owner_main_id !== b.mainId || !main.verseRef || ['book','chapter','verse'].some(function(k) { return main.verseRef[k] !== b.verseRef[k]; }) ||
      !Array.isArray(main.pairs) || !Array.isArray(note.pairs)) return null;
  var pairs = main.pairs.filter(function(p) { return p && p.id === b.pair.id; });
  if (pairs.length !== 1 || ['kind','he','en'].some(function(k) { return pairs[0][k] !== b.pair[k]; }) ||
      note.pairs.length !== b.notePairs.length || note.pairs.some(function(p,i) {
        return !p || ['id','kind','he','en'].some(function(k) { return p[k] !== b.notePairs[i][k]; });
      })) return null;
  // Exact full-field equality is the binding; sourceStatus digests are not trusted.
  return {mainId:b.mainId, noteId:b.noteId, pairId:b.pair.id, number:b.number};
}
function note89Reference(binding, unit, pair, target) {
  if (!binding || unit.id !== binding.mainId || pair.id !== binding.pairId) return '';
  return '<sup data-note89-marker><a data-note89-ref role="doc-noteref" aria-label="Printed note 89" href="#'+target+'">89</a></sup>';
}
function note89Activate(event, rootSelector) {
  var link = event.target && event.target.closest('[data-note89-ref]');
  var root = link && link.closest(rootSelector);
  if (!root) return;
  var id = link.getAttribute('href').slice(1);
  var target = Array.prototype.find.call(root.querySelectorAll('[data-note89-target]'), function(n) { return n.id === id; });
  if (!target) return;
  event.preventDefault();
  for (var p = target; p && p !== root; p = p.parentNode) if (p.tagName && p.tagName.toLowerCase() === 'details') p.open = true;
  var body = target.querySelector('details'); if (body) body.open = true;
  target.focus(); target.scrollIntoView({block:'nearest'});
}
// END source-bound note89/v1

function note89QualificationText(q) {
  if (q.owner === 'b-p146-n01' &&
      ((q.id === 'note89-current-qualification' && q.placement === 'after_owner' && q.pair_id === null) ||
       (q.id === 'note89-source-locator' && q.placement === 'after_pair' && q.pair_id === '89-146-right')) &&
      q.text === "The author confirms note89’s marker at the END of paragraph 146-body, owned by b-p146-m01, ending עַצְמוֹ בְּעַצְמוֹ לֹא הָיָה צָרִיךְ אוֹתְךָ וְכוּ'. The complete note remains an independent apparatus body in its existing order; its association is now established, not uncertain. The author also confirms that note89 prints item330 and the corresponding source is item330; the earlier 333 discrepancy was our transcription/review error, not a printed variant.") return 'Printed note 89 follows the paragraph ending “He would not need you, etc.” Its citation is Chayay Moharan, item 330.';
  return q.text;
}

  document.addEventListener('click', function(event) { note89Activate(event, '.qualified-source-content'); });

  function qualifiedSourceHTML(data) {
    function safe(value) {
      return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function notesHTML(notes) {
      return (notes || []).map(function (note) {
        var aliases = (note.aliases || []).map(function (a) { return a.id || a.origin || ''; }).join(' · ');
        return '<aside class="qualified-source-qualification" dir="ltr" lang="en" data-note-id="' + safe(note.id) + '" data-note-placement="' + safe(note.placement) + '">' +
          '<p style="white-space:pre-wrap">' + safe(note89QualificationText(note)) + '</p><small>' + safe(note.id) + (aliases ? ' · Aliases: ' + safe(aliases) : '') + '</small></aside>';
      }).join('');
    }
    var html = '<div class="commentary-content qualified-source-content" data-qualified-parsha data-language="both"><p dir="ltr" style="white-space:pre-wrap">' + safe(data.scopeNotice) + '</p>' +
      '<nav aria-label="Qualified source reading language"><button type="button" data-qualified-lang="he" aria-pressed="false">עברית</button><button type="button" data-qualified-lang="en" aria-pressed="false">English</button><button type="button" data-qualified-lang="both" aria-pressed="true">Both</button></nav>';
    var identities = new Map();
    (data.units || []).concat(data.apparatus || []).forEach(function (unit) {
      if (identities.has(unit.id) && JSON.stringify(identities.get(unit.id)) !== JSON.stringify(unit)) throw new Error('Conflicting qualified source owner ' + unit.id);
      identities.set(unit.id, unit);
    });
    var allQualifiedUnits = Array.from(identities.values());
    var marker = note89Binding(allQualifiedUnits), noteTarget = "qp-client-note89";
    function role(unit) { return unit.sourceKind || unit.source_kind || (unit.kind === 'apparatus' ? 'note' : unit.kind); }
    function owner(unit) { return unit.owner_main_id == null ? unit.ownerMainId : unit.owner_main_id; }
    var earlier = data.namespace === 'qualified-1-109' || (data.qualifiedMasterUrl || '').includes('/qualified-1-109/') || allQualifiedUnits.some(function (unit) { return owner(unit) != null || unit.allocationScope || ['title', 'title-metadata', 'aside', 'compiler-aside', 'compiler_aside'].includes(role(unit)); });
    ['main', 'apparatus'].forEach(function (kind) {
      var units = allQualifiedUnits.filter(function (unit) { return (role(unit) === 'main' ? 'main' : 'apparatus') === kind; });
      if (!units.length) return;
      html += '<section data-qualified-group="' + kind + '"><h3 dir="ltr">' + (kind === 'main' ? 'Main teachings' : earlier ? 'Printed notes, source title and compiler aside — actual source owners retained' : 'Independent printed apparatus — main ownership unassigned') + '</h3>';
      if (kind === 'apparatus' && data.apparatusScopeNotice) html += '<p dir="ltr" style="white-space:pre-wrap">' + safe(data.apparatusScopeNotice) + '</p>';
      units.forEach(function (unit) {
        var pairs = unit.pairs || [], notes = unit.qualifications || [];
        html += '<article' + (marker && unit.id === marker.noteId ? ' id="'+noteTarget+'" data-note89-target tabindex="-1" role="doc-endnote" aria-label="Printed note 89"' : '') + ' data-source-id="' + safe(unit.id) + '" data-source-kind="' + safe(role(unit)) + '" data-owner-main-id="' + safe(owner(unit) == null ? 'null' : owner(unit)) + '"><p dir="ltr">' + safe(unit.id) +
          (unit.verseRef ? ' · ' + safe(unit.verseRef.book + ' ' + unit.verseRef.chapter + ':' + unit.verseRef.verse) : '') + '</p>';
        if (earlier) html += '<p dir="ltr">' + safe(['title', 'title-metadata'].includes(role(unit)) ? 'Source title' : role(unit) === 'main' ? 'Main teaching' : role(unit) === 'note' ? 'Printed note' : ['aside', 'compiler-aside', 'compiler_aside'].includes(role(unit)) ? 'Compiler aside' : 'Printed apparatus') + (owner(unit) != null ? ' · Source owner: ' + safe(owner(unit)) : role(unit) !== 'main' ? ' · Source owner unassigned' : '') + '</p>';
        if (earlier && role(unit) === 'main' && !unit.verseRef) html += '<p dir="ltr">Independent weekly source context — no verse or daily assignment (not Genesis 3:1).</p>';
        pairs.forEach(function (pair) {
          var statuses = ['he', 'en'].map(function (language) {
            var value = pair.sourceStatus && pair.sourceStatus[language], status = typeof value === 'string' ? value : value && value.status;
            if (!status) return '';
            return '<aside class="qualified-source-qualification" data-field-language="'+language+'" data-source-status="'+safe(status)+'">'+(language==='he'?'Hebrew':'English')+' — '+safe(status==='held'||status.indexOf('held-')===0?'unresolved source reading; see qualifications':status.replace(/-/g,' '))+'</aside>';
          }).join('');
          html += '<div data-pair-id="' + safe(pair.id) + '">' + statuses + '<p class="commentary-he" data-qualified-text="he" dir="rtl" lang="he" style="white-space:pre-wrap">' + (note89Reference(marker, unit, pair, noteTarget) ? '<span data-source-field="he">' + safe(pair.he) + '</span>' + note89Reference(marker, unit, pair, noteTarget) : safe(pair.he)) + '</p>' +
            '<p class="commentary-en" data-qualified-text="en" dir="ltr" lang="en" style="white-space:pre-wrap">' + (note89Reference(marker, unit, pair, noteTarget) ? '<span data-source-field="en">' + safe(pair.en) + '</span>' + note89Reference(marker, unit, pair, noteTarget) : safe(pair.en)) + '</p>' +
            notesHTML(notes.filter(function (note) { return note.placement === 'after_pair' && note.pair_id === pair.id; })) + '</div>';
        });
        html += notesHTML(notes.filter(function (note) {
          return note.placement !== 'after_pair' || !pairs.some(function (pair) { return pair.id === note.pair_id; });
        })) + '</article>';
      });
      html += '</section>';
    });
    return html + '<section dir="ltr"><h3>Global source qualifications</h3>' + notesHTML(data.globalQualifications) + '</section></div>';
  }

  function renderCommentaryContent(body, data, source) {
    if (data && data.schema === 'qualified-parsha-chapter-commentary/v1') {
      body.innerHTML = qualifiedSourceHTML(data);
      return;
    }
    if (!data || !data.segments || data.segments.length === 0) {
      body.innerHTML = '<div class="commentary-placeholder">No content available</div>';
      return;
    }

    var html = '<div class="commentary-content">';

    // Header with link to full page
    if (source.readerUrl) {
      html += '<a href="' + source.readerUrl + '" class="commentary-full-link" target="_blank">' +
        'Open full text in reader &rarr;</a>';
    }

    // Show segments (Hebrew only for commentary, compact)
    data.segments.forEach(function(seg, i) {
      if (!seg.he && !seg.en) return;
      var heText = seg.he_nikud || seg.he || '';
      var enText = seg.en || '';
      html += '<div class="commentary-segment" data-index="' + seg.index + '">';
      if (heText) {
        html += '<p class="commentary-he" dir="rtl">' + heText + '</p>';
      }
      if (enText && enText !== 'Translation not yet available') {
        html += '<p class="commentary-en">' + enText + '</p>';
      }
      html += '</div>';
    });

    html += '</div>';
    body.innerHTML = html;
  }

  function toggleCommentaryPanel() {
    commentaryState.open = !commentaryState.open;
    var panel = document.getElementById('commentary-panel');
    if (panel) {
      panel.classList.toggle('open', commentaryState.open);
    }
    var btn = document.getElementById('btn-commentary');
    if (btn) btn.classList.toggle('active', commentaryState.open);
  }

  // --- Kol HaTzadik Audio Player ---
  var KHT_AUDIO_MAP = {
    'likutay-moharan':       { ia: 'kol-hatzadik-likutay-moharan-1', parts: { 1: 'kol-hatzadik-likutay-moharan-1', 2: 'kol-hatzadik-likutay-moharan-2' } },
    'kitzur-likutay-moharan': { ia: 'kol-hatzadik-kitzur-likutay-moharan' },
    'sichos-haran':          { ia: 'kol-hatzadik-sichos-haran' },
    'sefer-hamidos':         { ia: 'kol-hatzadik-sefer-hamidos' },
    'sipurey-maasiyos':      { ia: 'kol-hatzadik-sipuray-maaseyos' },
    'shivchay-haran':        { ia: 'kol-hatzadik-shivchay-haran' },
    'chayey-moharan':        { ia: 'kol-hatzadik-chayay-moharan' },
    'likutay-tefilos':       { ia: 'kol-hatzadik-likutay-tefilos' },
    'alim-litrufa':          { ia: 'kol-hatzadik-ulim-litrufa' },
    'meshivas-nefesh':       { ia: 'kol-hatzadik-meshivas-nefesh' },
    'hashtatfchus-hanefesh': { ia: 'kol-hatzadik-hishtafchus-hanefesh' },
    'kokhvei-or':            { ia: 'kol-hatzadik-koachvay-or' },
    'likutay-halachos':      { ia: 'kol-hatzadik-likutay-halachos' },
    'likutay-eitzos':        { ia: 'kol-hatzadik-melody-likutay-aitzos' },
    'yemei-moharnat':        { ia: 'kol-hatzadik-yimay-moharnat' },
    'yemei-hatlaos':         { ia: 'kol-hatzadik-yimay-hatlaos' },
    'shemos-hatzadikim':     { ia: 'kol-hatzadik-shaimos-hatzadikim' },
  };

  function setupAudioPlayer() {
    var container = document.querySelector('.reader-container');
    if (!container) return;

    // Extract book ID from URL: /reader/BOOK-ID/part/torah
    var pathParts = window.location.pathname.replace(/^\/reader\//, '').split('/');
    var bookId = pathParts[0];
    var partNum = parseInt(pathParts[1]) || 1;
    var torahNum = parseInt(pathParts[2]) || 1;

    var audioConfig = KHT_AUDIO_MAP[bookId];
    if (!audioConfig) return; // No audio for this book

    // Determine the IA item ID
    var iaItem = audioConfig.ia;
    if (audioConfig.parts && audioConfig.parts[partNum]) {
      iaItem = audioConfig.parts[partNum];
    }

    // Track filename: track-NNNN.mp3
    var trackNum = String(torahNum).padStart(4, '0');
    var audioUrl = 'https://archive.org/download/' + iaItem + '/track-' + trackNum + '.mp3';

    // Create player bar
    var playerBar = document.createElement('div');
    playerBar.className = 'kht-audio-player';
    playerBar.innerHTML =
      '<div class="kht-player-inner">' +
        '<button class="kht-play-btn" title="Play Kol HaTzadik">&#9654;</button>' +
        '<div class="kht-info">' +
          '<span class="kht-label">&#127911; Kol HaTzadik</span>' +
          '<span class="kht-time">0:00 / 0:00</span>' +
        '</div>' +
        '<input type="range" class="kht-progress" min="0" max="100" value="0" />' +
        '<button class="kht-speed-btn" title="Playback speed">1x</button>' +
      '</div>';

    // Insert after the toolbar
    var toolbar = document.querySelector('.reader-toolbar');
    if (toolbar) {
      toolbar.parentNode.insertBefore(playerBar, toolbar.nextSibling);
    } else {
      container.insertBefore(playerBar, container.firstChild);
    }

    // Audio element
    var audio = new Audio();
    audio.preload = 'metadata';
    audio.src = audioUrl;

    var playBtn = playerBar.querySelector('.kht-play-btn');
    var progress = playerBar.querySelector('.kht-progress');
    var timeDisplay = playerBar.querySelector('.kht-time');
    var speedBtn = playerBar.querySelector('.kht-speed-btn');
    var speeds = [1, 1.25, 1.5, 0.75];
    var speedIdx = 0;

    function formatTime(s) {
      if (isNaN(s)) return '0:00';
      var m = Math.floor(s / 60);
      var sec = Math.floor(s % 60);
      return m + ':' + (sec < 10 ? '0' : '') + sec;
    }

    // Check if audio exists (404 = no recording for this page)
    audio.addEventListener('error', function() {
      playerBar.style.display = 'none';
    });

    audio.addEventListener('loadedmetadata', function() {
      progress.max = Math.floor(audio.duration);
      timeDisplay.textContent = '0:00 / ' + formatTime(audio.duration);
    });

    audio.addEventListener('timeupdate', function() {
      progress.value = Math.floor(audio.currentTime);
      timeDisplay.textContent = formatTime(audio.currentTime) + ' / ' + formatTime(audio.duration);
    });

    audio.addEventListener('ended', function() {
      playBtn.textContent = '\u25B6';
      playBtn.classList.remove('playing');
    });

    playBtn.addEventListener('click', function() {
      if (audio.paused) {
        audio.play();
        playBtn.textContent = '\u275A\u275A';
        playBtn.classList.add('playing');
      } else {
        audio.pause();
        playBtn.textContent = '\u25B6';
        playBtn.classList.remove('playing');
      }
    });

    progress.addEventListener('input', function() {
      audio.currentTime = progress.value;
    });

    speedBtn.addEventListener('click', function() {
      speedIdx = (speedIdx + 1) % speeds.length;
      audio.playbackRate = speeds[speedIdx];
      speedBtn.textContent = speeds[speedIdx] + 'x';
    });
  }

  // Original #seg-* and aligned-* anchors have separate source coordinate spaces.
  // A hidden original anchor in persisted Align is a correspondence HOLD, not a
  // license to invent an aligned ordinal or overwrite the user's preference.
  function scrollPrayerFirstLine(target, behavior) {
    const wrapper = target.closest('.reader-content-original, .reader-content-aligned');
    if (wrapper && getComputedStyle(wrapper).display === 'none') return;
    const paragraph = target.querySelector(state.mode === 'english' ? '.segment-en p' : '.segment-he p');
    if (!paragraph || !paragraph.getClientRects().length) return;
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const line = range.getClientRects()[0];
    if (!line) return;
    let chromeBottom = 0;
    document.querySelectorAll('.mobile-header, .navbar, .reader-toolbar, .reader-search-bar, .reader-progress').forEach(el => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || !rect.height ||
          rect.right <= line.left || rect.left >= line.right) return;
      if (style.position === 'fixed' && rect.top <= chromeBottom) {
        chromeBottom = Math.max(chromeBottom, rect.bottom);
      } else if (style.position === 'sticky') {
        const top = parseFloat(style.top);
        if (Number.isFinite(top)) chromeBottom = Math.max(chromeBottom, top + rect.height);
      }
    });
    window.scrollTo({ top: window.scrollY + line.top - chromeBottom - 8, behavior });
  }

  // A search arrival must land on its match, not the center of a long segment.
  function scrollToReaderArrival(target, prepareOnly = false, explicitNavigation = false) {
    if (isPrayerReader()) {
      const coordinate = getPrayerCoordinate();
      if (!coordinate || coordinate.target !== target) return;
      if (explicitNavigation) {
        const previous = scrollToReaderArrival.startupGuard;
        if (previous) { previous.cancelled = true; previous.cleanup(); }
        scrollToReaderArrival.startupGuard = null;
        scrollToReaderArrival.startupSettled = false;
      }
    }
    // Arm before the startup timers, not only after their 300ms delay.
    let guard = scrollToReaderArrival.startupGuard;
    if (!guard && typeof document !== 'undefined' &&
        typeof window.addEventListener === 'function') {
      const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
      guard = { cancelled: false, onLoad: null };
      const cancel = () => { guard.cancelled = true; guard.cleanup(); };
      guard.cleanup = () => {
        events.forEach(type => window.removeEventListener(type, cancel, true));
        window.removeEventListener('pagehide', cancel);
        if (guard.onLoad) window.removeEventListener('load', guard.onLoad);
      };
      events.forEach(type => window.addEventListener(type, cancel, { capture: true, passive: true }));
      window.addEventListener('pagehide', cancel, { once: true });
      scrollToReaderArrival.startupGuard = guard;
    }
    if (prepareOnly || (guard && guard.cancelled)) return;
    const query = new URLSearchParams(window.location.search).get('q');
    const match = query ? target.querySelector('.search-highlight') : null;
    if (isPrayerReader() && !query) scrollPrayerFirstLine(target, 'smooth');
    else (match || target).scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Native fragment restoration and font layout can overwrite startup scroll.
    // Settle once after load/fonts; never pull back a reader who has interacted.
    if (!guard || scrollToReaderArrival.startupSettled) return;
    scrollToReaderArrival.startupSettled = true;
    const settle = () => {
      if (guard.cancelled) return;
      const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
      Promise.resolve(fontsReady).then(() => {
        if (guard.cancelled) return;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (!guard.cancelled && window.location.hash === '#' + target.id) {
            const finalMatch = query ? target.querySelector('.search-highlight') : null;
            if (isPrayerReader() && !query) scrollPrayerFirstLine(target, 'instant');
            else (finalMatch || target).scrollIntoView({ behavior: 'instant', block: 'center' });
          }
          guard.cleanup();
        }));
      }, guard.cleanup);
    };
    guard.onLoad = settle;
    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle, { once: true });
  }

  // --- Segment Permalink Buttons ---
  function setupSegmentLinks() {
    document.querySelectorAll('.reader-segment-pair[id]').forEach(function(pair) {
      var btn = document.createElement('button');
      btn.className = 'seg-link-btn';
      btn.textContent = '\u{1F517}';
      btn.title = 'Copy link to this section';
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var url = window.location.origin + window.location.pathname + '#' + pair.id;
        navigator.clipboard.writeText(url).then(function() {
          btn.textContent = '\u2713';
          btn.classList.add('copied');
          setTimeout(function() { btn.textContent = '\u{1F517}'; btn.classList.remove('copied'); }, 2000);
        });
      });
      pair.appendChild(btn);
    });
    // Scroll to fragment on load
    if (!lh18 && window.location.hash) {
      var target = isPrayerReader() ? getPrayerCoordinate()?.target : document.querySelector(window.location.hash);
      if (target) {
        scrollToReaderArrival(target, true);
        setTimeout(function() { scrollToReaderArrival(target); }, 300);
        target.style.outline = '2px solid #ffd54f';
        setTimeout(function() { target.style.outline = ''; }, 3000);
      }
    }
  }

  // --- Font Notification (show once) ---
  function showFontNotification() {
    var NOTIF_KEY = 'ajew-font-notif-shown';
    if (localStorage.getItem(NOTIF_KEY)) return;
    // Only show after 3rd visit
    var visits = parseInt(localStorage.getItem('ajew-reader-visits') || '0') + 1;
    localStorage.setItem('ajew-reader-visits', String(visits));
    if (visits < 3) return;

    var notif = document.createElement('div');
    notif.className = 'font-notification';
    notif.innerHTML =
      '<strong>Did you know?</strong> You can choose from 11 different Hebrew fonts ' +
      'for reading. Look for the font selector in the toolbar above. ' +
      'Try <em>Taamey Frank</em> for a classic feel or <em>Keter YG</em> for elegance.' +
      '<button class="dismiss-notif">Got it</button>';
    document.body.appendChild(notif);

    notif.querySelector('.dismiss-notif').addEventListener('click', function() {
      notif.remove();
      localStorage.setItem(NOTIF_KEY, '1');
    });

    // Auto-dismiss after 15 seconds
    setTimeout(function() {
      if (notif.parentNode) {
        notif.remove();
        localStorage.setItem(NOTIF_KEY, '1');
      }
    }, 15000);
  }

  // --- Auto-highlight search terms from URL param ?q= ---
  function autoHighlightFromQuery() {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q');
    if (!q || q.length < 2) return;
    if (lh18 && document.getElementById(location.hash.slice(1))?.closest('.lh-legacy-contexts')) return;
    state.searchOpen = true;
    state.mode = /[\u0590-\u05FF]/.test(q) ? 'hebrew' : 'english';
    applyMode();
    const bar = document.querySelector('.reader-search-bar');
    const input = bar?.querySelector('input');
    if (bar) bar.classList.add('open');
    if (input) input.value = q;
    // Content loads asynchronously — poll for segments, then highlight
    let attempts = 0;
    const maxAttempts = 30; // ~3 seconds max
    function tryHighlight() {
      const segments = document.querySelectorAll('.reader-segment p, .lh-publication .lh-translator-notes p');
      if (lh18 || segments.length > 0) {
        performSearch(q);
      } else if (attempts < maxAttempts) {
        attempts++;
        setTimeout(tryHighlight, 100);
      }
    }
    setTimeout(tryHighlight, 300); // slight delay for initial page render
  }

  function setupReaderFocusMode() {
    document.addEventListener('click', function(e) {
      var btn = e.target && e.target.closest && e.target.closest('#btn-immse');
      var exit = e.target && e.target.closest && e.target.closest('#reader-focus-exit');
      if (!btn && !exit) return;
      e.preventDefault();
      var on = btn ? !document.body.classList.contains('reader-immersive') : false;
      document.body.classList.toggle('reader-immersive', on);
      var container = document.querySelector('.reader-container');
      if (container) container.classList.toggle('immerse-mode', on);
      var focusBtn = document.getElementById('btn-immse');
      if (focusBtn) {
        focusBtn.classList.toggle('active', on);
        focusBtn.textContent = on ? 'Show controls' : 'Focus';
      }
    });
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { init(); autoHighlightFromQuery(); setupMySefer(); setupCommentaryPanel(); setupAudioPlayer(); setupSegmentLinks(); setupReaderFocusMode(); showFontNotification(); setTimeout(addCrossReferenceLinks, 500); });
  } else {
    init();
    autoHighlightFromQuery();
    setupMySefer();
    setupCommentaryPanel();
    setupAudioPlayer();
    setupSegmentLinks();
    setupReaderFocusMode();
    showFontNotification();
    setTimeout(addCrossReferenceLinks, 500);
  }
})();
