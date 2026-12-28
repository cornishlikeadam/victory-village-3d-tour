// The real building: architect plan on the outside, baked room models inside.
// TowerJourney owns the route. This view only draws it and reports clicks.
import { Canvas } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { JourneyBuilding, JourneyRoom } from '../lib/journey';
import { buildLayout, type BuildingLayout } from '../tower/layout';
import { TOWER_MODELS } from '../tower/models';
import { TowerScene, type TowerDrive } from '../tower/TowerScene';
import { straight } from '../tower/orbit';
import type { Picked } from '../tower/world';

export function useBuildingLayout(building: JourneyBuilding, rooms: JourneyRoom[]): BuildingLayout {
  return useMemo(() => buildLayout(building, rooms, TOWER_MODELS), [building, rooms]);
}

export function BuildingStage({
  label, layout, active, view, floorIndex, roomId, entering, reduce, onPick, onEntered, onLoaded, onLoadError,
}: {
  label: string;
  layout: BuildingLayout;
  active: boolean;
  view: 'building' | 'floor' | 'hall';
  floorIndex: number;
  roomId?: string;
  entering?: string;
  reduce: boolean;
  onPick: (picked: Picked) => void;
  onEntered: () => void;
  onLoaded?: () => void;
  onLoadError?: () => void;
}) {
  const drive = useRef<TowerDrive>({ ride: view === 'building' ? 0 : floorIndex + 1, stop: 0, ...straight() });
  const tags = useRef<HTMLDivElement>(null);
  const floor = layout.floors[floorIndex];
  const stop = useMemo(() => {
    if (!floor || !roomId) return 0;
    const index = floor.stations.findIndex((station) => station.roomId === roomId);
    return index < 0 ? 0 : index;
  }, [floor, roomId]);

  useLayoutEffect(() => {
    drive.current.ride = view === 'building' ? 0 : floorIndex + 1;
    drive.current.stop = stop;
  }, [floorIndex, stop, view]);

  return (
    <div className="tower-building" tabIndex={0} role="group" aria-label={`${label}. Arrow keys turn and tilt it, plus and minus zoom, zero resets.`}>
      <Canvas
        dpr={[1, 1.5]}
        frameloop="demand"
        resize={{ scroll: false, offsetSize: true }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        camera={{ fov: 36, near: 0.08, far: 900, position: [70, 28, 90] }}
        style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.16;
          gl.setClearColor('#12100e');
        }}
      >
        <TowerScene
          layout={layout}
          active={active}
          view={view}
          floorIndex={floorIndex}
          drive={drive}
          entering={entering}
          onEntered={onEntered}
          selectedRoom={roomId}
          reduceMotion={reduce}
          onPick={onPick}
          onLoaded={onLoaded}
          onLoadError={onLoadError}
          tags={tags}
        />
      </Canvas>
      <div ref={tags} className="tower-tags" aria-hidden="true">
        {floor?.commons.filter((c) => !c.outdoor && c.walkable).map((c) => <span key={c.id} className="is-common" data-common={c.id}>{c.title}</span>)}
        {floor?.rooms.map((room) => <span key={room.id} data-room={room.id}>{room.number}</span>)}
      </div>
    </div>
  );
}
