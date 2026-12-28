// Contacts: maintenance, vendors, Community Director, SCADhome mentors, RAs & OAs.
// Supports drag-to-assign onto projects, one-tap assignment, and vCard 3.0 (.vcf) import/export.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Mail, MessageSquare, Phone, Plus, Star, Upload, UserPlus } from 'lucide-react';
import { contactsToVcf, vcfToContacts } from '../formula';
import { addContact, assignContactToProject, opsStore } from '../store';
import type { ContactRecord, ContactRole, OpsState } from '../types';
import { BUILDING_NAMES, type JourneyBuilding } from '../../lib/journey';
import { filterResidents } from '../../lib/residents';
import { residentStore, useResidentOutreach } from '../../lib/residentStore';
import { DIR } from '../../pad/data';

const ROLE_GROUPS = [
  { id: 'all', label: 'Staff & vendors' },
  { id: 'residents', label: 'Residents (295 rooms)' },
  { id: 'maint', label: 'Maintenance & vendors' },
  { id: 'leadership', label: 'Community Director' },
  { id: 'mentors', label: 'SCADhome mentors' },
  { id: 'students', label: 'RAs & OAs' },
  { id: 'fav', label: 'Favorites' },
] as const;

export function ContactsTab({ ops, query }: { ops: OpsState; query: string }) {
  const [group, setGroup] = useState<(typeof ROLE_GROUPS)[number]['id']>(() =>
    typeof window !== 'undefined' && window.location.hash.includes('residents=1') ? 'residents' : 'all');
  const [resBuilding, setResBuilding] = useState<'all' | JourneyBuilding>('all');
  const [resFloor, setResFloor] = useState<'all' | number>('all');
  const [resLimit, setResLimit] = useState(60);
  const { roster, selectedSet, selectedResidents } = useResidentOutreach();

  useEffect(() => {
    const sync = () => {
      if (window.location.hash.includes('residents=1')) setGroup('residents');
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [selectedId, setSelectedId] = useState(ops.contacts[0]?.id ?? '');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<ContactRole>('Maintenance Lead');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [dropProj, setDropProj] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => ops.contacts.filter((c) => {
    if (group === 'maint' && !/Maintenance|Vendor|Housekeeping|Security/.test(c.role)) return false;
    if (group === 'leadership' && c.role !== 'Community Director') return false;
    if (group === 'mentors' && c.role !== 'SCADhome Mentor') return false;
    if (group === 'students' && !/Resident Assistant|Office Assistant/.test(c.role)) return false;
    if (group === 'fav' && !c.favorite) return false;
    if (!q) return true;
    return `${c.name} ${c.role} ${c.building} ${c.phone} ${c.email} ${c.tags.join(' ')}`.toLowerCase().includes(q);
  }), [ops.contacts, group, q]);

  const selected = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    opsStore.update((s) => addContact(s, {
      name: name.trim(),
      role,
      building: 'all',
      phone: phone.trim(),
      email: email.trim(),
      onCall: false,
      favorite: false,
      tags: [],
      notes: '',
    }));
    setName('');
    setPhone('');
    setEmail('');
    setAdding(false);
  };

  const exportVcf = () => {
    const list: ContactRecord[] = group === 'residents'
      ? (selectedResidents.length ? selectedResidents : filteredResidents).map((r) => ({
          id: r.id,
          name: r.name,
          role: 'Resident Assistant',
          building: r.building,
          phone: r.phone,
          email: r.email,
          onCall: false,
          favorite: false,
          tags: [r.roomNumber, r.bedLabel],
          notes: `Hypothetical resident · ${BUILDING_NAMES[r.building]} ${r.roomNumber} (${r.bedLabel})`,
        }))
      : ops.contacts;
    const blob = new Blob([contactsToVcf(list)], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = group === 'residents' ? 'victory-village-residents-sample.vcf' : 'victory-village-contacts.vcf';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const filteredResidents = useMemo(
    () => filterResidents(roster, { building: resBuilding, floor: resFloor, query }),
    [roster, resBuilding, resFloor, query],
  );
  const floorOptions = resBuilding === 'all' ? [1, 2, 3, 4, 5] : DIR.floors[resBuilding];
  const shownResidentIds = useMemo(() => filteredResidents.map((r) => r.id), [filteredResidents]);
  const allShownSelected = shownResidentIds.length > 0 && shownResidentIds.every((id) => selectedSet.has(id));

  const importVcf = async (file: File) => {
    const incoming = vcfToContacts(await file.text());
    if (!incoming.length) {
      setNotice('No contacts found in that vCard file.');
      return;
    }
    opsStore.update((s) => incoming.reduce((acc, item) => addContact(acc, item), s));
    setNotice(`Imported ${incoming.length} contact${incoming.length === 1 ? '' : 's'}.`);
  };

  return (
    <div className="space-y-4">
      <div className="ops-card glass">
        <div className="ops-card-head">
          <div>
            <h3>Property directory</h3>
            <p>Drag any contact onto a project chip below (or on the Directory Pad) to assign them.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".vcf,text/vcard"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importVcf(f); e.target.value = ''; }}
            />
            <button type="button" className="ops-btn is-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={14} strokeWidth={1.5} aria-hidden="true" /> Import .vcf
            </button>
            <button type="button" className="ops-btn is-sm" onClick={exportVcf}>
              <Download size={14} strokeWidth={1.5} aria-hidden="true" /> Export .vcf
            </button>
            <button type="button" className="ops-btn is-sm is-primary" onClick={() => setAdding((v) => !v)}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> Add contact
            </button>
          </div>
        </div>

        {notice && <p className="mb-3 ops-badge is-green" role="status">{notice}</p>}

        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter contacts">
          {ROLE_GROUPS.map((g) => (
            <button key={g.id} type="button" className="ops-chip" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
              {g.label}
            </button>
          ))}
        </div>

        {ops.projects.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] font-medium text-[#515154]">Drop onto project:</span>
            {ops.projects.map((p) => (
              <div
                key={p.id}
                className={`ops-dropzone${dropProj === p.id ? ' is-over' : ''}`}
                style={{ padding: '6px 12px' }}
                onDragOver={(e) => { e.preventDefault(); setDropProj(p.id); }}
                onDragLeave={() => setDropProj(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropProj(null);
                  const cid = e.dataTransfer.getData('application/x-vv-contact') || ops.draggedContactId;
                  if (cid) {
                    opsStore.update((s) => assignContactToProject(s, p.id, cid));
                    const hit = ops.contacts.find((c) => c.id === cid);
                    setNotice(`Assigned ${hit?.name ?? 'contact'} to ${p.name}.`);
                    opsStore.setDraggedContact(null);
                  }
                }}
              >
                <span className="text-[12.5px] font-medium">{p.name}</span>
                <span className="ops-badge">{p.contactIds.length}</span>
              </div>
            ))}
          </div>
        )}

        {adding && (
          <form onSubmit={submit} className="mb-4 grid gap-2 rounded-2xl border border-black/10 bg-white/85 p-3 sm:grid-cols-4">
            <input className="ops-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" aria-label="Full name" required />
            <select className="ops-select" value={role} onChange={(e) => setRole(e.target.value as ContactRole)} aria-label="Role">
              <option>Maintenance Lead</option>
              <option>HVAC Vendor</option>
              <option>Plumbing Vendor</option>
              <option>Electrical Vendor</option>
              <option>Housekeeping</option>
              <option>Community Director</option>
              <option>SCADhome Mentor</option>
              <option>Resident Assistant</option>
              <option>Office Assistant</option>
              <option>SCAD Security</option>
            </select>
            <input className="ops-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" aria-label="Phone" />
            <input className="ops-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" />
            <div className="flex gap-2 sm:col-span-4">
              <button type="submit" className="ops-btn is-primary is-sm">Save contact</button>
              <button type="button" className="ops-btn is-sm" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          </form>
        )}

        {group === 'residents' ? (
          <div className="space-y-3" data-testid="ops-residents-directory">
            <div className="rounded-2xl border border-black/10 bg-white/80 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[13px] text-[#3a3a3c]">
                  <strong>Hypothetical resident roster</strong> · {filteredResidents.length} of {roster.length} beds shown. Tap names or select a floor/building to send a mass email or mass text group.
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className="ops-btn is-sm"
                    aria-pressed={allShownSelected}
                    onClick={() => residentStore.toggleGroup(shownResidentIds)}
                    data-testid="ops-select-shown-residents"
                  >
                    <Check size={13} strokeWidth={2} aria-hidden="true" />
                    {allShownSelected ? `Unselect shown (${shownResidentIds.length})` : `Select shown (${shownResidentIds.length})`}
                  </button>
                  <button
                    type="button"
                    className="ops-btn is-sm is-primary"
                    onClick={() => residentStore.openComposer('email', {
                      seedIds: selectedResidents.length ? undefined : shownResidentIds,
                      building: resBuilding === 'all' ? undefined : resBuilding,
                      floor: resFloor === 'all' ? undefined : resFloor,
                    })}
                    data-testid="ops-mass-email-btn"
                  >
                    <Mail size={13} strokeWidth={1.6} aria-hidden="true" />
                    Mass Email ({selectedResidents.length || shownResidentIds.length})
                  </button>
                  <button
                    type="button"
                    className="ops-btn is-sm"
                    onClick={() => residentStore.openComposer('sms', {
                      seedIds: selectedResidents.length ? undefined : shownResidentIds,
                      building: resBuilding === 'all' ? undefined : resBuilding,
                      floor: resFloor === 'all' ? undefined : resFloor,
                    })}
                    data-testid="ops-mass-sms-btn"
                  >
                    <MessageSquare size={13} strokeWidth={1.6} aria-hidden="true" />
                    Mass Text ({selectedResidents.length || shownResidentIds.length})
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter residents by building">
                {(['all', 'sand', 'sail', 'surf'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    className="ops-chip"
                    aria-pressed={resBuilding === b}
                    onClick={() => { setResBuilding(b); setResFloor('all'); setResLimit(60); }}
                  >
                    {b === 'all' ? 'All 3 buildings' : BUILDING_NAMES[b]}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter residents by floor">
                <button type="button" className="ops-chip" aria-pressed={resFloor === 'all'} onClick={() => { setResFloor('all'); setResLimit(60); }}>
                  All floors
                </button>
                {floorOptions.map((f) => (
                  <button key={f} type="button" className="ops-chip" aria-pressed={resFloor === f} onClick={() => { setResFloor(f); setResLimit(60); }}>
                    Floor {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filteredResidents.slice(0, resLimit).map((r) => {
                const isSel = selectedSet.has(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    className="ops-contact-card"
                    aria-pressed={isSel}
                    onClick={() => residentStore.toggleResident(r.id)}
                  >
                    <div className="min-w-0 text-left">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[13.5px]">{r.name}</span>
                        <span className="ops-badge">{BUILDING_NAMES[r.building]} {r.roomNumber} · {r.bedLabel}</span>
                      </div>
                      <div className="text-[12px] text-[#6e6e73]">{r.major} · {r.year}</div>
                      <div className="text-[11.5px] text-[#3a3a3c] truncate">{r.email} · {r.phone}</div>
                    </div>
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${isSel ? 'border-[#1d1d1f] bg-[#1d1d1f] text-white' : 'border-black/25 bg-white text-transparent'}`}
                      aria-hidden="true"
                    >
                      <Check size={12} strokeWidth={2.4} />
                    </span>
                  </button>
                );
              })}
            </div>
            {filteredResidents.length > resLimit && (
              <div className="flex justify-center pt-1">
                <button type="button" className="ops-btn is-sm" onClick={() => setResLimit((n) => n + 90)}>
                  Show more residents ({filteredResidents.length - resLimit} remaining)
                </button>
              </div>
            )}
            {!filteredResidents.length && <p className="py-6 text-center text-[13px] text-[#6e6e73]">No matching residents.</p>}
          </div>
        ) : (
        <div className="ops-grid-2">
          <div className="flex flex-col gap-2">
            {filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                className="ops-contact-card"
                aria-pressed={selected?.id === c.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-vv-contact', c.id);
                  opsStore.setDraggedContact(c.id);
                }}
                onDragEnd={() => opsStore.setDraggedContact(null)}
                onClick={() => setSelectedId(c.id)}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[14px] truncate">{c.name}</div>
                  <div className="text-[12.5px] text-[#6e6e73]">{c.role} · {c.building === 'all' ? 'All halls' : c.building.toUpperCase()}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {c.onCall && <span className="ops-badge is-green">On call</span>}
                  {c.favorite && <Star size={14} strokeWidth={1.5} fill="#1d1d1f" aria-label="Favorite" />}
                </div>
              </button>
            ))}
            {!filtered.length && <p className="py-6 text-center text-[13px] text-[#6e6e73]">No matching contacts.</p>}
          </div>

          <aside className="rounded-2xl border border-black/10 bg-white/85 p-4">
            {selected ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-[20px] font-semibold tracking-tight">{selected.name}</h4>
                    <p className="text-[13px] text-[#515154]">{selected.role} · {selected.building === 'all' ? 'Victory Village' : selected.building.toUpperCase()}</p>
                  </div>
                  <button
                    type="button"
                    className="ops-btn is-sm"
                    onClick={() => opsStore.update((s) => ({
                      ...s,
                      contacts: s.contacts.map((c) => (c.id === selected.id ? { ...c, favorite: !c.favorite } : c)),
                    }))}
                  >
                    <Star size={13} strokeWidth={1.5} fill={selected.favorite ? '#1d1d1f' : 'none'} aria-hidden="true" />
                    {selected.favorite ? 'Starred' : 'Star'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.phone && <a className="ops-btn is-sm" href={`tel:${selected.phone}`}><Phone size={13} strokeWidth={1.5} aria-hidden="true" /> {selected.phone}</a>}
                  {selected.email && <a className="ops-btn is-sm" href={`mailto:${selected.email}`}><Mail size={13} strokeWidth={1.5} aria-hidden="true" /> {selected.email}</a>}
                </div>
                {selected.notes && <p className="text-[13.5px] leading-relaxed text-[#515154]">{selected.notes}</p>}
                {ops.projects.length > 0 && (
                  <div className="border-t border-black/10 pt-3">
                    <p className="mb-2 text-[12.5px] font-medium text-[#515154]">Quick-assign to project</p>
                    <div className="flex flex-wrap gap-1.5">
                      {ops.projects.map((p) => {
                        const already = p.contactIds.includes(selected.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className="ops-btn is-sm"
                            disabled={already}
                            onClick={() => {
                              opsStore.update((s) => assignContactToProject(s, p.id, selected.id));
                              setNotice(`Assigned ${selected.name} to ${p.name}.`);
                            }}
                          >
                            <UserPlus size={13} strokeWidth={1.5} aria-hidden="true" />
                            {already ? `In ${p.name}` : p.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-[#6e6e73]">Select a contact to view details.</p>
            )}
          </aside>
        </div>
        )}
      </div>
    </div>
  );
}
