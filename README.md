# Resonance

Steven's bilingual portfolio features an interactive 3D intro, project cards, a collection of favorite films, games, and music, and a Spotify player.

- **Frontend:** React, Vite, Three.js, and CSS.
- **Backend:** Go, SQLite, and the Spotify Web API. It refreshes Spotify access tokens automatically and keeps the five most recently played distinct tracks in SQLite.
- **Infrastructure:** Cloudflare Pages for the frontend and Azure for the backend.

## Run locally

### Frontend

Requires Node.js 22.12 or newer and npm.

```sh
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. The portfolio runs on its own. Start the backend to enable the Spotify player.

### Spotify backend

Requires Go 1.27.5 or newer and a Spotify developer app.

```sh
cd backend
cp -n .env.example .env
```

Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in `backend/.env`. If you already have a refresh token for this app, set `SPOTIFY_REFRESH_TOKEN`. You can also supply `SPOTIFY_ACCESS_TOKEN`. Keep credentials in the backend.

```sh
go run .
```

If you need to authorize your Spotify account, add `http://127.0.0.1:8888/callback` as a redirect URI in the Spotify app settings, then open `http://127.0.0.1:8888/login`.

Vite proxies Spotify requests to the local Go server. `GET /api/spotify/current` returns the current track, and `GET /api/spotify/recent` returns up to five distinct recent tracks.
