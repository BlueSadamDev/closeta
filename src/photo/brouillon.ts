/**
 * Photos des brouillons d'ajout (docs/SPEC.md, « Lot 4b », « Étape 3 ») : copiées dans un dossier à part
 * du stockage de l'app (le cache peut être vidé par Android), sous un nom qui commence par l'identifiant
 * du brouillon, et effacées avec lui. La base ne garde que leur nom.
 */
import { Directory, File, Paths } from 'expo-file-system';

import { settings } from '@/domain/settings';

const dossier = () => new Directory(Paths.document, settings.brouillons.dossier);

/** Chemin complet d'une photo de brouillon à partir de son nom. */
export const cheminPhotoBrouillon = (nom: string) => new File(dossier(), nom).uri;

/** Nom de la photo si elle est déjà dans le dossier des brouillons, null sinon. */
export function nomSiPhotoDeBrouillon(uri: string): string | null {
  const debut = dossier().uri.replace(/\/?$/, '/');
  if (!uri.startsWith(debut)) return null;
  const nom = uri.slice(debut.length);
  return nom && !nom.includes('/') ? nom : null;
}

/** Copie une photo dans le dossier des brouillons ; renvoie son nom, ou null si la copie échoue. */
export async function copierPhotoBrouillon(uri: string, idBrouillon: string, numero: number): Promise<string | null> {
  try {
    const d = dossier();
    if (!d.exists) d.create({ intermediates: true });
    const nom = `${idBrouillon}-${Date.now()}-${numero}.jpg`;
    const destination = new File(d, nom);
    if (destination.exists) destination.delete();
    await new File(uri).copy(destination);
    return nom;
  } catch {
    return null;
  }
}

/**
 * Efface les photos de brouillon qui ne sont pas dans `garder` : toutes, ou seulement celles d'un brouillon
 * (nom qui commence par son identifiant). Sans effet en cas d'échec.
 */
export function nettoyerPhotosBrouillons(garder: ReadonlySet<string>, idBrouillon?: string): void {
  try {
    const d = dossier();
    if (!d.exists) return;
    for (const element of d.list()) {
      if (!(element instanceof File)) continue;
      if (idBrouillon && !element.name.startsWith(`${idBrouillon}-`)) continue;
      if (!garder.has(element.name)) element.delete();
    }
  } catch {
    // Réessayé au prochain démarrage.
  }
}

/** Efface toutes les photos d'un brouillon. */
export const effacerPhotosBrouillon = (idBrouillon: string) => nettoyerPhotosBrouillons(new Set(), idBrouillon);

/** Efface toutes les photos de brouillons (restauration d'une sauvegarde). */
export const effacerToutesLesPhotosBrouillons = () => nettoyerPhotosBrouillons(new Set());
