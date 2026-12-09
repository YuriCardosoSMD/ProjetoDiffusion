# Diffusion — Portal de Aulas de Inglês

Aplicação estática de página única (**SPA em HTML + CSS + JS puro ES5**, sem frameworks e sem etapa de build) para acompanhamento de aulas particulares e turmas de inglês (nível A1 — Unidade 1: `1A`–`1C`; Unidade 2: `2A`–`2C`; Unidade 3: `3A`–`3C`; Unidade 4: `4A`–`4C`; Unidade 5: `5A`–`5C`; Unidade 6: `6A`–`6C`), publicada na **Vercel** e integrada ao **Supabase (PostgreSQL)**.

Todo o acesso ao banco ocorre **exclusivamente por funções RPC `SECURITY DEFINER`** (`@supabase/supabase-js` servido localmente em `vendor/supabase.js` com verificação SRI `sha384` e Content Security Policy ativa), com RLS ativado em todas as tabelas e sem políticas públicas diretas. A autenticação é **própria** (tabelas `public.professores`, `public.alunos` e `public.sessoes`) — o projeto **não utiliza o Supabase Auth**.

---

## Arquitetura e regras do projeto

- **Três arquivos principais na raiz:** exatamente um `index.html`, um `style.css` e um `script.js`, além do `config.js` separado com as credenciais públicas do projeto Supabase e `vendor/supabase.js` fixado localmente.
- **Zero build:** não há `package.json`, bundlers, TypeScript nem pré-processadores.

### Estrutura de pastas

```text
ProjetoDiffusion/
├── .gitignore
├── README.md                                    # Documentação unificada do projeto
├── config.js                                    # URL e chave publicável do Supabase
├── index.html                                   # Marcação única da SPA (login, aluno e professor) + CSP
├── script.js                                    # Motor de atividades, rotas, outbox multi-aba e RPCs
├── style.css                                    # Folha de estilos única e responsiva
├── vendor/
│   └── supabase.js                              # @supabase/supabase-js@2.119.2 local (com SRI sha384)
├── audio/
│   └── README.md                                # Convenção de áudios MP3 opcionais (audio/letters, 1A..1C)
├── img/
│   └── README.md                                # Convenção de ilustrações opcionais (img/1A, 1B, 1C)
└── supabase/
    ├── schema.sql                               # Schema completo consolidado em português (até migração 007)
    ├── seed.sql                                 # Dados opcionais de demonstração (APENAS para teste)
    ├── reset_banco.sql                          # Limpeza completa de teste (protegido por trava de sessão)
    └── migrations/
        ├── 005_limpeza_legado.sql               # Limpeza de artefatos legados
        ├── 006_integridade_notas.sql            # Fase 1: integridade das notas e fim do auto-reinício
        └── 007_seguranca_e_indices.sql          # Fase 2: token_hash, convites, rate-limit por IP e índices
```

---

## Configuração do banco de dados (Supabase)

### 1. Criar ou atualizar a estrutura SQL

#### Opção A — Banco novo (do zero)
1. Crie um projeto gratuito em https://supabase.com (região recomendada: **South America — São Paulo**).
2. No menu lateral, abra **SQL Editor → New query**, cole todo o conteúdo de **`supabase/schema.sql`** e clique em **Run**.
3. *(Opcional — somente para ambiente de testes, nunca em produção)* Execute **`supabase/seed.sql`** caso queira criar a professora de demonstração (`eveline@teste.com` / senha `teste123` / chave de recuperação `TEST-TEST-TEST-TEST`) e o aluno de exemplo `ALU-104` (*Lucas Almeida*, PIN `123456`).

#### Opção B — Banco já existente (atualização sem perder dados)
Execute as migrações pendentes na ordem numérica em **SQL Editor → New query**:
1. **`supabase/migrations/005_limpeza_legado.sql`** *(se o banco veio das migrações até a `004`)*.
2. **`supabase/migrations/006_integridade_notas.sql`** *(Fase 1: blindagem de notas e reinício pelo professor)*.
3. **`supabase/migrations/007_seguranca_e_indices.sql`** *(Fase 2: `sessoes.token_hash` em SHA-256, tabela `convites`, códigos de aluno não sequenciais `ALU-XXXXX`, rate-limit com IP, índices e `VALIDATE CONSTRAINT`)*.
   - **Nota sobre `007`:** ao converter `sessoes` para `token_hash`, todas as sessões ativas são encerradas e os usuários precisarão fazer login novamente. Caso alguém tivesse entregas ou correções pendentes no `outbox` do navegador, a fila fica **pausada** (nunca descartada) e é enviada automaticamente após o novo login do mesmo usuário.

### 1.1 Gerar convite para cadastro de professor (SQL Editor)

O cadastro de novos professores (`#/cadastro-professor`) exige um código de convite de uso único. Para gerar um convite, abra **Supabase → SQL Editor → New query** e execute:

```sql
select public.admin_gerar_convite() as codigo_convite;
```

Copie o código retornado (`XXXX-XXXX-XXXX-XXXX`) e envie ao professor. A função `admin_gerar_convite()` tem `EXECUTE` revogado de `public`, `anon` e `authenticated`, funcionando apenas no SQL Editor / `service_role`.

### 2. Desativar cadastros no Supabase Auth (ação manual recomendada)

Como o Diffusion utiliza autenticação própria em `public.professores` e `public.alunos` (sem usar `auth.users`), acesse o painel do Supabase em **Authentication → Sign In / Providers** (ou **User Signups**) e **desative a opção *"Allow new users to sign up"***. Isso evita a criação de contas órfãs no serviço de Auth padrão.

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
- **Teste local:** sirva a raiz do repositório com qualquer servidor HTTP estático (por exemplo, `python -m http.server 8000` ou `npx serve .`) e acesse `http://localhost:8000` (necessário servir via HTTP/HTTPS por causa da CSP e do atributo `integrity` no `vendor/supabase.js`).

### Atualizar o `vendor/supabase.js` e o hash SRI

Para atualizar a versão fixada do cliente `@supabase/supabase-js` (substitua `2.119.2` pela nova versão desejada) e recalcular o hash `sha384` usado no atributo `integrity` do `index.html`:

```powershell
# PowerShell (Windows)
$ver = '2.119.2'
Invoke-WebRequest -UseBasicParsing -Uri "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@$ver/dist/umd/supabase.js" -OutFile vendor\supabase.js
$bytes = [IO.File]::ReadAllBytes((Resolve-Path vendor\supabase.js))
'sha384-' + [Convert]::ToBase64String([Security.Cryptography.SHA384]::Create().ComputeHash($bytes))
```

```bash
# Bash (Linux / macOS)
VER="2.119.2"
curl -fsSL "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${VER}/dist/umd/supabase.js" -o vendor/supabase.js
printf "sha384-%s\n" "$(openssl dgst -sha384 -binary vendor/supabase.js | openssl base64 -A)"
```

Atualize o valor de `integrity="sha384-..."` em `index.html` com a string gerada.

---

## Fluxo de uso

### Área do Professor (`#/professor`)
- **Cadastro com convite (`#/cadastro-professor`):** criação de conta mediante **código de convite de uso único** (gerado pelo administrador via `admin_gerar_convite()`), **nome completo**, **e-mail** e **senha** (com confirmação e botão *Mostrar/Ocultar*). Ao concluir, o sistema exibe **uma única vez** a **chave de recuperação** (`XXXX-XXXX-XXXX-XXXX`), com botão de cópia.
- **Recuperação e Minha conta (`#/recuperar-senha` e `#/professor/conta`):** redefinição de senha via chave de recuperação, troca de senha atual e geração de nova chave de recuperação (tentativas erradas em *Minha conta* usam chave própria e não bloqueiam o login).
- **Isolamento e segurança:** cada professor visualiza, edita e corrige **exclusivamente** seus próprios alunos. Os tokens de sessão são gravados apenas como hash SHA-256 (`sessoes.token_hash`). O controle de tentativas combina **identificador + IP** (5 falhas / 15 min) com um teto global por conta/código (20 falhas / hora) para evitar bloqueio proposital de terceiros.
- **Gestão pedagógica em blocos:**
  - Cadastro de alunos (`#/professor/cadastrar`) com geração automática de **Código não sequencial** (`ALU-XXXXX`) e **PIN de 6 dígitos** (armazenado apenas como hash bcrypt e exibido uma única vez; códigos antigos `ALU-104`, `ALU-105` continuam funcionando normalmente).
  - Lista alfabética de alunos com busca por nome ou código (sem diferenciar maiúsculas ou acentos).
  - Fila de **Correções pendentes**, **Gabarito do Professor** e acompanhamento detalhado por unidade/assunto com exibição de uso da verificação prévia, ajuste manual de nota, envio de feedback escrito, confirmação de prática oral, botão **Liberar refação** (individual) e botão **Reiniciar este assunto do aluno** (arquiva todas as entregas do assunto em `historico_atividades`).

### Área do Aluno (`#/unidades`, `#/assuntos`, `#/assuntos/2..6`, `#/licao/1A..6C`)
- **Login (`#/login`):** entrada com **Código do aluno** (`ALU-XXX`) + **PIN de 6 dígitos**.
- **Atividades e envio único:** 164 atividades interativas em *Reading*, *Writing*, *Speaking* e *Listening* nos modos `graded` (avaliação imediata com até 1 verificação prévia que informa apenas o total de acertos sem revelar o gabarito), `open` (produção escrita enviada ao professor) e `practice` (prática oral/auditiva), com rascunho automático e envio único (reaberto somente pelo professor).
- **Sincronização e modo offline:** respostas e entregas usam uma fila local (`outbox`) coordenada entre abas (`storage` + `navigator.locks`), sem gravar tokens no `localStorage`. Se a sessão expirar, a fila é pausada e retomada automaticamente quando o mesmo usuário entra novamente.
- **Progressão:** assuntos e unidades desbloqueiam em sequência conforme a conclusão das atividades.

---

## Limites de caracteres

Aplicados tanto no front-end (`maxlength`, validação com `trim()`, bloqueio explícito para senhas acima de 72 caracteres sem corte silencioso e contadores visuais) quanto nas restrições `CHECK` do banco:

| Campo / contexto | Mínimo | Máximo | Contador visual | Destino no banco |
|---|---|---|---|---|
| Nome completo (professor ou aluno) | 2 | 100 | Não | `professores.nome`, `alunos.nome` |
| E-mail (professor ou aluno) | — | 254 | Não | `professores.email`, `alunos.email` |
| Senha (login, cadastro, troca e recuperação) | 6 | 72 | Não | Hash bcrypt em `professores.senha_hash` |
| Código do aluno (`ALU-XXX`) e PIN | formato atual | 20 / 6 | Não | `alunos.codigo`, hash em `alunos.pin_hash` |
| Busca de alunos (`#student-search`) | — | 100 | Não | Filtro em memória no navegador |
| Respostas curtas nas lições (`.q[type="text"]`) | — | 20 a 500 | Não | `estados_atividades.estado->'vals'` |
| Produção escrita aberta (`textarea.open-text`) | 1 | 10.000 | Sim (`0/10.000`) | `estados_atividades.estado->'vals'` |
| Feedback do professor (`textarea.teacher-feedback-input`) | — | 3.000 | Sim (`0/3.000`) | `estados_atividades.estado->>'feedback'` |

---

## Mídia opcional

- **Ilustrações (`img/`):** carregadas progressivamente via `<figure class="visual" data-src="...">` com fallback visual automático quando o arquivo não existe. Veja a convenção em [img/README.md](img/README.md).
- **Áudios gravados opcionais (`audio/`):** os botões de áudio aceitam arquivos MP3 opcionais (`data-audio="audio/..."`, incluindo letras isoladas em `audio/letters/<letra>.mp3`); quando ausentes, utilizam automaticamente a síntese de voz do navegador (*Web Speech API*). Veja a convenção em [audio/README.md](audio/README.md).

---

## Comandos úteis de administrador (SQL Editor)

```sql
-- Redefinir manualmente a senha de um professor que perdeu a chave de recuperação:
update public.professores
   set senha_hash = extensions.crypt('NovaSenhaSegura123', extensions.gen_salt('bf', 10))
 where email = 'professor@exemplo.com';

delete from public.sessoes
 where professor_id = (select id from public.professores where email = 'professor@exemplo.com');

-- Limpar bloqueios temporários de tentativas de login:
delete from public.tentativas_login;

-- Consultar visão consolidada de progresso (somente no SQL Editor;
-- não inclui acertos/total do cliente por integridade — apuração no servidor prevista na Fase 3):
select * from public.v_progresso order by aluno, assunto, atividade;
```

---

## Limitações conhecidas

- O gabarito das atividades automáticas (`data-ans`) reside no HTML estático; em cenários de avaliação formal de alto risco, a apuração pode ser migrada para uma RPC no servidor.
- As gravações de voz nas práticas de *Speaking* ficam apenas na memória da aba atual do navegador (sem envio de arquivos de áudio ao servidor).
