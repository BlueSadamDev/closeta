import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import type { Article } from '@/domain/article';
import { cleCategorie, familleDe, mesuresDeLaFamille, type Mesures } from '@/domain/mesures';
import { texts } from '@/domain/texts';
import { lireMesures, referenceDeLaPiece, retirerReference } from '@/db/mesures';
import { colors, type } from '@/theme';

import { Bouton } from './Bouton';
import { Etiquette } from './Etiquette';
import { LignesMesures } from './LignesMesures';
import { RichText } from './RichText';

/**
 * « Ma référence » sur la fiche d'une pièce du Vestiaire (docs/SPEC.md, « Lot 5 », « Étape 1 ») :
 * désigner la pièce comme référence de sa catégorie, voir ses mesures, les modifier, la retirer.
 */
export function SectionReference({ article }: { article: Article }) {
  const db = useSQLiteContext();
  const famille = familleDe(article.type, article.categorie);
  const [estReference, setEstReference] = useState(false);
  const [mesures, setMesures] = useState<Mesures>({});

  const charger = useCallback(() => {
    let actif = true;
    referenceDeLaPiece(db, article.id).then(async (ref) => {
      if (!actif) return;
      // Une référence d'une autre catégorie (catégorie modifiée depuis) n'est plus la sienne.
      const sienne = ref !== null && ref.categorie === cleCategorie(article.categorie);
      setEstReference(sienne);
      setMesures(sienne ? await lireMesures(db, article.id) : {});
    });
    return () => {
      actif = false;
    };
  }, [db, article.id, article.categorie]);
  useFocusEffect(charger);

  const ouvrirSaisie = () => router.push(`/reference?id=${article.id}`);

  const retirer = () => {
    const c = texts.confirmations.retirerReference;
    const cle = cleCategorie(article.categorie);
    if (cle === null) return;
    Alert.alert(c.titre, c.message, [
      { text: texts.confirmations.annuler, style: 'cancel' },
      {
        text: c.confirmer,
        onPress: async () => {
          await retirerReference(db, cle);
          setEstReference(false);
          setMesures({});
        },
      },
    ]);
  };

  if (famille === null) {
    return (
      <View style={styles.section}>
        <Etiquette>{texts.mesures.sectionFiche}</Etiquette>
        <RichText style={[type.body, styles.texte]}>
          {article.categorie?.trim() ? texts.mesures.categorieLibre : texts.mesures.choisirCategorie}
        </RichText>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Etiquette>{estReference ? texts.mesures.referencePour(article.categorie ?? '') : texts.mesures.sectionFiche}</Etiquette>
      {estReference ? (
        <>
          <LignesMesures famille={famille} mesures={mesuresDeLaFamille(famille, mesures)} />
          <View style={styles.boutons}>
            <Bouton libelle={texts.mesures.modifier} variante="secondaire" onPress={ouvrirSaisie} />
            <Bouton libelle={texts.mesures.retirer} variante="secondaire" onPress={retirer} />
          </View>
        </>
      ) : (
        <View style={styles.boutons}>
          <Bouton libelle={texts.mesures.definir} variante="secondaire" onPress={ouvrirSaisie} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 32, gap: 8 },
  texte: { color: colors.inkMuted },
  boutons: { marginTop: 12, gap: 12 },
});
