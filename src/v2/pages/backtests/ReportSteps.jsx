/** How to get a report out of MT5: a real sequence, so it is numbered. */
export default function ReportSteps() {
  return (
    <ol className="rs-steps">
      <li><strong>Run the Strategy Tester</strong><span>on your EA in MetaTrader 5.</span></li>
      <li><strong>Save the report as HTML</strong><span>Right-click the Backtest tab, then Report → HTML.</span></li>
      <li><strong>Upload the .html file</strong><span>We build the overview, heatmap and calendar from it.</span></li>
    </ol>
  );
}
