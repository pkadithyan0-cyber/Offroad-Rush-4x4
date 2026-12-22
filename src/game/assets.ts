// Loads 3D models and textures once, and keeps them for the rest of the visit.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const models = new Map<string, Promise<THREE.Group>>(), ready = new Map<string, THREE.Group>();
const textures = new Map<string, Promise<THREE.Texture>>();

/** Progress of everything asked for since the last call of `track`. */
let asked = 0, finished = 0, listener: ((done: number) => void) | null = null;
export function track(onProgress: ((done: number) => void) | null) { asked = finished = 0; listener = onProgress; }
function counted<T>(promise: Promise<T>) {
  asked++;
  void promise.catch(() => {}).then(() => { finished++; listener?.(finished / asked); });
  return promise;
}
/** Tries again after a dropped connection. */
async function retry<T>(load: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await load(); } catch (e) {
      if (i === 2) throw e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
}

export function loadModel(path: string): Promise<THREE.Group> {
  let p = models.get(path);
  if (!p) {
    p = retry(() => loader.loadAsync(`/models/${path}.glb`)).then((g) => { ready.set(path, g.scene); return g.scene; });
    p.catch(() => models.delete(path)); // a later visit may try again
    models.set(path, p);
  }
  return counted(p);
}
/** A model that has already been loaded. */
export function model(path: string): THREE.Group {
  const m = ready.get(path);
  if (!m) throw new Error(`${path} is not loaded yet`);
  return m;
}
export const isLoaded = (path: string) => ready.has(path);

export function loadTexture(path: string, { color = true, repeat = true, mipmaps = true } = {}): Promise<THREE.Texture> {
  let p = textures.get(path);
  if (!p) {
    p = retry(() => new THREE.TextureLoader().loadAsync(`/textures/${path}`)).then((t) => {
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = mipmaps ? 8 : 1;
      if (!mipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
      return t;
    });
    p.catch(() => textures.delete(path));
    textures.set(path, p);
  }
  return counted(p);
}
