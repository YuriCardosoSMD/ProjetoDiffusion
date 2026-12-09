-- =====================================================================
--  DIFFUSION — Limpeza completa do banco (reset_banco.sql)
--  ⚠️ ATENÇÃO: APAGA TODAS AS TABELAS, VISÕES, SEQUÊNCIAS E FUNÇÕES!
--  NUNCA EXECUTE EM PRODUÇÃO.
--
--  TRAVA DE SEGURANÇA: este script recusa execução por padrão.
--  Para autorizar em ambiente de teste, rode na MESMA query, imediatamente
--  antes deste arquivo:
--
--    set app.permitir_reset = 'sim';
-- =====================================================================

do $$
begin
  if coalesce(current_setting('app.permitir_reset', true), '') <> 'sim' then
    raise exception
      'RESET BLOQUEADO POR SEGURANÇA: para apagar todo o banco de testes, execute na mesma query antes deste script: set app.permitir_reset = ''sim'';';
  end if;
end;
$$;

-- 1. Visões
drop view if exists public.v_progresso cascade;

-- 2. Tabelas antigas (em inglês) e atuais (em português)
drop table if exists public.activity_history cascade;
drop table if exists public.activity_states cascade;
drop table if exists public.sessions cascade;
drop table if exists public.students cascade;
drop table if exists public.teachers cascade;
drop table if exists public.login_attempts cascade;
drop table if exists public.app_settings cascade;

drop table if exists public.historico_atividades cascade;
drop table if exists public.estados_atividades cascade;
drop table if exists public.sessoes cascade;
drop table if exists public.alunos cascade;
drop table if exists public.convites cascade;
drop table if exists public.gabarito_atividades cascade;
drop table if exists public.material_professor cascade;
drop table if exists public.professores cascade;
drop table if exists public.tentativas_login cascade;

-- 3. Sequências
drop sequence if exists public.student_code_seq cascade;
drop sequence if exists public.codigo_aluno_seq cascade;

-- 4. Funções antigas (em inglês)
drop function if exists public.teacher_login(text, text) cascade;
drop function if exists public.student_login(text, text) cascade;
drop function if exists public.student_login(text) cascade;
drop function if exists public.teacher_signup(text, text, text) cascade;
drop function if exists public.teacher_signup(text, text, text, text) cascade;
drop function if exists public.teacher_reset_password(text, text, text) cascade;
drop function if exists public.teacher_change_password(text, text, text) cascade;
drop function if exists public.teacher_new_recovery_key(text, text) cascade;
drop function if exists public.get_session_data(text) cascade;
drop function if exists public.create_student(text, text, text) cascade;
drop function if exists public.teacher_reset_student_pin(text, text) cascade;
drop function if exists public.student_save(text, text, text, jsonb) cascade;
drop function if exists public.student_reset_lesson(text, text) cascade;
drop function if exists public.teacher_review(text, text, text, text, jsonb) cascade;
drop function if exists public.teacher_reopen(text, text, text, text) cascade;
drop function if exists public.logout(text) cascade;
drop function if exists public.handle_new_auth_teacher() cascade;

drop function if exists public._require_session(text, text) cascade;
drop function if exists public._is_locked(text) cascade;
drop function if exists public._fail(text) cascade;
drop function if exists public._clear(text) cascade;
drop function if exists public._gen_pin() cascade;
drop function if exists public._gen_recovery_key() cascade;
drop function if exists public._normalize_key(text) cascade;
drop function if exists public._valid_password(text) cascade;
drop function if exists public._student_json(uuid) cascade;
drop function if exists public._max_jsonb_str_len(jsonb) cascade;

-- 5. Funções atuais (em português)
drop function if exists public.professor_login(text, text) cascade;
drop function if exists public.aluno_login(text, text) cascade;
drop function if exists public.professor_cadastro(text, text, text) cascade;
drop function if exists public.professor_cadastro(text, text, text, text) cascade;
drop function if exists public.professor_redefinir_senha(text, text, text) cascade;
drop function if exists public.professor_alterar_senha(text, text, text) cascade;
drop function if exists public.professor_nova_chave_recuperacao(text, text) cascade;
drop function if exists public.obter_dados_sessao(text) cascade;
drop function if exists public.criar_aluno(text, text, text) cascade;
drop function if exists public.professor_redefinir_pin_aluno(text, text) cascade;
drop function if exists public.aluno_salvar(text, text, text, jsonb) cascade;
drop function if exists public.aluno_verificar(text, text, text, jsonb) cascade;
drop function if exists public.professor_indice_correcao(text) cascade;
drop function if exists public.professor_gabaritos(text) cascade;
drop function if exists public.aluno_reiniciar_licao(text, text) cascade;
drop function if exists public.professor_corrigir(text, text, text, text, jsonb) cascade;
drop function if exists public.professor_reabrir(text, text, text, text) cascade;
drop function if exists public.professor_reiniciar_licao_aluno(text, text, text) cascade;
drop function if exists public.sair(text) cascade;
drop function if exists public.admin_gerar_convite() cascade;

drop function if exists public._hash_token(text) cascade;
drop function if exists public._ip_cliente() cascade;
drop function if exists public._exigir_sessao(text, text) cascade;
drop function if exists public._esta_bloqueado(text) cascade;
drop function if exists public._registrar_falha_janela(text, int, interval, interval) cascade;
drop function if exists public._registrar_falha(text) cascade;
drop function if exists public._limpar_tentativas(text) cascade;
drop function if exists public._limpeza_periodica() cascade;
drop function if exists public._gerar_pin() cascade;
drop function if exists public._gerar_chave_recuperacao() cascade;
drop function if exists public._gerar_codigo_aluno() cascade;
drop function if exists public._normalizar_chave(text) cascade;
drop function if exists public._senha_valida(text) cascade;
drop function if exists public._aluno_json(uuid) cascade;
drop function if exists public._tam_max_str_jsonb(jsonb) cascade;
drop function if exists public._normalizar_resposta(text, boolean, boolean) cascade;
drop function if exists public._corrigir_atividade(text, jsonb) cascade;
drop function if exists public._recalcular_correcoes() cascade;
drop function if exists public._prazos_sessao(text) cascade;
drop function if exists public._vencimento_sessao(text, timestamptz) cascade;
drop function if exists public._sessoes_definir_vencimento() cascade;
drop function if exists public._email_verificado() cascade;
drop function if exists public.professor_cadastro_email(text, text) cascade;
drop function if exists public.professor_redefinir_senha_email(text) cascade;

-- Desarma a trava ao concluir
set app.permitir_reset = '';
