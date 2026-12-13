# Rodar e publicar o Resonance

Use Node.js 24 LTS e Go 1.27.5 ou superior. O frontend usa React e Vite. O backend esconde as credenciais do Spotify e guarda o histórico em SQLite. O frontend não exige um arquivo `.env`. A única configuração de build do player é o endereço público da API, que tem um padrão para produção.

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

No build de produção, o player usa `https://api.stevenn.app`. Se precisar trocar a origem pública, defina `VITE_SPOTIFY_API_ORIGIN` nas variáveis do build e publique novamente. Em desenvolvimento, o Vite usa o proxy local por padrão.

Siga o [guia da VM Azure](../backend/deploy/README.md) para configurar Docker, o Caddy existente do Pollfy, a autorização do Spotify, a validação e o rollback.
