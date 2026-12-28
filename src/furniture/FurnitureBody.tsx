// The furniture panel on the directory pad: the same counts as the Furniture page, one building at a time.
import { BUILDING_NAMES } from '../lib/journey';
import { BUILDING_IDS } from '../pad/directory';
import type { Focus } from '../pad/state';
import { SOURCE_LABEL, addUp, bySource, floorsOf, sourceText } from './counts';
import { COUNT_ROOMS } from './data';
import './panel.css';

const COLUMNS = [['bed', 'Beds'], ['desk', 'Desks'], ['chair', 'Chairs'], ['storage', 'Storage'], ['sofa', 'Sofas']] as const;

export function FurnitureBody({ focus, onFocus }: { focus: Focus; onFocus: (f: Focus) => void }) {
  const rooms = COUNT_ROOMS.filter((r) => r.building === focus.building);
  const room = rooms.find((r) => r.id === focus.roomId);
  const total = addUp(rooms);
  return (
    <div className="pb pb-furniture">
      <div className="pb-row"><div className="pb-seg" role="group" aria-label="Building">
        {BUILDING_IDS.map((b) => <button key={b} type="button" aria-pressed={b === focus.building} onClick={() => onFocus({ building: b, floor: 1, roomId: null })}>{BUILDING_NAMES[b]}</button>)}
      </div></div>
      <table>
        <thead><tr><th scope="col">Floor</th>{COLUMNS.map(([id, name]) => <th key={id} scope="col">{name}</th>)}</tr></thead>
        <tbody>
          {floorsOf(rooms).map(({ floor, rooms: on }) => {
            const counts = addUp(on);
            return (
              <tr key={floor} data-on={floor === focus.floor ? '' : undefined}>
                <th scope="row"><button type="button" aria-label={`Floor ${floor}`} aria-pressed={floor === focus.floor && !room} onClick={() => onFocus({ building: focus.building, floor, roomId: null })}>{floor}</button></th>
                {COLUMNS.map(([id]) => <td key={id}>{counts[id]}</td>)}
              </tr>
            );
          })}
          {room && <tr className="is-room"><th scope="row">{room.number}</th>{COLUMNS.map(([id]) => <td key={id}>{room.counts[id] ?? 0}</td>)}</tr>}
        </tbody>
        <tfoot><tr><th scope="row">All</th>{COLUMNS.map(([id]) => <td key={id}>{total[id]}</td>)}</tr></tfoot>
      </table>
      <p>{room ? `${room.number}: ${sourceText(room)}.` : `${bySource(rooms).map((s) => `${s.rooms} rooms ${SOURCE_LABEL[s.source]}`).join(', ')}.`} A 0 means none is drawn.</p>
      <a href="#/furniture" target="_top">All the furniture counts</a>
    </div>
  );
}
