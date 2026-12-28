import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import type { ToolSceneProps } from '../contract';
import { buildGrid, checkPiece } from './grid';
import { frontDoor, roomMeshes } from './roomMeshes';
import { setFitRoom, useFit } from './store';

export default function FitScene({ roomId, root }: ToolSceneProps) {
  const invalidate = useThree((s) => s.invalidate);
  const { room, grid, piece } = useFit();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFitRoom(roomId, buildGrid(roomMeshes(root), frontDoor(root)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [roomId, root]);
  const verdict = useMemo(() => grid && piece && checkPiece(grid, piece), [grid, piece]);
  useEffect(() => { invalidate(); }, [piece, grid, invalidate]);
  if (room !== roomId || !grid || !piece) return null;
  return (
    <mesh position={[piece.x, grid.floorY + piece.h / 2 + 0.01, piece.z]} rotation={[0, piece.yaw, 0]}>
      <boxGeometry args={[piece.w, piece.h, piece.d]} />
      <meshBasicMaterial color={verdict?.fits ? '#2ee6a2' : '#ff525e'} transparent opacity={0.58} depthWrite={false} />
    </mesh>
  );
}
