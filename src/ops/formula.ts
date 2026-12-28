// Pure, dependency-free helpers for spreadsheet formulas, CSV, durations, quick tasks, vCard 3.0, and shift overlap checks.
import type { ContactRecord, OpsPriority, ShiftRecord } from './types.ts';

export const colLabel = (index: number): string => {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
};

export const colIndex = (letters: string): number => {
  let out = 0;
  for (const ch of letters.toUpperCase()) {
    out = out * 26 + (ch.charCodeAt(0) - 64);
  }
  return out - 1;
};

export const cellRef = (col: number, row: number): string => `${colLabel(col)}${row + 1}`;

export const parseCellRef = (ref: string): { col: number; row: number } | null => {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  const row = Number(m[2]) - 1;
  const col = colIndex(m[1]);
  if (row < 0 || col < 0) return null;
  return { col, row };
};

export function expandRange(range: string): string[] {
  const parts = range.split(':');
  if (parts.length !== 2) return [range.trim().toUpperCase()];
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return [];
  const r0 = Math.min(a.row, b.row);
  const r1 = Math.max(a.row, b.row);
  const c0 = Math.min(a.col, b.col);
  const c1 = Math.max(a.col, b.col);
  const out: string[] = [];
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) out.push(cellRef(c, r));
  }
  return out;
}

const toNum = (raw: string | number): number | null => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = raw.trim().replace(/[$,%\s]/g, '').replace(/,/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

const splitArgs = (src: string): string[] => {
  const args: string[] = [];
  let depth = 0;
  let cur = '';
  let quote = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '"') quote = !quote;
    if (!quote) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if (ch === ',' && depth === 0) {
        args.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim() || src.trim()) args.push(cur.trim());
  return args;
};

const safeEvalArithmetic = (expr: string): number => {
  // Tokenize numbers, operators, and parentheses only (zero dynamic code execution).
  const tokens = expr.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens || tokens.join('') !== expr.replace(/\s+/g, '')) return Number.NaN;
  let pos = 0;
  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const rhs = parseFactor();
      val = op === '*' ? val * rhs : rhs === 0 ? Number.NaN : val / rhs;
    }
    return val;
  };
  const parseFactor = (): number => {
    if (tokens[pos] === '+') {
      pos += 1;
      return parseFactor();
    }
    if (tokens[pos] === '-') {
      pos += 1;
      return -parseFactor();
    }
    if (tokens[pos] === '(') {
      pos += 1;
      const val = parseExpr();
      if (tokens[pos] !== ')') return Number.NaN;
      pos += 1;
      return val;
    }
    const raw = tokens[pos++];
    return raw !== undefined ? Number(raw) : Number.NaN;
  };
  const result = parseExpr();
  return pos === tokens.length ? result : Number.NaN;
};

const formatResult = (value: number | string): string => {
  if (typeof value === 'string') return value;
  if (!Number.isFinite(value)) return '#ERR!';
  if (Math.abs(value - Math.round(value)) < 1e-9) return String(Math.round(value));
  return String(Math.round(value * 100) / 100);
};

export function evalCell(cellId: string, cells: Record<string, string>, visited = new Set<string>()): string {
  const key = cellId.trim().toUpperCase();
  const raw = cells[key] ?? '';
  if (!raw.startsWith('=')) return raw;
  if (visited.has(key)) return '#CYCLE!';
  const nextVisited = new Set(visited);
  nextVisited.add(key);
  return evalFormula(raw.slice(1).trim(), cells, nextVisited);
}

export function evalFormula(expr: string, cells: Record<string, string>, visited = new Set<string>()): string {
  const trimmed = expr.trim();
  if (!trimmed) return '';
  if (/^".*"$/.test(trimmed)) return trimmed.slice(1, -1);

  const fnMatch = /^([A-Z]+)\(([\s\S]*)\)$/i.exec(trimmed);
  if (fnMatch) {
    const fn = fnMatch[1].toUpperCase();
    const args = splitArgs(fnMatch[2]);

    const collectValues = (): string[] => args.flatMap((arg) => {
      if (arg.includes(':')) return expandRange(arg).map((id) => evalCell(id, cells, visited));
      if (parseCellRef(arg)) return [evalCell(arg, cells, visited)];
      return [evalFormula(arg, cells, visited)];
    });

    if (fn === 'SUM' || fn === 'AVERAGE' || fn === 'AVG' || fn === 'MIN' || fn === 'MAX' || fn === 'COUNT') {
      const values = collectValues();
      if (values.some((v) => v === '#CYCLE!')) return '#CYCLE!';
      const nums = values.map(toNum).filter((n): n is number => n !== null);
      if (fn === 'COUNT') return String(nums.length);
      if (!nums.length) return fn === 'SUM' ? '0' : '#N/A';
      if (fn === 'SUM') return formatResult(nums.reduce((a, b) => a + b, 0));
      if (fn === 'AVERAGE' || fn === 'AVG') return formatResult(nums.reduce((a, b) => a + b, 0) / nums.length);
      if (fn === 'MIN') return formatResult(Math.min(...nums));
      return formatResult(Math.max(...nums));
    }

    if (fn === 'COUNTA') {
      const values = collectValues();
      if (values.some((v) => v === '#CYCLE!')) return '#CYCLE!';
      return String(values.filter((v) => v.trim() !== '').length);
    }

    if (fn === 'ROUND') {
      if (args.length < 1) return '#ERR!';
      const val = toNum(evalFormula(args[0], cells, visited));
      const places = args[1] !== undefined ? Math.round(toNum(evalFormula(args[1], cells, visited)) ?? 0) : 0;
      if (val === null) return '#ERR!';
      const f = 10 ** Math.max(0, Math.min(6, places));
      return formatResult(Math.round(val * f) / f);
    }

    if (fn === 'IF') {
      if (args.length < 3) return '#ERR!';
      const condMatch = /^([\s\S]+?)(<=|>=|<>|!=|=|<|>)([\s\S]+)$/.exec(args[0]);
      let truthy = false;
      if (condMatch) {
        const lRaw = evalFormula(condMatch[1], cells, visited);
        const rRaw = evalFormula(condMatch[3], cells, visited);
        if (lRaw === '#CYCLE!' || rRaw === '#CYCLE!') return '#CYCLE!';
        const lNum = toNum(lRaw);
        const rNum = toNum(rRaw);
        const op = condMatch[2];
        if (lNum !== null && rNum !== null) {
          truthy = op === '=' ? lNum === rNum : op === '!=' || op === '<>' ? lNum !== rNum : op === '<' ? lNum < rNum : op === '<=' ? lNum <= rNum : op === '>' ? lNum > rNum : lNum >= rNum;
        } else {
          truthy = op === '=' ? lRaw === rRaw : op === '!=' || op === '<>' ? lRaw !== rRaw : lRaw.localeCompare(rRaw) * (op.startsWith('<') ? 1 : -1) < 0;
        }
      } else {
        const v = evalFormula(args[0], cells, visited);
        truthy = Boolean(v && v !== '0' && v.toLowerCase() !== 'false');
      }
      return evalFormula(truthy ? args[1] : args[2], cells, visited);
    }
  }

  // Pure cell reference
  if (parseCellRef(trimmed)) return evalCell(trimmed, cells, visited);

  // Replace cell refs inside arithmetic expressions
  let cycle = false;
  const substituted = trimmed.replace(/\b[A-Z]+\d+\b/gi, (token) => {
    const val = evalCell(token, cells, visited);
    if (val === '#CYCLE!') {
      cycle = true;
      return '0';
    }
    const n = toNum(val);
    return n === null ? '0' : String(n);
  });
  if (cycle) return '#CYCLE!';
  const out = safeEvalArithmetic(substituted);
  return Number.isFinite(out) ? formatResult(out) : '#ERR!';
}

export function sheetToCsv(cells: Record<string, string>, rows: number, cols: number): string {
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines: string[] = [];
  for (let r = 0; r < rows; r += 1) {
    const rowVals: string[] = [];
    for (let c = 0; c < cols; c += 1) {
      rowVals.push(esc(evalCell(cellRef(c, r), cells)));
    }
    lines.push(rowVals.join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function csvToSheet(csv: string): { cells: Record<string, string>; rows: number; cols: number } {
  const rowsArr: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i];
    if (inQuotes) {
      if (ch === '"' && csv[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csv[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((v) => v !== '')) rowsArr.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((v) => v !== '')) rowsArr.push(row);
  const cells: Record<string, string> = {};
  let maxCols = 0;
  rowsArr.forEach((rVals, r) => {
    maxCols = Math.max(maxCols, rVals.length);
    rVals.forEach((val, c) => {
      if (val !== '') cells[cellRef(c, r)] = val;
    });
  });
  return { cells, rows: Math.max(1, rowsArr.length), cols: Math.max(1, maxCols) };
}

/** Smart duration parser: "1:30" -> 90, "45m" -> 45, "1.5h" -> 90, "2h 15m" -> 135, "90" -> 90. */
export function parseDurationMinutes(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  const colon = /^(\d{1,3}):(\d{1,2})$/.exec(s);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  const combo = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|r)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/.exec(s);
  if (combo && (combo[1] || combo[2])) {
    const mins = Math.round((combo[1] ? Number(combo[1]) * 60 : 0) + (combo[2] ? Number(combo[2]) : 0));
    return mins > 0 ? mins : null;
  }
  const plain = Number(s);
  if (Number.isFinite(plain) && plain > 0) return Math.round(plain);
  return null;
}

export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export interface ParsedQuickTask {
  title: string;
  priority: OpsPriority;
  tags: string[];
  assigneeId?: string;
  roomNumber?: string;
  due?: string;
}

const DUE_WORDS = /^(today|tomorrow|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)$/i;

/** Puter-Projects-style quick-add parser: "Fix closet !high #surf @marcus friday 3307". */
export function parseQuickTask(input: string, contacts: ContactRecord[]): ParsedQuickTask {
  let priority: OpsPriority = 'medium';
  const tags: string[] = [];
  let assigneeId: string | undefined;
  let roomNumber: string | undefined;
  let due: string | undefined;
  const rest: string[] = [];

  for (const raw of input.trim().split(/\s+/)) {
    if (!raw) continue;
    const prio = /^!(high|medium|low)$/i.exec(raw);
    if (prio) {
      priority = prio[1].toLowerCase() as OpsPriority;
      continue;
    }
    const tag = /^#([\w-]+)$/.exec(raw);
    if (tag) {
      const t = tag[1].toLowerCase();
      if (!tags.includes(t)) tags.push(t);
      continue;
    }
    const mention = /^@([\w.-]+)$/.exec(raw);
    if (mention) {
      const needle = mention[1].toLowerCase();
      const hit = contacts.find((c) => c.name.toLowerCase().split(/\s+/).some((p) => p.startsWith(needle)) || c.id.toLowerCase() === needle);
      if (hit) {
        assigneeId = hit.id;
        continue;
      }
    }
    if (!due && (DUE_WORDS.test(raw) || /^\d{4}-\d{2}-\d{2}$/.test(raw))) {
      due = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
      continue;
    }
    if (!roomNumber && /^(1[1-4]|2[1-5]|3[1-5])\d{2}$/.test(raw)) {
      roomNumber = raw;
      rest.push(raw);
      continue;
    }
    rest.push(raw);
  }
  return {
    title: rest.join(' ').trim() || input.trim(),
    priority,
    tags,
    ...(assigneeId ? { assigneeId } : {}),
    ...(roomNumber ? { roomNumber } : {}),
    ...(due ? { due } : {}),
  };
}

export function contactsToVcf(contacts: ContactRecord[]): string {
  return contacts.map((c) => [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${c.name}`,
    `TITLE:${c.role}`,
    `ORG:SCAD Victory Village (${c.building === 'all' ? 'All Halls' : c.building.toUpperCase()})`,
    c.phone ? `TEL;TYPE=WORK,VOICE:${c.phone}` : '',
    c.email ? `EMAIL;TYPE=WORK:${c.email}` : '',
    c.notes ? `NOTE:${c.notes.replace(/\n/g, '\\n')}` : '',
    c.tags.length ? `CATEGORIES:${c.tags.join(',')}` : '',
    'END:VCARD',
  ].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n';
}

export function vcfToContacts(vcf: string): Omit<ContactRecord, 'id'>[] {
  const blocks = vcf.split(/BEGIN:VCARD/i).slice(1);
  const out: Omit<ContactRecord, 'id'>[] = [];
  for (const block of blocks) {
    const get = (prefix: string) => {
      const m = new RegExp(`^${prefix}(?:;[^:]*)?:(.*)$`, 'im').exec(block);
      return m ? m[1].trim() : '';
    };
    const name = get('FN');
    if (!name) continue;
    const rawRole = get('TITLE');
    const org = get('ORG').toLowerCase();
    const building: ContactRecord['building'] = org.includes('sand') ? 'sand' : org.includes('sail') ? 'sail' : org.includes('surf') ? 'surf' : 'all';
    const allowedRoles: ContactRecord['role'][] = [
      'Community Director', 'SCADhome Mentor', 'Resident Assistant', 'Office Assistant',
      'Maintenance Lead', 'HVAC Vendor', 'Plumbing Vendor', 'Electrical Vendor', 'Housekeeping', 'SCAD Security',
    ];
    const role = allowedRoles.find((r) => r.toLowerCase() === rawRole.toLowerCase()) ?? 'Maintenance Lead';
    const tags = get('CATEGORIES').split(',').map((t) => t.trim()).filter(Boolean);
    out.push({
      name,
      role,
      building,
      phone: get('TEL'),
      email: get('EMAIL'),
      onCall: tags.includes('on-call'),
      favorite: false,
      tags,
      notes: get('NOTE').replace(/\\n/g, '\n'),
    });
  }
  return out;
}

const shiftIntervals = (s: Pick<ShiftRecord, 'dayOffset' | 'startHour' | 'endHour'>): Array<[number, number]> => {
  const base = s.dayOffset * 24;
  if (s.endHour > s.startHour) return [[base + s.startHour, base + s.endHour]];
  // Overnight shift crosses midnight into the next day.
  return [[base + s.startHour, base + 24 + s.endHour]];
};

export function hasShiftConflict(
  shifts: ShiftRecord[],
  candidate: Pick<ShiftRecord, 'personId' | 'dayOffset' | 'startHour' | 'endHour'>,
  ignoreShiftId?: string,
): ShiftRecord | null {
  const [cStart, cEnd] = shiftIntervals(candidate)[0];
  for (const existing of shifts) {
    if (existing.id === ignoreShiftId) continue;
    if (existing.personId !== candidate.personId) continue;
    const [eStart, eEnd] = shiftIntervals(existing)[0];
    if (cStart < eEnd && cEnd > eStart) return existing;
  }
  return null;
}

export const formatHour = (h: number): string => {
  const norm = ((h % 24) + 24) % 24;
  if (norm === 0) return '12 AM';
  if (norm === 12) return '12 PM';
  return norm < 12 ? `${norm} AM` : `${norm - 12} PM`;
};

export const opsId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e5).toString(36)}`;
