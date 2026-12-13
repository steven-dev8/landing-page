import { useLayoutEffect, useRef } from 'react';
import { useSite } from '../sitePreferences.js';
import { carouselState, carouselTarget } from './projectsScroll.js';
import './projects.css';

const technologyNames = {
  vue: 'Vue',
  azure: 'Azure',
  cloudflare: 'Cloudflare Pages',
  go: 'Go',
  docker: 'Docker',
  postgres: 'PostgreSQL',
  websocket: 'WebSocket',
  angular: 'Angular',
  java: 'Java',
  spring: 'Spring Boot',
  react: 'React',
  threejs: 'Three.js',
  vitejs: 'Vite',
  sqlite: 'SQLite',
};

const projects = [
  {
    id: 'pollfy',
    title: 'Pollfy',
    description: 'Create polls for group decisions or meeting times and share a link so anyone can vote without an account.',
    stack: ['vue', 'azure', 'go', 'docker', 'postgres'],
    links: [
      { label: 'Open Pollfy', url: 'https://pollfy.vercel.app/' },
      { label: 'GitHub', url: 'https://github.com/steven-dev8/pollfy' },
    ],
  },
  {
    id: 'trugo',
    title: 'TruGo',
    status: 'In development',
    description: 'Go backend for multiplayer Truco Gauderiano, with rooms, teams and live game state over WebSockets.',
    stack: ['go', 'websocket'],
    links: [
      { label: 'GitHub', url: 'https://github.com/steven-dev8/TruGo' },
    ],
  },
  {
    id: 'liftwork',
    title: 'LiftWork',
    status: 'In development',
    description: 'Workout tracker for planning routines, logging sets, reps and weights, and tracking progress over time.',
    stack: ['go', 'postgres', 'docker'],
    links: [
      { label: 'GitHub', url: 'https://github.com/steven-dev8/liftwork' },
    ],
  },
  {
    id: 'gorimweb',
    title: 'GorimWeb',
    status: '25th MPU · FURG · 2026',
    description: 'Carlos Araujo da Costa’s research on restructuring the architecture of a web RPG about water resource management.',
    stack: ['angular', 'java', 'spring', 'websocket'],
    stackLabel: 'Documented web stack',
    links: [
      { label: 'MPU 2026 listing', url: 'https://mpu.furg.br/?id=30&view=category#:~:text=Moderniza%C3%A7%C3%A3o%20do%20GorimWeb' },
      { label: 'Official approval', url: 'https://mpu.furg.br/images/25aMpu/listahomologados/MPU_Homologacao_CIC.pdf#page=16' },
    ],
  },
  {
    id: 'resonance',
    title: 'Resonance',
    description: 'This portfolio pairs a 3D intro and scroll animations with a Go backend that powers the Spotify player.',
    stack: ['react', 'threejs', 'vitejs', 'go', 'sqlite', 'cloudflare', 'azure'],
    links: [
      { label: 'Back to top', url: '#home' },
      { label: 'GitHub', url: 'https://github.com/steven-dev8/landing-page' },
    ],
  },
];

const projectDescriptionsPt = {
  pollfy: 'Crie enquetes para tomar decisões em grupo ou combinar horários. Compartilhe o link para que todos possam votar sem precisar de conta.',
  trugo: 'Backend em Go para Truco Gaudério multiplayer, com salas, duplas e atualização do jogo em tempo real via WebSockets.',
  liftwork: 'Organize seus treinos, registre séries, repetições e cargas e acompanhe sua evolução.',
  gorimweb: 'Pesquisa de Carlos Araújo da Costa sobre a reestruturação da arquitetura de um RPG web de gestão de recursos hídricos.',
  resonance: 'Este site combina uma intro em 3D e animações de rolagem com um backend em Go para o player do Spotify.',
};
const projectLabelsPt = {
  'Open Pollfy': 'Abrir Pollfy',
  'MPU 2026 listing': 'Lista da MPU 2026',
  'Official approval': 'Homologação oficial',
  'Back to top': 'Voltar ao topo',
};

export default function ProjectsSection({ pending }) {
  const section = useRef(null);
  const viewport = useRef(null);
  const track = useRef(null);
  const travel = useRef(0);
  const { t } = useSite();

  useLayoutEffect(() => {
    if (pending) return;
    const host = section.current;
    const rail = track.current;
    let frame = 0;
    let disposed = false;
    const update = () => {
      frame = 0;
      const top = host.getBoundingClientRect().top;
      const state = carouselState(-top, travel.current, projects.length);
      rail.style.transform = `translate3d(${-state.offset}px, 0, 0)`;
    };
    const schedule = () => { if (!disposed && !frame) frame = requestAnimationFrame(update); };
    const measure = () => {
      if (disposed) return;
      travel.current = Math.max(0, rail.scrollWidth - viewport.current.clientWidth);
      host.style.setProperty('--projects-travel', `${travel.current}px`);
      schedule();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport.current);
    observer.observe(rail);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', schedule, { passive: true });
    document.fonts.ready.then(measure);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', schedule);
      rail.style.removeProperty('transform');
      host.style.removeProperty('--projects-travel');
    };
  }, [pending]);

  const goTo = (index, behavior = 'smooth') => {
    const top = section.current.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: top + carouselTarget(index, projects.length, travel.current),
      behavior,
    });
  };

  return (
    <section
      id="projects"
      className="projects-section"
      ref={section}
      aria-labelledby="projects-heading"
      data-intro-pending={pending}
      data-scroll-carousel="true"
    >
      <div className="projects-sticky">
        <div className="projects-header">
          <h2 id="projects-heading"><span aria-hidden="true">●</span> {t('PROJECTS', 'PROJETOS')}</h2>
        </div>
        <div className="projects-viewport" ref={viewport}>
          <div className="projects-track" ref={track}>
            {projects.map((project, index) => (
              <article className="project-card" key={project.id} tabIndex={0}
                aria-labelledby={`${project.id}-title`}
                onFocus={() => {
                  // Bring an off-screen card into view when reached by keyboard.
                  // Focus may scroll an overflow:hidden viewport independently of the rail.
                  viewport.current.scrollLeft = 0;
                  const card = track.current.children[index];
                  const bounds = card.getBoundingClientRect();
                  const frame = viewport.current.getBoundingClientRect();
                  if (bounds.left < frame.left - 1 || bounds.right > frame.right + 1) goTo(index, 'instant');
                }}>
                {project.image && <img className="project-card__image" src={project.image}
                  alt="" loading="lazy" decoding="async" />}
                <div className="project-card__content">
                  <h3 id={`${project.id}-title`}>{project.title}</h3>
                  <div className="project-card__details">
                    <div className="project-card__description">
                      {project.status && <p className="project-card__status">{t(project.status, project.status === 'In development' ? 'Em desenvolvimento' : project.status)}</p>}
                      <p>{t(project.description, projectDescriptionsPt[project.id])}</p>
                      {project.stackLabel && <p className="project-card__stack-label">{t(project.stackLabel, 'Stack documentada')}</p>}
                    </div>
                  </div>
                  <ul className="project-card__stack" aria-label={t(project.stackLabel ?? 'Technologies', project.stackLabel ? 'Stack documentada' : 'Tecnologias')}>
                    {project.stack.map((icon) => (
                      <li key={icon}>
                        <img src={`/brand/stack/${icon}.svg`} alt={technologyNames[icon]} title={technologyNames[icon]}
                          width="22" height="22" />
                      </li>
                    ))}
                  </ul>
                  <div className="project-card__actions">
                    <div className="project-card__links" aria-label={t(`${project.title} links`, `Links de ${project.title}`)}>
                      {project.links.map(({ label, url }) => (
                        <a key={label} href={url} target={url.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">{t(label, projectLabelsPt[label] ?? label)}</a>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
