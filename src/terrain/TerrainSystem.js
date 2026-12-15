import * as THREE from 'three';
import { TERRAIN } from '../config.js?v=webgpu-187f';
import { pointInPolygon, project, unproject } from '../geo.js';
import { elevationAt, loadTerrarium } from './dem.js';

const landmarks = [
  ['PITON DES NEIGES',-21.099,55.479,0xffe6b0,.92], ['PITON DE LA FOURNAISE',-21.2444,55.7089,0xff9a70,.92],
  ['Saint-Denis',-20.8789,55.4481,0xd7eee5,.62], ['Saint-Paul',-21.009,55.269,0xd7eee5,.62], ['Saint-Pierre',-21.3393,55.4781,0xd7eee5,.62]
];

export class TerrainSystem {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); this.group.name = 'terrain-chunks'; scene.add(this.group); }
  async load() {
    const [response, dem] = await Promise.all([fetch('https://geo.api.gouv.fr/communes?codeDepartement=974&format=geojson&geometry=contour'), loadTerrarium(TERRAIN.bounds, TERRAIN.demZoom)]);
    if (!response.ok) throw new Error(`Contour HTTP ${response.status}`);
    this.dem = dem; this.rings = extractRings(await response.json()); if (!this.rings.length) throw new Error('Contour vide');
    this.build(); this.addCoast(); this.addLandmarks(); return this;
  }
  isLand(x, z) { return this.rings.some(ring => pointInPolygon(x, z, ring)); }
  heightAt(lat, lon) { return TERRAIN.landY + elevationAt(this.dem, lat, lon) * TERRAIN.verticalScale; }
  sample(x, z) {
    if (!this.isLand(x, z)) return { y: TERRAIN.seaFloorY, elevation: 0, land: false };
    const { lat, lon } = unproject(x, z), elevation = elevationAt(this.dem, lat, lon);
    return { y: TERRAIN.landY + elevation * TERRAIN.verticalScale, elevation, land: true };
  }
  build() {
    const all = this.rings.flat(), xs = all.map(p => p[0]), zs = all.map(p => p[1]), pad = 2;
    const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad, minZ = Math.min(...zs) - pad, maxZ = Math.max(...zs) + pad;
    const width = (maxX - minX) / TERRAIN.chunks, depth = (maxZ - minZ) / TERRAIN.chunks;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: .01 });
    for (let cz = 0; cz < TERRAIN.chunks; cz++) for (let cx = 0; cx < TERRAIN.chunks; cx++) {
      const mesh = new THREE.Mesh(this.makeChunk(minX + cx * width, minZ + cz * depth, width, depth), this.material);
      mesh.name = `terrain-${cx}-${cz}`; mesh.userData.chunk = { x: cx, z: cz }; this.group.add(mesh);
    }
  }
  makeChunk(x0, z0, width, depth) {
    const positions = [], normals = [], colors = [], indices = [], n = TERRAIN.segments;
    const low = new THREE.Color(0x235c45), mid = new THREE.Color(0x4f8555), high = new THREE.Color(0x9b9f70), rock = new THREE.Color(0xc0ad88), floor = new THREE.Color(0x003447);
    for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) {
      // Même formule globale sur chaque bord : aucun T-junction, aucune fissure entre tuiles.
      const x = x0 + width * ix / n, z = z0 + depth * iz / n, s = this.sample(x, z); positions.push(x, s.y, z);
      // Différence centrée mondiale : même normale sur les deux côtés d'une frontière.
      const epsilon = .18, left = this.sample(x - epsilon, z).y, right = this.sample(x + epsilon, z).y;
      const down = this.sample(x, z - epsilon).y, up = this.sample(x, z + epsilon).y;
      const normal = new THREE.Vector3(left - right, epsilon * 2, down - up).normalize();
      normals.push(normal.x, normal.y, normal.z);
      if (!s.land) colors.push(floor.r, floor.g, floor.b); else { const t = THREE.MathUtils.clamp(s.elevation / 3070, 0, 1), c = t < .58 ? low.clone().lerp(mid, t / .58) : mid.clone().lerp(t > .86 ? rock : high, (t - .58) / .42); colors.push(c.r, c.g, c.b); }
    }
    const row = n + 1; for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) { const a = iz * row + ix, b = a + 1, d = a + row, c = d + 1; indices.push(a,d,b,b,d,c); }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.setIndex(indices); geometry.computeBoundingSphere(); return geometry;
  }
  addCoast() {
    const points = []; for (const ring of this.rings) for (let i = 0; i < ring.length - 1; i++) points.push(new THREE.Vector3(ring[i][0], TERRAIN.landY + .04, ring[i][1]), new THREE.Vector3(ring[i+1][0], TERRAIN.landY + .04, ring[i+1][1]));
    this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0xb8f1d8, transparent: true, opacity: .58 })));
  }
  addLandmarks() { for (const [name,lat,lon,color,scale] of landmarks) { const p = project(lat,lon); p.y = this.heightAt(lat,lon)+.9; const sprite = label(name,color); sprite.position.copy(p); sprite.scale.set(13*scale,3.2*scale,1); this.group.add(sprite); } }
  update(camera, target) { const visible = camera.position.distanceTo(target) >= 38; this.group.traverse(o => { if (o.userData.landmark) o.visible = visible; }); }
}

function extractRings(data) {
  const rings = []; for (const feature of data.features) { const g = feature.geometry, polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []; for (const polygon of polygons) { const ring = polygon[0].map(([lon,lat]) => { const p = project(lat,lon); return [p.x,p.z]; }); if (ring.length > 3) rings.push(ring); } } return rings;
}
function label(text,color) {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;const ctx=canvas.getContext('2d');ctx.font='600 25px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='rgba(4,14,12,.76)';ctx.roundRect(16,14,480,68,18);ctx.fill();ctx.strokeStyle='rgba(180,235,213,.24)';ctx.stroke();ctx.fillStyle=`#${new THREE.Color(color).getHexString()}`;ctx.fillText(text,256,49);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false}));sprite.renderOrder=4;sprite.userData.landmark=true;return sprite;
}
