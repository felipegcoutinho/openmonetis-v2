# Anotações, listas e tarefas

A tela **Anotações** (`/notes`) organiza lembretes financeiros em três formatos — texto livre, lista
de verificação e tarefa com prazo — com suporte a anexos, arquivamento e integração com o
[calendário](calendar.md) e o painel [Precisa de atenção](dashboard.md#painel-precisa-de-atenção).

## Tipos e limites

A validação de domínio vive em `packages/domain/src/notes.ts`. O campo `kind` é definido na criação
e **não pode ser alterado** em edições (`400 note_kind_mismatch`):

- **`text`:** nota em texto livre com `content` obrigatório (`1`–`5.000` caracteres); `dueDate` é
  `null` e `items` é vazio.
- **`checklist`:** lista com `1` a `100` itens (`noteItemsMaximumCount = 100`), cada item com até
  `300` caracteres (normalizado em linha única). Na leitura, os itens são ordenados por pendentes
  primeiro e depois por `position`, acompanhados de `totalItemCount`, `completedItemCount` e
  `completionPercentage`. Em `PUT /notes/{id}`, informar os `id` existentes preserva a identidade
  dos itens durante reordenação e edição.
- **`task`:** tarefa com `dueDate` obrigatório (`YYYY-MM-DD`), `content` opcional e estado
  `isCompleted` (iniciado como `false` e alternável via `PATCH /notes/{id}/completion` ou `PUT`).

Em todos os tipos, `title` é obrigatório, normalizado em linha única e limitado a `120` caracteres.
O campo `attachmentCount` conta apenas anexos finalizados vinculados em `note_attachments`.

## Arquivamento e concorrência otimista

- **Arquivada = somente leitura:** `PATCH /notes/{id}/archive` arquiva (`isArchived: true`) ou
  restaura (`false`). Enquanto arquivada, qualquer edição de conteúdo, conclusão de tarefa, marcação
  de item de lista ou preparo/confirmação/desvinculação de [anexos](attachments.md) responde
  `400 archived_note_read_only`. A leitura, restauração e exclusão permanente continuam liberadas.
- **Exclusão (`DELETE /notes/{id}?expectedVersion=N`):** funciona para notas ativas ou arquivadas,
  remove em cascata `note_items` e `note_attachments` e aciona limpeza de anexos órfãos no S3.
- **Versionamento (`version`):** cada nota começa na versão `1` e incrementa em toda alteração
  efetiva (`PUT`, `archive`, `completion`, `items/{itemId}`). `PUT` e `DELETE` exigem
  `expectedVersion`; conflitos concorrentes em qualquer mutação respondem
  `409 note_version_conflict`.

## Integração com outras áreas

- **Calendário (`GET /calendar`):** exibe todas as tarefas (`kind = "task"`) **ativas** com
  `dueDate` dentro do mês consultado — tanto pendentes quanto concluídas.
- **Painel Precisa de atenção (`GET /dashboard/attention`):** lista tarefas ativas e **pendentes**
  com `dueDate <= hoje + 7 dias` (incluindo atrasadas de meses anteriores).
- **Notificações:** usa a mesma consulta de lembretes de tarefas ativas e pendentes conforme a
  preferência `notificationDueSoonDays` do usuário.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /notes` | Lista paginada (`status: active\|archived\|all`, `kind`, `q` em título/conteúdo/itens, `limit` 1–100, `offset`) ordenada por `updated_at DESC`. |
| `POST /notes` | Cria uma nota (`kind: "text" \| "checklist" \| "task"`). |
| `GET /notes/{id}` | Detalhe da nota com itens ordenados, progresso, `attachmentCount` e `version`. |
| `PUT /notes/{id}` | Substitui título, conteúdo/itens/prazo de uma nota ativa exigindo `expectedVersion`. |
| `PATCH /notes/{id}/archive` | Arquiva ou restaura (`{ isArchived }`). |
| `PATCH /notes/{id}/completion` | Marca ou desmarca conclusão de uma tarefa ativa (`{ isCompleted }`). |
| `PATCH /notes/{noteId}/items/{itemId}` | Marca ou desmarca um item de uma lista ativa (`{ isCompleted }`). |
| `DELETE /notes/{id}?expectedVersion=N` | Exclui permanentemente a nota e limpa anexos órfãos. |

Erros de regra respondem `400` (`invalid_note_title`, `invalid_note_content`,
`invalid_note_due_date`, `invalid_note_items`, `note_kind_mismatch`, `archived_note_read_only`),
`404` (`note_not_found`, `note_item_not_found`) e `409` (`note_version_conflict`).

As tabelas `notes` e `note_items` vêm da migration `0000_initial_schema`; o tipo `task` (`due_date`
e `is_completed`) foi adicionado em `0002_fluffy_lockheed`, e `note_attachments` em
`0034_note_attachments`.

## Verificação

```bash
pnpm test
pnpm test:ownership:integration
pnpm test:storage:integration
```

Os testes em `packages/domain/src/notes.test.ts` e `apps/api/src/services/notes.service.test.ts`
cobrem limites, reordenação de itens, bloqueio de notas arquivadas e conflitos de versão; as
integrações de ownership e storage verificam isolamento entre usuários, anexos em notas e limpeza
de órfãos ao excluir.
