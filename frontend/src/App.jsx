import { Fragment, useCallback, useEffect, useState } from 'react';
import ResonanceTitle from './components/ResonanceTitle.jsx';
import AboutSection from './components/AboutSection.jsx';
import ProjectsSection from './components/ProjectsSection.jsx';
import EntertainmentSection from './components/EntertainmentSection.jsx';
import ContactSection from './components/ContactSection.jsx';
import { entertainmentCollection } from './components/entertainmentCollection.js';
import SpotifyPlayer from './components/SpotifyPlayer.jsx';
import useWheelGlide from './useWheelGlide.js';

const pages = [
  { id: 'about', label: 'About', streaks: [3] },
  { id: 'projects', label: 'Projects', streaks: [2] },
  { id: 'entertainment', label: 'Entertainment', streaks: [3, 9] },
  { id: 'contact', label: 'Contact', streaks: [4] },
];

const currentPage = () => {
  const id = window.location.hash.slice(1);
  if (entertainmentCollection.some((category) => category.id === id)) return 'entertainment';
  return pages.some((page) => page.id === id) ? id : 'about';
};

function Header({ activePage, pending, onSmoothNavigation }) {
  return (
    <header className="site-header" data-intro-pending={pending} inert={pending}>
      <a className="wordmark" href="#home" aria-label="Steven — home">STEVEN</a>
      <nav className="navigation" aria-label="Main navigation">
        {pages.map(({ id, label, streaks }) => (
          <Fragment key={id}>
            {id === 'contact' && (
              <aside className="header-note" aria-label="Personal motto">
                <blockquote className="header-note__quote">
                  <span>“An arrow,</span>
                  <span>not an anchor.”</span>
                </blockquote>
                <p className="header-note__credit">Words by an unknown writer</p>
                <p className="header-note__year">©2026</p>
              </aside>
            )}
          <a href={`#${id}`} aria-label={label} aria-current={activePage === id ? 'location' : undefined}
            onClick={id === 'about' || id === 'contact' ? onSmoothNavigation : undefined}>
            <span className="nav-marker" aria-hidden="true">●</span>
            <span className="nav-label" aria-hidden="true">
              {[...label].map((letter, index) => streaks.includes(index)
                ? <span className="letter-streak" key={index}>
                    <span className="letter-piece letter-piece--top">{letter}</span>
                    <span className="letter-piece letter-piece--middle">{letter}</span>
                    <span className="letter-piece letter-piece--bottom">{letter}</span>
                  </span>
                : letter)}
            </span>
          </a>
          </Fragment>
        ))}
      </nav>
    </header>
  );
}

function FooterTicker({ pending }) {
  return (
    <footer className="footer-ticker" data-intro-pending={pending} inert={pending}>
      <p className="visually-hidden">STEVEN - SOFTWARE DEVELOPMENT @2026</p>
      <div className="footer-ticker__window" aria-hidden="true">
        <div className="footer-ticker__track">
          {[0, 1].map((copy) => (
            <div className="footer-ticker__group" key={copy}>
              {Array.from({ length: 8 }, (_, index) => (
                <span key={index}>STEVEN - SOFTWARE DEVELOPMENT @2026</span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState(currentPage);
  const [contactVisible, setContactVisible] = useState(false);

  const [introPhase, setIntroPhase] = useState(() =>
    window.location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'done' : 'name');
  const [nameFinished, setNameFinished] = useState(false);
  const [sceneAvailable, setSceneAvailable] = useState(false);
  const finishIntro = useCallback(() => setIntroPhase('done'), []);
  useWheelGlide(introPhase === 'done', 'about');

  useEffect(() => {
    if (introPhase === 'done') return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => { if (motion.matches) finishIntro(); };
    const onKey = (event) => { if (event.key === 'Escape') finishIntro(); };
    motion.addEventListener('change', onMotion);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', finishIntro, { once: true });
    // A slow or unavailable GPU must never trap visitors in the introduction.
    const timeout = setTimeout(finishIntro, 6000);
    return () => {
      clearTimeout(timeout);
      motion.removeEventListener('change', onMotion);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', finishIntro);
    };
  }, [introPhase, finishIntro]);

  useEffect(() => {
    if (introPhase !== 'name') return;
    const timer = setTimeout(() => setNameFinished(true), 1600);
    return () => clearTimeout(timer);
  }, [introPhase]);

  useEffect(() => {
    if (introPhase === 'name' && nameFinished && sceneAvailable) setIntroPhase('resonance');
  }, [introPhase, nameFinished, sceneAvailable]);

  useEffect(() => {
    let frame;
    const scrollToHash = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const target = document.getElementById(window.location.hash.slice(1));
        target?.scrollIntoView({ behavior: 'instant', block: 'start' });
      });
    };
    const onHashChange = () => {
      if (window.location.hash !== '#content') setActivePage(currentPage());
      finishIntro();
      scrollToHash();
    };
    scrollToHash();
    window.addEventListener('hashchange', onHashChange);
    return () => { window.removeEventListener('hashchange', onHashChange); cancelAnimationFrame(frame); };
  }, [finishIntro]);

  const scrollToSection = (event) => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const hash = event.currentTarget.hash;
    const id = hash.slice(1);
    const section = document.getElementById(id);
    if (!section) return;
    event.preventDefault();
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    setActivePage(id);
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    section.scrollIntoView({ behavior, block: 'start' });
  };

  return (
    <>
      <a className="skip-link" href="#content" onClick={finishIntro}>Skip to content</a>
      {introPhase !== 'done' && (
        <div className="intro-name" data-leaving={introPhase !== 'name'} aria-hidden="true">
          <div className="intro-name__letters">
            {[...'STEVEN'].map((letter, index) => (
              <span key={index} style={{ '--letter-index': index }}>{letter}</span>
            ))}
          </div>
        </div>
      )}
      <div className="opening" id="home">
        <Header activePage={activePage} pending={introPhase !== 'done'} onSmoothNavigation={scrollToSection} />
        <div className="opening__content" inert={introPhase !== 'done'}>
          <section id="hero" aria-label="Introduction">
            <ResonanceTitle introPhase={introPhase} onIntroComplete={finishIntro} onAvailable={setSceneAvailable} />
            <p className="hero-statement" data-intro-pending={introPhase !== 'done'}>
              {'A space for the things I build, listen to, and watch.'.split(' ').map((word, index) => (
                <Fragment key={index}>
                  {index > 0 && ' '}
                  <span
                    className={`hero-statement__word${['build,', 'listen', 'watch.'].includes(word) ? ' hero-statement__word--accent' : ''}`}
                    style={{ '--word-index': index }}
                  >{word}</span>
                </Fragment>
              ))}
            </p>
          </section>
        </div>
        <FooterTicker pending={introPhase !== 'done'} />
        {introPhase === 'done' && (
          <a className="github-corner-link" href="https://github.com/steven-dev8" target="_blank" rel="noopener noreferrer">
            <span>GitHub</span>
          </a>
        )}
      </div>
      <main id="content" tabIndex={-1} inert={introPhase !== 'done'}>
        <AboutSection pending={introPhase !== 'done'} />
        <ProjectsSection pending={introPhase !== 'done'} />
        <EntertainmentSection pending={introPhase !== 'done'} />
        <ContactSection pending={introPhase !== 'done'} onVisibilityChange={setContactVisible} />
      </main>
      {introPhase === 'done' && <SpotifyPlayer hidden={contactVisible} />}
    </>
  );
}
