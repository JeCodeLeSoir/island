import * as THREE from 'three';
import { CENTER } from './config.js';

const xScale = .65 * 111 * Math.cos(CENTER.lat * Math.PI / 180);
const zScale = .65 * 111;

export function project(lat, lon, depth = 0) {
  return new THREE.Vector3((lon - CENTER.lon) * xScale, -8 - Math.min(depth, 300) * .27, -(lat - CENTER.lat) * zScale);
}
export function unproject(x, z) { return { lon: CENTER.lon + x / xScale, lat: CENTER.lat - z / zScale }; }
export function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if (((zi > z) !== (zj > z)) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function haversine(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
export function bearingLabel(lat1, lon1, lat2, lon2) {
  const a = lat1 * Math.PI / 180, b = lat2 * Math.PI / 180, d = (lon2 - lon1) * Math.PI / 180;
  const angle = (Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) * 180 / Math.PI + 360) % 360;
  return ['N','NE','E','SE','S','SO','O','NO'][Math.round(angle / 45) % 8];
}

