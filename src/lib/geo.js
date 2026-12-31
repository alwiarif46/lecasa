// GPS helpers for site check-in. No paid service: the phone gives the location,
// distance is worked out here.
export const DEFAULT_RADIUS = 200; // metres
export const DEFAULT_START = "09:30";
export const LATE_MINUTES = 15; // after start time
export const MISSING_MINUTES = 30; // after start time, not checked in

export function distanceM(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export const fmtDistance = (m) => (m == null ? "—" : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

export const siteHasLocation = (site) => Number.isFinite(Number(site?.lat)) && Number.isFinite(Number(site?.lng)) && site.lat !== "" && site.lng !== "";
export const sitePoint = (site) => (siteHasLocation(site) ? { lat: Number(site.lat), lng: Number(site.lng) } : null);

// Reads "34.07, 74.81" or a Google Maps link (…/@34.07,74.81,17z or ?q=34.07,74.81).
export function parseLocation(text) {
  const s = String(text || "");
  const m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export const mapsLink = (p) => (p ? `https://www.google.com/maps?q=${p.lat},${p.lng}` : null);

export function getPosition({ timeout = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This phone or browser cannot share location."));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) }),
      (err) =>
        reject(
          new Error(
            err.code === 1
              ? "Location is blocked. Allow location for this site in the browser settings, then try again."
              : err.code === 3
                ? "Could not get a GPS fix in time. Step outside or near a window and try again."
                : "Could not read the location. Turn on GPS and try again."
          )
        ),
      { enableHighAccuracy: true, timeout, maximumAge: 15000 }
    );
  });
}

export const nowParts = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, at: d.toISOString() };
};
export const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
};
export const nowMinutes = () => {
  if (globalThis.LECASA_TZ) {
    const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: globalThis.LECASA_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number);
    return h * 60 + m;
  }
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/**
 * Where everyone deployed to a site stands today.
 * people: [{ id, name, type: "staff"|"contractor", site }], checkins: today's SiteCheckin rows.
 */
export function dayStatus(people, checkins, { isToday = true } = {}) {
  return people.map((p) => {
    const mine = checkins.filter((c) => c.person_id === p.id && c.site_id === p.site.id).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const firstIn = mine.find((c) => c.kind === "in");
    const last = mine[mine.length - 1];
    const start = minutesOf(p.site.start_time || DEFAULT_START);
    let key;
    if (!firstIn) key = isToday && start != null && nowMinutes() < start + MISSING_MINUTES ? "expected" : "missing";
    else if (last.kind === "out") key = "left";
    else key = last.within === false ? "away" : "on_site";
    const late = firstIn && start != null && minutesOf(firstIn.time) > start + LATE_MINUTES;
    return { ...p, checkins: mine, firstIn, last, state: key, late };
  });
}

export const STATUS = {
  on_site: { label: "On site", tone: "green" },
  away: { label: "Checked in away from site", tone: "red" },
  left: { label: "Checked out", tone: "gray" },
  expected: { label: "Not in yet", tone: "blue" },
  missing: { label: "Not checked in", tone: "amber" },
};
