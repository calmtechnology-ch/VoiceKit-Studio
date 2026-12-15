/**
 * Moteur déterministe de commandes vocales locales (liste fermée d'actions autorisées).
 * Aucune exécution arbitraire de code : seules les 8 commandes CoreS3 listées ci-dessous
 * sont reconnues et autorisées.
 */

export const ALLOWED_VOICE_COMMANDS = Object.freeze([
  {
    id: 'screen-red',
    command: 'set_screen_color',
    param: 'red',
    phrase: { fr: 'Affiche un écran rouge', en: 'Show a red screen' },
    result: { fr: 'Écran rouge affiché.', en: 'Red screen displayed.' },
  },
  {
    id: 'screen-blue',
    command: 'set_screen_color',
    param: 'blue',
    phrase: { fr: 'Affiche un écran bleu', en: 'Show a blue screen' },
    result: { fr: 'Écran bleu affiché.', en: 'Blue screen displayed.' },
  },
  {
    id: 'screen-green',
    command: 'set_screen_color',
    param: 'green',
    phrase: { fr: 'Affiche un écran vert', en: 'Show a green screen' },
    result: { fr: 'Écran vert affiché.', en: 'Green screen displayed.' },
  },
  {
    id: 'volume-up',
    command: 'adjust_volume',
    param: 'up',
    phrase: { fr: 'Augmente le volume', en: 'Increase the volume' },
    result: { fr: 'Volume augmenté.', en: 'Volume increased.' },
  },
  {
    id: 'volume-down',
    command: 'adjust_volume',
    param: 'down',
    phrase: { fr: 'Diminue le volume', en: 'Decrease the volume' },
    result: { fr: 'Volume diminué.', en: 'Volume decreased.' },
  },
  {
    id: 'shape-circle',
    command: 'draw_shape',
    param: 'circle',
    phrase: { fr: 'Affiche un cercle', en: 'Show a circle' },
    result: { fr: 'Cercle affiché.', en: 'Circle displayed.' },
  },
  {
    id: 'shape-square',
    command: 'draw_shape',
    param: 'square',
    phrase: { fr: 'Affiche un carré', en: 'Show a square' },
    result: { fr: 'Carré affiché.', en: 'Square displayed.' },
  },
  {
    id: 'clear-screen',
    command: 'clear_screen',
    param: '',
    phrase: { fr: 'Efface l’écran', en: 'Clear the screen' },
    result: { fr: 'Écran effacé.', en: 'Screen cleared.' },
  },
]);

export function normalizeTranscriptForCommand(input) {
  if (typeof input !== 'string') return '';
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isAllowedLocalCommand(command, param = '') {
  return ALLOWED_VOICE_COMMANDS.some(
    (entry) => entry.command === command && entry.param === String(param ?? '')
  );
}

/**
 * Fait correspondre une transcription vocale à la liste fermée de commandes locales.
 * Retourne { recognized, command, param, error }.
 */
export function matchVoiceCommandTranscript(transcript) {
  const s = normalizeTranscriptForCommand(transcript);
  if (!s) {
    return {
      recognized: false,
      command: '',
      param: '',
      error: 'EMPTY_TRANSCRIPT',
    };
  }

  if (s.includes('rouge') || s.includes('red')) {
    return { recognized: true, command: 'set_screen_color', param: 'red', error: '' };
  }
  if (s.includes('bleu') || s.includes('blue')) {
    return { recognized: true, command: 'set_screen_color', param: 'blue', error: '' };
  }
  if (s.includes('vert') || s.includes('green')) {
    return { recognized: true, command: 'set_screen_color', param: 'green', error: '' };
  }
  if (s.includes('cercle') || s.includes('rond') || s.includes('circle')) {
    return { recognized: true, command: 'draw_shape', param: 'circle', error: '' };
  }
  if (s.includes('carre') || s.includes('square')) {
    return { recognized: true, command: 'draw_shape', param: 'square', error: '' };
  }
  if (s.includes('efface') || s.includes('clear') || s.includes('nettoie')) {
    return { recognized: true, command: 'clear_screen', param: '', error: '' };
  }
  if (s.includes('volume') || s.includes('son') || s.includes('sound')) {
    if (
      s.includes('augmente') ||
      s.includes('monte') ||
      s.includes('plus') ||
      s.includes('increase') ||
      s.includes('up') ||
      s.includes('louder')
    ) {
      return { recognized: true, command: 'adjust_volume', param: 'up', error: '' };
    }
    if (
      s.includes('diminue') ||
      s.includes('baisse') ||
      s.includes('moins') ||
      s.includes('decrease') ||
      s.includes('down') ||
      s.includes('lower') ||
      s.includes('quieter')
    ) {
      return { recognized: true, command: 'adjust_volume', param: 'down', error: '' };
    }
  }

  return {
    recognized: false,
    command: '',
    param: '',
    error: 'UNKNOWN_COMMAND',
  };
}
