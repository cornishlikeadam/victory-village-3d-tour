// Teamchat: staff & floor/student broadcast channels, survey card sharing, and live demo mode.
import { useEffect, useRef, useState } from 'react';
import { ClipboardList, Hash, Pin, Play, Send, Square, Users } from 'lucide-react';
import { opsStore, sendCommsMessage, shareSurveyToChannel } from '../store';
import type { CommsGroup, OpsState } from '../types';

const AUDIENCES = ['RAs', 'SCADhome Mentors', 'Community Director', 'Floor Students', 'Maintenance'];
const GROUP_LABEL: Record<CommsGroup, string> = {
  staff: 'Staff teams',
  floors: 'Floors & students',
  broadcast: 'Campus broadcast',
};

export function CommsTab({ ops, query, onOpenSurvey }: { ops: OpsState; query: string; onOpenSurvey?: (surveyId: string) => void }) {
  const [channelId, setChannelId] = useState(ops.channels[4]?.id ?? ops.channels[0]?.id ?? 'ch-ra');
  const [draft, setDraft] = useState('');
  const [authorRole, setAuthorRole] = useState<'Resident Assistant' | 'SCADhome Mentor' | 'Community Director' | 'Office Assistant'>('Resident Assistant');
  const [audience, setAudience] = useState<string[]>(['Floor Students']);
  const [attachSurvey, setAttachSurvey] = useState('');
  const [roomRef, setRoomRef] = useState('');
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoNote, setDemoNote] = useState('');
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => { timersRef.current.forEach((id) => window.clearTimeout(id)); }, []);

  const activeChannel = ops.channels.find((c) => c.id === channelId) ?? ops.channels[0];
  const q = query.trim().toLowerCase();
  const messages = ops.messages.filter((m) => {
    if (m.channelId !== activeChannel?.id) return false;
    if (!q) return true;
    return `${m.author} ${m.role} ${m.body} ${m.roomRef ?? ''}`.toLowerCase().includes(q);
  });

  const toggleAudience = (tag: string) => {
    setAudience((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() && !attachSurvey) return;
    if (attachSurvey && !draft.trim()) {
      opsStore.update((s) => shareSurveyToChannel(s, attachSurvey, activeChannel.id, 'Elena Torres', authorRole));
    } else {
      opsStore.update((s) => sendCommsMessage(s, {
        channelId: activeChannel.id,
        author: authorRole === 'Community Director' ? 'Angela Morales' : authorRole === 'SCADhome Mentor' ? 'Elena Torres' : authorRole === 'Office Assistant' ? 'Devon Brooks' : 'Maya Lin',
        role: authorRole,
        body: draft.trim(),
        ...(roomRef.trim() ? { roomRef: roomRef.trim() } : {}),
        ...(attachSurvey ? { surveyId: attachSurvey } : {}),
        ...(audience.length ? { audienceTags: audience } : {}),
      }));
    }
    setDraft('');
    setAttachSurvey('');
    setRoomRef('');
  };

  const stopDemo = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setDemoRunning(false);
    setDemoNote('');
  };

  const runDemo = () => {
    stopDemo();
    const target = ops.channels.find((c) => c.id === 'ch-surf-3') ?? activeChannel;
    const survey = ops.surveys[0];
    setChannelId(target.id);
    setDemoRunning(true);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stepMs = calm ? 0 : 950;
    const beats: Array<() => void> = [
      () => {
        setDemoNote('Step 1 of 4: Broadcasting notice to Surf Floor 3');
        opsStore.update((s) => sendCommsMessage(s, {
          channelId: target.id,
          author: 'Maya Lin',
          role: 'Resident Assistant',
          body: 'Heads up Surf Floor 3: airflow checks are starting between 2:00 PM and 3:30 PM. Reply here if your suite needs a quick visit.',
          roomRef: '3307',
          audienceTags: ['Floor Students', 'SCADhome Mentors'],
        }));
      },
      () => {
        setDemoNote('Step 2 of 4: Attaching Student Service Survey');
        if (survey) {
          opsStore.update((s) => shareSurveyToChannel(s, survey.id, target.id, 'Elena Torres', 'SCADhome Mentor'));
        }
      },
      () => {
        setDemoNote('Step 3 of 4: Floor student replies with update');
        opsStore.update((s) => sendCommsMessage(s, {
          channelId: target.id,
          author: 'Surf 3307 Resident',
          role: 'Student',
          body: 'Thanks for the update! Living room vent feels cooler after the filter swap.',
          roomRef: '3307',
        }));
      },
      () => {
        setDemoNote('Step 4 of 4: Community Director confirms coverage');
        opsStore.update((s) => sendCommsMessage(s, {
          channelId: target.id,
          author: 'Angela Morales',
          role: 'Community Director',
          body: 'Confirmed — Devon is at Victory Front Desk and Marcus has spare filters logged in Supply.',
          audienceTags: ['Community Director', 'RAs'],
        }));
        setDemoRunning(false);
      },
    ];
    beats.forEach((fn, i) => {
      const id = window.setTimeout(fn, i * stepMs);
      timersRef.current.push(id);
    });
  };

  const groups: CommsGroup[] = ['staff', 'floors', 'broadcast'];

  return (
    <div className="ops-grid-sidebar">
      <aside className="ops-card glass" aria-label="Teamchat channels">
        <div className="ops-card-head">
          <h3>Channels</h3>
          {demoRunning ? (
            <button type="button" className="ops-btn is-sm is-danger" onClick={stopDemo}>
              <Square size={12} strokeWidth={1.5} aria-hidden="true" /> Stop
            </button>
          ) : (
            <button type="button" className="ops-btn is-sm is-primary" onClick={runDemo} data-testid="comms-demo-btn">
              <Play size={12} strokeWidth={1.5} aria-hidden="true" /> Run demo
            </button>
          )}
        </div>
        <div className="ops-sidebar-list">
          {groups.map((grp) => (
            <div key={grp}>
              <p className="ops-sidebar-group">{GROUP_LABEL[grp]}</p>
              {ops.channels.filter((c) => c.group === grp).map((ch) => {
                const count = ops.messages.filter((m) => m.channelId === ch.id).length;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className="ops-sidebar-item"
                    aria-pressed={activeChannel?.id === ch.id}
                    onClick={() => setChannelId(ch.id)}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Hash size={14} strokeWidth={1.5} aria-hidden="true" />
                      {ch.name.replace(/^#/, '')}
                    </span>
                    <small className="tabular-nums text-[12px] text-[#6e6e73]">{count}</small>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </aside>

      <section className="ops-card glass" aria-label={activeChannel ? activeChannel.name : 'Messages'}>
        <div className="ops-card-head">
          <div>
            <h3>{activeChannel?.name}</h3>
            <p className="inline-flex items-center gap-1.5">
              <Users size={13} strokeWidth={1.5} aria-hidden="true" />
              {activeChannel?.audienceLabel} · {activeChannel?.topic}
            </p>
          </div>
          {demoNote && <span className="ops-badge is-purple" role="status">{demoNote}</span>}
        </div>

        <div className="ops-chat-feed" role="log" aria-live="polite">
          {messages.map((m) => {
            const linkedSurvey = m.surveyId ? ops.surveys.find((s) => s.id === m.surveyId) : undefined;
            return (
              <article key={m.id} className={`ops-msg${m.pinned ? ' is-pinned' : ''}`}>
                <div className="ops-msg-head">
                  <strong>{m.author}</strong>
                  <span className="ops-badge">{m.role}</span>
                  {m.roomRef && <span className="ops-badge is-orange">Room {m.roomRef}</span>}
                  {m.pinned && <span className="inline-flex items-center gap-1 text-[#a84a00]"><Pin size={12} strokeWidth={1.5} aria-hidden="true" /> Pinned</span>}
                  <span className="ml-auto tabular-nums">{m.createdAt.replace('T', ' ')}</span>
                </div>
                <p className="text-[14px] leading-relaxed">{m.body}</p>
                {m.audienceTags?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {m.audienceTags.map((t) => <span key={t} className="ops-badge is-blue">To: {t}</span>)}
                  </div>
                ) : null}
                {linkedSurvey && (
                  <div className="ops-msg-survey">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <ClipboardList size={15} strokeWidth={1.5} aria-hidden="true" />
                      Survey: {linkedSurvey.title} ({linkedSurvey.responses.length} responses)
                    </span>
                    {onOpenSurvey && (
                      <button type="button" className="ops-btn is-sm is-primary" onClick={() => onOpenSurvey(linkedSurvey.id)}>
                        Open survey
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
          {!messages.length && <p className="py-8 text-center text-[13.5px] text-[#6e6e73]">No messages in this channel yet. Post a notice or run the demo.</p>}
        </div>

        <form className="ops-composer" onSubmit={send}>
          <div className="ops-audience-chips" role="group" aria-label="Target audience groups">
            {AUDIENCES.map((tag) => (
              <button key={tag} type="button" className="ops-chip" aria-pressed={audience.includes(tag)} onClick={() => toggleAudience(tag)}>
                {tag}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-[190px_120px_1fr]">
            <select className="ops-select" value={authorRole} onChange={(e) => setAuthorRole(e.target.value as typeof authorRole)} aria-label="Send as role">
              <option>Resident Assistant</option>
              <option>SCADhome Mentor</option>
              <option>Community Director</option>
              <option>Office Assistant</option>
            </select>
            <input className="ops-input" value={roomRef} onChange={(e) => setRoomRef(e.target.value)} placeholder="Room (opt)" aria-label="Room reference" />
            <select className="ops-select" value={attachSurvey} onChange={(e) => setAttachSurvey(e.target.value)} aria-label="Attach survey">
              <option value="">No survey attached</option>
              {ops.surveys.map((sv) => <option key={sv.id} value={sv.id}>Attach: {sv.title}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="ops-input flex-1 min-w-[200px]"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Message ${activeChannel?.name ?? 'channel'}`}
              aria-label="Message text"
            />
            <button type="submit" className="ops-btn is-primary">
              <Send size={14} strokeWidth={1.5} aria-hidden="true" /> Send
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
