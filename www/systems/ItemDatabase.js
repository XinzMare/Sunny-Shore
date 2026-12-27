// Database item terpusat Sunny Shore — tambah item baru cukup di sini.
window.SunnyItems = (function () {
  const DB = {};
  function def(id, name, icon, cat, desc, opts) {
    DB[id] = Object.assign({
      id: id, name: name, icon: icon, category: cat, description: desc,
      stackLimit: 99, weight: 0.2, price: 5, type: cat, usable: false
    }, opts || {});
  }
  // Food
  def("apple", "Apel", "🍎", "food", "Apel merah segar dari kebun desa.", { usable: true, stamina: 25, price: 8 });
  def("berry", "Beri", "🫐", "food", "Beri manis dari semak padang rumput.", { usable: true, stamina: 15, price: 6 });
  def("fish", "Ikan", "🐟", "food", "Ikan segar hasil pancingan di dermaga.", { usable: true, stamina: 40, price: 20, weight: 0.6 });
  def("bread", "Roti", "🍞", "food", "Roti hangat dari kios pasar.", { usable: true, stamina: 35, price: 12 });
  def("water", "Botol Air", "💧", "food", "Air segar pelepas dahaga.", { usable: true, stamina: 20, price: 5 });
  // Materials
  def("wood", "Kayu", "🪵", "materials", "Kayu untuk membangun dan membuat api.", { weight: 0.8, price: 3 });
  def("stone", "Batu", "🪨", "materials", "Batu keras dari kaki bukit.", { weight: 1.0, price: 3 });
  def("iron", "Besi", "⛓️", "materials", "Bongkahan besi langka dari gua.", { weight: 1.5, price: 40 });
  def("fiber", "Serat", "🌿", "materials", "Serat tanaman untuk tali dan kain.", { weight: 0.1, price: 2 });
  def("sand", "Pasir", "🏖️", "materials", "Pasir pantai halus.", { weight: 0.5, price: 1 });
  def("wheat", "Gandum", "🌾", "materials", "Gandum emas dari ladang selatan.", { weight: 0.3, price: 7 });
  // Tools (tidak bisa ditumpuk banyak)
  def("axe", "Kapak", "🪓", "tools", "Kapak untuk menebang kayu.", { stackLimit: 1, weight: 2.2, price: 120 });
  def("pickaxe", "Beliung", "⛏️", "tools", "Beliung untuk menambang batu dan besi.", { stackLimit: 1, weight: 2.4, price: 140 });
  def("rod", "Pancingan", "🎣", "tools", "Pancingan nelayan dermaga.", { stackLimit: 1, weight: 1.0, price: 90 });
  def("shovel", "Sekop", "🪏", "tools", "Sekop untuk menggali tanah dan pasir.", { stackLimit: 1, weight: 1.6, price: 80 });
  // Weapons
  def("bomb", "Bom Jumpy Dumpty", "💣", "weapons", "Bom khas Klee. Hati-hati, meledak!", { stackLimit: 20, weight: 0.9, price: 60 });
  // Miscellaneous
  def("shell", "Kerang", "🐚", "misc", "Kerang cantik dari tepi pantai.", { price: 10 });
  def("pearl", "Mutiara", "🦪", "misc", "Mutiara berkilau, sangat berharga.", { stackLimit: 20, price: 200, weight: 0.05 });
  def("flower", "Bunga", "🌸", "misc", "Bunga padang yang harum.", { price: 6 });
  def("crystal", "Kristal Gua", "💎", "misc", "Kristal biru bercahaya dari gua barat.", { stackLimit: 20, price: 150 });
  return {
    get: function (id) { return DB[id] || null; },
    all: function () { return Object.keys(DB).map(function (k) { return DB[k]; }); },
    categories: [
      { id: "all", label: "Semua" }, { id: "food", label: "Makanan" },
      { id: "materials", label: "Bahan" }, { id: "tools", label: "Alat" },
      { id: "weapons", label: "Senjata" }, { id: "misc", label: "Lainnya" }
    ]
  };
})();
