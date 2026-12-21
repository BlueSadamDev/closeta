import { StyleSheet, Text } from 'react-native';

import { MESURES_PAR_FAMILLE, type Famille, type NomMesure } from '@/domain/mesures';
import { texts } from '@/domain/texts';
import { colors, type } from '@/theme';

import { Champ, Saisie } from './Champ';

export type SaisiesMesures = Partial<Record<NomMesure, string>>;

/** Un champ par mesure de la famille, avec l'endroit où mesurer (saisie d'une référence ou d'une pièce de la Wishlist). */
export function ChampsMesures({
  famille,
  saisies,
  invalides,
  onChange,
}: {
  famille: Famille;
  saisies: SaisiesMesures;
  invalides: readonly NomMesure[];
  onChange: (nom: NomMesure, valeur: string) => void;
}) {
  return (
    <>
      {MESURES_PAR_FAMILLE[famille].map((nom) => (
        <Champ key={nom} libelle={texts.mesures.noms[nom]} erreur={invalides.includes(nom) ? texts.mesures.mesureRefusee : undefined}>
          <Text style={[type.body, styles.aide]}>{texts.mesures.aides[nom]}</Text>
          <Saisie
            value={saisies[nom] ?? ''}
            onChangeText={(v) => onChange(nom, v)}
            placeholder={texts.mesures.exemple}
            keyboardType="decimal-pad"
            enErreur={invalides.includes(nom)}
            accessibilityLabel={texts.mesures.noms[nom]}
          />
        </Champ>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  aide: { color: colors.inkMuted, fontSize: 13, lineHeight: 18, marginTop: 2 },
});
