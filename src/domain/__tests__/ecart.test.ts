import { comparer, SENS_DE_MESURE } from '../ecart';
import { TOUTES_LES_MESURES } from '../mesures';

// Mesures fictives d'une chemise de référence.
const REF = { poitrine: 54, epaules: 45, longueur: 72, manche: 62 };

describe('comparer : écart par mesure', () => {
  it('donne l’écart en cm, plus ample ou plus étroit, plus long ou plus court', () => {
    const c = comparer('haut', { poitrine: 57, epaules: 44, longueur: 74.5, manche: 60 }, REF);
    expect(c.lignes).toEqual([
      { nom: 'poitrine', sens: 'largeur', etat: 'plus', cm: 3 },
      { nom: 'epaules', sens: 'largeur', etat: 'moins', cm: 1 },
      { nom: 'longueur', sens: 'longueur', etat: 'plus', cm: 2.5 },
      { nom: 'manche', sens: 'longueur', etat: 'moins', cm: 2 },
    ]);
  });

  it('dit « identique » sous 1 cm, mais pas à 1 cm pile', () => {
    const c = comparer('haut', { poitrine: 54.5, epaules: 46, longueur: 71.5, manche: 62 }, REF);
    expect(c.lignes.map((l) => l.etat)).toEqual(['identique', 'plus', 'identique', 'identique']);
  });

  it('laisse « à compléter » une mesure absente d’un côté ou de l’autre, sans écart', () => {
    const c = comparer('haut', { poitrine: 57, manche: 60 }, { poitrine: 54, epaules: 45, longueur: 72 });
    expect(c.lignes.map((l) => [l.nom, l.etat])).toEqual([
      ['poitrine', 'plus'],
      ['epaules', 'a_completer'],
      ['longueur', 'a_completer'],
      ['manche', 'a_completer'],
    ]);
  });

  it('compare chaque famille avec ses propres mesures', () => {
    const bas = comparer('bas', { taille: 41, entrejambe: 80 }, { taille: 40, entrejambe: 80, cuisse: 30 });
    expect(bas.lignes.map((l) => l.nom)).toEqual(['taille', 'entrejambe', 'cuisse', 'bas_jambe']);
    const chaussures = comparer('chaussures', { longueur_int: 27.5, largeur_int: 10 }, { longueur_int: 27, largeur_int: 10 });
    expect(chaussures.lignes.map((l) => [l.nom, l.etat])).toEqual([
      ['longueur_int', 'identique'],
      ['largeur_int', 'identique'],
    ]);
  });

  it('chaque mesure est une largeur ou une longueur', () => {
    for (const nom of TOUTES_LES_MESURES) expect(['largeur', 'longueur']).toContain(SENS_DE_MESURE[nom]);
  });
});

describe('comparer : phrase de synthèse', () => {
  it('plus ample quand les largeurs connues sont plus grandes (ou identiques)', () => {
    expect(comparer('haut', { poitrine: 57, epaules: 45 }, REF).synthese).toBe('plus_ample');
  });

  it('plus étroit quand les largeurs connues sont plus petites', () => {
    expect(comparer('haut', { poitrine: 50, epaules: 41 }, REF).synthese).toBe('plus_etroit');
  });

  it('identique quand tout est identique', () => {
    expect(comparer('haut', { poitrine: 54, epaules: 45.5 }, REF).synthese).toBe('identique');
  });

  it('coupe différente quand les largeurs vont dans des sens opposés', () => {
    expect(comparer('haut', { poitrine: 58, epaules: 42 }, REF).synthese).toBe('differente');
  });

  it('une longueur ne change pas la synthèse de largeur', () => {
    expect(comparer('haut', { poitrine: 54, epaules: 45, longueur: 80, manche: 70 }, REF).synthese).toBe('identique');
  });

  it('trop peu de mesures : moins de 2 comparables', () => {
    expect(comparer('haut', { poitrine: 57 }, REF).synthese).toBe('insuffisant');
    expect(comparer('haut', {}, REF).synthese).toBe('insuffisant');
    expect(comparer('haut', { poitrine: 57, epaules: 44 }, { poitrine: 54 }).synthese).toBe('insuffisant');
  });

  it('sans largeur comparable, pas de phrase', () => {
    expect(comparer('haut', { longueur: 75, manche: 60 }, REF).synthese).toBeNull();
  });
});
