// Inti inventory: slot, stack, transfer, split, sort. Tanpa UI.
window.SunnyInventoryCore = (function () {
  function makeSlots(n) { const a = []; for (let i = 0; i < n; i++) a.push(null); return a; }
  function validSlot(s) {
    return s && typeof s.id === "string" && window.SunnyItems.get(s.id) &&
      Number.isFinite(s.qty) && s.qty > 0;
  }
  function sanitize(slots, size) {
    const out = makeSlots(size);
    if (Array.isArray(slots)) {
      for (let i = 0; i < Math.min(size, slots.length); i++) {
        if (validSlot(slots[i])) {
          const lim = window.SunnyItems.get(slots[i].id).stackLimit;
          out[i] = { id: slots[i].id, qty: Math.min(lim, Math.floor(slots[i].qty)) };
        }
      }
    }
    return out;
  }
  // Tambah item; kembalikan sisa yang tidak muat (0 = semua masuk)
  function addItem(slots, id, qty) {
    const item = window.SunnyItems.get(id);
    if (!item || qty <= 0) return qty;
    let left = qty;
    for (let i = 0; i < slots.length && left > 0; i++) {
      const s = slots[i];
      if (s && s.id === id && s.qty < item.stackLimit) {
        const take = Math.min(item.stackLimit - s.qty, left);
        s.qty += take; left -= take;
      }
    }
    for (let i = 0; i < slots.length && left > 0; i++) {
      if (!slots[i]) {
        const take = Math.min(item.stackLimit, left);
        slots[i] = { id: id, qty: take }; left -= take;
      }
    }
    return left;
  }
  function countItem(slots, id) {
    return slots.reduce(function (a, s) { return a + (s && s.id === id ? s.qty : 0); }, 0);
  }
  function usedSlots(slots) { return slots.filter(Boolean).length; }
  function totalWeight(slots) {
    return slots.reduce(function (a, s) {
      const it = s && window.SunnyItems.get(s.id);
      return a + (it ? it.weight * s.qty : 0);
    }, 0);
  }
  // Pindah/tukar antar dua daftar slot (boleh sama). Aman dari duplikasi:
  // item hanya berpindah, tidak pernah digandakan.
  function moveSlot(fromSlots, fromIdx, toSlots, toIdx, amount) {
    const src = fromSlots[fromIdx];
    if (!src) return false;
    if (fromSlots === toSlots && fromIdx === toIdx) return false;
    const item = window.SunnyItems.get(src.id);
    const moveQty = Math.max(1, Math.min(amount || src.qty, src.qty));
    const dst = toSlots[toIdx];
    if (!dst) {
      toSlots[toIdx] = { id: src.id, qty: moveQty };
      src.qty -= moveQty;
      if (src.qty <= 0) fromSlots[fromIdx] = null;
      return true;
    }
    if (dst.id === src.id) {
      const take = Math.min(item.stackLimit - dst.qty, moveQty);
      if (take <= 0) return false;
      dst.qty += take; src.qty -= take;
      if (src.qty <= 0) fromSlots[fromIdx] = null;
      return true;
    }
    if (moveQty < src.qty) return false; // tukar hanya untuk stack penuh
    toSlots[toIdx] = src; fromSlots[fromIdx] = dst;
    return true;
  }
  function sortSlots(slots, mode) {
    const items = slots.filter(Boolean);
    const key = {
      name: function (s) { return window.SunnyItems.get(s.id).name; },
      category: function (s) { return window.SunnyItems.get(s.id).category + window.SunnyItems.get(s.id).name; },
      quantity: function (s) { return -s.qty; }
    }[mode] || function (s) { return window.SunnyItems.get(s.id).name; };
    // gabungkan stack sejenis dulu
    const merged = [];
    items.forEach(function (s) {
      const lim = window.SunnyItems.get(s.id).stackLimit;
      let left = s.qty;
      for (let i = 0; i < merged.length && left > 0; i++) {
        if (merged[i].id === s.id && merged[i].qty < lim) {
          const take = Math.min(lim - merged[i].qty, left);
          merged[i].qty += take; left -= take;
        }
      }
      while (left > 0) { const take = Math.min(lim, left); merged.push({ id: s.id, qty: take }); left -= take; }
    });
    merged.sort(function (a, b) { const ka = key(a), kb = key(b); return ka < kb ? -1 : ka > kb ? 1 : 0; });
    for (let i = 0; i < slots.length; i++) slots[i] = merged[i] || null;
  }
  return { makeSlots, sanitize, addItem, countItem, usedSlots, totalWeight, moveSlot, sortSlots };
})();
