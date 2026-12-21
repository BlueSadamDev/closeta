/**
 * Écart entre les mesures d'un article et celles de la pièce de référence de sa catégorie
 * (docs/SPEC.md, « Lot 5 », « Calcul de l'écart »). Une mesure absente d'un côté ou de l'autre n'a pas d'écart :
 * elle reste « à compléter » et n'entre pas dans la synthèse. Rien n'est jamais deviné.
 */
import { MESURES_PAR_FAMILLE, type Famille, type Mesures, type NomMesure } from './mesures';
import { settings } from './settings';

/** Une mesure est une largeur (« plus ample ») ou une longueur (« plus long »). */
export type SensDeMesure = 'largeur' | 'longueur';

export const SENS_DE_MESURE: Record<NomMesure, SensDeMesure> = {
  poitrine: 'largeur',
  epaules: 'largeur',
  taille: 'largeur',
  cuisse: 'largeur',
  bas_jambe: 'largeur',
  largeur_int: 'largeur',
  longueur: 'longueur',
  manche: 'longueur',
  entrejambe: 'longueur',
  longueur_int: 'longueur',
};

export type EtatEcart = 'identique' | 'plus' | 'moins' | 'a_completer';

export type EcartMesure = {
  nom: NomMesure;
  sens: SensDeMesure;
  etat: EtatEcart;
  /** Écart en centimètres, toujours positif ; 0 sauf pour « plus » et « moins ». */
  cm: number;
};

export type Synthese = 'plus_ample' | 'plus_etroit' | 'identique' | 'differente' | 'insuffisant';

export type Comparaison = {
  lignes: EcartMesure[];
  /** null : au moins 2 mesures comparables, mais aucune largeur (pas de phrase, les lignes parlent d'elles-mêmes). */
  synthese: Synthese | null;
};

/** Compare, mesure par mesure, un article à sa référence (écart = article − référence). */
export function comparer(famille: Famille, article: Mesures, reference: Mesures): Comparaison {
  const lignes: EcartMesure[] = MESURES_PAR_FAMILLE[famille].map((nom) => {
    const sens = SENS_DE_MESURE[nom];
    const a = article[nom];
    const r = reference[nom];
    if (a === undefined || r === undefined) return { nom, sens, etat: 'a_completer', cm: 0 };
    const ecart = a - r;
    if (Math.abs(ecart) < settings.mesures.seuilIdentique) return { nom, sens, etat: 'identique', cm: 0 };
    return { nom, sens, etat: ecart > 0 ? 'plus' : 'moins', cm: Math.abs(ecart) };
  });

  const comparables = lignes.filter((l) => l.etat !== 'a_completer');
  if (comparables.length < 2) return { lignes, synthese: 'insuffisant' };

  const largeurs = comparables.filter((l) => l.sens === 'largeur');
  if (largeurs.length === 0) return { lignes, synthese: null };
  const plus = largeurs.some((l) => l.etat === 'plus');
  const moins = largeurs.some((l) => l.etat === 'moins');
  if (plus && moins) return { lignes, synthese: 'differente' };
  return { lignes, synthese: plus ? 'plus_ample' : moins ? 'plus_etroit' : 'identique' };
}
