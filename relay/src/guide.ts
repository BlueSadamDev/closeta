/**
 * Lecture d'un guide des tailles par l'IA de Cloudflare (docs/SPEC.md, « Lot 5 », « Étape 3 »).
 * Le relais ne reçoit que l'image du tableau de la boutique : jamais les mesures, la taille ou les références
 * de l'utilisateur, et il ne garde ni l'image ni le résultat. Ce que l'IA ne lit pas clairement vaut null :
 * une cellule absente reste inconnue, une colonne en pouces ou une fourchette est ignorée, rien n'est converti ni deviné.
 */
import { enBase64, type IA } from './ia';
import { settings } from './settings';

export type FamilleGuide = 'haut' | 'bas' | 'chaussures';

/** Mesures de chaque famille (mêmes identifiants que l'app, en centimètres). */
export const MESURES_GUIDE: Record<FamilleGuide, readonly string[]> = {
  haut: ['poitrine', 'epaules', 'longueur', 'manche'],
  bas: ['taille', 'entrejambe', 'cuisse', 'bas_jambe'],
  chaussures: ['longueur_int', 'largeur_int'],
};

export const estFamilleGuide = (v: unknown): v is FamilleGuide => typeof v === 'string' && Object.hasOwn(MESURES_GUIDE, v);

export type LigneGuide = { taille: string; mesures: Record<string, number> };
export type Guide = { tailles: LigneGuide[] };

const SENS: Record<string, string> = {
  poitrine: 'poitrine, à plat, d’une aisselle à l’autre',
  epaules: 'largeur d’épaules',
  longueur: 'longueur du vêtement',
  manche: 'longueur de manche',
  taille: 'taille ou tour de ceinture, à plat',
  entrejambe: 'entrejambe',
  cuisse: 'largeur de cuisse',
  bas_jambe: 'largeur du bas de jambe',
  longueur_int: 'longueur intérieure de la chaussure',
  largeur_int: 'largeur intérieure de la chaussure',
};

const consigne = (famille: FamilleGuide) => `Tu lis le guide des tailles d'une boutique, photographié ou capturé, pour une application de wishlist.
Réponds uniquement avec l'objet JSON demandé.
- tailles : une entrée par ligne du tableau (une taille : « S », « M », « 42 »…), dans l'ordre du tableau.
- taille : l'intitulé de la ligne, tel qu'il est écrit.
- mesures : seulement ces mesures, en centimètres, en nombre : ${MESURES_GUIDE[famille].map((m) => `${m} (${SENS[m]})`).join(' ; ')}.
Règles strictes :
- Ne garde que des valeurs en centimètres. Une colonne en pouces (inches, ") n'est jamais convertie : mets null.
- Une mesure absente du tableau, illisible ou incertaine vaut null. Ne devine rien, ne calcule rien.
- Une fourchette (« 92-96 ») ou un tableau de mesures du corps (tour de poitrine, tour de taille de la personne) vaut null : seules comptent les mesures du vêtement.
- Si l'image n'est pas un guide des tailles, réponds avec une liste vide.`;

const nombreOuNul = { anyOf: [{ type: 'number' }, { type: 'null' }] };

const schema = (famille: FamilleGuide) => ({
  type: 'object',
  properties: {
    tailles: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          taille: { type: 'string' },
          mesures: {
            type: 'object',
            properties: Object.fromEntries(MESURES_GUIDE[famille].map((m) => [m, nombreOuNul])),
            required: [...MESURES_GUIDE[famille]],
            additionalProperties: false,
          },
        },
        required: ['taille', 'mesures'],
        additionalProperties: false,
      },
    },
  },
  required: ['tailles'],
  additionalProperties: false,
});

/** Contenu de la réponse de l'IA (format « chat completions » de Workers AI, ou objet déjà lu). */
function contenu(reponse: unknown): unknown {
  let brut: unknown = reponse;
  const r = reponse as { choices?: { message?: { content?: unknown } }[]; response?: unknown } | null;
  if (r && Array.isArray(r.choices)) brut = r.choices[0]?.message?.content;
  else if (r && typeof r === 'object' && 'response' in r) brut = r.response;
  if (typeof brut !== 'string') return brut;
  const debut = brut.indexOf('{');
  const fin = brut.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return null;
  try {
    return JSON.parse(brut.slice(debut, fin + 1));
  } catch {
    return null;
  }
}

const mesureValide = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= settings.mesureMin && v <= settings.mesureMax;

/**
 * Lit la réponse de l'IA : au plus `taillesMax` lignes, sans taille en double, seulement les mesures de la famille,
 * seulement des valeurs plausibles. Une ligne sans aucune mesure est écartée. Réponse illisible : liste vide.
 */
export function lireGuide(reponse: unknown, famille: FamilleGuide): Guide {
  const o = contenu(reponse);
  const lignes = o && typeof o === 'object' ? (o as { tailles?: unknown }).tailles : null;
  if (!Array.isArray(lignes)) return { tailles: [] };
  const vues = new Set<string>();
  const tailles: LigneGuide[] = [];
  for (const l of lignes) {
    if (tailles.length >= settings.taillesGuideMax) break;
    if (!l || typeof l !== 'object') continue;
    const { taille, mesures } = l as { taille?: unknown; mesures?: unknown };
    if (typeof taille !== 'string' || !mesures || typeof mesures !== 'object') continue;
    const nom = taille.replace(/\s+/g, ' ').trim().slice(0, settings.tailleMaxTaille);
    if (nom === '' || vues.has(nom.toLowerCase())) continue;
    const gardees: Record<string, number> = {};
    for (const m of MESURES_GUIDE[famille]) {
      const v = (mesures as Record<string, unknown>)[m];
      if (mesureValide(v)) gardees[m] = v;
    }
    if (Object.keys(gardees).length === 0) continue;
    vues.add(nom.toLowerCase());
    tailles.push({ taille: nom, mesures: gardees });
  }
  return { tailles };
}

/** L'IA n'a pas répondu à temps, ou a échoué : la saisie à la main reste possible côté app. */
export class LectureIndisponible extends Error {}

/** Demande la lecture du guide à l'IA. Échec ou délai dépassé : LectureIndisponible. */
export async function lireGuideTailles(
  ia: IA,
  photo: Uint8Array,
  famille: FamilleGuide,
  signaler: (e: unknown) => void = () => undefined,
): Promise<Guide> {
  const appel = ia.run(settings.modeleIA, {
    messages: [
      { role: 'system', content: consigne(famille) },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Lis ce guide des tailles.' },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${enBase64(photo)}` } },
        ],
      },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'guide', schema: schema(famille), strict: true } },
    chat_template_kwargs: { enable_thinking: false },
    max_tokens: 1500,
    temperature: 0,
  });
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<null>((resoudre) => {
    minuterie = setTimeout(() => resoudre(null), settings.delaiGuideMs);
  });
  try {
    const reponse = await Promise.race([appel, delai]);
    if (reponse === null) throw new Error('délai dépassé');
    return lireGuide(reponse, famille);
  } catch (e) {
    signaler(e);
    throw new LectureIndisponible();
  } finally {
    clearTimeout(minuterie);
  }
}
