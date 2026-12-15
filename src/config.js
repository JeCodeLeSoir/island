export const CENTER = Object.freeze({ lat: -21.115, lon: 55.536 });
export const REUNION_TIME_ZONE = 'Indian/Reunion';
export const MAX_RADIUS_KM = 500;
export const TERRAIN = Object.freeze({
  bounds: { west: 55.18, east: 55.86, south: -21.42, north: -20.84 },
  demZoom: 10, chunks: 6, segments: 20,
  // Les sommets hors île restent sous le plan marin global : continuité sans carré visible.
  landY: -9.1, seaFloorY: -10.86, verticalScale: 1 / 260
});
export const OCEAN = Object.freeze({
  levelY: -9.28,
  floorY: -10.68,
  size: 1400,
  segments: 128
});


