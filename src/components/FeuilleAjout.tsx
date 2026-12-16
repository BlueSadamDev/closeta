import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { effacerBrouillon, lireBrouillons } from '@/db/brouillons';
import { anciennete, photosDuBrouillon, titreBrouillon, type BrouillonEnregistre } from '@/domain/brouillon';
import { texts } from '@/domain/texts';
import { cheminPhotoBrouillon, effacerPhotosBrouillon } from '@/photo/brouillon';
import { colors, spacing, type } from '@/theme';

import { BoutonIcone } from './BoutonIcone';
import { Etiquette } from './Etiquette';
import { Icone, type NomIcone } from './Icone';
import { PhotoArticle } from './PhotoArticle';

type Props = {
  visible: boolean;
  onFermer: () => void;
  onLien: () => void;
  onPhoto: () => void;
  onManuel: () => void;
};

/**
 * Feuille du bas « Ajouter une pièce » : les brouillons à reprendre (docs/SPEC.md, « Lot 4b », « Étape 3 »),
 * puis une ligne par mode d'ajout (DESIGN.md, « Feuille du bas »).
 */
export function FeuilleAjout({ visible, onFermer, onLien, onPhoto, onManuel }: Props) {
  const { bottom } = useSafeAreaInsets();
  const db = useSQLiteContext();
  const [brouillons, setBrouillons] = useState<BrouillonEnregistre[]>([]);

  // Relus à chaque ouverture de la feuille.
  useEffect(() => {
    if (!visible) return;
    let actif = true;
    lireBrouillons(db)
      .then((b) => {
        if (actif) setBrouillons(b);
      })
      .catch(() => {
        if (actif) setBrouillons([]);
      });
    return () => {
      actif = false;
    };
  }, [db, visible]);

  const reprendre = (b: BrouillonEnregistre) => {
    onFermer();
    router.push({
      pathname: '/formulaire',
      params: { brouillon: b.id, creeLe: b.creeLe, destination: b.destination, contenu: JSON.stringify(b.contenu) },
    });
  };

  const effacer = (b: BrouillonEnregistre) => {
    const c = texts.confirmations;
    Alert.alert(c.effacementBrouillon.titre, c.effacementBrouillon.message, [
      { text: c.annuler, style: 'cancel' },
      {
        text: c.effacementBrouillon.confirmer,
        style: 'destructive',
        onPress: async () => {
          await effacerBrouillon(db, b.id);
          effacerPhotosBrouillon(b.id);
          setBrouillons((liste) => liste.filter((x) => x.id !== b.id));
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onFermer}>
      <Pressable style={styles.voile} onPress={onFermer} accessible={false} />
      <View style={[styles.feuille, { paddingBottom: bottom + 16 }]}>
        <View style={styles.entete}>
          <Etiquette style={styles.titre}>{texts.ajout.titre}</Etiquette>
          <BoutonIcone nom="fermer" libelle={texts.accessibilite.fermerAjout} onPress={onFermer} />
        </View>
        {brouillons.length > 0 ? (
          <View style={styles.brouillons}>
            <Etiquette style={styles.titreBrouillons}>{texts.ajout.brouillons.titre(brouillons.length)}</Etiquette>
            <ScrollView style={styles.listeBrouillons} nestedScrollEnabled>
              {brouillons.map((b) => (
                <LigneBrouillon key={b.id} brouillon={b} onReprendre={() => reprendre(b)} onEffacer={() => effacer(b)} />
              ))}
            </ScrollView>
          </View>
        ) : null}
        <LigneMode icone="lien" {...texts.ajout.lien} onPress={onLien} />
        <LigneMode icone="photo" {...texts.ajout.photo} onPress={onPhoto} />
        <LigneMode icone="crayon" {...texts.ajout.manuel} onPress={onManuel} />
      </View>
    </Modal>
  );
}

function LigneBrouillon({
  brouillon,
  onReprendre,
  onEffacer,
}: {
  brouillon: BrouillonEnregistre;
  onReprendre: () => void;
  onEffacer: () => void;
}) {
  const t = texts.ajout.brouillons;
  const c = brouillon.contenu;
  const titre = titreBrouillon(c) ?? t.sansNom;
  const photo = photosDuBrouillon(c)[0];
  const age = anciennete(brouillon.majLe, new Date());
  const quand = age.unite === 'instant' ? t.anciennete.instant : t.anciennete[age.unite](age.n);
  return (
    <View style={styles.ligne}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={texts.accessibilite.reprendreBrouillon(titre)}
        onPress={onReprendre}
        style={({ pressed }) => [styles.reprendre, pressed && styles.estompe]}
      >
        <PhotoArticle
          article={{ id: brouillon.id, nom: titre, imageLocale: photo ? cheminPhotoBrouillon(photo) : null, imageSource: c.imageSource }}
          hauteur={48}
          tailleLettre={22}
          style={styles.miniature}
        />
        <View style={styles.textes}>
          <Text style={[type.button, styles.libelle]} numberOfLines={1}>
            {titre}
          </Text>
          <Text style={[type.body, styles.phrase]} numberOfLines={1}>
            {`${t.destinations[brouillon.destination]} · ${quand}`}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={texts.accessibilite.effacerBrouillon(titre)}
        onPress={onEffacer}
        style={({ pressed }) => [styles.effacer, pressed && styles.estompe]}
      >
        <Text style={[type.button, styles.phrase]}>{t.effacer}</Text>
      </Pressable>
    </View>
  );
}

function LigneMode({
  icone,
  libelle,
  phrase,
  onPress,
  desactive = false,
}: {
  icone: NomIcone;
  libelle: string;
  phrase: string;
  onPress?: () => void;
  desactive?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: desactive }}
      disabled={desactive}
      onPress={onPress}
      style={({ pressed }) => [styles.ligne, (pressed || desactive) && styles.estompe]}
    >
      <Icone nom={icone} />
      <View style={styles.textes}>
        <Text style={[type.button, styles.libelle]}>{libelle}</Text>
        <Text style={[type.body, styles.phrase]}>{phrase}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  voile: { flex: 1, backgroundColor: 'rgba(21, 19, 15, 0.3)' },
  feuille: {
    backgroundColor: colors.paper,
    borderTopWidth: spacing.hairline,
    borderTopColor: colors.ink,
    paddingHorizontal: spacing.screen,
  },
  entete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -10, paddingTop: 6 },
  titre: { color: colors.ink },
  ligne: {
    height: spacing.sheetRowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderTopWidth: spacing.hairline,
    borderTopColor: colors.photo1,
  },
  estompe: { opacity: 0.4 },
  brouillons: { borderTopWidth: spacing.hairline, borderTopColor: colors.photo1, paddingTop: 10 },
  titreBrouillons: { marginBottom: 2 },
  listeBrouillons: { maxHeight: spacing.sheetRowHeight * 3 },
  reprendre: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, height: '100%' },
  miniature: { width: 36 },
  effacer: { minHeight: spacing.touchTarget, minWidth: spacing.touchTarget, justifyContent: 'center', alignItems: 'flex-end', paddingLeft: 12 },
  textes: { flex: 1 },
  libelle: { color: colors.ink },
  phrase: { color: colors.inkMuted, fontSize: 14, lineHeight: 20 },
});
