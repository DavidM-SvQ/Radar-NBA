// @ts-nocheck
import { __name } from "./scoutingConstants.ts";

const MEDICAL_BODY_PARTS_ES = [{ rx: /\bplantar\s+fascia\b/i, es: "fascia plantar", gender: "f" }, { rx: /\bfifth\s+metatarsal\b/i, es: "quinto metatarsiano", gender: "m" }, { rx: /\bmetatarsal\b/i, es: "metatarsiano", gender: "m" }, { rx: /\bachilles(?:\s+tendon)?\b/i, es: "tend\xF3n de Aquiles", gender: "m" }, { rx: /\bacl\b|\banterior\s+cruciate(?:\s+ligament)?\b/i, es: "ligamento cruzado anterior (LCA)", gender: "m" }, { rx: /\bmcl\b|\bmedial\s+collateral(?:\s+ligament)?\b/i, es: "ligamento lateral interno", gender: "m" }, { rx: /\blcl\b|\blateral\s+collateral(?:\s+ligament)?\b/i, es: "ligamento lateral externo", gender: "m" }, { rx: /\bpcl\b|\bposterior\s+cruciate(?:\s+ligament)?\b/i, es: "ligamento cruzado posterior", gender: "m" }, { rx: /\bmeniscus\b/i, es: "menisco", gender: "m" }, { rx: /\brotator\s+cuff\b/i, es: "manguito rotador", gender: "m" }, { rx: /\blabrum\b/i, es: "labrum", gender: "m" }, { rx: /\bhip\s+flexor\b/i, es: "flexor de la cadera", gender: "m" }, { rx: /\blow(?:er)?\s+back\b|\blumbar\b/i, es: "zona lumbar", gender: "f" }, { rx: /\bupper\s+back\b|\bthoracic\b/i, es: "zona dorsal", gender: "f" }, { rx: /\bgreat\s+toe\b|\bbig\s+toe\b/i, es: "dedo gordo del pie", gender: "m" }, { rx: /\bindex\s+finger\b/i, es: "dedo \xEDndice", gender: "m" }, { rx: /\bring\s+finger\b/i, es: "dedo anular", gender: "m" }, { rx: /\bmiddle\s+finger\b/i, es: "dedo coraz\xF3n", gender: "m" }, { rx: /\bpinky(?:\s+finger)?\b|\blittle\s+finger\b/i, es: "dedo me\xF1ique", gender: "m" }, { rx: /\bankle\b/i, es: "tobillo", gender: "m" }, { rx: /\bknee\b|\bpatella(?:r)?\b/i, es: "rodilla", gender: "f" }, { rx: /\bhamstring\b/i, es: "isquiotibiales", gender: "mp" }, { rx: /\bcalf\b|\bgastrocnemius\b|\bsoleus\b/i, es: "gemelo", gender: "m" }, { rx: /\badductor\b/i, es: "aductor", gender: "m" }, { rx: /\babductor\b|\bgroin\b/i, es: "abductor", gender: "m" }, { rx: /\bquad(?:riceps)?\b/i, es: "cu\xE1driceps", gender: "m" }, { rx: /\bthigh\b/i, es: "muslo", gender: "m" }, { rx: /\bhip\b/i, es: "cadera", gender: "f" }, { rx: /\bpelvis\b|\bpelvic\b/i, es: "pelvis", gender: "f" }, { rx: /\bback\b|\bspine\b|\bspinal\b/i, es: "espalda", gender: "f" }, { rx: /\bshoulder\b|\bclavicle\b|\bcollarbone\b/i, es: "hombro", gender: "m" }, { rx: /\bwrist\b/i, es: "mu\xF1eca", gender: "f" }, { rx: /\bthumb\b/i, es: "pulgar", gender: "m" }, { rx: /\bfinger\b/i, es: "dedo de la mano", gender: "m" }, { rx: /\bhand\b|\bmetacarpal\b/i, es: "mano", gender: "f" }, { rx: /\bforearm\b/i, es: "antebrazo", gender: "m" }, { rx: /\belbow\b/i, es: "codo", gender: "m" }, { rx: /\bbiceps?\b/i, es: "b\xEDceps", gender: "m" }, { rx: /\btriceps?\b/i, es: "tr\xEDceps", gender: "m" }, { rx: /\bpectoral\b|\bchest\b/i, es: "pectoral", gender: "m" }, { rx: /\bfoot\b/i, es: "pie", gender: "m" }, { rx: /\btoe\b/i, es: "dedo del pie", gender: "m" }, { rx: /\bheel\b/i, es: "tal\xF3n", gender: "m" }, { rx: /\bshin\b|\btibia(?:l)?\b/i, es: "tibia", gender: "f" }, { rx: /\bfibula(?:r)?\b/i, es: "peron\xE9", gender: "m" }, { rx: /\bleg\b|\blower\s+leg\b/i, es: "pierna", gender: "f" }, { rx: /\barm\b/i, es: "brazo", gender: "m" }, { rx: /\bneck\b|\bcervical\b/i, es: "cuello", gender: "m" }, { rx: /\brib(?:s|cage)?\b/i, es: "costillas", gender: "fp" }, { rx: /\babdom(?:en|inal)\b|\bcore\b|\boblique\b/i, es: "zona abdominal", gender: "f" }, { rx: /\btailbone\b|\bcoccyx\b|\bglute(?:al)?\b/i, es: "zona gl\xFAtea", gender: "f" }, { rx: /\bnose\b|\bnasal\b/i, es: "tabique nasal", gender: "m" }, { rx: /\beye\b|\borbital\b/i, es: "zona ocular", gender: "f" }, { rx: /\bjaw\b/i, es: "mand\xEDbula", gender: "f" }, { rx: /\bface\b|\bfacial\b|\bcheek\b/i, es: "rostro", gender: "m" }, { rx: /\bhead\b/i, es: "cabeza", gender: "f" }];
const MEDICAL_CONDITIONS_ES = [{ rx: /\bconcussion(?:\s+protocol)?\b/i, withBody: __name(() => "protocolo de conmoci\xF3n cerebral", "withBody"), standalone: "protocolo de conmoci\xF3n cerebral" }, { rx: /\bplantar\s+fasciitis\b/i, withBody: __name((b) => b.includes("plantar") ? `fascitis en ${b}` : `fascitis plantar (${b})`, "withBody"), standalone: "fascitis plantar" }, { rx: /\bgastroenteritis\b|\bstomach\s+(?:illness|virus|flu|bug)\b/i, withBody: __name(() => "gastroenteritis", "withBody"), standalone: "gastroenteritis" }, { rx: /\bupper\s+respiratory(?:\s+illness|\s+infection)?\b|\brespiratory\s+illness\b|\bsinus(?:itis)?\b/i, withBody: __name(() => "infecci\xF3n respiratoria", "withBody"), standalone: "infecci\xF3n respiratoria" }, { rx: /\bmigraine\b/i, withBody: __name(() => "cuadro de migra\xF1a", "withBody"), standalone: "cuadro de migra\xF1a" }, { rx: /\b(?:non-covid\s+)?illness\b|\bflu\b|\bviral\b|\bsick(?:ness)?\b/i, withBody: __name(() => "proceso v\xEDrico", "withBody"), standalone: "proceso v\xEDrico" }, { rx: /\bhealth\s+and\s+safety(?:\s+protocols?)?\b/i, withBody: __name(() => "protocolo m\xE9dico de salud", "withBody"), standalone: "protocolo m\xE9dico de salud" }, { rx: /\breturn\s+to\s+competition(?:\s+reconditioning)?\b|\breconditioning\b/i, withBody: __name((b) => `readaptaci\xF3n competitiva (${b})`, "withBody"), standalone: "readaptaci\xF3n f\xEDsica a la competici\xF3n" }, { rx: /\binjury\s+management\b|\bload\s+management\b|\bmanagement\b/i, withBody: __name((b) => `gesti\xF3n m\xE9dica de cargas en ${b}`, "withBody"), standalone: "gesti\xF3n m\xE9dica de cargas" }, { rx: /\bsurgery\b|\bsurgical\b|\barthroscop(?:y|ic)\b|\brepair\b|\breconstruction\b/i, withBody: __name((b) => `recuperaci\xF3n quir\xFArgica en ${b}`, "withBody"), standalone: "recuperaci\xF3n tras intervenci\xF3n quir\xFArgica" }, { rx: /\btorn\b|\btear\b|\brupture(?:d)?\b/i, withBody: __name((b) => `rotura fibrilar/ligamentosa en ${b}`, "withBody"), standalone: "rotura fibrilar o ligamentosa" }, { rx: /\bstress\s+fracture\b/i, withBody: __name((b) => `fractura por estr\xE9s en ${b}`, "withBody"), standalone: "fractura por estr\xE9s" }, { rx: /\bstress\s+reaction\b/i, withBody: __name((b) => `reacci\xF3n \xF3sea por estr\xE9s en ${b}`, "withBody"), standalone: "reacci\xF3n \xF3sea por estr\xE9s" }, { rx: /\bavulsion\b|\bfracture(?:d)?\b|\bbroken\b/i, withBody: __name((b) => `fractura en ${b}`, "withBody"), standalone: "fractura \xF3sea" }, { rx: /\bdislocat(?:ion|ed)\b/i, withBody: __name((b) => `luxaci\xF3n en ${b}`, "withBody"), standalone: "luxaci\xF3n articular" }, { rx: /\bsubluxation\b/i, withBody: __name((b) => `subluxaci\xF3n en ${b}`, "withBody"), standalone: "subluxaci\xF3n articular" }, { rx: /\bsprain(?:ed)?\b/i, withBody: __name((b) => `esguince de ${b}`, "withBody"), standalone: "esguince articular" }, { rx: /\bstrain(?:ed)?\b|\bpulled\b/i, withBody: __name((b) => `distensi\xF3n en ${b}`, "withBody"), standalone: "distensi\xF3n muscular" }, { rx: /\btendinopathy\b/i, withBody: __name((b) => `tendinopat\xEDa en ${b}`, "withBody"), standalone: "tendinopat\xEDa" }, { rx: /\btendinitis\b|\btendonitis\b/i, withBody: __name((b) => `tendinitis en ${b}`, "withBody"), standalone: "tendinitis" }, { rx: /\bbursitis\b/i, withBody: __name((b) => `bursitis en ${b}`, "withBody"), standalone: "bursitis" }, { rx: /\bimpingement\b/i, withBody: __name((b) => `pinzamiento articular en ${b}`, "withBody"), standalone: "pinzamiento articular" }, { rx: /\bbone\s+bruise\b/i, withBody: __name((b) => `edema \xF3seo en ${b}`, "withBody"), standalone: "edema \xF3seo" }, { rx: /\bcontusion\b|\bbruis(?:e|ed|ing)\b/i, withBody: __name((b) => `contusi\xF3n en ${b}`, "withBody"), standalone: "contusi\xF3n" }, { rx: /\binflammation\b|\bswelling\b|\beffusion\b/i, withBody: __name((b) => `inflamaci\xF3n en ${b}`, "withBody"), standalone: "inflamaci\xF3n articular" }, { rx: /\bspasms?\b/i, withBody: __name((b) => `espasmos musculares en ${b}`, "withBody"), standalone: "espasmos musculares" }, { rx: /\btightness\b|\bstiffness\b/i, withBody: __name((b) => `sobrecarga en ${b}`, "withBody"), standalone: "sobrecarga muscular" }, { rx: /\blaceration\b|\bcut\b/i, withBody: __name((b) => `herida inciso-contusa en ${b}`, "withBody"), standalone: "herida inciso-contusa" }, { rx: /\bsore(?:ness)?\b|\bpain\b|\bach(?:e|ing)\b|\bdiscomfort\b/i, withBody: __name((b) => `molestias en ${b}`, "withBody"), standalone: "molestias f\xEDsicas" }, { rx: /\brecovery\b|\brehab(?:ilitation)?\b/i, withBody: __name((b) => `proceso de recuperaci\xF3n en ${b}`, "withBody"), standalone: "proceso de recuperaci\xF3n m\xE9dica" }];
function formatSpanishLaterality(side, gender) {
  if (!side) return "";
  if (side === "bilateral") {
    return gender === "mp" || gender === "fp" ? "bilaterales" : "bilateral";
  }
  if (side === "left") {
    if (gender === "f") return "izquierda";
    if (gender === "mp") return "izquierdos";
    if (gender === "fp") return "izquierdas";
    return "izquierdo";
  }
  if (gender === "f") return "derecha";
  if (gender === "mp") return "derechos";
  if (gender === "fp") return "derechas";
  return "derecho";
}
export function translateMedicalDetailEs(rawDetail) {
  const cleaned = String(rawDetail || "").replace(/^Injury\/Illness\s*-\s*/i, "").replace(/^(?:INACTIVE|DNP|DND|NWT)_(?:INJURY|REST|PERSONAL|NORMAL)\s*[-:]?\s*/i, "").replace(/^(?:DNP|DND|NWT)\s*-\s*/i, "").replace(/\bNot\s+Specified\b/gi, "").replace(/\b(?:Out(?:\s+for\s+season)?|Day-To-Day|Questionable|Doubtful|Probable|Injured\s+Reserve)\b/gi, "").replace(/[;:]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (!cleaned) return "";
  let side = null;
  if (/\bbilateral\b/i.test(cleaned)) side = "bilateral";
  else if (/\bleft\b|\bizq(?:uierd[oa]s?)?\b/i.test(cleaned)) side = "left";
  else if (/\bright\b|\bder(?:ech[oa]s?)?\b/i.test(cleaned)) side = "right";
  let matchedBody = null;
  for (const bp of MEDICAL_BODY_PARTS_ES) {
    if (bp.rx.test(cleaned)) {
      matchedBody = { es: bp.es, gender: bp.gender };
      break;
    }
  }
  const bodyPhrase = matchedBody ? [matchedBody.es, formatSpanishLaterality(side, matchedBody.gender)].filter(Boolean).join(" ") : "";
  for (const cond of MEDICAL_CONDITIONS_ES) {
    if (cond.rx.test(cleaned)) {
      return bodyPhrase ? cond.withBody(bodyPhrase) : cond.standalone;
    }
  }
  if (bodyPhrase) {
    return `molestias en ${bodyPhrase}`;
  }
  if (/\brest\b|\bdescanso\b/i.test(cleaned)) {
    return "descanso programado";
  }
  const hasEnglishLeak = /\b(?:the|and|for|with|from|against|game|out|ruled|expected|return|week|month|season|injury|injured|illness|unspecified|status|coach|decision|assignment|personal|suspended|suspension|pending|trade|sore|pain|tear|torn|broken|surgery|sprain|strain)\b/i.test(cleaned);
  if (hasEnglishLeak) {
    return "";
  }
  return cleaned;
}
export function classifyAbsenceOrDnp(isActiveOnBench, rawReason, rawDesc, espnInjury) {
  const cleanReasonRaw = String(rawReason || "").trim();
  const cleanDescRaw = String(rawDesc || "").trim();
  const reasonDescLow = `${cleanReasonRaw} ${cleanDescRaw}`.toLowerCase();
  const espnStatusLow = String(espnInjury?.status || "").toLowerCase();
  const espnDetailLow = String(espnInjury?.detail || "").toLowerCase();
  if (reasonDescLow.includes("coach") || reasonDescLow.includes("cd -") || reasonDescLow.includes("dnp_coach") || reasonDescLow.includes("decision")) {
    return { statusType: "coach_decision", statusLabel: "Decisi\xF3n t\xE9cnica", statusTone: "slate", priorityRank: isActiveOnBench ? 7 : 6, note: isActiveOnBench ? "Convocado en banquillo sin minutos por rotaci\xF3n t\xE9cnica" : "Descarte t\xE9cnico de convocatoria (sin parte m\xE9dico)" };
  }
  if (reasonDescLow.includes("gleague") || reasonDescLow.includes("g-league") || reasonDescLow.includes("g league") || reasonDescLow.includes("two-way") || reasonDescLow.includes("twoway") || reasonDescLow.includes("on assignment")) {
    return { statusType: "gleague", statusLabel: "Decisi\xF3n t\xE9cnica \xB7 G-League", statusTone: "slate", priorityRank: 6, note: "Asignado a G-League / contrato dual (fuera de rotaci\xF3n NBA)" };
  }
  if (reasonDescLow.includes("rest") && !reasonDescLow.includes("wrist") || espnDetailLow === "rest") {
    return { statusType: "rest", statusLabel: "Descanso", statusTone: "amber", priorityRank: 4, note: "Gesti\xF3n programada de descanso y cargas f\xEDsicas" };
  }
  if (reasonDescLow.includes("suspension") || reasonDescLow.includes("suspended") || espnStatusLow.includes("suspension")) {
    return { statusType: "suspension_personal", statusLabel: "Sanci\xF3n", statusTone: "amber", priorityRank: 4, note: "Baja disciplinaria \xB7 Sanci\xF3n oficial NBA" };
  }
  if (reasonDescLow.includes("personal") || reasonDescLow.includes("not with team") || reasonDescLow.includes("nwt") || reasonDescLow.includes("bereavement")) {
    return { statusType: "suspension_personal", statusLabel: "Motivos personales", statusTone: "amber", priorityRank: 4, note: "Ausencia autorizada \xB7 Motivos personales" };
  }
  if (reasonDescLow.includes("trade")) {
    return { statusType: "suspension_personal", statusLabel: "Traspaso en curso", statusTone: "amber", priorityRank: 5, note: "Fuera de convocatoria \xB7 Operaci\xF3n de traspaso en curso" };
  }
  const espnConfirmsMedical = Boolean(espnInjury && (!isActiveOnBench || espnStatusLow.includes("out") || espnStatusLow.includes("doubtful") || espnStatusLow.includes("questionable") || espnStatusLow.includes("day-to-day") || espnStatusLow.includes("injured")));
  const fullMedicalCheckLow = `${reasonDescLow} ${espnConfirmsMedical ? espnDetailLow : ""}`;
  if (fullMedicalCheckLow.includes("illness") || fullMedicalCheckLow.includes("flu") || fullMedicalCheckLow.includes("stomach") || fullMedicalCheckLow.includes("gastro") || fullMedicalCheckLow.includes("respiratory") || fullMedicalCheckLow.includes("sinus") || fullMedicalCheckLow.includes("migraine") || fullMedicalCheckLow.includes("viral")) {
    const cleanIll = translateMedicalDetailEs(cleanDescRaw || espnInjury?.detail || "");
    return { statusType: "injury", statusLabel: "Baja m\xE9dica", statusTone: "rose", priorityRank: 3, note: cleanIll ? `Indisposici\xF3n m\xE9dica (${cleanIll})` : "Proceso v\xEDrico / indisposici\xF3n m\xE9dica en acta" };
  }
  const translatedCandidate = translateMedicalDetailEs([cleanDescRaw, espnConfirmsMedical ? espnInjury?.detail || "" : "", cleanReasonRaw].filter(Boolean).join(" "));
  const hasMedicalKeyword = Boolean(translatedCandidate) || fullMedicalCheckLow.includes("injury") || fullMedicalCheckLow.includes("dnd") || fullMedicalCheckLow.includes("sprain") || fullMedicalCheckLow.includes("strain") || fullMedicalCheckLow.includes("soreness") || fullMedicalCheckLow.includes("surgery") || fullMedicalCheckLow.includes("fracture") || fullMedicalCheckLow.includes("contusion") || fullMedicalCheckLow.includes("tightness") || fullMedicalCheckLow.includes("reconditioning") || fullMedicalCheckLow.includes("concussion") || fullMedicalCheckLow.includes("recovery") || fullMedicalCheckLow.includes("torn") || fullMedicalCheckLow.includes("tear") || fullMedicalCheckLow.includes("tendinitis") || fullMedicalCheckLow.includes("tendinopathy") || fullMedicalCheckLow.includes("bursitis") || fullMedicalCheckLow.includes("inflammation") || fullMedicalCheckLow.includes("dislocation") || fullMedicalCheckLow.includes("spasms");
  if (espnConfirmsMedical || hasMedicalKeyword) {
    return { statusType: "injury", statusLabel: "Lesionado", statusTone: "rose", priorityRank: 3, note: translatedCandidate ? `Parte m\xE9dico: ${translatedCandidate}` : "Baja por lesi\xF3n confirmada en acta oficial NBA" };
  }
  return { statusType: "coach_decision", statusLabel: "Decisi\xF3n t\xE9cnica", statusTone: "slate", priorityRank: isActiveOnBench ? 7 : 6, note: isActiveOnBench ? "Convocado en banquillo sin minutos por rotaci\xF3n t\xE9cnica" : "Descarte t\xE9cnico de convocatoria (sin parte m\xE9dico activo)" };
}
