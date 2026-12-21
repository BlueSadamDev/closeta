/**
 * Mesures et pièces de référence (docs/SPEC.md, « Lot 5 — Bien tailler »).
 * Mesures en centimètres, prises à plat sur le vêtement. Une mesure absente est inconnue : elle n'est jamais
 * devinée ni calculée à partir d'une autre. Ces données restent sur le téléphone.
 */
import { CATEGORIES, type TypeArticle } from './article';
import { settings } from './settings';

export type Famille = 'haut' | 'bas' | 'chaussures';

export type NomMesure =
  | 'poitrine'
  | 'epaules'
  | 'longueur'
  | 'manche'
  | 'taille'
  | 'entrejambe'
  | 'cuisse'
  | 'bas_jambe'
  | 'longueur_int'
  | 'largeur_int';

/** Les mesures de chaque famille, dans l'ordre d'affichage. */
export const MESURES_PAR_FAMILLE: Record<Famille, readonly NomMesure[]> = {
  haut: ['poitrine', 'epaules', 'longueur', 'manche'],
  bas: ['taille', 'entrejambe', 'cuisse', 'bas_jambe'],
  chaussures: ['longueur_int', 'largeur_int'],
};

export const TOUTES_LES_MESURES: readonly NomMesure[] = [
  ...MESURES_PAR_FAMILLE.haut,
  ...MESURES_PAR_FAMILLE.bas,
  ...MESURES_PAR_FAMILLE.chaussures,
];

/** Mesures d'une pièce : une mesure absente est inconnue. */
export type Mesures = Partial<Record<NomMesure, number>>;

/** Une mesure telle qu'elle est gardée en base et dans la sauvegarde. */
export type MesureEnregistree = { articleId: string; nom: NomMesure; valeur: number };

/** La pièce du Vestiaire qui sert de référence à une catégorie. */
export type ReferenceMesure = {
  /** Catégorie en minuscules (voir cleCategorie). */
  categorie: string;
  articleId: string;
  /** Date de la désignation, au format ISO. */
  date: string;
};

/** Catégorie écrite de façon comparable : sans espaces autour, en minuscules ; null si vide. */
export function cleCategorie(categorie: string | null | undefined): string | null {
  const c = (categorie ?? '').trim().toLowerCase();
  return c === '' ? null : c;
}

const FAMILLE_DES_VETEMENTS: Record<string, Famille> = {
  haut: 'haut',
  chemise: 'haut',
  pull: 'haut',
  maille: 'haut',
  veste: 'haut',
  manteau: 'haut',
  pantalon: 'bas',
  jean: 'bas',
};

/**
 * Famille de mesures d'une pièce, ou null : catégorie absente ou saisie librement (hors de la liste proposée
 * pour son type) → pas de comparaison possible.
 */
export function familleDe(type: TypeArticle, categorie: string | null | undefined): Famille | null {
  const cle = cleCategorie(categorie);
  if (cle === null || !CATEGORIES[type].some((c) => c.toLowerCase() === cle)) return null;
  return type === 'chaussures' ? 'chaussures' : (FAMILLE_DES_VETEMENTS[cle] ?? null);
}

export type SaisieMesure = { ok: true; valeur: number } | { ok: false };

/**
 * Lit une mesure saisie (« 52 », « 52,5 ») : de 1 à 200 cm, au demi-centimètre près (réglages).
 * Les mesures vides ne passent pas ici : elles restent inconnues (voir verifierSaisie).
 */
export function lireMesure(saisie: string): SaisieMesure {
  const t = saisie.trim().replace(',', '.').replace(/\s*cm$/i, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false };
  const valeur = Number(t);
  const { min, max, pas } = settings.mesures;
  if (!Number.isFinite(valeur) || valeur < min || valeur > max) return { ok: false };
  if (Math.abs(valeur / pas - Math.round(valeur / pas)) > 1e-9) return { ok: false };
  return { ok: true, valeur };
}

/** Valeur lue dans la base ou un fichier : un nombre dans les limites (le pas n'est pas imposé à la relecture). */
export const valeurDeMesureValide = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= settings.mesures.min && v <= settings.mesures.max;

export const estNomDeMesure = (v: unknown): v is NomMesure =>
  typeof v === 'string' && (TOUTES_LES_MESURES as readonly string[]).includes(v);

export type VerificationSaisie =
  | { ok: true; mesures: Mesures }
  | { ok: false; invalides: NomMesure[] };

/**
 * Vérifie les mesures saisies pour une famille. Un champ vide est une mesure inconnue (rien n'est enregistré) ;
 * un champ mal rempli est signalé, et rien n'est enregistré tant qu'il n'est pas corrigé.
 */
export function verifierSaisie(famille: Famille, saisie: Partial<Record<NomMesure, string>>): VerificationSaisie {
  const mesures: Mesures = {};
  const invalides: NomMesure[] = [];
  for (const nom of MESURES_PAR_FAMILLE[famille]) {
    const texte = (saisie[nom] ?? '').trim();
    if (texte === '') continue;
    const lue = lireMesure(texte);
    if (lue.ok) mesures[nom] = lue.valeur;
    else invalides.push(nom);
  }
  return invalides.length > 0 ? { ok: false, invalides } : { ok: true, mesures };
}

/** Mesures d'une pièce, restreintes à celles de sa famille (les autres sont gardées en base mais pas affichées). */
export function mesuresDeLaFamille(famille: Famille, mesures: Mesures): Mesures {
  const gardees: Mesures = {};
  for (const nom of MESURES_PAR_FAMILLE[famille]) {
    const v = mesures[nom];
    if (v !== undefined) gardees[nom] = v;
  }
  return gardees;
}

/** Une mesure pour le champ de saisie : « 52 » ou « 52,5 » (virgule française) ; vide si inconnue. */
export const saisieDeMesure = (valeur: number | undefined): string =>
  valeur === undefined ? '' : String(valeur).replace('.', ',');

/** Une mesure pour l'affichage : « 52 cm » ou « 52,5 cm ». */
export const formaterMesure = (valeur: number): string => `${saisieDeMesure(valeur)}\u00a0cm`;
