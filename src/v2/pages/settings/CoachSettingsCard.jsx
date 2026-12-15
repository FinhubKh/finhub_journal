import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  chatErrorMessage, dailyArrivalTime, DEFAULT_TIMEZONE, timezoneFallbackNote, timezoneOptions, zoneDraftFor,
} from '../../../lib/coachView';
import { useCoachSettings } from '../coach/useCoachSettings';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import Switch from '../../ui/Switch';

const LANGUAGES = [{ id: 'en', label: 'English' }, { id: 'km', label: 'ខ្មែរ', lang: 'km' }];

// Browsing the zone list with the arrow keys fires a change per key: save once the trader stops (or leaves the box).
const ZONE_SAVE_DELAY_MS = 600;

const SAVED = { tone: 'good', text: 'Saved.' };
const fellBackNote = () => ({ tone: 'good', text: timezoneFallbackNote(DEFAULT_TIMEZONE, { inSettings: true }) });

export default function CoachSettingsCard() {
  const { settings, error, reload, save, enable } = useCoachSettings();
  const [msg, setMsg] = useState(null);
  // The zone being browsed. null: show the saved one. It stays on screen until the save of it has finished, so the
  // select never jumps back mid-browse.
  const [zoneDraft, setZoneDraft] = useState(null);
  const savingZone = useRef(null);
  // Saves run one after the other (never dropped, never overlapping). The controls stay enabled while one runs,
  // so keyboard focus is not lost from the switch or the select.
  const queue = useRef(Promise.resolve());
  const onId = useId();
  const onHintId = useId();
  const tzId = useId();
  const tzHintId = useId();
  const savedZone = settings?.timezone;
  const zones = useMemo(() => timezoneOptions(savedZone), [savedZone]);
  // The hint follows the zone on screen (the one being picked, else the saved one).
  const shownZone = zoneDraft ?? savedZone;
  const arrival = useMemo(() => dailyArrivalTime(shownZone), [shownZone]);

  const run = useCallback((action) => {
    const job = queue.current.then(async () => {
      setMsg(null);
      try {
        setMsg(await action());
      } catch (e) {
        setMsg({ tone: 'bad', text: chatErrorMessage(e) });
      }
    });
    queue.current = job;
    return job;
  }, []);

  const update = useCallback((patch) => run(async () => ((await save(patch)).fellBack ? fellBackNote() : SAVED)), [run, save]);

  // Turning the coach on goes through enable(), which copes with a browser time zone the database does not know.
  const turnOn = () => run(async () => ((await enable()).fellBack ? fellBackNote() : SAVED));

  const saveZone = useCallback((zone) => {
    if (savingZone.current === zone) return; // already on its way (blur and the timer can both ask)
    savingZone.current = zone;
    update({ timezone: zone }).finally(() => {
      if (savingZone.current === zone) savingZone.current = null;
      setZoneDraft((d) => (d === zone ? null : d));
    });
  }, [update]);

  // Save the zone that was picked once the browsing pauses.
  useEffect(() => {
    if (zoneDraft === null) return undefined;
    const timer = setTimeout(() => saveZone(zoneDraft), ZONE_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [zoneDraft, saveZone]);

  return (
    <GlassCard className="st-card" title="AI Advisor (beta)">
      {error ? (
        <div className="st-row">
          <div className="st-row__text"><p className="st-msg" role="alert" data-tone="bad">{error}</p></div>
          <Button onClick={reload}>Try again</Button>
        </div>
      ) : null}
      {!settings && !error ? <div className="st-row"><Skeleton height={44} /></div> : null}
      {settings ? (
        <>
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title" id={onId}>AI Advisor</p>
              <p className="st-row__sub" id={onHintId}>
                Daily and weekly debriefs on your trades. Turning it off keeps your past debriefs.
              </p>
            </div>
            <Switch
              checked={settings.enabled}
              onChange={(on) => (on ? turnOn() : update({ enabled: false }))}
              labelledBy={onId}
              describedBy={onHintId}
            />
          </div>
          <div className="st-row">
            <div className="st-row__text"><p className="st-row__title">Language</p></div>
            <Seg label="AI Advisor language" options={LANGUAGES} value={settings.language} onChange={(v) => update({ language: v })} />
          </div>
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title" id={tzId}>Timezone</p>
              <p className="st-row__sub" id={tzHintId}>Daily debriefs arrive at {arrival} here, weekly ones on Saturday at 08:00.</p>
            </div>
            <Select
              aria-labelledby={tzId}
              aria-describedby={tzHintId}
              options={zones}
              value={shownZone}
              onChange={(e) => setZoneDraft(zoneDraftFor(e.target.value, savingZone.current, savedZone))}
              onBlur={() => { if (zoneDraft !== null) saveZone(zoneDraft); }}
            />
          </div>
          {/* Always rendered, so the live region announces the text when it changes. */}
          <p className="st-msg" role="status" data-tone={msg?.tone}>{msg?.text || ''}</p>
        </>
      ) : null}
    </GlassCard>
  );
}
