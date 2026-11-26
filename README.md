# ProjetoDiffusion
Projeto de sistema de auxílio de professores de língua inglesa particulares ou que dão aula em instituições de ensino.

## Área do Professor (protótipo — navegação em blocos v2)

- **Acesso de demonstração:** e-mail `eveline@teste.com`, senha `1234` (em `#/login`, coluna *Acesso do Professor*).
- **Navegação em blocos (`#/professor`):**
  - `#/professor/cadastrar` — cadastro de novos alunos vinculados à professora logada, gerando códigos sequenciais (`ALU-105`, `ALU-106`...) com atalho direto para a página do aluno; `Lucas Almeida` (`ALU-104`) já vem pré-cadastrado.
  - `#/professor/alunos` — lista alfabética com separadores por inicial e busca instantânea por nome ou código.
  - `#/professor/pendentes` — fila de produções escritas (`open`) e práticas (`practice`) aguardando revisão, ordenadas das mais antigas para as mais recentes, abrindo diretamente a atividade no assunto correspondente.
  - `#/professor/gabaritos` — material de apoio para atividades conduzidas em aula (como o Cartão B da 1B.6).
  - `#/professor/aluno/CÓDIGO` → `#/professor/aluno/CÓDIGO/unidade/1` → `#/professor/aluno/CÓDIGO/licao/1A|1B|1C` — visão em blocos das 6 unidades do curso (respeitando o bloqueio individual do aluno), dos assuntos (`1A`, `1B`, `1C`) e das atividades com filtro por habilidade/`A corrigir`, ajuste de notas, comentários, confirmação de prática e liberação de refação.
- **Persistência local (sem backend):** todos os cadastros, entregas e correções ficam armazenados somente no `localStorage` do navegador onde foram gerados.
- **Chaves e campos em `localStorage`:**
  - `diffusion_v2_students`: mapa JSON de alunos cadastrados (`code`, `name`, `email`, `teacher`, `createdAt`).
  - `diffusion_v2_teacher_email`: sessão local da professora autenticada.
  - `diffusion_v2_<lição>_<código>_<atividade>`: estado das atividades concluídas pelo aluno, incluindo `submittedAt`, `teacherScore`, `feedback`, `teacherConfirmed` e `reviewedAt`.
