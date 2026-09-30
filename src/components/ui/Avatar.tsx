import { StyleSheet, View } from 'react-native';

import { color, ton } from '@/theme/tokens';

import { Text } from './Text';

/**
 * A colleague's initials in a soft disc.
 *
 * The tint follows the person (a hash of the name), never their rank or role,
 * so the same surgeon keeps the same colour on every screen. The letters stay
 * in ink: the tint helps recognition, the text carries the identity.
 */
export function Avatar({ nom, prenom, size = 32 }: { nom: string; prenom: string; size?: number }) {
  const cle = `${prenom} ${nom}`;
  let h = 0;
  for (let i = 0; i < cle.length; i++) h = (h * 31 + cle.charCodeAt(i)) >>> 0;
  const fonds = Object.values(ton).map((t) => t.fond);

  return (
    <View
      accessible={false}
      style={[
        styles.disc,
        { backgroundColor: fonds[h % fonds.length], borderRadius: size / 2, height: size, width: size },
      ]}
    >
      <Text variant="labelSm" style={styles.initiales}>
        {`${prenom.charAt(0)}${nom.charAt(0)}`.toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: 'center', justifyContent: 'center' },
  initiales: { color: color.onSurface },
});
