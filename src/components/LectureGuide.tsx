import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ligneDeLaTaille, saisiesDeLaLigne, type LigneGuide } from '@/domain/guide';
import type { Famille, NomMesure } from '@/domain/mesures';
import { settings } from '@/domain/settings';
import { texts } from '@/domain/texts';
import { prendrePhoto, type SourcePhoto } from '@/photo/prise';
import { lireGuideTailles, lireMesuresPage } from '@/relay/client';
import { lireJeton } from '@/relay/jeton';
import { colors, fonts, type } from '@/theme';

import { Bouton } from './Bouton';
import { Choix } from './Choix';
import { Etiquette } from './Etiquette';
import { RichText } from './RichText';

const t = texts.mesures.guide;

type Etat =
  | { etape: 'repos' }
  | { etape: 'lecture'; page?: boolean }
  | { etape: 'message'; message: string }
  | { etape: 'lu'; tailles: LigneGuide[]; choisie: string | null };

/**
 * Lecture facultative d'un guide des tailles (docs/SPEC.md, « Lot 5 », « Étape 3 ») : photo du tableau, lue par
 * l'IA du relais. Seule l'image part. Le résultat est une proposition : il remplit les champs de saisie, que
 * l'utilisateur vérifie avant d'enregistrer. Un échec ne bloque rien : les champs restent à saisir à la main.
 */
export function LectureGuide({
  famille,
  taille,
  lien,
  onPropose,
}: {
  famille: Famille;
  /** Taille de la pièce, pour présélectionner sa ligne. */
  taille: string | null;
  /** Page de la boutique, si la pièce en a une : on y cherche d'abord un tableau de tailles. */
  lien?: string | null;
  onPropose: (saisies: Partial<Record<NomMesure, string>>) => void;
}) {
  const [etat, setEtat] = useState<Etat>({ etape: 'repos' });
  // Une lecture abandonnée (écran quitté, nouvelle lecture) n'écrit plus rien.
  const lecture = useRef(0);
  useEffect(
    () => () => {
      lecture.current++;
    },
    [],
  );

  const appliquer = (ligne: LigneGuide, tailles: LigneGuide[]) => {
    onPropose(saisiesDeLaLigne(famille, ligne));
    setEtat({ etape: 'lu', tailles, choisie: ligne.taille });
  };

  const lire = async (source: SourcePhoto) => {
    const numero = ++lecture.current;
    const prise = await prendrePhoto(source, settings.guide.photoMax);
    if (numero !== lecture.current) return;
    if (!prise.ok) {
      if (prise.raison !== 'annule') {
        setEtat({ etape: 'message', message: prise.raison === 'camera_refusee' ? t.cameraRefusee : t.photoIllisible });
      }
      return;
    }
    setEtat({ etape: 'lecture' });
    suite(await lireGuideTailles(prise.uri, famille, await lireJeton()), numero);
  };

  const lirePage = async () => {
    if (!lien) return;
    const numero = ++lecture.current;
    setEtat({ etape: 'lecture', page: true });
    suite(await lireMesuresPage(lien, famille, await lireJeton()), numero, true);
  };

  const suite = (resultat: Awaited<ReturnType<typeof lireGuideTailles>>, numero: number, page = false) => {
    if (numero !== lecture.current) return;
    if (!resultat.ok) return setEtat({ etape: 'message', message: t.echecs[resultat.raison] });
    if (resultat.tailles.length === 0) return setEtat({ etape: 'message', message: page ? t.pageAucune : t.aucune });
    const ligne = ligneDeLaTaille(resultat.tailles, taille);
    if (ligne) appliquer(ligne, resultat.tailles);
    else setEtat({ etape: 'lu', tailles: resultat.tailles, choisie: null });
  };

  return (
    <View style={styles.bloc}>
      <Etiquette>{t.titre}</Etiquette>
      <RichText style={[type.body, styles.discret]}>{t.conseil}</RichText>
      {etat.etape === 'lecture' ? (
        <Text style={styles.chargement}>{etat.page ? t.pageLecture : t.lecture}</Text>
      ) : (
        <View style={styles.boutons}>
          {lien ? <Bouton libelle={t.pageBouton} variante="secondaire" onPress={lirePage} /> : null}
          <Bouton libelle={t.prendre} variante="secondaire" onPress={() => lire('camera')} />
          <Bouton libelle={t.choisir} variante="secondaire" onPress={() => lire('galerie')} />
        </View>
      )}
      {etat.etape === 'message' ? <RichText style={[type.body, styles.message]}>{etat.message}</RichText> : null}
      {etat.etape === 'lu' ? (
        <>
          <RichText style={[type.body, styles.message]}>
            {etat.choisie ? t.propose(etat.choisie) : t.choisirLigne}
          </RichText>
          <Choix
            options={etat.tailles.map((l) => ({ valeur: l.taille, libelle: l.taille }))}
            valeur={etat.choisie}
            onChange={(choisie) => {
              const ligne = etat.tailles.find((l) => l.taille === choisie);
              if (ligne) appliquer(ligne, etat.tailles);
            }}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { marginTop: 20, gap: 8 },
  discret: { color: colors.inkMuted },
  boutons: { gap: 12, marginTop: 4 },
  chargement: { fontFamily: fonts.serifItalic, fontSize: 20, color: colors.ink, marginTop: 8 },
  message: { color: colors.ink },
});
