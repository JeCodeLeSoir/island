import * as THREE from 'three/webgpu';
import { Break, Fn, If, float, smoothstep, texture3D, time, uniform, vec3, vec4 } from 'three/tsl';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { RaymarchingBox } from 'three/addons/tsl/utils/Raymarching.js';

const SIZE = 48;

export class CloudVolumeSystem {
  constructor(scene) {
    this.coverage = uniform(.45);
    this.opacity = uniform(.16);
    this.wind = uniform(new THREE.Vector2(.025, .008));
    this.texture = createDensityTexture();
    this.mesh = this.createMesh();
    scene.add(this.mesh);
  }

  createMesh() {
    const densityTexture = texture3D(this.texture, null, 0);
    const raymarchCloud = Fn(() => {
      const finalColor = vec4(0).toVar();
      RaymarchingBox(float(24), ({ positionRay }) => {
        const drift = vec3(time.mul(this.wind.x), float(0), time.mul(this.wind.y));
        const uv = positionRay.add(.5).add(drift).mod(1);
        const value = float(densityTexture.sample(uv).r).toVar();
        const threshold = float(.76).sub(this.coverage.mul(.38));
        value.assign(smoothstep(threshold.sub(.1), threshold.add(.1), value).mul(this.opacity));
        const shade = densityTexture.sample(uv.sub(vec3(.018, .025, .012))).r
          .sub(densityTexture.sample(uv.add(vec3(.018, .025, .012))).r);
        const light = vec3(.72, .79, .82).add(shade.mul(1.8));
        finalColor.rgb.addAssign(finalColor.a.oneMinus().mul(value).mul(light));
        finalColor.a.addAssign(finalColor.a.oneMinus().mul(value));
        If(finalColor.a.greaterThanEqual(.92), () => { Break(); });
      });
      return finalColor;
    });

    const material = new THREE.NodeMaterial();
    material.colorNode = raymarchCloud();
    material.side = THREE.BackSide;
    material.transparent = true;
    material.depthWrite = false;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    mesh.name = 'cloud-volume-webgpu';
    mesh.position.set(0, 18, 0);
    mesh.scale.set(230, 30, 200);
    mesh.renderOrder = 2;
    return mesh;
  }

  updateFromWeather(weather) {
    this.coverage.value = THREE.MathUtils.clamp((weather.cloud_cover ?? 0) / 100, .04, 1);
    this.opacity.value = THREE.MathUtils.lerp(.08, .24, this.coverage.value);
    const direction = (weather.wind_direction_10m ?? 90) * Math.PI / 180;
    const speed = THREE.MathUtils.clamp((weather.wind_speed_10m ?? 0) / 800, .005, .045);
    this.wind.value.set(Math.sin(direction) * speed, Math.cos(direction) * speed);
  }

  set visible(value) { this.mesh.visible = value; }
  get visible() { return this.mesh.visible; }
}

function createDensityTexture() {
  const data = new Uint8Array(SIZE ** 3), noise = new ImprovedNoise(), center = new THREE.Vector3();
  let index = 0;
  for (let z = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const nx = x / SIZE, ny = y / SIZE, nz = z / SIZE;
    const vertical = Math.max(0, 1 - Math.abs(ny - .48) * 2.15);
    const edge = Math.max(0, 1 - center.set(nx - .5, 0, nz - .5).length() * 1.45);
    const n1 = noise.noise(nx * 4.2, ny * 5.4, nz * 4.2) * .5 + .5;
    const n2 = noise.noise(nx * 10.1 + 8, ny * 12.3, nz * 10.1) * .5 + .5;
    data[index++] = Math.round(255 * THREE.MathUtils.clamp((n1 * .72 + n2 * .28) * vertical * edge, 0, 1));
  }
  const texture = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

