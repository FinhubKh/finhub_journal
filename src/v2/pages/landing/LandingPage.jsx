import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCircleCheck, LuMoon, LuPlus, LuSun } from 'react-icons/lu';
import { BrandLogo } from '../../../components/BrandLogo';
import { ScrollReveal } from '../../../components/common/ScrollReveal';
import SiacLogo from '../../../components/common/SiacLogo';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { V2_BASE } from '../../../lib/basePath';
import {
  FAQS,
  FEATURE_SECTIONS,
  INSTALL_STEPS,
  NAV_LINKS,
  PLATFORM_TOOLS,
  SIAC_STEPS,
  STAT_TILES,
  STEPS,
  TICKER_ITEMS,
  landingCtas,
} from '../../../lib/landingContent';
import { IconButton } from '../../ui/IconButton';
import { FeatureMock, MockAnalytics, MockSiacCard } from './LandingMocks';
import TopTraders from './TopTraders';
import './landing.css';

const to = (path) => `${V2_BASE}${path}`;

function Cta({ cta, size = 'md', className = '' }) {
  const variant = cta.secondary ? 'ghost' : 'primary';
  return (
    <Link className={`v2-btn v2-btn--${variant}${size === 'lg' ? ' v2-btn--lg' : ''} ${className}`} to={to(cta.path)}>
      {cta.label}
    </Link>
  );
}

function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="ld-faq__item">
      <button type="button" className="ld-faq__q" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {q}
        <LuPlus aria-hidden="true" />
      </button>
      {open ? <p id={id} className="ld-faq__a">{a}</p> : null}
    </div>
  );
}

export default function LandingPage() {
  const { isAuthenticated, isAdmin } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const ctas = landingCtas({ isAuthenticated, isAdmin });
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="ld">
      <header className="ld-wrap ld-top" data-scrolled={scrolled || undefined}>
        <div className="v2-glass ld-top__inner">
          <BrandLogo size="md" />
          <nav className="ld-nav" aria-label="Sections">
            {NAV_LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
          </nav>
          <div className="ld-ctas">
            <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
              {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
            </IconButton>
            {ctas.header.map((c) => <Cta key={c.label} cta={c} className={c.secondary ? 'ld-hide-sm' : ''} />)}
          </div>
        </div>
      </header>

      <main>
        <section className="ld-wrap ld-hero">
          <div>
            <h1 className="ld-h1">Everything you need to <em>trade better.</em></h1>
            <p className="ld-hero__sub">
              One platform for journaling, analytics, calendar review, and MT5 sync. Stop guessing. Start improving with data.
            </p>
            <div className="ld-hero__ctas">
              {ctas.hero.map((c) => <Cta key={c.label} cta={c} size="lg" />)}
            </div>
            <p className="ld-hero__note">No credit card. Private by default.</p>
          </div>
          <div className="v2-glass ld-shot">
            <img src="/image/heroSection.png" alt="FinhubKH Journal overview dashboard" width={1600} height={1000} decoding="async" fetchPriority="high" />
          </div>
        </section>

        <div className="ld-ticker" role="group" aria-label="Highlights">
          <div className="ld-ticker__track">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((t, i) => (
              <span key={`${t}-${i}`} className="ld-ticker__item" aria-hidden={i >= TICKER_ITEMS.length || undefined}>{t}</span>
            ))}
          </div>
        </div>

        <TopTraders />

        <section id="platform" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <p className="ld-eyebrow">Meet FinhubKH Journal</p>
              <h2 className="ld-h2">The one platform that lets you do it all</h2>
              <p className="ld-lead">All the tools you need to journal, analyze, and improve — without spreadsheets or scattered notes.</p>
            </ScrollReveal>
            <div className="ld-grid2">
              {PLATFORM_TOOLS.map((t, i) => (
                <ScrollReveal key={t.title} delay={i * 100}>
                  <article className="v2-glass ld-card">
                    <div className="ld-card__bar" />
                    <h3>{t.title}</h3>
                    <p>{t.desc}</p>
                  </article>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <h2 className="ld-h2">Built for serious review sessions</h2>
              <p className="ld-lead">Deep dives into every part of the journal — the same tools you get inside the app.</p>
            </ScrollReveal>
            <div className="ld-features">
              {FEATURE_SECTIONS.map((f) => (
                <div key={f.id} className="ld-feature" data-reverse={f.reverse || undefined}>
                  <ScrollReveal direction={f.reverse ? 'right' : 'left'}>
                    <p className="ld-eyebrow">{f.tag}</p>
                    <h3>{f.title}</h3>
                    <p>{f.desc}</p>
                    <ul className="ld-bullets">
                      {f.bullets.map((b) => <li key={b}><LuCircleCheck aria-hidden="true" />{b}</li>)}
                    </ul>
                  </ScrollReveal>
                  <ScrollReveal direction={f.reverse ? 'left' : 'right'} delay={120}>
                    <FeatureMock type={f.mock} />
                  </ScrollReveal>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="siac" className="ld-section">
          <div className="ld-wrap ld-split">
            <ScrollReveal direction="left">
              <div className="ld-siac__brand">
                <SiacLogo size={44} />
                <div>
                  <p className="ld-eyebrow">SIAC</p>
                  <p className="v2-dim">Securities Investors Association of Cambodia</p>
                </div>
              </div>
              <h2 className="ld-h2 ld-siac__h2">Capital rules, checked from your journal</h2>
              <p className="ld-lead">
                SIAC leads securities trading education in Cambodia, including digital assets. FinhubKH Journal auto-checks
                Master / EA protection rules from your trade history.
              </p>
              <ol className="ld-steps">
                {SIAC_STEPS.map((s) => (
                  <li key={s.n}>
                    <span className="ld-steps__n">{s.n}</span>
                    <div>
                      <h3>{s.title}</h3>
                      <p>{s.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="ld-siac__link">
                <a className="ld-link" href="https://www.siac.org.kh/" target="_blank" rel="noopener noreferrer">Visit siac.org.kh →</a>
              </p>
            </ScrollReveal>
            <ScrollReveal direction="right" delay={100}>
              <MockSiacCard />
            </ScrollReveal>
          </div>
        </section>

        <section id="how-it-works" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <h2 className="ld-h2">How it works</h2>
              <p className="ld-lead">Up and running in minutes, not hours.</p>
            </ScrollReveal>
            <div className="ld-grid3">
              {STEPS.map((s, i) => (
                <ScrollReveal key={s.n} delay={i * 120}>
                  <article className="v2-glass ld-card">
                    <div className="ld-card__n">{s.n}</div>
                    <h3>{s.title}</h3>
                    <p>{s.desc}</p>
                  </article>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        <section id="install" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <p className="ld-eyebrow">MT4 &amp; MT5 sync</p>
              <h2 className="ld-h2">Connect with your investor password</h2>
              <p className="ld-lead">
                Free, read-only sync — nothing to install. An investor password can view history but can never place or modify trades.
              </p>
            </ScrollReveal>
            <div className="ld-grid4">
              {INSTALL_STEPS.map((s, i) => (
                <ScrollReveal key={s.n} delay={(i % 4) * 90} direction="scale">
                  <article className="v2-glass ld-card">
                    <div className="ld-card__badge">{s.n}</div>
                    <h3>{s.title}</h3>
                    <p>{s.desc}</p>
                  </article>
                </ScrollReveal>
              ))}
            </div>
            <div className="ld-hero__ctas ld-hero__ctas--center">
              <Cta cta={ctas.install} size="lg" />
              <a className="v2-btn v2-btn--ghost v2-btn--lg" href="#faq">Read FAQ</a>
            </div>
          </div>
        </section>

        <section className="ld-section">
          <div className="ld-wrap">
            <div className="v2-glass ld-band ld-split">
              <ScrollReveal direction="left">
                <h2 className="ld-h2">Stats that help you trade better</h2>
                <p className="ld-lead">
                  Review every session, tag your setups, and track growth over time. Get the insights you need to refine
                  strategy and stay disciplined.
                </p>
                <div className="ld-tiles">
                  {STAT_TILES.map((s) => (
                    <div key={s.l} className="ld-tile">
                      <div className="ld-tile__v">{s.v}</div>
                      <div className="ld-tile__l">{s.l}</div>
                    </div>
                  ))}
                </div>
              </ScrollReveal>
              <ScrollReveal direction="right" delay={150}>
                <MockAnalytics />
              </ScrollReveal>
            </div>
          </div>
        </section>

        <section id="faq" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <h2 className="ld-h2">Frequently asked questions</h2>
              <p className="ld-lead">Quick answers before you start.</p>
            </ScrollReveal>
            <div className="ld-faq">
              {FAQS.map((f) => <FaqItem key={f.q} q={f.q} a={f.a} />)}
            </div>
          </div>
        </section>

        <section className="ld-wrap">
          <ScrollReveal direction="scale">
            <div className="ld-final">
              <h2 className="ld-h2">Ready to become a more disciplined trader?</h2>
              <p>The one journal that brings logging, analytics, and discipline together. Get started today.</p>
              <Link className="ld-white" to={to(ctas.final.path)}>{ctas.final.label}</Link>
            </div>
          </ScrollReveal>
        </section>
      </main>

      <footer className="ld-wrap ld-foot">
        <div>
          <BrandLogo size="md" as="div" />
          <p className="v2-dim ld-foot__tag">Private trading journal for FinhubKH traders.</p>
        </div>
        <nav className="ld-foot__links" aria-label="Footer">
          <a href="#platform">Platform</a>
          <a href="#features">Features</a>
          <a href="#siac">SIAC</a>
          <a href="#install">Install</a>
          <a href="#faq">FAQ</a>
          <Link to={to('/login')}>Sign in</Link>
        </nav>
      </footer>
    </div>
  );
}
