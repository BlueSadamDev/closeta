import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '@/components/Bouton';
import { RichText } from '@/components/RichText';
import { Champ, Saisie } from '@/components/Champ';
import { Choix } from '@/components/Choix';
import { choisirSauvegarde, ouvrirSauvegardeChiffree, remplacerParSauvegarde, sauvegarder, type Acces } from '@/db/fichier';
import { motDePasseValide } from '@/domain/chiffrement';
import type { Lecture } from '@/domain/sauvegarde';
import { texts } from '@/domain/texts';
import { colors, fonts, type } from '@/theme';

const t = texts.reglages.sauvegarde;

type EnCours = 'preparation' | 'lecture' | 'remplacement' | null;

/**
 * Réglages, section « Sauvegarde » (docs/SPEC.md, « Lot 3 », « Étape 11 ») :
 * « Sauvegarder » propose le fichier au partage Android ; « Restaurer » lit un fichier, en donne le résumé
 * et, après confirmation, remplace toutes les données du téléphone.
 */
export function SectionSauvegarde() {
  const db = useSQLiteContext();
  const [enCours, setEnCours] = useState<EnCours>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [protegee, setProtegee] = useState(false);
  const [motDePasse, setMotDePasse] = useState('');
  // Fichier chiffré choisi, en attente de son mot de passe.
  const [attente, setAttente] = useState<string | null>(null);
  const [motRestauration, setMotRestauration] = useState('');

  const lancerSauvegarde = async () => {
    setMessage(null);
    setEnCours('preparation');
    const resultat = await sauvegarder(db, new Date(), protegee ? motDePasse : null);
    setEnCours(null);
    if (resultat !== 'partagee') setMessage(t[resultat]);
  };

  const lancerRestauration = async () => {
    setMessage(null);
    setEnCours('lecture');
    const choisie = await choisirSauvegarde();
    setEnCours(null);
    if (!choisie) return;
    if (choisie.chiffree !== undefined) {
      setAttente(choisie.chiffree);
      setMotRestauration('');
      setMessage(t.fichierProtege);
      return;
    }
    confirmer(choisie, choisie.acces);
  };

  const deverrouiller = async () => {
    if (attente === null) return;
    setEnCours('lecture');
    const lecture = await ouvrirSauvegardeChiffree(attente, motRestauration);
    setEnCours(null);
    if (!lecture.ok && lecture.raison === 'mot_de_passe') {
      setMessage(t.mot_de_passe);
      return;
    }
    setAttente(null);
    setMotRestauration('');
    confirmer(lecture, 'acces' in lecture ? lecture.acces : null);
  };

  const confirmer = (lecture: Lecture, acces: Acces | null) => {
    setMessage(null);
    if (!lecture.ok) {
      setMessage(t[lecture.raison]);
      return;
    }
    const c = texts.confirmations;
    Alert.alert(c.restauration.titre, c.restauration.message(lecture.resume.pieces, lecture.resume.photos), [
      { text: c.annuler, style: 'cancel' },
      {
        text: c.restauration.confirmer,
        style: 'destructive',
        onPress: async () => {
          setEnCours('remplacement');
          const fait = await remplacerParSauvegarde(db, lecture.sauvegarde, acces);
          setEnCours(null);
          setMessage(fait ? (acces?.jeton ? t.jetonRemis : t.restauree) : t.nonRestauree);
        },
      },
    ]);
  };

  return (
    <View>
      <Text style={[type.body, styles.explication]}>{t.explication}</Text>
      <View style={styles.boutons}>
        <Bouton libelle={t.sauvegarder} variante="secondaire" onPress={lancerSauvegarde} desactive={enCours !== null || (protegee && !motDePasseValide(motDePasse))} />
        <Bouton libelle={t.restaurer} variante="secondaire" onPress={lancerRestauration} desactive={enCours !== null} />
      </View>
      <View style={styles.boutons}>
        <Choix
          options={[
            { valeur: 'non', libelle: 'SANS MOT DE PASSE' },
            { valeur: 'oui', libelle: 'AVEC MOT DE PASSE' },
          ]}
          valeur={protegee ? 'oui' : 'non'}
          onChange={(v) => setProtegee(v === 'oui')}
        />
      </View>
      {protegee ? (
        <>
          <Text style={[type.body, styles.explication, { marginTop: 12 }]}>{t.protegerLibelle}</Text>
          <RichText style={[type.body, styles.explication]}>{t.protegerAide}</RichText>
          <Champ libelle={t.motDePasse} erreur={motDePasse !== '' && !motDePasseValide(motDePasse) ? t.motDePasseCourt : undefined}>
            <Saisie value={motDePasse} onChangeText={setMotDePasse} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          </Champ>
        </>
      ) : null}
      {attente !== null ? (
        <Champ libelle={t.motDePasse}>
          <Saisie value={motRestauration} onChangeText={setMotRestauration} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <Bouton libelle={t.deverrouiller} variante="secondaire" onPress={deverrouiller} desactive={enCours !== null || motRestauration === ''} />
        </Champ>
      ) : null}
      {enCours ? <Text style={styles.chargement}>{t[enCours]}</Text> : null}
      {message ? <RichText style={styles.message}>{message}</RichText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  explication: { color: colors.inkMuted },
  boutons: { gap: 12, marginTop: 20 },
  chargement: { fontFamily: fonts.serifItalic, fontSize: 20, color: colors.ink, marginTop: 20 },
  message: { ...type.body, color: colors.ink, marginTop: 20 },
});
