/**
 * Règles de suivi, de projet et d'évaluation.
 * L'élément au sol est exclu : 5 séquences, seuil inchangé de 4 au niveau visé.
 * Une séquence manquante ou non validée bloque au-dessus de la maîtrise insuffisante.
 *
 * Fautes sur un élément :
 * - N3 ou N4, 1 faute : jaune (fragile), séquence encore validée, niveau retenu N2
 * - N3 ou N4, 2 fautes : rouge, non validé
 * - N1 ou N2, 1 faute : rouge, non validé (une faute ne fait jamais monter la compétence)
 * - 1 faute majeure : rouge, non validé
 */

const FAMILIES = [
  {
    id: "rotations-avant",
    label: "Rotation avant",
    short: "A",
    codes: ["Plan incliné", "Roulade au sol", "Debout à debout", "Jambes écartées"],
  },
  {
    id: "rotations-arriere",
    label: "Rotation arrière",
    short: "B",
    codes: ["Plan incliné", "Vers les genoux", "Vers les pieds", "Jambes écartées"],
  },
  {
    id: "sauts",
    label: "Saut",
    short: "J",
    codes: ["Saut droit", "Groupé", "Demi-tour", "Tour complet"],
  },
  {
    id: "renversements",
    label: "Renversement",
    short: "I",
    codes: ["Position en toit", "Dos sur support", "ATR au mur", "ATR libre"],
  },
  {
    id: "franchissement",
    label: "Franchissement",
    short: "F",
    codes: ["Monter puis descendre", "Main et un pied", "Saut du voleur", "Saut de chat"],
  },
];

const PALIERS = {
  MI: { id: "MI", label: "Maîtrise insuffisante", points: 3 },
  MF: { id: "MF", label: "Maîtrise fragile", points: 6 },
  MS: { id: "MS", label: "Maîtrise satisfaisante", points: 9 },
  MTS: { id: "MTS", label: "Maîtrise très satisfaisante", points: 12 },
};

const LEVEL_RESULT = {
  1: { tone: "mi", label: "Insuffisante" },
  2: { tone: "mf", label: "Fragile" },
  3: { tone: "ms", label: "Satisfaisante" },
  4: { tone: "mts", label: "Très satisfaisante" },
};

function clampLevel(value) {
  const n = Math.round(Number(value) || 0);
  if (n <= 0) return 0;
  if (n >= 4) return 4;
  return n;
}

function emptyProgress() {
  return Object.fromEntries(FAMILIES.map((family) => [family.id, 0]));
}

function emptyProject() {
  return Object.fromEntries(FAMILIES.map((family) => [family.id, 0]));
}

function emptyElements() {
  return Object.fromEntries(
    FAMILIES.map((family) => [family.id, { level: 0, minor: 0, major: false }])
  );
}

function normalizeElement(raw) {
  return {
    level: clampLevel(raw && raw.level),
    minor: Math.min(2, Math.max(0, Math.round(Number(raw && raw.minor) || 0))),
    major: Boolean(raw && raw.major),
  };
}

function resolveElement(raw) {
  const element = normalizeElement(raw);
  if (!element.level) {
    return {
      ...element,
      validated: false,
      counted: 0,
      tone: "empty",
      competency: "Non observé",
      reason: "Niveau non choisi",
    };
  }

  if (element.major) {
    return {
      ...element,
      validated: false,
      counted: 0,
      tone: "mi",
      competency: "Insuffisante",
      reason: element.minor
        ? "Faute majeure cumulée avec une autre faute : élément non validé"
        : "Faute majeure : élément non validé",
    };
  }

  if (element.minor >= 2 || (element.minor === 1 && element.level <= 2)) {
    return {
      ...element,
      validated: false,
      counted: 0,
      tone: "mi",
      competency: "Insuffisante",
      reason:
        element.minor >= 2
          ? "Deux fautes : élément non validé"
          : "1 faute sur un niveau 1 ou 2 : élément non validé",
    };
  }

  if (element.minor === 1) {
    return {
      ...element,
      validated: true,
      counted: 2,
      tone: "mf",
      competency: "Fragile",
      reason: "1 faute : jaune, niveau retenu N2",
    };
  }

  const base = LEVEL_RESULT[element.level];
  return {
    ...element,
    validated: true,
    counted: element.level,
    tone: base.tone,
    competency: base.label,
    reason: "Niveau " + element.level + " sans faute",
  };
}

function computePalier(elements) {
  const source = elements || {};
  const details = FAMILIES.map((family) => {
    const resolved = resolveElement(source[family.id]);
    return {
      familyId: family.id,
      familyLabel: family.label,
      short: family.short,
      ...resolved,
    };
  });

  const observed = details.filter((item) => item.level > 0);
  const validated = details.filter((item) => item.validated);
  const missing = details.filter((item) => !item.validated);
  const n2 = validated.filter((item) => item.counted >= 2).length;
  const n3 = validated.filter((item) => item.counted >= 3).length;
  const n4 = validated.filter((item) => item.counted >= 4).length;

  if (!observed.length) {
    return {
      palier: null,
      label: "Observation vide",
      points: null,
      why: "Choisissez au moins un niveau pour calculer le palier.",
      counts: { validated: 0, n2: 0, n3: 0, n4: 0, total: FAMILIES.length },
      details,
    };
  }

  let palier = "MI";
  let why =
    "Une séquence manquante ou non validée empêche de dépasser la maîtrise insuffisante.";

  if (!missing.length && n4 >= 4) {
    palier = "MTS";
    why = "5 séquences validées, dont au moins 4 au niveau 4. Les autres sont au moins de niveau 1.";
  } else if (!missing.length && n3 >= 4) {
    palier = "MS";
    why = "5 séquences validées, dont au moins 4 au niveau 3 ou plus. Les autres sont au moins de niveau 1.";
  } else if (!missing.length && n2 >= 4) {
    palier = "MF";
    why = "5 séquences validées, dont au moins 4 au niveau 2 ou plus. Les autres sont au moins de niveau 1.";
  } else if (!missing.length) {
    why = "5 séquences validées, mais moins de 4 atteignent le niveau 2.";
  }

  const band = PALIERS[palier];
  return {
    palier,
    label: band.label,
    points: band.points,
    why,
    counts: { validated: validated.length, n2, n3, n4, total: FAMILIES.length },
    details,
  };
}

function normalizeReport(raw) {
  if (!raw || typeof raw !== "object" || !PALIERS[raw.palier]) return null;
  return {
    finishedAt: raw.finishedAt || null,
    palier: raw.palier,
    label: PALIERS[raw.palier].label,
    points: PALIERS[raw.palier].points,
    why: String(raw.why || ""),
    counts: {
      validated: Number(raw.counts && raw.counts.validated) || 0,
      n2: Number(raw.counts && raw.counts.n2) || 0,
      n3: Number(raw.counts && raw.counts.n3) || 0,
      n4: Number(raw.counts && raw.counts.n4) || 0,
      total: FAMILIES.length,
    },
    details: Array.isArray(raw.details)
      ? raw.details.map((item) => ({
          familyId: String(item.familyId || ""),
          familyLabel: String(item.familyLabel || item.label || ""),
          short: String(item.short || ""),
          level: clampLevel(item.level),
          minor: Math.min(2, Math.max(0, Math.round(Number(item.minor) || 0))),
          major: Boolean(item.major),
          validated: Boolean(item.validated),
          counted: clampLevel(item.counted),
          tone: String(item.tone || "empty"),
          competency: String(item.competency || ""),
          reason: String(item.reason || ""),
        }))
      : [],
  };
}

function snapshotReport(result) {
  return {
    finishedAt: new Date().toISOString(),
    palier: result.palier,
    label: result.label,
    points: result.points,
    why: result.why,
    counts: result.counts,
    details: result.details.map((item) => ({
      familyId: item.familyId,
      familyLabel: item.familyLabel,
      short: item.short,
      level: item.level,
      minor: item.minor,
      major: item.major,
      validated: item.validated,
      counted: item.counted,
      tone: item.tone,
      competency: item.competency,
      reason: item.reason,
    })),
  };
}

module.exports = {
  FAMILIES,
  PALIERS,
  clampLevel,
  emptyProgress,
  emptyProject,
  emptyElements,
  normalizeElement,
  resolveElement,
  computePalier,
  normalizeReport,
  snapshotReport,
};
