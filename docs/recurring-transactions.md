# Lançamentos recorrentes

Receitas e despesas recorrentes são regras expandidas pelo domínio no período consultado. Não há uma
lista finita de lançamentos criada antecipadamente. A frequência pode ser semanal, quinzenal (a cada
14 dias, `biweekly`), mensal, bimestral, trimestral, semestral ou anual. `recurrenceEndDate` é um
prazo opcional e inclusivo: `null` mantém a recorrência sem prazo final.

## Série, versões e ocorrências

- A série mantém a identidade da recorrência ao longo das alterações.
- Cada versão guarda os dados e a vigência de uma regra. Seu limite interno `endDate` é independente
  do prazo informado pelo usuário em `recurrenceEndDate`; a expansão respeita o menor dos dois.
- O prazo é comparado com o vencimento da ocorrência, ou com a data dela quando não há vencimento:
  um boleto do dia 20 que vence no dia 5 ainda ocorre em março com prazo em 05/03.
- Estados de baixa e exceções ficam vinculados à ocorrência, sem alterar os próximos valores.
- A competência e a referência são nominais. O vencimento ajustado segue as
  [regras de vencimento](due-date-rules.md), e o movimento de caixa segue a
  [data e o valor efetivos da baixa](settlements.md).

Os formulários mantêm referência, frequência e prazo final. O prazo também pode ser definido por
quantidade de ocorrências: o domínio converte "N ocorrências a partir da data do lançamento" na data
final inclusiva, considerando a âncora da série e o vencimento, e só `recurrenceEndDate` é gravado.
A quantidade não é persistida; pular uma ocorrência depois não estende o prazo. Quando nenhuma data
mantém exatamente N ocorrências, como em despesas semanais que compartilham o vencimento mensal, a
API retorna `endDate: null` e a data deve ser escolhida no calendário. Calendários individuais, agendamento
por enésimo dia útil e `/transactions/recurrence-preview` foram retirados; o calendário compartilhado
é configurado em Ajustes. A migration `0015` remove `recurrence_schedule` sem converter suas
configurações em novas regras.

## Edição e ações datadas

Os escopos de edição são `single` (ocorrência selecionada), `future` e `series`. Alterações na data de referência ou na
frequência usam “Esta e as próximas”, inclusive quando a série já tem edições isoladas. Ocorrências
anteriores mantêm datas, valores e baixas. As referências pendentes a partir da ocorrência
selecionada são recalculadas e seus estados antigos removidos; limites de pausa ou encerramento
agendados continuam respeitados.

A nova referência deve ser posterior à ocorrência anterior. Para antecipar o dia, o limite entre
versões também é antecipado, evitando perder a ocorrência do mês. Mudanças financeiras em
ocorrências confirmadas exigem desfazer a baixa antes da edição.

As ações `pause`, `resume`, `skip` e `stop` recebem uma data de ocorrência. Pausar e encerrar
preservam o histórico anterior à data informada. Pular remove somente a ocorrência selecionada da
projeção. Séries encerradas continuam disponíveis para consulta.

## Transferências recorrentes

Uma transferência entre contas pode se repetir com as mesmas frequências e o mesmo prazo final
opcional das demais recorrências; transferências não podem ser parceladas. Cada ocorrência é
projetada como as duas pernas de uma transferência avulsa: a saída, negativa, na conta de origem e
a entrada, positiva, na de destino. Na lista de lançamentos as duas aparecem como uma entrada só;
filtrada por uma conta, aparece a perna dessa conta com sinal.

- Nenhuma ocorrência é efetivada automaticamente. Ela move dinheiro somente quando confirmada
  em `PATCH /transactions/recurring-occurrences/settlement`, com trava da conta de origem e a
  mesma verificação de saldo de uma transferência avulsa (`400 INSUFFICIENT_TRANSFER_BALANCE`),
  dispensada quando a conta de origem
  [permite saldo negativo](transfers.md#permitir-saldo-negativo).
- A baixa sempre usa o valor previsto e as contas da série: valor diferente ou outra conta
  respondem `400 SETTLEMENT_UNSUPPORTED`. Para mudar o valor ou as contas, edite a série.
- Contas de origem e destino são campos financeiros: alterá-las em um período com ocorrência
  confirmada exige desfazer a baixa antes (`SETTLEMENT_REQUIRES_UNDO`).
- Uma ocorrência efetivada produz nos resumos das contas o mesmo resultado de uma transferência
  avulsa equivalente; transferências continuam fora de receitas, despesas, orçamentos e
  distribuição financeira.
- Excluir uma das contas remove a série, como já acontece com as transferências avulsas entre
  ela e outras contas. A confirmação de exclusão avisa disso; para preservar o histórico, inative
  a conta.

## Contratos e responsabilidades

| Método e rota | Responsabilidade |
| --- | --- |
| `GET /recurring-transactions/report?type=expense` | Relatório por série de despesas ou receitas (`type=income`, padrão `expense`), situação atual, próxima ocorrência e projeções mensais calculadas a partir do mês atual no Brasil. |
| `GET /transactions/recurrence-end-date?startDate=2026-11-15&frequency=monthly&occurrenceCount=12` | Data final que mantém de 2 a 360 ocorrências; aceita `anchorDate` e `dueDate`. |
| `GET /transactions/recurring-rules/{id}/occurrence?occurrenceDate=2026-10-12` | Dados completos da ocorrência para edição. |
| `PUT /transactions/recurring-rules/{id}` | Edição com `scope` e `occurrenceDate` na query; campos completos conforme OpenAPI. |
| `POST /transactions/recurring-rules/{id}/actions` | Ação datada com `action` e `occurrenceDate` no corpo. |
| `PATCH /transactions/recurring-rules/{id}/status` | Compatibilidade com a alteração de status; aceita `occurrenceDate` e usa o dia atual quando omitida. |
| `GET /recurring-expenses` | Widget mensal de despesas recorrentes. |
| `GET /recurring-expenses/report` | Relatório anterior de despesas, ainda disponível na API. |

As rotas exigem sessão autenticada e isolamento por usuário. O OpenAPI define os schemas completos.
As ações antigas em `/recurring-expenses/{id}/occurrences/{purchaseDate}` também permanecem
disponíveis; a nova página usa os comandos de `/transactions/recurring-rules`.

Na web, `/reports/recurring-transactions` reúne as abas de despesas e receitas. O endereço antigo
`/reports/recurring-expenses` redireciona preservando os filtros reconhecidos. Situação, meio de
pagamento e busca são filtros locais da página, preservados na URL; o endpoint do novo relatório
recebe apenas `type` (`expense` ou `income`) e usa o mês atual como período de referência.

`recurring-transactions` concentra o relatório unificado e as transições de séries. A feature
`recurring-expenses` mantém o widget e os contratos anteriores, além de funções de expansão
reutilizadas. A coexistência não significa que receitas usem o relatório antigo de despesas.

## Verificação

Execute `pnpm test` e `pnpm test:recurring:integration`. Mudanças que afetem baixas, vencimentos ou
caixa também exigem `pnpm test:settlements:integration`; mudanças de etiquetas ou categorias exigem
as integrações correspondentes. Consulte os requisitos em
[CONTRIBUTING.md](../CONTRIBUTING.md#testes-de-integração).

Execute também `pnpm test:financial-integrity:integration`, que compara uma transferência
recorrente efetivada com a transferência avulsa equivalente. Na interface, crie uma receita e uma
despesa recorrentes, confirme o prazo inclusivo e teste
edição futura, pausa, retomada, salto e encerramento sem alterar o histórico já confirmado.
