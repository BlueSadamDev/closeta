import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image, Modal, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, type PanGesture } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  cadreInitial,
  deplacerCadre,
  echelleAffichage,
  FORMATS_RECADRAGE,
  tirerCoin,
  type Cadre,
  type Coin,
  type Dimensions,
  type FormatRecadrage,
} from '@/domain/recadrage';
import { settings } from '@/domain/settings';
import { texts } from '@/domain/texts';
import { dimensionsPhoto, recadrerPhoto } from '@/photo/recadrage';
import { colors, fonts, spacing, type } from '@/theme';

import { Bouton } from './Bouton';
import { BoutonIcone } from './BoutonIcone';
import { Choix } from './Choix';
import { Etiquette } from './Etiquette';
import { RichText } from './RichText';

const t = texts.recadrage;
const COINS: readonly Coin[] = ['hg', 'hd', 'bg', 'bd'];
/** Place laissée autour de la photo pour que les coins restent touchables (cible de 44 px). */
const BORD = spacing.touchTarget / 2;
const POIGNEE = 14;

type Props = {
  /** Photo à recadrer, déjà sur le téléphone. L'écran est affiché tant qu'il est monté (clé = photo). */
  uri: string;
  /** 3:4 pour une pièce du Vestiaire, libre pour la Wishlist. */
  formatDepart: FormatRecadrage;
  onFermer: () => void;
  /** Photo recadrée (JPEG dans le cache) : à ranger par l'écran qui a ouvert le recadrage. */
  onRecadree: (uri: string) => void | Promise<void>;
};

/**
 * Écran « Recadrer » (docs/SPEC.md, « Lot 4b », « Étape 1 ») : la photo entière, un cadre à déplacer
 * et à redimensionner par ses coins, format « Libre » ou « Portrait 3/4 ».
 */
export function Recadrage({ uri, formatDepart, onFermer, onRecadree }: Props) {
  const [image, setImage] = useState<Dimensions | null>(null);
  const [zone, setZone] = useState<Dimensions | null>(null);
  const [format, setFormat] = useState<FormatRecadrage>(formatDepart);
  const [cadre, setCadre] = useState<Cadre | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const echelle = image && zone ? echelleAffichage(image, zone) : 0;

  // Les gestes lisent l'état le plus récent par cette référence.
  const etat = useRef({ cadre, image, echelle, format });
  useLayoutEffect(() => {
    etat.current = { cadre, image, echelle, format };
  });
  const gestes = {
    deplacer: useGesteCadre('deplacer', etat, setCadre),
    hg: useGesteCadre('hg', etat, setCadre),
    hd: useGesteCadre('hd', etat, setCadre),
    bg: useGesteCadre('bg', etat, setCadre),
    bd: useGesteCadre('bd', etat, setCadre),
  };

  // Taille de la photo, puis cadre de départ.
  useEffect(() => {
    let actif = true;
    dimensionsPhoto(uri).then((d) => {
      if (!actif) return;
      if (!d) {
        setMessage(t.illisible);
        return;
      }
      setImage(d);
      setCadre(cadreInitial(d, formatDepart));
    });
    return () => {
      actif = false;
    };
  }, [uri, formatDepart]);

  const changerFormat = (f: FormatRecadrage) => {
    setFormat(f);
    if (image) setCadre(cadreInitial(image, f));
  };

  const mesurer = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setZone({ largeur: width - 2 * BORD, hauteur: height - 2 * BORD });
  };

  const valider = async () => {
    if (!image || !cadre) return;
    setEnCours(true);
    setMessage(null);
    const r = await recadrerPhoto(uri, image, cadre, format);
    if (!r.ok) {
      setEnCours(false);
      setMessage(t.echec);
      return;
    }
    await onRecadree(r.uri);
    setEnCours(false);
  };

  // Position de la photo affichée (centrée dans la zone) et du cadre, en points d'écran.
  const photo =
    image && zone && echelle > 0
      ? {
          x: BORD + (zone.largeur - image.largeur * echelle) / 2,
          y: BORD + (zone.hauteur - image.hauteur * echelle) / 2,
          largeur: image.largeur * echelle,
          hauteur: image.hauteur * echelle,
        }
      : null;
  const ecran =
    photo && cadre
      ? {
          x: photo.x + cadre.x * echelle,
          y: photo.y + cadre.y * echelle,
          largeur: cadre.largeur * echelle,
          hauteur: cadre.hauteur * echelle,
        }
      : null;

  return (
    <Modal visible onRequestClose={onFermer} animationType="fade" statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={styles.ecran}>
        <SafeAreaView style={styles.ecran} edges={['top', 'bottom']}>
          <View style={styles.entete}>
            <Text style={[type.screenTitle, styles.titre]}>{t.titre}</Text>
            <BoutonIcone nom="fermer" libelle={texts.accessibilite.fermerRecadrage} onPress={onFermer} />
          </View>

          <View style={styles.zone} onLayout={mesurer}>
            {photo ? (
              <Image
                source={{ uri }}
                style={{ position: 'absolute', left: photo.x, top: photo.y, width: photo.largeur, height: photo.hauteur }}
                resizeMode="stretch"
              />
            ) : (
              <Text style={styles.attente}>{message ? '' : t.preparation}</Text>
            )}
            {photo && ecran ? (
              <>
                {/* Voile hors du cadre : dessus, dessous, gauche, droite. */}
                <View style={[styles.voile, { left: photo.x, top: photo.y, width: photo.largeur, height: ecran.y - photo.y }]} />
                <View
                  style={[
                    styles.voile,
                    { left: photo.x, top: ecran.y + ecran.hauteur, width: photo.largeur, height: photo.y + photo.hauteur - ecran.y - ecran.hauteur },
                  ]}
                />
                <View style={[styles.voile, { left: photo.x, top: ecran.y, width: ecran.x - photo.x, height: ecran.hauteur }]} />
                <View
                  style={[
                    styles.voile,
                    { left: ecran.x + ecran.largeur, top: ecran.y, width: photo.x + photo.largeur - ecran.x - ecran.largeur, height: ecran.hauteur },
                  ]}
                />
                <GestureDetector gesture={gestes.deplacer}>
                  <View
                    accessibilityLabel={texts.accessibilite.cadre}
                    style={[styles.cadre, { left: ecran.x, top: ecran.y, width: ecran.largeur, height: ecran.hauteur }]}
                  />
                </GestureDetector>
                {COINS.map((c) => (
                  <GestureDetector key={c} gesture={gestes[c]}>
                    <View
                      accessibilityLabel={texts.accessibilite.coin}
                      style={[
                        styles.coin,
                        {
                          left: (c === 'hg' || c === 'bg' ? ecran.x : ecran.x + ecran.largeur) - BORD,
                          top: (c === 'hg' || c === 'hd' ? ecran.y : ecran.y + ecran.hauteur) - BORD,
                        },
                      ]}
                    >
                      <View style={styles.poignee} />
                    </View>
                  </GestureDetector>
                ))}
              </>
            ) : null}
          </View>

          <View style={styles.bas}>
            {message ? <RichText style={styles.message}>{message}</RichText> : <Text style={[type.body, styles.consigne]}>{t.consigne}</Text>}
            <View style={styles.format}>
              <Etiquette>{t.format}</Etiquette>
              <Choix
                options={FORMATS_RECADRAGE.map((f) => ({ valeur: f, libelle: t.formats[f] }))}
                valeur={format}
                onChange={changerFormat}
              />
            </View>
            <View style={styles.actions}>
              <Bouton libelle={t.valider} onPress={valider} desactive={enCours || !cadre} />
              <Bouton libelle={t.annuler} variante="secondaire" onPress={onFermer} />
            </View>
          </View>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

type EtatGeste = { cadre: Cadre | null; image: Dimensions | null; echelle: number; format: FormatRecadrage };

/**
 * Geste sur le cadre (le déplacer) ou sur un coin (le tirer), traité côté JavaScript :
 * le cadre de départ est gardé au début du geste, puis recalculé à partir du déplacement total.
 */
function useGesteCadre(
  action: 'deplacer' | Coin,
  etat: { current: EtatGeste },
  setCadre: (c: Cadre) => void,
): PanGesture {
  const depart = useRef<Cadre | null>(null);
  return usePanGesture({
    runOnJS: true,
    onActivate: () => {
      depart.current = etat.current.cadre;
    },
    onUpdate: (e) => {
      const { image: im, echelle: ech, format: f } = etat.current;
      const d = depart.current;
      if (!d || !im || !(ech > 0)) return;
      const dx = e.translationX / ech;
      const dy = e.translationY / ech;
      setCadre(action === 'deplacer' ? deplacerCadre(d, dx, dy, im) : tirerCoin(d, action, dx, dy, im, f, settings.recadrage.tailleMin));
    },
  });
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: colors.paper },
  entete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.screen,
    paddingRight: spacing.screen / 3,
    borderBottomWidth: spacing.hairline,
    borderBottomColor: colors.ink,
  },
  titre: { color: colors.ink, fontSize: 32, lineHeight: 40, marginVertical: 6 },
  zone: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  attente: { fontFamily: fonts.serifItalic, fontSize: 20, color: colors.ink },
  voile: { position: 'absolute', backgroundColor: 'rgba(21, 19, 15, 0.45)' },
  cadre: { position: 'absolute', borderWidth: spacing.hairline, borderColor: colors.paper },
  coin: {
    position: 'absolute',
    width: spacing.touchTarget,
    height: spacing.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  poignee: {
    width: POIGNEE,
    height: POIGNEE,
    backgroundColor: colors.paper,
    borderWidth: spacing.hairline,
    borderColor: colors.ink,
  },
  bas: {
    paddingHorizontal: spacing.screen,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: spacing.hairline,
    borderTopColor: colors.ink,
    gap: 10,
  },
  consigne: { color: colors.inkMuted },
  message: { ...type.body, color: colors.ink },
  format: { gap: 0 },
  actions: { gap: 10, marginTop: 4 },
});
