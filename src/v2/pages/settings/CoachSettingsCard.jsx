import { useId, useMemo, useState } from 'react';
import { chatErrorMessage, DEFAULT_TIMEZONE, timezoneFallbackNote, timezoneOptions } from '../../../lib/coachView';
import { useCoachSettings } from '../coach/useCoachSettings';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import Switch from '../../ui/Switch';

const LANGUAGES = [{ id: 'en', label: 'English' }, { id: 'km', label: 'ខ្មែរ' }];

export default function CoachSettingsCard() {
  const { settings, error, reload, save, enable } = useCoachSettings();
  const [msg, setMsg] = useState(null);
  // One save at a time: each save sends every field, so two in flight would overwrite each other.
  const [saving, setSaving] = useState(false);
  const onId = useId();
  const onHintId = useId();
  const tzId = useId();
  const zones = useMemo(() => timezoneOptions(settings?.timezone), [settings?.timezone]);

  async function run(action) {
    if (saving) return;
    setSaving(true);
    setMsg(null);
    try {
      setMsg(await action());
    } catch (e) {
      setMsg({ tone: 'bad', text: chatErrorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  const update = (patch) => run(async () => {
    await save(patch);
    return { tone: 'good', text: 'Saved.' };
  });

  // Turning the coach on goes through enable(), which copes with a browser time zone the database does not know.
  const turnOn = () => run(async () => {
    const { fellBack } = await enable();
    return { tone: 'good', text: fellBack ? timezoneFallbackNote(DEFAULT_TIMEZONE, { inSettings: true }) : 'Saved.' };
  });

  return (
    <GlassCard className="st-card" title="Coach (beta)">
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
              <p className="st-row__title" id={onId}>AI coach</p>
              <p className="st-row__sub" id={onHintId}>
                Daily and weekly debriefs on your trades. Turning it off keeps your past debriefs.
              </p>
            </div>
            <Switch
              checked={settings.enabled}
              disabled={saving}
              onChange={(on) => (on ? turnOn() : update({ enabled: false }))}
              labelledBy={onId}
              describedBy={onHintId}
            />
          </div>
          <div className="st-row">
            <div className="st-row__text"><p className="st-row__title">Language</p></div>
            <Seg label="Coach language" options={LANGUAGES} value={settings.language} onChange={(v) => update({ language: v })} />
          </div>
          <div className="st-row">
            <div className="st-row__text">
              <p className="st-row__title" id={tzId}>Timezone</p>
              <p className="st-row__sub">Daily debriefs arrive at 06:00 here, weekly ones on Saturday at 08:00.</p>
            </div>
            <Select
              aria-labelledby={tzId}
              options={zones}
              value={settings.timezone}
              disabled={saving}
              onChange={(e) => update({ timezone: e.target.value })}
            />
          </div>
          {/* Always rendered, so the live region announces the text when it changes. */}
          <p className="st-msg" role="status" data-tone={msg?.tone}>{msg?.text || ''}</p>
        </>
      ) : null}
    </GlassCard>
  );
}
