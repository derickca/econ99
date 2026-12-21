// Progressive enhancement on Quiz (/quiz/):
// 7-question fair economic instincts quiz with randomized option order
// and private in-browser scoring linking directly to Explore and Stories.
(function () {
  var dataEl = document.getElementById('quiz-data');
  var root = document.getElementById('quiz-app');
  if (!dataEl || !root) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent);
  } catch (err) {
    console.error('quiz-data parse failed:', err && err.name);
    return;
  }

  var presetById = {};
  payload.presets.forEach(function (p) { presetById[p.id] = p; });
  var blockById = {};
  var optByBlock = {};
  payload.blocks.forEach(function (b) {
    blockById[b.id] = b;
    optByBlock[b.id] = {};
    b.options.forEach(function (o) { optByBlock[b.id][o.id] = o; });
  });

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  // Shuffle option display order once per session so no model always sits first
  var orderByQ = {};
  function resetOrders() {
    payload.questions.forEach(function (q) {
      orderByQ[q.id] = shuffle(q.options);
    });
  }
  resetOrders();

  var step = 0;
  var answers = {};

  function rankModels() {
    var scores = {};
    payload.presets.forEach(function (p) {
      if (p.inQuiz) scores[p.id] = 0;
    });
    payload.questions.forEach(function (q) {
      var pickId = answers[q.id];
      if (!pickId) return;
      var opt = null;
      for (var i = 0; i < q.options.length; i++) {
        if (q.options[i].id === pickId) { opt = q.options[i]; break; }
      }
      if (!opt || !opt.weights) return;
      Object.keys(opt.weights).forEach(function (mid) {
        if (scores[mid] !== undefined) scores[mid] += opt.weights[mid];
      });
    });
    return Object.keys(scores)
      .map(function (id) { return { id: id, score: scores[id], model: presetById[id] }; })
      .sort(function (a, b) { return b.score - a.score; });
  }

  function renderResult() {
    var ranked = rankModels();
    var top = ranked[0].model;
    var runners = ranked.slice(1, 3).map(function (r) { return r.model; });

    var exploreHref = top.id === 'capitalism'
      ? '/explore/?left=capitalism&right=democratic-socialism'
      : '/explore/?left=capitalism&right=' + encodeURIComponent(top.id);
    var exploreLabel = top.id === 'capitalism'
      ? 'Compare Capitalism vs. Democratic Socialism →'
      : 'Compare ' + top.short + ' vs. Capitalism →';

    var badgesHtml = payload.blocks.map(function (blk) {
      var opt = optByBlock[blk.id][top.blocks[blk.id]];
      return '<div class="quiz-block-chip"><strong>' + esc(blk.label) + ':</strong> ' + esc(opt ? opt.label : '') + '</div>';
    }).join('');

    var runnerHtml = runners.map(function (m) {
      var href = m.id === 'capitalism'
        ? '/explore/?left=capitalism&right=democratic-socialism'
        : '/explore/?left=capitalism&right=' + encodeURIComponent(m.id);
      return '<article class="card">' +
        '<div>' +
          '<h3>' + esc(m.title) + '</h3>' +
          '<p>' + esc(m.tagline) + '</p>' +
        '</div>' +
        '<div class="card-foot">' +
          '<a class="card-link" href="' + href + '">Compare in Explore →</a>' +
          '<a class="card-link" href="/cases/?model=' + encodeURIComponent(m.id) + '">Stories →</a>' +
        '</div>' +
      '</article>';
    }).join('');

    root.innerHTML =
      '<section class="question-result quiz-result">' +
        '<p class="fact-label">Closest match to your instincts</p>' +
        '<h2>' + esc(top.title) + '</h2>' +
        '<p class="lede">' + esc(top.tagline) + '</p>' +
        '<p>' + esc(top.quizBlurb) + '</p>' +
        '<div class="quiz-blocks">' + badgesHtml + '</div>' +
        '<div class="action-row">' +
          '<a class="btn primary" href="' + exploreHref + '">' + esc(exploreLabel) + '</a>' +
          '<a class="btn" href="/cases/?model=' + encodeURIComponent(top.id) + '">See real stories →</a>' +
          '<button type="button" class="btn" id="quiz-retake">Retake quiz</button>' +
        '</div>' +
      '</section>' +
      '<section class="group-block">' +
        '<h2>Also close to your picks</h2>' +
        '<div class="grid-2">' + runnerHtml + '</div>' +
      '</section>' +
      '<p class="muted">Scored privately in this browser tab. Nothing is sent or stored.</p>';

    var retakeBtn = document.getElementById('quiz-retake');
    if (retakeBtn) {
      retakeBtn.addEventListener('click', function () {
        answers = {};
        step = 0;
        resetOrders();
        render();
      });
    }
  }

  function renderQuestion() {
    var total = payload.questions.length;
    var q = payload.questions[step];
    var opts = orderByQ[q.id] || q.options;
    var picked = answers[q.id] || null;
    var pct = Math.round(((step + 1) / total) * 100);

    var optsHtml = opts.map(function (o) {
      var pressed = picked === o.id ? 'true' : 'false';
      return '<button type="button" class="quiz-option" data-quiz-pick="' + esc(o.id) + '" aria-pressed="' + pressed + '">' +
        '<span>' + esc(o.text) + '</span>' +
      '</button>';
    }).join('');

    root.innerHTML =
      '<div class="panel quiz-card">' +
        '<div class="quiz-progress-head">' +
          '<span class="fact-label">Question ' + (step + 1) + ' of ' + total + '</span>' +
          '<span class="muted">Private to this tab</span>' +
        '</div>' +
        '<div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
        '<h2 class="quiz-prompt">' + esc(q.prompt) + '</h2>' +
        '<div class="quiz-options" role="group" aria-label="' + esc(q.prompt) + '">' + optsHtml + '</div>' +
        '<div class="action-row">' +
          (step > 0 ? '<button type="button" class="btn" id="quiz-back">← Back</button>' : '') +
          (picked ? '<button type="button" class="btn primary" id="quiz-next">' + (step === total - 1 ? 'See my match →' : 'Next →') + '</button>' : '') +
        '</div>' +
      '</div>';

    Array.prototype.slice.call(root.querySelectorAll('[data-quiz-pick]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        answers[q.id] = btn.getAttribute('data-quiz-pick');
        if (step < total - 1) {
          step++;
        } else {
          step = total;
        }
        render();
      });
    });

    var backBtn = document.getElementById('quiz-back');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        if (step > 0) { step--; render(); }
      });
    }

    var nextBtn = document.getElementById('quiz-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        step++;
        render();
      });
    }
  }

  function render() {
    if (step >= payload.questions.length) renderResult();
    else renderQuestion();
  }

  render();
})();
