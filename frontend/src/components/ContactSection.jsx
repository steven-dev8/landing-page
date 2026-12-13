import { useLayoutEffect, useRef } from 'react';
import './contact.css';
import { useSite } from '../sitePreferences.js';

const email = 'stevenndev8@gmail.com';
const signature = [...'STEVEN'];
const services = [
  'Software Development',
  'Landing Pages',
  'Backend & API Development',
  'Deployment & Cloud Infrastructure',
];
const servicesPt = [
  'Desenvolvimento de software',
  'Landing pages',
  'Backend e APIs',
  'Deploy e infra em nuvem',
];
const profiles = [
  { name: 'GitHub', url: 'https://github.com/steven-dev8' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/in/carlos-costa-952763328/' },
  { name: 'Instagram', url: 'https://www.instagram.com/eu.stevenkkk/' },
  { name: 'Spotify', url: 'https://open.spotify.com/user/31ex3rxc6sfxvhstmcsgbdawtlbu' },
  { name: 'Letterboxd', url: 'https://boxd.it/i6Owh' },
  { name: 'Steam', url: 'https://steamcommunity.com/profiles/76561199142554834/' },
];

export default function ContactSection({ pending, onVisibilityChange }) {
  const section = useRef(null);
  const { t } = useSite();

  useLayoutEffect(() => {
    if (pending) return;
    const element = section.current;
    let frame = 0;
    let visible;
    const update = () => {
      frame = 0;
      const { top, bottom, height } = element.getBoundingClientRect();
      const viewport = window.innerHeight;
      const inView = top < viewport && bottom > 0;
      if (inView !== visible) {
        visible = inView;
        onVisibilityChange(inView);
      }
      const progress = Math.min(1, Math.max(0, (viewport - top) / Math.min(height, viewport)));
      const offset = (progress - 1) * Math.min(190, viewport * 0.23);
      element.style.setProperty('--contact-shift', `${offset}px`);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule);
    resize.observe(element);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      element.style.removeProperty('--contact-shift');
    };
  }, [pending, onVisibilityChange]);

  const moveAcrossSignature = (event) => {
    if (event.pointerType !== 'mouse') return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const cursor = (event.clientX - left) / width;
    for (const [index, letter] of Array.from(event.currentTarget.children).entries()) {
      const distance = Math.abs(cursor - (index + 0.5) / signature.length);
      const influence = Math.max(0, 1 - distance / 0.48);
      letter.style.setProperty('--contact-letter-weight', Math.round(150 + influence * 750));
    }
  };

  const resetSignature = (event) => {
    for (const letter of event.currentTarget.children) letter.style.removeProperty('--contact-letter-weight');
  };

  return (
    <section id="contact" className="contact-section" ref={section}
      aria-labelledby="contact-heading" data-intro-pending={pending}>
      <div className="contact-section__surface">
        <h2 className="contact-section__heading" id="contact-heading"><span aria-hidden="true">●</span> {t('CONTACT', 'CONTATO')}</h2>
        <div className="contact-section__body">
          <div className="contact-section__intro">
            <p className="contact-section__greeting">{t('Say hello', 'Diga olá')}</p>
            <a className="contact-section__email" href={`mailto:${email}`}>{email}</a>
            <p className="contact-section__availability">
              <span><span className="contact-section__status-dot" aria-hidden="true" />{t('Available for projects', 'Disponível para projetos')}</span>
              <span>{t('Working with clients worldwide', 'Atendo clientes no mundo todo')}</span>
            </p>
          </div>
          <div className="contact-section__services">
            <h3>{t('Services', 'Serviços')}</h3>
            <ul>
              {t(services, servicesPt).map((service) => <li key={service}>{service}</li>)}
            </ul>
          </div>
          <nav className="contact-section__links" aria-labelledby="contact-links-heading">
            <h3 id="contact-links-heading">Links</h3>
            {profiles.map(({ name, url }) => (
              <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name} <span aria-hidden="true">→</span></a>
            ))}
          </nav>
        </div>
        <div className="contact-section__signature">
          <p onPointerMove={moveAcrossSignature} onPointerLeave={resetSignature}>
            {signature.map((letter, index) => <span key={index}>{letter}</span>)}
          </p>
        </div>
        <footer className="contact-section__footer">
          <span>© 2026 Steven</span>
          <a href="#home">{t('Back to top', 'Voltar ao topo')} <span aria-hidden="true">↑</span></a>
        </footer>
      </div>
    </section>
  );
}
