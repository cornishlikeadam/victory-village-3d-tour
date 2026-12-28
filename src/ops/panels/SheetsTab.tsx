// Spreadsheet: multi-tab formula workbook (=SUM, =AVERAGE, =MIN, =MAX, =COUNT, =ROUND, =IF) with CSV import/export.
import { useRef, useState } from 'react';
import { Download, Plus, Upload } from 'lucide-react';
import { cellRef, colLabel, csvToSheet, evalCell, opsId, sheetToCsv } from '../formula';
import { opsStore } from '../store';
import type { OpsState } from '../types';

export function SheetsTab({ ops }: { ops: OpsState }) {
  const [sheetId, setSheetId] = useState(ops.sheets[0]?.id ?? '');
  const [selected, setSelected] = useState('B5');
  const [draft, setDraft] = useState(() => ops.sheets[0]?.cells.B5 ?? '');
  const fileRef = useRef<HTMLInputElement>(null);

  const sheet = ops.sheets.find((sh) => sh.id === sheetId) ?? ops.sheets[0];

  const selectCell = (ref: string) => {
    setSelected(ref);
    setDraft(sheet?.cells[ref] ?? '');
  };

  const commitCell = (val: string) => {
    if (!sheet) return;
    opsStore.update((s) => ({
      ...s,
      sheets: s.sheets.map((sh) => (sh.id === sheet.id ? { ...sh, cells: { ...sh.cells, [selected]: val } } : sh)),
    }));
  };

  const addTab = () => {
    const id = opsId('sh-tab');
    opsStore.update((s) => ({
      ...s,
      sheets: [...s.sheets, { id, name: `Sheet ${s.sheets.length + 1}`, cols: 6, rows: 8, cells: { A1: 'Item', B1: 'Qty' } }],
    }));
    setSheetId(id);
    setSelected('A1');
    setDraft('Item');
  };

  const exportCsv = () => {
    if (!sheet) return;
    const blob = new Blob([sheetToCsv(sheet.cells, sheet.rows, sheet.cols)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheet.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const importCsv = async (file: File) => {
    const parsed = csvToSheet(await file.text());
    const id = opsId('sh-tab');
    opsStore.update((s) => ({
      ...s,
      sheets: [...s.sheets, { id, name: file.name.replace(/\.csv$/i, '') || 'Imported', cols: Math.max(5, parsed.cols), rows: Math.max(6, parsed.rows), cells: parsed.cells }],
    }));
    setSheetId(id);
  };

  if (!sheet) return null;

  return (
    <section className="ops-card glass space-y-3" aria-label="Operations spreadsheet">
      <div className="ops-card-head" style={{ marginBottom: 4 }}>
        <div className="flex flex-wrap items-center gap-1.5">
          {ops.sheets.map((sh) => (
            <button
              key={sh.id}
              type="button"
              className="ops-chip"
              aria-pressed={sheet.id === sh.id}
              onClick={() => { setSheetId(sh.id); setSelected('A1'); setDraft(sh.cells.A1 ?? ''); }}
            >
              {sh.name}
            </button>
          ))}
          <button type="button" className="ops-btn is-sm" onClick={addTab}>
            <Plus size={13} strokeWidth={1.5} aria-hidden="true" /> New tab
          </button>
        </div>
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ''; }} />
          <button type="button" className="ops-btn is-sm" onClick={() => fileRef.current?.click()}>
            <Upload size={13} strokeWidth={1.5} aria-hidden="true" /> Import CSV
          </button>
          <button type="button" className="ops-btn is-sm" onClick={exportCsv}>
            <Download size={13} strokeWidth={1.5} aria-hidden="true" /> Export CSV
          </button>
        </div>
      </div>

      <form
        className="ops-sheet-bar"
        onSubmit={(e) => { e.preventDefault(); commitCell(draft); }}
      >
        <span className="ops-sheet-coord">{selected}</span>
        <input
          className="ops-input flex-1 min-w-[180px] font-mono"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Value or formula (e.g. =SUM(B2:B4))"
          aria-label="Formula bar"
        />
        <button type="submit" className="ops-btn is-primary is-sm">Apply</button>
      </form>

      <div className="ops-table-wrap">
        <table className="ops-sheet-grid">
          <thead>
            <tr>
              <th aria-label="Row" />
              {Array.from({ length: sheet.cols }, (_, c) => <th key={c}>{colLabel(c)}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sheet.rows }, (_, r) => (
              <tr key={r}>
                <th>{r + 1}</th>
                {Array.from({ length: sheet.cols }, (_, c) => {
                  const ref = cellRef(c, r);
                  const shown = evalCell(ref, sheet.cells);
                  const isFormula = (sheet.cells[ref] ?? '').startsWith('=');
                  return (
                    <td key={ref} className={selected === ref ? 'is-active' : undefined}>
                      <button
                        type="button"
                        onClick={() => selectCell(ref)}
                        className={isFormula ? 'font-semibold text-[#0055a5]' : ''}
                      >
                        {shown || '\u00a0'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12.5px] text-[#6e6e73]">Supports =SUM, =AVERAGE, =MIN, =MAX, =COUNT, =COUNTA, =ROUND, =IF, and arithmetic with cell ranges.</p>
    </section>
  );
}
