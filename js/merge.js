// NIGHTLINE: KOWLOON — static batching helpers.
// Collapses many small meshes that share a material into a single draw call.
// Only direct Mesh children of a group are merged; nested groups, instanced
// meshes, points and lines are left untouched.
import * as THREE from '../vendor/three.module.min.js';

const ATTR_SIZE = { position: 3, normal: 3, uv: 2 };

function mergeItems(items, vertexColor) {
  const totalV = items.reduce((n, it) => n + it.g.attributes.position.count, 0);
  const totalI = items.reduce((n, it) => n + (it.g.index ? it.g.index.count : it.g.attributes.position.count), 0);
  const out = new THREE.BufferGeometry();

  for (const name of ['position', 'normal', 'uv']) {
    if (!items.some(it => it.g.attributes[name])) continue;
    const size = ATTR_SIZE[name];
    const arr = new Float32Array(totalV * size);
    let off = 0;
    for (const { g } of items) {
      const a = g.attributes[name];
      if (a) { arr.set(a.array.subarray(0, a.count * size), off); off += a.count * size; }
      else off += g.attributes.position.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }

  if (vertexColor) {
    const arr = new Float32Array(totalV * 4);
    let off = 0;
    for (const { g, color } of items) {
      const n = g.attributes.position.count;
      for (let i = 0; i < n; i++) {
        arr[off++] = color.r; arr[off++] = color.g; arr[off++] = color.b; arr[off++] = color.a;
      }
    }
    out.setAttribute('color', new THREE.BufferAttribute(arr, 4));
  }

  const index = totalV > 65535 ? new Uint32Array(totalI) : new Uint16Array(totalI);
  let vOff = 0, iOff = 0;
  for (const { g } of items) {
    const n = g.attributes.position.count;
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) index[iOff++] = src[i] + vOff;
    } else {
      for (let i = 0; i < n; i++) index[iOff++] = i + vOff;
    }
    vOff += n;
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * Merge direct Mesh children of `group` that share a material (and renderOrder).
 * opts.skip(mesh)        -> leave this mesh untouched
 * opts.fold = { mat, test } -> meshes whose material passes test(material) are
 *                             merged into one vertex-coloured mesh using mat
 * opts.keepSingle        -> keep lone meshes untouched (default true)
 */
export function mergeStaticByMaterial(group, opts = {}) {
  const { skip = null, fold = null, keepSingle = true } = opts;
  const buckets = new Map();
  const foldKey = fold ? '__fold__' : null;

  for (const child of group.children) {
    if (!child.isMesh || child.isInstancedMesh) continue;
    if (skip && skip(child)) continue;
    const mat = child.material;
    if (Array.isArray(mat)) continue;
    let key, vc = false, col = null;
    if (fold && fold.test(mat)) {
      key = foldKey; vc = true;
      col = { r: mat.color.r, g: mat.color.g, b: mat.color.b, a: 1 };
    } else {
      key = `${mat.uuid}|${child.renderOrder}`;
    }
    let b = buckets.get(key);
    if (!b) { b = { mat: vc ? fold.mat : mat, vc, renderOrder: child.renderOrder, items: [] }; buckets.set(key, b); }
    child.updateMatrix();
    const g = child.geometry.clone().applyMatrix4(child.matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    b.items.push({ g, color: col, mesh: child });
  }

  for (const b of buckets.values()) {
    if (b.items.length === 1 && keepSingle && !b.vc) continue;
    const geo = mergeItems(b.items, b.vc);
    for (const it of b.items) {
      it.g.dispose();
      group.remove(it.mesh);
    }
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.renderOrder = b.renderOrder;
    mesh.frustumCulled = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Build a single batched mesh from additive flat reflection quads.
 * Each item: { w, l, color, opacity, x, y, z } laid flat on the road (XZ plane).
 */
export function buildFlatReflectionGeometry(items) {
  const n = items.length;
  const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 16);
  const idx = new Uint32Array(n * 6);
  const c = new THREE.Color();
  items.forEach((r, i) => {
    const x0 = r.x - r.w / 2, x1 = r.x + r.w / 2;
    const zN = r.z + r.l / 2, zF = r.z - r.l / 2, y = r.y;
    pos.set([x0, y, zN, x1, y, zN, x1, y, zF, x0, y, zF], i * 12);
    uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
    c.set(r.color);
    for (let k = 0; k < 4; k++) col.set([c.r, c.g, c.b, r.opacity], i * 16 + k * 4);
    const a = i * 4, o = i * 6;
    idx.set([a, a + 1, a + 3, a + 1, a + 2, a + 3], o);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}
