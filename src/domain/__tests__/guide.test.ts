import { ligneDeLaTaille, lireReponseGuide, saisiesDeLaLigne, tailleNormalisee, type LigneGuide } from '../guide';
import { verifierSaisie } from '../mesures';

// Guide fictif d'une chemise, tel que le relais le renvoie.
const CORPS = {
  tailles: [
    { taille: 'S', mesures: { poitrine: 52, epaules: 44, longueur: 70, manche: 61 } },
    { taille: 'M', mesures: { poitrine: 54.3, epaules: 45.5, longueur: 72 } },
    { taille: 'L', mesures: { poitrine: 57 } },
  ],
};

describe('lireReponseGuide : la réponse du relais', () => {
  it('lit les tailles et leurs mesures, une mesure absente reste absente', () => {
    const r = lireReponseGuide(200, CORPS, 'haut');
    expect(r).toEqual({
      ok: true,
      tailles: [
        { taille: 'S', mesures: { poitrine: 52, epaules: 44, longueur: 70, manche: 61 } },
        { taille: 'M', mesures: { poitrine: 54.3, epaules: 45.5, longueur: 72 } },
        { taille: 'L', mesures: { poitrine: 57 } },
      ],
    });
  });

  it('un tableau vide est un succès : guide illisible', () => {
    expect(lireReponseGuide(200, { tailles: [] }, 'haut')).toEqual({ ok: true, tailles: [] });
  });

  it('ne garde que les mesures de la famille et des valeurs plausibles', () => {
    const r = lireReponseGuide(
      200,
      { tailles: [{ taille: '42', mesures: { longueur_int: 27, largeur_int: 900, poitrine: 50, taille: 40 } }] },
      'chaussures',
    );
    expect(r).toEqual({ ok: true, tailles: [{ taille: '42', mesures: { longueur_int: 27 } }] });
  });

  it('écarte les lignes sans taille, sans mesure, en double ou mal formées', () => {
    const r = lireReponseGuide(
      200,
      {
        tailles: [
          { taille: ' ', mesures: { poitrine: 54 } },
          { taille: 'S', mesures: {} },
          { taille: 'M', mesures: { poitrine: 54 } },
          { taille: 'm', mesures: { poitrine: 60 } },
          { taille: 'L', mesures: null },
          'texte',
          null,
        ],
      },
      'haut',
    );
    expect(r).toEqual({ ok: true, tailles: [{ taille: 'M', mesures: { poitrine: 54 } }] });
  });

  it('garde 20 lignes au plus', () => {
    const beaucoup = { tailles: Array.from({ length: 40 }, (_, i) => ({ taille: `T${i}`, mesures: { poitrine: 50 + i } })) };
    const r = lireReponseGuide(200, beaucoup, 'haut');
    expect(r.ok && r.tailles).toHaveLength(20);
  });

  it.each([
    [null, 'injoignable'],
    [401, 'jeton_absent'],
    [403, 'jeton_refuse'],
    [426, 'mise_a_jour_requise'],
    [400, 'photo_refusee'],
    [502, 'indisponible'],
    [500, 'indisponible'],
  ])('statut %s : %s', (statut, raison) => {
    expect(lireReponseGuide(statut, { erreur: 'lecture_indisponible' }, 'haut')).toEqual({ ok: false, raison });
  });

  it('429 : limite de guides du mois, ou trop de demandes en une minute', () => {
    expect(lireReponseGuide(429, { erreur: 'guides_atteint' }, 'haut')).toEqual({ ok: false, raison: 'guides_atteint' });
    expect(lireReponseGuide(429, { erreur: 'limite' }, 'haut')).toEqual({ ok: false, raison: 'limite' });
    expect(lireReponseGuide(429, null, 'haut')).toEqual({ ok: false, raison: 'limite' });
  });

  it('un corps inattendu est « indisponible »', () => {
    expect(lireReponseGuide(200, null, 'haut')).toEqual({ ok: false, raison: 'indisponible' });
    expect(lireReponseGuide(200, { tailles: 'non' }, 'haut')).toEqual({ ok: false, raison: 'indisponible' });
    expect(lireReponseGuide(200, 'texte', 'haut')).toEqual({ ok: false, raison: 'indisponible' });
  });
});

describe('ligneDeLaTaille : la ligne de la taille de la pièce', () => {
  const tailles: LigneGuide[] = [
    { taille: 'S', mesures: { poitrine: 52 } },
    { taille: 'M', mesures: { poitrine: 54 } },
    { taille: 'EU 42', mesures: { poitrine: 58 } },
  ];

  it.each([['M'], ['m'], [' Taille M '], ['Size M']])('« %s » trouve M', (t) => {
    expect(ligneDeLaTaille(tailles, t)?.taille).toBe('M');
  });

  it('retrouve « 42 » dans « EU 42 »', () => {
    expect(ligneDeLaTaille(tailles, '42')?.taille).toBe('EU 42');
  });

  it('ne choisit rien si la taille est absente, vide ou pas dans le tableau', () => {
    expect(ligneDeLaTaille(tailles, null)).toBeNull();
    expect(ligneDeLaTaille(tailles, '  ')).toBeNull();
    expect(ligneDeLaTaille(tailles, 'XXL')).toBeNull();
  });

  it('ne choisit rien si deux lignes ont la même taille', () => {
    const doubles: LigneGuide[] = [
      { taille: 'EU 42', mesures: { poitrine: 58 } },
      { taille: 'FR 42', mesures: { poitrine: 59 } },
    ];
    expect(ligneDeLaTaille(doubles, '42')).toBeNull();
  });

  it('écrit les tailles de façon comparable', () => {
    expect(tailleNormalisee('Taille M')).toBe('m');
    expect(tailleNormalisee('9,5 UK')).toBe('9.5uk');
    expect(tailleNormalisee('  ')).toBeNull();
  });
});

describe('saisiesDeLaLigne : les champs proposés', () => {
  it('écrit les mesures avec la virgule, arrondies au demi-centimètre', () => {
    expect(saisiesDeLaLigne('haut', { taille: 'M', mesures: { poitrine: 54.3, epaules: 45.5, longueur: 72.8 } })).toEqual({
      poitrine: '54,5',
      epaules: '45,5',
      longueur: '73',
      manche: '',
    });
  });

  it('une mesure que le guide ne donne pas redevient vide : à compléter', () => {
    expect(saisiesDeLaLigne('bas', { taille: '40', mesures: { taille: 40 } })).toEqual({
      taille: '40',
      entrejambe: '',
      cuisse: '',
      bas_jambe: '',
    });
  });

  it('donne toujours des champs que la saisie accepte', () => {
    const saisies = saisiesDeLaLigne('haut', { taille: 'M', mesures: { poitrine: 54.3, epaules: 45.74, longueur: 199.9, manche: 1.2 } });
    expect(verifierSaisie('haut', saisies).ok).toBe(true);
  });
});
