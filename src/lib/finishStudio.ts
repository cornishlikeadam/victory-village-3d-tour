// Finish studio model: which named GLB materials make up each editable
// surface, the curated colour palettes, the six light rigs, and the small
// three.js helpers that group and restyle materials in place.
//
// Everything here is presentation only. It never changes geometry, room
// dimensions or the canonical unit record.
import * as THREE from 'three';

export type FinishLevel = 'matte' | 'satin' | 'gloss';
export type SurfaceKind = 'wall' | 'wood-floor' | 'bath-floor' | 'tile' | 'counter' | 'joinery' | 'window';
export type TilePattern = 'subway' | 'hex';
export type LightRigId = 'morning' | 'noon' | 'cloudy' | 'sunset' | 'dusk' | 'night';

export interface FinishSlot {
  id: string;
  label: string;
  surface: SurfaceKind;
  materials: string[];
  defaultHex: string;
  swatches: string[];
  defaultFinish: FinishLevel;
}

export interface SlotStyle { hex: string; finish: FinishLevel }

export interface FinishState {
  slots: Record<string, SlotStyle>;
  light: LightRigId;
  tile: TilePattern;
}

export interface LightRig {
  id: LightRigId;
  label: string;
  sky: string;
  ambient: { color: string; intensity: number };
  key: { color: string; intensity: number; position: [number, number, number] };
  fill: { color: string; intensity: number; position: [number, number, number] };
  /** Tint written onto the window-glass material. */
  window: string;
  exposure: number;
}

export const ROUGHNESS: Record<FinishLevel, number> = { matte: 0.86, satin: 0.46, gloss: 0.12 };
export const FINISH_LABELS: Record<FinishLevel, string> = { matte: 'Matte', satin: 'Satin', gloss: 'Gloss' };

const WALLS = ['Mat_Wall_Cream', 'Mat_Wall_Cap_White'];
const TILE = ['Mat_White_Subway_Tile', 'Mat_Shower_Fiberglass'];
const COUNTER = ['Mat_SaltPepper_Granite', 'Mat_Cultured_Marble'];
const JOINERY = ['Mat_Door_White', 'Mat_Furniture_White', 'Mat_Furniture_Trim'];

export const FINISH_SLOTS: FinishSlot[] = [
  {
    id: 'walls', label: 'Walls', surface: 'wall', materials: WALLS,
    defaultHex: '#ece5d8', defaultFinish: 'matte',
    swatches: ['#ece5d8', '#f4efe6', '#d9c7a9', '#b7c0ad', '#c9a58c', '#aebcc2', '#5c5852', '#b97a5c'],
  },
  {
    id: 'wood', label: 'Wood floor', surface: 'wood-floor', materials: ['Mat_GrayOak_LVP'],
    defaultHex: '#a98a62', defaultFinish: 'satin',
    swatches: ['#a98a62', '#6f5138', '#c2ab8a', '#4e3d30', '#c08a52', '#8a8175'],
  },
  {
    id: 'bath-floor', label: 'Bath floor', surface: 'bath-floor', materials: ['Mat_Bath_Stone_LVP'],
    defaultHex: '#b9ae9c', defaultFinish: 'satin',
    swatches: ['#b9ae9c', '#6a6d6e', '#c9b69a', '#4a4a4a', '#cfc8bb'],
  },
  {
    id: 'tile', label: 'Bath & kitchen tile', surface: 'tile', materials: TILE,
    defaultHex: '#f2efe8', defaultFinish: 'gloss',
    swatches: ['#f2efe8', '#e8e0d2', '#aeb8a5', '#bcd2d8', '#d9b8b0', '#4c4a47', '#d3c1a2'],
  },
  {
    id: 'counter', label: 'Counters', surface: 'counter', materials: COUNTER,
    defaultHex: '#d7d4cc', defaultFinish: 'satin',
    swatches: ['#d7d4cc', '#e6ded0', '#555b57', '#7a5a3c', '#c9c2b4'],
  },
  {
    id: 'joinery', label: 'Doors & joinery', surface: 'joinery', materials: JOINERY,
    defaultHex: '#eeeae2', defaultFinish: 'satin',
    swatches: ['#eeeae2', '#b9b3a8', '#a9b3a2', '#4e4a45', '#a9875e'],
  },
];

export const LIGHT_RIGS: LightRig[] = [
  {
    id: 'morning', label: 'Morning', sky: '#c9b99d', exposure: 1.05,
    ambient: { color: '#ffe6c4', intensity: 0.52 },
    key: { color: '#ffd9a8', intensity: 1.5, position: [6, 8, 4] },
    fill: { color: '#cfe0ea', intensity: 0.32, position: [-6, 4, -3] },
    window: '#bcd7e6',
  },
  {
    id: 'noon', label: 'Noon', sky: '#d8d0c0', exposure: 1.05,
    ambient: { color: '#fff6e6', intensity: 0.8 },
    key: { color: '#fff4e0', intensity: 1.9, position: [4, 12, 6] },
    fill: { color: '#dfe8ee', intensity: 0.38, position: [-6, 6, -4] },
    window: '#cfe6f2',
  },
  {
    id: 'cloudy', label: 'Cloudy', sky: '#a9a49a', exposure: 1.02,
    ambient: { color: '#e9e5da', intensity: 0.72 },
    key: { color: '#e8e4d8', intensity: 0.6, position: [2, 10, 5] },
    fill: { color: '#c7ccd0', intensity: 0.45, position: [-5, 5, -6] },
    window: '#aebcc4',
  },
  {
    id: 'sunset', label: 'Sunset', sky: '#b97a55', exposure: 1.08,
    ambient: { color: '#ffd2a8', intensity: 0.42 },
    key: { color: '#ff9d5c', intensity: 1.7, position: [-6, 4, 3] },
    fill: { color: '#9a7a9e', intensity: 0.22, position: [5, 3, -5] },
    window: '#e8a06a',
  },
  {
    id: 'dusk', label: 'Dusk', sky: '#5c4d61', exposure: 1.1,
    ambient: { color: '#c8b4d4', intensity: 0.3 },
    key: { color: '#b48ac0', intensity: 0.55, position: [-4, 3, 6] },
    fill: { color: '#6a7a9e', intensity: 0.18, position: [5, 4, -4] },
    window: '#7a6f9e',
  },
  {
    id: 'night', label: 'Night', sky: '#161d28', exposure: 1.12,
    ambient: { color: '#9fb4d8', intensity: 0.16 },
    key: { color: '#8fa8d8', intensity: 0.28, position: [-3, 6, 4] },
    fill: { color: '#f3b562', intensity: 0.12, position: [4, 3, -2] },
    window: '#2a3a55',
  },
];

export const lightRig = (id: LightRigId): LightRig => LIGHT_RIGS.find((r) => r.id === id) ?? LIGHT_RIGS[1];

export function initialFinishState(): FinishState {
  return {
    slots: Object.fromEntries(FINISH_SLOTS.map((s) => [s.id, { hex: s.defaultHex, finish: s.defaultFinish }])),
    light: 'noon',
    tile: 'subway',
  };
}

export interface MaterialGroup {
  materials: THREE.Material[];
  meshes: THREE.Mesh[];
}

/** Group every mesh material in a loaded GLB by its (stable) material name. */
export function groupMaterialsByName(root: THREE.Object3D): Map<string, MaterialGroup> {
  const groups = new Map<string, MaterialGroup>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      const name = material.name || 'unnamed';
      let group = groups.get(name);
      if (!group) groups.set(name, (group = { materials: [], meshes: [] }));
      if (!group.materials.includes(material)) group.materials.push(material);
      if (!group.meshes.includes(mesh)) group.meshes.push(mesh);
    }
  });
  return groups;
}

/** A material we can safely recolour (GLTFLoader emits standard/physical materials). */
export function colorMaterial(material: THREE.Material): THREE.MeshStandardMaterial | null {
  return (material as THREE.MeshStandardMaterial).isMeshStandardMaterial ? (material as THREE.MeshStandardMaterial) : null;
}

/** Paint one slot's colour + roughness onto every material that belongs to it. */
export function applySlotStyle(groups: Map<string, MaterialGroup>, slot: FinishSlot, style: SlotStyle): number {
  let painted = 0;
  for (const name of slot.materials) {
    const group = groups.get(name);
    if (!group) continue;
    for (const material of group.materials) {
      const standard = colorMaterial(material);
      if (!standard) continue;
      standard.color.set(style.hex);
      standard.roughness = ROUGHNESS[style.finish];
      standard.needsUpdate = true;
      painted += 1;
    }
  }
  return painted;
}

/** Tile surfaces are the only ones that swap their map, so keep repeats separate. */
export function tileRepeat(materialName: string): [number, number] {
  return materialName === 'Mat_White_Subway_Tile' ? [5, 2] : [2, 2];
}

function hexToRgba(hex: string, alpha = 1): string {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
}

/**
 * Draw a tileable subway or hex pattern on a canvas. Returns null off-DOM
 * (unit tests in node) so callers can keep the existing map.
 */
export function makeTileTexture(pattern: TilePattern, tileHex: string, groutHex = '#cfc8bb', size = 512): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = groutHex;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = hexToRgba(tileHex);

  if (pattern === 'subway') {
    const brickW = 128;
    const brickH = 44;
    const gap = 5;
    for (let row = -1; row < size / brickH + 1; row++) {
      const offset = row % 2 === 0 ? 0 : -brickW / 2;
      for (let col = -1; col < size / brickW + 1; col++) {
        ctx.beginPath();
        ctx.roundRect(col * brickW + offset + gap / 2, row * brickH + gap / 2, brickW - gap, brickH - gap, 4);
        ctx.fill();
      }
    }
  } else {
    const r = 52;
    const w = Math.sqrt(3) * r;
    const h = 2 * r;
    for (let row = -1; row < size / (h * 0.75) + 1; row++) {
      for (let col = -1; col < size / w + 1; col++) {
        const cx = col * w + (row % 2 === 0 ? 0 : w / 2);
        const cy = row * h * 0.75;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const angle = (Math.PI / 180) * (60 * i - 30);
          const px = cx + (r - 3) * Math.cos(angle);
          const py = cy + (r - 3) * Math.sin(angle);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
