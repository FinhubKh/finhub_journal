import { Link } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { useAppPath } from '../context/BasePathContext';

const CONTACT_EMAIL = 'bunkheangheng99@gmail.com';
const UPDATED = '2 January 2027';

function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-6 space-y-3">
      <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{title}</h2>
      <div className="space-y-3 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-300">{children}</div>
    </section>
  );
}

/**
 * Public privacy policy for the web app and the iOS / Android apps
 * (linked from the store listings). Keep it in step with what the product
 * actually stores and which services it calls.
 */
export default function PrivacyPage() {
  const appPath = useAppPath();
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link to={appPath('/')} aria-label="Finhub Desk home">
            <BrandLogo size="sm" as="div" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-10 px-5 py-10">
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50">Privacy policy</h1>
          <p className="text-sm text-zinc-500">Last updated {UPDATED}</p>
          <p className="text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-300">
            Finhub Desk is a trading journal on the web and on iOS and Android. This page explains what we
            store, why, who helps us run the service, and how to delete your data. The same account and data are used
            on every platform.
          </p>
        </div>

        <Section title="What we store">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Account:</strong> your email address, display name and password. Passwords are handled by our
              sign-in provider and are never stored in readable form.
            </li>
            <li>
              <strong>Trading accounts you connect:</strong> broker, server, account number and, if you turn on
              automatic sync, your MetaTrader <em>investor</em> (read-only) password. That password is encrypted and is
              used only to read your closed trades. It cannot place or change trades.
            </li>
            <li>
              <strong>Live trading and copy trading (optional, on the web):</strong> if you add an account to the
              Trade Terminal, we store its broker, server and account number, a record of the orders you send, and any
              copy trading settings. Your MetaTrader <em>master</em> password, which can place and change trades, is
              used to connect. If you choose Remember login, we store that password encrypted so you can reconnect
              without typing it and so copy trading can keep running. You can remove it at any time by choosing Forget
              or by removing the account. Otherwise it is used only while you are connected.
            </li>
            <li>
              <strong>Journal data:</strong> trades and their results, notes, screenshots you upload, backtest reports,
              compounding plans and checklist steps.
            </li>
            <li>
              <strong>Settings on your device:</strong> things like light or dark mode and your last chosen chart
              symbol are kept on your device.
            </li>
          </ul>
          <p>
            We do not collect your location, contacts or advertising identifiers. There are no ads, we do not track you
            across other apps or websites, and we never sell your data.
          </p>
        </Section>

        <Section title="How we use it">
          <p>
            Only to run Finhub Desk: to sign you in, sync and show your trades, calculate your statistics, send the
            orders and run the copy trading you set up, write AI reviews when you turn them on, and keep your data in
            step between the web and mobile apps.
          </p>
        </Section>

        <Section title="What other people can see">
          <p>
            Your journal is private. If you choose to publish a trading account or a backtest, or to appear on the
            leaderboard, its name, results and your display name become visible to others through a share link or
            the leaderboard. You can unpublish at any time.
          </p>
        </Section>

        <Section title="Services that help run Finhub Desk">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Supabase</strong> stores the database, sign-in and uploaded screenshots.
            </li>
            <li>
              <strong>Vercel</strong> hosts the web app and its API.
            </li>
            <li>
              <strong>Google (Gemini)</strong> and <strong>AI Singapore (SEA-LION)</strong>: when you turn on or use
              the AI Advisor on the web, your trading statistics, details of individual trades, relevant journal
              notes, your account name and your chat messages may be sent to generate reviews and answers. Nothing is
              sent unless you turn on or use that feature.
            </li>
            <li>
              <strong>TradingView</strong> provides the market charts in the mobile Terminal. Charts load directly
              from TradingView, which receives normal connection details such as your IP address. None of your journal
              data is sent to TradingView.
            </li>
          </ul>
        </Section>

        <Section id="deleting" title="Deleting your account">
          <p>
            In the mobile app, open <strong>Settings → Delete account</strong>. This permanently deletes your account
            together with your trading accounts, saved MetaTrader passwords, copy trading settings, trades, screenshots, backtests and compounding plans, on web and
            mobile. You can also email us to ask for deletion.
          </p>
          <p>Data you delete is removed from our database straight away and cannot be recovered.</p>
        </Section>

        <Section title="Security">
          <p>
            Data is sent over encrypted connections, and each account can only read its own private data. Saved
            MetaTrader passwords are encrypted at rest.
          </p>
        </Section>

        <Section title="Children">
          <p>Finhub Desk is not meant for anyone under 18.</p>
        </Section>

        <Section title="Changes and contact">
          <p>
            If this policy changes, we will update this page and the date above. Questions or requests:{' '}
            <a className="font-semibold text-violet-600 hover:underline dark:text-violet-400" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
          </p>
        </Section>
      </main>
    </div>
  );
}
