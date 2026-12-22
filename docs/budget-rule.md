# Regra 50/30/20

A página **Finanças → Regra 50/30/20** (`/budget-rule`) e o widget correspondente no
[Painel mensal](dashboard.md) acompanham o equilíbrio da receita líquida do mês entre três pilares:

- **Essenciais (`needs`, padrão 50%):** despesas indispensáveis do mês (moradia, contas básicas,
  mercado, saúde, transporte, educação). O objetivo é manter abaixo do limite configurado.
- **Desejos (`wants`, padrão 30%):** estilo de vida e escolhas opcionais (restaurantes, delivery,
  assinaturas, lazer, viagens, compras). O objetivo é manter abaixo do limite configurado.
- **Poupança (`savings`, padrão 20%):** aportes, transferências para reservas/investimentos e
  quitação de dívidas **marcados explicitamente como Poupança**. O objetivo é atingir ou superar a
  meta configurada.

## Marcação opcional e sugestões

- A classificação (`budgetBucket`: `needs`, `wants`, `savings` ou `null`) é **opcional** e de
  escolha única por lançamento (independente das etiquetas livres `tags`).
- Pode ser atribuída apenas a lançamentos em que a **pessoa administradora** participa (despesas
  comuns, parcelamentos, regras recorrentes e transferências). Receitas compõem a base de 100% e
  não recebem classificação; lançamentos exclusivos de pessoas externas não entram na regra.
- Estornos (`refund`) herdam a classificação da despesa original para reduzir o valor do respectivo
  pilar.
- A interface exibe **sugestões não obrigatórias** baseadas no nome da categoria ou no tipo da conta
  de destino (`savings`/`investment`), sem persistir nenhum valor sem ação da pessoa usuária.
- A página exclusiva oferece triagem rápida em um clique para classificar ou limpar lançamentos
  elegíveis (em compras parceladas, a marcação é aplicada automaticamente a todas as parcelas da
  série; em transferências, às duas pernas; em recorrências, à versão da regra), além de
  personalização dos percentuais alvo (modelos prontos ou customização somando 100%).

## Regras de cálculo

A lógica pura vive em `packages/domain/src/budget-rule.ts` usando aritmética exata em centavos:

- **Base (100%):** receitas líquidas da **pessoa administradora** no período selecionado,
  respeitando sua fatia em rateios (`transaction_splits`) e a exclusão de contas
  `excludeFromBalance`.
- **Modos:** `actual` (lançamentos, ocorrências confirmadas e, no cartão, as que já chegaram à data
  da compra) e `forecast` (inclui
  recorrências previstas e parcelas pendentes de acordos de dívidas ainda não registradas como
  despesa).
- **Transferências:** apenas a perna de saída é considerada, e somente quando classificada;
  transferências sem marcação não entram em **Despesas sem marcação**.
- **Saldo não alocado:** receita menos todos os pilares classificados menos despesas sem marcação.
  Fica exibido separadamente e **não** é somado automaticamente em **Poupança**.
- **Histórico:** série dos últimos meses (padrão 6 meses) com totais e percentuais por pilar.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por `userId`, enviam `Cache-Control: private,
no-store` e respondem `{ data, error: null }`.

| Rota | Responsabilidade |
| --- | --- |
| `GET /budget-rule?period=YYYY-MM&mode=actual\|forecast` | Resumo dos 3 pilares, lançamentos do mês e histórico mensal da pessoa administradora. |
| `GET /budget-rule/settings` | Proporção alvo do usuário (padrão `50/30/20`). |
| `PUT /budget-rule/settings` | Atualiza os percentuais inteiros (`0..100`, soma `100`). |
| `PATCH /budget-rule/classify` | Classifica ou limpa um lançamento ou regra recorrente (`transaction` ou `recurringRule`). |
| `PATCH /transactions/bulk/budget-bucket` | Classifica ou limpa múltiplos lançamentos em lote. |
| `GET /transactions?budgetBucket=...` | Filtra lançamentos (e exportações) por pilar (`needs`, `wants`, `savings`) ou `unclassified`. |

A migration incremental `0043_budget_rule` cria o enum `budget_bucket`, a tabela
`budget_rule_settings` e a coluna opcional `budget_bucket` em `transactions` e
`recurring_transaction_rules`.

## Verificação

```bash
pnpm check
pnpm test
```
