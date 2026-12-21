/**
 * Lecture d'un guide des tailles par le relais (docs/SPEC.md, « Lot 5 », « Étape 3 ») : lecture de la réponse,
 * choix de la ligne de la taille de la pièce, passage aux champs de saisie. Logique pure, sans réseau.
 * Ce que le relais ne lit pas reste absent (à compléter) ; une valeur lue n'est qu'une proposition, vérifiée
 * par l'utilisateur avant d'être enregistrée.
 */
import { MESURES_PAR_FAMILLE, saisieDeMesure, valeurDeMesureValide, type Famille, type Mesures, type NomMesure } from './mesures';
import { STATUT_MISE_A_JOUR } from './relais';
import { settings } from './settings';

/** Une ligne du tableau : une taille et les mesures publiées (en cm) ; une absente reste à compléter. */
export type LigneGuide = { taille: string; mesures: Mesures };

export type EchecGuide =
  | 'jeton_absent'
  | 'jeton_refuse'
  | 'limite'
  | 'guides_atteint'
  | 'mise_a_jour_requise'
  | 'injoignable'
  | 'indisponible'
  | 'photo_refusee';

export type ResultatGuide = { ok: true; tailles: LigneGuide[] } | { ok: false; raison: EchecGuide };

const objet = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Taille écrite de façon comparable : « Taille M » → « m », « EU 42 » → « 42 », « 9,5 UK » → « 9.5uk ». */
export function tailleNormalisee(t: string | null | undefined): string | null {
  if (!t) return null;
  const n = t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/,/g, '.')
    .replace(/\b(taille|size|pointure|eu|fr)\b/g, '')
    .replace(/\s+/g, '');
  return n === '' ? null : n;
}

function lireLigne(brut: unknown, famille: Famille): LigneGuide | null {
  const l = objet(brut);
  const m = objet(l?.mesures);
  if (!l || !m || typeof l.taille !== 'string') return null;
  const taille = l.taille.replace(/\s+/g, ' ').trim().slice(0, settings.guide.tailleMax);
  if (taille === '') return null;
  const mesures: Mesures = {};
  for (const nom of MESURES_PAR_FAMILLE[famille]) {
    const v = m[nom];
    if (valeurDeMesureValide(v)) mesures[nom] = v;
  }
  return Object.keys(mesures).length > 0 ? { taille, mesures } : null;
}

/**
 * Réponse du relais (statut HTTP et corps JSON ; statut null = pas de réponse). Tout ce qui ne ressemble pas à
 * un tableau de tailles est écarté ; une ligne sans mesure aussi. Un tableau vide est un succès : guide illisible.
 */
export function lireReponseGuide(statut: number | null, corps: unknown, famille: Famille): ResultatGuide {
  if (statut === null) return { ok: false, raison: 'injoignable' };
  if (statut === 401) return { ok: false, raison: 'jeton_absent' };
  if (statut === 403) return { ok: false, raison: 'jeton_refuse' };
  if (statut === STATUT_MISE_A_JOUR) return { ok: false, raison: 'mise_a_jour_requise' };
  const c = objet(corps);
  if (statut === 429) return { ok: false, raison: c?.erreur === 'guides_atteint' ? 'guides_atteint' : 'limite' };
  if (statut === 400) return { ok: false, raison: 'photo_refusee' };
  if (statut !== 200 || !c || !Array.isArray(c.tailles)) return { ok: false, raison: 'indisponible' };
  const vues = new Set<string>();
  const tailles: LigneGuide[] = [];
  for (const brut of c.tailles) {
    const ligne = lireLigne(brut, famille);
    const cle = ligne?.taille.toLowerCase();
    if (ligne && cle && !vues.has(cle) && tailles.length < settings.guide.taillesMax) {
      vues.add(cle);
      tailles.push(ligne);
    }
  }
  return { ok: true, tailles };
}

/**
 * La ligne qui correspond à la taille de la pièce (« M », « Taille M », « 42 »), ou null : taille absente,
 * absente du tableau, ou présente plusieurs fois (rien n'est choisi à la place de l'utilisateur).
 */
export function ligneDeLaTaille(tailles: readonly LigneGuide[], taille: string | null | undefined): LigneGuide | null {
  const cherchee = tailleNormalisee(taille);
  if (cherchee === null) return null;
  const trouvees = tailles.filter((l) => tailleNormalisee(l.taille) === cherchee);
  return trouvees.length === 1 ? trouvees[0] : null;
}

/** Valeur lue arrondie au demi-centimètre (la saisie n'accepte pas plus fin), à vérifier par l'utilisateur. */
const arrondie = (v: number): number => {
  const { pas, min, max } = settings.mesures;
  return Math.min(max, Math.max(min, Math.round(v / pas) * pas));
};

/**
 * Champs de saisie proposés par une ligne : toutes les mesures de la famille sont remplacées (une mesure que le
 * guide ne donne pas redevient vide), pour qu'aucune valeur d'une autre ligne ne reste.
 */
export function saisiesDeLaLigne(famille: Famille, ligne: LigneGuide): Partial<Record<NomMesure, string>> {
  const saisies: Partial<Record<NomMesure, string>> = {};
  for (const nom of MESURES_PAR_FAMILLE[famille]) {
    const v = ligne.mesures[nom];
    saisies[nom] = v === undefined ? '' : saisieDeMesure(arrondie(v));
  }
  return saisies;
}
