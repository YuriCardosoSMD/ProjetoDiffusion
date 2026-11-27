-- =====================================================================
--  DIFFUSION — Dados opcionais de demonstração (seed.sql)
--  ⚠️ ATENÇÃO: NÃO USAR EM PRODUÇÃO!
--  Rode somente em banco de TESTE, depois do schema.sql (e das migrações).
--
--  Credenciais de teste criadas/atualizadas por este arquivo:
--    Professora : eveline@teste.com
--    Senha      : teste123
--    Chave de recuperação: TEST-TEST-TEST-TEST
--    Aluno      : ALU-104 (Lucas Almeida)
--    PIN        : 123456
--
--  Pode ser executado mais de uma vez: as credenciais acima são
--  regravadas a cada execução.
-- =====================================================================

insert into public.professores (email, nome, senha_hash, recuperacao_hash)
values ('eveline@teste.com', 'Eveline',
        extensions.crypt('teste123', extensions.gen_salt('bf', 10)),
        extensions.crypt(public._normalizar_chave('TEST-TEST-TEST-TEST'), extensions.gen_salt('bf', 10)))
on conflict (email) do update
   set senha_hash       = excluded.senha_hash,
       recuperacao_hash = excluded.recuperacao_hash;

insert into public.alunos (codigo, nome, professor_id, pin_hash)
select 'ALU-104', 'Lucas Almeida', id, extensions.crypt('123456', extensions.gen_salt('bf', 8))
  from public.professores
 where email = 'eveline@teste.com'
on conflict (codigo) do update
   set pin_hash = excluded.pin_hash;
