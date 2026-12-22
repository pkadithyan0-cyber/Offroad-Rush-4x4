// Things beside the road that guide the driver and bring colour: rails, arrow boards, flags, jumps, sunshades and huts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRandom } from '@/shared/noise';
import type { Theme } from '@/shared/tracks';
import { JUMP, PATH_HALF_WIDTH, type World } from '@/shared/world';
import { beam } from './bridges';
import { wind } from './plants';

/** Rail colours, flag colours */
export const PAINT: Record<Theme, { rail: [string, string]; flags: string[] }> = {
  mountain: { rail: ['#b5422c', '#ece6d8'], flags: ['#ff7a1a', '#f4efe2', '#2f7fd0'] },
  forest: { rail: ['#8a6238', '#c99a4b'], flags: ['#ffb02e', '#e2462c', '#f4efe2'] },
  desert: { rail: ['#f7f3ea', '#25a6b8'], flags: ['#ff4f6d', '#ffc531', '#1fb6c9', '#f7f3ea'] },
  rock: { rail: ['#d8362a', '#f2efe8'], flags: ['#e23b2e', '#f2efe8', '#ffc21a'] },
  jungle: { rail: ['#d59a2b', '#6b4a2b'], flags: ['#ffce2e', '#ef4e8b', '#36c275'] },
};

function board(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const chevrons = (turn: 1 | -1) => board(256, 128, (ctx) => {
  ctx.fillStyle = '#ffc81e'; ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#17150f'; ctx.lineWidth = 24;
  for (const x of [74, 134, 194]) {
    const tip = turn > 0 ? -26 : 26;
    ctx.beginPath(); ctx.moveTo(x - tip, 14); ctx.lineTo(x + tip, 64); ctx.lineTo(x - tip, 114); ctx.stroke();
  }
});

export function createRoadside(world: World, planks: THREE.Texture) {
  const group = new THREE.Group(), { rail, flags } = PAINT[world.def.theme], random = createRandom(61), o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const solid = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
  const show = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, yaw = 0, pitch = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(-pitch, yaw, 0, 'YXZ');
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number, place: (i: number) => THREE.Color | void) => {
    if (!count) return;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) {
      o.rotation.set(0, 0, 0); o.scale.setScalar(1);
      const color = place(i);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (color) mesh.setColorAt(i, color);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };

  // Guard rails
  const pair = rail.map((c) => new THREE.Color(c)), plain = new THREE.MeshStandardMaterial({ roughness: 0.65 }), { barriers } = world;
  many(mergeGeometries([new THREE.BoxGeometry(0.1, 0.24, 1).translate(0, 0.74, 0), new THREE.BoxGeometry(0.08, 0.16, 1).translate(0, 0.38, 0)]), plain, barriers.length, (i) => {
    const b = barriers[i];
    o.position.set(b.x, b.y, b.z); o.rotation.set(-b.pitch, b.yaw, 0); o.scale.z = b.length;
    return pair[i % 2];
  });
  many(new THREE.BoxGeometry(0.17, 1.5, 0.17).translate(0, 0.2, 0), solid('#5b4632'), barriers.length, (i) => { o.position.set(barriers[i].x, barriers[i].y, barriers[i].z); o.rotation.y = barriers[i].yaw; });

  // Arrow boards at sharp bends
  const post = mergeGeometries([-0.75, 0.75].map((x) => new THREE.BoxGeometry(0.1, 2.2, 0.1).translate(x, 0.6, 0.08)));
  many(post, solid('#4a4238'), world.arrows.length, (i) => { const a = world.arrows[i]; o.position.set(a.x, a.y, a.z); o.rotation.y = a.yaw; });
  for (const turn of [1, -1] as const) {
    const list = world.arrows.filter((a) => a.turn === turn);
    many(new THREE.PlaneGeometry(2, 1).rotateY(Math.PI).translate(0, 1.25, 0), new THREE.MeshStandardMaterial({ map: chevrons(turn), roughness: 0.6, side: THREE.DoubleSide }), list.length, (i) => { o.position.set(list[i].x, list[i].y, list[i].z); o.rotation.y = list[i].yaw; });
  }

  // Full-width jumps
  if (world.jumps.length) {
    const { width: w, length: l, rise } = JUMP, slope = Math.atan2(rise, l), run = Math.hypot(rise, l), wood = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.85 });
    const top = new THREE.BoxGeometry(w, 0.1, run), uv = top.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.6);
    top.rotateX(-slope).translate(0, rise / 2 - 0.02, 0);
    const arrow = board(256, 256, (ctx) => {
      ctx.strokeStyle = '#fff6dc'; ctx.lineWidth = 34;
      for (const y of [60, 130, 200]) { ctx.beginPath(); ctx.moveTo(48, y + 40); ctx.lineTo(128, y - 30); ctx.lineTo(208, y + 40); ctx.stroke(); }
    });
    const mark = new THREE.PlaneGeometry(3.4, 4.4).rotateX(-Math.PI / 2).rotateY(Math.PI).rotateX(-slope).translate(0, rise / 2 + 0.05, -0.2), marking = new THREE.MeshStandardMaterial({ map: arrow, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
    const frame = [beam([-w / 2, 0.05, l / 2 - 0.1], [w / 2, 0.05, l / 2 - 0.1], 0.2, 0.2), beam([-w / 2, rise * 0.55, l / 2 - 0.1], [w / 2, rise * 0.55, l / 2 - 0.1], 0.12, 0.2)];
    for (let i = 0; i < 6; i++) { const x = (i / 5 - 0.5) * (w - 0.2); frame.push(new THREE.BoxGeometry(0.2, rise + 0.7, 0.2).translate(x, rise / 2 - 0.4, l / 2 - 0.12)); }
    const legs = mergeGeometries(frame), edges = [0, 1].map((k) => mergeGeometries([-1, 1].flatMap((x) => [0, 1, 2].map((i) => new THREE.BoxGeometry(0.34, 0.16, run / 6).translate(x * (w / 2 - 0.15), 0.02, ((i * 2 + k + 0.5) / 6 - 0.5) * run).rotateX(-slope).translate(0, rise / 2, 0)))));
    for (const j of world.jumps) {
      const at = [j.x, j.y, j.z, j.yaw, j.pitch] as const;
      show(top, wood, ...at); show(legs, solid('#5c4330'), ...at); show(edges[0], solid(flags[0]), ...at); show(edges[1], solid('#f6f1e4'), ...at);
      show(mark, marking, ...at).castShadow = false;
    }
  }

  // Flags beside the start, the jumps and the bridges
  const poles: { x: number; y: number; z: number; yaw: number }[] = [];
  const flag = (index: number, side: number, offset = 8.6) => {
    const p = world.trackPose(index, side * offset);
    if (world.roadDistanceAt(p.x, p.z) < 7.4 || world.waterLevelAt(p.x, p.z) !== null || (world.shortcuts.length && world.pathDistanceAt(p.x, p.z) < PATH_HALF_WIDTH + 1)) return;
    poles.push({ ...p, y: world.groundAt(p.x, p.z) });
  };
  for (const side of [-1, 1]) {
    for (let i = -44; i <= 36; i += 8) if (i) flag(i, side);
    for (const j of world.jumps) for (const d of [-14, -9, -4, 1]) flag(j.index + d, side);
    for (const b of world.bridges) for (const d of [-14, -8]) { flag(b.from + d, side); flag(b.to - d, side); }
  }
  const cloth = new THREE.PlaneGeometry(0.85, 3, 4, 10).translate(0.46, 2.7, 0), shape = cloth.attributes.position;
  for (let i = 0; i < shape.count; i++) { const t = (shape.getY(i) - 1.2) / 3; shape.setX(i, shape.getX(i) * (0.35 + 0.65 * Math.sin(Math.min(1, (1 - t) * 1.7 + 0.12) * Math.PI / 2))); }
  const fabric = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
  fabric.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.z += sin(position.x * 5.0 - wind * 6.0 + position.y + instanceMatrix[3].x) * 0.16 * position.x;`);
  };
  const colours = flags.map((c) => new THREE.Color(c));
  many(cloth, fabric, poles.length, (i) => { o.position.set(poles[i].x, poles[i].y, poles[i].z); o.rotation.y = poles[i].yaw + 0.5; return colours[i % colours.length]; });
  many(new THREE.CylinderGeometry(0.03, 0.045, 4.6, 6).translate(0, 2, 0), solid('#e8e5dc'), poles.length, (i) => { o.position.set(poles[i].x, poles[i].y, poles[i].z); });

  // Signs at the shortcuts
  if (world.shortcuts.length) {
    const sign = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, map: board(512, 160, (ctx) => {
      ctx.fillStyle = '#7a5532'; ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#4c331c'; ctx.lineWidth = 5;
      for (const y of [54, 107]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
      ctx.fillStyle = '#ffe9b8'; ctx.font = '700 104px "Barlow Condensed", "Arial Narrow", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('SHORTCUT', 256, 86);
    }) });
    for (const { points } of world.shortcuts) {
      const a = points[14], b = points[17], yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const [x, z] = [-1, 1].map((s) => [a.x + Math.cos(yaw) * s * 5, a.z - Math.sin(yaw) * s * 5]).sort((p, q) => world.roadDistanceAt(q[0], q[1]) - world.roadDistanceAt(p[0], p[1]))[0], y = world.groundAt(x, z);
      show(new THREE.PlaneGeometry(2.6, 0.8).rotateY(Math.PI).translate(0, 1.7, 0), sign, x, y, z, yaw);
      show(mergeGeometries([-1, 1].map((k) => new THREE.BoxGeometry(0.12, 2.6, 0.12).translate(k, 0.7, 0.09))), solid('#5c4330'), x, y, z, yaw);
    }
  }

  if (world.def.sea) {
    // Sunshades and towels on the beach
    const spots: { x: number; y: number; z: number }[] = [];
    for (let tries = 0; tries < 3000 && spots.length < 46; tries++) {
      const x = (random() - 0.5) * 470, z = (random() - 0.5) * 470, out = world.seaAt(x, z);
      if (out < -32 || out > -9 || world.roadDistanceAt(x, z) < 12 || world.roadDistanceAt(x, z) > 60 || world.pathDistanceAt(x, z) < 8 || world.waterLevelAt(x, z) !== null) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
      spots.push({ x, y: world.groundAt(x, z), z });
    }
    const shade = new THREE.ConeGeometry(1.5, 0.6, 12, 1, true).toNonIndexed();
    // Every other segment stays white: the colour of each sunshade is only on the rest.
    const bright = shade.clone(), white = shade.clone(), faces = shade.attributes.position.count / 3;
    const keep = (g: THREE.BufferGeometry, odd: number) => { const p = g.attributes.position; for (let f = 0; f < faces; f++) { const a = Math.atan2(p.getX(f * 3) + p.getX(f * 3 + 1) + p.getX(f * 3 + 2), p.getZ(f * 3) + p.getZ(f * 3 + 1) + p.getZ(f * 3 + 2)); if (Math.floor((a / 6.2832 + 1) * 12) % 2 !== odd) for (let k = 0; k < 3; k++) p.setXYZ(f * 3 + k, 0, 0, 0); } return g.translate(0, 2.3, 0); };
    const cover = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
    const stand = (i: number) => { o.position.set(spots[i].x, spots[i].y, spots[i].z); o.rotation.set(0.12, i * 1.7, 0); };
    many(keep(bright, 0), cover, spots.length, (i) => { stand(i); return colours[i % 3]; });
    many(keep(white, 1), cover, spots.length, (i) => { stand(i); return colours[3]; });
    many(new THREE.CylinderGeometry(0.035, 0.035, 2.8, 6).translate(0, 1.15, 0), solid('#f0ece0'), spots.length, stand);
    many(new THREE.BoxGeometry(0.9, 0.05, 1.9).translate(1.1, 0.06, 0.2), new THREE.MeshStandardMaterial({ roughness: 1 }), spots.length, (i) => { o.position.set(spots[i].x, spots[i].y, spots[i].z); o.rotation.y = i * 2.3; return colours[(i + 1) % 3]; });

    // Huts on posts in the shallow water
    const wood = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.9 }), straw = new THREE.MeshStandardMaterial({ color: '#c39a55', roughness: 1, flatShading: true }), dark = solid('#4b3524');
    const legs = mergeGeometries([-2.2, 2.2].flatMap((x) => [-2.2, 2.2].map((z) => new THREE.CylinderGeometry(0.16, 0.18, 5, 7).translate(x, -0.6, z))));
    const roof = mergeGeometries([new THREE.ConeGeometry(4.6, 2.6, 9).translate(0, 6, 0), new THREE.ConeGeometry(3, 1.8, 9).translate(0, 7, 0)]);
    const openings = mergeGeometries([new THREE.BoxGeometry(1.1, 2, 0.1).translate(0, 3, 2.02), new THREE.BoxGeometry(0.1, 0.9, 1.2).translate(2.02, 3.4, 0), new THREE.BoxGeometry(0.1, 0.9, 1.2).translate(-2.02, 3.4, 0)]);
    world.huts.forEach((h, i) => {
      const at = [h.x, world.def.sea!.level, h.z, h.yaw] as const;
      show(legs, dark, ...at); show(new THREE.BoxGeometry(6, 0.25, 6).translate(0, 1.9, 0), wood, ...at);
      show(new THREE.BoxGeometry(4, 2.8, 4).translate(0, 3.4, 0), new THREE.MeshStandardMaterial({ map: planks, color: ['#ffd9a0', '#a8e6e8', '#ffb8b0'][i % 3], roughness: 0.9 }), ...at);
      show(roof, straw, ...at); show(openings, dark, ...at);
    });
  }
  return group;
}
