// What every room tool is given. A tool is two halves that share a small store of
// their own: a Panel in the glass beside the picture, and a Scene inside the room's
// own canvas. The host (index.tsx) shows one tool at a time.
import type { ComponentType } from 'react';
import type * as THREE from 'three';
import type { LucideIcon } from 'lucide-react';
import type { FinishStudio } from '../finish-studio/studio';
import type { JourneyBuilding } from '../lib/journey';
import type { PlacedRoom } from '../tower/layout';

export interface ToolContext {
  roomId: string;
  number: string;
  building: JourneyBuilding;
  floor: number;
  /** The room's model file, as loaded in the stage. */
  glbUrl: string;
  poster?: string;
  plan?: string;
  /** Drawn from the plan; nobody has confirmed it on site. */
  estimate: boolean;
  /** Where the room stands in its building, with +x east-ish and +z south-ish. `yaw` turns the model into place. */
  placed?: PlacedRoom;
  reduce: boolean;
}
export interface ToolSceneProps extends ToolContext {
  /** The prepared model on screen: already moved so the room is centred, with the visitor's furniture layout applied. Never change its materials for good. */
  root: THREE.Object3D;
  studio: FinishStudio;
}
export type ToolId = 'finish' | 'arrange' | 'sun' | 'fit' | 'wipe' | 'table';
export interface RoomTool {
  id: Exclude<ToolId, 'finish'>;
  label: string;
  Icon: LucideIcon;
  /** Replaces "Drag to orbit · pinch to zoom" on the picture while the tool is open. */
  hint?: string;
  Panel: ComponentType<ToolContext>;
  Scene?: ComponentType<ToolSceneProps>;
}
