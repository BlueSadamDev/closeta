import {
  anciennete,
  brouillonsAEffacer,
  estCommence,
  lireContenu,
  photosDuBrouillon,
  titreBrouillon,
  trierBrouillons,
  type BrouillonEnregistre,
  type ContenuBrouillon,
} from '../brouillon';
import { BROUILLON_VIDE } from '../validation';

/** Contenu fictif : un ajout vide. */
const VIDE: ContenuBrouillon = {
  champs: BROUILLON_VIDE,
  origine: 'manuel',
  lien: null,
  lectureFaite: true,
  annonce: null,
  manquants: [],
  imageSource: null,
  maPhoto: null,
  maPhotoHabillee: null,
  imageRecadree: null,
  photoGardee: 'maPhoto',
  habillage: 'habillee',
  disponibilite: 'inconnue',
  historique: null,
  alternativeDe: null,
  estAlternative: false,
};

/** Contenu fictif : un ajout par lien, avec une photo et un prix le plus bas. */
const PAR_LIEN: ContenuBrouillon = {
  ...VIDE,
  champs: { ...BROUILLON_VIDE, nom: 'Pull fictif', marque: 'Maison Test', type: 'vetement', prix: '79,90' },
  origine: 'lien',
  lien: 'https://boutique.example/pull-fictif',
  annonce: 'Fiche remplie depuis la page.',
  manquants: ['prix'],
  imageSource: 'https://boutique.example/pull.jpg',
  maPhoto: 'b1-photo-1.jpg',
  photoGardee: 'boutique',
  disponibilite: 'en_stock',
  historique: { prixMin: 69, date: '2026-10-02T00:00:00.000Z' },
};

describe('estCommence', () => {
  it('un ajout vide n’est pas commencé', () => {
    expect(estCommence(VIDE)).toBe(false);
    expect(estCommence({ ...VIDE, champs: { ...BROUILLON_VIDE, nom: '   ' } })).toBe(false);
  });

  it('un lien, une photo ou un champ rempli suffisent', () => {
    expect(estCommence({ ...VIDE, lien: 'https://boutique.example/a' })).toBe(true);
    expect(estCommence({ ...VIDE, maPhoto: 'b1-photo.jpg' })).toBe(true);
    expect(estCommence({ ...VIDE, champs: { ...BROUILLON_VIDE, notes: 'à essayer' } })).toBe(true);
    expect(estCommence({ ...VIDE, champs: { ...BROUILLON_VIDE, type: 'chaussures' } })).toBe(true);
  });

  it('la priorité seule ne compte pas (elle a une valeur par défaut)', () => {
    expect(estCommence({ ...VIDE, champs: { ...BROUILLON_VIDE, priorite: 'forte' } })).toBe(false);
  });
});

describe('lireContenu', () => {
  it('relit un contenu enregistré à l’identique', () => {
    expect(lireContenu(JSON.stringify(PAR_LIEN))).toEqual(PAR_LIEN);
    expect(lireContenu(JSON.stringify(VIDE))).toEqual(VIDE);
  });

  it('refuse un contenu illisible ou incomplet', () => {
    expect(lireContenu('pas du JSON')).toBeNull();
    expect(lireContenu('[]')).toBeNull();
    const { champs: _champs, ...sansChamps } = PAR_LIEN;
    expect(lireContenu(JSON.stringify(sansChamps))).toBeNull();
    expect(lireContenu(JSON.stringify({ ...PAR_LIEN, origine: 'autre' }))).toBeNull();
    expect(lireContenu(JSON.stringify({ ...PAR_LIEN, champs: { ...PAR_LIEN.champs, priorite: 'urgente' } }))).toBeNull();
    expect(lireContenu(JSON.stringify({ ...PAR_LIEN, manquants: ['taille'] }))).toBeNull();
    expect(lireContenu(JSON.stringify({ ...PAR_LIEN, historique: { prixMin: -3, date: 'x' } }))).toBeNull();
  });

  it('refuse une photo qui sort du dossier des brouillons', () => {
    expect(lireContenu(JSON.stringify({ ...PAR_LIEN, maPhoto: '../images/a.jpg' }))).toBeNull();
    expect(lireContenu(JSON.stringify({ ...PAR_LIEN, maPhoto: '/data/a.jpg' }))).toBeNull();
  });
});

describe('photosDuBrouillon', () => {
  it('liste les photos présentes', () => {
    expect(photosDuBrouillon(PAR_LIEN)).toEqual(['b1-photo-1.jpg']);
    expect(photosDuBrouillon({ ...VIDE, maPhoto: 'a.jpg', maPhotoHabillee: 'b.jpg', imageRecadree: 'c.jpg' })).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
    ]);
  });
});

describe('brouillonsAEffacer', () => {
  const maintenant = new Date('2026-12-16T12:00:00.000Z');
  const jour = (n: number) => new Date(maintenant.getTime() - n * 24 * 3600_000).toISOString();

  it('efface ceux de plus de 30 jours', () => {
    const liste = [
      { id: 'a', majLe: jour(1) },
      { id: 'b', majLe: jour(31) },
      { id: 'c', majLe: jour(29) },
    ];
    expect(brouillonsAEffacer(liste, maintenant, 10, 30)).toEqual(['b']);
  });

  it('garde les 10 plus récents', () => {
    const liste = Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, majLe: jour(i) }));
    expect(brouillonsAEffacer(liste, maintenant, 10, 30)).toEqual(['b10', 'b11']);
  });

  it('efface une date illisible', () => {
    expect(brouillonsAEffacer([{ id: 'x', majLe: 'n’importe quoi' }], maintenant, 10, 30)).toEqual(['x']);
  });
});

describe('trierBrouillons', () => {
  it('met le plus récent d’abord', () => {
    const b = (id: string, majLe: string): BrouillonEnregistre => ({ id, creeLe: majLe, majLe, destination: 'wishlist', contenu: VIDE });
    const tries = trierBrouillons([b('ancien', '2026-12-01T10:00:00.000Z'), b('recent', '2026-12-15T10:00:00.000Z')]);
    expect(tries.map((x) => x.id)).toEqual(['recent', 'ancien']);
  });
});

describe('titreBrouillon', () => {
  it('prend le nom, sinon la marque, sinon le site du lien', () => {
    expect(titreBrouillon(PAR_LIEN)).toBe('Pull fictif');
    expect(titreBrouillon({ ...PAR_LIEN, champs: { ...PAR_LIEN.champs, nom: '' } })).toBe('Maison Test');
    expect(titreBrouillon({ ...PAR_LIEN, champs: BROUILLON_VIDE })).toBe('boutique.example');
    expect(titreBrouillon({ ...VIDE, champs: { ...BROUILLON_VIDE, urlBoutique: 'https://www.exemple.test/a' } })).toBe('exemple.test');
  });

  it('renvoie null quand il n’y a rien à afficher', () => {
    expect(titreBrouillon({ ...VIDE, maPhoto: 'a.jpg' })).toBeNull();
  });
});

describe('anciennete', () => {
  const maintenant = new Date('2026-12-16T12:00:00.000Z');
  const ilYa = (ms: number) => new Date(maintenant.getTime() - ms).toISOString();

  it('compte en minutes, heures puis jours', () => {
    expect(anciennete(ilYa(20_000), maintenant)).toEqual({ unite: 'instant', n: 0 });
    expect(anciennete(ilYa(5 * 60_000), maintenant)).toEqual({ unite: 'minutes', n: 5 });
    expect(anciennete(ilYa(2 * 3600_000 + 1), maintenant)).toEqual({ unite: 'heures', n: 2 });
    expect(anciennete(ilYa(3 * 24 * 3600_000), maintenant)).toEqual({ unite: 'jours', n: 3 });
  });

  it('traite une date illisible ou à venir comme « à l’instant »', () => {
    expect(anciennete('x', maintenant)).toEqual({ unite: 'instant', n: 0 });
    expect(anciennete(ilYa(-60_000), maintenant)).toEqual({ unite: 'instant', n: 0 });
  });
});
