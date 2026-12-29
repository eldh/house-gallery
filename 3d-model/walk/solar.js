import { MathUtils, Vector3 } from "./vendor.js";

const rad = Math.PI / 180;
const latitude = 59.796 * rad;
const longitude = 17.651 * rad;
// True bearing of the balcony normal (-Z). Footprints © OpenStreetMap
// contributors, ways 107576721 and 107576655. https://osm.org/copyright
const balconyBearing = 344.15;
const stockholmHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Stockholm",
  hourCycle: "h23",
  hour: "2-digit",
});

function stockholmTime(date, minutes) {
  // Try summer time first to select the first occurrence of the repeated
  // autumn hour. Clamp the missing spring hour to 03:00.
  const summer = Date.parse(date + "T00:00:00Z") + (minutes - 120) * 60000;
  const winter = summer + 3600000;
  const hour = Math.floor(minutes / 60) % 24;
  if (Number(stockholmHour.format(summer)) === hour) return summer;
  if (Number(stockholmHour.format(winter)) === hour) return winter;
  return winter - (minutes % 60) * 60000;
}

export function solarPosition(date, minutes) {
  const utc = stockholmTime(date, minutes);
  // US Naval Observatory, approximate solar coordinates (radians).
  // https://aa.usno.navy.mil/faq/sun_approx
  const days = (utc - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const anomaly = (357.529 + 0.98560028 * days) * rad;
  const mean = (280.459 + 0.98564736 * days) * rad;
  const ecliptic =
    mean + rad * (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly));
  const tilt = (23.439 - 0.00000036 * days) * rad;
  const ascension = Math.atan2(
    Math.cos(tilt) * Math.sin(ecliptic),
    Math.cos(ecliptic),
  );
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const hourAngle =
    (((utc / 86400000) % 1) - 0.5) * 2 * Math.PI + longitude + mean - ascension;

  const towardMeridian = Math.cos(declination) * Math.cos(hourAngle);
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north =
    Math.cos(latitude) * Math.sin(declination) -
    Math.sin(latitude) * towardMeridian;
  const up =
    Math.sin(latitude) * Math.sin(declination) +
    Math.cos(latitude) * towardMeridian;
  const altitude = Math.asin(up) / rad;
  const azimuth = (Math.atan2(east, north) / rad + 360) % 360;
  const bearing = (azimuth - balconyBearing) * rad;
  const horizontal = Math.hypot(north, east);
  const direction = new Vector3(
    horizontal * Math.sin(bearing),
    up,
    -horizontal * Math.cos(bearing),
  );
  const day = MathUtils.smoothstep(altitude, -7, 15);
  return { altitude, azimuth, direction, day };
}
