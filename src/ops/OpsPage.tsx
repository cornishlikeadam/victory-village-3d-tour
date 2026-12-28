// Operations Hub: 11 HeyPuter/everything-inspired modules styled in Victory Village Glass Edition.
// Routes: #/ops, #/ops/comms, #/ops/shifts, #/ops/projects, #/ops/contacts, #/ops/inventory,
//         #/ops/surveys, #/ops/time, #/ops/wiki, #/ops/sheets, #/ops/notes
import { useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  FolderKanban,
  MessageSquare,
  Package,
  Plus,
  Search,
  StickyNote,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Swap } from '../components/Swap';
import { addProperty, lowStockItems, opsStore, useOps } from './store';
import { OPS_TOOLS, type OpsToolId } from './types';
import { OverviewTab } from './panels/OverviewTab';
import { CommsTab } from './panels/CommsTab';
import { ShiftsTab } from './panels/ShiftsTab';
import { ProjectsTab } from './panels/ProjectsTab';
import { ContactsTab } from './panels/ContactsTab';
import { InventoryTab } from './panels/InventoryTab';
import { SurveysTab } from './panels/SurveysTab';
import { TimeTab } from './panels/TimeTab';
import { WikiTab } from './panels/WikiTab';
import { SheetsTab } from './panels/SheetsTab';
import { NotesTab } from './panels/NotesTab';
import './ops.css';

const TOOL_ICON: Record<OpsToolId, LucideIcon> = {
  overview: Building2,
  comms: MessageSquare,
  shifts: CalendarClock,
  projects: FolderKanban,
  contacts: Users,
  inventory: Package,
  surveys: ClipboardList,
  time: Clock,
  wiki: BookOpen,
  sheets: FileSpreadsheet,
  notes: StickyNote,
};

const VALID_IDS = new Set<string>(OPS_TOOLS.map((t) => t.id));

const toolFromHash = (): OpsToolId => {
  const m = /^#\/ops\/([a-z]+)/.exec(window.location.hash);
  return m && VALID_IDS.has(m[1]) ? (m[1] as OpsToolId) : 'overview';
};

export default function OpsPage() {
  const ops = useOps();
  const [tool, setTool] = useState<OpsToolId>(toolFromHash);
  const [propertyId, setPropertyId] = useState('all');
  const [query, setQuery] = useState('');
  const [addingProp, setAddingProp] = useState(false);
  const [propName, setPropName] = useState('');
  const [propUnits, setPropUnits] = useState('48');
  const [propBeds, setPropBeds] = useState('160');
  const [focusSurveyId, setFocusSurveyId] = useState<string | undefined>();

  useEffect(() => {
    const sync = () => {
      if (/^#\/ops(?:\/|$)/.test(window.location.hash)) setTool(toolFromHash());
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    document.title = 'Operations · Victory Village';
    return () => { document.title = 'Victory Village · 3D Tour'; };
  }, []);

  const chooseTool = (next: OpsToolId) => {
    setTool(next);
    const hash = next === 'overview' ? '#/ops' : `#/ops/${next}`;
    if (window.location.hash !== hash) {
      history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}${hash}`);
    }
  };

  const connectProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!propName.trim()) return;
    opsStore.update((s) => addProperty(s, {
      name: propName.trim(),
      campus: 'SCAD Savannah',
      address: 'Savannah, GA',
      units: Math.max(1, Number(propUnits) || 1),
      beds: Math.max(1, Number(propBeds) || 1),
      manager: 'Angela Morales',
      connected: true,
    }));
    setPropName('');
    setAddingProp(false);
  };

  const lowCount = lowStockItems(ops.inventory).length;
  const activeMeta = OPS_TOOLS.find((t) => t.id === tool) ?? OPS_TOOLS[0];

  return (
    <section className="ops-page" aria-labelledby="ops-heading" data-testid="ops-page">
      <div className="ops-top">
        <div className="vv-title" style={{ padding: 0 }}>
          <h2 id="ops-heading"><Swap text="Operations." /> <em><Swap text={`${activeMeta.label}.`} from={1} /></em></h2>
          <p>Property management, team comms, shifts, inventory, wiki, sheets and notes on this device.</p>
        </div>
        <div className="ops-controls">
          <select className="ops-select" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} aria-label="Filter by property">
            <option value="all">All properties ({ops.properties.length})</option>
            {ops.properties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.units} units)</option>)}
          </select>
          <button type="button" className="ops-btn is-sm" onClick={() => setAddingProp((v) => !v)}>
            <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Connect property
          </button>
          <label className="ops-search">
            <Search size={15} strokeWidth={1.5} aria-hidden="true" />
            <input className="ops-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search operations" />
          </label>
        </div>
      </div>

      {ops.isSample ? (
        <div className="ops-sample-bar" role="status">
          <strong>Sample operations demo.</strong>
          <span>Includes realistic Victory Village roles, shifts, floor channels, and supply stock. Saved on this device only.</span>
          <button type="button" onClick={() => opsStore.useOwnRecords()}>Start clean</button>
        </div>
      ) : (
        <div className="ops-sample-bar" role="status">
          <span>Using your own local operations records on this device.</span>
          <button type="button" onClick={() => opsStore.resetSample()}>Load sample demo</button>
        </div>
      )}

      {addingProp && (
        <form onSubmit={connectProperty} className="ops-card glass grid gap-2 sm:grid-cols-[1.4fr_110px_110px_auto]">
          <input className="ops-input" value={propName} onChange={(e) => setPropName(e.target.value)} placeholder="SCAD property name (e.g. Chatham House)" aria-label="Property name" required />
          <input className="ops-input" type="number" min={1} value={propUnits} onChange={(e) => setPropUnits(e.target.value)} placeholder="Units" aria-label="Units" />
          <input className="ops-input" type="number" min={1} value={propBeds} onChange={(e) => setPropBeds(e.target.value)} placeholder="Beds" aria-label="Beds" />
          <button type="submit" className="ops-btn is-primary">Connect</button>
        </form>
      )}

      <nav className="ops-tool-rail" aria-label="Operations tools">
        {OPS_TOOLS.map((item) => {
          const Icon = TOOL_ICON[item.id];
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={tool === item.id}
              data-testid={`ops-tab-${item.id}`}
              onClick={() => chooseTool(item.id)}
            >
              <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>{item.short}</span>
              {item.id === 'inventory' && lowCount > 0 && <span className="ops-tool-dot" aria-label={`${lowCount} low stock`}>{lowCount}</span>}
            </button>
          );
        })}
      </nav>

      <div key={tool} className="vv-enter">
        {tool === 'overview' && <OverviewTab ops={ops} propertyId={propertyId} query={query} />}
        {tool === 'comms' && <CommsTab ops={ops} query={query} onOpenSurvey={(id) => { setFocusSurveyId(id); chooseTool('surveys'); }} />}
        {tool === 'shifts' && <ShiftsTab ops={ops} query={query} />}
        {tool === 'projects' && <ProjectsTab ops={ops} propertyId={propertyId} query={query} />}
        {tool === 'contacts' && <ContactsTab ops={ops} query={query} />}
        {tool === 'inventory' && <InventoryTab ops={ops} query={query} />}
        {tool === 'surveys' && <SurveysTab ops={ops} initialSurveyId={focusSurveyId} onSentToChat={() => chooseTool('comms')} />}
        {tool === 'time' && <TimeTab ops={ops} propertyId={propertyId} />}
        {tool === 'wiki' && <WikiTab ops={ops} query={query} />}
        {tool === 'sheets' && <SheetsTab ops={ops} />}
        {tool === 'notes' && <NotesTab ops={ops} query={query} />}
      </div>
    </section>
  );
}
