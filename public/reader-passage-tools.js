// Progressive disclosure for the Reader's existing whole-teaching action bars.
(() => {
  'use strict';

  const rowSelector = '.reader-segment-pair[id]';
  const barSelector = '.ajew-segment-actions';
  const interactive = 'a,button,input,select,textarea,label,[contenteditable],[tabindex],[role],[onclick],[data-action],details,summary,audio,video,iframe,img,figure,.ajew-suno-segment-player,.reader-media-actions,.sh-media-share';
  const actionTitles = ['Share this teaching', 'Add this whole teaching to My Sefer', 'Copy this teaching'];
  const print = window.matchMedia('print');

  function init() {
    const container = document.querySelector('.reader-container');
    if (!container?.querySelector('.reader-content') || typeof HTMLElement.prototype.showPopover !== 'function' ||
        !CSS.supports('selector(:popover-open)') || container.hasAttribute('data-reader-passage-ready') ||
        container.matches('.lh18-reader,.kb-reader,[data-kb-reader],[data-qualified-alim],[data-reviewed-chayay]') ||
        /\/reviewed(?:\/|$)/.test(location.pathname) ||
        getComputedStyle(container).getPropertyValue('--reader-passage-tools').trim() !== 'ready') return;
    container.setAttribute('data-reader-passage-ready', '');

    const entries = new WeakMap();
    const hint = document.createElement('p');
    hint.className = 'reader-passage-hint';
    hint.lang = 'en';
    hint.dir = 'ltr';
    const touchHint = document.createElement('span');
    touchHint.className = 'reader-passage-touch';
    touchHint.textContent = 'Tap a passage to share, save or copy.';
    const clickHint = document.createElement('span');
    clickHint.className = 'reader-passage-click';
    clickHint.textContent = 'Click a passage or use Tab to share, save or copy.';
    hint.append(touchHint, clickHint);
    let openEntry, press, timer, nextId = 0;

    function cancelPending() {
      clearTimeout(timer);
      press = null;
    }

    function close(restoreFocus = false) {
      if (!openEntry) return;
      const { bar, trigger } = openEntry;
      openEntry = null;
      if (bar.matches(':popover-open')) bar.hidePopover();
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
      else trigger.style.removeProperty('--passage-focus-top');
    }

    function open(entry, point) {
      if (openEntry === entry) { close(!point); return; }
      close();
      const { bar, trigger, row } = entry;
      if (print.matches || !row.getClientRects().length || !trigger.getClientRects().length ||
          bar.parentElement !== row) return;
      bar.showPopover({ source: trigger });
      if (!bar.getClientRects().length) { bar.hidePopover(); return; }
      openEntry = entry;
      trigger.setAttribute('aria-expanded', 'true');

      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? document.documentElement.clientHeight;
      const edge = 8, gap = 12;
      bar.style.setProperty('--passage-max-width', `${width - 2 * edge}px`);
      bar.style.setProperty('--passage-max-height', `${height - 2 * edge}px`);
      const anchor = trigger.getBoundingClientRect();
      if (point) {
        // Keep the Escape focus target in view even when a passage spans several screens.
        const bounds = row.getBoundingClientRect();
        const focusTop = Math.max(0, Math.min(point.y - bounds.top - 22, bounds.height - 44));
        trigger.style.setProperty('--passage-focus-top', `${focusTop}px`);
      }
      const box = bar.getBoundingClientRect();
      const rtl = getComputedStyle(row).direction === 'rtl';
      const x = point ? point.x : rtl ? anchor.right : anchor.left;
      const before = (point ? point.y : anchor.top) - gap - box.height;
      const after = (point ? point.y : anchor.bottom) + gap;
      const y = after + box.height <= top + height - edge || before < top + edge ? after : before;
      bar.style.setProperty('--passage-left', `${Math.max(left + edge, Math.min(rtl ? x - box.width : x, left + width - box.width - edge))}px`);
      bar.style.setProperty('--passage-top', `${Math.max(top + edge, Math.min(y, top + height - box.height - edge))}px`);
      bar.querySelector('.ajew-segment-action-btn:not(:disabled)')?.focus({ preventScroll: true });
    }

    function enhance(row) {
      if (row.closest('.reader-container') !== container || !row.closest('.reader-content') ||
          !row.querySelector(':scope > :is(.segment-he,.segment-en)')) return;
      // Honor blank lines only in plain English paragraphs with no single
      // hard wraps. Keep each text node intact for phrase search and copy.
      for (const p of row.querySelectorAll(':scope > .reader-segment.segment-en > p')) {
        if (p.childElementCount) continue;
        const text = p.textContent.trim();
        if (text.includes('\n') && !text.replace(/\n(?:[ \t]*\n)+/g, '').includes('\n')) {
          p.setAttribute('data-folio-paragraphs', '');
        }
      }
      const bar = row.querySelector(`:scope > ${barSelector}`);
      const old = entries.get(row);
      if (old?.bar === bar) return;
      if (old) {
        if (openEntry === old) close();
        old.trigger.remove();
        entries.delete(row);
        row.removeAttribute('data-reader-passage-row');
      }
      // Some media disclosures use the action-bar class solely for copy exclusion.
      if (!bar || bar.hasAttribute('popover') || bar.children.length !== actionTitles.length ||
          actionTitles.some((title, i) => !bar.children[i].matches('button.ajew-segment-action-btn') || bar.children[i].title !== title)) return;
      if (!bar.id) {
        let id;
        do { id = `reader-passage-actions-${++nextId}`; } while (document.getElementById(id));
        bar.id = id;
      }
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'reader-passage-trigger';
      trigger.lang = 'en';
      trigger.setAttribute('aria-label', `Passage actions — ${row.id.replace(/^(?:seg|segment|aligned)-/, '')}`);
      trigger.setAttribute('aria-controls', bar.id);
      trigger.setAttribute('aria-expanded', 'false');
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Passage actions');
      bar.setAttribute('popover', 'manual');
      bar.setAttribute('data-reader-passage-bar', '');
      row.setAttribute('data-reader-passage-row', '');
      bar.before(trigger); // Keep the reading text separate; the trigger adds no DOM text.
      const entry = { row, bar, trigger };
      entries.set(row, entry);
      trigger.addEventListener('click', () => { cancelPending(); open(entry); });
      trigger.addEventListener('blur', () => {
        if (openEntry !== entry) trigger.style.removeProperty('--passage-focus-top');
      });
      if (!hint.isConnected) container.querySelector('.reader-content')?.before(hint);
    }

    function scan(node) {
      if (!(node instanceof Element) || node === hint) return;
      if (node.matches(rowSelector)) enhance(node);
      node.querySelectorAll(rowSelector).forEach(enhance);
    }
    scan(container);
    new MutationObserver(records => {
      for (const { target, addedNodes } of records) {
        const row = target.closest(rowSelector);
        if (!row) addedNodes.forEach(scan);
        else if (target === row || target.matches(barSelector)) enhance(row);
      }
      if (openEntry && (!openEntry.bar.isConnected || !openEntry.row.getClientRects().length ||
          !openEntry.bar.matches(':popover-open'))) close();
    }).observe(container, { childList: true, subtree: true });

    function entryAt(target) {
      const side = target.closest('.segment-he,.segment-en');
      if (!side || target.closest(interactive) || target instanceof HTMLElement && target.isContentEditable) return;
      return entries.get(side.closest(rowSelector));
    }

    function selectionActive() {
      return window.getSelection()?.isCollapsed === false;
    }

    // Pointer observation never cancels a click, selection, link, gesture or double-click.
    document.addEventListener('pointerdown', e => {
      const target = e.target;
      const previous = openEntry;
      cancelPending();
      if (previous && !previous.bar.contains(target) && !previous.trigger.contains(target)) close();
      if (!e.isPrimary || e.button !== 0 || !(target instanceof Element) ||
          e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const entry = entryAt(target);
      if (entry && entry !== previous) press = { entry, id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, t: e.timeStamp };
    }, true);
    document.addEventListener('pointermove', e => {
      if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press = null;
    }, { capture: true, passive: true });
    document.addEventListener('pointercancel', cancelPending, true);
    document.addEventListener('contextmenu', cancelPending, true);
    container.addEventListener('click', e => {
      const start = press;
      press = null;
      if (!start || e.defaultPrevented || e.detail !== 1 || selectionActive() ||
          !(e.target instanceof Element) || start.entry !== entryAt(e.target) ||
          e.timeStamp - start.t > 500 || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
      const show = () => { if (!selectionActive()) open(start.entry, { x: e.clientX, y: e.clientY }); };
      if (start.type === 'mouse') timer = setTimeout(show, 250);
      else show();
    });
    document.addEventListener('selectionchange', () => {
      if (selectionActive()) { cancelPending(); close(); }
    });
    document.addEventListener('focusin', e => { if (openEntry && !openEntry.bar.contains(e.target)) close(); });
    document.addEventListener('keydown', e => {
      cancelPending();
      if (e.key !== 'Escape') {
        const entry = openEntry;
        if (entry) {
          const content = entry.row.closest('.reader-content');
          const layout = content?.className;
          requestAnimationFrame(() => {
            if (openEntry === entry && (content?.className !== layout || !entry.row.getClientRects().length ||
                !entry.bar.getClientRects().length)) close();
          });
        }
        return;
      }
      if (!openEntry) return;
      e.preventDefault();
      e.stopPropagation(); // Only take Escape while this disclosure owns it.
      close(true);
    }, true);
    document.addEventListener('scroll', e => {
      if (openEntry?.bar.contains(e.target)) return;
      cancelPending(); close();
    }, { capture: true, passive: true });
    const reset = () => { cancelPending(); close(); };
    window.addEventListener('resize', reset);
    window.visualViewport?.addEventListener('resize', reset);
    window.visualViewport?.addEventListener('scroll', reset);
    window.addEventListener('hashchange', reset);
    window.addEventListener('beforeprint', reset);
    window.addEventListener('pagehide', reset);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
