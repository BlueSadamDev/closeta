import {
  arrondirCadre,
  cadreInitial,
  deplacerCadre,
  echelleAffichage,
  estPortrait34,
  largeurMinimale,
  tailleSortie,
  tirerCoin,
  type Cadre,
} from '../recadrage';

const paysage = { largeur: 1600, hauteur: 1200 };
const portrait = { largeur: 900, hauteur: 1600 };
const vestiaire = { largeur: 1200, hauteur: 1600 };

const dansLaPhoto = (c: Cadre, image: { largeur: number; hauteur: number }) =>
  c.x >= 0 && c.y >= 0 && c.x + c.largeur <= image.largeur + 1e-9 && c.y + c.hauteur <= image.hauteur + 1e-9;

describe('cadreInitial', () => {
  it('prend toute la photo en format libre', () => {
    expect(cadreInitial(paysage, 'libre')).toEqual({ x: 0, y: 0, largeur: 1600, hauteur: 1200 });
  });

  it('prend le plus grand portrait 3:4 centré', () => {
    expect(cadreInitial(paysage, '3:4')).toEqual({ x: 350, y: 0, largeur: 900, hauteur: 1200 });
    // Photo plus étroite que 3:4 : toute la largeur, centré en hauteur.
    expect(cadreInitial(portrait, '3:4')).toEqual({ x: 0, y: 200, largeur: 900, hauteur: 1200 });
  });
});

describe('deplacerCadre', () => {
  const cadre = { x: 100, y: 100, largeur: 600, hauteur: 800 };

  it('déplace le cadre', () => {
    expect(deplacerCadre(cadre, 50, -40, paysage)).toEqual({ ...cadre, x: 150, y: 60 });
  });

  it('ne laisse jamais le cadre sortir de la photo', () => {
    expect(deplacerCadre(cadre, -500, -500, paysage)).toEqual({ ...cadre, x: 0, y: 0 });
    expect(deplacerCadre(cadre, 5000, 5000, paysage)).toEqual({ ...cadre, x: 1000, y: 400 });
  });
});

describe('tirerCoin', () => {
  const cadre = { x: 400, y: 200, largeur: 600, hauteur: 800 };

  it('agrandit en libre en gardant le coin opposé', () => {
    const c = tirerCoin(cadre, 'bd', 100, 50, paysage, 'libre', 120);
    expect(c).toEqual({ x: 400, y: 200, largeur: 700, hauteur: 850 });
    const h = tirerCoin(cadre, 'hg', -100, -50, paysage, 'libre', 120);
    expect(h).toEqual({ x: 300, y: 150, largeur: 700, hauteur: 850 });
  });

  it('garde le cadre dans la photo', () => {
    const c = tirerCoin(cadre, 'bd', 5000, 5000, paysage, 'libre', 120);
    expect(c).toEqual({ x: 400, y: 200, largeur: 1200, hauteur: 1000 });
    expect(dansLaPhoto(c, paysage)).toBe(true);
  });

  it('respecte la taille minimale, même si on croise le coin opposé', () => {
    const c = tirerCoin(cadre, 'bd', -2000, -2000, paysage, 'libre', 120);
    expect(c).toEqual({ x: 400, y: 200, largeur: 120, hauteur: 120 });
    const h = tirerCoin(cadre, 'hg', 2000, 2000, paysage, 'libre', 120);
    expect(h).toEqual({ x: 880, y: 880, largeur: 120, hauteur: 120 });
  });

  it('garde la proportion 3:4 et reste dans la photo', () => {
    const c = tirerCoin(cadre, 'bd', 90, 10, paysage, '3:4', 120);
    expect(c.largeur / c.hauteur).toBeCloseTo(0.75);
    expect(c.largeur).toBe(690);
    expect({ x: c.x, y: c.y }).toEqual({ x: 400, y: 200 });
    const grand = tirerCoin(cadre, 'bd', 5000, 5000, paysage, '3:4', 120);
    expect(grand.largeur / grand.hauteur).toBeCloseTo(0.75);
    expect(grand.hauteur).toBe(1000);
    expect(dansLaPhoto(grand, paysage)).toBe(true);
    const haut = tirerCoin(cadre, 'hg', -5000, -5000, paysage, '3:4', 120);
    expect(haut.largeur / haut.hauteur).toBeCloseTo(0.75);
    expect(dansLaPhoto(haut, paysage)).toBe(true);
    expect(haut.x + haut.largeur).toBe(1000);
    expect(haut.y + haut.hauteur).toBe(1000);
  });

  it('garde la taille minimale en 3:4', () => {
    const c = tirerCoin(cadre, 'bd', -2000, -2000, paysage, '3:4', 120);
    expect(c.largeur).toBe(120);
    expect(c.hauteur).toBe(160);
  });
});

describe('largeurMinimale', () => {
  it('ne dépasse jamais ce que la photo permet', () => {
    expect(largeurMinimale(paysage, 'libre', 120)).toBe(120);
    expect(largeurMinimale({ largeur: 80, hauteur: 300 }, 'libre', 120)).toBe(80);
    expect(largeurMinimale({ largeur: 300, hauteur: 100 }, '3:4', 120)).toBe(75);
  });
});

describe('arrondirCadre', () => {
  it('donne des pixels entiers dans la photo', () => {
    expect(arrondirCadre({ x: 10.4, y: 0.6, largeur: 599.6, hauteur: 799.5 }, paysage)).toEqual({
      x: 10,
      y: 1,
      largeur: 600,
      hauteur: 800,
    });
    expect(arrondirCadre({ x: 1000.2, y: 400.4, largeur: 600, hauteur: 800 }, paysage)).toEqual({
      x: 1000,
      y: 400,
      largeur: 600,
      hauteur: 800,
    });
    expect(arrondirCadre({ x: -3, y: 0, largeur: 1700, hauteur: 1300 }, paysage)).toEqual({
      x: 0,
      y: 0,
      largeur: 1600,
      hauteur: 1200,
    });
  });
});

describe('tailleSortie', () => {
  it('met le format 3:4 à la taille des photos du Vestiaire', () => {
    expect(tailleSortie({ x: 0, y: 0, largeur: 600, hauteur: 800 }, '3:4', vestiaire, 1024)).toEqual(vestiaire);
  });

  it('garde la taille du cadre libre, réduite au plus grand côté permis', () => {
    expect(tailleSortie({ x: 0, y: 0, largeur: 800, hauteur: 500 }, 'libre', vestiaire, 1024)).toEqual({ largeur: 800, hauteur: 500 });
    expect(tailleSortie({ x: 0, y: 0, largeur: 2048, hauteur: 1000 }, 'libre', vestiaire, 1024)).toEqual({ largeur: 1024, hauteur: 500 });
    expect(tailleSortie({ x: 0, y: 0, largeur: 1000, hauteur: 2048 }, 'libre', vestiaire, 1024)).toEqual({ largeur: 500, hauteur: 1024 });
  });
});

describe('echelleAffichage', () => {
  it('fait tenir la photo entière dans la zone', () => {
    expect(echelleAffichage(paysage, { largeur: 400, hauteur: 600 })).toBe(0.25);
    expect(echelleAffichage(portrait, { largeur: 400, hauteur: 400 })).toBe(0.25);
  });

  it('renvoie 0 pour une taille inutilisable', () => {
    expect(echelleAffichage({ largeur: 0, hauteur: 100 }, { largeur: 400, hauteur: 400 })).toBe(0);
  });
});

describe('estPortrait34', () => {
  it('reconnaît une photo déjà en portrait 3:4', () => {
    expect(estPortrait34({ largeur: 1200, hauteur: 1600 })).toBe(true);
    expect(estPortrait34({ largeur: 601, hauteur: 800 })).toBe(true);
  });

  it('refuse les autres formats et les tailles inutilisables', () => {
    expect(estPortrait34({ largeur: 1024, hauteur: 1024 })).toBe(false);
    expect(estPortrait34({ largeur: 1600, hauteur: 1200 })).toBe(false);
    expect(estPortrait34({ largeur: 0, hauteur: 800 })).toBe(false);
  });
});
