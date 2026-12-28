export type CoverIconId =
  | 'guitar'
  | 'music-notes'
  | 'vinyl'
  | 'headphones'
  | 'microphone'
  | 'speaker'
  | 'sliders'
  | 'waveform'
  | 'equalizer'
  | 'disc'
  | 'fire'
  | 'lightning'
  | 'star'
  | 'heart'
  | 'moon'
  | 'sun'
  | 'skull'
  | 'planet'
  | 'metronome'
  | 'cassette';

export type CoverColorId =
  | 'cyan'
  | 'emerald'
  | 'violet'
  | 'coral'
  | 'amber'
  | 'indigo'
  | 'rose'
  | 'slate';

export interface CoverIconPreset {
  id: CoverIconId;
  label: string;
}

export interface CoverColorPreset {
  id: CoverColorId;
  label: string;
  from: string;
  via: string;
  accent: string;
}

/** 20 built-in studio/music icons for quick project avatar customization */
export const COVER_ICON_PRESETS: CoverIconPreset[] = [
  { id: 'guitar', label: 'Гитара' },
  { id: 'music-notes', label: 'Ноты' },
  { id: 'vinyl', label: 'Винил' },
  { id: 'headphones', label: 'Наушники' },
  { id: 'microphone', label: 'Микрофон' },
  { id: 'speaker', label: 'Кабинет' },
  { id: 'sliders', label: 'Микшер' },
  { id: 'waveform', label: 'Волна' },
  { id: 'equalizer', label: 'Эквалайзер' },
  { id: 'disc', label: 'Диск' },
  { id: 'fire', label: 'Драйв' },
  { id: 'lightning', label: 'Рифф' },
  { id: 'star', label: 'Хит' },
  { id: 'heart', label: 'Любимое' },
  { id: 'moon', label: 'Ночь' },
  { id: 'sun', label: 'Акустика' },
  { id: 'skull', label: 'Метал' },
  { id: 'planet', label: 'Эмбиент' },
  { id: 'metronome', label: 'Ритм' },
  { id: 'cassette', label: 'Кассета' },
];

export const COVER_COLOR_PRESETS: CoverColorPreset[] = [
  { id: 'cyan', label: 'Циан', from: '#0F2537', via: '#1B4B72', accent: '#25A6F5' },
  { id: 'emerald', label: 'Изумруд', from: '#102B27', via: '#1A534B', accent: '#24C97A' },
  { id: 'violet', label: 'Фиолет', from: '#1F1938', via: '#3D2E6F', accent: '#9B7BFF' },
  { id: 'coral', label: 'Коралл', from: '#2F1921', via: '#612536', accent: '#EF4D5E' },
  { id: 'amber', label: 'Янтарь', from: '#2D2111', via: '#5E4118', accent: '#F5A623' },
  { id: 'indigo', label: 'Индиго', from: '#151E38', via: '#283A73', accent: '#5D8BFF' },
  { id: 'rose', label: 'Маджента', from: '#2E172E', via: '#5E2457', accent: '#E85DC4' },
  { id: 'slate', label: 'Графит', from: '#1A212C', via: '#2D3849', accent: '#94A8C4' },
];

export function getCoverColorPreset(id?: string | null): CoverColorPreset | null {
  if (!id) return null;
  return COVER_COLOR_PRESETS.find((c) => c.id === id) ?? null;
}

export const TUNING_PRESET_LABELS = [
  'E Standard',
  'Drop D',
  'Eb Standard',
  'Drop C#',
  'D Standard',
  'Drop C',
  'C Standard',
  'Drop B',
  'Open G',
  'Open D',
  'DADGAD',
  'Bass E',
  'Bass Drop D',
];
