-- =====================================================================
--  DIFFUSION — Dados opcionais de demonstração (seed.sql)
--  ⚠️ ATENÇÃO: NÃO USAR EM PRODUÇÃO!
--  Este arquivo cria uma professora de teste com senha fraca ('1234')
--  e um aluno de demonstração ('ALU-104'). Use apenas em ambiente de teste.
-- =====================================================================

insert into public.professores (email, nome, senha_hash)
values ('eveline@teste.com', 'Eveline', extensions.crypt('1234', extensions.gen_salt('bf')))
on conflict (email) do nothing;

insert into public.alunos (codigo, nome, professor_id)
select 'ALU-104', 'Lucas Almeida', id from public.professores where email = 'eveline@teste.com'
on conflict (codigo) do nothing;
