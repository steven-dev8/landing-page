import { useEffect, useRef, useState } from 'react';
import { revealProgress, phaseProgress } from './aboutReveal.js';
import './about.css';
import ScrollLines from './ScrollLines.jsx';
import { useSite } from '../sitePreferences.js';

const lead = 'I’m Carlos Araújo da Costa (Steven), a fourth-year Information Systems student at FURG.';
const leadPt = 'Sou Carlos Araújo da Costa (Steven), estudante do quarto ano de Sistemas de Informação na FURG.';
const paragraphs = [
  {
    id: 'experience',
    en: 'I’ve spent the past two years building software projects.',
    pt: 'Nos últimos dois anos, venho desenvolvendo projetos de software.',
  },
  {
    id: 'interests',
    en: 'I like taking an idea and figuring out how to make it work, from what people see on screen to what happens behind the scenes. When I’m away from the code, I’m usually listening to music or playing games.',
    pt: 'Gosto de pegar uma ideia e descobrir como fazer ela funcionar, do que aparece na tela ao que acontece por trás. Fora do código, geralmente estou ouvindo música ou jogando.',
  },
];
const technologies = [
  { name: 'React', icon: 'react' },
  { name: 'JavaScript', icon: 'javascript' },
  { name: 'TypeScript', icon: 'typescript' },
  { name: 'Vue', icon: 'vue' },
  { name: 'Go', icon: 'go' },
  { name: 'Python', icon: 'python' },
  { name: 'PostgreSQL', icon: 'postgres' },
  { name: 'Docker', icon: 'docker' },
  { name: 'Linux', icon: 'linux-tux' },
  { name: 'Azure', icon: 'azure' },
];

function AboutStack({ pending }) {
  const { t } = useSite();
  const stack = useRef(null);
  const [revealed, setRevealed] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (pending || revealed) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setRevealed(true);
      observer.disconnect();
    }, { rootMargin: '0px 0px -10% 0px' });
    observer.observe(stack.current);
    return () => observer.disconnect();
  }, [pending, revealed]);

  return (
    <ul className="about-stack" ref={stack} aria-label={t('Technologies', 'Tecnologias')} data-revealed={revealed}>
      {technologies.map(({ name, icon }, index) => (
        <li className="about-stack__item" key={icon} tabIndex={0} style={{ '--stack-delay': `${index * 85}ms` }}>
          <img className="about-stack__icon" src={`/brand/stack/${icon}.svg`} width="82" height="82" alt="" />
          <span className="about-stack__name">{name}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AboutSection({ pending }) {
  const { t } = useSite();
  const section = useRef(null);

  useEffect(() => {
    if (pending) return;
    const element = section.current;
    const panels = [...element.querySelectorAll('.about-panel')];
    const textBlocks = [...element.querySelectorAll('.about-reveal')];
    let frame = 0;
    let disposed = false;
    const update = () => {
      frame = 0;
      const viewportHeight = window.innerHeight;
      const remainingScroll = Math.max(0,
        document.documentElement.scrollHeight - viewportHeight - window.scrollY);
      panels.forEach((panel) => {
        const rect = panel.getBoundingClientRect();
        const progress = revealProgress(rect.top, rect.height, viewportHeight, remainingScroll);
        panel.style.setProperty('--photo-progress', phaseProgress(progress, 0.08, 0.85));
        panel.style.setProperty('--name-progress', phaseProgress(progress, 0.5, 0.9));

      });
      const revealAt = viewportHeight * 0.82;
      textBlocks.forEach((block) => {
        if (block.hasAttribute('data-revealed')) return;
        const top = block.getBoundingClientRect().top;
        if (top <= revealAt || (remainingScroll <= 1 && top < viewportHeight)) {
          block.setAttribute('data-revealed', '');
        }
      });
    };
    const schedule = () => { if (!frame && !disposed) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(element);
    // Wrapped lines can change height while the section keeps its min-height.
    [...panels, ...textBlocks].forEach((block) => resize.observe(block));
    document.fonts.ready.then(schedule);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [pending]);

  return (
    <section className="about-section" id="about" ref={section} aria-labelledby="about-label" data-intro-pending={pending}>
      <p className="about-label" id="about-label"><span aria-hidden="true">●</span> {t('ABOUT', 'SOBRE')}</p>
      <div className="about-wrap">
        <p className="about-lead about-reveal"><span className="about-reveal__text">{t(lead, leadPt)}</span></p>
        <div className="about-grid">
          <div className="about-panel about-portrait">
            <div className="about-photo">
              <img src="/images/steven-about.webp" alt={t('Black-and-white portrait of Steven wearing a jersey and a silver chain', 'Retrato em preto e branco de Steven com uma regata e uma corrente prateada')}
                width="899" height="1034" loading="lazy" decoding="async" />
            </div>
            <h2 className="about-name"><ScrollLines text="STEVEN" /></h2>
          </div>
          <div className="about-copy">
            {paragraphs.map(({ id, en, pt }, index) => (
              <p key={id} className={`about-copy__paragraph about-reveal about-copy__paragraph--${index + 1}`}>
                <span className="about-reveal__text">{t(en, pt)}</span>
              </p>
            ))}
            <div className="about-toolkit">
              <p className="about-focus about-reveal">
                <span className="about-reveal__text">{t('Frontend · Backend · Infrastructure', 'Frontend · Backend · Infraestrutura')}</span>
              </p>
              <AboutStack pending={pending} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
