// UI Inventory + Storage Sunny Shore: panel pastel, drag & tap, filter,
// sort, transfer, split, drop, pakai item, save/load/reset.
window.SunnyInventory = (function () {
  const Core = window.SunnyInventoryCore;
  let player = null, toast = function () {}, stateRef = null;
  let slots = Core.makeSlots(30);
  let openChest = null, uiOpen = false;
  let selected = null; // {panel:'inv'|'chest', idx}
  let filterCat = "all", searchText = "";
  let collected = []; // uid item dunia yang sudah diambil
  let root, invGrid, chestGrid, chestPanel, detailEl, interactBtn;

  const CSS = `
  #inv-root{position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;
    background:rgba(23,42,56,.45);backdrop-filter:blur(3px);font-family:inherit}
  #inv-root.open{display:flex}
  .inv-wrap{display:flex;gap:14px;max-width:96vw;max-height:94dvh}
  .inv-panel{background:linear-gradient(180deg,rgba(255,251,242,.97),rgba(232,246,250,.97));
    border:2px solid rgba(216,169,78,.65);border-radius:20px;padding:14px 14px 10px;
    box-shadow:0 18px 44px rgba(20,50,80,.35);width:min(430px,94vw);display:flex;flex-direction:column}
  .inv-panel h3{margin:0 0 8px;color:#274b63;font-size:17px;display:flex;justify-content:space-between;align-items:center}
  .inv-tools{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
  .inv-tools button,.inv-cat button{background:#fff;border:1.5px solid #bcd9e8;color:#274b63;border-radius:999px;
    padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer}
  .inv-tools button:active,.inv-cat button:active{transform:scale(.96)}
  .inv-cat{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px}
  .inv-cat button.active{background:#ffd166;border-color:#d8a94e}
  .inv-search{flex:1;min-width:110px;border:1.5px solid #bcd9e8;border-radius:999px;padding:5px 12px;font-size:13px;background:#fff;color:#274b63}
  .inv-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;overflow-y:auto;padding:2px}
  .inv-slot{position:relative;aspect-ratio:1;background:rgba(255,255,255,.75);border:2px solid #cfe4ef;
    border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:27px;cursor:pointer;
    user-select:none;-webkit-user-select:none;touch-action:none;transition:transform .08s,border-color .08s}
  .inv-slot:hover{border-color:#ffd166}
  .inv-slot.sel{border-color:#e8a13a;background:#fff3d6;transform:scale(1.05)}
  .inv-slot.dim{opacity:.25}
  .inv-qty{position:absolute;right:5px;bottom:3px;font-size:12px;font-weight:800;color:#274b63;
    text-shadow:0 1px 0 #fff}
  .inv-cap{margin-top:8px;font-size:12.5px;color:#4a6b8a;font-weight:700;display:flex;justify-content:space-between}
  #inv-detail{margin-top:10px;background:rgba(255,255,255,.85);border:1.5px solid #e3d3ae;border-radius:14px;
    padding:9px 12px;color:#274b63;font-size:13px;min-height:54px}
  #inv-detail b{font-size:15px}
  .inv-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}
  .inv-actions button{background:linear-gradient(180deg,#ffd98a,#ffb35c);border:1.5px solid #d8a94e;color:#5a3d10;
    border-radius:999px;padding:5px 13px;font-size:12.5px;font-weight:800;cursor:pointer}
  .inv-actions button.danger{background:linear-gradient(180deg,#ffb3a0,#ff8c7a);border-color:#d96a5a;color:#6b2015}
  #inv-close{position:absolute;top:14px;right:16px;width:42px;height:42px;border-radius:50%;border:2px solid #d8a94e;
    background:#fff7e8;color:#274b63;font-size:19px;font-weight:900;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,.25)}
  #inv-open-btn{position:fixed;right:14px;bottom:196px;z-index:60;width:54px;height:54px;border-radius:50%;
    border:2px solid rgba(255,243,223,.9);background:radial-gradient(circle at 35% 30%,rgba(64,92,104,.95),rgba(23,38,44,.95));
    font-size:25px;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.35)}
  #inv-interact{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);z-index:60;display:none;
    background:linear-gradient(180deg,#ffd98a,#ffb35c);border:2px solid #d8a94e;color:#5a3d10;border-radius:999px;
    padding:11px 24px;font-size:16px;font-weight:900;cursor:pointer;box-shadow:0 10px 24px rgba(0,0,0,.35)}
  @media (max-width:760px){.inv-wrap{flex-direction:column;gap:8px;overflow-y:auto}
    .inv-panel{width:min(440px,95vw);padding:10px}.inv-grid{grid-template-columns:repeat(6,1fr)}
    #inv-open-btn{bottom:212px}}
  @media (max-height:520px){.inv-grid{grid-template-columns:repeat(10,1fr)}
    .inv-panel{width:min(560px,96vw)}#inv-detail{min-height:40px}}`;

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function panelSlots(panel) { return panel === "inv" ? slots : openChest.slots; }

  function buildUI() {
    const style = el("style"); style.textContent = CSS; document.head.appendChild(style);
    root = el("div"); root.id = "inv-root";
    const wrap = el("div", "inv-wrap");

    // Panel inventory pemain (kiri)
    const invPanel = el("div", "inv-panel");
    invPanel.appendChild(el("h3", null, "🎒 Tas Klee <span id='inv-weight' style='font-size:12px;color:#4a6b8a'></span>"));
    const catRow = el("div", "inv-cat");
    window.SunnyItems.categories.forEach(function (c) {
      const b = el("button", c.id === "all" ? "active" : "", c.label);
      b.onclick = function () {
        filterCat = c.id;
        catRow.querySelectorAll("button").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active"); render();
      };
      catRow.appendChild(b);
    });
    invPanel.appendChild(catRow);
    const tools = el("div", "inv-tools");
    const search = el("input", "inv-search"); search.placeholder = "🔍 Cari item…";
    search.oninput = function () { searchText = search.value.toLowerCase(); render(); };
    tools.appendChild(search);
    [["Nama", "name"], ["Kategori", "category"], ["Jumlah", "quantity"]].forEach(function (s) {
      const b = el("button", null, "⇅ " + s[0]);
      b.title = "Urutkan: " + s[0];
      b.onclick = function () { Core.sortSlots(slots, s[1]); selected = null; render(); saveSoon(); };
      tools.appendChild(b);
    });
    invPanel.appendChild(tools);
    invGrid = el("div", "inv-grid"); invPanel.appendChild(invGrid);
    const cap = el("div", "inv-cap");
    cap.innerHTML = "<span id='inv-cap-text'></span><span>Ketuk item → ketuk tujuan / seret</span>";
    invPanel.appendChild(cap);
    detailEl = el("div"); detailEl.id = "inv-detail";
    detailEl.innerHTML = "Pilih item untuk melihat detailnya.";
    invPanel.appendChild(detailEl);
    const saveRow = el("div", "inv-tools"); saveRow.style.marginTop = "8px";
    const bSave = el("button", null, "💾 Simpan");
    bSave.onclick = function () { saveGame(true); };
    const bLoad = el("button", null, "📂 Muat");
    bLoad.onclick = function () { loadGame(true); };
    const bReset = el("button", null, "🗑️ Reset Save");
    bReset.onclick = function () {
      if (confirm("Hapus semua progres tersimpan? Inventory dan isi peti akan kosong.")) {
        window.SunnySave.reset().then(function () {
          slots = Core.makeSlots(30);
          window.SunnyStorage.restore({});
          collected = [];
          selected = null; render(); toast("Save dihapus. Mulai petualangan baru!");
        });
      }
    };
    saveRow.appendChild(bSave); saveRow.appendChild(bLoad); saveRow.appendChild(bReset);
    invPanel.appendChild(saveRow);
    wrap.appendChild(invPanel);

    // Panel storage (kanan)
    chestPanel = el("div", "inv-panel");
    chestPanel.style.display = "none";
    chestPanel.appendChild(el("h3", null, "<span id='chest-title'>Peti</span>"));
    const cTools = el("div", "inv-tools");
    const bAll = el("button", null, "⇄ Transfer Semua");
    bAll.onclick = transferAll;
    const bSort = el("button", null, "⇅ Rapikan Peti");
    bSort.onclick = function () { if (openChest) { Core.sortSlots(openChest.slots, "category"); render(); saveSoon(); } };
    cTools.appendChild(bAll); cTools.appendChild(bSort);
    chestPanel.appendChild(cTools);
    chestGrid = el("div", "inv-grid"); chestPanel.appendChild(chestGrid);
    const cCap = el("div", "inv-cap"); cCap.innerHTML = "<span id='chest-cap-text'></span>";
    chestPanel.appendChild(cCap);
    wrap.appendChild(chestPanel);

    root.appendChild(wrap);
    const closeBtn = el("button", null, "✕"); closeBtn.id = "inv-close";
    closeBtn.onclick = closeUI;
    root.appendChild(closeBtn);
    root.addEventListener("pointerdown", function (e) { if (e.target === root) closeUI(); });
    document.body.appendChild(root);

    const openBtn = el("button", null, "🎒"); openBtn.id = "inv-open-btn";
    openBtn.title = "Inventory (I)";
    openBtn.onclick = function () { openUI(null); };
    document.body.appendChild(openBtn);

    interactBtn = el("button", null, "✋ Buka Peti (E)"); interactBtn.id = "inv-interact";
    interactBtn.onclick = function () { tryInteract(); };
    document.body.appendChild(interactBtn);
  }

  function matchesFilter(s) {
    if (!s) return true;
    const item = window.SunnyItems.get(s.id);
    if (filterCat !== "all" && item.category !== filterCat) return false;
    if (searchText && item.name.toLowerCase().indexOf(searchText) < 0) return false;
    return true;
  }

  function renderGrid(grid, panel) {
    const list = panelSlots(panel);
    grid.innerHTML = "";
    list.forEach(function (s, idx) {
      const slot = el("div", "inv-slot");
      if (selected && selected.panel === panel && selected.idx === idx) slot.classList.add("sel");
      if (s) {
        const item = window.SunnyItems.get(s.id);
        slot.textContent = item.icon;
        slot.title = item.name + " ×" + s.qty + " — " + item.description;
        if (panel === "inv" && !matchesFilter(s)) slot.classList.add("dim");
        if (s.qty > 1) slot.appendChild(el("span", "inv-qty", String(s.qty)));
        slot.draggable = true;
        slot.addEventListener("dragstart", function (e) {
          e.dataTransfer.setData("text/plain", panel + ":" + idx);
          selected = { panel: panel, idx: idx };
        });
        slot.addEventListener("dblclick", function () { useItem(panel, idx); });
      }
      slot.addEventListener("dragover", function (e) { e.preventDefault(); });
      slot.addEventListener("drop", function (e) {
        e.preventDefault();
        const parts = (e.dataTransfer.getData("text/plain") || "").split(":");
        if (parts.length === 2) {
          moveBetween(parts[0], parseInt(parts[1], 10), panel, idx);
        }
      });
      slot.addEventListener("click", function (e) { onSlotTap(panel, idx, e.shiftKey); });
      grid.appendChild(slot);
    });
  }

  function render() {
    if (!uiOpen) return;
    renderGrid(invGrid, "inv");
    document.getElementById("inv-cap-text").textContent =
      "Slot " + Core.usedSlots(slots) + " / 30";
    document.getElementById("inv-weight").textContent =
      "⚖️ " + Core.totalWeight(slots).toFixed(1) + " kg";
    if (openChest) {
      chestPanel.style.display = "flex";
      document.getElementById("chest-title").textContent =
        "📦 " + openChest.label + " (" + window.SunnyStorage.TYPES[openChest.type].label + ")";
      renderGrid(chestGrid, "chest");
      document.getElementById("chest-cap-text").textContent =
        "Slot " + Core.usedSlots(openChest.slots) + " / " + openChest.slots.length;
    } else {
      chestPanel.style.display = "none";
    }
    renderDetail();
  }

  function renderDetail() {
    if (!selected) { detailEl.innerHTML = "Pilih item untuk melihat detailnya."; return; }
    const s = panelSlots(selected.panel)[selected.idx];
    if (!s) { selected = null; detailEl.innerHTML = "Pilih item untuk melihat detailnya."; return; }
    const item = window.SunnyItems.get(s.id);
    detailEl.innerHTML = "<b>" + item.icon + " " + item.name + "</b> ×" + s.qty +
      " · " + item.category + " · ⚖️ " + item.weight + " kg · 🪙 " + item.price +
      "<br>" + item.description;
    const actions = el("div", "inv-actions");
    if (item.usable && selected.panel === "inv") {
      const b = el("button", null, "🍽️ Pakai");
      b.onclick = function () { useItem("inv", selected.idx); };
      actions.appendChild(b);
    }
    if (openChest) {
      const b = el("button", null, selected.panel === "inv" ? "➡️ Ke Peti" : "⬅️ Ke Tas");
      b.onclick = function () { quickTransfer(selected.panel, selected.idx); };
      actions.appendChild(b);
    }
    if (s.qty > 1) {
      const b = el("button", null, "✂️ Pisah");
      b.onclick = splitSelected;
      actions.appendChild(b);
    }
    if (selected.panel === "inv") {
      const b = el("button", null, "⬇️ Jatuhkan");
      b.onclick = dropSelected;
      actions.appendChild(b);
    }
    const del = el("button", "danger", "🗑️ Buang");
    del.onclick = deleteSelected;
    actions.appendChild(del);
    detailEl.appendChild(actions);
  }

  function onSlotTap(panel, idx, shift) {
    const s = panelSlots(panel)[idx];
    if (shift && openChest && s) { quickTransfer(panel, idx); return; }
    if (selected && (selected.panel !== panel || selected.idx !== idx)) {
      moveBetween(selected.panel, selected.idx, panel, idx);
      return;
    }
    selected = s ? { panel: panel, idx: idx } : null;
    render();
  }
  function moveBetween(fromPanel, fromIdx, toPanel, toIdx) {
    const ok = Core.moveSlot(panelSlots(fromPanel), fromIdx, panelSlots(toPanel), toIdx);
    if (!ok) toast("Tidak bisa dipindahkan ke sana.");
    selected = null; render(); saveSoon();
  }
  function quickTransfer(panel, idx) {
    if (!openChest) return;
    const from = panelSlots(panel), to = panel === "inv" ? openChest.slots : slots;
    const s = from[idx];
    if (!s) return;
    const left = Core.addItem(to, s.id, s.qty);
    if (left === s.qty) { toast(panel === "inv" ? "Peti penuh!" : "Tas penuh!"); return; }
    if (left > 0) { s.qty = left; toast("Sebagian tidak muat."); }
    else from[idx] = null;
    selected = null; render(); saveSoon();
  }
  function transferAll() {
    if (!openChest) return;
    let moved = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s) continue;
      const left = Core.addItem(openChest.slots, s.id, s.qty);
      if (left < s.qty) moved++;
      slots[i] = left > 0 ? { id: s.id, qty: left } : null;
    }
    toast(moved ? "Semua item dipindahkan ke peti." : "Peti penuh / tas kosong.");
    selected = null; render(); saveSoon();
  }
  function splitSelected() {
    if (!selected) return;
    const list = panelSlots(selected.panel);
    const s = list[selected.idx];
    if (!s || s.qty < 2) return;
    const emptyIdx = list.indexOf(null);
    if (emptyIdx < 0) { toast("Tidak ada slot kosong untuk memisah."); return; }
    const amount = parseInt(prompt("Pisahkan berapa? (1-" + (s.qty - 1) + ")", String(Math.floor(s.qty / 2))), 10);
    if (!amount || amount < 1 || amount >= s.qty) return;
    Core.moveSlot(list, selected.idx, list, emptyIdx, amount);
    selected = { panel: selected.panel, idx: emptyIdx };
    render(); saveSoon();
  }
  function dropSelected() {
    if (!selected || selected.panel !== "inv") return;
    const s = slots[selected.idx];
    if (!s) return;
    const item = window.SunnyItems.get(s.id);
    if (item.price >= 100 && !confirm("Jatuhkan " + item.name + " yang berharga?")) return;
    const px = player.position.x, pz = player.position.z;
    const fx = Math.sin(player.rotation.y), fz = Math.cos(player.rotation.y);
    window.SunnyInteraction.addWorldItem(s.id, s.qty, px + fx * 1.1, pz + fz * 1.1, true);
    slots[selected.idx] = null; selected = null;
    toast(item.icon + " " + item.name + " dijatuhkan.");
    render(); saveSoon();
  }
  function deleteSelected() {
    if (!selected) return;
    const list = panelSlots(selected.panel);
    const s = list[selected.idx];
    if (!s) return;
    const item = window.SunnyItems.get(s.id);
    if (!confirm("Buang " + item.name + " ×" + s.qty + " selamanya?")) return;
    list[selected.idx] = null; selected = null;
    render(); saveSoon();
  }
  function useItem(panel, idx) {
    if (panel !== "inv") return;
    const s = slots[idx];
    if (!s) return;
    const item = window.SunnyItems.get(s.id);
    if (!item.usable) { toast(item.icon + " " + item.name + " tidak bisa dipakai langsung."); return; }
    s.qty--;
    if (s.qty <= 0) { slots[idx] = null; selected = null; }
    if (stateRef && item.stamina) {
      stateRef.stamina = Math.min(100, stateRef.stamina + item.stamina);
    }
    toast(item.icon + " Nyam! " + item.name + " (+" + (item.stamina || 0) + " stamina)");
    render(); saveSoon();
  }

  function openUI(chest) {
    openChest = chest || null;
    uiOpen = true; selected = null;
    root.classList.add("open");
    window._ssPaused = true;
    render();
  }
  function closeUI() {
    uiOpen = false; openChest = null; selected = null;
    root.classList.remove("open");
    window._ssPaused = false;
    saveGame(false);
  }

  // --- Save / Load ---
  function collectData() {
    return {
      version: 1, savedAt: Date.now(),
      inventory: slots,
      chests: window.SunnyStorage.serialize(),
      collected: collected,
      dropped: window.SunnyInteraction.serializeDropped(),
      player: player ? { x: player.position.x, y: player.position.y, z: player.position.z, ry: player.rotation.y } : null,
      settings: (function () {
        try { return JSON.parse(localStorage.getItem("sunny-shore-prefs") || "{}"); }
        catch (e) { return {}; }
      })()
    };
  }
  let saveTimer = null;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveGame(false); }, 1200);
  }
  function saveGame(manual) {
    return window.SunnySave.save(collectData()).then(function () {
      if (manual) toast("💾 Game tersimpan!");
    });
  }
  function loadGame(manual) {
    return window.SunnySave.load().then(function (data) {
      if (!data || data.version !== 1) {
        if (manual) toast("Belum ada save yang bisa dimuat.");
        return false;
      }
      slots = Core.sanitize(data.inventory, 30);
      window.SunnyStorage.restore(data.chests);
      collected = Array.isArray(data.collected) ? data.collected : [];
      // item jatuhan dipulihkan (yang lama dibersihkan dulu)
      window.SunnyInteraction.worldItems.slice().forEach(function (w) {
        if (w.fromDrop) window.SunnyInteraction.removeWorldItem(w);
      });
      (data.dropped || []).forEach(function (d) {
        if (window.SunnyItems.get(d.id)) {
          window.SunnyInteraction.addWorldItem(d.id, d.qty, d.x, d.z, true);
        }
      });
      if (manual && data.player && player) {
        player.position.set(data.player.x, data.player.y, data.player.z);
        player.rotation.y = data.player.ry || 0;
      }
      selected = null; render();
      if (manual) toast("📂 Save dimuat!");
      return true;
    });
  }

  // --- Interaksi dunia ---
  let nearChest = null, nearItem = null;
  function tryInteract() {
    if (nearChest) { openUI(nearChest); return; }
    if (nearItem) pickup(nearItem);
  }
  function pickup(entry) {
    const left = Core.addItem(slots, entry.id, entry.qty);
    const item = window.SunnyItems.get(entry.id);
    if (left === entry.qty) { toast("🎒 Tas penuh! (Inventory Full)"); return; }
    if (left > 0) {
      entry.qty = left;
      toast("🎒 Sebagian " + item.name + " tidak muat.");
    } else {
      if (!entry.fromDrop) collected.push(entry.uid);
      window.SunnyInteraction.removeWorldItem(entry);
      toast("🎒 +" + item.icon + " " + item.name);
    }
    saveSoon();
  }
  function tickInteract(t) {
    window.SunnyInteraction.tick(t);
    if (!player || uiOpen) { interactBtn.style.display = "none"; return; }
    const px = player.position.x, pz = player.position.z;
    nearChest = window.SunnyInteraction.nearestChest(px, pz, 3.0);
    nearItem = nearChest ? null : window.SunnyInteraction.nearestItem(px, pz, 1.7);
    if (nearChest) {
      interactBtn.textContent = "📦 Buka " + nearChest.label + " (E)";
      interactBtn.style.display = "block";
    } else if (nearItem) {
      const item = window.SunnyItems.get(nearItem.id);
      interactBtn.textContent = "✋ Ambil " + item.icon + " " + item.name + " ×" + nearItem.qty + " (E)";
      interactBtn.style.display = "block";
    } else {
      interactBtn.style.display = "none";
    }
    // peti terbuka tapi pemain menjauh -> tutup otomatis
    if (openChest && Math.hypot(px - openChest.x, pz - openChest.z) > 4.5) closeUI();
  }

  return {
    init: function (opts) {
      player = opts.player; toast = opts.toast || toast; stateRef = opts.state || null;
      window.SunnyInteraction.init(opts.scene, opts.terrainY);
      buildUI();
      // starter kit kalau belum ada save
      loadGame(false).then(function (loaded) {
        window.SunnyInteraction.seedWorldItems(collected);
        if (!loaded) {
          Core.addItem(slots, "apple", 3);
          Core.addItem(slots, "bread", 2);
          Core.addItem(slots, "water", 2);
          Core.addItem(slots, "wood", 5);
          saveGame(false);
        }
        render();
      });
      setInterval(function () { saveGame(false); }, 30000); // autosave 30 detik
      window.addEventListener("beforeunload", function () { saveGame(false); });
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) saveGame(false);
      });
      window.addEventListener("keydown", function (e) {
        if (e.code === "KeyI" || e.code === "KeyB") {
          if (uiOpen) closeUI(); else openUI(null);
        } else if (e.code === "KeyE" && !uiOpen) {
          tryInteract();
        } else if (e.code === "Escape" && uiOpen) {
          closeUI();
        }
      });
      // loop interaksi ringan
      (function loop() {
        requestAnimationFrame(loop);
        tickInteract(performance.now() * 0.001);
      })();
    },
    open: function () { openUI(null); },
    addItem: function (id, qty) {
      const left = Core.addItem(slots, id, qty);
      if (left > 0) toast("🎒 Tas penuh! (Inventory Full)");
      saveSoon();
      return left;
    },
    _slots: function () { return slots; }
  };
})();
