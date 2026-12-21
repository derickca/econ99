// Progressive enhancement on Start (/):
// 1. Starter questions (pre-opens Question 1, shows direct multi-paragraph answers + matching Explore models).
// 2. Interactive "Flip the rules of capitalism" explorer linking straight into Explore.
(function () {
  var dataEl = document.getElementById('start-data');
  if (!dataEl) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent);
  } catch (err) {
    console.error('start-data parse failed:', err && err.name);
    return;
  }

  var presetById = {};
  payload.presets.forEach(function (p) { presetById[p.id] = p; });

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 1. Starter questions (pre-open Question 0)
  var resultBox = document.getElementById('question-result');
  var qBtns = Array.prototype.slice.call(document.querySelectorAll('[data-question-idx]'));
  var activeQ = 0;
  var activePick = payload.questions[0] ? payload.questions[0].picks[0] : null;

  function renderQuestion() {
    if (!resultBox) return;
    qBtns.forEach(function (btn) {
      var idx = Number(btn.getAttribute('data-question-idx'));
      btn.setAttribute('aria-pressed', idx === activeQ ? 'true' : 'false');
    });

    if (activeQ < 0 || !payload.questions[activeQ]) {
      resultBox.classList.add('hidden');
      resultBox.innerHTML = '';
      return;
    }

    var q = payload.questions[activeQ];
    var answerHtml = (q.paragraphs || []).map(function (para) {
      return '<p>' + esc(para) + '</p>';
    }).join('');

    var bulletsHtml = (q.bullets && q.bullets.length)
      ? '<ul class="answer-list">' + q.bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>'
      : '';

    var pills = q.picks.map(function (pid) {
      var m = presetById[pid];
      if (!m) return '';
      var pressed = activePick === pid ? 'true' : 'false';
      return '<button type="button" class="chip" data-pick-model="' + esc(pid) + '" aria-pressed="' + pressed + '">' + esc(m.title) + '</button>';
    }).join('');

    var detailHtml = '';
    if (activePick && presetById[activePick]) {
      var m = presetById[activePick];
      detailHtml =
        '<div class="question-detail">' +
          '<h3>' + esc(m.title) + '</h3>' +
          '<p>' + esc(m.tagline) + '</p>' +
          '<div class="action-row">' +
            '<a class="btn primary" href="/explore/?left=capitalism&amp;right=' + esc(m.id) + '">Compare vs. Capitalism →</a>' +
            '<a class="card-link" href="/cases/?model=' + esc(m.id) + '">See real stories →</a>' +
          '</div>' +
        '</div>';
    }

    resultBox.innerHTML =
      '<p class="fact-label">' + esc(q.label) + '</p>' +
      answerHtml +
      bulletsHtml +
      '<p class="muted">Explore a model that tries this:</p>' +
      '<div class="chips" role="group" aria-label="Matching models">' + pills + '</div>' +
      detailHtml;

    resultBox.classList.remove('hidden');

    Array.prototype.slice.call(resultBox.querySelectorAll('[data-pick-model]')).forEach(function (mb) {
      mb.addEventListener('click', function () {
        var pid = mb.getAttribute('data-pick-model');
        activePick = activePick === pid ? null : pid;
        renderQuestion();
      });
    });
  }

  qBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var idx = Number(btn.getAttribute('data-question-idx'));
      activeQ = idx;
      activePick = payload.questions[idx].picks[0] || null;
      renderQuestion();
      if (window.innerWidth < 760 && resultBox) {
        resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });

  renderQuestion();

  // 2. Interactive "Flip the rules of capitalism"
  var ruleBtns = Array.prototype.slice.call(document.querySelectorAll('[data-rule-flip]'));
  var ruleResult = document.getElementById('rule-flip-result');
  var flipped = {};

  function matchesRule(m, rule) {
    if (m.id === 'capitalism') return false;
    if (rule === 'ownership') return m.blocks.ownership !== 'private' || m.blocks.land !== 'private';
    if (rule === 'decisions') return m.blocks.prices !== 'markets';
    if (rule === 'work') return m.blocks.ownership === 'workers' || m.blocks.care === 'dividend' || m.blocks.care === 'mutual' || m.id === 'care-centered';
    if (rule === 'growth') return m.id === 'ecological-limits' || m.id === 'shared-commons' || m.id === 'care-centered';
    return false;
  }

  function renderRuleFlip() {
    if (!ruleResult) return;
    var activeRules = Object.keys(flipped).filter(function (k) { return flipped[k]; });
    ruleBtns.forEach(function (btn) {
      var r = btn.getAttribute('data-rule-flip');
      var on = Boolean(flipped[r]);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var badge = btn.querySelector('[data-rule-state]');
      if (badge) badge.textContent = on ? 'Changed' : 'Standard';
    });

    if (!activeRules.length) {
      ruleResult.classList.add('hidden');
      ruleResult.innerHTML = '';
      return;
    }

    var matches = payload.presets.filter(function (m) {
      return activeRules.every(function (r) { return matchesRule(m, r); });
    });

    var ruleFlips = payload.ruleFlips || {};
    var labels = { ownership: 'Ownership', decisions: 'Decisions', work: 'Work', growth: 'Growth' };
    var chosen = activeRules.map(function (r) { return labels[r]; }).join(' + ');

    var examplesHtml = '';
    if (activeRules.length === 1 && ruleFlips[activeRules[0]]) {
      var rf = ruleFlips[activeRules[0]];
      examplesHtml =
        '<p>' + esc(rf.intro) + '</p>' +
        '<ul class="answer-list">' +
          (rf.bullets || []).map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') +
        '</ul>';
    } else if (activeRules.length > 1) {
      examplesHtml =
        '<ul class="answer-list">' +
          activeRules.map(function (r) {
            var rf = ruleFlips[r];
            return rf ? '<li><strong>' + esc(rf.label) + ':</strong> ' + esc(rf.intro) + '</li>' : '';
          }).join('') +
        '</ul>';
    }

    if (!matches.length) {
      ruleResult.innerHTML =
        '<p class="fact-label">Changed: ' + esc(chosen) + '</p>' +
        examplesHtml +
        '<p>No single built-in model flips all of those at once.</p>' +
        '<p>Build that exact mix yourself in <a class="card-link" href="/explore/">Explore →</a></p>';
    } else {
      ruleResult.innerHTML =
        '<p class="fact-label">What changes when you flip ' + esc(chosen) + '</p>' +
        examplesHtml +
        '<p class="muted">Compare matching models in Explore (' + matches.length + ' matching):</p>' +
        '<div class="story-row">' +
        matches.map(function (m) {
          return '<a class="btn" href="/explore/?left=capitalism&amp;right=' + esc(m.id) + '">' + esc(m.title) + ' →</a>';
        }).join('') +
        '</div>';
    }
    ruleResult.classList.remove('hidden');
  }

  ruleBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var r = btn.getAttribute('data-rule-flip');
      flipped[r] = !flipped[r];
      renderRuleFlip();
    });
  });
})();
