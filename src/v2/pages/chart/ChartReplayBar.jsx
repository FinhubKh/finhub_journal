import { LuPause, LuPlay, LuSkipForward, LuX } from 'react-icons/lu';
import { CHART_REPLAY_SPEEDS, formatReplayClock } from '../../../lib/chart/chartReplay';
import { IconButton } from '../../ui/IconButton';
import Seg from '../../ui/Seg';

export default function ChartReplayBar({
  replay,
  playing,
  speedId,
  onPlayToggle,
  onStep,
  onSpeed,
  onChangeStart,
  onExit,
}) {
  if (replay.phase !== 'active') return null;

  return (
    <div className="kc-replay" role="region" aria-label="Chart replay">
      <button
        type="button"
        className={`kc-replay__play${playing ? ' is-playing' : ''}`}
        onClick={onPlayToggle}
        disabled={replay.atEnd && !playing}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
      >
        {playing ? <LuPause aria-hidden="true" /> : <LuPlay aria-hidden="true" />}
        <span>{playing ? 'Pause' : 'Play'}</span>
      </button>
      <button
        type="button"
        className="kc-replay__step"
        onClick={() => onStep(1)}
        disabled={replay.atEnd}
        title="Next candle (Right arrow)"
      >
        <LuSkipForward aria-hidden="true" />
        <span>+1</span>
      </button>
      <Seg
        label="Replay speed"
        options={CHART_REPLAY_SPEEDS.map((s) => ({ id: s.id, label: s.label }))}
        value={speedId}
        onChange={onSpeed}
      />
      <span className="kc-replay__clock">{formatReplayClock(replay.cursorTs)}</span>
      {replay.atEnd ? <span className="kc-replay__end">Latest bar</span> : null}
      <button type="button" className="kc-replay__select" onClick={onChangeStart}>Change start</button>
      <IconButton label="Exit replay" onClick={onExit}><LuX /></IconButton>
    </div>
  );
}
