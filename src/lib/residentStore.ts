// Reactive store for hypothetical room residents, tap-to-select multi-selection,
// and seamless single-room / whole-floor / whole-building mass email & SMS outreach.
import { useMemo, useSyncExternalStore } from 'react';
import { DIR } from '../pad/data';
import { BUILDING_NAMES, type JourneyBuilding } from './journey';
import {
  buildResidentRoster,
  describeRecipientScope,
  type OutreachChannel,
  type OutreachLogEntry,
  type ResidentEdit,
  type ResidentRecord,
} from './residents';
import { opsStore, sendCommsMessage } from '../ops/store';

const EDITS_KEY = 'vv3d-resident-edits-v1';
const LOG_KEY = 'vv3d-resident-outreach-log-v1';

interface OutreachComposerContext {
  open: boolean;
  draft?: { subject: string; body: string };
  channel: OutreachChannel;
  building?: JourneyBuilding;
  floor?: number;
  roomId?: string;
}

interface ResidentStoreState {
  edits: Record<string, ResidentEdit>;
  selectedIds: string[];
  composer: OutreachComposerContext;
  log: OutreachLogEntry[];
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

let state: ResidentStoreState = {
  edits: typeof window === 'undefined' ? {} : readJson<Record<string, ResidentEdit>>(EDITS_KEY, {}),
  selectedIds: [],
  composer: { open: false, channel: 'email' },
  log: typeof window === 'undefined' ? [] : readJson<OutreachLogEntry[]>(LOG_KEY, []),
};

let cachedEditsRef: Record<string, ResidentEdit> | null = null;
let cachedRoster: ResidentRecord[] = [];

export function getResidentRoster(): ResidentRecord[] {
  if (cachedEditsRef !== state.edits) {
    cachedEditsRef = state.edits;
    cachedRoster = buildResidentRoster(DIR.units, state.edits);
  }
  return cachedRoster;
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function matchingChannelId(buildings: JourneyBuilding[], floors: number[]): string {
  const channels = opsStore.get().channels;
  if (buildings.length === 1 && floors.length === 1) {
    const exact = channels.find((c) => c.building === buildings[0] && c.floor === floors[0]);
    if (exact) return exact.id;
  }
  if (buildings.length === 1) {
    const byBld = channels.find((c) => c.building === buildings[0] && !c.floor);
    if (byBld) return byBld.id;
  }
  return channels.find((c) => c.group === 'broadcast')?.id ?? channels[0]?.id ?? 'ch-all';
}

export const residentStore = {
  get: () => state,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  toggleResident(id: string) {
    const exists = state.selectedIds.includes(id);
    const selectedIds = exists ? state.selectedIds.filter((x) => x !== id) : [...state.selectedIds, id];
    state = { ...state, selectedIds };
    emit();
  },

  /** Toggle or replace a group of resident IDs (e.g. a room, a floor, or an entire building). */
  toggleGroup(ids: string[]) {
    if (!ids.length) return;
    const set = new Set(state.selectedIds);
    const allSelected = ids.every((id) => set.has(id));
    if (allSelected) {
      const remove = new Set(ids);
      state = { ...state, selectedIds: state.selectedIds.filter((id) => !remove.has(id)) };
    } else {
      const merged = [...state.selectedIds];
      for (const id of ids) if (!set.has(id)) merged.push(id);
      state = { ...state, selectedIds: merged };
    }
    emit();
  },

  setSelection(ids: string[]) {
    state = { ...state, selectedIds: [...new Set(ids)] };
    emit();
  },

  clearSelection() {
    if (!state.selectedIds.length) return;
    state = { ...state, selectedIds: [] };
    emit();
  },

  openComposer(
    channel: OutreachChannel,
    opts?: { draft?: OutreachComposerContext['draft']; seedIds?: string[]; replace?: boolean; building?: JourneyBuilding; floor?: number; roomId?: string },
  ) {
    let selectedIds = state.selectedIds;
    if (opts?.seedIds?.length) {
      selectedIds = opts.replace || !selectedIds.length
        ? [...new Set(opts.seedIds)]
        : [...new Set([...selectedIds, ...opts.seedIds])];
    }
    state = {
      ...state,
      selectedIds,
      composer: {
        open: true,
        channel,
        draft: opts?.draft,
        building: opts?.building,
        floor: opts?.floor,
        roomId: opts?.roomId,
      },
    };
    emit();
  },

  closeComposer() {
    if (!state.composer.open) return;
    state = { ...state, composer: { ...state.composer, open: false } };
    emit();
  },

  setComposerChannel(channel: OutreachChannel) {
    state = { ...state, composer: { ...state.composer, channel } };
    emit();
  },

  updateResident(id: string, patch: ResidentEdit) {
    const nextEdits = { ...state.edits, [id]: { ...state.edits[id], ...patch } };
    writeJson(EDITS_KEY, nextEdits);
    state = { ...state, edits: nextEdits };
    emit();
  },

  resetEdits() {
    try { localStorage.removeItem(EDITS_KEY); } catch { /* ignore */ }
    state = { ...state, edits: {} };
    emit();
  },

  sendOutreach(payload: { channel: OutreachChannel; subject: string; body: string; recipients: ResidentRecord[] }): OutreachLogEntry {
    const all = getResidentRoster();
    const scope = describeRecipientScope(payload.recipients, all);
    const entry: OutreachLogEntry = {
      id: `out-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      channel: payload.channel,
      scopeLabel: scope.label,
      recipientCount: payload.recipients.length,
      roomCount: scope.roomCount,
      subject: payload.subject.trim() || (payload.channel === 'email' ? `Victory Village update — ${scope.label}` : 'SMS group broadcast'),
      body: payload.body.trim(),
      sampleRecipients: payload.recipients.slice(0, 4).map((r) => `${r.name} (${BUILDING_NAMES[r.building]} ${r.roomNumber})`),
      createdAt: new Date().toISOString().slice(0, 16),
    };
    const nextLog = [entry, ...state.log].slice(0, 25);
    writeJson(LOG_KEY, nextLog);
    state = { ...state, log: nextLog };
    emit();

    // Mirror broadcast notice into Operations Teamchat so staff see the outreach audit trail.
    const chId = matchingChannelId(scope.buildings, scope.floors);
    const tag = payload.channel === 'email' ? 'Mass Email' : 'Mass SMS Group';
    opsStore.update((s) => sendCommsMessage(s, {
      channelId: chId,
      author: 'Angela Morales',
      role: 'Community Director',
      body: `[${tag} · ${scope.label} · ${payload.recipients.length} resident${payload.recipients.length === 1 ? '' : 's'}] ${payload.channel === 'email' && entry.subject ? `${entry.subject} — ` : ''}${entry.body}`,
      ...(scope.rooms.length === 1 ? { roomRef: scope.rooms[0] } : {}),
      audienceTags: ['Floor Students', tag],
    }));

    return entry;
  },
};

export function useResidentOutreach() {
  const snap = useSyncExternalStore(residentStore.subscribe, residentStore.get, residentStore.get);
  const roster = useMemo(() => buildResidentRoster(DIR.units, snap.edits), [snap.edits]);
  const selectedSet = useMemo(() => new Set(snap.selectedIds), [snap.selectedIds]);
  const selectedResidents = useMemo(() => roster.filter((r) => selectedSet.has(r.id)), [roster, selectedSet]);
  return {
    ...snap,
    roster,
    selectedSet,
    selectedResidents,
  };
}
