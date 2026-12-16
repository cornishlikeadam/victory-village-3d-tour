# 2106 scan upgrade — photo inventory and capture checklist (Phase 3)

Status: **blocked on source material.** No trained splat was produced, because the frames do not
exist on disk in usable form. This file says exactly what was found, what is missing, and the
10-minute capture that unblocks it. Nothing here was faked.

## What exists (searched 2026-12-16)

Locations searched: iCloud `Victory village/Sail 2106` tree (61 files), Desktop
`Victory_Village_OneDrive_Upload_Ready/Sail/Floor 1/2106` (mirror of the same deliverables),
`VICTORY VILLAGE - REVIEW HERE` (zoom photos), iCloud `Victory village Measurements Mirror`,
Ops-kit `12_Data_Backups`, and the suite repo (`scripts/scan_specs/` has 1214/1215/1223/1235 — no 2106).

| Material | Count | Type | Usable for splat training? |
|---|---|---|---|
| `Sail_2106_3D_*.jpg`, `Sail_2106_Top_*.jpg` (Room A/B, Common Space, Bathrooms, Final Deliverables) | ~33 | Blender renders, 1600×1200 / 971×1400 / 1400×672 | **No** — synthetic renders, not camera frames |
| Bathroom photos in `REVIEW HERE/4 - Zoom photos by unit/Sail/2106/Bathroom Photo` | 7 | Real photos, 2000×2667 / 2000×1500 | Only bathroom coverage; 7 frames |
| Polycam raw export (frames + poses, `.zip`/`.ply`/pose JSON/CSV) | 0 | — | **Missing entirely** |
| Video walkthrough (.mp4/.mov) | 0 | — | Missing |
| Camera poses (Polycam/COLMAP) | 0 | — | Missing |
| 2106 tape-photo originals referenced in unit data (`IMG_7368/7369`, tape `7462-7468`) | 0 found | — | Not on disk in searched trees (neighbouring units' HEICs exist, e.g. Sail 2114) |

Coverage if we trained today: ~7 overlapping bathroom frames, nothing for Entrance, Living room,
Bedroom A, Bedroom B, or the second bath. COLMAP/Brush are also not installed on this machine
(checked: no `colmap`, `brush`, or `gsplat` binaries). Training on renders would produce a fake
scan of our own Blender model — explicitly not done.

## Exactly what is missing

1. A frame sequence (or video) covering all six spaces with heavy overlap — target ≥150 sharp
   frames total, ≥25 per room.
2. Camera poses per frame (Polycam/Scaniverse export includes them; otherwise COLMAP can recover
   them from a proper sequence).
3. A scale reference in frame: the existing tour frame is already aligned (metres, stops/minimap
   built on it), so the new capture must be aligned to it afterwards (similarity transform fitted
   on room corners / the Twin XL 84.5 in dimension, verified ≤1 in error).

## The 10-minute capture (Polycam or Scaniverse, splat/photo mode)

Prep (2 min, privacy first):
- Remove personal belongings from frame before recording: clothes, bags, papers, screens on,
  toiletries with labels, photos, anything with a name. Fixed furniture, walls, fixtures, doors
  and windows stay. (Anything missed gets masked before training — see below.)
- Open all doors; lights on; blinds consistent.

Capture (6 min, ~1 min per space):
- Start at the suite door. Walk a slow continuous loop: entrance hall → living room → Bedroom A →
  back through living → Bedroom B → hall → Bath A → Bath B. One take, no cuts.
- Move at walking pace or slower; step every ~0.5 s; keep ~70% overlap between consecutive views.
- Phone at chest height (~1.4 m), slight downward tilt; in each room do one slow 360° turn from
  the centre, then a short arc along each wall. Nudge closer to corners (they anchor alignment).
- Lock exposure/focus (long-press AF/AE in Camera; in Polycam/Scaniverse keep still for 1 s at
  each turn). Avoid rapid pans, mirrors head-on are fine, steam/glass glare is not.

Export (2 min):
- Polycam: export the raw project (images + camera poses, PLY/pose JSON) — not just the mesh.
  Scaniverse: export photos + poses / splat source data.
- Drop the export folder into the iCloud `Sail 2106` tree as `Capture_2026-12-07_raw/` (or a new
  dated folder) and ping this repo. Keep the phone originals too (HEIC is fine; we convert).

## When the frames exist (training protocol, for the next run)

1. Convert to JPG (`sips -s format jpeg`), drop blurry frames (PIL Laplacian check).
2. **Privacy mask before training:** mask detected personal items (clothes, bags, papers, screens,
   photos, toiletries, name-bearing objects) out of every frame (blur/black). Fixed furniture,
   walls, fixtures, doors, windows stay.
3. Poses: Polycam's if exported; else COLMAP sparse reconstruction.
4. Train Gaussian splats locally (Brush on Apple Silicon, 30k steps), export `.spz`.
5. **Cleanup after training:** delete floaters and any residual personal-item splats
   (SuperSplat-style pruning). Building items stay; personal items go.
6. Align to the existing 2106 frame (same origin, metres, up axis) via room-corner/scale fit;
   verify Twin XL 84.5 in measures within 1 in; stops/minimap/hotspots must work unchanged.
7. Upload `tour-scans/sail-2106/sail-2106-trained-v3.spz` (keep v1). A/B at all 6 stops, 1440 + 390.
   Ship only if clearly smoother and ≤~15 MB; then the chip may say PHOTOREAL
   (`splatKind: 'trained'`). Ship through the same preview→production gate as Phase 1.
