# Diffusion: banco de dados com Supabase

Antes, tudo ficava no `localStorage` do navegador. Agora alunos, professores, progresso e correções ficam num banco **PostgreSQL no Supabase**, que tem plano gratuito. Com isso, a professora vê o progresso de alunos que estudam em **outros aparelhos**.

## 1. Criar o projeto no Supabase (≈ 5 min)

1. Acesse https://supabase.com, crie uma conta e clique em **New project**.
2. Dê um nome (ex.: `diffusion`), defina uma senha para o banco (guarde-a) e escolha a região **South America (São Paulo)**.
3. Aguarde o projeto ficar pronto.

## 2. Criar as tabelas

1. No menu lateral, abra **SQL Editor** e clique em **New query**.
2. Copie **todo** o conteúdo de `supabase/schema.sql`, cole e clique em **Run**.
3. Confira em **Table Editor** se as tabelas `teachers`, `students`, `sessions`, `activity_states` e `activity_history` foram criadas.

O script já cria:

| Quem | Acesso |
|---|---|
| Professora **Eveline** | `eveline@teste.com` / `1234` |
| Aluno **Lucas Almeida** | código `ALU-104` (vinculado à Eveline) |

## 3. Ligar o site ao banco

1. No Supabase, clique em **Connect** (ou **Project Settings → API Keys**).
2. Copie a **Project URL** e a **Publishable key** (começa com `sb_publishable_`).
3. Abra `config.js` e cole os dois valores:

```js
window.DIFFUSION_CONFIG = {
  supabaseUrl: 'https://abcdefgh.supabase.co',
  supabaseKey: 'sb_publishable_xxxxxxxx'
};
```

> ⚠️ Use **somente** a chave publicável. A chave secreta (`sb_secret_...`) **nunca** deve ir para o site.

## 4. Testar localmente

No VS Code, abra a pasta e use a extensão **Live Server** (botão *Go Live*). Abrir o `index.html` com duplo clique também funciona, mas o Live Server evita problemas.

Roteiro de teste:

1. Entre como professora: `eveline@teste.com` / `1234`. Cadastre um aluno e anote o código (ex.: `ALU-105`).
2. Em **outro navegador** (ou numa janela anônima), entre com `ALU-105` e faça 1A.1, 1A.5 e 1A.6.
3. Volte à professora e abra **Meus alunos → aluno → Unidade 1 → 1A**. As entregas aparecem em até 10 segundos (ou ao recarregar a página).
4. Corrija a 1A.5 e confirme a 1A.6.
5. No aluno, volte para **Unidades** ou recarregue a página: a correção aparece.
6. No Supabase, rode `select * from v_progresso;` no SQL Editor para ver tudo gravado.

## 5. Testar com alunos em outros aparelhos

Publique a pasta num hospedeiro de sites estáticos gratuito, como **Netlify** (arraste a pasta em app.netlify.com/drop), **GitHub Pages** ou **Vercel**. O banco já está na nuvem, então não é preciso servidor próprio.

## Como funciona

- **Login:** a professora entra com e-mail e senha; o aluno, com o código. O banco devolve um *token* de sessão, válido por 30 dias, que fica salvo no navegador.
- **Segurança:** o site **não acessa as tabelas diretamente**. Tudo passa por funções no banco (`teacher_login`, `student_save`, `teacher_review` etc.), que conferem o token. A professora só vê os próprios alunos, e o aluno só vê a si mesmo.
  - Senhas são guardadas com hash bcrypt.
  - O aluno não consegue alterar uma atividade já entregue nem a nota ou o comentário do professor.
- **Sem internet:** as gravações entram numa fila. O topo da página mostra *"⚠ Sem conexão — N alteração(ões) pendente(s)"*, e o envio acontece sozinho quando a conexão volta.
- **Histórico:** ao clicar em **Liberar refação**, a tentativa anterior é guardada em `activity_history`.
- **Fica só no aparelho:** rascunhos de respostas ainda não enviadas e a marcação de "material de apoio já visto".

## O que mudou nos arquivos

| Arquivo | Mudança |
|---|---|
| `supabase/schema.sql` | **Novo.** Tabelas, segurança, funções e dados iniciais |
| `config.js` | **Novo.** URL e chave publicável do Supabase |
| `index.html` | Carrega o supabase-js e o `config.js`; mostra "Carregando…" e o status de sincronização |
| `script.js` | Camada de banco no lugar do `localStorage`: login real, cadastro, progresso, correções, fila offline |
| `style.css` | Estilos do carregamento e do status de sincronização |

## Comandos úteis (SQL Editor)

```sql
-- Novo professor
insert into teachers (email, name, password_hash)
values ('nome@teste.com', 'Nome', extensions.crypt('SENHA', extensions.gen_salt('bf')));

-- Progresso de todos
select * from v_progresso order by aluno, assunto, atividade;

-- Zerar o progresso (mantém professores e alunos)
truncate activity_states, activity_history;
```

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "Banco de dados indisponível" | `config.js` não preenchido, ou sem internet para carregar o supabase-js |
| "Erro no servidor: Could not find the function..." | `schema.sql` não foi executado (ou deu erro): rode de novo |
| Login da Eveline falha | O seed não rodou: confira a tabela `teachers` |
| A professora não vê a entrega | Espere 10 s e navegue entre telas, ou recarregue a página |

## Limitações do protótipo (para o futuro)

- O código do aluno funciona como senha. Antes de uso real, vale acrescentar um **PIN** por aluno.
- O gabarito (`data-ans`) ainda está no HTML, ou seja, visível para quem souber inspecionar a página. Para uso real, a correção deve passar para o servidor.
- A gravação de áudio do speaking ainda não é enviada. Isso pode ser feito com o **Supabase Storage**.
