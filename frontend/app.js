(() => {
  "use strict";

  const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
  const DAY_START_MIN = 7 * 60;
  const DAY_END_MIN = 21 * 60;
  const DAY_SPAN_MIN = DAY_END_MIN - DAY_START_MIN;

  const STATUS_LABELS = {
    Pending: "Menunggu",
    Confirmed: "Disetujui",
    Completed: "Selesai",
    Cancelled: "Dibatalkan",
  };

  const ROOM_STATUS_LABELS = {
    Available: "Tersedia",
    Maintenance: "Dalam Perawatan",
  };

  const state = {
    activeTab: "katalog",
    rooms: [],
    reservations: [],
    loadError: null,
    // Filter Katalog
    roomTypeFilter: "Semua",
    roomStatusFilter: "Semua",
    roomSearch: "",
    // Filter Jadwal
    scheduleViewMode: "timeline",
    resRoomFilter: "all",
    resStatusFilter: "Semua",
    resDateFilter: "",
    resSearch: "",
    // Konteks Dialog
    detailRoom: null,
    confirmContext: null,
    queuedToasts: [],
  };

  const els = {
    htmlRoot: document.documentElement,
    brandLink: document.getElementById("brand-link"),
    btnThemeToggle: document.getElementById("btn-theme-toggle"),
    btnOpenBookingTop: document.getElementById("btn-open-booking-top"),
    btnRefreshData: document.getElementById("btn-refresh-data"),
    statAvailableRooms: document.getElementById("stat-available-rooms"),
    statActiveBookings: document.getElementById("stat-active-bookings"),
    statPendingBookings: document.getElementById("stat-pending-bookings"),
    viewKatalog: document.getElementById("view-katalog"),
    viewJadwal: document.getElementById("view-jadwal"),
    // Katalog
    btnOpenAddRoom: document.getElementById("btn-open-add-room"),
    roomStatusFilter: document.getElementById("room-status-filter"),
    roomSearchInput: document.getElementById("room-search-input"),
    roomsContainer: document.getElementById("rooms-container"),
    // Jadwal
    resSearchInput: document.getElementById("res-search-input"),
    resRoomFilter: document.getElementById("res-room-filter"),
    resDateFilter: document.getElementById("res-date-filter"),
    btnResetScheduleFilter: document.getElementById("btn-reset-schedule-filter"),
    timelinePanel: document.getElementById("timeline-panel"),
    timelineDateLabel: document.getElementById("timeline-date-label"),
    timelineGridInner: document.getElementById("timeline-grid-inner"),
    scheduleListContainer: document.getElementById("schedule-list-container"),
    // Dialog Detail Ruang
    roomDetailDialog: document.getElementById("room-detail-dialog"),
    roomDetailTitle: document.getElementById("room-detail-title"),
    roomDetailMeta: document.getElementById("room-detail-meta"),
    roomDetailFacilities: document.getElementById("room-detail-facilities"),
    roomDetailCount: document.getElementById("room-detail-count"),
    roomDetailUpcoming: document.getElementById("room-detail-upcoming"),
    roomDetailBookBtn: document.getElementById("room-detail-book-btn"),
    // Dialog Reservasi
    reservationDialog: document.getElementById("reservation-dialog"),
    reservationDialogTitle: document.getElementById("reservation-dialog-title"),
    reservationForm: document.getElementById("reservation-form"),
    resEditId: document.getElementById("res-edit-id"),
    resRoom: document.getElementById("res-room"),
    resBorrower: document.getElementById("res-borrower"),
    resOrg: document.getElementById("res-org"),
    resPurpose: document.getElementById("res-purpose"),
    resDate: document.getElementById("res-date"),
    resStart: document.getElementById("res-start"),
    resEnd: document.getElementById("res-end"),
    resNotes: document.getElementById("res-notes"),
    resConflictBox: document.getElementById("res-conflict-box"),
    resConflictMsg: document.getElementById("res-conflict-msg"),
    resGeneralAlert: document.getElementById("res-general-alert"),
    btnFocusTime: document.getElementById("btn-focus-time"),
    btnSaveReservation: document.getElementById("btn-save-reservation"),
    // Dialog Tambah Ruang
    addRoomDialog: document.getElementById("add-room-dialog"),
    addRoomForm: document.getElementById("add-room-form"),
    addRoomAlert: document.getElementById("add-room-alert"),
    btnSaveRoom: document.getElementById("btn-save-room"),
    // Dialog Konfirmasi
    confirmDialog: document.getElementById("confirm-dialog"),
    confirmDialogTitle: document.getElementById("confirm-dialog-title"),
    confirmDialogDesc: document.getElementById("confirm-dialog-desc"),
    confirmDialogHint: document.getElementById("confirm-dialog-hint"),
    confirmDialogOk: document.getElementById("confirm-dialog-ok"),
    // Toast & Live Region
    toastRegion: document.getElementById("toast-region"),
    announcer: document.getElementById("aria-live-announcer"),
  };

  // Pakai waktu lokal: toISOString() berbasis UTC, sehingga pukul 00.00-07.00 WIB masih tanggal kemarin.
  const todayIso = () => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  };

  const escapeHtml = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const timeToMinutes = (hhmm) => {
    const [h, m] = String(hhmm || "00:00").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  /* ---------------------------------------------------------------
   * Mode Terang / Mode Gelap
   * --------------------------------------------------------------- */
  const applyTheme = (theme) => {
    const next = theme === "dark" ? "dark" : "light";
    els.htmlRoot.setAttribute("data-theme", next);
    const isDark = next === "dark";
    els.btnThemeToggle.setAttribute("aria-pressed", String(isDark));
    els.btnThemeToggle.textContent = isDark ? "Mode Terang" : "Mode Gelap";
    try {
      localStorage.setItem("ruangku-theme", next);
    } catch (_) {}
  };

  const savedTheme = (() => {
    try {
      return localStorage.getItem("ruangku-theme");
    } catch (_) {
      return null;
    }
  })();
  applyTheme(savedTheme || "light");

  els.btnThemeToggle.addEventListener("click", () => {
    const current = els.htmlRoot.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  /* ---------------------------------------------------------------
   * Progressive Enhancement Fallbacks (Popover & Dialog)
   * --------------------------------------------------------------- */
  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    import("https://unpkg.com/@oddbird/popover-polyfill@0.7.3/dist/popover.min.js").catch(() => {});
  }

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    }
  }

  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeDialog);
      if (target && target.open) target.close();
    });
  });

  /* ---------------------------------------------------------------
   * Validasi Formulir & Sinkronisasi ARIA (:user-invalid)
   * --------------------------------------------------------------- */
  const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
  const dirtyMap = new WeakMap();

  const linkError = (el, shown) => {
    const errId = el.dataset?.error;
    if (!errId) return;
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errId);
    if (shown) ids.push(errId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  };

  const syncControlAria = (el) => {
    if (!el.matches?.("input, select, textarea")) return;
    const st = dirtyMap.get(el);
    const invalid = supportsUserInvalid
      ? el.matches(":user-invalid") || Boolean(st?.forced && !el.validity.valid)
      : Boolean(st?.interacted && st?.blurred && !el.validity.valid);
    if (!supportsUserInvalid && st?.blurred) {
      el.classList.toggle("user-invalid-fallback", !el.validity.valid);
    } else if (st?.forced) {
      el.classList.toggle("user-invalid-fallback", !el.validity.valid);
    }
    el.setAttribute("aria-invalid", invalid ? "true" : "false");
    linkError(el, invalid);
  };

  const validateTimeRange = () => {
    if (els.resStart.value && els.resEnd.value && els.resEnd.value <= els.resStart.value) {
      els.resEnd.setCustomValidity("Jam selesai harus setelah jam mulai.");
    } else {
      els.resEnd.setCustomValidity("");
    }
  };

  const resetFormAria = (form) => {
    form.querySelectorAll("input, select, textarea").forEach((el) => {
      dirtyMap.delete(el);
      el.classList.remove("user-invalid-fallback", "input-conflict-ring");
      el.setCustomValidity("");
      el.setAttribute("aria-invalid", "false");
      linkError(el, false);
    });
  };

  const bindFormValidation = (form) => {
    resetFormAria(form);
    form.addEventListener(
      "blur",
      (e) => {
        const st = dirtyMap.get(e.target) || { interacted: false, blurred: false };
        st.blurred = true;
        dirtyMap.set(e.target, st);
        syncControlAria(e.target);
      },
      true
    );
    form.addEventListener("input", (e) => {
      const st = dirtyMap.get(e.target) || { interacted: false, blurred: false };
      st.interacted = true;
      st.forced = false;
      dirtyMap.set(e.target, st);
      if (e.target === els.resStart || e.target === els.resEnd) {
        els.resStart.classList.remove("input-conflict-ring");
        els.resEnd.classList.remove("input-conflict-ring");
        els.resConflictBox.hidden = true;
        validateTimeRange();
      }
      syncControlAria(e.target);
    });
    form.addEventListener(
      "change",
      (e) => {
        dirtyMap.set(e.target, { interacted: true, blurred: true, forced: false });
        if (e.target === els.resRoom || e.target === els.resDate) {
          els.resConflictBox.hidden = true;
          els.resStart.classList.remove("input-conflict-ring");
          els.resEnd.classList.remove("input-conflict-ring");
        }
        syncControlAria(e.target);
      },
      true
    );
    form.addEventListener(
      "invalid",
      (e) => {
        dirtyMap.set(e.target, { interacted: true, blurred: true, forced: true });
        syncControlAria(e.target);
      },
      true
    );
  };

  /* ---------------------------------------------------------------
   * Notifikasi Ringkas (Popover Manual di Kanan Bawah)
   * --------------------------------------------------------------- */
  const announce = (text) => {
    if (typeof document.ariaNotify === "function") {
      document.ariaNotify(text);
    } else {
      els.announcer.textContent = "";
      setTimeout(() => {
        els.announcer.textContent = text;
      }, 60);
    }
  };

  const isAnyModalOpen = () => Boolean(document.querySelector("dialog:modal"));

  const restackToasts = () => {
    let offset = 16;
    const openToasts = [...els.toastRegion.querySelectorAll(".toast")];
    for (const t of openToasts.reverse()) {
      t.style.setProperty("--toast-bottom", `${offset}px`);
      offset += (t.offsetHeight || 60) + 10;
    }
  };

  const showToast = (message, type = "info") => {
    if (isAnyModalOpen()) {
      state.queuedToasts.push({ message, type });
      return;
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("popover", "manual");

    const textSpan = document.createElement("span");
    textSpan.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.textContent = "Tutup";
    closeBtn.setAttribute("aria-label", "Tutup pemberitahuan");

    toast.append(textSpan, closeBtn);
    els.toastRegion.append(toast);

    const dismiss = () => {
      try {
        if (typeof toast.hidePopover === "function") toast.hidePopover();
      } catch (_) {}
      toast.remove();
      restackToasts();
    };

    closeBtn.addEventListener("click", dismiss);

    try {
      if (typeof toast.showPopover === "function") toast.showPopover();
    } catch (_) {
      toast.classList.add(":popover-open");
    }

    restackToasts();
    announce(message);

    let timer = setTimeout(dismiss, 5000);
    toast.addEventListener("focusin", () => clearTimeout(timer));
    toast.addEventListener("focusout", () => {
      timer = setTimeout(dismiss, 3200);
    });
  };

  const flushQueuedToasts = () => {
    while (!isAnyModalOpen() && state.queuedToasts.length > 0) {
      const next = state.queuedToasts.shift();
      showToast(next.message, next.type);
    }
  };

  for (const dlg of [els.roomDetailDialog, els.reservationDialog, els.addRoomDialog, els.confirmDialog]) {
    dlg.addEventListener("close", () => {
      flushQueuedToasts();
    });
  }

  /* ---------------------------------------------------------------
   * Pemanggilan Layanan Data & Pemetaan Bahasa Manusiawi
   * --------------------------------------------------------------- */
  const humanizeError = (status, data, fallbackMsg) => {
    const raw = String(data?.error || "");
    if (!raw) return fallbackMsg;
    if (data.timedOut) return raw;
    if (status === 409 && data?.conflict) {
      const c = data.conflict;
      return `Jadwal tersebut sudah terisi pukul ${c.start_time} - ${c.end_time} oleh ${c.booker_name} (${c.purpose}). Silakan pilih jam atau ruangan lain.`;
    }
    if (raw.includes("end_time")) return "Jam selesai harus lebih besar dari jam mulai.";
    if (raw.includes("Maintenance")) return "Ruangan ini sedang dalam masa perawatan sehingga belum dapat dipesan.";
    if (raw.includes("sudah terdaftar")) return "Nama ruangan tersebut sudah terdaftar di katalog.";
    if (raw.includes("tidak ditemukan")) return "Data ruangan atau jadwal yang dimaksud tidak ditemukan.";
    return fallbackMsg;
  };

  // Lebih lama dari antrean database di backend (10 detik), agar proses yang masih berjalan tidak terputus.
  const REQUEST_TIMEOUT_MS = 15000;

  const apiFetch = async (url, options = {}) => {
    try {
      const resp = await fetch(url, {
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
        // Browser tanpa AbortSignal.timeout tetap berjalan, hanya tanpa batas waktu.
        signal: AbortSignal.timeout?.(REQUEST_TIMEOUT_MS),
        ...options,
      });
      const data = await resp.json().catch((err) => {
        if (err.name === "TimeoutError") throw err;
        return {};
      });
      return { ok: resp.ok, status: resp.status, data };
    } catch (err) {
      if (err.name === "TimeoutError") {
        // Perubahan data bisa saja sudah diproses server walau jawabannya terlambat.
        const error = options.method
          ? "Server terlalu lama menjawab. Perubahan mungkin sudah tersimpan, jadi segarkan dan periksa dulu sebelum mengirim ulang."
          : "Server terlalu lama menjawab. Silakan coba beberapa saat lagi.";
        return { ok: false, status: 0, data: { timedOut: true, error } };
      }
      return {
        ok: false,
        status: 0,
        data: { error: "Tidak dapat memuat data saat ini. Silakan coba kembali beberapa saat lagi." },
      };
    }
  };

  /* ---------------------------------------------------------------
   * Navigasi Tab (Katalog Ruang <-> Jadwal & Reservasi)
   * --------------------------------------------------------------- */
  const switchTab = (tabName) => {
    state.activeTab = tabName === "jadwal" ? "jadwal" : "katalog";
    const isKatalog = state.activeTab === "katalog";
    els.viewKatalog.hidden = !isKatalog;
    els.viewJadwal.hidden = isKatalog;

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const active = btn.dataset.tab === state.activeTab;
      btn.classList.toggle("active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
  };

  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  els.brandLink.addEventListener("click", (e) => {
    e.preventDefault();
    switchTab("katalog");
  });

  /* ---------------------------------------------------------------
   * Render Ringkasan, Pilihan Ruangan, Katalog, Timeline & Tabel
   * --------------------------------------------------------------- */
  const renderSummaryStrip = () => {
    const availableRooms = state.rooms.filter((r) => r.status === "Available").length;
    const activeBookings = state.reservations.filter(
      (r) => r.status === "Pending" || r.status === "Confirmed"
    ).length;
    const pendingBookings = state.reservations.filter((r) => r.status === "Pending").length;

    els.statAvailableRooms.textContent = `${availableRooms} ruang`;
    els.statActiveBookings.textContent = `${activeBookings} jadwal`;
    els.statPendingBookings.textContent = `${pendingBookings} pengajuan`;
  };

  const renderRoomFilterSelect = () => {
    const prev = els.resRoomFilter.value;
    els.resRoomFilter.replaceChildren();
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "Semua Ruangan";
    els.resRoomFilter.append(allOpt);

    for (const room of state.rooms) {
      const opt = document.createElement("option");
      opt.value = String(room.id);
      opt.textContent = room.name;
      els.resRoomFilter.append(opt);
    }
    if (prev && [...els.resRoomFilter.options].some((o) => o.value === prev)) {
      els.resRoomFilter.value = prev;
    }
  };

  const populateBookingRoomSelect = (selectedRoomId) => {
    els.resRoom.replaceChildren();
    for (const room of state.rooms) {
      if (room.status !== "Available" && room.id !== selectedRoomId) continue;
      const opt = document.createElement("option");
      opt.value = String(room.id);
      opt.textContent = `${room.name} (${room.capacity} kursi)`;
      els.resRoom.append(opt);
    }
    if (selectedRoomId) {
      els.resRoom.value = String(selectedRoomId);
    }
  };

  const getActiveCountsByRoom = () => {
    const counts = {};
    for (const res of state.reservations) {
      if (res.status === "Pending" || res.status === "Confirmed") {
        counts[res.room_id] = (counts[res.room_id] || 0) + 1;
      }
    }
    return counts;
  };

  const renderCatalog = () => {
    els.roomsContainer.replaceChildren();

    if (state.loadError && state.rooms.length === 0) {
      const box = document.createElement("div");
      box.className = "empty-card";
      box.innerHTML = `
        <p class="empty-title">Data katalog belum dapat ditampilkan</p>
        <p class="empty-desc">${escapeHtml(state.loadError)}</p>
      `;
      els.roomsContainer.append(box);
      return;
    }

    const q = state.roomSearch.trim().toLowerCase();
    const filtered = state.rooms.filter((room) => {
      const matchType = state.roomTypeFilter === "Semua" || room.room_type === state.roomTypeFilter;
      const matchStatus = state.roomStatusFilter === "Semua" || room.status === state.roomStatusFilter;
      const matchQuery =
        !q ||
        room.name.toLowerCase().includes(q) ||
        room.location.toLowerCase().includes(q) ||
        room.facilities.toLowerCase().includes(q);
      return matchType && matchStatus && matchQuery;
    });

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-card";
      empty.innerHTML = `
        <p class="empty-title">Tidak ada ruangan yang cocok dengan pencarian</p>
        <p class="empty-desc">Coba ubah kata kunci pencarian atau tampilkan kembali seluruh kategori dan kondisi ruangan.</p>
        <div class="empty-actions">
          <button type="button" id="btn-empty-reset-catalog" class="btn btn-outline">Atur Ulang Pencarian</button>
        </div>
      `;
      els.roomsContainer.append(empty);
      document.getElementById("btn-empty-reset-catalog").addEventListener("click", resetCatalogFilters);
      return;
    }

    const activeCounts = getActiveCountsByRoom();
    const grid = document.createElement("div");
    grid.className = "rooms-grid";

    for (const room of filtered) {
      const isAvailable = room.status === "Available";
      const activeCount = activeCounts[room.id] ?? room.active_reservations_count ?? 0;

      const card = document.createElement("article");
      card.className = "room-card";

      const body = document.createElement("div");
      body.className = "room-card-body";
      body.innerHTML = `
        <h2 class="room-title">${escapeHtml(room.name)}</h2>
        <p class="room-quiet-meta">
          <span>${escapeHtml(room.room_type)}</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span>${escapeHtml(room.location)}</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span>${Number(room.capacity)} kursi</span>
        </p>
        <p class="room-facilities">${escapeHtml(room.facilities)}</p>
        <div class="room-status-line">
          <span class="${isAvailable ? "status-available" : "status-maintenance"}">
            Kondisi: ${escapeHtml(ROOM_STATUS_LABELS[room.status] || room.status)}
          </span>
          <span class="mono-num">${activeCount} jadwal aktif</span>
        </div>
      `;

      const actions = document.createElement("div");
      actions.className = "room-card-actions";

      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "btn btn-ghost";
      viewBtn.textContent = "Lihat Jadwal";
      viewBtn.addEventListener("click", () => openRoomDetail(room));

      const bookBtn = document.createElement("button");
      bookBtn.type = "button";
      bookBtn.className = isAvailable ? "btn btn-cobalt" : "btn btn-outline";
      bookBtn.disabled = !isAvailable;
      bookBtn.textContent = isAvailable ? "Pesan Ruang" : "Tidak Tersedia";
      if (isAvailable) {
        bookBtn.addEventListener("click", () => openNewReservationDialog(room));
      }

      actions.append(viewBtn, bookBtn);
      card.append(body, actions);
      grid.append(card);
    }

    els.roomsContainer.append(grid);
  };

  const getFilteredReservations = () => {
    const q = state.resSearch.trim().toLowerCase();
    return state.reservations.filter((item) => {
      const matchRoom = state.resRoomFilter === "all" || item.room_id === Number(state.resRoomFilter);
      const matchStatus = state.resStatusFilter === "Semua" || item.status === state.resStatusFilter;
      const matchDate = !state.resDateFilter || item.date === state.resDateFilter;
      const matchQuery =
        !q ||
        item.booker_name.toLowerCase().includes(q) ||
        item.booker_unit.toLowerCase().includes(q) ||
        item.purpose.toLowerCase().includes(q) ||
        String(item.room_name || "").toLowerCase().includes(q);
      return matchRoom && matchStatus && matchDate && matchQuery;
    });
  };

  const resolveTimelineDate = (filtered) => {
    if (state.resDateFilter) return state.resDateFilter;
    const today = todayIso();
    if (filtered.some((r) => r.date === today && r.status !== "Cancelled")) return today;
    const firstActive = filtered.find((r) => r.status !== "Cancelled");
    return firstActive ? firstActive.date : today;
  };

  const renderTimeline = (filtered) => {
    const showTimeline = state.scheduleViewMode === "timeline";
    els.timelinePanel.hidden = !showTimeline;
    if (!showTimeline) return;

    const activeDate = resolveTimelineDate(filtered);
    els.timelineDateLabel.textContent = activeDate;

    const timelineRooms =
      state.resRoomFilter === "all"
        ? state.rooms
        : state.rooms.filter((r) => r.id === Number(state.resRoomFilter));

    els.timelineGridInner.replaceChildren();

    // Sumbu Jam 07:00 - 21:00
    const axis = document.createElement("div");
    axis.className = "timeline-axis";
    const axisLbl = document.createElement("span");
    axisLbl.className = "timeline-axis-label";
    axisLbl.textContent = "Ruangan";
    const hoursRow = document.createElement("div");
    hoursRow.className = "timeline-hours mono-num";
    for (const h of HOURS) {
      const sp = document.createElement("span");
      sp.textContent = `${String(h).padStart(2, "0")}:00`;
      hoursRow.append(sp);
    }
    axis.append(axisLbl, hoursRow);

    const rowsWrap = document.createElement("div");
    rowsWrap.className = "timeline-rows";

    for (const room of timelineRooms) {
      const row = document.createElement("div");
      row.className = "timeline-row";

      const info = document.createElement("div");
      info.innerHTML = `
        <p class="timeline-room-name">${escapeHtml(room.name)}</p>
        <p class="timeline-room-loc">${escapeHtml(room.location)}</p>
      `;

      const track = document.createElement("div");
      track.className = "timeline-track";

      for (const hour of HOURS.slice(1, -1)) {
        const pct = ((hour * 60 - DAY_START_MIN) / DAY_SPAN_MIN) * 100;
        const line = document.createElement("div");
        line.className = "timeline-gridline";
        line.style.left = `${pct}%`;
        track.append(line);
      }

      const roomBookings = filtered.filter(
        (r) => r.room_id === room.id && r.date === activeDate && r.status !== "Cancelled"
      );

      for (const res of roomBookings) {
        const start = Math.max(DAY_START_MIN, timeToMinutes(res.start_time));
        const end = Math.min(DAY_END_MIN, timeToMinutes(res.end_time));
        if (end <= start) continue;

        const leftPct = ((start - DAY_START_MIN) / DAY_SPAN_MIN) * 100;
        const widthPct = ((end - start) / DAY_SPAN_MIN) * 100;

        const block = document.createElement("button");
        block.type = "button";
        block.className = `timeline-block timeline-block-${res.status}`;
        block.style.left = `${leftPct}%`;
        block.style.width = `${widthPct}%`;
        const humanStatus = STATUS_LABELS[res.status] || res.status;
        block.title = `${res.start_time} - ${res.end_time} · ${res.booker_name} (${humanStatus})`;
        block.innerHTML = `
          <div class="timeline-block-time mono-num">${escapeHtml(res.start_time)}-${escapeHtml(res.end_time)}</div>
          <div class="timeline-block-org">${escapeHtml(res.booker_unit)}</div>
        `;

        if (res.status === "Pending" || res.status === "Confirmed") {
          block.addEventListener("click", () => openEditReservationDialog(res));
        } else {
          block.disabled = true;
        }
        track.append(block);
      }

      row.append(info, track);
      rowsWrap.append(row);
    }

    els.timelineGridInner.append(axis, rowsWrap);
  };

  const makeRowActions = (res) => {
    const frag = document.createDocumentFragment();

    const addBtn = (label, cls, handler) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `btn btn-compact ${cls}`;
      b.textContent = label;
      b.addEventListener("click", handler);
      frag.append(b);
    };

    if (res.status === "Pending") {
      addBtn("Setujui", "btn-approve", () => changeReservationStatus(res, "Confirmed"));
      addBtn("Ubah Jadwal", "btn-outline", () => openEditReservationDialog(res));
      addBtn("Batalkan", "btn-warn", () => openConfirmDialog("cancel", res));
    } else if (res.status === "Confirmed") {
      addBtn("Tandai Selesai", "btn-outline", () => changeReservationStatus(res, "Completed"));
      addBtn("Ubah Jadwal", "btn-outline", () => openEditReservationDialog(res));
      addBtn("Batalkan", "btn-warn", () => openConfirmDialog("cancel", res));
    }
    addBtn("Hapus", "btn-danger-outline", () => openConfirmDialog("delete", res));
    return frag;
  };

  const renderSchedule = () => {
    const filtered = getFilteredReservations();
    renderTimeline(filtered);
    els.scheduleListContainer.replaceChildren();

    if (filtered.length === 0) {
      const noRecords = state.reservations.length === 0;
      const empty = document.createElement("div");
      empty.className = "empty-card";
      empty.innerHTML = `
        <p class="empty-title">${
          noRecords
            ? "Belum ada jadwal peminjaman yang tercatat"
            : "Tidak ada jadwal yang sesuai dengan saringan saat ini"
        }</p>
        <p class="empty-desc">${
          noRecords
            ? "Klik tombol Buat Reservasi untuk mengajukan peminjaman ruang rapat atau studio pertama."
            : "Ubah pilihan tanggal, ruangan, status, atau kata kunci pencarian untuk melihat jadwal lainnya."
        }</p>
        <div class="empty-actions">
          <button type="button" id="btn-empty-schedule-action" class="btn ${
            noRecords ? "btn-cobalt" : "btn-outline"
          }">${noRecords ? "Buat Reservasi Pertama" : "Atur Ulang Filter"}</button>
        </div>
      `;
      els.scheduleListContainer.append(empty);
      document.getElementById("btn-empty-schedule-action").addEventListener("click", () => {
        if (noRecords) openNewReservationDialog();
        else resetScheduleFilters();
      });
      return;
    }

    const surface = document.createElement("div");
    surface.className = "schedule-surface";

    // Tabel Desktop & Tablet
    const tableWrap = document.createElement("div");
    tableWrap.className = "desktop-table-wrap";
    const table = document.createElement("table");
    table.className = "schedule-table";
    table.innerHTML = `
      <thead>
        <tr>
          <th scope="col">Kode</th>
          <th scope="col">Ruangan</th>
          <th scope="col">Peminjam &amp; Keperluan</th>
          <th scope="col">Tanggal &amp; Jam</th>
          <th scope="col">Status</th>
          <th scope="col" class="col-actions">Tindakan</th>
        </tr>
      </thead>
    `;
    const tbody = document.createElement("tbody");

    // Kartu Bertumpuk Mobile
    const mobileWrap = document.createElement("div");
    mobileWrap.className = "mobile-cards-wrap";

    for (const res of filtered) {
      const code = `#${String(res.id).padStart(3, "0")}`;
      const humanStatus = STATUS_LABELS[res.status] || res.status;

      // Baris Tabel
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="mono-num">${code}</td>
        <td><strong>${escapeHtml(res.room_name)}</strong><div class="purpose-line">${escapeHtml(res.room_location)}</div></td>
        <td>
          <div class="borrower-line">${escapeHtml(res.booker_name)} <span class="org-sub">&middot; ${escapeHtml(res.booker_unit)}</span></div>
          <div class="purpose-line">${escapeHtml(res.purpose)}${res.notes ? ` (${escapeHtml(res.notes)})` : ""}</div>
        </td>
        <td class="mono-num">
          <div>${escapeHtml(res.date)}</div>
          <div class="purpose-line mono-num">${escapeHtml(res.start_time)} - ${escapeHtml(res.end_time)}</div>
        </td>
        <td><span class="status-pill status-pill-${escapeHtml(res.status)}">${escapeHtml(humanStatus)}</span></td>
      `;
      const tdAct = document.createElement("td");
      tdAct.className = "col-actions";
      const actGroup = document.createElement("div");
      actGroup.className = "action-group";
      actGroup.append(makeRowActions(res));
      tdAct.append(actGroup);
      tr.append(tdAct);
      tbody.append(tr);

      // Kartu Mobile
      const mCard = document.createElement("article");
      mCard.className = "mobile-res-card";
      mCard.innerHTML = `
        <div class="mobile-res-top">
          <div>
            <p class="mobile-res-id mono-num">${code}</p>
            <h3 class="mobile-res-room">${escapeHtml(res.room_name)}</h3>
          </div>
          <span class="status-pill status-pill-${escapeHtml(res.status)}">${escapeHtml(humanStatus)}</span>
        </div>
        <div class="mobile-res-details">
          <p class="borrower-line">${escapeHtml(res.booker_name)} &middot; ${escapeHtml(res.booker_unit)}</p>
          <p>${escapeHtml(res.purpose)}</p>
          <p class="mono-num">${escapeHtml(res.date)} &middot; ${escapeHtml(res.start_time)} - ${escapeHtml(res.end_time)}</p>
        </div>
      `;
      const mActions = document.createElement("div");
      mActions.className = "mobile-res-actions";
      mActions.append(makeRowActions(res));
      mCard.append(mActions);
      mobileWrap.append(mCard);
    }

    table.append(tbody);
    tableWrap.append(table);
    surface.append(tableWrap, mobileWrap);
    els.scheduleListContainer.append(surface);
  };

  const renderAll = () => {
    renderSummaryStrip();
    renderRoomFilterSelect();
    renderCatalog();
    renderSchedule();
  };

  /* ---------------------------------------------------------------
   * Pengambilan Data Awal & Penyegaran
   * --------------------------------------------------------------- */
  const refreshData = async (showNotice = false) => {
    const [roomsRes, resListRes] = await Promise.all([
      apiFetch("/rooms"),
      apiFetch("/reservations"),
    ]);

    if (roomsRes.ok && Array.isArray(roomsRes.data.rooms)) {
      state.rooms = roomsRes.data.rooms;
      state.loadError = null;
    } else {
      state.loadError = humanizeError(
        roomsRes.status,
        roomsRes.data,
        "Daftar ruangan belum dapat dimuat saat ini."
      );
    }

    if (resListRes.ok && Array.isArray(resListRes.data.reservations)) {
      state.reservations = resListRes.data.reservations;
    }

    renderAll();
    if (showNotice) {
      const failed = [roomsRes, resListRes].find((r) => !r.ok);
      if (failed) {
        showToast(humanizeError(failed.status, failed.data, "Jadwal belum dapat diperbarui saat ini."), "error");
      } else {
        showToast("Daftar ruang dan jadwal peminjaman telah diperbarui.", "info");
      }
    }
  };

  /* ---------------------------------------------------------------
   * Dialog 1: Detail Ruangan
   * --------------------------------------------------------------- */
  const openRoomDetail = async (room) => {
    state.detailRoom = room;
    els.roomDetailTitle.textContent = room.name;
    els.roomDetailMeta.textContent = `${room.room_type} · ${room.location} · ${room.capacity} kursi`;
    els.roomDetailFacilities.textContent = room.facilities;
    els.roomDetailBookBtn.disabled = room.status !== "Available";
    els.roomDetailBookBtn.textContent =
      room.status === "Available" ? "Pesan Ruangan Ini" : "Sedang Dalam Perawatan";

    els.roomDetailUpcoming.innerHTML = '<p class="upcoming-empty">Memuat jadwal ruangan...</p>';
    els.roomDetailDialog.showModal();

    const { ok, status, data } = await apiFetch(`/rooms/${room.id}`);
    if (!ok) {
      const message = humanizeError(status, data, "Jadwal ruangan belum dapat dimuat saat ini.");
      els.roomDetailCount.textContent = "-";
      els.roomDetailUpcoming.innerHTML = `<p class="upcoming-empty">${escapeHtml(message)}</p>`;
      return;
    }
    const upcoming = ok && data.room ? data.room.upcoming_reservations || [] : [];
    els.roomDetailCount.textContent = `${upcoming.length} jadwal`;

    if (upcoming.length === 0) {
      els.roomDetailUpcoming.innerHTML =
        '<p class="upcoming-empty">Belum ada jadwal pemakaian aktif untuk ruangan ini.</p>';
      return;
    }

    const ul = document.createElement("ul");
    ul.className = "upcoming-list";
    for (const item of upcoming) {
      const li = document.createElement("li");
      li.className = "upcoming-item";
      const labelStatus = STATUS_LABELS[item.status] || item.status;
      li.innerHTML = `
        <div>
          <div class="borrower-line">${escapeHtml(item.booker_name)} <span class="org-sub">&middot; ${escapeHtml(item.booker_unit)}</span></div>
          <div class="purpose-line">${escapeHtml(item.purpose)}</div>
        </div>
        <div style="text-align:right">
          <div class="mono-num" style="font-size:0.8rem">${escapeHtml(item.date)} &middot; ${escapeHtml(item.start_time)}-${escapeHtml(item.end_time)}</div>
          <span class="status-pill status-pill-${escapeHtml(item.status)}">${escapeHtml(labelStatus)}</span>
        </div>
      `;
      ul.append(li);
    }
    els.roomDetailUpcoming.replaceChildren(ul);
  };

  els.roomDetailBookBtn.addEventListener("click", () => {
    const room = state.detailRoom;
    if (els.roomDetailDialog.open) els.roomDetailDialog.close();
    if (room && room.status === "Available") {
      openNewReservationDialog(room);
    }
  });

  /* ---------------------------------------------------------------
   * Dialog 2: Buat Reservasi Baru & Ubah Jadwal
   * --------------------------------------------------------------- */
  const openNewReservationDialog = (preselectedRoom) => {
    resetFormAria(els.reservationForm);
    els.resConflictBox.hidden = true;
    els.resGeneralAlert.hidden = true;

    const fallbackRoom =
      preselectedRoom || state.rooms.find((r) => r.status === "Available") || state.rooms[0];

    els.resEditId.value = "";
    els.reservationDialogTitle.textContent = "Buat Reservasi Ruang";
    els.btnSaveReservation.textContent = "Simpan Reservasi";
    populateBookingRoomSelect(fallbackRoom ? fallbackRoom.id : null);

    els.resBorrower.value = "";
    els.resOrg.value = "";
    els.resPurpose.value = "";
    const today = todayIso();
    els.resDate.min = today;
    els.resDate.value = state.resDateFilter > today ? state.resDateFilter : today;
    els.resStart.value = "09:00";
    els.resEnd.value = "10:30";
    els.resNotes.value = "";

    els.reservationDialog.showModal();
  };

  const openEditReservationDialog = (res) => {
    resetFormAria(els.reservationForm);
    els.resConflictBox.hidden = true;
    els.resGeneralAlert.hidden = true;

    els.resEditId.value = String(res.id);
    els.reservationDialogTitle.textContent = `Ubah Jadwal #${String(res.id).padStart(3, "0")}`;
    els.btnSaveReservation.textContent = "Simpan Perubahan";
    populateBookingRoomSelect(res.room_id);

    els.resBorrower.value = res.booker_name;
    els.resOrg.value = res.booker_unit;
    els.resPurpose.value = res.purpose;
    // Reservasi lama tetap bisa diedit: batasnya tanggal asli, bukan hari ini.
    const today = todayIso();
    els.resDate.min = res.date < today ? res.date : today;
    els.resDate.value = res.date;
    els.resStart.value = res.start_time;
    els.resEnd.value = res.end_time;
    els.resNotes.value = res.notes || "";

    els.reservationDialog.showModal();
  };

  els.btnFocusTime.addEventListener("click", () => {
    els.resStart.focus();
  });

  els.reservationForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.resConflictBox.hidden = true;
    els.resGeneralAlert.hidden = true;
    validateTimeRange();

    if (!els.reservationForm.checkValidity()) {
      const firstInvalid = els.reservationForm.querySelector(":invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const editId = els.resEditId.value;
    const payload = {
      room_id: Number(els.resRoom.value),
      booker_name: els.resBorrower.value.trim(),
      booker_unit: els.resOrg.value.trim(),
      purpose: els.resPurpose.value.trim(),
      date: els.resDate.value,
      start_time: els.resStart.value,
      end_time: els.resEnd.value,
      notes: els.resNotes.value.trim(),
    };

    els.btnSaveReservation.disabled = true;
    try {
      const { ok, status, data } = await apiFetch(
        editId ? `/reservations/${editId}` : "/reservations",
        {
          method: editId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }
      );

      if (!ok) {
        if (status === 409) {
          const roomObj = state.rooms.find((r) => r.id === payload.room_id);
          const rName = roomObj ? roomObj.name : "Ruangan pilihan";
          const c = data.conflict;
          els.resConflictMsg.textContent = c
            ? `${rName} sudah dipesan pada tanggal ${c.date} pukul ${c.start_time} - ${c.end_time} oleh ${c.booker_name} (${c.purpose}). Silakan pilih jam atau ruangan lain.`
            : `${rName} sudah terisi pada jam tersebut. Silakan sesuaikan jam peminjaman.`;
          els.resConflictBox.hidden = false;
          els.resStart.classList.add("input-conflict-ring");
          els.resEnd.classList.add("input-conflict-ring");
        } else {
          els.resGeneralAlert.textContent = humanizeError(
            status,
            data,
            "Pengajuan jadwal belum dapat disimpan. Periksa kembali isian formulir."
          );
          els.resGeneralAlert.hidden = false;
        }
        return;
      }

      els.reservationDialog.close();
      await refreshData(false);
      switchTab("jadwal");
      showToast(
        editId
          ? "Perubahan jadwal peminjaman berhasil disimpan."
          : "Pengajuan peminjaman ruang berhasil disimpan.",
        "success"
      );
    } finally {
      els.btnSaveReservation.disabled = false;
    }
  });

  /* ---------------------------------------------------------------
   * Dialog 3: Tambah Ruangan Baru
   * --------------------------------------------------------------- */
  els.btnOpenAddRoom.addEventListener("click", () => {
    resetFormAria(els.addRoomForm);
    els.addRoomAlert.hidden = true;
    els.addRoomForm.reset();
    document.getElementById("new-room-cap").value = "12";
    els.addRoomDialog.showModal();
  });

  els.addRoomForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.addRoomAlert.hidden = true;

    if (!els.addRoomForm.checkValidity()) {
      const firstInvalid = els.addRoomForm.querySelector(":invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const payload = {
      name: document.getElementById("new-room-name").value.trim(),
      room_type: document.getElementById("new-room-type").value,
      capacity: Number(document.getElementById("new-room-cap").value),
      status: document.getElementById("new-room-status").value,
      location: document.getElementById("new-room-loc").value.trim(),
      facilities: document.getElementById("new-room-fac").value.trim(),
    };

    els.btnSaveRoom.disabled = true;
    try {
      const { ok, status, data } = await apiFetch("/rooms", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!ok) {
        els.addRoomAlert.textContent = humanizeError(
          status,
          data,
          "Ruangan baru belum dapat disimpan. Periksa kembali kelengkapan data."
        );
        els.addRoomAlert.hidden = false;
        return;
      }

      els.addRoomDialog.close();
      await refreshData(false);
      showToast(`Ruangan "${payload.name}" berhasil ditambahkan ke katalog.`, "success");
    } finally {
      els.btnSaveRoom.disabled = false;
    }
  });

  /* ---------------------------------------------------------------
   * Perubahan Status & Dialog 4: Konfirmasi Batalkan / Hapus
   * --------------------------------------------------------------- */
  const changeReservationStatus = async (res, nextStatus) => {
    const { ok, status, data } = await apiFetch(`/reservations/${res.id}`, {
      method: "PUT",
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!ok) {
      showToast(
        humanizeError(status, data, "Status peminjaman belum dapat diperbarui."),
        "error"
      );
      return;
    }
    await refreshData(false);
    const label = STATUS_LABELS[nextStatus] || nextStatus;
    showToast(`Status jadwal #${String(res.id).padStart(3, "0")} diperbarui menjadi ${label}.`, "success");
  };

  const openConfirmDialog = (mode, res) => {
    state.confirmContext = { mode, res };
    const code = `#${String(res.id).padStart(3, "0")}`;
    if (mode === "cancel") {
      els.confirmDialogTitle.textContent = `Batalkan Peminjaman ${code}?`;
      els.confirmDialogDesc.textContent = `Jadwal pemakaian ${res.room_name} pada ${res.date} (${res.start_time} - ${res.end_time}) atas nama ${res.booker_name} akan dibatalkan.`;
      els.confirmDialogHint.textContent = "Jam tersebut akan segera terbuka kembali untuk peminjam lain.";
      els.confirmDialogOk.textContent = "Ya, Batalkan Jadwal";
    } else {
      els.confirmDialogTitle.textContent = `Hapus Jadwal ${code}?`;
      els.confirmDialogDesc.textContent = `Catatan peminjaman ${res.room_name} atas nama ${res.booker_name} (${res.date}, ${res.start_time} - ${res.end_time}) akan dihapus secara permanen.`;
      els.confirmDialogHint.textContent = "Tindakan ini tidak dapat dikembalikan.";
      els.confirmDialogOk.textContent = "Ya, Hapus Permanen";
    }
    els.confirmDialog.returnValue = "";
    els.confirmDialog.showModal();
  };

  els.confirmDialog.addEventListener("close", async () => {
    const choice = els.confirmDialog.returnValue;
    els.confirmDialog.returnValue = "";
    const ctx = state.confirmContext;
    state.confirmContext = null;

    if (choice !== "confirm" || !ctx) return;

    if (ctx.mode === "cancel") {
      await changeReservationStatus(ctx.res, "Cancelled");
    } else {
      const { ok, status, data } = await apiFetch(`/reservations/${ctx.res.id}`, {
        method: "DELETE",
      });
      if (!ok) {
        showToast(humanizeError(status, data, "Jadwal gagal dihapus."), "error");
        return;
      }
      await refreshData(false);
      showToast(`Jadwal #${String(ctx.res.id).padStart(3, "0")} telah dihapus.`, "success");
    }
  });

  /* ---------------------------------------------------------------
   * Pengikatan Filter & Tombol Aksi Utama
   * --------------------------------------------------------------- */
  const resetCatalogFilters = () => {
    state.roomTypeFilter = "Semua";
    state.roomStatusFilter = "Semua";
    state.roomSearch = "";
    els.roomStatusFilter.value = "Semua";
    els.roomSearchInput.value = "";
    document.querySelectorAll("[data-room-type]").forEach((b) => {
      const active = b.dataset.roomType === "Semua";
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    renderCatalog();
  };

  const resetScheduleFilters = () => {
    state.resRoomFilter = "all";
    state.resStatusFilter = "Semua";
    state.resDateFilter = "";
    state.resSearch = "";
    els.resRoomFilter.value = "all";
    els.resDateFilter.value = "";
    els.resSearchInput.value = "";
    document.querySelectorAll("[data-status-filter]").forEach((b) => {
      const active = b.dataset.statusFilter === "Semua";
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    renderSchedule();
  };

  document.querySelectorAll("[data-room-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.roomTypeFilter = btn.dataset.roomType;
      document.querySelectorAll("[data-room-type]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      renderCatalog();
    });
  });

  els.roomStatusFilter.addEventListener("change", () => {
    state.roomStatusFilter = els.roomStatusFilter.value;
    renderCatalog();
  });

  els.roomSearchInput.addEventListener("input", () => {
    state.roomSearch = els.roomSearchInput.value;
    renderCatalog();
  });

  document.querySelectorAll("[data-view-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.scheduleViewMode = btn.dataset.viewMode;
      document.querySelectorAll("[data-view-mode]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      renderSchedule();
    });
  });

  document.querySelectorAll("[data-status-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.resStatusFilter = btn.dataset.statusFilter;
      document.querySelectorAll("[data-status-filter]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      renderSchedule();
    });
  });

  els.resSearchInput.addEventListener("input", () => {
    state.resSearch = els.resSearchInput.value;
    renderSchedule();
  });

  els.resRoomFilter.addEventListener("change", () => {
    state.resRoomFilter = els.resRoomFilter.value;
    renderSchedule();
  });

  els.resDateFilter.addEventListener("change", () => {
    state.resDateFilter = els.resDateFilter.value;
    renderSchedule();
  });

  els.btnResetScheduleFilter.addEventListener("click", resetScheduleFilters);
  els.btnOpenBookingTop.addEventListener("click", () => openNewReservationDialog());
  els.btnRefreshData.addEventListener("click", () => refreshData(true));

  /* ---------------------------------------------------------------
   * Inisialisasi Awal
   * --------------------------------------------------------------- */
  bindFormValidation(els.reservationForm);
  bindFormValidation(els.addRoomForm);
  refreshData(false);
})();
