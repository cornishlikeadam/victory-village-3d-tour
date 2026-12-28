// The incident wire: one open job, joined to its room, the nearest hall camera,
// the people in that room and whoever is on shift. The directory pad is untouched.
import { useMemo, useState } from 'react';
import { ArrowUpRight, Mail, MessageSquare } from 'lucide-react';
import type { Camera } from '../cameras/cameras';
import { Feed } from '../cameras/Feed';
import { PinnedWalkers } from '../cameras/Follow';
import { cameraStore, layoutOf } from '../cameras/store';
import { BUILDING_NAMES, towerHash } from '../lib/journey';
import { PRIORITY_LABEL, PRIORITY_RANK, STATUS_LABEL, type MaintenanceTask } from '../lib/maintenance';
import type { OutreachChannel } from '../lib/residents';
import { residentStore, useResidentOutreach } from '../lib/residentStore';
import { formatHour } from '../ops/formula';
import { useOps } from '../ops/store';
import { Picture, SampleNote } from './bodies';
import { DIR } from './data';
import type { Unit } from './directory';
import { onShift } from './onShift';
import { useWork, workStore } from './store';

const unitOf = (t: MaintenanceTask) => DIR.byId.get(`${t.building}-${t.roomId.replace(/^\D+/, '')}`);
/** The hall camera nearest the room's own door. */
function hallCamera(unit: Unit): Camera | undefined {
  const room = layoutOf(unit.building).floors.find((f) => f.level === unit.floor)?.rooms.find((r) => r.id === unit.id);
  if (!room) return;
  return cameraStore.all().filter((c) => c.building === unit.building && c.floor === unit.floor && c.area === 'halls')
    .sort((a, b) => Math.hypot(a.x - room.door[0], a.z - room.door[1]) - Math.hypot(b.x - room.door[0], b.z - room.door[1]))[0];
}

export function IncidentPad() {
  const [chosen, choose] = useState('');
  const ops = useOps(), work = useWork();
  const { roster } = useResidentOutreach();
  const tasks = useMemo(() => work.filter((t) => t.status !== 'done').sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]), [work]);
  const task = tasks.find((t) => t.id === chosen) ?? tasks[0];
  const unit = task && unitOf(task);
  const camera = useMemo(() => unit && hallCamera(unit), [unit]);
  const people = unit ? roster.filter((r) => r.roomId === unit.id) : [];
  const staff = task ? onShift(ops.shifts, BUILDING_NAMES[task.building], new Date()) : [];
  const write = (channel: OutreachChannel) => task && unit && residentStore.openComposer(channel, {
    seedIds: people.map((p) => p.id), replace: true, roomId: unit.id, building: unit.building, floor: unit.floor,
    draft: { subject: `${task.category} repair in ${unit.number}`, body: `Hi, there is an open ${task.category} repair for room ${unit.number}.${staff[0] ? ` ${staff[0].personName} is on shift now.` : ''} We will send the entry time before anyone comes in.` },
  });

  return (
    <div className="wire">
      <header className="wire-head"><h2>Incident wire</h2><SampleNote /></header>
      {!task ? (
        <div className="wire-empty">
          <p>No open repairs on this device.</p>
          <a className="cam-button" href="#/maintenance">Log a repair</a>
          <button type="button" className="cam-button" onClick={() => workStore.setSample(true)}>Show a sample day</button>
        </div>
      ) : (
        <ol className="wire-line">
          <li className="wire-card">
            <h3>Repair</h3>
            <ul className="wire-jobs">
              {tasks.map((t) => (
                <li key={t.id}><button type="button" aria-pressed={t.id === task.id} onClick={() => choose(t.id)}>
                  <strong>{t.roomId.replace(/^\D+/, '')}</strong><span>{t.note || t.category}</span><i data-priority={t.priority}>{PRIORITY_LABEL[t.priority]}</i>
                </button></li>
              ))}
            </ul>
            <p>{task.category}, {STATUS_LABEL[task.status].toLowerCase()}</p>
          </li>
          <li className="wire-card">
            <h3>{unit ? `Room ${unit.number}` : `Room ${task.roomId}`}</h3>
            {unit ? <>
              <Picture unit={unit} />
              <p>{BUILDING_NAMES[unit.building]}, floor {unit.floor}. {unit.layoutName}.</p>
              <a className="cam-button" href={towerHash({ building: unit.building, floor: unit.floor, roomId: unit.id, view: unit.hasModel ? 'room' : 'hall' })}>Open room<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></a>
            </> : <p>This room is not in the hall records.</p>}
          </li>
          {camera && (
            <li className="wire-card">
              <h3>Hall camera</h3>
              <div className="wire-feed"><Feed camera={camera} plain /></div>
              <p>{camera.name}. Simulated.</p>
              <a className="cam-button" href={`#/cameras/${camera.id}`}>Open camera<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></a>
            </li>
          )}
          <li className="wire-card">
            <h3>Residents</h3>
            {people.length ? <>
              <ul className="wire-names">{people.map((p) => <li key={p.id}><strong>{p.name}</strong><span>{p.bedLabel}</span></li>)}</ul>
              <p>Sample names, not real people.</p>
              <div className="wire-do">
                <button type="button" className="cam-main" onClick={() => write('sms')}><MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />Text them</button>
                <button type="button" className="cam-button" onClick={() => write('email')}><Mail size={16} strokeWidth={1.5} aria-hidden="true" />Email</button>
              </div>
            </> : <p>Nobody is listed for this room.</p>}
          </li>
          <li className="wire-card">
            <h3>On shift</h3>
            {staff.length ? <ul className="wire-names">{staff.slice(0, 3).map((s) => <li key={s.id}><strong>{s.personName}</strong><span>{s.role}, {s.location}, until {formatHour(s.endHour)}</span></li>)}</ul>
              : <p>Nobody is on shift for {BUILDING_NAMES[task.building]} right now.</p>}
            {ops.isSample && <p>From the sample schedule.</p>}
            <a className="cam-button" href="#/ops/shifts">Open shifts<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></a>
          </li>
        </ol>
      )}
      <PinnedWalkers />
    </div>
  );
}
