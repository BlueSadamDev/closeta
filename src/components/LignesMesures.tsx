import { StyleSheet, Text, View } from 'react-native';

import { formaterMesure, MESURES_PAR_FAMILLE, type Famille, type Mesures } from '@/domain/mesures';
import { texts } from '@/domain/texts';
import { colors, spacing, type } from '@/theme';

import { Etiquette } from './Etiquette';

/** Une ligne par mesure de la famille, entre filets fins ; une mesure absente est « À compléter ». */
export function LignesMesures({ famille, mesures }: { famille: Famille; mesures: Mesures }) {
  return (
    <View style={styles.liste}>
      {MESURES_PAR_FAMILLE[famille].map((nom) => {
        const valeur = mesures[nom];
        return (
          <View key={nom} style={styles.ligne}>
            <Etiquette>{texts.mesures.noms[nom]}</Etiquette>
            <Text style={[type.body, { color: valeur === undefined ? colors.inkMuted : colors.ink }]}>
              {valeur === undefined ? texts.mesures.aCompleter : formaterMesure(valeur)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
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
