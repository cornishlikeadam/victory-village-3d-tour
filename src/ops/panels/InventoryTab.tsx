// Inventory: spare parts & maintenance stock management PLUS deployed room furniture from COUNT_ROOMS.
// Designed to render both standalone in #/ops/inventory and inline inside MaintenanceBoard.
import { useMemo, useState } from 'react';
import { ArrowRight, Download, PackagePlus, Plus } from 'lucide-react';
import { COUNT_ROOMS } from '../../furniture/data';
import { addUp } from '../../furniture/counts';
import type { JourneyBuilding } from '../../lib/journey';
import { addInventoryItem, adjustInventoryStock, lowStockItems, opsStore } from '../store';
import type { InventoryCategory, OpsState, StockLocation } from '../types';

const LOCATIONS: StockLocation[] = ['Sail 1F Supply', 'Surf Central Storage', 'Sand Maint Bay'];
const CATEGORIES: InventoryCategory[] = ['Furniture', 'Plumbing', 'HVAC', 'Electrical', 'Paint & Hardware', 'Housekeeping'];

export function InventoryTab({
  ops,
  query = '',
  compact = false,
  buildingFilter,
  selectedRoomNumber,
}: {
  ops: OpsState;
  query?: string;
  compact?: boolean;
  buildingFilter?: JourneyBuilding;
  selectedRoomNumber?: string | null;
}) {
  const [subTab, setSubTab] = useState<'parts' | 'furniture' | 'log'>('parts');
  const [lowOnly, setLowOnly] = useState(false);
  const [locFilter, setLocFilter] = useState<'all' | StockLocation>('all');
  const [roomInput, setRoomInput] = useState(selectedRoomNumber ?? '');
  const [adding, setAdding] = useState(false);
  const [sku, setSku] = useState('');
  const [itemName, setItemName] = useState('');
  const [cat, setCat] = useState<InventoryCategory>('Plumbing');
  const [loc, setLoc] = useState<StockLocation>('Sail 1F Supply');
  const [bin, setBin] = useState('A-01');
  const [qty, setQty] = useState('5');
  const [minStock, setMinStock] = useState('4');
  const [statusMsg, setStatusMsg] = useState('');

  const q = query.trim().toLowerCase();
  const lowList = useMemo(() => lowStockItems(ops.inventory), [ops.inventory]);

  const items = ops.inventory.filter((item) => {
    if (buildingFilter && item.building !== buildingFilter && locFilter === 'all') return true;
    if (locFilter !== 'all' && item.location !== locFilter) return false;
    if (lowOnly && item.onHand > item.minStock) return false;
    if (!q) return true;
    return `${item.sku} ${item.name} ${item.category} ${item.location} ${item.bin} ${item.supplier}`.toLowerCase().includes(q);
  });

  const furnitureRows = useMemo(() => {
    const scope = buildingFilter ? COUNT_ROOMS.filter((r) => r.building === buildingFilter) : COUNT_ROOMS;
    return (['sand', 'sail', 'surf'] as JourneyBuilding[])
      .filter((b) => !buildingFilter || b === buildingFilter)
      .map((b) => ({ building: b, rooms: scope.filter((r) => r.building === b).length, totals: addUp(scope.filter((r) => r.building === b)) }));
  }, [buildingFilter]);

  const stockValue = ops.inventory.reduce((sum, i) => sum + i.onHand * i.unitCost, 0);

  const submitNew = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSku = sku.trim().toUpperCase();
    if (!cleanSku || !itemName.trim()) return;
    const building: JourneyBuilding = loc.startsWith('Sail') ? 'sail' : loc.startsWith('Surf') ? 'surf' : 'sand';
    opsStore.update((s) => addInventoryItem(s, {
      sku: cleanSku,
      name: itemName.trim(),
      category: cat,
      location: loc,
      building,
      bin: bin.trim() || 'A-01',
      onHand: Math.max(0, Number(qty) || 0),
      minStock: Math.max(0, Number(minStock) || 0),
      unitCost: 0,
      unit: 'each',
      supplier: 'Campus Supply',
    }));
    setSku('');
    setItemName('');
    setAdding(false);
    setStatusMsg(`Added ${cleanSku} to ${loc}.`);
  };

  const exportReorderCsv = () => {
    const targets = lowList.length ? lowList : ops.inventory;
    const header = 'SKU,Item,Category,Location,Bin,On hand,Min stock,Suggested order,Supplier';
    const rows = targets.map((i) => [
      i.sku, `"${i.name.replace(/"/g, '""')}"`, i.category, i.location, i.bin, i.onHand, i.minStock, Math.max(0, i.minStock * 2 - i.onHand), i.supplier,
    ].join(','));
    const blob = new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'victory-village-reorder.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <section className={compact ? 'space-y-3 rounded-[22px] border hairline-border bg-[rgb(var(--c-19191b))] p-4' : 'ops-card glass space-y-4'} aria-label="Inventory and spare parts">
      <div className="ops-card-head" style={{ marginBottom: 4 }}>
        <div>
          <h3>{compact ? 'Maintenance inventory and room stock' : 'Inventory and supply rooms'}</h3>
          <p className="tabular-nums">
            {ops.inventory.length} SKUs · ${stockValue.toFixed(0)} on hand · {lowList.length} below minimum
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="ops-seg" role="group" aria-label="Inventory view">
            <button type="button" aria-pressed={subTab === 'parts'} onClick={() => setSubTab('parts')}>Spare parts</button>
            <button type="button" aria-pressed={subTab === 'furniture'} onClick={() => setSubTab('furniture')}>Room furniture</button>
            <button type="button" aria-pressed={subTab === 'log'} onClick={() => setSubTab('log')}>Activity log</button>
          </div>
          <button type="button" className="ops-btn is-sm" onClick={exportReorderCsv}>
            <Download size={14} strokeWidth={1.5} aria-hidden="true" /> Reorder CSV
          </button>
          {subTab === 'parts' && (
            <button type="button" className="ops-btn is-sm is-primary" onClick={() => setAdding((v) => !v)}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Add SKU
            </button>
          )}
        </div>
      </div>

      {statusMsg && <p className="ops-badge is-green" role="status">{statusMsg}</p>}

      {subTab === 'parts' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <select className="ops-select" value={locFilter} onChange={(e) => setLocFilter(e.target.value as 'all' | StockLocation)} aria-label="Supply location">
              <option value="all">All supply rooms</option>
              {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <input
              className="ops-input max-w-[165px]"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="Room (e.g. 2203)"
              aria-label="Target room for stock pull"
            />
            <button type="button" className="ops-chip" aria-pressed={lowOnly} onClick={() => setLowOnly((v) => !v)}>
              Low stock only ({lowList.length})
            </button>
          </div>

          {adding && (
            <form onSubmit={submitNew} className="grid gap-2 rounded-2xl border border-black/10 bg-white/85 p-3 sm:grid-cols-4">
              <input className="ops-input" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU e.g. PLMB-SEAL" aria-label="SKU" required />
              <input className="ops-input" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Item name" aria-label="Item name" required />
              <select className="ops-select" value={cat} onChange={(e) => setCat(e.target.value as InventoryCategory)} aria-label="Category">
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select className="ops-select" value={loc} onChange={(e) => setLoc(e.target.value as StockLocation)} aria-label="Location">
                {LOCATIONS.map((l) => <option key={l}>{l}</option>)}
              </select>
              <input className="ops-input" value={bin} onChange={(e) => setBin(e.target.value)} placeholder="Bin code" aria-label="Bin code" />
              <input className="ops-input" type="number" min={0} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="On hand" aria-label="Quantity on hand" />
              <input className="ops-input" type="number" min={0} value={minStock} onChange={(e) => setMinStock(e.target.value)} placeholder="Min stock" aria-label="Minimum stock" />
              <button type="submit" className="ops-btn is-primary is-sm">Save item</button>
            </form>
          )}

          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th>Item / SKU</th>
                  <th>Location & Bin</th>
                  <th className="is-num">On hand</th>
                  <th className="is-num">Min</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const isLow = item.onHand <= item.minStock;
                  return (
                    <tr key={item.sku}>
                      <td>
                        <div className="font-medium">{item.name}</div>
                        <div className="text-[12px] text-[#6e6e73]">{item.sku} · {item.category} · {item.supplier}</div>
                      </td>
                      <td>
                        <div>{item.location}</div>
                        <div className="text-[12px] font-mono text-[#6e6e73]">Bin {item.bin}</div>
                      </td>
                      <td className="is-num font-semibold">{item.onHand} {item.unit}</td>
                      <td className="is-num text-[#6e6e73]">{item.minStock}</td>
                      <td>
                        <span className={`ops-badge ${isLow ? 'is-red' : 'is-green'}`}>{isLow ? 'Reorder' : 'In stock'}</span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            className="ops-btn is-sm"
                            disabled={item.onHand <= 0}
                            onClick={() => {
                              const room = roomInput.trim() || selectedRoomNumber || undefined;
                              opsStore.update((s) => adjustInventoryStock(s, item.sku, 'pull', 1, { roomNumber: room, note: room ? `Pulled for room ${room}` : 'Pulled for maintenance job' }));
                              setStatusMsg(`Pulled 1 ${item.unit} of ${item.sku}${room ? ` for room ${room}` : ''}.`);
                            }}
                          >
                            Pull 1
                          </button>
                          <button
                            type="button"
                            className="ops-btn is-sm"
                            onClick={() => {
                              opsStore.update((s) => adjustInventoryStock(s, item.sku, 'receive', 5, { note: 'Restocked +5' }));
                              setStatusMsg(`Received 5 ${item.unit} of ${item.sku}.`);
                            }}
                          >
                            <PackagePlus size={12} strokeWidth={1.5} aria-hidden="true" /> +5
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!items.length && <tr><td colSpan={6} className="text-center text-[#6e6e73]">No matching inventory SKUs.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {subTab === 'furniture' && (
        <div className="space-y-3">
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th>Building</th>
                  <th className="is-num">Rooms</th>
                  <th className="is-num">Beds</th>
                  <th className="is-num">Desks</th>
                  <th className="is-num">Chairs</th>
                  <th className="is-num">Storage</th>
                  <th className="is-num">Sofas</th>
                </tr>
              </thead>
              <tbody>
                {furnitureRows.map((row) => (
                  <tr key={row.building}>
                    <td className="font-semibold capitalize">{row.building}</td>
                    <td className="is-num">{row.rooms}</td>
                    <td className="is-num">{row.totals.bed}</td>
                    <td className="is-num">{row.totals.desk}</td>
                    <td className="is-num">{row.totals.chair}</td>
                    <td className="is-num">{row.totals.storage}</td>
                    <td className="is-num">{row.totals.sofa}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#515154]">
            <span>Measured from the registered 3D room models and plan estimates.</span>
            <a className="inline-flex items-center gap-1 font-medium text-[#1d1d1f] underline" href="#/furniture">
              Open room-by-room furniture counts <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {subTab === 'log' && (
        <div className="ops-table-wrap">
          <table className="ops-table">
            <thead>
              <tr><th>Date</th><th>Action</th><th>Item</th><th>Room</th><th className="is-num">Qty</th><th>Note</th></tr>
            </thead>
            <tbody>
              {ops.movements.map((mv) => (
                <tr key={mv.id}>
                  <td>{mv.at}</td>
                  <td><span className={`ops-badge ${mv.kind === 'pull' ? 'is-orange' : mv.kind === 'receive' ? 'is-green' : 'is-blue'}`}>{mv.kind}</span></td>
                  <td className="font-medium">{mv.itemName}</td>
                  <td>{mv.roomNumber ?? '—'}</td>
                  <td className="is-num">{mv.qty > 0 ? `+${mv.qty}` : mv.qty}</td>
                  <td>{mv.note}</td>
                </tr>
              ))}
              {!ops.movements.length && <tr><td colSpan={6} className="text-center text-[#6e6e73]">No stock movements yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
