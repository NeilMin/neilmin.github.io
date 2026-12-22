// Reviews wall: clicking a ticket tears it open in place. One ticket is open at
// a time, and films/books can be filtered. While a ticket is open the address bar
// shows that review's own page, so copying it shares the review. Every layout change is animated from where the pieces were (FLIP).
(function () {
  var root = document.querySelector('[data-reviews]');
  if (!root) return;

  // The wall of written reviews. Below it, tickets still waiting for a review:
  // they only take part in the filter.
  var grid = root.querySelector('[data-review-grid]') || document.createElement('div');
  var filters = root.querySelector('[data-review-filters]');
  var all = Array.prototype.slice.call(root.querySelectorAll('[data-review]'));
  var sections = Array.prototype.slice.call(root.querySelectorAll('[data-review-section]'));
  var reviews = Array.prototype.slice.call(grid.querySelectorAll('[data-review]'));
  var pieces = Array.prototype.slice.call(root.querySelectorAll('[data-piece]'));
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wallUrl = window.location.pathname + window.location.search;
  var MOVE = { duration: 520, easing: 'cubic-bezier(.25,.8,.25,1)' };

  // Set in CSS: the paper comes out sideways where there is room, downwards otherwise.
  function sideways() {
    return getComputedStyle(grid).getPropertyValue('--sideways').trim() === '1';
  }

  function opened() {
    return grid.querySelector('[data-review][data-open="true"]');
  }

  // An open ticket takes a full row. It goes in front of the tickets it shared a
  // row with, so the wall never has a gap.
  function arrange() {
    var columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    var shown = reviews.filter(function (el) { return !el.hidden; });
    shown.forEach(function (el, i) {
      var isOpen = el.dataset.open === 'true';
      el.style.order = isOpen ? (i - (i % columns)) * 2 - 1 : i * 2;
    });
  }

  function setOpen(el, isOpen) {
    var toggle = el.querySelector('[data-review-toggle]');
    if (!toggle) return; // finished but not reviewed yet: nothing to open
    el.dataset.open = String(isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? toggle.dataset.labelClose : toggle.dataset.labelOpen);
  }

  function measure() {
    return pieces.map(function (el) {
      if (!el.offsetParent) return null;
      var r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  }

  // Apply a change, keep `anchor` at the same height on screen, animate the rest.
  function change(apply, anchor, justOpened) {
    var before = measure();
    var top = anchor && anchor.getBoundingClientRect().top;
    apply();
    arrange();
    root.getAnimations({ subtree: true }).forEach(function (a) { a.cancel(); });
    if (anchor) {
      window.scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: 'instant' });
    }
    if (calm.matches) return;

    var after = measure();
    pieces.forEach(function (el, i) {
      var a = before[i];
      var b = after[i];
      if (!b) return;
      if (!a) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      } else if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1) {
        el.animate([
          { transform: 'translate(' + (a.x - b.x) + 'px,' + (a.y - b.y) + 'px)' },
          { transform: 'none' }
        ], MOVE);
      }
    });
    if (justOpened) {
      justOpened.querySelector('[data-review-paper]').animate([
        { clipPath: sideways() ? 'inset(0 100% 0 0)' : 'inset(0 0 100% 0)' },
        { clipPath: 'inset(0 0 0 0)' }
      ], MOVE);
    }
  }

  function setUrl(url) {
    window.history.replaceState(window.history.state, '', url);
  }

  function toggle(el) {
    var isOpen = el.dataset.open === 'true';
    change(function () {
      var current = opened();
      if (current) setOpen(current, false);
      if (!isOpen) setOpen(el, true);
    }, el, isOpen ? null : el);
    setUrl(isOpen ? wallUrl : el.querySelector('[data-review-toggle]').getAttribute('href'));
  }

  function filter(kind) {
    change(function () {
      all.forEach(function (el) {
        el.hidden = kind !== 'all' && el.dataset.kind !== kind;
      });
      // A section left with nothing to show goes too, unless it holds the buttons.
      sections.forEach(function (section) {
        section.hidden = !section.contains(filters) &&
          !section.querySelector('[data-review]:not([hidden])');
      });
      var current = opened();
      if (current && current.hidden) {
        setOpen(current, false);
        setUrl(wallUrl);
      }
    });
    filters.querySelectorAll('[data-review-filter]').forEach(function (button) {
      var active = button.dataset.reviewFilter === kind;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  grid.addEventListener('click', function (event) {
    // The address bar already shows the page this link leads to. Put the wall's own
    // address back first, so the browser's Back button returns to this ticket.
    var link = event.target.closest('[data-review-page], [data-review-comments-link]');
    if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      setUrl(wallUrl + '#' + link.closest('[data-review]').id);
      return;
    }
    var button = event.target.closest('[data-review-toggle], [data-review-shut]');
    // The tickets are links: leave "open in a new tab" to the browser.
    if (!button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    var el = button.closest('[data-review]');
    toggle(el);
    if (button.hasAttribute('data-review-shut')) {
      el.querySelector('[data-review-toggle]').focus({ preventScroll: true });
    }
  });

  grid.addEventListener('keydown', function (event) {
    var current = opened();
    if (event.key !== 'Escape' || !current || !current.contains(event.target)) return;
    toggle(current);
    current.querySelector('[data-review-toggle]').focus({ preventScroll: true });
  });

  // Only there when the wall has both films and books.
  if (filters) {
    filters.addEventListener('click', function (event) {
      var button = event.target.closest('[data-review-filter]');
      if (button) filter(button.dataset.reviewFilter);
    });
    filters.hidden = false;
  }
  window.addEventListener('resize', arrange);
  reviews.forEach(function (el) { setOpen(el, false); });
  arrange();
})();
