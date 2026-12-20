// Progressive enhancement on the Start page (/):
// Clicking any everyday question reveals matching families inside the result box,
// and clicking a family expands its plain-English summary and link inside the same box.
(function () {
  var dataEl = document.getElementById('start-data');
  var resultBox = document.getElementById('question-result');
  if (!dataEl || !resultBox) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent);
  } catch (err) {
    console.error('start-data parse failed:', err && err.name);
    return;
  }

  var famById = {};
  payload.families.forEach(function (f) { famById[f.id] = f; });

  var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-question-idx]'));
  var activeQ = -1;
  var activeFam = null;

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderResult() {
    buttons.forEach(function (btn) {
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

    var detailHtml = '';
    if (activeFam && famById[activeFam]) {
      var f = famById[activeFam];
      detailHtml =
        '<div class="question-detail">' +
          '<p class="meta-line">' + esc(f.modelCount + ' models · ' + f.caseCount + ' real-world cases') + '</p>' +
          '<h3>' + esc(f.title) + '</h3>' +
          '<p>' + esc(f.oneLine) + '</p>' +
          '<p class="quote-bar">' + esc(f.example) + '</p>' +
          '<p><a class="btn primary" href="/family/' + esc(f.id) + '/">Open ' + esc(f.short) + ' →</a></p>' +
        '</div>';
    }

    resultBox.innerHTML =
      '<p class="fact-label">' + esc(q.label) + '</p>' +
      '<p>' + esc(q.note) + '</p>' +
      '<p class="muted">Select a matching family to preview it inside this box:</p>' +
      '<div class="chips" role="group" aria-label="Matching families">' + pills + '</div>' +
      detailHtml;

    resultBox.classList.remove('hidden');

    var famBtns = Array.prototype.slice.call(resultBox.querySelectorAll('[data-pick-fam]'));
    famBtns.forEach(function (fb) {
      fb.addEventListener('click', function () {
        var fid = fb.getAttribute('data-pick-fam');
        activeFam = activeFam === fid ? null : fid;
        renderResult();
      });
    });
  }

  buttons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var idx = Number(btn.getAttribute('data-question-idx'));
      if (activeQ === idx) {
        activeQ = -1;
        activeFam = null;
      } else {
        activeQ = idx;
        activeFam = payload.questions[idx].picks[0] || null;
      }
      renderResult();
    });
  });
})();
