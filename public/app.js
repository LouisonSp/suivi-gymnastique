(function () {
  var els = {
    app: document.getElementById("app"),
    syncDot: document.getElementById("sync-dot"),
    syncLabel: document.getElementById("sync-label"),
    savedAt: document.getElementById("saved-at"),
    studentModal: document.getElementById("student-modal"),
    studentForm: document.getElementById("student-form"),
    studentTitle: document.getElementById("student-dialog-title"),
    studentClass: document.getElementById("student-class"),
    studentFirst: document.getElementById("student-first"),
    studentLast: document.getElementById("student-last"),
    classModal: document.getElementById("class-modal"),
    classForm: document.getElementById("class-form"),
    className: document.getElementById("class-name"),
    reportModal: document.getElementById("report-modal"),
    reportTitle: document.getElementById("report-title"),
    reportBody: document.getElementById("report-body"),
    toast: document.getElementById("toast"),
  };

  var state = { classes: [], students: [], families: [], savedAt: null, syncSuivi: false };
  var ui = {
    view: sessionStorage.getItem("gym-view") || "home",
    classId: sessionStorage.getItem("gym-class") || "",
    openId: "",
    search: "",
    reportId: "",
  };
  var editingStudentId = null;
  var toastTimer = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.hidden = true;
    }, 2600);
  }

  function setOnline(online, label) {
    els.syncDot.classList.toggle("online", online);
    els.syncDot.classList.toggle("offline", !online);
    els.syncLabel.textContent = label || (online ? "Synchronisé" : "Hors connexion");
  }

  function formatSavedAt(iso) {
    if (!iso) return "Pas encore enregistré";
    return "Enregistré " + new Date(iso).toLocaleString("fr-FR");
  }

  function studentName(student) {
    return ((student.firstName || "") + " " + (student.lastName || "")).trim() || "Élève";
  }

  function classById(id) {
    return state.classes.filter(function (c) {
      return c.id === id;
    })[0];
  }

  function ensureClass() {
    if (!state.classes.length) {
      ui.classId = "";
      return;
    }
    if (!classById(ui.classId)) ui.classId = state.classes[0].id;
    sessionStorage.setItem("gym-class", ui.classId);
  }

  function studentsOfClass() {
    var q = ui.search.trim().toLowerCase();
    return state.students
      .filter(function (s) {
        return s.classId === ui.classId;
      })
      .filter(function (s) {
        if (!q) return true;
        return studentName(s).toLowerCase().indexOf(q) !== -1;
      })
      .sort(function (a, b) {
        return (a.firstName + " " + a.lastName).localeCompare(b.firstName + " " + b.lastName, "fr");
      });
  }

  function findStudent(id) {
    return state.students.filter(function (s) {
      return s.id === id;
    })[0];
  }

  function families() {
    return state.families || [];
  }

  async function api(method, url, body) {
    var options = { method: method, headers: { "Content-Type": "application/json" } };
    if (body) options.body = JSON.stringify(body);
    var res = await fetch(url, options);
    var data = {};
    try {
      data = await res.json();
    } catch (e) {
      data = {};
    }
    if (!res.ok) throw new Error(data.error || "Action impossible");
    if (data.state) applyState(data.state);
    return data;
  }

  function applyState(next) {
    if (!next) return;
    state = next;
    try {
      localStorage.setItem("gym-cache", JSON.stringify(next));
    } catch (e) {
      /* cache facultatif */
    }
    ensureClass();
    if (ui.openId && !findStudent(ui.openId)) ui.openId = "";
    render();
  }

  function setView(view) {
    ui.view = view;
    ui.openId = "";
    ui.reportId = "";
    sessionStorage.setItem("gym-view", view);
    render();
  }

  function openModal(el) {
    el.hidden = false;
  }
  function closeModal(el) {
    el.hidden = true;
  }

  function fillClassSelect(selected) {
    els.studentClass.innerHTML = state.classes
      .map(function (c) {
        return '<option value="' + c.id + '">' + escapeHtml(c.name) + "</option>";
      })
      .join("");
    if (selected) els.studentClass.value = selected;
  }

  function openStudentModal(id) {
    editingStudentId = id || null;
    var selected = ui.classId || (state.classes[0] && state.classes[0].id) || "";
    if (id) {
      var student = findStudent(id);
      els.studentTitle.textContent = "Modifier l'élève";
      els.studentFirst.value = (student && student.firstName) || "";
      els.studentLast.value = (student && student.lastName) || "";
      selected = (student && student.classId) || selected;
    } else {
      els.studentTitle.textContent = "Nouvel élève";
      els.studentFirst.value = "";
      els.studentLast.value = "";
    }
    fillClassSelect(selected);
    openModal(els.studentModal);
    setTimeout(function () {
      els.studentFirst.focus();
    }, 40);
  }

  function badgeFor(student) {
    if (ui.view === "suivi") {
      var filled = families().filter(function (f) {
        return Number(student.progress && student.progress[f.id]) > 0;
      }).length;
      return filled ? filled + "/" + families().length + " validées" : "Suivi vide";
    }
    if (ui.view === "projet") {
      var chosen = families().filter(function (f) {
        return Number(student.project && student.project[f.id]) > 0;
      }).length;
      return chosen ? chosen + " choix" : "Pas de projet";
    }
    var report = student.evaluation && student.evaluation.report;
    if (report) return report.palier + " · " + report.points + "/12";
    var view = student.evaluationView;
    if (view && view.palier) return "En cours";
    return "À observer";
  }

  function pupilGrid(list) {
    if (!list.length) {
      return '<p class="empty">Aucun élève dans cette classe. Ajoutez-en un pour commencer.</p>';
    }
    return (
      '<div class="pupil-grid">' +
      list
        .map(function (student) {
          return (
            '<button type="button" class="pupil' +
            (student.id === ui.openId ? " open" : "") +
            '" data-open="' +
            student.id +
            '"><span class="pupil-first">' +
            escapeHtml(student.firstName || student.lastName || "Élève") +
            '</span><span class="pupil-last">' +
            escapeHtml(student.lastName || "") +
            '</span><span class="pupil-badge">' +
            escapeHtml(badgeFor(student)) +
            "</span></button>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function classPicks() {
    return state.classes
      .map(function (c) {
        return (
          '<button type="button" class="class-pick' +
          (c.id === ui.classId ? " active" : "") +
          '" data-class="' +
          c.id +
          '">' +
          escapeHtml(c.name) +
          "</button>"
        );
      })
      .join("");
  }

  function modeChrome(title, text, extra) {
    return (
      '<section class="panel toolbar"><div class="row"><button type="button" data-view="home" class="ghost">← Accueil</button><h2 style="margin:0">' +
      escapeHtml(title) +
      '</h2></div><p class="hint" style="margin:0">' +
      escapeHtml(text) +
      '</p><div class="row"><span class="class-title" style="font-weight:800;color:#0f3d3e">Classe</span><div class="chips">' +
      classPicks() +
      '</div></div><div class="row"><input id="search" type="search" placeholder="Rechercher un prénom" value="' +
      escapeHtml(ui.search) +
      '" /><button type="button" id="btn-add-student" class="primary">+ Élève</button>' +
      (extra || "") +
      "</div></section>"
    );
  }

  function levelButtons(student, mode) {
    return families()
      .map(function (family) {
        var progress = Number((student.progress && student.progress[family.id]) || 0);
        var project = Number((student.project && student.project[family.id]) || 0);
        var current = mode === "projet" ? project : progress;
        var buttons = [1, 2, 3, 4]
          .map(function (level) {
            var on = mode === "projet" ? current === level : current >= level;
            var locked = mode === "projet" && state.syncSuivi && level > progress;
            var code = family.codes && family.codes[level - 1] ? family.codes[level - 1] : "";
            return (
              '<button type="button" class="level' +
              (on ? " on" : "") +
              (locked ? " locked" : "") +
              '" data-kind="' +
              mode +
              '" data-student="' +
              student.id +
              '" data-family="' +
              family.id +
              '" data-level="' +
              level +
              '" data-locked="' +
              (locked ? "1" : "0") +
              '" title="' +
              escapeHtml(code) +
              '">N' +
              level +
              "</button>"
            );
          })
          .join("");
        var hint = "";
        if (mode === "projet") {
          hint =
            '<span class="reason">Suivi ' +
            (progress ? "N" + progress : "—") +
            (project && state.syncSuivi && project > progress ? " · au-dessus" : "") +
            "</span>";
        }
        return (
          '<div class="family slim" data-family="' +
          family.id +
          '"><div class="family-label">' +
          escapeHtml(family.label) +
          hint +
          '</div><div class="levels">' +
          buttons +
          "</div></div>"
        );
      })
      .join("");
  }

  function evaluationBlock(student) {
    var view = student.evaluationView || { details: [], palier: null };
    var byId = {};
    (view.details || []).forEach(function (item) {
      byId[item.familyId] = item;
    });
    var rows = families()
      .map(function (family) {
        var item = byId[family.id] || { level: 0, minor: 0, major: false, tone: "empty", competency: "Non observé", reason: "" };
        var buttons = [1, 2, 3, 4]
          .map(function (level) {
            var code = family.codes[level - 1] || "";
            var selected = item.level === level;
            return (
              '<button type="button" class="level' +
              (selected ? " tone-" + item.tone : "") +
              '" data-kind="eval-level" data-student="' +
              student.id +
              '" data-family="' +
              family.id +
              '" data-level="' +
              level +
              '" title="' +
              escapeHtml(code) +
              '">N' +
              level +
              "</button>"
            );
          })
          .join("");
        var minorLabel = item.minor ? "Faute ×" + item.minor : "Faute";
        var chip =
          (item.competency || "Non observé") +
          (item.validated ? " · N" + item.counted : item.level ? " · NV" : "");
        return (
          '<div class="family slim eval-row" data-family="' +
          family.id +
          '"><div class="family-label">' +
          escapeHtml(family.short + " · " + family.label) +
          '</div><div class="level-grid">' +
          buttons +
          '</div><div class="faults"><button type="button" class="fault' +
          (item.minor ? " minor-on" : "") +
          '" title="N3 ou N4 : 1 faute jaune, 2 fautes non validé. N1 ou N2 : 1 faute non validé." data-kind="eval-minor" data-student="' +
          student.id +
          '" data-family="' +
          family.id +
          '">' +
          minorLabel +
          '</button><button type="button" class="fault' +
          (item.major ? " major-on" : "") +
          '" title="Faute majeure : élément non validé" data-kind="eval-major" data-student="' +
          student.id +
          '" data-family="' +
          family.id +
          '">' +
          "Majeure" +
          '</button></div><span class="tone tone-' +
          escapeHtml(item.tone || "empty") +
          '" title="' +
          escapeHtml(item.reason || "") +
          '">' +
          escapeHtml(chip) +
          "</span></div>"
        );
      })
      .join("");

    var palier = view.palier
      ? '<div class="palier-box"><div class="score-mark"><strong>' +
        view.points +
        '</strong><span>points sur 20<br>partie gymnaste, sur 12</span></div><div><h3>' +
        escapeHtml(view.label) +
        "</h3><p class=\"hint\" style=\"margin:4px 0 0\">" +
        escapeHtml(view.why) +
        " · validées " +
        view.counts.validated +
        "/5</p></div><button type=\"button\" class=\"primary\" data-finish=\"" +
        student.id +
        '">Terminer</button></div>'
      : '<p class="hint">Cliquez les niveaux observés. Le palier et les points se calculent ici.</p>';

    var saved = "";
    if (student.evaluation && student.evaluation.report) {
      saved =
        '<p class="hint">Dernier compte rendu : <strong>' +
        escapeHtml(student.evaluation.report.label) +
        "</strong> · " +
        student.evaluation.report.points +
        ' points sur 20. <button type="button" data-report="' +
        student.id +
        '">Voir</button></p>';
    }

    return (
      rows +
      '<div class="legend">N4 très satisfaisante · N3 satisfaisante · N2 fragile · N1 insuffisante. À partir du niveau 3, 1 faute passe au jaune et 2 fautes ne valident pas. Au niveau 1 ou 2, 1 faute ne valide pas. Une faute majeure ne valide pas. Les points suivent ces séquences.</div>' +
      palier +
      saved +
      '<div class="row" style="margin-top:10px"><button type="button" data-clear="' +
      student.id +
      '">Effacer l\'observation</button></div>'
    );
  }

  function detailPanel(student) {
    var body = "";
    if (ui.view === "suivi") body = levelButtons(student, "suivi");
    if (ui.view === "projet") body = levelButtons(student, "projet");
    if (ui.view === "evaluation") body = evaluationBlock(student);
    return (
      '<section class="panel detail"><div class="detail-head"><div><h2>' +
      escapeHtml(student.firstName || studentName(student)) +
      '</h2><p class="meta">' +
      escapeHtml(student.lastName || "") +
      " · " +
      escapeHtml((classById(student.classId) || {}).name || "") +
      '</p></div><div class="row"><button type="button" data-edit="' +
      student.id +
      '">Modifier</button><button type="button" class="danger" data-delete="' +
      student.id +
      '">Supprimer</button><button type="button" data-close-student>Fermer</button></div></div>' +
      body +
      "</section>"
    );
  }

  function renderHome() {
    return (
      '<p class="home-lead">Que voulez-vous faire ?</p><p class="home-note">Les classes restent enregistrées sur l’ordinateur qui lance l’application. Tablette, salle ou autre PC : ouvrez la même adresse, les mêmes données s’affichent et se mettent à jour ensemble.</p><div class="mode-grid"><button type="button" class="mode-card" data-view="suivi"><strong>Suivi</strong><span>Les prénoms de la classe. Le niveau validé par l’enseignant apparaît seulement quand vous ouvrez un élève.</span></button><button type="button" class="mode-card" data-view="projet"><strong>Projet</strong><span>Chaque élève choisit le niveau qu’il veut présenter. Le lien avec le suivi se branche seulement si vous activez le bouton.</span></button><button type="button" class="mode-card" data-view="evaluation"><strong>Évaluation</strong><span>Vous cliquez le niveau observé et les fautes. Le palier et les points sur 20 se placent au moment de terminer.</span></button></div><div class="home-tools"><button type="button" class="primary" data-view="classes">Classes et élèves</button><button type="button" id="btn-save">Enregistrer</button><button type="button" id="btn-export-csv">Exporter CSV</button><button type="button" id="btn-export-json">Exporter JSON</button><label class="import-btn">Importer JSON<input id="import-file" type="file" accept="application/json,.json" hidden /></label></div>'
    );
  }

  function renderClasses() {
    var list = studentsOfClass();
    var rows = list.length
      ? list
          .map(function (student) {
            return (
              '<div class="student-line"><div><strong>' +
              escapeHtml(studentName(student)) +
              '</strong></div><div class="row"><button type="button" data-edit="' +
              student.id +
              '">Modifier</button><button type="button" class="danger" data-delete="' +
              student.id +
              '">Supprimer</button></div></div>'
            );
          })
          .join("")
      : '<p class="empty">Aucun élève dans cette classe.</p>';
    return (
      '<section class="panel"><div class="row"><button type="button" data-view="home" class="ghost">← Accueil</button><h2 style="margin:0">Classes et élèves</h2></div><div class="row" style="margin-top:12px"><div class="chips">' +
      classPicks() +
      '</div><button type="button" id="btn-add-class">+ Classe</button><button type="button" id="btn-add-student" class="primary">+ Élève</button>' +
      (state.classes.length > 1
        ? '<button type="button" class="danger" id="btn-del-class">Supprimer la classe</button>'
        : "") +
      '</div><div style="margin-top:8px">' +
      rows +
      "</div></section>"
    );
  }

  function renderMode() {
    var titles = {
      suivi: ["Suivi", "Ouvrez un prénom pour saisir les niveaux validés."],
      projet: ["Projet", "Ouvrez un prénom pour choisir le niveau à présenter."],
      evaluation: ["Évaluation", "Ouvrez un prénom, observez, puis terminez pour le compte rendu."],
    };
    var pair = titles[ui.view];
    var sync = "";
    if (ui.view === "projet") {
      sync =
        '<label class="sync-toggle' +
        (state.syncSuivi ? " on" : "") +
        '"><input id="sync-suivi" type="checkbox"' +
        (state.syncSuivi ? " checked" : "") +
        " /> Suivi synchronisé</label><p class=\"hint\" style=\"margin:0\">" +
        (state.syncSuivi
          ? "Activé : un élève ne peut pas se projeter sur un niveau absent du suivi."
          : "Désactivé : les choix de projet sont libres, même sans suivi saisi.") +
        "</p>";
    }
    var student = ui.openId ? findStudent(ui.openId) : null;
    var extra = ui.view === "evaluation" ? '<button type="button" id="btn-export-pdf">Exporter PDF</button>' : "";
    return (
      modeChrome(pair[0], pair[1], extra) +
      (sync ? '<section class="panel" style="margin-top:10px"><div class="row">' + sync + "</div></section>" : "") +
      pupilGrid(studentsOfClass()) +
      (student ? detailPanel(student) : "")
    );
  }

  function render() {
    ensureClass();
    var focusSearch = document.activeElement && document.activeElement.id === "search";
    var html = "";
    if (ui.view === "home") html = renderHome();
    else if (ui.view === "classes") html = renderClasses();
    else html = renderMode();
    els.app.innerHTML = html;
    els.savedAt.textContent = formatSavedAt(state.savedAt);
    if (focusSearch) {
      var search = document.getElementById("search");
      if (search) {
        search.focus();
        var end = search.value.length;
        search.setSelectionRange(end, end);
      }
    }
    renderReportModal();
  }

  function classStudents() {
    return state.students
      .filter(function (student) {
        return student.classId === ui.classId;
      })
      .sort(function (a, b) {
        return (a.firstName + " " + a.lastName).localeCompare(b.firstName + " " + b.lastName, "fr");
      });
  }

  function toneColors(tone) {
    var map = {
      mts: { fillColor: [20, 108, 67], textColor: [255, 255, 255] },
      ms: { fillColor: [47, 158, 107], textColor: [255, 255, 255] },
      mf: { fillColor: [242, 193, 78], textColor: [61, 46, 4] },
      mi: { fillColor: [196, 69, 54], textColor: [255, 255, 255] },
      light: { fillColor: [200, 240, 212], textColor: [20, 92, 50] },
      empty: { fillColor: [236, 231, 220], textColor: [90, 98, 98] },
    };
    return map[tone] || map.empty;
  }

  function palierTone(palier) {
    return { MI: "mi", MF: "mf", MS: "ms", MTS: "mts" }[palier] || "empty";
  }

  function evaluationResult(student) {
    var report = student.evaluation && student.evaluation.report;
    if (report && report.palier) {
      return {
        label: report.label,
        palier: report.palier,
        points: report.points,
        why: report.why,
        details: report.details || [],
        draft: false,
      };
    }
    var view = student.evaluationView;
    if (view && view.palier) {
      return {
        label: view.label,
        palier: view.palier,
        points: view.points,
        why: view.why,
        details: view.details || [],
        draft: true,
      };
    }
    return null;
  }

  function coloredCell(text, tone) {
    var colors = toneColors(tone);
    return { content: text, styles: { fillColor: colors.fillColor, textColor: colors.textColor, fontStyle: "bold" } };
  }

  function fileSlug(value) {
    return (
      String(value || "classe")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase() || "classe"
    );
  }

  function exportEvaluationPdf(list, single) {
    if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
      showToast("Export PDF indisponible.");
      return;
    }
    if (!list.length) {
      showToast("Aucun élève dans cette classe.");
      return;
    }
    try {
    var JsPDF = window.jspdf.jsPDF;
    var doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    function drawTable(options) {
      if (typeof doc.autoTable === "function") doc.autoTable(options);
      else if (typeof window.autoTable === "function") window.autoTable(doc, options);
      else throw new Error("Tableau PDF indisponible");
    }
    var cls = classById(ui.classId);
    var classLabel = (cls && cls.name) || "Classe";
    var stamp = new Date().toLocaleDateString("fr-FR");
    var familyList = families();

    doc.setFontSize(16);
    doc.setTextColor(15, 61, 62);
    doc.text("Évaluation gymnastique", 12, 14);
    doc.setFontSize(11);
    doc.setTextColor(40, 40, 40);
    doc.text(classLabel + " · " + stamp + " · partie gymnaste, points sur 20", 12, 21);

    var legend = [
      ["Très satisfaisante", "mts"],
      ["Satisfaisante", "ms"],
      ["Fragile", "mf"],
      ["Insuffisante", "mi"],
    ];
    var legendX = 12;
    legend.forEach(function (item) {
      var colors = toneColors(item[1]);
      doc.setFillColor(colors.fillColor[0], colors.fillColor[1], colors.fillColor[2]);
      doc.roundedRect(legendX, 25, 4, 4, 0.6, 0.6, "F");
      doc.setFontSize(8);
      doc.setTextColor(40, 40, 40);
      doc.text(item[0], legendX + 6, 28.2);
      legendX += doc.getTextWidth(item[0]) + 12;
    });

    var head = ["Élève", "Statut", "Palier", "Points"].concat(
      familyList.map(function (family) {
        return family.label;
      })
    );
    var body = list.map(function (student) {
      var result = evaluationResult(student);
      var byId = {};
      if (result) {
        (result.details || []).forEach(function (item) {
          byId[item.familyId] = item;
        });
      }
      var row = [
        studentName(student),
        result ? (result.draft ? "En cours" : "Enregistré") : "Non évalué",
        result ? coloredCell(result.label, palierTone(result.palier)) : coloredCell("—", "empty"),
        result ? String(result.points) : "—",
      ];
      familyList.forEach(function (family) {
        var item = byId[family.id];
        if (!item || !item.level) row.push(coloredCell("—", "empty"));
        else row.push(coloredCell(item.competency || "—", item.tone || "empty"));
      });
      return row;
    });

    drawTable({
      startY: 33,
      margin: { left: 12, right: 12 },
      head: [head],
      body: body,
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 1.5, valign: "middle", textColor: [27, 36, 36] },
      headStyles: { fillColor: [15, 61, 62], textColor: 255, fontStyle: "bold" },
    });

    list.forEach(function (student) {
      var result = evaluationResult(student);
      if (!result) return;
      var y = (doc.lastAutoTable && doc.lastAutoTable.finalY ? doc.lastAutoTable.finalY : 33) + 8;
      if (y > 175) {
        doc.addPage();
        y = 16;
      }
      doc.setFontSize(12);
      doc.setTextColor(15, 61, 62);
      doc.text(
        studentName(student) +
          " · " +
          result.points +
          " points sur 20" +
          (result.draft ? " · observation en cours" : ""),
        12,
        y
      );
      doc.setFontSize(9);
      doc.setTextColor(70, 70, 70);
      var why = doc.splitTextToSize(result.why || result.label, 270);
      doc.text(why, 12, y + 5);
      drawTable({
        startY: y + 6 + why.length * 4,
        margin: { left: 12, right: 12 },
        head: [["Famille", "Annoncé", "Fautes", "Retenu", "Compétence"]],
        body: (result.details || []).map(function (item) {
          return [
            item.familyLabel || item.familyId,
            item.level ? "N" + item.level : "—",
            faultsText(item),
            item.validated ? "N" + item.counted : item.level ? "NV" : "—",
            coloredCell(item.level ? item.competency || "—" : "—", item.level ? item.tone : "empty"),
          ];
        }),
        theme: "grid",
        styles: { fontSize: 9, cellPadding: 1.6, valign: "middle", textColor: [27, 36, 36] },
        headStyles: { fillColor: [15, 61, 62], textColor: 255, fontStyle: "bold" },
      });
    });

    var name = single
      ? "evaluation-" + fileSlug(studentName(list[0]))
      : "evaluation-" + fileSlug(classLabel);
    doc.save(name + "-" + new Date().toISOString().slice(0, 10) + ".pdf");
    showToast("PDF exporté");
    } catch (err) {
      showToast(err.message || "Export PDF impossible");
    }
  }

  function faultsText(item) {
    if (item.major && item.minor) return "Majeure + " + item.minor;
    if (item.major) return "Majeure";
    if (item.minor === 2) return "2 fautes";
    if (item.minor === 1) return "1 faute";
    return "Aucune";
  }

  function renderReportModal() {
    var student = ui.reportId ? findStudent(ui.reportId) : null;
    var report = student && student.evaluation && student.evaluation.report;
    if (!student || !report) {
      els.reportModal.hidden = true;
      return;
    }
    els.reportTitle.textContent = "Compte rendu · " + studentName(student);
    var rows = (report.details || [])
      .map(function (item) {
        return (
          "<tr><td>" +
          escapeHtml(item.familyLabel || item.familyId) +
          "</td><td>" +
          (item.level ? "N" + item.level : "—") +
          "</td><td>" +
          escapeHtml(faultsText(item)) +
          "</td><td>" +
          (item.validated ? "N" + item.counted : "NV") +
          '</td><td><span class="tone tone-' +
          escapeHtml(item.tone || "empty") +
          '">' +
          escapeHtml(item.competency || "") +
          "</span></td></tr>"
        );
      })
      .join("");
    els.reportBody.innerHTML =
      '<div class="palier-box"><div class="score-mark"><strong>' +
      report.points +
      '</strong><span>points sur 20<br>partie gymnaste, sur 12</span></div><div><p class="report-kicker">' +
      escapeHtml(report.label) +
      "</p><p>" +
      escapeHtml(report.why) +
      "</p><p class=\"hint\">Validées " +
      report.counts.validated +
      "/5 · au moins N2 : " +
      report.counts.n2 +
      " · au moins N3 : " +
      report.counts.n3 +
      " · N4 : " +
      report.counts.n4 +
      ". Juge et installation ajoutent encore 4 points chacun, hors de cet écran.</p></div></div><table class=\"report-table\"><thead><tr><th>Famille</th><th>Annoncé</th><th>Fautes</th><th>Retenu</th><th>Compétence</th></tr></thead><tbody>" +
      rows +
      "</tbody></table>";
    els.reportModal.hidden = false;
  }

  document.getElementById("btn-home").addEventListener("click", function () {
    setView("home");
  });

  els.app.addEventListener("click", async function (event) {
    var viewBtn = event.target.closest("[data-view]");
    if (viewBtn) {
      setView(viewBtn.getAttribute("data-view"));
      return;
    }
    var classBtn = event.target.closest("[data-class]");
    if (classBtn) {
      ui.classId = classBtn.getAttribute("data-class");
      ui.openId = "";
      sessionStorage.setItem("gym-class", ui.classId);
      render();
      return;
    }
    var openBtn = event.target.closest("[data-open]");
    if (openBtn) {
      var id = openBtn.getAttribute("data-open");
      ui.openId = ui.openId === id ? "" : id;
      render();
      if (ui.openId) {
        var panel = document.querySelector(".detail");
        if (panel) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      return;
    }
    if (event.target.closest("[data-close-student]")) {
      ui.openId = "";
      render();
      return;
    }
    if (event.target.id === "btn-del-class") {
      var current = classById(ui.classId);
      if (!current) return;
      if (!confirm('Supprimer la classe "' + current.name + '" ? Les élèves seront déplacés vers une autre classe.')) return;
      try {
        await api("DELETE", "/api/classes/" + current.id);
        showToast("Classe supprimée");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (event.target.id === "btn-add-class") {
      els.className.value = "";
      openModal(els.classModal);
      setTimeout(function () {
        els.className.focus();
      }, 40);
      return;
    }
    if (event.target.id === "btn-add-student") {
      if (!state.classes.length) {
        showToast("Créez d'abord une classe.");
        return;
      }
      openStudentModal(null);
      return;
    }
    var editBtn = event.target.closest("[data-edit]");
    if (editBtn) {
      openStudentModal(editBtn.getAttribute("data-edit"));
      return;
    }
    var deleteBtn = event.target.closest("[data-delete]");
    if (deleteBtn) {
      var deleteId = deleteBtn.getAttribute("data-delete");
      var toDelete = findStudent(deleteId);
      if (!confirm("Supprimer " + (toDelete ? studentName(toDelete) : "cet élève") + " ?")) return;
      try {
        await api("DELETE", "/api/students/" + deleteId);
        if (ui.openId === deleteId) ui.openId = "";
        showToast("Élève supprimé");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    var levelBtn = event.target.closest("[data-kind]");
    if (levelBtn) {
      var kind = levelBtn.getAttribute("data-kind");
      var studentId = levelBtn.getAttribute("data-student");
      var familyId = levelBtn.getAttribute("data-family");
      var student = findStudent(studentId);
      if (!student) return;
      try {
        if (kind === "suivi" || kind === "projet") {
          if (levelBtn.getAttribute("data-locked") === "1") {
            showToast("Suivi synchronisé : ce niveau n'est pas validé.");
            return;
          }
          var clicked = Number(levelBtn.getAttribute("data-level"));
          var bucket = kind === "projet" ? student.project : student.progress;
          var current = Number((bucket && bucket[familyId]) || 0);
          var next = kind === "projet" ? (current === clicked ? 0 : clicked) : current === clicked ? clicked - 1 : clicked;
          await api("POST", kind === "projet" ? "/api/project" : "/api/levels", {
            studentId: studentId,
            familyId: familyId,
            level: next,
          });
          return;
        }
        var element = (student.evaluation.elements && student.evaluation.elements[familyId]) || {
          level: 0,
          minor: 0,
          major: false,
        };
        if (kind === "eval-level") {
          var chosen = Number(levelBtn.getAttribute("data-level"));
          await api("POST", "/api/evaluation", {
            studentId: studentId,
            familyId: familyId,
            level: element.level === chosen ? 0 : chosen,
          });
          return;
        }
        if (kind === "eval-minor") {
          if (!element.level) {
            showToast("Choisissez d'abord le niveau observé.");
            return;
          }
          await api("POST", "/api/evaluation", {
            studentId: studentId,
            familyId: familyId,
            minor: (Number(element.minor) + 1) % 3,
          });
          return;
        }
        if (kind === "eval-major") {
          if (!element.level) {
            showToast("Choisissez d'abord le niveau observé.");
            return;
          }
          await api("POST", "/api/evaluation", {
            studentId: studentId,
            familyId: familyId,
            major: !element.major,
          });
        }
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    var finishBtn = event.target.closest("[data-finish]");
    if (finishBtn) {
      var finishId = finishBtn.getAttribute("data-finish");
      try {
        await api("POST", "/api/evaluation/finish", { studentId: finishId });
        ui.reportId = finishId;
        render();
        showToast("Compte rendu enregistré");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    var clearBtn = event.target.closest("[data-clear]");
    if (clearBtn) {
      if (!confirm("Effacer l'observation en cours ? Le dernier compte rendu reste enregistré.")) return;
      try {
        await api("POST", "/api/evaluation/clear", { studentId: clearBtn.getAttribute("data-clear") });
        showToast("Observation effacée");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    var reportBtn = event.target.closest("[data-report]");
    if (reportBtn) {
      ui.reportId = reportBtn.getAttribute("data-report");
      renderReportModal();
      return;
    }
    if (event.target.id === "btn-save") {
      try {
        await api("POST", "/api/save");
        showToast("Données enregistrées");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (event.target.id === "btn-export-pdf") {
      exportEvaluationPdf(classStudents());
      return;
    }
    if (event.target.id === "btn-export-csv") {
      window.location.href = "/api/export.csv";
      return;
    }
    if (event.target.id === "btn-export-json") {
      window.location.href = "/api/export";
    }
  });

  els.app.addEventListener("change", async function (event) {
    if (event.target.id === "sync-suivi") {
      try {
        await api("POST", "/api/settings", { syncSuivi: event.target.checked });
        showToast(event.target.checked ? "Suivi synchronisé activé" : "Suivi synchronisé désactivé");
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    if (event.target.id === "import-file") {
      var file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (!file) return;
      try {
        var data = JSON.parse(await file.text());
        await api("POST", "/api/import", data);
        showToast("Fichier importé");
      } catch (e) {
        showToast("Fichier JSON invalide.");
      }
    }
  });

  els.app.addEventListener("input", function (event) {
    if (event.target.id !== "search") return;
    ui.search = event.target.value;
    render();
  });

  document.getElementById("student-cancel").addEventListener("click", function () {
    closeModal(els.studentModal);
  });
  document.getElementById("class-cancel").addEventListener("click", function () {
    closeModal(els.classModal);
  });
  document.getElementById("report-pdf").addEventListener("click", function () {
    var student = ui.reportId ? findStudent(ui.reportId) : null;
    if (!student) return;
    exportEvaluationPdf([student], true);
  });

  document.getElementById("report-close").addEventListener("click", function () {
    ui.reportId = "";
    els.reportModal.hidden = true;
  });

  els.studentForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    var payload = {
      classId: els.studentClass.value,
      firstName: els.studentFirst.value,
      lastName: els.studentLast.value,
    };
    if (!payload.firstName.trim() && !payload.lastName.trim()) {
      showToast("Indiquez au moins un nom ou un prénom.");
      return;
    }
    try {
      if (editingStudentId) await api("PATCH", "/api/students/" + editingStudentId, payload);
      else await api("POST", "/api/students", payload);
      if (payload.classId) {
        ui.classId = payload.classId;
        sessionStorage.setItem("gym-class", ui.classId);
      }
      closeModal(els.studentModal);
      showToast(editingStudentId ? "Élève modifié" : "Élève ajouté");
      render();
    } catch (err) {
      showToast(err.message);
    }
  });

  els.classForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    var name = els.className.value.trim();
    if (!name) return;
    try {
      var data = await api("POST", "/api/classes", { name: name });
      if (data.class) {
        ui.classId = data.class.id;
        sessionStorage.setItem("gym-class", ui.classId);
      }
      closeModal(els.classModal);
      showToast("Classe créée");
      render();
    } catch (err) {
      showToast(err.message);
    }
  });

  els.studentModal.addEventListener("click", function (event) {
    if (event.target === els.studentModal) closeModal(els.studentModal);
  });
  els.classModal.addEventListener("click", function (event) {
    if (event.target === els.classModal) closeModal(els.classModal);
  });
  els.reportModal.addEventListener("click", function (event) {
    if (event.target === els.reportModal) {
      ui.reportId = "";
      els.reportModal.hidden = true;
    }
  });

  async function loadState() {
    try {
      var res = await fetch("/api/state");
      if (!res.ok) throw new Error("HTTP " + res.status);
      applyState(await res.json());
      setOnline(true, "Connecté");
    } catch (err) {
      try {
        var cached = JSON.parse(localStorage.getItem("gym-cache") || "null");
        if (cached) applyState(cached);
      } catch (e) {
        /* pas de cache */
      }
      setOnline(false, "Serveur injoignable");
    }
  }

  loadState();

  if (typeof io === "function") {
    try {
      var socket = io({ transports: ["polling", "websocket"] });
      socket.on("connect", function () {
        setOnline(true, "Synchronisé");
      });
      socket.on("disconnect", function () {
        setOnline(true, "Connecté, sync en pause");
      });
      socket.on("state", function (next) {
        applyState(next);
      });
      socket.on("saved", function (payload) {
        if (payload && payload.savedAt) {
          state.savedAt = payload.savedAt;
          els.savedAt.textContent = formatSavedAt(payload.savedAt);
        }
      });
    } catch (e) {
      /* L'API HTTP suffit. */
    }
  }
})();
