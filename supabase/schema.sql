-- =====================================================================
--  DIFFUSION — Banco de dados (Supabase / PostgreSQL)
--  Única fonte oficial para criar um banco novo do zero.
--  Como usar: Supabase > SQL Editor > New query > cole TODO este arquivo > Run.
--  Para popular dados opcionais de teste local, rode depois supabase/seed.sql.
--  Pode ser executado mais de uma vez (é idempotente).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. TABELAS E FUNÇÕES AUXILIARES DE VALIDAÇÃO
-- ---------------------------------------------------------------------

create or replace function public._max_jsonb_str_len(p_arr jsonb)
returns int
language sql
immutable
as $$
  select case
    when p_arr is null or jsonb_typeof(p_arr) <> 'array' then 0
    else coalesce(
      (select max(char_length(e.val))
         from jsonb_array_elements_text(p_arr) as e(val)),
      0
    )
  end;
$$;

-- Professores (senha e chave de recuperação salvas apenas com hash bcrypt)
create table if not exists public.teachers (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email)),
  name          text not null,
  password_hash text not null,
  recovery_hash text,
  created_at    timestamptz not null default now()
);
alter table public.teachers add column if not exists recovery_hash text;

-- Códigos de aluno: ALU-105, ALU-106, ...
create sequence if not exists public.student_code_seq start 105;

-- Alunos, sempre vinculados a um professor
create table if not exists public.students (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique default ('ALU-' || nextval('public.student_code_seq')),
  name       text not null,
  email      text,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  pin_hash   text,
  created_at timestamptz not null default now()
);
alter table public.students add column if not exists pin_hash text;
create index if not exists students_teacher_idx on public.students(teacher_id);

-- Sessões de login (token aleatório guardado no navegador)
create table if not exists public.sessions (
  token      text primary key default encode(extensions.gen_random_bytes(32), 'hex'),
  role       text not null check (role in ('teacher', 'student')),
  teacher_id uuid references public.teachers(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  check ((role = 'teacher' and teacher_id is not null) or (role = 'student' and student_id is not null))
);

-- Estado de cada atividade de cada aluno (respostas, nota, correção do professor)
create table if not exists public.activity_states (
  student_id  uuid not null references public.students(id) on delete cascade,
  lesson_code text not null,          -- ex.: 1A
  activity_id text not null,          -- ex.: 1A-5
  state       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (student_id, lesson_code, activity_id)
);

-- Histórico: tentativas anteriores guardadas quando o professor libera refação
create table if not exists public.activity_history (
  id          bigint generated always as identity primary key,
  student_id  uuid not null references public.students(id) on delete cascade,
  lesson_code text not null,
  activity_id text not null,
  state       jsonb not null,
  archived_by uuid references public.teachers(id) on delete set null,
  archived_at timestamptz not null default now()
);

-- Controle de tentativas erradas (5 erros seguidos => bloqueio de 15 min)
create table if not exists public.login_attempts (
  key          text primary key,
  failures     int not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 1.1 RESTRIÇÕES DE LIMITES DE CARACTERES (idempotentes com NOT VALID)
-- ---------------------------------------------------------------------
alter table public.teachers drop constraint if exists teachers_name_len_chk;
alter table public.teachers
  add constraint teachers_name_len_chk check (char_length(trim(name)) between 2 and 100) not valid;

alter table public.teachers drop constraint if exists teachers_email_len_chk;
alter table public.teachers
  add constraint teachers_email_len_chk check (char_length(email) <= 254) not valid;

alter table public.students drop constraint if exists students_name_check;
alter table public.students drop constraint if exists students_name_len_chk;
alter table public.students
  add constraint students_name_len_chk check (char_length(trim(name)) between 2 and 100) not valid;

alter table public.students drop constraint if exists students_email_len_chk;
alter table public.students
  add constraint students_email_len_chk check (email is null or char_length(email) <= 254) not valid;

alter table public.students drop constraint if exists students_code_len_chk;
alter table public.students
  add constraint students_code_len_chk check (char_length(code) <= 20) not valid;

alter table public.activity_states drop constraint if exists activity_states_lesson_len_chk;
alter table public.activity_states
  add constraint activity_states_lesson_len_chk check (char_length(lesson_code) <= 10) not valid;

alter table public.activity_states drop constraint if exists activity_states_activity_len_chk;
alter table public.activity_states
  add constraint activity_states_activity_len_chk check (char_length(activity_id) <= 20) not valid;

alter table public.activity_states drop constraint if exists activity_states_feedback_len_chk;
alter table public.activity_states
  add constraint activity_states_feedback_len_chk
  check ((state->>'feedback') is null or char_length(state->>'feedback') <= 3000) not valid;

alter table public.activity_states drop constraint if exists activity_states_vals_len_chk;
alter table public.activity_states
  add constraint activity_states_vals_len_chk
  check (public._max_jsonb_str_len(state->'vals') <= 10000) not valid;

alter table public.activity_history drop constraint if exists activity_history_lesson_len_chk;
alter table public.activity_history
  add constraint activity_history_lesson_len_chk check (char_length(lesson_code) <= 10) not valid;

alter table public.activity_history drop constraint if exists activity_history_activity_len_chk;
alter table public.activity_history
  add constraint activity_history_activity_len_chk check (char_length(activity_id) <= 20) not valid;

alter table public.activity_history drop constraint if exists activity_history_feedback_len_chk;
alter table public.activity_history
  add constraint activity_history_feedback_len_chk
  check ((state->>'feedback') is null or char_length(state->>'feedback') <= 3000) not valid;

alter table public.activity_history drop constraint if exists activity_history_vals_len_chk;
alter table public.activity_history
  add constraint activity_history_vals_len_chk
  check (public._max_jsonb_str_len(state->'vals') <= 10000) not valid;

-- ---------------------------------------------------------------------
-- 2. SEGURANÇA: ninguém acessa as tabelas direto pelo site.
--    RLS ligado e SEM políticas = acesso negado para a chave pública.
--    Todo acesso passa pelas funções abaixo, que validam o token.
-- ---------------------------------------------------------------------
alter table public.teachers         enable row level security;
alter table public.students         enable row level security;
alter table public.sessions         enable row level security;
alter table public.activity_states  enable row level security;
alter table public.activity_history enable row level security;
alter table public.login_attempts   enable row level security;

revoke all on public.teachers, public.students, public.sessions,
              public.activity_states, public.activity_history,
              public.login_attempts from anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. FUNÇÕES INTERNAS
-- ---------------------------------------------------------------------
create or replace function public._require_session(p_token text, p_role text)
returns public.sessions
language plpgsql stable security definer
set search_path = public
as $$
declare
  v public.sessions;
begin
  select * into v from public.sessions
   where token = p_token and expires_at > now();
  if not found or (p_role is not null and v.role <> p_role) then
    raise exception 'SESSAO_INVALIDA';
  end if;
  return v;
end;
$$;

create or replace function public._is_locked(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.login_attempts
                  where key = p_key and locked_until > now());
$$;

create or replace function public._fail(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.login_attempts (key, failures, updated_at)
  values (p_key, 1, now())
  on conflict (key) do update
     set failures = case when public.login_attempts.updated_at < now() - interval '15 minutes'
                         then 1 else public.login_attempts.failures + 1 end,
         updated_at = now();
  update public.login_attempts
     set locked_until = now() + interval '15 minutes', failures = 0
   where key = p_key and failures >= 5;
end;
$$;

create or replace function public._clear(p_key text)
returns void language sql security definer set search_path = public as $$
  delete from public.login_attempts where key = p_key;
$$;

create or replace function public._gen_pin()
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  b bytea := extensions.gen_random_bytes(4);
begin
  return lpad(((get_byte(b,0)::bigint * 16777216 + get_byte(b,1) * 65536
               + get_byte(b,2) * 256 + get_byte(b,3)) % 1000000)::text, 6, '0');
end;
$$;

create or replace function public._gen_recovery_key()
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  b bytea := extensions.gen_random_bytes(16);
  a text  := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  r text  := '';
  i int;
begin
  for i in 0..15 loop
    r := r || substr(a, (get_byte(b, i) % 32) + 1, 1);
    if i in (3, 7, 11) then r := r || '-'; end if;
  end loop;
  return r;
end;
$$;

create or replace function public._normalize_key(p text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Senha de professor: 6 a 72 caracteres
create or replace function public._valid_password(p text)
returns boolean language sql immutable as $$
  select p is not null and char_length(p) between 6 and 72;
$$;

create or replace function public._student_json(p_student_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'code', s.code, 'name', s.name, 'email', s.email,
           'teacher_email', t.email, 'created_at', s.created_at,
           'has_pin', s.pin_hash is not null)
    from public.students s
    join public.teachers t on t.id = s.teacher_id
   where s.id = p_student_id;
$$;

revoke execute on function
  public._require_session(text, text),
  public._is_locked(text),
  public._fail(text),
  public._clear(text),
  public._gen_pin(),
  public._gen_recovery_key(),
  public._normalize_key(text),
  public._valid_password(text),
  public._student_json(uuid),
  public._max_jsonb_str_len(jsonb)
from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. FUNÇÕES CHAMADAS PELO SITE (RPC)
-- ---------------------------------------------------------------------

drop function if exists public.teacher_signup(text, text, text, text);
drop function if exists public.student_login(text);

-- Login do professor (protegido contra null e força bruta)
create or replace function public.teacher_login(p_email text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_key   text := 'teacher:' || lower(trim(coalesce(p_email, '')));
  v_t     public.teachers;
  v_token text;
begin
  if public._is_locked(v_key) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  select * into v_t from public.teachers where email = v_email;
  if not found
     or v_t.password_hash is distinct from extensions.crypt(coalesce(p_password, ''), v_t.password_hash) then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'LOGIN_INVALIDO');
  end if;
  perform public._clear(v_key);
  delete from public.sessions where expires_at < now();
  insert into public.sessions (role, teacher_id) values ('teacher', v_t.id) returning token into v_token;
  return jsonb_build_object('token', v_token);
end;
$$;

-- Login do aluno por Código + PIN de 6 dígitos
create or replace function public.student_login(p_code text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_code  text := upper(trim(coalesce(p_code, '')));
  v_key   text := 'student:' || upper(trim(coalesce(p_code, '')));
  v_id    uuid;
  v_hash  text;
  v_token text;
begin
  if public._is_locked(v_key) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  select id, pin_hash into v_id, v_hash from public.students where code = v_code;
  if not found then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'CODIGO_OU_PIN_INVALIDO');
  end if;
  if v_hash is null then
    return jsonb_build_object('error', 'PIN_NAO_DEFINIDO');
  end if;
  if v_hash is distinct from extensions.crypt(coalesce(p_pin, ''), v_hash) then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'CODIGO_OU_PIN_INVALIDO');
  end if;
  perform public._clear(v_key);
  delete from public.sessions where expires_at < now();
  insert into public.sessions (role, student_id) values ('student', v_id) returning token into v_token;
  return jsonb_build_object('token', v_token);
end;
$$;

-- Cadastro aberto de professor (autenticação própria, sem código de convite)
create or replace function public.teacher_signup(p_name text, p_email text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name  text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 100);
  v_key   text := 'signup:' || lower(trim(coalesce(p_email, '')));
  v_rec   text;
  v_id    uuid;
  v_token text;
begin
  if public._is_locked(v_key) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if char_length(v_name) < 2 then
    return jsonb_build_object('error', 'NOME_INVALIDO');
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('error', 'EMAIL_INVALIDO');
  end if;
  if p_password is not null and char_length(p_password) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._valid_password(p_password) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;
  if exists (select 1 from public.teachers where email = v_email) then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'EMAIL_EM_USO');
  end if;
  v_rec := public._gen_recovery_key();
  insert into public.teachers (email, name, password_hash, recovery_hash)
  values (v_email, v_name,
          extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
          extensions.crypt(public._normalize_key(v_rec), extensions.gen_salt('bf', 10)))
  on conflict (email) do nothing
  returning id into v_id;
  if v_id is null then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'EMAIL_EM_USO');
  end if;
  perform public._clear(v_key);
  insert into public.sessions (role, teacher_id) values ('teacher', v_id) returning token into v_token;
  return jsonb_build_object('token', v_token, 'recovery_key', v_rec);
end;
$$;

-- Recuperação de senha com chave de recuperação
create or replace function public.teacher_reset_password(p_email text, p_recovery_key text, p_new_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_key   text := 'recover:' || lower(trim(coalesce(p_email, '')));
  v_t     public.teachers;
  v_rec   text;
  v_token text;
begin
  if public._is_locked(v_key) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if p_new_password is not null and char_length(p_new_password) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._valid_password(p_new_password) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;
  select * into v_t from public.teachers where email = v_email;
  if not found or v_t.recovery_hash is null
     or v_t.recovery_hash is distinct from
        extensions.crypt(public._normalize_key(p_recovery_key), v_t.recovery_hash) then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'RECUPERACAO_INVALIDA');
  end if;
  v_rec := public._gen_recovery_key();
  update public.teachers
     set password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
         recovery_hash = extensions.crypt(public._normalize_key(v_rec), extensions.gen_salt('bf', 10))
   where id = v_t.id;
  delete from public.sessions where teacher_id = v_t.id;
  perform public._clear(v_key);
  perform public._clear('teacher:' || v_email);
  insert into public.sessions (role, teacher_id) values ('teacher', v_t.id) returning token into v_token;
  return jsonb_build_object('token', v_token, 'recovery_key', v_rec);
end;
$$;

-- Troca de senha na área logada (Minha conta)
create or replace function public.teacher_change_password(p_token text, p_current text, p_new text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v     public.sessions;
  v_t   public.teachers;
  v_key text;
begin
  v := public._require_session(p_token, 'teacher');
  select * into v_t from public.teachers where id = v.teacher_id;
  v_key := 'teacher:' || v_t.email;
  if public._is_locked(v_key) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if v_t.password_hash is distinct from extensions.crypt(coalesce(p_current, ''), v_t.password_hash) then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'SENHA_ATUAL_INCORRETA');
  end if;
  if p_new is not null and char_length(p_new) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._valid_password(p_new) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;
  update public.teachers set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10))
   where id = v_t.id;
  delete from public.sessions where teacher_id = v_t.id and token <> p_token;
  perform public._clear(v_key);
  return jsonb_build_object('ok', true);
end;
$$;

-- Geração de nova chave de recuperação
create or replace function public.teacher_new_recovery_key(p_token text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v     public.sessions;
  v_t   public.teachers;
  v_key text;
  v_rec text;
begin
  v := public._require_session(p_token, 'teacher');
  select * into v_t from public.teachers where id = v.teacher_id;
  v_key := 'teacher:' || v_t.email;
  if public._is_locked(v_key) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if v_t.password_hash is distinct from extensions.crypt(coalesce(p_password, ''), v_t.password_hash) then
    perform public._fail(v_key);
    return jsonb_build_object('error', 'SENHA_ATUAL_INCORRETA');
  end if;
  v_rec := public._gen_recovery_key();
  update public.teachers
     set recovery_hash = extensions.crypt(public._normalize_key(v_rec), extensions.gen_salt('bf', 10))
   where id = v_t.id;
  perform public._clear(v_key);
  return jsonb_build_object('recovery_key', v_rec);
end;
$$;

-- Tudo o que a sessão pode ver (isolamento estrito por teacher_id / student_id)
create or replace function public.get_session_data(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v          public.sessions;
  v_teacher  jsonb;
  v_student  jsonb;
  v_students jsonb;
  v_states   jsonb;
begin
  v := public._require_session(p_token, null);
  if v.role = 'teacher' then
    select jsonb_build_object('email', t.email, 'name', t.name,
                              'has_recovery', t.recovery_hash is not null)
      into v_teacher from public.teachers t where t.id = v.teacher_id;
    select coalesce(jsonb_agg(public._student_json(s.id) order by s.name), '[]'::jsonb)
      into v_students from public.students s where s.teacher_id = v.teacher_id;
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', s.code, 'lesson', a.lesson_code,
             'activity', a.activity_id, 'state', a.state)), '[]'::jsonb)
      into v_states
      from public.activity_states a
      join public.students s on s.id = a.student_id
     where s.teacher_id = v.teacher_id;
  else
    v_student  := public._student_json(v.student_id);
    v_students := jsonb_build_array(v_student);
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', s.code, 'lesson', a.lesson_code,
             'activity', a.activity_id, 'state', a.state)), '[]'::jsonb)
      into v_states
      from public.activity_states a
      join public.students s on s.id = a.student_id
     where a.student_id = v.student_id;
  end if;
  return jsonb_build_object('role', v.role, 'teacher', v_teacher, 'student', v_student,
                            'students', v_students, 'states', v_states);
end;
$$;

-- Professor cadastra aluno (gera código ALU-xxx + PIN de 6 dígitos)
create or replace function public.create_student(p_token text, p_name text, p_email text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v       public.sessions;
  v_name  text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_id    uuid;
  v_pin   text;
begin
  v := public._require_session(p_token, 'teacher');
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'NOME_INVALIDO';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'EMAIL_INVALIDO';
  end if;
  v_pin := public._gen_pin();
  insert into public.students (name, email, teacher_id, pin_hash)
  values (v_name, v_email, v.teacher_id, extensions.crypt(v_pin, extensions.gen_salt('bf', 8)))
  returning id into v_id;
  return public._student_json(v_id) || jsonb_build_object('pin', v_pin);
end;
$$;

-- Professor gera novo PIN para aluno
create or replace function public.teacher_reset_student_pin(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v     public.sessions;
  v_sid uuid;
  v_pin text;
begin
  v := public._require_session(p_token, 'teacher');
  select id into v_sid from public.students
   where code = upper(trim(p_code)) and teacher_id = v.teacher_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;
  v_pin := public._gen_pin();
  update public.students set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 8))
   where id = v_sid;
  delete from public.sessions where student_id = v_sid;
  perform public._clear('student:' || upper(trim(p_code)));
  return jsonb_build_object('code', upper(trim(p_code)), 'pin', v_pin);
end;
$$;

-- Aluno salva o próprio progresso (envio único; preserva campos do professor)
create or replace function public.student_save(p_token text, p_lesson text, p_activity text, p_state jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v     public.sessions;
  v_old jsonb;
  v_new jsonb;
begin
  v := public._require_session(p_token, 'student');
  if p_lesson !~ '^[0-9][A-Z]$' or p_activity !~ '^[0-9][A-Z]-[0-9]+$' then
    raise exception 'ATIVIDADE_INVALIDA';
  end if;
  if public._max_jsonb_str_len(p_state->'vals') > 10000 then
    raise exception 'TEXTO_LONGO';
  end if;

  select state into v_old from public.activity_states
   where student_id = v.student_id and lesson_code = p_lesson and activity_id = p_activity;

  if v_old is not null and (v_old->>'done')::boolean is true then
    return;
  end if;

  v_new := (coalesce(p_state, '{}'::jsonb) - 'feedback' - 'teacherScore' - 'teacherConfirmed' - 'reviewedAt')
           || jsonb_strip_nulls(jsonb_build_object(
                'feedback',         v_old->'feedback',
                'teacherScore',     v_old->'teacherScore',
                'teacherConfirmed', v_old->'teacherConfirmed',
                'reviewedAt',       v_old->'reviewedAt'));

  insert into public.activity_states (student_id, lesson_code, activity_id, state, updated_at)
  values (v.student_id, p_lesson, p_activity, v_new, now())
  on conflict (student_id, lesson_code, activity_id)
  do update set state = excluded.state, updated_at = now();
end;
$$;

-- Botão "Reiniciar atividades" (modo de teste ?debug=1)
create or replace function public.student_reset_lesson(p_token text, p_lesson text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.sessions;
begin
  v := public._require_session(p_token, 'student');
  insert into public.activity_history (student_id, lesson_code, activity_id, state)
  select student_id, lesson_code, activity_id, state
    from public.activity_states
   where student_id = v.student_id and lesson_code = p_lesson;
  delete from public.activity_states
   where student_id = v.student_id and lesson_code = p_lesson;
end;
$$;

-- Professor corrige: comentário, nota ajustada e confirmação de prática
create or replace function public.teacher_review(p_token text, p_code text, p_lesson text,
                                                 p_activity text, p_review jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v     public.sessions;
  v_sid uuid;
  v_old jsonb;
  v_new jsonb;
begin
  v := public._require_session(p_token, 'teacher');

  select id into v_sid from public.students
   where code = upper(p_code) and teacher_id = v.teacher_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;

  if (p_review->>'feedback') is not null and char_length(p_review->>'feedback') > 3000 then
    raise exception 'TEXTO_LONGO';
  end if;

  select state into v_old from public.activity_states
   where student_id = v_sid and lesson_code = p_lesson and activity_id = p_activity;
  if v_old is null or (v_old->>'done')::boolean is not true then
    raise exception 'ATIVIDADE_NAO_ENTREGUE';
  end if;

  if jsonb_typeof(p_review->'teacherScore') = 'number' then
    if (p_review->>'teacherScore')::numeric < 0
       or (v_old ? 'total' and (p_review->>'teacherScore')::numeric > (v_old->>'total')::numeric) then
      raise exception 'NOTA_INVALIDA';
    end if;
  end if;

  v_new := (v_old - 'feedback' - 'teacherScore' - 'reviewedAt')
           || jsonb_strip_nulls(jsonb_build_object(
                'feedback',         p_review->'feedback',
                'teacherScore',     p_review->'teacherScore',
                'teacherConfirmed', p_review->'teacherConfirmed',
                'reviewedAt',       to_jsonb(now())));

  update public.activity_states
     set state = v_new, updated_at = now()
   where student_id = v_sid and lesson_code = p_lesson and activity_id = p_activity;

  return v_new;
end;
$$;

-- Professor libera refação: arquiva no histórico e apaga tentativa atual
create or replace function public.teacher_reopen(p_token text, p_code text, p_lesson text, p_activity text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v     public.sessions;
  v_sid uuid;
begin
  v := public._require_session(p_token, 'teacher');

  select id into v_sid from public.students
   where code = upper(p_code) and teacher_id = v.teacher_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;

  insert into public.activity_history (student_id, lesson_code, activity_id, state, archived_by)
  select student_id, lesson_code, activity_id, state, v.teacher_id
    from public.activity_states
   where student_id = v_sid and lesson_code = p_lesson and activity_id = p_activity;

  delete from public.activity_states
   where student_id = v_sid and lesson_code = p_lesson and activity_id = p_activity;
end;
$$;

-- Sair
create or replace function public.logout(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.sessions where token = p_token;
$$;

grant execute on function
  public.teacher_login(text, text),
  public.student_login(text, text),
  public.teacher_signup(text, text, text),
  public.teacher_reset_password(text, text, text),
  public.teacher_change_password(text, text, text),
  public.teacher_new_recovery_key(text, text),
  public.get_session_data(text),
  public.create_student(text, text, text),
  public.teacher_reset_student_pin(text, text),
  public.student_save(text, text, text, jsonb),
  public.student_reset_lesson(text, text),
  public.teacher_review(text, text, text, text, jsonb),
  public.teacher_reopen(text, text, text, text),
  public.logout(text)
to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. VISÃO PARA CONSULTAR NO PAINEL DO SUPABASE (Table Editor / SQL)
--    Não fica acessível pelo site (security_invoker + RLS sem políticas).
-- ---------------------------------------------------------------------
create or replace view public.v_progresso
with (security_invoker = true) as
select t.name                                   as professor,
       s.code                                   as codigo,
       s.name                                   as aluno,
       a.lesson_code                            as assunto,
       a.activity_id                            as atividade,
       coalesce((a.state->>'done')::boolean, false) as concluida,
       (a.state->>'score')::int                 as acertos,
       (a.state->>'total')::int                 as total,
       (a.state->>'teacherScore')::numeric      as nota_professor,
       a.state->>'feedback'                     as comentario,
       (a.state->>'submittedAt')::timestamptz   as entregue_em,
       a.updated_at                             as atualizado_em
  from public.activity_states a
  join public.students s on s.id = a.student_id
  join public.teachers t on t.id = s.teacher_id;

revoke all on public.v_progresso from anon, authenticated;
