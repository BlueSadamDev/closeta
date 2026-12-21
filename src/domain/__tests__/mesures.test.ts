import {
  cleCategorie,
  familleDe,
  formaterMesure,
  lireMesure,
  mesuresDeLaFamille,
  MESURES_PAR_FAMILLE,
  saisieDeMesure,
  verifierSaisie,
} from '../mesures';
import { CATEGORIES } from '../article';

describe('familleDe : la famille de mesures d’une pièce', () => {
  it.each(['Haut', 'Chemise', 'Pull', 'Maille', 'Veste', 'Manteau'])('« %s » est un haut', (c) => {
    expect(familleDe('vetement', c)).toBe('haut');
  });

  it.each(['Pantalon', 'Jean'])('« %s » est un bas', (c) => {
    expect(familleDe('vetement', c)).toBe('bas');
  });

  it('toutes les chaussures de la liste forment une famille', () => {
    for (const c of CATEGORIES.chaussures) expect(familleDe('chaussures', c)).toBe('chaussures');
  });

  it('chaque catégorie proposée a une famille', () => {
    for (const type of ['vetement', 'chaussures'] as const) {
      for (const c of CATEGORIES[type]) expect(familleDe(type, c)).not.toBeNull();
    }
  });

  it('ignore la casse et les espaces autour', () => {
    expect(familleDe('vetement', '  JEAN ')).toBe('bas');
  });

  it('une catégorie absente, vide ou saisie librement n’a pas de famille', () => {
    expect(familleDe('vetement', null)).toBeNull();
    expect(familleDe('vetement', '  ')).toBeNull();
    expect(familleDe('vetement', 'Cape')).toBeNull();
  });

  it('une catégorie de chaussures sur un vêtement (ou l’inverse) n’en a pas', () => {
    expect(familleDe('vetement', 'Baskets')).toBeNull();
    expect(familleDe('chaussures', 'Jean')).toBeNull();
  });
});

describe('cleCategorie', () => {
  it('met en minuscules sans espaces autour ; vide donne null', () => {
    expect(cleCategorie('  Veste ')).toBe('veste');
    expect(cleCategorie('')).toBeNull();
    expect(cleCategorie(null)).toBeNull();
  });
});

describe('lireMesure : une mesure saisie', () => {
  it.each([
    ['52', 52],
    ['52,5', 52.5],
    ['52.5', 52.5],
    [' 52 cm ', 52],
    ['1', 1],
    ['200', 200],
  ])('« %s » donne %s', (saisie, valeur) => {
    expect(lireMesure(saisie)).toEqual({ ok: true, valeur });
  });

  it.each(['', 'abc', '0', '0,5', '200,5', '-3', '52,3', '52,25', '5 2', '1e2', '52,'])('« %s » est refusée', (saisie) => {
    expect(lireMesure(saisie)).toEqual({ ok: false });
  });
});

describe('verifierSaisie : les mesures saisies pour une famille', () => {
  it('garde les mesures remplies et laisse les vides inconnues', () => {
    expect(verifierSaisie('haut', { poitrine: '54', epaules: '', longueur: '72,5' })).toEqual({
      ok: true,
      mesures: { poitrine: 54, longueur: 72.5 },
    });
  });

  it('accepte une saisie entièrement vide : aucune mesure connue', () => {
    expect(verifierSaisie('chaussures', {})).toEqual({ ok: true, mesures: {} });
  });

  it('signale chaque champ mal rempli et n’enregistre rien', () => {
    expect(verifierSaisie('bas', { taille: '39', entrejambe: 'long', cuisse: '0' })).toEqual({
      ok: false,
      invalides: ['entrejambe', 'cuisse'],
    });
  });

  it('ignore les champs qui ne sont pas de la famille', () => {
    expect(verifierSaisie('chaussures', { longueur_int: '27', poitrine: 'abc' })).toEqual({
      ok: true,
      mesures: { longueur_int: 27 },
    });
  });
});

describe('mesuresDeLaFamille', () => {
  it('ne garde que les mesures de la famille', () => {
    expect(mesuresDeLaFamille('haut', { poitrine: 54, taille: 40 })).toEqual({ poitrine: 54 });
  });

  it('chaque famille a ses mesures, sans doublon entre familles', () => {
    const toutes = Object.values(MESURES_PAR_FAMILLE).flat();
    expect(new Set(toutes).size).toBe(toutes.length);
    expect(MESURES_PAR_FAMILLE.chaussures).toHaveLength(2);
  });
});

describe('écriture d’une mesure', () => {
  it('utilise la virgule française et l’espace insécable avant « cm »', () => {
    expect(saisieDeMesure(52.5)).toBe('52,5');
    expect(saisieDeMesure(undefined)).toBe('');
    expect(formaterMesure(54)).toBe('54\u00a0cm');
  });
});
