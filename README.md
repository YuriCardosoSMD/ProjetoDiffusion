# Diffusion — Portal de Aulas de Inglês

Aplicação estática de página única (**SPA em HTML + CSS + JS puro ES5**, sem frameworks e sem etapa de build) para acompanhamento de aulas particulares e turmas de inglês (nível A1 — Unidade 1: assuntos `1A`, `1B` e `1C`), publicada na **Vercel** e integrada ao **Supabase (PostgreSQL)**.

Todo o acesso ao banco ocorre **exclusivamente por funções RPC `SECURITY DEFINER`** (`@supabase/supabase-js` via CDN), com RLS ativado em todas as tabelas e sem políticas públicas diretas. A autenticação é **própria** (tabelas `public.teachers`, `public.students` e `public.sessions`) — o projeto **não utiliza o Supabase Auth**.

---

## Arquitetura e regras do projeto

- **Três arquivos principais na raiz:** exatamente um `index.html`, um `style.css` e um `script.js` (IIFE em ES5 com `'use strict'`), além do `config.js` separado com as credenciais públicas do projeto Supabase.
- **Zero build e zero dependências locais:** não há `package.json`, bundlers, TypeScript nem pré-processadores.

### Estrutura de pastas

```text
ProjetoDiffusion/
├── .gitignore
├── README.md                                 # Documentação unificada do projeto
├── config.js                                 # URL e chave publicável do Supabase
├── index.html                                # Marcação única da SPA (login, aluno e professor)
├── script.js                                 # Motor de atividades, rotas, outbox e RPCs (ES5)
├── style.css                                 # Folha de estilos única e responsiva
├── img/
│   └── README.md                             # Convenção de ilustrações opcionais (img/1A, 1B, 1C)
└── supabase/
    ├── schema.sql                            # Schema completo consolidado para banco novo
    ├── seed.sql                              # Dados opcionais de demonstração (APENAS para teste)
    └── migrations/
        └── 005_limpeza_legado.sql            # Limpeza de artefatos legados para banco já existente
```

---

## Configuração do banco de dados (Supabase)

### 1. Criar ou atualizar a estrutura SQL

#### Opção A — Banco novo (do zero)
1. Crie um projeto gratuito em https://supabase.com (região recomendada: **South America — São Paulo**).
2. No menu lateral, abra **SQL Editor → New query**, cole todo o conteúdo de **`supabase/schema.sql`** e clique em **Run**.
3. *(Opcional — somente para ambiente de testes, nunca em produção)* Execute **`supabase/seed.sql`** caso queira criar a professora de demonstração (`eveline@teste.com` / senha `1234`) e o aluno de exemplo `ALU-104` (*Lucas Almeida*, sem PIN inicial).

#### Opção B — Banco já existente (atualização sem perder dados)
Se o banco já recebeu o schema anterior e as migrações até a `004`:
1. Abra **SQL Editor → New query**, cole o conteúdo de **`supabase/migrations/005_limpeza_legado.sql`** e clique em **Run**.
2. A migração remove com segurança e idempotência o gatilho `on_auth_user_created_teacher`, a função `handle_new_auth_teacher()` e a tabela legada `public.app_settings`, preservando integralmente professores, alunos, sessões e entregas, além de executar consultas `SELECT` finais de verificação.

### 2. Desativar cadastros no Supabase Auth (ação manual recomendada)

Como o Diffusion utiliza autenticação própria em `public.teachers` e `public.students` (sem usar `auth.users`), acesse o painel do Supabase em **Authentication → Sign In / Providers** (ou **User Signups**) e **desative a opção *"Allow new users to sign up"***. Isso evita a criação de contas órfãs no serviço de Auth padrão.

### 3. Conectar o site ao Supabase (`config.js`)

1. No painel do Supabase, acesse **Project Settings → API Keys** (ou clique em **Connect**).
2. Copie a **Project URL** e a **Publishable key** (`sb_publishable_...` ou `anon`) para o arquivo `config.js`:

```js
window.DIFFUSION_CONFIG = {
  supabaseUrl: 'https://seu-projeto.supabase.co',
  supabaseKey: 'sb_publishable_sua_chave_publica'
};
```

> **Atenção:** use **somente** a chave publicável (`sb_publishable_...` / `anon`). A chave secreta (`service_role` / `sb_secret_...`) **jamais** deve ser colocada no front-end.

---

## Publicação na Vercel e execução local

- **Deploy na Vercel:** conecte o repositório Git à Vercel usando *Framework Preset = Other*, *Build Command* vazio e *Output Directory* na raiz (`.`). Qualquer commit enviado ao branch principal publica os arquivos estáticos diretamente.
- **Teste local:** sirva a raiz do repositório com qualquer servidor HTTP estático (por exemplo, `python -m http.server 8000` ou `npx serve .`) e acesse `http://localhost:8000`.

---

## Fluxo de uso

### Área do Professor (`#/professor`)
- **Cadastro aberto (`#/cadastro-professor`):** criação de conta apenas com **nome completo**, **e-mail** e **senha** (com confirmação e botão *Mostrar/Ocultar*), sem código de convite. Ao concluir, o sistema exibe **uma única vez** a **chave de recuperação** (`XXXX-XXXX-XXXX-XXXX`), com botão de cópia.
- **Recuperação e Minha conta (`#/recuperar-senha` e `#/professor/conta`):** redefinição de senha via chave de recuperação, troca de senha atual e geração de nova chave de recuperação.
- **Isolamento e segurança:** cada professor visualiza, edita e corrige **exclusivamente** seus próprios alunos. Cinco tentativas incorretas de login ou recuperação em 15 minutos bloqueiam temporariamente a conta/código por 15 minutos.
- **Gestão pedagógica em blocos:**
  - Cadastro de alunos (`#/professor/cadastrar`) com geração automática de **Código** (`ALU-105`, `ALU-106`...) e **PIN de 6 dígitos** (armazenado apenas como hash bcrypt e exibido uma única vez; alunos sem PIN exibem o selo *Sem PIN* até o professor clicar em **Gerar PIN**).
  - Lista alfabética de alunos com busca por nome ou código (sem diferenciar maiúsculas ou acentos).
  - Fila de **Correções pendentes**, **Gabarito do Professor** e acompanhamento detalhado por unidade/assunto com ajuste manual de nota, envio de feedback escrito, confirmação de prática oral e botão **Permitir refazer**.

### Área do Aluno (`#/unidades`, `#/assuntos`, `#/licao/1A|1B|1C`)
- **Login (`#/login`):** entrada com **Código do aluno** (`ALU-XXX`) + **PIN de 6 dígitos**.
- **Atividades e envio único:** 29 atividades interativas em *Reading*, *Writing*, *Speaking* e *Listening* nos modos `graded` (correção imediata), `open` (produção escrita enviada ao professor) e `practice` (prática oral/auditiva), com rascunho automático e envio único (reaberto somente quando o professor libera refação).
- **Sincronização e modo offline:** respostas e entregas usam uma fila local (`outbox`) sincronizada automaticamente com o Supabase assim que a conexão retorna.
- **Progressão e depuração:** assuntos e unidades desbloqueiam em sequência conforme a conclusão das atividades. Para inspecionar telas com unidades liberadas localmente em testes, adicione `?debug=1` à URL.

---

## Limites de caracteres

Aplicados tanto no front-end (`maxlength`, validação com `trim()`, bloqueio explícito para senhas acima de 72 caracteres sem corte silencioso e contadores visuais) quanto nas restrições `CHECK` do banco:

| Campo / contexto | Mínimo | Máximo | Contador visual | Destino no banco |
|---|---|---|---|---|
| Nome completo (professor ou aluno) | 2 | 100 | Não | `teachers.name`, `students.name` |
| E-mail (professor ou aluno) | — | 254 | Não | `teachers.email`, `students.email` |
| Senha (login, cadastro, troca e recuperação) | 6 | 72 | Não | Hash bcrypt em `teachers.password_hash` |
| Código do aluno (`ALU-XXX`) e PIN | formato atual | 20 / 6 | Não | `students.code`, hash em `students.pin_hash` |
| Busca de alunos (`#student-search`) | — | 100 | Não | Filtro em memória no navegador |
| Respostas curtas nas lições (`.q[type="text"]`) | — | 20 a 500 | Não | `activity_states.state->'vals'` |
| Produção escrita aberta (`textarea.open-text`) | 1 | 10.000 | Sim (`0/10.000`) | `activity_states.state->'vals'` |
| Feedback do professor (`textarea.teacher-feedback-input`) | — | 3.000 | Sim (`0/3.000`) | `activity_states.state->>'feedback'` |

---

## Mídia opcional

- **Ilustrações (`img/`):** carregadas progressivamente via `<figure class="visual" data-src="...">` com fallback visual automático quando o arquivo não existe. Veja a convenção em [img/README.md](img/README.md).
- **Áudios gravados opcionais (`audio/`):** os botões de áudio aceitam arquivos MP3 opcionais (`data-src="audio/..."`); quando ausentes, utilizam automaticamente a síntese de voz do navegador (*Web Speech API*).

---

## Comandos úteis de administrador (SQL Editor)

```sql
-- Redefinir manualmente a senha de um professor que perdeu a chave de recuperação:
update public.teachers
   set password_hash = extensions.crypt('NovaSenhaSegura123', extensions.gen_salt('bf', 10))
 where email = 'professor@exemplo.com';

delete from public.sessions
 where teacher_id = (select id from public.teachers where email = 'professor@exemplo.com');

-- Limpar bloqueios temporários de tentativas de login:
delete from public.login_attempts;

-- Consultar visão consolidada de progresso (somente no SQL Editor):
select * from public.v_progresso order by aluno, assunto, atividade;
```

---

## Limitações conhecidas

- O gabarito das atividades automáticas (`data-ans`) reside no HTML estático; em cenários de avaliação formal de alto risco, a apuração pode ser migrada para uma RPC no servidor.
- As gravações de voz nas práticas de *Speaking* ficam apenas na memória da aba atual do navegador (sem envio de arquivos de áudio ao servidor).
