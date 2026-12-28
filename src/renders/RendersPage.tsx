import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ZoomIn } from 'lucide-react';
import { useGlide } from '../lib/glide';
import {
  BEFORE_AFTER_COMPARE,
  RENDER_SOURCES,
  RENDERS_SECTIONS,
  STUDIO_RENDERS,
  filterRenders,
  readRendersSection,
  type RenderCategory,
  type RenderSection,
  type StudioRender,
} from './rendersData';
import '../furniture/pages.css';
import './renders.css';

interface LightboxImage {
  src: string;
  title: string;
  alt: string;
  caption?: string;
}

const imageUrl = (id: string) => `${import.meta.env.BASE_URL}studio-renders/${id}.jpg`;

function RenderCard({
  item,
  onOpen,
  eager = false,
}: {
  item: StudioRender;
  onOpen: (image: LightboxImage) => void;
  eager?: boolean;
}) {
  const src = imageUrl(item.id);
  return (
    <figure className={`rs-card glass${item.wide ? ' is-wide' : ''}`}>
      <button
        type="button"
        className="rs-thumb"
        aria-label={`Open ${item.title} full screen`}
        onClick={() => onOpen({ src, title: item.title, alt: item.alt, caption: item.caption })}
      >
        <img src={src} alt={item.alt} loading={eager ? 'eager' : 'lazy'} />
        <span className="rs-zoom" aria-hidden="true"><ZoomIn size={16} /></span>
      </button>
      <figcaption className="rs-cap">
        <div className="rs-cap-text">
          <b>{item.title}</b>
          <span>{item.caption}</span>
        </div>
        <a className="rs-link" href={item.roomHash}>
          {item.roomLabel}
          <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </figcaption>
    </figure>
  );
}

export default function RendersPage() {
  const [section, setSection] = useState<RenderSection>(() => readRendersSection(window.location.hash));
  const [split, setSplit] = useState(50);
  const [active, setActive] = useState<LightboxImage | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const segRef = useGlide<HTMLDivElement>();

  useEffect(() => {
    const sync = () => {
      if (/^#\/renders(?:[/?]|$)/.test(window.location.hash)) {
        setSection(readRendersSection(window.location.hash));
      }
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (active && !dialog.open) dialog.showModal();
    else if (!active && dialog.open) dialog.close();
  }, [active]);

  const pick = (next: RenderSection) => {
    setSection(next);
    const hash = next === 'all' ? '#/renders' : `#/renders/${next}`;
    history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${hash}`);
  };

  const hero = STUDIO_RENDERS.find((r) => r.hero);
  const outside = filterRenders('outside').filter((r) => !r.hero);
  const shared = filterRenders('shared');
  const rooms = filterRenders('rooms');

  const show = (id: Exclude<RenderSection, 'all'>) => section === 'all' || section === id;

  const renderSection = (id: RenderCategory, heading: string, note: string | null, items: readonly StudioRender[]) => (
    <section key={id} className="rs-section" aria-labelledby={`rs-h-${id}`}>
      <div className="rs-head">
        <h3 id={`rs-h-${id}`}>{heading}</h3>
        {note && <p>{note}</p>}
      </div>
      <div className="rs-grid">
        {items.map((item) => (
          <RenderCard key={item.id} item={item} onOpen={setActive} />
        ))}
      </div>
    </section>
  );

  const beforeSrc = imageUrl(BEFORE_AFTER_COMPARE.before.id);
  const afterSrc = imageUrl(BEFORE_AFTER_COMPARE.after.id);

  return (
    <div className="fc-page rs-page">
      <div className="vv-title">
        <h2>Studio renders. <em>Tower to room.</em></h2>
        <p>Full-size Cycles renders built with OpenPBR reference values, plan sheets A01–A02 and site photo references.</p>
      </div>

      <div className="fc-bar rs-bar">
        <div ref={segRef} className="fc-seg glide rs-seg" role="group" aria-label="Render sections">
          {RENDERS_SECTIONS.map((choice) => (
            <button
              key={choice.id}
              type="button"
              aria-pressed={section === choice.id}
              onClick={() => pick(choice.id)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      </div>

      {hero && show('outside') && (
        <figure className="rs-hero glass">
          <button
            type="button"
            className="rs-thumb"
            aria-label={`Open ${hero.title} full screen`}
            onClick={() => setActive({ src: imageUrl(hero.id), title: hero.title, alt: hero.alt, caption: hero.caption })}
          >
            <img src={imageUrl(hero.id)} alt={hero.alt} />
            <span className="rs-zoom" aria-hidden="true"><ZoomIn size={18} /></span>
          </button>
          <figcaption className="rs-cap">
            <div className="rs-cap-text">
              <b>{hero.title}</b>
              <span>{hero.caption}</span>
            </div>
            <a className="rs-link" href={hero.roomHash}>
              {hero.roomLabel}
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </figcaption>
        </figure>
      )}

      {show('outside') && renderSection('outside', 'Outside', null, outside)}

      {show('shared') && renderSection(
        'shared',
        'Shared spaces',
        'The Surf lobby follows the floor plan. The study lounge is a concept based on public photos.',
        shared,
      )}

      {show('rooms') && renderSection('rooms', 'Rooms', null, rooms)}

      {show('compare') && (
        <section className="rs-section" aria-labelledby="rs-h-compare">
          <div className="rs-head">
            <h3 id="rs-h-compare">{BEFORE_AFTER_COMPARE.heading}</h3>
            <p>{BEFORE_AFTER_COMPARE.note}</p>
          </div>

          <div className="rs-wipe glass">
            <div className="rs-wipe-stage">
              <img src={afterSrc} alt={BEFORE_AFTER_COMPARE.after.alt} className="rs-wipe-base" />
              <img
                src={beforeSrc}
                alt={BEFORE_AFTER_COMPARE.before.alt}
                className="rs-wipe-top"
                style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
              />
              <span className="rs-wipe-line" style={{ left: `${split}%` }} aria-hidden="true" />
              <span className="rs-badge is-left">Original</span>
              <span className="rs-badge is-right">Updated</span>
            </div>
            <div className="rs-wipe-controls">
              <label htmlFor="rs-wipe-range">Compare original and updated kitchen render</label>
              <input
                id="rs-wipe-range"
                type="range"
                min={0}
                max={100}
                value={split}
                onChange={(event) => setSplit(Number(event.target.value))}
              />
              <a className="rs-link" href={BEFORE_AFTER_COMPARE.roomHash}>
                {BEFORE_AFTER_COMPARE.roomLabel}
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="rs-grid">
            <figure className="rs-card glass">
              <button
                type="button"
                className="rs-thumb"
                aria-label={`Open ${BEFORE_AFTER_COMPARE.before.title} full screen`}
                onClick={() => setActive({ src: beforeSrc, title: BEFORE_AFTER_COMPARE.before.title, alt: BEFORE_AFTER_COMPARE.before.alt })}
              >
                <img src={beforeSrc} alt={BEFORE_AFTER_COMPARE.before.alt} loading="lazy" />
                <span className="rs-zoom" aria-hidden="true"><ZoomIn size={16} /></span>
              </button>
              <figcaption className="rs-cap">
                <div className="rs-cap-text">
                  <b>{BEFORE_AFTER_COMPARE.before.title}</b>
                  <span>Earlier dollhouse kitchen pass</span>
                </div>
              </figcaption>
            </figure>
            <figure className="rs-card glass">
              <button
                type="button"
                className="rs-thumb"
                aria-label={`Open ${BEFORE_AFTER_COMPARE.after.title} full screen`}
                onClick={() => setActive({ src: afterSrc, title: BEFORE_AFTER_COMPARE.after.title, alt: BEFORE_AFTER_COMPARE.after.alt })}
              >
                <img src={afterSrc} alt={BEFORE_AFTER_COMPARE.after.alt} loading="lazy" />
                <span className="rs-zoom" aria-hidden="true"><ZoomIn size={16} /></span>
              </button>
              <figcaption className="rs-cap">
                <div className="rs-cap-text">
                  <b>{BEFORE_AFTER_COMPARE.after.title}</b>
                  <span>OpenPBR materials, full-height enclosure and daylight</span>
                </div>
              </figcaption>
            </figure>
          </div>
        </section>
      )}

      <section className="rs-sources glass" aria-labelledby="rs-h-sources">
        <h3 id="rs-h-sources">Sources and estimates</h3>
        <dl className="rs-sources-grid">
          {RENDER_SOURCES.map((source) => (
            <div key={source.heading}>
              <dt>{source.heading}</dt>
              <dd>{source.body}</dd>
            </div>
          ))}
        </dl>
        <p className="rs-attribution">
          Sand footprint © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.
          {' '}14 final renders plus 1 before-and-after comparison image.
        </p>
      </section>

      <dialog
        ref={dialogRef}
        className="rs-dialog"
        aria-label={active ? `Full-size render: ${active.title}` : 'Full-size render'}
        onCancel={(event) => {
          event.preventDefault();
          setActive(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget || (event.target as HTMLElement).tagName === 'IMG') {
            setActive(null);
          }
        }}
      >
        <button type="button" className="rs-dialog-close" onClick={() => setActive(null)} autoFocus>
          Close
        </button>
        {active && (
          <div className="rs-dialog-body" onClick={() => setActive(null)}>
            <img src={active.src} alt={active.alt} />
            <p className="rs-dialog-caption">
              <b>{active.title}</b>
              {active.caption ? ` — ${active.caption}` : ''}
            </p>
          </div>
        )}
      </dialog>
    </div>
  );
}
