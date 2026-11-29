# Evolução por categoria

O relatório **Relatórios › Evolução por categoria** (`/reports/category-trends`) acompanha a
evolução mensal de receitas e despesas por categoria e subcategoria ao longo de uma janela de até
24 meses, comparando cada mês com o anterior.

## Período, filtros e comparação

A regra pura vive em `packages/domain/src/category-trends.ts`:

- **Janela consultada:** `startPeriod` e `endPeriod` obrigatórios (`YYYY-MM`, com
  `endPeriod >= startPeriod` e máximo de **24 meses** inclusivos). Na interface web, o recorte
  padrão abre com os últimos **7 meses** até o mês atual no Brasil e oferece exportação CSV.
- **Mês de referência anterior (lookback):** a API busca automaticamente `startPeriod - 1 mês` para
  que o primeiro mês exibido já traga `previousAmount`, `changeAmount`, `changePercentage` e
  `changeKind`.
- **Filtro de categorias (`categoryIds`):** lista opcional de até **100** UUIDs separados por
  vírgula. Selecionar uma categoria pai inclui automaticamente todas as suas subcategorias;
  selecionar apenas uma subcategoria (sem o pai) exibe essa subcategoria no nível superior.
- **Recorte de pessoa (`personScope`):** `admin` (padrão), `all` ou UUID de uma pessoa específica,
  respeitando rateios em lançamentos e recorrências.
- **Receitas e despesas juntas:** o endpoint não recebe filtro `type`; devolve receitas e despesas
  na mesma resposta, ordenadas por tipo (`expense` primeiro, depois `income`), maior `totalAmount`,
  nome (`pt-BR`) e `categoryId`.

## Regras de apuração e agrupamento

- **Realizado + recorrente:** soma lançamentos categorizados (`actualAmount`, usando valores
  efetivos quando há baixa) e ocorrências de regras recorrentes ativas expandidas para a janela
  (`recurringAmount`, respeitando fechamento de cartão e vencimento de boleto). Lançamentos sem
  categoria não entram neste relatório.
- **Subcategorias:** categorias pai consolidam os valores diretos + subcategorias e retornam
  `subcategories` (apenas as que tiveram movimento ou valor no mês anterior) e `directCategory`
  (movimentos lançados diretamente na categoria pai). Categorias sem nenhum movimento na janela
  nem no mês anterior são omitidas de `categories`, permanecendo listadas em `availableCategories`.
- **Exclusões e estornos:**
  - Transferências, `invoicePayment`, `recordedDebtPayment`, `accountBalanceAdjustment` e a
    categoria de sistema **Pagamentos** são excluídos.
  - Em categorias de despesa, estornos (`refund`) e ajustes positivos de fatura reduzem o valor da
    categoria (`calculateExpenseImpact`); `periods[].expenseAmount` é limitado a `>= 0`.
  - Diferente de [distribuição financeira](financial-distribution.md), o endpoint de evolução por
    categoria não filtra contas marcadas como `excludeFromBalance` e inclui todas as ocorrências
    recorrentes ativas do período (confirmadas ou pendentes).
- **Variação e médias:**
  - `changeKind` pode ser `started` (mês anterior zerado e atual diferente de zero;
    `changePercentage: null`), `stable` (`0%`), `increase` ou `decrease` (percentual arredondado
    para 2 casas).
  - As médias (`averageAmount`, `averageMonthlyIncomeAmount`, `averageMonthlyExpenseAmount`,
    `averageMonthlyNetAmount`) dividem apenas pela quantidade de meses com movimento
    (`max(monthsWithMovement, 1)`).

## Contrato HTTP

A rota exige sessão autenticada, filtra por usuário e responde `{ data, error: null }`.

| Rota | Parâmetros de query | Uso |
| --- | --- | --- |
| `GET /reports/category-trends` | `startPeriod` (obrig.), `endPeriod` (obrig., até 24 meses), `categoryIds?` (até 100 UUIDs), `personScope?` (`admin\|all\|UUID`) | Retorna `periods`, `summary`, `categories` e `availableCategories`. |

Entradas fora do contrato (período inválido, `endPeriod < startPeriod`, mais de 24 meses ou mais de
100 categorias) respondem `400 validation_error`.

## Verificação

```bash
pnpm test
pnpm test:e2e apps/web/e2e/report-period-selector.spec.ts
```

Os testes em `packages/domain/src/category-trends.test.ts`,
`apps/api/src/services/category-trends.service.test.ts` e
`apps/web/src/features/category-trends/category-trends.presentation.test.ts` cobrem lookback,
consolidação de subcategorias, estornos, médias e ordenação; o E2E verifica o seletor de intervalo
de até 24 meses e a persistência dos filtros na URL.
