# Autenticação mobile, `/api/v1/*` e `Idempotency-Key`

Este documento descreve o protocolo HTTP usado por clientes móveis nativos do OpenMonetis (como o aplicativo Android) para conectar a uma instância self-hosted, autenticar sessões revogáveis e reenviar mutações com segurança em redes instáveis.

## Roteamento público

Na topologia de produção (atrás do servidor web HTTPS), os clientes nativos usam a mesma origem pública sem alteração de proxy reverso:

- `GET /api/health` — saúde e versão da instância (para checagem de compatibilidade);
- `/api/auth/*` — endpoints do Better Auth e troca de pareamento mobile (`/api/auth/mobile/pair/exchange`);
- `/api/inbox` e `/api/inbox/batch` — captura em background via `device-token` (`opm_...`), conforme [contrato do Companion](companion-api.md);
- `/api/v1/*` — prefixo público versionado que encaminha para todas as rotas financeiras da API (mantendo `/api-proxy/*` para o cliente web). Scripts e agentes usam o mesmo prefixo com [tokens de API](api-tokens.md) (`opma_...`), que abrem só parte dessas rotas.

## Sessões Bearer (Better Auth)

O Better Auth tem o plugin `bearer({ requireSignature: true })` habilitado em `apps/api/src/auth.ts`:

- Clientes nativos autenticam via `Authorization: Bearer <token-assinado>` em `/api/v1/*` e `/api/auth/*`.
- Tokens sem assinatura HMAC válida são rejeitados.
- Para preservar o isolamento `HttpOnly` das sessões de navegador, o header `set-auth-token` é removido automaticamente de respostas para requisições com cabeçalhos de browser (`Origin`, `Sec-Fetch-*`).
- O security scheme `sessionBearer` é publicado no `/openapi.json`.

## Pareamento por QR Code (uso único)

Permite autenticar o celular em contas que usam e-mail/senha, Google OAuth ou Passkey:

1. **Geração (sessão web autenticada):** `POST /mobile-pairing` (ou `/api-proxy/mobile-pairing`) recebe `{ "deviceName": "Pixel 8" }` e retorna uma única vez um código `opmp_...` (256 bits de aleatoriedade, validade de **5 minutos**, limite de 5 códigos pendentes por usuário, persistido apenas como digest HMAC-SHA-256).
   - O cliente web gera localmente o QR Code com o payload:
     ```text
     openmonetis://mobile/pair?v=1&server=https%3A%2F%2Ffinancas.exemplo.com&code=opmp_<codigo>
     ```
2. **Acompanhamento:** `GET /mobile-pairing/{id}` retorna o estado (`pending`, `consumed` ou `expired`) sem expor o segredo.
3. **Troca pelo celular:** `POST /api/auth/mobile/pair/exchange` recebe `{ "code": "opmp_...", "deviceName"?: "..." }`, consome o código atomicamente (uso único), cria uma sessão Better Auth e retorna `{ sessionToken, expiresAt, user: { name, email, image } }` (sem `userId`).
4. **Gestão e revogação:** `GET /mobile-pairing/sessions` lista sessões pareadas ativas e `DELETE /mobile-pairing/sessions/{id}` encerra imediatamente o acesso do aparelho.

### Na interface web

O pareamento fica em **Ajustes > Integrações**, no cartão do aplicativo Android. Ao gerar um código,
a tela mostra o QR Code, o código `opmp_...` para copiar e a validade de 5 minutos para um único
uso, e acompanha o estado até o celular concluir a troca ou o código expirar. Os aparelhos pareados
aparecem na mesma tela, e cada um pode ser desconectado.

A captura de notificações é ativada no próprio aplicativo, em **Menu › Companion**: ele cria a
credencial `opm_...` com a sessão do usuário, sem QR Code. O QR Code do Companion gerado na web, em
**Uso o Companion avulso**, serve apenas ao aplicativo Companion separado.

Um celular não consegue escanear a própria tela. Por isso, em telas pequenas, a página também
oferece o botão **Abrir no app neste celular**, que abre o mesmo link `openmonetis://mobile/pair`
do QR Code direto no aplicativo instalado. Em telas maiores o botão fica oculto e o QR Code é o
caminho principal.

## Idempotência (`Idempotency-Key`)

Para evitar duplicação de lançamentos em reenvios de fila offline:

- `POST /transactions` e `POST /inbox/{id}/confirm` aceitam o header opcional `Idempotency-Key` (`8` a `128` caracteres em `[A-Za-z0-9._:-]`).
- A chave tem escopo por `(userId, endpoint, key)` e validade de **72 horas** (tabela `idempotency_keys`, migration `0044_mobile_auth_and_idempotency`).
- Repetição com o mesmo payload retorna a resposta original com o header `Idempotency-Replayed: true`.
- Reuso da mesma chave com payload diferente retorna HTTP `409` (`idempotency_key_conflict`); formato inválido retorna HTTP `400` (`invalid_idempotency_key`).
