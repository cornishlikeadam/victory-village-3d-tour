// Surveys: question builder, student preview responder, live results, and 1-click Teamchat broadcast.
import { useState } from 'react';
import { BarChart3, Plus, Send } from 'lucide-react';
import { opsId } from '../formula';
import { addSurvey, opsStore, shareSurveyToChannel, submitSurveyResponse } from '../store';
import type { OpsState, SurveyQuestionType } from '../types';

export function SurveysTab({ ops, initialSurveyId, onSentToChat }: { ops: OpsState; initialSurveyId?: string; onSentToChat?: () => void }) {
  const [selectedId, setSelectedId] = useState(initialSurveyId || ops.surveys[0]?.id || '');
  const [mode, setMode] = useState<'results' | 'take' | 'build'>('results');
  const [targetCh, setTargetCh] = useState(ops.channels[4]?.id ?? ops.channels[0]?.id ?? 'ch-ra');
  const [sentNote, setSentNote] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qType, setQType] = useState<SurveyQuestionType>('rating');
  const [answers, setAnswers] = useState<Record<string, string | number | string[]>>({});
  const [floorLabel, setFloorLabel] = useState('Surf 3');

  const survey = ops.surveys.find((s) => s.id === selectedId) ?? ops.surveys[0];

  const createSurvey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    opsStore.update((s) => addSurvey(s, {
      title: newTitle.trim(),
      description: newDesc.trim() || 'Student service check-in for Victory Village.',
      targetChannelId: targetCh,
      published: false,
      questions: [{ id: opsId('q'), type: 'rating', prompt: 'How would you rate this service overall?', required: true }],
    }));
    setNewTitle('');
    setNewDesc('');
    setSentNote('Survey created.');
  };

  const addQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!survey || !qPrompt.trim()) return;
    opsStore.update((s) => ({
      ...s,
      surveys: s.surveys.map((sv) => (sv.id === survey.id ? {
        ...sv,
        questions: [...sv.questions, {
          id: opsId('q'),
          type: qType,
          prompt: qPrompt.trim(),
          required: false,
          ...(qType === 'single' || qType === 'multi' ? { options: ['HVAC', 'Plumbing', 'Lighting', 'Other'] } : {}),
        }],
      } : sv)),
    }));
    setQPrompt('');
  };

  const submitResponse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!survey) return;
    opsStore.update((s) => submitSurveyResponse(s, survey.id, {
      respondentLabel: `Student ${survey.responses.length + 1}`,
      floorLabel,
      answers,
    }));
    setAnswers({});
    setMode('results');
    setSentNote('Response recorded.');
  };

  const broadcast = () => {
    if (!survey) return;
    opsStore.update((s) => shareSurveyToChannel(s, survey.id, targetCh));
    const chName = ops.channels.find((c) => c.id === targetCh)?.name ?? 'Teamchat';
    setSentNote(`Sent "${survey.title}" to ${chName}.`);
  };

  return (
    <div className="ops-grid-sidebar">
      <aside className="ops-card glass space-y-3">
        <div className="ops-card-head" style={{ marginBottom: 4 }}>
          <h3>Surveys</h3>
        </div>
        <div className="ops-sidebar-list">
          {ops.surveys.map((sv) => (
            <button
              key={sv.id}
              type="button"
              className="ops-sidebar-item"
              aria-pressed={survey?.id === sv.id}
              onClick={() => setSelectedId(sv.id)}
            >
              <span className="truncate">{sv.title}</span>
              <small className="tabular-nums text-[12px] text-[#6e6e73]">{sv.responses.length}</small>
            </button>
          ))}
        </div>
        <form onSubmit={createSurvey} className="space-y-2 border-t border-black/10 pt-3">
          <input className="ops-input w-full" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="New survey title" aria-label="New survey title" />
          <input className="ops-input w-full" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Short description" aria-label="Short description" />
          <button type="submit" className="ops-btn is-sm is-primary w-full" disabled={!newTitle.trim()}>
            <Plus size={13} strokeWidth={1.5} aria-hidden="true" /> Create survey
          </button>
        </form>
      </aside>

      <section className="ops-card glass space-y-4">
        {survey ? (
          <>
            <div className="ops-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h3>{survey.title}</h3>
                <p>{survey.description}</p>
              </div>
              <div className="ops-seg" role="group" aria-label="Survey mode">
                <button type="button" aria-pressed={mode === 'results'} onClick={() => setMode('results')}>Results ({survey.responses.length})</button>
                <button type="button" aria-pressed={mode === 'take'} onClick={() => setMode('take')}>Preview & answer</button>
                <button type="button" aria-pressed={mode === 'build'} onClick={() => setMode('build')}>Builder</button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-black/10 bg-white/80 p-3">
              <span className="text-[13px] font-medium">Send via Teamchat:</span>
              <select className="ops-select" value={targetCh} onChange={(e) => setTargetCh(e.target.value)} aria-label="Channel to send survey to">
                {ops.channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.name} ({ch.audienceLabel})</option>)}
              </select>
              <button type="button" className="ops-btn is-primary is-sm" onClick={broadcast}>
                <Send size={13} strokeWidth={1.5} aria-hidden="true" /> Broadcast survey
              </button>
              {onSentToChat && (
                <button type="button" className="ops-btn is-sm" onClick={onSentToChat}>View in chat</button>
              )}
              {sentNote && <span className="ops-badge is-green" role="status">{sentNote}</span>}
            </div>

            {mode === 'results' && (
              <div className="space-y-4">
                {survey.questions.map((q) => {
                  if (q.type === 'rating' || q.type === 'nps') {
                    const nums = survey.responses.map((r) => Number(r.answers[q.id])).filter((n) => Number.isFinite(n));
                    const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
                    const max = q.type === 'rating' ? 5 : 10;
                    return (
                      <div key={q.id} className="rounded-2xl border border-black/10 bg-white/85 p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-semibold text-[14px]">{q.prompt}</h4>
                          <span className="ops-badge is-blue tabular-nums"><BarChart3 size={12} strokeWidth={1.5} aria-hidden="true" /> {avg.toFixed(1)} / {max}</span>
                        </div>
                        <div className="ops-bar-row">
                          <span>Average score</span>
                          <span className="ops-bar-track"><i style={{ width: `${Math.min(100, (avg / max) * 100)}%` }} /></span>
                          <span className="tabular-nums text-right">{nums.length}</span>
                        </div>
                      </div>
                    );
                  }
                  if (q.type === 'single' || q.type === 'multi') {
                    return (
                      <div key={q.id} className="rounded-2xl border border-black/10 bg-white/85 p-4 space-y-2">
                        <h4 className="font-semibold text-[14px]">{q.prompt}</h4>
                        {(q.options ?? []).map((opt) => {
                          const count = survey.responses.filter((r) => {
                            const ans = r.answers[q.id];
                            return Array.isArray(ans) ? ans.includes(opt) : ans === opt;
                          }).length;
                          const pct = survey.responses.length ? (count / survey.responses.length) * 100 : 0;
                          return (
                            <div key={opt} className="ops-bar-row">
                              <span>{opt}</span>
                              <span className="ops-bar-track"><i style={{ width: `${pct}%` }} /></span>
                              <span className="tabular-nums text-right">{count}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }
                  return (
                    <div key={q.id} className="rounded-2xl border border-black/10 bg-white/85 p-4 space-y-2">
                      <h4 className="font-semibold text-[14px]">{q.prompt}</h4>
                      <ul className="space-y-1.5 text-[13.5px] text-[#515154]">
                        {survey.responses.map((r) => r.answers[q.id] ? (
                          <li key={r.id} className="rounded-xl bg-black/[0.035] px-3 py-2">
                            <strong className="text-[#1d1d1f]">{r.floorLabel ?? r.respondentLabel}:</strong> {String(r.answers[q.id])}
                          </li>
                        ) : null)}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}

            {mode === 'take' && (
              <form onSubmit={submitResponse} className="space-y-3">
                <label className="flex flex-col gap-1 text-[13px] font-medium">
                  Your building and floor
                  <input className="ops-input max-w-[200px]" value={floorLabel} onChange={(e) => setFloorLabel(e.target.value)} />
                </label>
                {survey.questions.map((q) => (
                  <div key={q.id} className="rounded-2xl border border-black/10 bg-white/85 p-4 space-y-2">
                    <p className="font-medium text-[14px]">{q.prompt}</p>
                    {(q.type === 'rating' || q.type === 'nps') && (
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from({ length: q.type === 'rating' ? 5 : 11 }, (_, i) => q.type === 'rating' ? i + 1 : i).map((val) => (
                          <button
                            key={val}
                            type="button"
                            className="ops-chip"
                            aria-pressed={answers[q.id] === val}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: val }))}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    )}
                    {q.type === 'single' && (
                      <div className="flex flex-wrap gap-1.5">
                        {(q.options ?? []).map((opt) => (
                          <button key={opt} type="button" className="ops-chip" aria-pressed={answers[q.id] === opt} onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}>
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                    {q.type === 'multi' && (
                      <div className="flex flex-wrap gap-1.5">
                        {(q.options ?? []).map((opt) => {
                          const cur = Array.isArray(answers[q.id]) ? (answers[q.id] as string[]) : [];
                          const on = cur.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              className="ops-chip"
                              aria-pressed={on}
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: on ? cur.filter((x) => x !== opt) : [...cur, opt] }))}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {q.type === 'text' && (
                      <textarea className="ops-textarea" value={String(answers[q.id] ?? '')} onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))} placeholder="Write feedback..." />
                    )}
                  </div>
                ))}
                <button type="submit" className="ops-btn is-primary">Submit response</button>
              </form>
            )}

            {mode === 'build' && (
              <div className="space-y-3">
                {survey.questions.map((q, idx) => (
                  <div key={q.id} className="flex items-center justify-between gap-2 rounded-2xl border border-black/10 bg-white/85 px-4 py-3 text-[13.5px]">
                    <span><strong>{idx + 1}.</strong> {q.prompt}</span>
                    <span className="ops-badge">{q.type}</span>
                  </div>
                ))}
                <form onSubmit={addQuestion} className="grid gap-2 sm:grid-cols-[1fr_160px_auto]">
                  <input className="ops-input" value={qPrompt} onChange={(e) => setQPrompt(e.target.value)} placeholder="Add question prompt" aria-label="Question prompt" required />
                  <select className="ops-select" value={qType} onChange={(e) => setQType(e.target.value as SurveyQuestionType)} aria-label="Question type">
                    <option value="rating">Rating 1–5</option>
                    <option value="nps">Score 0–10</option>
                    <option value="single">Single choice</option>
                    <option value="multi">Multi-select</option>
                    <option value="text">Written response</option>
                  </select>
                  <button type="submit" className="ops-btn is-primary is-sm">Add question</button>
                </form>
              </div>
            )}
          </>
        ) : (
          <p className="text-[13.5px] text-[#6e6e73]">Select or create a survey.</p>
        )}
      </section>
    </div>
  );
}
