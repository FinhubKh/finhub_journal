import { useEffect, useRef, useState } from 'react';
import { timeframe } from '../../../lib/chart/markets';
import {
  applyLiveTick,
  fetchFootprint,
  footprintBinSize,
  supportsFootprint,
} from '../../../lib/chart/footprint';
import { getSharedChartRelay } from '../../../lib/chart/relay';

function paneBox(chart) {
  const size = chart.getSize?.('candle_pane') || chart.getSize?.() || null;
  return {
    width: Number(size?.width) || 0,
    height: Number(size?.height) || 0,
  };
}

function drawFootprint(canvas, chart, bars, { up, down, text }) {
  if (!canvas || !chart) return;
  const { width, height } = paneBox(chart);
  if (width <= 0 || height <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const byTs = new Map(bars.map((bar) => [bar.timestamp, bar]));
  const data = chart.getDataList?.() || [];
  for (let i = 0; i < data.length; i += 1) {
    const candle = data[i];
    const bar = byTs.get(candle.timestamp);
    if (!bar?.levels?.length) continue;
    const x = Number(chart.convertToPixel?.({ timestamp: candle.timestamp }, { paneId: 'candle_pane' })?.x);
    const nextX = i + 1 < data.length
      ? Number(chart.convertToPixel?.({ timestamp: data[i + 1].timestamp }, { paneId: 'candle_pane' })?.x)
      : x + 28;
    if (!Number.isFinite(x)) continue;
    const colW = Math.max(18, Math.abs((Number.isFinite(nextX) ? nextX : x + 28) - x) - 4);
    const left = x - colW / 2;
    if (left > width || left + colW < 0) continue;

    for (const level of bar.levels) {
      const y = Number(chart.convertToPixel?.({ timestamp: candle.timestamp, value: level.price }, { paneId: 'candle_pane' })?.y);
      if (!Number.isFinite(y) || y < -12 || y > height + 12) continue;
      const rowH = 11;
      ctx.fillStyle = 'rgba(8,10,16,0.72)';
      ctx.fillRect(left, y - rowH / 2, colW, rowH);
      ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = down;
      ctx.textAlign = 'left';
      ctx.fillText(String(level.sell), left + 3, y);
      ctx.fillStyle = up;
      ctx.textAlign = 'right';
      ctx.fillText(String(level.buy), left + colW - 3, y);
    }

    const footY = Number(chart.convertToPixel?.({ timestamp: candle.timestamp, value: candle.low }, { paneId: 'candle_pane' })?.y);
    if (Number.isFinite(footY)) {
      ctx.fillStyle = text;
      ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${bar.delta > 0 ? '+' : ''}${bar.delta}`, x, Math.min(height - 8, footY + 12));
    }
  }
}

export default function FootprintLayer({
  active,
  ready,
  getChart,
  symbolId,
  tfId,
  upColor,
  downColor,
  textColor,
}) {
  const canvasRef = useRef(null);
  const barsRef = useRef([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!active || !ready) return undefined;
    if (!supportsFootprint(symbolId)) {
      setError('Footprint is available on gold, FX, and index charts.');
      barsRef.current = [];
      return undefined;
    }

    let cancelled = false;
    const tf = timeframe(tfId);
    const binSize = footprintBinSize(symbolId);
    setLoading(true);
    setError('');

    fetchFootprint(symbolId, tfId, { count: 60 })
      .then((bars) => {
        if (cancelled) return;
        barsRef.current = bars;
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        barsRef.current = [];
        setError(err.message || 'Could not load footprint');
        setLoading(false);
      });

    const relay = getSharedChartRelay();
    const unsub = relay.subscribe(symbolId, (tick) => {
      barsRef.current = applyLiveTick(barsRef.current, tick, { tfMs: tf.ms, binSize });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [active, ready, symbolId, tfId]);

  useEffect(() => {
    if (!active || !ready) return undefined;
    const chart = getChart?.();
    const canvas = canvasRef.current;
    if (!chart || !canvas) return undefined;

    const redraw = () => {
      drawFootprint(canvas, chart, barsRef.current, {
        up: upColor,
        down: downColor,
        text: textColor,
      });
    };

    redraw();
    const timer = window.setInterval(redraw, 250);
    chart.subscribeAction?.('onScroll', redraw);
    chart.subscribeAction?.('onZoom', redraw);
    chart.subscribeAction?.('onVisibleRangeChange', redraw);
    window.addEventListener('resize', redraw);
    return () => {
      window.clearInterval(timer);
      chart.unsubscribeAction?.('onScroll', redraw);
      chart.unsubscribeAction?.('onZoom', redraw);
      chart.unsubscribeAction?.('onVisibleRangeChange', redraw);
      window.removeEventListener('resize', redraw);
    };
  }, [active, ready, getChart, upColor, downColor, textColor, loading]);

  if (!active) return null;
  return (
    <div className="kc-footprint" aria-hidden={error ? undefined : true}>
      <canvas ref={canvasRef} className="kc-footprint__canvas" />
      {loading ? <div className="kc-footprint__status">Loading footprint…</div> : null}
      {error ? <div className="kc-footprint__status kc-footprint__status--err">{error}</div> : null}
    </div>
  );
}
