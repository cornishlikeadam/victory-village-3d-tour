// Wiki: nested knowledge base for Victory Village, SCADhome, and SCAD Residents with block editor & Markdown export.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Download, Lock, Plus, Unlock } from 'lucide-react';
import { opsId } from '../formula';
import { opsStore } from '../store';
import type { OpsState, WikiBlockKind, WikiSpace } from '../types';
import { AskWiki } from '../../wiki/AskWiki';

const SPACES: Array<{ id: WikiSpace; label: string }> = [
  { id: 'victory-village', label: 'Victory Village' },
  { id: 'scadhome', label: 'SCADhome' },
  { id: 'scad-residents', label: 'SCAD residents' },
];

export function WikiTab({ ops, query }: { ops: OpsState; query: string }) {
  const [space, setSpace] = useState<WikiSpace | 'all'>('all');
  const [pageId, setPageId] = useState(ops.wikiPages[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newBlockKind, setNewBlockKind] = useState<WikiBlockKind>('p');
  const [newBlockText, setNewBlockText] = useState('');

  const q = query.trim().toLowerCase();
  const pages = ops.wikiPages.filter((p) => {
    if (space !== 'all' && p.space !== space) return false;
    if (!q) return true;
    return `${p.title} ${p.blocks.map((b) => b.text).join(' ')}`.toLowerCase().includes(q);
  });
  const active = pages.find((p) => p.id === pageId) ?? pages[0];

  const createPage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const id = opsId('wk');
    opsStore.update((s) => ({
      ...s,
      wikiPages: [{
        id,
        parentId: null,
        space: space === 'all' ? 'victory-village' : space,
        title: newTitle.trim(),
        locked: false,
        updatedAt: new Date().toISOString().slice(0, 10),
        blocks: [{ id: opsId('wb'), kind: 'p', text: 'Start documenting here.' }],
      }, ...s.wikiPages],
    }));
    setPageId(id);
    setNewTitle('');
  };

  const addBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || active.locked || !newBlockText.trim()) return;
    opsStore.update((s) => ({
      ...s,
      wikiPages: s.wikiPages.map((p) => (p.id === active.id ? {
        ...p,
        updatedAt: new Date().toISOString().slice(0, 10),
        blocks: [...p.blocks, { id: opsId('wb'), kind: newBlockKind, text: newBlockText.trim(), ...(newBlockKind === 'todo' ? { checked: false } : {}) }],
      } : p)),
    }));
    setNewBlockText('');
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    if (!active || active.locked) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= active.blocks.length) return;
    opsStore.update((s) => ({
      ...s,
      wikiPages: s.wikiPages.map((p) => {
        if (p.id !== active.id) return p;
        const copy = [...p.blocks];
        const [item] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, item);
        return { ...p, blocks: copy };
      }),
    }));
  };

  const exportMd = () => {
    if (!active) return;
    const lines = [
      `# ${active.title}`,
      '',
      ...active.blocks.map((b) => {
        if (b.kind === 'h2') return `## ${b.text}`;
        if (b.kind === 'todo') return `- [${b.checked ? 'x' : ' '}] ${b.text}`;
        if (b.kind === 'bullets') return `- ${b.text}`;
        if (b.kind === 'callout') return `> ${b.text}`;
        if (b.kind === 'divider') return '---';
        return b.text;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="space-y-5">
    <AskWiki ops={ops} />
    <div className="ops-grid-sidebar">
      <aside className="ops-card glass space-y-3">
        <h3>Wiki spaces</h3>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="ops-chip" aria-pressed={space === 'all'} onClick={() => setSpace('all')}>All</button>
          {SPACES.map((sp) => (
            <button key={sp.id} type="button" className="ops-chip" aria-pressed={space === sp.id} onClick={() => setSpace(sp.id)}>
              {sp.label}
            </button>
          ))}
        </div>
        <div className="ops-sidebar-list">
          {pages.map((p) => (
            <button key={p.id} type="button" className="ops-sidebar-item" aria-pressed={active?.id === p.id} onClick={() => setPageId(p.id)}>
              <span className="truncate">{p.title}</span>
            </button>
          ))}
        </div>
        <form onSubmit={createPage} className="space-y-2 border-t border-black/10 pt-3">
          <input className="ops-input w-full" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="New wiki page title" aria-label="New wiki page title" />
          <button type="submit" className="ops-btn is-sm is-primary w-full" disabled={!newTitle.trim()}>
            <Plus size={13} strokeWidth={1.5} aria-hidden="true" /> New page
          </button>
        </form>
      </aside>

      <section className="ops-card glass space-y-4">
        {active ? (
          <>
            <div className="ops-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h3>{active.title}</h3>
                <p>{SPACES.find((s) => s.id === active.space)?.label} · Updated {active.updatedAt}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="ops-btn is-sm"
                  onClick={() => opsStore.update((s) => ({
                    ...s,
                    wikiPages: s.wikiPages.map((p) => (p.id === active.id ? { ...p, locked: !p.locked } : p)),
                  }))}
                >
                  {active.locked ? <Unlock size={13} strokeWidth={1.5} aria-hidden="true" /> : <Lock size={13} strokeWidth={1.5} aria-hidden="true" />}
                  {active.locked ? 'Unlock' : 'Lock'}
                </button>
                <button type="button" className="ops-btn is-sm" onClick={exportMd}>
                  <Download size={13} strokeWidth={1.5} aria-hidden="true" /> Markdown
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {active.blocks.map((b, idx) => (
                <div key={b.id} className="ops-wiki-block">
                  <div className="flex-1 min-w-0">
                    {b.kind === 'h2' && <h4 className="pt-2 text-[17px] font-semibold tracking-tight">{b.text}</h4>}
                    {b.kind === 'p' && <p className="text-[14px] leading-relaxed text-[#3a3a3c]">{b.text}</p>}
                    {b.kind === 'callout' && <div className="ops-wiki-callout">{b.text}</div>}
                    {b.kind === 'bullets' && <p className="pl-3 text-[14px] leading-relaxed">• {b.text}</p>}
                    {b.kind === 'divider' && <hr className="my-2 border-black/10" />}
                    {b.kind === 'todo' && (
                      <label className="flex items-center gap-2 text-[14px]">
                        <input
                          type="checkbox"
                          checked={Boolean(b.checked)}
                          disabled={active.locked}
                          onChange={(e) => opsStore.update((s) => ({
                            ...s,
                            wikiPages: s.wikiPages.map((p) => (p.id === active.id ? {
                              ...p,
                              blocks: p.blocks.map((item) => (item.id === b.id ? { ...item, checked: e.target.checked } : item)),
                            } : p)),
                          }))}
                        />
                        <span className={b.checked ? 'line-through text-[#6e6e73]' : ''}>{b.text}</span>
                      </label>
                    )}
                  </div>
                  {!active.locked && (
                    <div className="flex gap-1 shrink-0">
                      <button type="button" className="ops-btn is-sm" aria-label="Move block up" onClick={() => moveBlock(idx, -1)} disabled={idx === 0}><ArrowUp size={12} strokeWidth={1.5} /></button>
                      <button type="button" className="ops-btn is-sm" aria-label="Move block down" onClick={() => moveBlock(idx, 1)} disabled={idx === active.blocks.length - 1}><ArrowDown size={12} strokeWidth={1.5} /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {!active.locked && (
              <form onSubmit={addBlock} className="grid gap-2 border-t border-black/10 pt-3 sm:grid-cols-[140px_1fr_auto]">
                <select className="ops-select" value={newBlockKind} onChange={(e) => setNewBlockKind(e.target.value as WikiBlockKind)} aria-label="Block type">
                  <option value="p">Paragraph</option>
                  <option value="h2">Heading</option>
                  <option value="callout">Callout</option>
                  <option value="todo">To-do item</option>
                  <option value="bullets">Bullet</option>
                </select>
                <input className="ops-input" value={newBlockText} onChange={(e) => setNewBlockText(e.target.value)} placeholder="Add content block" aria-label="Block text" required />
                <button type="submit" className="ops-btn is-primary is-sm">Add block</button>
              </form>
            )}
          </>
        ) : (
          <p className="text-[13.5px] text-[#6e6e73]">Select or create a wiki page.</p>
        )}
      </section>
    </div>
    </div>
  );
}
