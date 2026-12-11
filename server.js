const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const { Server } = require("socket.io");
const gym = require("./lib/gym");

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

function createDefaultState() {
  return {
    version: 2,
    savedAt: null,
    syncSuivi: false,
    classes: [{ id: crypto.randomUUID(), name: "Classe 1" }],
    students: [],
  };
}

function normalizeStudent(raw, classes) {
  const fallback = classes[0] ? classes[0].id : "";
  const progress = { ...gym.emptyProgress(), ...(raw.progress || {}) };
  const project = { ...gym.emptyProject(), ...(raw.project || {}) };
  for (const family of gym.FAMILIES) {
    progress[family.id] = gym.clampLevel(progress[family.id]);
    project[family.id] = gym.clampLevel(project[family.id]);
  }
  const elements = gym.emptyElements();
  const rawElements = (raw.evaluation && raw.evaluation.elements) || {};
  for (const family of gym.FAMILIES) {
    elements[family.id] = gym.normalizeElement(rawElements[family.id]);
  }
  return {
    id: raw.id || crypto.randomUUID(),
    classId: classes.some((c) => c.id === raw.classId) ? raw.classId : fallback,
    firstName: String(raw.firstName || "").trim(),
    lastName: String(raw.lastName || "").trim(),
    progress,
    project,
    evaluation: {
      elements,
      report: gym.normalizeReport(raw.evaluation && raw.evaluation.report),
    },
  };
}

function normalizeState(raw) {
  const next = {
    version: 2,
    savedAt: raw && raw.savedAt ? raw.savedAt : null,
    syncSuivi: Boolean(raw && raw.syncSuivi),
    classes: Array.isArray(raw && raw.classes)
      ? raw.classes
          .map((c) => ({
            id: c.id || crypto.randomUUID(),
            name: String(c.name || "").trim() || "Classe",
          }))
          .filter((c) => c.name)
      : [],
    students: [],
  };
  if (!next.classes.length) {
    next.classes.push({ id: crypto.randomUUID(), name: "Classe 1" });
  }
  next.students = (Array.isArray(raw && raw.students) ? raw.students : []).map((student) =>
    normalizeStudent(student, next.classes)
  );
  return next;
}

function publicState() {
  return {
    ...state,
    families: gym.FAMILIES,
    students: state.students.map((student) => ({
      ...student,
      evaluationView: gym.computePalier(student.evaluation.elements),
    })),
  };
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadState() {
  ensureDataDir();
  try {
    if (fs.existsSync(STATE_FILE)) {
      return normalizeState(JSON.parse(fs.readFileSync(STATE_FILE, "utf8")));
    }
  } catch (err) {
    console.error("Impossible de lire l'état :", err.message);
  }
  return createDefaultState();
}

function persist() {
  ensureDataDir();
  state.savedAt = new Date().toISOString();
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  try {
    fs.renameSync(tmp, STATE_FILE);
  } catch {
    fs.copyFileSync(tmp, STATE_FILE);
    fs.unlinkSync(tmp);
  }
  return state;
}

function saveAndBroadcast() {
  persist();
  io.emit("state", publicState());
  return publicState();
}

let state = loadState();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true },
  transports: ["polling", "websocket"],
  pingInterval: 20000,
  pingTimeout: 25000,
});

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

function findStudent(id) {
  return state.students.find((student) => student.id === id);
}

app.get("/api/state", (_req, res) => {
  res.json(publicState());
});

app.post("/api/classes", (req, res) => {
  const name = String((req.body && req.body.name) || "").trim();
  if (!name) return res.status(400).json({ ok: false, error: "Nom de classe manquant" });
  const cls = { id: crypto.randomUUID(), name };
  state.classes.push(cls);
  res.json({ ok: true, class: cls, state: saveAndBroadcast() });
});

app.delete("/api/classes/:id", (req, res) => {
  if (state.classes.length <= 1) {
    return res.status(400).json({ ok: false, error: "Il doit rester au moins une classe" });
  }
  const id = req.params.id;
  if (!state.classes.some((c) => c.id === id)) {
    return res.status(404).json({ ok: false, error: "Classe introuvable" });
  }
  state.classes = state.classes.filter((c) => c.id !== id);
  const fallback = state.classes[0].id;
  for (const student of state.students) {
    if (student.classId === id) student.classId = fallback;
  }
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/students", (req, res) => {
  const body = req.body || {};
  const cls = state.classes.find((c) => c.id === body.classId) || state.classes[0];
  if (!cls) return res.status(400).json({ ok: false, error: "Aucune classe" });
  const firstName = String(body.firstName || "").trim();
  const lastName = String(body.lastName || "").trim();
  if (!firstName && !lastName) {
    return res.status(400).json({ ok: false, error: "Nom ou prénom manquant" });
  }
  const student = normalizeStudent(
    {
      id: crypto.randomUUID(),
      classId: cls.id,
      firstName,
      lastName,
      progress: {},
      project: {},
      evaluation: {},
    },
    state.classes
  );
  state.students.push(student);
  res.json({ ok: true, student, state: saveAndBroadcast() });
});

app.patch("/api/students/:id", (req, res) => {
  const student = findStudent(req.params.id);
  if (!student) return res.status(404).json({ ok: false, error: "Élève introuvable" });
  const { firstName, lastName, classId } = req.body || {};
  if (typeof firstName === "string") student.firstName = firstName.trim();
  if (typeof lastName === "string") student.lastName = lastName.trim();
  if (classId && state.classes.some((c) => c.id === classId)) student.classId = classId;
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.delete("/api/students/:id", (req, res) => {
  const before = state.students.length;
  state.students = state.students.filter((student) => student.id !== req.params.id);
  if (state.students.length === before) {
    return res.status(404).json({ ok: false, error: "Élève introuvable" });
  }
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/levels", (req, res) => {
  const { studentId, familyId, level } = req.body || {};
  const student = findStudent(studentId);
  if (!student || !gym.FAMILIES.some((family) => family.id === familyId)) {
    return res.status(400).json({ ok: false, error: "Élève ou famille invalide" });
  }
  student.progress[familyId] = gym.clampLevel(level);
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/project", (req, res) => {
  const { studentId, familyId, level } = req.body || {};
  const student = findStudent(studentId);
  if (!student || !gym.FAMILIES.some((family) => family.id === familyId)) {
    return res.status(400).json({ ok: false, error: "Élève ou famille invalide" });
  }
  const next = gym.clampLevel(level);
  const validated = student.progress[familyId] || 0;
  if (state.syncSuivi && next > validated) {
    return res.status(400).json({
      ok: false,
      error: "Suivi synchronisé : ce niveau n'est pas validé en suivi.",
    });
  }
  student.project[familyId] = next;
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/settings", (req, res) => {
  if (req.body && typeof req.body.syncSuivi === "boolean") {
    state.syncSuivi = req.body.syncSuivi;
  }
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/evaluation", (req, res) => {
  const { studentId, familyId, level, minor, major } = req.body || {};
  const student = findStudent(studentId);
  if (!student || !gym.FAMILIES.some((family) => family.id === familyId)) {
    return res.status(400).json({ ok: false, error: "Élève ou famille invalide" });
  }
  const current = student.evaluation.elements[familyId];
  student.evaluation.elements[familyId] = gym.normalizeElement({
    level: level === undefined ? current.level : level,
    minor: minor === undefined ? current.minor : minor,
    major: major === undefined ? current.major : major,
  });
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/evaluation/clear", (req, res) => {
  const student = findStudent(req.body && req.body.studentId);
  if (!student) return res.status(404).json({ ok: false, error: "Élève introuvable" });
  student.evaluation.elements = gym.emptyElements();
  res.json({ ok: true, state: saveAndBroadcast() });
});

app.post("/api/evaluation/finish", (req, res) => {
  const student = findStudent(req.body && req.body.studentId);
  if (!student) return res.status(404).json({ ok: false, error: "Élève introuvable" });
  const result = gym.computePalier(student.evaluation.elements);
  if (!result.palier) {
    return res.status(400).json({ ok: false, error: "Aucune observation à terminer" });
  }
  student.evaluation.report = gym.snapshotReport(result);
  res.json({ ok: true, report: student.evaluation.report, state: saveAndBroadcast() });
});

function className(id) {
  const found = state.classes.find((c) => c.id === id);
  return found ? found.name : "";
}

app.get("/api/export", (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Disposition", `attachment; filename="gymnastique-${stamp}.json"`);
  res.json(state);
});

app.get("/api/export.csv", (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const header = [
    "Classe",
    "Nom",
    "Prénom",
    ...gym.FAMILIES.map((family) => "Suivi " + family.label),
    ...gym.FAMILIES.map((family) => "Projet " + family.label),
    "Palier",
    "Points gymnaste /12",
  ];
  const rows = state.students
    .slice()
    .sort((a, b) =>
      `${className(a.classId)} ${a.lastName} ${a.firstName}`.localeCompare(
        `${className(b.classId)} ${b.lastName} ${b.firstName}`,
        "fr"
      )
    )
    .map((student) => [
      className(student.classId),
      student.lastName,
      student.firstName,
      ...gym.FAMILIES.map((family) => student.progress[family.id] || 0),
      ...gym.FAMILIES.map((family) => student.project[family.id] || 0),
      student.evaluation.report ? student.evaluation.report.label : "",
      student.evaluation.report ? student.evaluation.report.points : "",
    ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="gymnastique-${stamp}.csv"`);
  res.send("\uFEFF" + csv);
});

app.post("/api/import", (req, res) => {
  try {
    state = normalizeState(req.body);
    persist();
    io.emit("state", publicState());
    res.json({ ok: true, state: publicState() });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/save", (_req, res) => {
  persist();
  io.emit("saved", { savedAt: state.savedAt });
  res.json({ ok: true, savedAt: state.savedAt, state: publicState() });
});

io.on("connection", (socket) => {
  socket.emit("state", publicState());
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Gymnastique EPS : http://localhost:${PORT}`);
});
