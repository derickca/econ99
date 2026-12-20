// Progressive enhancement on Start (/):
// 1. Starter questions (pre-opens Question 1, shows matching families + real-world stories inline).
// 2. Interactive "Flip the rules of standard capitalism" explorer.
// 3. "Surprise me" story launcher.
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

  var famById = {};
  payload.families.forEach(function (f) { famById[f.id] = f; });
  var caseBySlug = {};
  payload.cases.forEach(function (c) { caseBySlug[c.slug] = c; });

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 1. Starter questions (pre-open Question 0 for immediate value)
  var resultBox = document.getElementById('question-result');
  var qBtns = Array.prototype.slice.call(document.querySelectorAll('[data-question-idx]'));
  var activeQ = 0;
  var activeFam = payload.questions[0] ? payload.questions[0].picks[0] : null;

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
    var pills = q.picks.map(function (fid) {
      var f = famById[fid];
      if (!f) return '';
      var pressed = activeFam === fid ? 'true' : 'false';
      return '<button type="button" class="chip" data-pick-fam="' + esc(fid) + '" aria-pressed="' + pressed + '">' + esc(f.title) + '</button>';
    }).join('');

    var storyLinks = (q.cases || []).map(function (slug) {
      var c = caseBySlug[slug];
      if (!c) return '';
      return '<a class="story-pill" href="/case/' + esc(c.slug) + '/">' + esc(c.title) + '</a>';
    }).join('');

    var detailHtml = '';
    if (activeFam && famById[activeFam]) {
      var f = famById[activeFam];
      detailHtml =
        '<div class="question-detail">' +
          '<h3>' + esc(f.title) + '</h3>' +
          '<p>' + esc(f.oneLine) + '</p>' +
          '<p class="quote-bar">' + esc(f.example) + '</p>' +
          '<div class="action-row">' +
            '<a class="btn" href="/family/' + esc(f.id) + '/">Open ' + esc(f.short) + ' →</a>' +
            '<a class="card-link" href="/map/?pick=' + esc(f.id) + '">Compare on chart →</a>' +
          '</div>' +
        '</div>';
    }

    resultBox.innerHTML =
      '<p class="fact-label">' + esc(q.label) + '</p>' +
      '<p>' + esc(q.note) + '</p>' +
      (storyLinks ? '<div class="story-row"><span class="muted">Real-world stories:</span> ' + storyLinks + '</div>' : '') +
      '<p class="muted">Tap a family to peek inside:</p>' +
      '<div class="chips" role="group" aria-label="Matching families">' + pills + '</div>' +
      detailHtml;

    resultBox.classList.remove('hidden');

    Array.prototype.slice.call(resultBox.querySelectorAll('[data-pick-fam]')).forEach(function (fb) {
      fb.addEventListener('click', function () {
        var fid = fb.getAttribute('data-pick-fam');
        activeFam = activeFam === fid ? null : fid;
        renderQuestion();
      });
    });
  }

  qBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var idx = Number(btn.getAttribute('data-question-idx'));
      activeQ = idx;
      activeFam = payload.questions[idx].picks[0] || null;
      renderQuestion();
      if (window.innerWidth < 760 && resultBox) {
        resultBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });

  renderQuestion();

  // 2. Interactive "Flip the rules of standard capitalism"
  var ruleBtns = Array.prototype.slice.call(document.querySelectorAll('[data-rule-flip]'));
  var ruleResult = document.getElementById('rule-flip-result');
  var flipped = {};

  function matchesRule(f, rule) {
    if (rule === 'ownership') return f.scores.owners >= 6;
    if (rule === 'decisions') return f.scores.markets >= 6;
    if (rule === 'work') return f.id === 'worker-owned' || f.id === 'care-centered' || f.id === 'open-collaboration' || f.id === 'automated-dividends';
    if (rule === 'growth') return f.scores.limits >= 7;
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

    var matches = payload.families.filter(function (f) {
      return activeRules.every(function (r) { return matchesRule(f, r); });
    });

    var labels = { ownership: 'Ownership', decisions: 'Decisions', work: 'Work', growth: 'Growth' };
    var chosen = activeRules.map(function (r) { return labels[r]; }).join(' + ');

    if (!matches.length) {
      ruleResult.innerHTML =
        '<p class="fact-label">Changed: ' + esc(chosen) + '</p>' +
        '<p>No single family flips all of those at once—real societies usually combine pieces from different families. Try unchecking one rule or open <a href="/map/">Compare</a>.</p>';
    } else {
      ruleResult.innerHTML =
        '<p class="fact-label">Systems that change ' + esc(chosen) + ' (' + matches.length + ' matching)</p>' +
        '<div class="story-row">' +
        matches.map(function (f) {
          return '<a class="btn" href="/family/' + esc(f.id) + '/">' + esc(f.title) + ' →</a>';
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

  // 3. Surprise me story button
  var surpriseBtn = document.getElementById('start-surprise');
  if (surpriseBtn && payload.cases.length) {
    surpriseBtn.addEventListener('click', function () {
      var pick = payload.cases[Math.floor(Math.random() * payload.cases.length)];
      if (pick) window.location.href = '/case/' + pick.slug + '/';
    });
  }
})();
