// Progressive enhancement on Start (/):
// Starter questions (pre-opens Question 1, shows direct answers, examples, and matching Explore models).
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

  // Starter questions (pre-open Question 0)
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
})();
