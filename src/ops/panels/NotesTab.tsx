// Notes: notebooks -> colored sections -> pages with tagged note cards and 1-click "Send to Directory Pad".
import { useState } from 'react';
import { Check, Pin, Plus } from 'lucide-react';
import { padStore } from '../../pad/store';
import { opsId } from '../formula';
import { opsStore } from '../store';
import type { NoteTag, OpsState } from '../types';

const TAGS: Array<{ id: NoteTag; label: string }> = [
  { id: 'todo', label: 'To-do' },
  { id: 'important', label: 'Important' },
  { id: 'field-check', label: 'Field check' },
  { id: 'question', label: 'Question' },
];

export function NotesTab({ ops, query }: { ops: OpsState; query: string }) {
  const [sectionId, setSectionId] = useState(ops.noteSections[0]?.id ?? '');
  const [pageId, setPageId] = useState(ops.notePages[0]?.id ?? '');
  const [tagFilter, setTagFilter] = useState<'all' | NoteTag>('all');
  const [cardTitle, setCardTitle] = useState('');
  const [cardBody, setCardBody] = useState('');
  const [cardRoom, setCardRoom] = useState('');
  const [cardTag, setCardTag] = useState<NoteTag>('todo');
  const [padMsg, setPadMsg] = useState('');

  const sectionPages = ops.notePages.filter((p) => p.sectionId === sectionId);
  const page = sectionPages.find((p) => p.id === pageId) ?? sectionPages[0] ?? ops.notePages[0];
  const q = query.trim().toLowerCase();

  const cards = (page?.cards ?? []).filter((c) => {
    if (tagFilter !== 'all' && !c.tags.includes(tagFilter)) return false;
    if (!q) return true;
    return `${c.title} ${c.body} ${c.roomRef ?? ''}`.toLowerCase().includes(q);
  });

  const addCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!page || !cardTitle.trim()) return;
    opsStore.update((s) => ({
      ...s,
      notePages: s.notePages.map((p) => (p.id === page.id ? {
        ...p,
        cards: [{
          id: opsId('nc'),
          title: cardTitle.trim(),
          body: cardBody.trim(),
          tags: [cardTag],
          done: false,
          ...(cardRoom.trim() ? { roomRef: cardRoom.trim() } : {}),
          updatedAt: new Date().toISOString().slice(0, 10),
        }, ...p.cards],
      } : p)),
    }));
    setCardTitle('');
    setCardBody('');
    setCardRoom('');
  };

  const toggleDone = (cardId: string) => {
    if (!page) return;
    opsStore.update((s) => ({
      ...s,
      notePages: s.notePages.map((p) => (p.id === page.id ? {
        ...p,
        cards: p.cards.map((c) => (c.id === cardId ? { ...c, done: !c.done } : c)),
      } : p)),
    }));
  };

  const sendToPad = (title: string, body: string) => {
    const ok = padStore.putOnPad({ kind: 'note', text: `${title}\n${body}`.trim(), link: null });
    setPadMsg(ok ? `Pinned "${title}" to the Directory Pad.` : 'Directory Pad is full (9 panels). Close one to pin a note.');
    window.setTimeout(() => setPadMsg(''), 3000);
  };

  return (
    <div className="ops-grid-sidebar">
      <aside className="ops-card glass space-y-3">
        <h3>Notebooks</h3>
        <div className="ops-sidebar-list">
          {ops.noteSections.map((sec) => (
            <div key={sec.id}>
              <p className="ops-sidebar-group inline-flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: sec.color }} aria-hidden="true" />
                {sec.name}
              </p>
              {ops.notePages.filter((p) => p.sectionId === sec.id).map((pg) => (
                <button
                  key={pg.id}
                  type="button"
                  className="ops-sidebar-item"
                  aria-pressed={page?.id === pg.id}
                  onClick={() => { setSectionId(sec.id); setPageId(pg.id); }}
                >
                  <span className="truncate">{pg.title}</span>
                  <small className="tabular-nums text-[12px] text-[#6e6e73]">{pg.cards.length}</small>
                </button>
              ))}
            </div>
          ))}
        </div>
      </aside>

      <section className="ops-card glass space-y-4">
        <div className="ops-card-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>{page?.title ?? 'Notes'}</h3>
            <p>{page?.date} · {cards.length} note cards</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="ops-chip" aria-pressed={tagFilter === 'all'} onClick={() => setTagFilter('all')}>All</button>
            {TAGS.map((t) => (
              <button key={t.id} type="button" className="ops-chip" aria-pressed={tagFilter === t.id} onClick={() => setTagFilter(t.id)}>{t.label}</button>
            ))}
          </div>
        </div>

        {padMsg && <p className="ops-badge is-purple" role="status">{padMsg}</p>}

        <form onSubmit={addCard} className="grid gap-2 rounded-2xl border border-black/10 bg-white/85 p-3 sm:grid-cols-[1fr_110px_130px]">
          <input className="ops-input" value={cardTitle} onChange={(e) => setCardTitle(e.target.value)} placeholder="Note heading" aria-label="Note heading" required />
          <input className="ops-input" value={cardRoom} onChange={(e) => setCardRoom(e.target.value)} placeholder="Room (opt)" aria-label="Room reference" />
          <select className="ops-select" value={cardTag} onChange={(e) => setCardTag(e.target.value as NoteTag)} aria-label="Note tag">
            {TAGS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <textarea className="ops-textarea sm:col-span-3" value={cardBody} onChange={(e) => setCardBody(e.target.value)} placeholder="Field observations, meeting follow-ups, reminders..." aria-label="Note body" />
          <div className="sm:col-span-3">
            <button type="submit" className="ops-btn is-primary is-sm">
              <Plus size={13} strokeWidth={1.5} aria-hidden="true" /> Add note card
            </button>
          </div>
        </form>

        <div className="ops-notes-grid">
          {cards.map((c) => (
            <article key={c.id} className="ops-note-card">
              <div className="flex items-start justify-between gap-2">
                <h4 className={`font-semibold text-[14.5px]${c.done ? ' line-through text-[#6e6e73]' : ''}`}>{c.title}</h4>
                <button type="button" className="ops-btn is-sm" aria-label={`Mark ${c.title} done`} onClick={() => toggleDone(c.id)}>
                  <Check size={13} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
              {c.body && <p className="text-[13.5px] leading-relaxed text-[#3a3a3c]">{c.body}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2">
                {c.tags.map((t) => <span key={t} className={`ops-badge ${t === 'important' ? 'is-red' : t === 'field-check' ? 'is-orange' : ''}`}>{t}</span>)}
                {c.roomRef && <span className="ops-badge is-blue">Room {c.roomRef}</span>}
                <button type="button" className="ml-auto ops-btn is-sm" onClick={() => sendToPad(c.title, c.body)}>
                  <Pin size={12} strokeWidth={1.5} aria-hidden="true" /> Pad
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
