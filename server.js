const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

const FAMILIES = [
  { id: "rotations-avant", label: "Rotations avant" },
  { id: "rotations-arriere", label: "Rotations arrière" },
  { id: "renversements", label: "Renversements" },
  { id: "sauts", label: "Sauts" },
  { id: "franchissement", label: "Franchissement" },
];

function emptyProgress() {
  return Object.fromEntries(FAMILIES.map((f) => [f.id, 0]));
}

function createDefaultState() {
  return {
    version: 1,
    savedAt: null,
    classes: [{ id: crypto.randomUUID(), name: "Classe 1" }],
    students: [],
  };
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadState() {
  ensureDataDir();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
      return normalizeState(raw);
    }
  } catch (err) {
    console.error("Impossible de lire l'état, création d'un état vide :", err.message);
  }
  return createDefaultState();
}

function normalizeState(raw) {
  const state = {
    version: 1,
    savedAt: raw.savedAt || null,
    classes: Array.isArray(raw.classes) ? raw.classes : [],
    students: Array.isArray(raw.students) ? raw.students : [],
  };
  if (state.classes.length === 0) {
    state.classes.push({ id: crypto.randomUUID(), name: "Classe 1" });
  }
  state.students = state.students.map((s) => ({
    id: s.id || crypto.randomUUID(),
    classId: s.classId || state.classes[0].id,
    firstName: String(s.firstName || "").trim(),
    lastName: String(s.lastName || "").trim(),
    progress: {
      ...emptyProgress(),
      ...(s.progress || {}),
    },
  }));
  for (const student of state.students) {
    for (const family of FAMILIES) {
      const level = Number(student.progress[family.id] || 0);
      student.progress[family.id] = Math.min(4, Math.max(0, Math.round(level)));
    }
  }
  return state;
}

function persist(state) {
  ensureDataDir();
  state.savedAt = new Date().toISOString();
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmp, STATE_FILE);
  return state;
}

let state = loadState();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/state", (_req, res) => {
  res.json({ ...state, families: FAMILIES });
});

app.get("/api/export", (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Disposition", `attachment; filename="suivi-gymnastique-${stamp}.json"`);
  res.json(state);
});

app.get("/api/export.csv", (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const header = [
    "Classe",
    "Nom",
    "Prénom",
    ...FAMILIES.map((f) => f.label),
  ];
  const className = (id) => state.classes.find((c) => c.id === id)?.name || "";
  const rows = state.students
    .slice()
    .sort((a, b) =>
      `${className(a.classId)} ${a.lastName} ${a.firstName}`.localeCompare(
        `${className(b.classId)} ${b.lastName} ${b.firstName}`,
        "fr"
      )
    )
    .map((s) => [
      className(s.classId),
      s.lastName,
      s.firstName,
      ...FAMILIES.map((f) => s.progress[f.id] || 0),
    ]);
  const csv = [header, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(";")
    )
    .join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="suivi-gymnastique-${stamp}.csv"`);
  res.send("\uFEFF" + csv);
});

app.post("/api/import", (req, res) => {
  try {
    state = persist(normalizeState(req.body));
    io.emit("state", { ...state, families: FAMILIES });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/save", (_req, res) => {
  state = persist(state);
  io.emit("saved", { savedAt: state.savedAt });
  res.json({ ok: true, savedAt: state.savedAt });
});

function broadcast() {
  io.emit("state", { ...state, families: FAMILIES });
}

function saveAndBroadcast() {
  state = persist(state);
  broadcast();
}

io.on("connection", (socket) => {
  socket.emit("state", { ...state, families: FAMILIES });

  socket.on("addClass", ({ name }) => {
    const trimmed = String(name || "").trim();
    if (!trimmed) return;
    state.classes.push({ id: crypto.randomUUID(), name: trimmed });
    saveAndBroadcast();
  });

  socket.on("renameClass", ({ id, name }) => {
    const cls = state.classes.find((c) => c.id === id);
    const trimmed = String(name || "").trim();
    if (!cls || !trimmed) return;
    cls.name = trimmed;
    saveAndBroadcast();
  });

  socket.on("deleteClass", ({ id }) => {
    if (state.classes.length <= 1) return;
    state.classes = state.classes.filter((c) => c.id !== id);
    const fallback = state.classes[0].id;
    for (const student of state.students) {
      if (student.classId === id) student.classId = fallback;
    }
    saveAndBroadcast();
  });

  socket.on("addStudent", ({ classId, firstName, lastName }) => {
    const cls = state.classes.find((c) => c.id === classId) || state.classes[0];
    const first = String(firstName || "").trim();
    const last = String(lastName || "").trim();
    if (!first && !last) return;
    state.students.push({
      id: crypto.randomUUID(),
      classId: cls.id,
      firstName: first,
      lastName: last,
      progress: emptyProgress(),
    });
    saveAndBroadcast();
  });

  socket.on("updateStudent", ({ id, firstName, lastName, classId }) => {
    const student = state.students.find((s) => s.id === id);
    if (!student) return;
    if (typeof firstName === "string") student.firstName = firstName.trim();
    if (typeof lastName === "string") student.lastName = lastName.trim();
    if (classId && state.classes.some((c) => c.id === classId)) {
      student.classId = classId;
    }
    saveAndBroadcast();
  });

  socket.on("deleteStudent", ({ id }) => {
    state.students = state.students.filter((s) => s.id !== id);
    saveAndBroadcast();
  });

  socket.on("setLevel", ({ studentId, familyId, level }) => {
    const student = state.students.find((s) => s.id === studentId);
    if (!student || !FAMILIES.some((f) => f.id === familyId)) return;
    const next = Math.min(4, Math.max(0, Number(level) || 0));
    student.progress[familyId] = next;
    saveAndBroadcast();
  });

  socket.on("saveNow", () => {
    state = persist(state);
    io.emit("saved", { savedAt: state.savedAt });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Suivi gymnastique : http://localhost:${PORT}`);
});
