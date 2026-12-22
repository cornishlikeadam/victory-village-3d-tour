// The bundled profile file, ready to use. Another site can skip this module and
// pass its own JSON to resolveProfile().
import profilesJson from './profiles.json';
import { resolveProfile, type FinishProfiles, type ResolvedProfile } from './profiles';

export const FINISH_PROFILES = profilesJson as unknown as FinishProfiles;
export const resolveBundledProfile = (materialNames: Iterable<string>): ResolvedProfile => resolveProfile(FINISH_PROFILES, materialNames);
