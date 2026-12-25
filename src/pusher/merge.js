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
