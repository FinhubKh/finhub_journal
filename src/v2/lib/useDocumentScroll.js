import { useEffect } from 'react';

/**
 * Public v2 pages (landing, login, leaderboard, share) scroll the document. Classic locks
 * html/body (its pages scroll inside fixed shells), so this flags <html> while one is mounted;
 * glass.css lifts the lock for `html.v2-doc-scroll`. The dashboard keeps its own scroller.
 */
export default function useDocumentScroll() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('v2-doc-scroll');
    return () => root.classList.remove('v2-doc-scroll');
  }, []);
}
