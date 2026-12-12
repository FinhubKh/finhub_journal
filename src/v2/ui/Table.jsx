/** Scrollable table region with a sticky header. Children: <thead> and <tbody>. */
export default function Table({ label, minWidth, children }) {
  return (
    // tabIndex: a scrollable region must be keyboard-scrollable.
    <div className="v2-table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table
        className="v2-table"
        style={minWidth ? { '--table-min': `${minWidth}px` } : undefined}
      >
        {children}
      </table>
    </div>
  );
}
