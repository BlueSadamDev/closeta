/**
 * Recadrage d'une photo déjà enregistrée (docs/SPEC.md, « Lot 4b », « Étape 1 ») : calcul du cadre.
 * Tout est en pixels de la photo ; l'écran convertit les gestes avec son échelle d'affichage.
 * Formats : « libre » ou « 3:4 » (portrait, largeur = 3/4 de la hauteur, comme le Vestiaire).
 */
import { reduction } from './photo';

export type FormatRecadrage = 'libre' | '3:4';
export const FORMATS_RECADRAGE: readonly FormatRecadrage[] = ['libre', '3:4'];

export type Dimensions = { largeur: number; hauteur: number };
export type Cadre = { x: number; y: number; largeur: number; hauteur: number };
/** Coin du cadre qu'on tire : haut-gauche, haut-droite, bas-gauche, bas-droite. */
export type Coin = 'hg' | 'hd' | 'bg' | 'bd';

const RATIO_34 = 3 / 4;

const borner = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Cadre de départ : la photo entière (libre) ou le plus grand portrait 3:4 centré. */
export function cadreInitial(image: Dimensions, format: FormatRecadrage): Cadre {
  const { largeur: L, hauteur: H } = image;
  if (format === 'libre') return { x: 0, y: 0, largeur: L, hauteur: H };
  const largeur = Math.min(L, H * RATIO_34);
  const hauteur = largeur / RATIO_34;
  return { x: (L - largeur) / 2, y: (H - hauteur) / 2, largeur, hauteur };
}

/**
 * Plus petite largeur permise du cadre : la taille minimale du réglage, sans dépasser ce que la photo
 * permet (une petite photo garde un cadre possible). En 3:4, la hauteur suit.
 */
export function largeurMinimale(image: Dimensions, format: FormatRecadrage, tailleMin: number): number {
  const maxPossible = format === '3:4' ? Math.min(image.largeur, image.hauteur * RATIO_34) : image.largeur;
  return Math.min(tailleMin, maxPossible);
}

const hauteurMinimale = (image: Dimensions, format: FormatRecadrage, tailleMin: number) =>
  format === '3:4' ? largeurMinimale(image, format, tailleMin) / RATIO_34 : Math.min(tailleMin, image.hauteur);

/** Cadre déplacé de (dx, dy), toujours entièrement dans la photo. */
export function deplacerCadre(cadre: Cadre, dx: number, dy: number, image: Dimensions): Cadre {
  return {
    ...cadre,
    x: borner(cadre.x + dx, 0, Math.max(0, image.largeur - cadre.largeur)),
    y: borner(cadre.y + dy, 0, Math.max(0, image.hauteur - cadre.hauteur)),
  };
}

/**
 * Cadre redimensionné en tirant un coin de (dx, dy) ; le coin opposé ne bouge pas.
 * Le cadre reste dans la photo, garde sa taille minimale et, en 3:4, sa proportion.
 */
export function tirerCoin(
  cadre: Cadre,
  coin: Coin,
  dx: number,
  dy: number,
  image: Dimensions,
  format: FormatRecadrage,
  tailleMin: number,
): Cadre {
  const versDroite = coin === 'hd' || coin === 'bd';
  const versBas = coin === 'bg' || coin === 'bd';
  // Coin fixe (opposé) et coin tiré.
  const fx = versDroite ? cadre.x : cadre.x + cadre.largeur;
  const fy = versBas ? cadre.y : cadre.y + cadre.hauteur;
  const mx = (versDroite ? cadre.x + cadre.largeur : cadre.x) + dx;
  const my = (versBas ? cadre.y + cadre.hauteur : cadre.y) + dy;
  // Place disponible depuis le coin fixe, dans la direction tirée.
  const placeL = versDroite ? image.largeur - fx : fx;
  const placeH = versBas ? image.hauteur - fy : fy;
  let largeur = versDroite ? mx - fx : fx - mx;
  let hauteur = versBas ? my - fy : fy - my;
  const minL = largeurMinimale(image, format, tailleMin);
  if (format === '3:4') {
    const maxL = Math.min(placeL, placeH * RATIO_34);
    largeur = Math.min(Math.max(largeur, hauteur * RATIO_34, minL), maxL);
    hauteur = largeur / RATIO_34;
  } else {
    largeur = Math.min(Math.max(largeur, minL), placeL);
    hauteur = Math.min(Math.max(hauteur, hauteurMinimale(image, format, tailleMin)), placeH);
  }
  return {
    x: versDroite ? fx : fx - largeur,
    y: versBas ? fy : fy - hauteur,
    largeur,
    hauteur,
  };
}

/** Cadre en pixels entiers, toujours dans la photo et d'au moins 1 px. */
export function arrondirCadre(cadre: Cadre, image: Dimensions): Cadre {
  const x = borner(Math.round(cadre.x), 0, Math.max(0, image.largeur - 1));
  const y = borner(Math.round(cadre.y), 0, Math.max(0, image.hauteur - 1));
  return {
    x,
    y,
    largeur: borner(Math.round(cadre.largeur), 1, image.largeur - x),
    hauteur: borner(Math.round(cadre.hauteur), 1, image.hauteur - y),
  };
}

/**
 * Taille de la photo recadrée : 3:4 → taille des photos du Vestiaire ; libre → taille du cadre,
 * plus grand côté réduit à `maxLibre` s'il le dépasse.
 */
export function tailleSortie(cadre: Cadre, format: FormatRecadrage, vestiaire: Dimensions, maxLibre: number): Dimensions {
  if (format === '3:4') return { ...vestiaire };
  const r = reduction(cadre.largeur, cadre.hauteur, maxLibre);
  if (!r) return { largeur: Math.round(cadre.largeur), hauteur: Math.round(cadre.hauteur) };
  if ('width' in r) return { largeur: r.width, hauteur: Math.max(1, Math.round((cadre.hauteur * r.width) / cadre.largeur)) };
  return { largeur: Math.max(1, Math.round((cadre.largeur * r.height) / cadre.hauteur)), hauteur: r.height };
}

/** Échelle d'affichage de la photo entière dans la zone de l'écran (écran = photo × échelle). */
export function echelleAffichage(image: Dimensions, zone: Dimensions): number {
  if (!(image.largeur > 0) || !(image.hauteur > 0) || !(zone.largeur > 0) || !(zone.hauteur > 0)) return 0;
  return Math.min(zone.largeur / image.largeur, zone.hauteur / image.hauteur);
}

/** Vrai si la photo est déjà au format portrait 3:4 (à 1 % près) : rien à proposer pour le Vestiaire. */
export function estPortrait34(image: Dimensions): boolean {
  if (!(image.largeur > 0) || !(image.hauteur > 0)) return false;
  return Math.abs(image.largeur / image.hauteur - RATIO_34) <= 0.01 * RATIO_34;
}
