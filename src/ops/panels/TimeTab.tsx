// Time Tracking: persistent live timer, smart manual duration parser ("1:30", "45m", "1.5h"), multi-property totals.
import { useEffect, useState } from 'react';
import { Download, Play, Plus, Square } from 'lucide-react';
import { formatMinutes, opsId, parseDurationMinutes } from '../formula';
import { opsStore, startTimer, stopTimer } from '../store';
import type { OpsState } from '../types';

export function TimeTab({ ops, propertyId }: { ops: OpsState; propertyId: string }) {
  const [tick, setTick] = useState(Date.now());
  const [taskLabel, setTaskLabel] = useState('Floor walkthrough & verification');
  const [propPick, setPropPick] = useState(propertyId === 'all' ? ops.properties[0]?.id ?? 'vv-surf' : propertyId);
  const [projPick, setProjPick] = useState(ops.projects[0]?.id ?? '');
  const [durationText, setDurationText] = useState('45m');
  const [personName, setPersonName] = useState('Maya Lin');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!ops.activeTimer) return;
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ops.activeTimer]);

  const elapsedSec = ops.activeTimer ? Math.max(0, Math.floor((tick - Date.parse(ops.activeTimer.startedAt)) / 1000)) : 0;
  const hh = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  const visibleEntries = propertyId === 'all' ? ops.timeEntries : ops.timeEntries.filter((t) => t.propertyId === propertyId);
  const totalMins = visibleEntries.reduce((sum, t) => sum + t.minutes, 0);

  const byProp = ops.properties.map((p) => ({
    name: p.name,
    minutes: ops.timeEntries.filter((t) => t.propertyId === p.id).reduce((s, t) => s + t.minutes, 0),
  }));
  const maxMins = Math.max(1, ...byProp.map((r) => r.minutes));

  const addManual = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = parseDurationMinutes(durationText);
    if (!mins || !taskLabel.trim()) return;
    opsStore.update((s) => ({
      ...s,
      timeEntries: [{
        id: opsId('tm'),
        propertyId: propPick,
        projectId: projPick || undefined,
        personName: personName.trim() || 'Staff',
        taskLabel: taskLabel.trim(),
        minutes: mins,
        date: new Date().toISOString().slice(0, 10),
        notes: note.trim(),
      }, ...s.timeEntries],
    }));
    setNote('');
  };

  const exportCsv = () => {
    const header = 'Date,Property,Project,Person,Task,Minutes,Notes';
    const rows = visibleEntries.map((t) => {
      const pName = ops.properties.find((p) => p.id === t.propertyId)?.name ?? t.propertyId;
      const prName = ops.projects.find((p) => p.id === t.projectId)?.name ?? '';
      return [t.date, pName, prName, t.personName, `"${t.taskLabel.replace(/"/g, '""')}"`, t.minutes, `"${t.notes.replace(/"/g, '""')}"`].join(',');
    });
    const blob = new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'victory-village-timesheet.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="space-y-4">
      <div className="ops-grid-2">
        <section className="ops-card glass space-y-4">
          <div className="ops-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h3>Live task timer</h3>
              <p>Persists across reloads and logs directly against any connected property.</p>
            </div>
            <span className="ops-timer-clock">{hh}:{mm}:{ss}</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <select className="ops-select" value={propPick} onChange={(e) => setPropPick(e.target.value)} aria-label="Property">
              {ops.properties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.campus})</option>)}
            </select>
            <select className="ops-select" value={projPick} onChange={(e) => setProjPick(e.target.value)} aria-label="Project">
              <option value="">General operations</option>
              {ops.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <input className="ops-input w-full" value={taskLabel} onChange={(e) => setTaskLabel(e.target.value)} placeholder="What are you working on?" aria-label="Task label" />
          <form onSubmit={addManual} className="flex flex-wrap items-center gap-2">
            {ops.activeTimer ? (
              <button type="button" className="ops-btn is-danger" onClick={() => opsStore.update((s) => stopTimer(s))}>
                <Square size={14} strokeWidth={1.5} aria-hidden="true" /> Stop and log
              </button>
            ) : (
              <button
                type="button"
                className="ops-btn is-primary"
                onClick={() => opsStore.update((s) => startTimer(s, { propertyId: propPick, projectId: projPick || undefined, personName, taskLabel }))}
              >
                <Play size={14} strokeWidth={1.5} aria-hidden="true" /> Start timer
              </button>
            )}
            <input className="ops-input max-w-[110px]" value={durationText} onChange={(e) => setDurationText(e.target.value)} placeholder="1:30 or 45m" aria-label="Manual duration" />
            <input className="ops-input max-w-[140px]" value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Person" aria-label="Staff name" />
            <button type="submit" className="ops-btn">
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Log time
            </button>
          </form>
        </section>

        <section className="ops-card glass space-y-3">
          <div className="ops-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h3>Hours by property</h3>
              <p>Total logged: <strong className="tabular-nums">{formatMinutes(totalMins)}</strong></p>
            </div>
            <button type="button" className="ops-btn is-sm" onClick={exportCsv}>
              <Download size={14} strokeWidth={1.5} aria-hidden="true" /> CSV
            </button>
          </div>
          <div className="space-y-2.5">
            {byProp.map((row) => (
              <div key={row.name} className="ops-bar-row">
                <span className="truncate font-medium">{row.name}</span>
                <span className="ops-bar-track"><i style={{ width: `${(row.minutes / maxMins) * 100}%` }} /></span>
                <span className="tabular-nums text-right text-[#515154]">{formatMinutes(row.minutes)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="ops-card glass">
        <h3 className="mb-3 text-[16px] font-semibold">Recent timesheet entries</h3>
        <div className="ops-table-wrap">
          <table className="ops-table">
            <thead>
              <tr><th>Date</th><th>Property</th><th>Person</th><th>Task</th><th className="is-num">Duration</th></tr>
            </thead>
            <tbody>
              {visibleEntries.map((t) => (
                <tr key={t.id}>
                  <td>{t.date}</td>
                  <td>{ops.properties.find((p) => p.id === t.propertyId)?.name ?? t.propertyId}</td>
                  <td>{t.personName}</td>
                  <td className="font-medium">{t.taskLabel}</td>
                  <td className="is-num">{formatMinutes(t.minutes)}</td>
                </tr>
              ))}
              {!visibleEntries.length && <tr><td colSpan={5} className="text-center text-[#6e6e73]">No time logged yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
