// Reviews score reel (odometer) and sequential hole-punch entrance.
// Runs once per card as it enters the viewport on both the wall and single pages.
// Respects prefers-reduced-motion and preserves clean SSR text when finished or interrupted.
(function () {
  var root = document.querySelector('[data-reviews]');
  if (!root) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;

  var cards = Array.prototype.slice.call(root.querySelectorAll('[data-review]'));
  if (!cards.length) return;

  var isStillPage = Boolean(root.querySelector('.reviews-grid--still'));
  var REEL_UNIT_EM = 1.25;
  var EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
  var activeCleanups = [];

  function escapeHtml(text) {
    return text.replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function parseCardDelay(card) {
    if (isStillPage) return 520;
    var raw = getComputedStyle(card).getPropertyValue('--i').trim();
    var idx = parseInt(raw, 10);
    if (isNaN(idx) || idx < 0) idx = 0;
    // Wait for CSS review-in (0.5s + min(i, 8) * 60ms) to land before rolling
    return Math.min(idx, 8) * 60 + 500;
  }

  function measureAdvances(scoreEl, scoreStr) {
    var widths = [];
    var node = null;
    for (var n = 0; n < scoreEl.childNodes.length; n++) {
      if (scoreEl.childNodes[n].nodeType === Node.TEXT_NODE && scoreEl.childNodes[n].textContent.trim()) {
        node = scoreEl.childNodes[n];
        break;
      }
    }
    if (!node || !document.createRange) return widths;
    var text = node.textContent;
    var startIdx = text.indexOf(scoreStr);
    if (startIdx < 0) return widths;

    var rects = [];
    for (var i = 0; i < scoreStr.length; i++) {
      var range = document.createRange();
      range.setStart(node, startIdx + i);
      range.setEnd(node, startIdx + i + 1);
      rects.push(range.getBoundingClientRect());
    }
    for (var j = 0; j < rects.length; j++) {
      var w = j < rects.length - 1 ? rects[j + 1].left - rects[j].left : rects[j].right - rects[j].left;
      widths.push(w > 0 ? w : 0);
    }
    return widths;
  }

  function buildReelHtml(scoreStr, widths) {
    var html = '<span class="review-reel" aria-hidden="true">';
    var digitOrder = 0;
    for (var i = 0; i < scoreStr.length; i++) {
      var ch = scoreStr[i];
      var wStyle = widths && widths[i] ? ' style="width:' + widths[i].toFixed(3) + 'px"' : '';
      if (ch === '.') {
        html += '<span class="review-reel__dot"' + wStyle + '>.</span>';
      } else if (ch >= '0' && ch <= '9') {
        var target = parseInt(ch, 10);
        var cycles = 2 + (digitOrder > 0 ? 1 : 0);
        var items = '';
        for (var c = 0; c < cycles; c++) {
          for (var d = 0; d <= 9; d++) {
            items += '<span>' + d + '</span>';
          }
        }
        for (var d2 = 0; d2 <= target; d2++) {
          items += '<span>' + d2 + '</span>';
        }
        var endIdx = cycles * 10 + target;
        var delay = digitOrder * (isStillPage ? 110 : 90);
        var duration = (isStillPage ? 1150 : 900) + digitOrder * (isStillPage ? 300 : 250);
        html += '<span class="review-reel__win"' + wStyle + '><span class="review-reel__strip" data-end="' +
          endIdx + '" data-delay="' + delay + '" data-dur="' + duration + '">' +
          items + '</span></span>';
        digitOrder++;
      } else {
        html += '<span class="review-reel__dot"' + wStyle + '>' + escapeHtml(ch) + '</span>';
      }
    }
    html += '</span>';
    return html;
  }

  function animateCard(card, startDelay) {
    if (card.dataset.scoreAnimated === 'true') return;
    card.dataset.scoreAnimated = 'true';

    var scoreEl = card.querySelector('.review__score');
    var holesEl = card.querySelector('.review-holes');
    if (!scoreEl && !holesEl) return;

    var timers = [];
    var finished = false;
    var originalScoreHtml = scoreEl ? scoreEl.innerHTML : '';

    function cleanup() {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      timers = [];
      if (scoreEl) {
        scoreEl.innerHTML = originalScoreHtml;
      }
      if (holesEl) {
        holesEl.classList.remove('is-punching');
        holesEl.style.removeProperty('--punch-start');
      }
    }

    var scoreDelay = startDelay || 0;
    var maxReelEnd = 0;

    if (scoreEl) {
      var unitEl = scoreEl.querySelector('small');
      var unitHtml = unitEl ? unitEl.outerHTML : '';
      var rawText = '';
      for (var n = 0; n < scoreEl.childNodes.length; n++) {
        var node = scoreEl.childNodes[n];
        if (node.nodeType === Node.TEXT_NODE) {
          rawText += node.textContent;
        }
      }
      var scoreStr = rawText.trim();
      if (scoreStr && /\d/.test(scoreStr)) {
        var widths = measureAdvances(scoreEl, scoreStr);
        scoreEl.innerHTML =
          '<span class="review__score-sr">' + escapeHtml(scoreStr) + '</span>' +
          buildReelHtml(scoreStr, widths) +
          unitHtml;

        var strips = scoreEl.querySelectorAll('.review-reel__strip');
        strips.forEach(function (strip) {
          var endIdx = parseInt(strip.dataset.end, 10);
          var dDelay = parseInt(strip.dataset.delay, 10);
          var dur = parseInt(strip.dataset.dur, 10);
          var totalWait = scoreDelay + dDelay;
          if (totalWait + dur > maxReelEnd) maxReelEnd = totalWait + dur;

          strip.style.transform = 'translateY(0em)';
          timers.push(setTimeout(function () {
            if (finished) return;
            strip.classList.add('is-blur');
            strip.style.transition = 'transform ' + dur + 'ms ' + EASE;
            strip.style.transform = 'translateY(-' + (endIdx * REEL_UNIT_EM).toFixed(3) + 'em)';
            timers.push(setTimeout(function () {
              if (finished) return;
              strip.classList.remove('is-blur');
            }, Math.round(dur * 0.66)));
          }, totalWait));
        });
      }
    }

    var punchFinish = maxReelEnd;
    if (holesEl) {
      var punched = holesEl.querySelectorAll('.is-punched');
      if (punched.length) {
        punched.forEach(function (hole, hIdx) {
          hole.style.setProperty('--h', String(hIdx));
        });
        // Start punching just as the odometer settles into place
        var punchStart = maxReelEnd ? Math.round(maxReelEnd * 0.85) : scoreDelay;
        holesEl.style.setProperty('--punch-start', punchStart + 'ms');
        holesEl.classList.add('is-punching');
        punchFinish = punchStart + punched.length * 42 + 300;
      }
    }

    var doneAt = Math.max(maxReelEnd + 140, punchFinish + 60);
    if (doneAt > 0) {
      timers.push(setTimeout(cleanup, doneAt));
      activeCleanups.push(cleanup);
    }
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

  function start() {
    cards.forEach(function (card) {
      if (!card.querySelector('.review__score') && !card.querySelector('.review-holes .is-punched')) {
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
  }

  var started = false;
  function startOnce() {
    if (started) return;
    started = true;
    start();
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(startOnce);
    setTimeout(startOnce, 250);
  } else {
    startOnce();
  }
})();
