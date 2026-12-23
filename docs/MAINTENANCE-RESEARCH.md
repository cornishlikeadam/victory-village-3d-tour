# Maintenance research: what community directors and RAs actually run

22 December 2026. Short desk research before building the maintenance pad.
Sources are linked; nothing here is a claim about Victory Village's own stack.

## What the software landscape looks like

- **StarRez** is the residential-life system of record in student housing:
  occupancy, billing, communications, and specifically duty rounds, visitor
  tracking, concern reporting and AI-assisted messaging. Victory Village's
  canonical data already comes from a StarRez-shaped roster.
  ([starrez.com](https://www.starrez.com/))
- **Yardi Voyager Student Housing**, **Entrata**, **AppFolio** and **Buildium**
  are the property-management side: work orders, vendor dispatch, resident
  portals, status updates. ([yardi.com](https://www.yardi.com/product/voyager-student-housing/),
  [appfolio.com](https://www.appfolio.com/property-manager/maintenance))
- **ResLife Portal** is a lighter residence-life tool with digital duty logs:
  RAs log nightly rounds with timestamps, visible to the professional staff.
  ([reslifeportal.com](https://www.reslifeportal.com/features/dutylogs/))
- Maintenance point tools (**UpKeep**, **Hili**, **Oxmaint**, **Zego**,
  **Fortress**) converge on the same workflow: resident request (often with
  photos) → triage and priority → assignment to a tech or vendor → resident
  status updates → close-out with history.
  ([upkeep.com](https://upkeep.com/blog/property-management-work-order-software/),
  [hiliai.com](https://hiliai.com/use-cases/student-housing/),
  [oxmaint.com](https://oxmaint.com/industries/property-management/property-maintenance-software-student-housing-what-to-look-for),
  [fortresstech.io](https://fortresstech.io/blog/apartment-maintenance-software-features))

## What that means for a community director

The recurring pain points in the sources:

1. **Triage overload.** Many requests, few trades. The director needs one
   queue sorted by urgency and trade, not five inboxes.
2. **"Where is my repair?" calls.** Status visibility for residents removes
   most of them. A room that changes colour on a map is that, for staff.
3. **Emergency vs routine.** Burst pipe is not a scuffed door. Priority flags
   and a visible high-priority lane matter.
4. **Dispatching to the right trade.** Water, AC, electrical and appliances
   go to different people; a grouped email is the minimum viable dispatch.
5. **Long-lead parts.** Glass, appliances and vendor work can take weeks. An
   estimate that ignores that is a lie, so long-lead items are marked.
6. **RA communication.** Duty logs, rounds and one-to-many messaging live in
   separate tools. A direct/group channel next to the map is the gap the
   sources show and the user asked for.

## What this implementation does with it

- The maintenance map is the triage queue: per-room tasks with trade,
  priority and status, colour blips and filters.
- Dispatch groups open work by trade into one email or copyable summary.
- The estimate separates ordinary labour from long-lead items.
- The demo runs the "Monday morning" loop: alerts arrive, rooms light up,
  a plan is chosen, a problem is logged, and the queue drains.
- Not built yet: the RA/Discord-style channel, resident-facing status. The Suite's
  room facts are now copied in; see `DIRECTORY-PAD.md`.
