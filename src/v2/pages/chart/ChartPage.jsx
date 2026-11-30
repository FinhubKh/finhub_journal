import MarketPanel from '../checklist/MarketPanel';
import '../checklist/checklist.css';

export default function ChartPage() {
  return (
    <div className="ck-layout" data-market="off">
      <MarketPanel />
    </div>
  );
}
