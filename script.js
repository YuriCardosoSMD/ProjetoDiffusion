(function () {
  'use strict';

  /* ==========================================================================
   * DIFFUSION — Aplicação SPA (HTML + CSS + JS puro em ES5)
   *
   * ÍNDICE DE SEÇÕES:
   *   1. CONFIGURAÇÃO, CONSTANTES & UTILITÁRIOS GERAIS
   *   2. SESSÃO, CACHE, FILA OFFLINE (OUTBOX) & RPCs SUPABASE
   *   3. COMPONENTES DE UI (DIÁLOGO, SENHA, CREDENCIAIS & CABEÇALHO)
   *   4. MÍDIA & ACESSIBILIDADE (SELECTS, FIGURAS, TTS & GRAVAÇÃO)
   *   5. MOTOR DE LIÇÕES & ATIVIDADES DO ALUNO
   *   6. PAINEL DO PROFESSOR (ALUNOS, PROGRESSO & CORREÇÕES)
   *   7. AUTENTICAÇÃO & ROTEAMENTO SPA POR HASH
   *   8. INICIALIZAÇÃO
   * ========================================================================== */


  /* ==================== 1. CONFIGURAÇÃO, CONSTANTES & UTILITÁRIOS GERAIS ==================== */
  var MIGRATION_KEY = 'diffusion_v2_migrated';
  var SESSION_KEY = 'diffusion_v2_db_session';
  var OUTBOX_KEY = 'diffusion_v2_db_outbox';
  var CACHE_KEY = 'diffusion_v2_db_cache';
  var TEACHER_REVIEW_FIELDS = ['feedback', 'teacherScore', 'teacherConfirmed', 'reviewedAt'];

  var NAME_MIN_LEN = 2;
  var NAME_MAX_LEN = 100;
  var EMAIL_MAX_LEN = 254;
  var PASSWORD_MIN_LEN = 6;
  var PASSWORD_MAX_LEN = 72;
  var SEARCH_MAX_LEN = 100;
  var SHORT_ANSWER_MAX_LEN = 500;
  var OPEN_ANSWER_MAX_LEN = 10000;
  var FEEDBACK_MAX_LEN = 3000;

  var LESSON_ORDER = ['1A', '1B', '1C'];
  var SKILL_LABELS = { reading: 'Reading', writing: 'Writing', speaking: 'Speaking', listening: 'Listening' };
  var MODE_LABELS = { graded: 'Avaliada', open: 'Produ\u00E7\u00E3o escrita', practice: 'Pr\u00E1tica em aula' };

  var UNITS_META = [
    { num: 1, btnId: 'box-u1', lessons: ['1A', '1B', '1C'] },
    { num: 2, btnId: 'box-u2', lessons: [] },
    { num: 3, btnId: 'box-u3', lessons: [] },
    { num: 4, btnId: 'box-u4', lessons: [] },
    { num: 5, btnId: 'box-u5', lessons: [] },
    { num: 6, btnId: 'box-u6', lessons: [] }
  ];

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

  /* ---------- Utilitários gerais, DOM e validações de formulário ---------- */
  function cloneJson(obj) {
    return obj == null ? null : JSON.parse(JSON.stringify(obj));
  }
  function stateKey(code, lesson, activity) {
    return code + '|' + lesson + '|' + activity;
  }
  function readJsonKey(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJsonKey(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function formatDate(iso) {
    var d = iso ? new Date(iso) : null;
    return d && !isNaN(d.getTime()) ? d.toLocaleDateString('pt-BR') : '\u2014';
  }
  function pctOf(sc) { return sc.total ? Math.round(sc.score / sc.total * 100) : 0; }

  function siteUrl() {
    return window.location.origin + window.location.pathname;
  }

  function copyText(text) {
    if (window.navigator.clipboard && window.navigator.clipboard.writeText) {
      return window.navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'absolute';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (ok) resolve(); else reject();
    });
  }

  function normalizeSearch(t) {
    t = String(t || '');
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return t.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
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

  function formatCharNum(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function attachCharCounter(field, maxLen) {
    if (!field || field._charCounterEl) return;
    var counter = document.createElement('div');
    counter.className = 'char-counter';
    counter.setAttribute('aria-live', 'polite');
    var update = function () {
      var len = (field.value || '').length;
      counter.textContent = formatCharNum(len) + '/' + formatCharNum(maxLen);
      counter.classList.toggle('char-counter-limit', len >= maxLen);
    };
    field._charCounterEl = counter;
    field._syncCharCounter = update;
    field.addEventListener('input', update);
    if (field.parentNode) {
      field.parentNode.insertBefore(counter, field.nextSibling);
    }
    update();
  }

  function validateNameInput(rawName, emptyMsg) {
    var clean = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!clean) return { value: '', error: emptyMsg || 'Informe o nome completo.' };
    if (clean.length < NAME_MIN_LEN) {
      return { value: clean, error: 'O nome precisa ter pelo menos ' + NAME_MIN_LEN + ' caracteres.' };
    }
    if (clean.length > NAME_MAX_LEN) {
      return { value: clean, error: 'O nome pode ter no m\u00E1ximo ' + NAME_MAX_LEN + ' caracteres.' };
    }
    return { value: clean, error: '' };
  }

  function validateEmailInput(rawEmail, isOptional) {
    var clean = String(rawEmail || '').trim().toLowerCase();
    if (!clean) {
      return { value: '', error: isOptional ? '' : 'Informe o e-mail.' };
    }
    if (clean.length > EMAIL_MAX_LEN) {
      return { value: clean, error: 'O e-mail pode ter no m\u00E1ximo ' + EMAIL_MAX_LEN + ' caracteres.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return { value: clean, error: 'E-mail inv\u00E1lido.' };
    }
    return { value: clean, error: '' };
  }

  // Nunca corta a senha em silêncio: bloqueia e avisa caso passe de 72 caracteres.
  function validatePasswordInput(rawPwd, requireMin, emptyMsg) {
    var pwd = String(rawPwd == null ? '' : rawPwd);
    if (!pwd) return emptyMsg || 'Informe a senha.';
    if (pwd.length > PASSWORD_MAX_LEN) {
      return 'A senha n\u00E3o pode ultrapassar ' + PASSWORD_MAX_LEN + ' caracteres.';
    }
    if (requireMin && pwd.length < PASSWORD_MIN_LEN) {
      return 'A senha precisa ter pelo menos ' + PASSWORD_MIN_LEN + ' caracteres.';
    }
    return '';
  }


  /* ==================== 2. SESSÃO, CACHE, FILA OFFLINE (OUTBOX) & RPCs SUPABASE ==================== */
  // Os dados ficam no Supabase (PostgreSQL). O navegador mantém só:
  //  - a sessão (token) do usuário logado;
  //  - um cache para funcionar rápido e offline;
  //  - uma fila (outbox) de gravações pendentes, reenviadas quando a conexão volta.
  // Rascunhos e "material já visto" continuam locais (por aparelho).
  var dbConfig = window.DIFFUSION_CONFIG || {};
  var sb = (window.supabase && typeof window.supabase.createClient === 'function' &&
            dbConfig.supabaseUrl && dbConfig.supabaseKey)
    ? window.supabase.createClient(dbConfig.supabaseUrl, dbConfig.supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      })
    : null;

  var DB = {
    session: null,   // { token, role: 'teacher'|'student', email, name, code }
    students: {},    // código -> { code, name, email, teacher, createdAt }
    states: {}       // 'código|lição|atividade' -> estado da atividade
  };
  var outbox = [];
  var outboxBusy = false;
  var outboxRetryTimer = null;
  var lastTeacherRefresh = 0;
  var lastStudentRefresh = 0;

  function dbRpc(fn, args) {
    if (!sb) {
      return Promise.reject({ message: 'BANCO_NAO_CONFIGURADO' });
    }
    return sb.rpc(fn, args || {}).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }
  // Erro devolvido pelo PostgreSQL (tem código SQL) x falha de rede.
  function isServerError(err) {
    return !!(err && typeof err.code === 'string' && err.code.length > 0);
  }
  function errorHas(err, token) {
    return !!(err && String(err.message || '').indexOf(token) > -1);
  }

  function friendlyDbError(err) {
    var code = err && err.code ? String(err.code) : '';
    var status = err && typeof err.status === 'number' ? err.status : 0;
    if (status === 429 || code === '429' || code === 'over_request_rate_limit' || errorHas(err, 'rate limit')) {
      return 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.';
    }
    if (code === '23505') {
      return 'J\u00E1 existe um professor cadastrado com este e-mail.';
    }
    if (code === '23514' || errorHas(err, 'TEXTO_LONGO')) {
      return 'Um dos campos ultrapassou o limite m\u00E1ximo de caracteres permitido.';
    }
    var MSG = {
      LOGIN_INVALIDO: 'E-mail ou senha inv\u00E1lidos.',
      CODIGO_OU_PIN_INVALIDO: 'C\u00F3digo ou PIN incorretos. Confira com seu professor.',
      PIN_NAO_DEFINIDO: 'Este aluno ainda n\u00E3o tem PIN. Pe\u00E7a ao professor para gerar um.',
      MUITAS_TENTATIVAS: 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.',
      EMAIL_EM_USO: 'J\u00E1 existe um professor cadastrado com este e-mail.',
      EMAIL_INVALIDO: 'E-mail inv\u00E1lido.',
      SENHA_FRACA: 'A senha precisa ter de ' + PASSWORD_MIN_LEN + ' a ' + PASSWORD_MAX_LEN + ' caracteres.',
      SENHA_LONGA: 'A senha n\u00E3o pode ultrapassar ' + PASSWORD_MAX_LEN + ' caracteres.',
      RECUPERACAO_INVALIDA: 'E-mail ou chave de recupera\u00E7\u00E3o incorretos.',
      SENHA_ATUAL_INCORRETA: 'Senha atual incorreta.'
    };
    var k;
    for (k in MSG) {
      if (MSG.hasOwnProperty(k) && errorHas(err, k)) return MSG[k];
    }
    if (errorHas(err, 'BANCO_NAO_CONFIGURADO')) return 'Banco de dados indispon\u00EDvel: confira o arquivo config.js e a conex\u00E3o com a internet.';
    if (errorHas(err, 'SESSAO_INVALIDA')) return 'Sua sess\u00E3o expirou. Entre novamente.';
    if (errorHas(err, 'NOME_INVALIDO')) return 'O nome precisa ter entre ' + NAME_MIN_LEN + ' e ' + NAME_MAX_LEN + ' caracteres.';
    if (errorHas(err, 'NOTA_INVALIDA')) return 'Nota inv\u00E1lida.';
    if (errorHas(err, 'ALUNO_NAO_ENCONTRADO')) return 'Aluno n\u00E3o encontrado.';
    if (errorHas(err, 'ATIVIDADE_NAO_ENTREGUE')) return 'O aluno ainda n\u00E3o entregou esta atividade.';
    if (!isServerError(err)) return 'Sem conex\u00E3o com o servidor. Verifique a internet e tente de novo.';
    return 'N\u00E3o foi poss\u00EDvel concluir a opera\u00E7\u00E3o no servidor. Tente novamente em instantes.';
  }

  /* ---------- Sessão, cache local e restauração no boot ---------- */
  function persistCache() {
    writeJsonKey(CACHE_KEY, { students: DB.students, states: DB.states });
  }
  function applyServerPayload(data) {
    var students = {};
    var states = {};
    (data.students || []).forEach(function (s) {
      students[s.code] = {
        code: s.code, name: s.name, email: s.email || '',
        teacher: s.teacher_email, createdAt: s.created_at, hasPin: !!s.has_pin
      };
    });
    (data.states || []).forEach(function (r) {
      states[stateKey(r.code, r.lesson, r.activity)] = r.state;
    });
    DB.students = students;
    DB.states = states;
    // Reaplica gravações locais ainda não enviadas, para não "voltar no tempo".
    outbox.forEach(function (op) { if (op.local) applyLocalOp(op.local); });
    persistCache();
  }
  function setSession(sess) {
    DB.session = sess;
    writeJsonKey(SESSION_KEY, sess);
  }
  function clearLocalData() {
    setSession(null);
    DB.students = {};
    DB.states = {};
    outbox = [];
    writeJsonKey(OUTBOX_KEY, null);
    writeJsonKey(CACHE_KEY, null);
    updateSyncStatus();
  }

  // Busca no servidor tudo o que a sessão pode ver.
  function dbLoadSession(token) {
    return dbRpc('obter_dados_sessao', { p_token: token }).then(function (data) {
      setSession({
        token: token,
        role: data.role,
        email: data.teacher ? data.teacher.email : '',
        name: data.teacher ? data.teacher.name : (data.student ? data.student.name : ''),
        code: data.student ? data.student.code : '',
        hasRecovery: data.teacher ? !!data.teacher.has_recovery : false
      });
      applyServerPayload(data);
      if (data.role === 'teacher') lastTeacherRefresh = Date.now();
      else lastStudentRefresh = Date.now();
      return data;
    });
  }

  // Chamado na abertura da página: restaura a sessão salva.
  function dbBoot() {
    outbox = readJsonKey(OUTBOX_KEY, []) || [];
    var saved = readJsonKey(SESSION_KEY, null);
    if (!saved || !saved.token) return Promise.resolve();
    DB.session = saved;
    return dbLoadSession(saved.token).then(function () {
      flushOutbox();
    }, function (err) {
      if (isServerError(err)) {
        clearLocalData();          // sessão expirada/inválida → volta ao login
      } else {
        var cache = readJsonKey(CACHE_KEY, null) || {};   // offline → usa o último cache
        DB.students = cache.students || {};
        DB.states = cache.states || {};
        updateSyncStatus('offline');
      }
    });
  }

  function dbRefresh(minIntervalMs) {
    if (!DB.session || outbox.length) return Promise.resolve(false);
    var isTeacher = DB.session.role === 'teacher';
    var last = isTeacher ? lastTeacherRefresh : lastStudentRefresh;
    if (Date.now() - last < (minIntervalMs || 0)) return Promise.resolve(false);
    var before = JSON.stringify([DB.students, DB.states]);
    return dbLoadSession(DB.session.token).then(function () {
      return JSON.stringify([DB.students, DB.states]) !== before;
    }, function () { return false; });
  }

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
    return DB.session && DB.session.role === 'student' ? DB.session.code : '';
  }

  function hasStudentSession() {
    return !!getStudentCode();
  }

  function getTeacherEmail() {
    return DB.session && DB.session.role === 'teacher' ? DB.session.email : '';
  }

  function hasTeacherSession() {
    return !!getTeacherEmail();
  }


  /* ---------- Fila de gravações offline (outbox) ---------- */
  function applyLocalOp(local) {
    var k = stateKey(local.code, local.lesson, local.activity);
    if (local.type === 'delete') {
      delete DB.states[k];
    } else if (local.type === 'set') {
      DB.states[k] = cloneJson(local.state);
    } else if (local.type === 'review') {
      var st = DB.states[k];
      if (!st) return;
      ['feedback', 'teacherScore', 'reviewedAt'].forEach(function (f) { delete st[f]; });
      Object.keys(local.review).forEach(function (f) {
        if (local.review[f] !== null && local.review[f] !== undefined) st[f] = local.review[f];
      });
    }
  }
  function enqueue(fn, args, local) {
    if (local) applyLocalOp(local);
    persistCache();
    outbox.push({ fn: fn, args: args, local: local || null });
    writeJsonKey(OUTBOX_KEY, outbox);
    flushOutbox();
  }
  function flushOutbox() {
    if (outboxBusy) return;
    if (!outbox.length) { updateSyncStatus(); return; }
    outboxBusy = true;
    updateSyncStatus('saving');
    var op = outbox[0];
    dbRpc(op.fn, op.args).then(function () {
      outbox.shift();
      writeJsonKey(OUTBOX_KEY, outbox);
      outboxBusy = false;
      flushOutbox();
    }, function (err) {
      outboxBusy = false;
      if (isServerError(err)) {
        // O servidor recusou (ex.: sessão expirada): descarta e avisa.
        outbox.shift();
        writeJsonKey(OUTBOX_KEY, outbox);
        uiAlert('N\u00E3o foi poss\u00EDvel salvar uma altera\u00E7\u00E3o. ' + friendlyDbError(err));
        flushOutbox();
      } else {
        updateSyncStatus('offline');
        if (outboxRetryTimer) clearTimeout(outboxRetryTimer);
        outboxRetryTimer = setTimeout(flushOutbox, 15000);
      }
    });
  }
  window.addEventListener('online', flushOutbox);

  function updateSyncStatus(mode) {
    var elx = document.getElementById('sync-status');
    if (!elx) return;
    var n = outbox.length;
    if (mode === 'offline' || (n && !outboxBusy && mode !== 'saving')) {
      elx.textContent = '\u26A0 Sem conex\u00E3o' + (n ? ' \u2014 ' + n + ' altera\u00E7\u00E3o(\u00F5es) pendente(s)' : '');
      elx.className = 'sync-status sync-offline';
    } else if (mode === 'saving' || n) {
      elx.textContent = 'Salvando\u2026';
      elx.className = 'sync-status sync-saving';
    } else {
      elx.textContent = DB.session ? '\u2713 Salvo' : '';
      elx.className = 'sync-status sync-ok';
    }
  }

  /* ---------- Consultas em memória, rascunhos e chamadas RPC ---------- */
  function loadStudents() { return DB.students; }
  function getStudent(code) { return DB.students[code] || null; }
  function getStudentName(code) { var s = getStudent(code); return s ? s.name : ''; }

  function getStudentsOfTeacher(email) {
    var map = loadStudents();
    return Object.keys(map).map(function (k) { return map[k]; })
      .filter(function (s) { return s.teacher === email; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }); });
  }

  // Logins e contas devolvem { error } em vez de lançar exceção,
  // para o banco conseguir registrar a tentativa errada (limite de tentativas).
  function unwrapResult(data) {
    if (data && data.error) throw { message: data.error, code: 'APP' };
    return data;
  }
  function dbStudentLogin(code, pin) {
    return dbRpc('aluno_login', { p_codigo: code, p_pin: pin }).then(unwrapResult)
      .then(function (r) { return dbLoadSession(r.token); });
  }
  function dbTeacherLogin(email, password) {
    return dbRpc('professor_login', { p_email: email, p_senha: password }).then(unwrapResult)
      .then(function (r) { return dbLoadSession(r.token); });
  }

  function dbTeacherSignup(name, email, password) {
    return dbRpc('professor_cadastro', { p_nome: name, p_email: email, p_senha: password })
      .then(unwrapResult)
      .then(function (r) {
        return dbLoadSession(r.token).then(function () { return r.recovery_key || ''; });
      });
  }

  function dbTeacherResetPassword(email, recoveryKey, newPassword) {
    return dbRpc('professor_redefinir_senha', { p_email: email, p_chave_recuperacao: recoveryKey, p_nova_senha: newPassword })
      .then(unwrapResult)
      .then(function (r) { return dbLoadSession(r.token).then(function () { return r.recovery_key; }); });
  }
  function dbTeacherChangePassword(current, next) {
    return dbRpc('professor_alterar_senha', { p_token: DB.session.token, p_atual: current, p_nova: next })
      .then(unwrapResult);
  }
  function dbTeacherNewRecoveryKey(password) {
    return dbRpc('professor_nova_chave_recuperacao', { p_token: DB.session.token, p_senha: password })
      .then(unwrapResult)
      .then(function (r) {
        DB.session.hasRecovery = true;
        setSession(DB.session);
        return r.recovery_key;
      });
  }
  function dbResetStudentPin(code) {
    return dbRpc('professor_redefinir_pin_aluno', { p_token: DB.session.token, p_codigo: code }).then(function (r) {
      if (DB.students[code]) { DB.students[code].hasPin = true; persistCache(); }
      return r.pin;
    });
  }
  function dbLogout() {
    var token = DB.session && DB.session.token;
    clearLocalData();
    if (token) dbRpc('sair', { p_token: token }).then(null, function () {});
  }
  function dbCreateStudent(name, email) {
    return dbRpc('criar_aluno', {
      p_token: DB.session.token, p_nome: name, p_email: email || null
    }).then(function (s) {
      DB.students[s.code] = {
        code: s.code, name: s.name, email: s.email || '',
        teacher: s.teacher_email, createdAt: s.created_at, hasPin: !!s.has_pin
      };
      persistCache();
      return { student: DB.students[s.code], pin: s.pin };   // o PIN NÃO é guardado em DB/cache
    });
  }
  // Aluno grava o próprio progresso (os campos do professor são preservados).
  function dbStudentSave(lessonCode, activityId, state) {
    var code = getStudentCode();
    if (!code) return;
    var old = DB.states[stateKey(code, lessonCode, activityId)];
    if (old && old.done) return;   // envio único
    var merged = cloneJson(state);
    TEACHER_REVIEW_FIELDS.forEach(function (f) { delete merged[f]; });
    if (old) TEACHER_REVIEW_FIELDS.forEach(function (f) { if (old[f] !== undefined) merged[f] = old[f]; });
    enqueue('aluno_salvar',
      { p_token: DB.session.token, p_licao: lessonCode, p_atividade: activityId, p_estado: merged },
      { type: 'set', code: code, lesson: lessonCode, activity: activityId, state: merged });
  }
  function dbStudentResetLesson(lessonCode) {
    var code = getStudentCode();
    if (!code) return;
    Object.keys(DB.states).forEach(function (k) {
      if (k.indexOf(code + '|' + lessonCode + '|') === 0) delete DB.states[k];
    });
    enqueue('aluno_reiniciar_licao', { p_token: DB.session.token, p_licao: lessonCode }, null);
  }
  // Professor corrige: feedback, nota ajustada e confirmação de prática.
  function dbTeacherReview(code, lessonCode, activityId, review) {
    enqueue('professor_corrigir',
      { p_token: DB.session.token, p_codigo: code, p_licao: lessonCode, p_atividade: activityId, p_revisao: review },
      { type: 'review', code: code, lesson: lessonCode, activity: activityId, review: review });
  }
  // Professor libera refação (a tentativa anterior vai para o histórico no banco).
  function dbTeacherReopen(code, lessonCode, activityId) {
    enqueue('professor_reabrir',
      { p_token: DB.session.token, p_codigo: code, p_licao: lessonCode, p_atividade: activityId },
      { type: 'delete', code: code, lesson: lessonCode, activity: activityId });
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
    if (!studentCode) return null;
    return cloneJson(DB.states[stateKey(studentCode, lessonCode, activityId)] || null);
  }

  function loadActivityState(lessonCode, activityId) {
    return loadActivityStateFor(lessonCode, getStudentCode(), activityId);
  }

  function saveActivityState(lessonCode, activityId, state) {
    dbStudentSave(lessonCode, activityId, state);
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


  /* ==================== 3. COMPONENTES DE UI (DIÁLOGO, SENHA, CREDENCIAIS & CABEÇALHO) ==================== */
  /* ---------- Diálogo modal acessível (<dialog>) ---------- */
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

  /* ---------- Mostrar/ocultar senha e cartões de credenciais ---------- */
  function resetPasswordTogglesIn(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.pwd-toggle-btn').forEach(function (btn) {
      var wrap = btn.parentNode;
      var inp = wrap ? wrap.querySelector('input') : null;
      if (inp && inp.type === 'text') inp.type = 'password';
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = 'Mostrar';
      var lbl = btn.getAttribute('aria-label') || 'Mostrar senha';
      btn.setAttribute('aria-label', lbl.replace(/^Ocultar\b/, 'Mostrar'));
    });
  }

  function initPasswordToggles() {
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.pwd-toggle-btn') : null;
      if (!btn) return;
      var wrap = btn.parentNode;
      var inp = wrap ? wrap.querySelector('input') : null;
      if (!inp) return;
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.textContent = show ? 'Ocultar' : 'Mostrar';
      var lbl = btn.getAttribute('aria-label') || 'Mostrar senha';
      btn.setAttribute('aria-label', show
        ? lbl.replace(/^Mostrar\b/, 'Ocultar')
        : lbl.replace(/^Ocultar\b/, 'Mostrar'));
    });
    document.addEventListener('reset', function (e) {
      if (e.target) resetPasswordTogglesIn(e.target);
    });
  }

  function studentAccessRows(name, code, pin) {
    return [['Aluno', name], ['C\u00F3digo', code], ['PIN', pin], ['Site', siteUrl()]];
  }

  function buildCredentialCard(title, rows, note) {
    var card = el('div', 'credential-card');
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', title);
    card.appendChild(el('strong', 'credential-title', title));
    var dl = el('dl', 'credential-list');
    rows.forEach(function (r) {
      dl.appendChild(el('dt', null, r[0]));
      dl.appendChild(el('dd', 'credential-value', r[1]));
    });
    card.appendChild(dl);
    if (note) card.appendChild(el('p', 'credential-note', note));
    var text = title + '\n' + rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n');
    var actions = el('div', 'teacher-feedback-actions');
    var btn = el('button', 'btn-action btn-secondary btn-inline', 'Copiar');
    btn.type = 'button';
    var msg = el('span', 'feedback-saved-msg');
    msg.setAttribute('role', 'status');
    btn.addEventListener('click', function () {
      copyText(text).then(function () { msg.textContent = 'Copiado!'; },
        function () { msg.textContent = 'N\u00E3o foi poss\u00EDvel copiar. Selecione o texto e copie manualmente.'; });
    });
    actions.appendChild(btn);
    actions.appendChild(msg);
    card.appendChild(actions);
    return card;
  }

  /* ---------- Cabeçalho global e trilha de navegação (breadcrumb) ---------- */
  function updateGlobalHeader(canonicalRoute) {
    var globalHeader = document.getElementById('global-header');
    var roleBadge = document.getElementById('global-role-badge');
    var sessionBox = document.getElementById('global-session');
    var homeLink = globalHeader ? globalHeader.querySelector('.brand-home-link') : null;
    if (!globalHeader || !sessionBox) return;

    if (isPublicRoute(canonicalRoute)) {
      globalHeader.hidden = true;
      return;
    }

    globalHeader.hidden = false;
    sessionBox.innerHTML = '';

    if (isTeacherRoute(canonicalRoute)) {
      if (roleBadge) roleBadge.textContent = '\u00C1rea do Professor';
      if (homeLink) homeLink.href = '#/professor';
      sessionBox.appendChild(document.createTextNode('Professor: '));
      var strongTeacher = document.createElement('strong');
      var tName = DB.session && DB.session.name;
      strongTeacher.textContent = tName ? tName + ' (' + getTeacherEmail() + ')' : getTeacherEmail();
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

    var knownName = getStudentName(code);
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

    if (isPublicRoute(canonicalRoute)) {
      nav.hidden = true;
      list.innerHTML = '';
      return;
    }

    nav.hidden = false;
    list.innerHTML = '';

    var items = [];
    if (isTeacherRoute(canonicalRoute)) {
      var trb = parseTeacherRoute(canonicalRoute) || { page: '#/professor' };
      if (trb.page === '#/professor') {
        items.push({ label: 'Painel do Professor', href: null });
      } else {
        items.push({ label: 'Painel do Professor', href: '#/professor' });
        if (TEACHER_PAGES[trb.page]) {
          items.push({ label: TEACHER_PAGES[trb.page].title, href: null });
        } else {
          var studentHref = studentBase(trb.code);
          items.push({ label: 'Meus alunos', href: '#/professor/alunos' });
          items.push({ label: getStudentName(trb.code) || trb.code, href: trb.page === 'aluno' ? null : studentHref });
          if (trb.page === 'unidade' || trb.page === 'licao') {
            items.push({ label: 'Unidade ' + trb.unit, href: trb.page === 'licao' ? studentHref + '/unidade/' + trb.unit : null });
          }
          if (trb.page === 'licao') items.push({ label: trb.lesson, href: null });
        }
      }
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


  /* ==================== 4. MÍDIA & ACESSIBILIDADE (SELECTS, FIGURAS, TTS & GRAVAÇÃO) ==================== */
  /* ---------- Dicionário de <select data-opts>, rótulos ARIA e figuras ---------- */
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

  /* ---------- Leitura de voz (TTS) e áudio gravado ---------- */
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

  /* ---------- Gravação de fala no Speaking (MediaRecorder) ---------- */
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


  /* ==================== 5. MOTOR DE LIÇÕES & ATIVIDADES DO ALUNO ==================== */
  var lessonControllers = {};

  /* ---------- Normalização e controles de questão ---------- */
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

  /* ---------- Progresso das unidades e assuntos ---------- */
  function countCompletedInLesson(lessonCode, studentCode) {
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl) return { done: 0, total: 0 };
    var code = studentCode || getStudentCode();
    var doneCount = 0;
    ctrl.activityIds.forEach(function (actId) {
      var s = loadActivityStateFor(lessonCode, code, actId);
      if (s && s.done) doneCount++;
    });
    return { done: doneCount, total: ctrl.activityIds.length };
  }

  function getUnitsStatusFor(code) {
    var prevDone = true;
    return UNITS_META.map(function (u) {
      var info = { num: u.num, lessons: u.lessons, done: 0, total: 0, status: 'available' };
      if (!prevDone) { info.status = 'locked'; return info; }
      if (u.lessons.length === 0) { info.status = 'soon'; prevDone = false; return info; }
      u.lessons.forEach(function (lc) {
        var s = countCompletedInLesson(lc, code);
        info.done += s.done;
        info.total += s.total;
      });
      if (info.total > 0 && info.done >= info.total) {
        info.status = 'done';
      } else {
        info.status = info.done > 0 ? 'progress' : 'available';
        prevDone = false;
      }
      return info;
    });
  }
  function isUnitAccessibleFor(code, num) {
    var u = getUnitsStatusFor(code)[num - 1];
    return !!u && u.status !== 'locked' && u.lessons.length > 0;
  }
  function readBoxText(btnId, cls) {
    var b = document.getElementById(btnId);
    var e = b ? b.querySelector('.' + cls) : null;
    return e ? e.textContent.replace(/\s+/g, ' ').trim() : '';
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

  /* ---------- Inicializador de lição (1A, 1B, 1C) ---------- */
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

      qs.forEach(function (q) {
        var qType = q.getAttribute('data-type');
        if (qType === 'textarea') {
          var tMax = parseInt(q.getAttribute('maxlength'), 10) || OPEN_ANSWER_MAX_LEN;
          q.setAttribute('maxlength', String(tMax));
          attachCharCounter(q, tMax);
        } else if (qType === 'text') {
          var iMax = parseInt(q.getAttribute('maxlength'), 10) || SHORT_ANSWER_MAX_LEN;
          q.setAttribute('maxlength', String(iMax));
          if (iMax > 500) attachCharCounter(q, iMax);
        }
      });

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

      function appendTeacherReview(st) {
        if (!st) return;
        if (typeof st.teacherScore === 'number') {
          statusTag.textContent = 'Status: Corrigida pelo professor (' + st.teacherScore + '/' + qs.length + ')';
        } else if (st.teacherConfirmed) {
          statusTag.textContent = 'Status: Pr\u00E1tica confirmada pelo professor';
        }
        if (st.feedback) {
          var fbDiv = document.createElement('div');
          fbDiv.className = 'teacher-feedback-display';
          var strong = document.createElement('strong');
          strong.textContent = 'Coment\u00E1rio do professor: ';
          fbDiv.appendChild(strong);
          fbDiv.appendChild(document.createTextNode(st.feedback));
          resultBox.appendChild(fbDiv);
        }
      }

      function finish(savedState) {
        done = true;
        var okCount = 0;
        if (mode === 'graded') {
          okCount = grade();
          appendTeacherReview(savedState || loadActivityState(lessonCode, id));
        } else if (mode === 'open') {
          renderOpenResultBox(resultBox, statusTag, savedState || loadActivityState(lessonCode, id));
        } else {
          resultBox.textContent = 'Pr\u00E1tica registrada. Seu professor vai conferir na pr\u00F3xima aula.';
          resultBox.hidden = false;
          statusTag.textContent = 'Status: Praticada (autoavalia\u00E7\u00E3o)';
          statusTag.classList.add('tag-status-done');
          appendTeacherReview(savedState || loadActivityState(lessonCode, id));
        }
        lock();
        refreshToggle();
        return okCount;
      }

      function syncCharCounters() {
        qs.forEach(function (q) {
          if (typeof q._syncCharCounter === 'function') q._syncCharCounter();
        });
      }

      function syncPanel() {
        clearFeedbackAndUnlock();
        var saved = loadActivityState(lessonCode, id);
        if (saved && saved.done) {
          checkedOnce = !!saved.checked;
          qs.forEach(function (q, i) { setVal(q, (saved.vals && saved.vals[i]) || ''); });
          checks.forEach(function (c, i) { c.checked = !!(saved.checks && saved.checks[i]); });
          syncCharCounters();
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
        syncCharCounters();
        refreshPracticeSubmitState();
      }

      function findOverLimitQuestion() {
        var bad = null;
        qs.forEach(function (q) {
          if (bad) return;
          var qType = q.getAttribute('data-type');
          if (qType !== 'text' && qType !== 'textarea') return;
          var maxL = parseInt(q.getAttribute('maxlength'), 10) ||
            (qType === 'textarea' ? OPEN_ANSWER_MAX_LEN : SHORT_ANSWER_MAX_LEN);
          var trimmed = getVal(q).trim();
          if (trimmed.length > maxL) {
            bad = { el: q, max: maxL };
          }
        });
        return bad;
      }

      submitBtn.addEventListener('click', function () {
        if (locked || done) return;

        var over = findOverLimitQuestion();
        if (over) {
          uiAlert('Uma das respostas ultrapassou o limite m\u00E1ximo de ' + formatCharNum(over.max) + ' caracteres. Reduza o texto antes de enviar.');
          if (over.el && typeof over.el.focus === 'function') over.el.focus();
          return;
        }

        if (mode === 'practice') {
          var anyChecked = Array.prototype.some.call(checks, function (c) { return c.checked; });
          if (!anyChecked) return;
          var practiceState = {
            done: true,
            vals: Array.prototype.map.call(qs, function (q) { return getVal(q).trim(); }),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; }),
            submittedAt: new Date().toISOString()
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
          var valsSnapshot = Array.prototype.map.call(qs, function (q) { return getVal(q).trim(); });
          var checksSnapshot = Array.prototype.map.call(checks, function (c) { return c.checked; });
          var state = {
            done: true,
            checked: checkedOnce,
            vals: valsSnapshot,
            checks: checksSnapshot,
            submittedAt: new Date().toISOString()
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
          var draftPrefix = getDraftPrefix(lessonCode);
          var visitedKey = getVisitedKey(lessonCode);
          dbStudentResetLesson(lessonCode);
          try {
            Object.keys(localStorage).forEach(function (k) {
              if (draftPrefix && k.indexOf(draftPrefix) === 0) {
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


  /* ==================== 6. PAINEL DO PROFESSOR (ALUNOS, PROGRESSO & CORREÇÕES) ==================== */
  var teacherLessonFilter = 'all';
  var pendingFocus = '';
  var revealedPin = null;   // { code, pin } — só em memória, some ao sair da página do aluno

  /* ---------- Apuração de notas e progresso do aluno ---------- */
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

  function isAnswerCorrect(q, val) {
    var cs = q.getAttribute('data-cs') === '1';
    var punct = q.getAttribute('data-punct') === '1';
    var answers = (q.getAttribute('data-ans') || '').split('|').map(function (a) { return norm(a, cs, punct); });
    return answers.indexOf(norm(val, cs, punct)) > -1;
  }
  function getEffectiveScore(lc, id, st) {
    var base = computeSavedGradedScore(lc, id, st);
    if (typeof st.teacherScore === 'number') {
      return { score: st.teacherScore, total: base.total, adjusted: true };
    }
    return base;
  }

  function getStudentProgress(code) {
    var p = { done: 0, total: 0, pending: 0, gradedSum: 0, gradedTotal: 0,
              current: null, next: null, last: null, lessons: {}, skills: {} };
    LESSON_ORDER.forEach(function (lc) {
      var ctrl = lessonControllers[lc];
      if (!ctrl) return;
      var ls = { done: 0, total: ctrl.panelHandlers.length, pending: 0, gradedSum: 0, gradedTotal: 0, items: [] };
      ctrl.panelHandlers.forEach(function (h) {
        var st = loadActivityStateFor(lc, code, h.id);
        var titleEl = h.card.querySelector('.activity-title');
        var item = { lesson: lc, id: h.id, mode: h.mode, skill: h.card.getAttribute('data-skill'),
                     title: titleEl ? titleEl.textContent.trim() : h.id, state: st, handler: h, pending: false };
        if (st && st.done) {
          ls.done++;
          if (h.mode === 'graded') {
            item.score = getEffectiveScore(lc, h.id, st);
            ls.gradedSum += item.score.score;
            ls.gradedTotal += item.score.total;
            var sk = p.skills[item.skill] || (p.skills[item.skill] = { sum: 0, total: 0 });
            sk.sum += item.score.score;
            sk.total += item.score.total;
          }
          item.pending = (h.mode === 'open' && !st.feedback) || (h.mode === 'practice' && !st.teacherConfirmed);
          if (item.pending) ls.pending++;
          if (st.submittedAt && (!p.last || st.submittedAt > p.last)) p.last = st.submittedAt;
        } else if (!p.next) {
          p.next = item;
        }
        ls.items.push(item);
      });
      p.done += ls.done;
      p.total += ls.total;
      p.pending += ls.pending;
      p.gradedSum += ls.gradedSum;
      p.gradedTotal += ls.gradedTotal;
      if (!p.current && ls.done < ls.total) p.current = lc;
      p.lessons[lc] = ls;
    });
    return p;
  }

  /* ---------- Lista de alunos, blocos e pendências ---------- */
  function renderTeacherStudentList() {
    var listEl = document.getElementById('teacher-student-list');
    if (!listEl) return;
    var searchEl = document.getElementById('student-search');
    var infoEl = document.getElementById('student-search-info');
    var countEl = document.getElementById('student-count');
    var all = getStudentsOfTeacher(getTeacherEmail());
    var rawQ = searchEl ? searchEl.value.trim().slice(0, SEARCH_MAX_LEN) : '';
    var q = normalizeSearch(rawQ);
    var filtered = all.filter(function (s) {
      return !q || normalizeSearch(s.name).indexOf(q) > -1 || normalizeSearch(s.code).indexOf(q) > -1;
    });
    if (countEl) countEl.textContent = '(' + all.length + ')';
    if (infoEl) infoEl.textContent = q ? ('Exibindo ' + filtered.length + ' de ' + all.length + ' aluno(s).') : '';
    listEl.innerHTML = '';
    if (filtered.length === 0) {
      listEl.appendChild(el('li', 'teacher-empty-msg', all.length === 0
        ? 'Nenhum aluno cadastrado ainda. Use o formul\u00E1rio acima para cadastrar o primeiro.'
        : 'Nenhum aluno encontrado para "' + rawQ + '".'));
      return;
    }
    var lastLetter = '';
    filtered.forEach(function (s) {
      var letter = normalizeSearch(s.name).charAt(0).toUpperCase();
      if (letter !== lastLetter) {
        lastLetter = letter;
        var sep = el('li', 'student-letter', letter);
        sep.setAttribute('aria-hidden', 'true');
        listEl.appendChild(sep);
      }
      var p = getStudentProgress(s.code);
      var pct = p.total ? Math.round(p.done / p.total * 100) : 0;
      var a = el('a', 'student-row');
      a.href = studentBase(s.code);
      var main = el('span', 'student-row-main');
      main.appendChild(el('strong', null, s.name));
      main.appendChild(el('span', 'student-row-meta', s.code + ' \u2022 ' +
        (p.current ? 'Assunto ' + p.current : 'Unidade 1 conclu\u00EDda') + ' \u2022 ' +
        p.done + '/' + p.total + ' atividades (' + pct + '%)'));
      a.appendChild(main);
      var side = el('span', 'student-row-side');
      var track = el('span', 'mini-track');
      var fill = el('span', 'mini-fill');
      fill.style.width = pct + '%';
      track.appendChild(fill);
      side.appendChild(track);
      if (p.pending > 0) side.appendChild(el('span', 'tag tag-pending', p.pending + ' a corrigir'));
      if (!s.hasPin) side.appendChild(el('span', 'tag tag-pending', 'Sem PIN'));
      a.appendChild(side);
      var li = el('li');
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  /* ---------- Bloco no estilo .unit-box ---------- */
  function buildBlock(o) {
    var btn = el('button', 'unit-box');
    btn.type = 'button';
    if (o.status === 'locked') btn.classList.add('locked');
    if (o.status === 'soon') btn.classList.add('soon');
    if (o.disabled) btn.disabled = true;
    var top = el('span', 'unit-block');
    var row = el('span', 'unit-block unit-top-row');
    row.appendChild(el('span', 'unit-number', o.label));
    var badge = el('span', 'unit-status-badge');
    applyCardBadge(badge, o.status || 'available');
    if (o.badgeText) badge.textContent = o.badgeText;
    row.appendChild(badge);
    top.appendChild(row);
    if (o.topics) top.appendChild(el('span', 'unit-block unit-topics', o.topics));
    if (o.name) top.appendChild(el('span', 'unit-block unit-name', o.name));
    if (o.pending) top.appendChild(el('span', 'tag tag-pending block-pending', o.pending + ' a corrigir'));
    btn.appendChild(top);
    btn.appendChild(el('span', 'unit-block unit-footer-info', o.footer || ''));
    if (o.href && !o.disabled) btn.setAttribute('data-teacher-href', o.href);
    return btn;
  }

  function renderTeacherPage(canonical) {
    var tr = parseTeacherRoute(canonical);
    if (!tr) return;
    if (tr.page === '#/professor') renderTeacherHub();
    else if (tr.page === '#/professor/alunos') renderTeacherStudentList();
    else if (tr.page === '#/professor/pendentes') renderPendingPage();
    else if (tr.page === '#/professor/conta') renderTeacherAccount();
    else if (tr.page === '#/professor/cadastrar') {
      var cred = document.getElementById('new-student-credentials');
      var st = document.getElementById('new-student-status');
      if (cred) { cred.innerHTML = ''; cred.hidden = true; }
      if (st) st.textContent = '';
    }
    else if (tr.page === 'aluno') renderStudentHome(tr.code);
    else if (tr.page === 'unidade') renderStudentUnit(tr.code, tr.unit);
    else if (tr.page === 'licao') renderStudentLesson(tr.code, tr.lesson, false);
  }

  /* ---------- Painel (5 blocos) ---------- */
  function collectPendingItems(email) {
    var out = [];
    getStudentsOfTeacher(email).forEach(function (s) {
      var p = getStudentProgress(s.code);
      LESSON_ORDER.forEach(function (lc) {
        var ls = p.lessons[lc];
        if (!ls) return;
        ls.items.forEach(function (it) { if (it.pending) out.push({ student: s, item: it }); });
      });
    });
    out.sort(function (a, b) {
      var x = a.item.state.submittedAt || '', y = b.item.state.submittedAt || '';
      return x < y ? -1 : (x > y ? 1 : 0);   // mais antigas primeiro
    });
    return out;
  }

  function renderTeacherHub() {
    var box = document.getElementById('teacher-hub');
    if (!box) return;
    box.innerHTML = '';
    var email = getTeacherEmail();
    var nStudents = getStudentsOfTeacher(email).length;
    var nPending = collectPendingItems(email).length;
    box.appendChild(buildBlock({ label: 'Cadastro', badgeText: 'Novo aluno',
      name: 'Cadastrar novo aluno', topics: 'Gera o c\u00F3digo de acesso do aluno',
      footer: 'Abrir formul\u00E1rio', href: '#/professor/cadastrar' }));
    box.appendChild(buildBlock({ label: 'Alunos', badgeText: nStudents + ' cadastrado(s)',
      name: 'Meus alunos', topics: 'Lista alfab\u00E9tica com pesquisa',
      footer: 'Ver evolu\u00E7\u00E3o por unidade e assunto', href: '#/professor/alunos' }));
    box.appendChild(buildBlock({ label: 'Corre\u00E7\u00F5es', status: nPending ? 'progress' : 'done',
      badgeText: nPending ? nPending + ' pendente(s)' : 'Em dia',
      name: 'Corre\u00E7\u00F5es pendentes', topics: 'Produ\u00E7\u00F5es escritas e pr\u00E1ticas de speaking',
      footer: nPending ? 'Clique para corrigir' : 'Nenhuma pend\u00EAncia', href: '#/professor/pendentes' }));
    box.appendChild(buildBlock({ label: 'Material', badgeText: 'Consulta',
      name: 'Gabarito do Professor', topics: 'Respostas de apoio para atividades em aula',
      footer: 'Abrir gabaritos', href: '#/professor/gabaritos' }));
    var hasRec = !!(DB.session && DB.session.hasRecovery);
    box.appendChild(buildBlock({ label: 'Conta', status: hasRec ? 'done' : 'progress',
      badgeText: hasRec ? 'Protegida' : '\u26A0 Configurar',
      name: 'Minha conta', topics: 'Senha e chave de recupera\u00E7\u00E3o',
      footer: hasRec ? 'Trocar senha ou gerar nova chave' : 'Gere sua chave de recupera\u00E7\u00E3o',
      href: '#/professor/conta' }));
    var alertEl = document.getElementById('teacher-hub-alert');
    if (alertEl) {
      alertEl.textContent = hasRec ? '' :
        'Sua conta ainda n\u00E3o tem chave de recupera\u00E7\u00E3o. Sem ela, n\u00E3o \u00E9 poss\u00EDvel recuperar a senha. Abra "Minha conta" para gerar a chave e trocar a senha.';
      alertEl.hidden = hasRec;
    }
  }

  /* ---------- Correções pendentes ---------- */
  function renderPendingPage() {
    var listEl = document.getElementById('pending-list');
    var info = document.getElementById('pending-info');
    if (!listEl) return;
    listEl.innerHTML = '';
    var rows = collectPendingItems(getTeacherEmail());
    if (info) {
      info.textContent = rows.length
        ? rows.length + ' atividade(s) aguardando sua corre\u00E7\u00E3o, das mais antigas para as mais recentes.'
        : '';
    }
    if (!rows.length) {
      listEl.appendChild(el('li', 'teacher-empty-msg', 'Tudo em dia! Nenhuma corre\u00E7\u00E3o pendente.'));
      return;
    }
    rows.forEach(function (r) {
      var a = el('a', 'student-row');
      a.href = studentBase(r.student.code) + '/licao/' + r.item.lesson;
      a.addEventListener('click', function () { pendingFocus = r.item.id; });
      var main = el('span', 'student-row-main');
      main.appendChild(el('strong', null, r.student.name + ' \u2014 ' + r.item.title));
      main.appendChild(el('span', 'student-row-meta', MODE_LABELS[r.item.mode] + ' \u2022 Assunto ' +
        r.item.lesson + ' \u2022 entregue em ' + formatDate(r.item.state.submittedAt)));
      a.appendChild(main);
      a.appendChild(el('span', 'tag tag-pending', r.item.mode === 'open' ? 'Corrigir texto' : 'Confirmar pr\u00E1tica'));
      var li = el('li');
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  /* ---------- Visão individual do aluno e correções ---------- */
  function buildStudentSummary(s, p) {
    var wrap = el('div');
    wrap.appendChild(el('p', 'professor-lead',
      'C\u00F3digo de acesso: ' + s.code + (s.email ? ' \u2022 ' + s.email : '') +
      ' \u2022 Cadastrado em ' + formatDate(s.createdAt) +
      (p.last ? ' \u2022 \u00DAltima entrega: ' + formatDate(p.last) : ' \u2022 Nenhuma entrega ainda')));
    var grid = el('div', 'stat-grid');
    [
      ['Onde est\u00E1', p.current ? 'Unidade 1 \u2022 Assunto ' + p.current : 'Unidade 1 conclu\u00EDda'],
      ['Pr\u00F3xima atividade', p.next ? p.next.title : '\u2014'],
      ['Atividades feitas', p.done + ' de ' + p.total],
      ['M\u00E9dia (avaliadas)', p.gradedTotal ? Math.round(p.gradedSum / p.gradedTotal * 100) + '%' : '\u2014'],
      ['A corrigir', String(p.pending)]
    ].forEach(function (pair) {
      var c = el('div', 'stat-card');
      c.appendChild(el('span', 'stat-label', pair[0]));
      c.appendChild(el('strong', 'stat-value', pair[1]));
      grid.appendChild(c);
    });
    wrap.appendChild(grid);
    return wrap;
  }
  function buildSkillSection(p) {
    var det = el('details', 'support-material mt-4');
    det.appendChild(el('summary', null, 'Desempenho por habilidade (atividades avaliadas)'));
    var body = el('div', 'support-material-body');
    Object.keys(SKILL_LABELS).forEach(function (sk) {
      var d = p.skills[sk];
      var pct = d && d.total ? Math.round(d.sum / d.total * 100) : null;
      var row = el('div', 'skill-bar-row');
      row.appendChild(el('span', null, SKILL_LABELS[sk]));
      var track = el('span', 'mini-track');
      var fill = el('span', 'mini-fill');
      fill.style.width = (pct || 0) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el('span', null, pct === null ? 'sem dados' : pct + '%'));
      body.appendChild(row);
    });
    det.appendChild(body);
    return det;
  }

  /* ---------- Aluno: blocos das unidades ---------- */
  function buildStudentAccessBox(s) {
    var sec = el('section', 'topic-box mb-14');
    sec.appendChild(el('h2', 'teacher-box-h2', 'Acesso do aluno'));
    var body = el('div', 'topic-body');
    var state = el('p', s.hasPin ? 'ex-instr' : 'warn-box',
      'C\u00F3digo: ' + s.code + ' \u2022 PIN: ' +
      (s.hasPin ? 'definido (oculto por seguran\u00E7a)' : 'N\u00C3O definido \u2014 o aluno n\u00E3o consegue entrar'));
    body.appendChild(state);
    var btn = el('button', 'btn-action btn-primary btn-inline', s.hasPin ? 'Gerar novo PIN' : 'Gerar PIN');
    btn.type = 'button';
    body.appendChild(btn);
    var out = el('div', 'credential-wrap');
    if (revealedPin && revealedPin.code === s.code) {
      out.appendChild(buildCredentialCard('Diffusion \u2014 acesso do aluno',
        studentAccessRows(s.name, s.code, revealedPin.pin), 'Copie ou anote agora: o PIN n\u00E3o ser\u00E1 mostrado de novo.'));
    }
    body.appendChild(out);
    btn.addEventListener('click', function () {
      var ask = s.hasPin
        ? uiConfirm('Gerar um novo PIN para ' + s.name + '? O PIN atual deixar\u00E1 de funcionar e o aluno ser\u00E1 desconectado.')
        : Promise.resolve(true);
      ask.then(function (ok) {
        if (!ok) return;
        btn.disabled = true;
        dbResetStudentPin(s.code).then(function (pin) {
          revealedPin = { code: s.code, pin: pin };
          renderStudentHome(s.code);
        }, function (err) {
          uiAlert('N\u00E3o foi poss\u00EDvel gerar o PIN. ' + friendlyDbError(err));
          btn.disabled = false;
        });
      });
    });
    sec.appendChild(body);
    return sec;
  }

  function renderStudentHome(code) {
    var s = getStudent(code);
    var box = document.getElementById('student-home');
    var title = document.getElementById('student-home-title');
    if (!s || !box) return;
    title.textContent = s.name;
    box.innerHTML = '';
    var p = getStudentProgress(code);
    box.appendChild(buildStudentSummary(s, p));
    box.appendChild(buildStudentAccessBox(s));
    box.appendChild(el('h2', 'section-title mt-4', 'Unidades do curso'));
    var grid = el('div', 'units-grid-6');
    getUnitsStatusFor(code).forEach(function (u) {
      var pend = 0;
      u.lessons.forEach(function (lc) { if (p.lessons[lc]) pend += p.lessons[lc].pending; });
      var footer = u.status === 'locked' ? 'Bloqueada para o aluno (requer Unidade ' + (u.num - 1) + ')'
        : u.status === 'soon' ? 'Em breve \u2014 conte\u00FAdo em prepara\u00E7\u00E3o'
        : u.done + '/' + u.total + ' atividades conclu\u00EDdas';
      grid.appendChild(buildBlock({
        label: 'Unidade ' + u.num, status: u.status,
        topics: readBoxText('box-u' + u.num, 'unit-topics'),
        name: readBoxText('box-u' + u.num, 'unit-name'),
        footer: footer, pending: pend,
        disabled: u.status === 'locked' || u.status === 'soon',
        href: studentBase(code) + '/unidade/' + u.num
      }));
    });
    box.appendChild(grid);
    box.appendChild(buildSkillSection(p));
  }

  /* ---------- Aluno: blocos dos assuntos da unidade ---------- */
  function renderStudentUnit(code, num) {
    var s = getStudent(code);
    var box = document.getElementById('student-unit');
    var title = document.getElementById('student-unit-title');
    var back = document.getElementById('student-unit-back');
    var meta = UNITS_META[num - 1];
    if (!s || !box || !meta) return;
    title.textContent = s.name + ' \u2014 Unidade ' + num;
    if (back) {
      back.href = studentBase(code);
      back.textContent = '\u2190 Voltar \u00E0s unidades de ' + s.name;
    }
    box.innerHTML = '';
    var p = getStudentProgress(code);
    box.appendChild(el('p', 'professor-lead', readBoxText('box-u' + num, 'unit-name') +
      '. Escolha um assunto para ver as atividades, notas e corre\u00E7\u00F5es do aluno.'));
    var grid = el('div', 'units-grid-3');
    meta.lessons.forEach(function (lc) {
      var ls = p.lessons[lc] || { done: 0, total: 0, pending: 0, gradedSum: 0, gradedTotal: 0 };
      var status = ls.total && ls.done >= ls.total ? 'done' : (ls.done > 0 ? 'progress' : 'available');
      var avg = ls.gradedTotal ? ' \u2022 m\u00E9dia ' + Math.round(ls.gradedSum / ls.gradedTotal * 100) + '%' : '';
      grid.appendChild(buildBlock({
        label: 'Unidade ' + num + ' \u2022 ' + lc, status: status,
        topics: readBoxText('box-' + lc.toLowerCase(), 'unit-topics'),
        name: readBoxText('box-' + lc.toLowerCase(), 'unit-name'),
        footer: ls.done + '/' + ls.total + ' atividades' + avg,
        pending: ls.pending,
        href: studentBase(code) + '/licao/' + lc
      }));
    });
    box.appendChild(grid);
  }

  /* ---------- Aluno: atividades de um assunto ---------- */
  function renderStudentLesson(code, lc, keepFilter) {
    var s = getStudent(code);
    var box = document.getElementById('student-lesson');
    var title = document.getElementById('student-lesson-title');
    var back = document.getElementById('student-lesson-back');
    if (!s || !box) return;
    if (!keepFilter) teacherLessonFilter = 'all';
    var unit = parseInt(lc, 10);
    var p = getStudentProgress(code);
    var ls = p.lessons[lc];
    if (!ls) return;
    title.textContent = s.name + ' \u2014 Assunto ' + lc;
    if (back) {
      back.href = studentBase(code) + '/unidade/' + unit;
      back.textContent = '\u2190 Voltar aos assuntos da Unidade ' + unit;
    }
    box.innerHTML = '';

    var lessonSec = document.querySelector('.view-licao[data-lesson="' + lc + '"]');
    var lessonH1 = lessonSec ? lessonSec.querySelector('.unit-panel-header h1') : null;
    box.appendChild(el('p', 'professor-lead', (lessonH1 ? lessonH1.textContent.trim() + ' \u2022 ' : '') +
      readBoxText('box-' + lc.toLowerCase(), 'unit-topics')));

    var grid = el('div', 'stat-grid');
    [
      ['Conclu\u00EDdas', ls.done + ' de ' + ls.total],
      ['M\u00E9dia (avaliadas)', ls.gradedTotal ? Math.round(ls.gradedSum / ls.gradedTotal * 100) + '%' : '\u2014'],
      ['A corrigir', String(ls.pending)]
    ].forEach(function (pair) {
      var c = el('div', 'stat-card');
      c.appendChild(el('span', 'stat-label', pair[0]));
      c.appendChild(el('strong', 'stat-value', pair[1]));
      grid.appendChild(c);
    });
    box.appendChild(grid);

    // Filtro por habilidade + "só pendentes"
    var bar = el('div', 'filter-row');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Filtrar atividades do aluno');
    bar.appendChild(el('span', 'filter-title', 'Mostrar:'));
    [['all', 'Todas'], ['reading', 'Reading'], ['writing', 'Writing'], ['speaking', 'Speaking'],
     ['listening', 'Listening'], ['pending', 'A corrigir']].forEach(function (f) {
      var b = el('button', 'filter-btn' + (teacherLessonFilter === f[0] ? ' active' : ''), f[1]);
      b.type = 'button';
      b.setAttribute('aria-pressed', teacherLessonFilter === f[0] ? 'true' : 'false');
      b.addEventListener('click', function () {
        teacherLessonFilter = f[0];
        renderStudentLesson(code, lc, true);
      });
      bar.appendChild(b);
    });
    box.appendChild(bar);

    var list = el('div', 'teacher-lesson-list');
    var shown = 0;
    ls.items.forEach(function (item) {
      var f = teacherLessonFilter;
      if (f === 'pending' ? !item.pending : (f !== 'all' && item.skill !== f)) return;
      list.appendChild(buildActivityReview(code, item));
      shown++;
    });
    if (!shown) list.appendChild(el('p', 'teacher-empty-msg', 'Nenhuma atividade para este filtro.'));
    box.appendChild(list);

    // Navegação entre assuntos da mesma unidade
    var lessons = UNITS_META[unit - 1] ? UNITS_META[unit - 1].lessons : [];
    var idx = lessons.indexOf(lc);
    var pager = el('nav', 'lesson-pager');
    pager.setAttribute('aria-label', 'Navega\u00E7\u00E3o entre assuntos do aluno');
    var prev = el('a', 'btn-action btn-secondary pager-btn',
      idx > 0 ? '\u2190 Assunto anterior (' + lessons[idx - 1] + ')' : '\u2190 Assuntos da Unidade ' + unit);
    prev.href = idx > 0 ? studentBase(code) + '/licao/' + lessons[idx - 1] : studentBase(code) + '/unidade/' + unit;
    pager.appendChild(prev);
    if (idx > -1 && idx < lessons.length - 1) {
      var next = el('a', 'btn-action btn-primary pager-btn', 'Pr\u00F3ximo assunto (' + lessons[idx + 1] + ' \u2192)');
      next.href = studentBase(code) + '/licao/' + lessons[idx + 1];
      pager.appendChild(next);
    }
    box.appendChild(pager);

    // Vindo de "Correções pendentes": abre e rola até a atividade
    if (pendingFocus) {
      var target = document.getElementById('rev-' + code + '-' + pendingFocus);
      pendingFocus = '';
      if (target) {
        target.open = true;
        setTimeout(function () {
          if (typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
          }
        }, 0);
      }
    }
  }

  function buildActivityReview(code, item) {
    var st = item.state;
    var wrap = el('div', 'teacher-open-item');
    var head = el('div', 'teacher-open-head');
    head.appendChild(el('strong', null, item.title));
    var text = 'Pendente', cls = 'tag tag-mode';
    if (st && st.done) {
      if (item.mode === 'graded') {
        text = item.score.score + '/' + item.score.total + ' (' + pctOf(item.score) + '%)' + (item.score.adjusted ? ' \u2022 ajustada' : '');
        cls = 'tag tag-status-done';
      } else if (item.mode === 'open') {
        text = st.feedback ? 'Corrigida' : 'Aguardando corre\u00E7\u00E3o';
        cls = st.feedback ? 'tag tag-status-done' : 'tag tag-pending';
      } else {
        text = st.teacherConfirmed ? 'Pr\u00E1tica confirmada' : 'Aguardando confirma\u00E7\u00E3o';
        cls = st.teacherConfirmed ? 'tag tag-status-done' : 'tag tag-pending';
      }
    }
    head.appendChild(el('span', cls, text));
    wrap.appendChild(head);
    wrap.appendChild(el('p', 'ex-instr', SKILL_LABELS[item.skill] + ' \u2022 ' + MODE_LABELS[item.mode] +
      (st && st.submittedAt ? ' \u2022 entregue em ' + formatDate(st.submittedAt) : '')));
    if (!st || !st.done) return wrap;

    var det = el('details', 'dict');
    det.id = 'rev-' + code + '-' + item.id;
    det.appendChild(el('summary', null, 'Ver respostas e corrigir'));
    var inner = el('div', 'review-body');
    inner.appendChild(buildAnswersView(item));
    inner.appendChild(buildCorrectionForm(code, item));
    det.appendChild(inner);
    wrap.appendChild(det);
    return wrap;
  }

  function displayAnswer(q, v) {
    if (!v) return '(em branco)';
    var t = q.getAttribute('data-type'), i;
    if (t === 'radio') {
      var radios = q.querySelectorAll('input');
      for (i = 0; i < radios.length; i++) {
        if (radios[i].value === v && radios[i].parentNode) return radios[i].parentNode.textContent.trim();
      }
    } else if (t === 'select') {
      var opts = q.options || q.querySelectorAll('option');
      for (i = 0; i < opts.length; i++) if (opts[i].value === v) return opts[i].textContent;
    } else if (t === 'stress' || t === 'multi') {
      return v.split(',').map(function (idx) {
        var c = q.querySelector('.chip[data-idx="' + idx + '"]');
        return c ? c.textContent : idx;
      }).join(' + ');
    }
    return v;
  }

  function buildAnswersView(item) {
    var st = item.state, qs = item.handler.qs, vals = st.vals || [];
    var out = el('div');
    var cleanLabel = function (q, i) {
      return (q.getAttribute('aria-label') || ('Quest\u00E3o ' + (i + 1))).replace(/^\d[A-Z]\.\d+\s*(\u2014\s*)?/, '');
    };
    if (item.mode === 'open') {
      var paper = el('div', 'paper');
      paper.setAttribute('lang', 'en');
      Array.prototype.forEach.call(qs, function (q, i) {
        var pEl = el('p');
        if (qs.length > 1) pEl.appendChild(el('strong', null, cleanLabel(q, i) + ': '));
        pEl.appendChild(document.createTextNode(vals[i] || ''));
        paper.appendChild(pEl);
      });
      out.appendChild(paper);
      return out;
    }
    if (qs.length) {
      var tw = el('div', 'table-scroll');
      var tbl = el('table', 'contractions');
      var trh = el('tr');
      (item.mode === 'graded' ? ['Quest\u00E3o', 'Resposta do aluno', 'Correta', 'Resultado'] : ['Campo', 'Resposta do aluno'])
        .forEach(function (c) { trh.appendChild(el('th', null, c)); });
      var thead = el('thead'); thead.appendChild(trh); tbl.appendChild(thead);
      var tb = el('tbody');
      Array.prototype.forEach.call(qs, function (q, i) {
        var v = vals[i] || '';
        var tr = el('tr');
        tr.appendChild(el('td', null, cleanLabel(q, i)));
        tr.appendChild(el('td', null, displayAnswer(q, v)));
        if (item.mode === 'graded') {
          var ok = isAnswerCorrect(q, v);
          tr.appendChild(el('td', null, q.getAttribute('data-show') || (q.getAttribute('data-ans') || '').split('|')[0]));
          tr.appendChild(el('td', ok ? 'cell-ok' : 'cell-bad', ok ? '\u2714 Certa' : '\u2718 Errada'));
        }
        tb.appendChild(tr);
      });
      tbl.appendChild(tb); tw.appendChild(tbl); out.appendChild(tw);
    }
    if (item.mode === 'practice') {
      out.appendChild(el('p', 'teacher-sub-h3', 'Autoavalia\u00E7\u00E3o do aluno'));
      var ul = el('ul', 'ex-list');
      Array.prototype.forEach.call(item.handler.card.querySelectorAll('.chk'), function (lbl, i) {
        ul.appendChild(el('li', null, (st.checks && st.checks[i] ? '\u2611 ' : '\u2610 ') + lbl.textContent.trim()));
      });
      out.appendChild(ul);
    }
    return out;
  }

  function buildCorrectionForm(code, item) {
    var st = item.state, uid = code + '-' + item.id;
    var box = el('div', 'correction-box');
    var scoreInput = null;
    if (item.mode === 'graded') {
      var lblS = el('label', 'teacher-feedback-label',
        'Nota ajustada (0 a ' + item.score.total + ') \u2014 vazio = corre\u00E7\u00E3o autom\u00E1tica:');
      lblS.setAttribute('for', 'score-' + uid);
      scoreInput = el('input', 'teacher-score-input');
      scoreInput.type = 'number'; scoreInput.id = 'score-' + uid;
      scoreInput.min = '0'; scoreInput.max = String(item.score.total); scoreInput.step = '1';
      if (typeof st.teacherScore === 'number') scoreInput.value = String(st.teacherScore);
      box.appendChild(lblS); box.appendChild(scoreInput);
    }
    var lbl = el('label', 'teacher-feedback-label', 'Coment\u00E1rio e corre\u00E7\u00E3o para o aluno:');
    lbl.setAttribute('for', 'fb-' + uid);
    var ta = el('textarea', 'teacher-feedback-input');
    ta.id = 'fb-' + uid; ta.rows = 3; ta.setAttribute('maxlength', String(FEEDBACK_MAX_LEN));
    ta.value = st.feedback || '';
    ta.placeholder = 'Escreva elogios, corre\u00E7\u00F5es e sugest\u00F5es...';
    box.appendChild(lbl); box.appendChild(ta);
    attachCharCounter(ta, FEEDBACK_MAX_LEN);

    var actions = el('div', 'teacher-feedback-actions');
    var saveBtn = el('button', 'btn-action btn-primary', item.mode === 'practice' ? 'Confirmar pr\u00E1tica e salvar' : 'Salvar corre\u00E7\u00E3o');
    saveBtn.type = 'button';
    var reopenBtn = el('button', 'btn-action btn-secondary', 'Liberar refa\u00E7\u00E3o');
    reopenBtn.type = 'button';
    var msg = el('span', 'feedback-saved-msg');
    msg.setAttribute('role', 'status');
    actions.appendChild(saveBtn); actions.appendChild(reopenBtn); actions.appendChild(msg);
    box.appendChild(actions);

    saveBtn.addEventListener('click', function () {
      var fb = ta.value.trim();
      if (fb.length > FEEDBACK_MAX_LEN) {
        uiAlert('O coment\u00E1rio pode ter no m\u00E1ximo ' + formatCharNum(FEEDBACK_MAX_LEN) + ' caracteres.');
        ta.focus();
        return;
      }
      if (item.mode === 'open' && !fb) { uiAlert('Escreva um coment\u00E1rio antes de devolver a corre\u00E7\u00E3o.'); return; }
      var review = { feedback: fb || null, reviewedAt: new Date().toISOString() };
      if (scoreInput) {
        var raw = scoreInput.value.trim();
        if (raw === '') {
          review.teacherScore = null;
        } else {
          var n = Number(raw);
          if (!isFinite(n) || n < 0 || n > item.score.total || Math.floor(n) !== n) {
            uiAlert('A nota deve ser um n\u00FAmero inteiro entre 0 e ' + item.score.total + '.');
            return;
          }
          review.teacherScore = n;
        }
      }
      if (item.mode === 'practice') review.teacherConfirmed = true;
      dbTeacherReview(code, item.lesson, item.id, review);
      renderStudentLesson(code, item.lesson, true);
      var d = document.getElementById('rev-' + uid);
      if (d) {
        d.open = true;
        var lessonDet = d.parentNode.closest('details.support-material');
        if (lessonDet) lessonDet.open = true;
        var m = d.querySelector('.feedback-saved-msg');
        if (m) m.textContent = 'Corre\u00E7\u00E3o salva!';
      }
    });

    reopenBtn.addEventListener('click', function () {
      uiConfirm('Liberar a refa\u00E7\u00E3o de "' + item.title + '"? As respostas e a nota atuais ser\u00E3o apagadas.').then(function (ok) {
        if (!ok) return;
        dbTeacherReopen(code, item.lesson, item.id);
        renderStudentLesson(code, item.lesson, true);
      });
    });
    return box;
  }

  /* ---------- Cadastro de aluno, busca e Minha conta ---------- */
  function initTeacherArea() {
    document.addEventListener('click', function (e) {
      var blk = e.target.closest ? e.target.closest('[data-teacher-href]') : null;
      if (blk && !blk.disabled) window.location.hash = blk.getAttribute('data-teacher-href');
    });
    var form = document.getElementById('new-student-form');
    var nameEl = document.getElementById('new-student-name');
    var emailEl = document.getElementById('new-student-email');
    var statusEl = document.getElementById('new-student-status');
    var searchEl = document.getElementById('student-search');
    if (searchEl) searchEl.addEventListener('input', renderTeacherStudentList);
    if (!form) return;
    var setMsg = function (text, isError) {
      statusEl.textContent = text;
      statusEl.className = 'form-msg' + (isError ? ' form-msg-error' : '');
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nameCheck = validateNameInput(nameEl.value, 'Informe o nome completo do aluno.');
      if (nameCheck.error) { setMsg(nameCheck.error, true); nameEl.focus(); return; }
      var emailCheck = validateEmailInput(emailEl.value, true);
      if (emailCheck.error) { setMsg(emailCheck.error, true); emailEl.focus(); return; }
      var name = nameCheck.value;
      var email = emailCheck.value;
      var teacher = getTeacherEmail();
      var dup = getStudentsOfTeacher(teacher).some(function (s) { return normalizeSearch(s.name) === normalizeSearch(name); });
      var go = dup ? uiConfirm('J\u00E1 existe um aluno chamado "' + name + '". Cadastrar mesmo assim?') : Promise.resolve(true);
      go.then(function (ok) {
        if (!ok) return;
        var submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        setMsg('Cadastrando...', false);
        dbCreateStudent(name, email).then(function (res) {
          var code = res.student.code;
          form.reset();
          setMsg(name + ' cadastrado(a)!', false);
          var box = document.getElementById('new-student-credentials');
          box.innerHTML = '';
          box.appendChild(buildCredentialCard('Diffusion \u2014 acesso do aluno',
            studentAccessRows(name, code, res.pin),
            'Copie ou anote agora: por seguran\u00E7a, o PIN n\u00E3o ser\u00E1 mostrado de novo. Se o aluno esquecer, gere um novo PIN na p\u00E1gina dele.'));
          var goLink = el('a', 'form-msg-link', 'Abrir p\u00E1gina do aluno \u2192');
          goLink.href = studentBase(code);
          box.appendChild(goLink);
          box.hidden = false;
          renderTeacherStudentList();
        }, function (err) {
          setMsg('N\u00E3o foi poss\u00EDvel cadastrar. ' + friendlyDbError(err), true);
        }).then(function () {
          if (submitBtn) submitBtn.disabled = false;
        });
      });
    });
  }

  function renderTeacherAccount() {
    var info = document.getElementById('account-info');
    var state = document.getElementById('recovery-state');
    var out = document.getElementById('recovery-key-output');
    var f1 = document.getElementById('change-password-form');
    var f2 = document.getElementById('recovery-key-form');
    if (info) info.textContent = ((DB.session && DB.session.name) || '') + ' \u2022 ' + getTeacherEmail();
    if (state) state.textContent = (DB.session && DB.session.hasRecovery)
      ? 'Situa\u00E7\u00E3o: chave de recupera\u00E7\u00E3o configurada.'
      : 'Situa\u00E7\u00E3o: SEM chave de recupera\u00E7\u00E3o. Gere uma agora.';
    if (out) { out.innerHTML = ''; out.hidden = true; }
    if (f1) { f1.reset(); resetPasswordTogglesIn(f1); }
    if (f2) { f2.reset(); resetPasswordTogglesIn(f2); }
    ['cp-status', 'rk-status'].forEach(function (id) {
      var x = document.getElementById(id);
      if (x) { x.textContent = ''; x.className = 'form-msg'; }
    });
  }
  function setFormMsg(id, text, isError) {
    var x = document.getElementById(id);
    if (!x) return;
    x.textContent = text;
    x.className = 'form-msg' + (isError ? ' form-msg-error' : '');
  }
  function initAccountForms() {
    var f1 = document.getElementById('change-password-form');
    if (f1) f1.addEventListener('submit', function (e) {
      e.preventDefault();
      var cur = document.getElementById('cp-current').value;
      var p1 = document.getElementById('cp-new').value;
      var p2 = document.getElementById('cp-new2').value;
      var curErr = validatePasswordInput(cur, false, 'Informe a senha atual.');
      if (curErr) return setFormMsg('cp-status', curErr, true);
      var newErr = validatePasswordInput(p1, true, 'Informe a nova senha.');
      if (newErr) return setFormMsg('cp-status', newErr, true);
      var new2Err = validatePasswordInput(p2, false, 'Confirme a nova senha.');
      if (new2Err) return setFormMsg('cp-status', new2Err, true);
      if (p1 !== p2) return setFormMsg('cp-status', 'As senhas n\u00E3o coincidem.', true);
      var btn = f1.querySelector('button[type="submit"]');
      btn.disabled = true;
      dbTeacherChangePassword(cur, p1).then(function () {
        f1.reset();
        resetPasswordTogglesIn(f1);
        setFormMsg('cp-status', 'Senha alterada! Outros aparelhos conectados foram desconectados.', false);
      }, function (err) {
        setFormMsg('cp-status', friendlyDbError(err), true);
      }).then(function () { btn.disabled = false; });
    });

    var f2 = document.getElementById('recovery-key-form');
    if (f2) f2.addEventListener('submit', function (e) {
      e.preventDefault();
      var pwd = document.getElementById('rk-password').value;
      var pwdErr = validatePasswordInput(pwd, false, 'Confirme sua senha.');
      if (pwdErr) return setFormMsg('rk-status', pwdErr, true);
      var go = DB.session.hasRecovery
        ? uiConfirm('Gerar uma nova chave? A chave atual deixar\u00E1 de funcionar.')
        : Promise.resolve(true);
      go.then(function (ok) {
        if (!ok) return;
        var btn = f2.querySelector('button[type="submit"]');
        btn.disabled = true;
        dbTeacherNewRecoveryKey(pwd).then(function (key) {
          f2.reset();
          resetPasswordTogglesIn(f2);
          setFormMsg('rk-status', 'Nova chave gerada.', false);
          var st = document.getElementById('recovery-state');
          if (st) st.textContent = 'Situa\u00E7\u00E3o: chave de recupera\u00E7\u00E3o configurada.';
          var out = document.getElementById('recovery-key-output');
          out.innerHTML = '';
          out.appendChild(buildCredentialCard('Diffusion \u2014 chave de recupera\u00E7\u00E3o',
            [['E-mail', getTeacherEmail()], ['Chave', key]],
            'Guarde esta chave em local seguro. Ela n\u00E3o ser\u00E1 mostrada de novo.'));
          out.hidden = false;
        }, function (err) {
          setFormMsg('rk-status', friendlyDbError(err), true);
        }).then(function () { btn.disabled = false; });
      });
    });
  }


  /* ==================== 7. AUTENTICAÇÃO & ROTEAMENTO SPA POR HASH ==================== */
  /* ---------- Telas de login, cadastro de professor, recuperação e saída ---------- */
  function showAuthMsg(id, text) {
    var box = document.getElementById(id);
    if (!box) return;
    box.textContent = text;
    box.hidden = !text;
  }
  function resetAuthPage(route) {
    var isSignup = route === '#/cadastro-professor';
    var form = document.getElementById(isSignup ? 'signup-form' : 'reset-password-form');
    var result = document.getElementById(isSignup ? 'signup-result' : 'reset-result');
    if (form) { form.reset(); resetPasswordTogglesIn(form); form.hidden = false; }
    if (result) { result.innerHTML = ''; result.hidden = true; }
    showAuthMsg(isSignup ? 'signup-status' : 'reset-status', '');
  }
  // Mostra a chave uma única vez e só libera o painel depois que o professor confirmar que anotou
  function showRecoveryResult(form, result, key, intro) {
    form.hidden = true;
    result.innerHTML = '';
    result.appendChild(el('p', 'field-note', intro));
    result.appendChild(buildCredentialCard('Diffusion \u2014 chave de recupera\u00E7\u00E3o',
      [['E-mail', getTeacherEmail()], ['Chave', key]],
      'Guarde esta chave em local seguro (ex.: gerenciador de senhas). Ela n\u00E3o ser\u00E1 mostrada de novo.'));
    var lbl = el('label', 'auth-check');
    var chk = document.createElement('input');
    chk.type = 'checkbox';
    lbl.appendChild(chk);
    lbl.appendChild(document.createTextNode('Guardei minha chave de recupera\u00E7\u00E3o em local seguro.'));
    result.appendChild(lbl);
    var go = el('button', 'submit-btn', 'Ir para o painel');
    go.type = 'button';
    go.disabled = true;
    chk.addEventListener('change', function () { go.disabled = !chk.checked; });
    go.addEventListener('click', function () { window.location.hash = '#/professor'; });
    result.appendChild(go);
    result.hidden = false;
    chk.focus();
  }

  function initAuthPages() {
    var su = document.getElementById('signup-form');
    if (su) su.addEventListener('submit', function (e) {
      e.preventDefault();
      var nameCheck = validateNameInput(document.getElementById('signup-name').value, 'Informe seu nome completo.');
      if (nameCheck.error) return showAuthMsg('signup-status', nameCheck.error);
      var emailCheck = validateEmailInput(document.getElementById('signup-email').value, false);
      if (emailCheck.error) return showAuthMsg('signup-status', emailCheck.error);
      var p1 = document.getElementById('signup-password').value;
      var p2 = document.getElementById('signup-password2').value;
      var pwdErr = validatePasswordInput(p1, true, 'Informe uma senha.');
      if (pwdErr) return showAuthMsg('signup-status', pwdErr);
      var pwd2Err = validatePasswordInput(p2, false, 'Confirme sua senha.');
      if (pwd2Err) return showAuthMsg('signup-status', pwd2Err);
      if (p1 !== p2) return showAuthMsg('signup-status', 'As senhas n\u00E3o coincidem.');
      var btn = su.querySelector('button[type="submit"]');
      btn.disabled = true;
      showAuthMsg('signup-status', 'Criando conta...');
      if (DB.session) dbLogout();
      dbTeacherSignup(nameCheck.value, emailCheck.value, p1).then(function (recoveryKey) {
        showAuthMsg('signup-status', '');
        resetPasswordTogglesIn(su);
        showRecoveryResult(su, document.getElementById('signup-result'), recoveryKey,
          'Conta criada! Esta \u00E9 a sua chave de recupera\u00E7\u00E3o, para usar se esquecer a senha.');
      }, function (err) {
        showAuthMsg('signup-status', friendlyDbError(err));
      }).then(function () { btn.disabled = false; });
    });

    var rp = document.getElementById('reset-password-form');
    if (rp) rp.addEventListener('submit', function (e) {
      e.preventDefault();
      var emailCheck = validateEmailInput(document.getElementById('reset-email').value, false);
      var key = document.getElementById('reset-key').value.trim();
      if (!emailCheck.value || !key) return showAuthMsg('reset-status', 'Informe o e-mail e a chave de recupera\u00E7\u00E3o.');
      if (emailCheck.error) return showAuthMsg('reset-status', emailCheck.error);
      if (key.length > 30) return showAuthMsg('reset-status', 'A chave de recupera\u00E7\u00E3o informada \u00E9 longa demais.');
      var p1 = document.getElementById('reset-new-password').value;
      var p2 = document.getElementById('reset-new-password2').value;
      var pwdErr = validatePasswordInput(p1, true, 'Informe a nova senha.');
      if (pwdErr) return showAuthMsg('reset-status', pwdErr);
      var pwd2Err = validatePasswordInput(p2, false, 'Confirme a nova senha.');
      if (pwd2Err) return showAuthMsg('reset-status', pwd2Err);
      if (p1 !== p2) return showAuthMsg('reset-status', 'As senhas n\u00E3o coincidem.');
      var btn = rp.querySelector('button[type="submit"]');
      btn.disabled = true;
      showAuthMsg('reset-status', 'Redefinindo...');
      if (DB.session) dbLogout();
      dbTeacherResetPassword(emailCheck.value, key, p1).then(function (newKey) {
        showAuthMsg('reset-status', '');
        resetPasswordTogglesIn(rp);
        showRecoveryResult(rp, document.getElementById('reset-result'), newKey,
          'Senha redefinida! A chave antiga deixou de valer. Esta \u00E9 a sua NOVA chave de recupera\u00E7\u00E3o.');
      }, function (err) {
        showAuthMsg('reset-status', friendlyDbError(err));
      }).then(function () { btn.disabled = false; });
    });
  }

  function logoutAll() {
    var go = outbox.length
      ? uiConfirm('Ainda h\u00E1 ' + outbox.length + ' altera\u00E7\u00E3o(\u00F5es) n\u00E3o enviada(s) ao servidor. Se sair agora, elas ser\u00E3o perdidas. Sair mesmo assim?')
      : Promise.resolve(true);
    go.then(function (ok) {
      if (!ok) return;
      stopSpeech();
      stopActiveRecording();
      revealedPin = null;
      dbLogout();
      lastSyncedStudentCode = '';
      window.location.hash = '#/login';
    });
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


    if (studentForm) {
      studentForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var studentStatus = document.getElementById('student-login-status');
        var studentBtn = studentForm.querySelector('button[type="submit"]');
        var showStudentMsg = function (text) {
          if (!studentStatus) return;
          studentStatus.textContent = text;
          studentStatus.hidden = !text;
        };
        var code = studentInput ? studentInput.value.trim().toUpperCase() : '';
        if (!code) {
          showStudentMsg('Informe o c\u00F3digo do aluno.');
          if (studentInput) studentInput.focus();
          return;
        }
        var pinInput = document.getElementById('student-pin');
        var pin = pinInput ? pinInput.value.trim() : '';
        if (!/^\d{6}$/.test(pin)) {
          showStudentMsg('O PIN tem 6 n\u00FAmeros.');
          if (pinInput) pinInput.focus();
          return;
        }
        if (studentBtn) studentBtn.disabled = true;
        showStudentMsg('Entrando...');
        if (DB.session) dbLogout();
        dbStudentLogin(code, pin).then(function () {
          if (pinInput) pinInput.value = '';
          showStudentMsg('');
          lastSyncedStudentCode = code;
          Object.keys(lessonControllers).forEach(function (lc) {
            lessonControllers[lc].sync();
          });
          window.location.hash = '#/unidades';
        }, function (err) {
          if (pinInput) pinInput.value = '';
          showStudentMsg(friendlyDbError(err));
        }).then(function () {
          if (studentBtn) studentBtn.disabled = false;
        });
      });
    }

    if (teacherForm) {
      var teacherStatus = document.getElementById('teacher-login-status');
      teacherForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var emailRaw = teacherEmailInput ? teacherEmailInput.value : '';
        var pass = teacherPassInput ? teacherPassInput.value : '';
        var teacherBtn = teacherForm.querySelector('button[type="submit"]');
        var showTeacherMsg = function (text) {
          if (!teacherStatus) return;
          teacherStatus.textContent = text;
          teacherStatus.hidden = !text;
        };
        if (!emailRaw.trim() || !pass) { showTeacherMsg('Informe e-mail e senha.'); return; }
        var emailCheck = validateEmailInput(emailRaw, false);
        if (emailCheck.error) { showTeacherMsg(emailCheck.error); return; }
        var pwdErr = validatePasswordInput(pass, false, 'Informe e-mail e senha.');
        if (pwdErr) { showTeacherMsg(pwdErr); return; }
        var email = emailCheck.value;
        if (teacherBtn) teacherBtn.disabled = true;
        showTeacherMsg('Entrando...');
        if (DB.session) dbLogout();
        dbTeacherLogin(email, pass).then(function () {
          showTeacherMsg('');
          lastSyncedStudentCode = '';
          if (teacherPassInput) teacherPassInput.value = '';
          resetPasswordTogglesIn(teacherForm);
          window.location.hash = '#/professor';
        }, function (err) {
          showTeacherMsg(friendlyDbError(err));
        }).then(function () {
          if (teacherBtn) teacherBtn.disabled = false;
        });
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

  /* ---------- Tabelas de rotas, proteção de sessão e navegação por hash ---------- */
  var PUBLIC_ROUTES = ['#/login', '#/recuperar-senha', '#/cadastro-professor'];
  function isPublicRoute(r) { return PUBLIC_ROUTES.indexOf(r) > -1; }


  var TEACHER_PAGES = {
    '#/professor':           { view: 'professor',           title: 'Painel do Professor' },
    '#/professor/cadastrar': { view: 'professor-cadastrar', title: 'Cadastrar novo aluno' },
    '#/professor/alunos':    { view: 'professor-alunos',    title: 'Meus alunos' },
    '#/professor/pendentes': { view: 'professor-pendentes', title: 'Corre\u00E7\u00F5es pendentes' },
    '#/professor/gabaritos': { view: 'professor-gabaritos', title: 'Gabarito do Professor' },
    '#/professor/conta':     { view: 'professor-conta',     title: 'Minha conta' }
  };

  var ROUTES = {
    '#/login':              { view: 'login',              title: 'Diffusion \u2014 Login' },
    '#/recuperar-senha':    { view: 'recuperar-senha',    title: 'Diffusion \u2014 Recuperar senha' },
    '#/cadastro-professor': { view: 'cadastro-professor', title: 'Diffusion \u2014 Cadastrar professor' },
    '#/professor':          { view: 'professor',          title: 'Diffusion \u2014 Painel do Professor' },
    '#/unidades':           { view: 'unidades',           title: 'Diffusion \u2014 \u00C1rea do Aluno' },
    '#/assuntos':           { view: 'assuntos',           title: 'Diffusion \u2014 Unidade 1 (1A \u2013 1C)' },
    '#/licao/1A':           { view: 'licao/1A',           title: 'Diffusion \u2014 Unidade 1 \u2022 1A \u2022 Welcome to the Sunrise Club' },
    '#/licao/1B':           { view: 'licao/1B',           title: 'Diffusion \u2014 Unidade 1 \u2022 1B \u2022 International Week at the Sunrise Club' },
    '#/licao/1C':           { view: 'licao/1C',           title: 'Diffusion \u2014 Unidade 1 \u2022 1C \u2022 Sign-up Day at the Sunrise Club' }
  };

  var lastSyncedStudentCode = null;
  var initialRouteHandled = false;


  function isTeacherRoute(r) {
    return r === '#/professor' || r.indexOf('#/professor/') === 0;
  }
  function studentBase(code) {
    return '#/professor/aluno/' + encodeURIComponent(code);
  }
  function parseTeacherRoute(r) {
    if (TEACHER_PAGES[r]) return { page: r };
    var m = r.match(/^#\/professor\/aluno\/([A-Z0-9-]+)(?:\/unidade\/(\d+)|\/licao\/(\d[A-Z]))?$/);
    if (!m) return null;
    if (m[3]) return { page: 'licao', code: m[1], lesson: m[3], unit: parseInt(m[3], 10) };
    if (m[2]) return { page: 'unidade', code: m[1], unit: parseInt(m[2], 10) };
    return { page: 'aluno', code: m[1] };
  }

  function normalizeHash(rawHash) {
    if (!rawHash || rawHash === '#' || rawHash === '#/') return '#/login';
    if (/^#\/licao\/1[abc]$/i.test(rawHash)) {
      return '#/licao/' + rawHash.slice(-2).toUpperCase();
    }
    if (/^#\/professor(\/.*)?$/i.test(rawHash)) {
      var low = rawHash.toLowerCase();
      if (TEACHER_PAGES[low]) return low;
      var mA = rawHash.match(/^#\/professor\/aluno\/([A-Za-z0-9-]+)(\/unidade\/(\d+)|\/licao\/(\d[A-Za-z]))?$/i);
      if (mA) {
        var base = '#/professor/aluno/' + mA[1].toUpperCase();
        if (mA[4]) return base + '/licao/' + mA[4].toUpperCase();
        if (mA[3]) return base + '/unidade/' + parseInt(mA[3], 10);
        return base;
      }
      return '#/professor';
    }
    var lowRoute = rawHash.toLowerCase();
    if (isPublicRoute(lowRoute)) return lowRoute;
    return ROUTES[rawHash] ? rawHash : '#/login';
  }

  function getRouteInfo(canonical) {
    if (isTeacherRoute(canonical)) {
      var tr = parseTeacherRoute(canonical) || { page: '#/professor' };
      if (TEACHER_PAGES[tr.page]) {
        return { view: TEACHER_PAGES[tr.page].view, title: 'Diffusion \u2014 ' + TEACHER_PAGES[tr.page].title };
      }
      var nm = getStudentName(tr.code) || tr.code;
      if (tr.page === 'licao') return { view: 'professor-aluno-licao', title: 'Diffusion \u2014 ' + nm + ' \u2022 ' + tr.lesson };
      if (tr.page === 'unidade') return { view: 'professor-aluno-unidade', title: 'Diffusion \u2014 ' + nm + ' \u2022 Unidade ' + tr.unit };
      return { view: 'professor-aluno', title: 'Diffusion \u2014 ' + nm };
    }
    return ROUTES[canonical];
  }

  function handleRoute() {
    var rawHash = window.location.hash;
    var canonical = normalizeHash(rawHash);

    if (isTeacherRoute(canonical)) {
      if (!hasTeacherSession()) {
        canonical = '#/login';
      } else {
        var tr = parseTeacherRoute(canonical);
        if (!tr) {
          canonical = '#/professor';
        } else if (tr.code) {
          var stRoute = getStudent(tr.code);
          if (!stRoute || stRoute.teacher !== getTeacherEmail()) {
            canonical = '#/professor/alunos';            // só alunos da própria professora
          } else if (tr.lesson && !lessonControllers[tr.lesson]) {
            canonical = studentBase(tr.code);
          } else if (tr.unit && !isUnitAccessibleFor(tr.code, tr.unit)) {
            canonical = studentBase(tr.code);            // unidade bloqueada/sem conteúdo
          }
        }
      }
    } else if (!isPublicRoute(canonical)) {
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

    // O PIN revelado só fica visível enquanto o professor estiver na página daquele aluno
    if (revealedPin && canonical !== studentBase(revealedPin.code)) revealedPin = null;

    if (isTeacherRoute(canonical)) {
      renderTeacherPage(canonical);
      // Busca entregas novas dos alunos (no máximo a cada 10 s) e redesenha se algo mudou.
      dbRefresh(10000).then(function (changed) {
        if (changed && normalizeHash(window.location.hash) === canonical) {
          updateGlobalHeader(canonical);
          renderTeacherPage(canonical);
        }
      });
    } else if (canonical === '#/unidades' || canonical === '#/assuntos') {
      // Traz correções novas do professor (no máximo a cada 30 s).
      dbRefresh(30000).then(function (changed) {
        if (!changed) return;
        Object.keys(lessonControllers).forEach(function (lc) {
          lessonControllers[lc].sync();
        });
        updateUnitsAndAssuntosProgress();
      });
    }

    if (canonical === '#/recuperar-senha' || canonical === '#/cadastro-professor') {
      resetAuthPage(canonical);
    }

    var route = getRouteInfo(canonical);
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


  /* ==================== 8. INICIALIZAÇÃO ==================== */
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

  initPasswordToggles();
  initLoginAndMenus();
  initTeacherArea();
  initAuthPages();
  initAccountForms();

  // Restaura a sessão a partir do banco antes de exibir qualquer tela.
  var bootEl = document.getElementById('boot-loading');
  if (!sb) {
    console.error('Diffusion: Supabase n\u00E3o configurado. Confira config.js e o <script> do supabase-js.');
  }
  dbBoot().then(null, function () {}).then(function () {
    if (bootEl) bootEl.hidden = true;
    lastSyncedStudentCode = null;   // força sincronizar as lições com o cache carregado
    var studentInput = document.getElementById('student-id');
    if (studentInput && getStudentCode()) studentInput.value = getStudentCode();
    updateSyncStatus();
    window.addEventListener('hashchange', handleRoute);
    handleRoute();
  });
})();
