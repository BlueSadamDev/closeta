/**
 * Lecture des tableaux de tailles d'une page de boutique, sans IA (docs/SPEC.md, « Lot 5 », retours d'usage).
 * Seules comptent des cellules en centimètres, d'un seul nombre : une fourchette, une colonne en pouces ou un
 * intitulé non reconnu est ignoré. Une mesure absente reste absente (rien n'est calculé ni deviné).
 */
import { MESURES_GUIDE, type FamilleGuide, type Guide, type LigneGuide } from './guide';
import { settings } from './settings';

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const texte = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
      }
      return ENTITES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();

const sansAccent = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Mots (sans accent) qui désignent chaque mesure dans l'intitulé d'une colonne. */
const MOTS: Record<string, RegExp> = {
  poitrine: /poitrine|chest|bust|pit to pit|buste/,
  epaules: /epaule|shoulder/,
  longueur: /longueur|length|^long\b/,
  manche: /manche|sleeve/,
  taille: /tour de taille|waist|ceinture|^taille\b/,
  entrejambe: /entrejambe|inseam|inside leg/,
  cuisse: /cuisse|thigh/,
  bas_jambe: /bas de jambe|ourlet|leg opening|bottom|tour de bas/,
  longueur_int: /longueur.*(int|pied)|foot length|insole/,
  largeur_int: /largeur|width/,
};

/** Quelle mesure de la famille un intitulé désigne-t-il ? Les plus précises d'abord. */
function mesureDe(intitule: string, famille: FamilleGuide): string | null {
  const t = sansAccent(intitule);
  if (/pouce|inch|\bin\b|"/.test(t)) return null;
  const ordre = famille === 'chaussures' ? ['longueur_int', 'largeur_int'] : MESURES_GUIDE[famille];
  for (const nom of ordre) if (MOTS[nom].test(t)) return nom;
  return null;
}

/** Un seul nombre, en centimètres ; une fourchette ou un texte vaut null. */
function nombre(cellule: string): number | null {
  const m = cellule.trim().match(/^(\d{1,3}(?:[.,]\d{1,2})?)\s*(cm)?$/i);
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return v >= settings.mesureMin && v <= settings.mesureMax ? Math.round(v * 2) / 2 : null;
}

function matrices(html: string): string[][][] {
  const tableaux = html.match(/<table\b[\s\S]*?<\/table>/gi) ?? [];
  return tableaux.slice(0, 20).map((t) =>
    (t.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? []).slice(0, 40).map((l) => (l.match(/<t[hd]\b[\s\S]*?<\/t[hd]>/gi) ?? []).map(texte)),
  );
}

function lire(m: string[][], famille: FamilleGuide): LigneGuide[] {
  if (m.length < 2) return [];
  const colonnes = m[0].map((c, i) => (i === 0 ? null : mesureDe(c, famille)));
  if (!colonnes.some((c) => c !== null)) return [];
  const lignes: LigneGuide[] = [];
  for (const rangee of m.slice(1)) {
    const taille = (rangee[0] ?? '').slice(0, 20);
    if (!taille) continue;
    const mesures: Record<string, number> = {};
    colonnes.forEach((nom, i) => {
      if (!nom || mesures[nom] !== undefined) return;
      const v = nombre(rangee[i] ?? '');
      if (v !== null) mesures[nom] = v;
    });
    if (Object.keys(mesures).length > 0) lignes.push({ taille, mesures });
  }
  return lignes;
}

const transposee = (m: string[][]): string[][] => {
  const largeur = Math.max(0, ...m.map((r) => r.length));
  return Array.from({ length: largeur }, (_, c) => m.map((r) => r[c] ?? ''));
};

/** Premier tableau de la page qui donne au moins une taille avec une mesure (colonnes ou lignes = mesures). */
export function lireTableauxTailles(html: string, famille: FamilleGuide): Guide {
  for (const m of matrices(html)) {
    for (const essai of [m, transposee(m)]) {
      const tailles = lire(essai, famille).slice(0, settings.taillesGuideMax);
      if (tailles.length > 0) return { tailles };
    }
  }
  return { tailles: [] };
}
