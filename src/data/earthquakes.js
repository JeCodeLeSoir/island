import { CENTER, MAX_RADIUS_KM } from '../config.js';
import { haversine } from '../geo.js';

export async function fetchEarthquakes(periodDays) {
  const start = new Date(Date.now() - periodDays * 86400000).toISOString();
  const end = new Date(Date.now() + 3600000).toISOString();
  const url = `https://ws.ipgp.fr/fdsnws/event/1/query?starttime=${encodeURIComponent(start)}&endtime=${encodeURIComponent(end)}&contributor=OVPF&minlatitude=-23&maxlatitude=-19&minlongitude=53&maxlongitude=58&format=csv&orderby=time&nodata=404`;
  const response = await fetch(url, { headers: { Accept: 'text/plain' } });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Catalogue OVPF HTTP ${response.status}`);
  return parseCsv(await response.text());
}

function parseCsv(text) {
  if (!text.trim()) return [];
  return text.trim().split(/\r?\n/).map(line => {
    const c = line.split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/);
    return {
      id: c[0], time: Date.parse(c[1]), lat: Number(c[2]), lon: Number(c[3]),
      depth: Math.max(0, Number(c[4]) || 0), mag: Number(c[5]) || 0,
      place: (c[6] || 'La Réunion').replace(/^\"|\"$/g, '')
    };
  }).filter(event => Number.isFinite(event.lat) && Number.isFinite(event.lon) && haversine(CENTER.lat, CENTER.lon, event.lat, event.lon) <= MAX_RADIUS_KM)
    .sort((a, b) => b.time - a.time);
}

