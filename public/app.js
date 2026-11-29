const socket = io();

const els = {
  board: document.getElementById("board"),
  empty: document.getElementById("empty"),
  classFilter: document.getElementById("class-filter"),
  search: document.getElementById("search"),
  syncDot: document.getElementById("sync-dot"),
  syncLabel: document.getElementById("sync-label"),
  savedAt: document.getElementById("saved-at"),
  studentDialog: document.getElementById("student-dialog"),
  studentForm: document.getElementById("student-form"),
  studentTitle: document.getElementById("student-dialog-title"),
  studentClass: document.getElementById("student-class"),
  studentFirst: document.getElementById("student-first"),
  studentLast: document.getElementById("student-last"),
  classDialog: document.getElementById("class-dialog"),
  classForm: document.getElementById("class-form"),
  className: document.getElementById("class-name"),
};

let state = { classes: [], students: [], families: [], savedAt: null };
let editingStudentId = null;

function setOnline(online) {
  els.syncDot.classList.toggle("online", online);
  els.syncDot.classList.toggle("offline", !online);
  els.syncLabel.textContent = online ? "Synchronisé" : "Hors connexion";
}

function formatSavedAt(iso) {
  if (!iso) return "Pas encore enregistré";
  const d = new Date(iso);
  return `Enregistré le ${d.toLocaleString("fr-FR")}`;
}

function fillClassSelects() {
  const options = state.classes
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join("");
  const previousFilter = els.classFilter.value;
  els.classFilter.innerHTML = `<option value="all">Toutes les classes</option>${options}`;
  if ([...els.classFilter.options].some((o) => o.value === previousFilter)) {
    els.classFilter.value = previousFilter;
  }
  els.studentClass.innerHTML = options;
}

function visibleStudents() {
  const classId = els.classFilter.value;
  const q = els.search.value.trim().toLowerCase();
  return state.students
    .filter((s) => classId === "all" || !classId || s.classId === classId)
    .filter((s) => {
      const hay = `${s.lastName} ${s.firstName}`.toLowerCase();
      return !q || hay.includes(q);
    })
    .sort((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "fr")
    );
}

function className(id) {
  return state.classes.find((c) => c.id === id)?.name || "Classe";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function render() {
  fillClassSelects();
  const students = visibleStudents();
  els.empty.classList.toggle("hidden", students.length > 0);
  els.board.innerHTML = students
    .map((student) => {
      const families = (state.families || [])
        .map((family) => {
          const current = Number(student.progress?.[family.id] || 0);
          const buttons = [1, 2, 3, 4]
            .map(
              (level) =>
                `<button type="button" class="level ${current >= level ? "on" : ""}" data-student="${student.id}" data-family="${family.id}" data-level="${level}">N${level}</button>`
            )
            .join("");
          return `<div class="family" data-family="${family.id}">
            <div class="family-label">${escapeHtml(family.label)}</div>
            <div class="levels">${buttons}</div>
          </div>`;
        })
        .join("");
      return `<article class="card" data-id="${student.id}">
        <div class="card-head">
          <div>
            <h2 class="student-name">${escapeHtml(student.lastName)} ${escapeHtml(student.firstName)}</h2>
            <p class="student-meta">${escapeHtml(className(student.classId))}</p>
          </div>
          <div class="card-actions">
            <button type="button" data-edit="${student.id}">Modifier</button>
            <button type="button" class="danger" data-delete="${student.id}">Supprimer</button>
          </div>
        </div>
        <div class="families">${families}</div>
      </article>`;
    })
    .join("");
  els.savedAt.textContent = formatSavedAt(state.savedAt);
}

socket.on("connect", () => setOnline(true));
socket.on("disconnect", () => setOnline(false));
socket.on("state", (next) => {
  state = next;
  render();
});
socket.on("saved", ({ savedAt }) => {
  state.savedAt = savedAt;
  els.savedAt.textContent = formatSavedAt(savedAt);
});

els.board.addEventListener("click", (event) => {
  const levelBtn = event.target.closest(".level");
  if (levelBtn) {
    const studentId = levelBtn.dataset.student;
    const familyId = levelBtn.dataset.family;
    const clicked = Number(levelBtn.dataset.level);
    const student = state.students.find((s) => s.id === studentId);
    const current = Number(student?.progress?.[familyId] || 0);
    const level = current === clicked ? clicked - 1 : clicked;
    socket.emit("setLevel", { studentId, familyId, level });
    return;
  }
  const editId = event.target.closest("[data-edit]")?.dataset.edit;
  if (editId) {
    openStudentDialog(editId);
    return;
  }
  const deleteId = event.target.closest("[data-delete]")?.dataset.delete;
  if (deleteId) {
    const student = state.students.find((s) => s.id === deleteId);
    const label = `${student?.lastName || ""} ${student?.firstName || ""}`.trim();
    if (confirm(`Supprimer ${label || "cet élève"} ?`)) {
      socket.emit("deleteStudent", { id: deleteId });
    }
  }
});

function openStudentDialog(id) {
  editingStudentId = id || null;
  fillClassSelects();
  if (id) {
    const student = state.students.find((s) => s.id === id);
    els.studentTitle.textContent = "Modifier l'élève";
    els.studentFirst.value = student?.firstName || "";
    els.studentLast.value = student?.lastName || "";
    els.studentClass.value = student?.classId || state.classes[0]?.id || "";
  } else {
    els.studentTitle.textContent = "Nouvel élève";
    els.studentFirst.value = "";
    els.studentLast.value = "";
    const filter = els.classFilter.value;
    els.studentClass.value =
      filter && filter !== "all" ? filter : state.classes[0]?.id || "";
  }
  els.studentDialog.showModal();
  els.studentLast.focus();
}

document.getElementById("btn-add-student").addEventListener("click", () => {
  if (!state.classes.length) {
    alert("Créez d'abord une classe.");
    return;
  }
  openStudentDialog(null);
});

document.getElementById("student-cancel").addEventListener("click", () => {
  els.studentDialog.close();
});

els.studentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const payload = {
    classId: els.studentClass.value,
    firstName: els.studentFirst.value,
    lastName: els.studentLast.value,
  };
  if (!payload.firstName.trim() && !payload.lastName.trim()) return;
  if (editingStudentId) {
    socket.emit("updateStudent", { id: editingStudentId, ...payload });
  } else {
    socket.emit("addStudent", payload);
  }
  els.studentDialog.close();
});

document.getElementById("btn-add-class").addEventListener("click", () => {
  els.className.value = "";
  els.classDialog.showModal();
  els.className.focus();
});

document.getElementById("class-cancel").addEventListener("click", () => {
  els.classDialog.close();
});

els.classForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = els.className.value.trim();
  if (!name) return;
  socket.emit("addClass", { name });
  els.classDialog.close();
});

document.getElementById("btn-save").addEventListener("click", () => {
  socket.emit("saveNow");
});

document.getElementById("btn-export-csv").addEventListener("click", () => {
  window.location.href = "/api/export.csv";
});

document.getElementById("btn-export-json").addEventListener("click", () => {
  window.location.href = "/api/export";
});

document.getElementById("import-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Import impossible");
  } catch {
    alert("Fichier JSON invalide.");
  }
});

els.classFilter.addEventListener("change", render);
els.search.addEventListener("input", render);

window.addEventListener("beforeunload", () => {
  socket.emit("saveNow");
});
