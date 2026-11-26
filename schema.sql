-- =====================================================================
--  DIFFUSION — Banco de dados (Supabase / PostgreSQL)
--  Como usar: Supabase > SQL Editor > New query > cole TODO este arquivo > Run.
--  Pode ser executado mais de uma vez (é idempotente).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------

-- Professores (senha guardada com hash bcrypt, nunca em texto puro)
create table if not exists public.teachers (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email)),
  name          text not null,
  password_hash text not null,
  created_at    timestamptz not null default now()
);

-- Códigos de aluno: ALU-105, ALU-106, ... (o ALU-104 é o Lucas, criado no seed)
create sequence if not exists public.student_code_seq start 105;

-- Alunos, sempre vinculados a um professor
create table if not exists public.students (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique default ('ALU-' || nextval('public.student_code_seq')),
  name       text not null check (char_length(name) between 3 and 80),
  email      text,
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  created_at timestamptz not null default now()
);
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

revoke all on public.teachers, public.students, public.sessions,
              public.activity_states, public.activity_history from anon, authenticated;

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

create or replace function public._student_json(p_student_id uuid)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
           'code', s.code, 'name', s.name, 'email', s.email,
           'teacher_email', t.email, 'created_at', s.created_at)
    from public.students s
    join public.teachers t on t.id = s.teacher_id
   where s.id = p_student_id;
$$;

revoke execute on function public._require_session(text, text) from public, anon, authenticated;
revoke execute on function public._student_json(uuid)          from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. FUNÇÕES CHAMADAS PELO SITE (RPC)
-- ---------------------------------------------------------------------

-- Login do professor: devolve o token da sessão
create or replace function public.teacher_login(p_email text, p_password text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_t     public.teachers;
  v_token text;
begin
  select * into v_t from public.teachers where email = lower(trim(p_email));
  if not found or v_t.password_hash <> extensions.crypt(p_password, v_t.password_hash) then
    raise exception 'LOGIN_INVALIDO';
  end if;
  delete from public.sessions where expires_at < now();
  insert into public.sessions (role, teacher_id) values ('teacher', v_t.id)
  returning token into v_token;
  return v_token;
end;
$$;

-- Login do aluno pelo código (ALU-xxx): devolve o token da sessão
create or replace function public.student_login(p_code text)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_id    uuid;
  v_token text;
begin
  select id into v_id from public.students where code = upper(trim(p_code));
  if not found then
    raise exception 'CODIGO_INVALIDO';
  end if;
  delete from public.sessions where expires_at < now();
  insert into public.sessions (role, student_id) values ('student', v_id)
  returning token into v_token;
  return v_token;
end;
$$;

-- Tudo o que a sessão pode ver (professor: seus alunos; aluno: só ele mesmo)
create or replace function public.get_session_data(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v          public.sessions;
  v_teacher  jsonb;
  v_student  jsonb;
  v_students jsonb;
  v_states   jsonb;
begin
  v := public._require_session(p_token, null);

  if v.role = 'teacher' then
    select jsonb_build_object('email', t.email, 'name', t.name)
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

  return jsonb_build_object(
    'role', v.role, 'teacher', v_teacher, 'student', v_student,
    'students', v_students, 'states', v_states);
end;
$$;

-- Professor cadastra aluno (o código ALU-xxx é gerado aqui)
create or replace function public.create_student(p_token text, p_name text, p_email text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v    public.sessions;
  v_id uuid;
begin
  v := public._require_session(p_token, 'teacher');
  if p_name is null or char_length(trim(p_name)) < 3 or char_length(trim(p_name)) > 80 then
    raise exception 'NOME_INVALIDO';
  end if;
  insert into public.students (name, email, teacher_id)
  values (regexp_replace(trim(p_name), '\s+', ' ', 'g'),
          nullif(lower(trim(coalesce(p_email, ''))), ''),
          v.teacher_id)
  returning id into v_id;
  return public._student_json(v_id);
end;
$$;

-- Aluno salva o próprio progresso.
--  • Atividade já entregue (done = true) não pode ser alterada (envio único).
--  • Os campos do professor (feedback, nota, confirmação) são sempre preservados.
create or replace function public.student_save(p_token text, p_lesson text, p_activity text, p_state jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v     public.sessions;
  v_old jsonb;
  v_new jsonb;
begin
  v := public._require_session(p_token, 'student');
  if p_lesson !~ '^[0-9][A-Z]$' or p_activity !~ '^[0-9][A-Z]-[0-9]+$' then
    raise exception 'ATIVIDADE_INVALIDA';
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

-- Botão "Reiniciar atividades" (modo de teste ?debug=1): guarda no histórico e apaga a lição
create or replace function public.student_reset_lesson(p_token text, p_lesson text)
returns void
language plpgsql security definer
set search_path = public
as $$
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

-- Professor corrige: comentário, nota ajustada (null = automática) e confirmação de prática
create or replace function public.teacher_review(p_token text, p_code text, p_lesson text,
                                                 p_activity text, p_review jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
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

-- Professor libera refação: a tentativa atual vai para o histórico e é apagada
create or replace function public.teacher_reopen(p_token text, p_code text, p_lesson text, p_activity text)
returns void
language plpgsql security definer
set search_path = public
as $$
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
returns void
language sql security definer
set search_path = public
as $$
  delete from public.sessions where token = p_token;
$$;

grant execute on function
  public.teacher_login(text, text),
  public.student_login(text),
  public.get_session_data(text),
  public.create_student(text, text, text),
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

-- ---------------------------------------------------------------------
-- 6. DADOS INICIAIS
-- ---------------------------------------------------------------------
insert into public.teachers (email, name, password_hash)
values ('eveline@teste.com', 'Eveline', extensions.crypt('1234', extensions.gen_salt('bf')))
on conflict (email) do nothing;

insert into public.students (code, name, teacher_id)
select 'ALU-104', 'Lucas Almeida', id from public.teachers where email = 'eveline@teste.com'
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- 7. COMANDOS ÚTEIS (rode só quando precisar; estão comentados)
-- ---------------------------------------------------------------------
-- Novo professor:
--   insert into public.teachers (email, name, password_hash)
--   values ('nome@teste.com', 'Nome', extensions.crypt('SENHA', extensions.gen_salt('bf')));
--
-- Trocar a senha de um professor:
--   update public.teachers set password_hash = extensions.crypt('NOVA_SENHA', extensions.gen_salt('bf'))
--    where email = 'eveline@teste.com';
--
-- Ver o progresso de todos os alunos:
--   select * from public.v_progresso order by aluno, assunto, atividade;
--
-- Apagar TODO o progresso (para recomeçar os testes), mantendo professores e alunos:
--   truncate public.activity_states, public.activity_history;
