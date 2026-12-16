/**
 * Brouillons d'ajout dans la base du téléphone (docs/SPEC.md, « Lot 4b », « Étape 3 »).
 * Le contenu (JSON) est vérifié à la relecture par src/domain/brouillon.ts ; un brouillon illisible est effacé.
 */
import { brouillonsAEffacer, lireContenu, trierBrouillons, type BrouillonEnregistre } from '@/domain/brouillon';
import { settings } from '@/domain/settings';

import type { BaseArticles } from './articles';

type LigneBrouillon = { id: string; cree_le: string; maj_le: string; destination: string; contenu: string };

/** Tous les brouillons lisibles, du plus récent au plus ancien ; les illisibles sont effacés au passage. */
export async function lireBrouillons(db: BaseArticles): Promise<BrouillonEnregistre[]> {
  const lignes = await db.getAllAsync<LigneBrouillon>('SELECT * FROM brouillon', []);
  const lus: BrouillonEnregistre[] = [];
  for (const l of lignes) {
    const contenu = lireContenu(l.contenu);
    if (contenu && (l.destination === 'wishlist' || l.destination === 'vestiaire')) {
      lus.push({ id: l.id, creeLe: l.cree_le, majLe: l.maj_le, destination: l.destination, contenu });
    } else {
      await effacerBrouillon(db, l.id);
    }
  }
  return trierBrouillons(lus);
}

/** Ajoute ou remplace un brouillon. */
export async function enregistrerBrouillon(db: BaseArticles, b: BrouillonEnregistre): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO brouillon (id, cree_le, maj_le, destination, contenu) VALUES (?, ?, ?, ?, ?)',
    [b.id, b.creeLe, b.majLe, b.destination, JSON.stringify(b.contenu)],
  );
}

export async function effacerBrouillon(db: BaseArticles, id: string): Promise<void> {
  await db.runAsync('DELETE FROM brouillon WHERE id = ?', [id]);
}

/**
 * Ménage : brouillons de plus de 30 jours et au-delà des 10 plus récents (réglages), effacés de la base.
 * Renvoie les brouillons gardés (leurs photos sont à garder, les autres fichiers à effacer).
 */
export async function purgerBrouillons(db: BaseArticles, maintenant: Date = new Date()): Promise<BrouillonEnregistre[]> {
  const tous = await lireBrouillons(db);
  const { max, dureeJours } = settings.brouillons;
  const aEffacer = new Set(brouillonsAEffacer(tous, maintenant, max, dureeJours));
  for (const id of aEffacer) await effacerBrouillon(db, id);
  return tous.filter((b) => !aEffacer.has(b.id));
}
