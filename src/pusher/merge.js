// 動かない部品を、素材ごとに 1 つの形へまとめる（描画命令の数を減らす）。
// userData.keepGroup を付けたグループ（押し板など、動くもの）は、その中だけでまとめる。userData.noMerge を付けた部品はそのまま残す。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const walk = (obj, owner) => {
    for (const ch of [...obj.children]) {
      if (ch.userData.keepGroup) { walk(ch, ch); continue; }
      const plain = ch.isMesh && ch.type === 'Mesh' && !ch.isInstancedMesh && !Array.isArray(ch.material) && !ch.userData.noMerge && ch.children.length === 0;
      if (!plain) { walk(ch, owner); continue; }
      // 頂点が持つ情報の種類が同じものどうしだけ、まとめられる
      const attrs = Object.keys(ch.geometry.attributes).sort().join(',');
      const key = [owner.id, ch.material.uuid, ch.castShadow, ch.receiveShadow, ch.layers.mask, ch.renderOrder, attrs].join('|');
      if (!buckets.has(key)) buckets.set(key, { owner, list: [] });
      buckets.get(key).list.push(ch);
    }
  };
  walk(root, root);
  const inv = new THREE.Matrix4(), m = new THREE.Matrix4();
  for (const { owner, list } of buckets.values()) {
    if (list.length < 2) continue;
    inv.copy(owner.matrixWorld).invert();
    const geos = list.map((mesh) => {
      let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      g.applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const first = list[0];
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow;
    mesh.layers.mask = first.layers.mask; mesh.renderOrder = first.renderOrder;
    owner.add(mesh);
    for (const old of list) { old.parent.remove(old); old.geometry.dispose(); }
  }
  return root;
}

// 無地の部品を、素材が違っていても 1 つの形へまとめる（色・粗さ・金属らしさを、頂点に持たせる）。
// 絵や光り方を持つ素材、透ける素材、処理を足した素材は対象にしない。あとから素材の色を変える部品にも使わないこと（まとめた時点の値で固定される）。
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'lightMap', 'displacementMap', 'envMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap'];
const isFlat = (m) => (m.type === 'MeshStandardMaterial' || m.type === 'MeshPhysicalMaterial') && !m.transparent && !m.vertexColors && !m.polygonOffset && m.depthWrite && m.alphaTest === 0
  && !Object.hasOwn(m, 'onBeforeCompile') && m.emissive.getHex() === 0 && !MAPS.some((k) => m[k])
  && !(m.transmission || m.sheen || m.iridescence || m.anisotropy || m.dispersion);
const flatKey = (m) => [m.type, m.side, m.flatShading, m.toneMapped, m.envMapIntensity, m.clearcoat, m.clearcoatRoughness, m.ior, m.specularIntensity, m.specularColor?.getHex()].join(',');

function flatMaterial(src) {
  const mat = src.clone();
  mat.color.setRGB(1, 1, 1); mat.vertexColors = true;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRoughMetal; varying vec2 vRoughMetal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoughMetal = aRoughMetal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoughMetal;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRoughMetal.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRoughMetal.y;');
  };
  mat.customProgramCacheKey = () => 'flat-merged';
  return mat;
}

export function mergeFlat(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const walk = (obj, owner) => {
    for (const ch of [...obj.children]) {
      if (ch.userData.keepGroup) { walk(ch, ch); continue; }
      const ok = ch.visible && ch.isMesh && ch.type === 'Mesh' && !ch.isInstancedMesh && !Array.isArray(ch.material) && !ch.userData.noMerge && ch.children.length === 0 && ch.renderOrder === 0
        && Object.keys(ch.geometry.attributes).sort().join() === 'normal,position,uv' && isFlat(ch.material);
      if (!ok) { walk(ch, owner); continue; }
      const key = [owner.id, flatKey(ch.material), ch.castShadow, ch.receiveShadow, ch.layers.mask].join('|');
      if (!buckets.has(key)) buckets.set(key, { owner, list: [] });
      buckets.get(key).list.push(ch);
    }
  };
  walk(root, root);
  const inv = new THREE.Matrix4(), m = new THREE.Matrix4();
  for (const { owner, list } of buckets.values()) {
    if (list.length < 2) continue;
    inv.copy(owner.matrixWorld).invert();
    const geos = list.map((mesh) => {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone(), n = g.attributes.position.count, { color: c, roughness, metalness } = mesh.material;
      g.applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld));
      g.deleteAttribute('uv');
      const col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; rm[i * 2] = roughness; rm[i * 2 + 1] = metalness; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aRoughMetal', new THREE.BufferAttribute(rm, 2));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const first = list[0], mesh = new THREE.Mesh(merged, flatMaterial(first.material));
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.layers.mask = first.layers.mask;
    owner.add(mesh);
    for (const old of list) old.parent.remove(old); // 形は、ほかの席と共有していることがあるので捨てない
  }
  return root;
}
