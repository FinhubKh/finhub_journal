import { useMemo, useState } from 'react';
import { LuBookOpen, LuPlus } from 'react-icons/lu';
import { useAppData } from '../../../context/AppDataContext';
import { useTradeModal } from '../../../context/TradeModalContext';
import { useJournalBook } from '../../../hooks/useJournalBook';
import { tradeRowView } from '../../../lib/tradeLogView';
import { Button } from '../../ui/Button';
import EntryCard from './EntryCard';
import EntryModal from './EntryModal';
import './journal-book.css';

function entriesLabel(count) {
  return `${count} ${count === 1 ? 'entry' : 'entries'}`;
}

export default function JournalBookPage() {
  const book = useJournalBook();
  const { open } = useTradeModal();
  const { journalStats, resolveTradeAccount } = useAppData();
  const [adding, setAdding] = useState(false);
  const avgLoss = journalStats?.avgLoss;

  const items = useMemo(
    () => book.trades.map((trade) => ({
      trade,
      view: tradeRowView(trade, { avgLoss, resolveTradeAccount }),
      coverUrl: book.covers[trade.id] || null,
    })),
    [book.trades, book.covers, avgLoss, resolveTradeAccount],
  );

  const footLabel = book.total > book.pageSize
    ? `Showing ${book.pageStart + 1}–${book.pageEnd} of ${book.total}`
    : entriesLabel(book.total);

  let body;
  if (book.loading && items.length === 0) {
    body = <div className="jb-state">Loading journal entries…</div>;
  } else if (items.length === 0) {
    body = (
      <div className="jb-state">
        <LuBookOpen className="jb-state__icon" aria-hidden="true" />
        <p className="jb-state__title">Your journal book is empty</p>
        <p className="jb-state__text">
          Log a trade by hand and attach a screenshot of the setup so you can review it later.
        </p>
        <Button variant="primary" onClick={() => setAdding(true)}>
          <LuPlus aria-hidden="true" />
          New entry
        </Button>
      </div>
    );
  } else {
    body = (
      <div className="jb-grid">
        {items.map(({ trade, view, coverUrl }) => (
          <EntryCard
            key={trade.id}
            trade={trade}
            view={view}
            coverUrl={coverUrl}
            onOpen={(t) => open(t, book.trades)}
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <section className="v2-glass jb-card-shell" aria-busy={book.loading}>
        {items.length > 0 ? (
          <div className="jb-toolbar">
            <Button variant="primary" onClick={() => setAdding(true)}>
              <LuPlus aria-hidden="true" />
              New entry
            </Button>
          </div>
        ) : null}
        {body}
        {book.total > 0 ? (
          <footer className="jb-foot">
            <span>{footLabel}</span>
            {book.total > book.pageSize ? (
              <div className="jb-pager">
                <Button onClick={() => book.goToPage(book.page - 1)} disabled={book.page <= 1}>Previous</Button>
                <span className="jb-pager__label">Page {book.page} / {book.totalPages}</span>
                <Button onClick={() => book.goToPage(book.page + 1)} disabled={book.page >= book.totalPages}>Next</Button>
              </div>
            ) : null}
          </footer>
        ) : null}
      </section>

      {adding ? (
        <EntryModal
          onClose={() => setAdding(false)}
          onSaved={() => void book.reload()}
        />
      ) : null}
    </>
  );
}
