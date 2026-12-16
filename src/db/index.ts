import type { SQLiteDatabase } from 'expo-sqlite';

import { photosDuBrouillon } from '@/domain/brouillon';
import { definirDossierPhotos } from '@/domain/cheminPhoto';
import { nettoyerPhotosBrouillons } from '@/photo/brouillon';
import { dossierImages } from '@/relay/image';

import { purgerBrouillons } from './brouillons';
import { terminerRestauration } from './fichier';
import { migrer } from './migrate';

/**
 * Préparation de la base au démarrage de l'app (appelée par SQLiteProvider) :
 * dossier des photos de ce téléphone (la base n'y garde que les noms), fin d'une restauration interrompue,
 * mode d'écriture plus sûr et plus rapide (WAL), migrations, puis ménage des brouillons (plus de 30 jours,
 * au-delà de 10, photos qui ne servent plus).
 */
export async function preparerBase(db: SQLiteDatabase): Promise<void> {
  definirDossierPhotos(dossierImages().uri);
  terminerRestauration();
  await db.execAsync('PRAGMA journal_mode = WAL');
  await migrer(db);
  try {
    const gardes = await purgerBrouillons(db);
    nettoyerPhotosBrouillons(new Set(gardes.flatMap((b) => photosDuBrouillon(b.contenu))));
  } catch {
    // Le ménage ne doit jamais empêcher l'app de démarrer : il sera refait au prochain démarrage.
  }
}
