import { useState } from 'react';
import { foilNow } from '../lib/light';

/** Pearl foil stamped with the Victory Village monogram: VV, sail, sun and surf. It moves with the pointer, the scroll or the phone. */
export function Foil({ soft = false }: { soft?: boolean }) {
  const [start] = useState(foilNow);
  return <span className={soft ? 'foil is-soft' : 'foil'} style={start} aria-hidden="true"><i /><b><i /></b></span>;
}
