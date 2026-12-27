// Interaksi dunia: peti 3D, item berserakan, item jatuhan pemain.
window.SunnyInteraction = (function () {
  let scene = null, terrainY = function () { return 0; };
  const worldItems = []; // {uid,id,qty,x,z,mesh,fromDrop}
  let uidSeq = 1;
  // Item awal berserakan sesuai lingkungannya
  const SPAWNS = [
    ["apple", 3, -12, 6], ["apple", 2, -24, 58], ["berry", 4, -20, -12],
    ["berry", 3, -28, 36], ["fish", 2, 3.4, -4.2], ["bread", 2, -12.6, 25.6],
    ["water", 2, -11, 18.4], ["wood", 6, -52, 14], ["wood", 5, -36, -30],
    ["stone", 5, -48, -8], ["stone", 4, -30, 84], ["iron", 2, -58.5, 40.5],
    ["fiber", 6, -18, 44], ["sand", 5, 0.5, 22], ["wheat", 6, -38, 78],
    ["shell", 4, 1.2, 14], ["shell", 3, 0.8, -26], ["pearl", 1, 2.6, 34],
    ["flower", 5, -20, -14], ["flower", 4, -24, 34], ["crystal", 2, -58.8, 47.5],
    ["axe", 1, -44.5, 20.5], ["rod", 1, 2.2, -6.8], ["bomb", 3, -9.5, 12.5]
  ];
  function iconSprite(icon) {
    const c = document.createElement("canvas"); c.width = c.height = 96;
    const ctx = c.getContext("2d");
    ctx.font = "64px serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(icon, 48, 52);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(0.72, 0.72, 1);
    return sp;
  }
  function spawnMesh(entry) {
    const item = window.SunnyItems.get(entry.id);
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.30, 0.36, 0.10, 12),
      new THREE.MeshLambertMaterial({ color: 0xfff3df, transparent: true, opacity: 0.85 }));
    base.position.y = 0.06; g.add(base);
    const sp = iconSprite(item ? item.icon : "❓");
    sp.position.y = 0.55; g.add(sp);
    g.position.set(entry.x, terrainY(entry.x, entry.z) + 0.05, entry.z);
    entry.mesh = g; entry.sprite = sp;
    scene.add(g);
  }
  function addWorldItem(id, qty, x, z, fromDrop, uid) {
    const entry = { uid: uid || ("w" + (uidSeq++)), id: id, qty: qty, x: x, z: z, fromDrop: !!fromDrop };
    worldItems.push(entry);
    if (scene) spawnMesh(entry);
    return entry;
  }
  function removeWorldItem(entry) {
    const i = worldItems.indexOf(entry);
    if (i >= 0) worldItems.splice(i, 1);
    if (entry.mesh && scene) scene.remove(entry.mesh);
  }
  function buildChestMesh(chest) {
    const g = new THREE.Group();
    const wood = new THREE.MeshLambertMaterial({ color: 0x9c6b3f });
    const dark = new THREE.MeshLambertMaterial({ color: 0x6e4a2f });
    const gold = new THREE.MeshLambertMaterial({ color: 0xd8a94e });
    const scale = chest.type === "small" ? 0.8 : chest.type === "large" || chest.type === "personal" ? 1.35 : 1.05;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.68, 0.78), wood);
    body.position.y = 0.36; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 1.15, 10, 1, false, 0, Math.PI), dark);
    lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2;
    lid.position.y = 0.70; lid.castShadow = true; g.add(lid);
    [-0.42, 0.42].forEach(function (off) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.72, 0.82), gold);
      band.position.set(off, 0.38, 0); g.add(band);
    });
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.26, 0.08), gold);
    lock.position.set(0, 0.62, 0.42); g.add(lock);
    g.scale.setScalar(scale);
    g.position.set(chest.x, terrainY(chest.x, chest.z), chest.z);
    g.rotation.y = 0.5;
    scene.add(g);
    chest.mesh = g;
  }
  return {
    init: function (sc, ty) {
      scene = sc; terrainY = ty;
      window.SunnyStorage.list().forEach(buildChestMesh);
    },
    seedWorldItems: function (collectedUids) {
      SPAWNS.forEach(function (s, i) {
        const uid = "spawn-" + i;
        if (collectedUids && collectedUids.indexOf(uid) >= 0) return;
        addWorldItem(s[0], s[1], s[2], s[3], false, uid);
      });
    },
    addWorldItem: addWorldItem,
    removeWorldItem: removeWorldItem,
    worldItems: worldItems,
    nearestChest: function (x, z, maxDist) {
      let best = null, bd = maxDist;
      window.SunnyStorage.list().forEach(function (c) {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < bd) { bd = d; best = c; }
      });
      return best;
    },
    nearestItem: function (x, z, maxDist) {
      let best = null, bd = maxDist;
      worldItems.forEach(function (w) {
        const d = Math.hypot(x - w.x, z - w.z);
        if (d < bd) { bd = d; best = w; }
      });
      return best;
    },
    tick: function (t) {
      worldItems.forEach(function (w, i) {
        if (w.sprite) w.sprite.position.y = 0.55 + Math.sin(t * 2.4 + i * 1.7) * 0.09;
        if (w.mesh) w.mesh.rotation.y = t * 0.8 + i;
      });
    },
    serializeDropped: function () {
      return worldItems.filter(function (w) { return w.fromDrop; })
        .map(function (w) { return { id: w.id, qty: w.qty, x: w.x, z: w.z }; });
    }
  };
})();
