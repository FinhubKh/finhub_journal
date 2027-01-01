import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCircleCheck, LuMenu, LuPlus, LuShieldCheck, LuX } from 'react-icons/lu';
import { BrandLogo } from '../../../components/BrandLogo';
import { ScrollReveal } from '../../../components/common/ScrollReveal';
import SiacLogo from '../../../components/common/SiacLogo';
import { useAuth } from '../../../context/AuthContext';
import { V2_BASE } from '../../../lib/basePath';
import {
  FAQS,
  FEATURE_SECTIONS,
  HERO_TRUST,
  INSTALL_STEPS,
  NAV_LINKS,
  SIAC_STEPS,
  TICKER_ITEMS,
  landingCtas,
} from '../../../lib/landingContent';
import { listMt5BrokersSorted, OTHER_BROKER_ID } from '../../../data/mt5Brokers';
import { SIAC_ENABLED } from '../../../lib/siacView';
import { FeatureMock, MockHero, MockSiacCard } from './LandingMocks';
import TopTraders from './TopTraders';
import { IconButton } from '../../ui/IconButton';
import ThemeToggle from '../../ui/ThemeToggle';
import './landing.css';

const to = (path) => `${V2_BASE}${path}`;

const SUPPORTED_BROKERS = listMt5BrokersSorted().filter(
  (b) => b.id !== OTHER_BROKER_ID && b.logo,
);

function Cta({ cta, size = 'md', className = '' }) {
  const variant = cta.secondary ? 'ghost' : 'primary';
  const classNameFull = `v2-btn v2-btn--${variant}${size === 'lg' ? ' v2-btn--lg' : ''} ${className}`;
  if (cta.href) {
    return (
      <a className={classNameFull} href={cta.href}>
        {cta.label}
      </a>
    );
  }
  return (
    <Link className={classNameFull} to={to(cta.path)}>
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
      <p id={id} className="ld-faq__a" hidden={!open}>{a}</p>
    </div>
  );
}

export default function LandingPage() {
  const { isAuthenticated, isAdmin } = useAuth();
  const ctas = landingCtas({ isAuthenticated, isAdmin });
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const headerRef = useRef(null);
  const menuBtnRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Phone / tablet section menu: closes on Escape (focus back to its button) or a tap outside.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      menuBtnRef.current?.focus();
    };
    const onDown = (e) => {
      if (!headerRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="ld">
      <header ref={headerRef} className="ld-wrap ld-top" data-scrolled={scrolled || undefined}>
        <div className="v2-glass ld-top__inner">
          <BrandLogo size="md" />
          <nav className="ld-nav" aria-label="Sections">
            {NAV_LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
            <Link to={to('/pricing')}>Pricing</Link>
          </nav>
          <div className="ld-ctas">
            <ThemeToggle />
            {ctas.header.map((c) => <Cta key={c.label} cta={c} className={c.secondary ? 'ld-hide-sm' : ''} />)}
            <IconButton
              ref={menuBtnRef}
              label={menuOpen ? 'Close menu' : 'Open menu'}
              className="ld-menu-btn"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <LuX aria-hidden="true" /> : <LuMenu aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
        <nav id={menuId} className="v2-glass ld-menu" aria-label="Menu" hidden={!menuOpen}>
          {NAV_LINKS.map((l) => <a key={l.href} href={l.href} onClick={closeMenu}>{l.label}</a>)}
          <Link to={to('/pricing')} onClick={closeMenu}>Pricing</Link>
          {ctas.header.filter((c) => c.secondary).map((c) => (c.href ? (
            <a key={c.label} className="ld-menu__cta" href={c.href}>{c.label}</a>
          ) : (
            <Link key={c.label} className="ld-menu__cta" to={to(c.path)} onClick={closeMenu}>{c.label}</Link>
          )))}
        </nav>
      </header>

      <main>
        <section className="ld-wrap ld-hero">
          <div>
            <h1 className="ld-h1">Your MT5 trades,<br />journaled automatically.</h1>
            <p className="ld-hero__sub">
              Sync closed trades with a read-only investor password, then review them with analytics, a calendar, and PnL cards you can share.
            </p>
            <div className="ld-hero__ctas">
              {ctas.hero.map((c) => <Cta key={c.label} cta={c} size="lg" />)}
            </div>
            <ul className="ld-trust" aria-label="MetaTrader connection">
              {HERO_TRUST.map((t) => <li key={t}><LuShieldCheck aria-hidden="true" />{t}</li>)}
            </ul>
            <p className="ld-hero__note">Free. No credit card. Private by default.</p>
          </div>
          <MockHero />
        </section>

        <div className="ld-ticker" role="group" aria-label="Highlights">
          <div className="ld-ticker__track">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((t, i) => (
              <span key={`${t}-${i}`} className="ld-ticker__item" aria-hidden={i >= TICKER_ITEMS.length || undefined}>{t}</span>
            ))}
          </div>
        </div>

        <section className="ld-section ld-section--tight" aria-labelledby="ld-brokers-heading">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <p className="ld-eyebrow">Brokers</p>
              <h2 id="ld-brokers-heading" className="ld-h2">Works with the brokers you already use</h2>
              <p className="ld-lead">
                Pick your broker and server when you connect — or type a custom server if yours isn&apos;t listed.
                Grayed brokers are coming soon.
              </p>
            </ScrollReveal>
            <ul className="ld-brokers">
              {SUPPORTED_BROKERS.map((b) => (
                <li
                  key={b.id}
                  className={`ld-broker${b.comingSoon ? ' ld-broker--soon' : ''}`}
                  aria-disabled={b.comingSoon || undefined}
                >
                  <img
                    src={b.logo}
                    alt=""
                    width={48}
                    height={48}
                    loading="lazy"
                    decoding="async"
                  />
                  <span>{b.name}</span>
                  {b.comingSoon ? <em className="ld-broker__soon">Coming soon</em> : null}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="features" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <p className="ld-eyebrow">Meet Finhub Desk</p>
              <h2 className="ld-h2">Built for serious review sessions</h2>
              <p className="ld-lead">The same tools you get inside the app.</p>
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

        {SIAC_ENABLED ? (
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
                  SIAC leads securities trading education in Cambodia, including digital assets. Finhub Desk auto-checks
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
        ) : null}

        <section id="install" className="ld-section">
          <div className="ld-wrap">
            <ScrollReveal className="ld-center">
              <p className="ld-eyebrow">MT4 &amp; MT5 sync</p>
              <h2 className="ld-h2">Connect with your investor password</h2>
              <p className="ld-lead">
                Read-only sync — nothing to install. An investor password can view history but cannot place or modify trades.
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

        <TopTraders />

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
              <h2 className="ld-h2">Start journaling your trades</h2>
              <p>Connect MetaTrader, sync history, and review from one place.</p>
              {ctas.final.href ? (
                <a className="ld-final__cta" href={ctas.final.href}>{ctas.final.label}</a>
              ) : (
                <Link className="ld-final__cta" to={to(ctas.final.path)}>{ctas.final.label}</Link>
              )}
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
          {NAV_LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
          {/* /privacy is outside the v2 router: a plain link, full page load. */}
          <a href="/privacy">Privacy</a>
          {isAuthenticated ? null : <Link to={to('/login')}>Sign in</Link>}
        </nav>
      </footer>
    </div>
  );
}
