// Property Management Overview: KPI row, readiness chart, inspection log, and vendor/damage ledger.
import { useMemo, useState } from 'react';
import { ArrowUpRight, Download, Plus } from 'lucide-react';
import { readTasks } from '../../lib/maintenance';
import { towerHash } from '../../lib/journey';
import { DIR } from '../../pad/data';
import { opsId } from '../formula';
import { lowStockItems, opsStore } from '../store';
import type { InspectionKind, InspectionRecord, OpsState, PropertyRecord, TurnStatus } from '../types';

const STATUS_BADGE: Record<TurnStatus, string> = {
  ready: 'is-green',
  touchup: 'is-orange',
  hold: 'is-red',
};

const STATUS_LABEL: Record<TurnStatus, string> = {
  ready: 'Ready',
  touchup: 'Touch-up',
  hold: 'Hold',
};

export function OverviewTab({ ops, propertyId, query }: { ops: OpsState; propertyId: string; query: string }) {
  const [statusFilter, setStatusFilter] = useState<'all' | TurnStatus>('all');
  const [addingInsp, setAddingInsp] = useState(false);
  const [roomNumber, setRoomNumber] = useState('3307');
  const [inspKind, setInspKind] = useState<InspectionKind>('routine');
  const [inspStatus, setInspStatus] = useState<TurnStatus>('ready');
  const [inspNote, setInspNote] = useState('');
  const [addingLedger, setAddingLedger] = useState(false);
  const [ledDesc, setLedDesc] = useState('');
  const [ledAmount, setLedAmount] = useState('45');
  const [ledCat, setLedCat] = useState<'Vendor repair' | 'Turn supplies' | 'Damage recovery' | 'Preventive' | 'Refund'>('Turn supplies');

  const workOrders = useMemo(() => readTasks(), []);
  const selectedProp: PropertyRecord | undefined = propertyId === 'all' ? undefined : ops.properties.find((p) => p.id === propertyId);

  const visibleProps = selectedProp ? [selectedProp] : ops.properties;
  const totalUnits = visibleProps.reduce((s, p) => s + p.units, 0);
  const totalBeds = visibleProps.reduce((s, p) => s + p.beds, 0);
  const openOrders = workOrders.filter((t) => t.status !== 'done' && (!selectedProp?.building || t.building === selectedProp.building)).length;
  const onDuty = ops.shifts.filter((s) => s.dayOffset === 0 && (s.status === 'active' || s.status === 'break' || s.status === 'swapping')).length;
  const lowCount = lowStockItems(ops.inventory).length;

  const q = query.trim().toLowerCase();
  const inspections = ops.inspections.filter((ins) => {
    if (selectedProp && ins.propertyId !== selectedProp.id) return false;
    if (statusFilter !== 'all' && ins.status !== statusFilter) return false;
    if (!q) return true;
    return `${ins.roomNumber} ${ins.building} ${ins.inspector} ${ins.notes}`.toLowerCase().includes(q);
  });

  const ledger = ops.ledger.filter((l) => {
    if (selectedProp && l.propertyId !== selectedProp.id) return false;
    if (!q) return true;
    return `${l.roomNumber ?? ''} ${l.description} ${l.category}`.toLowerCase().includes(q);
  });

  const chartRows = ops.properties.slice(0, 5).map((p) => {
    const ins = ops.inspections.filter((i) => i.propertyId === p.id);
    const ready = ins.filter((i) => i.status === 'ready').length;
    const issues = workOrders.filter((t) => t.status !== 'done' && p.building && t.building === p.building).length;
    return {
      name: p.name,
      units: p.units,
      readyPct: ins.length ? Math.round((ready / ins.length) * 100) : 100,
      issues,
    };
  });
  const maxUnits = Math.max(1, ...chartRows.map((r) => r.units));

  const submitInspection = (e: React.FormEvent) => {
    e.preventDefault();
    const unit = DIR.byNumber.get(roomNumber.trim());
    const building = unit?.building ?? selectedProp?.building ?? 'surf';
    const propId = ops.properties.find((p) => p.building === building)?.id ?? selectedProp?.id ?? 'vv-surf';
    const rec: InspectionRecord = {
      id: opsId('ins'),
      propertyId: propId,
      building,
      floor: unit?.floor ?? Number(roomNumber.trim()[1] || 1),
      roomNumber: roomNumber.trim(),
      kind: inspKind,
      status: inspStatus,
      inspector: 'On-duty staff',
      date: new Date().toISOString().slice(0, 10),
      notes: inspNote.trim() || 'Logged from Operations overview.',
    };
    opsStore.update((s) => ({ ...s, inspections: [rec, ...s.inspections] }));
    setInspNote('');
    setAddingInsp(false);
  };

  const submitLedger = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(ledAmount);
    if (!ledDesc.trim() || !Number.isFinite(amount)) return;
    opsStore.update((s) => ({
      ...s,
      ledger: [{
        id: opsId('led'),
        propertyId: selectedProp?.id ?? 'vv-sail',
        date: new Date().toISOString().slice(0, 10),
        category: ledCat,
        description: ledDesc.trim(),
        amount,
        status: 'open',
      }, ...s.ledger],
    }));
    setLedDesc('');
    setAddingLedger(false);
  };

  const exportCsv = () => {
    const header = 'Room,Building,Floor,Kind,Status,Inspector,Date,Notes';
    const rows = inspections.map((i) => [i.roomNumber, i.building, i.floor, i.kind, i.status, i.inspector, i.date, `"${i.notes.replace(/"/g, '""')}"`].join(','));
    const blob = new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'victory-village-inspections.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const ledgerTotal = ledger.reduce((sum, l) => sum + (l.category === 'Damage recovery' || l.category === 'Refund' ? -l.amount : l.amount), 0);

  return (
    <div className="space-y-4">
      <div className="ops-kpis">
        <div className="ops-kpi glass">
          <span>Units on file</span>
          <strong>{totalUnits.toLocaleString('en-US')}</strong>
          <small>{totalBeds.toLocaleString('en-US')} beds across {visibleProps.length} {visibleProps.length === 1 ? 'property' : 'properties'}</small>
        </div>
        <div className="ops-kpi glass">
          <span>Open work orders</span>
          <strong>{openOrders}</strong>
          <small>Synced with Maintenance map</small>
        </div>
        <div className="ops-kpi glass">
          <span>Staff on shift today</span>
          <strong>{onDuty}</strong>
          <small>Active, on break, or switching</small>
        </div>
        <div className="ops-kpi glass">
          <span>Low-stock alerts</span>
          <strong>{lowCount}</strong>
          <small>{ops.inventory.length} supply SKUs tracked</small>
        </div>
      </div>

      <div className="ops-grid-2">
        <section className="ops-card glass" aria-labelledby="ops-chart-title">
          <div className="ops-card-head">
            <div>
              <h3 id="ops-chart-title">Portfolio units and turn readiness</h3>
              <p>Live unit totals by property alongside recorded inspection readiness.</p>
            </div>
          </div>
          <svg viewBox="0 0 540 210" className="w-full" role="img" aria-label="Bar chart of units and inspection readiness by property">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = 24 + (1 - t) * 140;
              return (
                <g key={t}>
                  <line x1="42" x2="520" y1={y} y2={y} stroke="rgba(0,0,0,0.08)" strokeDasharray={t === 0 ? undefined : '3 3'} />
                  <text x="34" y={y + 4} textAnchor="end" fontSize="11" fill="#6e6e73">{Math.round(maxUnits * t)}</text>
                </g>
              );
            })}
            {chartRows.map((row, idx) => {
              const slot = 478 / Math.max(1, chartRows.length);
              const x = 42 + idx * slot + slot * 0.22;
              const barW = Math.min(54, slot * 0.56);
              const h = (row.units / maxUnits) * 140;
              const readyH = h * (row.readyPct / 100);
              return (
                <g key={row.name}>
                  <rect x={x} y={164 - h} width={barW} height={h} rx="8" fill="rgba(0,0,0,0.09)" />
                  <rect x={x} y={164 - readyH} width={barW} height={readyH} rx="8" fill="#1d1d1f" />
                  <text x={x + barW / 2} y={164 - h - 7} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#1d1d1f">{row.units}</text>
                  <text x={x + barW / 2} y="186" textAnchor="middle" fontSize="12" fill="#515154">{row.name}</text>
                  <text x={x + barW / 2} y="201" textAnchor="middle" fontSize="10.5" fill="#6e6e73">{row.readyPct}% ready</text>
                </g>
              );
            })}
          </svg>
        </section>

        <section className="ops-card glass" aria-labelledby="ops-ledger-title">
          <div className="ops-card-head">
            <div>
              <h3 id="ops-ledger-title">Turn and vendor ledger</h3>
              <p>Net balance: <strong className="tabular-nums">${ledgerTotal.toFixed(2)}</strong></p>
            </div>
            <button type="button" className="ops-btn is-sm" onClick={() => setAddingLedger((v) => !v)}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Add entry
            </button>
          </div>
          {addingLedger && (
            <form onSubmit={submitLedger} className="mb-3 flex flex-col gap-2 rounded-2xl border border-black/10 bg-white/80 p-3">
              <div className="grid grid-cols-2 gap-2">
                <select className="ops-select" value={ledCat} onChange={(e) => setLedCat(e.target.value as typeof ledCat)} aria-label="Ledger category">
                  <option>Turn supplies</option>
                  <option>Vendor repair</option>
                  <option>Preventive</option>
                  <option>Damage recovery</option>
                  <option>Refund</option>
                </select>
                <input className="ops-input" type="number" step="0.01" value={ledAmount} onChange={(e) => setLedAmount(e.target.value)} aria-label="Amount" placeholder="Amount" required />
              </div>
              <input className="ops-input" value={ledDesc} onChange={(e) => setLedDesc(e.target.value)} placeholder="Description (e.g. Sail 2203 valve kit)" aria-label="Description" required />
              <div className="flex gap-2">
                <button type="submit" className="ops-btn is-primary is-sm">Save entry</button>
                <button type="button" className="ops-btn is-sm" onClick={() => setAddingLedger(false)}>Cancel</button>
              </div>
            </form>
          )}
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr><th>Item</th><th>Status</th><th className="is-num">Amount</th></tr>
              </thead>
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div className="font-medium">{l.description}</div>
                      <div className="text-[12px] text-[#6e6e73]">{l.category}{l.roomNumber ? ` · ${l.roomNumber}` : ''} · {l.date}</div>
                    </td>
                    <td><span className={`ops-badge ${l.status === 'posted' ? 'is-green' : 'is-orange'}`}>{l.status === 'posted' ? 'Posted' : 'Open'}</span></td>
                    <td className="is-num">${l.amount.toFixed(2)}</td>
                  </tr>
                ))}
                {!ledger.length && <tr><td colSpan={3} className="text-center text-[#6e6e73]">No ledger entries yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="ops-card glass" aria-labelledby="ops-insp-title">
        <div className="ops-card-head">
          <div>
            <h3 id="ops-insp-title">Room turn and inspection log</h3>
            <p>Jump straight into any room in the 3D tour or log a new condition check.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="ops-seg" role="group" aria-label="Filter inspections">
              {(['all', 'ready', 'touchup', 'hold'] as const).map((st) => (
                <button key={st} type="button" aria-pressed={statusFilter === st} onClick={() => setStatusFilter(st)}>
                  {st === 'all' ? 'All' : STATUS_LABEL[st]}
                </button>
              ))}
            </div>
            <button type="button" className="ops-btn is-sm" onClick={exportCsv}>
              <Download size={14} strokeWidth={1.5} aria-hidden="true" /> CSV
            </button>
            <button type="button" className="ops-btn is-primary is-sm" onClick={() => setAddingInsp((v) => !v)}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Log inspection
            </button>
          </div>
        </div>

        {addingInsp && (
          <form onSubmit={submitInspection} className="mb-3 grid gap-2 rounded-2xl border border-black/10 bg-white/85 p-3 sm:grid-cols-4">
            <input className="ops-input" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} placeholder="Room e.g. 3307" aria-label="Room number" required />
            <select className="ops-select" value={inspKind} onChange={(e) => setInspKind(e.target.value as InspectionKind)} aria-label="Inspection type">
              <option value="routine">Routine check</option>
              <option value="move-in">Move-in</option>
              <option value="move-out">Move-out</option>
            </select>
            <select className="ops-select" value={inspStatus} onChange={(e) => setInspStatus(e.target.value as TurnStatus)} aria-label="Condition status">
              <option value="ready">Ready</option>
              <option value="touchup">Touch-up</option>
              <option value="hold">Hold</option>
            </select>
            <input className="ops-input" value={inspNote} onChange={(e) => setInspNote(e.target.value)} placeholder="Condition note" aria-label="Condition note" />
            <div className="flex gap-2 sm:col-span-4">
              <button type="submit" className="ops-btn is-primary is-sm">Save inspection</button>
              <button type="button" className="ops-btn is-sm" onClick={() => setAddingInsp(false)}>Cancel</button>
            </div>
          </form>
        )}

        <div className="ops-table-wrap">
          <table className="ops-table">
            <thead>
              <tr><th>Room</th><th>Type</th><th>Status</th><th>Inspector</th><th>Notes</th><th>3D</th></tr>
            </thead>
            <tbody>
              {inspections.map((ins) => {
                const unit = DIR.byNumber.get(ins.roomNumber);
                return (
                  <tr key={ins.id}>
                    <td className="font-medium">{ins.building.charAt(0).toUpperCase() + ins.building.slice(1)} {ins.roomNumber}</td>
                    <td className="capitalize">{ins.kind.replace('-', ' ')}</td>
                    <td><span className={`ops-badge ${STATUS_BADGE[ins.status]}`}>{STATUS_LABEL[ins.status]}</span></td>
                    <td>{ins.inspector}</td>
                    <td className="max-w-[320px]">{ins.notes}</td>
                    <td>
                      {unit ? (
                        <a className="inline-flex items-center gap-1 font-medium" href={towerHash({ building: unit.building, floor: unit.floor, view: unit.hasModel ? 'room' : 'hall', roomId: unit.id })}>
                          Open <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
                        </a>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
              {!inspections.length && <tr><td colSpan={6} className="text-center text-[#6e6e73]">No matching inspections.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
