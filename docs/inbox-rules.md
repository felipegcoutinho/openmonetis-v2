# Regras da Caixa de entrada

As regras da Caixa de entrada sugerem automaticamente **categoria** e/ou **pessoa** para capturas
pendentes enviadas pelo Companion Android. As regras são não destrutivas: elas não criam
lançamentos automaticamente durante a ingestão — apenas preenchem sugestões na revisão e permitem
filtrar a fila de pendentes por regra.

## Estrutura de uma regra

A lógica de validação e correspondência fica em `packages/domain/src/inbox-rules.ts`.

- **Identificação e prioridade:** `name` único por usuário (até 120 caracteres), `priority` de `0` a
  `9999` (padrão `100`; menor número tem maior prioridade) e `isActive`.
- **Condições (`1` a `5` por regra):** combinadas por `matchMode` (`all` exige todas; `any` exige
  pelo menos uma).
  - Campos de texto (`sourceApp`, `sourceAppName`, `originalTitle`, `originalText`, `parsedName`)
    com operadores `contains`, `equals`, `startsWith` e `endsWith` (valor até 500 caracteres). A
    comparação normaliza espaços, remove acentos e ignora maiúsculas/minúsculas (`pt-BR`).
  - Campo numérico (`parsedAmount`) com operadores `equals`, `greaterThan` e `lessThan`, comparado
    em centavos inteiros.
- **Ações:** ao menos um alvo entre `categoryId` (categoria de **despesa** do usuário) e `personId`
  (pessoa **ativa** do usuário).

## Precedência e avaliação

1. Antes da avaliação, regras inativas são ignoradas e alvos que deixaram de ser válidos (por
   exemplo, pessoa inativada) são descartados; se não restar nenhum alvo utilizável, a regra é
   pulada.
2. As regras elegíveis são ordenadas por `priority ASC`, `name ASC` e `id ASC`.
3. A resolução usa **primeiro vencedor por campo**: a primeira regra que casa e possui `categoryId`
   define a categoria; a primeira que casa e possui `personId` define a pessoa. Uma regra entra em
   `appliedRules` somente se preencheu ao menos um campo, e a avaliação para assim que ambos os
   campos são preenchidos.
4. O filtro `GET /inbox?ruleId=<uuid>` usa a mesma resolução com precedência: uma captura só aparece
   sob uma regra se ela efetivamente aplicou ao menos um campo naquela captura.

## Concorrência otimista

Cada regra tem um contador `version` iniciado em `1`. Edições (`PUT`), ativação/desativação
(`PATCH`) e exclusão (`DELETE`) exigem `expectedVersion`. Se a regra tiver sido alterada por outra
requisição, a API responde `409 inbox_rule_version_conflict`. Nomes duplicados para o mesmo usuário
respondem `409 inbox_rule_name_conflict`.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário, aplicam rate limit dedicado para
mutações e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /inbox-rules` | Lista as regras do usuário ordenadas por prioridade, nome e id. |
| `POST /inbox-rules` | Cria uma regra (`name`, `priority`, `isActive`, `matchMode`, `conditions`, `categoryId`, `personId`). |
| `GET /inbox-rules/suggestions/{inboxItemId}` | Calcula `categoryId`, `personId` e `appliedRules` para uma captura `pending`. |
| `PUT /inbox-rules/{id}` | Substitui os campos da regra exigindo `expectedVersion`. |
| `PATCH /inbox-rules/{id}/active` | Liga ou desliga a regra exigindo `expectedVersion`. |
| `DELETE /inbox-rules/{id}?expectedVersion=N` | Remove a regra exigindo `expectedVersion` na query. |

Erros de validação respondem `400` (`inbox_rule_name_blank`, `inbox_rule_conditions_required`,
`inbox_rule_too_many_conditions`, `inbox_rule_actions_required`, `inbox_rule_invalid_priority`,
`inbox_rule_invalid_condition`, `inbox_rule_category_unavailable`, `inbox_rule_person_unavailable`,
`inbox_item_not_pending`); itens ausentes ou de outro usuário respondem `404`
(`inbox_rule_not_found`, `inbox_item_not_found`).

A tabela `inbox_rules` foi criada na migration inicial (`0000_initial_schema`) com chaves
estrangeiras compostas por `(id, user_id)` para categoria e pessoa (`ON DELETE CASCADE`).

## Confirmação em lote de capturas sugeridas

As regras continuam não destrutivas durante a ingestão, mas a Caixa de entrada oferece o botão
**Confirmar sugeridas** (exibido na aba **Pendentes** quando existe ao menos uma regra ativa) para
revisar e confirmar em lote as capturas pendentes que já estão prontas.

### Fluxo na interface

1. O usuário aplica filtros opcionais na Caixa de entrada (`app`, `data` ou `regra`) — o lote
   respeita os filtros ativos — e clica em **Confirmar sugeridas**.
2. O modal exibe até **50 capturas prontas** por vez, todas marcadas por padrão, mostrando
   descrição, valor, data, destino (conta ou cartão), categoria (ou **Sem categoria**), pessoa (com
   indicação `(padrão)` quando veio da pessoa `admin`) e as regras aplicadas.
3. O usuário pode desmarcar itens específicos antes de confirmar. Qualquer captura desmarcada ou
   deixada fora da prévia permanece intacta na fila de **Pendentes**.
4. Quando houver capturas mantidas na fila normal, o rodapé do modal mostra o resumo por motivo e
   um bloco recolhível **Ver itens mantidos na fila** listando cada item e a razão exata.

### Como cada lançamento é montado

A lógica de planejamento vive em `packages/domain/src/inbox.ts` (`planInboxSuggestedConfirmations`):

| Situação | Resultado no lançamento criado |
| --- | --- |
| App casa de forma única com um **cartão ativo** | Despesa única (`credit_card`, `isSettled: null`) no cartão correspondente. |
| App casa de forma única com uma **conta ativa** | Despesa única (`pix`, `isSettled: true`, efetivada) na conta correspondente, pois a captura vem de notificação bancária já ocorrida. |
| Regra preenche **categoria + pessoa** | Usa ambos os valores sugeridos. |
| Regra preenche **apenas categoria** | Usa a categoria sugerida e a pessoa `admin` padrão do usuário. |
| Regra preenche **apenas pessoa** | Usa a pessoa sugerida e cria sem categoria (`categoryId: null`), destacado no modal como **Sem categoria**. |

### Proteções — o que fica automaticamente na fila normal

Para evitar lançamentos incorretos em lote, a prévia e a execução revalidam cada captura e mantêm
na fila normal os casos abaixo (`skippedByReason`):

| Motivo (`reason`) | Quando ocorre |
| --- | --- |
| `missing_required_fields` | Captura sem nome extraído (`parsedName`) ou sem valor positivo (`parsedAmount`). |
| `no_rule_applied` | Nenhuma regra ativa preencheu categoria ou pessoa para a captura. |
| `no_source_match` | `sourceAppName` não corresponde a nenhuma conta ou cartão ativo. |
| `ambiguous_source` | Empate no maior score entre conta e cartão (ou entre dois cartões/contas parecidos). |
| `unsafe_capture_text` | Título ou texto da notificação contém indício de estorno, reembolso, cancelamento, entrada/Pix recebido ou compra parcelada. |
| `existing_match` | A [conciliação](reconciliation.md) encontrou ao menos um lançamento parecido já registrado. |
| `duplicate_in_batch` | Duas ou mais capturas pendentes têm o mesmo valor dentro da janela de 3 dias — todas do grupo ficam na fila para decisão manual. |
| `invoice_already_paid` | A compra no cartão cairia em uma fatura cujo período já está marcado como pago. |
| `card_limit_exceeded` | O valor da captura — somado às capturas anteriores do mesmo cartão no lote — ultrapassa o limite disponível do cartão. |
| `no_default_person` | Regra sem pessoa e usuário sem pessoa ativa disponível. |

### Contrato HTTP e execução

| Rota | Uso |
| --- | --- |
| `GET /inbox/suggested-confirmations` | Retorna `items` (até 50 prontos), `skippedItems` (até 50 detalhados), `skippedCount`, `skippedByReason`, `totalPendingEvaluated` e `hasMore`. Aceita `sourceAppName`, `notificationDate` e `ruleId`. |
| `POST /inbox/confirm-suggested` | Recebe `{ ids }` (1 a 50 UUIDs) e header opcional `Idempotency-Key`. Revalida todas as regras no servidor e confirma item a item pelo mesmo fluxo de `POST /inbox/{id}/confirm`. |

- **Sucesso parcial:** se algum item mudar entre a prévia e o clique (por exemplo, fatura paga em
  outra aba, limite alterado ou captura já processada/descartada), o lote confirma os itens válidos
  e devolve os demais em `failed` com o código do motivo, mantendo-os em `pending`.
- **Segurança e concorrência:** ambas as rotas exigem sessão autenticada e `Cache-Control: private, no-store`;
  `POST /inbox/confirm-suggested` aplica rate limit dedicado (30 requisições/minuto por usuário) e
  suporta replay idempotente via `Idempotency-Key`.

## Verificação

```bash
pnpm test
pnpm test:inbox:integration
```

Os testes em `packages/domain/src/inbox-rules.test.ts`, `packages/domain/src/inbox.test.ts`,
`apps/api/src/services/inbox-rules.service.test.ts`, `apps/api/src/services/inbox.service.test.ts`,
`apps/api/src/inbox.integration.test.ts` e `apps/web/src/features/inbox/inbox.presentation.test.ts`
verificam normalização de texto, comparação em centavos, precedência por campo, filtro `ruleId`,
conflitos de versão/nome e toda a confirmação em lote (prévia, proteções, limite acumulado, fatura
paga, sucesso parcial, idempotência e isolamento entre usuários).
