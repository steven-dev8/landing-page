# Portfólio e backend Spotify

O projeto está dividido em `frontend/` (React e Vite) e `backend/` (Go e SQLite). O player do portfólio consulta a faixa atual e o histórico pelo backend.

## Frontend

```sh
cd frontend
npm install
npm run dev
```

Para produção, use `npm run build`. Durante o desenvolvimento, o Vite encaminha `/api/spotify` ao backend local. O conteúdo de `frontend/README.md` registra o histórico do projeto; referências a caminhos e configurações anteriores podem estar desatualizadas.

Em produção, o player consulta `https://api.stevenn.app`. Siga o [guia de deploy na Azure](backend/deploy/README.md) para configurar Docker, Cloudflare Pages e o Caddy do Pollfy. Para carregar duração, capa e prévias, inicie a versão atualizada do backend, que migra o histórico existente. O botão toca a prévia quando a API disponibiliza o MP3. Nas demais faixas, abre o player oficial do Spotify dentro do painel, com seus próprios controles de reprodução.

## Backend

É necessário Go 1.27.5 ou superior. Preencha `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET` em `backend/.env` com as credenciais do app. Se já tiver tokens de usuário emitidos para esse mesmo app, preencha `SPOTIFY_ACCESS_TOKEN` e `SPOTIFY_REFRESH_TOKEN`. Só o refresh token também basta. Mantenha o arquivo local.

```sh
cd backend
cp -n .env.example .env
chmod 600 .env
# Preencha as variáveis no .env.
go run .
```

Para obter tokens, registre `http://127.0.0.1:8888/callback` como Redirect URI no Spotify Developer Dashboard e abra `http://127.0.0.1:8888/login`. Autorize os escopos `user-read-currently-playing` e `user-read-recently-played`. O callback valida um `state` aleatório de uso único. O fluxo Client Credentials acessa apenas dados públicos. Veja a [autorização de usuário](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization).

O servidor guarda os tokens emitidos pelo Spotify em `backend/data/tokens.json` com permissões restritas. Esse arquivo tem precedência sobre os tokens iniciais do `.env` para preservar o refresh token mais recente. Para trocar manualmente os tokens iniciais, pare o servidor, mova o arquivo salvo para fora de `backend/data`, atualize o `.env` e reinicie. O servidor renova o access token antes de expirar quando conhece o prazo, ou na primeira resposta `401` para um access token do `.env`. Se o Spotify informar `invalid_grant` para a renovação, autorize novamente em `/login`. Veja a [documentação de renovação](https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens).

No modo local, o servidor escuta em `127.0.0.1:8888`. Em produção, o Compose configura o listener interno em `0.0.0.0:8080` e desativa as rotas OAuth. Consulta o Spotify ao iniciar e atualiza o histórico a cada 10 minutos. A faixa atual é consultada a cada 10 minutos sem reprodução e a cada 2 minutos quando há reprodução. Depois de duas verificações seguidas sem reprodução, volta ao intervalo de 10 minutos. Se receber HTTP 429, pausa as consultas até o prazo indicado em `Retry-After` e continua servindo o histórico salvo. O log informa o horário da retomada e identifica quando o Spotify sinaliza cota excedida.

Os dados ficam no banco SQLite `backend/data/spotify.sql`, criado automaticamente. O banco armazena a faixa atual e até cinco faixas distintas no histórico, identificadas pelo ID do Spotify. Quando uma faixa é ouvida novamente, o horário da última reprodução é atualizado e ela volta ao topo da lista. A atualização consulta até 50 reproduções do Spotify e combina o resultado com as faixas já salvas, preservando as cinco mais recentes. O histórico é migrado automaticamente na primeira inicialização. Após reiniciar, a faixa atual fica disponível depois da primeira consulta bem-sucedida.

- `GET /api/spotify/current`: JSON com `id`, `name`, `artists`, `album` e `url`. Retorna `null` quando nada está tocando e 503 se a consulta falhar ou se o último resultado ultrapassar o dobro do intervalo de consulta atual.
- `GET /api/spotify/recent`: array JSON com até cinco faixas distintas, com os mesmos campos e `played_at`, ordenadas pela última reprodução. Em caso de falha, retorna o histórico salvo, quando disponível. Se ainda não houver histórico disponível, retorna 503.

Exemplos locais:

```sh
curl http://127.0.0.1:8888/api/spotify/current
curl http://127.0.0.1:8888/api/spotify/recent
```

As respostas da API não incluem credenciais e usam `Cache-Control: no-store`. O modo local aceita apenas hosts de loopback. Em produção, as duas rotas de leitura aceitam o domínio público da API e oferecem CORS somente para `https://stevenn.app`. Clientes HTTP sem `Origin` também conseguem ler a atividade pública. A porta interna 8080 não é publicada pelo Compose.

Para testar: `cd backend && go test -race ./...`; para o frontend, `cd frontend && node --test tests/*.test.js`.
