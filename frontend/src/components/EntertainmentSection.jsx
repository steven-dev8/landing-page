import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { entertainmentCollection } from './entertainmentCollection.js';
import { carouselState, carouselTarget } from './projectsScroll.js';
import './entertainment.css';
import { useSite } from '../sitePreferences.js';

const categoriesPt = {
  Films: 'Filmes', Games: 'Jogos', Music: 'Música',
};
const factsPt = {
  'Directed by': 'Direção', Year: 'Ano', Starring: 'Elenco',
  Developer: 'Estúdio', Genre: 'Gênero', Artist: 'Artista', Album: 'Álbum',
  'Action RPG': 'RPG de ação', 'Survival horror': 'Terror de sobrevivência',
};
const wheelGestureIdle = 160;
const artDirectory = '/images/entertainment';

export default function EntertainmentSection({ pending }) {
  const { t } = useSite();
  const gallery = useRef(null);
  const topbar = useRef(null);
  const shelves = useRef([]);
  const [activeShelf, setActiveShelf] = useState(0);
  const [selected, setSelected] = useState(() => entertainmentCollection.map(() => 0));

  useLayoutEffect(() => {
    const root = gallery.current;
    const bar = topbar.current;
    const scenes = shelves.current.map((section) => ({
      section,
      rail: section.querySelector('.entertainment-shelf__rail'),
      travel: 0,
    }));
    let barHeight = 0;
    let frame = 0;
    let wheelIdle = 0;

    const update = () => {
      frame = 0;
      const galleryTop = root.getBoundingClientRect().top;
      if (galleryTop > window.innerHeight) return;
      if (galleryTop <= window.innerHeight * 0.82 && !bar.hasAttribute('data-revealed')) {
        bar.setAttribute('data-revealed', '');
      }
      let current = 0;
      const indices = scenes.map(({ section, rail, travel }, shelfIndex) => {
        const top = section.getBoundingClientRect().top;
        if (top <= barHeight + 2) current = shelfIndex;
        const { offset, index } = carouselState(barHeight - top, travel, rail.children.length);
        rail.style.transform = `translate3d(${-offset}px, 0, 0)`;
        return index;
      });
      const scrollEnd = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollEnd <= 2) {
        current = Math.max(0, scenes.findIndex(({ section }) => `#${section.id}` === window.location.hash));
      } else if (window.scrollY >= scrollEnd - 2) {
        current = scenes.length - 1;
      }
      setActiveShelf(current);
      setSelected((previous) => indices.every((index, i) => index === previous[i]) ? previous : indices);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const measure = () => {
      barHeight = bar.offsetHeight;
      root.style.setProperty('--entertainment-bar-height', `${barHeight}px`);
      for (const scene of scenes) {
        const { rail, section } = scene;
        const first = rail.firstElementChild;
        const last = rail.lastElementChild;
        scene.travel = last.getBoundingClientRect().left - first.getBoundingClientRect().left;
        section.style.setProperty('--entertainment-travel', `${scene.travel}px`);
      }
      schedule();
    };
    const holdWheel = (event) => {
      event.preventDefault();
      window.clearTimeout(wheelIdle);
      wheelIdle = window.setTimeout(() => { wheelIdle = 0; }, wheelGestureIdle);
    };
    const onWheel = (event) => {
      if (!event.cancelable || event.ctrlKey || event.shiftKey ||
        !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (wheelIdle) {
        holdWheel(event);
        return;
      }

      const shelfIndex = scenes.findLastIndex(({ section }) => section.getBoundingClientRect().top <= barHeight + 2);
      if (shelfIndex < 0) return;
      const scene = scenes[shelfIndex];
      if (scene.travel <= 0) return;
      const position = barHeight - scene.section.getBoundingClientRect().top;
      const count = scene.rail.children.length;
      const { index } = carouselState(position, scene.travel, count);
      const direction = Math.sign(event.deltaY);
      const previousShelf = scenes[shelfIndex - 1];
      if (direction < 0 && index === 0 && previousShelf) {
        holdWheel(event);
        const top = window.scrollY + previousShelf.section.getBoundingClientRect().top - barHeight;
        window.scrollTo({ top: top + previousShelf.travel, behavior: 'smooth' });
        return;
      }

      const nextShelf = scenes[shelfIndex + 1];
      if (direction > 0 && index === count - 1 && nextShelf) {
        holdWheel(event);
        nextShelf.section.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }

      const next = index + direction;
      if (position > scene.travel + 2 || next < 0 || next >= count) return;

      holdWheel(event);
      const offset = carouselTarget(next, count, scene.travel);
      window.scrollTo({ top: window.scrollY - position + offset, behavior: 'smooth' });
    };

    const resize = new ResizeObserver(measure);
    resize.observe(bar);
    resize.observe(root);
    root.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('hashchange', schedule);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      resize.disconnect();
      root.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('hashchange', schedule);
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(frame);
      window.clearTimeout(wheelIdle);
    };
  }, []);

  const selectItem = (shelfIndex, itemIndex, behavior) => {
    const section = shelves.current[shelfIndex];
    const travel = parseFloat(section.style.getPropertyValue('--entertainment-travel')) || 0;
    const offset = carouselTarget(itemIndex, entertainmentCollection[shelfIndex].items.length, travel);
    const top = section.getBoundingClientRect().top + window.scrollY - topbar.current.offsetHeight;
    window.scrollTo({ top: top + offset, behavior });
  };

  return (
    <section id="entertainment" className="entertainment" ref={gallery}
      aria-labelledby="entertainment-heading" data-intro-pending={pending}>
      <div className="entertainment__header" ref={topbar}>
        <div className="entertainment__heading-group">
          <h2 id="entertainment-heading" className="entertainment__heading">
            <span className="entertainment__label"><span aria-hidden="true">●</span> {t('ENTERTAINMENT', 'ENTRETENIMENTO')}</span>
          </h2>
          <p className="entertainment__subtitle entertainment__label">{t('My Favorites', 'Meus favoritos')}</p>
        </div>
        <nav className="entertainment__nav" aria-label={t('Entertainment categories', 'Categorias de entretenimento')}>
          {entertainmentCollection.map(({ id, name }, index) => (
            <a key={id} href={`#${id}`} aria-current={activeShelf === index ? 'location' : undefined}>
              <span className="entertainment__label">{t(name, categoriesPt[name])}</span>
            </a>
          ))}
        </nav>
      </div>
      <div>
        {entertainmentCollection.map(({ id, name, format, labels, items }, shelfIndex) => {
          const item = items[selected[shelfIndex]];
          return (
            <section id={id} key={id} ref={(element) => { shelves.current[shelfIndex] = element; }}
              className="entertainment-shelf" data-format={format} aria-label={t(name, categoriesPt[name])}>
              <div className="entertainment-shelf__frame">
                <div className="entertainment-shelf__info" aria-live="polite">
                  <div className="entertainment-shelf__record" key={item.title}>
                    <h3>{item.title}</h3>
                    <dl>
                      {labels.map((label, index) => (
                        <Fragment key={label}>
                          <dt>{t(label, factsPt[label])}</dt>
                          <dd>{t(item.facts[index], factsPt[item.facts[index]] ?? item.facts[index])}</dd>
                        </Fragment>
                      ))}
                    </dl>
                  </div>
                </div>
                <div className="entertainment-shelf__viewport">
                  <div className="entertainment-shelf__rail">
                    {items.map(({ title, art }, itemIndex) => (
                      <button className="entertainment-item" type="button" key={art}
                        aria-label={title}
                        aria-pressed={itemIndex === selected[shelfIndex]}
                        onClick={() => selectItem(shelfIndex, itemIndex, 'smooth')}
                        onFocus={(event) => {
                          if (event.currentTarget.matches(':focus-visible')) selectItem(shelfIndex, itemIndex, 'instant');
                        }}>
                        {format === 'disc' ? (
                          <>
                            <span className="entertainment-disc__object" aria-hidden="true">
                              <span className="entertainment-disc__edge" />
                              <span className="entertainment-disc__face"
                                style={{ '--disc-art': `url("${artDirectory}/${art}.webp")` }} />
                            </span>
                            <span className="entertainment-disc__name">{title}</span>
                          </>
                        ) : (
                          <span className="entertainment-cover">
                            <img className="entertainment-cover__art" src={`${artDirectory}/${art}.webp`}
                              alt="" decoding="async" />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
