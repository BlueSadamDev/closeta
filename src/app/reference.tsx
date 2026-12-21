import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Bouton } from '@/components/Bouton';
import { BoutonIcone } from '@/components/BoutonIcone';
import { Champ, Saisie } from '@/components/Champ';
import { Entete } from '@/components/Entete';
import { Etiquette } from '@/components/Etiquette';
import { RichText } from '@/components/RichText';
import { lireArticle } from '@/db/articles';
import { definirReference, enregistrerMesures, lireMesures, lireReference } from '@/db/mesures';
import type { Article } from '@/domain/article';
import {
  cleCategorie,
  familleDe,
  MESURES_PAR_FAMILLE,
  saisieDeMesure,
  verifierSaisie,
  type NomMesure,
} from '@/domain/mesures';
import { texts } from '@/domain/texts';
import { colors, spacing, type } from '@/theme';

type Saisies = Partial<Record<NomMesure, string>>;

/**
 * Saisie des mesures d'une pièce du Vestiaire et désignation comme référence de sa catégorie
 * (docs/SPEC.md, « Lot 5 », « Étape 1 »). Un champ laissé vide reste une mesure à compléter.
 */
export default function Reference() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  // undefined = en cours de lecture, null = introuvable.
  const [article, setArticle] = useState<Article | null | undefined>(undefined);
  const [saisies, setSaisies] = useState<Saisies>({});
  const [invalides, setInvalides] = useState<NomMesure[]>([]);
  const [echec, setEchec] = useState(false);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    let actif = true;
    lireArticle(db, id).then(async (a) => {
      if (!actif) return;
      if (a) {
        const mesures = await lireMesures(db, a.id);
        if (!actif) return;
        const lues: Saisies = {};
        for (const nom of MESURES_PAR_FAMILLE[familleDe(a.type, a.categorie) ?? 'haut']) lues[nom] = saisieDeMesure(mesures[nom]);
        setSaisies(lues);
      }
      setArticle(a);
    });
    return () => {
      actif = false;
    };
  }, [db, id]);

  const retour = () => (router.canGoBack() ? router.back() : router.replace('/vestiaire'));
  const entete = <Entete gauche={<BoutonIcone nom="retour" libelle={texts.accessibilite.retour} onPress={retour} />} />;

  if (article === undefined) return <SafeAreaView style={styles.ecran} />;

  const famille = article ? familleDe(article.type, article.categorie) : null;
  if (!article || article.statut !== 'achete' || famille === null) {
    return (
      <SafeAreaView style={styles.ecran}>
        {entete}
        <View style={styles.message}>
          <RichText style={styles.phrase}>
            {!article ? texts.mesures.introuvable : article.statut !== 'achete' ? texts.mesures.nonVestiaire : texts.mesures.choisirCategorie}
          </RichText>
        </View>
      </SafeAreaView>
    );
  }

  const cle = cleCategorie(article.categorie) as string;

  const sauver = async () => {
    setEnCours(true);
    try {
      const verification = verifierSaisie(famille, saisies);
      if (!verification.ok) return;
      await enregistrerMesures(db, article.id, verification.mesures);
      await definirReference(db, cle, article.id, new Date());
      retour();
    } catch {
      setEchec(true);
    } finally {
      setEnCours(false);
    }
  };

  const enregistrer = async () => {
    setEchec(false);
    const verification = verifierSaisie(famille, saisies);
    if (!verification.ok) {
      setInvalides(verification.invalides);
      return;
    }
    setInvalides([]);
    // Une autre pièce est déjà la référence de cette catégorie : elle n'est remplacée qu'après confirmation.
    const actuelle = await lireReference(db, cle);
    const autre = actuelle && actuelle.articleId !== article.id ? await lireArticle(db, actuelle.articleId) : null;
    if (!autre) {
      await sauver();
      return;
    }
    const c = texts.confirmations.remplacerReference;
    Alert.alert(c.titre, c.message(autre.nom), [
      { text: texts.confirmations.annuler, style: 'cancel' },
      { text: c.confirmer, onPress: sauver },
    ]);
  };

  return (
    <SafeAreaView style={styles.ecran} edges={['top', 'bottom']}>
      {entete}
      <KeyboardAvoidingView behavior="padding" style={styles.ecran}>
        <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled">
          <Etiquette style={styles.surTitre}>{texts.mesures.surTitre}</Etiquette>
          <Text style={[type.sheetName, styles.titre]}>{texts.mesures.titreSaisie(article.categorie ?? '')}</Text>
          <Text style={[type.body, styles.piece]} numberOfLines={2}>
            {article.nom}
          </Text>
          <RichText style={[type.body, styles.intro]}>{texts.mesures.intro}</RichText>

          {MESURES_PAR_FAMILLE[famille].map((nom) => (
            <Champ key={nom} libelle={texts.mesures.noms[nom]} erreur={invalides.includes(nom) ? texts.mesures.mesureRefusee : undefined}>
              <Text style={[type.body, styles.aide]}>{texts.mesures.aides[nom]}</Text>
              <Saisie
                value={saisies[nom] ?? ''}
                onChangeText={(v) => setSaisies((s) => ({ ...s, [nom]: v }))}
                placeholder={texts.mesures.exemple}
                keyboardType="decimal-pad"
                enErreur={invalides.includes(nom)}
                accessibilityLabel={texts.mesures.noms[nom]}
              />
            </Champ>
          ))}

          {echec ? <RichText style={[type.body, styles.echec]}>{texts.mesures.echec}</RichText> : null}

          <View style={styles.boutons}>
            <Bouton libelle={texts.mesures.enregistrer} desactive={enCours} onPress={enregistrer} />
            <Bouton libelle={texts.mesures.annuler} variante="secondaire" onPress={retour} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: colors.paper },
  contenu: { padding: spacing.screen, paddingBottom: 48 },
  surTitre: { marginTop: 8 },
  titre: { color: colors.ink, marginTop: 6 },
  piece: { color: colors.inkMuted },
  intro: { color: colors.ink, marginTop: 16 },
  aide: { color: colors.inkMuted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  echec: { color: colors.danger, marginTop: 16 },
  boutons: { marginTop: 32, gap: 12 },
  message: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.screen },
  phrase: { ...type.body, fontSize: 22, lineHeight: 30, color: colors.ink, textAlign: 'center' },
});
