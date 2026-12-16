import type { BrouillonEnregistre, ContenuBrouillon } from '@/domain/brouillon';
import { articleFictif } from '@/domain/__fixtures__/articles';
import { BROUILLON_VIDE } from '@/domain/validation';

import { enregistrerArticle } from '../articles';
import { effacerBrouillon, enregistrerBrouillon, lireBrouillons, purgerBrouillons } from '../brouillons';
import { migrer } from '../migrate';
import { remplacerTout } from '../sauvegarde';
import { baseDeTest } from '../__fixtures__/baseDeTest';

const CONTENU: ContenuBrouillon = {
  champs: { ...BROUILLON_VIDE, nom: 'Veste fictive', type: 'vetement' },
  origine: 'manuel',
  lien: null,
  lectureFaite: true,
  annonce: null,
  manquants: [],
  imageSource: null,
  maPhoto: 'b1-1.jpg',
  maPhotoHabillee: null,
  imageRecadree: null,
  photoGardee: 'maPhoto',
  habillage: 'habillee',
  disponibilite: 'inconnue',
  historique: null,
  alternativeDe: null,
  estAlternative: false,
};

const brouillon = (id: string, majLe: string, destination: BrouillonEnregistre['destination'] = 'wishlist'): BrouillonEnregistre => ({
  id,
  creeLe: majLe,
  majLe,
  destination,
  contenu: CONTENU,
});

async function basePrete() {
  const db = baseDeTest();
  await migrer(db);
  return db;
}

describe('brouillons en base', () => {
  it('enregistre, relit (plus récent d’abord), remplace et efface', async () => {
    const db = await basePrete();
    await enregistrerBrouillon(db, brouillon('a', '2026-12-10T10:00:00.000Z'));
    await enregistrerBrouillon(db, brouillon('b', '2026-12-15T10:00:00.000Z', 'vestiaire'));
    expect((await lireBrouillons(db)).map((b) => b.id)).toEqual(['b', 'a']);

    await enregistrerBrouillon(db, { ...brouillon('a', '2026-12-16T10:00:00.000Z'), contenu: { ...CONTENU, champs: { ...CONTENU.champs, nom: 'Autre nom' } } });
    const lus = await lireBrouillons(db);
    expect(lus.map((b) => b.id)).toEqual(['a', 'b']);
    expect(lus[0].contenu.champs.nom).toBe('Autre nom');
    expect(lus[1]).toEqual(brouillon('b', '2026-12-15T10:00:00.000Z', 'vestiaire'));

    await effacerBrouillon(db, 'a');
    expect((await lireBrouillons(db)).map((b) => b.id)).toEqual(['b']);
  });

  it('efface un brouillon illisible à la relecture', async () => {
    const db = await basePrete();
    await db.runAsync("INSERT INTO brouillon VALUES ('x', '2026-12-16', '2026-12-16', 'wishlist', 'abîmé')", []);
    expect(await lireBrouillons(db)).toEqual([]);
    expect(await db.getAllAsync('SELECT * FROM brouillon', [])).toEqual([]);
  });

  it('purge ceux de plus de 30 jours et garde les 10 plus récents', async () => {
    const db = await basePrete();
    const maintenant = new Date('2026-12-16T12:00:00.000Z');
    const jour = (n: number) => new Date(maintenant.getTime() - n * 24 * 3600_000).toISOString();
    for (let i = 0; i < 12; i++) await enregistrerBrouillon(db, brouillon(`b${i}`, jour(i)));
    await enregistrerBrouillon(db, brouillon('vieux', jour(40)));
    const gardes = await purgerBrouillons(db, maintenant);
    expect(gardes.map((b) => b.id)).toEqual(Array.from({ length: 10 }, (_, i) => `b${i}`));
    expect((await lireBrouillons(db)).length).toBe(10);
  });

  it('une restauration efface aussi les brouillons', async () => {
    const db = await basePrete();
    await enregistrerBrouillon(db, brouillon('a', '2026-12-10T10:00:00.000Z'));
    await enregistrerArticle(db, articleFictif({ id: 'w' }));
    await remplacerTout(db, [articleFictif({ id: 'r' })], []);
    expect(await lireBrouillons(db)).toEqual([]);
  });
});
