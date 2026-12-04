import type { Metadata } from 'next';
import { Inter, Saira_Condensed } from 'next/font/google';
import { ABOUT, DRIVER_NO, MORE, PROJECTS, SKILL_GROUPS, type Job } from '@/lib/content';
import { Background, PrintCV, ProjectGrid } from './client';
import './site.css';

const display = Saira_Condensed({ subsets: ['latin'], weight: ['600', '800'], style: ['normal'], variable: '--f-display' });
const body = Inter({ subsets: ['latin'], variable: '--f-body' });

export const metadata: Metadata = {
  title: 'Amirreza Chami — Résumé',
  description: ABOUT.bio,
};

// Racing-livery résumé: each <section data-sector> is a sector of the road the background car drives with the scroll.
const SECTORS = ['About', 'Spec sheet', 'Projects', 'Laps', 'Academy', 'Trophies', 'Pit lane'];
const Sector = ({ n, id, title, children }: { n: number; id: string; title: string; children: React.ReactNode }) => (
  <section id={id} data-sector className="rs-sector" aria-labelledby={`${id}-h`}>
    <p className="rs-kicker"><span className="rs-flag" aria-hidden />Sector {n} · {SECTORS[n - 1]}</p>
    <h2 id={`${id}-h`}>{title}</h2>
    {children}
  </section>
);

const { name, experience: JOBS, teaching: TA, trophies: TROPHIES, education: EDU } = ABOUT;
const [first, last] = [name.split(' ')[0], name.split(' ').slice(1).join(' ')];
const podium = TROPHIES.filter((t) => t.pos && t.pos <= 3), others = TROPHIES.filter((t) => !podium.includes(t));
const handle = (href: string) => href.replace(/^mailto:/, '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// small solid icons for the printed CV's contact line (same set as the LaTeX résumé)
const Ico = ({ d, box = '0 0 24 24' }: { d: string; box?: string }) => <svg className="cv-ico" viewBox={box} aria-hidden><path d={d} /></svg>;
const ICON = {
  Email: <Ico d="M2 5h20v14H2zm2 2v.5l8 5.5 8-5.5V7l-8 5.5z" />,
  LinkedIn: <Ico d="M3 3h18v18H3zm4 7v8h2.6v-8zm1.3-4a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM11 10v8h2.6v-4.2c0-1.2.4-2 1.5-2s1.3.9 1.3 2V18H19v-4.8c0-2.4-1.2-3.4-3-3.4-1.2 0-2 .6-2.4 1.2V10z" />,
  GitHub: <Ico d="M12 .5a11.5 11.5 0 00-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 015.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.5 11.5 0 0012 .5z" />,
  Pin: <Ico d="M12 1a8 8 0 00-8 8c0 6 8 14 8 14s8-8 8-14a8 8 0 00-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z" />,
};

const Lap = ({ j, n }: { j: Job; n: number }) => (
  <li>
    <span className="rs-lap">Lap {n}</span>
    <div>
      <h3>{j.role} <span>· {j.org}</span></h3>
      <p className="rs-when">{j.when}{j.link && <> · <a href={j.link.href} target="_blank" rel="noreferrer">{j.link.label} ↗</a></>}</p>
      <ul>{j.points.map((p) => <li key={p}>{p}</li>)}</ul>
    </div>
  </li>
);

export default function Site() {
  return (
    <div className={`rs ${display.variable} ${body.variable}`}>
      <Background />
      <header className="rs-nav">
        <a href="#top" className="rs-logo"><b>{DRIVER_NO}</b> A. CHAMI</a>
        <nav aria-label="Sections">
          <a href="#about">About</a><a href="#skills">Specs</a><a href="#projects">Projects</a><a href="#laps">Laps</a><a href="#academy">Education</a><a href="#trophies">Trophies</a><a href="#contact">Contact</a>
        </nav>
        <a href="/" className="rs-back">↺ Back to the island</a>
      </header>

      <main id="top">
        {/* hero: driver card */}
        <section data-sector className="rs-hero" aria-label="Driver">
          <div className="rs-card">
            <div className="rs-card-no" aria-hidden>{DRIVER_NO}</div>
            <img src="/me.jpg" alt={name} width={320} height={400} />
            <div className="rs-card-stripes" aria-hidden />
          </div>
          <div className="rs-hero-text">
            <p className="rs-kicker"><span className="rs-flag" aria-hidden />Driver · #{DRIVER_NO}</p>
            <h1>{first} <em>{last}</em></h1>
            <p className="rs-role">{ABOUT.role}</p>
            <dl className="rs-stats">
              <div><dt>Projects</dt><dd>{PROJECTS.length}</dd></div>
              <div><dt>Podiums</dt><dd>{podium.length}</dd></div>
              <div><dt>Terms as TA</dt><dd>{TA.length}</dd></div>
              <div><dt>GPA</dt><dd>{EDU.gpa.split(' ')[0]}</dd></div>
            </dl>
            <div className="rs-cta">
              <a className="rs-btn primary" href={ABOUT.contact[0].href}>Email me</a>
              <PrintCV />
              {ABOUT.contact.slice(1).map((c) => <a key={c.href} className="rs-btn" href={c.href} target="_blank" rel="noreferrer">{c.label} ↗</a>)}
            </div>
          </div>
        </section>

        <Sector n={1} id="about" title="Who's behind the wheel">
          <p className="rs-lead">{ABOUT.bio}</p>
          <p className="rs-now"><b>Now</b> {JOBS[0].role} at {JOBS[0].org} · TA for {TA[0].org}</p>
        </Sector>

        <Sector n={2} id="skills" title="Spec sheet">
          <ul className="rs-specs">
            {SKILL_GROUPS.map((g) => (
              <li key={g.name}>
                <h3>{g.name}</h3>
                <div className="rs-tacho" role="img" aria-label={`${g.name}: level ${g.level} of 5`}>
                  {[1, 2, 3, 4, 5].map((k) => <i key={k} data-on={k <= g.level} data-red={k === 5 && g.level === 5} />)}
                </div>
                <p>{g.items.join(' · ')}</p>
              </li>
            ))}
          </ul>
        </Sector>

        <Sector n={3} id="projects" title="Garage">
          <ProjectGrid projects={PROJECTS} more={MORE} />
        </Sector>

        <Sector n={4} id="laps" title="Laps so far">
          <ol className="rs-laps">
            {[...JOBS, ...TA].map((j, i) => <Lap key={j.org + j.when} j={j} n={i + 1} />)}
          </ol>
        </Sector>

        <Sector n={5} id="academy" title="Academy">
          <div className="rs-edu">
            <div>
              <h3>{EDU.degree}</h3>
              <p className="rs-when">{EDU.school} · {EDU.when}</p>
              <p>{EDU.grades}</p>
            </div>
            <dl className="rs-stats">
              <div><dt>GPA</dt><dd>{EDU.gpa}</dd></div>
              <div><dt>Credits</dt><dd>{EDU.credits}</dd></div>
            </dl>
          </div>
          <ul className="rs-results">
            {ABOUT.training.map((t) => <li key={t.label}><span className="rs-pos">✓</span>{t.href ? <a href={t.href} target="_blank" rel="noreferrer">{t.label} ↗</a> : t.label}</li>)}
          </ul>
        </Sector>

        <Sector n={6} id="trophies" title="Results">
          <ol className="rs-podium">
            {podium.map((t) => <li key={t.event}><span className="rs-pos">P{t.pos}</span><p>{t.event}<small>{t.where} · {t.when}</small></p></li>)}
          </ol>
          <ul className="rs-results">
            {others.map((t) => <li key={t.event}><span className="rs-pos">{t.pos ? `P${t.pos}` : '·'}</span>{t.event} <small>{t.where}{t.when && ` · ${t.when}`}</small></li>)}
          </ul>
        </Sector>

        <Sector n={7} id="contact" title="Let's talk">
          <p className="rs-lead">Open to internships, freelance work and interesting side projects in IoT, computer vision and product engineering.</p>
          <div className="rs-cta">
            {ABOUT.contact.map((c, i) => <a key={c.href} className={`rs-btn${i ? '' : ' primary'}`} href={c.href} target="_blank" rel="noreferrer">{c.label} ↗</a>)}
            <a href="/" className="rs-btn">↺ Drive the island again</a>
          </div>
        </Sector>
      </main>
      <footer className="rs-foot"><div className="rs-chequer" aria-hidden /><p>© {new Date().getFullYear()} {name}</p></footer>

      {/* printed CV ("Download CV"): the same data in the plain one-page layout of Amir's LaTeX résumé */}
      <article className="rs-cv" aria-hidden>
        <h1>{first} <span>{last}</span></h1>
        <p className="cv-contact">
          {ABOUT.contact.map((c) => <a key={c.href} href={c.href}>{ICON[c.label as keyof typeof ICON]} {handle(c.href).replace('linkedin.com/in/', '').replace('github.com/', '')}</a>)}
          <span>{ICON.Pin} Isfahan</span>
        </p>
        <p>{ABOUT.bio}</p>
        <h2>Experience</h2>
        {JOBS.map((j) => (
          <div key={j.org}>
            <p className="cv-row"><b>{j.role}, {j.org}</b><span>{j.when}</span></p>
            {j.link && <p>Radar Trading Journal | {j.link.label}</p>}
            <ul>{j.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        ))}
        <p className="cv-row"><b>Teaching Assistant, University of Isfahan</b></p>
        <ul>{TA.map((t) => { const [course, prof] = t.org.split(' · '); return <li key={t.when}><b>{course}</b> ({prof}, {t.when.replace(' – ', '–')}). {t.points[0]}</li>; })}</ul>
        <h2>Selected Projects</h2>
        {[...PROJECTS, MORE].map((p) => (
          <div key={p.id}>
            <p className="cv-row"><b>{p.title === 'More on GitHub' ? 'Social Network, BitTorrent and WHOIS' : p.title}{p.status && <i> ({p.status.toLowerCase()})</i>}</b><span>{p.links.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}</span></p>
            <p>{p.description}</p>
          </div>
        ))}
        <h2>Technical Skills</h2>
        {SKILL_GROUPS.map((g) => <p key={g.name}><b>{g.name}</b>&ensp;{g.items.join(', ')}</p>)}
        <h2>Education</h2>
        <p className="cv-row"><b>{EDU.degree}, {EDU.school}</b><span>{EDU.when.replace(' – ', '–')}</span></p>
        <p>GPA {EDU.gpa.replaceAll(' ', '')} ({EDU.credits} credits completed)</p>
        <p><b>Selected grades</b>&ensp;{EDU.grades}</p>
        <h2>Awards and Training</h2>
        <ul>
          {TROPHIES.filter((t) => t.pos).map((t) => <li key={t.event}><b>{t.pos === 2 ? '2nd' : t.pos === 1 ? '1st' : t.pos === 3 ? '3rd' : `${t.pos}th`} place</b>, {t.event}, {t.where} ({t.when})</li>)}
          {ABOUT.training.map((t) => <li key={t.label}>{t.href ? <><b>{t.label.split(' — ')[0]}</b>, {t.label.split(' — ')[1]} (<a href={t.href}>verify certificate</a>)</> : t.label}</li>)}
        </ul>
      </article>
    </div>
  );
}
