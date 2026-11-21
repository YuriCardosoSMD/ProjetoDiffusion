(function () {
  'use strict';

  /* ================= Filtro por habilidade ================= */
  var filterButtons = document.querySelectorAll('[data-filter-skill]');
  var cards = document.querySelectorAll('.activity-card');
  var emptyMsg = document.getElementById('empty-msg');
  var filterInfo = document.getElementById('filter-info');
  var skillNames = { all: 'todas as habilidades', reading: 'Reading', writing: 'Writing', speaking: 'Speaking', listening: 'Listening' };

  function filterSkill(skill) {
    var visible = 0;
    filterButtons.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-filter-skill') === skill);
    });
    cards.forEach(function (card) {
      var match = skill === 'all' || card.getAttribute('data-skill') === skill;
      card.classList.toggle('hidden', !match);
      if (match) visible++;
    });
    emptyMsg.style.display = visible === 0 ? 'block' : 'none';
    filterInfo.textContent = 'Exibindo ' + visible + ' de ' + cards.length + ' atividades — ' + skillNames[skill] + '.';
  }
  filterButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { filterSkill(btn.getAttribute('data-filter-skill')); });
  });
  filterSkill('all');

  /* ================= Armazenamento local ================= */
  var code = 'anon';
  try { code = localStorage.getItem('diffusion_saved_student_id') || 'anon'; } catch (e) {}
  var PREFIX = 'diffusion_1A_' + code + '_';
  function load(id) {
    try { var r = localStorage.getItem(PREFIX + id); return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }
  function save(id, obj) {
    try { localStorage.setItem(PREFIX + id, JSON.stringify(obj)); } catch (e) {}
  }

  /* ================= Leitura de voz (áudio) ================= */
  var ttsOk = ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window);
  if (!ttsOk) {
    document.querySelectorAll('.tts-note').forEach(function (n) { n.hidden = false; });
    document.querySelectorAll('.listen-btn').forEach(function (b) { b.disabled = true; });
  }
  function say(text) {
    if (!ttsOk) return;
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.listen-btn') : null;
    if (b) say(b.getAttribute('data-say'));
  });

  /* ================= Atividades ================= */
  function norm(t, cs) {
    t = (t || '').replace(/[\u2018\u2019`\u00B4]/g, "'").replace(/\s+/g, ' ').trim().replace(/\.$/, '');
    return cs ? t : t.toLowerCase();
  }
  function getVal(el) {
    var t = el.getAttribute('data-type');
    if (t === 'radio') { var c = el.querySelector('input:checked'); return c ? c.value : ''; }
    if (t === 'stress') { return el.getAttribute('data-value') || ''; }
    return el.value || '';
  }
  function setVal(el, v) {
    var t = el.getAttribute('data-type');
    if (t === 'radio') {
      el.querySelectorAll('input').forEach(function (r) { r.checked = (r.value === v); });
    } else if (t === 'stress') {
      el.setAttribute('data-value', v);
      el.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('sel', c.getAttribute('data-idx') === v); });
    } else { el.value = v; }
  }

  document.querySelectorAll('.activity-panel').forEach(function (panel) {
    var id = panel.getAttribute('data-activity');
    var mode = panel.getAttribute('data-mode');
    var card = panel.closest('.activity-card');
    var statusTag = card.querySelector('.status-tag');
    var toggleBtn = card.querySelector('.toggle-btn');
    var submitBtn = panel.querySelector('.submit-act');
    var resultBox = panel.querySelector('.result-box');
    var qs = panel.querySelectorAll('.q');
    var checks = panel.querySelectorAll('.chk input');
    var locked = false;
    var done = false;

    function refreshToggle() {
      var open = card.classList.contains('open');
      toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggleBtn.textContent = open ? 'Fechar atividade' : (done ? 'Ver atividade' : 'Abrir atividade');
      toggleBtn.className = 'btn-action toggle-btn ' + (done && !open ? 'btn-secondary' : 'btn-primary');
    }
    toggleBtn.addEventListener('click', function () {
      card.classList.toggle('open');
      refreshToggle();
    });

    panel.addEventListener('click', function (e) {
      var chip = e.target.classList && e.target.classList.contains('chip') ? e.target : null;
      if (!chip || locked) return;
      setVal(chip.parentNode, chip.getAttribute('data-idx'));
    });

    function lock() {
      locked = true;
      panel.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = true; });
      panel.querySelectorAll('.stress').forEach(function (el) { el.classList.add('locked'); });
      submitBtn.disabled = true;
    }

    function grade() {
      var ok = 0;
      qs.forEach(function (q) {
        var cs = q.getAttribute('data-cs') === '1';
        var answers = q.getAttribute('data-ans').split('|').map(function (a) { return norm(a, cs); });
        var user = norm(getVal(q), cs);
        var good = answers.indexOf(user) > -1;
        if (good) ok++;
        q.classList.add(good ? 'q-ok' : 'q-bad');
        var fb = document.createElement('span');
        fb.className = 'fb ' + (good ? 'fb-ok' : 'fb-bad');
        var show = q.getAttribute('data-show') || q.getAttribute('data-ans').split('|')[0];
        fb.textContent = good ? '\u2714' : '\u2718 ' + show;
        q.parentNode.insertBefore(fb, q.nextSibling);
      });
      resultBox.textContent = 'Resultado: ' + ok + ' de ' + qs.length + ' acertos. As respostas corretas aparecem ao lado das marcadas com \u2718.';
      resultBox.hidden = false;
      var after = panel.querySelector('.after-submit');
      if (after) after.hidden = false;
      statusTag.textContent = 'Status: Concluída (' + ok + '/' + qs.length + ' acertos)';
      statusTag.classList.add('tag-status-done');
      return ok;
    }

    function finish(state) {
      done = true;
      if (mode === 'graded') {
        grade();
      } else if (mode === 'open') {
        resultBox.textContent = 'Resposta enviada! Seu texto foi registrado e está aguardando a correção e os comentários do professor.';
        resultBox.hidden = false;
        statusTag.textContent = 'Status: Aguardando correção';
        statusTag.classList.add('tag-status-done');
      } else {
        resultBox.textContent = 'Prática registrada. Seu professor vai conferir na próxima aula.';
        resultBox.hidden = false;
        statusTag.textContent = 'Status: Praticada (autoavaliação)';
        statusTag.classList.add('tag-status-done');
      }
      lock();
      refreshToggle();
    }

    submitBtn.addEventListener('click', function () {
      if (mode === 'open') {
        var empty = Array.prototype.some.call(qs, function (q) { return !getVal(q).trim(); });
        if (empty) {
          window.alert('Escreva sua mini-apresentação antes de enviar.');
          return;
        }
      }
      if (mode === 'graded' || mode === 'open') {
        if (!window.confirm('Envio único: depois de enviar, você não poderá alterar as respostas. Deseja enviar?')) return;
      }
      var state = {
        done: true,
        vals: Array.prototype.map.call(qs, getVal),
        checks: Array.prototype.map.call(checks, function (c) { return c.checked; })
      };
      save(id, state);
      finish(state);
    });

    var saved = load(id);
    if (saved && saved.done) {
      qs.forEach(function (q, i) { setVal(q, (saved.vals && saved.vals[i]) || ''); });
      checks.forEach(function (c, i) { c.checked = !!(saved.checks && saved.checks[i]); });
      finish(saved);
    } else {
      refreshToggle();
    }
  });

  document.getElementById('reset-all').addEventListener('click', function () {
    if (!window.confirm('Apagar todas as respostas salvas desta página (modo de teste)?')) return;
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf(PREFIX) === 0) localStorage.removeItem(k); });
    } catch (e) {}
    window.location.reload();
  });
})();