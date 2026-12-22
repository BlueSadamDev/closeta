import { articleFictif } from '@/domain/__fixtures__/articles';

import { enregistrerArticle, supprimerArticle } from '../articles';
import {
  definirReference,
  enregistrerMesures,
  lireMesures,
  lireReference,
  lireReferences,
  referenceDeLaPiece,
  retirerReference,
} from '../mesures';
import { migrer } from '../migrate';
import { lireTout, remplacerTout } from '../sauvegarde';
import { baseDeTest } from '../__fixtures__/baseDeTest';

const MAINTENANT = new Date('2026-12-21T10:00:00.000Z');

async function basePrete() {
  const db = baseDeTest();
  await migrer(db);
  await enregistrerArticle(db, articleFictif({ id: 'j1', categorie: 'Jean', statut: 'achete' }));
  await enregistrerArticle(db, articleFictif({ id: 'j2', categorie: 'Jean', statut: 'achete' }));
  await enregistrerArticle(db, articleFictif({ id: 'v1', categorie: 'Veste', statut: 'achete' }));
  return db;
}

describe('mesures en base', () => {
  it('enregistrent et relisent les mesures d’une pièce ; une absente reste inconnue', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39, entrejambe: 79.5 });
    expect(await lireMesures(db, 'j1')).toEqual({ taille: 39, entrejambe: 79.5 });
    expect(await lireMesures(db, 'j2')).toEqual({});
  });

  it('remplacent les anciennes mesures : une mesure effacée devient inconnue', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39, entrejambe: 79.5 });
    await enregistrerMesures(db, 'j1', { taille: 40 });
    expect(await lireMesures(db, 'j1')).toEqual({ taille: 40 });
  });

  it('ignorent une ligne invalide à la lecture', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39 });
    db.brute.exec("INSERT INTO mesure (article_id, nom, valeur) VALUES ('j1', 'cuisse', 500)");
    expect(await lireMesures(db, 'j1')).toEqual({ taille: 39 });
  });

  it('refusent en base un nom inconnu ou une valeur nulle', async () => {
    const db = await basePrete();
    expect(() => db.brute.exec("INSERT INTO mesure VALUES ('j1', 'tour_de_tete', 50)")).toThrow();
    expect(() => db.brute.exec("INSERT INTO mesure VALUES ('j1', 'taille', 0)")).toThrow();
  });
});

describe('mesures d’une pièce de la Wishlist', () => {
  it('passent avec la pièce quand elle est achetée', async () => {
    const db = await basePrete();
    await enregistrerArticle(db, articleFictif({ id: 'w1', categorie: 'Jean', statut: 'souhaite' }));
    await enregistrerMesures(db, 'w1', { taille: 40, cuisse: 31 });
    await enregistrerArticle(db, articleFictif({ id: 'w1', categorie: 'Jean', statut: 'achete' }));
    expect(await lireMesures(db, 'w1')).toEqual({ taille: 40, cuisse: 31 });
    expect(await lireReferences(db)).toEqual([]);
  });
});

describe('références en base', () => {
  it('une seule référence par catégorie : la nouvelle remplace l’ancienne', async () => {
    const db = await basePrete();
    await definirReference(db, 'jean', 'j1', MAINTENANT);
    await definirReference(db, 'jean', 'j2', MAINTENANT);
    expect(await lireReferences(db)).toEqual([{ categorie: 'jean', articleId: 'j2', date: MAINTENANT.toISOString() }]);
    expect(await lireReference(db, 'jean')).toMatchObject({ articleId: 'j2' });
    expect(await referenceDeLaPiece(db, 'j1')).toBeNull();
  });

  it('retirer la référence ne touche ni à la pièce ni à ses mesures', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39 });
    await definirReference(db, 'jean', 'j1', MAINTENANT);
    await retirerReference(db, 'jean');
    expect(await lireReferences(db)).toEqual([]);
    expect(await lireMesures(db, 'j1')).toEqual({ taille: 39 });
    expect(db.brute.prepare('SELECT COUNT(*) AS n FROM article').get()).toEqual({ n: 3 });
  });

  it('supprimer la pièce supprime ses mesures et sa référence, pas celles des autres', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39 });
    await enregistrerMesures(db, 'v1', { poitrine: 55 });
    await definirReference(db, 'jean', 'j1', MAINTENANT);
    await definirReference(db, 'veste', 'v1', MAINTENANT);
    await supprimerArticle(db, 'j1');
    expect(await lireMesures(db, 'j1')).toEqual({});
    expect(await lireReferences(db)).toEqual([{ categorie: 'veste', articleId: 'v1', date: MAINTENANT.toISOString() }]);
    expect(await lireMesures(db, 'v1')).toEqual({ poitrine: 55 });
  });

  it('remettre la pièce dans la Wishlist retire sa référence mais garde ses mesures', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39 });
    await definirReference(db, 'jean', 'j1', MAINTENANT);
    await enregistrerArticle(db, articleFictif({ id: 'j1', categorie: 'Jean', statut: 'souhaite' }));
    expect(await lireReferences(db)).toEqual([]);
    expect(await lireMesures(db, 'j1')).toEqual({ taille: 39 });
  });

  it('changer la catégorie de la pièce retire sa référence ; modifier un autre champ la garde', async () => {
    const db = await basePrete();
    await definirReference(db, 'jean', 'j1', MAINTENANT);
    await enregistrerArticle(db, articleFictif({ id: 'j1', categorie: ' JEAN ', statut: 'achete', nom: 'Autre nom' }));
    expect(await lireReferences(db)).toHaveLength(1);
    await enregistrerArticle(db, articleFictif({ id: 'j1', categorie: 'Pantalon', statut: 'achete' }));
    expect(await lireReferences(db)).toEqual([]);
  });
});

describe('mesures et sauvegarde', () => {
  it('la restauration remplace les mesures et références d’avant, sans en mélanger', async () => {
    const source = await basePrete();
    await enregistrerMesures(source, 'j1', { taille: 39 });
    await definirReference(source, 'jean', 'j1', MAINTENANT);
    const { articles, releves, mesures, references } = await lireTout(source);
    expect(mesures).toEqual([{ articleId: 'j1', nom: 'taille', valeur: 39 }]);

    const cible = await basePrete();
    await enregistrerMesures(cible, 'v1', { poitrine: 60 });
    await definirReference(cible, 'veste', 'v1', MAINTENANT);
    await remplacerTout(cible, articles, releves, mesures, references);

    expect(await lireMesures(cible, 'v1')).toEqual({});
    expect(await lireMesures(cible, 'j1')).toEqual({ taille: 39 });
    expect(await lireReferences(cible)).toEqual(references);
  });

  it('une restauration d’avant la version 5 efface les mesures du téléphone', async () => {
    const db = await basePrete();
    await enregistrerMesures(db, 'j1', { taille: 39 });
    await definirReference(db, 'jean', 'j1', MAINTENANT);
    const { articles, releves } = await lireTout(db);
    await remplacerTout(db, articles, releves);
    expect(await lireMesures(db, 'j1')).toEqual({});
    expect(await lireReferences(db)).toEqual([]);
  });
});
