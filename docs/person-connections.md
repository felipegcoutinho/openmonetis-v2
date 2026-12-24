# Conexões entre pessoas e gastos externos

As conexões entre pessoas ligam uma pessoa externa cadastrada por um usuário (dono) à conta de outro
usuário na mesma instalação do OpenMonetis (destinatário). Com a conexão ativa, despesas lançadas
para aquela pessoa — avulsas, parceladas ou recorrentes — aparecem como **gastos externos** na conta
do destinatário para que ele decida importar ou ignorar.

## Convite e confirmação bilateral

A máquina de estados e os prazos ficam em `packages/domain/src/person-connections.ts`:

- **Situações do convite:** `pending` → `claimed` → `confirmed` (ou `cancelled` / `expired`).
- **Situações da conexão:** `active` ou `revoked`.
- **Fluxo em duas etapas:**
  1. O dono gera um convite para uma pessoa externa ativa (`POST /person-connections/invitations`).
     O token aleatório (32 bytes base64url) é devolvido **uma única vez** na criação e guardado no
     banco apenas como digest SHA-256 (`token_digest`). O convite expira em **24 horas**.
  2. O destinatário autenticado reivindica o token (`POST /person-connections/invitations/claim`,
     bloqueado para autoconexão com `400 self_connection_not_allowed`). A API gera um código de
     confirmação de **6 dígitos** válido por **15 minutos**, armazenado como HMAC-SHA256 com
     `PERSON_CONNECTION_SECRET` (`confirmation_code_digest`) e validado com `timingSafeEqual`.
  3. O destinatário informa o código ao dono, que confirma em
     `POST /person-connections/invitations/{id}/confirm` (máximo de **5 tentativas**, bloqueando com
     `409 confirmation_locked`). Confirmar ativa a conexão bilateral e dispara a sincronização
     imediata de recorrências do mês atual.
- **Unicidade e revogação:** cada pessoa externa admite no máximo um convite ativo e uma conexão
  ativa; cada par `(owner_user_id, recipient_user_id)` admite no máximo uma conexão ativa. Qualquer
  uma das partes pode revogar a conexão em `DELETE /person-connections/{id}`, o que apaga todos os
  gastos externos ainda `pending` daquela conexão sem alterar itens já `imported` ou `ignored`.

## Sincronização de gastos externos

As regras de snapshot e revisão ficam em `packages/domain/src/external-expenses.ts`:

- **Origens elegíveis (`sourceKind`):**
  - `transaction`: despesas regulares avulsas (`origin === "regular"`, `type === "expense"`) atribuídas
    à pessoa conectada diretamente ou por rateio (`transaction_splits`).
  - `installmentSeries`: uma compra parcelada inteira é agrupada em um único gasto externo,
    preservando o total proporcional da pessoa e a parcela inicial quando editada.
  - `recurringOccurrence`: ocorrências de despesas recorrentes atribuídas à pessoa conectada.
- **Entrega de recorrências e worker diário:**
  - Períodos futuros nunca são sincronizados. A entrega respeita
    `activationDate = max(data de criação da série, data da conexão)` no fuso do Brasil.
  - Para `boleto`, a entrega ocorre no dia 1º do mês de vencimento (ou em `activationDate` se a
    conexão/série começar entre o dia 1º e o vencimento); nos demais meios, na própria data da
    ocorrência.
  - Criar ou editar uma recorrência sincroniza do mês da ocorrência até o atual, nunca antes do mês
    da conexão ativa mais antiga. Sem conexão ativa, nada é sincronizado.
  - Além da sincronização disparada por confirmações e edições de recorrências, o worker
    `apps/api/src/scripts/recurring-external-expenses.worker.ts` (serviço `recurring-worker` no
    Compose, trava distribuída via `pg_try_advisory_lock`) roda diariamente a partir das **03:00**
    (horário de Brasília), recupera meses pendentes desde `background_job_checkpoints` e atualiza o
    checkpoint.
- **Revisão, importação e concorrência otimista:**
  - Situações do gasto externo (`status`): `pending`, `imported` ou `ignored`.
  - Atualizações feitas pelo dono atualizam snapshots `pending` e `ignored` (incrementando
    `source_version`); itens `imported` ficam congelados porque o destinatário passa a controlar o
    lançamento importado de forma independente.
  - `import`, `ignore` e `restore` exigem `expectedVersion` (`409 external_expense_version_conflict`
    em caso de divergência). `restore` só reabre itens `ignored` enquanto a conexão continuar ativa e
    a origem ainda existir.
  - Na importação (`POST /external-expenses/{id}/import`), o destinatário cria uma despesa regular
    (`condition: "recurring"` não é aceita; `recurringOccurrence` exige `condition: "single"`). Ao
    importar uma `installmentSeries` mantendo a contagem, parcela inicial e total, a API preserva os
    centavos exatos de cada parcela da série original.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.
Mutações têm rate limit dedicado por usuário (`10 req/min` em `/person-connections/*` e `30 req/min`
em `/external-expenses/*`).

| Rota | Uso |
| --- | --- |
| `POST /person-connections/invitations` | Cria convite único para uma pessoa externa (`personId`). |
| `GET /person-connections/invitations` | Lista convites do dono (expirando os vencidos antes). |
| `POST /person-connections/invitations/claim` | Destinatário reivindica o token e recebe o código de 6 dígitos. |
| `POST /person-connections/invitations/{id}/confirm` | Dono confirma com `confirmationCode` e ativa a conexão. |
| `POST /person-connections/invitations/{id}/cancel` | Dono cancela convite `pending` ou `claimed`. |
| `GET /person-connections` | Lista conexões do usuário com perspectiva `owner` ou `recipient`. |
| `DELETE /person-connections/{id}` | Revoga a conexão bilateralmente e remove pendências externas. |
| `GET /external-expenses` | Lista paginada (`view: pending\|imported\|ignored`, `period`, `q`, `sort`, `page`, `pageSize`). |
| `GET /external-expenses/summary` | Contadores e total pendente do destinatário. |
| `GET /external-expenses/{id}` | Detalhe de um gasto externo. |
| `POST /external-expenses/{id}/import` | Importa um gasto `pending` como lançamento do destinatário (`expectedVersion`, `transaction`). |
| `POST /external-expenses/{id}/ignore` | Move um gasto `pending` para `ignored` (`expectedVersion`). |
| `POST /external-expenses/{id}/restore` | Devolve um gasto `ignored` para `pending` (`expectedVersion`). |

As tabelas principais são `person_connection_invitations`, `person_connections`,
`external_expenses` e `background_job_checkpoints`. O segredo `PERSON_CONNECTION_SECRET` está
documentado em [variáveis de ambiente](environment-variables.md#autenticação-e-integrações-entre-pessoas).

## Verificação

```bash
pnpm test
pnpm test:connections:integration
```

A integração (`apps/api/src/person-connections.integration.test.ts`) testa entrega única de token,
armazenamento por digest, claim, confirmação, expiração, limite de 5 tentativas, concorrência e
revogação bilateral. Os testes unitários de `person-connections`, `external-expenses` e
`recurring-expenses` cobrem transições, sincronização de parcelas/recorrências e isolamento.
