/* ============================================================
   ATE — Attack To Enemy  |  assets.js (v3.1)
   modal/ फ़ोल्डर के GLB मॉडल (AK-74, M1911, Offroad 4x4) —
   file:// पर भी चलें इसलिए assets-data.js में base64 embed हैं।
   GLTFLoader से parse करके ATE.Assets में रखे जाते हैं।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  const A = {
    ready: { ak: false, m1911: false, carOffroad: false },
    ak: null, m1911: null, carOffroad: null,
    errors: [],
    onReady: null
  };

  function decode(b64) {
    const bin = atob(b64);
    const n = bin.length;
    const u8 = new Uint8Array(n);
    for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }

  /* SkinnedMesh का असली bounding box (bones लागू करके) */
  A.skinnedBox = function (root) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    root.traverse(function (o) {
      if (!o.isSkinnedMesh) return;
      const pos = o.geometry.attributes.position;
      if (!pos) return;
      if (o.skeleton && o.skeleton.bones && o.skeleton.bones[0]) o.skeleton.bones[0].updateMatrixWorld(true);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        o.boneTransform(i, v);
        v.applyMatrix4(o.matrixWorld);
        box.expandByPoint(v);
      }
    });
    return box;
  };

  A.init = function () {
    const data = ATE.ASSET_DATA;
    if (!data) { A.errors.push('ASSET_DATA missing'); return; }
    if (!THREE.GLTFLoader) { A.errors.push('GLTFLoader missing'); return; }
    const loader = new THREE.GLTFLoader();
    Object.keys(A.ready).forEach(function (key) {
      if (!data[key]) return;
      try {
        loader.parse(decode(data[key]), '', function (gltf) {
          A[key] = gltf;
          A.ready[key] = true;
          if (A.onReady) {
            try { A.onReady(key, gltf); } catch (e) {
              A.errors.push(key + ': ' + e);
              console.error('ATE asset hook failed:', key, e);
            }
          }
        }, function (err) {
          A.errors.push(key + ': ' + err);
          console.warn('ATE asset parse failed:', key, err);
        });
      } catch (e) {
        A.errors.push(key + ': ' + e);
        console.warn('ATE asset load failed:', key, e);
      }
    });
  };

  ATE.Assets = A;
})();
