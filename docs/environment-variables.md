# Variáveis de ambiente

O arquivo `.env` configura o desenvolvimento local e a implantação com Docker Compose. Crie-o a
partir do exemplo:

```bash
cp .env.example .env
```

Não envie o `.env` ao repositório. Os valores de segredo presentes no exemplo servem somente para
desenvolvimento. Em produção, siga o [guia de implantação](production-deployment.md), incluindo a
fixação de versão. Para configuração manual, gere a senha
do PostgreSQL com `openssl rand -hex 32` e os demais segredos com `openssl rand -base64 48`.

## Docker Compose

| Variável | Descrição |
| --- | --- |
| `OPENMONETIS_PROJECT_NAME` | Nome do projeto Compose e prefixo dos recursos criados. |
| `OPENMONETIS_VERSION` | Versão das imagens oficiais, alinhada à tag do checkout (`0.21.0` com `v0.21.0`, ou `0.22.0-beta.1` com `v0.22.0-beta.1`). Os instaladores gravam a versão instalada; para escolher uma versão publicada, defina a variável antes de executá-los (ou use `OPENMONETIS_CHANNEL=beta` para a pré-release mais recente). Evite tags flutuantes (`latest` e `beta`) no `.env`. |
| `APP_PORT` | Porta do host que publica o cliente web. Ao alterá-la, ajuste também as URLs públicas. |
| `COMPOSE_PROFILES` | Profiles opcionais do Compose ativados por padrão (por exemplo `ai`, para subir o serviço `openmonetis-ai` sem passar `--profile ai`). |

## PostgreSQL

| Variável | Descrição |
| --- | --- |
| `POSTGRES_DB` | Nome do banco criado pelo container PostgreSQL. |
| `POSTGRES_USER` | Usuário do PostgreSQL. |
| `POSTGRES_PASSWORD` | Senha do PostgreSQL. Use um valor forte em produção. |
| `DB_HOST_PORT` | Porta local do PostgreSQL, vinculada somente a `127.0.0.1`. |
| `EXTERNAL_DATABASE_URL` | Conexão opcional com um PostgreSQL externo, usada tanto por processos locais quanto pelos containers. |

Sem `EXTERNAL_DATABASE_URL`, a conexão é montada automaticamente com as variáveis acima. Processos
locais usam `localhost:DB_HOST_PORT`; containers recebem `db:5432`. Assim, usuário, senha e nome do
banco são declarados uma única vez.

As antigas entradas `DATABASE_URL` e `DOCKER_DATABASE_URL` podem ser removidas do `.env`; elas não
são mais necessárias no fluxo fornecido pelo Compose. O Compose gera `DATABASE_URL` para os
containers a partir de `EXTERNAL_DATABASE_URL` ou das credenciais locais. Se executar os processos
diretamente com `NODE_ENV=production`, `DATABASE_URL` é obrigatória; `EXTERNAL_DATABASE_URL` sozinha
não a substitui nesse modo.

### Pool e limites de consultas

Estas variáveis são lidas pelos processos que usam o client de `@openmonetis/db`, como a API e o
worker diário. Os limites são por processo, não por instalação.

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `DB_POOL_MAX` | `10` | Máximo de conexões no pool de cada processo. |
| `DB_CONNECTION_TIMEOUT_MS` | `5000` | Tempo máximo, em milissegundos, para obter uma conexão. |
| `DB_IDLE_TIMEOUT_MS` | `30000` | Tempo ocioso, em milissegundos, antes de remover uma conexão do pool. |
| `DB_STATEMENT_TIMEOUT_MS` | `15000` | Limite de execução de cada comando SQL, em milissegundos. |

Valores definidos devem ser inteiros positivos; valores inválidos impedem a inicialização do client.
O migrator usa a configuração própria do Drizzle Kit, não esse pool.

## URLs da aplicação

| Variável | Descrição |
| --- | --- |
| `OPENMONETIS_URL` | URL pública principal e entrada aceita pelos scripts de instalação. Em edição manual, mantenha as três URLs abaixo alinhadas com ela. |
| `BETTER_AUTH_URL` | URL pública usada pelos endpoints de autenticação. |
| `WEB_URL` | Origem do cliente web, usada também por passkeys. |
| `CORS_ORIGIN` | Origens permitidas pela API, separadas por vírgula quando houver mais de uma. |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Origens adicionais confiáveis para autenticação, separadas por vírgula. Pode ficar vazia. |

Em produção, use a origem HTTPS final, sem caminho, por exemplo
`https://financas.exemplo.com`. Como a autenticação passa pelo proxy web, normalmente
`OPENMONETIS_URL`, `BETTER_AUTH_URL`, `WEB_URL` e `CORS_ORIGIN` têm o mesmo valor.

## Autenticação e integrações entre pessoas

| Variável | Descrição |
| --- | --- |
| `BETTER_AUTH_SECRET` | Assina e protege dados da autenticação. Deve ser exclusivo da instalação. |
| `DEVICE_TOKEN_SECRET` | Protege os tokens do Companion Android, os [tokens de API](api-tokens.md) e as [conexões MCP](mcp.md). Alterá-lo invalida as credenciais existentes. |
| `PERSON_CONNECTION_SECRET` | Protege os tokens das conexões entre pessoas. Deve ser diferente dos demais segredos. |
| `AUTH_SESSION_EXPIRES_IN_DAYS` | Quantidade de dias até a expiração da sessão (padrão `30`). Deve ser um inteiro positivo; valor inválido usa o padrão. |
| `AUTH_SESSION_UPDATE_AGE_HOURS` | Intervalo, em horas, para renovação da sessão (padrão `24`). Deve ser um inteiro positivo; valor inválido usa o padrão. |
| `DISABLE_SIGNUP` | `true` bloqueia a criação de usuários por senha e Google. O padrão é `false`. Login de contas existentes continua disponível. Aceita apenas `true` ou `false`; valores inválidos impedem a inicialização. |

Nunca reutilize a senha do PostgreSQL ou o mesmo segredo nessas três variáveis.

`DISABLE_SIGNUP` é lida pela API na inicialização; a web consulta sua disponibilidade em tempo de
execução. Depois de alterá-la, recrie a API com `docker compose up -d --no-deps --force-recreate api`.
No desenvolvimento local, reinicie o processo da API. Não é necessário recompilar a web.
Consulte o procedimento de primeiro acesso no [guia de produção](production-deployment.md#primeiro-usuário-e-fechamento-do-cadastro).

## Armazenamento de anexos

| Variável | Descrição |
| --- | --- |
| `S3_BUCKET` | Nome do bucket de anexos. |
| `S3_ACCESS_KEY_ID` | Identificador da credencial S3. |
| `S3_SECRET_ACCESS_KEY` | Segredo da credencial S3. |
| `S3_ENDPOINT` | Endpoint de um serviço compatível com S3. Deixe vazio para AWS S3; em produção, endpoints personalizados devem usar HTTPS. |
| `S3_REGION` | Região do bucket, como `us-east-1` ou `sa-east-1`. |

`S3_BUCKET`, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` devem ser configuradas juntas. Se todas
ficarem vazias, o recurso de anexos permanece desabilitado. O servidor web também lê `S3_BUCKET`,
`S3_ENDPOINT` e `S3_REGION` para liberar a origem do storage na política CSP de upload/download.

O upload ocorre diretamente do navegador para o storage por URL assinada. Configure também o CORS
do bucket para a origem web e o método `PUT`; `CORS_ORIGIN` não configura o storage. Consulte o
[fluxo e exemplo de configuração](production-deployment.md#storage-privado-e-cors-dos-anexos).

## Google OAuth

| Variável | Descrição |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client ID criado no Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Client secret correspondente. |

Configure as duas variáveis juntas ou deixe ambas vazias. O callback autorizado deve ser
`<WEB_URL>/api/auth/callback/google`.

## Logo.dev

| Variável | Descrição |
| --- | --- |
| `LOGO_DEV_PUBLISHABLE_KEY` | Chave pública usada para carregar imagens do CDN da Logo.dev. |
| `LOGO_DEV_SECRET_KEY` | Chave secreta usada pela API para pesquisar estabelecimentos. |

Configure as duas variáveis para habilitar completamente a busca e a exibição de logos. Se não usar
a integração, deixe ambas vazias.

## E-mail (Resend)

| Variável | Descrição |
| --- | --- |
| `RESEND_API_KEY` | Chave da API do Resend usada para enviar o extrato das pessoas por e-mail. |
| `EMAIL_FROM` | Remetente, como `OpenMonetis <extratos@seudominio.com>`, em um domínio verificado no Resend. |
| `EMAIL_ASSETS_DIR` | Pasta com `logos/` e `icon-192.png` embutidos no e-mail. A imagem Docker já define; em desenvolvimento usa `apps/web/public`. |

`RESEND_API_KEY` e `EMAIL_FROM` são opcionais e andam juntas: com `RESEND_API_KEY` preenchida, a API
não inicia sem um `EMAIL_FROM` válido. Sem elas, o botão **Enviar por e-mail** do extrato fica
desativado com uma explicação. As respostas da pessoa vão para o e-mail do dono da conta
(`Reply-To`). Veja [extrato da pessoa](person-reports.md).

## Assistente de IA

| Variável | Serviço | Descrição |
| --- | --- | --- |
| `AI_ENABLED` | API | `true` habilita o assistente de IA (diagnóstico e chat). O padrão é `false`. Aceita apenas `true` ou `false`. |
| `AI_SERVICE_URL` | API | Endereço interno do serviço `openmonetis-ai`. No Compose, `http://ai:7003`; localmente, `http://localhost:7003`. |
| `AI_SERVICE_SECRET` | API e `ai` | Segredo compartilhado que autentica a API no serviço de IA. Obrigatório quando `AI_ENABLED=true`. |
| `AI_HOME_SECRET` | API | Deriva o identificador opaco da pasta de login de cada pessoa. Alterá-lo desvincula todos os logins existentes. |
| `AI_HOMES_DIR` | `ai` | Pasta dos logins das assinaturas. No container, `/data/homes` (volume `OMv2_ai_homes`); em desenvolvimento, `apps/ai/.ai-homes/`. |
| `AI_TOOLS_DIR` | `ai` | Pasta das versões das CLIs instaladas por quem administra. No container, `/data/tools` (volume `OMv2_ai_tools`); em desenvolvimento, `apps/ai/.ai-tools/`. |
| `AI_PORT` | `ai` | Porta interna do serviço. O padrão é `7003`. |
| `CLAUDE_BIN`, `CODEX_BIN`, `ANTIGRAVITY_BIN` | `ai` | Caminho opcional das CLIs da imagem quando não estão no `PATH` (padrões `claude`, `codex` e `agy`). Versões instaladas em Ajustes têm prioridade. |

O serviço `ai` só sobe com `docker compose --profile ai up -d`. Use segredos exclusivos, diferentes
dos demais. Consulte o [assistente de IA](ai-diagnoses.md) para o fluxo completo.

## Servidor MCP

| Variável | Descrição |
| --- | --- |
| `MCP_ENABLED` | `true` habilita o servidor MCP de leitura em `/api/v1/mcp` e as rotas OAuth dele. O padrão é `false`, e todas respondem `404`. Aceita apenas `true` ou `false`. |

O acesso usa conexões OAuth ou os [tokens de API](api-tokens.md) de cada pessoa; não há segredo
adicional. Os endereços anunciados aos assistentes vêm de `WEB_URL` e `BETTER_AUTH_URL`, que precisam
ser os públicos. Consulte o [servidor MCP](mcp.md).

## Rate limit da API

As rotas de mutação da API (`POST`, `PUT`, `PATCH`, `DELETE`) aplicam limites por usuário ou token
de dispositivo (teto global de `120 req/min` mais tetos específicos por recurso) e retornam HTTP
`429` com cabeçalho `Retry-After` quando excedidos. Requisições `GET` não passam por esse
middleware. As escritas feitas com [tokens de API](api-tokens.md) têm os mesmos tetos, em uma contagem
separada da interface.

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `API_RATE_LIMIT_ENABLED` | `true` | `false` desativa o rate limit das rotas de mutação da API, útil para scripts e automações em instâncias privadas. Aceita apenas `true` ou `false`; valores inválidos impedem a inicialização. |
| `API_RATE_LIMIT_MULTIPLIER` | `1` | Fator multiplicador aplicado ao teto de requisições por janela de todas as rotas de mutação da API (por exemplo, `5` eleva `120/min` para `600/min`, `30/min` para `150/min` e `100/min` para `500/min`). Aceita qualquer número positivo (o limite efetivo nunca cai abaixo de `1`); valores inválidos impedem a inicialização. |

Os limites de **autenticação** (`/api/auth/*` no Better Auth e `/api/auth/mobile/*`) permanecem
sempre ativos e inalterados, mesmo com `API_RATE_LIMIT_ENABLED=false` ou
`API_RATE_LIMIT_MULTIPLIER` diferente de `1`, para manter a proteção contra força bruta.

Quando `API_RATE_LIMIT_ENABLED=false`, a API registra um aviso no log de inicialização. Em
instâncias expostas à internet, prefira aumentar `API_RATE_LIMIT_MULTIPLIER` (ou aplicar rate limit
no proxy reverso) em vez de desativar completamente.

As duas variáveis já são repassadas ao serviço `api` no `compose.yml`. Depois de alterá-las no
`.env`, recrie a API:

```bash
docker compose config --quiet
docker compose up -d --no-deps --force-recreate api
```

## Configurações de execução

| Variável | Serviço | Padrão | Descrição |
| --- | --- | --- | --- |
| `API_PORT` | API | `7001` | Porta HTTP interna escutada pela API. |
| `API_INTERNAL_URL` | Web | `http://localhost:7001`; no Compose, `http://api:7001` | Destino HTTP(S) do proxy same-origin, acessível pelo servidor web. |
| `API_PROXY_MAX_BODY_BYTES` | Web | `8388608` (8 MiB) | Limite dos corpos de requisição no proxy. Deve ser um inteiro positivo seguro; valores inválidos usam o padrão. As rotas Companion mantêm limites fixos de 16 KiB por item e 256 KiB por lote. |
| `RELEASE_REPOSITORY` | API | `felipegcoutinho/openmonetis-v2` | Repositório GitHub consultado para avisos de atualização, no formato `owner/repository`. Valor vazio ou inválido usa o padrão. |

### Aplicação das variáveis opcionais

O `.env` do Compose serve para interpolar o YAML: uma variável só chega ao container quando está
declarada no `environment` do serviço. O Compose atual já define `API_INTERNAL_URL` para a web e
fixa `AI_SERVICE_URL: http://ai:7003` na API, mas não repassa do `.env` variáveis como
`API_PROXY_MAX_BODY_BYTES`, `RELEASE_REPOSITORY`, `EMAIL_ASSETS_DIR`, `API_PORT`, as quatro
variáveis do pool ou overrides de porta/pastas/binários do serviço `ai`.

Para personalizá-las em Docker, adicione as entradas aos serviços correspondentes em um arquivo
local `compose.override.yml`. Por exemplo, para alterar o pool da API e do worker:

```yaml
services:
  api:
    environment:
      DB_POOL_MAX: ${DB_POOL_MAX:-10}
  recurring-worker:
    environment:
      DB_POOL_MAX: ${DB_POOL_MAX:-10}
```

Defina `DB_POOL_MAX` no `.env` e recrie os serviços afetados após validar o Compose. Aplique o mesmo
padrão às demais variáveis, respeitando o serviço consumidor indicado nas tabelas. Preserve também
o arquivo de override no backup da configuração.

Na execução local, a API, o worker e o serviço `ai` carregam o `.env` pelos seus scripts de
desenvolvimento. Para as configurações de execução da web, exporte as variáveis no ambiente do
processo antes de iniciá-lo. Reinicie o processo consumidor após alterar seus valores.

## Validando alterações

Depois de editar o `.env`, valide e aplique a configuração:

```bash
docker compose config --quiet
docker compose up -d
```

Use `docker compose config` sem `--quiet` somente em um ambiente privado, pois a saída resolvida
pode conter segredos.
