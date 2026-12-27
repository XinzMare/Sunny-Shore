// Storage/peti: tiap peti ID unik, isi tersimpan sendiri-sendiri.
window.SunnyStorage = (function () {
  const TYPES = {
    small: { label: "Peti Kayu Kecil", size: 12 },
    wooden: { label: "Peti Kayu", size: 24 },
    large: { label: "Penyimpanan Besar", size: 40 },
    personal: { label: "Penyimpanan Pribadi", size: 60 }
  };
  // Peti yang ditempatkan di dunia (posisi mengikuti zona yang cocok)
  const WORLD_CHESTS = [
    { id: "chest-cottage", type: "small", x: -6.4, z: 4.6, label: "Peti Cottage" },
    { id: "chest-station", type: "wooden", x: -8.6, z: 27.8, label: "Peti Stasiun" },
    { id: "chest-farm", type: "large", x: -19.5, z: 93.5, label: "Gudang Ladang" },
    { id: "chest-plaza", type: "personal", x: -15.8, z: 16.2, label: "Penyimpanan Pribadi" },
    { id: "chest-pier", type: "small", x: 1.8, z: -8.6, label: "Peti Dermaga" },
    { id: "chest-sakura", type: "wooden", x: -18.4, z: -26.8, label: "Peti Sakura" }
  ];
  const chests = {}; // id -> {id,type,label,x,z,slots}
  function ensure(def) {
    if (!chests[def.id]) {
      chests[def.id] = {
        id: def.id, type: def.type, label: def.label, x: def.x, z: def.z,
        slots: window.SunnyInventoryCore.makeSlots(TYPES[def.type].size)
      };
    }
    return chests[def.id];
  }
  WORLD_CHESTS.forEach(ensure);
  return {
    TYPES: TYPES,
    list: function () { return WORLD_CHESTS.map(ensure); },
    get: function (id) { return chests[id] || null; },
    serialize: function () {
      const out = {};
      Object.keys(chests).forEach(function (id) { out[id] = chests[id].slots; });
      return out;
    },
    restore: function (data) {
      if (!data || typeof data !== "object") return;
      WORLD_CHESTS.forEach(function (def) {
        const c = ensure(def);
        c.slots = window.SunnyInventoryCore.sanitize(data[def.id], TYPES[def.type].size);
      });
    }
  };
})();
