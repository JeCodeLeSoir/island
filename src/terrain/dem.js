export async function loadTerrarium(bounds, zoom) {
  const n = 2 ** zoom;
  const tilePos = (lon, lat) => ({ x: (lon + 180) / 360 * n, y: (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n });
  const nw = tilePos(bounds.west, bounds.north), se = tilePos(bounds.east, bounds.south), tiles = new Map(), jobs = [];
  for (let x = Math.floor(nw.x); x <= Math.floor(se.x); x++) for (let y = Math.floor(nw.y); y <= Math.floor(se.y); y++) jobs.push((async () => {
    const response = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`);
    if (!response.ok) throw new Error(`DEM ${x}/${y}: HTTP ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob()), canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(bitmap, 0, 0); bitmap.close();
    tiles.set(`${x}/${y}`, context.getImageData(0, 0, 256, 256).data);
  })());
  await Promise.all(jobs); return { tiles, tilePos };
}

export function elevationAt(dem, lat, lon) {
  const p = dem.tilePos(lon, lat), tx = Math.floor(p.x), ty = Math.floor(p.y), data = dem.tiles.get(`${tx}/${ty}`);
  if (!data) return 0;
  const px = Math.min(255, Math.max(0, Math.round((p.x - tx) * 255))), py = Math.min(255, Math.max(0, Math.round((p.y - ty) * 255))), i = (py * 256 + px) * 4;
  return Math.max(0, data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768);
}

