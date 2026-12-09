-- =====================================================================
--  DIFFUSION — Migração 010: cadastro e recuperação de senha por e-mail
--
--  Antes:
--   - Cadastro de professor exigia CÓDIGO DE CONVITE.
--   - Recuperação de senha exigia CHAVE DE RECUPERAÇÃO.
--  Agora:
--   - Cadastro: nome + e-mail + senha; o professor confirma o e-mail com um
--     código de 6 dígitos enviado pelo Supabase Auth.
--   - Recuperação: o professor recebe um código temporário por e-mail e
--     define uma nova senha.
--
--  COMO FUNCIONA
--   O envio e a checagem do código ficam com o Supabase Auth
--   (signInWithOtp / verifyOtp no front-end). Depois de validar o código,
--   o navegador tem um JWT do Supabase Auth que PROVA a posse do e-mail.
--   As RPCs abaixo só aceitam chamadas com esse JWT (papel
--   `authenticated`), leem o e-mail de dentro dele e então criam a conta
--   ou trocam a senha na tabela `professores` — que continua sendo a
--   fonte do login de professor (nada muda no login, nas sessões nem
--   nas demais RPCs).
--
--  PRÉ-REQUISITOS NO PAINEL DO SUPABASE (ver README / instruções):
--   1. SMTP próprio configurado (Resend, Brevo, SES…). O SMTP padrão só
--      envia para membros da equipe do projeto e no máximo 2 e-mails/hora.
--   2. Templates "Confirm sign up" e "Magic link or OTP" exibindo {{ .Token }}.
--   3. Authentication → Sign In / Providers → Email habilitado e
--      "Allow new users to sign up" ligado.
--
--  Pré-requisito no banco: migrações até a 009 aplicadas.
--  Segura e idempotente: não apaga professores, alunos nem progresso.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. E-MAIL VERIFICADO A PARTIR DO JWT DO SUPABASE AUTH
--    Exige: papel authenticated, token emitido há no máximo 15 minutos
--    (logo após digitar o código) e e-mail confirmado em auth.users.
-- ---------------------------------------------------------------------
create or replace function public._email_verificado()
returns text
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_jwt   jsonb := auth.jwt();
  v_email text;
  v_iat   bigint;
begin
  if v_jwt is null or coalesce(v_jwt->>'role', '') <> 'authenticated' then
    raise exception 'EMAIL_NAO_VERIFICADO';
  end if;

  v_email := lower(trim(coalesce(v_jwt->>'email', '')));
  v_iat   := nullif(v_jwt->>'iat', '')::bigint;

  if v_email = '' or v_iat is null
     or v_iat < extract(epoch from now())::bigint - 900 then
    raise exception 'EMAIL_NAO_VERIFICADO';
  end if;

  if not exists (
    select 1 from auth.users u
     where u.id = auth.uid()
       and lower(u.email) = v_email
       and u.email_confirmed_at is not null
  ) then
    raise exception 'EMAIL_NAO_VERIFICADO';
  end if;

  return v_email;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. CADASTRO DE PROFESSOR (sem convite)
-- ---------------------------------------------------------------------
create or replace function public.professor_cadastro_email(p_nome text, p_senha text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := public._email_verificado();
  v_nome  text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_id    uuid;
  v_token text;
begin
  if char_length(v_nome) < 2 or char_length(v_nome) > 100 then
    return jsonb_build_object('error', 'NOME_INVALIDO');
  end if;
  if char_length(v_email) > 254 then
    return jsonb_build_object('error', 'EMAIL_INVALIDO');
  end if;
  if p_senha is not null and char_length(p_senha) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._senha_valida(p_senha) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;

  insert into public.professores (email, nome, senha_hash, recuperacao_hash)
  values (v_email, v_nome, extensions.crypt(p_senha, extensions.gen_salt('bf', 10)), null)
  on conflict (email) do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('error', 'EMAIL_EM_USO');
  end if;

  perform public._limpeza_periodica();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.sessoes (token_hash, papel, professor_id)
  values (public._hash_token(v_token), 'teacher', v_id);

  return jsonb_build_object('token', v_token);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. REDEFINIÇÃO DE SENHA POR CÓDIGO DE E-MAIL
--    Encerra as outras sessões do professor e libera bloqueios de login.
-- ---------------------------------------------------------------------
create or replace function public.professor_redefinir_senha_email(p_nova_senha text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := public._email_verificado();
  v_id    uuid;
  v_token text;
begin
  if p_nova_senha is not null and char_length(p_nova_senha) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._senha_valida(p_nova_senha) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;

  update public.professores
     set senha_hash = extensions.crypt(p_nova_senha, extensions.gen_salt('bf', 10))
   where email = v_email
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('error', 'PROFESSOR_NAO_ENCONTRADO');
  end if;

  delete from public.sessoes where professor_id = v_id;
  delete from public.tentativas_login
   where chave like 'teacher:' || v_email || '|%'
      or chave =    'teacher_global:' || v_email;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.sessoes (token_hash, papel, professor_id)
  values (public._hash_token(v_token), 'teacher', v_id);

  return jsonb_build_object('token', v_token);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. DESATIVA OS FLUXOS ANTIGOS (convite e chave de recuperação)
--    As funções continuam existindo (nada quebra se algo antigo chamar),
--    mas ninguém de fora consegue mais executá-las.
-- ---------------------------------------------------------------------
revoke all on function public.professor_cadastro(text, text, text, text)       from public, anon, authenticated;
revoke all on function public.professor_redefinir_senha(text, text, text)      from public, anon, authenticated;
revoke all on function public.professor_nova_chave_recuperacao(text, text)     from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. PERMISSÕES DAS NOVAS FUNÇÕES
--    Só `authenticated` (quem acabou de validar o código no Supabase Auth).
-- ---------------------------------------------------------------------
revoke all on function public._email_verificado()                           from public, anon, authenticated;
revoke all on function public.professor_cadastro_email(text, text)          from public, anon;
revoke all on function public.professor_redefinir_senha_email(text)         from public, anon;
grant execute on function public.professor_cadastro_email(text, text)       to authenticated;
grant execute on function public.professor_redefinir_senha_email(text)      to authenticated;

COMMIT;

-- =====================================================================
--  CONSULTAS DE VERIFICAÇÃO (somente SELECT)
-- =====================================================================

-- 1. Novas funções: só authenticated executa (esperado: f, t, f, t)
SELECT has_function_privilege('anon',          'public.professor_cadastro_email(text, text)',     'execute') AS anon_cadastro,
       has_function_privilege('authenticated', 'public.professor_cadastro_email(text, text)',     'execute') AS auth_cadastro,
       has_function_privilege('anon',          'public.professor_redefinir_senha_email(text)',    'execute') AS anon_redefinir,
       has_function_privilege('authenticated', 'public.professor_redefinir_senha_email(text)',    'execute') AS auth_redefinir;

-- 2. Fluxos antigos desativados (tudo false)
SELECT has_function_privilege('anon', 'public.professor_cadastro(text, text, text, text)',  'execute') AS convite_ativo,
       has_function_privilege('anon', 'public.professor_redefinir_senha(text, text, text)', 'execute') AS chave_ativa;

-- 3. Sem JWT, a função recusa (esperado: erro EMAIL_NAO_VERIFICADO).
--    Rode só esta linha, separadamente, se quiser conferir:
-- SELECT public.professor_cadastro_email('Teste', 'senha123');
