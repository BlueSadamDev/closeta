/**
 * Recadrage d'une photo déjà enregistrée (docs/SPEC.md, « Lot 4b », « Étape 1 ») : lecture de sa taille
 * et découpe. Le calcul du cadre est dans src/domain/recadrage.ts.
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';

import { arrondirCadre, tailleSortie, type Cadre, type Dimensions, type FormatRecadrage } from '@/domain/recadrage';
import { settings } from '@/domain/settings';

import type { Prise } from './prise';

/** Taille réelle de la photo (sens d'affichage compris), ou null si elle ne se lit pas. */
export async function dimensionsPhoto(uri: string): Promise<Dimensions | null> {
  try {
    const image = await ImageManipulator.manipulate(uri).renderAsync();
    return image.width > 0 && image.height > 0 ? { largeur: image.width, hauteur: image.height } : null;
  } catch {
    return null;
  }
}

/**
 * Taille d'une photo affichée dans le formulaire : lue dans le fichier, ou, pour une image de boutique
 * pas encore copiée, demandée au chargeur d'images (celui qui l'affiche déjà). null si elle ne se lit pas.
 */
export async function formatDePhoto(uri: string): Promise<Dimensions | null> {
  if (!/^https?:/i.test(uri)) return dimensionsPhoto(uri);
  try {
    const { width, height } = await Image.getSize(uri);
    return width > 0 && height > 0 ? { largeur: width, hauteur: height } : null;
  } catch {
    return null;
  }
}

/**
 * Découpe le cadre dans la photo, puis la met à sa taille finale : 1200 × 1600 en 3:4 (qualité du Vestiaire),
 * plus grand côté borné en format libre (qualité des photos de la Wishlist). JPEG, dans le cache.
 */
export async function recadrerPhoto(uri: string, image: Dimensions, cadre: Cadre, format: FormatRecadrage): Promise<Prise> {
  try {
    const c = arrondirCadre(cadre, image);
    const sortie = tailleSortie(c, format, settings.photoVestiaire, settings.recadrage.maxLibre);
    const rendu = await ImageManipulator.manipulate(uri)
      .crop({ originX: c.x, originY: c.y, width: c.largeur, height: c.hauteur })
      .resize({ width: sortie.largeur, height: sortie.hauteur })
      .renderAsync();
    const qualite = format === '3:4' ? settings.photoVestiaireCompression : settings.photoCompression;
    const finale = await rendu.saveAsync({ format: SaveFormat.JPEG, compress: qualite });
    return { ok: true, uri: finale.uri };
  } catch {
    return { ok: false, raison: 'illisible' };
  }
}
