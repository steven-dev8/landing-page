import { Fragment, useCallback, useEffect, useState } from 'react';
import ResonanceTitle from './components/ResonanceTitle.jsx';
import AboutSection from './components/AboutSection.jsx';
import ProjectsSection from './components/ProjectsSection.jsx';
import EntertainmentSection from './components/EntertainmentSection.jsx';
import ContactSection from './components/ContactSection.jsx';
import { entertainmentCollection } from './components/entertainmentCollection.js';
import SpotifyPlayer from './components/SpotifyPlayer.jsx';
import useWheelGlide from './useWheelGlide.js';
import { SitePreferences, useSite, useSitePreferences } from './sitePreferences.js';

const pages = [
  { id: 'about', label: 'About', pt: 'Sobre', streaks: [3] },
  { id: 'projects', label: 'Projects', pt: 'Projetos', streaks: [2] },
  { id: 'entertainment', label: 'Entertainment', pt: 'Entretenimento', streaks: [3, 9] },
  { id: 'contact', label: 'Contact', pt: 'Contato', streaks: [4] },
];

const currentPage = () => {
  const id = window.location.hash.slice(1);
  if (entertainmentCollection.some((category) => category.id === id)) return 'entertainment';
  return pages.some((page) => page.id === id) ? id : 'about';
};

function Header({ activePage, pending, onSmoothNavigation }) {
  const { t } = useSite();
  return (
    <header className="site-header" data-intro-pending={pending} inert={pending}>
      <a className="wordmark" href="#home" aria-label={t('Steven — home', 'Steven — início')}>STEVEN</a>
      <nav className="navigation" aria-label={t('Main navigation', 'Navegação principal')}>
        {pages.map(({ id, label, pt, streaks }) => (
          <Fragment key={id}>
            {id === 'contact' && (
              <aside className="header-note" aria-label={t('Personal motto', 'Lema pessoal')}>
                <blockquote className="header-note__quote">
                  <span>{t('“An arrow,', '“Uma flecha,')}</span>
                  <span>{t('not an anchor.”', 'não uma âncora.”')}</span>
                </blockquote>
                <p className="header-note__credit">{t('Words by an unknown writer', 'De autoria desconhecida')}</p>
                <p className="header-note__year">©2026</p>
              </aside>
            )}
            {id === 'contact' && <LanguagePicker />}
          <a href={`#${id}`} aria-label={t(label, pt)} aria-current={activePage === id ? 'location' : undefined}
            onClick={id === 'about' || id === 'contact' ? onSmoothNavigation : undefined}>
            <span className="nav-marker" aria-hidden="true">●</span>
            <span className="nav-label" aria-hidden="true">
              {[...t(label, pt)].map((letter, index) => streaks.includes(index)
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

function LanguagePicker() {
  const { t, language, setLanguage } = useSite();
  const nextLanguage = language === 'en' ? 'pt' : 'en';
  return (
    <button className="site-language" type="button" data-language={language}
      aria-label={t('Switch to Portuguese', 'Mudar para inglês')}
      onClick={() => setLanguage(nextLanguage)}>
      <span className="site-language__back" aria-hidden="true">EN</span>
      <span className="site-language__front" aria-hidden="true">PT</span>
    </button>
  );
}

function FooterTicker({ pending }) {
  const { t } = useSite();
  const text = t('STEVEN - SOFTWARE DEVELOPMENT @2026', 'STEVEN - DESENVOLVIMENTO DE SOFTWARE @2026');
  return (
    <footer className="footer-ticker" data-intro-pending={pending} inert={pending}>
      <p className="visually-hidden">{text}</p>
      <div className="footer-ticker__window" aria-hidden="true">
        <div className="footer-ticker__track">
          {[0, 1].map((copy) => (
            <div className="footer-ticker__group" key={copy}>
              {Array.from({ length: 8 }, (_, index) => (
                <span key={index}>{text}</span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}

export default function App() {
  const preferences = useSitePreferences();
  const { t } = preferences;
  const [activePage, setActivePage] = useState(currentPage);
  const [contactVisible, setContactVisible] = useState(false);

  const [introPhase, setIntroPhase] = useState(() =>
    window.location.hash ? 'done' : 'name');
  const [nameFinished, setNameFinished] = useState(false);
  const [sceneAvailable, setSceneAvailable] = useState(false);
  const finishIntro = useCallback(() => setIntroPhase('done'), []);
  useWheelGlide(introPhase === 'done', 'about');

  useEffect(() => {
    if (introPhase === 'done') return;
    const onKey = (event) => { if (event.key === 'Escape') finishIntro(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', finishIntro, { once: true });
    // A slow or unavailable GPU must never trap visitors in the introduction.
    const timeout = setTimeout(finishIntro, 6000);
    return () => {
      clearTimeout(timeout);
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
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <SitePreferences.Provider value={preferences}>
      <a className="skip-link" href="#content" onClick={finishIntro}>{t('Skip to content', 'Ir para o conteúdo')}</a>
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
          <section id="hero" aria-label={t('Introduction', 'Apresentação')}>
            <ResonanceTitle introPhase={introPhase} onIntroComplete={finishIntro} onAvailable={setSceneAvailable} />
            <p className="hero-statement" data-intro-pending={introPhase !== 'done'}>
              {t('A space for the things I build, listen to, and watch.', 'Um espaço para o que eu crio, ouço e assisto.').split(' ').map((word, index) => (
                <Fragment key={index}>
                  {index > 0 && ' '}
                  <span
                    className={`hero-statement__word${['build,', 'listen', 'watch.', 'crio,', 'ouço', 'assisto.'].includes(word) ? ' hero-statement__word--accent' : ''}`}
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
    </SitePreferences.Provider>
  );
}
