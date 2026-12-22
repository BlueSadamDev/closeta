import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Bouton } from '@/components/Bouton';
import { BoutonIcone } from '@/components/BoutonIcone';
import { Entete } from '@/components/Entete';
import { Etiquette } from '@/components/Etiquette';
import { LignesMesures } from '@/components/LignesMesures';
import { PhotoArticle } from '@/components/PhotoArticle';
import { RichText } from '@/components/RichText';
import { lireArticle, lireVestiaire } from '@/db/articles';
import { lireMesures, lireReferences, retirerReference } from '@/db/mesures';
import type { Article } from '@/domain/article';
import { familleDe, mesuresDeLaFamille, type Famille, type Mesures } from '@/domain/mesures';
import { texts } from '@/domain/texts';
import { colors, spacing, type } from '@/theme';

type Candidate = { article: Article };
type Ligne = { categorie: string; article: Article; famille: Famille; mesures: Mesures };

/**
 * « Mes mesures » : une pièce de référence par catégorie, avec ses mesures (docs/SPEC.md, « Lot 5 », « Étape 1 »).
 * Modifier rouvre la saisie ; retirer ne touche pas à la pièce.
 */
export default function MesMesures() {
  const db = useSQLiteContext();
  // null = en cours de lecture.
  const [lignes, setLignes] = useState<Ligne[] | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);

  const charger = useCallback(() => {
    let actif = true;
    (async () => {
      const resultat: Ligne[] = [];
      for (const ref of await lireReferences(db)) {
        const article = await lireArticle(db, ref.articleId);
        const famille = article ? familleDe(article.type, article.categorie) : null;
        if (!article || famille === null) continue;
        resultat.push({ categorie: ref.categorie, article, famille, mesures: await lireMesures(db, article.id) });
      }
      // Même ordre que l'affichage de la catégorie : alphabétique.
      resultat.sort((a, b) => (a.article.categorie ?? '').localeCompare(b.article.categorie ?? '', 'fr'));
      const prises = new Set(resultat.map((r) => r.article.id));
      const autres = (await lireVestiaire(db)).filter((a) => !prises.has(a.id) && familleDe(a.type, a.categorie) !== null);
      if (actif) {
        setLignes(resultat);
        setCandidates(autres.map((article) => ({ article })));
      }
    })();
    return () => {
      actif = false;
    };
  }, [db]);
  useFocusEffect(charger);

  const retirer = (ligne: Ligne) => {
    const c = texts.confirmations.retirerReference;
    Alert.alert(c.titre, c.message, [
      { text: texts.confirmations.annuler, style: 'cancel' },
      {
        text: c.confirmer,
        onPress: async () => {
          await retirerReference(db, ligne.categorie);
          setLignes((l) => (l ? l.filter((x) => x.categorie !== ligne.categorie) : l));
        },
      },
    ]);
  };

  const retour = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={styles.ecran} edges={['top', 'bottom']}>
      <Entete gauche={<BoutonIcone nom="retour" libelle={texts.accessibilite.retour} onPress={retour} />} />
      <ScrollView contentContainerStyle={styles.contenu}>
        <Etiquette style={styles.surTitre}>{texts.mesures.surTitre}</Etiquette>
        <Text style={[type.screenTitle, styles.titre]}>{texts.mesures.titre}</Text>
        <RichText style={[type.body, styles.intro]}>{texts.mesures.intro}</RichText>

        {lignes !== null && lignes.length === 0 ? (
          <RichText style={[type.body, styles.vide]}>{texts.mesures.vide}</RichText>
        ) : null}

        {(lignes ?? []).map((l) => (
          <View key={l.categorie} style={styles.bloc}>
            <View style={styles.entetePiece}>
              <PhotoArticle article={l.article} hauteur={96} tailleLettre={32} style={styles.vignette} />
              <View style={styles.titrePiece}>
                <Etiquette>{texts.mesures.referencePour(l.article.categorie ?? '')}</Etiquette>
                {l.article.marque ? <Etiquette>{l.article.marque}</Etiquette> : null}
                <Text style={[type.gridName, { color: colors.ink }]} numberOfLines={2}>
                  {l.article.nom}
                </Text>
              </View>
            </View>
            <LignesMesures famille={l.famille} mesures={mesuresDeLaFamille(l.famille, l.mesures)} />
            <View style={styles.boutons}>
              <Bouton libelle={texts.mesures.modifier} variante="secondaire" onPress={() => router.push(`/reference?id=${l.article.id}`)} />
              <Bouton libelle={texts.mesures.retirer} variante="secondaire" onPress={() => retirer(l)} />
            </View>
          </View>
        ))}

        {lignes !== null ? (
          <View style={styles.bloc}>
            <Etiquette>{texts.mesures.ajouterTitre}</Etiquette>
            {candidates.length === 0 ? <RichText style={type.body}>{texts.mesures.ajouterAucune}</RichText> : null}
            {candidates.map((c) => (
              <Pressable
                key={c.article.id}
                accessibilityRole="button"
                onPress={() => router.push(`/reference?id=${c.article.id}`)}
                style={styles.entetePiece}
              >
                <PhotoArticle article={c.article} hauteur={64} tailleLettre={24} style={styles.miniature} />
                <View style={styles.titrePiece}>
                  <Etiquette>{c.article.categorie ?? ''}</Etiquette>
                  <Text style={[type.gridName, { color: colors.ink }]} numberOfLines={2}>
                    {c.article.nom}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: colors.paper },
  contenu: { padding: spacing.screen, paddingBottom: 48 },
  surTitre: { marginTop: 8 },
  titre: { color: colors.ink, marginTop: 6 },
  intro: { color: colors.ink, marginTop: 12 },
  vide: { color: colors.ink, marginTop: 40 },
  bloc: { marginTop: 36, gap: 14 },
  entetePiece: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  vignette: { width: 72 },
  miniature: { width: 48 },
  titrePiece: { flex: 1, gap: 4 },
  boutons: { gap: 12 },
});
