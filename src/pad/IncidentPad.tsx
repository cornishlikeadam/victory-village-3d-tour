import { useState } from 'react';
import { PinnedWalkers } from '../cameras/Follow';
import { BUILDING_NAMES, towerHash } from '../lib/journey';
import { PRIORITY_LABEL, readTasks, STATUS_LABEL } from '../lib/maintenance';
import { getResidentRoster, residentStore } from '../lib/residentStore';
import { useOps } from '../ops/store';
import { DIR } from './data';

const rank = { high: 0, medium: 1, low: 2 };

export function IncidentPad() {
  const [selected, select] = useState('');
  const ops = useOps();
  const tasks = readTasks().filter((t) => t.status !== 'done').sort((a, b) => rank[a.priority] - rank[b.priority]);
  const task = tasks.find((t) => t.id === selected) ?? tasks[0];
  const unit = task && (DIR.byId.get(task.roomId) ?? DIR.byNumber.get(task.roomId.replace(/^\D+/, '')));
  const building = task && BUILDING_NAMES[task.building];
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  const onDuty = ops.shifts.filter((shift) =>
    shift.status !== 'break' && shift.status !== 'completed' &&
    shift.dayOffset === 0 && hour >= shift.startHour &&
    (shift.endHour < shift.startHour || hour < shift.endHour) &&
    (shift.location.startsWith(building ?? '-') || shift.location.endsWith('Desk')),
  );
  const assigned = [...onDuty].sort((a, b) => {
    const priority = (s: typeof a) => (s.location.startsWith(building ?? '-') ? 2 : 0) + (s.role === 'Maintenance' ? 1 : 0);
    return priority(b) - priority(a);
  })[0];

  return <div className="incident-pad">
    <section className="incident-section" aria-labelledby="incident-heading">
      <h2 id="incident-heading">Incident wire</h2>
      {!task ? <p>No open maintenance tickets on this device.</p> : <>
        <label>Open ticket<select value={task.id} onChange={(e) => select(e.target.value)}>
          {tasks.map((t) => <option key={t.id} value={t.id}>{PRIORITY_LABEL[t.priority]} · {t.roomId} · {t.category}</option>)}
        </select></label>
        <p>{STATUS_LABEL[task.status]}{task.note && ` · ${task.note}`}</p>
        <div className="incident-actions">
          {unit && <a href={towerHash({ building: unit.building, floor: unit.floor, roomId: unit.id, view: unit.hasModel ? 'room' : 'hall' })}>Open room {unit.number}</a>}
          <a href="#/maintenance">Maintenance board</a>
          <a href="#/ops/shifts">Shifts</a>
        </div>
        <p>{assigned ? `${assigned.personName} · ${assigned.role} · ${assigned.location}${ops.isSample ? ' (sample shift)' : ''}` : 'No matching on-duty shift in the schedule.'}</p>
        {unit && unit.beds > 0 && <button type="button" className="cam-button" onClick={() => {
          const seedIds = getResidentRoster().filter((resident) => resident.roomId === unit.id).map((resident) => resident.id);
          if (!seedIds.length) return;
          residentStore.openComposer('sms', { seedIds, replace: true, roomId: unit.id, building: unit.building, floor: unit.floor,
            draft: { subject: `${task.category} update`, body: `Hi, we have an open ${task.category} ticket for room ${unit.number}. We’ll follow up with next steps.` } });
        }}>Draft resident text</button>}
      </>}
    </section>
    <PinnedWalkers />
  </div>;
}
