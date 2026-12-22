<p align="center">
  <img src="apps/web/public/images/openmonetis-mark.svg" width="112" alt="Símbolo do OpenMonetis" />
</p>

<h1 align="center">OpenMonetis</h1>

<p align="center">
  Gerenciador de finanças pessoais self-hosted, feito para acompanhar sua vida financeira com
  clareza e manter seus dados sob seu controle.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-Sustainable%20Use%201.0-f97316" alt="Licença Sustainable Use 1.0" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-0.25.0--beta.3-f97316" alt="Versão 0.25.0-beta.3" /></a>
  <img src="https://img.shields.io/badge/Docker-self--hosted-2496ED?logo=docker&logoColor=white" alt="Aplicação self-hosted com Docker" />
  <a href="https://github.com/sponsors/felipegcoutinho"><img src="https://img.shields.io/badge/apoie-GitHub%20Sponsors-ea4aaa?logo=githubsponsors&logoColor=white" alt="Apoie pelo GitHub Sponsors" /></a>
</p>

<p align="center">
  <a href="#instalação-rápida">Instalação</a> ·
  <a href="docs/production-deployment.md">Produção</a> ·
  <a href="docs/architecture.md">Arquitetura</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="CONTRIBUTING.md">Contribuir</a>
</p>

<p align="center">
  <img src="apps/web/public/images/dashboard.png" width="1000" alt="Dashboard mensal do OpenMonetis" />
</p>

## O que você encontra

- contas, cartões, faturas, transações e transferências (avulsas ou recorrentes, com opção de
  permitir saldo negativo);
- parcelas com simulação e antecipação, recorrências (de semanal e quinzenal até anual), orçamentos
  que se repetem todo mês, metas com histórico de aportes, contas a pagar e acompanhamento de
  **dívidas** com juros e acordo parcelado, com entrada opcional;
- **regra 50/30/20**, com metas ajustáveis para Essenciais, Desejos e Poupança, classificação dos
  lançamentos e evolução de 6 meses;
- visão geral do mês com widgets configuráveis e o painel **Precisa de atenção**, que reúne faturas
  e contas vencidas ou perto do vencimento, tarefas com prazo, orçamentos estourados e capturas a
  revisar, do mais urgente para o menos urgente;
- calendário do mês com vencimentos, faturas e tarefas, busca global com **Ctrl K** e calculadora
  com histórico;
- pessoas, divisões, acertos, extratos por e-mail/PDF e gastos compartilhados entre contas;
- categorias e subcategorias, etiquetas, estabelecimentos com logo, e anotações em forma de nota,
  lista ou tarefa com prazo, além de anexos quando um storage S3 está configurado;
- relatórios de evolução por categoria, distribuição financeira, compromissos futuros,
  parcelamentos e recorrências;
- importação por planilha (XLSX) ou extrato OFX e caixa de entrada do Companion Android, ambos com
  **conciliação** contra lançamentos já registrados e regras configuráveis de categorização e pessoa,
  além da confirmação em lote das capturas que as regras já completaram;
- modos claro e escuro com múltiplas paletas de temas, um aplicativo instalável pelo navegador,
  pensado para o celular, e pareamento por QR Code com o aplicativo Android;
- **acesso por API** com tokens pessoais para scripts, automações e agentes de IA, só de leitura ou com
  escrita, com validade e revogação;
- assistente de IA opcional, com diagnóstico da saúde financeira do mês e chat sobre os seus dados,
  usando a própria assinatura de Claude, ChatGPT (Codex) ou a conta Google (Antigravity) de cada
  pessoa.

## Instalação rápida

Tenha Git e Docker com o plugin Compose instalados.

### Linux e macOS

```bash
curl -fsSL https://github.com/felipegcoutinho/openmonetis-v2/raw/refs/heads/main/install.sh | bash
```

### Windows

No PowerShell, com o Docker Desktop em execução:

```powershell
irm https://github.com/felipegcoutinho/openmonetis-v2/raw/refs/heads/main/install.ps1 | iex
```

Abra [http://localhost:7002](http://localhost:7002) e crie sua conta. Antes de executar um script
remoto, você pode revisar o [`install.sh`](install.sh) ou o [`install.ps1`](install.ps1).

Os instaladores usam a versão publicada mais recente e fixam a tag do checkout e das imagens. Para
escolher outra versão publicada, troque `| bash` por `| OPENMONETIS_VERSION=0.12.0 bash` no
comando acima (no Windows, defina `$env:OPENMONETIS_VERSION` antes). Atualizações seguem o guia de produção
abaixo. Após criar a primeira conta, configure `DISABLE_SIGNUP=true`
para fechar novos cadastros por senha e Google, mantendo o login das contas existentes.

Para publicar a aplicação com HTTPS, storage privado e segredos próprios, consulte o
[`guia de produção`](docs/production-deployment.md).

## Antes de usar

- O OpenMonetis é self-hosted: banco, storage, HTTPS, atualizações e backups são responsabilidade de
  quem mantém a instalação.
- Não existe integração com Open Finance. Os dados são inseridos manualmente, por planilha/OFX ou
  pelo fluxo de revisão do Companion.
- O único cliente implementado neste monorepo é o web. O Companion e o aplicativo Android são
  projetos externos que se conectam à sua instância pelos endpoints documentados: o Companion
  captura notificações para a Caixa de entrada, e o aplicativo é pareado por QR Code em Ajustes.
- O assistente de IA vem desligado. Quando habilitado, os dados do mês saem da instalação para o
  fornecedor da assinatura conectada, conforme as permissões que cada pessoa escolhe; veja o
  [guia do assistente de IA](docs/ai-diagnoses.md).
- A recuperação da instalação é operacional: preserve o PostgreSQL com `pg_dump`, o bucket de
  anexos e os segredos da implantação conforme o guia de produção.

## Desenvolvimento

Tenha Node.js 22.12 ou superior, preferencialmente uma versão LTS, Git e Docker com o plugin Compose instalados.

```bash
git clone https://github.com/felipegcoutinho/openmonetis-v2.git
cd openmonetis-v2

corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm install --frozen-lockfile

cp .env.example .env
pnpm docker:db
pnpm db:migrate
pnpm dev
```

A aplicação web fica em `http://localhost:7002`, a API em `http://localhost:7001`, o serviço de IA
opcional em `http://localhost:7003` e o PostgreSQL em `127.0.0.1:7000`.

Para explorar a aplicação com dados, `pnpm db:test-user` cria no banco local o usuário de teste
`teste@openmonetis.local` (senha `openmonetis-teste`) com seis meses de dados demonstrativos; veja o
[guia de testes](docs/testing.md).

Comandos de validação:

```bash
pnpm check
pnpm test
pnpm build
```

Os testes de integração com PostgreSQL têm comandos próprios e não fazem parte de `pnpm test`.
Consulte os cenários e requisitos no [guia de contribuição](CONTRIBUTING.md#testes-de-integração).

`pnpm lint` executa o Biome e a integração de `@shadcn/lint` via Oxlint no frontend.
Para executar apenas essa integração, use `pnpm lint:ui`. O plugin está registrado em
`apps/web/.oxlintrc.json`, inicialmente sem regras visuais ativadas; adicione as regras em
`rules` conforme a política visual desejada. Consulte as
[regras disponíveis](https://github.com/shadcn-ui/lint#rules). O tema e os componentes são
descobertos pelo `apps/web/components.json`. O Biome continua responsável pelas regras gerais.

## Arquitetura

O projeto é um monorepo TypeScript API-first. A API é a fonte de verdade, o domínio concentra as
regras financeiras e o cliente web apenas consulta e apresenta esse estado.

```text
TanStack Start -> Hono -> services -> domain
                              └-----> repositories -> Drizzle -> PostgreSQL
```

Stack principal: React, TanStack Start, Hono, Zod, Better Auth, Drizzle e PostgreSQL. Veja os
detalhes e as convenções no [`guia de arquitetura`](docs/architecture.md).

## Documentação

### Operação, arquitetura e desenvolvimento

- [`docs/production-deployment.md`](docs/production-deployment.md): instalação, atualização,
  segurança operacional e backups;
- [`docs/architecture.md`](docs/architecture.md): camadas, decisões e estrutura do monorepo;
- [`docs/environment-variables.md`](docs/environment-variables.md): configuração dos serviços e integrações;
- [`docs/testing.md`](docs/testing.md): estratégia de testes, integrações PostgreSQL/S3Mock, E2E e cobertura;
- [`docs/releases.md`](docs/releases.md): preparação, validação e publicação de versões;
- [`CONTRIBUTING.md`](CONTRIBUTING.md): fluxo para contribuições.

### Contas, cartões e lançamentos

- [`docs/accounts.md`](docs/accounts.md): contas financeiras, rendimentos, ajustes de saldo, fluxo
  de caixa e exclusão;
- [`docs/cards-and-invoices.md`](docs/cards-and-invoices.md): cartões, regras de fechamento,
  faturas, pagamentos parciais e ajustes;
- [`docs/transactions.md`](docs/transactions.md): origens de lançamento, estornos, ações em lote,
  cópias, exportação e importação XLSX/OFX;
- [`docs/installments.md`](docs/installments.md): parcelamentos, simulações e antecipação de
  parcelas no cartão;
- [`docs/recurring-transactions.md`](docs/recurring-transactions.md): séries, versões, ocorrências e ações de recorrência;
- [`docs/settlements.md`](docs/settlements.md): baixas efetivas, juros e multa, extratos e contas a pagar;
- [`docs/debts.md`](docs/debts.md): dívidas vencidas, pagamentos e acordos parcelados;
- [`docs/transfers.md`](docs/transfers.md): transferências entre contas, verificação de saldo e
  saldo negativo permitido;
- [`docs/reconciliation.md`](docs/reconciliation.md): conciliação de capturas da Caixa de entrada e
  importação de extratos;
- [`docs/due-date-rules.md`](docs/due-date-rules.md): calendário compartilhado, ajustes e exceções de vencimento.

### Planejamento, painel e relatórios

- [`docs/accounting-rules.md`](docs/accounting-rules.md): o que cada lançamento faz no saldo, na
  fatura, no orçamento e nos relatórios;
- [`docs/dashboard.md`](docs/dashboard.md): snapshot mensal, widgets configuráveis, fundo colorido
  do topo, regras contábeis e painel Precisa de atenção;
- [`docs/calendar.md`](docs/calendar.md): calendário de vencimentos, faturas e tarefas do mês;
- [`docs/budgets.md`](docs/budgets.md): limites do mês, orçamentos recorrentes e ajustes mensais;
- [`docs/budget-rule.md`](docs/budget-rule.md): regra 50/30/20, classificação dos lançamentos e
  metas por pilar;
- [`docs/goals.md`](docs/goals.md): metas financeiras, vínculo com conta e histórico de aportes;
- [`docs/notes.md`](docs/notes.md): anotações em texto, listas de verificação, tarefas com prazo e
  arquivamento;
- [`docs/commitments.md`](docs/commitments.md): relatório de compromissos futuros;
- [`docs/financial-distribution.md`](docs/financial-distribution.md): distribuição financeira mensal
  por categoria e subcategoria;
- [`docs/category-trends.md`](docs/category-trends.md): evolução mensal por categoria e subcategoria
  em até 24 meses.

### Pessoas, integrações e aparência

- [`docs/people-and-settlements.md`](docs/people-and-settlements.md): pessoas, divisões e acertos
  mensais;
- [`docs/person-connections.md`](docs/person-connections.md): conexões entre pessoas e sincronização
  de gastos externos;
- [`docs/person-reports.md`](docs/person-reports.md): extrato mensal de cada pessoa externa;
- [`docs/inbox-rules.md`](docs/inbox-rules.md): regras de sugestão de categoria e pessoa na Caixa de
  entrada e confirmação em lote das capturas sugeridas;
- [`docs/attachments.md`](docs/attachments.md): anexos de lançamentos e anotações com storage S3;
- [`docs/companion-api.md`](docs/companion-api.md): contrato do Companion;
- [`docs/mobile-auth.md`](docs/mobile-auth.md): autenticação mobile por sessão Bearer, `/api/v1/*`,
  pareamento por QR Code e `Idempotency-Key`;
- [`docs/api-tokens.md`](docs/api-tokens.md): tokens pessoais para scripts e agentes de IA, com permissões e
  operações abertas;
- [`docs/mcp.md`](docs/mcp.md): servidor MCP opcional, só de leitura, para assistentes de IA;
- [`docs/device-token-secret.md`](docs/device-token-secret.md): geração e rotação do segredo do Companion e dos
  tokens de API;
- [`docs/ai-diagnoses.md`](docs/ai-diagnoses.md): assistente de IA, permissões de dados, serviço
  `openmonetis-ai` e atualização das CLIs;
- [`docs/themes.md`](docs/themes.md): modo, temas de cada modo, como adicionar um tema e regras de contraste.

## Apoie o projeto

O OpenMonetis é desenvolvido de forma independente. Se ele é útil para você, considere apoiar pelo
[GitHub Sponsors](https://github.com/sponsors/felipegcoutinho). O apoio ajuda a manter o
desenvolvimento e não muda nada no que o aplicativo oferece.

## Licença

O OpenMonetis usa a [Sustainable Use License 1.0](LICENSE). O uso pessoal, não comercial e interno é
permitido; exploração comercial exige autorização separada do titular.
