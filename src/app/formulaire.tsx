import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Bouton } from '@/components/Bouton';
import { BoutonIcone } from '@/components/BoutonIcone';
import { Champ, Saisie } from '@/components/Champ';
import { Choix } from '@/components/Choix';
import { Entete } from '@/components/Entete';
import { PhotoArticle } from '@/components/PhotoArticle';
import { PriseDeVue } from '@/components/PriseDeVue';
import { Recadrage } from '@/components/Recadrage';
import { RichText } from '@/components/RichText';
import { enregistrerArticle, lireArticle } from '@/db/articles';
import { effacerBrouillon, enregistrerBrouillon } from '@/db/brouillons';
import { lireParametreAlternative, preremplirDepuisAlternative } from '@/domain/alternatives';
import { CATEGORIES, PRIORITES, type Article, type Disponibilite, type Origine, type TypeArticle } from '@/domain/article';
import { estCommence, lireContenu, photosDuBrouillon, type ContenuBrouillon } from '@/domain/brouillon';
import { brouillonDepuisLien, listeFrancaise, nomDuSite, preremplir, type ChampManquant, type HistoriquePartage } from '@/domain/lien';
import { brouillonDepuisDescription, lireParametresPhoto, preremplirDepuisProposition, type Proposition } from '@/domain/photo';
import { prixPourSaisie } from '@/domain/prix';
import { releveAEnregistrer } from '@/domain/releve';
import { settings } from '@/domain/settings';
import { texts } from '@/domain/texts';
import { estPortrait34 } from '@/domain/recadrage';
import { dateAchatPourSaisie, destinationDeDepart, etatDeDepart, type Destination } from '@/domain/vestiaire';
import { BROUILLON_VIDE, validerBrouillon, type Brouillon, type Erreurs } from '@/domain/validation';
import { extraire } from '@/relay/client';
import {
  cheminPhotoBrouillon,
  copierPhotoBrouillon,
  effacerPhotosBrouillon,
  nettoyerPhotosBrouillons,
  nomSiPhotoDeBrouillon,
} from '@/photo/brouillon';
import { prendrePhoto, type Prise, type SourcePhoto } from '@/photo/prise';
import { habiller } from '@/photo/habillage';
import { formatDePhoto } from '@/photo/recadrage';
import { choisirPourVestiaire } from '@/photo/vestiaire';
import { copierImage, effacerFichier, rangerPhoto, telechargerImage } from '@/relay/image';
import { lireJeton } from '@/relay/jeton';
import { colors, fonts, spacing, type } from '@/theme';

const TYPES: { valeur: TypeArticle; libelle: string }[] = [
  { valeur: 'vetement', libelle: texts.types.vetement },
  { valeur: 'chaussures', libelle: texts.types.chaussures },
];
const OPTIONS_PRIORITE = PRIORITES.map((p) => ({ valeur: p, libelle: texts.priorites[p] }));
const OPTIONS_DESTINATION: { valeur: Destination; libelle: string }[] = [
  { valeur: 'wishlist', libelle: texts.formulaire.destination.wishlist },
  { valeur: 'vestiaire', libelle: texts.formulaire.destination.vestiaire },
];

const versBrouillon = (a: Article): Brouillon => ({
  nom: a.nom,
  marque: a.marque ?? '',
  type: a.type,
  categorie: a.categorie ?? '',
  taille: a.taille ?? '',
  couleur: a.couleur ?? '',
  prix: prixPourSaisie(a.prix),
  urlBoutique: a.urlBoutique ?? '',
  priorite: a.priorite,
  notes: a.notes ?? '',
  dateAchat: dateAchatPourSaisie(a.dateAchat),
});

/** Formulaire de départ d'un ajout par photo : proposition choisie, ou seulement ce que l'IA a vu. */
function departPhoto(description: string | undefined, proposition: string | undefined) {
  const lu = lireParametresPhoto(description, proposition);
  if (lu.proposition) {
    const p = preremplirDepuisProposition(lu.proposition, lu.description);
    return {
      proposition: lu.proposition,
      brouillon: p.brouillon,
      manquants: p.manquants,
      annonce: lu.proposition.alternative ? texts.formulaire.photo.alternative : texts.formulaire.photo.proposition,
    };
  }
  return {
    proposition: null as Proposition | null,
    brouillon: brouillonDepuisDescription(lu.description),
    manquants: [] as ChampManquant[],
    annonce: texts.formulaire.photo.depuisPhoto,
  };
}

/**
 * Formulaire de départ d'une alternative choisie depuis une fiche : pré-rempli avec ce que la recherche a trouvé.
 * Le type et la catégorie de la pièce d'origine sont ajoutés une fois celle-ci relue.
 */
function departAlternative(alternative: string | undefined) {
  const a = lireParametreAlternative(alternative);
  if (!a) return null;
  const p = preremplirDepuisAlternative(a, { type: null, categorie: null });
  return {
    proposition: { ...a, alternative: true } as Proposition,
    brouillon: p.brouillon,
    manquants: p.manquants,
    annonce: texts.alternatives.annonce,
  };
}

/** Formulaire de saisie (ajout manuel et modification) — docs/SPEC.md, « 4. Formulaire de validation ». */
export default function Formulaire() {
  const {
    id,
    lien,
    photo,
    description,
    proposition,
    destination,
    habillee,
    alternative,
    alternativeDe,
    brouillon: idBrouillonRepris,
    creeLe,
    contenu,
  } = useLocalSearchParams<{
    id?: string;
    lien?: string;
    photo?: string;
    description?: string;
    proposition?: string;
    /** « vestiaire » : ajout depuis l'onglet Vestiaire, destination proposée (docs/SPEC.md, « Lot 4b », « Étape 2 »). */
    destination?: string;
    /** Vestiaire : version habillée de la photo (docs/SPEC.md, « Étape 8 »). */
    habillee?: string;
    /** Alternative choisie (texte JSON) et identifiant de la pièce d'origine. */
    alternative?: string;
    alternativeDe?: string;
    /** Reprise d'un brouillon (docs/SPEC.md, « Lot 4b », « Étape 3 ») : identifiant, date de création, contenu (JSON). */
    brouillon?: string;
    creeLe?: string;
    contenu?: string;
  }>();
  const db = useSQLiteContext();
  const [existant, setExistant] = useState<Article | null>(null);
  // Ajout par photo : formulaire préparé une fois, à l'ouverture, depuis la photo et la proposition choisie.
  // Ajout d'une alternative : même principe, depuis l'alternative choisie sur l'écran « Alternatives ».
  // Reprise d'un brouillon : le formulaire repart tel qu'il a été laissé (photos dans le dossier des brouillons).
  const [reprise] = useState<ContenuBrouillon | null>(() => (!id && idBrouillonRepris && contenu ? lireContenu(contenu) : null));
  const [idBrouillon] = useState(() => (reprise && idBrouillonRepris) || randomUUID());
  const [brouillonCreeLe] = useState(() => (reprise && creeLe) || new Date().toISOString());
  const photoReprise = (nom: string | null) => (nom ? cheminPhotoBrouillon(nom) : null);
  const [depart] = useState(() =>
    id || reprise ? null : photo ? departPhoto(description, proposition) : alternativeDe ? departAlternative(alternative) : null,
  );
  // Pièce d'origine, seulement si l'alternative a bien été relue (oubliée si elle a été supprimée depuis le brouillon).
  const [lieeA, setLieeA] = useState<string | null>(() =>
    reprise ? reprise.alternativeDe : !id && !photo && alternativeDe && depart ? alternativeDe : null,
  );
  // Lien de l'ajout, et lien dont la page reste à lire (brouillon quitté pendant la lecture : relue à la reprise).
  const [lienAjout] = useState<string | null>(() => (id ? null : reprise ? reprise.lien : (lien ?? null)));
  const [lienALire] = useState<string | null>(() => (reprise && reprise.lectureFaite ? null : lienAjout));
  // Une alternative vient d'une page de boutique : même origine qu'un ajout par lien.
  const [origineAjout] = useState<Origine>(() =>
    reprise ? reprise.origine : photo ? 'photo' : lien || lieeA ? 'lien' : 'manuel',
  );
  const [brouillon, setBrouillon] = useState<Brouillon>(reprise?.champs ?? depart?.brouillon ?? BROUILLON_VIDE);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [enCours, setEnCours] = useState(false);
  // Ajout par lien : lecture de la page, photo trouvée, message et champs à compléter.
  const [lecture, setLecture] = useState(!!lienALire);
  const [imageSource, setImageSource] = useState<string | null>(reprise ? reprise.imageSource : (depart?.proposition?.image ?? null));
  const [annonce, setAnnonce] = useState<string | null>(reprise ? reprise.annonce : (depart?.annonce ?? null));
  const [manquants, setManquants] = useState<ChampManquant[]>(reprise?.manquants ?? depart?.manquants ?? []);
  // Ajout par lien : disponibilité lue sur la page (la taille n'est pas encore connue).
  const [dispoLue, setDispoLue] = useState<Disponibilite>(reprise?.disponibilite ?? 'inconnue');
  // Prix le plus bas observé par le catalogue partagé du relais (ajout par lien), gardé avec la pièce.
  const [historiqueLu, setHistoriqueLu] = useState<HistoriquePartage | null>(reprise?.historique ?? null);
  // Ajout par photo : proposition choisie.
  const choisie = depart?.proposition ?? null;
  const estAlternativeAjout = reprise ? reprise.estAlternative : (choisie?.alternative ?? false);
  // Photo prise ou choisie par l'utilisateur (parcours photo, ou ajoutée depuis le formulaire),
  // et photo gardée quand la boutique en fournit une aussi.
  const [maPhoto, setMaPhoto] = useState<string | null>(reprise ? photoReprise(reprise.maPhoto) : !id && photo ? photo : null);
  const [photoGardee, setPhotoGardee] = useState<'maPhoto' | 'boutique'>(
    reprise ? reprise.photoGardee : choisie?.image ? 'boutique' : 'maPhoto',
  );
  // Vestiaire : version habillée de ma photo (pièce détourée sur fond uni), gardée par défaut.
  const [maPhotoHabillee, setMaPhotoHabillee] = useState<string | null>(
    reprise ? photoReprise(reprise.maPhotoHabillee) : !id && photo && habillee ? habillee : null,
  );
  const [habillage, setHabillage] = useState<'habillee' | 'origine'>(reprise?.habillage ?? 'habillee');
  const photoRetenue = maPhotoHabillee && habillage === 'habillee' ? maPhotoHabillee : maPhoto;
  const [choixPhotoOuvert, setChoixPhotoOuvert] = useState(false);
  const [messagePhoto, setMessagePhoto] = useState<string | null>(null);
  // Vestiaire : prise de vue guidée 3:4 pour ajouter ou changer la photo.
  const [guidee, setGuidee] = useState(false);
  // Recadrage (docs/SPEC.md, « Lot 4b », « Étape 1 ») : image de la boutique ou photo déjà enregistrée, recadrée.
  // Ma photo (ou sa version habillée) recadrée remplace directement maPhoto (ou maPhotoHabillee).
  const [imageRecadree, setImageRecadree] = useState<string | null>(reprise ? photoReprise(reprise.imageRecadree) : null);
  const [aRecadrer, setARecadrer] = useState<{ uri: string; appliquer: (uri: string) => void } | null>(null);
  // Ajout : Wishlist ou Vestiaire, au choix dans le formulaire ; par défaut l'onglet d'origine.
  const depuisOnglet = destinationDeDepart(destination);
  const [choixDestination, setChoixDestination] = useState<Destination>(depuisOnglet);
  // Vestiaire : format de la photo affichée, pour proposer « Recadrer en 3/4 » si elle n'est pas en portrait 3:4.
  const [formatPhoto, setFormatPhoto] = useState<{ uri: string; portrait: boolean } | null>(null);

  useEffect(() => {
    if (!id) return;
    lireArticle(db, id).then((a) => {
      if (a) {
        setExistant(a);
        setBrouillon(versBrouillon(a));
      }
    });
  }, [db, id]);

  // Alternative : type et catégorie repris de la pièce d'origine (même genre de pièce).
  useEffect(() => {
    if (!lieeA) return;
    lireArticle(db, lieeA).then((o) => {
      if (o) setBrouillon((b) => ({ ...b, type: b.type ?? o.type, categorie: b.categorie || (o.categorie ?? '') }));
      else if (reprise) setLieeA(null);
    });
  }, [db, lieeA, reprise]);

  useEffect(() => {
    if (id || !lienALire) return;
    let actif = true;
    (async () => {
      const resultat = await extraire(lienALire, await lireJeton());
      if (!actif) return;
      if (resultat.ok) {
        const p = preremplir(resultat.extraction);
        setBrouillon(p.brouillon);
        setImageSource(p.image);
        setManquants(p.manquants);
        setDispoLue(resultat.extraction.disponibilite);
        setHistoriqueLu(resultat.extraction.historique);
        setAnnonce(texts.formulaire.lien.trouve);
      } else {
        // Un échec ne bloque jamais l'ajout : formulaire vide, lien conservé.
        setBrouillon(brouillonDepuisLien(lienALire));
        setAnnonce(texts.formulaire.lien.echecs[resultat.raison]);
      }
      setLecture(false);
    })();
    return () => {
      actif = false;
    };
  }, [id, lienALire]);

  const changer = <K extends keyof Brouillon>(champ: K, valeur: Brouillon[K]) => {
    setBrouillon((b) => ({ ...b, [champ]: valeur }));
    // Le message disparaît dès que l'utilisateur corrige le champ.
    setErreurs((e) => (champ in e ? { ...e, [champ]: undefined } : e));
  };

  // Pièce du Vestiaire (ajout direct ou modification) : sans priorité, avec prix payé et date d'achat.
  const pourVestiaire = existant ? existant.statut === 'achete' : !id && choixDestination === 'vestiaire';

  const changerDestination = (d: Destination) => {
    setChoixDestination(d);
    // La date d'achat n'est vérifiée que pour le Vestiaire : son message éventuel disparaît.
    setErreurs((e) => ({ ...e, dateAchat: undefined }));
  };

  const fermer = () =>
    router.canGoBack() ? router.back() : router.replace(pourVestiaire ? '/vestiaire' : '/');

  // --- Brouillon (docs/SPEC.md, « Lot 4b », « Étape 3 ») : ajout seulement, jamais pour une modification ---

  /** Contenu actuel du formulaire ; les photos y sont encore des chemins (rangées à l'enregistrement du brouillon). */
  const contenuActuel = (): ContenuBrouillon => ({
    champs: brouillon,
    origine: origineAjout,
    lien: lienAjout,
    lectureFaite: !lecture,
    annonce,
    manquants,
    imageSource,
    maPhoto,
    maPhotoHabillee,
    imageRecadree,
    photoGardee,
    habillage,
    disponibilite: dispoLue,
    historique: historiqueLu,
    alternativeDe: lieeA,
    estAlternative: estAlternativeAjout,
  });
  // Vrai une fois l'ajout enregistré ou le brouillon effacé : plus rien n'est écrit ensuite.
  const fini = useRef(false);
  // Photos déjà copiées dans le dossier des brouillons (chemin → nom), et écritures faites l'une après l'autre.
  const copies = useRef(new Map<string, string>());
  const file = useRef<Promise<void>>(Promise.resolve());

  const ecrireBrouillon = async () => {
    if (id || fini.current) return;
    const c = contenuActuel();
    if (!estCommence(c)) return;
    let numero = 0;
    const nom = async (uri: string | null) => {
      if (!uri) return null;
      const deja = nomSiPhotoDeBrouillon(uri) ?? copies.current.get(uri);
      if (deja) return deja;
      const copie = await copierPhotoBrouillon(uri, idBrouillon, ++numero);
      if (copie) copies.current.set(uri, copie);
      return copie;
    };
    const aGarder: ContenuBrouillon = {
      ...c,
      maPhoto: await nom(c.maPhoto),
      maPhotoHabillee: await nom(c.maPhotoHabillee),
      imageRecadree: await nom(c.imageRecadree),
    };
    if (fini.current) return;
    try {
      await enregistrerBrouillon(db, {
        id: idBrouillon,
        creeLe: brouillonCreeLe,
        majLe: new Date().toISOString(),
        destination: choixDestination,
        contenu: aGarder,
      });
      // Photos remplacées depuis le dernier enregistrement : effacées.
      nettoyerPhotosBrouillons(new Set(photosDuBrouillon(aGarder)), idBrouillon);
    } catch {
      // Brouillon non écrit : la saisie continue, le prochain enregistrement réessaiera.
    }
  };
  /** Enregistre le brouillon après les écritures en cours. */
  const sauverBrouillon = () => {
    file.current = file.current.then(ecrireBrouillon, ecrireBrouillon);
    return file.current;
  };
  /** Efface le brouillon et ses photos (ajout enregistré, ou « Effacer »). */
  const abandonnerBrouillon = async () => {
    fini.current = true;
    await file.current.catch(() => undefined);
    try {
      await effacerBrouillon(db, idBrouillon);
    } catch {
      // Un brouillon resté en base sera proposé, puis effacé au bout de 30 jours.
    }
    effacerPhotosBrouillon(idBrouillon);
  };

  // Enregistrement au fil de la saisie, après une courte pause.
  const sauverRef = useRef(sauverBrouillon);
  useLayoutEffect(() => {
    sauverRef.current = sauverBrouillon;
  });
  useEffect(() => {
    if (id) return;
    const minuteur = setTimeout(() => sauverRef.current(), settings.brouillons.delaiEnregistrementMs);
    return () => clearTimeout(minuteur);
  }, [
    id,
    brouillon,
    choixDestination,
    lecture,
    annonce,
    manquants,
    imageSource,
    maPhoto,
    maPhotoHabillee,
    imageRecadree,
    photoGardee,
    habillage,
    dispoLue,
    historiqueLu,
    lieeA,
  ]);

  /**
   * Croix, « Annuler » ou retour Android : un ajout commencé demande « Garder le brouillon » ou « Effacer ».
   * Renvoie vrai si la question est posée (le retour Android est alors retenu).
   */
  const demanderAvantDeQuitter = (): boolean => {
    if (id || fini.current || !estCommence(contenuActuel())) return false;
    const q = texts.confirmations.quitterAjout;
    Alert.alert(q.titre, q.message, [
      {
        text: q.effacer,
        style: 'destructive',
        onPress: async () => {
          await abandonnerBrouillon();
          fermer();
        },
      },
      {
        text: q.garder,
        onPress: async () => {
          await sauverBrouillon();
          fini.current = true;
          fermer();
        },
      },
    ]);
    return true;
  };
  const quitter = () => {
    if (!demanderAvantDeQuitter()) fermer();
  };
  const demanderRef = useRef(demanderAvantDeQuitter);
  useLayoutEffect(() => {
    demanderRef.current = demanderAvantDeQuitter;
  });
  useEffect(() => {
    const abonnement = BackHandler.addEventListener('hardwareBackPress', () => demanderRef.current());
    return () => abonnement.remove();
  }, []);

  const recevoirPhoto = (origine: string, version: string | null) => {
    setMaPhoto(origine);
    setMaPhotoHabillee(version);
    setHabillage('habillee');
    setPhotoGardee('maPhoto');
    setChoixPhotoOuvert(false);
  };

  const ajouterPhoto = async (source: SourcePhoto) => {
    setMessagePhoto(null);
    // Vestiaire : appareil photo → prise de vue guidée ; galerie → recadrage 3:4.
    if (pourVestiaire && source === 'camera') {
      setGuidee(true);
      return;
    }
    const prise: Prise = pourVestiaire ? await choisirPourVestiaire() : await prendrePhoto(source);
    if (prise.ok) {
      let version: string | null = null;
      if (pourVestiaire) {
        setMessagePhoto(texts.photo.guidee.preparation);
        version = await habiller(prise.uri);
        setMessagePhoto(version ? null : texts.photo.guidee.sansHabillage);
      }
      recevoirPhoto(prise.uri, version);
    } else if (prise.raison !== 'annule') {
      setMessagePhoto(prise.raison === 'camera_refusee' ? texts.photo.cameraRefusee : texts.photo.photoIllisible);
    }
  };

  const habillerApres = async (uri: string) => {
    setMessagePhoto(texts.photo.guidee.preparation);
    const version = await habiller(uri);
    setMaPhotoHabillee(version);
    setMessagePhoto(version ? null : texts.photo.guidee.sansHabillage);
  };

  /** Ouvre le recadrage sur la photo affichée ; une image seulement en ligne est d'abord téléchargée. */
  const recadrer = async () => {
    setMessagePhoto(null);
    if (photoRetenue && (photoGardee === 'maPhoto' || !imageSource)) {
      if (photoRetenue === maPhotoHabillee) {
        setARecadrer({ uri: photoRetenue, appliquer: setMaPhotoHabillee });
        return;
      }
      // Photo d'origine recadrée : son ancienne version habillée ne correspond plus. Pour le Vestiaire,
      // elle est habillée à nouveau, comme une photo choisie dans la galerie.
      setARecadrer({
        uri: photoRetenue,
        appliquer: (r) => {
          setMaPhoto(r);
          setMaPhotoHabillee(null);
          setHabillage('habillee');
          if (pourVestiaire) habillerApres(r);
        },
      });
      return;
    }
    const enLigne = existant ? (existant.imageLocale ? null : existant.imageSource) : imageSource;
    let locale = imageRecadree ?? (existant ? existant.imageLocale : null);
    if (!locale && enLigne) {
      setMessagePhoto(texts.recadrage.chargement);
      locale = await telechargerImage(enLigne);
      setMessagePhoto(locale ? null : texts.recadrage.indisponible);
    }
    if (locale) setARecadrer({ uri: locale, appliquer: setImageRecadree });
  };

  const enregistrer = async () => {
    const r = validerBrouillon(brouillon, new Date(), pourVestiaire ? 'vestiaire' : 'wishlist');
    if (!r.ok) {
      setErreurs(r.erreurs);
      return;
    }
    setEnCours(true);
    const maintenant = new Date().toISOString();
    const nouvelId = randomUUID();
    // La photo trouvée sur la boutique est copiée sur le téléphone ; en cas d'échec, on garde son adresse.
    // « Ma photo » : la photo prise ou choisie est rangée dans le stockage de l'app.
    const garderMaPhoto = !!photoRetenue && (photoGardee === 'maPhoto' || !imageSource);
    const source = garderMaPhoto ? null : imageSource;
    // Modification avec une nouvelle photo : rangée sous un nouveau nom, l'ancienne est effacée après l'enregistrement.
    // Photo déjà enregistrée et recadrée : même chemin, l'adresse de l'image de la boutique est gardée.
    const nouvellePhoto = photoRetenue ?? imageRecadree;
    const remplacee = existant && nouvellePhoto ? await rangerPhoto(nouvellePhoto, `${existant.id}-${Date.now()}`) : null;
    const imageLocale = existant
      ? null
      : garderMaPhoto && photoRetenue
        ? await rangerPhoto(photoRetenue, nouvelId)
        : source
          ? ((imageRecadree ? await rangerPhoto(imageRecadree, nouvelId) : null) ?? (await copierImage(source, nouvelId)))
          : null;
    const origine = origineAjout;
    // Date d'achat : seulement pour le Vestiaire ; inchangée à la saisie, elle garde son heure d'origine.
    const dateAchat = !pourVestiaire
      ? null
      : existant && dateAchatPourSaisie(existant.dateAchat) === brouillon.dateAchat.trim()
        ? existant.dateAchat
        : r.champs.dateAchat;
    const article: Article = existant
      ? {
          ...existant,
          ...r.champs,
          ...(remplacee ? { imageLocale: remplacee, imageSource: photoRetenue ? null : existant.imageSource } : {}),
          dateAchat,
          dateMaj: maintenant,
        }
      : {
          id: nouvelId,
          ...r.champs,
          devise: 'EUR',
          imageLocale,
          imageSource: source,
          origine,
          estAlternative: estAlternativeAjout,
          dateAjout: maintenant,
          dateAchat,
          dateMaj: maintenant,
          prixAjout: r.champs.prix,
          // Le Vestiaire n'est jamais actualisé : sa disponibilité reste inconnue.
          disponibilite: pourVestiaire ? 'inconnue' : dispoLue,
          dispoTaille: 'inconnue',
          // Statut ; page boutique lue (ajout par lien dans la Wishlist), jamais pour le Vestiaire.
          ...etatDeDepart(pourVestiaire ? 'vestiaire' : 'wishlist', origine, maintenant),
          // Alternative : la page boutique n'a pas été relue (fiche remplie depuis la recherche).
          ...(lieeA ? { dateVerif: null } : {}),
          alternativeDe: lieeA,
          prixMinObserve: pourVestiaire ? null : (historiqueLu?.prixMin ?? null),
          datePrixMinObserve: pourVestiaire ? null : (historiqueLu?.date ?? null),
        };
    try {
      // Historique des prix (Wishlist seulement) : relevé à l'ajout par lien ou photo, ou à chaque prix modifié à la main.
      await enregistrerArticle(db, article, releveAEnregistrer(existant, article, randomUUID()));
      if (remplacee && existant?.imageLocale) effacerFichier(existant.imageLocale);
      // La pièce est enregistrée : son brouillon n'a plus lieu d'être.
      if (!existant) await abandonnerBrouillon();
      if (existant || (!reprise && choixDestination === depuisOnglet)) fermer();
      else {
        // Destination changée dans le formulaire : retour sur l'onglet où la pièce a été rangée.
        if (router.canDismiss()) router.dismissAll();
        router.navigate(choixDestination === 'vestiaire' ? '/vestiaire' : '/');
      }
    } catch {
      setEnCours(false);
      Alert.alert('', texts.formulaire.echecEnregistrement.replace(/\*/g, ''));
    }
  };

  const f = texts.formulaire;
  const message = (cle: keyof Erreurs) => {
    const e = erreurs[cle];
    return e ? f.erreurs[e] : undefined;
  };
  const suggestions = brouillon.type ? CATEGORIES[brouillon.type] : [];
  const aujourdhui = dateAchatPourSaisie(new Date().toISOString());

  const apercu =
    photoRetenue && (photoGardee === 'maPhoto' || !imageSource)
      ? { imageLocale: photoRetenue, imageSource: null }
      : imageRecadree
        ? { imageLocale: imageRecadree, imageSource: null }
        : !existant && imageSource
          ? { imageLocale: null, imageSource }
          : existant && (existant.imageLocale || existant.imageSource)
            ? { imageLocale: existant.imageLocale, imageSource: existant.imageSource }
            : null;
  // Ajout au Vestiaire : format de la photo affichée, lu une fois par photo.
  const photoAVerifier = pourVestiaire && !existant && apercu ? (apercu.imageLocale ?? apercu.imageSource) : null;
  useEffect(() => {
    if (!photoAVerifier) return;
    let actif = true;
    formatDePhoto(photoAVerifier).then((d) => {
      // Taille illisible : rien n'est proposé.
      if (actif) setFormatPhoto({ uri: photoAVerifier, portrait: d ? estPortrait34(d) : true });
    });
    return () => {
      actif = false;
    };
  }, [photoAVerifier]);
  const formatLibre = !!photoAVerifier && formatPhoto?.uri === photoAVerifier && !formatPhoto.portrait;

  // Pendant la lecture de la page : texte d'attente, sans roue qui tourne (DESIGN.md, « Chargement »).
  if (lecture) {
    return (
      <SafeAreaView style={styles.ecran} edges={['top', 'bottom']}>
        <Entete gauche={<BoutonIcone nom="fermer" libelle={f.annuler} onPress={quitter} />} />
        <View style={styles.contenu}>
          <Text style={[type.screenTitle, styles.titre]}>{f.titreNouveau}</Text>
          <Text style={styles.lectureTexte}>{f.lien.lecture}</Text>
          {lienAjout ? <Text style={[type.body, styles.discret]}>{nomDuSite(lienAjout)}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.ecran} edges={['top', 'bottom']}>
      <Entete gauche={<BoutonIcone nom="fermer" libelle={f.annuler} onPress={quitter} />} />
      <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
        <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled">
          <Text style={[type.screenTitle, styles.titre]}>{existant ? f.titreModifier : f.titreNouveau}</Text>

          {annonce ? (
            <View style={styles.annonce}>
              <RichText style={styles.annonceTexte}>{annonce}</RichText>
              {manquants.length > 0 ? (
                <Text style={[type.body, styles.discret]}>
                  {f.lien.aCompleter + listeFrancaise(manquants.map((m) => f.lien.manquants[m]))}.
                </Text>
              ) : null}
            </View>
          ) : null}

          {!id ? (
            <Champ libelle={f.destination.libelle}>
              <Choix options={OPTIONS_DESTINATION} valeur={choixDestination} onChange={changerDestination} />
            </Champ>
          ) : null}

          <BlocPhoto
            apercu={apercu}
            formatLibre={formatLibre}
            nom={brouillon.nom}
            choixBoutique={!!maPhoto && !!imageSource && !existant}
            choixHabillage={
              maPhotoHabillee && (photoGardee === 'maPhoto' || !imageSource)
                ? { valeur: habillage, onChange: setHabillage }
                : null
            }
            photoGardee={photoGardee}
            onPhotoGardee={setPhotoGardee}
            choixOuvert={choixPhotoOuvert}
            onOuvrirChoix={() => setChoixPhotoOuvert(true)}
            onAjouter={ajouterPhoto}
            onRecadrer={recadrer}
            message={messagePhoto}
          />

          <Champ libelle={f.champs.nom} obligatoire erreur={message('nom')}>
            <Saisie
              value={brouillon.nom}
              onChangeText={(v) => changer('nom', v)}
              placeholder={f.exemples.nom}
              enErreur={!!erreurs.nom}
              autoCapitalize="sentences"
            />
          </Champ>

          <Champ libelle={f.champs.type} obligatoire erreur={message('type')}>
            <Choix options={TYPES} valeur={brouillon.type} onChange={(v) => changer('type', v)} />
          </Champ>

          <Champ libelle={f.champs.categorie}>
            <Saisie
              value={brouillon.categorie}
              onChangeText={(v) => changer('categorie', v)}
              placeholder={f.exemples.categorie}
              autoCapitalize="sentences"
            />
            {suggestions.length > 0 ? (
              <Choix
                options={suggestions.map((c) => ({ valeur: c, libelle: c }))}
                valeur={suggestions.find((c) => c.toLowerCase() === brouillon.categorie.trim().toLowerCase()) ?? null}
                onChange={(v) => changer('categorie', v)}
              />
            ) : null}
          </Champ>

          <Champ libelle={f.champs.marque}>
            <Saisie value={brouillon.marque} onChangeText={(v) => changer('marque', v)} placeholder={f.exemples.marque} autoCapitalize="words" />
          </Champ>

          <Champ libelle={pourVestiaire ? f.champs.prixPaye : f.champs.prix} erreur={message('prix')}>
            <Saisie
              value={brouillon.prix}
              onChangeText={(v) => changer('prix', v)}
              placeholder={f.exemples.prix}
              keyboardType="decimal-pad"
              enErreur={!!erreurs.prix}
            />
          </Champ>

          <View style={styles.deuxColonnes}>
            <View style={styles.colonne}>
              <Champ libelle={f.champs.taille}>
                <Saisie value={brouillon.taille} onChangeText={(v) => changer('taille', v)} placeholder={f.exemples.taille} />
              </Champ>
            </View>
            <View style={styles.colonne}>
              <Champ libelle={f.champs.couleur}>
                <Saisie value={brouillon.couleur} onChangeText={(v) => changer('couleur', v)} placeholder={f.exemples.couleur} />
              </Champ>
            </View>
          </View>

          {pourVestiaire ? (
            <Champ libelle={f.champs.dateAchat} erreur={message('dateAchat')}>
              <Saisie
                value={brouillon.dateAchat}
                onChangeText={(v) => changer('dateAchat', v)}
                placeholder={f.exemples.dateAchat}
                keyboardType="numbers-and-punctuation"
                enErreur={!!erreurs.dateAchat}
              />
              <Choix
                options={[{ valeur: aujourdhui, libelle: f.aujourdhui }]}
                valeur={brouillon.dateAchat.trim() === aujourdhui ? aujourdhui : null}
                onChange={(v) => changer('dateAchat', v)}
              />
            </Champ>
          ) : (
            <Champ libelle={f.champs.priorite}>
              <Choix options={OPTIONS_PRIORITE} valeur={brouillon.priorite} onChange={(v) => changer('priorite', v)} />
            </Champ>
          )}

          <Champ libelle={f.champs.lien} erreur={message('urlBoutique')}>
            <Saisie
              value={brouillon.urlBoutique}
              onChangeText={(v) => changer('urlBoutique', v)}
              placeholder={f.exemples.lien}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              enErreur={!!erreurs.urlBoutique}
            />
          </Champ>

          <Champ libelle={f.champs.notes}>
            <Saisie value={brouillon.notes} onChangeText={(v) => changer('notes', v)} placeholder={f.exemples.notes} multiline />
          </Champ>

          <View style={styles.actions}>
            <Bouton libelle={f.enregistrer} onPress={enregistrer} desactive={enCours} />
            <Bouton libelle={f.annuler} variante="secondaire" onPress={quitter} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {aRecadrer ? (
        <Recadrage
          key={aRecadrer.uri}
          uri={aRecadrer.uri}
          formatDepart={pourVestiaire ? '3:4' : 'libre'}
          onFermer={() => setARecadrer(null)}
          onRecadree={(uri) => {
            aRecadrer.appliquer(uri);
            setARecadrer(null);
          }}
        />
      ) : null}

      {pourVestiaire ? (
        <PriseDeVue
          visible={guidee}
          onFermer={() => setGuidee(false)}
          onPhoto={(origine, version) => {
            setGuidee(false);
            recevoirPhoto(origine, version);
            setMessagePhoto(version ? null : texts.photo.guidee.sansHabillage);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

/**
 * Photo de la pièce dans le formulaire : aperçu, choix « Ma photo / Celle de la boutique » quand les deux existent,
 * et boutons pour prendre ou choisir une photo (« Changer la photo » quand il y en a déjà une).
 */
function BlocPhoto({
  apercu,
  formatLibre,
  nom,
  choixBoutique,
  choixHabillage,
  photoGardee,
  onPhotoGardee,
  choixOuvert,
  onOuvrirChoix,
  onAjouter,
  onRecadrer,
  message,
}: {
  apercu: { imageLocale: string | null; imageSource: string | null } | null;
  /** Vestiaire : la photo n'est pas en portrait 3:4, « Recadrer en 3/4 » est proposé. */
  formatLibre: boolean;
  nom: string;
  choixBoutique: boolean;
  /** Vestiaire : photo habillée ou d'origine, quand l'habillage a réussi. */
  choixHabillage: { valeur: 'habillee' | 'origine'; onChange: (v: 'habillee' | 'origine') => void } | null;
  photoGardee: 'maPhoto' | 'boutique';
  onPhotoGardee: (v: 'maPhoto' | 'boutique') => void;
  choixOuvert: boolean;
  onOuvrirChoix: () => void;
  onAjouter: (source: SourcePhoto) => void;
  onRecadrer: () => void;
  message: string | null;
}) {
  const f = texts.formulaire;
  return (
    <View style={styles.blocPhoto}>
      {apercu ? <PhotoArticle article={{ id: 'apercu', nom: nom || ' ', ...apercu }} hauteur={240} /> : null}
      <Champ libelle={f.photo.image}>
        <View style={styles.boutonsPhoto}>
          {choixBoutique ? (
            <Choix
              options={[
                { valeur: 'maPhoto', libelle: f.photo.maPhoto },
                { valeur: 'boutique', libelle: f.photo.boutique },
              ]}
              valeur={photoGardee}
              onChange={onPhotoGardee}
            />
          ) : null}
          {choixHabillage ? (
            <Choix
              options={[
                { valeur: 'habillee', libelle: f.photo.habillee },
                { valeur: 'origine', libelle: f.photo.origine },
              ]}
              valeur={choixHabillage.valeur}
              onChange={choixHabillage.onChange}
            />
          ) : null}
          {formatLibre ? <RichText style={styles.messagePhoto}>{f.photo.formatLibre}</RichText> : null}
          {apercu ? (
            <Bouton libelle={formatLibre ? f.photo.recadrer34 : f.photo.recadrer} variante="secondaire" onPress={onRecadrer} />
          ) : null}
          {apercu && !choixOuvert ? (
            <Bouton libelle={f.photo.changer} variante="secondaire" onPress={onOuvrirChoix} />
          ) : (
            <>
              <Bouton libelle={texts.photo.prendre} variante="secondaire" onPress={() => onAjouter('camera')} />
              <Bouton libelle={texts.photo.choisir} variante="secondaire" onPress={() => onAjouter('galerie')} />
              <Text style={[type.body, styles.discret]}>{texts.photo.rappel}</Text>
            </>
          )}
          {message ? <RichText style={styles.messagePhoto}>{message}</RichText> : null}
        </View>
      </Champ>
    </View>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: colors.paper },
  contenu: { padding: spacing.screen, paddingBottom: 48 },
  titre: { color: colors.ink, marginTop: 8, marginBottom: 6 },
  deuxColonnes: { flexDirection: 'row', gap: spacing.gridColumnGap },
  colonne: { flex: 1 },
  actions: { marginTop: 36, gap: 12 },
  lectureTexte: { fontFamily: fonts.serifItalic, fontSize: 20, color: colors.ink, marginTop: 20, marginBottom: 4 },
  annonce: { marginTop: 12, marginBottom: 8, gap: 6 },
  annonceTexte: { ...type.body, color: colors.ink },
  discret: { color: colors.inkMuted },
  blocPhoto: { marginTop: 12, gap: 8 },
  boutonsPhoto: { gap: 12 },
  messagePhoto: { ...type.body, color: colors.ink },
});
