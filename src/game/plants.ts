// Draws large numbers of the same model quickly. Close ones get the full model,
// distant ones a flat picture of it, and very distant small ones nothing at all.
import * as THREE from 'three';
import { model } from './assets';
import { BUILT, built } from './tropical';

export interface Placed { x: number; y: number; z: number; yaw: number; size: number; tilt?: number; tint?: THREE.Color }
export const wind = { value: 0 };
/** Leaves and grass have no shine. Without this they turn white against a low sun. */
export const matt = (fragment: string) => fragment.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.15; material.specularF90 = 0.0;');

/** A copy with plain numbers and its transform applied. Files store compact numbers that cannot be moved. */
function plain(mesh: THREE.Mesh) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = mesh.geometry.getAttribute(name);
    if (!a) continue;
    const n = Math.min(3, a.itemSize), list = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) list[i * n + k] = a.getComponent(i, k);
    out.setAttribute(name, new THREE.BufferAttribute(list, n));
  }
  if (mesh.geometry.index) out.setIndex(new THREE.BufferAttribute(Uint32Array.from(mesh.geometry.index.array), 1));
  return out.applyMatrix4(mesh.matrixWorld);
}

/** The meshes of one variant, ready to be drawn many times. */
function partsOf(name: string, node: string, sway: number) {
  const root = BUILT.includes(name) ? built(name) : model(`nature/${name}`), o = root.getObjectByName(node);
  if (!o) return null;
  root.updateMatrixWorld(true);
  const parts: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }[] = [];
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const geometry = plain(m), source = m.material as THREE.MeshStandardMaterial, leafy = source.alphaTest > 0;
    if (leafy) {
      // Light falls on a crown from above and shines through the leaves.
      const n = geometry.getAttribute('normal'), v = new THREE.Vector3();
      for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i).multiplyScalar(0.7); v.y += 0.75; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    }
    const material = source.clone();
    material.roughness = Math.max(source.roughness, 0.75);
    material.metalness = 0;
    material.vertexColors = !!geometry.getAttribute('color');
    if (sway || leafy) {
      const height = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute).max.y;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.wind = wind;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          {
            float grow = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.0), at = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
            float gust = sin(wind * 1.3 + at) + 0.5 * sin(wind * 2.9 + at * 2.3 + position.x * 0.6);
            transformed.xz += grow * grow * gust * ${(sway * height).toFixed(4)};
          }
          #endif`);
        shader.fragmentShader = matt(shader.fragmentShader);
        // Leaves let light through, so they look brighter and greener than their picture.
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 1.3), 0.0) * ${leafy ? '1.12' : '1.6'};`);
        // Leaves are lit as part of a round crown, whichever side of the card is seen.
        if (leafy) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      };
      material.customProgramCacheKey = () => `plant${sway}${leafy}${height.toFixed(2)}`;
    }
    parts.push({ geometry, material });
  });
  return parts;
}

interface Options {
  /** Full model up to here, in metres. */
  near: number;
  /** Flat picture up to here. */
  far?: number;
  shadow?: boolean; sway?: number;
}
export class Crowd {
  readonly group = new THREE.Group();
  private readonly count: number;
  private readonly matrices: Float32Array;
  private readonly colors: Float32Array;
  private readonly at: Float32Array;
  private readonly levels: { until: number; meshes: THREE.InstancedMesh[] }[] = [];
  private readonly last = new THREE.Vector3(Infinity, 0, 0);

  constructor(name: string, node: string, items: Placed[], { near, far = 0, shadow = false, sway = 0 }: Options) {
    const n = this.count = items.length;
    this.matrices = new Float32Array(n * 16);
    this.colors = new Float32Array(n * 3).fill(1);
    this.at = new Float32Array(n * 3);
    const o = new THREE.Object3D();
    items.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(p.tilt ?? 0, p.yaw, 0, 'YXZ');
      o.scale.setScalar(p.size);
      o.updateMatrix();
      o.matrix.toArray(this.matrices, i * 16);
      p.tint?.toArray(this.colors, i * 3);
      this.at.set([p.x, p.y, p.z], i * 3);
    });
    const add = (part: string, until: number, cast: boolean) => {
      const parts = n ? partsOf(name, part, sway) : null;
      if (!parts) return;
      this.levels.push({ until, meshes: parts.map(({ geometry, material }) => {
        const mesh = new THREE.InstancedMesh(geometry, material, n);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        for (const a of [mesh.instanceMatrix, mesh.instanceColor]) a.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.count = 0;
        this.group.add(mesh);
        return mesh;
      }) });
    };
    add(node, near, shadow);
    if (far > near) add(`${node}-far`, far, false);
  }

  /** Sorts everything by distance again once the camera has moved a few metres. */
  update(eye: THREE.Vector3) {
    if (this.last.distanceToSquared(eye) < 16) return;
    this.last.copy(eye);
    const { levels, at } = this, filled = levels.map(() => 0);
    for (let i = 0; i < this.count; i++) {
      const d = Math.hypot(at[i * 3] - eye.x, at[i * 3 + 2] - eye.z), k = levels.findIndex((l) => d < l.until);
      if (k < 0) continue;
      const slot = filled[k]++;
      for (const m of levels[k].meshes) {
        m.instanceMatrix.array.set(this.matrices.subarray(i * 16, i * 16 + 16), slot * 16);
        m.instanceColor!.array.set(this.colors.subarray(i * 3, i * 3 + 3), slot * 3);
      }
    }
    levels.forEach(({ meshes }, k) => {
      for (const m of meshes) {
        m.count = filled[k];
        m.visible = filled[k] > 0;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, filled[k] * 16);
        m.instanceColor!.clearUpdateRanges();
        m.instanceColor!.addUpdateRange(0, filled[k] * 3);
        m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
      }
    });
  }
}
