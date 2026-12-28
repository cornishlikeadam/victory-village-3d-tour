// Where the sun is over Savannah, from the NOAA solar equations (the ones behind the
// NOAA Solar Calculator, after Meeus). Good to a few hundredths of a degree this century.
// Pure: no DOM, no three.js.
export const SAVANNAH = { lat: 32.08, lon: -81.09 };
export interface Day { year: number; month: number; day: number }
/** Degrees. Azimuth runs clockwise from true north; altitude is geometric, without refraction. */
export interface SunPosition { altitude: number; azimuth: number }
/** Minutes after local midnight. */
export interface SunTimes { sunrise: number; noon: number; sunset: number }

const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const tan = (d: number) => Math.tan(d * RAD);
const wrap = (d: number) => ((d % 360) + 360) % 360;
/** Centre of the sun when its top edge meets the horizon, with refraction: the published sunrise. */
const RISE = -0.833;

/** Declination in degrees and the equation of time in minutes. */
function sunAt(utcMs: number): { declination: number; equation: number } {
  const t = (utcMs / 86400000 + 2440587.5 - 2451545) / 36525;
  const meanLongitude = wrap(280.46646 + t * (36000.76983 + t * 0.0003032));
  const anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const centre = sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) + sin(2 * anomaly) * (0.019993 - 0.000101 * t) + sin(3 * anomaly) * 0.000289;
  const node = 125.04 - 1934.136 * t;
  const longitude = meanLongitude + centre - 0.00569 - 0.00478 * sin(node);
  const tilt = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * cos(node);
  const y = tan(tilt / 2) ** 2;
  const equation = (4 / RAD) * (y * sin(2 * meanLongitude) - 2 * eccentricity * sin(anomaly) + 4 * eccentricity * y * sin(anomaly) * cos(2 * meanLongitude)
    - 0.5 * y * y * sin(4 * meanLongitude) - 1.25 * eccentricity * eccentricity * sin(2 * anomaly));
  return { declination: Math.asin(sin(tilt) * sin(longitude)) / RAD, equation };
}

export function sunPosition(utcMs: number, { lat, lon } = SAVANNAH): SunPosition {
  const { declination, equation } = sunAt(utcMs);
  const utcMinutes = (((utcMs / 60000) % 1440) + 1440) % 1440;
  const hourAngle = wrap((utcMinutes + equation + 4 * lon) / 4) - 180;
  const altitude = Math.asin(sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(hourAngle)) / RAD;
  // atan2 stays exact near noon and overhead, where the usual arccosine loses its digits.
  const azimuth = wrap(180 + Math.atan2(sin(hourAngle), cos(hourAngle) * sin(lat) - tan(declination) * cos(lat)) / RAD);
  return { altitude, azimuth };
}

const PARTS = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
/** The clock on a wall in Savannah. */
export function savannahClock(utcMs: number): Day & { minutes: number } {
  const p = Object.fromEntries(PARTS.formatToParts(utcMs).map((x) => [x.type, Number(x.value)]));
  return { year: p.year, month: p.month, day: p.day, minutes: p.hour * 60 + p.minute };
}
/** Minutes to add to UTC on this day: -240 in daylight saving time, -300 otherwise. Read at noon, so a changeover day uses its daytime clock. */
export function savannahOffset({ year, month, day }: Day): number {
  const noon = Date.UTC(year, month - 1, day, 17);
  const c = savannahClock(noon);
  return (Date.UTC(c.year, c.month - 1, c.day, 0, c.minutes) - noon) / 60000;
}
export const utcOf = (day: Day, minutes: number) => Date.UTC(day.year, day.month - 1, day.day) + (minutes - savannahOffset(day)) * 60000;
export const sunOn = (day: Day, minutes: number) => sunPosition(utcOf(day, minutes));

export function sunTimes(day: Day, { lat, lon } = SAVANNAH): SunTimes {
  const offset = savannahOffset(day);
  const midnight = utcOf(day, 0);
  /** side -1 sunrise, 0 noon, 1 sunset. Twice round, because the sun moves on between midnight and the event. */
  const event = (side: number) => {
    let minutes = 720;
    for (let i = 0; i < 3; i++) {
      const { declination, equation } = sunAt(midnight + minutes * 60000);
      const half = Math.acos(sin(RISE) / (cos(lat) * cos(declination)) - tan(lat) * tan(declination)) / RAD;
      minutes = 720 - 4 * lon - equation + offset + side * 4 * half;
    }
    return minutes;
  };
  return { sunrise: event(-1), noon: event(0), sunset: event(1) };
}
