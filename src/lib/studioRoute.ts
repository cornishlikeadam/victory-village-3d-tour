// Hash routes for the Spatial Studio: #/studio, #/studio/<planId>, #/studio/<planId>/<poiId>.
export interface StudioRoute { planId: string | null; poiId: string | null }

export function parseStudioHash(hash: string): StudioRoute | null {
  const m = /^#\/studio(?:\/([a-z0-9-]+))?(?:\/([a-z0-9-]+))?\/?$/.exec(hash);
  return m ? { planId: m[1] ?? null, poiId: m[2] ?? null } : null;
}

export function studioHash(planId: string, poiId: string | null): string {
  return poiId ? `#/studio/${planId}/${poiId}` : `#/studio/${planId}`;
}
