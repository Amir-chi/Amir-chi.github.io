'use client';
import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Project } from '@/lib/content';

export const Background = dynamic(() => import('./RoadCar'), { ssr: false });

// "Download CV": the page has a print stylesheet that turns it into a clean one-page résumé
export const PrintCV = () => <button className="rs-btn" onClick={() => print()}>Download CV</button>;

// livery cards; a card opens a native <dialog> (focus trap, Esc to close) with the gallery and details
export function ProjectGrid({ projects, more }: { projects: Project[]; more: Project }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Project | null>(null), [shot, setShot] = useState(0);
  const show = (p: Project) => { setOpen(p); setShot(0); dlg.current!.showModal(); };
  return (
    <>
      <ul className="rs-garage">
        {projects.map((p, i) => (
          <li key={p.id} style={{ '--c': p.color } as React.CSSProperties}>
            <button className="rs-livery" onClick={() => show(p)} aria-haspopup="dialog">
              <span className="rs-livery-no" aria-hidden>#{String(i + 1).padStart(2, '0')}</span>
              {p.images[0] && <img src={p.images[0].src} alt="" loading="lazy" />}
              <span className="rs-livery-body">
                <strong>{p.title}{p.status && <span className="badge">{p.status}</span>}</strong>
                <span>{p.tagline}</span>
                <span className="rs-chips">{p.tech.slice(0, 4).map((t) => <i key={t}>{t}</i>)}</span>
              </span>
            </button>
          </li>
        ))}
        <li style={{ '--c': more.color } as React.CSSProperties}>
          <a className="rs-livery rs-more" href={more.links[0]?.href} target="_blank" rel="noreferrer">
            <span className="rs-livery-no" aria-hidden>+</span>
            <span className="rs-livery-body"><strong>{more.title} ↗</strong><span>{more.description}</span></span>
          </a>
        </li>
      </ul>
      <dialog ref={dlg} className="rs-dialog" aria-labelledby="rs-dlg-h" onClose={() => setOpen(null)} onClick={(e) => e.target === dlg.current && dlg.current.close()}>
        {open && (
          <div style={{ '--c': open.color } as React.CSSProperties}>
            {open.images.length > 0 && (
              <figure>
                <img src={open.images[shot].src} alt={open.images[shot].alt} />
                {open.images.length > 1 && <div className="rs-dots">{open.images.map((m, k) => <button key={m.src} aria-label={`Screenshot ${k + 1}`} aria-pressed={k === shot} onClick={() => setShot(k)} />)}</div>}
              </figure>
            )}
            <div className="rs-dialog-body">
              <h3 id="rs-dlg-h">{open.title}</h3>
              <p className="rs-role">{open.tagline}</p>
              <p>{open.description}</p>
              <ul className="rs-hl">{open.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
              <p className="rs-chips">{open.tech.map((t) => <i key={t}>{t}</i>)}</p>
              <div className="rs-cta">
                {open.links.map((l) => <a key={l.href} className="rs-btn" href={l.href} target="_blank" rel="noreferrer">{l.label} ↗</a>)}
                <button className="rs-btn primary" onClick={() => dlg.current!.close()} autoFocus>Close</button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
