import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './spotify-player.css';
import { useSite } from '../sitePreferences.js';

const apiOrigin = import.meta.env.VITE_SPOTIFY_API_ORIGIN ?? (import.meta.env.PROD ? 'https://api.stevenn.app' : '');
const api = apiOrigin.replace(/\/+$/, '') + '/api/spotify';
const spotify = 'https://open.spotify.com';
const trackLink = (track) => track ? spotify + '/track/' + track.id : spotify;
const isTrack = (track) => Boolean(track && /^[a-zA-Z0-9]{22}$/.test(track.id) && typeof track.name === 'string');
const artists = (track) => Array.isArray(track.artists) ? track.artists.join(', ') : '';

function mediaURL(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname.endsWith('.scdn.co') || url.hostname.endsWith('.spotifycdn.com')) ? url.href : '';
  } catch {
    return '';
  }
}

function duration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

async function read(path, signal) {
  const response = await fetch(api + path, { signal, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error('Spotify unavailable');
  return response.json();
}

function PlayIcon({ active }) {
  return <span aria-hidden="true" className={active ? 'spotify-player__pause' : 'spotify-player__play'} />;
}

export default function SpotifyPlayer({ hidden }) {
  const { t } = useSite();
  const [current, setCurrent] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [brokenCover, setBrokenCover] = useState('');
  const audio = useRef(null);
  const toggle = useRef(null);
  const player = useRef(null);
  const playbackRequest = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]);
      const [now, history] = await Promise.allSettled([read('/current', signal), read('/recent', signal)]);
      if (controller.signal.aborted) return;
      setCurrent(now.status === 'fulfilled' && isTrack(now.value) ? now.value : null);
      if (history.status === 'fulfilled' && Array.isArray(history.value)) {
        setRecent(history.value.filter(isTrack).slice(0, 5));
      }
      setUnavailable(now.status === 'rejected' && history.status === 'rejected');
      setLoaded(true);
      timer = setTimeout(refresh, 10000);
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  const track = selection?.track ?? current ?? recent[0];
  const open = expanded || hovered;
  const embed = selection?.mode === 'embed';
  const cover = mediaURL(track?.image_url);
  const title = track ? [track.name, artists(track)].filter(Boolean).join(' · ') : '';
  const active = playing || embed;
  const playbackAction = (item, playingItem) => playingItem
    ? t('Stop', 'Parar')
    : mediaURL(item.preview_url) ? t('Play preview of', 'Ouvir prévia de') : t('Open Spotify player for', 'Abrir no Spotify:');
  const chipAction = track ? playbackAction(track, active) + ' ' + title : t('Show listening history', 'Mostrar histórico de reprodução');

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event) => {
      if (player.current?.contains(event.target)) return;
      setExpanded(false);
      setHovered(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

  const showEmbed = (item) => {
    setPlaying(false);
    setSelection({ track: item, mode: 'embed' });
    setExpanded(true);
  };

  const play = async (item) => {
    const request = ++playbackRequest.current;
    const element = audio.current;
    if (selection?.track.id === item.id && (playing || embed)) {
      element.pause();
      setPlaying(false);
      setSelection(null);
      if (embed) setExpanded(false);
      return;
    }

    element.pause();
    setPlaying(false);
    const preview = mediaURL(item.preview_url);
    if (!preview) {
      showEmbed(item);
      return;
    }

    setSelection({ track: item, mode: 'preview' });
    if (element.src !== preview) element.src = preview;
    else element.currentTime = 0;
    try {
      await element.play();
      if (request === playbackRequest.current) setPlaying(true);
    } catch {
      if (request === playbackRequest.current) showEmbed(item);
    }
  };

  const close = () => {
    setExpanded(false);
    setHovered(false);
  };

  const keyDown = (event) => {
    if (event.key === 'ArrowUp' && event.target === toggle.current) {
      event.preventDefault();
      setExpanded(true);
    }
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close();
      toggle.current?.focus();
    }
  };

  const stateLabel = selection ? t('Preview', 'Prévia') : current ? t('Now playing', 'Tocando agora') : '';
  const historyTitle = recent.length === 1 && !recent[0].played_at ? t('Featured track', 'Faixa em destaque') : t('Recently played', 'Ouvidas recentemente');
  const emptyLabel = !loaded ? t('Loading tracks…', 'Carregando faixas…') : unavailable ? t('Can’t load tracks', 'Não foi possível carregar as faixas') : t('No recent tracks', 'Sem faixas recentes');

  return createPortal(
    <aside
      ref={player}
      className="spotify-player"
      hidden={hidden}
      aria-label={t('Spotify listening activity', 'Atividade no Spotify')}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (!event.currentTarget.querySelector('.spotify-player__popover')?.contains(document.activeElement)) setHovered(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) setHovered(false);
      }}
      onKeyDown={keyDown}
    >
      <button
        type="button"
        ref={toggle}
        className="spotify-player__chip"
        aria-label={chipAction}
        aria-expanded={open}
        aria-controls={open ? 'spotify-play-history' : undefined}
        aria-keyshortcuts="ArrowUp"
        title={title}
        onClick={(event) => {
          if (!track) {
            if (expanded) close();
            else setExpanded(true);
            return;
          }
          if (event.detail === 0 || event.nativeEvent.pointerType === 'touch' || matchMedia('(hover: none)').matches) {
            setExpanded(true);
          }
          play(track);
        }}
      >
        {track && <PlayIcon active={active} />}
        <span className="spotify-player__chip-label">{title || emptyLabel}</span>
        <span className="spotify-player__brand" aria-hidden="true" />
      </button>
      {/* Keep Spotify's iframe mounted when the panel closes so playback can continue. */}
      {(open || embed) && (
        <div className="spotify-player__popover" hidden={!open}>
          <section className="spotify-player__panel" id="spotify-play-history" aria-labelledby="spotify-history-title">
            <header className="spotify-player__panel-head">
              <h2 id="spotify-history-title">{historyTitle}</h2>
            </header>
            {embed ? (
              <iframe
                className="spotify-player__embed"
                key={track.id}
                title={t('Spotify player for ', 'Player do Spotify: ') + track.name}
                src={spotify + '/embed/track/' + track.id + '?theme=0'}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : track && (
              <div className="spotify-player__feature">
                {cover && brokenCover !== cover && (
                  <img className="spotify-player__cover" src={cover} alt="" width="84" height="84" onError={() => setBrokenCover(cover)} />
                )}
                <div className="spotify-player__feature-copy">
                  {stateLabel && <p className="spotify-player__status"><span data-live={Boolean(current) && !selection} />{stateLabel}</p>}
                  <a href={trackLink(track)} target="_blank" rel="noreferrer">{track.name}</a>
                  <p>{artists(track)}</p>
                </div>
              </div>
            )}
            {recent.length > 0 ? (
              <ul className="spotify-player__tracks">
                {recent.map((item) => {
                  const selected = selection?.track.id === item.id && (playing || embed);
                  const action = playbackAction(item, selected);
                  return (
                    <li key={item.id} data-active={selected}>
                      <button type="button" className="spotify-player__control" onClick={() => play(item)} aria-label={action + ' ' + item.name} title={action + ' ' + item.name}>
                        <PlayIcon active={selected} />
                      </button>
                      <a href={trackLink(item)} target="_blank" rel="noreferrer" title={item.name}>{item.name}</a>
                      <span className="spotify-player__duration">{duration(item.duration_ms)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="spotify-player__empty">{track ? t('No recent tracks', 'Sem faixas recentes') : emptyLabel}</p>}
          </section>
        </div>
      )}
      <audio ref={audio} preload="none" onEnded={() => { setPlaying(false); setSelection(null); }} />
    </aside>,
    document.body,
  );
}
