# Implantação em produção

Este guia descreve a topologia Docker Compose fornecida pelo repositório. Adapte firewall, proxy,
storage, observabilidade e política de backup à infraestrutura da instalação.

> [!WARNING]
> O projeto está em desenvolvimento ativo. Recomendo manter backups atualizados antes de realizar atualizações e evitar a exposição direta do PostgreSQL ou da API à internet.

## Preparando o host de produção

O host precisa de:

- Docker Engine com o plugin Compose;
- acesso ao `compose.yml` e ao `.env` de produção;
- um proxy reverso com HTTPS na frente da porta web;
- armazenamento persistente e uma rotina externa de backup.

As imagens de release são publicadas no GitHub Container Registry pelo workflow acionado por tags.

## Variáveis obrigatórias

Consulte o [manual de variáveis de ambiente](environment-variables.md) para conhecer todas as
opções disponíveis.

Use a origem HTTPS final, sem path:

```dotenv
OPENMONETIS_URL=https://financas.exemplo.com
BETTER_AUTH_URL=https://financas.exemplo.com
WEB_URL=https://financas.exemplo.com
CORS_ORIGIN=https://financas.exemplo.com
```

Gere segredos independentes. Não reutilize o mesmo valor entre variáveis. Para os três segredos da
aplicação, use:

```bash
openssl rand -base64 48
```

Como a senha do PostgreSQL compõe uma URL interna, use um valor hexadecimal para evitar caracteres
reservados:

```bash
openssl rand -hex 32
```

Configure ao menos:

```dotenv
BETTER_AUTH_SECRET=<segredo-exclusivo>
DEVICE_TOKEN_SECRET=<segredo-exclusivo>
PERSON_CONNECTION_SECRET=<segredo-exclusivo>
POSTGRES_PASSWORD=<senha-forte>
```

Para o assistente de IA opcional, os instaladores já geram `AI_SERVICE_SECRET` e `AI_HOME_SECRET`.
Em uma implantação manual, gere-os com o mesmo comando dos segredos da aplicação antes de definir
`AI_ENABLED=true`; veja [Assistente de IA em produção](#assistente-de-ia-opcional).

Se usar um PostgreSQL externo, defina `EXTERNAL_DATABASE_URL`. Para anexos, configure juntos
`S3_BUCKET`, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY`; `S3_ENDPOINT` é necessário somente para
serviços compatíveis que não usam o endpoint padrão da AWS.

Valide a configuração resolvida antes de iniciar:

```bash
docker compose config --quiet
```

## Primeira implantação

Os instaladores clonam a tag da versão publicada mais recente e gravam a mesma versão em
`OPENMONETIS_VERSION`, mantendo `compose.yml`, `.env.example` e imagens alinhados. Para instalar
outra versão publicada, defina `OPENMONETIS_VERSION=0.12.0` antes de executar o instalador. Em uma
implantação manual, faça o mesmo: checkout da tag `v0.12.0` e imagens `0.12.0`. Evite `latest` em
produção: um `docker compose pull` passaria a aplicar versões novas, com suas migrations, sem
revisão das notas de atualização.

```bash
docker compose pull
docker compose up -d
docker compose ps
```

A inicialização respeita esta ordem:

```text
db saudável -> migrator concluído -> API e worker diário iniciados -> web após API saudável
```

Verifique os logs se algum serviço não alcançar o estado esperado:

```bash
docker compose logs migrator
docker compose logs api
docker compose logs recurring-worker
docker compose logs web
```

O `recurring-worker` sincroniza diariamente os lançamentos recorrentes compartilhados, a partir das
03:00 no horário de Brasília. Boletos são
disponibilizados no primeiro dia do mês do vencimento; cartão e demais meios ficam disponíveis na
data de cada ocorrência. Se o serviço estiver indisponível no momento previsto, a execução seguinte
recupera somente ocorrências elegíveis, sem criar duplicidades. Para boletos, uma série ou conexão
ativada depois do primeiro dia do mês, mas até o vencimento nominal, permite o envio na data de
ativação. Para os demais meios, a ativação precisa ocorrer até a data da ocorrência. Uma ativação
posterior ao vencimento do boleto não recupera aquele boleto.

Somente a porta do web deve ser publicada externamente. A porta do PostgreSQL fornecida pelo Compose
fica vinculada a `127.0.0.1`; mantenha essa restrição ou remova completamente o mapeamento no host de
produção.

## Primeiro usuário e fechamento do cadastro

1. Mantenha o acesso à instalação restrito ao host ou à rede privada durante o primeiro cadastro.
2. Configure `DISABLE_SIGNUP=false` no `.env`, inicie os serviços e crie a primeira conta pela web,
   com senha ou Google, caso o provedor esteja configurado.
3. Defina `DISABLE_SIGNUP=true` e aplique a configuração:

```bash
docker compose config --quiet
docker compose up -d --no-deps --force-recreate api
```

Confirme que o login da conta criada funciona, que “Criar conta” desapareceu e que `/signup` informa
“Cadastro desabilitado”. A API também bloqueia chamadas diretas e novos usuários via OAuth; Google
e passkeys continuam disponíveis para contas existentes. Não existe exceção automática para banco
vazio: com `DISABLE_SIGNUP=true`, o primeiro cadastro também é bloqueado.

Para adicionar outra conta, reabra temporariamente o cadastro em acesso restrito, crie a conta e
feche novamente. Não use o seed de dados demonstrativos para criar o primeiro usuário de produção.

A primeira conta criada também é quem administra as ferramentas do assistente de IA: só ela vê e
atualiza as versões das CLIs em **Ajustes › Integrações**.

## Assistente de IA (opcional)

O serviço `ai` hospeda as CLIs oficiais de Claude Code, Codex e Antigravity. Ele usa o profile `ai`
do Compose, não publica porta no host e roda com sistema de arquivos somente leitura, gravando
apenas nos volumes `OMv2_ai_homes` (logins de cada pessoa) e `OMv2_ai_tools` (versões das CLIs
instaladas pela interface).

1. Confirme que `AI_SERVICE_SECRET` e `AI_HOME_SECRET` estão preenchidos com valores exclusivos.
2. Defina `AI_ENABLED=true` e `COMPOSE_PROFILES=ai` no `.env`. Com `COMPOSE_PROFILES`, os comandos
   `docker compose pull` e `up -d` da atualização incluem o serviço sem precisar de `--profile ai`.
3. Suba os serviços e confira a saúde do `ai`:

```bash
docker compose up -d
docker compose ps ai
docker compose logs ai
```

Cada pessoa conecta a própria assinatura em **Ajustes › Integrações › Assistente de IA**. Antes de
liberar o recurso para outras pessoas, leia os termos de uso e a política de dados descritos no
[guia do assistente de IA](ai-diagnoses.md).

- `OMv2_ai_homes` contém os logins das assinaturas: trate-o como segredo, fora de backups sem
  criptografia. Perdê-lo só exige que cada pessoa conecte de novo.
- `OMv2_ai_tools` pode ser apagado a qualquer momento; as CLIs voltam às versões da imagem.
- Trocar `AI_HOME_SECRET` desconecta todas as pessoas.
- Para desligar o recurso, volte `AI_ENABLED=false`, remova `ai` de `COMPOSE_PROFILES` e recrie a
  API. O histórico de diagnósticos e conversas continua no banco, sujeito ao prazo de retenção de
  cada pessoa.

## HTTPS e proxy reverso

O proxy deve:

- terminar TLS com um certificado válido;
- encaminhar todos os paths para o web na porta configurada por `APP_PORT`;
- preservar `Host`, protocolo e cookies;
- encaminhar as requisições JSON de preparação e confirmação de anexos;
- redirecionar HTTP para HTTPS.

Não encaminhe `/api-proxy` diretamente para o container da API. O web implementa o proxy same-origin
e adiciona o contexto esperado pela aplicação.

Se o [servidor MCP](mcp.md) estiver ligado, encaminhe também `/.well-known/*` e veja quais caminhos
precisam ficar [abertos no proxy de acesso](mcp.md#proxy-de-acesso-e-rate-limit).

## Rate limit da API e automações

Por padrão, a API limita mutações autenticadas (`POST`, `PUT`, `PATCH`, `DELETE`) em `120 req/min`
por usuário, além de limites menores em rotas específicas (como operações em lote, regras, envios de
e-mail e IA). Automações que executam muitas gravações em sequência podem receber HTTP `429` com o
cabeçalho `Retry-After`. As que usam [tokens de API](api-tokens.md) têm contagem própria e não
bloqueiam o uso da interface.

Para ajustar sem abrir mão da proteção, configure no `.env` e recrie a API:

- **Recomendado em instâncias expostas à internet:** defina `API_RATE_LIMIT_MULTIPLIER` (por
  exemplo, `API_RATE_LIMIT_MULTIPLIER=5`) para escalar proporcionalmente todos os limites de
  mutação, mantendo a relação entre as rotas.
- **Instâncias privadas (VPN/LAN) ou atrás de rate limit no proxy reverso:** é possível definir
  `API_RATE_LIMIT_ENABLED=false` para desativar o rate limit das mutações da API. A API registra um
  aviso no log ao iniciar nesse modo.

Em ambos os casos, os limites de autenticação (`/api/auth/*` e `/api/auth/mobile/*`) continuam
sempre ativos contra força bruta. Consulte os detalhes em
[variáveis de ambiente — Rate limit da API](environment-variables.md#rate-limit-da-api).

```bash
docker compose config --quiet
docker compose up -d --no-deps --force-recreate api
```

## Storage privado e CORS dos anexos

O navegador pede uma URL assinada à API, envia o arquivo diretamente ao storage por `PUT` e pede à
API a confirmação. A API verifica tamanho, MIME e assinatura do conteúdo antes de vincular o anexo.
URLs de upload e download expiram em cinco minutos. O corpo do arquivo não passa pelo proxy web.

Além das credenciais S3, configure o CORS do bucket para a origem web. Exemplo para a configuração
JSON de CORS do Amazon S3, substituindo a origem pela da instalação:

```json
[
  {
    "AllowedOrigins": ["https://financas.exemplo.com"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 300
  }
]
```

Em um serviço compatível, aplique a configuração equivalente e permita as requisições de preflight
do navegador. `CORS_ORIGIN` configura somente a API; não configura o bucket. O endpoint do storage
precisa ser acessível pelo navegador e pela API, usando HTTPS em produção. Preserve o bucket
privado: URLs assinadas autorizam o acesso temporário sem tornar objetos públicos.

A credencial da API precisa permitir gravar, consultar, ler, copiar e excluir os objetos de anexos.
Valide um upload e um download pela origem HTTPS real; um erro de CORS pode impedir o envio mesmo
quando as credenciais da API estão corretas.

## Backup e restauração operacional

O OpenMonetis não cria nem restaura backups pela interface. A recuperação completa da instalação
depende de três conjuntos preservados pela infraestrutura:

- dump do PostgreSQL;
- objetos do bucket privado de anexos, mantendo as mesmas chaves;
- segredos e configuração da implantação, armazenados fora do banco e do próprio backup.

Para obter um ponto consistente entre banco e storage, interrompa escritas durante a cópia. Em uma
instalação pelo Compose, pare a API, o worker e o web, mantendo o PostgreSQL disponível:

```bash
docker compose stop api recurring-worker web
```

Escolha o procedimento conforme a conexão usada pela aplicação. Com `EXTERNAL_DATABASE_URL`
preenchida, API e migrator usam o servidor externo; o serviço `db` pode continuar em execução,
mas não é o banco usado pela aplicação. Não use os comandos de banco local nesse caso.

### Backup do PostgreSQL local do Compose

Sem `EXTERNAL_DATABASE_URL`, gere o dump no formato custom:

```bash
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > openmonetis-$(date +%Y%m%d-%H%M%S).dump
```

### Backup do PostgreSQL externo

Use `pg_dump`, `pg_restore` e `psql` instalados em um host com acesso ao servidor externo. Prefira
clientes da mesma versão principal do PostgreSQL. Exporte `PGHOST`, `PGPORT`, `PGDATABASE` e
`PGUSER` com o mesmo destino de `EXTERNAL_DATABASE_URL`, além das opções TLS exigidas pelo provedor,
como `PGSSLMODE` e `PGSSLROOTCERT`. Autentique com um arquivo `.pgpass` ou `PGPASSFILE`, protegido
com permissão `0600` em sistemas Unix; não coloque a URL com senha na linha de comando.

Antes do dump, confirme o servidor, o banco e o usuário efetivos. Esses comandos usam as variáveis
de conexão do cliente PostgreSQL configuradas acima; não leem `EXTERNAL_DATABASE_URL` automaticamente:

```bash
psql -X --set=ON_ERROR_STOP=1 \
  --command='SELECT current_database(), current_user, inet_server_addr(), inet_server_port();'
pg_dump -Fc > openmonetis-$(date +%Y%m%d-%H%M%S).dump
```

### Conclusão do backup e restauração

Confirme que `pg_dump` terminou com código de saída zero antes de considerar o dump válido. Uma
falha pode deixar um arquivo vazio ou incompleto.

Copie o bucket com a ferramenta do provedor e preserve, em um cofre separado, pelo menos as variáveis
de autenticação, conexão entre pessoas, Companion e storage. Depois que banco e objetos estiverem
seguros, reinicie os serviços:

```bash
docker compose up -d
```

O dump contém hashes de senha, passkeys, sessões e credenciais persistidas. Trate-o como segredo,
criptografe-o em repouso, mantenha-o fora do host da aplicação e aplique retenção. Registre junto ao
backup a versão do OpenMonetis e a versão principal do PostgreSQL.

Para restaurar, use uma instalação parada, um banco vazio e a mesma versão principal do PostgreSQL.
Restaure primeiro o dump no destino escolhido.

**Banco local do Compose**, sem `EXTERNAL_DATABASE_URL`:

```bash
docker compose exec -T db sh -c \
  'pg_restore --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < openmonetis-AAAAMMDD-HHMMSS.dump
```

**Banco externo:** configure novamente as variáveis do cliente PostgreSQL e o arquivo de senha,
agora para o banco vazio de destino. Confirme a conexão antes da restauração:

```bash
psql -X --set=ON_ERROR_STOP=1 \
  --command='SELECT current_database(), current_user, inet_server_addr(), inet_server_port();'
pg_restore --exit-on-error --no-owner --no-privileges --dbname="${PGDATABASE:?Defina o banco de destino}" \
  < openmonetis-AAAAMMDD-HHMMSS.dump
```

Mantenha `EXTERNAL_DATABASE_URL` alinhada ao banco restaurado antes de iniciar API, migrator e
worker. O comando no serviço `db` não restaura o servidor externo.

Depois, restaure o bucket nas mesmas chaves, recoloque os mesmos segredos e inicie a versão da
aplicação registrada no backup. Só então atualize a aplicação e deixe o migrator aplicar migrations
mais recentes.

Uma restauração sobrescreve dados e precisa ser planejada para o ambiente específico. Faça-a com os
serviços da aplicação parados, valide o banco de destino e preserve uma cópia do estado anterior.

Teste periodicamente o procedimento completo em outro ambiente. Um dump sem o bucket, sem os
segredos necessários ou nunca restaurado em teste não deve ser considerado um backup recuperável.

## Atualização

1. Leia as alterações da versão e revise as migrations.
2. Faça backup do banco e do storage.
3. Atualize o checkout para a tag publicada desejada e defina a mesma versão em `OPENMONETIS_VERSION`.
4. Atualize as imagens e acompanhe o migrator.

```bash
docker compose pull
docker compose up -d
docker compose ps
docker compose logs migrator
```

O migrator aplica migrations forward-only antes da API. Reverter apenas a tag da imagem não desfaz o
schema. Se uma versão anterior não for compatível com o schema novo, a recuperação exige uma versão
corretiva ou a restauração consciente de um backup.

## Testando versões beta

Pré-releases beta (`X.Y.Z-beta.N`) permitem validar novidades antes do lançamento estável sem
afetar quem usa o canal estável (`latest` ou tags `X.Y.Z`).

- **Nova instalação em beta:** execute o instalador com `OPENMONETIS_CHANNEL=beta` (última beta) ou
  `OPENMONETIS_VERSION=0.22.0-beta.1` (versão específica).
- **Migrar de estável para beta:** faça backup do banco e do storage, faça checkout da tag
  `vX.Y.Z-beta.N`, defina `OPENMONETIS_VERSION=X.Y.Z-beta.N` no `.env` e execute
  `docker compose pull && docker compose up -d`. Evite usar a tag flutuante `OPENMONETIS_VERSION=beta`
  no `.env`: ela só é atualizada em pré-releases e não avança automaticamente para a versão estável
  quando o ciclo beta é promovido.
- **Migrar da beta para a próxima estável:** quando a `X.Y.Z` oficial sair, faça checkout da tag
  `vX.Y.Z`, atualize `OPENMONETIS_VERSION=X.Y.Z` e rode `docker compose pull && docker compose up -d`.
- **Voltar da beta para a estável anterior:** se a beta não incluiu migrations de banco, basta
  retornar o checkout e `OPENMONETIS_VERSION` para a tag estável anterior. Se houve migration,
  restaure o backup feito antes de entrar na beta antes de subir a versão anterior.
- **Instância beta paralela (recomendado para não tocar na produção):** instale em outro diretório
  definindo valores exclusivos para `OPENMONETIS_PROJECT_NAME`, `APP_PORT` e `DB_HOST_PORT` no
  `.env` (por exemplo `openmonetis-beta`, `7012` e `7010`).

## Verificação pós-deploy

- o web responde pela origem HTTPS pública;
- os headers de segurança foram validados;
- login, logout e cookies funcionam na mesma origem;
- `/robots.txt` responde sem erro;
- a API aparece saudável no Compose;
- o `recurring-worker` está em execução e sem falhas recorrentes nos logs;
- migrations foram concluídas;
- upload e download funcionam quando S3 está habilitado;
- uma rotina externa confirma e monitora backups;
- com o assistente de IA habilitado, o serviço `ai` aparece saudável e um assistente conectado
  gera um diagnóstico.

## Checklist de produção

- [ ] Segredos são fortes, exclusivos e diferentes dos exemplos.
- [ ] `OPENMONETIS_URL`, `BETTER_AUTH_URL`, `WEB_URL` e `CORS_ORIGIN` usam a origem correta.
- [ ] HTTPS está ativo e HTTP redireciona para HTTPS.
- [ ] DNSSEC, CAA e DMARC foram configurados e validados no provedor DNS.
- [ ] PostgreSQL e API não estão expostos publicamente.
- [ ] O `recurring-worker` está ativo junto com a API.
- [ ] O bucket de anexos é privado.
- [ ] Backup do banco e storage foi testado.
- [ ] Uma versão explícita das imagens está configurada.
- [ ] Logs e espaço em disco são monitorados.
- [ ] Com o assistente de IA, os segredos `AI_*` são exclusivos, o serviço `ai` não tem porta
      publicada e o volume `OMv2_ai_homes` fica fora de backups sem criptografia.
