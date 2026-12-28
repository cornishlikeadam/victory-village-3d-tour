// Shared types for the Victory Village Operations Suite (adapted from HeyPuter/everything tools).
// All data stays local-first in localStorage under 'vv3d-ops-v1' so it runs cleanly on static GitHub Pages.
import type { JourneyBuilding } from '../lib/journey.ts';

export type OpsToolId =
  | 'overview'
  | 'comms'
  | 'shifts'
  | 'projects'
  | 'contacts'
  | 'inventory'
  | 'surveys'
  | 'time'
  | 'wiki'
  | 'sheets'
  | 'notes';

export const OPS_TOOLS: ReadonlyArray<{ id: OpsToolId; label: string; short: string; group: 'Manage' | 'Coordinate' | 'Knowledge' }> = [
  { id: 'overview', label: 'Property', short: 'Property', group: 'Manage' },
  { id: 'inventory', label: 'Inventory', short: 'Stock', group: 'Manage' },
  { id: 'shifts', label: 'Shifts', short: 'Shifts', group: 'Manage' },
  { id: 'time', label: 'Time tracking', short: 'Time', group: 'Manage' },
  { id: 'comms', label: 'Teamchat', short: 'Chat', group: 'Coordinate' },
  { id: 'projects', label: 'Projects', short: 'Projects', group: 'Coordinate' },
  { id: 'contacts', label: 'Contacts', short: 'Contacts', group: 'Coordinate' },
  { id: 'surveys', label: 'Surveys', short: 'Surveys', group: 'Coordinate' },
  { id: 'wiki', label: 'Wiki', short: 'Wiki', group: 'Knowledge' },
  { id: 'sheets', label: 'Spreadsheet', short: 'Sheets', group: 'Knowledge' },
  { id: 'notes', label: 'Notes', short: 'Notes', group: 'Knowledge' },
];

export interface PropertyRecord {
  id: string;
  name: string;
  campus: 'Victory Village' | 'SCAD Savannah';
  building?: JourneyBuilding;
  address: string;
  units: number;
  beds: number;
  manager: string;
  connected: boolean;
}

export type InspectionKind = 'move-in' | 'move-out' | 'routine';
export type TurnStatus = 'ready' | 'touchup' | 'hold';

export interface InspectionRecord {
  id: string;
  propertyId: string;
  building: JourneyBuilding;
  floor: number;
  roomNumber: string;
  kind: InspectionKind;
  status: TurnStatus;
  inspector: string;
  date: string;
  notes: string;
}

export interface LedgerEntry {
  id: string;
  propertyId: string;
  roomNumber?: string;
  date: string;
  category: 'Vendor repair' | 'Turn supplies' | 'Damage recovery' | 'Preventive' | 'Refund';
  description: string;
  amount: number;
  status: 'open' | 'posted';
}

export type ContactRole =
  | 'Community Director'
  | 'SCADhome Mentor'
  | 'Resident Assistant'
  | 'Office Assistant'
  | 'Maintenance Lead'
  | 'HVAC Vendor'
  | 'Plumbing Vendor'
  | 'Electrical Vendor'
  | 'Housekeeping'
  | 'SCAD Security';

export interface ContactRecord {
  id: string;
  name: string;
  role: ContactRole;
  building: 'all' | JourneyBuilding;
  phone: string;
  email: string;
  onCall: boolean;
  favorite: boolean;
  tags: string[];
  notes: string;
}

export type ProjectTaskStatus = 'planned' | 'doing' | 'review' | 'done';
export type OpsPriority = 'low' | 'medium' | 'high';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ProjectTask {
  id: string;
  title: string;
  status: ProjectTaskStatus;
  priority: OpsPriority;
  assigneeId?: string;
  roomNumber?: string;
  due?: string;
  tags: string[];
  checklist: ChecklistItem[];
}

export interface ProjectMilestone {
  id: string;
  title: string;
  due: string;
  done: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  propertyId: string;
  building: 'all' | JourneyBuilding;
  brief: string;
  contactIds: string[];
  milestones: ProjectMilestone[];
  tasks: ProjectTask[];
  updatedAt: string;
}

export type CommsGroup = 'staff' | 'floors' | 'broadcast';

export interface CommsChannel {
  id: string;
  name: string;
  group: CommsGroup;
  audienceLabel: string;
  building?: 'all' | JourneyBuilding;
  floor?: number;
  topic: string;
}

export interface CommsMessage {
  id: string;
  channelId: string;
  author: string;
  role: string;
  body: string;
  createdAt: string;
  pinned?: boolean;
  reactions: Record<string, number>;
  roomRef?: string;
  surveyId?: string;
  audienceTags?: string[];
}

export type ShiftStatus = 'scheduled' | 'active' | 'break' | 'swapping' | 'completed';

export interface ShiftRecord {
  id: string;
  personId: string;
  personName: string;
  role: 'RA' | 'OA' | 'SCADhome Mentor' | 'Community Director' | 'Maintenance';
  location: 'Victory Front Desk' | 'Sand Rounds' | 'Sail Rounds' | 'Surf Rounds' | 'On-call Desk';
  dayOffset: number; // 0 = today .. 6 = +6 days
  startHour: number; // 0..23
  endHour: number; // 0..24 (if < startHour, wraps overnight)
  status: ShiftStatus;
  breakUntil?: string;
  swapWithId?: string;
  swapWithName?: string;
  notes?: string;
}

export interface ShiftSwap {
  id: string;
  shiftId: string;
  fromPersonId: string;
  fromName: string;
  toPersonId: string;
  toName: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
  createdAt: string;
}

export type SurveyQuestionType = 'rating' | 'nps' | 'single' | 'multi' | 'text';

export interface SurveyQuestion {
  id: string;
  type: SurveyQuestionType;
  prompt: string;
  required: boolean;
  options?: string[];
}

export interface SurveyResponse {
  id: string;
  respondentLabel: string;
  floorLabel?: string;
  submittedAt: string;
  answers: Record<string, string | number | string[]>;
}

export interface SurveyRecord {
  id: string;
  title: string;
  description: string;
  targetChannelId: string;
  published: boolean;
  createdAt: string;
  questions: SurveyQuestion[];
  responses: SurveyResponse[];
}

export type InventoryCategory = 'Furniture' | 'Plumbing' | 'HVAC' | 'Electrical' | 'Paint & Hardware' | 'Housekeeping';
export type StockLocation = 'Sail 1F Supply' | 'Surf Central Storage' | 'Sand Maint Bay';

export interface InventoryItem {
  sku: string;
  name: string;
  category: InventoryCategory;
  location: StockLocation;
  building: JourneyBuilding;
  bin: string;
  onHand: number;
  minStock: number;
  unitCost: number;
  unit: string;
  supplier: string;
}

export interface StockMovement {
  id: string;
  sku: string;
  itemName: string;
  kind: 'receive' | 'pull' | 'transfer' | 'recount';
  qty: number; // signed delta
  fromLocation?: StockLocation;
  toLocation?: StockLocation;
  roomNumber?: string;
  taskId?: string;
  note: string;
  at: string;
}

export interface TimeEntry {
  id: string;
  propertyId: string;
  projectId?: string;
  maintenanceTaskId?: string;
  personName: string;
  taskLabel: string;
  minutes: number;
  date: string; // YYYY-MM-DD
  notes: string;
}

export interface ActiveTimer {
  startedAt: string;
  propertyId: string;
  projectId?: string;
  personName: string;
  taskLabel: string;
}

export type WikiSpace = 'victory-village' | 'scadhome' | 'scad-residents';
export type WikiBlockKind = 'h2' | 'p' | 'callout' | 'todo' | 'bullets' | 'divider';

export interface WikiBlock {
  id: string;
  kind: WikiBlockKind;
  text: string;
  checked?: boolean;
}

export interface WikiPage {
  id: string;
  parentId: string | null;
  space: WikiSpace;
  title: string;
  locked: boolean;
  updatedAt: string;
  blocks: WikiBlock[];
}

export interface SheetTab {
  id: string;
  name: string;
  cols: number;
  rows: number;
  cells: Record<string, string>;
}

export type NoteTag = 'todo' | 'important' | 'field-check' | 'question';

export interface NoteCard {
  id: string;
  title: string;
  body: string;
  tags: NoteTag[];
  done: boolean;
  roomRef?: string;
  updatedAt: string;
}

export interface NotePage {
  id: string;
  sectionId: string;
  title: string;
  date: string;
  cards: NoteCard[];
}

export interface NoteSection {
  id: string;
  notebookId: string;
  name: string;
  color: string;
}

export interface NotebookRecord {
  id: string;
  name: string;
}

export interface OpsState {
  version: 1;
  isSample: boolean;
  properties: PropertyRecord[];
  inspections: InspectionRecord[];
  ledger: LedgerEntry[];
  contacts: ContactRecord[];
  projects: ProjectRecord[];
  channels: CommsChannel[];
  messages: CommsMessage[];
  shifts: ShiftRecord[];
  swaps: ShiftSwap[];
  surveys: SurveyRecord[];
  inventory: InventoryItem[];
  movements: StockMovement[];
  timeEntries: TimeEntry[];
  activeTimer: ActiveTimer | null;
  wikiPages: WikiPage[];
  sheets: SheetTab[];
  notebooks: NotebookRecord[];
  noteSections: NoteSection[];
  notePages: NotePage[];
  draggedContactId?: string | null;
}
