(() => {
  "use strict";

  const state = {
    rooms: [],
    reservations: [],
    selectedRoomFilter: "",
    selectedRoomId: null,
    pendingDeleteId: null,
    queuedToasts: [],
    roomsError: null,
    reservationsError: null,
  };

  const els = {
    htmlRoot: document.documentElement,
    lastContainerId: document.getElementById("last-container-id"),
    btnLbTest: document.getElementById("btn-lb-test"),
    btnThemeToggle: document.getElementById("btn-theme-toggle"),
    lbPingResults: document.getElementById("lb-ping-results"),
    roomsGrid: document.getElementById("rooms-grid"),
    roomSelect: document.getElementById("room_id"),
    filterRoomSelect: document.getElementById("filter-room"),
    editRoomSelect: document.getElementById("edit-room-id"),
    bookingForm: document.getElementById("booking-form"),
    bookingConflictBanner: document.getElementById("booking-conflict-banner"),
    btnSubmitBooking: document.getElementById("btn-submit-booking"),
    filterForm: document.getElementById("filter-form"),
    btnClearFilter: document.getElementById("btn-clear-filter"),
    btnRefresh: document.getElementById("btn-refresh"),
    reservationsTbody: document.getElementById("reservations-tbody"),
    reservationsCount: document.getElementById("reservations-count"),
    editDialog: document.getElementById("edit-dialog"),
    editForm: document.getElementById("edit-form"),
    editConflictBanner: document.getElementById("edit-conflict-banner"),
    editSaveBtn: document.getElementById("edit-save-btn"),
    deleteDialog: document.getElementById("delete-dialog"),
    deleteDialogDesc: document.getElementById("delete-dialog-desc"),
    toastRegion: document.getElementById("toast-region"),
    announcer: document.getElementById("aria-live-announcer"),
  };

  /* ---------------------------------------------------------------
   * Theme Toggle (Light / Dark - antislop R-21 & R-34)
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
   * Progressive Enhancement Fallbacks (modern-web-guidance)
   * --------------------------------------------------------------- */
  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js").catch(() => {});
  }

  if (!("commandForElement" in HTMLButtonElement.prototype)) {
    const cancelEditBtn = document.getElementById("edit-cancel-btn");
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener("click", () => els.editDialog.close());
    }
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

  /* ---------------------------------------------------------------
   * Accessible Form Validation & ARIA Sync (validate-input-after-interaction)
   * --------------------------------------------------------------- */
  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  };

  const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
  const dirtyState = new WeakMap();

  const syncControlAria = (el) => {
    if (!el.matches?.("input, select, textarea")) return;
    const tracked = dirtyState.get(el);
    const invalid = supportsUserInvalid
      ? el.matches(":user-invalid") || Boolean(tracked?.forcedInvalid && !el.validity.valid)
      : Boolean(tracked?.hasInteracted && tracked?.hasBlurred && !el.validity.valid);
    if (!supportsUserInvalid && tracked?.hasBlurred) {
      el.classList.toggle("user-invalid-fallback", !el.validity.valid);
      el.classList.toggle("user-valid-fallback", el.validity.valid);
    } else if (tracked?.forcedInvalid) {
      el.classList.toggle("user-invalid-fallback", !el.validity.valid);
    }
    el.setAttribute("aria-invalid", invalid ? "true" : "false");
    linkError(el, invalid);
  };

  const initFormAriaSync = (form) => {
    form.querySelectorAll("input, select, textarea").forEach((el) => {
      el.setAttribute("aria-invalid", "false");
    });

    form.addEventListener(
      "blur",
      (e) => {
        const st = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
        st.hasBlurred = true;
        dirtyState.set(e.target, st);
        syncControlAria(e.target);
      },
      true
    );

    form.addEventListener("input", (e) => {
      const st = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      st.forcedInvalid = false;
      dirtyState.set(e.target, st);
      if (e.target.id === "end_time" || e.target.id === "start_time") {
        validateTimePair(
          document.getElementById("start_time"),
          document.getElementById("end_time")
        );
      }
      syncControlAria(e.target);
    });

    form.addEventListener(
      "change",
      (e) => {
        const st = dirtyState.get(e.target) || { hasInteracted: true, hasBlurred: true };
        st.hasInteracted = true;
        st.hasBlurred = true;
        st.forcedInvalid = false;
        dirtyState.set(e.target, st);
        syncControlAria(e.target);
      },
      true
    );

    form.addEventListener(
      "invalid",
      (e) => {
        dirtyState.set(e.target, { hasInteracted: true, hasBlurred: true, forcedInvalid: true });
        syncControlAria(e.target);
      },
      true
    );

    form.addEventListener("reset", () => {
      setTimeout(() => {
        els.bookingConflictBanner.hidden = true;
        form.querySelectorAll("input, select, textarea").forEach((el) => {
          dirtyState.delete(el);
          el.classList.remove("user-invalid-fallback", "user-valid-fallback");
          el.setCustomValidity("");
          el.setAttribute("aria-invalid", "false");
          linkError(el, false);
        });
      });
    });
  };

  const validateTimePair = (startInput, endInput) => {
    if (!startInput || !endInput) return;
    if (startInput.value && endInput.value && endInput.value <= startInput.value) {
      endInput.setCustomValidity("Jam selesai harus lebih besar dari jam mulai.");
    } else {
      endInput.setCustomValidity("");
    }
  };

  /* ---------------------------------------------------------------
   * Persistent Toast Notifications (popover="manual")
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
      offset += (t.offsetHeight || 64) + 10;
    }
  };

  const showToast = (message, type = "info") => {
    if (isAnyModalOpen()) {
      state.queuedToasts.push({ message, type });
      return;
    }

    const prefix = type === "success" ? "[Berhasil] " : type === "error" ? "[Gagal] " : "[Info] ";
    const fullText = `${prefix}${message}`;

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("popover", "manual");

    const textSpan = document.createElement("span");
    textSpan.textContent = fullText;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.textContent = "Tutup";
    closeBtn.setAttribute("aria-label", "Tutup notifikasi");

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
    announce(fullText);

    let timer = setTimeout(dismiss, 5500);
    toast.addEventListener("focusin", () => clearTimeout(timer));
    toast.addEventListener("focusout", () => {
      timer = setTimeout(dismiss, 3500);
    });
  };

  const flushQueuedToasts = () => {
    while (!isAnyModalOpen() && state.queuedToasts.length > 0) {
      const next = state.queuedToasts.shift();
      showToast(next.message, next.type);
    }
  };

  /* ---------------------------------------------------------------
   * API Fetch Helper + Container ID Telemetry
   * --------------------------------------------------------------- */
  const apiFetch = async (url, options = {}) => {
    try {
      const resp = await fetch(url, {
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
        ...options,
      });
      const data = await resp.json().catch(() => ({}));
      const handledBy = resp.headers.get("X-Handled-By") || data.container_id || "unknown";
      els.lastContainerId.textContent = handledBy;
      return { ok: resp.ok, status: resp.status, data, handledBy, networkError: false };
    } catch (err) {
      els.lastContainerId.textContent = "offline";
      return {
        ok: false,
        status: 0,
        data: { error: "Koneksi ke server gagal. Pastikan layanan Nginx dan Backend sedang berjalan." },
        handledBy: "offline",
        networkError: true,
      };
    }
  };

  /* ---------------------------------------------------------------
   * Render Rooms & Select Options (with actionable empty/error states - R-27)
   * --------------------------------------------------------------- */
  const renderRoomSelects = () => {
    const selects = [
      { el: els.roomSelect, placeholder: "Pilih ruang rapat atau studio" },
      { el: els.filterRoomSelect, placeholder: "Semua Ruangan" },
      { el: els.editRoomSelect, placeholder: "Pilih ruangan" },
    ];

    for (const { el, placeholder } of selects) {
      const current = el.value;
      el.replaceChildren();
      const defaultOpt = document.createElement("option");
      defaultOpt.value = "";
      defaultOpt.textContent = placeholder;
      el.append(defaultOpt);

      for (const room of state.rooms) {
        const opt = document.createElement("option");
        opt.value = String(room.id);
        opt.textContent = `${room.name} (${room.room_type}, Kap. ${room.capacity})`;
        el.append(opt);
      }
      if (current) el.value = current;
    }
  };

  const renderRoomsGrid = () => {
    els.roomsGrid.replaceChildren();

    if (state.roomsError) {
      const errBox = document.createElement("div");
      errBox.className = "state-box";
      errBox.textContent = `${state.roomsError} Klik tombol "Muat Ulang" pada bagian daftar jadwal untuk mencoba lagi.`;
      els.roomsGrid.append(errBox);
      return;
    }

    const filtered = state.selectedRoomFilter
      ? state.rooms.filter((r) => r.room_type === state.selectedRoomFilter)
      : state.rooms;

    if (filtered.length === 0) {
      const emptyBox = document.createElement("p");
      emptyBox.className = "state-box";
      emptyBox.textContent = state.selectedRoomFilter
        ? `Tidak ada ruangan bertipe "${state.selectedRoomFilter}". Klik filter "Semua" untuk menampilkan seluruh ruang.`
        : "Belum ada ruangan terdaftar di basis data.";
      els.roomsGrid.append(emptyBox);
      return;
    }

    for (const room of filtered) {
      const card = document.createElement("article");
      card.className = `room-card${state.selectedRoomId === room.id ? " selected" : ""}`;

      const top = document.createElement("div");
      top.className = "room-card-top";
      const title = document.createElement("h3");
      title.textContent = room.name;
      const badge = document.createElement("span");
      badge.className = "type-badge";
      badge.textContent = room.room_type;
      top.append(title, badge);

      const meta = document.createElement("ul");
      meta.className = "room-meta";
      meta.innerHTML = `
        <li><strong>Lokasi:</strong> ${escapeHtml(room.location)}</li>
        <li><strong>Kapasitas:</strong> ${Number(room.capacity)} orang</li>
        <li><strong>Fasilitas:</strong> ${escapeHtml(room.facilities)}</li>
      `;

      const footer = document.createElement("div");
      footer.className = "room-card-footer";
      const activeCount = document.createElement("span");
      activeCount.className = "hint";
      activeCount.textContent = `${room.active_reservations_count || 0} jadwal aktif`;

      const chooseBtn = document.createElement("button");
      chooseBtn.type = "button";
      chooseBtn.className = "btn btn-accent btn-sm";
      chooseBtn.textContent = "Pilih Ruang";
      chooseBtn.addEventListener("click", () => {
        state.selectedRoomId = room.id;
        els.roomSelect.value = String(room.id);
        syncControlAria(els.roomSelect);
        renderRoomsGrid();
        document.getElementById("booker_name").focus();
      });

      footer.append(activeCount, chooseBtn);
      card.append(top, meta, footer);
      els.roomsGrid.append(card);
    }
  };

  /* ---------------------------------------------------------------
   * Render Reservations Table & Workflow Actions
   * --------------------------------------------------------------- */
  const hasActiveFilters = () =>
    Boolean(
      document.getElementById("filter-q").value.trim() ||
        els.filterRoomSelect.value ||
        document.getElementById("filter-status").value ||
        document.getElementById("filter-date").value
    );

  const renderReservationsTable = () => {
    els.reservationsCount.textContent = String(state.reservations.length);
    els.reservationsTbody.replaceChildren();

    if (state.reservationsError) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "empty-cell";
      td.textContent = `${state.reservationsError} Tekan tombol "Muat Ulang" untuk mengambil ulang data.`;
      tr.append(td);
      els.reservationsTbody.append(tr);
      return;
    }

    if (state.reservations.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "empty-cell";
      td.textContent = hasActiveFilters()
        ? 'Tidak ada jadwal yang cocok dengan filter aktif. Klik tombol "Bersihkan" untuk menampilkan semua reservasi.'
        : 'Belum ada reservasi tercatat. Pilih ruangan pada katalog lalu isi formulir "Buat Reservasi Baru".';
      tr.append(td);
      els.reservationsTbody.append(tr);
      return;
    }

    for (const res of state.reservations) {
      const tr = document.createElement("tr");

      const th = document.createElement("th");
      th.scope = "row";
      th.innerHTML = `${escapeHtml(res.room_name)}<br><span class="hint">${escapeHtml(res.room_type)} &bull; ${escapeHtml(res.room_location)}</span>`;

      const tdSchedule = document.createElement("td");
      tdSchedule.innerHTML = `<strong class="schedule-time">${escapeHtml(res.date)}</strong><br><span class="schedule-time">${escapeHtml(res.start_time)} - ${escapeHtml(res.end_time)}</span>`;

      const tdBooker = document.createElement("td");
      tdBooker.innerHTML = `<strong>${escapeHtml(res.booker_name)}</strong><br><span class="hint">${escapeHtml(res.booker_unit)}</span>`;

      const tdPurpose = document.createElement("td");
      tdPurpose.textContent = res.purpose;
      if (res.notes) {
        const noteEl = document.createElement("div");
        noteEl.className = "hint";
        noteEl.textContent = `Catatan: ${res.notes}`;
        tdPurpose.append(noteEl);
      }

      const tdStatus = document.createElement("td");
      const statusBadge = document.createElement("span");
      statusBadge.className = `status-badge status-${res.status}`;
      statusBadge.textContent = res.status;
      tdStatus.append(statusBadge);

      const tdActions = document.createElement("td");
      const actionsWrap = document.createElement("div");
      actionsWrap.className = "row-actions";

      if (res.status === "Pending") {
        actionsWrap.append(
          makeActionBtn("Konfirmasi", "btn-success", () => updateStatus(res.id, "Confirmed")),
          makeActionBtn("Edit", "btn-secondary", () => openEditDialog(res)),
          makeActionBtn("Batalkan", "btn-warning", () => updateStatus(res.id, "Cancelled"))
        );
      } else if (res.status === "Confirmed") {
        actionsWrap.append(
          makeActionBtn("Selesai", "btn-primary", () => updateStatus(res.id, "Completed")),
          makeActionBtn("Edit", "btn-secondary", () => openEditDialog(res)),
          makeActionBtn("Batalkan", "btn-warning", () => updateStatus(res.id, "Cancelled"))
        );
      }

      actionsWrap.append(makeActionBtn("Hapus", "btn-danger", () => openDeleteDialog(res)));
      tdActions.append(actionsWrap);

      tr.append(th, tdSchedule, tdBooker, tdPurpose, tdStatus, tdActions);
      els.reservationsTbody.append(tr);
    }
  };

  const makeActionBtn = (label, variantClass, onClick) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn btn-sm ${variantClass}`;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  };

  const escapeHtml = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  /* ---------------------------------------------------------------
   * Data Loading & CRUD Operations
   * --------------------------------------------------------------- */
  const loadRooms = async () => {
    const { ok, data } = await apiFetch("/rooms");
    if (ok && Array.isArray(data.rooms)) {
      state.roomsError = null;
      state.rooms = data.rooms;
      renderRoomSelects();
      renderRoomsGrid();
    } else {
      state.roomsError = data.error || "Gagal memuat katalog ruang dari server.";
      renderRoomsGrid();
    }
  };

  const loadReservations = async () => {
    const params = new URLSearchParams();
    const q = document.getElementById("filter-q").value.trim();
    const roomId = els.filterRoomSelect.value;
    const status = document.getElementById("filter-status").value;
    const date = document.getElementById("filter-date").value;

    if (q) params.set("q", q);
    if (roomId) params.set("room_id", roomId);
    if (status) params.set("status", status);
    if (date) params.set("date", date);

    const qs = params.toString();
    const { ok, data } = await apiFetch(`/reservations${qs ? `?${qs}` : ""}`);
    if (ok && Array.isArray(data.reservations)) {
      state.reservationsError = null;
      state.reservations = data.reservations;
      renderReservationsTable();
    } else {
      state.reservationsError = data.error || "Gagal memuat daftar jadwal reservasi.";
      renderReservationsTable();
    }
  };

  const refreshAll = async () => {
    await Promise.all([loadRooms(), loadReservations()]);
  };

  const updateStatus = async (id, nextStatus) => {
    const { ok, data, handledBy } = await apiFetch(`/reservations/${id}`, {
      method: "PUT",
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!ok) {
      showToast(data.error || "Gagal memperbarui status reservasi.", "error");
      return;
    }
    showToast(`Status reservasi #${id} diubah menjadi ${nextStatus} (kontainer ${handledBy}).`, "success");
    await refreshAll();
  };

  /* ---------------------------------------------------------------
   * Modal Dialogs (Edit & Delete)
   * --------------------------------------------------------------- */
  const openEditDialog = (res) => {
    els.editConflictBanner.hidden = true;
    document.getElementById("edit-id").value = String(res.id);
    els.editRoomSelect.value = String(res.room_id);
    document.getElementById("edit-booker-name").value = res.booker_name;
    document.getElementById("edit-booker-unit").value = res.booker_unit;
    document.getElementById("edit-purpose").value = res.purpose;
    document.getElementById("edit-date").value = res.date;
    document.getElementById("edit-start-time").value = res.start_time;
    document.getElementById("edit-end-time").value = res.end_time;
    els.editDialog.showModal();
  };

  const openDeleteDialog = (res) => {
    state.pendingDeleteId = res.id;
    els.deleteDialogDesc.textContent =
      `Hapus reservasi #${res.id} atas nama ${res.booker_name} di ${res.room_name} (${res.date}, ${res.start_time} - ${res.end_time})?`;
    els.deleteDialog.showModal();
  };

  els.editDialog.addEventListener("close", () => {
    els.editDialog.returnValue = "";
    flushQueuedToasts();
  });

  els.deleteDialog.addEventListener("close", async () => {
    const choice = els.deleteDialog.returnValue;
    els.deleteDialog.returnValue = "";
    const targetId = state.pendingDeleteId;
    state.pendingDeleteId = null;

    if (choice === "confirm" && targetId !== null) {
      const { ok, data, handledBy } = await apiFetch(`/reservations/${targetId}`, {
        method: "DELETE",
      });
      if (!ok) {
        showToast(data.error || "Gagal menghapus reservasi.", "error");
      } else {
        showToast(`Reservasi #${targetId} dihapus permanen (kontainer ${handledBy}).`, "success");
        await refreshAll();
      }
    }
    flushQueuedToasts();
  });

  /* ---------------------------------------------------------------
   * Event Listeners
   * --------------------------------------------------------------- */
  document.querySelectorAll("[data-room-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-room-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.selectedRoomFilter = btn.dataset.roomFilter || "";
      renderRoomsGrid();
    });
  });

  els.bookingForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.bookingConflictBanner.hidden = true;
    const startInput = document.getElementById("start_time");
    const endInput = document.getElementById("end_time");
    validateTimePair(startInput, endInput);

    if (!els.bookingForm.checkValidity()) {
      const firstInvalid = els.bookingForm.querySelector(":invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const payload = {
      room_id: Number(els.roomSelect.value),
      booker_name: document.getElementById("booker_name").value.trim(),
      booker_unit: document.getElementById("booker_unit").value.trim(),
      purpose: document.getElementById("purpose").value.trim(),
      date: document.getElementById("date").value,
      start_time: startInput.value,
      end_time: endInput.value,
      notes: document.getElementById("notes").value.trim(),
    };

    els.btnSubmitBooking.disabled = true;
    try {
      const { ok, status, data, handledBy } = await apiFetch("/reservations", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!ok) {
        if (status === 409) {
          els.bookingConflictBanner.textContent = data.error;
          els.bookingConflictBanner.hidden = false;
        }
        showToast(data.error || "Gagal mengajukan reservasi.", "error");
        return;
      }

      const preservedDate = document.getElementById("date").value;
      els.bookingForm.reset();
      document.getElementById("date").value = preservedDate;
      document.getElementById("start_time").value = "09:00";
      document.getElementById("end_time").value = "10:30";
      state.selectedRoomId = null;
      showToast(`Reservasi baru tersimpan melalui kontainer ${handledBy}.`, "success");
      await refreshAll();
    } finally {
      els.btnSubmitBooking.disabled = false;
    }
  });

  els.editForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.editConflictBanner.hidden = true;
    const startInput = document.getElementById("edit-start-time");
    const endInput = document.getElementById("edit-end-time");
    validateTimePair(startInput, endInput);

    if (!els.editForm.checkValidity()) {
      const firstInvalid = els.editForm.querySelector(":invalid");
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const id = document.getElementById("edit-id").value;
    const payload = {
      room_id: Number(els.editRoomSelect.value),
      booker_name: document.getElementById("edit-booker-name").value.trim(),
      booker_unit: document.getElementById("edit-booker-unit").value.trim(),
      purpose: document.getElementById("edit-purpose").value.trim(),
      date: document.getElementById("edit-date").value,
      start_time: startInput.value,
      end_time: endInput.value,
    };

    els.editSaveBtn.disabled = true;
    try {
      const { ok, data, handledBy } = await apiFetch(`/reservations/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });

      if (!ok) {
        els.editConflictBanner.textContent = data.error || "Gagal menyimpan perubahan jadwal.";
        els.editConflictBanner.hidden = false;
        return;
      }

      els.editDialog.close();
      showToast(`Jadwal reservasi #${id} diperbarui (kontainer ${handledBy}).`, "success");
      await refreshAll();
    } finally {
      els.editSaveBtn.disabled = false;
    }
  });

  els.filterForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    await loadReservations();
  });

  els.btnClearFilter.addEventListener("click", async () => {
    els.filterForm.reset();
    await loadReservations();
  });

  els.btnRefresh.addEventListener("click", async () => {
    await refreshAll();
    showToast("Data katalog ruang dan jadwal berhasil disegarkan.", "info");
  });

  els.btnLbTest.addEventListener("click", async () => {
    els.btnLbTest.disabled = true;
    els.lbPingResults.replaceChildren();
    try {
      for (let i = 1; i <= 5; i += 1) {
        const { handledBy } = await apiFetch(`/health?ping=${i}&t=${Date.now()}`);
        const chip = document.createElement("span");
        chip.className = "ping-chip";
        chip.textContent = `#${i}: ${handledBy}`;
        els.lbPingResults.append(chip);
      }
      showToast("5x ping selesai. Lihat distribusi ID kontainer pada panel header.", "info");
    } finally {
      els.btnLbTest.disabled = false;
    }
  });

  /* ---------------------------------------------------------------
   * Initial Boot
   * --------------------------------------------------------------- */
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById("date").value = today;
  document.getElementById("start_time").value = "09:00";
  document.getElementById("end_time").value = "10:30";

  initFormAriaSync(els.bookingForm);
  initFormAriaSync(els.editForm);
  refreshAll();
})();
