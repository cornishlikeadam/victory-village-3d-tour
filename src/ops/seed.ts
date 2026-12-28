// Realistic sample data for the Victory Village Operations Suite.
// Kept strictly outside src/data/directory.json so the public directory stays free of staff/inspection/resident records.
import type { OpsState } from './types.ts';

const todayIso = () => new Date().toISOString().slice(0, 10);
const daysAgoIso = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

export function createSeedState(): OpsState {
  const today = todayIso();
  return {
    version: 1,
    isSample: true,
    properties: [
      { id: 'vv-sand', name: 'Sand', campus: 'Victory Village', building: 'sand', address: '2011 Bull St, Savannah, GA', units: 114, beds: 337, manager: 'Angela Morales', connected: true },
      { id: 'vv-sail', name: 'Sail', campus: 'Victory Village', building: 'sail', address: '2025 Bull St, Savannah, GA', units: 66, beds: 240, manager: 'Angela Morales', connected: true },
      { id: 'vv-surf', name: 'Surf', campus: 'Victory Village', building: 'surf', address: '2035 Bull St, Savannah, GA', units: 115, beds: 410, manager: 'Angela Morales', connected: true },
    ],
    inspections: [
      { id: 'ins-1', propertyId: 'vv-sail', building: 'sail', floor: 2, roomNumber: '2203', kind: 'routine', status: 'touchup', inspector: 'Jordan Hale', date: today, notes: 'Bathroom sink trap shows slow drip. Door hardware aligned.' },
      { id: 'ins-2', propertyId: 'vv-sail', building: 'sail', floor: 1, roomNumber: '2106', kind: 'move-in', status: 'ready', inspector: 'Angela Morales', date: today, notes: 'Matches captured walkthrough and Finish Studio profile.' },
      { id: 'ins-3', propertyId: 'vv-surf', building: 'surf', floor: 3, roomNumber: '3307', kind: 'routine', status: 'hold', inspector: 'Maya Lin', date: today, notes: 'HVAC cooling vent warm in living area. Wardrobe spot needs field confirm.' },
      { id: 'ins-4', propertyId: 'vv-surf', building: 'surf', floor: 4, roomNumber: '3410', kind: 'move-out', status: 'touchup', inspector: 'Devon Brooks', date: daysAgoIso(1).slice(0, 10), notes: 'Scuff behind sofa wall and confirm utility closet latch.' },
      { id: 'ins-5', propertyId: 'vv-sand', building: 'sand', floor: 1, roomNumber: '1102', kind: 'routine', status: 'ready', inspector: 'Priya Patel', date: daysAgoIso(2).slice(0, 10), notes: 'Desk, bed frame, and bath caulk in good shape.' },
      { id: 'ins-6', propertyId: 'vv-surf', building: 'surf', floor: 2, roomNumber: '3221', kind: 'routine', status: 'ready', inspector: 'Maya Lin', date: daysAgoIso(2).slice(0, 10), notes: 'Plan layout matches room depth note.' },
    ],
    ledger: [
      { id: 'led-1', propertyId: 'vv-sail', roomNumber: '2203', date: today, category: 'Vendor repair', description: 'Bathroom P-trap kit and gasket', amount: 42.5, status: 'open' },
      { id: 'led-2', propertyId: 'vv-surf', roomNumber: '3307', date: today, category: 'Preventive', description: 'HVAC air handler filter & actuator check', amount: 185, status: 'open' },
      { id: 'led-3', propertyId: 'vv-sand', roomNumber: '1102', date: daysAgoIso(3).slice(0, 10), category: 'Turn supplies', description: 'Low-VOC touch-up paint gallon (warm cream)', amount: 54, status: 'posted' },
      { id: 'led-4', propertyId: 'vv-sail', roomNumber: '2410', date: daysAgoIso(5).slice(0, 10), category: 'Turn supplies', description: 'Heavy-duty desk drawer slide pair', amount: 31, status: 'posted' },
    ],
    contacts: [
      { id: 'c-angela', name: 'Angela Morales', role: 'Community Director', building: 'all', phone: '912-555-0101', email: 'amorales@scad-demo.edu', onCall: true, favorite: true, tags: ['leadership', 'approval'], notes: 'Victory Village Community Director. Reviews weekly turn progress and vendor approvals.' },
      { id: 'c-marcus', name: 'Marcus Reed', role: 'Maintenance Lead', building: 'all', phone: '912-555-0114', email: 'mreed@scad-demo.edu', onCall: true, favorite: true, tags: ['maintenance', 'keys', 'on-call'], notes: 'Primary dispatch contact for Sand, Sail, and Surf supply rooms.' },
      { id: 'c-elena', name: 'Elena Torres', role: 'SCADhome Mentor', building: 'surf', phone: '912-555-0122', email: 'etorres@scad-demo.edu', onCall: true, favorite: true, tags: ['scadhome', 'surf', 'floor-3'], notes: 'Leads Surf mentoring check-ins and student service pulse follow-ups.' },
      { id: 'c-priya', name: 'Priya Patel', role: 'SCADhome Mentor', building: 'sand', phone: '912-555-0125', email: 'ppatel@scad-demo.edu', onCall: false, favorite: false, tags: ['scadhome', 'sand'], notes: 'Supports Sand first-year move-in readiness and resident workshops.' },
      { id: 'c-maya', name: 'Maya Lin', role: 'Resident Assistant', building: 'surf', phone: '912-555-0131', email: 'mlin@scad-demo.edu', onCall: true, favorite: true, tags: ['ra', 'surf', 'rounds'], notes: 'Surf floor 3 & 4 RA. Running estimate verification checklist.' },
      { id: 'c-jordan', name: 'Jordan Hale', role: 'Resident Assistant', building: 'sail', phone: '912-555-0134', email: 'jhale@scad-demo.edu', onCall: false, favorite: false, tags: ['ra', 'sail', 'rounds'], notes: 'Sail floor 2 RA. Covers morning lock and corridor checks.' },
      { id: 'c-devon', name: 'Devon Brooks', role: 'Office Assistant', building: 'all', phone: '912-555-0140', email: 'dbrooks@scad-demo.edu', onCall: false, favorite: false, tags: ['oa', 'front-desk', 'packages'], notes: 'Victory Village front desk OA. Manages key checkout log and spare parts sign-out.' },
      { id: 'c-savhvac', name: 'Chatham Climate HVAC', role: 'HVAC Vendor', building: 'surf', phone: '912-555-0180', email: 'dispatch@chathamclimate-demo.com', onCall: true, favorite: false, tags: ['vendor', 'hvac', 'on-call'], notes: 'Preferred vendor for Surf rooftop and air-handler units. 4h SLA.' },
      { id: 'c-plumb', name: 'Lowcountry Plumbing', role: 'Plumbing Vendor', building: 'sail', phone: '912-555-0184', email: 'service@lowcountryplumb-demo.com', onCall: false, favorite: false, tags: ['vendor', 'plumbing'], notes: 'After-hours drain and fixture supply partner.' },
      { id: 'c-elec', name: 'Savannah Spark Electric', role: 'Electrical Vendor', building: 'all', phone: '912-555-0188', email: 'tickets@savspark-demo.com', onCall: false, favorite: false, tags: ['vendor', 'electrical'], notes: 'Corridor lighting ballast and GFCI replacements.' },
      { id: 'c-hk', name: 'Coastal Clean Crew', role: 'Housekeeping', building: 'all', phone: '912-555-0191', email: 'turns@coastalclean-demo.com', onCall: false, favorite: false, tags: ['vendor', 'turns'], notes: 'Deep-clean turn crew for move-out weekends.' },
      { id: 'c-sec', name: 'Victory Security Desk', role: 'SCAD Security', building: 'all', phone: '912-555-0199', email: 'security@scad-demo.edu', onCall: true, favorite: true, tags: ['emergency', 'on-call'], notes: '24/7 campus safety escalation and escort desk.' },
    ],
    projects: [
      {
        id: 'proj-surf-verify',
        name: 'Surf Field Verification Sprint',
        propertyId: 'vv-surf',
        building: 'surf',
        brief: 'Walk all 115 estimated Surf units to confirm wardrobe placement, utility closet doors, and 21 deeper-room notes before winter turn.',
        contactIds: ['c-angela', 'c-maya', 'c-elena'],
        milestones: [
          { id: 'ms-1', title: 'Floor 3 & 4 core rooms verified', due: '2026-12-30', done: false },
          { id: 'ms-2', title: 'Upload field photos to Room Check', due: '2027-01-04', done: false },
          { id: 'ms-3', title: 'Community Director sign-off', due: '2027-01-06', done: false },
        ],
        tasks: [
          {
            id: 'pt-1', title: 'Verify wardrobe indent on Surf 3307', status: 'doing', priority: 'high',
            assigneeId: 'c-maya', roomNumber: '3307', due: 'Today', tags: ['surf', 'floor-3'],
            checklist: [
              { id: 'cl-1', text: 'Measure bed wall span', done: true },
              { id: 'cl-2', text: 'Confirm closet door swing', done: false },
            ],
          },
          {
            id: 'pt-2', title: 'Spot-check 21 deeper-suite depth notes', status: 'planned', priority: 'medium',
            assigneeId: 'c-elena', roomNumber: '3333', due: 'Tomorrow', tags: ['surf', 'depth'],
            checklist: [],
          },
          {
            id: 'pt-3', title: 'Review HVAC airflow report for 3307', status: 'review', priority: 'high',
            assigneeId: 'c-savhvac', roomNumber: '3307', due: 'Today', tags: ['hvac'],
            checklist: [],
          },
          {
            id: 'pt-4', title: 'Print laminated QR door cards for Floor 4', status: 'done', priority: 'low',
            assigneeId: 'c-devon', tags: ['cards', 'print'],
            checklist: [{ id: 'cl-3', text: 'Verify QR opens tower route', done: true }],
          },
        ],
        updatedAt: today,
      },
      {
        id: 'proj-sail-turn',
        name: 'Sail Winter Turn & Plumbing',
        propertyId: 'vv-sail',
        building: 'sail',
        brief: 'Clear high-priority sink leaks, desk drawer rails, and corridor touch-up paint in Sail ahead of resident return.',
        contactIds: ['c-marcus', 'c-jordan', 'c-plumb'],
        milestones: [
          { id: 'ms-4', title: 'Clear all high-priority water orders', due: '2026-12-29', done: false },
          { id: 'ms-5', title: 'Touch-up corridor & unit walls', due: '2027-01-03', done: false },
        ],
        tasks: [
          {
            id: 'pt-5', title: 'Replace P-trap gasket in Sail 2203', status: 'doing', priority: 'high',
            assigneeId: 'c-marcus', roomNumber: '2203', due: 'Today', tags: ['plumbing', 'sail'],
            checklist: [{ id: 'cl-4', text: 'Pull kit from Sail 1F Supply', done: true }],
          },
          {
            id: 'pt-6', title: 'Repair desk drawer rail in Sail 2410', status: 'planned', priority: 'medium',
            assigneeId: 'c-jordan', roomNumber: '2410', due: 'Friday', tags: ['furniture'],
            checklist: [],
          },
        ],
        updatedAt: today,
      },
      {
        id: 'proj-scadhome-exp',
        name: 'SCADhome Resident Feedback Loop',
        propertyId: 'vv-surf',
        building: 'all',
        brief: 'Coordinate quarterly resident service surveys across floors via Teamchat and publish updated resource wiki guides.',
        contactIds: ['c-elena', 'c-priya'],
        milestones: [
          { id: 'ms-6', title: 'Send Surf Floor 3 service pulse survey', due: '2026-12-30', done: false },
        ],
        tasks: [
          {
            id: 'pt-7', title: 'Finalize resident check-in wiki FAQ', status: 'planned', priority: 'low',
            assigneeId: 'c-priya', due: 'Thursday', tags: ['wiki', 'scadhome'],
            checklist: [],
          },
        ],
        updatedAt: today,
      },
    ],
    channels: [
      { id: 'ch-cd', name: '#cd-leadership', group: 'staff', audienceLabel: 'Community Director & Leads', building: 'all', topic: 'Readiness status, vendor approvals, and weekly summaries.' },
      { id: 'ch-ra', name: '#ra-team', group: 'staff', audienceLabel: 'All RAs & OAs', building: 'all', topic: 'Shift handoffs, round updates, and resident notes.' },
      { id: 'ch-mentors', name: '#scadhome-mentors', group: 'staff', audienceLabel: 'SCADhome Mentors', building: 'all', topic: 'Student care, floor pulse surveys, and move-in guidance.' },
      { id: 'ch-maint', name: '#maintenance-dispatch', group: 'staff', audienceLabel: 'Maintenance & Vendors', building: 'all', topic: 'Work orders, spare part pulls, and SLA updates.' },
      { id: 'ch-surf-3', name: '#surf-floor-3', group: 'floors', audienceLabel: 'Surf Floor 3 Students', building: 'surf', floor: 3, topic: 'Floor notices, service check-ins, and quiet hours.' },
      { id: 'ch-sail-2', name: '#sail-floor-2', group: 'floors', audienceLabel: 'Sail Floor 2 Students', building: 'sail', floor: 2, topic: 'Floor notices and maintenance window updates.' },
      { id: 'ch-sand', name: '#sand-all-floors', group: 'floors', audienceLabel: 'Sand Students', building: 'sand', topic: 'Building-wide announcements for Sand.' },
      { id: 'ch-all', name: '#all-floors-broadcast', group: 'broadcast', audienceLabel: 'All Victory Village Residents', building: 'all', topic: 'Campus-wide notices, package hours, and service surveys.' },
    ],
    messages: [
      { id: 'msg-1', channelId: 'ch-cd', author: 'Angela Morales', role: 'Community Director', body: 'Team — prioritize Surf 3307 HVAC and Sail 2203 sink leak before the 4 PM vendor cutoff. Post status updates in #maintenance-dispatch.', createdAt: daysAgoIso(0).slice(0, 16), pinned: true, reactions: { '👍': 4 } },
      { id: 'msg-2', channelId: 'ch-ra', author: 'Jordan Hale', role: 'Resident Assistant', body: 'Morning Sail floor 2 rounds done. Utility closets latched; 2203 still has a slow drip under the sink.', createdAt: daysAgoIso(0).slice(0, 16), reactions: { '✅': 2 }, roomRef: '2203' },
      { id: 'msg-3', channelId: 'ch-mentors', author: 'Elena Torres', role: 'SCADhome Mentor', body: 'Surf Floor 3 residents mentioned hallway lighting and thermostat comfort. Sharing a quick 3-question service check-in today.', createdAt: daysAgoIso(0).slice(0, 16), reactions: { '🙌': 3 }, surveyId: 'srv-services' },
      { id: 'msg-4', channelId: 'ch-maint', author: 'Marcus Reed', role: 'Maintenance Lead', body: 'Pulled 1 P-trap repair kit from Sail 1F Supply (Bin P-04) for Sail 2203. Low-stock threshold hit on 14×20 HVAC filters.', createdAt: daysAgoIso(0).slice(0, 16), reactions: { '👍': 2 }, roomRef: '2203' },
      { id: 'msg-5', channelId: 'ch-surf-3', author: 'Maya Lin', role: 'Resident Assistant', body: 'Hi Surf Floor 3! Maintenance is checking living-room airflow in a few suites between 2–4 PM today. Reply here or submit the quick service pulse below.', createdAt: daysAgoIso(0).slice(0, 16), reactions: { '👍': 5 }, surveyId: 'srv-services' },
      { id: 'msg-6', channelId: 'ch-all', author: 'Devon Brooks', role: 'Office Assistant', body: 'Victory Front Desk package pickup is open until 9 PM tonight. Bring your SCAD ID.', createdAt: daysAgoIso(1).slice(0, 16), pinned: true, reactions: { '📦': 6 } },
    ],
    shifts: [
      { id: 'sh-1', personId: 'c-devon', personName: 'Devon Brooks', role: 'OA', location: 'Victory Front Desk', dayOffset: 0, startHour: 8, endHour: 14, status: 'active', notes: 'Morning key log & package desk' },
      { id: 'sh-2', personId: 'c-angela', personName: 'Angela Morales', role: 'Community Director', location: 'Victory Front Desk', dayOffset: 0, startHour: 9, endHour: 17, status: 'active', notes: 'Vendor walkthroughs & budget sign-off' },
      { id: 'sh-3', personId: 'c-maya', personName: 'Maya Lin', role: 'RA', location: 'Surf Rounds', dayOffset: 0, startHour: 12, endHour: 18, status: 'break', breakUntil: '1:45 PM', notes: 'Taking 15m break; Jordan covering corridor call' },
      { id: 'sh-4', personId: 'c-jordan', personName: 'Jordan Hale', role: 'RA', location: 'Sail Rounds', dayOffset: 0, startHour: 13, endHour: 19, status: 'swapping', swapWithId: 'c-elena', swapWithName: 'Elena Torres', notes: 'Actively switching evening desk coverage' },
      { id: 'sh-5', personId: 'c-elena', personName: 'Elena Torres', role: 'SCADhome Mentor', location: 'Surf Rounds', dayOffset: 0, startHour: 16, endHour: 22, status: 'scheduled', notes: 'Floor 3 check-ins & survey follow-up' },
      { id: 'sh-6', personId: 'c-marcus', personName: 'Marcus Reed', role: 'Maintenance', location: 'Sail Rounds', dayOffset: 0, startHour: 7, endHour: 15, status: 'active', notes: 'Plumbing & supply restock' },
      { id: 'sh-7', personId: 'c-priya', personName: 'Priya Patel', role: 'SCADhome Mentor', location: 'Sand Rounds', dayOffset: 0, startHour: 15, endHour: 21, status: 'scheduled', notes: 'Sand common space office hours' },
      { id: 'sh-8', personId: 'c-devon', personName: 'Devon Brooks', role: 'OA', location: 'Victory Front Desk', dayOffset: 1, startHour: 9, endHour: 15, status: 'scheduled' },
      { id: 'sh-9', personId: 'c-jordan', personName: 'Jordan Hale', role: 'RA', location: 'Sail Rounds', dayOffset: 1, startHour: 18, endHour: 23, status: 'scheduled' },
      { id: 'sh-10', personId: 'c-maya', personName: 'Maya Lin', role: 'RA', location: 'On-call Desk', dayOffset: 2, startHour: 20, endHour: 2, status: 'scheduled', notes: 'Overnight on-call rotation' },
      { id: 'sh-11', personId: 'c-priya', personName: 'Priya Patel', role: 'SCADhome Mentor', location: 'Sand Rounds', dayOffset: 3, startHour: 14, endHour: 18, status: 'scheduled' },
      { id: 'sh-12', personId: 'c-elena', personName: 'Elena Torres', role: 'SCADhome Mentor', location: 'Surf Rounds', dayOffset: 4, startHour: 10, endHour: 14, status: 'scheduled' },
    ],
    swaps: [
      { id: 'sw-1', shiftId: 'sh-4', fromPersonId: 'c-jordan', fromName: 'Jordan Hale', toPersonId: 'c-elena', toName: 'Elena Torres', reason: 'Studio critique runs until 4:30 PM', status: 'pending', createdAt: today },
    ],
    surveys: [
      {
        id: 'srv-services',
        title: 'Victory Village Service Pulse',
        description: 'Quick check-in on maintenance speed, hallway comfort, and front desk support.',
        targetChannelId: 'ch-surf-3',
        published: true,
        createdAt: today,
        questions: [
          { id: 'q-1', type: 'rating', prompt: 'How satisfied are you with maintenance response time this week?', required: true },
          { id: 'q-2', type: 'single', prompt: 'Which service area needs attention first on your floor?', required: true, options: ['HVAC & airflow', 'Plumbing & water', 'Lighting', 'Furniture repair', 'Cleaning'] },
          { id: 'q-3', type: 'nps', prompt: 'How likely are you to recommend the new room check & portal flow?', required: false },
          { id: 'q-4', type: 'text', prompt: 'Anything your RA or SCADhome Mentor should follow up on?', required: false },
        ],
        responses: [
          { id: 'r-1', respondentLabel: 'Student A', floorLabel: 'Surf 3', submittedAt: today, answers: { 'q-1': 4, 'q-2': 'HVAC & airflow', 'q-3': 8, 'q-4': 'Living room AC took a while to cool.' } },
          { id: 'r-2', respondentLabel: 'Student B', floorLabel: 'Surf 3', submittedAt: today, answers: { 'q-1': 5, 'q-2': 'Lighting', 'q-3': 9, 'q-4': 'Desk lamp and front desk pickup were great.' } },
          { id: 'r-3', respondentLabel: 'Student C', floorLabel: 'Sail 2', submittedAt: daysAgoIso(1).slice(0, 10), answers: { 'q-1': 4, 'q-2': 'Plumbing & water', 'q-3': 8, 'q-4': 'Appreciated the fast notice in chat.' } },
        ],
      },
      {
        id: 'srv-movein',
        title: 'Move-In Readiness Feedback',
        description: 'Collected right after resident check-in to spot missing furniture or room notes.',
        targetChannelId: 'ch-all',
        published: false,
        createdAt: daysAgoIso(4).slice(0, 10),
        questions: [
          { id: 'q-m1', type: 'rating', prompt: 'Did your apartment match the 3D tour layout?', required: true },
          { id: 'q-m2', type: 'multi', prompt: 'Which items were missing or misaligned?', required: false, options: ['Desk chair', 'Wardrobe', 'Lamp', 'Blinds', 'Nothing missing'] },
        ],
        responses: [
          { id: 'r-m1', respondentLabel: 'Student D', floorLabel: 'Sail 2', submittedAt: daysAgoIso(3).slice(0, 10), answers: { 'q-m1': 5, 'q-m2': ['Nothing missing'] } },
        ],
      },
    ],
    inventory: [
      { sku: 'HVAC-1420', name: 'Pleated HVAC Filter 14×20×1', category: 'HVAC', location: 'Surf Central Storage', building: 'surf', bin: 'H-02', onHand: 4, minStock: 10, unitCost: 9.5, unit: 'each', supplier: 'Chatham Climate HVAC' },
      { sku: 'PLMB-PTRAP', name: 'Sink P-Trap Repair Kit 1.5"', category: 'Plumbing', location: 'Sail 1F Supply', building: 'sail', bin: 'P-04', onHand: 3, minStock: 4, unitCost: 18.25, unit: 'kit', supplier: 'Lowcountry Plumbing' },
      { sku: 'FURN-SLIDE', name: 'Ball-Bearing Desk Drawer Slide Pair', category: 'Furniture', location: 'Sail 1F Supply', building: 'sail', bin: 'F-11', onHand: 6, minStock: 4, unitCost: 15.5, unit: 'pair', supplier: 'Campus Furniture Co.' },
      { sku: 'ELEC-LED4', name: 'Corridor 4ft LED Tube 4000K', category: 'Electrical', location: 'Surf Central Storage', building: 'surf', bin: 'E-01', onHand: 14, minStock: 8, unitCost: 11, unit: 'each', supplier: 'Savannah Spark Electric' },
      { sku: 'PNT-CREAM', name: 'Interior Wall Paint — Warm Cream', category: 'Paint & Hardware', location: 'Sand Maint Bay', building: 'sand', bin: 'W-03', onHand: 2, minStock: 5, unitCost: 34, unit: 'gal', supplier: 'Coastal Paint Supply' },
      { sku: 'FURN-CHAIR', name: 'Coral Desk Chair Glide Set', category: 'Furniture', location: 'Sand Maint Bay', building: 'sand', bin: 'F-07', onHand: 18, minStock: 8, unitCost: 4.75, unit: 'set', supplier: 'Campus Furniture Co.' },
      { sku: 'PLMB-CAULK', name: 'Silicone Bath Caulk (Clear)', category: 'Plumbing', location: 'Surf Central Storage', building: 'surf', bin: 'P-08', onHand: 9, minStock: 6, unitCost: 7.25, unit: 'tube', supplier: 'Lowcountry Plumbing' },
      { sku: 'HK-WIPE', name: 'Turn Cleaning Disinfectant Case', category: 'Housekeeping', location: 'Sand Maint Bay', building: 'sand', bin: 'C-02', onHand: 3, minStock: 6, unitCost: 26, unit: 'case', supplier: 'Coastal Clean Crew' },
    ],
    movements: [
      { id: 'mv-1', sku: 'PLMB-PTRAP', itemName: 'Sink P-Trap Repair Kit 1.5"', kind: 'pull', qty: -1, fromLocation: 'Sail 1F Supply', roomNumber: '2203', note: 'Slow drain drip repair', at: today },
      { id: 'mv-2', sku: 'HVAC-1420', itemName: 'Pleated HVAC Filter 14×20×1', kind: 'pull', qty: -2, fromLocation: 'Surf Central Storage', roomNumber: '3307', note: 'Routine airflow check', at: daysAgoIso(1).slice(0, 10) },
      { id: 'mv-3', sku: 'ELEC-LED4', itemName: 'Corridor 4ft LED Tube 4000K', kind: 'receive', qty: 12, toLocation: 'Surf Central Storage', note: 'Monthly stock replenishment', at: daysAgoIso(3).slice(0, 10) },
    ],
    timeEntries: [
      { id: 'tm-1', propertyId: 'vv-surf', projectId: 'proj-surf-verify', personName: 'Maya Lin', taskLabel: 'Floor 3 room plan check', minutes: 95, date: today, notes: 'Walked 3307, 3311, 3327, 3333.' },
      { id: 'tm-2', propertyId: 'vv-sail', projectId: 'proj-sail-turn', personName: 'Marcus Reed', taskLabel: 'Sink leak triage & stock pull', minutes: 60, date: today, notes: 'Sail 2203 & supply log.' },
      { id: 'tm-3', propertyId: 'vv-sand', projectId: 'proj-scadhome-exp', personName: 'Priya Patel', taskLabel: 'SCADhome resident FAQ draft', minutes: 45, date: daysAgoIso(1).slice(0, 10), notes: 'Updated move-in guide wiki.' },
    ],
    activeTimer: null,
    wikiPages: [
      {
        id: 'wk-vv-guide',
        parentId: null,
        space: 'victory-village',
        title: 'Victory Village Operations Handbook',
        locked: false,
        updatedAt: today,
        blocks: [
          { id: 'wb-1', kind: 'callout', text: 'Victory Village spans 295 units and 987 beds across Sand (114), Sail (66), and Surf (115). Confirm exact furniture dimensions on site before ordering.' },
          { id: 'wb-2', kind: 'h2', text: 'Daily turn & inspection rhythm' },
          { id: 'wb-3', kind: 'todo', text: 'Review morning brief & open high-priority work orders on the Maintenance map', checked: true },
          { id: 'wb-4', kind: 'todo', text: 'Confirm RA / OA shift handoffs in Operations → Shifts', checked: false },
          { id: 'wb-5', kind: 'todo', text: 'Check low-stock spare parts before dispatching vendors', checked: false },
          { id: 'wb-6', kind: 'h2', text: 'Key reference rooms' },
          { id: 'wb-7', kind: 'p', text: 'Captured walkthrough anchor: Sail 2106. Field verification priority: Surf Floor 3 including Surf 3307.' },
        ],
      },
      {
        id: 'wk-scadhome',
        parentId: null,
        space: 'scadhome',
        title: 'SCADhome Mentor & Room Standards',
        locked: false,
        updatedAt: today,
        blocks: [
          { id: 'wb-8', kind: 'h2', text: 'Move-in ready standard' },
          { id: 'wb-9', kind: 'bullets', text: 'Bare beveled mattresses, coral desk chairs, clear granite counters, and verified entry door sightlines.' },
          { id: 'wb-10', kind: 'bullets', text: 'Log any missing furniture item in Maintenance and verify deployed counts in Inventory.' },
          { id: 'wb-11', kind: 'callout', text: 'Use Teamchat → #scadhome-mentors to broadcast service surveys and confirm resident follow-up.' },
        ],
      },
      {
        id: 'wk-residents',
        parentId: null,
        space: 'scad-residents',
        title: 'SCAD Resident Quick Guide',
        locked: false,
        updatedAt: today,
        blocks: [
          { id: 'wb-12', kind: 'h2', text: 'Packages, maintenance & campus support' },
          { id: 'wb-13', kind: 'p', text: 'Front desk package pickup runs daily until 9 PM with SCAD ID. For urgent water, power, or AC issues, contact the on-call RA or Victory Security Desk.' },
          { id: 'wb-14', kind: 'p', text: 'Use the 3D Room Tour and Door Card QR codes to preview furniture fit (Will it fit?) and Savannah daylight hours before move-in.' },
        ],
      },
    ],
    sheets: [
      {
        id: 'sh-tab-units',
        name: 'Unit & Bed Ledger',
        cols: 6,
        rows: 8,
        cells: {
          A1: 'Building', B1: 'Units', C1: 'Beds', D1: 'Floors', E1: 'Modeled', F1: 'Readiness %',
          A2: 'Sand', B2: '114', C2: '337', D2: '4', E2: '114', F2: '=ROUND(E2/B2*100,0)',
          A3: 'Sail', B3: '66', C3: '240', D3: '5', E3: '66', F3: '=ROUND(E3/B3*100,0)',
          A4: 'Surf', B4: '115', C4: '410', D4: '5', E4: '115', F4: '=ROUND(E4/B4*100,0)',
          A5: 'Total', B5: '=SUM(B2:B4)', C5: '=SUM(C2:C4)', D5: '=MAX(D2:D4)', E5: '=SUM(E2:E4)', F5: '=ROUND(E5/B5*100,0)',
          A7: 'Avg beds/unit', B7: '=ROUND(C5/B5,2)', D7: 'Alert', E7: '=IF(F5>=100,"Ready","Check")',
        },
      },
      {
        id: 'sh-tab-budget',
        name: 'Turn Budget',
        cols: 5,
        rows: 7,
        cells: {
          A1: 'Line item', B1: 'Building', C1: 'Qty', D1: 'Unit cost', E1: 'Total',
          A2: 'HVAC filters 14x20', B2: 'Surf', C2: '20', D2: '9.50', E2: '=C2*D2',
          A3: 'P-trap repair kits', B3: 'Sail', C3: '6', D3: '18.25', E3: '=C3*D3',
          A4: 'Warm cream paint (gal)', B4: 'Sand', C4: '8', D4: '34.00', E4: '=C4*D4',
          A5: 'Desk drawer slides', B5: 'Sail', C5: '10', D5: '15.50', E5: '=C5*D5',
          A6: 'Grand total', E6: '=SUM(E2:E5)',
          A7: 'Avg line item', E7: '=ROUND(AVERAGE(E2:E5),2)',
        },
      },
      {
        id: 'sh-tab-hours',
        name: 'RA & OA Shift Hours',
        cols: 5,
        rows: 6,
        cells: {
          A1: 'Staff', B1: 'Role', C1: 'Shifts', D1: 'Hrs/shift', E1: 'Weekly hrs',
          A2: 'Devon Brooks', B2: 'OA', C2: '4', D2: '6', E2: '=C2*D2',
          A3: 'Maya Lin', B3: 'RA', C3: '3', D3: '6', E3: '=C3*D3',
          A4: 'Jordan Hale', B4: 'RA', C4: '3', D4: '5.5', E4: '=C4*D4',
          A5: 'Elena Torres', B5: 'Mentor', C5: '2', D5: '4', E5: '=C5*D5',
          A6: 'Total coverage', E6: '=SUM(E2:E5)',
        },
      },
    ],
    notebooks: [{ id: 'nb-vv', name: 'Victory Village Walks' }],
    noteSections: [
      { id: 'sec-surf', notebookId: 'nb-vv', name: 'Surf checks', color: '#ff9500' },
      { id: 'sec-sail', notebookId: 'nb-vv', name: 'Sail turns', color: '#34c759' },
      { id: 'sec-meet', notebookId: 'nb-vv', name: 'CD meetings', color: '#af52de' },
    ],
    notePages: [
      {
        id: 'np-1',
        sectionId: 'sec-surf',
        title: 'Floor 3 observations',
        date: today,
        cards: [
          { id: 'nc-1', title: 'Utility closet doors', body: 'Confirmed dark closed utility closet across from kitchen in 3327 and 3307. Update photo on Room Check once verified.', tags: ['field-check', 'important'], done: false, roomRef: '3307', updatedAt: today },
          { id: 'nc-2', title: 'Order extra 14x20 filters', body: 'Surf Central Storage is down to 4 filters against a minimum of 10.', tags: ['todo'], done: false, updatedAt: today },
        ],
      },
      {
        id: 'np-2',
        sectionId: 'sec-sail',
        title: 'Sail 2203 plumbing follow-up',
        date: today,
        cards: [
          { id: 'nc-3', title: 'Confirm dry cabinet base', body: 'Check back 24h after P-trap swap in Sail 2203.', tags: ['todo', 'question'], done: false, roomRef: '2203', updatedAt: today },
        ],
      },
      {
        id: 'np-3',
        sectionId: 'sec-meet',
        title: 'Weekly sync with Angela',
        date: today,
        cards: [
          { id: 'nc-4', title: 'Other SCAD properties', body: 'Prepare template to connect Chatham House and The Hive into Property & Time Tracking next semester.', tags: ['important'], done: false, updatedAt: today },
        ],
      },
    ],
    draggedContactId: null,
  };
}

export function createEmptyState(): OpsState {
  const today = todayIso();
  return {
    version: 1,
    isSample: false,
    properties: [
      { id: 'vv-sand', name: 'Sand', campus: 'Victory Village', building: 'sand', address: '2011 Bull St, Savannah, GA', units: 114, beds: 337, manager: '', connected: true },
      { id: 'vv-sail', name: 'Sail', campus: 'Victory Village', building: 'sail', address: '2025 Bull St, Savannah, GA', units: 66, beds: 240, manager: '', connected: true },
      { id: 'vv-surf', name: 'Surf', campus: 'Victory Village', building: 'surf', address: '2035 Bull St, Savannah, GA', units: 115, beds: 410, manager: '', connected: true },
    ],
    inspections: [],
    ledger: [],
    contacts: [],
    projects: [],
    channels: [
      { id: 'ch-ra', name: '#ra-team', group: 'staff', audienceLabel: 'RAs & OAs', building: 'all', topic: 'Team coordination' },
      { id: 'ch-all', name: '#all-floors-broadcast', group: 'broadcast', audienceLabel: 'All Residents', building: 'all', topic: 'Resident broadcasts' },
    ],
    messages: [],
    shifts: [],
    swaps: [],
    surveys: [],
    inventory: [],
    movements: [],
    timeEntries: [],
    activeTimer: null,
    wikiPages: [],
    sheets: [{ id: 'sh-tab-1', name: 'Sheet 1', cols: 5, rows: 8, cells: { A1: 'Item', B1: 'Count' } }],
    notebooks: [{ id: 'nb-main', name: 'Victory Village' }],
    noteSections: [{ id: 'sec-main', notebookId: 'nb-main', name: 'General', color: '#1d1d1f' }],
    notePages: [{ id: 'np-main', sectionId: 'sec-main', title: 'Field notes', date: today, cards: [] }],
    draggedContactId: null,
  };
}
