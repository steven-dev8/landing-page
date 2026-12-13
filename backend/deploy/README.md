# Resonance na VM Azure

O Cloudflare Pages publica `https://stevenn.app`. O Caddy do Pollfy recebe `https://api.stevenn.app` e encaminha as consultas ao container `resonance-spotify-api:8080`, na rede Docker `shared-proxy`. A aplicação usa seu próprio projeto Compose, sem porta publicada, e guarda SQLite e tokens em `backend/data`.

Os comandos abaixo assumem um checkout dedicado em `~/landing-page`, Docker Compose v2 ou mais recente e acesso ao Docker na VM. Use o mesmo usuário e os mesmos argumentos Compose usados no deploy atual do Pollfy. Se ele depende de `-f`, `--env-file` ou `-p`, repita esses argumentos nos comandos que usam o seu Compose.

## Primeiro deploy do backend

```sh
cd ~/landing-page
docker network inspect shared-proxy >/dev/null 2>&1 || docker network create shared-proxy

cd backend
sudo install -d -o 65532 -g 65532 -m 0700 data
(umask 077; cp -n .env.example .env.prod)
chmod 600 .env.prod
${EDITOR:-nano} .env.prod
```

Preencha `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET` com as credenciais do aplicativo Spotify. Na primeira instalação preencha também `SPOTIFY_REFRESH_TOKEN` com um refresh token do mesmo aplicativo. `SPOTIFY_ACCESS_TOKEN` é opcional e pode ficar vazio. Se já existir uma autorização válida em `data/tokens.json`, ela tem prioridade. Os arquivos `.env.prod` e `data/` ficam fora do Git e do contexto de build.

Para obter um refresh token, rode o Go no seu computador em modo local conforme o [guia local](../../frontend/DEPLOY.md), registre `http://127.0.0.1:8888/callback` no Spotify e autorize em `http://127.0.0.1:8888/login`. Use o valor de `refresh_token` do arquivo local `backend/data/tokens.json` no `.env.prod` da VM. As rotas OAuth ficam desativadas em produção. Em caso de reautorização, pare só o serviço Resonance, atualize `.env.prod` e mova o arquivo antigo em vez de sobrescrevê-lo:

```sh
cd ~/landing-page/backend
docker compose -f compose.prod.yml stop resonance-spotify-api
sudo mv data/tokens.json "data/tokens.json.previous-$(date +%Y%m%d%H%M%S)"
```

Execute o deploy após atualizar o arquivo. Se estiver migrando SQLite ou tokens existentes para essa VM, faça a cópia com os processos que escrevem nesses arquivos parados. Ajuste a propriedade dos arquivos importados para `65532:65532` e use permissões `0600` nos arquivos de dados.

```sh
cd ~/landing-page/backend
export RESONANCE_IMAGE_TAG="$(git rev-parse --short HEAD)"
docker compose -f compose.prod.yml config --quiet
docker compose -f compose.prod.yml build resonance-spotify-api
docker compose -f compose.prod.yml up -d --no-deps --no-build --wait resonance-spotify-api
docker compose -f compose.prod.yml ps
docker compose -f compose.prod.yml exec -T resonance-spotify-api /spotify-api healthcheck
```

O healthcheck confirma que o HTTP está respondendo e funciona durante indisponibilidade do Spotify. A aplicação roda como UID/GID `65532`, com filesystem do container somente leitura e capacidade de escrita apenas nos dados montados. O limite é de 112 MiB de RAM, 144 MiB somando RAM e swap e 0,5 CPU. O Compose limita os logs a três arquivos de 5 MB. O build é uma etapa separada do runtime e pode usar mais memória, especialmente na compilação inicial do SQLite. Na VM pequena, prefira compilar em uma máquina com Docker da mesma arquitetura e transferir a imagem se o build local pressionar o Pollfy:

```sh
# Na máquina de build, no mesmo commit e dentro de backend.
tag="$(git rev-parse --short HEAD)"
docker build -t "resonance-spotify-api:$tag" .
docker save "resonance-spotify-api:$tag" | gzip | ssh usuario@vm 'gunzip | docker load'
```

Na VM, use a tag carregada em `RESONANCE_IMAGE_TAG` e pule o comando `build`. Confira a arquitetura com `uname -m` nos dois ambientes.

## Integrar o Caddy existente

### Conexão permanente no Compose do Pollfy

Identifique o serviço do Caddy com `docker compose config --services` no checkout do Pollfy. O exemplo usa o nome `caddy`. Edite o Compose que já inicia esse serviço e acrescente `shared-proxy` às redes dele. Preserve todas as redes existentes. Se o serviço usava apenas a rede implícita, inclua `default` explicitamente:

```yaml
services:
  caddy:
    networks:
      - default
      - shared-proxy

networks:
  shared-proxy:
    external: true
    name: shared-proxy
```

Se o arquivo usa o formato de mapa para redes, adicione `shared-proxy: {}` ao mesmo mapa. Não adicione a rede aos serviços Go ou PostgreSQL do Pollfy. Valide o Compose do Pollfy e conecte o container que já está rodando, evitando recriá-lo no primeiro deploy:

```sh
cd ~/pollfy
docker compose config --quiet
caddy_id="$(docker compose ps -q caddy)"
test -n "$caddy_id" &&
  { docker inspect --format '{{json .NetworkSettings.Networks}}' "$caddy_id" | grep -q '"shared-proxy"' ||
    docker network connect shared-proxy "$caddy_id"; }
```

O Compose atualizado mantém a rede em futuras recriações. A conexão manual aplica a rede agora, sem parar o Caddy ou os demais containers.

### Novo domínio e validação antes do reload

O bloco [resonance.Caddyfile](resonance.Caddyfile) contém apenas o novo domínio. O Caddy encaminha `/healthz`, `/api/spotify/current` e `/api/spotify/recent` e preserva o Host público esperado pelo Go. Verifique que o domínio ainda não está declarado em algum arquivo importado pelo Caddy.

```sh
cd ~/pollfy
docker inspect "$(docker compose ps -q caddy)" \
  --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}'
```

Os comandos abaixo assumem que `~/pollfy/deploy/Caddyfile` aparece como `/etc/caddy/Caddyfile` no container. Se a montagem for diferente, ajuste `caddy_config` e mantenha o comando no diretório do arquivo para resolver os imports relativos.

```sh
cd ~/pollfy
caddy_config=/etc/caddy/Caddyfile
backup="deploy/Caddyfile.before-resonance-$(date +%Y%m%d%H%M%S)"
cp -p deploy/Caddyfile "$backup"
printf 'Backup: %s\n' "$backup"

# Execute uma vez, após verificar que o bloco ainda não existe.
{ printf '\n'; cat ~/landing-page/backend/deploy/resonance.Caddyfile; } >> deploy/Caddyfile
docker compose exec -T -w "$(dirname "$caddy_config")" caddy \
  caddy validate --config "$caddy_config" --adapter caddyfile &&
docker compose exec -T -w "$(dirname "$caddy_config")" caddy \
  caddy reload --config "$caddy_config" --adapter caddyfile
```

Se a validação falhar, restaure a cópia conforme o rollback antes de tentar recarregar. O comando só recarrega o processo existente após a validação. Se o arquivo for entregue por uma etapa que o copia para a imagem, em vez de montado, esses comandos não atualizam o arquivo interno. Confirme a montagem antes de alterar o Caddyfile.

O Caddy obtém o certificado automaticamente a partir de `api.stevenn.app` e das portas 80 e 443 que já estão em uso. Se o proxy do Cloudflare atrapalhar a primeira emissão, configure apenas o registro de `api.stevenn.app` como **DNS only** para validar diretamente no Caddy. Com o certificado do Caddy ativo, se ativar o proxy use **Full (strict)** para esse hostname e mantenha o cache fora das respostas da API. Preserve as configurações dos outros hostnames. [HTTPS automático do Caddy](https://caddyserver.com/docs/automatic-https) · [Full (strict) no Cloudflare](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/)

## Cloudflare Pages

Configure pasta raiz `frontend`, build `npm ci && npm run build` e saída `dist`. O build de produção usa `https://api.stevenn.app` por padrão. Caso queira declarar explicitamente, defina `VITE_SPOTIFY_API_ORIGIN=https://api.stevenn.app` nas variáveis de build do Pages e faça um novo deploy. Essa variável é pública. Credenciais Spotify ficam apenas no backend. O CORS aceita `https://stevenn.app` e previews em `*.pages.dev` ficam fora dessa origem. [Configuração de build do Pages](https://developers.cloudflare.com/pages/configuration/build-configuration/)

O player é público. Os endpoints de leitura também são acessíveis por clientes HTTP sem `Origin`, e podem retornar a faixa atual, as últimas faixas e os horários registrados. CORS controla quais páginas podem ler essas respostas via navegador e não autentica visitantes.

## Verificar, atualizar e reverter

```sh
curl -fsS https://api.stevenn.app/healthz
curl -i -H 'Origin: https://stevenn.app' https://api.stevenn.app/api/spotify/recent
curl -i -X OPTIONS https://api.stevenn.app/api/spotify/current \
  -H 'Origin: https://stevenn.app' -H 'Access-Control-Request-Method: GET'
curl -i -H 'Origin: https://example.net' https://api.stevenn.app/api/spotify/current
curl -i https://api.stevenn.app/login
```

Espere `200` no healthcheck, `Access-Control-Allow-Origin: https://stevenn.app` na leitura autorizada, `204` no preflight, `403` para a origem externa e `404` em `/login`. O Spotify pode estar indisponível mesmo com o healthcheck verde. Consulte `docker compose -f compose.prod.yml logs --tail=80 resonance-spotify-api` e abra o site para validar o player.

Para atualizar, registre a tag atual, atualize o checkout e suba somente o Resonance:

```sh
cd ~/landing-page
docker inspect --format '{{.Config.Image}}' \
  "$(docker compose -f backend/compose.prod.yml ps -q resonance-spotify-api)"
git pull --ff-only
export RESONANCE_IMAGE_TAG="$(git rev-parse --short HEAD)"
docker compose -f backend/compose.prod.yml config --quiet
docker compose -f backend/compose.prod.yml build resonance-spotify-api
docker compose -f backend/compose.prod.yml up -d --no-deps --no-build --wait resonance-spotify-api
```

Guarde a imagem anterior para rollback. Se a nova versão alterar o esquema, faça antes um backup consistente de `data/` com apenas o container Resonance parado e proteja a cópia, pois ela inclui tokens. Para voltar a uma imagem com esquema compatível, substitua `TAG_ANTERIOR` pela tag registrada:

```sh
cd ~/landing-page
RESONANCE_IMAGE_TAG=TAG_ANTERIOR docker compose -f backend/compose.prod.yml \
  up -d --no-deps --no-build --wait resonance-spotify-api
```

Para remover a nova rota do Caddy, restaure o backup editando o arquivo montado no lugar, valide e só então recarregue:

```sh
cd ~/pollfy
backup=deploy/Caddyfile.before-resonance-AAAAmmddHHMMSS
caddy_config=/etc/caddy/Caddyfile
test -f "$backup" &&
cat "$backup" > deploy/Caddyfile &&
docker compose exec -T -w "$(dirname "$caddy_config")" caddy \
  caddy validate --config "$caddy_config" --adapter caddyfile &&
docker compose exec -T -w "$(dirname "$caddy_config")" caddy \
  caddy reload --config "$caddy_config" --adapter caddyfile
```

O rollback da rota mantém o Pollfy ativo. Preserve a rede compartilhada e o histórico do Spotify para uma nova tentativa.
