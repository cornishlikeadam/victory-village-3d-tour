// Projects: Kanban board, List view, quick-add parser (!high #surf @name due), milestones, and contact dropzone.
import { useMemo, useState } from 'react';
import { Check, Download, Plus, UserMinus, UserPlus } from 'lucide-react';
import { parseQuickTask } from '../formula';
import { addProject, addProjectTask, assignContactToProject, opsStore, unassignContactFromProject } from '../store';
import type { OpsState, ProjectTaskStatus } from '../types';

const COLUMNS: Array<{ id: ProjectTaskStatus; label: string }> = [
  { id: 'planned', label: 'Planned' },
  { id: 'doing', label: 'In progress' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];

export function ProjectsTab({ ops, propertyId, query }: { ops: OpsState; propertyId: string; query: string }) {
  const [selectedId, setSelectedId] = useState(ops.projects[0]?.id ?? '');
  const [view, setView] = useState<'board' | 'list'>('board');
  const [quick, setQuick] = useState('');
  const [dropOver, setDropOver] = useState(false);
  const [addingProj, setAddingProj] = useState(false);
  const [projName, setProjName] = useState('');
  const [projBrief, setProjBrief] = useState('');
  const [assignPick, setAssignPick] = useState('');

  const projects = useMemo(() => (propertyId === 'all' ? ops.projects : ops.projects.filter((p) => p.propertyId === propertyId)), [ops.projects, propertyId]);
  const project = projects.find((p) => p.id === selectedId) ?? projects[0];
  const q = query.trim().toLowerCase();

  const submitQuick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !quick.trim()) return;
    const parsed = parseQuickTask(quick, ops.contacts);
    opsStore.update((s) => addProjectTask(s, project.id, {
      title: parsed.title,
      status: 'planned',
      priority: parsed.priority,
      assigneeId: parsed.assigneeId,
      roomNumber: parsed.roomNumber,
      due: parsed.due,
      tags: parsed.tags,
      checklist: [],
    }));
    setQuick('');
  };

  const createProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    const prop = propertyId === 'all' ? ops.properties[0] : ops.properties.find((p) => p.id === propertyId) ?? ops.properties[0];
    opsStore.update((s) => addProject(s, {
      name: projName.trim(),
      propertyId: prop.id,
      building: prop.building ?? 'all',
      brief: projBrief.trim() || 'Coordinated in Victory Village Operations.',
      contactIds: [],
      milestones: [],
      tasks: [],
    }));
    setProjName('');
    setProjBrief('');
    setAddingProj(false);
  };

  const moveTask = (taskId: string, status: ProjectTaskStatus) => {
    if (!project) return;
    opsStore.update((s) => ({
      ...s,
      projects: s.projects.map((p) => (p.id === project.id ? { ...p, tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)) } : p)),
    }));
  };

  const onDropContact = (e: React.DragEvent) => {
    e.preventDefault();
    setDropOver(false);
    if (!project) return;
    const cid = e.dataTransfer.getData('application/x-vv-contact') || ops.draggedContactId;
    if (cid) {
      opsStore.update((s) => assignContactToProject(s, project.id, cid));
      opsStore.setDraggedContact(null);
    }
  };

  const exportMd = () => {
    if (!project) return;
    const lines = [
      `# ${project.name}`,
      '',
      project.brief,
      '',
      `Assigned: ${project.contactIds.map((id) => ops.contacts.find((c) => c.id === id)?.name).filter(Boolean).join(', ') || 'None'}`,
      '',
      ...COLUMNS.flatMap((col) => {
        const list = project.tasks.filter((t) => t.status === col.id);
        return [`## ${col.label} (${list.length})`, ...list.map((t) => `- [${col.id === 'done' ? 'x' : ' '}] ${t.title} (${t.priority}${t.due ? `, due ${t.due}` : ''})`), ''];
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="space-y-4">
      <section className="ops-card glass">
        <div className="ops-card-head">
          <div className="flex flex-wrap items-center gap-2">
            {projects.map((p) => (
              <button key={p.id} type="button" className="ops-chip" aria-pressed={project?.id === p.id} onClick={() => setSelectedId(p.id)}>
                {p.name}
              </button>
            ))}
            <button type="button" className="ops-btn is-sm" onClick={() => setAddingProj((v) => !v)}>
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> New project
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="ops-seg" role="group" aria-label="Project view">
              <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>Board</button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
            </div>
            {project && (
              <button type="button" className="ops-btn is-sm" onClick={exportMd}>
                <Download size={14} strokeWidth={1.5} aria-hidden="true" /> Markdown
              </button>
            )}
          </div>
        </div>

        {addingProj && (
          <form onSubmit={createProject} className="mb-4 grid gap-2 rounded-2xl border border-black/10 bg-white/85 p-3 sm:grid-cols-[1fr_1.4fr_auto]">
            <input className="ops-input" value={projName} onChange={(e) => setProjName(e.target.value)} placeholder="Project name" aria-label="Project name" required />
            <input className="ops-input" value={projBrief} onChange={(e) => setProjBrief(e.target.value)} placeholder="Short brief" aria-label="Project brief" />
            <button type="submit" className="ops-btn is-primary is-sm">Create</button>
          </form>
        )}

        {project ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-[19px] font-semibold tracking-tight">{project.name}</h3>
              <p className="mt-1 max-w-[75ch] text-[13.5px] text-[#515154]">{project.brief}</p>
            </div>

            <div
              className={`ops-dropzone${dropOver ? ' is-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDropOver(true); }}
              onDragLeave={() => setDropOver(false)}
              onDrop={onDropContact}
              aria-label="Assigned contacts dropzone"
            >
              <span className="text-[12.5px] font-medium text-[#515154] mr-1">Assigned contacts:</span>
              {project.contactIds.map((cid) => {
                const c = ops.contacts.find((item) => item.id === cid);
                if (!c) return null;
                return (
                  <span key={cid} className="ops-badge is-purple">
                    {c.name}
                    <button
                      type="button"
                      aria-label={`Remove ${c.name} from ${project.name}`}
                      onClick={() => opsStore.update((s) => unassignContactFromProject(s, project.id, cid))}
                      className="inline-flex items-center hover:opacity-70"
                    >
                      <UserMinus size={12} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </span>
                );
              })}
              {!project.contactIds.length && <span className="text-[12.5px] text-[#6e6e73]">Drag a contact here or pick below.</span>}
              <div className="ml-auto flex items-center gap-1.5">
                <select className="ops-select min-h-[32px] text-[12.5px]" value={assignPick} onChange={(e) => setAssignPick(e.target.value)} aria-label="Pick contact to assign">
                  <option value="">Assign contact…</option>
                  {ops.contacts.filter((c) => !project.contactIds.includes(c.id)).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.role})</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ops-btn is-sm"
                  disabled={!assignPick}
                  onClick={() => {
                    if (!assignPick) return;
                    opsStore.update((s) => assignContactToProject(s, project.id, assignPick));
                    setAssignPick('');
                  }}
                >
                  <UserPlus size={13} strokeWidth={1.5} aria-hidden="true" /> Assign
                </button>
              </div>
            </div>

            {project.milestones.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {project.milestones.map((ms) => (
                  <span key={ms.id} className={`ops-badge ${ms.done ? 'is-green' : ''}`}>
                    {ms.done && <Check size={12} strokeWidth={1.5} aria-hidden="true" />}
                    {ms.title} · {ms.due}
                  </span>
                ))}
              </div>
            )}

            <form onSubmit={submitQuick} className="flex flex-wrap gap-2">
              <input
                className="ops-input flex-1 min-w-[220px]"
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                placeholder="Quick add: Check Surf 3307 closet !high #surf @maya friday"
                aria-label="Quick add project task"
              />
              <button type="submit" className="ops-btn is-primary" disabled={!quick.trim()}>Add task</button>
            </form>

            {view === 'board' ? (
              <div className="ops-kanban">
                {COLUMNS.map((col) => {
                  const list = project.tasks.filter((t) => t.status === col.id && (!q || `${t.title} ${t.tags.join(' ')} ${t.roomNumber ?? ''}`.toLowerCase().includes(q)));
                  return (
                    <div key={col.id} className="ops-col">
                      <div className="ops-col-head">
                        <span>{col.label}</span>
                        <span className="tabular-nums">{list.length}</span>
                      </div>
                      {list.map((t) => {
                        const assignee = t.assigneeId ? ops.contacts.find((c) => c.id === t.assigneeId) : undefined;
                        return (
                          <article key={t.id} className="ops-task-card">
                            <div className="font-medium leading-snug">{t.title}</div>
                            <div className="flex flex-wrap gap-1">
                              <span className={`ops-badge ${t.priority === 'high' ? 'is-red' : t.priority === 'medium' ? 'is-orange' : ''}`}>{t.priority}</span>
                              {t.roomNumber && <span className="ops-badge is-blue">{t.roomNumber}</span>}
                              {t.due && <span className="ops-badge">{t.due}</span>}
                              {assignee && <span className="ops-badge is-purple">{assignee.name.split(' ')[0]}</span>}
                            </div>
                            <select
                              className="ops-select min-h-[30px] text-[12px]"
                              value={t.status}
                              onChange={(e) => moveTask(t.id, e.target.value as ProjectTaskStatus)}
                              aria-label={`Move ${t.title} column`}
                            >
                              {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                            </select>
                          </article>
                        );
                      })}
                      {!list.length && <p className="text-[12px] text-[#6e6e73]">No tasks</p>}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="ops-table-wrap">
                <table className="ops-table">
                  <thead>
                    <tr><th>Task</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th></tr>
                  </thead>
                  <tbody>
                    {project.tasks.map((t) => (
                      <tr key={t.id}>
                        <td className="font-medium">{t.title}</td>
                        <td>
                          <select className="ops-select min-h-[32px] text-[12.5px]" value={t.status} onChange={(e) => moveTask(t.id, e.target.value as ProjectTaskStatus)}>
                            {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                          </select>
                        </td>
                        <td><span className={`ops-badge ${t.priority === 'high' ? 'is-red' : t.priority === 'medium' ? 'is-orange' : ''}`}>{t.priority}</span></td>
                        <td>{ops.contacts.find((c) => c.id === t.assigneeId)?.name ?? '—'}</td>
                        <td>{t.due ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[13.5px] text-[#6e6e73]">No projects yet. Create one above.</p>
        )}
      </section>
    </div>
  );
}
