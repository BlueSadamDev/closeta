/**
 * Mesures des pièces et références par catégorie (docs/SPEC.md, « Lot 5 », « Étape 1 »).
 * Ces données restent sur le téléphone : jamais envoyées au relais.
 */
import { estNomDeMesure, valeurDeMesureValide, type MesureEnregistree, type Mesures, type NomMesure, type ReferenceMesure } from '@/domain/mesures';

import type { BaseArticles } from './articles';

type LigneMesure = { article_id: string; nom: string; valeur: number };
type LigneReference = { categorie: string; article_id: string; date: string };

/** Mesures d'une pièce. Une ligne invalide est ignorée (la mesure reste inconnue). */
export async function lireMesures(db: BaseArticles, articleId: string): Promise<Mesures> {
  const lignes = await db.getAllAsync<LigneMesure>('SELECT article_id, nom, valeur FROM mesure WHERE article_id = ?', [articleId]);
  const mesures: Mesures = {};
  for (const l of lignes) if (estNomDeMesure(l.nom) && valeurDeMesureValide(l.valeur)) mesures[l.nom] = l.valeur;
  return mesures;
}

/** Remplace toutes les mesures d'une pièce par celles-ci (une mesure absente est effacée). */
export async function enregistrerMesures(db: BaseArticles, articleId: string, mesures: Mesures): Promise<void> {
  await db.runAsync('DELETE FROM mesure WHERE article_id = ?', [articleId]);
  for (const [nom, valeur] of Object.entries(mesures) as [NomMesure, number][]) {
    await db.runAsync('INSERT INTO mesure (article_id, nom, valeur) VALUES (?, ?, ?)', [articleId, nom, valeur]);
  }
}

const versReference = (l: LigneReference): ReferenceMesure => ({ categorie: l.categorie, articleId: l.article_id, date: l.date });

/** Toutes les références, par catégorie. */
export async function lireReferences(db: BaseArticles): Promise<ReferenceMesure[]> {
  const lignes = await db.getAllAsync<LigneReference>('SELECT categorie, article_id, date FROM reference ORDER BY categorie', []);
  return lignes.map(versReference);
}

/** La référence d'une catégorie (clé : voir cleCategorie), ou null. */
export async function lireReference(db: BaseArticles, categorie: string): Promise<ReferenceMesure | null> {
  const l = await db.getFirstAsync<LigneReference>('SELECT categorie, article_id, date FROM reference WHERE categorie = ?', [categorie]);
  return l ? versReference(l) : null;
}

/** La référence que cette pièce porte, ou null. */
export async function referenceDeLaPiece(db: BaseArticles, articleId: string): Promise<ReferenceMesure | null> {
  const l = await db.getFirstAsync<LigneReference>('SELECT categorie, article_id, date FROM reference WHERE article_id = ?', [articleId]);
  return l ? versReference(l) : null;
}

/** Désigne cette pièce comme référence de sa catégorie ; elle remplace l'ancienne référence de la catégorie. */
export async function definirReference(db: BaseArticles, categorie: string, articleId: string, maintenant: Date): Promise<void> {
  await db.runAsync('DELETE FROM reference WHERE article_id = ?', [articleId]);
  await db.runAsync('INSERT OR REPLACE INTO reference (categorie, article_id, date) VALUES (?, ?, ?)', [categorie, articleId, maintenant.toISOString()]);
}

/** Retire la référence d'une catégorie : la pièce et ses mesures ne sont pas touchées. */
export async function retirerReference(db: BaseArticles, categorie: string): Promise<void> {
  await db.runAsync('DELETE FROM reference WHERE categorie = ?', [categorie]);
}

/** Toutes les mesures de toutes les pièces (sauvegarde). */
export async function lireToutesLesMesures(db: BaseArticles): Promise<MesureEnregistree[]> {
  const lignes = await db.getAllAsync<LigneMesure>('SELECT article_id, nom, valeur FROM mesure ORDER BY article_id, nom', []);
  return lignes.flatMap((l) =>
    estNomDeMesure(l.nom) && valeurDeMesureValide(l.valeur) ? [{ articleId: l.article_id, nom: l.nom, valeur: l.valeur }] : [],
  );
}
