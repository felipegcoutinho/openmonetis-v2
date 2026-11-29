# Anexos e storage S3

O OpenMonetis aceita anexos (comprovantes, notas fiscais e imagens) vinculados a lançamentos e
anotações quando um bucket S3 privado está configurado. Os arquivos são enviados diretamente do
navegador ao storage por URL assinada e validados pela API antes de serem promovidos para uso
definitivo.

Para a configuração das variáveis `S3_*` e da política de CORS do bucket, veja
[variáveis de ambiente](environment-variables.md#armazenamento-de-anexos) e
[guia de produção](production-deployment.md#storage-privado-e-cors-dos-anexos).

## Limites e segurança do conteúdo

As regras de validação vivem em `packages/domain/src/attachments.ts`:

- **MIME permitidos:** `application/pdf`, `image/jpeg`, `image/png` e `image/webp`.
- **Tamanho máximo:** `50 MiB` (`52.428.800` bytes), inteiro positivo.
- **Nome do arquivo:** normalizado (NFC, sem caracteres de controle ou bidi, `/` e `\` substituídos
  por `_`, limitado a 255 caracteres, com fallback para `attachment`).
- **Assinatura binária (magic bytes):** após o upload, a API inspeciona os primeiros `1024` bytes do
  objeto no S3 (com `If-Match` no ETag) e confirma a assinatura real do formato (`%PDF-`, JPEG, PNG
  ou `RIFF...WEBP`), além de tamanho e `Content-Type` idênticos ao declarado no preparo.

## Ciclo de vida do upload (`pending/` → `attachments/` → `deleting/`)

1. **Preparo (`prepare`):** a API verifica se o storage está ativo (`503 attachment_storage_unavailable`),
   valida ownership do lançamento ou anotação (anotações arquivadas respondem
   `400 archived_note_read_only`), cria o registro com `file_key = pending/{uploadId}` e devolve uma
   URL S3 assinada para `PUT` válida por **5 minutos** (`300 s`), fixando `Content-Length` e
   `Content-Type`.
2. **Envio direto:** o navegador faz `PUT` direto no storage usando `uploadUrl`.
3. **Confirmação (`confirm`):** a API inspeciona o objeto em `pending/{uploadId}`. Se falhar tamanho,
   MIME ou assinatura (`400 attachment_validation_failed` ou `400 invalid_attachment_content`), o
   objeto é marcado para remoção e apagado. Se passar, a API copia atomicamente o objeto com
   `CopySourceIfMatch` para `attachments/{uploadId}` (evitando troca entre inspeção e promoção),
   promove o registro no banco com trava `FOR UPDATE`, cria o vínculo em `transaction_attachments`
   ou `note_attachments` e remove o objeto temporário `pending/`.
   - A confirmação é idempotente e permite vincular um anexo já promovido a outro lançamento do
     mesmo usuário (como parcelas ou transferências).
4. **Download:** `GET /attachments/{id}/download-url` gera uma URL assinada válida por **5 minutos**
   com `Cache-Control: private, no-store` e `Content-Disposition` (`inline` ou `attachment`,
   sanitizado em RFC 5987). Apenas anexos promovidos (`attachments/{id}`) podem ser baixados.
5. **Desvinculação e limpeza (tombstones):** ao desvincular de um lançamento ou anotação, se não
   restarem vínculos em nenhuma das duas tabelas, o anexo muda para `deleting/...`, o objeto é
   removido do S3 e só então o registro é apagado do banco. Tombstones pendentes e uploads
   `pending/` abandonados há mais de 24 horas são limpos oportunisticamente em listagens, preparos e
   operações de exclusão/reset.

## Contrato HTTP

Todas as rotas exigem sessão autenticada, filtram por usuário e respondem `{ data, error: null }`.

| Rota | Uso |
| --- | --- |
| `GET /attachments?period=YYYY-MM` | Lista paginada dos anexos de lançamentos no período (`q`, `kind: image\|pdf`, `personId`, `page`, `pageSize: 20\|40\|80`) com contadores e facetas por pessoa. |
| `POST /attachments/prepare` | Prepara upload para um lançamento (`transactionId`, `fileName`, `fileSize`, `mimeType`). |
| `POST /attachments/confirm` | Valida conteúdo no S3, promove o arquivo e vincula ao lançamento (`uploadId`, `transactionId`). |
| `GET /attachments/transaction/{transactionId}` | Lista anexos de um lançamento. |
| `DELETE /attachments/transaction/{transactionId}/{attachmentId}` | Desvincula de um lançamento e remove do S3 se ficar órfão. |
| `GET /attachments/note/{noteId}` | Lista anexos de uma anotação. |
| `POST /attachments/note/{noteId}/prepare` | Prepara upload para uma anotação ativa. |
| `POST /attachments/note/{noteId}/confirm` | Valida e vincula o anexo à anotação (`uploadId`). |
| `DELETE /attachments/note/{noteId}/{attachmentId}` | Desvincula de uma anotação ativa e remove do S3 se ficar órfão. |
| `GET /attachments/{id}/download-url?disposition=inline\|attachment` | Gera URL temporária de leitura ou download. |
| `DELETE /attachments/{id}` | Remove todos os vínculos e apaga o anexo do S3 e do banco. |

As tabelas `attachments` e `transaction_attachments` vêm de `0000_initial_schema`; `note_attachments`
foi adicionada em `0034_note_attachments`. Em produção, `S3_ENDPOINT` personalizado exige `https:`.

## Verificação

```bash
pnpm test
pnpm test:storage:integration
```

A suíte unitária cobre whitelist, assinatura binária, falhas de cópia/banco e limpeza. A integração
contra S3Mock (`apps/api/src/storage.integration.test.ts`) testa o protocolo completo de URLs
assinadas, promoção condicional, isolamento entre usuários e remoção de órfãos; para um provedor
real com verificação de CORS, consulte [Testes — Storage no provedor real](testing.md#storage-no-provedor-real).
