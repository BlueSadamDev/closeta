/**
 * Brouillons d'ajout (docs/SPEC.md, « Lot 4b », « Étape 3 ») : un formulaire d'ajout commencé, gardé
 * sur le téléphone et proposé à la reprise. Ce fichier décrit son contenu, le vérifie à la relecture
 * et décide lesquels effacer (plus de 30 jours, plus de 10 brouillons).
 */
import { PRIORITES, type Disponibilite, type Origine } from './article';
import type { ChampManquant, HistoriquePartage } from './lien';
import { nomDuSite } from './lien';
import type { Brouillon } from './validation';
import type { Destination } from './vestiaire';

/** Tout ce qu'il faut pour rouvrir le formulaire tel qu'il a été laissé. Photos : noms de fichier du dossier des brouillons. */
export type ContenuBrouillon = {
  champs: Brouillon;
  origine: Origine;
  /** Ajout par lien : adresse de la page, et vrai si sa lecture était terminée (sinon, relue à la reprise). */
  lien: string | null;
  lectureFaite: boolean;
  /** Message affiché en tête du formulaire et champs à compléter. */
  annonce: string | null;
  manquants: ChampManquant[];
  /** Image trouvée sur la boutique (adresse). */
  imageSource: string | null;
  maPhoto: string | null;
  maPhotoHabillee: string | null;
  /** Image de la boutique (ou photo d'une alternative) recadrée. */
  imageRecadree: string | null;
  photoGardee: 'maPhoto' | 'boutique';
  habillage: 'habillee' | 'origine';
  disponibilite: Disponibilite;
  historique: HistoriquePartage | null;
  /** Alternative : pièce d'origine. */
  alternativeDe: string | null;
  estAlternative: boolean;
};

export type BrouillonEnregistre = {
  id: string;
  /** Dates ISO. */
  creeLe: string;
  majLe: string;
  destination: Destination;
  contenu: ContenuBrouillon;
};

/** Un ajout est « commencé » dès qu'il contient un lien, une photo ou un champ rempli. */
export function estCommence(c: ContenuBrouillon): boolean {
  if (c.lien || c.imageSource || c.maPhoto || c.maPhotoHabillee || c.imageRecadree) return true;
  const ch = c.champs;
  return (
    ch.type !== null ||
    [ch.nom, ch.marque, ch.categorie, ch.taille, ch.couleur, ch.prix, ch.urlBoutique, ch.notes, ch.dateAchat].some(
      (v) => v.trim() !== '',
    )
  );
}

// --- Relecture vérifiée (un brouillon abîmé est ignoré, puis effacé) ---

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const texte = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const texteOuNull = (v: unknown): string | null | undefined => (v === null ? null : typeof v === 'string' ? v : undefined);
/** Nom de fichier simple (pas de dossier) : une photo de brouillon est toujours dans le dossier des brouillons. */
const nomDeFichier = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes('..') ? v : undefined;
const parmi = <T extends string>(v: unknown, valeurs: readonly T[]): T | undefined =>
  valeurs.includes(v as T) ? (v as T) : undefined;

const CHAMPS_TEXTE = ['nom', 'marque', 'categorie', 'taille', 'couleur', 'prix', 'urlBoutique', 'notes', 'dateAchat'] as const;
const MANQUANTS: readonly ChampManquant[] = ['nom', 'marque', 'prix', 'image'];

function lireChamps(v: unknown): Brouillon | null {
  if (!estObjet(v)) return null;
  const textes: Partial<Record<(typeof CHAMPS_TEXTE)[number], string>> = {};
  for (const c of CHAMPS_TEXTE) {
    const t = texte(v[c]);
    if (t === null) return null;
    textes[c] = t;
  }
  const type = v.type === null ? null : parmi(v.type, ['vetement', 'chaussures'] as const);
  const priorite = parmi(v.priorite, PRIORITES);
  if (type === undefined || !priorite) return null;
  return { ...(textes as Record<(typeof CHAMPS_TEXTE)[number], string>), type, priorite };
}

function lireHistoriqueBrouillon(v: unknown): HistoriquePartage | null | undefined {
  if (v === null) return null;
  if (!estObjet(v) || typeof v.prixMin !== 'number' || !(v.prixMin > 0) || typeof v.date !== 'string') return undefined;
  return { prixMin: v.prixMin, date: v.date };
}

/** Contenu relu depuis la base (JSON) ; null s'il est illisible ou incomplet. */
export function lireContenu(json: string): ContenuBrouillon | null {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch {
    return null;
  }
  if (!estObjet(v)) return null;
  const champs = lireChamps(v.champs);
  const origine = parmi(v.origine, ['manuel', 'lien', 'photo'] as const);
  const lien = texteOuNull(v.lien);
  const annonce = texteOuNull(v.annonce);
  const imageSource = texteOuNull(v.imageSource);
  const maPhoto = nomDeFichier(v.maPhoto);
  const maPhotoHabillee = nomDeFichier(v.maPhotoHabillee);
  const imageRecadree = nomDeFichier(v.imageRecadree);
  const photoGardee = parmi(v.photoGardee, ['maPhoto', 'boutique'] as const);
  const habillage = parmi(v.habillage, ['habillee', 'origine'] as const);
  const disponibilite = parmi(v.disponibilite, ['en_stock', 'epuise', 'inconnue'] as const);
  const historique = lireHistoriqueBrouillon(v.historique);
  const alternativeDe = texteOuNull(v.alternativeDe);
  const manquants = Array.isArray(v.manquants) && v.manquants.every((m) => MANQUANTS.includes(m)) ? (v.manquants as ChampManquant[]) : null;
  if (
    !champs ||
    !origine ||
    lien === undefined ||
    typeof v.lectureFaite !== 'boolean' ||
    annonce === undefined ||
    !manquants ||
    imageSource === undefined ||
    maPhoto === undefined ||
    maPhotoHabillee === undefined ||
    imageRecadree === undefined ||
    !photoGardee ||
    !habillage ||
    !disponibilite ||
    historique === undefined ||
    alternativeDe === undefined ||
    typeof v.estAlternative !== 'boolean'
  ) {
    return null;
  }
  return {
    champs,
    origine,
    lien,
    lectureFaite: v.lectureFaite,
    annonce,
    manquants,
    imageSource,
    maPhoto,
    maPhotoHabillee,
    imageRecadree,
    photoGardee,
    habillage,
    disponibilite,
    historique,
    alternativeDe,
    estAlternative: v.estAlternative,
  };
}

/** Noms des photos d'un brouillon (pour garder ses fichiers et effacer les autres). */
export const photosDuBrouillon = (c: ContenuBrouillon): string[] =>
  [c.maPhoto, c.maPhotoHabillee, c.imageRecadree].filter((n): n is string => n !== null);

// --- Ménage ---

/**
 * Brouillons à effacer : ceux modifiés il y a plus de `dureeJours` jours, puis les plus anciens au-delà de `max`.
 * Renvoie leurs identifiants.
 */
export function brouillonsAEffacer(
  brouillons: readonly Pick<BrouillonEnregistre, 'id' | 'majLe'>[],
  maintenant: Date,
  max: number,
  dureeJours: number,
): string[] {
  const limite = maintenant.getTime() - dureeJours * 24 * 3600_000;
  const date = (b: Pick<BrouillonEnregistre, 'majLe'>) => {
    const t = new Date(b.majLe).getTime();
    return Number.isNaN(t) ? -Infinity : t;
  };
  const effaces = new Set(brouillons.filter((b) => date(b) < limite).map((b) => b.id));
  const restants = brouillons.filter((b) => !effaces.has(b.id)).sort((a, b) => date(b) - date(a));
  for (const b of restants.slice(Math.max(0, max))) effaces.add(b.id);
  return brouillons.filter((b) => effaces.has(b.id)).map((b) => b.id);
}

/** Du plus récent au plus ancien. */
export const trierBrouillons = (brouillons: readonly BrouillonEnregistre[]) =>
  [...brouillons].sort((a, b) => b.majLe.localeCompare(a.majLe));

// --- Ligne affichée dans la feuille d'ajout ---

/** Nom de la ligne : nom saisi, sinon marque, sinon site du lien ; null s'il n'y a rien (texte « Sans nom »). */
export function titreBrouillon(c: ContenuBrouillon): string | null {
  const nom = c.champs.nom.trim() || c.champs.marque.trim();
  if (nom) return nom;
  const lien = c.lien ?? (c.champs.urlBoutique.trim() || null);
  return lien ? nomDuSite(lien) : null;
}

/** Ancienneté d'un brouillon : minutes, heures ou jours écoulés depuis sa dernière modification. */
export function anciennete(majLe: string, maintenant: Date): { unite: 'instant' | 'minutes' | 'heures' | 'jours'; n: number } {
  const ecart = maintenant.getTime() - new Date(majLe).getTime();
  if (!(ecart >= 60_000)) return { unite: 'instant', n: 0 };
  const minutes = Math.floor(ecart / 60_000);
  if (minutes < 60) return { unite: 'minutes', n: minutes };
  const heures = Math.floor(minutes / 60);
  if (heures < 24) return { unite: 'heures', n: heures };
  return { unite: 'jours', n: Math.floor(heures / 24) };
}
