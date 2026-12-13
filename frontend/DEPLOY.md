# Rodar e publicar o Resonance

Use Node.js 24 LTS e Go 1.27.5 ou superior. O frontend usa React e Vite. O backend esconde as credenciais do Spotify e guarda o histórico em SQLite. O frontend não precisa de arquivo `.env`.

## Rodar localmente

Em um terminal na raiz do repositório, prepare e inicie o backend:

```sh
cd backend
cp -n .env.example .env
chmod 600 .env
# Preencha o .env antes de iniciar.
go run .
```

| Variável em `backend/.env` | O que preencher |
| --- | --- |
| `SPOTIFY_CLIENT_ID` | Client ID do aplicativo no Spotify Developer Dashboard. Obrigatório. |
| `SPOTIFY_CLIENT_SECRET` | Client Secret do mesmo aplicativo. Obrigatório. |
| `SPOTIFY_REFRESH_TOKEN` | Opcional se você for autorizar a conta pelo navegador. Se já tiver um refresh token válido do mesmo aplicativo, pode preencher só este token. |
| `SPOTIFY_ACCESS_TOKEN` | Opcional. O backend consegue obter um novo usando o refresh token. |

Para autorizar pelo navegador, registre `http://127.0.0.1:8888/callback` nas configurações do aplicativo do Spotify. Com o backend rodando, abra `http://127.0.0.1:8888/login` e autorize sua conta. O backend grava os tokens em `backend/data/tokens.json`, que tem prioridade sobre os tokens iniciais do `.env`. [Regras de redirect do Spotify](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri)

Em outro terminal, partindo da raiz:

```sh
cd frontend
npm ci
npm run dev
```

Abra a URL exibida pelo Vite, normalmente `http://localhost:5173`. O Vite encaminha as consultas do player ao backend local.

## Publicar só o site

Configure `frontend` como pasta raiz no serviço de hospedagem, `npm ci && npm run build` como comando de build e `dist` como pasta de publicação. As páginas e animações funcionam como site estático. O player precisa do backend em execução para mostrar as músicas. [Guia de publicação do Vite](https://vite.dev/guide/static-deploy.html)

## Publicar o site com o player

Este exemplo usa um servidor Linux com Caddy e o projeto em `/srv/resonance`. Aponte o DNS do seu domínio para o servidor e abra as portas 80 e 443. O Caddy serve o frontend e encaminha as duas rotas de leitura do Spotify pelo mesmo domínio. [HTTPS no Caddy](https://caddyserver.com/docs/quick-starts/https)

No servidor, gere o site e compile o backend:

```sh
cd /srv/resonance/frontend
npm ci
npm run build

cd /srv/resonance/backend
mkdir -p /srv/resonance/bin
go build -o /srv/resonance/bin/spotify-backend .
```

Crie o `backend/.env` no servidor conforme a tabela anterior. Rode o binário como um usuário de serviço, com `/srv/resonance/backend` como diretório de trabalho e permissão de escrita em `backend/data`. Para manter o processo ativo após reinicializações, use uma unidade do systemd como esta, substituindo `resonance` pelo usuário de serviço que você criou:

```ini
[Unit]
Description=Resonance Spotify backend
Wants=network-online.target
After=network-online.target

[Service]
User=resonance
WorkingDirectory=/srv/resonance/backend
ExecStart=/srv/resonance/bin/spotify-backend
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Salve como `/etc/systemd/system/resonance-spotify.service` e execute `sudo systemctl daemon-reload` e `sudo systemctl enable --now resonance-spotify`. Guarde `backend/data` em disco persistente e mantenha `.env` e `tokens.json` acessíveis só ao usuário do serviço.

Use o seguinte bloco no Caddyfile, substituindo o domínio:

```caddyfile
portfolio.example.com {
    @spotify path /api/spotify/current /api/spotify/recent
    handle @spotify {
        reverse_proxy 127.0.0.1:8888 {
            header_up Host {upstream_hostport}
        }
    }

    handle {
        root * /srv/resonance/frontend/dist
        file_server
    }
}
```

Valide com `sudo caddy validate --config /etc/caddy/Caddyfile` e recarregue com `sudo systemctl reload caddy`. O cabeçalho `Host` enviado ao backend precisa apontar para o endereço local aceito por ele. Somente o conteúdo de `frontend/dist` entra na raiz pública. [Documentação do proxy do Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

Se precisar autorizar o Spotify diretamente no servidor, abra um túnel a partir do seu computador, com a porta local 8888 livre:

```sh
ssh -N -L 127.0.0.1:8888:127.0.0.1:8888 usuario@servidor
```

Com o túnel aberto, acesse `http://127.0.0.1:8888/login` no navegador do seu computador. Mantenha `/login`, `/callback` e a porta 8888 privados. As duas rotas encaminhadas pelo Caddy são públicas e expõem a faixa atual e até cinco faixas recentes, com os horários das reproduções reais. Publique essas rotas se quiser compartilhar essa atividade com visitantes.

Para conferir o deploy:

```sh
curl -i https://portfolio.example.com/api/spotify/current
curl -i https://portfolio.example.com/api/spotify/recent
```

Uma resposta `null` em `current` indica que a consulta funcionou e que não há faixa tocando. Se houver `503`, confira a autorização e o log com `journalctl -u resonance-spotify`.
