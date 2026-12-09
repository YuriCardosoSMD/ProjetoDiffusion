# Diffusion — Portal de Aulas de Inglês

Aplicação de página única (**React 19 + Vite + TypeScript + Tailwind CSS v4**, com **Lucide**, **Sonner** e fonte **Plus Jakarta Sans** empacotada localmente via `@fontsource`) para acompanhamento de aulas particulares e turmas de inglês (nível A1 — Unidade 1: `1A`–`1C`; Unidade 2: `2A`–`2C`; Unidade 3: `3A`–`3C`; Unidade 4: `4A`–`4C`; Unidade 5: `5A`–`5C`; Unidade 6: `6A`–`6C`), publicada na **Vercel** e integrada ao **Supabase (PostgreSQL)**.

Todo o acesso ao banco ocorre **exclusivamente por funções RPC `SECURITY DEFINER`** (`@supabase/supabase-js`) com RLS ativado em todas as tabelas e sem políticas públicas diretas. A autenticação é **própria** (tabelas `public.professores`, `public.alunos` e `public.sessoes`) — o projeto **não utiliza o Supabase Auth**.

---

## Arquitetura e stack

- **Front-end:** React + Vite + TypeScript (`strict: true`), Tailwind CSS v4, React Router (`BrowserRouter` com rotas limpas sem `#/`), `lucide-react`, `sonner` e `@fontsource-variable/plus-jakarta-sans`.
- **Renderização segura:** todo o conteúdo das 18 lições é armazenado como árvore JSON tipada (`ContentNode[]`) em `src/data/lessons/*.json` com *code-splitting* automático por lição no Vite e renderização pura em React (zero `dangerouslySetInnerHTML`).
- **Segurança HTTP:** headers configurados em `vercel.json` (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) e rewrite de SPA (`/(.*)` → `/index.html`).

### Estrutura de pastas

```text
ProjetoDiffusion/
├── .env.example                                 # Modelo das variáveis VITE_SUPABASE_*
├── .gitignore
├── index.html                                   # Entrada HTML do Vite
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vercel.json                                  # Rewrites da SPA e headers de segurança (CSP)
├── README.md                                    # Documentação unificada do projeto
├── public/
│   ├── audio/                                   # Áudios MP3 opcionais (audio/letters, 1A..6C)
│   └── img/                                     # Ilustrações opcionais (img/1A..6C)
├── src/
│   ├── main.tsx
│   ├── App.tsx                                  # Rotas e guardas (PublicOnly, RequireStudent, RequireTeacher)
│   ├── index.css                                # Design tokens Tailwind v4 (@theme) e acessibilidade
│   ├── types/                                   # Contratos TypeScript (index.ts, lesson.ts)
│   ├── lib/                                     # cn.ts e validation.ts
│   ├── contexts/                                # AppContext.tsx (sessão, outbox multi-aba, diálogos)
│   ├── services/                                # supabase.ts, outbox.ts, grading.ts, audio.ts, teacherProgress.ts
│   ├── data/                                    # units.ts, optLists.ts, courseManifest.json, gradingIndex.json, gabaritos.json, lessons/
│   ├── components/
│   │   ├── ui/                                  # Button, Card, Badge, Input, PasswordInput, Select, Textarea, Dialog, ProgressBar
│   │   ├── layout/                              # AppShell, TopBar, Breadcrumb
│   │   ├── shared/                              # CredentialCard
│   │   ├── lesson/                              # ContentRenderer, QuestionField, SpeakingRecorder, ActivityCard
│   │   └── teacher/                             # TeacherPageHeader, SkillPerformanceSection, ActivityReviewCard
│   └── pages/
│       ├── auth/                                # LoginPage, TeacherSignupPage, RecoverPasswordPage
│       ├── student/                             # UnitsPage, UnitTopicsPage, LessonPage
│       └── teacher/                             # TeacherHubPage, NewStudentPage, StudentsPage, PendingReviewsPage, GabaritosPage, TeacherAccountPage, StudentDetailPage, StudentUnitPage, StudentLessonPage
└── supabase/
    ├── schema.sql                               # Schema completo consolidado em português (até migração 007)
    ├── seed.sql                                 # Dados opcionais de demonstração (APENAS para teste)
    ├── reset_banco.sql                          # Limpeza completa de teste (protegido por trava de sessão)
    └── migrations/
        ├── 005_limpeza_legado.sql               # Limpeza de artefatos legados
        ├── 006_integridade_notas.sql            # Fase 1: integridade das notas e fim do auto-reinício
        ├── 007_seguranca_e_indices.sql          # Fase 2: token_hash, convites, rate-limit por IP e índices
        ├── 008_correcao_no_servidor.sql         # Correção automática no servidor (gabarito fora do navegador)
        ├── 009_sessao_aluno_curta.sql           # Sessão do aluno: 7 dias sem uso / 30 dias no máximo
        └── 010_cadastro_e_recuperacao_por_email.sql  # Cadastro e recuperação de senha por código de e-mail
```

---

## Configuração do banco de dados (Supabase)

### 1. Criar ou atualizar a estrutura SQL

#### Opção A — Banco novo (do zero)
1. Crie um projeto gratuito em https://supabase.com (região recomendada: **South America — São Paulo**).
2. No menu lateral, abra **SQL Editor → New query**, cole todo o conteúdo de **`supabase/schema.sql`** e clique em **Run**.
3. *(Opcional — somente para ambiente de testes, nunca em produção)* Execute **`supabase/seed.sql`** caso queira criar a professora de demonstração (`eveline@teste.com` / senha `teste123`) e o aluno de exemplo `ALU-104` (*Lucas Almeida*, PIN `123456`).

#### Opção B — Banco já existente (atualização sem perder dados)
Execute as migrações pendentes na ordem numérica em **SQL Editor → New query**:
1. **`supabase/migrations/005_limpeza_legado.sql`** *(se o banco veio das migrações até a `004`)*.
2. **`supabase/migrations/006_integridade_notas.sql`** *(Fase 1: blindagem de notas e reinício pelo professor)*.
3. **`supabase/migrations/007_seguranca_e_indices.sql`** *(Fase 2: `sessoes.token_hash` em SHA-256, tabela `convites`, códigos de aluno não sequenciais `ALU-XXXXX`, rate-limit com IP, índices e `VALIDATE CONSTRAINT`)*.
   - **Nota sobre `007`:** ao converter `sessoes` para `token_hash`, todas as sessões ativas são encerradas e os usuários precisarão fazer login novamente. Caso alguém tivesse entregas ou correções pendentes no `outbox` do navegador, a fila fica **pausada** (nunca descartada) e é enviada automaticamente após o novo login do mesmo usuário.
4. **`supabase/migrations/008_correcao_no_servidor.sql`**, depois **`supabase/gabaritos_dados.sql`** (gerado por `npm run gabaritos`).
5. **`supabase/migrations/009_sessao_aluno_curta.sql`**.
6. **`supabase/migrations/010_cadastro_e_recuperacao_por_email.sql`** — antes, faça a configuração de e-mail da seção 1.1.

### 1.1 E-mails de confirmação (cadastro e recuperação de senha)

O cadastro de professor (`/cadastro-professor`) e a recuperação de senha (`/recuperar-senha`)
enviam um **código de 6 dígitos por e-mail** usando o **Supabase Auth** (migração `010`).
O Supabase Auth só prova a posse do e-mail; o login continua em `public.professores`.

Configuração no painel do Supabase (uma vez):

1. **Authentication → Emails → SMTP Settings:** ative *Custom SMTP* com um provedor
   (Resend, Brevo, Amazon SES…). Sem isso, o Supabase só envia para membros da equipe
   do projeto e no máximo 2 e-mails por hora.
2. **Authentication → Emails → Templates:** nos modelos **Confirm sign up** e
   **Magic link or OTP**, troque o link por `{{ .Token }}` (veja o modelo abaixo).
3. **Authentication → Sign In / Providers → Email:** provedor ativo, **Allow new users to sign up**
   **ligado** e *Email OTP Expiration* em `600` segundos (10 min).
4. **Authentication → Rate Limits:** ajuste o limite de e-mails por hora conforme o uso.

Modelo de e-mail sugerido (assunto: `Seu código do Diffusion`):

```html
<h2>Diffusion — código de confirmação</h2>
<p>Use o código abaixo para continuar:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:bold">{{ .Token }}</p>
<p>O código expira em alguns minutos. Se você não pediu este código, ignore este e-mail.</p>
```

### 3. Conectar o site ao Supabase (`.env.local` / Vercel)

1. No painel do Supabase, acesse **Project Settings → API Keys** (ou clique em **Connect**).
2. Copie a **Project URL** e a **Publishable key** (`sb_publishable_...` ou `anon`) para `.env.local` (baseado em `.env.example`):

```env
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave_publica
```

> **Atenção:** use **somente** a chave publicável (`sb_publishable_...` / `anon`). A chave secreta (`service_role` / `sb_secret_...`) **jamais** deve ser colocada no front-end.

---

## Execução local e publicação na Vercel

### Execução local
```bash
npm install
cp .env.example .env.local   # preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                  # servidor de desenvolvimento Vite
```
Outros comandos úteis:
- `npm run typecheck`: valida TypeScript (`tsc --noEmit`).
- `npm run build`: gera o bundle de produção em `dist/`.
- `npm run preview`: pré-visualiza localmente o conteúdo gerado em `dist/`.

> **Modo de teste local:** em ambiente de desenvolvimento (`localhost` / `127.0.0.1`), a tela `/unidades` exibe a barra discreta *Modo de teste local* para simular conclusão de unidades sem gravar no Supabase e sem afetar a visão do professor. Em domínios públicos (`*.vercel.app` / HTTPS), ela permanece desativada.

### Deploy na Vercel
- Conecte o repositório Git à Vercel com:
  - **Framework Preset:** `Vite`
  - **Build Command:** `npm run build`
  - **Output Directory:** `dist`
- Cadastre as variáveis de ambiente `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em **Settings → Environment Variables**.
- O arquivo `vercel.json` já inclui os rewrites de SPA e os headers de segurança (`Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy` e `Permissions-Policy`).

---

## Qualidade de código (lint e testes)

| Comando | O que faz |
|---|---|
| `npm run lint` | ESLint em `src/`, `scripts/` e arquivos de config |
| `npm run lint:fix` | Corrige automaticamente o que for possível |
| `npm test` | Roda os testes (Vitest) uma vez |
| `npm run test:watch` | Testes em modo observação |
| `npm run test:coverage` | Testes + cobertura de `src/services/grading.ts` (relatório em `coverage/`) |
| `npm run check` | Typecheck + lint + testes — rode antes de cada deploy |

Os testes de `norm()` em `src/services/grading.test.ts` documentam a mesma regra
da função SQL `public._normalizar_resposta` (migração 008). Se mudar uma, mude a outra.

## Fluxo de uso e rotas

### Área do Professor (`/professor`)
- **Cadastro (`/cadastro-professor`):** nome, e-mail e senha; o professor confirma o e-mail com um código de 6 dígitos e já entra no painel.
- **Recuperação (`/recuperar-senha`):** o professor recebe um código temporário por e-mail e define uma nova senha (as outras sessões dele são encerradas).
- **Minha conta (`/professor/conta`):** troca da senha atual.
- **Isolamento e segurança:** cada professor visualiza, edita e corrige **exclusivamente** seus próprios alunos. Os tokens de sessão são gravados apenas como hash SHA-256 (`sessoes.token_hash`).
- **Gestão pedagógica:**
  - `/professor/cadastrar`: cadastro de alunos com código (`ALU-XXXXX`) e PIN de 6 dígitos exibido uma única vez.
  - `/professor/alunos`: lista alfabética com busca por nome ou código (sem diferenciar maiúsculas ou acentos).
  - `/professor/pendentes`: fila cronológica de produções escritas e práticas orais aguardando revisão.
  - `/professor/gabaritos`: orientações e gabaritos comentados das Unidades 1 a 6.
  - `/professor/aluno/:code`, `/professor/aluno/:code/unidade/:unitNum` e `/professor/aluno/:code/licao/:lessonCode`: desempenho por habilidade, ajuste manual de nota, feedback escrito, confirmação de prática oral, **Liberar refação** e **Reiniciar este assunto do aluno**.

### Área do Aluno (`/unidades`, `/unidade/:unitNum`, `/unidade/:unitNum/:lessonCode`)
- **Login (`/login`):** entrada com **Código do aluno** (`ALU-XXX`) + **PIN de 6 dígitos**.
- **Atividades e envio único:** 164 atividades interativas em *Reading*, *Writing*, *Speaking* e *Listening* nos modos `graded` (avaliação imediata com até 1 verificação prévia que informa apenas o total de acertos sem revelar o gabarito), `open` (produção escrita enviada ao professor) e `practice` (prática oral/auditiva), com rascunho automático e envio único (reaberto somente pelo professor).
- **Sincronização e modo offline:** respostas e entregas usam uma fila local (`outbox`) coordenada entre abas (`storage` + `navigator.locks`), sem gravar tokens no `localStorage`. Se a sessão expirar, a fila é pausada e retomada automaticamente quando o mesmo usuário entra novamente.
- **Progressão:** assuntos e unidades desbloqueiam em sequência conforme a conclusão das atividades.

---

## Limites de caracteres

Aplicados tanto no front-end (`maxLength`, validação com `trim()`, bloqueio explícito para senhas acima de 72 caracteres sem corte silencioso e contadores visuais) quanto nas restrições `CHECK` do banco:

| Campo / contexto | Mínimo | Máximo | Contador visual | Destino no banco |
|---|---|---|---|---|
| Nome completo (professor ou aluno) | 2 | 100 | Não | `professores.nome`, `alunos.nome` |
| E-mail (professor ou aluno) | — | 254 | Não | `professores.email`, `alunos.email` |
| Senha (login, cadastro, troca e recuperação) | 6 | 72 | Não | Hash bcrypt em `professores.senha_hash` |
| Código do aluno (`ALU-XXX`) e PIN | formato atual | 20 / 6 | Não | `alunos.codigo`, hash em `alunos.pin_hash` |
| Busca de alunos | — | 100 | Não | Filtro em memória no navegador |
| Respostas curtas nas lições (`text`) | — | 20 a 500 | Não | `estados_atividades.estado->'vals'` |
| Produção escrita aberta (`textarea`) | 1 | 10.000 | Sim (`0/10.000`) | `estados_atividades.estado->'vals'` |
| Feedback do professor | — | 3.000 | Sim (`0/3.000`) | `estados_atividades.estado->>'feedback'` |

---

## Mídia opcional

- **Ilustrações (`public/img/`):** carregadas progressivamente pelo componente `VisualFigure` com fallback visual automático quando o arquivo não existe. Veja a convenção em [public/img/README.md](public/img/README.md).
- **Áudios gravados opcionais (`public/audio/`):** reproduzidos pelo gerenciador `src/services/audio.ts` e pelo componente `AudioButton`; quando ausentes, utilizam automaticamente a síntese de voz do navegador (*Web Speech API*). Veja a convenção em [public/audio/README.md](public/audio/README.md).

---

## Comandos úteis de administrador (SQL Editor)

```sql
-- Redefinir manualmente a senha de um professor (ex.: sem acesso ao e-mail):
update public.professores
   set senha_hash = extensions.crypt('NovaSenhaSegura123', extensions.gen_salt('bf', 10))
 where email = 'professor@exemplo.com';

delete from public.sessoes
 where professor_id = (select id from public.professores where email = 'professor@exemplo.com');

-- Limpar bloqueios temporários de tentativas de login:
delete from public.tentativas_login;

-- Consultar visão consolidada de progresso (somente no SQL Editor):
select * from public.v_progresso order by aluno, assunto, atividade;
```

---

## Limitações conhecidas

- O gabarito das atividades automáticas reside nos dados do front-end (`src/data/`); em cenários de avaliação formal de alto risco, a apuração pode ser migrada para uma RPC no servidor.
- As gravações de voz nas práticas de *Speaking* (`SpeakingRecorder`) ficam apenas na memória da aba atual do navegador (sem envio de arquivos de áudio ao servidor).
