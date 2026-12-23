// Reviews score reel (odometer) and sequential hole-punch entrance.
// Runs once per card as it enters the viewport on both the wall and single pages.
// Respects prefers-reduced-motion. The reels have to stop exactly on the digits that
// stay on the page: see the note above .review__num in custom.css.
(function () {
  var root = document.querySelector('[data-reviews]');
  if (!root) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;

  var cards = Array.prototype.slice.call(root.querySelectorAll('[data-review]'));
  if (!cards.length) return;

  var isStillPage = Boolean(root.querySelector('.reviews-grid--still'));
  var ROW_EM = 1.25; // one row of a reel: 0.86em high plus a 0.39em gap
  var EASE_OUT = 'cubic-bezier(0.3333, 1, 0.6667, 1)'; // cubic: slows down evenly, no crawl at the end
  // Chrome moves upright text by whole pixels only. Turned by next to nothing, it glides.
  var UNSNAP = ' rotate(0.02deg)';
  var SWAP_TIME = 130; // digit fades in under its reel, then the same again for the reel
  var HOLE_STEP = 42;
  var activeCleanups = [];

  function parseCardDelay(card) {
    if (isStillPage) return 520;
    var raw = getComputedStyle(card).getPropertyValue('--i').trim();
    var idx = parseInt(raw, 10);
    if (isNaN(idx) || idx < 0) idx = 0;
    // Wait for CSS review-in (0.5s + min(i, 8) * 60ms) to land before rolling
    return Math.min(idx, 8) * 60 + 500;
  }

  function span(className, text) {
    var el = document.createElement('span');
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  // Gives every character a box of its own and lays a reel on each digit's box. The
  // boxes stay for good: joining the number up again would let the browser round its
  // position anew and nudge it.
  function buildReels(numEl, startDelay) {
    var reels = [];
    var score = numEl.textContent;
    numEl.textContent = '';
    numEl.classList.add('is-split');
    // One number to a screen reader, not a row of characters: "6" for 6.0
    numEl.setAttribute('role', 'img');
    numEl.setAttribute('aria-label', String(parseFloat(score)));
    score.split('').forEach(function (ch) {
      var cell = span('review-reel__cell', ch);
      numEl.appendChild(cell);
      if (ch < '0' || ch > '9') return;

      var order = reels.length;
      var turns = (order ? 2 : 1) * 10 + Number(ch);
      var windowEl = span('review-reel');
      var strip = span('review-reel__strip');
      var past = span('review-reel__past');
      for (var row = 0; row < turns; row++) {
        past.appendChild(span('review-reel__row', String(row % 10)));
      }
      strip.appendChild(past);
      strip.appendChild(span('review-reel__row', ch));
      windowEl.appendChild(strip);
      cell.appendChild(windowEl);
      cell.classList.add('is-rolling');
      reels.push({
        cell: cell,
        windowEl: windowEl,
        strip: strip,
        length: turns * ROW_EM,
        delay: startDelay + order * (isStillPage ? 110 : 90),
        duration: (isStillPage ? 1300 : 1100) + order * 400
      });
    });
    return reels;
  }

  // Everything here runs off the main thread where the browser can, so a busy page
  // (comments and counters load at the same moment) does not make the reels stutter.
  function rollReel(reel) {
    var stopped = reel.delay + reel.duration;
    return [
      reel.strip.animate(
        [{ transform: 'translateY(' + reel.length + 'em)' + UNSNAP }, { transform: 'translateY(0)' + UNSNAP }],
        { delay: reel.delay, duration: reel.duration, easing: EASE_OUT, fill: 'both' }
      ),
      // Blurred while fast, sharp well before it stops
      reel.windowEl.animate(
        [{ filter: 'blur(0.8px)' }, { filter: 'blur(0.8px)', offset: 0.25 }, { filter: 'blur(0px)', offset: 0.7 }, { filter: 'blur(0px)' }],
        { delay: reel.delay, duration: reel.duration }
      ),
      reel.cell.animate(
        [{ color: 'transparent' }, { color: getComputedStyle(reel.windowEl).color }],
        { delay: stopped, duration: SWAP_TIME, fill: 'forwards' }
      ),
      reel.windowEl.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { delay: stopped + SWAP_TIME, duration: SWAP_TIME, fill: 'forwards' }
      )
    ];
  }

  function animateCard(card, startDelay) {
    if (card.dataset.scoreAnimated === 'true') return;
    card.dataset.scoreAnimated = 'true';

    var numEl = card.querySelector('.review__num');
    var holesEl = card.querySelector('.review-holes');
    var punched = holesEl ? Array.prototype.slice.call(holesEl.querySelectorAll('.is-punched')) : [];
    if (!numEl && !punched.length) return;

    var reels = numEl ? buildReels(numEl, startDelay) : [];
    var reelEnd = reels.reduce(function (end, reel) {
      return Math.max(end, reel.delay + reel.duration);
    }, 0);
    var animations = reels.reduce(function (all, reel) {
      return all.concat(rollReel(reel));
    }, []);

    if (punched.length) {
      // Start punching just as the odometer settles into place
      var punchStart = reelEnd ? Math.round(reelEnd * 0.85) : startDelay;
      punched.forEach(function (hole, i) {
        hole.style.animationDelay = punchStart + i * HOLE_STEP + 'ms';
      });
      holesEl.classList.add('is-punching');
      punched.forEach(function (hole) {
        animations = animations.concat(hole.getAnimations());
      });
    }

    var finished = false;
    function cleanup() {
      if (finished) return;
      finished = true;
      reels.forEach(function (reel) {
        reel.windowEl.remove();
        reel.cell.classList.remove('is-rolling');
      });
      animations.forEach(function (animation) {
        animation.cancel();
      });
      if (punched.length) {
        holesEl.classList.remove('is-punching');
        punched.forEach(function (hole) {
          hole.style.removeProperty('animation-delay');
        });
      }
    }
    activeCleanups.push(cleanup);
    Promise.all(animations.map(function (animation) {
      return animation.finished;
    })).then(cleanup, cleanup);
  }

  function finishAllActive() {
    while (activeCleanups.length) {
      activeCleanups.pop()();
    }
  }

  // If the user clicks a ticket or filter mid-animation, snap cleanly to final state
  // so reviews-wall.js FLIP cancellation never leaves a half-rolled score.
  root.addEventListener('click', function (event) {
    if (event.target.closest('[data-review-toggle], [data-review-shut], [data-review-filter]')) {
      finishAllActive();
    }
  }, true);

  var observer = 'IntersectionObserver' in window
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          animateCard(entry.target, 450);
        });
      }, { threshold: 0.12 })
    : null;

  cards.forEach(function (card) {
    if (!card.querySelector('.review__num') && !card.querySelector('.review-holes .is-punched')) {
      return;
    }
    var rect = card.getBoundingClientRect();
    var inView = rect.top < window.innerHeight && rect.bottom > 0;
    if (inView || !observer) {
      animateCard(card, parseCardDelay(card));
    } else {
      observer.observe(card);
    }
  });
})();
