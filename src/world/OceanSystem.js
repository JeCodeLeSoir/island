import * as THREE from 'three';
import { color, linearDepth, positionWorld, screenUV, time, vec2, viewportDepthTexture, viewportLinearDepth, viewportSharedTexture } from 'three/tsl';
import { voronoi2d } from 'three/addons/tsl/math/voronoiNoise.js';
import { OCEAN } from '../config.js?v=webgpu-187f';

export class OceanSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'ocean-system';
    scene.add(this.group);
    this.build();
  }

  build() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(OCEAN.size + 2, OCEAN.size + 2),
      // Matériau non éclairé : le fond reste sombre même face au soleil.
      new THREE.MeshBasicNodeMaterial({ color: 0x003447, side: THREE.DoubleSide })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = OCEAN.floorY;
    floor.name = 'global-deep-ocean-shadow';
    this.group.add(floor);

    const flowTime = time.mul(.075);
    const waterUV = positionWorld.xz.mul(.18);
    const layer0 = voronoi2d(waterUV.mul(1.7), flowTime);
    const layer1 = voronoi2d(waterUV.mul(.85), flowTime.mul(.72));
    const intensity = layer0.mul(layer1);
    const surfaceColor = intensity.mul(.7).mix(color(0x006f91), color(0x42b9cf));

    const depth = linearDepth();
    const waterDepth = viewportLinearDepth.sub(depth);
    const depthEffect = waterDepth.remapClamp(-.001, .025);
    const refractionUV = screenUV.add(vec2(intensity.sub(.25).mul(.012), intensity.mul(.018)));
    const refractedDepth = linearDepth(viewportDepthTexture(refractionUV)).sub(depth);
    const refractionAmount = refractedDepth.remapClamp(0, .07);
    const finalUV = refractedDepth.lessThan(0).select(screenUV, refractionUV);
    const refractedScene = viewportSharedTexture(finalUV);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = surfaceColor;
    material.backdropNode = depthEffect.mix(
      viewportSharedTexture(),
      refractedScene.mul(refractionAmount.mix(.72, surfaceColor))
    ).mul(color(0xb9e8ef));
    material.backdropAlphaNode = refractionAmount.oneMinus();
    material.transparent = true;
    material.depthWrite = false;

    this.water = new THREE.Mesh(new THREE.BoxGeometry(OCEAN.size, .008, OCEAN.size), material);
    this.water.position.y = OCEAN.levelY;
    this.water.name = 'backdrop-depth-water';
    this.water.renderOrder = 1;
    this.group.add(this.water);
  }

  update() {}
}
