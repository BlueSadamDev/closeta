import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Bouton } from '@/components/Bouton';
import { BoutonIcone } from '@/components/BoutonIcone';
import { Entete } from '@/components/Entete';
import { Etiquette } from '@/components/Etiquette';
import { Icone } from '@/components/Icone';
import { PhotoArticle } from '@/components/PhotoArticle';
import { PhotoPleinEcran } from '@/components/PhotoPleinEcran';
import { Recadrage } from '@/components/Recadrage';
import { RichText } from '@/components/RichText';
import { SectionMesuresArticle } from '@/components/SectionMesuresArticle';
import { SectionReference } from '@/components/SectionReference';
import { enregistrerArticle, lireArticle, lireReleves, supprimerArticle } from '@/db/articles';
import { appliquerLecture, aRelire, bandeauEpuise, disponibiliteAffichee, prixMinObserve, variationPrix } from '@/domain/actualisation';
import { marquerAchete, remettreEnWishlist, type Article } from '@/domain/article';
import { formaterPrix } from '@/domain/prix';
import { niveauQuota, type Quota } from '@/domain/relais';
import type { RelevePrix } from '@/domain/releve';
import { settings } from '@/domain/settings';
import { texts } from '@/domain/texts';
import { dateAchatLongue } from '@/domain/vestiaire';
import { extraire, lireQuotaRelais } from '@/relay/client';
import { effacerFichier, effacerImage, rangerPhoto, telechargerImage } from '@/relay/image';
import { lireJeton } from '@/relay/jeton';
import { colors, spacing, type } from '@/theme';

/** Fiche article (docs/SPEC.md, « 2. Fiche article »). */
export default function Fiche() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  // undefined = en cours de lecture, null = introuvable.
  const [article, setArticle] = useState<Article | null | undefined>(undefined);
  // Pièce dont celle-ci est une alternative (null si aucune, ou si elle a été supprimée).
  const [origine, setOrigine] = useState<Article | null>(null);
  // Recherches SerpApi du mois, affichées avant « Voir des alternatives » (null = pas de réponse).
  const [quota, setQuota] = useState<Quota | null>(null);
  // Historique des prix, du plus récent au plus ancien.
  const [releves, setReleves] = useState<RelevePrix[]>([]);
  // Vrai si la relecture de la page boutique vient d'échouer : la fiche indique alors la date de la dernière vérification.
  const [echecLecture, setEchecLecture] = useState(false);
  // Une seule tentative de relecture par ouverture de la fiche (pas de nouvel essai à chaque retour sur l'écran).
  const relectureTentee = useRef(false);
  // Photo agrandie en plein écran (toucher la photo de la fiche).
  const [photoAgrandie, setPhotoAgrandie] = useState(false);
  // Recadrage de la photo (docs/SPEC.md, « Lot 4b », « Étape 1 ») : photo du téléphone à recadrer.
  const [aRecadrer, setARecadrer] = useState<string | null>(null);

  /**
   * Relecture de la page boutique (docs/SPEC.md, lot 3, étape 3) : la fiche est déjà affichée, elle se met à jour ensuite.
   * La pièce est relue juste avant l'enregistrement, pour ne pas écraser une modification faite entre-temps.
   */
  const relire = useCallback(
    async (a: Article, estActif: () => boolean) => {
      if (relectureTentee.current || !a.urlBoutique || !aRelire(a, new Date(), settings.relectureDelaiH)) return;
      relectureTentee.current = true;
      const lu = await extraire(a.urlBoutique, await lireJeton(), a.taille);
      if (!lu.ok) {
        if (estActif()) setEchecLecture(true);
        return;
      }
      const frais = await lireArticle(db, a.id);
      if (!frais || !aRelire(frais, new Date(), settings.relectureDelaiH)) return;
      const { article: maj, releve } = appliquerLecture(frais, lu.extraction, new Date(), randomUUID());
      await enregistrerArticle(db, maj, releve);
      if (!estActif()) return;
      setArticle(maj);
      setEchecLecture(false);
      setReleves(await lireReleves(db, a.id));
    },
    [db],
  );

  useFocusEffect(
    useCallback(() => {
      let actif = true;
      const estActif = () => actif;
      lireArticle(db, id).then(async (a) => {
        if (!actif) return;
        setArticle(a);
        if (!a) return;
        setReleves(await lireReleves(db, a.id));
        const o = a.alternativeDe ? await lireArticle(db, a.alternativeDe) : null;
        if (actif) setOrigine(o);
        // Le compteur ne sert qu'aux pièces de la Wishlist ; le lire ne consomme aucune recherche.
        if (a.statut === 'souhaite') {
          relire(a, estActif);
          const q = await lireQuotaRelais(await lireJeton());
          if (actif) setQuota(q);
        }
      });
      return () => {
        actif = false;
      };
    }, [db, id, relire]),
  );

  const retour = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (article === undefined) return <SafeAreaView style={styles.ecran} />;

  if (article === null) {
    return (
      <SafeAreaView style={styles.ecran}>
        <Entete gauche={<BoutonIcone nom="retour" libelle={texts.accessibilite.retour} onPress={retour} />} />
        <View style={styles.introuvable}>
          <RichText style={styles.phrase}>{texts.fiche.introuvable}</RichText>
        </View>
      </SafeAreaView>
    );
  }

  const acheter = () => {
    const c = texts.confirmations;
    Alert.alert(c.achat.titre, c.achat.message, [
      { text: c.annuler, style: 'cancel' },
      {
        text: c.achat.confirmer,
        onPress: async () => {
          await enregistrerArticle(db, marquerAchete(article, new Date()));
          retour();
        },
      },
    ]);
  };

  const remettre = () => {
    const c = texts.confirmations;
    Alert.alert(c.remise.titre, c.remise.message, [
      { text: c.annuler, style: 'cancel' },
      {
        text: c.remise.confirmer,
        onPress: async () => {
          await enregistrerArticle(db, remettreEnWishlist(article, new Date()));
          retour();
        },
      },
    ]);
  };

  const supprimer = () => {
    const c = texts.confirmations;
    Alert.alert(c.suppression.titre, c.suppression.message, [
      { text: c.annuler, style: 'cancel' },
      {
        text: c.suppression.confirmer,
        style: 'destructive',
        onPress: async () => {
          await supprimerArticle(db, article.id);
          effacerImage(article.id, article.imageLocale);
          retour();
        },
      },
    ]);
  };

  const ouvrirBoutique = async () => {
    try {
      if (article.urlBoutique) await Linking.openURL(article.urlBoutique);
    } catch {
      Alert.alert('', texts.fiche.lienIllisible.replace(/\*/g, ''));
    }
  };

  /** Recadrage depuis la photo agrandie ; une image seulement en ligne est d'abord téléchargée. */
  const ouvrirRecadrage = async () => {
    setPhotoAgrandie(false);
    const locale = article.imageLocale ?? (article.imageSource ? await telechargerImage(article.imageSource) : null);
    if (locale) setARecadrer(locale);
    else Alert.alert('', texts.recadrage.indisponible.replace(/\*/g, ''));
  };

  /** Photo recadrée : rangée sous un nouveau nom, la pièce enregistrée tout de suite, l'ancienne photo effacée. */
  const recadree = async (uri: string) => {
    const frais = await lireArticle(db, article.id);
    const rangee = frais ? await rangerPhoto(uri, `${article.id}-${Date.now()}`) : null;
    if (!frais || !rangee) {
      Alert.alert('', texts.recadrage.echec.replace(/\*/g, ''));
      return;
    }
    const maj: Article = { ...frais, imageLocale: rangee, dateMaj: new Date().toISOString() };
    try {
      await enregistrerArticle(db, maj);
    } catch {
      effacerFichier(rangee);
      Alert.alert('', texts.recadrage.echec.replace(/\*/g, ''));
      return;
    }
    if (frais.imageLocale) effacerFichier(frais.imageLocale);
    setARecadrer(null);
    setArticle(maj);
  };

  const achete = article.statut === 'achete';
  const enWishlist = article.statut === 'souhaite';
  // Prix et disponibilité actualisés : Wishlist seulement (le Vestiaire garde le prix payé).
  const variation = enWishlist ? variationPrix(article) : null;
  const dispo = enWishlist ? disponibiliteAffichee(article) : null;
  const verifieLe = enWishlist && echecLecture ? dateAchatLongue(article.dateVerif) : null;
  const quotaAtteint = quota !== null && niveauQuota(quota) === 'atteint';
  // Pièce épuisée : bandeau en tête de fiche ; la recherche n'est lancée qu'au toucher (économie du quota).
  const bandeau = bandeauEpuise(article);
  // Prix le plus bas observé par le catalogue partagé (Wishlist seulement) ; rien si l'information manque.
  const prixMin = prixMinObserve(article);
  const voirAlternatives = () => router.push(`/alternatives?id=${article.id}`);
  const dateAchat = dateAchatLongue(article.dateAchat);
  const photo = article.imageLocale ?? article.imageSource;
  const details: [string, string | null][] = [
    [texts.fiche.taille, article.taille],
    [texts.fiche.couleur, article.couleur],
    [texts.fiche.categorie, article.categorie],
    // Pièce achetée : la date d'achat remplace la priorité (docs/SPEC.md, « Fiche d'une pièce achetée »).
    achete
      ? [texts.fiche.achat, dateAchat ? texts.fiche.acheteLe(dateAchat) : texts.fiche.nonDate]
      : [texts.fiche.priorite, texts.priorites[article.priorite]],
  ];

  return (
    <SafeAreaView style={styles.ecran} edges={['top', 'bottom']}>
      <Entete
        gauche={<BoutonIcone nom="retour" libelle={texts.accessibilite.retour} onPress={retour} />}
        droite={<BoutonIcone nom="crayon" libelle={texts.fiche.modifier} onPress={() => router.push(`/formulaire?id=${article.id}`)} />}
      />
      <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
      <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled">
        {bandeau ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: quotaAtteint }}
            disabled={quotaAtteint}
            onPress={voirAlternatives}
            style={styles.bandeau}
          >
            <RichText style={[type.body, styles.texteBandeau, quotaAtteint && styles.discret]}>
              {bandeau.taille ? texts.fiche.bandeauEpuiseEn(bandeau.taille) : texts.fiche.bandeauEpuise}
            </RichText>
            {quotaAtteint ? null : <Icone nom="suivant" taille={18} />}
          </Pressable>
        ) : null}
        {photo ? (
          <Pressable accessibilityRole="imagebutton" accessibilityLabel={texts.accessibilite.agrandirPhoto} onPress={() => setPhotoAgrandie(true)}>
            <PhotoArticle article={article} hauteur={420} tailleLettre={120} />
          </Pressable>
        ) : (
          <PhotoArticle article={article} hauteur={420} tailleLettre={120} />
        )}

        {article.marque ? <Etiquette style={styles.marque}>{article.marque}</Etiquette> : null}
        <Text style={[type.sheetName, styles.nom]}>{article.nom}</Text>
        {article.prix === null ? (
          <Text style={[type.body, { color: colors.inkMuted }]}>{texts.fiche.prixACompleter}</Text>
        ) : (
          <View style={styles.prixLigne}>
            <Text style={[type.sheetPrice, { color: colors.ink }]}>{formaterPrix(article.prix)}</Text>
            {variation?.sens === 'baisse' && article.prixAjout !== null ? (
              <Text style={[type.body, styles.prixBarre]}>{formaterPrix(article.prixAjout)}</Text>
            ) : null}
          </View>
        )}
        {variation ? (
          variation.sens === 'baisse' ? (
            <RichText style={[type.body, styles.texteFort]}>{texts.fiche.baisse(formaterPrix(variation.euros))}</RichText>
          ) : (
            <Text style={[type.body, styles.discret]}>{texts.fiche.hausse(formaterPrix(variation.euros))}</Text>
          )
        ) : null}
        {/* « Épuisé » est déjà dit par le bandeau : seul « En stock en M » reste sous le prix. */}
        {dispo && !bandeau ? (
          <Text style={[type.body, dispo.etat === 'epuise' ? styles.texteFort : styles.discret]}>
            {dispo.taille
              ? dispo.etat === 'epuise'
                ? texts.fiche.epuiseEn(dispo.taille)
                : texts.fiche.enStockEn(dispo.taille)
              : texts.fiche.epuise}
          </Text>
        ) : null}
        {verifieLe ? <Text style={[type.body, styles.discret]}>{texts.fiche.verifieLe(verifieLe)}</Text> : null}

        {origine ? (
          <Pressable accessibilityRole="link" onPress={() => router.push(`/article/${origine.id}`)} style={styles.origine}>
            <Etiquette>{texts.fiche.alternativeA}</Etiquette>
            <Text style={[type.body, styles.texteOrigine]} numberOfLines={1}>
              {origine.nom}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.details}>
          {details.map(([libelle, valeur]) => (
            <View key={libelle} style={styles.ligne}>
              <Etiquette>{libelle}</Etiquette>
              <Text style={[type.body, { color: valeur ? colors.ink : colors.inkMuted }]}>{valeur ?? texts.fiche.aCompleter}</Text>
            </View>
          ))}
        </View>

        {article.notes ? (
          <View style={styles.notes}>
            <Etiquette>{texts.fiche.notes}</Etiquette>
            <Text style={[type.body, styles.texteNotes]}>{article.notes}</Text>
          </View>
        ) : null}

        {enWishlist && releves.length > 0 ? (
          <View style={styles.historique}>
            <Etiquette>{texts.fiche.historique}</Etiquette>
            <View style={[styles.details, styles.sansMarge]}>
              {releves.map((r) => (
                <View key={r.id} style={styles.ligne}>
                  <Text style={[type.body, styles.discret]}>{dateAchatLongue(r.date) ?? ''}</Text>
                  <Text style={[type.body, { color: r.prix === null ? colors.inkMuted : colors.ink }]}>
                    {r.prix === null ? texts.fiche.sansPrix : formaterPrix(r.prix)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {prixMin ? (
          <RichText style={[type.body, styles.prixMin]}>
            {texts.fiche.prixMinObserve.replace('{prix}', formaterPrix(prixMin.euros)).replace('{mois}', prixMin.mois)}
          </RichText>
        ) : null}

        {article.urlBoutique ? (
          <Pressable accessibilityRole="link" onPress={ouvrirBoutique} style={styles.lien}>
            <Text style={[type.button, styles.texteLien]}>{texts.fiche.voirEnBoutique}</Text>
          </Pressable>
        ) : null}

        {achete ? <SectionReference article={article} /> : null}
        {enWishlist ? <SectionMesuresArticle article={article} /> : null}

        <View style={styles.actions}>
          {achete ? null : <Bouton libelle={texts.fiche.acheter} onPress={acheter} />}
          {enWishlist ? (
            <View style={styles.alternatives}>
              <Bouton
                libelle={texts.alternatives.voir}
                variante="secondaire"
                desactive={quotaAtteint}
                onPress={voirAlternatives}
              />
              {quota ? (
                <Text style={[type.body, styles.discret]}>
                  {texts.alternatives.recherches
                    .replace('{utilise}', String(quota.utilise))
                    .replace('{limite}', String(quota.limite))}
                  {quotaAtteint ? '' : ` · ${texts.alternatives.cout}`}
                </Text>
              ) : null}
              {quotaAtteint ? <RichText style={[type.body, styles.discret]}>{texts.alternatives.quotaAtteint}</RichText> : null}
            </View>
          ) : null}
          {achete ? <Bouton libelle={texts.fiche.remettre} variante="secondaire" onPress={remettre} /> : null}
          <Bouton libelle={texts.fiche.supprimer} variante="danger" onPress={supprimer} />
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
      {photo ? (
        <PhotoPleinEcran uri={photo} visible={photoAgrandie} onFermer={() => setPhotoAgrandie(false)} onRecadrer={ouvrirRecadrage} />
      ) : null}
      {aRecadrer ? (
        <Recadrage
          key={aRecadrer}
          uri={aRecadrer}
          formatDepart={achete ? '3:4' : 'libre'}
          onFermer={() => setARecadrer(null)}
          onRecadree={recadree}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: colors.paper },
  contenu: { padding: spacing.screen, paddingBottom: 48 },
  marque: { marginTop: 24 },
  bandeau: {
    minHeight: spacing.touchTarget,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: spacing.hairline,
    borderBottomWidth: spacing.hairline,
    borderColor: colors.ink,
  },
  texteBandeau: { flexShrink: 1, color: colors.ink, fontSize: 14 },
  nom: { color: colors.ink, marginTop: 6, marginBottom: 6 },
  details: { marginTop: 24, borderTopWidth: spacing.hairline, borderTopColor: colors.ink },
  ligne: {
    minHeight: spacing.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: spacing.hairline,
    borderBottomColor: colors.ink,
  },
  notes: { marginTop: 24, gap: 8 },
  texteNotes: { color: colors.ink },
  lien: { marginTop: 24, minHeight: spacing.touchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  texteLien: { color: colors.ink, textDecorationLine: 'underline' },
  actions: { marginTop: 32, gap: 12 },
  alternatives: { gap: 8 },
  prixLigne: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  prixBarre: { color: colors.inkMuted, textDecorationLine: 'line-through' },
  texteFort: { color: colors.ink },
  historique: { marginTop: 24, gap: 8 },
  prixMin: { color: colors.ink, marginTop: 16 },
  sansMarge: { marginTop: 0 },
  discret: { color: colors.inkMuted },
  origine: {
    marginTop: 12,
    minHeight: spacing.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  texteOrigine: { flexShrink: 1, color: colors.ink, textDecorationLine: 'underline' },
  introuvable: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.screen },
  phrase: { ...type.body, fontSize: 22, lineHeight: 30, color: colors.ink, textAlign: 'center' },
});
