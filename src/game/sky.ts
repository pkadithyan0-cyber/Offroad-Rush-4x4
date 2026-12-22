// A photographed sky, the light that comes from it, and fog in the same colour.
import * as THREE from 'three';
import type { Look } from './themes';

/** three's filmic tone curve, for one colour. */
function filmic(c: THREE.Color, exposure: number) {
  const m = (a: number[], r: number, g: number, b: number) => [a[0] * r + a[1] * g + a[2] * b, a[3] * r + a[4] * g + a[5] * b, a[6] * r + a[7] * g + a[8] * b];
  const k = exposure / 0.6;
  const v = m([0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777], c.r * k, c.g * k, c.b * k)
    .map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  const [r, g, b] = m([1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602], v[0], v[1], v[2]);
  return new THREE.Color().setRGB(Math.max(0, r), Math.max(0, g), Math.max(0, b));
}
/** The colour that looks like `wanted` once the tone curve has been applied, so fog meets the sky without a line. */
function beforeFilmic(wanted: THREE.Color, exposure: number) {
  const c = wanted.clone();
  for (let i = 0; i < 40; i++) {
    const got = filmic(c, exposure);
    for (const k of ['r', 'g', 'b'] as const) c[k] = THREE.MathUtils.clamp(c[k] * (1 + 0.7 * (wanted[k] / Math.max(got[k], 1e-4) - 1)), 0, 8);
  }
  return c;
}

export function sunDirection(look: Look, azimuth: [number, number, number]) {
  const a = Math.atan2(azimuth[2], azimuth[0]), up = THREE.MathUtils.degToRad(look.sunAt[1]);
  return new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
}

export function createSky(renderer: THREE.WebGLRenderer, picture: THREE.Texture, look: Look, sun: THREE.Vector3, haze: string) {
  const hazeColor = new THREE.Color(haze);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: {
      picture: { value: picture }, haze: { value: hazeColor }, below: { value: hazeColor.clone() },
      // Turns the picture so that its sun is where the shadows say it is.
      shift: { value: look.sunAt[0] - (Math.atan2(sun.z, sun.x) / (Math.PI * 2) + 0.5) },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D picture; uniform vec3 haze, below; uniform float shift;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float up = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
        vec3 color = texture2D(picture, vec2(atan(d.z, d.x) * 0.1591549 + 0.5 + shift, max(up, 0.004))).rgb;
        color = mix(mix(below, haze, smoothstep(-0.12, 0.0, d.y)), color, smoothstep(0.0, 0.13, d.y));
        // A little grain hides the steps between shades.
        color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 400.0;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1; // after solid objects, so hidden sky pixels cost nothing

  // Bake it once into soft light and reflections, with the ground's own colour below.
  const uniforms = material.uniforms, scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
  uniforms.below.value = new THREE.Color(look.bounce);
  scene.add(mesh);
  const light = pmrem.fromScene(scene, 0, 1, 2000).texture;
  pmrem.dispose();
  uniforms.below.value = hazeColor;
  return { mesh, light, fog: beforeFilmic(hazeColor, renderer.toneMappingExposure) };
}
