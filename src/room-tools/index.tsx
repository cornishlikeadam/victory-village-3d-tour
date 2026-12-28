// The room's tools, side by side. Each loads only when it is first opened.
import { Suspense, lazy, useEffect } from 'react';
import { Armchair, Columns2, Move, PaintRoller, Smartphone, Sun } from 'lucide-react';
import { useGlide } from '../lib/glide';
import type { RoomTool, ToolContext, ToolId, ToolSceneProps } from './contract';
import { HandBackdrop } from './hand/HandBackdrop';
import { ArrangedFurniture } from './arrange/ArrangedFurniture';
import './room-tools.css';

const TOOLS: RoomTool[] = [
  { id: 'arrange', label: 'Arrange', Icon: Move, hint: 'Drag a piece to move it · drag empty space to turn the room', Panel: lazy(() => import('./arrange/ArrangePanel')), Scene: lazy(() => import('./arrange/ArrangeScene')) },
  { id: 'sun', label: 'Sun', Icon: Sun, Panel: lazy(() => import('./sun/SunPanel')), Scene: lazy(() => import('./sun/SunScene')) },
  { id: 'fit', label: 'Will it fit', Icon: Armchair, hint: 'Move the piece on the plan', Panel: lazy(() => import('./fit/FitPanel')), Scene: lazy(() => import('./fit/FitScene')) },
  { id: 'wipe', label: 'Compare', Icon: Columns2, Panel: lazy(() => import('./wipe/WipePanel')) },
  { id: 'table', label: 'On your table', Icon: Smartphone, Panel: lazy(() => import('./table/TablePanel')) },
];
export const toolById = (id: ToolId) => TOOLS.find((t) => t.id === id);

export function ToolTabs({ tool, onTool, modelUnavailable }: { tool: ToolId; onTool: (tool: ToolId) => void; modelUnavailable: boolean }) {
  const ref = useGlide<HTMLDivElement>();
  // A strip that scrolls sideways on a phone keeps the open tool in sight.
  useEffect(() => { ref.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [ref, tool]);
  return (
    <div ref={ref} className="room-tabs glide" role="group" aria-label="Room tools">
      <button type="button" aria-pressed={tool === 'finish'} disabled={modelUnavailable} onClick={() => onTool('finish')}><PaintRoller size={16} strokeWidth={1.5} aria-hidden="true" />Finishes</button>
      {TOOLS.map(({ id, label, Icon, Scene }) => (
        <button key={id} type="button" aria-pressed={tool === id} disabled={modelUnavailable && Boolean(Scene)} onClick={() => onTool(id)}><Icon size={16} strokeWidth={1.5} aria-hidden="true" />{label}</button>
      ))}
    </div>
  );
}

export function ToolPanel({ tool, ...context }: { tool: ToolId } & ToolContext) {
  const Panel = toolById(tool)?.Panel;
  return Panel ? <Suspense fallback={<p className="room-tool-wait" role="status">Opening…</p>}><div className="room-tool" data-tool={tool}><Panel {...context} /></div></Suspense> : null;
}

/** Always in the open room, whichever tool is showing, so moved furniture stays moved. */
export function ToolScene({ tool, ...props }: { tool: ToolId } & ToolSceneProps) {
  const Scene = toolById(tool)?.Scene;
  return (
    <>
      <ArrangedFurniture {...props} />
      {tool === 'arrange' && <HandBackdrop root={props.root} studio={props.studio} />}
      {Scene && <Suspense fallback={null}><Scene {...props} /></Suspense>}
    </>
  );
}
