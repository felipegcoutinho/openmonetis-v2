# AGENTS.md — OpenMonetis (OpenMonetis V2)

Sistema financeiro API-first, baseado no OpenMonetis (`github.com/felipegcoutinho/openmonetis`). Neste momento só o cliente **web** é implementado; mobile não faz parte do escopo atual.

O repo original é apenas referência de fluxo/produto, nunca autoridade de modelagem. Toda entidade/feature portada deve ser criticamente redesenhada (dados, contratos, nomes, UX) antes de existir no OpenMonetis.

---

## 1. Princípio Central

A API é a única fonte de verdade para dados financeiros e persistentes. Clientes renderizam esse
estado e podem manter apenas estado efêmero de interface. A arquitetura segue **Clean Architecture
leve**: dependências de negócio apontam para dentro, em direção ao domain.

## 2. Stack

**Backend:** Hono, Drizzle, PostgreSQL, Zod, OpenAPI, Better Auth
**Web:** TanStack Start / Router / Query / Form
**Infra:** pnpm workspaces, Docker Compose, Biome

## 3. Direção de Dependência

```
web routes/components
  -> feature *.api/*.queries/*.mutations/*.presentation
  -> Hono routes
  -> services (use cases)
       |-> domain
       `-> repositories -> Drizzle -> PostgreSQL
```

- UI nunca importa `@openmonetis/db`, tabelas ou client de banco, nem implementa regra financeira.
- Rotas nunca importam Drizzle. Services nunca leem `Request`/`Context`/headers/cookies.
- Repositories nunca retornam o formato de resposta pública (DTO é do service).
- Domain nunca importa Hono, React, Drizzle, Zod, env ou rede — é puro e testável isolado.

## 4. Estrutura e Padronização de Pastas

Padronização é obrigatória e verificada por inspeção — nenhuma feature nova pode inventar um shape próprio.

```
openmonetis/
├─ apps/
│  ├─ api          # Hono backend core
│  ├─ ai           # serviço interno opcional das CLIs de IA (sem acesso ao banco)
│  ├─ web          # TanStack Start
├─ packages/
│  ├─ db           # Drizzle schema + client
│  ├─ domain       # regras de negócio puras
│  ├─ validators   # Zod schemas
│  └─ shared       # utils, enums, constantes
├─ compose.yml
├─ pnpm-workspace.yaml
└─ package.json
```

**Shape esperado por feature** (usar o mesmo nome de `<feature>` em todas as camadas aplicáveis):

```
apps/api/src/routes/<feature>.ts
apps/api/src/services/<feature>.service.ts
apps/api/src/repositories/<feature>.repository.ts
packages/domain/src/<feature>.ts
packages/validators/src/<feature>.ts

apps/web/src/features/<feature>/<feature>.api.ts
apps/web/src/features/<feature>/<feature>.queries.ts
apps/web/src/features/<feature>/<feature>.mutations.ts
apps/web/src/features/<feature>/<feature>.presentation.ts
apps/web/src/features/<feature>/components/
```

**Convenções de nomenclatura de arquivos/pastas:**

| Item               | Padrão                              | Exemplo                                |
| ------------------ | ----------------------------------- | -------------------------------------- |
| Pastas             | kebab-case                          | `financial-accounts/`                  |
| Arquivo de rota    | `<feature>.ts`                      | `accounts.ts`                          |
| Service            | `<feature>.service.ts`              | `accounts.service.ts`                  |
| Repository         | `<feature>.repository.ts`           | `accounts.repository.ts`               |
| Domain             | `<feature>.ts` (sem sufixo)         | `accounts.ts`                          |
| Validator (Zod)    | `<feature>.ts`                      | `accounts.ts`                          |
| API client (web)   | `<feature>.api.ts`                  | `accounts.api.ts`                      |
| Query (web)        | `<feature>.queries.ts`              | `accounts.queries.ts`                  |
| Mutation (web)     | `<feature>.mutations.ts`            | `accounts.mutations.ts`                |
| Apresentação (web) | `<feature>.presentation.ts`         | `accounts.presentation.ts`             |
| Componente React   | kebab-case                          | `account-card.tsx`                     |
| Hook               | `use<Nome>.ts`                      | `useAccounts.ts`                       |
| Variáveis/funções  | camelCase                           | `createAccount`                        |
| Tipos/Schemas      | PascalCase                          | `CreateAccountInput`                   |
| Tabelas/colunas DB | snake_case                          | `financial_accounts`, `user_id`        |
| Enums de domínio   | camelCase de valor, tipo PascalCase | `type AccountType`, valor `"checking"` |

Regras adicionais de padronização:

- Um arquivo = uma responsabilidade exportada como principal (evitar arquivos "kitchen sink" com múltiplas entidades não relacionadas).
- Sem barrel files (`index.ts` re-exportando tudo) dentro de `features/<feature>/` — import direto do arquivo específico, para manter rastreável de onde cada função vem.
- Toda feature nova segue o shape da seção 4 nas camadas que realmente utiliza. Não criar arquivo
  vazio apenas para completar a estrutura; uma ausência recorrente pode indicar que a feature está
  mal recortada ou que o padrão precisa ser revisto globalmente.
- Nomes de arquivo, pasta, tabela e rota usam sempre o mesmo termo de domínio em inglês (ex.: `people` em toda parte — nunca `person` numa pasta e `people` noutra).

## 5. Responsabilidades por Camada

| Camada           | Faz                                                                                   | Não faz                                     |
| ---------------- | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Web UI**       | Renderiza telas, chama `*.api.ts`, usa TanStack Query, formata em `*.presentation.ts` | Cálculo financeiro, ownership, persistência |
| **API Routes**   | Método/path/OpenAPI, valida com Zod, exige auth, repassa `userId` ao service          | Query de banco, regra de negócio            |
| **Services**     | Orquestra use case, chama domain, coordena repositories, retorna DTO                  | Formatar HTTP, SQL/Drizzle direto, UI       |
| **Domain**       | Regra financeira pura (saldo, faturas, parcelas, orçamento, transferências)           | Qualquer I/O                                |
| **Repositories** | Query Drizzle, filtro obrigatório `userId`                                            | Expor tokens/hashes/detalhes internos       |

## 6. SOLID / Clean Code Aplicado

- **SRP:** cada função de service = um único caso de uso; cada camada muda por um único motivo.
- **OCP:** regra nova (ex.: frequência de recorrência) é um caso novo no domain, nunca reescrita da lógica existente.
- **LSP:** qualquer repository deve ser substituível sem quebrar o service que o consome.
- **ISP:** schemas específicos por operação (`CreateAccountInput` ≠ `UpdateAccountInput`), nunca um tipo genérico forçado.
- **DIP:** service depende da assinatura do repository, nunca do client Drizzle direto; domain não depende de nada externo.
- Nomes revelam intenção; função = um nível de abstração; sem números/strings mágicas (usar enums em `packages/shared` ou `domain`); zero duplicação de regra entre service e domain; erros tipados e traduzidos explicitamente entre camadas.

### 6.1 Condução de Mudanças

- **Suposições explícitas:** se o pedido tiver interpretações que mudem regra financeira, contrato,
  schema ou histórico, apresentar as opções e perguntar antes de implementar. Nos demais casos,
  seguir a mais simples e declarar a suposição.
- **Nada especulativo:** sem opção, parâmetro, configuração ou abstração que o pedido não exige. O
  shape da seção 4 e as proteções da seção 7 não contam como excesso.
- **Diff cirúrgico:** toda linha alterada decorre do pedido. Remover só o que a própria mudança deixou
  órfão; código morto ou problema alheio é relatado, não corrigido junto.
- **Bug começa por reprodução:** escrever um teste que falhe pelo motivo relatado, corrigir e vê-lo
  passar. Se não for viável automatizar, registrar os passos de reprodução.

## 7. Segurança (não negociável)

- Todo endpoint financeiro exige sessão autenticada; toda query/update/delete filtra por `userId`; mutations validam ownership de todo ID relacionado.
- Nunca expor `userId`, digests, hashes, segredos da instalação, stack traces ou paths internos em resposta pública. Tokens do Companion, de API e de convites entre pessoas são entregues somente na criação autorizada pela sessão web, sem logs, persistência no cliente ou recuperação posterior do valor original.
- Todo input externo validado com Zod antes do service; Drizzle sempre parametrizado (SQL raw só com justificativa, nunca com input concatenado).
- CORS com credenciais nunca usa `*`; endpoints privados enviam `Cache-Control: private, no-store`; login/signup/mutations têm rate limit.
- Produção exige `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `WEB_URL`, `CORS_ORIGIN`, `DEVICE_TOKEN_SECRET` e `PERSON_CONNECTION_SECRET` sem placeholder (além de `AI_SERVICE_SECRET` e `AI_HOME_SECRET` quando `AI_ENABLED=true`); cookies com `httpOnly`, `sameSite`, `secure`.
- Erros internos logados só no servidor; cliente recebe mensagem genérica. Variáveis `VITE_` nunca contêm segredo.
- Uploads de anexos: limite de tamanho, whitelist de MIME, validação pós-upload de metadados e assinatura do conteúdo, ownership e bucket privado. O navegador envia o arquivo por URL S3 assinada; configurar CORS do bucket para a origem web. Nova dependência é avaliada antes de instalar (evitar pacotes recentes/pouco usados/typosquatting).

## 8. Idioma

UI em PT-BR. Código, banco e contratos (OpenAPI/SDK/JSON) sempre em inglês. Nunca misturar idioma dentro do mesmo tipo de artefato (ver regra de consistência de termo na seção 4).

## 9. Backend (Hono)

Estrutura da API:

```
apps/api/src/{index.ts, app.ts, auth.ts, routes/, services/, repositories/, middlewares/, scripts/, test-support/, types/, utils/}
```

Resposta: `{ "data": {}, "error": null }` — Erro: `{ "error": true, "message": "...", "code": "optional" }`

`apps/ai` é um serviço interno opcional acessado apenas pela API via `AI_SERVICE_SECRET`; não acessa o banco nem recebe `userId` (usa `homeId` derivado por HMAC). Consulte `docs/ai-diagnoses.md`.

## 10. Database (Drizzle)

Schema tipado, migrations obrigatórias (nunca `push` em produção), nomes consistentes, tipos inferidos.

## 11. Domain

Valores monetários trafegam em unidade decimal nos contratos HTTP e usam aritmética exata em centavos no domain (`packages/domain/src/money.ts`). Antes de alterar uma feature ou regra de domínio, consulte a especificação correspondente em `docs/` quando existir.

**Transações:**

- Toda transação pertence a uma pessoa (`people`/`person`/`personId`); criação de usuário gera pessoa `admin` padrão, que não pode ser removida.
- Recorrência não tem quantidade fixa: tem `frequency` (`weekly`, `biweekly`, `monthly`, `bimonthly`, `quarterly`, `semiannual`, `annual`), é regra expandida por período consultado, nunca materializada em lista finita.
- `recurrenceEndDate` é um prazo final opcional e inclusivo, independente do limite de vigência de cada versão da série. Edições e ações datadas preservam o histórico; baixas e exceções são guardadas por ocorrência. Consulte `docs/recurring-transactions.md` e `docs/settlements.md`.
- Geração/contabilização/vencimento/status de recorrência vivem no domain (ver OCP, seção 6).

## 12. Frontend (TanStack Start)

- Estado remoto usa obrigatoriamente TanStack Query com chamadas centralizadas em `*.api.ts`.
- Formulários usam TanStack Form (`useForm`, `form.Field` e `form.Subscribe`) integrado aos schemas Zod de `packages/validators`; não implementar formulários com um `useState` monolítico nem duplicar validação contratual manualmente.
- Na versão de React declarada pelo workspace, preferir os comportamentos nativos dos hooks adequados ao problema (ex.: `useId` para associações acessíveis, estado de submissão do próprio form e identidade por `key` para reinicialização) em vez de sincronizar props e estado derivado com `useEffect`.
- Mensagens de validação e erro exibidas na UI devem ser breves e em PT-BR; nunca apresentar diretamente mensagens técnicas, internas ou em inglês recebidas de validators/API.
- Imagens de conteúdo no React usam `Image` de `@unpic/react`, sempre com `width` e `height` (ou `aspectRatio`) explícitos e `alt` adequado; não usar `<img>` diretamente. Primitives de bibliotecas que controlam carregamento/fallback internamente (ex.: `AvatarImage`) e SVGs decorativos de componentes são exceções.
- shadcn/ui por padrão — instalar componente faltante antes de criar um próprio; customizar só quando não existir opção shadcn ou a composição for específica da feature.
- Sem identidade visual/regra de domínio dentro de componente shadcn genérico. Sem cor arbitrária (`text-[#...]`); usar tokens Tailwind/shadcn. Fontes só em `apps/web/src/styles/fonts.css`.

## 13. OpenAPI / SDK / Mobile

OpenAPI gerado automaticamente pela API, com schemas completos e versionamento `/v1` futuro. Ainda
não existe `packages/sdk`; o contrato OpenAPI será a base para esse cliente quando ele entrar no
escopo.

## 14. Validação e Checklist de PR

**Comandos principais:** `pnpm check` (Biome + `lint:ui` + typecheck + `db:migrations:check`), `pnpm test` (unitários sem banco via `node:test`/`tsx`), `pnpm test:coverage`, `pnpm test:integration` (23 suítes PostgreSQL + S3Mock), `pnpm test:e2e` (Playwright/Chromium), `pnpm build`, `pnpm db:generate` e `pnpm release:check`.

**Onde criar testes:** unitários colocalizados em `src/**/*.test.ts(x)` (descobertos automaticamente por `pnpm test`), integrações em `apps/api/src/**/*.integration.test.ts` e E2E em `apps/web/e2e/*.spec.ts`. Consulte `docs/testing.md`.

- [ ] Fronteiras, shape de pastas, SOLID e regras de segurança (seções 3–7) preservados.
- [ ] Testes unitários/integração/E2E pertinentes atualizados e `pnpm check` + `pnpm test` passando.
- [ ] Migrations revisadas (quando houver mudança de schema) e documentação em `docs/` e `CHANGELOG.md` (`Unreleased`) atualizadas para mudanças notáveis.

## 15. Versionamento e Releases

- Toda mudança notável entra em `CHANGELOG.md` seguindo Keep a Changelog; versões oficiais usam
  SemVer estável (`X.Y.Z`) na `main` e pré-releases beta (`X.Y.Z-beta.N`) na branch `beta`. Durante
  o desenvolvimento, cada mudança notável é registrada em `Unreleased` e commitada com seus testes e
  documentação, sem incrementar a versão.
- Todos os `package.json` do workspace, a entrada do changelog, `OPENMONETIS_VERSION` no
  `.env.example` e o badge do README (escapando `-` como `--` em betas) usam sempre a mesma versão.
  Validar com `pnpm release:check`.
- `main` e `beta` apenas validam na CI. Imagens e GitHub Releases são publicadas exclusivamente por
  tags anotadas `vX.Y.Z` (na `main`, atualizando `latest`) ou `vX.Y.Z-beta.N` (na `beta`, com tag
  Docker `beta` e GitHub Pre-release, sem tocar em `latest`), conforme `docs/releases.md`.
- O deploy parte de features já commitadas, define a versão pelo conjunto desde a última release,
  consolida `Unreleased` (e eventuais entradas `-beta.N` ao promover para estável na `main`) e cria
  apenas o commit de preparação da versão antes da publicação.
- Migrations já publicadas em uma tag `-beta.N` não devem ser editadas in-place; ajustes entram como
  novas migrations incrementais.
- Criar ou enviar uma tag publica artefatos externos e exige um pedido explícito e inequívoco para
  publicar uma versão. Pedidos para criar commit ou fazer push, isoladamente, não autorizam tag,
  imagens ou GitHub Release.
- Nunca mover, apagar ou recriar automaticamente uma tag publicada para contornar uma falha.

## 16. Playbooks locais do mantenedor

- A mensagem exata e autônoma **"Execute os commits"** ativa a skill privada
  `$openmonetis-commits`, que deve reler e executar integralmente `commits.md` da raiz do projeto.
  O fluxo revisa, documenta em `Unreleased`, valida e cria commits locais da mudança atual, sem
  alterar a versão nem autorizar push, tag, release ou deploy.
- As mensagens exatas e autônomas **"Execute o deploy"** (versão estável na `main`) e
  **"Execute o deploy beta"** (pré-release na `beta`) ativam a skill privada `$openmonetis-deploy`,
  que deve reler e executar integralmente `deploy.md` da raiz do projeto. Exigem features já
  commitadas; preparam e validam a versão, fazem push e acompanham a publicação.
- A mensagem exata e autônoma **"Execute o cleanup"** ativa a skill privada
  `$openmonetis-cleanup` em modo de diagnóstico, sem alterar ou excluir arquivos.
- A mensagem exata e autônoma **"Execute o cleanup apply"** ativa `$openmonetis-cleanup` em modo de
  aplicação conservadora. Esse gatilho não autoriza commit, push, tag, release ou deploy.
- Os dois gatilhos de cleanup aceitam caminhos do repositório logo depois da frase (ex.:
  `Execute o cleanup apps/web`) para limitar o escopo da auditoria.
- A mensagem exata e autônoma **"Execute os oracles"** ativa a skill privada
  `$openmonetis-oracles` em modo de diagnóstico em sandbox isolado (usando
  `@tanstack/oracles@latest` e suas skills atualizadas), sem alterar arquivos do repositório.
- A mensagem exata e autônoma **"Execute os oracles fix"** ativa `$openmonetis-oracles` em modo de
  diagnóstico, correção confirmada e re-auditoria, sem instalar `@tanstack/oracles` no repositório
  nem autorizar commit, push, tag, release ou deploy. Ambos aceitam caminhos do repositório logo
  depois da frase para limitar o escopo.
- A mensagem exata e autônoma **"Execute a promoção"** (na branch `beta`) ativa a skill privada
  `$openmonetis-promote`, que deve reler e executar integralmente `promote.md` e `deploy.md` da raiz
  do projeto. Integra a `beta` na `main`, publica a versão estável pelo fluxo de deploy e realinha a
  `beta` com a `main` por fast-forward, sem resolver conflitos nem editar migrations.
- Menções explicativas, condicionais ou entre aspas não acionam nenhum desses fluxos.
- Se a skill ou seu playbook estiver ausente, vazio ou ilegível, interromper e informar o usuário;
  nunca reconstruir suas instruções por suposição.
- `commits.md`, `deploy.md`, `cleanup.md`, `oracles.md`, `promote.md` e as cinco skills são privados do
  mantenedor, ignorados pelo Git e não fazem parte da documentação pública do OpenMonetis.

## 17. Princípio Final

Backend é o núcleo, frontend é interface. Domain é a camada mais estável — tudo gira em torno dela, nunca o contrário.
