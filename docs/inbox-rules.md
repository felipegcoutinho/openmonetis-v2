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

## Verificação

```bash
pnpm test
```

Os testes em `packages/domain/src/inbox-rules.test.ts`,
`apps/api/src/services/inbox-rules.service.test.ts` e `apps/api/src/services/inbox.service.test.ts`
verificam normalização de texto, comparação em centavos, precedência por campo, filtro `ruleId` na
Caixa de entrada e conflitos de versão e nome.
