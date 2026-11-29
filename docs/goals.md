# Metas e aportes

A tela **Metas** (`/goals`) acompanha objetivos financeiros com valor alvo, prazo opcional, ritmo de
evolução e histórico de aportes. Uma meta pode ser acompanhada manualmente ou vinculada ao saldo de
uma conta.

## Modos de acompanhamento

Cada meta define `trackingType` na criação:

- **`manual`**: o saldo da meta (`currentAmount`) é mantido pelos próprios aportes, retiradas e
  ajustes. Se criada já com `currentAmount > 0`, a API grava automaticamente um ajuste inicial
  (`kind: "adjustment"`) na data de hoje no Brasil dentro da mesma transação. Editar `currentAmount`
  via `PATCH /goals/{id}` registra a diferença como `adjustment` e atualiza o saldo atomicamente.
- **`account`**: vinculada a uma conta ativa do usuário (`accountId`). Enquanto `status` é `active`,
  o valor atual é lido dinamicamente do saldo persistido da conta no mês corrente. Editar
  `currentAmount` diretamente responde `400 linked_goal_amount_readonly`. Ao pausar, concluir ou
  arquivar a meta, o saldo atual da conta é congelado em `goals.current_amount`.

As situações possíveis (`status`) são `active`, `paused`, `completed` e `archived`.

## Progresso, ritmo e aporte mensal

As métricas derivadas vivem em `packages/domain/src/goals.ts`:

- **Progresso:** `remainingAmount = max(0, targetAmount - currentAmount)` e `progressPercentage`
  arredondado para uma casa decimal (pode passar de 100%).
- **Ritmo (`paceStatus`):** calculado para metas `active` (e preservado como `achieved` quando
  `completed` atingiu o alvo; nos demais casos retorna `null`). Sem `targetDate`, retorna `null`.
  Com prazo, compara o acumulado com a progressão linear entre criação e prazo: `achieved`,
  `overdue`, `ahead`, `onTrack` ou `behind`.
- **Aporte mensal necessário (`requiredMonthlyAmount`):** calculado somente para metas `active` com
  prazo vigente e valor restante positivo, dividindo os centavos restantes pelos meses até o prazo
  com arredondamento para cima em centavos.

## Aportes e histórico

Aportes e retiradas estão disponíveis apenas para metas `manual` em situação `active` ou `paused`
(caso contrário respondem `400 goal_contributions_unavailable`).

- Cada movimentação recebe `movement` (`deposit` ou `withdrawal`), `amount` positivo (até duas casas
  decimais), `date` (sem datas futuras; responde `400 goal_contribution_future_date`) e `note`
  opcional (até 240 caracteres).
- Retiradas ou exclusões de aportes que deixariam `currentAmount` negativo são recusadas com
  `400 goal_contribution_exceeds_balance`. A atualização do saldo roda em transação no banco com
  constraint `goals_current_nonnegative_check` para proteger contra concorrência.
- `GET /goals/{id}/contributions` devolve `items` (mais recentes primeiro) e `history` com os
  últimos 12 meses (`period`, `deposits`, `withdrawals` e `balance` acumulado ao fim de cada mês).

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário, aplicam rate limit específico para
mutações e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /goals` | Lista as metas do usuário com progresso, ritmo e aporte mensal necessário. |
| `POST /goals` | Cria meta (`trackingType: "manual"` ou `"account"`). |
| `GET /goals/{id}` | Detalhe de uma meta. |
| `PATCH /goals/{id}` | Atualiza `name`, `targetAmount`, `currentAmount` (só `manual`), `targetDate` ou `status`. |
| `DELETE /goals/{id}` | Exclui a meta e seu histórico de aportes. |
| `GET /goals/{id}/contributions` | Lista aportes e série histórica mensal dos últimos 12 meses. |
| `POST /goals/{id}/contributions` | Registra `deposit` ou `withdrawal` em meta manual. |
| `DELETE /goals/{id}/contributions/{contributionId}` | Remove um aporte e reverte o saldo quando possível. |

Erros de regra respondem `400` (`linked_goal_amount_readonly`, `goal_contributions_unavailable`,
`goal_contribution_future_date`, `goal_contribution_exceeds_balance`); recursos inexistentes ou de
outro usuário respondem `404` (`goal_not_found`, `account_not_found`,
`goal_contribution_not_found`).

As tabelas `goals` e `goal_contributions` foram criadas pelas migrations `0008_freezing_sasquatch` e
`0032_goal_contributions` (com backfill do saldo inicial de metas manuais como `adjustment`).

## Verificação

```bash
pnpm test
pnpm test:ownership:integration
```

Os testes unitários (`packages/domain/src/goals.test.ts` e
`apps/api/src/services/goals.service.test.ts`) cobrem progresso, ritmo, congelamento de metas
vinculadas, aportes, histórico de 12 meses e erros de saldo. A integração de ownership verifica o
isolamento de contas e metas entre usuários.
