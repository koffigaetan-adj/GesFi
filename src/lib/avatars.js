// Avatars proposés : la liste sert à l'affichage et au contrôle côté serveur.
// Tons de peau, du brun au caramel clair.
const BRUN = '#9a6444';
const CAFE = '#b57d57';
const LAIT = '#cb9670';
const CLAIR = '#ddb08a';

export const AVATARS = [
  { id: 'ama', label: 'Femme, deux puffs', skin: CAFE, hair: 'puffs', bg: '#ffd9a0', top: '#e0673c', extra: 'earrings' },
  { id: 'awa', label: 'Femme, longs twists', skin: BRUN, hair: 'longTwists', bg: '#c9dcff', top: '#404550', extra: 'earrings' },
  { id: 'ines', label: 'Femme, longues tresses', skin: LAIT, hair: 'braids', bg: '#ffd3d8', top: '#3f6f8f' },
  { id: 'lea', label: 'Femme, chignon haut', skin: CLAIR, hair: 'bun', bg: '#ddd4ff', top: '#6a52a3', extra: 'earrings' },
  { id: 'nia', label: 'Femme, boucles et lunettes', skin: CAFE, hair: 'curls', bg: '#c6ecd9', top: '#2f7a66', extra: 'glasses' },
  { id: 'sira', label: 'Femme, dégradé bouclé', skin: LAIT, hair: 'fadeCurlsF', bg: '#ffe59a', top: '#b0486a', extra: 'earrings' },
  { id: 'koffi', stubble: true, label: 'Homme, dégradé et twists', skin: BRUN, hair: 'fadeTwists', bg: '#c9dcff', top: '#e0673c' },
  { id: 'yao', label: 'Homme, twists tombants', skin: CAFE, hair: 'twists', bg: '#ffd9a0', top: '#404550' },
  { id: 'malik', stubble: true, label: 'Homme, dégradé et waves', skin: LAIT, hair: 'waves', bg: '#c6ecd9', top: '#3f6f8f' },
  { id: 'eli', label: 'Homme, dégradé bouclé', skin: CLAIR, hair: 'fadeCurls', bg: '#ffd3d8', top: '#2f7a66' },
  { id: 'sena', stubble: true, label: 'Homme, casquette', skin: CAFE, hair: 'cap', bg: '#ddd4ff', top: '#404550', cloth: '#e0673c', extra: 'headphones' },
  { id: 'adam', label: 'Homme, dégradé à trait et lunettes', skin: LAIT, hair: 'lineFade', bg: '#ffe59a', top: '#6a52a3', extra: 'glasses' },
];

export const AVATAR_IDS = AVATARS.map((a) => a.id);
