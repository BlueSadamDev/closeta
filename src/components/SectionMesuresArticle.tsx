import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Article } from '@/domain/article';
import { comparer, type EcartMesure } from '@/domain/ecart';
import {
  cleCategorie,
  familleDe,
  formaterMesure,
  mesuresDeLaFamille,
  MESURES_PAR_FAMILLE,
  saisieDeMesure,
  verifierSaisie,
  type Mesures,
  type NomMesure,
} from '@/domain/mesures';
import { texts } from '@/domain/texts';
import { lireArticle } from '@/db/articles';
import { enregistrerMesures, lireMesures, lireReference } from '@/db/mesures';
import { colors, spacing, type } from '@/theme';

import { Bouton } from './Bouton';
import { ChampsMesures, type SaisiesMesures } from './ChampsMesures';
import { Etiquette } from './Etiquette';
import { LectureGuide } from './LectureGuide';
import { LignesMesures } from './LignesMesures';
import { RichText } from './RichText';

const t = texts.mesures;

/** Texte de l'écart d'une mesure : « 3 cm plus ample », « Identique » ; « À compléter » s'il manque une mesure. */
function texteEcart(l: EcartMesure): string {
  if (l.etat === 'a_completer') return t.aCompleter;
  if (l.etat === 'identique') return t.ecart.identique;
  const cm = formaterMesure(l.cm);
  if (l.sens === 'largeur') return l.etat === 'plus' ? t.ecart.plusAmple(cm) : t.ecart.plusEtroit(cm);
  return l.etat === 'plus' ? t.ecart.plusLong(cm) : t.ecart.plusCourt(cm);
}

/**
 * Mesures de la boutique et écart avec la référence, sur la fiche d'une pièce de la Wishlist
 * (docs/SPEC.md, « Lot 5 », « Étape 2 »). Saisie à la main, directement sur la fiche.
 */
export function SectionMesuresArticle({ article }: { article: Article }) {
  const db = useSQLiteContext();
  const famille = familleDe(article.type, article.categorie);
  const cle = cleCategorie(article.categorie);
  const [mesures, setMesures] = useState<Mesures>({});
  // Pièce de référence de la catégorie et ses mesures ; null = aucune.
  const [reference, setReference] = useState<{ nom: string; mesures: Mesures } | null>(null);
  const [saisies, setSaisies] = useState<SaisiesMesures | null>(null); // null = pas en saisie
  const [invalides, setInvalides] = useState<NomMesure[]>([]);
  const [echec, setEchec] = useState(false);

  const charger = useCallback(() => {
    let actif = true;
    (async () => {
      const siennes = await lireMesures(db, article.id);
      const ref = cle ? await lireReference(db, cle) : null;
      const pieceRef = ref ? await lireArticle(db, ref.articleId) : null;
      const mesuresRef = pieceRef ? await lireMesures(db, pieceRef.id) : {};
      if (!actif) return;
      setMesures(siennes);
      setReference(pieceRef ? { nom: pieceRef.nom, mesures: mesuresRef } : null);
    })();
    return () => {
      actif = false;
    };
  }, [db, article.id, cle]);
  useFocusEffect(charger);

  if (famille === null) {
    return (
      <View style={styles.section}>
        <Etiquette>{t.sectionBoutique}</Etiquette>
        <RichText style={[type.body, styles.discret]}>
          {article.categorie?.trim() ? t.categorieLibre : t.choisirCategorieAjout}
        </RichText>
      </View>
    );
  }

  const siennes = mesuresDeLaFamille(famille, mesures);
  const aDesMesures = Object.keys(siennes).length > 0;

  const commencer = () => {
    const depart: SaisiesMesures = {};
    for (const nom of MESURES_PAR_FAMILLE[famille]) depart[nom] = saisieDeMesure(siennes[nom]);
    setSaisies(depart);
    setInvalides([]);
    setEchec(false);
  };

  const enregistrer = async () => {
    if (!saisies) return;
    const verification = verifierSaisie(famille, saisies);
    if (!verification.ok) {
      setInvalides(verification.invalides);
      return;
    }
    try {
      await enregistrerMesures(db, article.id, verification.mesures);
      setMesures(verification.mesures);
      setSaisies(null);
    } catch {
      setEchec(true);
    }
  };

  const comparaison = reference ? comparer(famille, siennes, mesuresDeLaFamille(famille, reference.mesures)) : null;

  return (
    <>
      <View style={styles.section}>
        <Etiquette>{t.sectionBoutique}</Etiquette>
        {saisies ? (
          <>
            <RichText style={[type.body, styles.discret]}>
              {article.taille?.trim() ? t.boutiqueIntroTaille(article.taille.trim()) : t.boutiqueIntro}
            </RichText>
            <LectureGuide
              famille={famille}
              taille={article.taille}
              lien={article.urlBoutique}
              onPropose={(proposees) => {
                setSaisies(proposees);
                setInvalides([]);
              }}
            />
            <ChampsMesures
              famille={famille}
              saisies={saisies}
              invalides={invalides}
              onChange={(nom, v) => setSaisies((s) => ({ ...s, [nom]: v }))}
            />
            {echec ? <RichText style={[type.body, styles.echec]}>{t.echec}</RichText> : null}
            <View style={styles.boutons}>
              <Bouton libelle={t.enregistrer} onPress={enregistrer} />
              <Bouton libelle={t.annuler} variante="secondaire" onPress={() => setSaisies(null)} />
            </View>
          </>
        ) : (
          <>
            <LignesMesures famille={famille} mesures={siennes} />
            <View style={styles.boutons}>
              <Bouton libelle={aDesMesures ? t.modifierBoutique : t.saisirBoutique} variante="secondaire" onPress={commencer} />
            </View>
          </>
        )}
      </View>

      {saisies ? null : (
        <View style={styles.section}>
          <Etiquette>{t.sectionEcart}</Etiquette>
          {comparaison && reference ? (
            <>
              <Text style={[type.body, styles.discret]} numberOfLines={2}>
                {t.referenceNom(reference.nom)}
              </Text>
              {comparaison.synthese ? <RichText style={[type.body, styles.synthese]}>{t.synthese[comparaison.synthese]}</RichText> : null}
              <View style={styles.liste}>
                {comparaison.lignes.map((l) => (
                  <View key={l.nom} style={styles.ligne}>
                    <Etiquette>{t.noms[l.nom]}</Etiquette>
                    <Text style={[type.body, { color: l.etat === 'a_completer' ? colors.inkMuted : colors.ink }]}>{texteEcart(l)}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <RichText style={[type.body, styles.discret]}>{t.sansReference(article.categorie?.trim() ?? '')}</RichText>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 32, gap: 8 },
  discret: { color: colors.inkMuted },
  synthese: { color: colors.ink, fontSize: 18, lineHeight: 26 },
  echec: { color: colors.danger, marginTop: 16 },
  boutons: { marginTop: 12, gap: 12 },
  liste: { borderTopWidth: spacing.hairline, borderTopColor: colors.ink },
  ligne: {
    minHeight: spacing.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: spacing.hairline,
    borderBottomColor: colors.ink,
  },
});
