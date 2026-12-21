import { describe, expect, it, vi } from 'vitest';

import { estFamilleGuide, LectureIndisponible, lireGuide, lireGuideTailles, MESURES_GUIDE } from '../src/guide';
import relais, { type Env } from '../src/index';
import { cleGuide } from '../src/quota';
import { magasin } from './kv';
import { espaceQuota } from './quotaObjet';

const JETON = 'jeton-fictif-de-test';
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

const reponseIA = (contenu: unknown) => ({ choices: [{ message: { content: JSON.stringify(contenu) } }] });

// Guide fictif d'une chemise : tailles S, M, L (mesures du vêtement, en cm).
const GUIDE_HAUT = {
  tailles: [
    { taille: 'S', mesures: { poitrine: 52, epaules: 44, longueur: 70, manche: 61 } },
    { taille: 'M', mesures: { poitrine: 54.5, epaules: 45.5, longueur: 72, manche: null } },
    { taille: 'L', mesures: { poitrine: 57, epaules: null, longueur: null, manche: null } },
  ],
};

describe('lireGuide : la réponse de l’IA', () => {
  it('garde les tailles et leurs mesures, une mesure non lue reste absente', () => {
    expect(lireGuide(reponseIA(GUIDE_HAUT), 'haut')).toEqual({
      tailles: [
        { taille: 'S', mesures: { poitrine: 52, epaules: 44, longueur: 70, manche: 61 } },
        { taille: 'M', mesures: { poitrine: 54.5, epaules: 45.5, longueur: 72 } },
        { taille: 'L', mesures: { poitrine: 57 } },
      ],
    });
  });

  it('lit aussi un objet déjà lu, ou du JSON entouré de texte', () => {
    expect(lireGuide(GUIDE_HAUT, 'haut').tailles).toHaveLength(3);
    expect(lireGuide({ response: GUIDE_HAUT }, 'haut').tailles).toHaveLength(3);
    const texte = { choices: [{ message: { content: `Voici : \`\`\`json\n${JSON.stringify(GUIDE_HAUT)}\n\`\`\`` } }] };
    expect(lireGuide(texte, 'haut').tailles).toHaveLength(3);
  });

  it('ne garde que les mesures de la famille demandée', () => {
    const l = lireGuide(reponseIA({ tailles: [{ taille: '42', mesures: { longueur_int: 27, largeur_int: 10, poitrine: 50 } }] }), 'chaussures');
    expect(l.tailles).toEqual([{ taille: '42', mesures: { longueur_int: 27, largeur_int: 10 } }]);
  });

  it('écarte les valeurs impossibles : nulles, énormes, en texte, absentes', () => {
    const l = lireGuide(
      reponseIA({
        tailles: [
          { taille: 'S', mesures: { poitrine: 0, epaules: 900, longueur: '70', manche: -4 } },
          { taille: 'M', mesures: { poitrine: 54, epaules: 'abc' } },
        ],
      }),
      'haut',
    );
    expect(l.tailles).toEqual([{ taille: 'M', mesures: { poitrine: 54 } }]);
  });

  it('écarte les lignes sans taille, sans mesure ou en double', () => {
    const l = lireGuide(
      reponseIA({
        tailles: [
          { taille: '  ', mesures: { poitrine: 54 } },
          { taille: 'S', mesures: { poitrine: null } },
          { taille: 'M', mesures: { poitrine: 54 } },
          { taille: 'm', mesures: { poitrine: 60 } },
          'n’importe quoi',
          null,
        ],
      }),
      'haut',
    );
    expect(l.tailles).toEqual([{ taille: 'M', mesures: { poitrine: 54 } }]);
  });

  it('borne le nombre de lignes et la longueur d’une taille', () => {
    const beaucoup = { tailles: Array.from({ length: 40 }, (_, i) => ({ taille: `T${i}`, mesures: { poitrine: 50 + i } })) };
    expect(lireGuide(beaucoup, 'haut').tailles).toHaveLength(20);
    const longue = lireGuide({ tailles: [{ taille: 'x'.repeat(100), mesures: { poitrine: 50 } }] }, 'haut');
    expect(longue.tailles[0].taille).toHaveLength(20);
  });

  it.each([['réponse illisible'], [null], [undefined], [{ tailles: 'non' }], [{}], [{ choices: [] }], [42]])(
    'une réponse inutilisable (%j) donne une liste vide',
    (reponse) => {
      expect(lireGuide(reponse, 'haut')).toEqual({ tailles: [] });
    },
  );

  it('reconnaît les familles', () => {
    expect(['haut', 'bas', 'chaussures'].every(estFamilleGuide)).toBe(true);
    expect(estFamilleGuide('corps')).toBe(false);
    expect(estFamilleGuide('toString')).toBe(false);
    expect(MESURES_GUIDE.chaussures).toHaveLength(2);
  });
});

describe('lireGuideTailles : l’appel à l’IA', () => {
  it('envoie la consigne et l’image, et rien d’autre', async () => {
    const run = vi.fn(async () => reponseIA(GUIDE_HAUT));
    const guide = await lireGuideTailles({ run }, PHOTO, 'haut');
    expect(guide.tailles).toHaveLength(3);
    const entree = JSON.stringify(run.mock.calls[0]);
    expect(entree).toContain('poitrine');
    expect(entree).toContain('data:image/jpeg;base64,');
    expect(entree).toMatch(/pouces/);
  });

  it('signale un échec de l’IA par LectureIndisponible', async () => {
    const signaler = vi.fn();
    await expect(lireGuideTailles({ run: async () => Promise.reject(new Error('panne')) }, PHOTO, 'bas', signaler)).rejects.toBeInstanceOf(
      LectureIndisponible,
    );
    expect(signaler).toHaveBeenCalled();
  });
});

function env(options: { ia?: () => Promise<unknown>; limite?: string; quota?: Record<string, string> } = {}) {
  const quota = magasin(options.quota);
  const { espace } = espaceQuota(quota);
  const run = vi.fn(options.ia ?? (async () => reponseIA(GUIDE_HAUT)));
  const e: Env = {
    RELAY_TOKEN: JETON,
    LIMITEUR: { limit: async () => ({ success: true }) },
    AI: { run },
    PHOTOS: { put: vi.fn(), get: vi.fn(), delete: vi.fn() } as unknown as Env['PHOTOS'],
    QUOTA: quota,
    QUOTAS: espace,
    GUIDES_LIMITE_MOIS: options.limite,
  };
  return { e, run, quota };
}

const envoi = (corps: BodyInit, famille: string | null = 'haut', type = 'image/jpeg', jeton: string | null = JETON) =>
  new Request(`https://relais.exemple.test/v1/guide-tailles${famille ? `?famille=${famille}` : ''}`, {
    method: 'POST',
    headers: { 'content-type': type, ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
    body: corps,
  });

describe('relais : POST /v1/guide-tailles', () => {
  it('refuse sans jeton', async () => {
    const { e, run } = env();
    expect((await relais.fetch(envoi(PHOTO, 'haut', 'image/jpeg', null), e)).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it('refuse une famille absente ou inconnue, avant tout appel à l’IA', async () => {
    const { e, run } = env();
    for (const famille of [null, 'corps', '']) {
      const r = await relais.fetch(envoi(PHOTO, famille), e);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ erreur: 'requete_invalide' });
    }
    expect(run).not.toHaveBeenCalled();
  });

  it('refuse ce qui n’est pas une photo JPEG', async () => {
    const { e, run } = env();
    const r = await relais.fetch(envoi('bonjour', 'haut', 'text/plain'), e);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ erreur: 'photo_refusee' });
    expect(run).not.toHaveBeenCalled();
  });

  it('renvoie le tableau lu, sans rien garder', async () => {
    const { e } = env();
    const r = await relais.fetch(envoi(PHOTO), e);
    expect(r.status).toBe(200);
    const corps = (await r.json()) as { tailles: unknown[] };
    expect(corps.tailles).toHaveLength(3);
    expect(Object.keys(corps)).toEqual(['tailles']);
    const photos = e.PHOTOS as unknown as { put: ReturnType<typeof vi.fn> };
    expect(photos.put).not.toHaveBeenCalled();
  });

  it('un guide illisible donne une liste vide, pas une erreur', async () => {
    const { e } = env({ ia: async () => 'réponse illisible' });
    const r = await relais.fetch(envoi(PHOTO), e);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ tailles: [] });
  });

  it('une panne de l’IA répond lecture_indisponible (502)', async () => {
    const { e } = env({ ia: async () => Promise.reject(new Error('panne')) });
    const r = await relais.fetch(envoi(PHOTO), e);
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ erreur: 'lecture_indisponible' });
  });

  it('s’arrête au seuil mensuel de l’installation, sans appeler l’IA', async () => {
    const { e, run } = env({ limite: '2' });
    expect((await relais.fetch(envoi(PHOTO), e)).status).toBe(200);
    expect((await relais.fetch(envoi(PHOTO), e)).status).toBe(200);
    const r = await relais.fetch(envoi(PHOTO), e);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ erreur: 'guides_atteint' });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('une limite à 0 refuse toute lecture', async () => {
    const { e, run } = env({ limite: '0' });
    expect((await relais.fetch(envoi(PHOTO), e)).status).toBe(429);
    expect(run).not.toHaveBeenCalled();
  });

  it('sans réglage, la limite est de 20 lectures', async () => {
    const { e } = env();
    for (let i = 0; i < 20; i++) expect((await relais.fetch(envoi(PHOTO), e)).status).toBe(200);
    expect((await relais.fetch(envoi(PHOTO), e)).status).toBe(429);
  });

  it('ne touche pas au quota SerpApi', async () => {
    const { e } = env();
    await relais.fetch(envoi(PHOTO), e);
    const r = await relais.fetch(
      new Request('https://relais.exemple.test/v1/quota', { headers: { authorization: `Bearer ${JETON}` } }),
      e,
    );
    expect(await r.json()).toMatchObject({ installation: { utilise: 0 }, global: { utilise: 0 } });
  });

  it('la clé du compteur ne ressemble à aucun identifiant d’installation', () => {
    expect(cleGuide('abc')).toBe('guide:abc');
  });
});
