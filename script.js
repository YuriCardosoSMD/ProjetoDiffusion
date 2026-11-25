(function () {
  'use strict';

  /* ==================== DICIONÁRIO DE OPÇÕES (<select data-opts>) ==================== */
  var OPT_LISTS = {
    'pronouns': ['I', 'You', 'He', 'She', 'It', 'We', 'They'],
    'days': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    'vowels-1a': [
      ['i1', '/\u026A/ (in)'],
      ['i2', '/i/ (me)'],
      ['ae', '/\u00E6/ (cat)'],
      ['e', '/\u025B/ (bed)'],
      ['ei', '/e\u026A/ (cake)'],
      ['ai', '/a\u026A/ (like)']
    ],
    'countries-1b': ['Japan', 'Japanese', 'Canada', 'Canadian', 'Peru', 'Peruvian', 'Brazil', 'Brazilian'],
    'cardinals': ['north', 'east', 'south', 'west'],
    'continents': ['Africa', 'Asia', 'Australia', 'Europe', 'North America', 'South America'],
    'short-answers': [
      'Yes, I am.',
      "No, I'm not.",
      'Yes, he is.',
      "No, he isn't.",
      'Yes, she is.',
      "No, she isn't.",
      'Yes, it is.',
      "No, it isn't.",
      'Yes, they are.',
      "No, they aren't."
    ],
    'sounds-1b': [
      ['ch', '/t\u0283/ (chair)'],
      ['sh', '/\u0283/ (ship)'],
      ['j', '/d\u0292/ (jam)']
    ],
    'possessives': ['my', 'your', 'his', 'her', 'its', 'our', 'their'],
    'classroom-objects': ['board', 'chair', 'computer', 'desk', 'door', 'picture', 'table', 'wall', 'window'],
    'teacher-phrases': [
      'Open your books, please.',
      'Go to page 14.',
      'Look at the board.',
      'Work in pairs.',
      'Turn off your cell phone.',
      'Stand up, please.'
    ],
    'student-phrases': [
      "Sorry I'm late.",
      'Can you repeat that, please?',
      'How do you spell it?',
      'What page is it?',
      "I don't understand.",
      'What\'s "arm\u00E1rio" in English?'
    ],
    'its-choice': ['its', "it's"],
    'alpha-sounds': [
      ['ei', '/e\u026A/ (A, train)'],
      ['i', '/i/ (B, tree)'],
      ['e', '/\u025B/ (F, egg)'],
      ['ai', '/a\u026A/ (I, bike)'],
      ['ou', '/o\u028A/ (O, phone)'],
      ['u', '/u/ (Q, boot)'],
      ['ar', '/\u0251r/ (R, car)']
    ]
  };

  function populateSelectOptions() {
    document.querySelectorAll('select[data-opts]').forEach(function (sel) {
      var list = OPT_LISTS[sel.getAttribute('data-opts')];
      if (!list) return;
      sel.innerHTML = '';
      var placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '\u2014';
      sel.appendChild(placeholder);
      list.forEach(function (item) {
        var opt = document.createElement('option');
        opt.setAttribute('lang', 'en');
        if (Array.isArray(item)) {
          opt.value = item[0];
          opt.textContent = item[1];
        } else {
          opt.value = item;
          opt.textContent = item;
        }
        sel.appendChild(opt);
      });
    });

    // Marcar lang="en" também nas <option> não vazias estáticas (ex.: 1C.10 Parte A)
    document.querySelectorAll('.activity-panel select option').forEach(function (opt) {
      if (opt.value && !opt.getAttribute('lang')) {
        opt.setAttribute('lang', 'en');
      }
    });
  }


  /* ==================== RÓTULOS ACESSÍVEIS DESCRITIVOS (.q) ==================== */
  function extractCleanContext(containerEl, targetQ) {
    if (!containerEl) return '';
    var parts = [];
    function walk(node) {
      if (node === targetQ) {
        parts.push('___');
        return;
      }
      if (node.nodeType === 3) {
        parts.push(node.textContent);
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.classList && (node.classList.contains('listen-btn') || node.classList.contains('fb'))) {
        return;
      }
      if (node.classList && node.classList.contains('q') && node !== targetQ) {
        parts.push('___');
        return;
      }
      for (var i = 0; i < node.children.length; i++) {
        walk(node.children[i]);
      }
    }
    walk(containerEl);
    var text = parts.join(' ').replace(/\s+/g, ' ').trim();
    if (text.length > 90) {
      text = text.slice(0, 87).trim() + '...';
    }
    return text;
  }

  function assignDescriptiveAriaLabels() {
    var usedLabels = {};
    document.querySelectorAll('.activity-panel').forEach(function (panel) {
      var rawAct = panel.getAttribute('data-activity') || '';
      var actLabel = rawAct.replace('-', '.');

      panel.querySelectorAll('.ex').forEach(function (exEl, exIdx) {
        var titleEl = exEl.querySelector('.ex-title');
        var partLabel = titleEl ? titleEl.textContent.replace(/\s+/g, ' ').trim() : ('Parte ' + (exIdx + 1));
        var exQs = exEl.querySelectorAll('.q');

        exQs.forEach(function (q, qIdx) {
          var existing = q.getAttribute('aria-label');
          var qType = q.getAttribute('data-type');
          if (qType === 'radio' || qType === 'stress' || qType === 'multi') {
            if (!q.getAttribute('role')) q.setAttribute('role', 'group');
          }

          if (existing && existing !== 'resposta') {
            // Preserva rótulos já específicos (ex.: "País da Hana", "First name"), garantindo unicidade por atividade
            var prefixed = actLabel + ' \u2014 ' + existing;
            if (!usedLabels[prefixed]) {
              q.setAttribute('aria-label', prefixed);
              usedLabels[prefixed] = 1;
              return;
            }
          }

          var row = q.closest ? (q.closest('li') || q.closest('tr') || q.closest('.word-row') || q.closest('.sent-row')) : null;
          var ctx = extractCleanContext(row, q);
          if ((qType === 'stress' || qType === 'multi') && (!ctx || ctx === '___')) {
            ctx = Array.prototype.map.call(q.querySelectorAll('.chip'), function (c) {
              return c.textContent.trim();
            }).join(' ');
          }

          var label = actLabel + ' ' + partLabel + ', quest\u00E3o ' + (qIdx + 1);
          if (ctx) {
            label += ': ' + ctx;
          }
          if (usedLabels[label]) {
            usedLabels[label]++;
            label += ' (item ' + usedLabels[label] + ')';
          } else {
            usedLabels[label] = 1;
          }
          q.setAttribute('aria-label', label);
        });
      });
    });
  }


  /* ==================== SESSÃO (ALUNO E PROFESSOR) & ARMAZENAMENTO (v2) ==================== */
  var MIGRATION_KEY = 'diffusion_v2_migrated';
  var STORAGE_KEY = 'diffusion_v2_student_id';
  var TEACHER_STORAGE_KEY = 'diffusion_v2_teacher_email';
  var TEST_TEACHER_EMAIL = 'professor@diffusion.dev';

  // TODO(backend): buscar diretório real de alunos e perfis autenticados via API
  var STUDENT_DIRECTORY = {
    'ALU-104': 'Lucas Almeida'
  };

  function migrateLegacyStorage() {
    try {
      if (localStorage.getItem(MIGRATION_KEY) === '1') return;
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('diffusion_') === 0 && k.indexOf('diffusion_v2_') !== 0) {
          localStorage.removeItem(k);
        }
      });
      localStorage.setItem(MIGRATION_KEY, '1');
    } catch (e) {}
  }

  function getStudentCode() {
    try {
      var val = localStorage.getItem(STORAGE_KEY);
      return val ? val.trim().toUpperCase() : '';
    } catch (e) {
      return '';
    }
  }

  function hasStudentSession() {
    return !!getStudentCode();
  }

  function getTeacherEmail() {
    try {
      var val = localStorage.getItem(TEACHER_STORAGE_KEY);
      return val ? val.trim().toLowerCase() : '';
    } catch (e) {
      return '';
    }
  }

  function hasTeacherSession() {
    return getTeacherEmail() === TEST_TEACHER_EMAIL;
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function updateGlobalHeader(canonicalRoute) {
    var globalHeader = document.getElementById('global-header');
    var roleBadge = document.getElementById('global-role-badge');
    var sessionBox = document.getElementById('global-session');
    var homeLink = globalHeader ? globalHeader.querySelector('.brand-home-link') : null;
    if (!globalHeader || !sessionBox) return;

    if (canonicalRoute === '#/login') {
      globalHeader.hidden = true;
      return;
    }

    globalHeader.hidden = false;
    sessionBox.innerHTML = '';

    if (canonicalRoute === '#/professor') {
      if (roleBadge) roleBadge.textContent = '\u00C1rea do Professor';
      if (homeLink) homeLink.href = '#/professor';
      sessionBox.appendChild(document.createTextNode('Professor: '));
      var strongTeacher = document.createElement('strong');
      strongTeacher.textContent = getTeacherEmail();
      sessionBox.appendChild(strongTeacher);
      sessionBox.appendChild(document.createTextNode(' '));
      var logoutT = document.createElement('a');
      logoutT.href = '#/login';
      logoutT.className = 'logout-link';
      logoutT.textContent = 'Sair';
      sessionBox.appendChild(logoutT);
      return;
    }

    if (roleBadge) roleBadge.textContent = '\u00C1rea do Aluno';
    if (homeLink) homeLink.href = '#/unidades';

    var code = getStudentCode();
    if (!code) return;

    var knownName = STUDENT_DIRECTORY[code];
    if (knownName) {
      sessionBox.appendChild(document.createTextNode('Aluno: '));
      var strongName = document.createElement('strong');
      strongName.textContent = knownName;
      sessionBox.appendChild(strongName);
      sessionBox.appendChild(document.createTextNode(' | C\u00F3digo: '));
    } else {
      sessionBox.appendChild(document.createTextNode('C\u00F3digo: '));
    }
    var strongCode = document.createElement('strong');
    strongCode.className = 'student-code-display';
    strongCode.textContent = code;
    sessionBox.appendChild(strongCode);
    sessionBox.appendChild(document.createTextNode(' '));

    var logout = document.createElement('a');
    logout.href = '#/login';
    logout.className = 'logout-link';
    logout.textContent = 'Sair';
    sessionBox.appendChild(logout);
  }

  function updateBreadcrumb(canonicalRoute) {
    var nav = document.getElementById('global-breadcrumb');
    var list = document.getElementById('breadcrumb-list');
    if (!nav || !list) return;

    if (canonicalRoute === '#/login') {
      nav.hidden = true;
      list.innerHTML = '';
      return;
    }

    nav.hidden = false;
    list.innerHTML = '';

    var items = [];
    if (canonicalRoute === '#/professor') {
      items.push({ label: 'Painel do Professor', href: null });
    } else if (canonicalRoute === '#/unidades') {
      items.push({ label: 'Unidades', href: null });
    } else if (canonicalRoute === '#/assuntos') {
      items.push({ label: 'Unidades', href: '#/unidades' });
      items.push({ label: 'Unidade 1', href: null });
    } else if (canonicalRoute.indexOf('#/licao/') === 0) {
      var lc = canonicalRoute.slice('#/licao/'.length);
      items.push({ label: 'Unidades', href: '#/unidades' });
      items.push({ label: 'Unidade 1', href: '#/assuntos' });
      items.push({ label: lc, href: null });
    }

    items.forEach(function (item) {
      var li = document.createElement('li');
      if (item.href) {
        var a = document.createElement('a');
        a.href = item.href;
        a.textContent = item.label;
        li.appendChild(a);
      } else {
        var cur = document.createElement('span');
        cur.setAttribute('aria-current', 'page');
        cur.textContent = item.label;
        li.appendChild(cur);
      }
      list.appendChild(li);
    });
  }

  function getLessonPrefixFor(lessonCode, studentCode) {
    return studentCode ? ('diffusion_v2_' + lessonCode + '_' + studentCode + '_') : '';
  }

  function getLessonPrefix(lessonCode) {
    return getLessonPrefixFor(lessonCode, getStudentCode());
  }

  function getDraftPrefix(lessonCode) {
    var code = getStudentCode();
    return code ? ('diffusion_v2_draft_' + lessonCode + '_' + code + '_') : '';
  }

  function getVisitedKey(lessonCode) {
    var code = getStudentCode();
    return code ? ('diffusion_v2_visited_' + lessonCode + '_' + code) : '';
  }

  function loadActivityStateFor(lessonCode, studentCode, activityId) {
    var prefix = getLessonPrefixFor(lessonCode, studentCode);
    if (!prefix) return null;
    try {
      var raw = localStorage.getItem(prefix + activityId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveActivityStateFor(lessonCode, studentCode, activityId, state) {
    var prefix = getLessonPrefixFor(lessonCode, studentCode);
    if (!prefix) return;
    try {
      localStorage.setItem(prefix + activityId, JSON.stringify(state));
    } catch (e) {}
  }

  function loadActivityState(lessonCode, activityId) {
    return loadActivityStateFor(lessonCode, getStudentCode(), activityId);
  }

  function saveActivityState(lessonCode, activityId, state) {
    saveActivityStateFor(lessonCode, getStudentCode(), activityId, state);
  }

  function loadDraftState(lessonCode, activityId) {
    var prefix = getDraftPrefix(lessonCode);
    if (!prefix) return null;
    try {
      var raw = localStorage.getItem(prefix + activityId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveDraftState(lessonCode, activityId, draft) {
    var prefix = getDraftPrefix(lessonCode);
    if (!prefix) return;
    try {
      localStorage.setItem(prefix + activityId, JSON.stringify(draft));
    } catch (e) {}
  }

  function removeDraftState(lessonCode, activityId) {
    var prefix = getDraftPrefix(lessonCode);
    if (!prefix) return;
    try {
      localStorage.removeItem(prefix + activityId);
    } catch (e) {}
  }

  function isDebugMode() {
    var search = (window.location && window.location.search) || '';
    return /[?&]debug=1(?:&|$)/.test(search);
  }

  function applyDebugVisibility() {
    var showReset = isDebugMode();
    document.querySelectorAll('.reset-all').forEach(function (btn) {
      btn.hidden = !showReset;
    });
  }


  /* ==================== FIGURAS ILUSTRATIVAS (<figure class="visual">) ==================== */
  function initVisualFigures() {
    document.querySelectorAll('figure.visual[data-src]').forEach(function (fig) {
      var src = fig.getAttribute('data-src');
      var alt = fig.getAttribute('data-alt') || '';
      var icon = fig.getAttribute('data-icon') || '\uD83D\uDDBC\uFE0F';
      var caption = fig.querySelector('figcaption');

      var ph = document.createElement('div');
      ph.className = 'visual-placeholder';
      var iconSpan = document.createElement('span');
      iconSpan.className = 'visual-placeholder-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = icon;
      ph.appendChild(iconSpan);

      var noteSpan = document.createElement('span');
      noteSpan.className = 'visual-placeholder-note';
      noteSpan.textContent = alt || 'Ilustra\u00E7\u00E3o de apoio';
      ph.appendChild(noteSpan);

      if (caption) {
        fig.insertBefore(ph, caption);
      } else {
        fig.appendChild(ph);
      }

      if (src && typeof window.Image === 'function') {
        var probe = new window.Image();
        probe.onload = function () {
          var img = document.createElement('img');
          img.src = src;
          img.alt = alt;
          if (ph.parentNode === fig) {
            fig.insertBefore(img, ph);
            fig.removeChild(ph);
          }
        };
        probe.onerror = function () {};
        probe.src = src;
      }
    });
  }


  /* ==================== COMPONENTE <dialog> (uiAlert / uiConfirm) ==================== */
  var dialogEl = document.getElementById('app-dialog');
  var dialogTitleEl = document.getElementById('app-dialog-title');
  var dialogMsgEl = document.getElementById('app-dialog-msg');
  var dialogCancelBtn = document.getElementById('app-dialog-cancel');
  var dialogOkBtn = document.getElementById('app-dialog-ok');
  var activeDialogResolver = null;
  var activeDialogMode = 'alert';
  var dialogTriggerEl = null;

  function closeAppDialog(result) {
    if (!dialogEl) return;
    var resolver = activeDialogResolver;
    activeDialogResolver = null;
    try {
      if (typeof dialogEl.close === 'function' && dialogEl.open) {
        dialogEl.close();
      } else {
        dialogEl.removeAttribute('open');
      }
    } catch (e) {
      dialogEl.removeAttribute('open');
    }
    if (dialogTriggerEl && typeof dialogTriggerEl.focus === 'function') {
      try { dialogTriggerEl.focus(); } catch (e) {}
    }
    dialogTriggerEl = null;
    if (resolver) resolver(result);
  }

  function openAppDialog(mode, message) {
    if (!dialogEl) {
      return Promise.resolve(mode === 'alert');
    }
    if (activeDialogResolver) {
      closeAppDialog(false);
    }
    activeDialogMode = mode;
    dialogTriggerEl = document.activeElement || null;
    dialogTitleEl.textContent = mode === 'confirm' ? 'Confirma\u00E7\u00E3o' : 'Aviso';
    dialogMsgEl.textContent = message;
    dialogCancelBtn.hidden = (mode !== 'confirm');
    dialogOkBtn.textContent = mode === 'confirm' ? 'Confirmar' : 'OK';

    return new Promise(function (resolve) {
      activeDialogResolver = resolve;
      try {
        if (typeof dialogEl.showModal === 'function') {
          dialogEl.showModal();
        } else {
          dialogEl.setAttribute('open', '');
        }
      } catch (e) {
        dialogEl.setAttribute('open', '');
      }
      if (typeof dialogOkBtn.focus === 'function') {
        try { dialogOkBtn.focus(); } catch (e) {}
      }
    });
  }

  function uiAlert(msg) {
    return openAppDialog('alert', msg);
  }

  function uiConfirm(msg) {
    return openAppDialog('confirm', msg);
  }

  if (dialogEl) {
    dialogOkBtn.addEventListener('click', function () {
      closeAppDialog(true);
    });
    dialogCancelBtn.addEventListener('click', function () {
      closeAppDialog(false);
    });
    dialogEl.addEventListener('cancel', function (e) {
      e.preventDefault();
      closeAppDialog(activeDialogMode === 'alert');
    });
    dialogEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAppDialog(activeDialogMode === 'alert');
        return;
      }
      if (e.key === 'Tab') {
        var focusables = dialogCancelBtn.hidden ? [dialogOkBtn] : [dialogCancelBtn, dialogOkBtn];
        var idx = focusables.indexOf(document.activeElement);
        if (e.shiftKey) {
          e.preventDefault();
          var prevIdx = idx <= 0 ? focusables.length - 1 : idx - 1;
          focusables[prevIdx].focus();
        } else {
          e.preventDefault();
          var nextIdx = (idx === -1 || idx >= focusables.length - 1) ? 0 : idx + 1;
          focusables[nextIdx].focus();
        }
      }
    });
  }


  /* ==================== LEITURA DE VOZ (TTS) & ÁUDIO GRAVADO ==================== */
  var ttsOk = ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window);
  var speechSynthesis = ttsOk ? window.speechSynthesis : null;
  var SpeechSynthesisUtterance = ttsOk ? window.SpeechSynthesisUtterance : null;
  var enVoice = null;
  var slowAudio = false;
  var currentAudio = null;

  function pickVoice() {
    var vs = speechSynthesis.getVoices();
    enVoice = vs.find(function (v) { return /^en[-_]US/i.test(v.lang); }) ||
              vs.find(function (v) { return /^en/i.test(v.lang); }) || null;
  }
  if (ttsOk) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function stopSpeech() {
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.currentTime = 0;
      } catch (e) {}
      currentAudio = null;
    }
    if (ttsOk) {
      try { speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function say(text, rate) {
    if (!ttsOk || !text) return;
    stopSpeech();
    (text.match(/[^.!?]+[.!?]*/g) || [text]).forEach(function (part) {
      var u = new SpeechSynthesisUtterance(part.trim());
      u.lang = 'en-US';
      if (enVoice) u.voice = enVoice;
      u.rate = rate || 0.85;
      speechSynthesis.speak(u);
    });
  }

  function getSelectedSpeechRate() {
    return slowAudio ? 0.6 : 0.85;
  }

  function playButtonAudio(btn) {
    var audioSrc = btn.getAttribute('data-audio');
    var sayText = btn.getAttribute('data-say');
    var rate = getSelectedSpeechRate();

    if (audioSrc && typeof window.Audio === 'function') {
      stopSpeech();
      var audio = new window.Audio(audioSrc);
      currentAudio = audio;
      audio.playbackRate = slowAudio ? 0.6 : 1.0;
      var fellBack = false;
      var fallbackToTts = function () {
        if (fellBack) return;
        fellBack = true;
        if (currentAudio === audio) currentAudio = null;
        say(sayText, rate);
      };
      audio.addEventListener('error', fallbackToTts);
      try {
        var playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(null, fallbackToTts);
        }
      } catch (e) {
        fallbackToTts();
      }
      return;
    }

    say(sayText, rate);
  }

  function syncSlowButtons() {
    document.querySelectorAll('.audio-slow-btn').forEach(function (btn) {
      btn.setAttribute('aria-pressed', slowAudio ? 'true' : 'false');
    });
  }

  document.addEventListener('click', function (e) {
    var listenBtn = e.target.closest ? e.target.closest('.listen-btn') : null;
    if (listenBtn) {
      playButtonAudio(listenBtn);
      return;
    }
    var slowBtn = e.target.closest ? e.target.closest('.audio-slow-btn') : null;
    if (slowBtn) {
      slowAudio = !slowAudio;
      syncSlowButtons();
      return;
    }
    var stopBtn = e.target.closest ? e.target.closest('.audio-stop-btn') : null;
    if (stopBtn) {
      stopSpeech();
      return;
    }
    var jumpBtn = e.target.closest ? e.target.closest('.jump-activities-btn') : null;
    if (jumpBtn) {
      var lessonSec = jumpBtn.closest('.view-licao');
      var target = lessonSec ? (lessonSec.querySelector('.lesson-sticky-bar') || lessonSec.querySelector('.activity-list')) : null;
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start'
        });
      }
    }
  });


  /* ==================== GRAVAÇÃO DE FALA NO SPEAKING (MediaRecorder) ==================== */
  var activeRecorderStop = null;

  function stopActiveRecording() {
    if (typeof activeRecorderStop === 'function') {
      activeRecorderStop();
      activeRecorderStop = null;
    }
  }

  function initSpeakingRecorder(panel, activityId) {
    var exBox = document.createElement('div');
    exBox.className = 'ex recorder-box';

    var title = document.createElement('div');
    title.className = 'ex-title';
    title.textContent = 'Grave sua fala';
    exBox.appendChild(title);

    var supported = !!(
      window.navigator &&
      window.navigator.mediaDevices &&
      typeof window.navigator.mediaDevices.getUserMedia === 'function' &&
      typeof window.MediaRecorder === 'function'
    );

    if (!supported) {
      var noSup = document.createElement('p');
      noSup.className = 'ex-instr rec-unsupported';
      noSup.textContent = 'Grava\u00E7\u00E3o de \u00E1udio n\u00E3o suportada neste navegador ou contexto.';
      exBox.appendChild(noSup);
    } else {
      var instr = document.createElement('p');
      instr.className = 'ex-instr';
      instr.textContent = 'Grave sua pr\u00E1tica para se ouvir e, se quiser, baixe o arquivo .webm para enviar ao professor.';
      exBox.appendChild(instr);

      var controls = document.createElement('div');
      controls.className = 'recorder-controls';

      var recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'btn-action btn-secondary rec-toggle-btn';
      recBtn.textContent = '\u25CF Gravar';
      controls.appendChild(recBtn);

      var dlLink = document.createElement('a');
      dlLink.className = 'btn-action btn-secondary rec-download';
      dlLink.download = 'diffusion-' + activityId + '.webm';
      dlLink.textContent = 'Baixar .webm';
      dlLink.hidden = true;
      controls.appendChild(dlLink);

      var statusSpan = document.createElement('span');
      statusSpan.className = 'rec-status';
      statusSpan.setAttribute('role', 'status');
      controls.appendChild(statusSpan);

      exBox.appendChild(controls);

      var player = document.createElement('audio');
      player.className = 'rec-player';
      player.controls = true;
      player.hidden = true;
      exBox.appendChild(player);

      var mediaRecorder = null;
      var streamRef = null;
      var chunks = [];
      var blobUrl = null;

      var releaseStream = function () {
        if (streamRef) {
          streamRef.getTracks().forEach(function (t) {
            try { t.stop(); } catch (e) {}
          });
          streamRef = null;
        }
      };

      var stopThisRecorder = function () {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          try { mediaRecorder.stop(); } catch (e) { releaseStream(); }
        } else {
          releaseStream();
        }
        recBtn.textContent = '\u25CF Gravar';
      };

      recBtn.addEventListener('click', function () {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          stopThisRecorder();
          activeRecorderStop = null;
          return;
        }
        stopSpeech();
        stopActiveRecording();
        statusSpan.textContent = 'Solicitando microfone...';
        window.navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
          streamRef = stream;
          chunks = [];
          mediaRecorder = new window.MediaRecorder(stream);
          mediaRecorder.ondataavailable = function (ev) {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          mediaRecorder.onstop = function () {
            releaseStream();
            recBtn.textContent = '\u25CF Gravar';
            if (chunks.length > 0 && typeof window.Blob === 'function' && window.URL && window.URL.createObjectURL) {
              if (blobUrl && window.URL.revokeObjectURL) {
                try { window.URL.revokeObjectURL(blobUrl); } catch (e) {}
              }
              var blob = new window.Blob(chunks, { type: 'audio/webm' });
              // TODO(backend): upload para o professor avaliar a gravação do aluno
              blobUrl = window.URL.createObjectURL(blob);
              player.src = blobUrl;
              player.hidden = false;
              dlLink.href = blobUrl;
              dlLink.hidden = false;
              statusSpan.textContent = 'Grava\u00E7\u00E3o pronta.';
            } else {
              statusSpan.textContent = '';
            }
          };
          mediaRecorder.start();
          activeRecorderStop = stopThisRecorder;
          recBtn.textContent = '\u25A0 Parar';
          statusSpan.textContent = 'Gravando...';
        }, function () {
          statusSpan.textContent = 'Permiss\u00E3o de microfone negada ou indispon\u00EDvel.';
        });
      });
    }

    var chkEx = panel.querySelector('.chk-list') ? panel.querySelector('.chk-list').closest('.ex') : null;
    var actionsEl = panel.querySelector('.panel-actions');
    if (chkEx && chkEx.parentNode === panel) {
      panel.insertBefore(exBox, chkEx);
    } else if (actionsEl && actionsEl.parentNode === panel) {
      panel.insertBefore(exBox, actionsEl);
    } else {
      panel.appendChild(exBox);
    }
  }


  /* ==================== NORMALIZAÇÃO & CONTROLES DE QUESTÃO ==================== */
  function norm(t, cs, punct) {
    t = (t || '').replace(/[\u2018\u2019`\u00B4]/g, "'").replace(/\s+/g, ' ').trim();
    if (!punct) {
      t = t.replace(/[.?!]$/, '');
    }
    if (t.normalize) {
      t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return cs ? t : t.toLowerCase();
  }

  function getVal(el) {
    var t = el.getAttribute('data-type');
    if (t === 'radio') {
      var c = el.querySelector('input:checked');
      return c ? c.value : '';
    }
    if (t === 'stress' || t === 'multi') {
      return el.getAttribute('data-value') || '';
    }
    return el.value || '';
  }

  function setVal(el, v) {
    var t = el.getAttribute('data-type');
    if (t === 'radio') {
      el.querySelectorAll('input').forEach(function (r) { r.checked = (r.value === v); });
    } else if (t === 'stress') {
      el.setAttribute('data-value', v);
      el.querySelectorAll('.chip').forEach(function (c) {
        var isSel = c.getAttribute('data-idx') === v;
        c.classList.toggle('sel', isSel);
        c.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
    } else if (t === 'multi') {
      el.setAttribute('data-value', v);
      var picked = v ? v.split(',') : [];
      el.querySelectorAll('.chip').forEach(function (c) {
        var isSel = picked.indexOf(c.getAttribute('data-idx')) > -1;
        c.classList.toggle('sel', isSel);
        c.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
    } else {
      el.value = v;
    }
  }

  function toggleMulti(el, idx) {
    var cur = (el.getAttribute('data-value') || '').split(',').filter(Boolean);
    var pos = cur.indexOf(idx);
    if (pos > -1) cur.splice(pos, 1); else cur.push(idx);
    cur.sort(function (a, b) { return Number(a) - Number(b); });
    setVal(el, cur.join(','));
  }

  function focusQuestionElement(qEl) {
    if (!qEl) return;
    var t = qEl.getAttribute('data-type');
    var target = qEl;
    if (t === 'radio') {
      target = qEl.querySelector('input:checked') || qEl.querySelector('input');
    } else if (t === 'stress' || t === 'multi') {
      target = qEl.querySelector('.chip');
    }
    if (target && typeof target.focus === 'function') {
      target.focus();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.closest) {
      var panel = e.target.closest('.activity-panel');
      if (!panel) return;
      e.preventDefault();
      var qWrapper = e.target.closest('.q');
      var qs = Array.prototype.slice.call(panel.querySelectorAll('.q'));
      var idx = qWrapper ? qs.indexOf(qWrapper) : -1;
      if (idx > -1 && idx + 1 < qs.length) {
        focusQuestionElement(qs[idx + 1]);
      } else {
        var submitBtn = panel.querySelector('.submit-act');
        if (submitBtn && !submitBtn.disabled && typeof submitBtn.focus === 'function') {
          submitBtn.focus();
        }
      }
    }
  });


  /* ==================== MOTOR DAS LIÇÕES & PROGRESSO DE UNIDADES ==================== */
  var lessonControllers = {};
  var UNITS_META = [
    { num: 1, btnId: 'box-u1', lessons: ['1A', '1B', '1C'] },
    { num: 2, btnId: 'box-u2', lessons: [] },
    { num: 3, btnId: 'box-u3', lessons: [] },
    { num: 4, btnId: 'box-u4', lessons: [] },
    { num: 5, btnId: 'box-u5', lessons: [] },
    { num: 6, btnId: 'box-u6', lessons: [] }
  ];

  function countCompletedInLesson(lessonCode) {
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl) return { done: 0, total: 0 };
    var doneCount = 0;
    ctrl.activityIds.forEach(function (actId) {
      var s = loadActivityState(lessonCode, actId);
      if (s && s.done) doneCount++;
    });
    return { done: doneCount, total: ctrl.activityIds.length };
  }

  function applyCardBadge(badgeEl, statusKind) {
    if (!badgeEl) return;
    badgeEl.classList.remove('badge-progress', 'badge-done');
    if (statusKind === 'done') {
      badgeEl.textContent = 'Conclu\u00EDda';
      badgeEl.classList.add('badge-done');
    } else if (statusKind === 'progress') {
      badgeEl.textContent = 'Em andamento';
      badgeEl.classList.add('badge-progress');
    } else if (statusKind === 'soon') {
      badgeEl.textContent = 'Em breve';
    } else if (statusKind === 'locked') {
      badgeEl.textContent = '\uD83D\uDD12 Bloqueada';
    } else {
      badgeEl.textContent = 'Dispon\u00EDvel';
    }
  }

  function updateUnitsAndAssuntosProgress() {
    var subjectMap = { '1A': 'box-1a', '1B': 'box-1b', '1C': 'box-1c' };
    Object.keys(subjectMap).forEach(function (lessonCode) {
      var btn = document.getElementById(subjectMap[lessonCode]);
      if (!btn) return;
      var badge = btn.querySelector('.unit-status-badge');
      var footer = btn.querySelector('.unit-footer-info');
      var stats = countCompletedInLesson(lessonCode);

      if (stats.total > 0 && stats.done >= stats.total) {
        applyCardBadge(badge, 'done');
        if (footer) footer.textContent = 'Conclu\u00EDdo';
      } else if (stats.done > 0) {
        applyCardBadge(badge, 'progress');
        if (footer) footer.textContent = stats.done + '/' + stats.total + ' atividades conclu\u00EDdas';
      } else {
        applyCardBadge(badge, 'available');
        if (footer) footer.textContent = '0/' + stats.total + ' atividades conclu\u00EDdas';
      }
    });

    var prevUnitCompleted = true;
    UNITS_META.forEach(function (uMeta) {
      var btn = document.getElementById(uMeta.btnId);
      if (!btn) {
        prevUnitCompleted = false;
        return;
      }
      var badge = btn.querySelector('.unit-status-badge');
      var footer = btn.querySelector('.unit-footer-info');

      if (!prevUnitCompleted) {
        btn.classList.add('locked');
        btn.classList.remove('soon');
        btn.disabled = true;
        applyCardBadge(badge, 'locked');
        if (footer) footer.textContent = 'Requer conclus\u00E3o da Unidade ' + (uMeta.num - 1);
        prevUnitCompleted = false;
        return;
      }

      if (uMeta.lessons.length === 0) {
        btn.classList.remove('locked');
        btn.classList.add('soon');
        btn.disabled = false;
        applyCardBadge(badge, 'soon');
        if (footer) footer.textContent = 'Em breve \u2014 conte\u00FAdo em prepara\u00E7\u00E3o';
        prevUnitCompleted = false;
        return;
      }

      var doneSum = 0;
      var totalSum = 0;
      uMeta.lessons.forEach(function (lc) {
        var st = countCompletedInLesson(lc);
        doneSum += st.done;
        totalSum += st.total;
      });

      btn.classList.remove('locked', 'soon');
      btn.disabled = false;
      if (footer) {
        footer.textContent = doneSum + '/' + totalSum + ' atividades';
      }

      if (totalSum > 0 && doneSum >= totalSum) {
        applyCardBadge(badge, 'done');
        prevUnitCompleted = true;
      } else if (doneSum > 0) {
        applyCardBadge(badge, 'progress');
        prevUnitCompleted = false;
      } else {
        applyCardBadge(badge, 'available');
        prevUnitCompleted = false;
      }
    });
  }

  function handleSupportMaterialFirstVisit(lessonCode) {
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl || !ctrl.supportDetails || !hasStudentSession()) return;
    var vKey = getVisitedKey(lessonCode);
    if (!vKey) return;
    var alreadyVisited = false;
    try {
      alreadyVisited = localStorage.getItem(vKey) === '1';
    } catch (e) {}
    if (alreadyVisited) {
      ctrl.supportDetails.open = false;
      ctrl.supportDetails.removeAttribute('open');
    } else {
      ctrl.supportDetails.open = true;
      ctrl.supportDetails.setAttribute('open', '');
      try { localStorage.setItem(vKey, '1'); } catch (e) {}
    }
  }

  function renderOpenResultBox(resultBox, statusTag, savedState) {
    resultBox.innerHTML = '';
    if (savedState && savedState.feedback) {
      statusTag.textContent = 'Status: Corrigida';
      statusTag.classList.add('tag-status-done');
      var head = document.createElement('div');
      head.textContent = 'Atividade corrigida pelo professor!';
      resultBox.appendChild(head);
      var fbDiv = document.createElement('div');
      fbDiv.className = 'teacher-feedback-display';
      var strong = document.createElement('strong');
      strong.textContent = 'Coment\u00E1rio do professor: ';
      fbDiv.appendChild(strong);
      fbDiv.appendChild(document.createTextNode(savedState.feedback));
      resultBox.appendChild(fbDiv);
    } else {
      statusTag.textContent = 'Status: Aguardando corre\u00E7\u00E3o';
      statusTag.classList.add('tag-status-done');
      resultBox.textContent = 'Resposta enviada! Seu texto foi registrado e est\u00E1 aguardando a corre\u00E7\u00E3o e os coment\u00E1rios do professor.';
    }
    resultBox.hidden = false;
  }

  function initLesson(sectionEl, lessonCode) {
    var filterButtons = sectionEl.querySelectorAll('[data-filter-skill]');
    var cards = sectionEl.querySelectorAll('.activity-card');
    var emptyMsg = sectionEl.querySelector('.empty-filter-msg');
    var filterInfo = sectionEl.querySelector('.filter-info');
    var resetBtn = sectionEl.querySelector('.reset-all');
    var progressText = sectionEl.querySelector('.lesson-progress-text');
    var progressFill = sectionEl.querySelector('.lesson-progress-fill');
    var supportDetails = sectionEl.querySelector('details.support-material');
    var panels = sectionEl.querySelectorAll('.activity-panel');
    var skillNames = {
      all: 'todas as habilidades',
      reading: 'Reading',
      writing: 'Writing',
      speaking: 'Speaking',
      listening: 'Listening'
    };

    var activityIds = Array.prototype.map.call(panels, function (p) {
      return p.getAttribute('data-activity');
    });

    function filterSkill(skill) {
      var visible = 0;
      filterButtons.forEach(function (btn) {
        var isActive = btn.getAttribute('data-filter-skill') === skill;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
      cards.forEach(function (card) {
        var match = skill === 'all' || card.getAttribute('data-skill') === skill;
        card.classList.toggle('hidden', !match);
        if (match) visible++;
      });
      emptyMsg.style.display = visible === 0 ? 'block' : 'none';
      filterInfo.textContent = 'Exibindo ' + visible + ' de ' + cards.length + ' atividades \u2014 ' + skillNames[skill] + '.';
    }

    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        filterSkill(btn.getAttribute('data-filter-skill'));
      });
    });

    function updateProgressUI() {
      var doneCount = 0;
      activityIds.forEach(function (actId) {
        var s = loadActivityState(lessonCode, actId);
        if (s && s.done) doneCount++;
      });
      var total = activityIds.length;
      if (progressText) {
        progressText.textContent = doneCount + ' de ' + total + ' atividades conclu\u00EDdas';
      }
      if (progressFill) {
        var pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
        progressFill.style.width = pct + '%';
      }
      updateUnitsAndAssuntosProgress();
    }

    var panelHandlers = [];

    panels.forEach(function (panel) {
      var id = panel.getAttribute('data-activity');
      var mode = panel.getAttribute('data-mode');
      var card = panel.closest('.activity-card');
      var skill = card.getAttribute('data-skill');
      var statusTag = card.querySelector('.status-tag');
      var toggleBtn = card.querySelector('.toggle-btn');
      var actionsBar = panel.querySelector('.panel-actions');
      var submitBtn = panel.querySelector('.submit-act');
      var resultBox = panel.querySelector('.result-box');
      var checkBtn = null;

      if (!panel.id) panel.setAttribute('id', 'panel-' + id);
      if (toggleBtn && !toggleBtn.getAttribute('aria-controls')) {
        toggleBtn.setAttribute('aria-controls', panel.id);
      }
      if (resultBox && !resultBox.getAttribute('role')) {
        resultBox.setAttribute('role', 'status');
      }

      if (mode === 'graded' && actionsBar && submitBtn) {
        checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'btn-action btn-secondary check-act';
        checkBtn.textContent = 'Verificar (pr\u00E1tica)';
        actionsBar.insertBefore(checkBtn, submitBtn);
      }

      if (mode === 'practice' && skill === 'speaking') {
        initSpeakingRecorder(panel, id);
      }

      var qs = panel.querySelectorAll('.q');
      var checks = panel.querySelectorAll('.chk input');
      var locked = false;
      var done = false;
      var checkedOnce = false;
      var draftTimer = null;

      function refreshToggle() {
        var open = card.classList.contains('open');
        toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggleBtn.textContent = open ? 'Fechar atividade' : (done ? 'Ver atividade' : 'Abrir atividade');
        toggleBtn.className = 'btn-action toggle-btn ' + (done && !open ? 'btn-secondary' : 'btn-primary');
      }

      function refreshPracticeSubmitState() {
        if (mode !== 'practice' || locked) return;
        var anyChecked = Array.prototype.some.call(checks, function (c) { return c.checked; });
        submitBtn.disabled = !anyChecked;
      }

      function clearSingleMark(qEl) {
        if (!qEl) return;
        qEl.classList.remove('q-ok', 'q-bad');
        var next = qEl.nextSibling;
        if (next && next.classList && next.classList.contains('fb')) {
          next.parentNode.removeChild(next);
        }
      }

      function clearAllMarks() {
        panel.querySelectorAll('.fb').forEach(function (fb) {
          if (fb.parentNode) fb.parentNode.removeChild(fb);
        });
        qs.forEach(function (q) {
          q.classList.remove('q-ok', 'q-bad');
        });
      }

      function scheduleDraftSave() {
        if (done || locked || !hasStudentSession()) return;
        if (draftTimer) clearTimeout(draftTimer);
        draftTimer = setTimeout(function () {
          draftTimer = null;
          if (done || locked || !hasStudentSession()) return;
          saveDraftState(lessonCode, id, {
            vals: Array.prototype.map.call(qs, getVal),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; })
          });
        }, 400);
      }

      toggleBtn.addEventListener('click', function () {
        card.classList.toggle('open');
        refreshToggle();
      });

      panel.addEventListener('click', function (e) {
        var chip = e.target.classList && e.target.classList.contains('chip') ? e.target : null;
        if (!chip || locked) return;
        var box = chip.parentNode;
        clearSingleMark(box);
        if (box.getAttribute('data-type') === 'multi') {
          toggleMulti(box, chip.getAttribute('data-idx'));
        } else {
          setVal(box, chip.getAttribute('data-idx'));
        }
        scheduleDraftSave();
      });

      panel.addEventListener('input', function (e) {
        if (locked) return;
        var qEl = e.target && e.target.closest ? e.target.closest('.q') : null;
        if (qEl) {
          clearSingleMark(qEl);
          scheduleDraftSave();
        }
      });

      panel.addEventListener('change', function (e) {
        if (locked) return;
        var qEl = e.target && e.target.closest ? e.target.closest('.q') : null;
        if (qEl) {
          clearSingleMark(qEl);
          scheduleDraftSave();
        }
        if (e.target && e.target.closest && e.target.closest('.chk')) {
          refreshPracticeSubmitState();
          scheduleDraftSave();
        }
      });

      function lock() {
        locked = true;
        panel.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = true; });
        panel.querySelectorAll('.stress, .multi').forEach(function (el) { el.classList.add('locked'); });
        submitBtn.disabled = true;
        if (checkBtn) checkBtn.disabled = true;
      }

      function clearFeedbackAndUnlock() {
        if (draftTimer) {
          clearTimeout(draftTimer);
          draftTimer = null;
        }
        locked = false;
        done = false;
        checkedOnce = false;
        clearAllMarks();
        qs.forEach(function (q) {
          setVal(q, '');
        });
        checks.forEach(function (c) { c.checked = false; });
        panel.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = false; });
        panel.querySelectorAll('.stress, .multi').forEach(function (el) { el.classList.remove('locked'); });
        submitBtn.disabled = false;
        if (checkBtn) checkBtn.disabled = false;
        resultBox.hidden = true;
        resultBox.innerHTML = '';
        var after = panel.querySelector('.after-submit');
        if (after) after.hidden = true;
        statusTag.textContent = 'Status: Pendente';
        statusTag.classList.remove('tag-status-done');
        refreshPracticeSubmitState();
        refreshToggle();
      }

      function isQuestionCorrect(q) {
        var cs = q.getAttribute('data-cs') === '1';
        var punct = q.getAttribute('data-punct') === '1';
        var answers = q.getAttribute('data-ans').split('|').map(function (a) { return norm(a, cs, punct); });
        var user = norm(getVal(q), cs, punct);
        return answers.indexOf(user) > -1;
      }

      if (checkBtn) {
        checkBtn.addEventListener('click', function () {
          if (locked || done || checkedOnce) return;
          checkedOnce = true;
          checkBtn.disabled = true;
          clearAllMarks();
          var ok = 0;
          qs.forEach(function (q) {
            var good = isQuestionCorrect(q);
            if (good) ok++;
            q.classList.add(good ? 'q-ok' : 'q-bad');
            var fb = document.createElement('span');
            fb.className = 'fb ' + (good ? 'fb-ok' : 'fb-bad');
            fb.textContent = good ? '\u2714' : '\u2718';
            q.parentNode.insertBefore(fb, q.nextSibling);
          });
          resultBox.textContent = 'Verifica\u00E7\u00E3o pr\u00E9via: ' + ok + ' de ' + qs.length + ' corretas at\u00E9 agora. Voc\u00EA ainda pode editar antes de enviar.';
          resultBox.hidden = false;
          saveActivityState(lessonCode, id, { done: false, checked: true });
          saveDraftState(lessonCode, id, {
            vals: Array.prototype.map.call(qs, getVal),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; })
          });
        });
      }

      function grade() {
        // TODO(backend): correção no servidor; data-ans é exposto no protótipo.
        clearAllMarks();
        var ok = 0;
        qs.forEach(function (q) {
          var good = isQuestionCorrect(q);
          if (good) ok++;
          q.classList.add(good ? 'q-ok' : 'q-bad');
          var fb = document.createElement('span');
          fb.className = 'fb ' + (good ? 'fb-ok' : 'fb-bad');
          var show = q.getAttribute('data-show') || q.getAttribute('data-ans').split('|')[0];
          var hint = q.getAttribute('data-hint');
          fb.textContent = good ? '\u2714' : ('\u2718 ' + show + (hint ? ' \u2014 ' + hint : ''));
          q.parentNode.insertBefore(fb, q.nextSibling);
        });
        resultBox.textContent = 'Resultado: ' + ok + ' de ' + qs.length + ' acertos. As respostas corretas aparecem ao lado das marcadas com \u2718.';
        resultBox.hidden = false;
        var after = panel.querySelector('.after-submit');
        if (after) after.hidden = false;
        statusTag.textContent = 'Status: Conclu\u00EDda (' + ok + '/' + qs.length + ' acertos)';
        statusTag.classList.add('tag-status-done');
        return ok;
      }

      function finish(savedState) {
        done = true;
        var okCount = 0;
        if (mode === 'graded') {
          okCount = grade();
        } else if (mode === 'open') {
          renderOpenResultBox(resultBox, statusTag, savedState || loadActivityState(lessonCode, id));
        } else {
          resultBox.textContent = 'Pr\u00E1tica registrada. Seu professor vai conferir na pr\u00F3xima aula.';
          resultBox.hidden = false;
          statusTag.textContent = 'Status: Praticada (autoavalia\u00E7\u00E3o)';
          statusTag.classList.add('tag-status-done');
        }
        lock();
        refreshToggle();
        return okCount;
      }

      function syncPanel() {
        clearFeedbackAndUnlock();
        var saved = loadActivityState(lessonCode, id);
        if (saved && saved.done) {
          checkedOnce = !!saved.checked;
          qs.forEach(function (q, i) { setVal(q, (saved.vals && saved.vals[i]) || ''); });
          checks.forEach(function (c, i) { c.checked = !!(saved.checks && saved.checks[i]); });
          finish(saved);
          return;
        }
        if (saved && saved.checked) {
          checkedOnce = true;
          if (checkBtn) checkBtn.disabled = true;
        }
        var draft = loadDraftState(lessonCode, id);
        if (draft) {
          qs.forEach(function (q, i) { setVal(q, (draft.vals && draft.vals[i]) || ''); });
          checks.forEach(function (c, i) { c.checked = !!(draft.checks && draft.checks[i]); });
        }
        refreshPracticeSubmitState();
      }

      submitBtn.addEventListener('click', function () {
        if (locked || done) return;

        if (mode === 'practice') {
          var anyChecked = Array.prototype.some.call(checks, function (c) { return c.checked; });
          if (!anyChecked) return;
          var practiceState = {
            done: true,
            vals: Array.prototype.map.call(qs, getVal),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; })
          };
          if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
          removeDraftState(lessonCode, id);
          saveActivityState(lessonCode, id, practiceState);
          finish(practiceState);
          updateProgressUI();
          return;
        }

        if (mode === 'open') {
          var emptyOpen = Array.prototype.some.call(qs, function (q) { return !getVal(q).trim(); });
          if (emptyOpen) {
            uiAlert(qs.length > 1
              ? 'Preencha todos os campos da ficha e escreva sua apresenta\u00E7\u00E3o antes de enviar.'
              : 'Escreva sua mini-apresenta\u00E7\u00E3o antes de enviar.');
            return;
          }
        }

        var confirmMsg = 'Envio \u00FAnico: depois de enviar, voc\u00EA n\u00E3o poder\u00E1 alterar as respostas. Deseja enviar?';
        if (mode === 'graded') {
          var blanks = 0;
          qs.forEach(function (q) {
            if (!getVal(q).trim()) blanks++;
          });
          if (blanks > 0) {
            confirmMsg = 'Voc\u00EA deixou ' + blanks + ' quest\u00E3o(\u00F5es) em branco. Envio \u00FAnico: n\u00E3o ser\u00E1 poss\u00EDvel alterar. Deseja enviar?';
          }
        }

        uiConfirm(confirmMsg).then(function (confirmed) {
          if (!confirmed || locked || done) return;
          if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
          removeDraftState(lessonCode, id);
          var valsSnapshot = Array.prototype.map.call(qs, getVal);
          var checksSnapshot = Array.prototype.map.call(checks, function (c) { return c.checked; });
          var state = {
            done: true,
            checked: checkedOnce,
            vals: valsSnapshot,
            checks: checksSnapshot
          };
          var okCount = finish(state);
          if (mode === 'graded') {
            state.score = okCount;
            state.total = qs.length;
          }
          saveActivityState(lessonCode, id, state);
          updateProgressUI();
        });
      });

      panelHandlers.push({ id: id, mode: mode, qs: qs, card: card, sync: syncPanel });
    });

    function syncAll() {
      panelHandlers.forEach(function (h) { h.sync(); });
      updateProgressUI();
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        uiConfirm('Apagar todas as respostas e rascunhos salvos desta li\u00E7\u00E3o (modo de teste)?').then(function (confirmed) {
          if (!confirmed) return;
          stopSpeech();
          stopActiveRecording();
          var prefix = getLessonPrefix(lessonCode);
          var draftPrefix = getDraftPrefix(lessonCode);
          var visitedKey = getVisitedKey(lessonCode);
          try {
            Object.keys(localStorage).forEach(function (k) {
              if ((prefix && k.indexOf(prefix) === 0) || (draftPrefix && k.indexOf(draftPrefix) === 0)) {
                localStorage.removeItem(k);
              }
            });
            if (visitedKey) localStorage.removeItem(visitedKey);
          } catch (e) {}
          panelHandlers.forEach(function (h) {
            h.card.classList.remove('open');
          });
          filterSkill('all');
          syncAll();
          handleSupportMaterialFirstVisit(lessonCode);
          window.scrollTo(0, 0);
        });
      });
    }

    filterSkill('all');
    syncAll();

    return {
      lessonCode: lessonCode,
      activityIds: activityIds,
      panelHandlers: panelHandlers,
      supportDetails: supportDetails,
      sync: syncAll,
      updateProgress: updateProgressUI
    };
  }


  /* ==================== PAINEL DO PROFESSOR (#/professor) ==================== */
  function computeSavedGradedScore(lessonCode, activityId, savedState) {
    if (typeof savedState.score === 'number' && typeof savedState.total === 'number') {
      return { score: savedState.score, total: savedState.total };
    }
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl) return { score: 0, total: 0 };
    var handler = null;
    ctrl.panelHandlers.forEach(function (h) {
      if (h.id === activityId) handler = h;
    });
    if (!handler) return { score: 0, total: 0 };
    var ok = 0;
    handler.qs.forEach(function (q, idx) {
      var cs = q.getAttribute('data-cs') === '1';
      var punct = q.getAttribute('data-punct') === '1';
      var answers = q.getAttribute('data-ans').split('|').map(function (a) { return norm(a, cs, punct); });
      var userVal = (savedState.vals && savedState.vals[idx]) || '';
      if (answers.indexOf(norm(userVal, cs, punct)) > -1) ok++;
    });
    return { score: ok, total: handler.qs.length };
  }

  function collectAllStudentsData() {
    // TODO(backend): consultar alunos, notas e produções abertas no banco de dados do servidor
    var studentsMap = {};
    var keyRe = /^diffusion_v2_(1[ABC])_(.+)_(1[ABC]-\d+)$/;
    try {
      Object.keys(localStorage).forEach(function (k) {
        var m = k.match(keyRe);
        if (!m) return;
        var lc = m[1];
        var stuCode = m[2];
        var actId = m[3];
        if (stuCode.indexOf('draft_') === 0 || stuCode.indexOf('visited_') === 0) return;
        var parsed = null;
        try { parsed = JSON.parse(localStorage.getItem(k)); } catch (e) {}
        if (!parsed || !parsed.done) return;
        if (!studentsMap[stuCode]) {
          studentsMap[stuCode] = { code: stuCode, activities: {} };
        }
        studentsMap[stuCode].activities[actId] = { lesson: lc, state: parsed };
      });
    } catch (e) {}
    return studentsMap;
  }

  function renderTeacherDashboard() {
    var container = document.getElementById('teacher-students-list');
    if (!container) return;
    container.innerHTML = '';

    var studentsMap = collectAllStudentsData();
    var codes = Object.keys(studentsMap).sort();

    if (codes.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'teacher-empty-msg';
      empty.textContent = 'Nenhuma atividade conclu\u00EDda por alunos foi encontrada neste navegador ainda.';
      container.appendChild(empty);
      return;
    }

    var lessonOrder = ['1A', '1B', '1C'];
    var openActivitiesMeta = [
      { id: '1A-5', lesson: '1A', title: '1A.5 \u2014 Mini-apresenta\u00E7\u00E3o: Novo Membro do Clube' },
      { id: '1B-5', lesson: '1B', title: '1B.5 \u2014 Mini-apresenta\u00E7\u00E3o: Convidado Internacional' },
      { id: '1C-5', lesson: '1C', title: '1C.5 \u2014 Sua Ficha de Inscri\u00E7\u00E3o e Apresenta\u00E7\u00E3o' }
    ];
    var formLabels1C5 = [
      'First name', 'Last name', 'Country / Nationality', 'City',
      'Age', 'Address & Zip code', 'Email address', 'Phone number'
    ];

    codes.forEach(function (code) {
      var stuData = studentsMap[code];
      var stuName = STUDENT_DIRECTORY[code];

      var card = document.createElement('section');
      card.className = 'teacher-student-card';

      var header = document.createElement('div');
      header.className = 'teacher-student-header';
      var h2 = document.createElement('h2');
      h2.textContent = stuName ? ('Aluno: ' + stuName + ' (' + code + ')') : ('Aluno \u2014 C\u00F3digo: ' + code);
      header.appendChild(h2);

      var summaryParts = lessonOrder.map(function (lc) {
        var ctrl = lessonControllers[lc];
        var total = ctrl ? ctrl.activityIds.length : 0;
        var done = 0;
        if (ctrl) {
          ctrl.activityIds.forEach(function (aid) {
            if (stuData.activities[aid]) done++;
          });
        }
        return lc + ': ' + done + '/' + total;
      });
      var summarySpan = document.createElement('span');
      summarySpan.className = 'teacher-student-summary';
      summarySpan.textContent = 'Progresso \u2014 ' + summaryParts.join(' \u2022 ');
      header.appendChild(summarySpan);
      card.appendChild(header);

      var body = document.createElement('div');
      body.className = 'teacher-student-body';

      // 1. Notas das atividades graded
      var gradedSec = document.createElement('div');
      var h3Graded = document.createElement('h3');
      h3Graded.className = 'teacher-sub-h3';
      h3Graded.textContent = 'Notas das atividades avaliadas (graded)';
      gradedSec.appendChild(h3Graded);

      var gradedRows = [];
      lessonOrder.forEach(function (lc) {
        var ctrl = lessonControllers[lc];
        if (!ctrl) return;
        ctrl.panelHandlers.forEach(function (ph) {
          if (ph.mode === 'graded' && stuData.activities[ph.id]) {
            var sc = computeSavedGradedScore(lc, ph.id, stuData.activities[ph.id].state);
            gradedRows.push({ id: ph.id.replace('-', '.'), score: sc.score, total: sc.total });
          }
        });
      });

      if (gradedRows.length === 0) {
        var noGraded = document.createElement('p');
        noGraded.className = 'ex-instr';
        noGraded.textContent = 'Nenhuma atividade avaliada conclu\u00EDda at\u00E9 o momento.';
        gradedSec.appendChild(noGraded);
      } else {
        var tblWrap = document.createElement('div');
        tblWrap.className = 'table-scroll';
        var tbl = document.createElement('table');
        tbl.className = 'contractions';
        var thead = document.createElement('thead');
        var trH = document.createElement('tr');
        ['Atividade', 'Acertos', 'Percentual'].forEach(function (lbl) {
          var th = document.createElement('th');
          th.textContent = lbl;
          trH.appendChild(th);
        });
        thead.appendChild(trH);
        tbl.appendChild(thead);
        var tbody = document.createElement('tbody');
        gradedRows.forEach(function (row) {
          var tr = document.createElement('tr');
          var tdId = document.createElement('td');
          tdId.textContent = row.id;
          var tdSc = document.createElement('td');
          tdSc.textContent = row.score + ' de ' + row.total;
          var tdPct = document.createElement('td');
          tdPct.textContent = (row.total > 0 ? Math.round((row.score / row.total) * 100) : 0) + '%';
          tr.appendChild(tdId);
          tr.appendChild(tdSc);
          tr.appendChild(tdPct);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        tblWrap.appendChild(tbl);
        gradedSec.appendChild(tblWrap);
      }
      body.appendChild(gradedSec);

      // 2. Respostas anotadas no Cartão B da 1B.6 (se enviado)
      if (stuData.activities['1B-6'] && stuData.activities['1B-6'].state.vals) {
        var vals1B6 = stuData.activities['1B-6'].state.vals;
        var cardBSec = document.createElement('div');
        var h3CardB = document.createElement('h3');
        h3CardB.className = 'teacher-sub-h3';
        h3CardB.textContent = 'Anota\u00E7\u00F5es do aluno na 1B.6 (Cart\u00E3o B)';
        cardBSec.appendChild(h3CardB);
        var pCardB = document.createElement('p');
        pCardB.className = 'ex-instr';
        pCardB.textContent = 'Hana: ' + (vals1B6[0] || '\u2014') + ' / ' + (vals1B6[1] || '\u2014') +
          ' | Pedro: ' + (vals1B6[2] || '\u2014') + ' / ' + (vals1B6[3] || '\u2014');
        cardBSec.appendChild(pCardB);
        body.appendChild(cardBSec);
      }

      // 3. Produções escritas abertas (1A.5, 1B.5, 1C.5)
      var openSec = document.createElement('div');
      var h3Open = document.createElement('h3');
      h3Open.className = 'teacher-sub-h3';
      h3Open.textContent = 'Produ\u00E7\u00F5es escritas (open)';
      openSec.appendChild(h3Open);

      var hasAnyOpen = false;
      openActivitiesMeta.forEach(function (meta) {
        var entry = stuData.activities[meta.id];
        if (!entry) return;
        hasAnyOpen = true;
        var st = entry.state;

        var box = document.createElement('div');
        box.className = 'teacher-open-item';

        var headRow = document.createElement('div');
        headRow.className = 'teacher-open-head';
        var strongTitle = document.createElement('strong');
        strongTitle.textContent = meta.title;
        headRow.appendChild(strongTitle);

        var statusBadge = document.createElement('span');
        statusBadge.className = 'tag ' + (st.feedback ? 'tag-status-done' : 'tag-mode');
        statusBadge.textContent = st.feedback ? 'Corrigida' : 'Aguardando corre\u00E7\u00E3o';
        headRow.appendChild(statusBadge);
        box.appendChild(headRow);

        var paper = document.createElement('div');
        paper.className = 'paper';
        paper.setAttribute('lang', 'en');
        var vals = st.vals || [];
        if (meta.id === '1C-5' && vals.length > 1) {
          for (var i = 0; i < formLabels1C5.length; i++) {
            var pField = document.createElement('p');
            var bLbl = document.createElement('strong');
            bLbl.textContent = formLabels1C5[i] + ': ';
            pField.appendChild(bLbl);
            pField.appendChild(document.createTextNode(vals[i] || ''));
            paper.appendChild(pField);
          }
          var pEssay = document.createElement('p');
          pEssay.textContent = vals[vals.length - 1] || '';
          paper.appendChild(pEssay);
        } else {
          var pText = document.createElement('p');
          pText.textContent = vals[0] || '';
          paper.appendChild(pText);
        }
        box.appendChild(paper);

        var fbInputId = 'fb-' + code + '-' + meta.id;
        var lbl = document.createElement('label');
        lbl.className = 'teacher-feedback-label';
        lbl.setAttribute('for', fbInputId);
        lbl.textContent = 'Coment\u00E1rio e corre\u00E7\u00E3o do professor:';
        box.appendChild(lbl);

        var textarea = document.createElement('textarea');
        textarea.setAttribute('id', fbInputId);
        textarea.className = 'teacher-feedback-input';
        textarea.rows = 3;
        textarea.placeholder = 'Escreva elogios, corre\u00E7\u00F5es e sugest\u00F5es para o aluno...';
        textarea.value = st.feedback || '';
        box.appendChild(textarea);

        var actRow = document.createElement('div');
        actRow.className = 'teacher-feedback-actions';
        var saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn-action btn-primary save-feedback-btn';
        saveBtn.textContent = 'Devolver corre\u00E7\u00E3o';
        actRow.appendChild(saveBtn);

        var savedMsg = document.createElement('span');
        savedMsg.className = 'feedback-saved-msg';
        savedMsg.setAttribute('role', 'status');
        actRow.appendChild(savedMsg);
        box.appendChild(actRow);

        saveBtn.addEventListener('click', function () {
          var fbText = textarea.value.trim();
          if (!fbText) {
            uiAlert('Escreva um coment\u00E1rio para o aluno antes de devolver a corre\u00E7\u00E3o.');
            return;
          }
          // TODO(backend): enviar feedback para API e notificar o aluno
          var latest = loadActivityStateFor(meta.lesson, code, meta.id) || st;
          latest.feedback = fbText;
          latest.reviewedAt = new Date().toISOString();
          saveActivityStateFor(meta.lesson, code, meta.id, latest);
          statusBadge.className = 'tag tag-status-done';
          statusBadge.textContent = 'Corrigida';
          savedMsg.textContent = 'Corre\u00E7\u00E3o devolvida com sucesso!';
        });

        openSec.appendChild(box);
      });

      if (!hasAnyOpen) {
        var noOpen = document.createElement('p');
        noOpen.className = 'ex-instr';
        noOpen.textContent = 'Nenhuma produ\u00E7\u00E3o escrita enviada por este aluno ainda.';
        openSec.appendChild(noOpen);
      }

      body.appendChild(openSec);
      card.appendChild(body);
      container.appendChild(card);
    });
  }


  /* ==================== LOGIN, SESSÃO, UNIDADES & ASSUNTOS ==================== */
  function logoutAll() {
    stopSpeech();
    stopActiveRecording();
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(TEACHER_STORAGE_KEY);
    } catch (e) {}
    lastSyncedStudentCode = '';
    window.location.hash = '#/login';
  }

  document.addEventListener('click', function (e) {
    var logoutLink = e.target.closest ? e.target.closest('.logout-link') : null;
    if (logoutLink) {
      e.preventDefault();
      logoutAll();
    }
  });

  function initLoginAndMenus() {
    var studentInput = document.getElementById('student-id');
    var studentForm = document.getElementById('student-login-form');
    var teacherForm = document.getElementById('teacher-login-form');
    var teacherEmailInput = document.getElementById('teacher-email');
    var teacherPassInput = document.getElementById('teacher-password');

    if (studentInput) {
      var saved = getStudentCode();
      if (saved) studentInput.value = saved;
    }

    if (studentForm) {
      studentForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var code = studentInput ? studentInput.value.trim().toUpperCase() : '';
        if (!code) return;
        try {
          localStorage.removeItem(TEACHER_STORAGE_KEY);
          localStorage.setItem(STORAGE_KEY, code);
        } catch (e) {}
        lastSyncedStudentCode = code;
        Object.keys(lessonControllers).forEach(function (lc) {
          lessonControllers[lc].sync();
        });
        window.location.hash = '#/unidades';
      });
    }

    if (teacherForm) {
      var teacherStatus = document.getElementById('teacher-login-status');
      var showTeacherDevMsg = function (event) {
        event.preventDefault();
        if (teacherStatus) {
          // TODO(backend): fluxo real de recuperação de senha e cadastro docente
          teacherStatus.textContent = 'Painel do professor em desenvolvimento.';
          teacherStatus.hidden = false;
        }
      };

      teacherForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var email = teacherEmailInput ? teacherEmailInput.value.trim().toLowerCase() : '';
        var pass = teacherPassInput ? teacherPassInput.value : '';
        if (email === TEST_TEACHER_EMAIL && pass.length > 0) {
          // TODO(backend): validar credenciais do professor no servidor com sessão segura
          if (teacherStatus) teacherStatus.hidden = true;
          try {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.setItem(TEACHER_STORAGE_KEY, TEST_TEACHER_EMAIL);
          } catch (e) {}
          lastSyncedStudentCode = '';
          window.location.hash = '#/professor';
          return;
        }
        showTeacherDevMsg(event);
      });

      teacherForm.querySelectorAll('.box-footer-links a').forEach(function (link) {
        link.addEventListener('click', showTeacherDevMsg);
      });
    }

    var unit1Btn = document.getElementById('box-u1');
    if (unit1Btn) {
      unit1Btn.addEventListener('click', function () {
        if (unit1Btn.classList.contains('locked') || unit1Btn.classList.contains('soon')) return;
        window.location.hash = '#/assuntos';
      });
    }

    var navMap = {
      'box-1a': '#/licao/1A',
      'box-1b': '#/licao/1B',
      'box-1c': '#/licao/1C'
    };
    Object.keys(navMap).forEach(function (btnId) {
      var btn = document.getElementById(btnId);
      if (btn) {
        btn.addEventListener('click', function () {
          window.location.hash = navMap[btnId];
        });
      }
    });
  }


  /* ==================== ROTEAMENTO POR HASH, PROTEÇÃO & FOCO NO H1 ==================== */
  var ROUTES = {
    '#/login':     { view: 'login',     title: 'Diffusion \u2014 Login' },
    '#/professor': { view: 'professor', title: 'Diffusion \u2014 Painel do Professor' },
    '#/unidades':  { view: 'unidades',  title: 'Diffusion \u2014 \u00C1rea do Aluno' },
    '#/assuntos':  { view: 'assuntos',  title: 'Diffusion \u2014 Unidade 1 (1A \u2013 1C)' },
    '#/licao/1A':  { view: 'licao/1A',  title: 'Diffusion \u2014 Unidade 1 \u2022 1A \u2022 Welcome to the Sunrise Club' },
    '#/licao/1B':  { view: 'licao/1B',  title: 'Diffusion \u2014 Unidade 1 \u2022 1B \u2022 International Week at the Sunrise Club' },
    '#/licao/1C':  { view: 'licao/1C',  title: 'Diffusion \u2014 Unidade 1 \u2022 1C \u2022 Sign-up Day at the Sunrise Club' }
  };

  var lastSyncedStudentCode = null;
  var initialRouteHandled = false;

  function normalizeHash(rawHash) {
    if (!rawHash || rawHash === '#' || rawHash === '#/') return '#/login';
    if (/^#\/licao\/1[abc]$/i.test(rawHash)) {
      return '#/licao/' + rawHash.slice(-2).toUpperCase();
    }
    if (rawHash.toLowerCase() === '#/professor') return '#/professor';
    return ROUTES[rawHash] ? rawHash : '#/login';
  }

  function handleRoute() {
    var rawHash = window.location.hash;
    var canonical = normalizeHash(rawHash);

    if (canonical === '#/professor') {
      if (!hasTeacherSession()) canonical = '#/login';
    } else if (canonical !== '#/login') {
      if (!hasStudentSession()) canonical = '#/login';
    }

    if (rawHash !== canonical) {
      try {
        window.history.replaceState(null, '', canonical);
      } catch (e) {
        window.location.hash = canonical;
        return;
      }
    }

    stopSpeech();
    stopActiveRecording();

    var currentStudent = getStudentCode();
    if (lastSyncedStudentCode !== currentStudent) {
      lastSyncedStudentCode = currentStudent;
      Object.keys(lessonControllers).forEach(function (lc) {
        lessonControllers[lc].sync();
      });
    }

    updateGlobalHeader(canonical);
    updateBreadcrumb(canonical);
    updateUnitsAndAssuntosProgress();
    applyDebugVisibility();

    if (canonical === '#/professor') {
      renderTeacherDashboard();
    }

    var route = ROUTES[canonical];
    var activeSection = null;
    document.querySelectorAll('.view').forEach(function (sec) {
      var isMatch = sec.getAttribute('data-view') === route.view;
      sec.classList.toggle('active', isMatch);
      sec.hidden = !isMatch;
      if (isMatch) activeSection = sec;
    });

    if (canonical.indexOf('#/licao/') === 0) {
      handleSupportMaterialFirstVisit(canonical.slice('#/licao/'.length));
    }

    document.title = route.title;
    window.scrollTo(0, 0);

    // Levar o foco para o <h1> da tela ativa ao navegar entre rotas
    if (initialRouteHandled && activeSection) {
      var h1 = activeSection.querySelector('h1');
      if (h1 && typeof h1.focus === 'function') {
        if (!h1.getAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
        try {
          h1.focus({ preventScroll: true });
        } catch (e) {
          try { h1.focus(); } catch (err) {}
        }
      }
    }
    initialRouteHandled = true;
  }


  /* ==================== INICIALIZAÇÃO ==================== */
  migrateLegacyStorage();
  populateSelectOptions();
  initVisualFigures();
  syncSlowButtons();
  applyDebugVisibility();

  if (!ttsOk) {
    document.querySelectorAll('.tts-note').forEach(function (n) { n.hidden = false; });
    document.querySelectorAll('.listen-btn').forEach(function (b) { b.disabled = true; });
  }

  document.querySelectorAll('.view-licao[data-lesson]').forEach(function (sectionEl) {
    var lessonCode = sectionEl.getAttribute('data-lesson');
    lessonControllers[lessonCode] = initLesson(sectionEl, lessonCode);
  });

  assignDescriptiveAriaLabels();

  lastSyncedStudentCode = getStudentCode();
  initLoginAndMenus();
  updateUnitsAndAssuntosProgress();

  window.addEventListener('hashchange', handleRoute);
  handleRoute();
})();
