import { layoutOf } from '../cameras/store';
// Hypothetical room residents + tap-to-select single-person, single-room,
// whole-floor, and whole-building mass email & mass text (SMS group) outreach.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronUp, Copy, ExternalLink, Mail, MessageSquare, Pencil, Send, Users, X } from 'lucide-react';
import { BUILDING_NAMES, type JourneyBuilding } from '../lib/journey';
import {
  OUTREACH_TEMPLATES,
  buildNativeOutreachHref,
  describeRecipientScope,
  filterResidents,
  type OutreachChannel,
  type ResidentRecord,
} from '../lib/residents';
import { residentStore, useResidentOutreach } from '../lib/residentStore';
import './resident-outreach.css';

function ScopeButton({
  label,
  ids,
  selectedSet,
  testId,
}: {
  label: string;
  ids: string[];
  selectedSet: ReadonlySet<string>;
  testId?: string;
}) {
  const allOn = ids.length > 0 && ids.every((id) => selectedSet.has(id));
  return (
    <button
      type="button"
      className="res-scope-btn"
      aria-pressed={allOn}
      data-testid={testId}
      onClick={() => residentStore.toggleGroup(ids)}
    >
      {allOn && <Check size={12} strokeWidth={2.2} aria-hidden="true" />}
      {label}
    </button>
  );
}

function ResidentRow({
  resident,
  selected,
  showRoom = false,
}: {
  resident: ResidentRecord;
  selected: boolean;
  showRoom?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(resident.name);
  const [email, setEmail] = useState(resident.email);
  const [phone, setPhone] = useState(resident.phone);

  useEffect(() => {
    setName(resident.name);
    setEmail(resident.email);
    setPhone(resident.phone);
  }, [resident.name, resident.email, resident.phone]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    residentStore.updateResident(resident.id, { name, email, phone });
    setEditing(false);
  };

  return (
    <div className="res-person" data-selected={selected ? '' : undefined} data-testid={`resident-row-${resident.id}`}>
      <button
        type="button"
        className="res-person-tap"
        aria-pressed={selected}
        onClick={() => residentStore.toggleResident(resident.id)}
      >
        <span className="res-check" aria-hidden="true">
          <Check size={13} strokeWidth={2.5} />
        </span>
        <span className="res-person-main">
          <span className="res-person-name">
            <span>{resident.name}</span>
            <span className="res-bed-tag">
              {showRoom ? `${resident.roomNumber} · ${resident.bedLabel}` : resident.bedLabel}
            </span>
          </span>
          <span className="res-meta">{resident.major} · {resident.year}{resident.custom ? ' · Edited' : ''}</span>
          <span className="res-contact-lines">
            <span><Mail size={11} aria-hidden="true" /> {resident.email}</span>
            <span><MessageSquare size={11} aria-hidden="true" /> {resident.phone}</span>
          </span>
        </span>
      </button>
      <button
        type="button"
        className="res-edit-icon"
        aria-label={`Edit ${resident.name} contact details`}
        title="Edit hypothetical resident"
        onClick={() => setEditing((v) => !v)}
      >
        <Pencil size={13} strokeWidth={1.7} aria-hidden="true" />
      </button>
      {editing && (
        <form className="res-edit-form" onSubmit={save}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Resident name" aria-label="Resident name" required />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Resident email" required />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" aria-label="Resident phone" required />
          <div className="flex flex-wrap gap-1.5">
            <button type="submit" className="res-scope-btn" style={{ background: '#1d1d1f', color: '#fff' }}>Save</button>
            <button type="button" className="res-scope-btn" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Room-level resident roster + tap-to-select + room/floor/building mass email & SMS buttons. */
export function RoomResidentsCard({
  roomId,
  roomNumber,
  building,
  floor,
}: {
  roomId: string;
  roomNumber: string;
  building: JourneyBuilding;
  floor: number;
}) {
  const { roster, selectedSet, selectedResidents } = useResidentOutreach();
  const roomResidents = useMemo(() => filterResidents(roster, { roomId }), [roster, roomId]);
  const floorIds = useMemo(() => filterResidents(roster, { building, floor }).map((r) => r.id), [roster, building, floor]);
  const buildingIds = useMemo(() => filterResidents(roster, { building }).map((r) => r.id), [roster, building]);
  const roomIds = useMemo(() => roomResidents.map((r) => r.id), [roomResidents]);

  const stack = useMemo(() => {
    const floors = layoutOf(building).floors;
    const anchor = floors.find((level) => level.level === floor)?.rooms.find((r) => r.id === roomId);
    if (!anchor) return [];
    const overlap = (r: typeof anchor) => {
      const span = (a: number, aw: number, b: number, bw: number) =>
        Math.max(0, Math.min(a + aw / 2, b + bw / 2) - Math.max(a - aw / 2, b - bw / 2));
      return span(r.x, r.width, anchor.x, anchor.width) * span(r.z, r.depth, anchor.z, anchor.depth) / (anchor.width * anchor.depth);
    };
    return floors.flatMap((level) => {
      if (level.level === floor) return [roomId];
      const [match] = level.rooms.map((r) => ({ id: r.id, score: overlap(r) })).sort((a, b) => b.score - a.score);
      return match?.score >= 0.6 ? [match.id] : [];
    });
  }, [building, floor, roomId]);
  const stackIds = roster.filter((r) => stack.includes(r.roomId)).map((r) => r.id);

  const activeCount = selectedResidents.length;
  const targetIds = activeCount > 0 ? undefined : roomIds;
  const targetLabel = activeCount > 0 ? `${activeCount} selected` : `Room ${roomNumber} (${roomIds.length})`;

  const launch = (channel: OutreachChannel) => {
    residentStore.openComposer(channel, {
      seedIds: targetIds,
      building,
      floor,
      roomId,
    });
  };

  return (
    <section className="res-card" aria-label={`Hypothetical residents in ${BUILDING_NAMES[building]} ${roomNumber}`} data-testid="room-residents-card">
      <div className="res-head">
        <span className="res-head-title">
          <Users size={15} strokeWidth={1.8} aria-hidden="true" />
          Residents in {roomNumber}
        </span>
        <span className="res-sample-pill">Hypothetical roster</span>
      </div>
      <p className="res-sub">
        Tap names to build a group, or select this room, floor {floor}, or all of {BUILDING_NAMES[building]} in one click.
      </p>

      <div className="res-scope-row" role="group" aria-label="Quick select scope">
        <ScopeButton label={`Room ${roomNumber} (${roomIds.length})`} ids={roomIds} selectedSet={selectedSet} testId="select-scope-room" />
        <ScopeButton label={`Floor ${floor} (${floorIds.length})`} ids={floorIds} selectedSet={selectedSet} testId="select-scope-floor" />
        <ScopeButton label={`All ${BUILDING_NAMES[building]} (${buildingIds.length})`} ids={buildingIds} selectedSet={selectedSet} testId="select-scope-building" />
        {stack.length > 1 && <ScopeButton label={`Stack · ${stack.length} rooms`} ids={stackIds} selectedSet={selectedSet} testId="select-scope-stack" />}
        {activeCount > 0 && (
          <button type="button" className="res-scope-btn" onClick={() => residentStore.clearSelection()}>
            Clear ({activeCount})
          </button>
        )}
      </div>

      <div className="res-list">
        {roomResidents.map((r) => (
          <ResidentRow key={r.id} resident={r} selected={selectedSet.has(r.id)} />
        ))}
      </div>

      <div className="res-actions">
        <button type="button" className="res-send-btn is-dark" onClick={() => launch('email')} data-testid="room-mass-email-btn">
          <Mail size={14} aria-hidden="true" />
          Email {targetLabel}
        </button>
        <button type="button" className="res-send-btn" onClick={() => launch('sms')} data-testid="room-mass-sms-btn">
          <MessageSquare size={14} aria-hidden="true" />
          Text {targetLabel}
        </button>
      </div>
    </section>
  );
}

/** Building & floor-level quick outreach card for the Tower panel when no individual room is open yet. */
export function BuildingFloorOutreachCard({
  building,
  floor,
  isBuildingView,
}: {
  building: JourneyBuilding;
  floor: number;
  isBuildingView: boolean;
}) {
  const { roster, selectedSet, selectedResidents } = useResidentOutreach();
  const [expanded, setExpanded] = useState(false);
  const floorResidents = useMemo(() => filterResidents(roster, { building, floor }), [roster, building, floor]);
  const buildingResidents = useMemo(() => filterResidents(roster, { building }), [roster, building]);
  const floorIds = useMemo(() => floorResidents.map((r) => r.id), [floorResidents]);
  const buildingIds = useMemo(() => buildingResidents.map((r) => r.id), [buildingResidents]);

  const activeCount = selectedResidents.length;
  const defaultIds = isBuildingView ? buildingIds : floorIds;
  const defaultWord = isBuildingView
    ? `all ${BUILDING_NAMES[building]} (${buildingIds.length})`
    : `Floor ${floor} (${floorIds.length})`;

  const launch = (channel: OutreachChannel) => {
    residentStore.openComposer(channel, {
      seedIds: activeCount > 0 ? undefined : defaultIds,
      building,
      floor,
    });
  };

  return (
    <section className="res-card" aria-label="Floor and building resident outreach" data-testid="floor-outreach-card">
      <div className="res-head">
        <span className="res-head-title">
          <Users size={15} strokeWidth={1.8} aria-hidden="true" />
          {isBuildingView ? `${BUILDING_NAMES[building]} resident outreach` : `Floor ${floor} resident outreach`}
        </span>
        <span className="res-sample-pill">Hypothetical</span>
      </div>
      <div className="res-scope-row" role="group" aria-label="Select floor or building residents">
        <ScopeButton label={`Floor ${floor} (${floorIds.length})`} ids={floorIds} selectedSet={selectedSet} testId="panel-select-floor" />
        <ScopeButton label={`All ${BUILDING_NAMES[building]} (${buildingIds.length})`} ids={buildingIds} selectedSet={selectedSet} testId="panel-select-building" />
        <button
          type="button"
          className="res-scope-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          data-testid="toggle-floor-residents"
        >
          {expanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
          Pick names
        </button>
      </div>

      {expanded && (
        <div className="res-floor-drawer">
          {floorResidents.map((r) => (
            <ResidentRow key={r.id} resident={r} selected={selectedSet.has(r.id)} showRoom />
          ))}
        </div>
      )}

      <div className="res-actions">
        <button type="button" className="res-send-btn is-dark" onClick={() => launch('email')} data-testid="panel-mass-email-btn">
          <Mail size={14} aria-hidden="true" />
          Email {activeCount > 0 ? `${activeCount} selected` : defaultWord}
        </button>
        <button type="button" className="res-send-btn" onClick={() => launch('sms')} data-testid="panel-mass-sms-btn">
          <MessageSquare size={14} aria-hidden="true" />
          Text {activeCount > 0 ? `${activeCount} selected` : defaultWord}
        </button>
      </div>
    </section>
  );
}

/** Global sticky selection dock + Mass Email / Mass SMS Group composer modal. */
export function ResidentOutreachPortal() {
  const { roster, selectedResidents, composer, log } = useResidentOutreach();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [copiedNotice, setCopiedNotice] = useState('');
  const [sentBanner, setSentBanner] = useState('');
  const [quickFilter, setQuickFilter] = useState('');

  const scope = useMemo(() => describeRecipientScope(selectedResidents, roster), [selectedResidents, roster]);

  useEffect(() => {
    if (!composer.open) return;
    setSentBanner('');
    setCopiedNotice('');
    if (composer.draft) {
      setSubject(composer.draft.subject);
      setBody(composer.draft.body);
    } else if (!body.trim()) {
      const tpl = OUTREACH_TEMPLATES[0];
      setSubject(tpl.subject(scope.label));
      setBody(tpl.body(scope.label));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composer.open, composer.draft]);

  useEffect(() => {
    if (!composer.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') residentStore.closeComposer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [composer.open]);

  const applyTemplate = (tplId: string) => {
    const tpl = OUTREACH_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setSubject(tpl.subject(scope.label));
    setBody(tpl.body(scope.label));
  };

  const switchScope = (target: 'room' | 'floor' | 'building' | 'campus') => {
    const b = composer.building ?? selectedResidents[0]?.building ?? 'sail';
    const f = composer.floor ?? selectedResidents[0]?.floor ?? 1;
    const rm = composer.roomId ?? selectedResidents[0]?.roomId;
    let next: ResidentRecord[] = [];
    if (target === 'room' && rm) next = filterResidents(roster, { roomId: rm });
    else if (target === 'floor') next = filterResidents(roster, { building: b, floor: f });
    else if (target === 'building') next = filterResidents(roster, { building: b });
    else next = [...roster];
    residentStore.setSelection(next.map((r) => r.id));
    const nextScope = describeRecipientScope(next, roster);
    const tpl = OUTREACH_TEMPLATES[0];
    setSubject(tpl.subject(nextScope.label));
    setBody(tpl.body(nextScope.label));
  };

  const copyAddresses = async () => {
    const raw = composer.channel === 'email'
      ? selectedResidents.map((r) => r.email).join(', ')
      : selectedResidents.map((r) => r.phone).join(', ');
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedNotice(`Copied ${selectedResidents.length} ${composer.channel === 'email' ? 'email addresses' : 'phone numbers'} to clipboard.`);
    } catch {
      setCopiedNotice('Clipboard access unavailable in this browser tab.');
    }
  };

  const sendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResidents.length || !body.trim()) return;
    const entry = residentStore.sendOutreach({
      channel: composer.channel,
      subject,
      body,
      recipients: selectedResidents,
    });
    setSentBanner(
      `Sent ${entry.channel === 'email' ? 'mass email' : 'mass text group'} to ${entry.recipientCount} resident${entry.recipientCount === 1 ? '' : 's'} (${entry.scopeLabel}) and logged to Operations Teamchat.`,
    );
  };

  const nativeLink = useMemo(
    () => buildNativeOutreachHref(composer.channel, selectedResidents, subject, body),
    [composer.channel, selectedResidents, subject, body],
  );

  const quickMatches = useMemo(() => {
    if (!quickFilter.trim()) return [];
    const sel = new Set(selectedResidents.map((r) => r.id));
    return filterResidents(roster, { query: quickFilter }).filter((r) => !sel.has(r.id)).slice(0, 6);
  }, [quickFilter, roster, selectedResidents]);

  if (typeof document === 'undefined') return null;

  const activeBld = composer.building ?? selectedResidents[0]?.building ?? 'sail';
  const activeFloor = composer.floor ?? selectedResidents[0]?.floor ?? 1;
  const activeRoomId = composer.roomId ?? (scope.rooms.length === 1 ? selectedResidents[0]?.roomId : undefined);

  return createPortal(
    <>
      {selectedResidents.length > 0 && !composer.open && (
        <aside className="res-dock" aria-label="Selected residents outreach bar" data-testid="resident-selection-dock">
          <div className="res-dock-info">
            <strong>{selectedResidents.length} resident{selectedResidents.length === 1 ? '' : 's'} selected</strong>
            <span>{scope.label} · {scope.roomCount} room{scope.roomCount === 1 ? '' : 's'}</span>
          </div>
          <div className="res-dock-btns">
            <button
              type="button"
              className="res-dock-btn is-white"
              onClick={() => residentStore.openComposer('email')}
              data-testid="dock-email-btn"
            >
              <Mail size={14} aria-hidden="true" /> Mass Email
            </button>
            <button
              type="button"
              className="res-dock-btn is-white"
              onClick={() => residentStore.openComposer('sms')}
              data-testid="dock-sms-btn"
            >
              <MessageSquare size={14} aria-hidden="true" /> Mass Text
            </button>
            <button
              type="button"
              className="res-dock-btn"
              onClick={() => residentStore.clearSelection()}
              aria-label="Clear selected residents"
            >
              <X size={14} aria-hidden="true" /> Clear
            </button>
          </div>
        </aside>
      )}

      {composer.open && (
        <div
          className="res-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="res-modal-title"
          data-testid="resident-outreach-modal"
          onClick={(e) => { if (e.target === e.currentTarget) residentStore.closeComposer(); }}
        >
          <div className="res-modal">
            <div className="res-modal-top">
              <div>
                <span className="res-sample-pill">Hypothetical demo contacts · @scad-demo.edu / 912-555</span>
                <h3 id="res-modal-title">
                  {composer.channel === 'email' ? 'Send Mass Email' : 'Send Mass Text Group'}
                </h3>
                <p>
                  {scope.label} · <strong>{selectedResidents.length}</strong> recipient{selectedResidents.length === 1 ? '' : 's'} across{' '}
                  <strong>{scope.roomCount}</strong> room{scope.roomCount === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                className="res-close-btn"
                aria-label="Close outreach composer"
                onClick={() => residentStore.closeComposer()}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="res-channel-tabs" role="group" aria-label="Message channel">
              <button
                type="button"
                aria-pressed={composer.channel === 'email'}
                onClick={() => residentStore.setComposerChannel('email')}
                data-testid="composer-tab-email"
              >
                <Mail size={15} aria-hidden="true" /> Mass Email ({selectedResidents.length})
              </button>
              <button
                type="button"
                aria-pressed={composer.channel === 'sms'}
                onClick={() => residentStore.setComposerChannel('sms')}
                data-testid="composer-tab-sms"
              >
                <MessageSquare size={15} aria-hidden="true" /> Mass Text / SMS ({selectedResidents.length})
              </button>
            </div>

            <div className="res-field">
              <label>One-click audience scope</label>
              <div className="res-scope-row">
                {activeRoomId && (
                  <button type="button" className="res-scope-btn" aria-pressed={scope.kind === 'room'} onClick={() => switchScope('room')}>
                    Single room
                  </button>
                )}
                <button type="button" className="res-scope-btn" aria-pressed={scope.kind === 'floor'} onClick={() => switchScope('floor')} data-testid="composer-scope-floor">
                  Whole floor ({BUILDING_NAMES[activeBld]} F{activeFloor})
                </button>
                <button type="button" className="res-scope-btn" aria-pressed={scope.kind === 'building'} onClick={() => switchScope('building')} data-testid="composer-scope-building">
                  Whole building (All {BUILDING_NAMES[activeBld]})
                </button>
                <button type="button" className="res-scope-btn" aria-pressed={scope.kind === 'campus'} onClick={() => switchScope('campus')} data-testid="composer-scope-campus">
                  All 3 buildings ({roster.length})
                </button>
              </div>
            </div>

            <div className="res-field">
              <label htmlFor="res-quick-add">Recipients ({selectedResidents.length}) — tap to remove or search to add</label>
              <input
                id="res-quick-add"
                value={quickFilter}
                onChange={(e) => setQuickFilter(e.target.value)}
                placeholder="Add another room number or resident name (e.g. 3307, Maya)…"
              />
              {quickMatches.length > 0 && (
                <div className="res-scope-row">
                  {quickMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="res-scope-btn"
                      onClick={() => { residentStore.toggleResident(m.id); setQuickFilter(''); }}
                    >
                      + {m.name} ({BUILDING_NAMES[m.building]} {m.roomNumber})
                    </button>
                  ))}
                </div>
              )}
              <div className="res-chip-box">
                {selectedResidents.slice(0, 36).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="res-recip-chip"
                    onClick={() => residentStore.toggleResident(r.id)}
                    title={`Remove ${r.name} (${composer.channel === 'email' ? r.email : r.phone})`}
                  >
                    <span>{r.name} · {r.roomNumber}</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                ))}
                {selectedResidents.length > 36 && (
                  <span className="res-recip-chip">
                    +{selectedResidents.length - 36} more in {scope.label}
                  </span>
                )}
                {selectedResidents.length === 0 && (
                  <span className="res-meta">No recipients selected. Tap a room, floor, or building button above.</span>
                )}
              </div>
            </div>

            <div className="res-field">
              <label>Quick templates</label>
              <div className="res-scope-row">
                {OUTREACH_TEMPLATES.map((tpl) => (
                  <button key={tpl.id} type="button" className="res-scope-btn" onClick={() => applyTemplate(tpl.id)}>
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={sendBroadcast} className="grid gap-3">
              {composer.channel === 'email' && (
                <div className="res-field">
                  <label htmlFor="res-subject">Email subject</label>
                  <input
                    id="res-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject line"
                    required
                  />
                </div>
              )}

              <div className="res-field">
                <label htmlFor="res-body">{composer.channel === 'email' ? 'Email message' : 'Group text message (SMS)'}</label>
                <textarea
                  id="res-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write your announcement…"
                  required
                />
              </div>

              {sentBanner && <div className="res-banner" role="status" data-testid="outreach-sent-banner">{sentBanner}</div>}
              {copiedNotice && <div className="res-banner" role="status">{copiedNotice}</div>}

              <div className="res-modal-foot">
                <button
                  type="submit"
                  className="res-send-btn is-dark"
                  disabled={!selectedResidents.length || !body.trim()}
                  data-testid="composer-send-btn"
                >
                  <Send size={14} aria-hidden="true" />
                  Send & log to {selectedResidents.length} resident{selectedResidents.length === 1 ? '' : 's'}
                </button>
                <button type="button" className="res-send-btn" onClick={() => void copyAddresses()} disabled={!selectedResidents.length}>
                  <Copy size={14} aria-hidden="true" />
                  Copy {composer.channel === 'email' ? 'emails' : 'numbers'}
                </button>
                {selectedResidents.length > 0 && (
                  <a
                    href={nativeLink.href}
                    className="res-send-btn"
                    onClick={() => { if (nativeLink.truncated) void copyAddresses(); }}
                    title={nativeLink.truncated ? `Opens first ${nativeLink.inlineCount} in app and copies all ${selectedResidents.length} to clipboard` : undefined}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    Open {composer.channel === 'email' ? 'Mail app' : 'Messages'}
                  </a>
                )}
              </div>
            </form>

            {log.length > 0 && (
              <div className="res-field" style={{ borderTop: '1px solid rgb(0 0 0 / 0.08)', paddingTop: '10px' }}>
                <label>Recent mass broadcasts on this device ({log.length})</label>
                <div className="grid gap-1.5">
                  {log.slice(0, 3).map((item) => (
                    <div key={item.id} className="res-meta" style={{ background: '#f7f7fa', padding: '7px 10px', borderRadius: '10px' }}>
                      <strong style={{ color: '#1d1d1f' }}>
                        {item.channel === 'email' ? 'Email' : 'SMS'} → {item.scopeLabel} ({item.recipientCount})
                      </strong>{' '}
                      · {item.createdAt.replace('T', ' ')} — {item.body.slice(0, 110)}{item.body.length > 110 ? '…' : ''}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
