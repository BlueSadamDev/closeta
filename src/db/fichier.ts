/**
 * Sauvegarde et restauration sur le téléphone (docs/SPEC.md, « Lot 3 », « Étape 11 ») :
 * lecture des photos, écriture du fichier, partage Android, choix d'un fichier, remplacement des données.
 * Le contenu du fichier est préparé et vérifié dans src/domain/sauvegarde.ts.
 *
 * Restauration, dans cet ordre, pour ne jamais rien perdre :
 * 1. les photos de la sauvegarde sont écrites dans un dossier à part ;
 * 2. la base est remplacée d'un seul bloc (si ça échoue, elle reste comme avant et le dossier à part est effacé) ;
 * 3. une marque « prête » est posée, puis les photos remplacent les anciennes.
 * Si l'app est interrompue pendant l'étape 3, elle la termine au démarrage suivant (terminerRestauration).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { getRandomBytes } from 'expo-crypto';
import * as Sharing from 'expo-sharing';

import { nomDuFichier } from '@/domain/cheminPhoto';
import { chiffrer, dechiffrer, estChiffree } from '@/domain/chiffrement';
import { construireSauvegarde, ecrireSauvegarde, lireSauvegarde, nomDeSauvegarde, type Lecture, type Sauvegarde } from '@/domain/sauvegarde';
import { settings } from '@/domain/settings';
import { effacerToutesLesPhotosBrouillons } from '@/photo/brouillon';
import { dossierImages } from '@/relay/image';
import { enregistrerAdresse, enregistrerJeton, lireAdresse, lireJeton } from '@/relay/jeton';

import { lireTout, remplacerTout, type BaseSauvegarde } from './sauvegarde';

const MARQUE_PRETE = '.prete';
const dossierRestauration = () => new Directory(Paths.document, settings.sauvegarde.dossierRestauration);

export type ResultatSauvegarde = 'partagee' | 'partage_indisponible' | 'echec';

/** Prépare le fichier de sauvegarde et le propose au partage Android (Drive, mail, fichiers…). */
export async function sauvegarder(
  db: BaseSauvegarde,
  maintenant: Date = new Date(),
  /** Mot de passe : le fichier est alors chiffré et contient le jeton et l'adresse du relais. Sans : ni jeton ni chiffrement. */
  motDePasse: string | null = null,
): Promise<ResultatSauvegarde> {
  try {
    if (!(await Sharing.isAvailableAsync())) return 'partage_indisponible';
    const { articles, releves, mesures, references } = await lireTout(db);
    const photos: Record<string, string> = {};
    for (const a of articles) {
      if (!a.imageLocale) continue;
      try {
        const fichier = new File(a.imageLocale);
        if (fichier.exists) photos[nomDuFichier(a.imageLocale)] = await fichier.base64();
      } catch {
        // Photo illisible : la pièce est sauvegardée sans photo locale.
      }
    }
    let texte = ecrireSauvegarde(construireSauvegarde({ articles, releves, mesures, references, photos, maintenant }));
    if (motDePasse !== null) {
      const jeton = await lireJeton();
      const adresse = await lireAdresse();
      texte = await chiffrer({ sauvegarde: texte, jeton: jeton || null, adresse }, motDePasse, getRandomBytes(16), getRandomBytes(12));
    }
    const fichier = new File(Paths.cache, nomDeSauvegarde(maintenant));
    if (fichier.exists) fichier.delete();
    fichier.create();
    await fichier.write(texte);
    await Sharing.shareAsync(fichier.uri, { mimeType: settings.sauvegarde.typeMime });
    return 'partagee';
  } catch {
    return 'echec';
  }
}

/** Jeton et adresse du relais trouvés dans une sauvegarde chiffrée. */
export type Acces = { jeton: string | null; adresse: string | null };
export type Choisie = ({ chiffree?: undefined } & (Lecture & { acces: Acces | null })) | { chiffree: string };

/** Ouvre le sélecteur de fichiers d'Android, lit et vérifie le fichier choisi. null si rien n'est choisi. */
export async function choisirSauvegarde(): Promise<Choisie | null> {
  let fichier: File;
  try {
    const choix = await File.pickFileAsync({ mimeTypes: '*/*' });
    if (choix.canceled) return null;
    fichier = choix.result;
  } catch {
    return null;
  }
  try {
    const texte = await fichier.text();
    if (estChiffree(texte)) return { chiffree: texte };
    return { ...lireSauvegarde(texte), acces: null };
  } catch {
    return { ok: false, raison: 'illisible', acces: null };
  }
}

/** Déchiffre une sauvegarde chiffrée avec le mot de passe, puis la vérifie comme une sauvegarde ordinaire. */
export async function ouvrirSauvegardeChiffree(
  texte: string,
  motDePasse: string,
): Promise<(Lecture & { acces: Acces | null }) | { ok: false; raison: 'mot_de_passe' }> {
  const d = await dechiffrer(texte, motDePasse);
  if (!d.ok) return d.raison === 'mot_de_passe' ? { ok: false, raison: 'mot_de_passe' } : { ok: false, raison: d.raison, acces: null };
  return { ...lireSauvegarde(d.contenu.sauvegarde), acces: { jeton: d.contenu.jeton, adresse: d.contenu.adresse } };
}

/** Remplace toutes les données du téléphone par la sauvegarde (déjà vérifiée). Renvoie false si rien n'a changé. */
export async function remplacerParSauvegarde(db: BaseSauvegarde, s: Sauvegarde, acces: Acces | null = null): Promise<boolean> {
  const attente = dossierRestauration();
  try {
    if (attente.exists) attente.delete();
    attente.create({ intermediates: true });
    for (const [nom, contenu] of Object.entries(s.photos)) {
      const photo = new File(attente, nom);
      photo.create();
      await photo.write(contenu, { encoding: 'base64' });
    }
    await remplacerTout(db, s.articles, s.releves, s.mesures, s.references);
  } catch {
    try {
      if (attente.exists) attente.delete();
    } catch {
      // Le dossier à part sera effacé au prochain démarrage.
    }
    return false;
  }
  new File(attente, MARQUE_PRETE).create();
  // Jeton et adresse d'une sauvegarde chiffrée : remis dans le coffre une fois les données en place.
  try {
    if (acces?.adresse) await enregistrerAdresse(acces.adresse);
    if (acces?.jeton) await enregistrerJeton(acces.jeton);
  } catch {
    // Les données sont restaurées ; le jeton se ressaisit dans les Réglages.
  }
  // Les brouillons ont été effacés avec les données remplacées : leurs photos aussi.
  effacerToutesLesPhotosBrouillons();
  terminerRestauration();
  return true;
}

/**
 * Au démarrage (et à la fin d'une restauration) : si une restauration est prête, ses photos remplacent
 * les anciennes ; un dossier à part sans marque (restauration interrompue avant le remplacement de la base) est effacé.
 */
export function terminerRestauration(): void {
  try {
    const attente = dossierRestauration();
    if (!attente.exists) return;
    if (!new File(attente, MARQUE_PRETE).exists) {
      attente.delete();
      return;
    }
    const images = dossierImages();
    if (images.exists) images.delete();
    images.create({ intermediates: true });
    for (const element of attente.list()) {
      if (element instanceof File && element.name !== MARQUE_PRETE) element.moveSync(images);
    }
    attente.delete();
  } catch {
    // Réessayé au prochain démarrage : la marque reste tant que le dossier à part existe.
  }
}
