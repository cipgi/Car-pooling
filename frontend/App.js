import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  Linking,
  Platform,
  Switch,
  Image
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import {
  user as mockUser,
  rewards as mockRewards,
  nextTrips as mockNextTrips,
  rideRequests as mockRideRequests,
  messages as mockChatMessages,
} from './src/data/mockData';
import {
  TERMS_AND_CONDITIONS_TEXT_IT,
  TERMS_AND_CONDITIONS_TEXT_EN,
} from './src/data/termsAndConditions';
import {
  DRIVER_VERIFICATION_TERMS_TEXT_IT,
  DRIVER_VERIFICATION_TERMS_TEXT_EN,
} from './src/data/driverVerificationTerms';
import { buildReportTermsTexts } from './src/data/reportTerms';
import { createReviewsClient } from './src/services/reviewsClient';

const DEFAULT_API_PORT = 4000;
const REWARDS_AUTO_SYNC_MS = 15000;
const AUTOCOMPLETE_MIN_CHARS = 3;
const AUTOCOMPLETE_DEBOUNCE_MS = 300;
const REVIEW_REMINDER_WINDOW_HOURS = 72;
const DRIVER_RECENT_REVIEWS_LIMIT = 5;
const DEFAULT_LUGGAGE_SURCHARGE_EUR = 1.5;
const CHAT_MESSAGE_POLL_MS = 10000;
const CHAT_NOTIFICATION_POLL_MS = 10000;
const SPECIAL_REQUEST_ARCHIVE_GRACE_MS = 2 * 60 * 1000;
const PAYMENT_METHOD_OPTIONS = [
  { value: 'card', labelIt: 'Carta', labelEn: 'Card' },
  { value: 'paypal', labelIt: 'PayPal', labelEn: 'PayPal' },
  { value: 'apple_pay', labelIt: 'Apple Pay', labelEn: 'Apple Pay' },
  { value: 'google_pay', labelIt: 'Google Pay', labelEn: 'Google Pay' },
];
const TRENTINGO_LOGO_MARK = require('./assets/trentingo-logo-mark.png');
const LUGGAGE_POLICY_TEXT_IT = `Ogni passeggero ha diritto a portare uno zaino.
Per il passeggero che desidera aggiungere anche una valigia (dimensioni massime 55x40x20 cm), è previsto un supplemento da pagare al momento della prenotazione.`;
const LUGGAGE_POLICY_TEXT_EN = `Each passenger can bring one backpack.
Passengers who also want to bring one suitcase (maximum size 55x40x20 cm) must pay a surcharge during booking.`;
const WEB_DATE_INPUT_STYLE = {
  width: '100%',
  height: 42,
  backgroundColor: '#ffffff',
  borderRadius: 12,
  border: '1px solid #d8e5f4',
  color: '#0f172a',
  fontWeight: 600,
  fontSize: 14,
  boxSizing: 'border-box',
  padding: '0 12px',
};

const resolveApiBase = () => {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (hostname && hostname !== 'localhost') {
      return `${protocol}//${hostname}:${DEFAULT_API_PORT}`;
    }
  }

  return `http://localhost:${DEFAULT_API_PORT}`;
};

const API_BASE = resolveApiBase();
const AUTH_MODE_KEY = 'authMode';
const PROFILE_SETTINGS_KEY = 'profileSettings';
const PROFILE_HISTORY_KEY = 'profileHistory';
const TERMS_ACCEPTED_KEY = 'termsAccepted';
const LANGUAGE_KEY = 'appLanguage';
const FEEDBACK_HISTORY_KEY = 'feedbackHistory';
const DEFAULT_APP_LANGUAGE = 'it';
const SUPPORTED_APP_LANGUAGES = new Set(['it', 'en']);
const APP_LOCALE_BY_LANGUAGE = {
  it: 'it-IT',
  en: 'en-US',
};
let appLanguage = DEFAULT_APP_LANGUAGE;
const normalizeLanguage = value => (SUPPORTED_APP_LANGUAGES.has(value) ? value : DEFAULT_APP_LANGUAGE);
const setAppLanguage = value => {
  appLanguage = normalizeLanguage(value);
};
const getAppLanguage = () => appLanguage;
const isEnglishLanguage = () => getAppLanguage() === 'en';
const getAppLocale = () => APP_LOCALE_BY_LANGUAGE[getAppLanguage()] || APP_LOCALE_BY_LANGUAGE[DEFAULT_APP_LANGUAGE];
const localize = (itText, enText) => (isEnglishLanguage() ? enText : itText);
const pickLocalizedValue = (itValue, enValue, fallback = '') => {
  const itText = typeof itValue === 'string' ? itValue.trim() : '';
  const enText = typeof enValue === 'string' ? enValue.trim() : '';
  if (isEnglishLanguage()) {
    return enText || itText || fallback;
  }
  return itText || enText || fallback;
};
const DRIVER_VERIFICATION_MAX_DOC_BYTES = 5 * 1024 * 1024;
const DRIVER_VERIFICATION_ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
]);
const REPORT_MAX_ATTACHMENTS = 3;
const REPORT_MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const REPORT_ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
]);
const REPORT_TERMS_VERSION = '2026-02-17';
const REPORT_CHAT_CONTEXT_MAX_MESSAGES = 15;
const DRIVER_VERIFICATION_PENDING_STATUSES = new Set(['submitted', 'in_review']);
const DRIVER_VERIFICATION_DENIED_STATUSES = new Set(['denied', 'rejected']);
const DRIVER_VERIFICATION_TERMS = {
  it: DRIVER_VERIFICATION_TERMS_TEXT_IT,
  en: DRIVER_VERIFICATION_TERMS_TEXT_EN,
};
const REPORT_TERMS = buildReportTermsTexts(REPORT_CHAT_CONTEXT_MAX_MESSAGES);

const MUSIC_GENRE_OPTIONS = [
  'Rock/Indie',
  'Pop',
  'Hip-Hop',
  'Elettronica',
  'Classica',
  'Jazz',
  'Podcast',
  'Nessuna musica'
];
const TALKATIVENESS_OPTIONS = ['Socievole', 'Tranquillo'];
const COURSE_TYPE_OPTIONS = [
  { value: 'laurea_triennale', label: 'Laurea triennale' },
  { value: 'laurea_magistrale', label: 'Laurea magistrale' },
  { value: 'dottorato', label: 'Dottorato' },
  { value: 'master', label: 'Master' },
];
const COURSE_TYPE_VALUES = COURSE_TYPE_OPTIONS.map(option => option.value);
const COURSE_OPTIONS_BY_TYPE = {
  laurea_triennale: [
    'Amministrazione aziendale e diritto',
    'Beni culturali',
    'Comparative, European and International Legal Studies',
    'Economia e management',
    'Educazione professionale (abilitante alla professione sanitaria di Educatore professionale)',
    'Filosofia',
    'Fisica',
    'Gestione aziendale',
    'Giurisprudenza',
    'Informatica',
    'Ingegneria civile',
    'Ingegneria dei sistemi medicali per la persona',
    'Ingegneria Edile | Architettura',
    'Ingegneria industriale',
    'Ingegneria informatica, delle comunicazioni ed elettronica',
    "Ingegneria per l'ambiente e il territorio",
    'Interfacce e Tecnologie della Comunicazione',
    'Lettere e Storia',
    'Lingue moderne',
    'Matematica',
    'Medicina e Chirurgia',
    'Scienze e Tecniche di Psicologia Cognitiva',
    'Scienze e tecnologie biomolecolari',
    'Scienze Motorie, Sport e Benessere',
    'Servizio sociale',
    'Sociologia',
    'Studi internazionali',
    "Tecniche della prevenzione nell'ambiente e nei luoghi di lavoro",
    'Tecniche di laboratorio biomedico',
    'Tecniche di radiologia medica, per immagini e radioterapia',
    'Viticoltura ed enologia',
  ],
  laurea_magistrale: [
    'Agrifood Innovation Management',
    'Artificial Intelligence Systems',
    'Behavioural and Applied Economics',
    'Bioengineering for Personalized Medicine',
    "Bioingegneria per l'Innovazione in Medicina",
    'Cellular and Molecular Biotechnology',
    'Cognitive Science',
    'Computer Science',
    'Culture e beni musicali',
    'Data Science',
    "Economia e legislazione d'impresa",
    'Environmental meteorology and climate physics',
    'European and International Studies',
    'Filologia e critica letteraria',
    'Filosofia e linguaggi della modernità',
    'Finanza',
    'Global Affairs: Geopolitics and Sustainability',
    'Global Law Making',
    'Human-Computer Interaction',
    'Information Engineering',
    'Ingegneria civile',
    'Ingegneria energetica',
    "Ingegneria per l'ambiente e il territorio",
    'Innovation Management',
    'International Management',
    'International Security Studies',
    'Letterature euroamericane, traduzione e critica letteraria',
    'Lingue moderne nel turismo e nella cooperazione internazionale',
    'Management',
    'Management - EMBS',
    'Management and Industrial Systems Engineering',
    'Management della sostenibilità e del turismo',
    'Materials Engineering',
    'Mathematics',
    'Mechatronics Engineering',
    'Metodologia, organizzazione e valutazione dei servizi sociali',
    'Organizzazione, società e tecnologia',
    'Physics',
    'Psicologia',
    'Quantitative and Computational Biology',
    'Quaternario, preistoria e archeologia',
    'Scienze dello sport e della prestazione fisica',
    'Scienze storiche',
    'Security, Intelligence and Strategic Studies',
    'Sociology and Social Research',
    "Storia dell'arte e studi museali",
  ],
  dottorato: [
    'Cognitive and Brain Sciences',
    "Culture d'Europa. Ambiente, spazi, storie, arti, idee",
    'Economia e Finanza',
    'Fisica',
    'Forme del testo e dello scambio culturale',
    'Ingegneria civile, ambientale e meccanica',
    "Ingegneria e Scienza dell'Informazione",
    'Innovazione Industriale',
    'Matematica',
    'Materiali, meccatronica e ingegneria dei sistemi',
    'Psicologia e Scienze Cognitive',
    'Scienze Agroalimentari e Ambientali',
    'Scienze Biomolecolari',
    'Sociologia e Ricerca Sociale',
    'Dottorato di interesse Nazionale in Space Science and Technology - SST',
    'Studi giuridici comparati ed europei',
    'Studi internazionali',
    'Sustainability: Economics, Environment, Management and Society',
  ],
  master: [
    'Communication of Science and Innovation - SCICOMM',
    'Diritto e Politiche delle Migrazioni (DIRPOM)',
    'Disturbi del neurosviluppo e neurodivergenze',
    'Executive Master of Business Administration - EMBA',
    'Gestione di imprese sociali (G.I.S.)',
    'Multifunctional, Metamaterials and Metastructures - M3',
    'Previsione Sociale',
    'Specializzazione in metodi e pratiche di rafforzamento dei percorsi di presa in carico e accompagnamento sociale',
  ],
};

const DEFAULT_PROFILE_SETTINGS = {
  bio: '',
  musicGenres: ['Rock/Indie'],
  talkativeness: 'Socievole',
  petsAllowed: true,
  studyPathType: '',
  studyCourseName: '',
};

const inferMimeTypeFromFileName = (fileName = '') => {
  const lowerFileName = String(fileName).toLowerCase();
  if (lowerFileName.endsWith('.pdf')) {
    return 'application/pdf';
  }
  if (lowerFileName.endsWith('.png')) {
    return 'image/png';
  }
  if (lowerFileName.endsWith('.jpeg') || lowerFileName.endsWith('.jpg')) {
    return 'image/jpeg';
  }
  return '';
};

const readFileAsBase64 = file => (
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64Data = result.includes(',') ? result.split(',')[1] : '';
      if (!base64Data) {
        reject(new Error(localize('Impossibile leggere il file selezionato', 'Unable to read the selected file')));
        return;
      }
      resolve(base64Data);
    };
    reader.onerror = () => reject(new Error(localize('Errore durante la lettura del file', 'Error while reading the file')));
    reader.readAsDataURL(file);
  })
);

const formatDocumentSize = sizeBytes => {
  const normalized = Number(sizeBytes || 0);
  if (!Number.isFinite(normalized) || normalized <= 0) {
    return '0 MB';
  }
  return `${(normalized / (1024 * 1024)).toFixed(2)} MB`;
};

const showDialog = (title, message) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
};

function DateInputWithPicker({
  value,
  onChangeText,
  placeholder = 'YYYY-MM-DD',
  inputStyle,
}) {
  const webDateInputRef = useRef(null);

  if (Platform.OS === 'web') {
    const openCalendar = () => {
      const input = webDateInputRef.current;
      if (!input) {
        return;
      }
      if (typeof input.showPicker === 'function') {
        input.showPicker();
        return;
      }
      input.focus();
      input.click();
    };

    return (
      <View>
        <View style={styles.webDateInputRow}>
          <View style={styles.webDateInputGrow}>
            <input
              ref={webDateInputRef}
              type="date"
              value={value || ''}
              onChange={(event) => onChangeText(event.target.value)}
              placeholder={placeholder}
              style={WEB_DATE_INPUT_STYLE}
              aria-label="Data viaggio"
            />
          </View>
          <TouchableOpacity style={styles.webDateButton} onPress={openCalendar}>
            <Text style={styles.webDateButtonText}>Calendario</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#7a7f87"
      style={inputStyle || styles.inputField}
    />
  );
}

function TimeInputWithPicker({
  value,
  onChangeText,
  placeholder = 'HH:mm',
  inputStyle,
}) {
  if (Platform.OS === 'web') {
    return (
      <input
        type="time"
        value={value || ''}
        onChange={(event) => onChangeText(event.target.value)}
        placeholder={placeholder}
        style={WEB_DATE_INPUT_STYLE}
        aria-label="Orario viaggio"
      />
    );
  }

  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#7a7f87"
      style={inputStyle || styles.inputField}
    />
  );
}

const buildGoogleMapsDirectionsUrl = ({
  origin,
  destination,
  originPlaceId,
  destinationPlaceId,
}) => {
  const params = new URLSearchParams({
    api: '1',
    origin: origin || '',
    destination: destination || '',
  });

  if (originPlaceId) {
    params.set('origin_place_id', originPlaceId);
  }

  if (destinationPlaceId) {
    params.set('destination_place_id', destinationPlaceId);
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
};

const parseJson = value => {
  if (!value) {
    return null;
  }
  try {
    return JSON.parse(value);
  } catch (_error) {
    return null;
  }
};

const normalizeProfileSettings = value => {
  const source = value || {};
  const musicGenres = Array.isArray(source.musicGenres)
    ? source.musicGenres.filter(genre => MUSIC_GENRE_OPTIONS.includes(genre))
    : [];
  const normalizedTalkativeness = source.talkativeness === 'Loquace' ? 'Socievole' : source.talkativeness;
  const talkativeness = TALKATIVENESS_OPTIONS.includes(normalizedTalkativeness)
    ? normalizedTalkativeness
    : DEFAULT_PROFILE_SETTINGS.talkativeness;
  const studyPathType = COURSE_TYPE_VALUES.includes(source.studyPathType)
    ? source.studyPathType
    : DEFAULT_PROFILE_SETTINGS.studyPathType;
  const availableCourses = COURSE_OPTIONS_BY_TYPE[studyPathType] || [];
  const studyCourseName = typeof source.studyCourseName === 'string' &&
    availableCourses.includes(source.studyCourseName)
    ? source.studyCourseName
    : DEFAULT_PROFILE_SETTINGS.studyCourseName;

  return {
    bio: typeof source.bio === 'string' ? source.bio : DEFAULT_PROFILE_SETTINGS.bio,
    musicGenres: musicGenres.length ? musicGenres : DEFAULT_PROFILE_SETTINGS.musicGenres,
    talkativeness,
    petsAllowed: typeof source.petsAllowed === 'boolean' ? source.petsAllowed : DEFAULT_PROFILE_SETTINGS.petsAllowed,
    studyPathType,
    studyCourseName,
  };
};

const profileSettingsFromLegacyPreferences = preferences => {
  if (!Array.isArray(preferences) || preferences.length === 0) {
    return DEFAULT_PROFILE_SETTINGS;
  }

  const legacy = preferences.join(' | ').toLowerCase();
  const talkativeness = legacy.includes('chiacchier')
    ? 'Socievole'
    : legacy.includes('silenz')
      ? 'Tranquillo'
      : DEFAULT_PROFILE_SETTINGS.talkativeness;
  const petsAllowed = !legacy.includes('no animali') && legacy.includes('animali')
    ? true
    : DEFAULT_PROFILE_SETTINGS.petsAllowed;

  const musicPreference = preferences.find(pref => pref.toLowerCase().startsWith('musica:'));
  const parsedGenres = musicPreference
    ? musicPreference
        .split(':')
        .slice(1)
        .join(':')
        .split('/')
        .map(item => item.trim())
        .filter(item => MUSIC_GENRE_OPTIONS.includes(item))
    : [];

  return normalizeProfileSettings({
    ...DEFAULT_PROFILE_SETTINGS,
    musicGenres: parsedGenres.length ? parsedGenres : DEFAULT_PROFILE_SETTINGS.musicGenres,
    talkativeness,
    petsAllowed,
  });
};

const getCourseTypeLabel = value => (
  COURSE_TYPE_OPTIONS.find(option => option.value === value)?.label || ''
);

const buildPreferenceChips = settings => {
  const musicLabel = `Musica: ${(settings.musicGenres || []).join(', ') || 'Nessuna preferenza'}`;
  const talkLabel = settings.talkativeness === 'Tranquillo' ? 'Viaggio tranquillo' : 'Socievole';
  const petsLabel = settings.petsAllowed ? 'Animali ammessi' : 'No animali';
  return [musicLabel, talkLabel, petsLabel];
};

const hasCustomProfileSettings = settings => {
  const normalized = normalizeProfileSettings(settings);
  return (
    Boolean(normalized.bio?.trim()) ||
    normalized.musicGenres.join('|') !== DEFAULT_PROFILE_SETTINGS.musicGenres.join('|') ||
    normalized.talkativeness !== DEFAULT_PROFILE_SETTINGS.talkativeness ||
    normalized.petsAllowed !== DEFAULT_PROFILE_SETTINGS.petsAllowed ||
    Boolean(normalized.studyPathType) ||
    Boolean(normalized.studyCourseName)
  );
};

const fallbackUser = {
  _id: null,
  name: 'Ospite',
  location: 'Trento',
  role: 'Passeggero',
  greeting: 'Ciao!',
  stats: {
    co2SavedKg: 0,
    travelPoints: 0,
    level: 'Bronze',
    trips: 0,
    rating: 0
  },
  preferences: ['Musica: Rock/Indie', 'Chiacchierone', 'Animali ammessi']
};

const memoryStore = {};
const storage = {
  getItem: async key => {
    try {
      if (await SecureStore.isAvailableAsync()) {
        return SecureStore.getItemAsync(key);
      }
    } catch (error) {
      // Ignore secure store failures and fall back to local storage.
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
    return memoryStore[key] ?? null;
  },
  setItem: async (key, value) => {
    try {
      if (await SecureStore.isAvailableAsync()) {
        await SecureStore.setItemAsync(key, value);
        return;
      }
    } catch (error) {
      // Ignore secure store failures and fall back to local storage.
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
    memoryStore[key] = value;
  },
  removeItem: async key => {
    try {
      if (await SecureStore.isAvailableAsync()) {
        await SecureStore.deleteItemAsync(key);
        return;
      }
    } catch (error) {
      // Ignore secure store failures and fall back to local storage.
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
      return;
    }
    delete memoryStore[key];
  }
};

const getStorageItemSafe = async (key, fallbackValue = null, timeoutMs = 1500) => {
  try {
    const value = await Promise.race([
      storage.getItem(key),
      new Promise(resolve => setTimeout(() => resolve(fallbackValue), timeoutMs)),
    ]);
    return value ?? fallbackValue;
  } catch (_error) {
    return fallbackValue;
  }
};

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('Runtime error in app root:', error);
  }

  render() {
    const { error } = this.state;
    if (error) {
      return (
        <SafeAreaView style={[styles.safe, styles.centered, { padding: 20 }]}>
          <Text style={styles.sectionTitle}>{localize('Errore applicazione', 'Application error')}</Text>
          <Text style={styles.errorText}>
            {localize(
              'Si è verificato un errore inatteso durante il rendering.',
              'An unexpected rendering error occurred.'
            )}
          </Text>
          <Text style={styles.subtleText}>{String(error?.message || error)}</Text>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];

const tabs = [
  { id: 'home', icon: 'home' },
  { id: 'search', icon: 'search' },
  { id: 'rewards', icon: 'rewards' },
  { id: 'chat', icon: 'chat' },
  { id: 'profile', icon: 'profile' }
];
const menuItems = [
  { id: 'driver-verification', icon: 'driver-verification' },
  { id: 'terms', icon: 'terms' },
  { id: 'faq', icon: 'faq' },
  { id: 'report', icon: 'report' },
  { id: 'feedback', icon: 'feedback' },
  { id: 'rewards-history', icon: 'rewards-history' },
  { id: 'export-data', icon: 'export-data' },
  { id: 'language-toggle', icon: 'language-toggle' },
  { id: 'delete-account', icon: 'delete-account' },
];
const REPORT_TYPE_OPTIONS = [
  { value: 'report bug', labelIt: 'Bug', labelEn: 'Bug' },
  { value: 'report profilo', labelIt: 'Profilo', labelEn: 'Profile' },
  { value: 'report viaggio', labelIt: 'Viaggio', labelEn: 'Trip' },
  { value: 'report pagamento', labelIt: 'Pagamento', labelEn: 'Payment' },
  { value: 'altro', labelIt: 'Altro', labelEn: 'Other' },
];
const createDefaultReportForm = () => ({
  reportType: REPORT_TYPE_OPTIONS[0].value,
  subject: '',
  description: '',
  attachments: [],
  termsAccepted: false,
  includeChatMessages: false,
  chatDisclosureAccepted: false,
  chatContextType: 'booking',
});
const createDefaultFeedbackForm = () => ({
  rating: 0,
  message: '',
  contact: '',
});
const FEEDBACK_HISTORY_LIMIT = 30;
const TRIP_FILTER_OPTIONS = [
  { value: 'all', labelIt: 'Tutti', labelEn: 'All' },
  { value: 'confirmed', labelIt: 'Confermati', labelEn: 'Confirmed' },
  { value: 'pending', labelIt: 'Da confermare', labelEn: 'Pending' },
  { value: 'in_progress', labelIt: 'In corso', labelEn: 'In progress' },
  { value: 'completed', labelIt: 'Conclusi', labelEn: 'Completed' },
];
const AUTOMATED_CHAT_MESSAGE_TYPES = new Set([
  'system',
  'special_request_driver_decision',
  'special_request_passenger_decision',
  'additional_request_submitted',
  'additional_request_surcharge_proposed',
  'additional_request_passenger_decision',
  'additional_request_payment',
]);

const DEFAULT_TIER_LEVELS = [
  { key: 'bronze', name: 'Bronzo', threshold: 700, bonusPoints: 50 },
  { key: 'silver', name: 'Argento', threshold: 2000, bonusPoints: 200 },
  { key: 'gold', name: 'Oro', threshold: 4500, bonusPoints: 500 },
];
const buildDemoTicketCode = () => `TKT-DEMO-${Math.floor(100000 + Math.random() * 900000)}`;

const getTabLabel = tabId => {
  if (tabId === 'home') return localize('Home', 'Home');
  if (tabId === 'search') return localize('Cerca', 'Search');
  if (tabId === 'rewards') return localize('Premi', 'Rewards');
  if (tabId === 'chat') return localize('Chat', 'Chat');
  if (tabId === 'profile') return localize('Profilo', 'Profile');
  return tabId;
};

const getMenuLabel = (itemId, language) => {
  if (itemId === 'terms') return localize('Termini e condizioni', 'Terms and conditions');
  if (itemId === 'faq') return 'FAQ';
  if (itemId === 'report') return localize('Segnalazioni', 'Reports');
  if (itemId === 'feedback') return localize('Aiutaci a migliorare', 'Help us improve');
  if (itemId === 'rewards-history') return localize('Storico premi', 'Rewards history');
  if (itemId === 'export-data') return localize('Esporta dati (ZIP)', 'Export data (ZIP)');
  if (itemId === 'language-toggle') {
    return language === 'it' ? "Passa all'inglese" : 'Switch to Italian';
  }
  if (itemId === 'driver-verification') return localize('Diventa autista', 'Become a driver');
  if (itemId === 'delete-account') return localize('Elimina account', 'Delete account');
  return itemId;
};

const ICON_TONE_COLORS = {
  default: '#1d4f84',
  active: '#1f8a44',
  muted: '#8ea0b4',
  danger: '#b91c1c',
  gold: '#8a5b00',
};

const getIconFallbackLabel = (iconId = '') => {
  const labels = {
    home: 'H',
    search: 'S',
    rewards: 'R',
    chat: 'C',
    profile: 'P',
    terms: 'TC',
    faq: '?',
    report: '!',
    'rewards-history': 'RH',
    'export-data': 'EX',
    'language-toggle': 'A',
    'driver-verification': 'DV',
    'delete-account': 'X',
    feedback: 'F',
    menu: 'M',
  };
  return labels[iconId] || 'I';
};

const renderIconGlyph = iconId => {
  switch (iconId) {
    case 'home':
      return (
        <>
          <path d="M3.5 10.5L12 3.5L20.5 10.5" />
          <path d="M5.5 9.8V20.5H18.5V9.8" />
          <path d="M10 20.5V14.5H14V20.5" />
        </>
      );
    case 'search':
      return (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16L20.5 20.5" />
        </>
      );
    case 'rewards':
      return (
        <>
          <rect x="3.5" y="8.5" width="17" height="12" rx="2.2" />
          <path d="M12 8.5V20.5" />
          <path d="M3.5 12.5H20.5" />
          <path d="M12 8.5C12 6.2 10.1 4.8 8.4 5.8C7 6.6 7.1 8.5 8.8 8.5H12Z" />
          <path d="M12 8.5C12 6.2 13.9 4.8 15.6 5.8C17 6.6 16.9 8.5 15.2 8.5H12Z" />
        </>
      );
    case 'chat':
      return (
        <>
          <path d="M4 5.5H20V15.5H9L4 19.5V5.5Z" />
          <path d="M8 10.5H16" />
        </>
      );
    case 'profile':
      return (
        <>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 19.5C6.8 16.7 9.1 15.5 12 15.5C14.9 15.5 17.2 16.7 19 19.5" />
        </>
      );
    case 'faq':
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.5 9.5C9.8 8 11 7 12.5 7C14.2 7 15.5 8.1 15.5 9.6C15.5 11 14.7 11.7 13.8 12.3C13 12.8 12.5 13.3 12.5 14.3" />
          <path d="M12.5 17.5L12.5 17.5" />
        </>
      );
    case 'terms':
      return (
        <>
          <path d="M7 4.5H17L20 7.5V19.5H7V4.5Z" />
          <path d="M17 4.5V8H20" />
          <path d="M10 11H17" />
          <path d="M10 14H17" />
          <path d="M10 17H15" />
        </>
      );
    case 'report':
      return (
        <>
          <path d="M5 20.5V4.5" />
          <path d="M5 5.5H16L14 9.5L16 13.5H5" />
        </>
      );
    case 'rewards-history':
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12L15.5 14" />
          <path d="M7.2 4.6L5.4 2.8" />
        </>
      );
    case 'export-data':
      return (
        <>
          <path d="M12 4.5V15.5" />
          <path d="M8 11.5L12 15.5L16 11.5" />
          <path d="M4.5 19.5H19.5" />
        </>
      );
    case 'language-toggle':
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M3.8 12H20.2" />
          <path d="M12 3.5C14.8 5.9 16.2 8.8 16.2 12C16.2 15.2 14.8 18.1 12 20.5" />
          <path d="M12 3.5C9.2 5.9 7.8 8.8 7.8 12C7.8 15.2 9.2 18.1 12 20.5" />
        </>
      );
    case 'driver-verification':
      return (
        <>
          <path d="M12 3.5L18.5 6V11.8C18.5 15.4 15.9 18.7 12 20.5C8.1 18.7 5.5 15.4 5.5 11.8V6L12 3.5Z" />
          <path d="M9 12.2L11.2 14.3L15.2 10.2" />
        </>
      );
    case 'delete-account':
      return (
        <>
          <path d="M4.5 6.5H19.5" />
          <path d="M9 6.5V4.5H15V6.5" />
          <path d="M7.5 6.5L8.3 19.5H15.7L16.5 6.5" />
          <path d="M10 10V16" />
          <path d="M14 10V16" />
        </>
      );
    case 'feedback':
      return (
        <>
          <path d="M8.2 14.8C6.8 13.6 6 11.9 6 10.1C6 6.8 8.7 4.2 12 4.2C15.3 4.2 18 6.8 18 10.1C18 11.9 17.2 13.6 15.8 14.8C15 15.5 14.5 16.4 14.4 17.5H9.6C9.5 16.4 9 15.5 8.2 14.8Z" />
          <path d="M9 17.5H15" />
          <path d="M9.5 20.2H14.5" />
        </>
      );
    case 'menu':
      return (
        <>
          <path d="M4 7H20" />
          <path d="M4 12H20" />
          <path d="M4 17H20" />
        </>
      );
    default:
      return <circle cx="12" cy="12" r="8.5" />;
  }
};

function AppIcon({ iconId, size = 18, tone = 'default' }) {
  const color = ICON_TONE_COLORS[tone] || ICON_TONE_COLORS.default;

  if (Platform.OS === 'web') {
    return (
      <View style={styles.appIconCanvas}>
        <svg
          viewBox="0 0 24 24"
          width={size}
          height={size}
          fill="none"
          stroke={color}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {renderIconGlyph(iconId)}
        </svg>
      </View>
    );
  }

  return (
    <View style={[styles.appIconFallback, { width: size, height: size, borderColor: color }]}>
      <Text style={[styles.appIconFallbackText, { color }]}>{getIconFallbackLabel(iconId)}</Text>
    </View>
  );
}

const getTripFilterLabel = value => {
  const found = TRIP_FILTER_OPTIONS.find(option => option.value === value);
  if (!found) {
    return localize('Tutti', 'All');
  }
  return isEnglishLanguage() ? found.labelEn : found.labelIt;
};

const getReportStatusProps = status => {
  if (status === 'chiusa' || status === 'chiuso') {
    return { label: localize('Chiuso', 'Closed'), style: [styles.badge, styles.reportBadgeClosed] };
  }

  if (status === 'letta') {
    return { label: localize('Letta', 'Read'), style: [styles.badge, styles.reportBadgeReview] };
  }

  return { label: localize('Inviata', 'Sent'), style: [styles.badge, styles.reportBadgeOpen] };
};

const getReportTypeLabel = value => {
  const found = REPORT_TYPE_OPTIONS.find(option => option.value === value);
  if (!found) {
    return localize('Altro', 'Other');
  }
  return isEnglishLanguage() ? found.labelEn : found.labelIt;
};

const normalizeReportItem = report => {
  const createdAt = report?.createdAt || new Date().toISOString();
  const resolvedDate = typeof report?.date === 'string' ? report.date : createdAt.slice(0, 10);
  const rawMetadata = report?.metadata && typeof report.metadata === 'object'
    ? report.metadata
    : {};
  const rawChatContext = rawMetadata?.chatContext && typeof rawMetadata.chatContext === 'object'
    ? rawMetadata.chatContext
    : {};
  const rawTermsAcceptance = rawMetadata?.termsAcceptance && typeof rawMetadata.termsAcceptance === 'object'
    ? rawMetadata.termsAcceptance
    : {};
  const resolvedAttachments = Array.isArray(report?.attachments)
    ? report.attachments
      .map((item, index) => ({
        id: item?.id || `attachment-${index + 1}`,
        originalFileName: item?.originalFileName || `allegato-${index + 1}`,
        mimeType: item?.mimeType || '',
        sizeBytes: Number(item?.sizeBytes || 0),
      }))
      .slice(0, REPORT_MAX_ATTACHMENTS)
    : [];

  return {
    id: report?._id || report?.id || `report-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ticketCode: report?.ticketId || report?.ticketCode || 'TKT-ND',
    sender: report?.sender || null,
    subject: report?.subject || '',
    reportType: report?.reportType || 'altro',
    description: report?.description || '',
    attachments: resolvedAttachments,
    status: report?.status || 'inviata',
    date: resolvedDate,
    createdAt,
    updatedAt: report?.updatedAt || createdAt,
    statusHistory: Array.isArray(report?.statusHistory) ? report.statusHistory : [],
    metadata: {
      termsAcceptance: {
        acceptedAt: rawTermsAcceptance?.acceptedAt || null,
        version: rawTermsAcceptance?.version || '',
        chatDisclosureAccepted: Boolean(rawTermsAcceptance?.chatDisclosureAccepted),
      },
      chatContext: {
        includedByUser: Boolean(rawChatContext?.includedByUser),
        contextType: rawChatContext?.contextType || null,
        bookingId: rawChatContext?.bookingId || null,
        rideId: rawChatContext?.rideId || null,
        routeLabel: rawChatContext?.routeLabel || '',
        messageCount: Number(rawChatContext?.messageCount || 0),
        maxMessages: Number(rawChatContext?.maxMessages || REPORT_CHAT_CONTEXT_MAX_MESSAGES),
      },
    },
  };
};

const normalizeFeedbackItem = (feedback, index = 0) => {
  const rawRating = Number(feedback?.rating);
  const normalizedRating = Number.isFinite(rawRating)
    ? Math.min(5, Math.max(1, Math.round(rawRating)))
    : 0;
  const normalizedMessage = typeof feedback?.message === 'string'
    ? feedback.message.trim()
    : '';
  const normalizedContact = typeof feedback?.contact === 'string'
    ? feedback.contact.trim()
    : '';
  const createdAt = feedback?.createdAt || new Date().toISOString();

  return {
    id: feedback?.id || `feedback-${Date.now()}-${index + 1}`,
    rating: normalizedRating,
    message: normalizedMessage,
    contact: normalizedContact,
    createdAt,
  };
};
const TAB_BAR_HEIGHT = 64;

const formatTime = value => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' });
};

const formatDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString(getAppLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatDateTime = value => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString(getAppLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const parseDateAndTimeInput = (dateValue, timeValue) => {
  const dateText = String(dateValue || '').trim();
  const timeText = String(timeValue || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText) || !/^\d{2}:\d{2}$/.test(timeText)) {
    return null;
  }

  const [hours, minutes] = timeText.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  const parsed = new Date(`${dateText}T${timeText}:00`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
};

const isDateTimeInPast = (dateValue, timeValue, graceMs = 60 * 1000) => {
  const parsed = parseDateAndTimeInput(dateValue, timeValue);
  if (!parsed) {
    return false;
  }
  return parsed.getTime() < (Date.now() - graceMs);
};

const formatReportDate = value => {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    return isEnglishLanguage()
      ? `${match[2]}/${match[3]}/${match[1]}`
      : `${match[3]}/${match[2]}/${match[1]}`;
  }
  return formatDate(value);
};

const resolveEntityId = value => {
  if (!value) {
    return null;
  }
  if (typeof value === 'object') {
    return value._id || value.id || null;
  }
  return value;
};

const computeAdditionalRequestTotals = (requests = []) => {
  const source = Array.isArray(requests) ? requests : [];

  return source.reduce((acc, item) => {
    const amount = Number(item?.surchargeAmount || 0);
    const safeAmount = Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
    const status = String(item?.status || '');

    acc.totalAmount = Number((acc.totalAmount + safeAmount).toFixed(2));

    if (status === 'accepted') {
      acc.acceptedUnpaidAmount = Number((acc.acceptedUnpaidAmount + safeAmount).toFixed(2));
      acc.acceptedUnpaidCount += 1;
    }

    if (status === 'paid') {
      acc.paidAmount = Number((acc.paidAmount + safeAmount).toFixed(2));
      acc.paidCount += 1;
    }

    if (status === 'surcharge_proposed') {
      acc.pendingDecisionAmount = Number((acc.pendingDecisionAmount + safeAmount).toFixed(2));
      acc.pendingDecisionCount += 1;
    }

    return acc;
  }, {
    totalAmount: 0,
    acceptedUnpaidAmount: 0,
    acceptedUnpaidCount: 0,
    paidAmount: 0,
    paidCount: 0,
    pendingDecisionAmount: 0,
    pendingDecisionCount: 0,
  });
};

const normalizeAdditionalRequest = (request = {}, index = 0) => {
  const surchargeAmount = Number(request?.surchargeAmount || 0);

  return {
    id: request?._id || request?.id || `additional-request-${index + 1}`,
    passengerSummary: request?.passengerSummary || '',
    driverSummary: request?.driverSummary || '',
    surchargeAmount: Number.isFinite(surchargeAmount) ? surchargeAmount : 0,
    status: request?.status || 'submitted',
    createdAt: request?.createdAt || null,
    proposedAt: request?.proposedAt || null,
    passengerDecisionAt: request?.passengerDecisionAt || null,
    paidAt: request?.paidAt || null,
  };
};

const normalizeRide = ride => {
  const fromLocation = typeof ride.from === 'object' ? ride.from : { name: ride.from };
  const toLocation = typeof ride.to === 'object' ? ride.to : { name: ride.to };
  const fromLabel = fromLocation?.name || localize('Partenza', 'Departure');
  const toLabel = toLocation?.name || localize('Destinazione', 'Destination');

  const seatsLeft = typeof ride.seats === 'number'
    ? Math.max(ride.seats, 0)
    : Math.max(Number(ride.seatsLeft || 0), 0);
  const luggageLeft = typeof ride.luggage === 'number'
    ? Math.max(ride.luggage, 0)
    : Math.max(Number(ride.luggageLeft || 0), 0);

  const dateObj = new Date(ride.time);
  const isValidDate = !Number.isNaN(dateObj.getTime());

  let driverName = localize('Autista', 'Driver');
  if (ride.driverId && typeof ride.driverId === 'object' && ride.driverId.name) {
    driverName = ride.driverId.name;
  } else if (ride.driver && typeof ride.driver === 'object' && ride.driver.name) {
    driverName = ride.driver.name;
  } else if (ride.driver && typeof ride.driver === 'string') {
    driverName = ride.driver;
  }

  const priceValue = typeof ride.price === 'number'
    ? ride.price
    : Number.parseFloat(String(ride.price || '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
  const resolvedPrice = Number.isFinite(priceValue) ? `€${priceValue.toFixed(2)}` : ride.price;

  const rideId = ride._id || ride.id;
  const mapsUrl = ride.mapsUrl || buildGoogleMapsDirectionsUrl({
    origin: fromLabel,
    destination: toLabel,
    originPlaceId: fromLocation?.placeId,
    destinationPlaceId: toLocation?.placeId,
  });

  return {
    id: rideId,
    from: fromLabel,
    to: toLabel,
    date: isValidDate ? dateObj.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'short' }) : '',
    time: isValidDate ? dateObj.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) : ride.time,
    rawDate: isValidDate ? dateObj : new Date(0),
    duration: ride.duration,
    driver: driverName,
    driverId: ride.driverId,
    rating: ride.rating,
    seatsLeft,
    luggageLeft,
    seatsRequestedDefault: 1,
    luggageRequestedDefault: 0,
    fromPlaceId: fromLocation?.placeId || '',
    toPlaceId: toLocation?.placeId || '',
    mapsUrl,
    shareLink: ride.shareLink || '',
    priceValue: Number.isFinite(priceValue) ? priceValue : 0,
    price: resolvedPrice,
    pricing: ride.pricing || null,
    status: ride.status,
  };
};

const normalizeBooking = booking => {
  const rawTime = booking.time || booking.ride?.time;
  const dateObj = new Date(rawTime);
  const isValidDate = !Number.isNaN(dateObj.getTime());
  const fromLocation = typeof booking.from === 'object' ? booking.from : { name: booking.from };
  const toLocation = typeof booking.to === 'object' ? booking.to : { name: booking.to };
  const fromLabel = fromLocation?.name || localize('Partenza', 'Departure');
  const toLabel = toLocation?.name || localize('Destinazione', 'Destination');
  const rideId = booking.ride?._id || booking.ride;
  const specialRequest = booking.specialRequest || {};
  const pricing = booking.pricing || {};
  const additionalRequests = Array.isArray(booking.additionalRequests)
    ? booking.additionalRequests.map((item, index) => normalizeAdditionalRequest(item, index))
    : [];
  const additionalRequestTotals = booking.additionalRequestTotals
    ? {
        totalAmount: Number(booking.additionalRequestTotals.totalAmount || 0),
        acceptedUnpaidAmount: Number(booking.additionalRequestTotals.acceptedUnpaidAmount || 0),
        acceptedUnpaidCount: Number(booking.additionalRequestTotals.acceptedUnpaidCount || 0),
        paidAmount: Number(booking.additionalRequestTotals.paidAmount || 0),
        paidCount: Number(booking.additionalRequestTotals.paidCount || 0),
        pendingDecisionAmount: Number(booking.additionalRequestTotals.pendingDecisionAmount || 0),
        pendingDecisionCount: Number(booking.additionalRequestTotals.pendingDecisionCount || 0),
      }
    : computeAdditionalRequestTotals(additionalRequests);
  const rideStatus = booking.ride?.status || null;
  const rawBookingStatus = booking.status;
  let displayStatus = rawBookingStatus;
  const specialStatus = String(specialRequest.status || 'none').toLowerCase();
  const normalizedRawBookingStatus = String(rawBookingStatus || '').toLowerCase();

  const isPendingSpecialBooking =
    (normalizedRawBookingStatus === 'pending_special_request'
      || normalizedRawBookingStatus === 'pending')
    && (specialStatus === 'pending_driver_review'
      || specialStatus === 'accepted'
      || specialStatus === 'surcharge_proposed');

  if (isPendingSpecialBooking && isTripConcludedForRequests({ rideStatus, rawDate: isValidDate ? dateObj : rawTime })) {
    displayStatus = 'cancelled';
  }

  if (rideStatus === 'in_progress' && rawBookingStatus === 'confirmed') {
    displayStatus = 'in_progress';
  } else if (rideStatus === 'completed' && rawBookingStatus === 'confirmed') {
    displayStatus = booking.reviewStatus || booking.review?.status ? 'completed' : 'review_pending';
  }

  return {
    id: booking._id || booking.id,
    rideId,
    from: fromLabel,
    to: toLabel,
    date: isValidDate ? dateObj.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'short' }) : formatDate(booking.time),
    time: isValidDate ? dateObj.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) : formatTime(booking.time),
    rawDate: isValidDate ? dateObj : new Date(0),
    pickup: booking.pickup || booking.meetingPoint,
    status: displayStatus,
    rideStatus,
    driver: booking.driverName || booking.driver,
    passengerName: booking.passengerName || booking.passengerId?.name || '',
    driverId: resolveEntityId(booking.driverId),
    passengerId: resolveEntityId(booking.passengerId),
    reviewStatus: booking.reviewStatus || booking.review?.status || null,
    bookingId: booking._id || booking.id,
    price: typeof booking.price === 'number' ? `€${booking.price.toFixed(2)}` : booking.price,
    priceValue: Number(booking.price || pricing.totalAmount || 0),
    pricing,
    seats: Number(booking.seats || 1),
    luggage: Number(booking.luggage || 0),
    specialRequest,
    specialRequestText: specialRequest.text || '',
    specialRequestStatus: specialRequest.status || 'none',
    specialRequestSurchargeAmount: Number(specialRequest.surchargeAmount || 0),
    additionalRequests,
    additionalRequestTotals,
    viewerRole: booking.viewerRole || null,
    fromPlaceId: fromLocation?.placeId || booking.ride?.from?.placeId || '',
    toPlaceId: toLocation?.placeId || booking.ride?.to?.placeId || '',
    mapsUrl: buildGoogleMapsDirectionsUrl({
      origin: fromLabel,
      destination: toLabel,
      originPlaceId: fromLocation?.placeId || booking.ride?.from?.placeId,
      destinationPlaceId: toLocation?.placeId || booking.ride?.to?.placeId,
    }),
    shareLink: booking.ride?.shareLink || booking.shareLink || '',
    distanceValue: booking.ride?.distanceValue || 0,
  };
};

const getStatusProps = status => {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'scheduled') {
    return { label: localize('Confermato', 'Confirmed'), style: [styles.badge, styles.badgeSuccess] };
  }

  if (normalized === 'completed') {
    return { label: localize('Terminato', 'Completed'), style: [styles.badge, styles.badgeNeutral] };
  }

  if (normalized === 'review_pending') {
    return { label: localize('Terminato', 'Completed'), style: [styles.badge, styles.badgeNeutral] };
  }

  if (normalized === 'pending_special_request') {
    return { label: localize('Da confermare', 'Pending'), style: [styles.badge, styles.badgePending] };
  }

  if (normalized === 'pending') {
    return { label: localize('Da confermare', 'Pending'), style: [styles.badge, styles.badgePending] };
  }

  if (normalized === 'confirmed') {
    return { label: localize('Confermato', 'Confirmed'), style: [styles.badge, styles.badgeSuccess] };
  }

  if (normalized === 'in_progress') {
    return { label: localize('In corso', 'In progress'), style: [styles.badge, styles.badgeInfo] };
  }

  if (normalized === 'cancelled') {
    return { label: localize('Annullato', 'Cancelled'), style: [styles.badge, styles.badgeDanger] };
  }

  return { label: localize('Confermato', 'Confirmed'), style: [styles.badge, styles.badgeSuccess] };
};

const isPendingTripStatus = (status) => {
  const normalized = String(status || '').toLowerCase();
  return normalized === 'pending_special_request' || normalized === 'pending';
};

const isConfirmedTripStatus = (status) => {
  const normalized = String(status || '').toLowerCase();
  return normalized === 'confirmed' || normalized === 'scheduled';
};

const isCompletedTripStatus = (status) => {
  const normalized = String(status || '').toLowerCase();
  return normalized === 'completed' || normalized === 'review_pending';
};

const isTripConcludedForRequests = ({ rideStatus, rawDate } = {}) => {
  const normalizedRideStatus = String(rideStatus || '').toLowerCase();
  if (normalizedRideStatus === 'completed') {
    return true;
  }

  if (!rawDate) {
    return false;
  }

  const timestamp = new Date(rawDate).getTime();
  if (!Number.isFinite(timestamp)) {
    return false;
  }

  return timestamp < (Date.now() - SPECIAL_REQUEST_ARCHIVE_GRACE_MS);
};

const isAutomatedChatMessage = (type) => {
  const normalized = String(type || '').toLowerCase();
  return AUTOMATED_CHAT_MESSAGE_TYPES.has(normalized);
};

const getRewardPoints = reward => {
  if (typeof reward?.crediti === 'number') {
    return reward.crediti;
  }

  if (typeof reward?.pointsRequired === 'number') {
    return reward.pointsRequired;
  }

  if (typeof reward?.cost === 'string') {
    const parsed = Number.parseInt(reward.cost.replace(/[^0-9]/g, ''), 10);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }

  return Number.POSITIVE_INFINITY;
};

const normalizeRewardItem = (reward, index = 0) => {
  const fallbackId = `reward-${index + 1}`;
  const title = pickLocalizedValue(
    reward?.nomePremio || reward?.titleIt || reward?.nameIt || reward?.title || reward?.name,
    reward?.nomePremioEn || reward?.titleEn || reward?.nameEn,
    localize(`Premio ${index + 1}`, `Reward ${index + 1}`)
  );
  const description = pickLocalizedValue(
    reward?.descrizione || reward?.descriptionIt || reward?.description,
    reward?.descrizioneEn || reward?.descriptionEn,
    ''
  );
  const pointsRequired = getRewardPoints(reward);

  return {
    id: reward?._id || reward?.id || fallbackId,
    title,
    description,
    pointsRequired,
    cost: Number.isFinite(pointsRequired) ? `${pointsRequired} pt` : (reward?.cost || 'n/d'),
  };
};

const normalizeRewardItems = items => {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.map((item, index) => normalizeRewardItem(item, index));
};

const normalizeRewardHistoryItem = (item, index = 0) => {
  const user = item?.user || {};
  const reward = item?.reward || {};
  const pointsSpent = Number(item?.pointsSpent || 0);
  const balanceAfter = Number(item?.balanceAfter || 0);

  return {
    id: item?._id || item?.id || `reward-history-${index + 1}`,
    transactionId: item?.transactionId || `RTX-${index + 1}`,
    userName: user?.name || item?.userName || localize('Utente', 'User'),
    userEmail: user?.email || item?.userEmail || localize('Email non disponibile', 'Email not available'),
    rewardName: pickLocalizedValue(
      reward?.nameIt || item?.rewardName,
      reward?.nameEn || item?.rewardNameEn,
      localize('Premio', 'Reward')
    ),
    pointsSpent: Number.isFinite(pointsSpent) ? pointsSpent : 0,
    balanceAfter: Number.isFinite(balanceAfter) ? balanceAfter : 0,
    createdAt: item?.createdAt || new Date().toISOString(),
  };
};

const normalizeRewardHistoryItems = items => {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.map((item, index) => normalizeRewardHistoryItem(item, index));
};

const deriveTierProgress = source => {
  const totalAccumulatedPoints = Number(source?.totalAccumulatedPoints || 0);
  const safeTotal = Number.isFinite(totalAccumulatedPoints) && totalAccumulatedPoints > 0
    ? totalAccumulatedPoints
    : 0;
  const sourceTiers = Array.isArray(source?.tiers) && source.tiers.length
    ? source.tiers
    : DEFAULT_TIER_LEVELS;
  const tiers = sourceTiers.map(raw => {
    const threshold = Number(raw?.threshold || 0);
    const safeThreshold = Number.isFinite(threshold) && threshold > 0 ? threshold : 0;
    const achieved = typeof raw?.achieved === 'boolean' ? raw.achieved : safeTotal >= safeThreshold;
    const claimed = Boolean(raw?.claimed);
    const claimable = typeof raw?.claimable === 'boolean' ? raw.claimable : (achieved && !claimed);

    return {
      key: raw?.key || `tier-${safeThreshold}`,
      name: raw?.name || 'Tier',
      threshold: safeThreshold,
      bonusPoints: Number(raw?.bonusPoints || 0),
      achieved,
      claimed,
      claimable,
      remainingPoints: Number.isFinite(Number(raw?.remainingPoints))
        ? Number(raw.remainingPoints)
        : Math.max(safeThreshold - safeTotal, 0),
    };
  });

  const sortedTiers = [...tiers].sort((a, b) => a.threshold - b.threshold);
  const currentTier = source?.currentTier
    || [...sortedTiers].reverse().find(tier => tier.achieved)?.name
    || 'Base';
  const currentTierKey = source?.currentTierKey
    || [...sortedTiers].reverse().find(tier => tier.achieved)?.key
    || 'base';
  const nextTierFromPayload = source?.nextTier;
  const nextTier = nextTierFromPayload
    ? {
        key: nextTierFromPayload.key,
        name: nextTierFromPayload.name,
        threshold: Number(nextTierFromPayload.threshold || 0),
        bonusPoints: Number(nextTierFromPayload.bonusPoints || 0),
        remainingPoints: Number(nextTierFromPayload.remainingPoints || 0),
      }
    : sortedTiers.find(tier => !tier.achieved) || null;
  const claimableTiers = Array.isArray(source?.claimableTiers) && source.claimableTiers.length
    ? source.claimableTiers.map(tier => ({
        key: tier.key,
        name: tier.name,
        threshold: Number(tier.threshold || 0),
        bonusPoints: Number(tier.bonusPoints || 0),
      }))
    : sortedTiers
        .filter(tier => tier.claimable)
        .map(tier => ({
          key: tier.key,
          name: tier.name,
          threshold: tier.threshold,
          bonusPoints: tier.bonusPoints,
        }));

  const maxThreshold = Number(sortedTiers[sortedTiers.length - 1]?.threshold || 1);
  const rawPercent = Number(source?.pathPercent);
  const pathPercent = Number.isFinite(rawPercent)
    ? Math.min(Math.max(rawPercent, 0), 100)
    : Math.min((safeTotal / maxThreshold) * 100, 100);

  return {
    totalAccumulatedPoints: safeTotal,
    currentTier,
    currentTierKey,
    nextTier,
    pathPercent,
    tiers: sortedTiers,
    claimableTiers,
  };
};

const getDefaultRewardsState = () => ({
  balance: Number(mockRewards?.balance || 0),
  status: mockRewards?.status || 'Bronze',
  historyLink: mockRewards?.historyLink || localize('Vedi storico', 'View history'),
  items: normalizeRewardItems(mockRewards?.items),
  history: normalizeRewardHistoryItems(mockRewards?.history),
  tierProgress: deriveTierProgress({
    totalAccumulatedPoints: Number(mockRewards?.balance || 0),
    currentTier: mockRewards?.status || 'Bronzo',
  }),
});

const mergeRewardsState = (baseState, payload) => {
  const hasItems = Array.isArray(payload?.items);
  const hasHistory = Array.isArray(payload?.history);
  const remoteItems = normalizeRewardItems(payload?.items);
  const remoteHistory = normalizeRewardHistoryItems(payload?.history);
  const mergedTierProgress = deriveTierProgress({
    ...(baseState?.tierProgress || {}),
    ...(payload?.tierProgress || {}),
  });

  return {
    ...baseState,
    balance: Number.isFinite(Number(payload?.balance))
      ? Number(payload.balance)
      : baseState.balance,
    status: payload?.status || mergedTierProgress.currentTier || baseState.status || 'Bronze',
    historyLink: payload?.historyLink || baseState.historyLink || localize('Vedi storico', 'View history'),
    items: hasItems ? remoteItems : baseState.items,
    history: hasHistory ? remoteHistory : (baseState.history || []),
    tierProgress: mergedTierProgress,
  };
};

function AppContent() {
  const [activeTab, setActiveTab] = useState('home');
  const [language, setLanguage] = useState(DEFAULT_APP_LANGUAGE);
  const [authToken, setAuthToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsReady, setTermsReady] = useState(false);
  const [termsSubmitting, setTermsSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [useMockData, setUseMockData] = useState(false);
  const [user, setUser] = useState(fallbackUser);
  const [rides, setRides] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [chatBookings, setChatBookings] = useState([]);
  const [rewards, setRewards] = useState({
    balance: 0,
    status: 'Bronze',
    historyLink: localize('Vedi storico', 'View history'),
    items: [],
    history: [],
    tierProgress: deriveTierProgress({ totalAccumulatedPoints: 0 }),
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [formState, setFormState] = useState({
    from: '',
    fromPlaceId: '',
    fromSelected: false,
    to: '',
    toPlaceId: '',
    toSelected: false,
    date: '',
    time: new Date().toTimeString().slice(0, 5),
    seats: '1',
    luggage: '0',
  });
  const [formStatus, setFormStatus] = useState({ loading: false, error: '', success: '' });
  const [chatMessages, setChatMessages] = useState([]);
  const [chatAnnouncements, setChatAnnouncements] = useState([]);
  const [chatTarget, setChatTarget] = useState(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatAnnouncementsLoading, setChatAnnouncementsLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatAnnouncementsError, setChatAnnouncementsError] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatAnnouncementInput, setChatAnnouncementInput] = useState('');
  const [chatActionLoading, setChatActionLoading] = useState(false);
  const [chatNotifications, setChatNotifications] = useState([]);
  const [chatNotificationsLoading, setChatNotificationsLoading] = useState(false);
  const [chatNotificationsVisible, setChatNotificationsVisible] = useState(false);
  const [chatStatusFilter, setChatStatusFilter] = useState('confirmed');
  const [chatOpenPrivateSignal, setChatOpenPrivateSignal] = useState(0);
  const [chatClosePrivateSignal, setChatClosePrivateSignal] = useState(0);
  const [chatPrivateModeOpen, setChatPrivateModeOpen] = useState(false);
  const [profileSettings, setProfileSettings] = useState(DEFAULT_PROFILE_SETTINGS);
  const [profileHistory, setProfileHistory] = useState([]);
  const [activeRewardRedemptions, setActiveRewardRedemptions] = useState([]);
  const [rewardExpiredNotice, setRewardExpiredNotice] = useState(false);
  const [isBurgerMenuOpen, setIsBurgerMenuOpen] = useState(false);
  const [accountDeleteLoading, setAccountDeleteLoading] = useState(false);
  const [dataExportLoading, setDataExportLoading] = useState(false);
  const [reportForm, setReportForm] = useState(createDefaultReportForm());
  const [reportFormStatus, setReportFormStatus] = useState({ loading: false, error: '', success: '' });
  const [reports, setReports] = useState([]);
  const [reportNotifications, setReportNotifications] = useState([]);
  const [feedbackForm, setFeedbackForm] = useState(createDefaultFeedbackForm());
  const [feedbackFormStatus, setFeedbackFormStatus] = useState({ loading: false, error: '', success: '' });
  const [feedbackHistory, setFeedbackHistory] = useState([]);
  const reportStatusCacheRef = useRef({});
  const [lastActiveAt, setLastActiveAt] = useState(Date.now());
  const [modalVisible, setModalVisible] = useState(false);
  const [rideEditingTarget, setRideEditingTarget] = useState(null);
  const [newRide, setNewRide] = useState({
    from: '',
    fromLat: null,
    fromLng: null,
    fromPlaceId: '',
    fromSelected: false,
    to: '',
    toLat: null,
    toLng: null,
    toPlaceId: '',
    toSelected: false,
    date: '',
    time: '',
    seats: '3',
    luggage: '0',
  });
  // Stato per il recap acquisto
  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [selectedRide, setSelectedRide] = useState(null);
  const [bookingActionLoading, setBookingActionLoading] = useState(false);
  const [bookingRequest, setBookingRequest] = useState({
    seats: '1',
    luggage: '0',
    specialRequest: '',
    paymentMethod: 'card',
  });
  const [driverReviewsSummary, setDriverReviewsSummary] = useState({});
  const [driverReviewsLoading, setDriverReviewsLoading] = useState(false);
  const [driverReviewsError, setDriverReviewsError] = useState('');
  const [pendingReviewTarget, setPendingReviewTarget] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 0 });
  const [reviewSubmissionStatus, setReviewSubmissionStatus] = useState({ loading: false, error: '', success: '' });
  const [missingReviewReminder, setMissingReviewReminder] = useState(null);
  const [tripStatusFilter, setTripStatusFilter] = useState('confirmed');
  const [rideLifecycleLoading, setRideLifecycleLoading] = useState('');
  const [publicProfileModal, setPublicProfileModal] = useState({
    visible: false,
    loading: false,
    error: '',
    data: null,
  });
  // Stato per il toggle "Notificami"
  const [notifySwitch, setNotifySwitch] = useState(false);
  // Stato specifico per i risultati della ricerca
  const [searchResults, setSearchResults] = useState([]);
  // Serve per capire se l'utente ha premuto "Cerca" almeno una volta
  const [searchHasRun, setSearchHasRun] = useState(false);
  const [driverVerification, setDriverVerification] = useState(null);
  const [driverVerificationModalVisible, setDriverVerificationModalVisible] = useState(false);
  const [driverVerificationTermsModalVisible, setDriverVerificationTermsModalVisible] = useState(false);
  const [driverVerificationSubmitting, setDriverVerificationSubmitting] = useState(false);
  const [driverVerificationForm, setDriverVerificationForm] = useState({
    licenseDocument: null,
    rcAutoCoverageDocument: null,
    termsAccepted: false,
  });
  const [activeNewRideAutocompleteField, setActiveNewRideAutocompleteField] = useState(null);
  const [newRideAutocompleteState, setNewRideAutocompleteState] = useState({
    from: { loading: false, error: '', items: [] },
    to: { loading: false, error: '', items: [] },
  });
  const newRideAutocompleteDebounceRef = useRef({ from: null, to: null });
  const newRideAutocompleteRequestRef = useRef({ from: 0, to: 0 });
  const ambientFloat = useRef(new Animated.Value(0)).current;
  const ambientPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ambientFloat, {
          toValue: 1,
          duration: 5200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(ambientFloat, {
          toValue: 0,
          duration: 5200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ambientPulse, {
          toValue: 1,
          duration: 2600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ambientPulse, {
          toValue: 0,
          duration: 2600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    floatLoop.start();
    pulseLoop.start();

    return () => {
      floatLoop.stop();
      pulseLoop.stop();
    };
  }, [ambientFloat, ambientPulse]);

  useEffect(() => {
    setAppLanguage(language);
  }, [language]);

  // GESTIONE DEEP LINKING (Login OAuth)
  useEffect(() => {
    // Funzione unica per gestire l'URL (chiamata sia all'avvio che al resume)
    const handleDeepLink = async (url) => {
      if (!url) return;

      try {
        // Parsing dell'URL per estrarre i parametri
        // Su mobile l'URL sarà tipo: trentingo://auth/oauth/callback?accessToken=...
        // Su web sarà tipo: http://localhost:8081?accessToken=...
        
        // Creiamo un oggetto URL (funziona su Web e RN recenti) o usiamo regex fallback
        const queryParams = {};
        
        if (Platform.OS === 'web') {
           const urlObj = new URL(url);
           urlObj.searchParams.forEach((val, key) => { queryParams[key] = val; });
        } else {
           // Fallback manuale per schemi custom su mobile se URL() fallisce
           const queryString = url.split('?')[1];
           if (queryString) {
             queryString.split('&').forEach(param => {
               const [key, value] = param.split('=');
               if (key) queryParams[key] = decodeURIComponent(value || '');
             });
           }
        }

        const accessToken = queryParams['accessToken'];
        const refreshToken = queryParams['refreshToken'];
        const error = queryParams['error'];

        if (error) {
          setAuthError(decodeURIComponent(error));
          Alert.alert(localize('Errore login', 'Login error'), decodeURIComponent(error));
          return;
        }

        if (accessToken) {
          await handleAuthSuccess({
            token: accessToken,
            refreshToken,
          });

          // Pulizia URL su Web per estetica
          if (Platform.OS === 'web' && window.history && window.history.replaceState) {
            const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }
      } catch (err) {
        console.error("Errore parsing deep link:", err);
      }
    };

    // 1. Controllo all'avvio dell'app (Cold Start)
    const checkInitialUrl = async () => {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        handleDeepLink(initialUrl);
      }
    };
    
    checkInitialUrl();

    // 2. Ascoltatore per quando l'app è in background e viene riaperta dal browser (Warm Start)
    const subscription = Linking.addEventListener('url', (event) => {
      handleDeepLink(event.url);
    });

    return () => {
      // Pulizia ascoltatore quando il componente viene smontato
      subscription.remove();
    };
  }, []); // Dipendenze vuote: esegui solo al mount
  const idleTimerRef = useRef(null);

  useEffect(() => {
    const restoreToken = async () => {
      const [
        savedToken,
        savedRefreshToken,
        savedAuthMode,
        savedProfileSettings,
        savedProfileHistory,
        savedFeedbackHistory,
        savedTermsAccepted,
        savedLanguage,
      ] = await Promise.all([
        getStorageItemSafe('authToken'),
        getStorageItemSafe('refreshToken'),
        getStorageItemSafe(AUTH_MODE_KEY),
        getStorageItemSafe(PROFILE_SETTINGS_KEY),
        getStorageItemSafe(PROFILE_HISTORY_KEY),
        getStorageItemSafe(FEEDBACK_HISTORY_KEY, '[]'),
        getStorageItemSafe(TERMS_ACCEPTED_KEY),
        getStorageItemSafe(LANGUAGE_KEY, DEFAULT_APP_LANGUAGE),
      ]);

      const isDemoSession =
        savedAuthMode === 'demo' ||
        (savedAuthMode === null && savedToken === 'demo-mock-token');

      if (isDemoSession) {
        setUseMockData(true);
      }

      if (savedToken) {
        setAuthToken(savedToken);
      }
      if (savedRefreshToken) {
        setRefreshToken(savedRefreshToken);
      }
      const restoredLanguage = normalizeLanguage(savedLanguage);
      setAppLanguage(restoredLanguage);
      setLanguage(restoredLanguage);
      setTermsAccepted(savedTermsAccepted === 'true');
      setTermsReady(true);
      const parsedProfileSettings = normalizeProfileSettings(
        parseJson(savedProfileSettings) || DEFAULT_PROFILE_SETTINGS
      );
      const parsedProfileHistory = parseJson(savedProfileHistory);
      const parsedFeedbackHistory = parseJson(savedFeedbackHistory);
      const normalizedFeedbackHistory = Array.isArray(parsedFeedbackHistory)
        ? parsedFeedbackHistory
          .map((item, index) => normalizeFeedbackItem(item, index))
          .filter(item => item.rating > 0 && item.message)
          .slice(0, FEEDBACK_HISTORY_LIMIT)
        : [];
      setProfileSettings(parsedProfileSettings);
      setProfileHistory(Array.isArray(parsedProfileHistory) ? parsedProfileHistory : []);
      setFeedbackHistory(normalizedFeedbackHistory);
      setAuthReady(true);
    };
    restoreToken();
  }, []);

  const apiFetch = useCallback(
    async (path, options = {}, config = {}) => {
      const headers = {
        'Content-Type': 'application/json',
        'X-App-Language': getAppLanguage(),
        'Accept-Language': getAppLanguage(),
        ...(options.headers || {})
      };
      if (authToken && !config.skipAuth) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers
      });

      if (response.status === 401 && refreshToken && !config.retry) {
        const refreshResponse = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-App-Language': getAppLanguage(),
            'Accept-Language': getAppLanguage(),
          },
          body: JSON.stringify({ refreshToken })
        });
        const refreshText = await refreshResponse.text();
        let refreshPayload = null;
        try {
          refreshPayload = refreshText ? JSON.parse(refreshText) : null;
        } catch (error) {
          refreshPayload = null;
        }
        if (refreshResponse.ok && refreshPayload?.accessToken) {
          await storage.setItem('authToken', refreshPayload.accessToken);
          setAuthToken(refreshPayload.accessToken);
          if (refreshPayload.refreshToken) {
            await storage.setItem('refreshToken', refreshPayload.refreshToken);
            setRefreshToken(refreshPayload.refreshToken);
          }
          return apiFetch(path, options, { ...config, retry: true });
        }
      }

      const rawText = await response.text();
      let payload = null;
      try {
        payload = rawText ? JSON.parse(rawText) : null;
      } catch (error) {
        payload = null;
      }

      if (!response.ok) {
        const message = payload?.message || localize(`Errore ${response.status}`, `Error ${response.status}`);
        const error = new Error(message);
        error.status = response.status;
        error.payload = payload;
        throw error;
      }

      return payload;
    },
    [authToken, refreshToken]
  );

  const reviewsClient = useMemo(() => createReviewsClient({ request: apiFetch }), [apiFetch]);

  const deriveReviewModerationLabel = useCallback((status) => {
    if (status === 'published') return localize('pubblicata', 'published');
    if (status === 'pending' || status === 'flagged') return localize('in verifica', 'under review');
    if (status === 'removed') return localize('rimossa', 'removed');
    return localize('in verifica', 'under review');
  }, []);

  const fetchDriverReviewsData = useCallback(async (driverId) => {
    if (!driverId || useMockData) {
      return;
    }

    setDriverReviewsLoading(true);
    setDriverReviewsError('');

    try {
      const payload = await reviewsClient.getDriverReviews(driverId, { limit: DRIVER_RECENT_REVIEWS_LIMIT });
      setDriverReviewsSummary(prev => ({ ...prev, [driverId]: payload?.summary || null }));
    } catch (error) {
      setDriverReviewsError(error.message || localize('Impossibile caricare le recensioni del driver.', 'Unable to load driver reviews.'));
    } finally {
      setDriverReviewsLoading(false);
    }
  }, [reviewsClient, useMockData]);

  const syncRewards = useCallback(async () => {
    try {
      const rewardsPayload = await apiFetch('/rewards');
      setRewards(prev => mergeRewardsState(prev, rewardsPayload));
    } catch (_error) {
      // Keep current rewards when sync fails.
    }
  }, [apiFetch]);

  const loadData = useCallback(async () => {
    setDataLoading(true);
    setDataError('');

    if (useMockData) {
      const normalizedRides = mockNextTrips.map(normalizeRide);
      const effectiveProfileSettings = hasCustomProfileSettings(profileSettings)
        ? profileSettings
        : profileSettingsFromLegacyPreferences(mockUser.preferences);
      const normalizedBookings = mockRideRequests.map((request, index) => {
        const [labelFrom, labelTo] = (request.label || '').split('→').map(value => value?.trim());
        const fallbackRide = normalizedRides[index % normalizedRides.length] || normalizedRides[0];
        return {
          ...request,
          id: request.id || `mock-booking-${index + 1}`,
          rideId: request.rideId || fallbackRide?.id || null,
          from: request.from || labelFrom || fallbackRide?.from || 'Trento',
          to: request.to || labelTo || fallbackRide?.to || 'Povo',
          date: request.date || 'Oggi',
          time: request.time || '14:00',
        };
      });

      setUser(prev => ({
        ...fallbackUser,
        ...mockUser,
        ...prev,
        bio: effectiveProfileSettings.bio,
        preferences: buildPreferenceChips(effectiveProfileSettings),
      }));
      setRides(normalizedRides);
      setBookings(normalizedBookings);
      setChatBookings(normalizedBookings);
      setRewards(getDefaultRewardsState());
      setChatMessages(mockChatMessages);
      setChatAnnouncements([]);
      setDriverVerification(null);

      setDataLoading(false);
      return;
    }

    const [ridesResult, myRidesResult, bookingsResult, chatBookingsResult, profileResult, rewardsResult, myReviewsResult] = await Promise.allSettled([
      apiFetch('/rides'),
      apiFetch('/rides/mine'),
      apiFetch('/bookings/mine'),
      apiFetch('/bookings/mine?scope=chat'),
      apiFetch('/auth/me'),
      apiFetch('/rewards'),
      reviewsClient.getMyReviews(),
    ]);

    let normalizedRides = [];
    let normalizedBookings = [];
    let normalizedChatBookings = [];
    let normalizedPublicRides = [];
    let normalizedMyRides = [];

    if (ridesResult.status === 'fulfilled') {
      const ridesData = ridesResult.value?.rides ?? ridesResult.value ?? [];
      normalizedPublicRides = Array.isArray(ridesData) ? ridesData.map(normalizeRide) : [];
    } else {
      setDataError(prev => prev || ridesResult.reason?.message || localize('Impossibile caricare le corse', 'Unable to load rides'));
    }

    if (myRidesResult.status === 'fulfilled') {
      const myRidesData = myRidesResult.value?.rides ?? myRidesResult.value ?? [];
      normalizedMyRides = Array.isArray(myRidesData) ? myRidesData.map(normalizeRide) : [];
    } else {
      setDataError(prev => prev || myRidesResult.reason?.message || localize('Impossibile caricare i tuoi viaggi', 'Unable to load your trips'));
    }

    const ridesMap = new Map();
    [...normalizedPublicRides, ...normalizedMyRides].forEach((rideItem) => {
      if (rideItem?.id) {
        ridesMap.set(String(rideItem.id), rideItem);
      }
    });
    normalizedRides = [...ridesMap.values()]
      .sort((left, right) => new Date(left.rawDate || 0).getTime() - new Date(right.rawDate || 0).getTime());
    setRides(normalizedRides);

    if (bookingsResult.status === 'fulfilled') {
      const bookingsData = bookingsResult.value?.bookings ?? bookingsResult.value ?? [];
      normalizedBookings = Array.isArray(bookingsData) ? bookingsData.map(normalizeBooking) : [];

      if (myReviewsResult.status === 'fulfilled') {
        const givenReviews = Array.isArray(myReviewsResult.value?.given) ? myReviewsResult.value.given : [];
        const reviewByBookingId = givenReviews.reduce((acc, review) => {
          if (review?.bookingId) {
            acc[String(review.bookingId)] = review.status;
          }
          return acc;
        }, {});
        normalizedBookings = normalizedBookings.map(item => ({
          ...item,
          reviewStatus: item.reviewStatus || reviewByBookingId[String(item.bookingId || item.id)] || null,
        }));
      }

      setBookings(normalizedBookings);
    } else {
      setBookings([]);
      setDataError(prev => prev || bookingsResult.reason?.message || localize('Impossibile caricare le prenotazioni', 'Unable to load bookings'));
    }

    if (chatBookingsResult.status === 'fulfilled') {
      const chatData = chatBookingsResult.value?.bookings ?? chatBookingsResult.value ?? [];
      normalizedChatBookings = Array.isArray(chatData) ? chatData.map(normalizeBooking) : [];
      setChatBookings(normalizedChatBookings);
    } else {
      setChatBookings([]);
      setDataError(prev => prev || chatBookingsResult.reason?.message || localize('Impossibile caricare le chat prenotazioni', 'Unable to load booking chats'));
    }

    if (profileResult.status === 'fulfilled' && profileResult.value?.user) {
      const userPayload = profileResult.value.user;
      const inferredProfileSettings = userPayload.profileSettings
        ? normalizeProfileSettings(userPayload.profileSettings)
        : profileSettingsFromLegacyPreferences(userPayload.preferences);
      const activeProfileSettings = hasCustomProfileSettings(profileSettings)
        ? profileSettings
        : inferredProfileSettings;
      if (!hasCustomProfileSettings(profileSettings)) {
        setProfileSettings(activeProfileSettings);
      }

      // --- NUOVO: CALCOLO STATISTICHE DINAMICHE ---
      // 1. Quanti viaggi ho fatto io come autista?
      const driverTripsCount = normalizedRides.filter(r => {
        const rDriverId = r.driverId && r.driverId._id ? r.driverId._id : r.driverId;
        return String(rDriverId) === String(userPayload._id)
          && String(r.status || '').toLowerCase() === 'completed';
      }).length;

      // 2. Quanti viaggi ho fatto come passeggero?
      const completedPassengerBookings = normalizedBookings.filter((item) => {
        const rideStatus = String(item.rideStatus || '').toLowerCase();
        const bookingStatus = String(item.status || '').toLowerCase();
        return rideStatus === 'completed' && (bookingStatus === 'completed' || bookingStatus === 'review_pending');
      });
      const passengerTripsCount = completedPassengerBookings.length;
      
      // 3. Calcolo CO2 (Solo se passeggero, perché hai evitato di prendere l'auto)
      let co2Saved = 0;
      completedPassengerBookings.forEach(b => {
        const distM = b.distanceValue || 10000; // Valore di default se l'API non ha calcolato
        co2Saved += (distM / 1000) * 0.12; // 0.12 kg di CO2 risparmiata al km
      });

      setUser(prev => {
        const previousStats = prev?.stats || fallbackUser.stats;
        const payloadStats = userPayload.stats || {};
        const nextTravelPoints = payloadStats.travelPoints ?? previousStats.travelPoints;
        const nextLevel = payloadStats.level ?? previousStats.level;

        return {
          ...fallbackUser,
          ...prev,
          ...userPayload,
          bio: activeProfileSettings.bio,
          preferences: buildPreferenceChips(activeProfileSettings),
          stats: {
            ...previousStats,
            ...payloadStats,
            travelPoints: nextTravelPoints,
            level: nextLevel,
            trips: driverTripsCount + passengerTripsCount,
            co2SavedKg: parseFloat(co2Saved.toFixed(1)),
          },
        };
      });
      setDriverVerification(profileResult.value.driverVerification || null);
    }

    if (rewardsResult.status === 'fulfilled') {
      setRewards(prev => mergeRewardsState(prev, rewardsResult.value));
    } else {
      setDataError(prev => prev || rewardsResult.reason?.message || localize('Impossibile caricare i premi', 'Unable to load rewards'));
    }

    setDataLoading(false);
  }, [apiFetch, profileSettings, reviewsClient, useMockData]);

  useEffect(() => {
    if (authToken) {
      loadData();
    }
  }, [authToken, loadData]);

  useEffect(() => {
    if (!authToken) {
      return undefined;
    }

    syncRewards();
    const interval = setInterval(syncRewards, REWARDS_AUTO_SYNC_MS);
    return () => clearInterval(interval);
  }, [authToken, syncRewards]);

  useEffect(() => {
    const nextBalance = Number(rewards?.balance || 0);
    const nextLevel = rewards?.status || 'Bronze';

    setUser(prev => {
      const currentStats = prev?.stats || fallbackUser.stats;
      const currentBalance = Number(currentStats.travelPoints || 0);
      const currentLevel = currentStats.level || 'Bronze';

      if (currentBalance === nextBalance && currentLevel === nextLevel) {
        return prev;
      }

      return {
        ...prev,
        stats: {
          ...currentStats,
          travelPoints: nextBalance,
          level: nextLevel,
        },
      };
    });
  }, [rewards?.balance, rewards?.status]);

  useEffect(() => {
    if (!chatTarget?.bookingId || chatTarget?.rideId) {
      return;
    }

    const linkedBooking = chatBookings.find(item => String(item.id) === String(chatTarget.bookingId))
      || bookings.find(item => String(item.id) === String(chatTarget.bookingId));
    if (!linkedBooking?.rideId) {
      return;
    }

    setChatTarget(prev => ({
      ...prev,
      rideId: linkedBooking.rideId,
    }));
  }, [bookings, chatBookings, chatTarget]);

  useEffect(() => {
    if (activeTab !== 'chat') {
      setChatPrivateModeOpen(false);
    }
  }, [activeTab]);

  const fetchChatBookings = useCallback(async (config = {}) => {
    const { silent = true } = config;

    if (useMockData || !authToken) {
      return;
    }

    try {
      const payload = await apiFetch('/bookings/mine?scope=chat');
      const source = payload?.bookings ?? payload ?? [];
      const normalizedChatBookings = Array.isArray(source) ? source.map(normalizeBooking) : [];
      setChatBookings(normalizedChatBookings);
    } catch (error) {
      if (!silent) {
        setDataError(prev => prev || error.message || localize('Impossibile caricare le chat prenotazioni', 'Unable to load booking chats'));
      }
    }
  }, [apiFetch, authToken, useMockData]);

  const fetchChatNotifications = useCallback(async (config = {}) => {
    const { silent = false } = config;

    if (useMockData) {
      setChatNotifications([]);
      return;
    }

    if (!authToken) {
      return;
    }

    if (!silent) {
      setChatNotificationsLoading(true);
    }
    try {
      const payload = await apiFetch('/bookings/chat-notifications');
      const notifications = Array.isArray(payload?.notifications) ? payload.notifications : [];
      setChatNotifications(notifications);
      const hasSpecialRequestNotifications = notifications.some(
        item => String(item?.type || '').toLowerCase() === 'special_request_notification'
      );
      if (hasSpecialRequestNotifications) {
        await fetchChatBookings({ silent: true });
      }
    } catch (_error) {
      if (!silent) {
        setChatNotifications([]);
      }
    } finally {
      if (!silent) {
        setChatNotificationsLoading(false);
      }
    }
  }, [apiFetch, authToken, fetchChatBookings, useMockData]);

  useEffect(() => {
    if (useMockData || !authToken || activeTab !== 'chat') {
      return undefined;
    }

    fetchChatBookings({ silent: true });
    const chatBookingsInterval = setInterval(() => {
      fetchChatBookings({ silent: true });
    }, CHAT_NOTIFICATION_POLL_MS);

    return () => clearInterval(chatBookingsInterval);
  }, [activeTab, authToken, fetchChatBookings, useMockData]);

  const fetchRideAnnouncements = useCallback(async () => {
    const activeRideId = chatTarget?.rideId;
    if (!activeRideId) {
      setChatAnnouncements([]);
      return;
    }

    if (useMockData) {
      setChatAnnouncements([]);
      return;
    }

    setChatAnnouncementsError('');
    setChatAnnouncementsLoading(true);
    try {
      const payload = await apiFetch(`/rides/${activeRideId}/announcements`);
      setChatAnnouncements(Array.isArray(payload) ? payload : []);
      fetchChatNotifications({ silent: true });
    } catch (error) {
      setChatAnnouncementsError(error.message || localize('Impossibile caricare gli avvisi', 'Unable to load notices'));
    } finally {
      setChatAnnouncementsLoading(false);
    }
  }, [apiFetch, chatTarget?.rideId, fetchChatNotifications, useMockData]);

  const fetchChatMessages = useCallback(async () => {
    if (!chatTarget?.bookingId) {
      setChatMessages([]);
      return;
    }

    if (useMockData) {
      setChatMessages(mockChatMessages);
      return;
    }

    setChatError('');
    setChatLoading(true);
    try {
      const payload = await apiFetch(`/bookings/${chatTarget.bookingId}/messages`);
      setChatMessages(Array.isArray(payload) ? payload : []);
      fetchChatNotifications({ silent: true });
    } catch (error) {
      setChatError(error.message || localize('Impossibile caricare i messaggi', 'Unable to load messages'));
    } finally {
      setChatLoading(false);
    }
  }, [apiFetch, chatTarget?.bookingId, fetchChatNotifications, useMockData]);

  useEffect(() => {
    if (useMockData || !authToken) {
      return undefined;
    }

    fetchChatNotifications({ silent: true });
    const notificationInterval = setInterval(() => {
      fetchChatNotifications({ silent: true });
    }, CHAT_NOTIFICATION_POLL_MS);

    return () => clearInterval(notificationInterval);
  }, [authToken, fetchChatNotifications, useMockData]);

  useEffect(() => {
    if (useMockData || !authToken || activeTab !== 'chat' || !chatTarget?.rideId || chatPrivateModeOpen) {
      return undefined;
    }

    fetchRideAnnouncements();
    const announcementInterval = setInterval(fetchRideAnnouncements, CHAT_MESSAGE_POLL_MS);
    return () => clearInterval(announcementInterval);
  }, [
    activeTab,
    authToken,
    chatPrivateModeOpen,
    chatTarget?.rideId,
    fetchRideAnnouncements,
    useMockData,
  ]);

  useEffect(() => {
    if (useMockData || !authToken || activeTab !== 'chat' || !chatPrivateModeOpen || !chatTarget?.bookingId) {
      return undefined;
    }

    fetchChatMessages();
    const privateInterval = setInterval(fetchChatMessages, CHAT_MESSAGE_POLL_MS);
    return () => clearInterval(privateInterval);
  }, [
    activeTab,
    authToken,
    chatPrivateModeOpen,
    chatTarget?.bookingId,
    fetchChatMessages,
    useMockData,
  ]);

  const handleAuthSuccess = async payload => {
    const token = payload?.token || payload?.accessToken;
    if (!token) {
      throw new Error(localize('Token non ricevuto dal server.', 'Token not received from server.'));
    }
    const savedTermsAccepted = await storage.getItem(TERMS_ACCEPTED_KEY);
    setUseMockData(false);
    await storage.setItem('authToken', token);
    await storage.setItem(AUTH_MODE_KEY, 'live');
    setAuthToken(token);
    setTermsAccepted(savedTermsAccepted === 'true');
    setTermsReady(true);
    if (payload?.refreshToken) {
      await storage.setItem('refreshToken', payload.refreshToken);
      setRefreshToken(payload.refreshToken);
    }
    if (payload?.user) {
      const inferredProfileSettings = payload.user.profileSettings
        ? normalizeProfileSettings(payload.user.profileSettings)
        : profileSettingsFromLegacyPreferences(payload.user.preferences);
      const activeProfileSettings = hasCustomProfileSettings(profileSettings)
        ? profileSettings
        : inferredProfileSettings;
      setProfileSettings(activeProfileSettings);
      setUser(prev => ({
        ...fallbackUser,
        ...prev,
        ...payload.user,
        bio: activeProfileSettings.bio,
        preferences: buildPreferenceChips(activeProfileSettings),
      }));
    }
    setDriverVerification(payload?.driverVerification || null);
    setReportForm(createDefaultReportForm());
    setReportFormStatus({ loading: false, error: '', success: '' });
    setReports([]);
    setReportNotifications([]);
    reportStatusCacheRef.current = {};
    setLastActiveAt(Date.now());
    setActiveTab('home');
  };

  const startAuthSession = async authUrl => {
    const redirectUri = AuthSession.makeRedirectUri({ useProxy: true });
    if (AuthSession.startAsync) {
      return AuthSession.startAsync({ authUrl, returnUrl: redirectUri });
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = authUrl;
      return { type: 'redirect' };
    }
    await Linking.openURL(authUrl);
    return { type: 'redirect' };
  };

  const handleOAuthLogin = async provider => {
    setAuthError('');
    setAuthLoading(true);
    setUseMockData(false);
    const resolvedProvider = provider === 'unitrento' ? 'unitn' : provider;

    try {
      const redirectUri = AuthSession.makeRedirectUri({ useProxy: true });
      const authUrl = `${API_BASE}/auth/oauth/${resolvedProvider}?redirectUri=${encodeURIComponent(redirectUri)}`;
      const result = await startAuthSession(authUrl);
      if (result.type === 'success') {
        if (result.params?.error) {
          throw new Error(result.params.error);
        }
        if (result.params?.token || result.params?.accessToken) {
          await handleAuthSuccess(result.params);
          return;
        }
        throw new Error(localize('Risposta OAuth incompleta.', 'Incomplete OAuth response.'));
      }
      if (result.type === 'dismiss' || result.type === 'cancel') {
        throw new Error(localize('Accesso annullato.', 'Login cancelled.'));
      }
    } catch (error) {
      setAuthError(error.message || localize('Accesso non riuscito', 'Login failed'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setAuthError('');
    setAuthLoading(true);
    setUseMockData(false);

    try {
      const payload = await apiFetch('/auth/demo-guest', { method: 'POST' }, { skipAuth: true });
      await handleAuthSuccess(payload);
      await storage.setItem(AUTH_MODE_KEY, 'live');
    } catch (error) {
      const demoProfileSettings = profileSettingsFromLegacyPreferences(mockUser.preferences);
      const activeProfileSettings = hasCustomProfileSettings(profileSettings)
        ? profileSettings
        : demoProfileSettings;
      const savedTermsAccepted = await storage.getItem(TERMS_ACCEPTED_KEY);

      setUseMockData(true);
      setAuthToken('demo-mock-token');
      setRefreshToken(null);
      setTermsAccepted(savedTermsAccepted === 'true');
      setTermsReady(true);
      setProfileSettings(activeProfileSettings);
      setUser(prev => ({
        ...fallbackUser,
        ...mockUser,
        ...prev,
        bio: activeProfileSettings.bio,
        preferences: buildPreferenceChips(activeProfileSettings),
      }));
      setDriverVerification(null);
      setRides(mockNextTrips.map(normalizeRide));
      setBookings(
        mockRideRequests.map((request, index) => {
          const [labelFrom, labelTo] = (request.label || '').split('→').map(value => value?.trim());
          const fallbackRide = mockNextTrips[index % mockNextTrips.length] || mockNextTrips[0];
          return {
            ...request,
            id: request.id || `mock-booking-${index + 1}`,
            rideId: request.rideId || fallbackRide?.id || null,
            from: request.from || labelFrom || fallbackRide?.from || 'Trento',
            to: request.to || labelTo || fallbackRide?.to || 'Povo',
            date: request.date || localize('Oggi', 'Today'),
            time: request.time || '14:00',
          };
        })
      );
      setRewards({
        balance: Number(mockRewards?.balance || 0),
        status: mockRewards?.status || 'Bronze',
	        historyLink: mockRewards?.historyLink || localize('Vedi storico', 'View history'),
        items: normalizeRewardItems(mockRewards?.items),
        history: normalizeRewardHistoryItems(mockRewards?.history),
        tierProgress: deriveTierProgress({
          totalAccumulatedPoints: Number(mockRewards?.balance || 0),
          currentTier: mockRewards?.status || 'Bronzo',
        }),
      });
      setChatMessages(mockChatMessages);
      setChatTarget({
        rideId: mockNextTrips[0]?.id || null,
        bookingId: mockRideRequests[0]?.id || null,
      });
      setReportForm(createDefaultReportForm());
      setReportFormStatus({ loading: false, error: '', success: '' });
      setFeedbackForm(createDefaultFeedbackForm());
      setFeedbackFormStatus({ loading: false, error: '', success: '' });
      setReports([]);
      setReportNotifications([]);
      reportStatusCacheRef.current = {};
      await storage.setItem('authToken', 'demo-mock-token');
      await storage.setItem(AUTH_MODE_KEY, 'demo');
      await storage.removeItem('refreshToken');
      setLastActiveAt(Date.now());
      setActiveTab('home');
      setAuthError(error.message || localize('Backend demo non disponibile: attivata modalità mock locale.', 'Demo backend unavailable: local mock mode enabled.'));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = useCallback(async () => {
    await storage.removeItem('authToken');
    await storage.removeItem('refreshToken');
    await storage.removeItem(AUTH_MODE_KEY);
    await storage.removeItem(PROFILE_SETTINGS_KEY);
    await storage.removeItem(PROFILE_HISTORY_KEY);
    setAuthToken(null);
    setRefreshToken(null);
    setTermsReady(true);
    setUseMockData(false);
    setBookings([]);
    setChatBookings([]);
    setRides([]);
    setRewards({
      balance: 0,
      status: 'Bronze',
	      historyLink: localize('Vedi storico', 'View history'),
      items: [],
      history: [],
      tierProgress: deriveTierProgress({ totalAccumulatedPoints: 0 }),
    });
    setChatMessages([]);
    setChatAnnouncements([]);
    setChatNotifications([]);
    setChatNotificationsVisible(false);
    setChatAnnouncementInput('');
    setChatTarget(null);
    setProfileSettings(DEFAULT_PROFILE_SETTINGS);
    setProfileHistory([]);
    setActiveRewardRedemptions([]);
    setRewardExpiredNotice(false);
    setIsBurgerMenuOpen(false);
    setDriverVerification(null);
    setDriverVerificationModalVisible(false);
    setDriverVerificationTermsModalVisible(false);
    setDriverVerificationSubmitting(false);
    setDriverVerificationForm({
      licenseDocument: null,
      rcAutoCoverageDocument: null,
      termsAccepted: false,
    });
    setReportForm(createDefaultReportForm());
    setReportFormStatus({ loading: false, error: '', success: '' });
    setFeedbackForm(createDefaultFeedbackForm());
    setFeedbackFormStatus({ loading: false, error: '', success: '' });
    setReports([]);
    setReportNotifications([]);
    setTripStatusFilter('confirmed');
    setChatStatusFilter('confirmed');
    setRideLifecycleLoading('');
    setPublicProfileModal({
      visible: false,
      loading: false,
      error: '',
      data: null,
    });
    reportStatusCacheRef.current = {};
    setUser(fallbackUser);
  }, []);

  const handleAcceptTerms = useCallback(async () => {
    setTermsSubmitting(true);
    try {
      await storage.setItem(TERMS_ACCEPTED_KEY, 'true');
      setTermsAccepted(true);
    } finally {
      setTermsSubmitting(false);
    }
  }, []);

  const confirmDriverVerificationSubmit = async () => {
    const message = localize(
      'I documenti inseriti sono corretti? È possibile avere solo una richiesta attiva alla volta.',
      'Are the uploaded documents correct? You can have only one active request at a time.'
    );

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return window.confirm(message);
    }

    return new Promise(resolve => {
      Alert.alert(
        localize('Conferma invio', 'Confirm submission'),
        message,
        [
          { text: localize('Annulla', 'Cancel'), style: 'cancel', onPress: () => resolve(false) },
          { text: localize('Conferma', 'Confirm'), onPress: () => resolve(true) },
        ]
      );
    });
  };

  const resetDriverVerificationForm = () => {
    setDriverVerificationForm({
      licenseDocument: null,
      rcAutoCoverageDocument: null,
      termsAccepted: false,
    });
  };

  const openDriverVerificationFlow = () => {
    const currentIdentityStatus =
      user?.verification?.identityStatus || user?.identityStatus || 'unverified';

    if (currentIdentityStatus === 'verified' && user?.role === 'driver') {
      showDialog(
        localize('Profilo già verificato', 'Profile already verified'),
        localize('Il tuo profilo è già abilitato come autista.', 'Your profile is already enabled as driver.')
      );
      return;
    }

    if (DRIVER_VERIFICATION_PENDING_STATUSES.has(driverVerification?.status)) {
      showDialog(
        localize('Richiesta già inviata', 'Request already submitted'),
        localize(
          'La richiesta è già stata inviata. La verifica documenti può richiedere fino a 48h.',
          'The request has already been sent. Document verification can take up to 48h.'
        )
      );
      return;
    }

    setDriverVerificationTermsModalVisible(false);
    setDriverVerificationModalVisible(true);
  };

  const closeDriverVerificationFlow = () => {
    if (driverVerificationSubmitting) {
      return;
    }
    setDriverVerificationModalVisible(false);
    setDriverVerificationTermsModalVisible(false);
    resetDriverVerificationForm();
  };

  const pickDriverVerificationFile = async field => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      showDialog(
        localize('Upload non disponibile', 'Upload unavailable'),
        localize("Il caricamento documenti è disponibile dalla versione web dell'app.", 'Document upload is available in the web app.')
      );
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.png,.jpeg,.jpg,application/pdf,image/png,image/jpeg';

    input.onchange = async event => {
      const selectedFile = event?.target?.files?.[0];
      if (!selectedFile) {
        return;
      }

      const mimeType = (selectedFile.type || inferMimeTypeFromFileName(selectedFile.name)).toLowerCase();

      if (!DRIVER_VERIFICATION_ALLOWED_MIME_TYPES.has(mimeType)) {
        showDialog(
          localize('Formato non valido', 'Invalid format'),
          localize('Sono consentiti solo file PDF, PNG o JPEG.', 'Only PDF, PNG or JPEG files are allowed.')
        );
        return;
      }

      if (selectedFile.size > DRIVER_VERIFICATION_MAX_DOC_BYTES) {
        showDialog(
          localize('File troppo grande', 'File too large'),
          localize('Ogni documento deve essere al massimo 5 MB.', 'Each document must be at most 5 MB.')
        );
        return;
      }

      try {
        const base64Data = await readFileAsBase64(selectedFile);
        setDriverVerificationForm(prev => ({
          ...prev,
          [field]: {
            originalFileName: selectedFile.name,
            mimeType,
            sizeBytes: selectedFile.size,
            base64Data,
          },
        }));
      } catch (error) {
        showDialog(
          localize('Errore', 'Error'),
          error.message || localize('Impossibile leggere il file selezionato.', 'Unable to read the selected file.')
        );
      }
    };

    input.click();
  };

  const clearDriverVerificationFile = field => {
    setDriverVerificationForm(prev => ({ ...prev, [field]: null }));
  };

  const handleSubmitDriverVerification = async () => {
    if (!driverVerificationForm.licenseDocument || !driverVerificationForm.rcAutoCoverageDocument) {
      showDialog(
        localize('Documenti mancanti', 'Missing documents'),
        localize(
          'Carica sia la patente sia il documento attestante copertura RC Auto valida.',
          'Upload both the driving license and a valid RC Auto coverage document.'
        )
      );
      return;
    }
    if (!driverVerificationForm.termsAccepted) {
      showDialog(
        localize('Consenso richiesto', 'Consent required'),
        localize(
          'Per inviare i documenti devi accettare i termini e condizioni dedicati agli autisti.',
          'To submit documents, you must accept the driver terms and conditions.'
        )
      );
      return;
    }

    const confirmed = await confirmDriverVerificationSubmit();
    if (!confirmed) {
      return;
    }

    setDriverVerificationSubmitting(true);
    try {
      const payload = await apiFetch('/auth/driver-verification/request', {
        method: 'POST',
        body: JSON.stringify({
          licenseDocument: driverVerificationForm.licenseDocument,
          rcAutoCoverageDocument: driverVerificationForm.rcAutoCoverageDocument,
        }),
      });

      if (payload?.user) {
        setUser(prev => ({ ...prev, ...payload.user }));
      }
      setDriverVerification(payload?.driverVerification || null);
      setDriverVerificationModalVisible(false);
      setDriverVerificationTermsModalVisible(false);
      resetDriverVerificationForm();
      showDialog(
        localize('Richiesta inviata', 'Request submitted'),
        localize(
          'Documenti inviati correttamente. La verifica può richiedere fino a 48h.',
          'Documents submitted successfully. Verification can take up to 48h.'
        )
      );
    } catch (error) {
      showDialog(
        localize('Errore', 'Error'),
        error.message || localize('Impossibile inviare la richiesta.', 'Unable to submit the request.')
      );
    } finally {
      setDriverVerificationSubmitting(false);
    }
  };

  // Funzione per eliminare l'account (DEV) - Versione Compatibile Web/Mobile
  const handleDeleteAccount = async () => {
    if (accountDeleteLoading) {
      return;
    }

    // Definiamo l'azione di cancellazione
    const performDelete = async () => {
      setAccountDeleteLoading(true);
      setActionMessage(localize('Cancellazione account...', 'Deleting account...'));
      try {
        await apiFetch('/auth/me', { method: 'DELETE' });
        await storage.removeItem(TERMS_ACCEPTED_KEY);
        setTermsAccepted(false);
        setTermsReady(true);
        await handleLogout();
        // Su web usiamo un semplice alert, su mobile Alert.alert
        if (Platform.OS === 'web') {
          window.alert(localize('Account cancellato.', 'Account deleted.'));
        } else {
          Alert.alert(localize('Fatto', 'Done'), localize('Account cancellato.', 'Account deleted.'));
        }
      } catch (error) {
        const statusCode = Number(error?.status || 0);
        const shouldForceLogout = statusCode >= 500;
        const fallbackMessage = localize(
          'Il server ha restituito un errore durante la cancellazione. Sei stato disconnesso per sicurezza.',
          'The server returned an error while deleting the account. You were logged out for safety.'
        );
        const defaultErrorMessage = localize('Impossibile eliminare l\'account.', 'Unable to delete the account.');
        const message = shouldForceLogout
          ? fallbackMessage
          : (error.message || defaultErrorMessage);

        if (shouldForceLogout) {
          setTermsReady(true);
          await handleLogout();
        }

        if (Platform.OS === 'web') {
          window.alert(message);
        } else {
          Alert.alert(localize('Errore', 'Error'), message);
        }
        if (!shouldForceLogout) {
          setActionMessage('');
        }
      } finally {
        setAccountDeleteLoading(false);
      }
    };

    // Logica diversa per Web vs Mobile
    if (Platform.OS === 'web') {
      // Su Web usiamo il confirm nativo del browser
      if (window.confirm(localize(
        "Elimina Account\n\nSei sicuro? Questa azione cancella il tuo account, rimuove i dati personali e chiude le sessioni attive.",
        "Delete account\n\nAre you sure? This action deletes your account, removes personal data, and closes active sessions."
      ))) {
        await performDelete();
      }
    } else {
      // Su Mobile usiamo l'Alert nativo bello
      Alert.alert(
        localize('Elimina account', 'Delete account'),
        localize(
          'Sei sicuro? Questa azione cancella il tuo account, rimuove i dati personali e chiude le sessioni attive.',
          'Are you sure? This action deletes your account, removes personal data, and closes active sessions.'
        ),
        [
          { text: localize('Annulla', 'Cancel'), style: 'cancel' },
          {
            text: localize('Elimina', 'Delete'),
            style: 'destructive',
            onPress: performDelete
          }
        ]
      );
    }
  };

  const handleExportData = async () => {
    if (dataExportLoading) {
      return;
    }
    setIsBurgerMenuOpen(false);
    if (useMockData) {
      showDialog(
        localize('Export non disponibile', 'Export unavailable'),
        localize('La demo non supporta l’esportazione dati.', 'Demo mode does not support data export.')
      );
      return;
    }
    if (!authToken) {
      showDialog(localize('Errore', 'Error'), localize('Devi effettuare il login per esportare i dati.', 'You must log in to export data.'));
      return;
    }
    if (Platform.OS !== 'web') {
      showDialog(
        localize('Export non disponibile', 'Export unavailable'),
        localize('Apri la versione web per scaricare lo ZIP con i CSV.', 'Open the web app to download the ZIP with CSV files.')
      );
      return;
    }

    setDataExportLoading(true);
    setActionMessage(localize('Esportazione dati in corso...', 'Exporting data...'));

    try {
      const response = await fetch(`${API_BASE}/auth/me/export`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'X-App-Language': getAppLanguage(),
          'Accept-Language': getAppLanguage(),
        },
      });

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok) {
        const rawText = await response.text();
        let errorMessage = localize('Impossibile esportare i dati.', 'Unable to export data.');
        if (contentType.includes('application/json')) {
          try {
            const payload = rawText ? JSON.parse(rawText) : null;
            errorMessage = payload?.message || errorMessage;
          } catch (_error) {
            // ignore JSON parse errors
          }
        } else if (rawText) {
          errorMessage = rawText;
        }
        throw new Error(errorMessage);
      }

      const disposition = response.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/);
      const filename = match?.[1] || 'trentingo-data-export.zip';
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showDialog(
        localize('Esportazione completata', 'Export completed'),
        localize('Lo ZIP con i CSV è stato scaricato.', 'The ZIP file with CSV data has been downloaded.')
      );
    } catch (error) {
      showDialog(localize('Errore', 'Error'), error.message || localize('Impossibile esportare i dati.', 'Unable to export data.'));
    } finally {
      setActionMessage('');
      setDataExportLoading(false);
    }
  };

  const recordActivity = useCallback(() => {
    setLastActiveAt(Date.now());
  }, []);

  useEffect(() => {
    if (!authToken) {
      return undefined;
    }
    idleTimerRef.current = setInterval(() => {
      if (Date.now() - lastActiveAt > IDLE_TIMEOUT_MS) {
        setAuthError(localize('Sessione terminata per inattività.', 'Session ended due to inactivity.'));
        handleLogout();
      }
    }, 30000);
    return () => clearInterval(idleTimerRef.current);
  }, [authToken, handleLogout, lastActiveAt]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return undefined;
    }
    const handler = () => recordActivity();
    ACTIVITY_EVENTS.forEach(eventName => window.addEventListener(eventName, handler));
    return () => ACTIVITY_EVENTS.forEach(eventName => window.removeEventListener(eventName, handler));
  }, [recordActivity]);

  useEffect(() => {
    setIsBurgerMenuOpen(false);
  }, [activeTab]);

  const showLuggagePolicyInfo = useCallback(() => {
    showDialog(localize('Info valigie', 'Luggage info'), localize(LUGGAGE_POLICY_TEXT_IT, LUGGAGE_POLICY_TEXT_EN));
  }, []);

  const handleEditRide = useCallback((trip) => {
    if (!trip || trip.myRole !== 'driver') {
      return;
    }

    const tripDate = trip.rawDate ? new Date(trip.rawDate) : new Date(`${trip.date || ''}T${trip.time || '00:00'}:00`);
    const remainingHours = (tripDate.getTime() - Date.now()) / (1000 * 60 * 60);
    if (!Number.isFinite(remainingHours) || remainingHours < 2) {
      showDialog(
        localize('Modifica non consentita', 'Edit not allowed'),
        localize('Puoi modificare la corsa solo fino a 2 ore prima della partenza.', 'You can edit the ride only up to 2 hours before departure.')
      );
      return;
    }

    const isoDate = Number.isNaN(tripDate.getTime()) ? new Date() : tripDate;
    setRideEditingTarget(trip);
    setNewRide({
      from: trip.from || '',
      fromLat: trip.fromLat ?? null,
      fromLng: trip.fromLng ?? null,
      fromPlaceId: trip.fromPlaceId || '',
      fromSelected: true,
      to: trip.to || '',
      toLat: trip.toLat ?? null,
      toLng: trip.toLng ?? null,
      toPlaceId: trip.toPlaceId || '',
      toSelected: true,
      date: isoDate.toISOString().split('T')[0],
      time: isoDate.toTimeString().slice(0, 5),
      seats: String((Number(trip.seatsLeft) || 0) + (Number(trip.bookedSeats) || 0) || 1),
      luggage: String((Number(trip.luggageLeft) || 0) + (Number(trip.bookedLuggage) || 0) || 0),
    });
    setFormStatus({ loading: false, error: '', success: '' });
    clearNewRideSuggestions('from');
    clearNewRideSuggestions('to');
    setActiveNewRideAutocompleteField(null);
    setModalVisible(true);
  }, []);

  const handleDeleteRide = useCallback(async (trip) => {
    if (!trip || trip.myRole !== 'driver') {
      return;
    }

    const rideId = trip._id || trip.id;
    if (!rideId) {
      showDialog(localize('Errore', 'Error'), localize('ID corsa non valido.', 'Invalid ride ID.'));
      return;
    }

    const confirmed = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(localize(
          'Confermi la cancellazione della corsa? I passeggeri verranno avvisati via email.',
          'Confirm ride cancellation? Passengers will be notified by email.'
        ))
      : await new Promise(resolve => {
          Alert.alert(
            localize('Cancella corsa', 'Delete ride'),
            localize(
              'Confermi la cancellazione della corsa? I passeggeri verranno avvisati via email.',
              'Confirm ride cancellation? Passengers will be notified by email.'
            ),
            [
              { text: localize('Annulla', 'Cancel'), style: 'cancel', onPress: () => resolve(false) },
              { text: localize('Cancella', 'Delete'), style: 'destructive', onPress: () => resolve(true) },
            ]
          );
        });

    if (!confirmed) {
      return;
    }

    try {
      await apiFetch(`/rides/${rideId}`, { method: 'DELETE' });
      setActionMessage(localize('Corsa cancellata con successo.', 'Ride deleted successfully.'));
      await loadData();
    } catch (error) {
      showDialog(localize('Errore', 'Error'), error.message || localize('Impossibile cancellare la corsa.', 'Unable to delete the ride.'));
    }
  }, [apiFetch, loadData]);

  const handleProposeRide = async () => {
    if (useMockData) {
      const demoRide = normalizeRide({
        id: `mock-ride-${Date.now()}`,
        from: 'Trento Centro',
        to: 'Povo - Polo Ferrari',
        time: new Date().toISOString(),
        duration: '30m',
        driver: user.name || localize('Autista demo', 'Demo driver'),
        rating: 4.8,
        seats: 3,
        luggage: 2,
        price: 2.5,
      });
      setRides(prev => [demoRide, ...prev]);
      setActionMessage(localize('Corsa proposta (modalità demo).', 'Ride proposed (demo mode).'));
      return;
    }

    if (authToken && user?.role !== 'driver') {
      setActionMessage(localize(
        'non hai un profilo abilitato! diventa un autista per pubblicare corse!',
        'You do not have an enabled profile. Become a driver to publish rides!'
      ));
      return;
    }

    if (authToken && !isVerified) {
      setActionMessage(localize('Completa la verifica del profilo per proporre una corsa.', 'Complete profile verification to propose a ride.'));
      return;
    }
    // Precompila con data di oggi
    const now = new Date();
    setRideEditingTarget(null);
    setNewRide({
      from: '',
      fromLat: null,
      fromLng: null,
      fromPlaceId: '',
      fromSelected: false,
      to: '',
      toLat: null,
      toLng: null,
      toPlaceId: '',
      toSelected: false,
      date: now.toISOString().split('T')[0], // YYYY-MM-DD
      time: now.toTimeString().slice(0, 5),  // HH:mm
      seats: '3',
      luggage: '0',
    });
    setFormStatus({ loading: false, error: '', success: '' });
    clearNewRideSuggestions('from');
    clearNewRideSuggestions('to');
    setActiveNewRideAutocompleteField(null);
    setModalVisible(true);
  };

  // 2. Invia i dati al backend
  const submitNewRide = async () => {
    setFormStatus({ loading: true, error: '', success: '' });
    setActionMessage('');

    try {
      if (authToken && user?.role !== 'driver') {
        throw new Error(localize(
          'non hai un profilo abilitato! diventa un autista per pubblicare corse!',
          'You do not have an enabled profile. Become a driver to publish rides!'
        ));
      }

      if (authToken && !isVerified) {
        throw new Error(localize('Completa la verifica del profilo per proporre una corsa.', 'Complete profile verification to propose a ride.'));
      }

      if (!newRide.from.trim() || !newRide.to.trim() || !newRide.date.trim() || !newRide.time.trim()) {
        throw new Error(localize('Compila tutti i campi obbligatori.', 'Fill in all required fields.'));
      }

      const departureDateTime = parseDateAndTimeInput(newRide.date, newRide.time);
      if (!departureDateTime) {
        throw new Error(localize('Formato data/ora non valido. Usa YYYY-MM-DD e HH:mm.', 'Invalid date/time format. Use YYYY-MM-DD and HH:mm.'));
      }
      if (isDateTimeInPast(newRide.date, newRide.time)) {
        throw new Error(localize('Non puoi creare una corsa nel passato.', 'You cannot create a ride in the past.'));
      }
      const isoDateTime = departureDateTime.toISOString();
      const seats = Number.parseInt(newRide.seats, 10);
      if (!Number.isInteger(seats) || seats < 1) {
        throw new Error(localize('Inserisci un numero di posti valido.', 'Enter a valid number of seats.'));
      }
      const luggage = Number.parseInt(newRide.luggage, 10);
      if (!Number.isInteger(luggage) || luggage < 0) {
        throw new Error(localize('Inserisci un numero di valigie valido.', 'Enter a valid number of luggage items.'));
      }

      const editingRideId = rideEditingTarget?._id || rideEditingTarget?.id;
      await apiFetch(editingRideId ? `/rides/${editingRideId}` : '/rides', {
        method: editingRideId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          fromName: newRide.from,
          fromLat: newRide.fromLat,
          fromLng: newRide.fromLng,
          fromPlaceId: newRide.fromPlaceId,
          toName: newRide.to,
          toLat: newRide.toLat,
          toLng: newRide.toLng,
          toPlaceId: newRide.toPlaceId,
          time: isoDateTime,
          seats,
          luggage,
          status: 'scheduled'
        })
      });

      setModalVisible(false);
      setRideEditingTarget(null);
      const recapLines = [
        localize(`Tratta: ${newRide.from} -> ${newRide.to}`, `Route: ${newRide.from} -> ${newRide.to}`),
        localize(`Partenza: ${newRide.date} ${newRide.time}`, `Departure: ${newRide.date} ${newRide.time}`),
        localize(`Posti: ${seats}`, `Seats: ${seats}`),
        localize(`Valigie: ${luggage}`, `Luggage: ${luggage}`),
      ];
      showDialog(
        editingRideId ? localize('Corsa modificata', 'Ride updated') : localize('Corsa pubblicata', 'Ride published'),
        recapLines.join('\n')
      );
      setActionMessage(editingRideId
        ? localize('Corsa modificata con successo.', 'Ride updated successfully.')
        : localize('Corsa pubblicata con successo.', 'Ride published successfully.'));
      loadData(); 
    } catch (error) {
      console.error("Errore creazione corsa:", error);
      const backendDetails = Array.isArray(error?.payload?.details) && error.payload.details.length > 0
        ? ` (${error.payload.details[0]})`
        : '';
      const errorMessage = `${error.message || localize('Errore durante la creazione della corsa.', 'Error while creating the ride.')}${backendDetails}`;
      setFormStatus({ loading: false, error: errorMessage, success: '' });
      setActionMessage(errorMessage);
      showDialog(localize('Errore', 'Error'), errorMessage);
    } finally {
      setFormStatus(prev => ({ ...prev, loading: false }));
    }
  };

  // --- NUOVA LOGICA: SELEZIONE E CONFERMA ---

  // 1. Scatta quando premi "Seleziona" nella lista
  const handleSelectRide = (ride) => {
    setSelectedRide(ride);
    const fallbackSeats = Number.parseInt(formState.seats, 10);
    const fallbackLuggage = Number.parseInt(formState.luggage, 10);
    setBookingRequest({
      seats: Number.isInteger(fallbackSeats) && fallbackSeats > 0 ? String(fallbackSeats) : '1',
      luggage: Number.isInteger(fallbackLuggage) && fallbackLuggage >= 0 ? String(fallbackLuggage) : '0',
      specialRequest: '',
      paymentMethod: 'card',
    });
    setBookingModalVisible(true);
  };

  const processMockCheckout = async ({ rideId, seats, luggage, specialRequest, amount, paymentMethod }) => {
    const payload = await apiFetch('/payments/mock/checkout', {
      method: 'POST',
      body: JSON.stringify({
        amount,
        currency: 'EUR',
        paymentMethod,
        context: {
          rideId,
          seats,
          luggage,
          specialRequest,
        },
      }),
    });

    return payload?.payment || null;
  };

  // 2. Scatta quando premi "Paga" (o invia richiesta speciale) nel modale
  const handleConfirmPurchase = async () => {
    if (!selectedRide || bookingActionLoading) return;

    setBookingActionLoading(true);

    try {
      const seats = Number.parseInt(bookingRequest.seats, 10);
      const luggage = Number.parseInt(bookingRequest.luggage, 10);
      const specialRequest = bookingRequest.specialRequest.trim();
      const paymentMethod = bookingRequest.paymentMethod || 'card';

      if (!Number.isInteger(seats) || seats < 1) {
        setActionMessage(localize('Inserisci un numero di posti valido.', 'Enter a valid number of seats.'));
        Alert.alert(localize('Errore', 'Error'), localize('Inserisci un numero di posti valido.', 'Enter a valid number of seats.'));
        return;
      }

      if (!Number.isInteger(luggage) || luggage < 0) {
        setActionMessage(localize('Inserisci un numero di valigie valido.', 'Enter a valid number of luggage items.'));
        Alert.alert(localize('Errore', 'Error'), localize('Inserisci un numero di valigie valido.', 'Enter a valid number of luggage items.'));
        return;
      }

      if (typeof selectedRide.seatsLeft === 'number' && seats > selectedRide.seatsLeft) {
        setActionMessage(localize('I posti richiesti superano la disponibilità della corsa.', 'Requested seats exceed ride availability.'));
        Alert.alert(localize('Posti insufficienti', 'Insufficient seats'), localize('I posti richiesti superano la disponibilità della corsa.', 'Requested seats exceed ride availability.'));
        return;
      }

      if (typeof selectedRide.luggageLeft === 'number' && luggage > selectedRide.luggageLeft) {
        setActionMessage(localize('Le valigie richieste superano la disponibilità della corsa.', 'Requested luggage exceeds ride availability.'));
        Alert.alert(localize('Bagagliaio insufficiente', 'Insufficient luggage capacity'), localize('Le valigie richieste superano la disponibilità della corsa.', 'Requested luggage exceeds ride availability.'));
        return;
      }

      const rideId = selectedRide._id || selectedRide.id;
      const estimatedTotal = Number(selectedRide?.priceValue || 0) * seats + (luggage * DEFAULT_LUGGAGE_SURCHARGE_EUR);

      if (!specialRequest) {
        try {
          setActionMessage(localize('Autorizzazione pagamento mock in corso...', 'Mock payment authorization in progress...'));
          await processMockCheckout({
            rideId: String(rideId),
            seats,
            luggage,
            specialRequest,
            amount: estimatedTotal,
            paymentMethod,
          });
        } catch (error) {
          setActionMessage(error.message || localize('Pagamento mock non riuscito.', 'Mock payment failed.'));
          Alert.alert(localize('Pagamento non riuscito', 'Payment failed'), error.message || localize('Riprova tra poco.', 'Please try again shortly.'));
          return;
        }
      }

      const completed = await handleBookRide(rideId, {
        seats,
        luggage,
        specialRequest,
        paymentMethod,
        paymentAmount: estimatedTotal,
      });

      if (completed) {
        setBookingModalVisible(false);
        setSelectedRide(null);
        setBookingRequest({ seats: '1', luggage: '0', specialRequest: '', paymentMethod: 'card' });
      }
    } finally {
      setBookingActionLoading(false);
    }
  };

  const handleOpenReviewCard = useCallback((trip) => {
    if (!trip?.bookingId && !trip?.id) {
      return;
    }

    setPendingReviewTarget(trip);
    setReviewForm({ rating: 0 });
    setReviewSubmissionStatus({ loading: false, error: '', success: '' });
  }, []);

  const handleSubmitReview = useCallback(async () => {
    if (!pendingReviewTarget) {
      return;
    }

    if (!reviewForm.rating) {
      setReviewSubmissionStatus({ loading: false, error: localize('Seleziona un rating da 1 a 5 stelle.', 'Select a rating from 1 to 5 stars.'), success: '' });
      return;
    }

    setReviewSubmissionStatus({ loading: true, error: '', success: '' });

    try {
      if (useMockData) {
        setReviewSubmissionStatus({
          loading: false,
          error: '',
          success: localize(
            `Recensione inviata per ${pendingReviewTarget.driver || 'autista'} (demo).`,
            `Review submitted for ${pendingReviewTarget.driver || 'driver'} (demo).`
          ),
        });
        return;
      }

      const bookingId = pendingReviewTarget.bookingId || pendingReviewTarget.id;
      const payload = await reviewsClient.submitReview({
        bookingId,
        rating: reviewForm.rating,
      });

      const moderationLabel = deriveReviewModerationLabel(payload?.review?.status);
      setReviewSubmissionStatus({
        loading: false,
        error: '',
        success: localize(
          `Recensione ${moderationLabel} per ${pendingReviewTarget.driver || 'autista'}.`,
          `Review ${moderationLabel} for ${pendingReviewTarget.driver || 'driver'}.`
        ),
      });

      setBookings(prev => prev.map(item => (
        (item.id === bookingId || item.bookingId === bookingId)
          ? {
              ...item,
              reviewStatus: payload?.review?.status || 'published',
              status: item.status === 'review_pending' ? 'completed' : item.status,
            }
          : item
      )));
      setChatBookings(prev => prev.map(item => (
        (item.id === bookingId || item.bookingId === bookingId)
          ? {
              ...item,
              reviewStatus: payload?.review?.status || 'published',
              status: item.status === 'review_pending' ? 'completed' : item.status,
            }
          : item
      )));
      setPendingReviewTarget(null);
      loadData();
    } catch (error) {
      if (error?.status === 409) {
        setReviewSubmissionStatus({ loading: false, error: localize('Hai già inviato una recensione per questo viaggio.', 'You already submitted a review for this trip.'), success: '' });
        return;
      }
      setReviewSubmissionStatus({ loading: false, error: error.message || localize('Invio recensione non riuscito.', 'Review submission failed.'), success: '' });
    }
  }, [pendingReviewTarget, reviewForm, useMockData, reviewsClient, deriveReviewModerationLabel, loadData]);

  const handleBookRide = async (rideId, requestOptions = {}) => {
    if (useMockData) {
      const ride = rides.find(item => item.id === rideId) || rides[0];
      if (!ride) {
        setActionMessage(localize('Nessun viaggio disponibile da prenotare.', 'No ride available to book.'));
        return false;
      }

      const entry = {
        id: `req-demo-${Date.now()}`,
        label: `${ride.from} → ${ride.to}`,
        from: ride.from,
        to: ride.to,
        date: localize('Oggi', 'Today'),
        time: ride.time || '14:00',
        pickup: localize('Punto di incontro da definire', 'Meeting point to be defined'),
        driver: ride.driver || localize('Autista demo', 'Demo driver'),
        price: ride.price || '€2.50',
        rideId: ride.id,
        seats: Number(requestOptions.seats || 1),
        luggage: Number(requestOptions.luggage || 0),
        specialRequest: requestOptions.specialRequest
          ? {
              text: requestOptions.specialRequest,
              status: 'pending_driver_review',
              surchargeAmount: 0,
            }
          : { text: '', status: 'none', surchargeAmount: 0 },
        status: requestOptions.specialRequest ? 'pending_special_request' : 'confirmed',
        additionalRequests: [],
        additionalRequestTotals: computeAdditionalRequestTotals([]),
      };
      setBookings(prev => [entry, ...prev]);
      setChatBookings(prev => [entry, ...prev]);
      setChatTarget({ bookingId: entry.id, rideId: entry.rideId || null });
      setActionMessage(
        requestOptions.specialRequest
          ? localize('Richiesta speciale inviata (demo). Il viaggio è in "Da confermare".', 'Special request sent (demo). Trip is now "Pending".')
          : localize('Richiesta di prenotazione inviata (demo).', 'Booking request sent (demo).')
      );
      return true;
    }

    if (authToken && !isVerified) {
      setActionMessage(localize('Completa la verifica del profilo per prenotare un passaggio.', 'Complete profile verification to book a ride.'));
      return false;
    }
    const targetRideId = rideId || rides[0]?.id;
    if (!targetRideId) {
      setActionMessage(localize('Nessun viaggio disponibile da prenotare.', 'No ride available to book.'));
      return false;
    }
    setActionMessage(localize('Invio prenotazione...', 'Sending booking...'));
    try {
      const seats = Number(requestOptions.seats || 1);
      const luggage = Number(requestOptions.luggage || 0);
      const specialRequest = String(requestOptions.specialRequest || '').trim();
      const payload = await apiFetch(`/rides/${targetRideId}/book`, {
        method: 'POST',
        body: JSON.stringify({
          seats,
          luggage,
          specialRequest,
        })
      });
      const createdBookingId = payload?.booking?._id || payload?.booking?.id || null;
      const createdRideId = payload?.booking?.ride?._id || payload?.booking?.ride || targetRideId || null;
      if (createdBookingId) {
        setChatTarget({ bookingId: createdBookingId, rideId: createdRideId });
      }
      if (specialRequest) {
        setActionMessage(localize('Richiesta speciale inviata. Il viaggio ora è in "Da confermare".', 'Special request sent. Trip is now "Pending".'));
      } else {
        setActionMessage(localize('Pagamento mock autorizzato e prenotazione confermata.', 'Mock payment authorized and booking confirmed.'));
      }
      loadData();
      return true;
    } catch (error) {
      setActionMessage(`${localize('Errore prenotazione', 'Booking error')}: ${error.message}`);
      Alert.alert(localize('Errore prenotazione', 'Booking error'), error.message || localize('Impossibile completare la prenotazione.', 'Unable to complete booking.'));
      return false;
    }
  };

  const handleFetchLocationSuggestions = useCallback(
    async (input) => {
      if (useMockData) {
        return [];
      }

      const normalizedInput = input.trim();
      if (normalizedInput.length < AUTOCOMPLETE_MIN_CHARS) {
        return [];
      }

      const params = new URLSearchParams({
        input: normalizedInput,
        language: getAppLanguage(),
        country: 'IT',
      });

      const payload = await apiFetch(`/rides/places/autocomplete?${params.toString()}`);
      return Array.isArray(payload?.items) ? payload.items : [];
    },
    [apiFetch, useMockData]
  );

  useEffect(() => {
    return () => {
      if (newRideAutocompleteDebounceRef.current.from) {
        clearTimeout(newRideAutocompleteDebounceRef.current.from);
      }
      if (newRideAutocompleteDebounceRef.current.to) {
        clearTimeout(newRideAutocompleteDebounceRef.current.to);
      }
    };
  }, []);

  const clearNewRideSuggestions = useCallback((field) => {
    setNewRideAutocompleteState(prev => ({
      ...prev,
      [field]: { ...prev[field], loading: false, error: '', items: [] },
    }));
  }, []);

  const fetchNewRideSuggestions = useCallback(
    (field, value) => {
      const nextValue = value.trim();

      if (newRideAutocompleteDebounceRef.current[field]) {
        clearTimeout(newRideAutocompleteDebounceRef.current[field]);
      }

      if (nextValue.length < AUTOCOMPLETE_MIN_CHARS) {
        clearNewRideSuggestions(field);
        return;
      }

      setNewRideAutocompleteState(prev => ({
        ...prev,
        [field]: { ...prev[field], loading: true, error: '' },
      }));

      newRideAutocompleteDebounceRef.current[field] = setTimeout(async () => {
        const requestId = newRideAutocompleteRequestRef.current[field] + 1;
        newRideAutocompleteRequestRef.current[field] = requestId;

        try {
          const items = await handleFetchLocationSuggestions(nextValue);
          if (newRideAutocompleteRequestRef.current[field] !== requestId) {
            return;
          }

          setNewRideAutocompleteState(prev => ({
            ...prev,
            [field]: { loading: false, error: '', items: Array.isArray(items) ? items : [] },
          }));
        } catch (_error) {
          if (newRideAutocompleteRequestRef.current[field] !== requestId) {
            return;
          }

          setNewRideAutocompleteState(prev => ({
            ...prev,
            [field]: { ...prev[field], loading: false, error: 'Autocomplete non disponibile' },
          }));
        }
      }, AUTOCOMPLETE_DEBOUNCE_MS);
    },
    [clearNewRideSuggestions, handleFetchLocationSuggestions]
  );

  const handleNewRideLocationChange = useCallback((field, value) => {
    const placeKey = `${field}PlaceId`;
    const selectedKey = `${field}Selected`;

    setNewRide(prev => ({
      ...prev,
      [field]: value,
      [placeKey]: '',
      [selectedKey]: false,
    }));

    fetchNewRideSuggestions(field, value);
  }, [fetchNewRideSuggestions]);

  const selectNewRideSuggestion = useCallback((field, suggestion) => {
    const placeKey = `${field}PlaceId`;
    const selectedKey = `${field}Selected`;
    const description = suggestion.description || suggestion.mainText || '';

    setNewRide(prev => ({
      ...prev,
      [field]: description,
      [placeKey]: suggestion.placeId || '',
      [selectedKey]: Boolean(suggestion.placeId),
    }));

    clearNewRideSuggestions(field);
    setActiveNewRideAutocompleteField(null);
  }, [clearNewRideSuggestions]);

  const searchTabRefreshRequestRef = useRef(0);
  const searchRequestRef = useRef(0);

  const refreshSearchTabData = useCallback(async () => {
    if (!authToken || useMockData) {
      return;
    }

    const requestId = searchTabRefreshRequestRef.current + 1;
    searchTabRefreshRequestRef.current = requestId;

    const [ridesResult, myRidesResult, bookingsResult] = await Promise.allSettled([
      apiFetch('/rides'),
      apiFetch('/rides/mine'),
      apiFetch('/bookings/mine'),
    ]);

    if (searchTabRefreshRequestRef.current !== requestId) {
      return;
    }

    try {
      let normalizedPublicRides = [];
      let normalizedMyRides = [];

      if (ridesResult.status === 'fulfilled') {
        const ridesData = ridesResult.value?.rides ?? ridesResult.value ?? [];
        normalizedPublicRides = Array.isArray(ridesData) ? ridesData.map(normalizeRide) : [];
      }

      if (myRidesResult.status === 'fulfilled') {
        const myRidesData = myRidesResult.value?.rides ?? myRidesResult.value ?? [];
        normalizedMyRides = Array.isArray(myRidesData) ? myRidesData.map(normalizeRide) : [];
      }

      const ridesMap = new Map();
      [...normalizedPublicRides, ...normalizedMyRides].forEach((rideItem) => {
        if (rideItem?.id) {
          ridesMap.set(String(rideItem.id), rideItem);
        }
      });
      const normalizedRides = [...ridesMap.values()]
        .sort((left, right) => new Date(left.rawDate || 0).getTime() - new Date(right.rawDate || 0).getTime());
      setRides(normalizedRides);

      if (bookingsResult.status === 'fulfilled') {
        const bookingsData = bookingsResult.value?.bookings ?? bookingsResult.value ?? [];
        let normalizedBookings = Array.isArray(bookingsData) ? bookingsData.map(normalizeBooking) : [];

        const previousReviewByBookingId = (bookings || []).reduce((acc, item) => {
          const id = item?.bookingId || item?.id;
          if (id && item?.reviewStatus) {
            acc[String(id)] = item.reviewStatus;
          }
          return acc;
        }, {});

        normalizedBookings = normalizedBookings.map((item) => {
          const id = item?.bookingId || item?.id;
          const key = id ? String(id) : '';
          return {
            ...item,
            reviewStatus: item.reviewStatus || (key ? previousReviewByBookingId[key] : null) || null,
          };
        });

        setBookings(normalizedBookings);
      }
    } catch (_error) {
      // Mantieni i dati correnti se il refresh fallisce.
    }
  }, [apiFetch, authToken, bookings, useMockData]);

  const performSearchRides = useCallback(async (options = {}) => {
    const { background = false } = options;

    if (useMockData) {
      if (!background) {
        setFormStatus({ loading: false, error: '', success: localize('Richiesta inviata (modalità demo).', 'Request sent (demo mode).') });
      }
      return;
    }

    if (!formState.from.trim() || !formState.to.trim() || !formState.date.trim() || !formState.time.trim()) {
      if (!background) {
        setFormStatus({
          loading: false,
          error: localize('Completa tutti i campi per cercare.', 'Complete all fields to search.'),
          success: ''
        });
      }
      return;
    }

    if (!formState.fromSelected || !formState.toSelected || !formState.fromPlaceId || !formState.toPlaceId) {
      if (!background) {
        setFormStatus({
          loading: false,
          error: localize('Seleziona partenza e destinazione dai suggerimenti disponibili.', 'Select departure and destination from suggestions.'),
          success: ''
        });
      }
      return;
    }

    const seatsNeeded = Number.parseInt(formState.seats, 10);
    if (!Number.isInteger(seatsNeeded) || seatsNeeded < 1) {
      if (!background) {
        setFormStatus({ loading: false, error: localize('Inserisci un numero posti valido.', 'Enter a valid number of seats.'), success: '' });
      }
      return;
    }

    const luggageNeeded = Number.parseInt(formState.luggage, 10);
    if (!Number.isInteger(luggageNeeded) || luggageNeeded < 0) {
      if (!background) {
        setFormStatus({ loading: false, error: localize('Inserisci un numero valigie valido.', 'Enter a valid number of luggage items.'), success: '' });
      }
      return;
    }

    const requestedDateTime = parseDateAndTimeInput(formState.date, formState.time);
    if (!requestedDateTime) {
      if (!background) {
        setFormStatus({ loading: false, error: localize('Formato data/ora non valido. Usa YYYY-MM-DD e HH:mm.', 'Invalid date/time format. Use YYYY-MM-DD and HH:mm.'), success: '' });
      }
      return;
    }
    if (isDateTimeInPast(formState.date, formState.time)) {
      if (!background) {
        setFormStatus({ loading: false, error: localize('Non puoi cercare viaggi nel passato.', 'You cannot search rides in the past.'), success: '' });
      }
      return;
    }

    const requestId = searchRequestRef.current + 1;
    searchRequestRef.current = requestId;

    if (!background) {
      setFormStatus({ loading: true, error: '', success: '' });
      setSearchHasRun(true);
      setSearchResults([]);
    }

    try {
      const params = new URLSearchParams();
      params.append('from', formState.from);
      params.append('to', formState.to);
      params.append('date', formState.date);
      params.append('time', formState.time);
      params.append('seats', String(seatsNeeded));
      params.append('luggage', String(luggageNeeded));

      const response = await apiFetch(`/rides?${params.toString()}`);
      if (searchRequestRef.current !== requestId) {
        return;
      }

      const results = Array.isArray(response) ? response : (response.rides || []);
      const normalized = results.map(normalizeRide);
      setSearchResults(normalized);

      if (!background) {
        setFormStatus({ loading: false, error: '', success: '' });
      }
    } catch (_error) {
      if (!background) {
        setFormStatus({ loading: false, error: localize('Errore durante la ricerca', 'Search error'), success: '' });
      }
    }
  }, [apiFetch, formState, useMockData]);

  const previousTabRef = useRef(activeTab);
  useEffect(() => {
    const previousTab = previousTabRef.current;
    previousTabRef.current = activeTab;

    if (activeTab !== 'search' || previousTab === 'search') {
      return;
    }

    refreshSearchTabData();
    if (searchHasRun) {
      performSearchRides({ background: true });
    }
  }, [activeTab, performSearchRides, refreshSearchTabData, searchHasRun]);

  const handleOpenRouteInGoogleMaps = async () => {
    if (!formState.fromSelected || !formState.toSelected || !formState.fromPlaceId || !formState.toPlaceId) {
      setFormStatus({
        loading: false,
        error: localize(
          'Per aprire Google Maps devi selezionare partenza e destinazione dai suggerimenti.',
          'To open Google Maps, select departure and destination from suggestions.'
        ),
        success: ''
      });
      return;
    }

    const routeUrl = buildGoogleMapsDirectionsUrl({
      origin: formState.from,
      destination: formState.to,
      originPlaceId: formState.fromPlaceId,
      destinationPlaceId: formState.toPlaceId,
    });

    try {
      await Linking.openURL(routeUrl);
    } catch (_error) {
      Alert.alert(localize('Errore', 'Error'), localize('Impossibile aprire Google Maps in questo momento.', 'Unable to open Google Maps right now.'));
    }
  };

  const handleOpenTripInGoogleMaps = useCallback(async (trip) => {
    if (!trip) {
      return;
    }

    const routeUrl = trip.mapsUrl || buildGoogleMapsDirectionsUrl({
      origin: trip.from,
      destination: trip.to,
      originPlaceId: trip.fromPlaceId,
      destinationPlaceId: trip.toPlaceId,
    });

    try {
      await Linking.openURL(routeUrl);
    } catch (_error) {
      Alert.alert(localize('Errore', 'Error'), localize('Impossibile aprire Google Maps in questo momento.', 'Unable to open Google Maps right now.'));
    }
  }, []);

  const handleOpenSelectedRideInGoogleMaps = async () => {
    if (!selectedRide) {
      return;
    }
    await handleOpenTripInGoogleMaps(selectedRide);
  };

  const handlePreviewNewRideRouteInGoogleMaps = useCallback(async () => {
    if (!newRide.from.trim() || !newRide.to.trim()) {
      showDialog(
        localize('Percorso incompleto', 'Incomplete route'),
        localize('Inserisci partenza e destinazione prima di aprire Google Maps.', 'Enter departure and destination before opening Google Maps.')
      );
      return;
    }

    const routeUrl = buildGoogleMapsDirectionsUrl({
      origin: newRide.from,
      destination: newRide.to,
      originPlaceId: newRide.fromPlaceId || undefined,
      destinationPlaceId: newRide.toPlaceId || undefined,
    });

    try {
      await Linking.openURL(routeUrl);
    } catch (_error) {
      showDialog(localize('Errore', 'Error'), localize('Impossibile aprire Google Maps in questo momento.', 'Unable to open Google Maps right now.'));
    }
  }, [newRide.from, newRide.fromPlaceId, newRide.to, newRide.toPlaceId]);

  // 2. FUNZIONE NOTIFICA (POST)
  const handleRequestNotification = async () => {
    if (authToken && !isVerified) {
      Alert.alert(localize('Attenzione', 'Warning'), localize('Verifica il profilo per attivare le notifiche.', 'Verify your profile to enable notifications.'));
      return;
    }

    if (!formState.fromSelected || !formState.toSelected || !formState.fromPlaceId || !formState.toPlaceId) {
      Alert.alert(localize('Attenzione', 'Warning'), localize('Seleziona partenza e destinazione dai suggerimenti prima di attivare la notifica.', 'Select departure and destination from suggestions before enabling notifications.'));
      return;
    }

    const seatsRequested = Number.parseInt(formState.seats, 10);
    const luggageRequested = Number.parseInt(formState.luggage, 10);
    const requestedDateTime = parseDateAndTimeInput(formState.date, formState.time);
    if (!requestedDateTime) {
      Alert.alert(localize('Attenzione', 'Warning'), localize('Inserisci una data/ora valida prima di attivare la notifica.', 'Enter a valid date/time before enabling notifications.'));
      return;
    }
    if (isDateTimeInPast(formState.date, formState.time)) {
      Alert.alert(localize('Attenzione', 'Warning'), localize('Non puoi attivare notifiche per una data/ora nel passato.', 'You cannot enable notifications for a past date/time.'));
      return;
    }
    if (!Number.isInteger(seatsRequested) || seatsRequested < 1) {
      Alert.alert(localize('Attenzione', 'Warning'), localize('Inserisci un numero posti valido prima di attivare la notifica.', 'Enter a valid number of seats before enabling notifications.'));
      return;
    }
    if (!Number.isInteger(luggageRequested) || luggageRequested < 0) {
      Alert.alert(localize('Attenzione', 'Warning'), localize('Inserisci un numero valigie valido prima di attivare la notifica.', 'Enter a valid luggage number before enabling notifications.'));
      return;
    }

    try {
      await apiFetch('/rides/request-notification', {
        method: 'POST',
        body: JSON.stringify({
          from: formState.from,
          to: formState.to,
          date: formState.date,
          fromPlaceId: formState.fromPlaceId,
          toPlaceId: formState.toPlaceId,
          seats: seatsRequested,
          luggage: luggageRequested,
        })
      });
      Alert.alert(localize('Fatto!', 'Done!'), localize('Ti invieremo una notifica appena un autista pubblicherà questa tratta.', 'We will notify you as soon as a driver publishes this route.'));
    } catch (error) {
      Alert.alert(localize('Errore', 'Error'), localize('Impossibile attivare la notifica al momento.', 'Unable to enable the notification right now.'));
    }
  };

  // --- INIZIO BLOCCO LOGICA VIAGGI ---
  
  // 1. Uniamo i viaggi da Autista e da Passeggero
  const myScheduledTrips = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const myDriverTrips = rides
      .filter(r => {
        const rDriverId = r.driverId && r.driverId._id ? r.driverId._id : r.driverId;
        return String(rDriverId) === String(user._id);
      })
      .map(r => ({ ...r, myRole: 'driver' }));

    const myPassengerTrips = bookings.map(b => ({
      ...b,
      id: b.rideId,
      myRole: 'passenger',
    }));

    return [...myDriverTrips, ...myPassengerTrips]
      .filter(trip => String(trip.status || '').toLowerCase() !== 'cancelled')
      .filter((trip) => {
        const tripStatus = String(trip.status || '').toLowerCase();
        if (isCompletedTripStatus(tripStatus)) {
          return true;
        }
        return trip.rawDate && new Date(trip.rawDate).getTime() >= todayStart.getTime();
      })
      .sort((a, b) => new Date(a.rawDate || 0).getTime() - new Date(b.rawDate || 0).getTime());
  }, [rides, bookings, user._id]);

  const myTodayTrips = useMemo(() => {
    const now = new Date();
    return myScheduledTrips.filter((trip) => {
      if (!trip.rawDate) {
        return false;
      }
      const date = new Date(trip.rawDate);
      return (
        date.getDate() === now.getDate()
        && date.getMonth() === now.getMonth()
        && date.getFullYear() === now.getFullYear()
      );
    });
  }, [myScheduledTrips]);

  const filteredTrips = useMemo(() => {
    if (tripStatusFilter === 'all') {
      return myScheduledTrips;
    }

    return myScheduledTrips.filter((trip) => {
      const status = String(trip.status || '').toLowerCase();
      if (tripStatusFilter === 'pending') {
        return isPendingTripStatus(status);
      }
      if (tripStatusFilter === 'confirmed') {
        return isConfirmedTripStatus(status);
      }
      if (tripStatusFilter === 'in_progress') {
        return status === 'in_progress';
      }
      if (tripStatusFilter === 'completed') {
        return isCompletedTripStatus(status);
      }
      return true;
    });
  }, [myScheduledTrips, tripStatusFilter]);

  const tripsToReview = useMemo(() => {
    return myScheduledTrips
      .filter((trip) => {
        const tripStatus = String(trip.status || '').toLowerCase();
        return trip.myRole === 'passenger'
          && isCompletedTripStatus(tripStatus)
          && !trip.reviewStatus;
      })
      .sort((left, right) => new Date(right.rawDate || 0).getTime() - new Date(left.rawDate || 0).getTime());
  }, [myScheduledTrips]);

  const tripsToPay = useMemo(() => {
    const viewerId = resolveEntityId(user?._id || user?.id);
    return bookings
      .filter((booking) => {
        const bookingStatus = String(booking.status || '').toLowerCase();
        const specialStatus = String(booking.specialRequestStatus || '').toLowerCase();
        const passengerId = resolveEntityId(booking.passengerId);
        const isPassenger = viewerId && passengerId && String(passengerId) === String(viewerId);
        if (!isPassenger) {
          return false;
        }

        const needsSurchargePayment =
          bookingStatus === 'pending_special_request' && specialStatus === 'surcharge_proposed';
        const needsBasePayment =
          bookingStatus === 'pending' && specialStatus === 'accepted';

        return needsSurchargePayment || needsBasePayment;
      })
      .sort((left, right) => new Date(left.rawDate || 0).getTime() - new Date(right.rawDate || 0).getTime());
  }, [bookings, user?._id, user?.id]);

  // 2. Funzione per aprire i dettagli in modalità "Solo Lettura"
  const handleViewTripDetails = (trip) => {
    setSelectedRide({ ...trip, viewOnly: true }); // <--- Flag ViewOnly attivato
    setBookingModalVisible(true);
  };

  const missingReviewTrip = useMemo(() => {
    const now = Date.now();
    const windowMs = REVIEW_REMINDER_WINDOW_HOURS * 60 * 60 * 1000;

    return myScheduledTrips.find(trip => {
      const tripStatus = String(trip.status || '').toLowerCase();
      if (trip.myRole !== 'passenger' || !isCompletedTripStatus(tripStatus)) {
        return false;
      }

      if (!trip.rawDate || Number.isNaN(new Date(trip.rawDate).getTime())) {
        return false;
      }

      const age = now - new Date(trip.rawDate).getTime();
      if (age < 0 || age > windowMs) {
        return false;
      }

      return !trip.reviewStatus;
    }) || null;
  }, [myScheduledTrips]);

  useEffect(() => {
    if (!missingReviewTrip) {
      setMissingReviewReminder(null);
      return;
    }

    setMissingReviewReminder({
      tripId: missingReviewTrip.bookingId || missingReviewTrip.id,
      message: `Hai ${REVIEW_REMINDER_WINDOW_HOURS}h per lasciare una recensione a ${missingReviewTrip.driver || 'questo autista'}.`,
    });
  }, [missingReviewTrip]);

  useEffect(() => {
    if (!selectedRide?.driverId) {
      return;
    }

    const driverId = selectedRide.driverId?._id || selectedRide.driverId;
    fetchDriverReviewsData(driverId);
  }, [fetchDriverReviewsData, selectedRide]);
  
  // --- FINE BLOCCO LOGICA VIAGGI ---

  // --- NUOVA LOGICA: VIAGGI SUGGERITI (FILTRATI) ---
  const availableSuggestedRides = useMemo(() => {
    const now = new Date();
    
    return rides.filter(ride => {
      // 1. Escludi se sono io l'autista
      // --- FIX: Gestione ID Popolato vs Stringa ---
      const rDriverId = ride.driverId && ride.driverId._id 
        ? ride.driverId._id 
        : ride.driverId;

      if (String(rDriverId) === String(user._id)) return false; 
      // -------------------------------------------

      // 2. Escludi se ho già una prenotazione per questa corsa
      const alreadyBooked = bookings.some(b => 
        (b.rideId === ride.id) || (b.rideId === ride._id)
      );
      if (alreadyBooked) return false;

      // 3. Escludi viaggi nel passato
      const rideDate = ride.rawDate || new Date(ride.time);
      if (rideDate < now) return false;
      if (String(ride.status || '').toLowerCase() !== 'scheduled') return false;

      return true;
    });
  }, [rides, bookings, user._id]);
  
  const pushReportNotification = useCallback((ticketCode, message) => {
    const notification = {
      id: `report-notification-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ticketCode,
      message,
      createdAt: new Date().toISOString(),
    };

    setReportNotifications(prev => [notification, ...prev].slice(0, 20));
  }, []);

  const fetchUserReports = useCallback(async (config = {}) => {
    const { silent = false } = config;

    if (!authToken || useMockData) {
      return;
    }

    try {
      const payload = await apiFetch('/reports/mine');
      const source = Array.isArray(payload?.reports) ? payload.reports : [];
      const normalizedReports = source.map(normalizeReportItem);
      const previousStatuses = reportStatusCacheRef.current || {};
      const hasBaseline = Object.keys(previousStatuses).length > 0;

      if (hasBaseline) {
        normalizedReports.forEach((item) => {
          const previousStatus = previousStatuses[item.id];
          if (previousStatus && previousStatus !== item.status) {
            const statusProps = getReportStatusProps(item.status);
            pushReportNotification(item.ticketCode, `Stato ticket aggiornato: ${statusProps.label}.`);
          }
        });
      }

      reportStatusCacheRef.current = normalizedReports.reduce((acc, item) => {
        acc[item.id] = item.status;
        return acc;
      }, {});
      setReports(normalizedReports);

      if (!silent) {
        setReportFormStatus(prev => ({ ...prev, error: '' }));
      }
    } catch (error) {
      if (!silent) {
        setReportFormStatus(prev => ({
          ...prev,
          loading: false,
          error: error.message || localize('Impossibile caricare i report.', 'Unable to load reports.'),
        }));
      }
    }
  }, [apiFetch, authToken, pushReportNotification, useMockData]);

  const pickReportAttachments = async () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      showDialog(
        localize('Upload non disponibile', 'Upload unavailable'),
        localize("Il caricamento immagini è disponibile dalla versione web dell'app.", 'Image upload is available in the web app.')
      );
      return;
    }

    const currentCount = Array.isArray(reportForm.attachments) ? reportForm.attachments.length : 0;
    if (currentCount >= REPORT_MAX_ATTACHMENTS) {
      showDialog(
        localize('Limite raggiunto', 'Limit reached'),
        localize(
          `Puoi allegare al massimo ${REPORT_MAX_ATTACHMENTS} immagini.`,
          `You can attach up to ${REPORT_MAX_ATTACHMENTS} images.`
        )
      );
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.png,.jpeg,.jpg,image/png,image/jpeg';

    input.onchange = async (event) => {
      const selectedFiles = Array.from(event?.target?.files || []);
      if (selectedFiles.length === 0) {
        return;
      }

      const slotsAvailable = REPORT_MAX_ATTACHMENTS - currentCount;
      if (selectedFiles.length > slotsAvailable) {
        showDialog(
          localize('Troppi file selezionati', 'Too many files selected'),
          localize(
            `Puoi aggiungere ancora ${slotsAvailable} immagine${slotsAvailable === 1 ? '' : 'i'}.`,
            `You can still add ${slotsAvailable} image${slotsAvailable === 1 ? '' : 's'}.`
          )
        );
      }

      const filesToProcess = selectedFiles.slice(0, slotsAvailable);
      const validAttachments = [];

      for (const [index, selectedFile] of filesToProcess.entries()) {
        const mimeType = (selectedFile.type || inferMimeTypeFromFileName(selectedFile.name)).toLowerCase();

        if (!REPORT_ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
          showDialog(
            localize('Formato non valido', 'Invalid format'),
            localize(
              `Il file "${selectedFile.name}" non è valido. Usa solo immagini PNG o JPEG.`,
              `File "${selectedFile.name}" is invalid. Use only PNG or JPEG images.`
            )
          );
          continue;
        }
        if (!selectedFile.size || selectedFile.size > REPORT_MAX_ATTACHMENT_BYTES) {
          showDialog(
            localize('File troppo grande', 'File too large'),
            localize(
              `Il file "${selectedFile.name}" supera la dimensione massima di 4 MB.`,
              `File "${selectedFile.name}" exceeds the 4 MB maximum size.`
            )
          );
          continue;
        }

        try {
          const base64Data = await readFileAsBase64(selectedFile);
          validAttachments.push({
            id: `report-attachment-${Date.now()}-${index}-${Math.floor(Math.random() * 1000)}`,
            originalFileName: selectedFile.name,
            mimeType,
            sizeBytes: selectedFile.size,
            base64Data,
          });
        } catch (error) {
          showDialog(
            localize('Errore', 'Error'),
            error.message || localize(
              `Impossibile leggere il file "${selectedFile.name}".`,
              `Unable to read file "${selectedFile.name}".`
            )
          );
        }
      }

      if (validAttachments.length > 0) {
        setReportForm(prev => ({
          ...prev,
          attachments: [...(Array.isArray(prev.attachments) ? prev.attachments : []), ...validAttachments]
            .slice(0, REPORT_MAX_ATTACHMENTS),
        }));
        setReportFormStatus(prev => ({ ...prev, error: '', success: '' }));
      }
    };

    input.click();
  };

  const removeReportAttachment = (attachmentId) => {
    setReportForm(prev => ({
      ...prev,
      attachments: (Array.isArray(prev.attachments) ? prev.attachments : [])
        .filter(item => item.id !== attachmentId),
    }));
    setReportFormStatus(prev => ({ ...prev, error: '', success: '' }));
  };

  const handleSubmitReport = async () => {
    const normalizedType = (reportForm.reportType || '').trim().toLowerCase();
    const normalizedSubject = (reportForm.subject || '').trim();
    const normalizedDescription = (reportForm.description || '').trim();
    const normalizedAttachments = Array.isArray(reportForm.attachments)
      ? reportForm.attachments
      : [];
    const includeChatMessages = Boolean(reportForm.includeChatMessages);
    const selectedChatContextType = reportForm.chatContextType === 'ride_announcements'
      ? 'ride_announcements'
      : 'booking';
    const effectiveChatContextType = selectedChatContextType === 'booking' && !reportChatContext.privateAvailable
      ? 'ride_announcements'
      : selectedChatContextType;
    const chatContextBookingId = reportChatContext?.bookingId || null;
    const chatContextRideId = reportChatContext?.rideId || null;
    const currentContextMessages = effectiveChatContextType === 'ride_announcements'
      ? (Array.isArray(chatAnnouncements) ? chatAnnouncements : [])
      : (Array.isArray(chatMessages) ? chatMessages : []);
    const isValidType = REPORT_TYPE_OPTIONS.some(option => option.value === normalizedType);

    if (!isValidType || !normalizedSubject || !normalizedDescription) {
      setReportFormStatus({
        loading: false,
        error: 'Compila tipo report, oggetto e descrizione prima di inviare.',
        success: '',
      });
      return;
    }
    if (normalizedAttachments.length > REPORT_MAX_ATTACHMENTS) {
      setReportFormStatus({
        loading: false,
        error: `Puoi allegare al massimo ${REPORT_MAX_ATTACHMENTS} immagini.`,
        success: '',
      });
      return;
    }
    const hasInvalidAttachment = normalizedAttachments.some((item) => (
      !REPORT_ALLOWED_ATTACHMENT_MIME_TYPES.has(String(item?.mimeType || '').toLowerCase())
      || !Number.isFinite(Number(item?.sizeBytes))
      || Number(item.sizeBytes) <= 0
      || Number(item.sizeBytes) > REPORT_MAX_ATTACHMENT_BYTES
      || !item?.base64Data
    ));
    if (hasInvalidAttachment) {
      setReportFormStatus({
        loading: false,
        error: 'Uno o più allegati non sono validi. Carica solo immagini PNG/JPEG fino a 4 MB.',
        success: '',
      });
      return;
    }
    if (!reportForm.termsAccepted) {
      setReportFormStatus({
        loading: false,
        error: 'Per inviare il report devi accettare i termini e condizioni dedicati alle segnalazioni.',
        success: '',
      });
      return;
    }
    if (includeChatMessages && !reportChatContext.hasAnyContext) {
      setReportFormStatus({
        loading: false,
        error: 'Nessun contesto chat disponibile: apri prima una chat privata o la sezione avvisi del viaggio.',
        success: '',
      });
      return;
    }
    if (includeChatMessages && effectiveChatContextType === 'booking' && !chatContextBookingId) {
      setReportFormStatus({
        loading: false,
        error: 'Contesto chat privata non disponibile. Seleziona una chat prenotazione valida.',
        success: '',
      });
      return;
    }
    if (includeChatMessages && effectiveChatContextType === 'ride_announcements' && !chatContextRideId) {
      setReportFormStatus({
        loading: false,
        error: 'Contesto avvisi non disponibile. Seleziona un viaggio valido prima di inviare il report.',
        success: '',
      });
      return;
    }
    if (includeChatMessages && !reportForm.chatDisclosureAccepted) {
      setReportFormStatus({
        loading: false,
        error: 'Per condividere i messaggi chat devi confermare esplicitamente la presa di responsabilità.',
        success: '',
      });
      return;
    }

    setReportFormStatus({ loading: true, error: '', success: '' });
    if (useMockData) {
      const nowIso = new Date().toISOString();
      const demoTicketCode = buildDemoTicketCode();
      const demoItem = normalizeReportItem({
        id: `report-demo-${Date.now()}`,
        ticketCode: demoTicketCode,
        reportType: normalizedType,
        subject: normalizedSubject,
        description: normalizedDescription,
        attachments: normalizedAttachments.map((item, index) => ({
          id: item?.id || `attachment-${index + 1}`,
          originalFileName: item?.originalFileName || `allegato-${index + 1}`,
          mimeType: item?.mimeType || '',
          sizeBytes: Number(item?.sizeBytes || 0),
        })),
        status: 'inviata',
        createdAt: nowIso,
        updatedAt: nowIso,
        metadata: {
          termsAcceptance: {
            acceptedAt: nowIso,
            version: REPORT_TERMS_VERSION,
            chatDisclosureAccepted: includeChatMessages ? Boolean(reportForm.chatDisclosureAccepted) : false,
          },
          chatContext: {
            includedByUser: includeChatMessages,
            contextType: includeChatMessages ? effectiveChatContextType : null,
            bookingId: includeChatMessages && effectiveChatContextType === 'booking' ? chatContextBookingId : null,
            rideId: includeChatMessages
              ? (effectiveChatContextType === 'ride_announcements' ? chatContextRideId : (chatContextRideId || null))
              : null,
            routeLabel: includeChatMessages ? (reportChatContext.routeLabel || '') : '',
            messageCount: includeChatMessages
              ? Math.min(currentContextMessages.length, REPORT_CHAT_CONTEXT_MAX_MESSAGES)
              : 0,
            maxMessages: REPORT_CHAT_CONTEXT_MAX_MESSAGES,
          },
        },
      });

      setReports(prev => [demoItem, ...prev]);
      reportStatusCacheRef.current = {
        ...reportStatusCacheRef.current,
        [demoItem.id]: demoItem.status,
      };
      pushReportNotification(
        demoTicketCode,
        localize('Segnalazione ricevuta. Stato ticket: Inviata.', 'Report received. Ticket status: Sent.')
      );
      setReportForm(createDefaultReportForm());
      setReportFormStatus({
        loading: false,
        error: '',
        success: `Report inviato con successo. Ticket ${demoTicketCode} creato.`,
      });
      return;
    }

    try {
      const payload = await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({
          reportType: normalizedType,
          subject: normalizedSubject,
          description: normalizedDescription,
          attachments: normalizedAttachments.map(item => ({
            originalFileName: item.originalFileName,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
            base64Data: item.base64Data,
          })),
          termsAcceptance: {
            accepted: true,
            acceptedAt: new Date().toISOString(),
            version: REPORT_TERMS_VERSION,
            chatDisclosureAccepted: includeChatMessages ? Boolean(reportForm.chatDisclosureAccepted) : false,
          },
          chatContext: {
            includeRecentMessages: includeChatMessages,
            contextType: includeChatMessages ? effectiveChatContextType : null,
            bookingId: includeChatMessages && effectiveChatContextType === 'booking' ? chatContextBookingId : null,
            rideId: includeChatMessages
              ? (effectiveChatContextType === 'ride_announcements' ? chatContextRideId : (chatContextRideId || null))
              : null,
          },
        }),
      });
      const createdReport = normalizeReportItem(payload?.report || payload);

      setReports(prev => [createdReport, ...prev.filter(item => item.id !== createdReport.id)]);
      reportStatusCacheRef.current = {
        ...reportStatusCacheRef.current,
        [createdReport.id]: createdReport.status,
      };
      pushReportNotification(
        createdReport.ticketCode,
        localize('Segnalazione ricevuta. Stato ticket: Inviata.', 'Report received. Ticket status: Sent.')
      );
      setReportForm(createDefaultReportForm());
      setReportFormStatus({
        loading: false,
        error: '',
        success: localize(
          `Report inviato con successo. Ticket ${createdReport.ticketCode} creato.`,
          `Report sent successfully. Ticket ${createdReport.ticketCode} created.`
        ),
      });
    } catch (error) {
      setReportFormStatus({
        loading: false,
        error: error.message || localize('Impossibile inviare il report.', 'Unable to send report.'),
        success: '',
      });
    }
  };

  const handleSubmitMessageReportFromChat = useCallback(async ({
    subject,
    description,
    contextType = 'booking',
    bookingId,
    rideId,
    routeLabel,
    selectedMessageIds = [],
  }) => {
    const normalizedSubject = String(subject || '').trim();
    const normalizedDescription = String(description || '').trim();
    const normalizedContextType = contextType === 'ride_announcements'
      ? 'ride_announcements'
      : 'booking';
    const normalizedBookingId = bookingId ? String(bookingId).trim() : '';
    const normalizedRideId = rideId ? String(rideId).trim() : '';
    const normalizedMessageIds = Array.isArray(selectedMessageIds)
      ? [...new Set(selectedMessageIds.map(item => String(item || '').trim()).filter(Boolean))]
          .slice(0, REPORT_CHAT_CONTEXT_MAX_MESSAGES)
      : [];

    if (!normalizedSubject || !normalizedDescription) {
      throw new Error(localize('Compila oggetto e descrizione della segnalazione.', 'Fill in report subject and description.'));
    }
    if (normalizedContextType === 'booking' && !normalizedBookingId) {
      throw new Error(localize('Nessuna chat privata selezionata per la segnalazione.', 'No private chat selected for report.'));
    }
    if (normalizedContextType === 'ride_announcements' && !normalizedRideId) {
      throw new Error(localize('Nessun contesto avvisi selezionato per la segnalazione.', 'No notices context selected for report.'));
    }
    if (!normalizedMessageIds.length) {
      throw new Error(localize('Seleziona almeno un messaggio da segnalare.', 'Select at least one message to report.'));
    }

    if (useMockData) {
      const nowIso = new Date().toISOString();
      const demoTicketCode = buildDemoTicketCode();
      const demoItem = normalizeReportItem({
        id: `report-chat-demo-${Date.now()}`,
        ticketCode: demoTicketCode,
        reportType: 'report viaggio',
        subject: normalizedSubject,
        description: normalizedDescription,
        attachments: [],
        status: 'inviata',
        createdAt: nowIso,
        updatedAt: nowIso,
        metadata: {
          termsAcceptance: {
            acceptedAt: nowIso,
            version: REPORT_TERMS_VERSION,
            chatDisclosureAccepted: true,
          },
          chatContext: {
            includedByUser: true,
            contextType: normalizedContextType,
            bookingId: normalizedContextType === 'booking' ? normalizedBookingId : null,
            rideId: normalizedContextType === 'ride_announcements'
              ? normalizedRideId
              : (normalizedRideId || null),
            routeLabel: String(routeLabel || ''),
            messageCount: normalizedMessageIds.length,
            maxMessages: REPORT_CHAT_CONTEXT_MAX_MESSAGES,
            selectedMessagesCount: normalizedMessageIds.length,
          },
        },
      });

      setReports(prev => [demoItem, ...prev.filter(item => item.id !== demoItem.id)]);
      reportStatusCacheRef.current = {
        ...reportStatusCacheRef.current,
        [demoItem.id]: demoItem.status,
      };
      pushReportNotification(
        demoTicketCode,
        localize('Segnalazione ricevuta. Stato ticket: Inviata.', 'Report received. Ticket status: Sent.')
      );
      return demoTicketCode;
    }

    const payload = await apiFetch('/reports', {
      method: 'POST',
      body: JSON.stringify({
        reportType: 'report viaggio',
        subject: normalizedSubject,
        description: normalizedDescription,
        attachments: [],
        termsAcceptance: {
          accepted: true,
          acceptedAt: new Date().toISOString(),
          version: REPORT_TERMS_VERSION,
          chatDisclosureAccepted: true,
        },
        chatContext: {
          includeRecentMessages: true,
          contextType: normalizedContextType,
          bookingId: normalizedContextType === 'booking' ? normalizedBookingId : null,
          rideId: normalizedContextType === 'ride_announcements'
            ? normalizedRideId
            : (normalizedRideId || null),
          selectedMessageIds: normalizedMessageIds,
        },
      }),
    });

    const createdReport = normalizeReportItem(payload?.report || payload);
    setReports(prev => [createdReport, ...prev.filter(item => item.id !== createdReport.id)]);
    reportStatusCacheRef.current = {
      ...reportStatusCacheRef.current,
      [createdReport.id]: createdReport.status,
    };
    pushReportNotification(
      createdReport.ticketCode,
      localize('Segnalazione ricevuta. Stato ticket: Inviata.', 'Report received. Ticket status: Sent.')
    );
    return createdReport.ticketCode;
  }, [apiFetch, pushReportNotification, useMockData]);

  const handleSubmitFeedback = async () => {
    const normalizedMessage = (feedbackForm.message || '').trim();
    const normalizedContact = (feedbackForm.contact || '').trim();
    const normalizedRating = Number(feedbackForm.rating || 0);

    if (!normalizedMessage || normalizedRating < 1 || normalizedRating > 5) {
      setFeedbackFormStatus({
        loading: false,
        error: localize(
          'Inserisci una valutazione da 1 a 5 stelle e un feedback testuale.',
          'Please add a 1–5 star rating and a text feedback.'
        ),
        success: '',
      });
      return;
    }

    setFeedbackFormStatus({ loading: true, error: '', success: '' });
    const feedbackItem = normalizeFeedbackItem({
      id: `feedback-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      rating: normalizedRating,
      message: normalizedMessage,
      contact: normalizedContact,
      createdAt: new Date().toISOString(),
    });
    const nextFeedbackHistory = [feedbackItem, ...feedbackHistory].slice(0, FEEDBACK_HISTORY_LIMIT);

    try {
      await storage.setItem(FEEDBACK_HISTORY_KEY, JSON.stringify(nextFeedbackHistory));
      setFeedbackHistory(nextFeedbackHistory);
      setFeedbackForm(createDefaultFeedbackForm());
      setFeedbackFormStatus({
        loading: false,
        error: '',
        success: localize(
          'Grazie! Il tuo feedback è stato salvato.',
          'Thanks! Your feedback has been saved.'
        ),
      });
    } catch (error) {
      setFeedbackFormStatus({
        loading: false,
        error: error.message || localize(
          'Impossibile salvare il feedback. Riprova tra poco.',
          'Unable to save feedback. Please try again shortly.'
        ),
        success: '',
      });
    }
  };

  useEffect(() => {
    if (!authToken || useMockData || activeTab !== 'report') {
      return undefined;
    }

    fetchUserReports({ silent: true });
    const interval = setInterval(() => fetchUserReports({ silent: true }), 15000);
    return () => clearInterval(interval);
  }, [activeTab, authToken, fetchUserReports, useMockData]);

  const handleSendChatMessage = async () => {
    if (!chatTarget?.bookingId || !chatInput.trim()) {
      return;
    }

    if (useMockData) {
      setChatMessages(prev => [
        ...prev,
        {
          id: `mock-message-${Date.now()}`,
          author: user.name || localize('Utente demo', 'Demo user'),
          message: chatInput.trim(),
          time: new Date().toISOString(),
        },
      ]);
      setChatInput('');
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per usare la chat.', 'Complete profile verification to use chat.'));
      return;
    }

    setChatError('');
    try {
      const response = await apiFetch(`/bookings/${chatTarget.bookingId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: chatInput.trim() })
      });

      setChatMessages(prev => [...prev, response]);
      setChatInput('');
      fetchChatNotifications({ silent: true });
    } catch (error) {
      setChatError(error.message || localize('Impossibile inviare il messaggio', 'Unable to send message'));
    }
  };

  const handleSendAnnouncement = async () => {
    if (!chatTarget?.rideId || !chatAnnouncementInput.trim()) {
      return;
    }

    if (useMockData) {
      setChatAnnouncements(prev => [
        ...prev,
        {
          id: `mock-announcement-${Date.now()}`,
          sender: { _id: user?._id || user?.id || 'demo-driver', name: user?.name || localize('Autista demo', 'Demo driver') },
          text: chatAnnouncementInput.trim(),
          type: 'announcement',
          timestamp: new Date().toISOString(),
        },
      ]);
      setChatAnnouncementInput('');
      return;
    }

    if (authToken && !isVerified) {
      setChatAnnouncementsError(localize('Completa la verifica del profilo per inviare avvisi.', 'Complete profile verification to send notices.'));
      return;
    }

    setChatAnnouncementsError('');
    setChatActionLoading(true);
    try {
      const created = await apiFetch(`/rides/${chatTarget.rideId}/announcements`, {
        method: 'POST',
        body: JSON.stringify({ text: chatAnnouncementInput.trim() }),
      });
      setChatAnnouncements(prev => [...prev, created]);
      setChatAnnouncementInput('');
      fetchChatNotifications({ silent: true });
    } catch (error) {
      setChatAnnouncementsError(error.message || localize('Impossibile inviare l avviso.', 'Unable to send the notice.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handleStartRide = useCallback(async (rideId) => {
    if (!rideId) {
      return;
    }

    const confirm = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(localize('Confermi avvio corsa? Verrà inviato un avviso automatico ai passeggeri.', 'Confirm ride start? An automatic notice will be sent to passengers.'))
      : await new Promise(resolve => {
          Alert.alert(
            localize('Inizia corsa', 'Start ride'),
            localize('Confermi avvio corsa? Verrà inviato un avviso automatico ai passeggeri.', 'Confirm ride start? An automatic notice will be sent to passengers.'),
            [
              { text: localize('Annulla', 'Cancel'), style: 'cancel', onPress: () => resolve(false) },
              { text: localize('Conferma', 'Confirm'), style: 'default', onPress: () => resolve(true) },
            ]
          );
        });
    if (!confirm) {
      return;
    }

    setRideLifecycleLoading(`start-${rideId}`);
    try {
      if (useMockData) {
        setRides(prev => prev.map(item => (String(item.id) === String(rideId)
          ? { ...item, status: 'in_progress' }
          : item)));
        setBookings(prev => prev.map(item => (String(item.rideId) === String(rideId)
          ? { ...item, rideStatus: 'in_progress', status: item.status === 'confirmed' ? 'in_progress' : item.status }
          : item)));
        setChatBookings(prev => prev.map(item => (String(item.rideId) === String(rideId)
          ? { ...item, rideStatus: 'in_progress', status: item.status === 'confirmed' ? 'in_progress' : item.status }
          : item)));
        setChatAnnouncements(prev => [
          ...prev,
          {
            id: `mock-announcement-start-${Date.now()}`,
            sender: { _id: user?._id || user?.id, name: user?.name || localize('Autista', 'Driver') },
            text: localize('La corsa è iniziata. Buon viaggio a tutti!', 'The ride has started. Have a good trip everyone!'),
            type: 'announcement',
            timestamp: new Date().toISOString(),
          },
        ]);
        return;
      }

      await apiFetch(`/rides/${rideId}/start`, { method: 'POST' });
      await Promise.all([loadData(), fetchRideAnnouncements(), fetchChatNotifications({ silent: true })]);
    } catch (error) {
      showDialog(localize('Errore', 'Error'), error.message || localize('Impossibile avviare la corsa.', 'Unable to start the ride.'));
    } finally {
      setRideLifecycleLoading('');
    }
  }, [fetchChatNotifications, fetchRideAnnouncements, loadData, useMockData, user?._id, user?.id, user?.name]);

  const handleCompleteRide = useCallback(async (rideId) => {
    if (!rideId) {
      return;
    }

    const confirm = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(localize('Confermi di terminare la corsa? Verrà inviato un avviso automatico e aggiornati i punti reward.', 'Confirm ride completion? An automatic notice will be sent and reward points will be updated.'))
      : await new Promise(resolve => {
          Alert.alert(
            localize('Termina corsa', 'Complete ride'),
            localize('Confermi di terminare la corsa? Verrà inviato un avviso automatico e aggiornati i punti reward.', 'Confirm ride completion? An automatic notice will be sent and reward points will be updated.'),
            [
              { text: localize('Annulla', 'Cancel'), style: 'cancel', onPress: () => resolve(false) },
              { text: localize('Conferma', 'Confirm'), style: 'default', onPress: () => resolve(true) },
            ]
          );
        });
    if (!confirm) {
      return;
    }

    setRideLifecycleLoading(`complete-${rideId}`);
    try {
      if (useMockData) {
        setRides(prev => prev.map(item => (String(item.id) === String(rideId)
          ? { ...item, status: 'completed' }
          : item)));
        setBookings(prev => prev.map(item => {
          if (String(item.rideId) !== String(rideId)) {
            return item;
          }
          if (item.status === 'confirmed' && !item.reviewStatus) {
            return { ...item, rideStatus: 'completed', status: 'review_pending' };
          }
          return { ...item, rideStatus: 'completed', status: item.status === 'in_progress' ? 'completed' : item.status };
        }));
        setChatBookings(prev => prev.map(item => {
          if (String(item.rideId) !== String(rideId)) {
            return item;
          }
          if (item.status === 'confirmed' && !item.reviewStatus) {
            return { ...item, rideStatus: 'completed', status: 'review_pending' };
          }
          return { ...item, rideStatus: 'completed', status: item.status === 'in_progress' ? 'completed' : item.status };
        }));
        setChatAnnouncements(prev => [
          ...prev,
          {
            id: `mock-announcement-end-${Date.now()}`,
            sender: { _id: user?._id || user?.id, name: user?.name || localize('Autista', 'Driver') },
            text: localize('La corsa è terminata.', 'The ride has ended.'),
            type: 'announcement',
            timestamp: new Date().toISOString(),
          },
        ]);
        return;
      }

      await apiFetch(`/rides/${rideId}/complete`, { method: 'POST' });
      await Promise.all([loadData(), fetchRideAnnouncements(), fetchChatNotifications({ silent: true })]);
    } catch (error) {
      showDialog(localize('Errore', 'Error'), error.message || localize('Impossibile concludere la corsa.', 'Unable to complete the ride.'));
    } finally {
      setRideLifecycleLoading('');
    }
  }, [fetchChatNotifications, fetchRideAnnouncements, loadData, useMockData, user?._id, user?.id, user?.name]);

  const handleOpenPublicProfile = useCallback(async (userId, fallbackName = localize('Utente', 'User')) => {
    if (!userId) {
      return;
    }

    setPublicProfileModal({
      visible: true,
      loading: true,
      error: '',
      data: null,
    });

    try {
      if (useMockData) {
        setPublicProfileModal({
          visible: true,
          loading: false,
          error: '',
          data: {
            id: String(userId),
            name: fallbackName,
            role: 'passenger',
            profileSettings: DEFAULT_PROFILE_SETTINGS,
            driverRatingAvg: null,
            driverRatingCount: 0,
            driverTrustScore: null,
          },
        });
        return;
      }

      const payload = await apiFetch(`/auth/users/${userId}/public`);
      const resolvedUser = payload?.user || null;
      const resolvedName = resolvedUser?.name;
      const safeName = resolvedName && !['Utente', 'User'].includes(resolvedName) ? resolvedName : fallbackName;
      setPublicProfileModal({
        visible: true,
        loading: false,
        error: '',
        data: resolvedUser ? { ...resolvedUser, name: safeName } : null,
      });
    } catch (error) {
      setPublicProfileModal({
        visible: true,
        loading: false,
        error: error.message || localize('Impossibile caricare il profilo pubblico.', 'Unable to load public profile.'),
        data: null,
      });
    }
  }, [apiFetch, useMockData]);

  const handleOpenPublicProfileFromBooking = useCallback((userId, fallbackName = localize('Utente', 'User')) => {
    setBookingModalVisible(false);
    setTimeout(() => {
      handleOpenPublicProfile(userId, fallbackName);
    }, 0);
  }, [handleOpenPublicProfile]);

  const handleOpenChatNotification = useCallback((notification) => {
    if (!notification?.bookingId && !notification?.rideId) {
      return;
    }

    const nextBooking = notification.bookingId
      ? chatBookings.find(item => String(item.id) === String(notification.bookingId))
        || bookings.find(item => String(item.id) === String(notification.bookingId))
      : null;
    const rideIdFromBooking = nextBooking?.rideId || null;
    setChatTarget({
      bookingId: notification.bookingId || nextBooking?.id || null,
      rideId: notification.rideId || rideIdFromBooking || null,
    });
    setChatStatusFilter('all');
    const shouldOpenPrivateChat = Boolean(notification?.bookingId)
      && String(notification?.type || '').toLowerCase() !== 'announcement';
    if (!shouldOpenPrivateChat) {
      setChatClosePrivateSignal(prev => prev + 1);
    } else {
      setChatOpenPrivateSignal(prev => prev + 1);
    }
    setActiveTab('chat');
    setChatNotificationsVisible(false);
  }, [bookings, chatBookings]);

  const handleDriverSpecialRequestDecision = async ({ bookingId, decision, reason = '' }) => {
    if (!bookingId || !decision) {
      return;
    }

    if (useMockData) {
      setActionMessage(localize('Decisione richiesta speciale salvata (demo).', 'Special request decision saved (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per gestire richieste speciali.', 'Complete profile verification to manage special requests.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      await apiFetch(`/bookings/${bookingId}/special-request/driver-decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reason,
        }),
      });
      setActionMessage(localize('Decisione richiesta speciale applicata.', 'Special request decision applied.'));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile aggiornare la richiesta speciale.', 'Unable to update special request.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handlePassengerSpecialRequestResponse = async ({ bookingId, accept }) => {
    if (!bookingId || typeof accept !== 'boolean') {
      return;
    }

    if (useMockData) {
      setActionMessage(localize('Risposta al supplemento registrata (demo).', 'Surcharge response recorded (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per rispondere al supplemento.', 'Complete profile verification to answer surcharge.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      await apiFetch(`/bookings/${bookingId}/special-request/passenger-response`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      });
      setActionMessage(accept
        ? localize('Supplemento accettato.', 'Surcharge accepted.')
        : localize('Supplemento rifiutato.', 'Surcharge rejected.'));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile inviare la risposta al supplemento.', 'Unable to send surcharge response.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handlePassengerSpecialRequestPayment = async ({ bookingId, paymentMethod = 'card' }) => {
    if (!bookingId) {
      return;
    }

    if (useMockData) {
      setActionMessage(localize('Pagamento completato (demo).', 'Payment completed (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per completare il pagamento.', 'Complete profile verification to complete payment.'));
      return;
    }

    const bookingHint = bookings.find(item => String(item.id || item.bookingId) === String(bookingId))
      || chatBookings.find(item => String(item.id || item.bookingId) === String(bookingId))
      || null;

    const rideId = bookingHint?.rideId;
    const seats = Number(bookingHint?.seats || 1);
    const luggage = Number(bookingHint?.luggage || 0);
    const specialRequest = String(bookingHint?.specialRequestText || bookingHint?.specialRequest?.text || '').trim();
    const amount = Number(bookingHint?.priceValue || 0);

    if (!rideId) {
      setChatError(localize('RideId non disponibile per il pagamento.', 'RideId unavailable for payment.'));
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setChatError(localize('Importo pagamento non valido.', 'Invalid payment amount.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      setActionMessage(localize('Autorizzazione pagamento mock in corso...', 'Mock payment authorization in progress...'));
      await processMockCheckout({
        rideId: String(rideId),
        seats,
        luggage,
        specialRequest,
        amount,
        paymentMethod,
      });

      await apiFetch(`/bookings/${bookingId}/special-request/pay`, {
        method: 'POST',
        body: JSON.stringify({ paymentMethod, amount }),
      });

      setActionMessage(localize('Pagamento completato. Prenotazione confermata.', 'Payment completed. Booking confirmed.'));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile completare il pagamento.', 'Unable to complete payment.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handlePaySpecialRequestFromHome = useCallback(async (bookingId) => {
    if (!bookingId) {
      return;
    }

    const bookingHint = bookings.find(item => String(item.id || item.bookingId) === String(bookingId))
      || chatBookings.find(item => String(item.id || item.bookingId) === String(bookingId))
      || null;
    const specialStatus = String(bookingHint?.specialRequestStatus || '').toLowerCase();

    if (specialStatus === 'accepted') {
      await handlePassengerSpecialRequestPayment({ bookingId, paymentMethod: 'card' });
      return;
    }

    await handlePassengerSpecialRequestResponse({ bookingId, accept: true });
  }, [bookings, chatBookings, handlePassengerSpecialRequestPayment, handlePassengerSpecialRequestResponse]);

  const updateBookingCollections = useCallback((bookingId, updater) => {
    if (!bookingId || typeof updater !== 'function') {
      return;
    }

    const applyUpdater = items => items.map(item => (
      String(item.id) === String(bookingId) ? updater(item) : item
    ));

    setBookings(prev => applyUpdater(prev));
    setChatBookings(prev => applyUpdater(prev));
  }, []);

  const handleCreateAdditionalRequest = async ({ bookingId, summary }) => {
    const normalizedSummary = String(summary || '').trim();
    if (!bookingId || !normalizedSummary) {
      return;
    }

    if (useMockData) {
      const now = new Date().toISOString();
      const requestId = `additional-request-demo-${Date.now()}`;
      updateBookingCollections(bookingId, (booking) => {
        const nextRequests = [
          ...(Array.isArray(booking.additionalRequests) ? booking.additionalRequests : []),
          {
            id: requestId,
            passengerSummary: normalizedSummary,
            driverSummary: '',
            surchargeAmount: 0,
            status: 'submitted',
            createdAt: now,
            proposedAt: null,
            passengerDecisionAt: null,
            paidAt: null,
          },
        ];

        return {
          ...booking,
          additionalRequests: nextRequests,
          additionalRequestTotals: computeAdditionalRequestTotals(nextRequests),
        };
      });
      setChatMessages(prev => [
        ...prev,
        {
          id: `msg-additional-request-${Date.now()}`,
          sender: { _id: user?._id || user?.id || 'demo-passenger', name: user?.name || localize('Passeggero demo', 'Demo passenger') },
          booking: bookingId,
          type: 'additional_request_submitted',
          text: localize(`Nuova richiesta extra: ${normalizedSummary}`, `New extra request: ${normalizedSummary}`),
          metadata: {
            bookingId,
            additionalRequestId: requestId,
            passengerSummary: normalizedSummary,
            status: 'submitted',
          },
          timestamp: now,
        },
      ]);
      setActionMessage(localize('Richiesta extra inviata al driver (demo).', 'Extra request sent to driver (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per inviare richieste extra.', 'Complete profile verification to send extra requests.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      const payload = await apiFetch(`/bookings/${bookingId}/additional-requests`, {
        method: 'POST',
        body: JSON.stringify({ summary: normalizedSummary }),
      });
      setActionMessage(payload?.message || localize('Richiesta extra inviata al driver.', 'Extra request sent to driver.'));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile inviare la richiesta extra.', 'Unable to send extra request.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handleDriverAdditionalRequestProposal = async ({ bookingId, requestId, summary, surchargeAmount }) => {
    const normalizedSummary = String(summary || '').trim();
    const parsedSurcharge = Number(surchargeAmount || 0);
    if (!bookingId || !requestId || !normalizedSummary || !Number.isFinite(parsedSurcharge) || parsedSurcharge <= 0) {
      return;
    }

    if (useMockData) {
      const now = new Date().toISOString();
      updateBookingCollections(bookingId, (booking) => {
        const nextRequests = (Array.isArray(booking.additionalRequests) ? booking.additionalRequests : []).map((item) => {
          if (String(item.id) !== String(requestId)) {
            return item;
          }

          return {
            ...item,
            driverSummary: normalizedSummary,
            surchargeAmount: parsedSurcharge,
            status: 'surcharge_proposed',
            proposedAt: now,
          };
        });

        return {
          ...booking,
          additionalRequests: nextRequests,
          additionalRequestTotals: computeAdditionalRequestTotals(nextRequests),
        };
      });
      setActionMessage(localize('Proposta supplemento inviata (demo).', 'Surcharge proposal sent (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per proporre supplementi.', 'Complete profile verification to propose surcharges.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      const payload = await apiFetch(`/bookings/${bookingId}/additional-requests/${requestId}/proposal`, {
        method: 'POST',
        body: JSON.stringify({
          summary: normalizedSummary,
          surchargeAmount: parsedSurcharge,
        }),
      });
      setActionMessage(payload?.message || localize('Proposta inviata al passeggero.', 'Proposal sent to passenger.'));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile inviare la proposta di supplemento.', 'Unable to send surcharge proposal.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handlePassengerAdditionalRequestResponse = async ({ bookingId, requestId, accept }) => {
    if (!bookingId || !requestId || typeof accept !== 'boolean') {
      return;
    }

    if (useMockData) {
      const now = new Date().toISOString();
      updateBookingCollections(bookingId, (booking) => {
        const nextRequests = (Array.isArray(booking.additionalRequests) ? booking.additionalRequests : []).map((item) => {
          if (String(item.id) !== String(requestId)) {
            return item;
          }

          return {
            ...item,
            status: accept ? 'accepted' : 'rejected',
            passengerDecisionAt: now,
          };
        });

        return {
          ...booking,
          additionalRequests: nextRequests,
          additionalRequestTotals: computeAdditionalRequestTotals(nextRequests),
        };
      });
      setActionMessage(accept
        ? localize('Supplemento accettato (demo).', 'Surcharge accepted (demo).')
        : localize('Supplemento rifiutato (demo).', 'Surcharge rejected (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per rispondere ai supplementi.', 'Complete profile verification to answer surcharge requests.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      const payload = await apiFetch(`/bookings/${bookingId}/additional-requests/${requestId}/passenger-response`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      });
      setActionMessage(payload?.message || (accept
        ? localize('Supplemento accettato.', 'Surcharge accepted.')
        : localize('Supplemento rifiutato.', 'Surcharge rejected.')));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile inviare la risposta al supplemento.', 'Unable to submit surcharge response.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handlePayAcceptedAdditionalRequests = async ({ bookingId }) => {
    if (!bookingId) {
      return;
    }

    if (useMockData) {
      const now = new Date().toISOString();
      updateBookingCollections(bookingId, (booking) => {
        const nextRequests = (Array.isArray(booking.additionalRequests) ? booking.additionalRequests : []).map((item) => (
          item.status === 'accepted'
            ? { ...item, status: 'paid', paidAt: now }
            : item
        ));

        return {
          ...booking,
          additionalRequests: nextRequests,
          additionalRequestTotals: computeAdditionalRequestTotals(nextRequests),
        };
      });
      setActionMessage(localize('Pagamento supplementi completato (demo).', 'Surcharge payment completed (demo).'));
      return;
    }

    if (authToken && !isVerified) {
      setChatError(localize('Completa la verifica del profilo per procedere al pagamento.', 'Complete profile verification to proceed with payment.'));
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      const payload = await apiFetch(`/bookings/${bookingId}/additional-requests/pay`, {
        method: 'POST',
      });
      setActionMessage(payload?.message || localize('Pagamento supplementi completato.', 'Surcharge payment completed.'));
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || localize('Impossibile completare il pagamento dei supplementi.', 'Unable to complete surcharge payment.'));
    } finally {
      setChatActionLoading(false);
    }
  };

  const handleSaveProfileSettings = useCallback(async nextSettings => {
    const normalized = normalizeProfileSettings(nextSettings);
    const historyEntry = {
      id: `profile-${Date.now()}`,
      updatedAt: new Date().toISOString(),
      bio: normalized.bio,
      musicGenres: normalized.musicGenres,
      talkativeness: normalized.talkativeness,
      petsAllowed: normalized.petsAllowed,
      studyPathType: normalized.studyPathType,
      studyCourseName: normalized.studyCourseName,
    };
    const nextHistory = [historyEntry, ...profileHistory];

    setProfileSettings(normalized);
    setProfileHistory(nextHistory);
    setUser(prev => ({
      ...prev,
      bio: normalized.bio,
      preferences: buildPreferenceChips(normalized),
    }));

    if (!useMockData) {
      try {
        await apiFetch('/auth/me/profile-settings', {
          method: 'PATCH',
          body: JSON.stringify(normalized),
        });
      } catch (error) {
        showDialog(localize('Avviso', 'Notice'), error.message || localize('Profilo salvato solo in locale.', 'Profile saved locally only.'));
      }
    }

    await storage.setItem(PROFILE_SETTINGS_KEY, JSON.stringify(normalized));
    await storage.setItem(PROFILE_HISTORY_KEY, JSON.stringify(nextHistory));
  }, [apiFetch, profileHistory, useMockData]);

  const handleRedeemReward = useCallback(async reward => {
    const pointsRequired = getRewardPoints(reward);
    const currentBalance = Number(rewards?.balance || 0);

    if (!Number.isFinite(pointsRequired) || pointsRequired > currentBalance) {
      return;
    }

    const warningText = localize(
      'Sei sicuro? Il premio è valido solo 3 minuti dal momento del riscatto.',
      'Are you sure? The reward is valid for only 3 minutes from redemption.'
    );

    const confirmed = await (async () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm(warningText);
      }

      return new Promise(resolve => {
        Alert.alert(
          localize('Conferma riscatto', 'Confirm redemption'),
          warningText,
          [
            { text: localize('Annulla', 'Cancel'), style: 'cancel', onPress: () => resolve(false) },
            { text: localize('Conferma', 'Confirm'), onPress: () => resolve(true) },
          ],
          {
            cancelable: true,
            onDismiss: () => resolve(false),
          }
        );
      });
    })();

    if (!confirmed) {
      return;
    }

    if (useMockData) {
      setRewards(prev => {
        const prevBalance = Number(prev?.balance || 0);
        return {
          ...prev,
          balance: Math.max(prevBalance - pointsRequired, 0),
        };
      });
      setActiveRewardRedemptions(prev => [
        ...prev,
        {
          id: `redeem-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          rewardId: reward.id,
          title: reward.title,
          code: String(Math.floor(Math.random() * 90) + 10),
          expiresAt: Date.now() + 3 * 60 * 1000,
        },
      ]);
      setRewardExpiredNotice(false);
      setActionMessage(localize('Premio riscattato (modalità demo).', 'Reward redeemed (demo mode).'));
      return;
    }

    try {
      const payload = await apiFetch('/rewards/redeem', {
        method: 'POST',
        body: JSON.stringify({ rewardId: reward.id || reward.idPremio }),
      });

      setRewards(prev => {
        const merged = mergeRewardsState(prev, payload);
        const nextHistory = payload?.transaction
          ? [normalizeRewardHistoryItem(payload.transaction), ...(merged?.history || [])]
          : (merged?.history || []);

        return {
          ...merged,
          history: nextHistory.slice(0, 200),
        };
      });

      setActiveRewardRedemptions(prev => [
        ...prev,
        {
          id: `redeem-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          rewardId: reward.id,
          title: reward.title,
          code: String(Math.floor(Math.random() * 90) + 10),
          expiresAt: Date.now() + 3 * 60 * 1000,
        },
      ]);
      setRewardExpiredNotice(false);
      setActionMessage(payload?.message || localize('Premio riscattato con successo.', 'Reward redeemed successfully.'));
    } catch (error) {
      setActionMessage(`${localize('Errore riscatto', 'Redemption error')}: ${error.message || localize('operazione non riuscita', 'operation failed')}`);
    }
  }, [apiFetch, rewards, useMockData]);

  const handleClaimTierBonus = useCallback(async tierKey => {
    if (!tierKey) {
      throw new Error(localize('Tier non valido', 'Invalid tier'));
    }

    if (useMockData) {
      const tier = deriveTierProgress(rewards?.tierProgress || {}).tiers.find(item => item.key === tierKey);
      const claimedBonus = Number(tier?.bonusPoints || 0);

      setRewards(prev => {
        const currentProgress = deriveTierProgress(prev?.tierProgress || {});
        const updatedTiers = currentProgress.tiers.map(tier => {
          if (tier.key !== tierKey) {
            return tier;
          }

          return {
            ...tier,
            achieved: true,
            claimed: true,
            claimable: false,
            remainingPoints: 0,
          };
        });

        const nextProgress = deriveTierProgress({
          ...currentProgress,
          totalAccumulatedPoints: currentProgress.totalAccumulatedPoints + claimedBonus,
          tiers: updatedTiers,
        });

        return {
          ...prev,
          balance: Number(prev?.balance || 0) + claimedBonus,
          status: nextProgress.currentTier,
          tierProgress: nextProgress,
        };
      });

      setActionMessage(localize(
        `Bonus tier riscattato (+${claimedBonus} pt, modalità demo).`,
        `Tier bonus redeemed (+${claimedBonus} pt, demo mode).`
      ));
      return { message: localize('Bonus tier riscattato', 'Tier bonus redeemed') };
    }

    const payload = await apiFetch('/rewards/tier-bonus/redeem', {
      method: 'POST',
      body: JSON.stringify({ tier: tierKey }),
    });

    setRewards(prev => mergeRewardsState(prev, payload));
    setActionMessage(payload?.message || localize('Bonus tier riscattato con successo.', 'Tier bonus redeemed successfully.'));
    return payload;
  }, [apiFetch, rewards, useMockData]);

  useEffect(() => {
    if (!activeRewardRedemptions.length) {
      return undefined;
    }

    const interval = setInterval(() => {
      const now = Date.now();
      setActiveRewardRedemptions(prev => {
        const remaining = prev.filter(item => item.expiresAt > now);
        if (remaining.length < prev.length) {
          setRewardExpiredNotice(true);
        }
        return remaining;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activeRewardRedemptions.length]);

  const identityStatus = useMemo(
    () => user?.verification?.identityStatus || user?.identityStatus || 'unverified',
    [user]
  );
  const isVerified = useMockData ? true : identityStatus === 'verified';
  const isDriver = user?.role === 'driver';
  const canOfferRide = useMockData ? true : Boolean(authToken) && isDriver && isVerified;
  const limitedAccess = useMockData ? false : Boolean(authToken) && !isVerified;

  const currentUserId = resolveEntityId(user?._id || user?.id);
  const unreadByBookingId = useMemo(() => {
    return chatNotifications.reduce((acc, item) => {
      if (!item?.bookingId) {
        return acc;
      }
      const key = String(item.bookingId);
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
  }, [chatNotifications]);
  const unreadByRideId = useMemo(() => {
    return chatNotifications.reduce((acc, item) => {
      if (!item?.rideId) {
        return acc;
      }
      const key = String(item.rideId);
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
  }, [chatNotifications]);

  const chatThreads = useMemo(() => {
    const latestNotificationByRide = chatNotifications.reduce((acc, item) => {
      if (!item?.rideId) {
        return acc;
      }
      const key = String(item.rideId);
      const timestamp = new Date(item.timestamp || 0).getTime();
      if (!Number.isFinite(timestamp)) {
        return acc;
      }
      acc[key] = Math.max(acc[key] || 0, timestamp);
      return acc;
    }, {});

    const ridesById = rides.reduce((acc, rideItem) => {
      acc[String(rideItem.id)] = rideItem;
      return acc;
    }, {});
    const threadMap = {};

    rides
      .filter((rideItem) => {
        const rideDriverId = resolveEntityId(rideItem.driverId);
        return currentUserId && String(rideDriverId) === String(currentUserId);
      })
      .forEach((rideItem) => {
        const rideKey = String(rideItem.id);
        threadMap[rideKey] = {
          rideId: rideItem.id,
          from: rideItem.from,
          to: rideItem.to,
          date: rideItem.date,
          time: rideItem.time,
          status: rideItem.status || 'scheduled',
          driverName: rideItem.driver || user?.name || localize('Autista', 'Driver'),
          driverId: resolveEntityId(rideItem.driverId),
          myRole: 'driver',
          participants: [],
          privateBookings: [],
          rawDate: rideItem.rawDate,
        };
      });

    chatBookings.forEach((bookingItem) => {
      const rideKey = String(bookingItem.rideId || '');
      if (!rideKey) {
        return;
      }

      if (!threadMap[rideKey]) {
        const rideSnapshot = ridesById[rideKey];
        const bookingDriverId = resolveEntityId(bookingItem.driverId);
        const isDriver = currentUserId && bookingDriverId && String(bookingDriverId) === String(currentUserId);
        threadMap[rideKey] = {
          rideId: bookingItem.rideId,
          from: bookingItem.from || rideSnapshot?.from || 'Partenza',
          to: bookingItem.to || rideSnapshot?.to || 'Destinazione',
          date: bookingItem.date || rideSnapshot?.date || '',
          time: bookingItem.time || rideSnapshot?.time || '',
          status: bookingItem.rideStatus || bookingItem.status || rideSnapshot?.status || 'scheduled',
          driverName: bookingItem.driver || rideSnapshot?.driver || localize('Autista', 'Driver'),
          driverId: bookingDriverId || resolveEntityId(rideSnapshot?.driverId),
          myRole: isDriver ? 'driver' : 'passenger',
          participants: [],
          privateBookings: [],
          rawDate: bookingItem.rawDate || rideSnapshot?.rawDate,
        };
      }

      threadMap[rideKey].privateBookings.push(bookingItem);
      if (bookingItem.passengerName) {
        threadMap[rideKey].participants.push({
          bookingId: bookingItem.id,
          name: bookingItem.passengerName,
          passengerId: resolveEntityId(bookingItem.passengerId),
        });
      }
    });

    const normalizedThreads = Object.values(threadMap).map((thread) => {
      const currentStatus = String(thread.status || '').toLowerCase();
      if (currentStatus === 'in_progress' || isCompletedTripStatus(currentStatus)) {
        return thread;
      }

      const privateBookings = Array.isArray(thread.privateBookings) ? thread.privateBookings : [];
      const hasActivePendingSpecialRequests = privateBookings.some((item) => {
        const bookingStatus = String(item?.status || '').toLowerCase();
        if (!isPendingTripStatus(bookingStatus)) {
          return false;
        }
        const rideStatus = String(item?.rideStatus || item?.ride?.status || '').toLowerCase();
        const rawDate = item?.rawDate || item?.time || null;
        return !isTripConcludedForRequests({ rideStatus, rawDate });
      });
      const bookingStatuses = privateBookings.map(item => String(item.status || '').toLowerCase());

      if (hasActivePendingSpecialRequests && thread.myRole !== 'driver') {
        return { ...thread, status: 'pending_special_request' };
      }

      if (bookingStatuses.some(item => item === 'in_progress')) {
        return { ...thread, status: 'in_progress' };
      }

      if (bookingStatuses.some(item => isCompletedTripStatus(item))) {
        return { ...thread, status: 'completed' };
      }

      if (bookingStatuses.some(item => isConfirmedTripStatus(item))) {
        return { ...thread, status: thread.myRole === 'driver' ? 'scheduled' : 'confirmed' };
      }

      return thread;
    });

    return normalizedThreads.sort((left, right) => {
      const leftNotif = Number(latestNotificationByRide[String(left.rideId)] || 0);
      const rightNotif = Number(latestNotificationByRide[String(right.rideId)] || 0);
      if (rightNotif !== leftNotif) {
        return rightNotif - leftNotif;
      }
      return new Date(right.rawDate || 0).getTime() - new Date(left.rawDate || 0).getTime();
    });
  }, [chatBookings, chatNotifications, currentUserId, rides, user?.name]);

  const filteredChatThreads = useMemo(() => {
    if (chatStatusFilter === 'all') {
      return chatThreads;
    }

    return chatThreads.filter((thread) => {
      const status = String(thread.status || '').toLowerCase();
      if (chatStatusFilter === 'pending') {
        return isPendingTripStatus(status);
      }
      if (chatStatusFilter === 'confirmed') {
        return isConfirmedTripStatus(status);
      }
      if (chatStatusFilter === 'in_progress') {
        return status === 'in_progress';
      }
      if (chatStatusFilter === 'completed') {
        return isCompletedTripStatus(status);
      }
      return true;
    });
  }, [chatStatusFilter, chatThreads]);

  const isActiveRideVisible = useMemo(() => {
    if (!chatTarget?.rideId) {
      return false;
    }
    return filteredChatThreads.some(item => String(item.rideId) === String(chatTarget.rideId));
  }, [chatTarget?.rideId, filteredChatThreads]);

  useEffect(() => {
    if (chatTarget?.rideId && !isActiveRideVisible) {
      setChatTarget(null);
      setChatPrivateModeOpen(false);
    }
  }, [chatTarget?.rideId, isActiveRideVisible]);

  const activeChatBooking = useMemo(() => {
    if (!isActiveRideVisible) {
      return null;
    }

    if (chatTarget?.bookingId) {
      return chatBookings.find(booking => String(booking.id) === String(chatTarget.bookingId))
        || bookings.find(booking => String(booking.id) === String(chatTarget.bookingId))
        || null;
    }

    if (!chatTarget?.rideId) {
      return null;
    }

    const firstForRide = chatBookings.find(booking => String(booking.rideId) === String(chatTarget.rideId));
    return firstForRide || null;
  }, [bookings, chatBookings, chatTarget, isActiveRideVisible]);

  const activeChatThread = useMemo(() => {
    if (!chatTarget?.rideId || !isActiveRideVisible) {
      return null;
    }
    return filteredChatThreads.find(item => String(item.rideId) === String(chatTarget.rideId)) || null;
  }, [chatTarget?.rideId, filteredChatThreads, isActiveRideVisible]);

  const reportChatContext = useMemo(() => {
    const bookingId = chatTarget?.bookingId || null;
    const rideId = chatTarget?.rideId || null;
    const routeLabel = activeChatThread
      ? `${activeChatThread.from} → ${activeChatThread.to}`
      : '';
    const privateAvailable = Boolean(bookingId);
    const announcementsAvailable = Boolean(rideId);
    const defaultContextType = chatPrivateModeOpen && privateAvailable
      ? 'booking'
      : (announcementsAvailable ? 'ride_announcements' : (privateAvailable ? 'booking' : null));

    return {
      bookingId,
      rideId,
      routeLabel,
      privateAvailable,
      announcementsAvailable,
      defaultContextType,
      hasAnyContext: privateAvailable || announcementsAvailable,
    };
  }, [activeChatThread, chatPrivateModeOpen, chatTarget?.bookingId, chatTarget?.rideId]);

  useEffect(() => {
    if (activeTab !== 'report') {
      return;
    }

    setReportForm((prev) => {
      const defaultContextType = reportChatContext.defaultContextType || 'booking';
      if (prev.chatContextType === defaultContextType) {
        return prev;
      }
      return {
        ...prev,
        chatContextType: defaultContextType,
      };
    });
  }, [activeTab, reportChatContext.defaultContextType]);

  useEffect(() => {
    if (reportChatContext.hasAnyContext) {
      return;
    }

    setReportForm((prev) => {
      if (!prev.includeChatMessages && !prev.chatDisclosureAccepted) {
        return prev;
      }
      return {
        ...prev,
        includeChatMessages: false,
        chatDisclosureAccepted: false,
      };
    });
  }, [reportChatContext.hasAnyContext]);

  const handleChangeChatTarget = useCallback((nextTarget) => {
    if (!nextTarget) {
      setChatTarget(null);
      setChatPrivateModeOpen(false);
      return;
    }

    const candidateRideId = nextTarget.rideId || chatTarget?.rideId || null;
    let candidateBookingId = nextTarget.bookingId || null;

    if (!candidateBookingId && candidateRideId) {
      const matchingBookings = chatBookings.filter(item => String(item.rideId) === String(candidateRideId));
      const preferred = matchingBookings.find(item => {
        const passengerId = resolveEntityId(item.passengerId);
        return currentUserId && passengerId && String(passengerId) === String(currentUserId);
      }) || matchingBookings[0];
      candidateBookingId = preferred?.id || null;
    }

    const resolvedRideId = candidateRideId
      || (candidateBookingId
        ? chatBookings.find(item => String(item.id) === String(candidateBookingId))?.rideId || null
        : null);

    setChatTarget({
      rideId: resolvedRideId || null,
      bookingId: candidateBookingId || null,
    });
  }, [chatBookings, chatTarget?.rideId, currentUserId]);

  const profileUser = useMemo(() => ({
    ...user,
    bio: profileSettings.bio,
    preferences: buildPreferenceChips(profileSettings),
  }), [profileSettings, user]);
  const quickMenuItems = useMemo(
    () => menuItems.filter(item => (
      item.id !== 'driver-verification'
      || String(user?.role || '').toLowerCase() !== 'driver'
    )),
    [user?.role]
  );
  const handleToggleLanguage = useCallback(async () => {
    const nextLanguage = language === 'it' ? 'en' : 'it';
    setAppLanguage(nextLanguage);
    setLanguage(nextLanguage);
    setIsBurgerMenuOpen(false);
    if (useMockData) {
      setRewards({
        balance: Number(mockRewards?.balance || 0),
        status: mockRewards?.status || 'Bronze',
        historyLink: localize('Vedi storico', 'View history'),
        items: normalizeRewardItems(mockRewards?.items),
        history: normalizeRewardHistoryItems(mockRewards?.history),
        tierProgress: deriveTierProgress({
          totalAccumulatedPoints: Number(mockRewards?.balance || 0),
          currentTier: mockRewards?.status || 'Bronzo',
        }),
      });
    } else {
      syncRewards();
    }
    try {
      await storage.setItem(LANGUAGE_KEY, nextLanguage);
    } catch (_error) {
      // Ignore storage write failures: in-memory state already changed.
    }
  }, [language, syncRewards, useMockData]);

  if (!authReady) {
    return (
      <SafeAreaView style={[styles.safe, styles.centered]}>
        <ActivityIndicator color="#0a8f4b" />
        <Text style={styles.subtleText}>{localize('Verifica sessione in corso...', 'Checking session...')}</Text>
      </SafeAreaView>
    );
  }

  if (!authToken) {
    return (
      <AuthScreen
        onOAuthLogin={handleOAuthLogin}
        onDemoLogin={handleDemoLogin}
        loading={authLoading}
        error={authError}
      />
    );
  }

  if (!termsReady) {
    return (
      <SafeAreaView style={[styles.safe, styles.centered]}>
        <ActivityIndicator color="#0a8f4b" />
        <Text style={styles.subtleText}>
          {localize('Caricamento termini e condizioni...', 'Loading terms and conditions...')}
        </Text>
      </SafeAreaView>
    );
  }

  if (!termsAccepted) {
    return (
      <TermsAndConditionsScreen
        onAccept={handleAcceptTerms}
        submitting={termsSubmitting}
        content={localize(TERMS_AND_CONDITIONS_TEXT_IT, TERMS_AND_CONDITIONS_TEXT_EN)}
      />
    );
  }

  const selectedRideDriverId = selectedRide?.driverId?._id || selectedRide?.driverId;
  const selectedDriverSummary = selectedRideDriverId ? driverReviewsSummary[selectedRideDriverId] : null;
  const bookingSeatsCount = Number.parseInt(bookingRequest.seats, 10);
  const bookingLuggageCount = Number.parseInt(bookingRequest.luggage, 10);
  const safeBookingSeatsCount = Number.isInteger(bookingSeatsCount) && bookingSeatsCount > 0 ? bookingSeatsCount : 1;
  const safeBookingLuggageCount = Number.isInteger(bookingLuggageCount) && bookingLuggageCount >= 0 ? bookingLuggageCount : 0;
  const selectedRideUnitPrice = Number(selectedRide?.priceValue || 0);
  const estimatedBookingTotal = selectedRideUnitPrice
    ? (selectedRideUnitPrice * safeBookingSeatsCount) + (safeBookingLuggageCount * DEFAULT_LUGGAGE_SURCHARGE_EUR)
    : null;

  const restrictedTabs = [];
  const handleNavigateFromMenu = targetTab => {
    const isRestricted = limitedAccess && restrictedTabs.includes(targetTab);
    setActiveTab(isRestricted ? 'profile' : targetTab);
    setIsBurgerMenuOpen(false);
  };

  const renderScreen = () => {
    if (limitedAccess && restrictedTabs.includes(activeTab)) {
      return (
        <RestrictedScreen
          onGoProfile={() => setActiveTab('profile')}
        />
      );
    }
    switch (activeTab) {
      case 'terms':
        return <TermsLibraryScreen />;
      case 'faq':
        return (
          <FaqScreen
            onGoSearch={() => setActiveTab('search')}
            onGoChat={() => setActiveTab('chat')}
            onOpenDriverVerification={() => {
              setIsBurgerMenuOpen(false);
              openDriverVerificationFlow();
            }}
          />
        );
      case 'search':
        return (
          <SearchScreen
            // SE ho cercato -> Mostra i risultati della ricerca
            // SE NON ho cercato -> Mostra i suggeriti FILTRATI (senza i miei)
            rides={searchHasRun ? searchResults : availableSuggestedRides} 
            
            quickRoutes={rides.slice(0, 2)} // Questo puoi lasciarlo o filtrarlo uguale
            formState={formState}
            onFormChange={(field, value, options = {}) => {
              setFormState(prev => {
                const next = { ...prev, [field]: value };

                if (field === 'from' || field === 'to') {
                  const placeKey = `${field}PlaceId`;
                  const selectedKey = `${field}Selected`;

                  if (options.fromAutocompleteSelection) {
                    next[placeKey] = options.placeId || '';
                    next[selectedKey] = Boolean(options.placeId);
                  } else {
                    next[placeKey] = '';
                    next[selectedKey] = false;
                  }
                }

                return next;
              });
            }}
            onFetchLocationSuggestions={handleFetchLocationSuggestions}
            onSearch={() => performSearchRides({ background: false })}
            onRequestNotification={handleRequestNotification}
            searchHasRun={searchHasRun}
            formStatus={formStatus}
            onSelectRide={handleSelectRide}
            onOpenRouteInMaps={handleOpenRouteInGoogleMaps}
            onOpenTripInMaps={handleOpenTripInGoogleMaps}
            onShowLuggageInfo={showLuggagePolicyInfo}
            onOpenPublicProfile={handleOpenPublicProfile}
            limitedAccess={limitedAccess}
          />
        );
      case 'rewards':
        return (
          <RewardsScreen
            rewards={rewards}
            onRedeemReward={handleRedeemReward}
            onClaimTierBonus={handleClaimTierBonus}
            activeRewardRedemptions={activeRewardRedemptions}
            rewardExpiredNotice={rewardExpiredNotice}
          />
        );
      case 'chat':
        return (
          <ChatScreen
            messages={chatMessages}
            announcements={chatAnnouncements}
            loading={chatLoading}
            announcementsLoading={chatAnnouncementsLoading}
            error={chatError}
            announcementsError={chatAnnouncementsError}
            onRefresh={fetchChatMessages}
            onRefreshAnnouncements={fetchRideAnnouncements}
            onSend={handleSendChatMessage}
            onSendAnnouncement={handleSendAnnouncement}
            inputValue={chatInput}
            onChangeInput={setChatInput}
            announcementInput={chatAnnouncementInput}
            onChangeAnnouncementInput={setChatAnnouncementInput}
            routeLabel={
              activeChatThread
                ? `${activeChatThread.from} → ${activeChatThread.to}`
                : localize('Chat prenotazione', 'Booking chat')
            }
            driverLabel={activeChatThread?.driverName || activeChatBooking?.driver || localize('Autista', 'Driver')}
            bookingStatus={
              activeChatThread
                ? getStatusProps(activeChatThread.status)
                : null
            }
            availableBookings={chatBookings}
            availableThreads={filteredChatThreads}
            onChangeTarget={handleChangeChatTarget}
            activeBookingId={chatTarget?.bookingId}
            activeRideId={chatTarget?.rideId}
            activeBooking={activeChatBooking}
            activeThread={activeChatThread}
            onStartRide={handleStartRide}
            onCompleteRide={handleCompleteRide}
            rideLifecycleLoading={rideLifecycleLoading}
            onDriverSpecialRequestDecision={handleDriverSpecialRequestDecision}
            onPassengerSpecialRequestPayment={handlePassengerSpecialRequestPayment}
            actionLoading={chatActionLoading}
            notifications={chatNotifications}
            notificationsLoading={chatNotificationsLoading}
            notificationsVisible={chatNotificationsVisible}
            onToggleNotifications={() => {
              setChatNotificationsVisible(prev => !prev);
              fetchChatNotifications({ silent: true });
            }}
            onRefreshSpecialRequests={() => {
              fetchChatNotifications({ silent: true });
              fetchChatBookings({ silent: true });
            }}
            onOpenNotification={handleOpenChatNotification}
            unreadByBookingId={unreadByBookingId}
            unreadByRideId={unreadByRideId}
            unreadCount={chatNotifications.length}
            chatStatusFilter={chatStatusFilter}
            onChangeChatStatusFilter={setChatStatusFilter}
            onOpenPublicProfile={handleOpenPublicProfile}
            openPrivateChatSignal={chatOpenPrivateSignal}
            closePrivateChatSignal={chatClosePrivateSignal}
            onPrivateChatVisibilityChange={({ visible }) => {
              setChatPrivateModeOpen(Boolean(visible));
            }}
            onSubmitMessageReport={handleSubmitMessageReportFromChat}
            user={user}
          />
        );
      case 'report':
        return (
          <ReportScreen
            reportForm={reportForm}
            reportChatContext={reportChatContext}
            onChangeField={(field, value) => {
              setReportForm(prev => ({ ...prev, [field]: value }));
              setReportFormStatus(prev => ({
                ...prev,
                error: '',
                success: '',
              }));
            }}
            onSubmitReport={handleSubmitReport}
            reportFormStatus={reportFormStatus}
            reports={reports}
            reportNotifications={reportNotifications}
            onPickAttachments={pickReportAttachments}
            onRemoveAttachment={removeReportAttachment}
          />
        );
      case 'feedback':
        return (
          <FeedbackScreen
            feedbackForm={feedbackForm}
            feedbackFormStatus={feedbackFormStatus}
            feedbackHistory={feedbackHistory}
            onChangeField={(field, value) => {
              setFeedbackForm(prev => ({ ...prev, [field]: value }));
              setFeedbackFormStatus(prev => ({
                ...prev,
                error: '',
                success: '',
              }));
            }}
            onSubmitFeedback={handleSubmitFeedback}
          />
        );
      case 'rewards-history':
        return (
          <RewardsHistoryScreen rewards={rewards} />
        );
      case 'profile':
        return (
          <ProfileScreen
            user={profileUser}
            onLogout={handleLogout}
            onOpenDriverVerification={openDriverVerificationFlow}
            profileSettings={profileSettings}
            onSaveProfileSettings={handleSaveProfileSettings}
            driverVerification={driverVerification}
          />
        );
      default:
        return (
          <HomeScreen
            user={user}
            todayTrips={myTodayTrips}
            nextTrips={filteredTrips}
            rideRequests={bookings}
            canOfferRide={canOfferRide}
            tripStatusFilter={tripStatusFilter}
            onChangeTripStatusFilter={setTripStatusFilter}
            onProposeRide={handleProposeRide}
            onSelectRide={handleViewTripDetails}
            onEditRide={handleEditRide}
            onDeleteRide={handleDeleteRide}
            onOpenTripInMaps={handleOpenTripInGoogleMaps}
            onStartRide={handleStartRide}
            onCompleteRide={handleCompleteRide}
            rideLifecycleLoading={rideLifecycleLoading}
            onOpenPublicProfile={handleOpenPublicProfile}
            onNavigateToSearch={() => setActiveTab('search')}
            tripsToPay={tripsToPay}
            onPaySpecialRequest={handlePaySpecialRequestFromHome}
            tripsToReview={tripsToReview}
            dataLoading={dataLoading}
            dataError={dataError}
            actionMessage={actionMessage}
            limitedAccess={limitedAccess}
            missingReviewReminder={missingReviewReminder}
            pendingReviewTarget={pendingReviewTarget}
            reviewForm={reviewForm}
            onChangeReviewForm={(field, value) => setReviewForm(prev => ({ ...prev, [field]: value }))}
            onSubmitReview={handleSubmitReview}
            onOpenReviewCard={handleOpenReviewCard}
            onCloseReviewCard={() => setPendingReviewTarget(null)}
            reviewSubmissionStatus={reviewSubmissionStatus}
            moderationLabelResolver={deriveReviewModerationLabel}
          />
        );
    }
  };

  const topBlobTranslateY = ambientFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [-6, 8],
  });
  const topBlobTranslateX = ambientFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [-4, 6],
  });
  const bottomBlobTranslateY = ambientFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [8, -6],
  });
  const bottomBlobTranslateX = ambientFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [6, -5],
  });
  const midBlobScale = ambientPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.04],
  });
  const ambientDotOneOpacity = ambientPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.75],
  });
  const ambientDotTwoOpacity = ambientPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.5, 0.2],
  });
  const sparkleShift = ambientFloat.interpolate({
    inputRange: [0, 1],
    outputRange: [-2, 2],
  });

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View pointerEvents="none" style={styles.backgroundLayer}>
        <Animated.View
          style={[
            styles.backgroundBlob,
            styles.backgroundBlobTop,
            { transform: [{ translateY: topBlobTranslateY }, { translateX: topBlobTranslateX }] },
          ]}
        />
        <Animated.View
          style={[
            styles.backgroundBlob,
            styles.backgroundBlobMid,
            { transform: [{ scale: midBlobScale }] },
          ]}
        />
        <Animated.View
          style={[
            styles.backgroundBlob,
            styles.backgroundBlobBottom,
            { transform: [{ translateY: bottomBlobTranslateY }, { translateX: bottomBlobTranslateX }] },
          ]}
        />
        <Animated.View style={[styles.ambientDot, styles.ambientDotOne, { opacity: ambientDotOneOpacity }]} />
        <Animated.View style={[styles.ambientDot, styles.ambientDotTwo, { opacity: ambientDotTwoOpacity }]} />
      </View>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.brandBlock}
          onPress={() => setActiveTab('home')}
          activeOpacity={0.85}
        >
          <Image source={TRENTINGO_LOGO_MARK} style={styles.brandMarkImage} resizeMode="contain" />
          <View style={styles.brandTextWrap}>
            <Text style={styles.appName}>
              <Text style={styles.appNameGreen}>Trentin</Text>
              <Text style={styles.appNameBlue}>Go</Text>
            </Text>
            <Text style={styles.subtleText}>
              {localize('Condividi il viaggio, libera la città.', 'Share the ride, free the city.')}
            </Text>
            <Animated.View style={[styles.brandSpark, { transform: [{ translateY: sparkleShift }] }]} />
            <Animated.View style={[styles.brandSpark, styles.brandSparkAlt, { transform: [{ translateY: sparkleShift }] }]} />
          </View>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuButton} onPress={() => setIsBurgerMenuOpen(true)}>
          <AppIcon iconId="menu" size={20} />
        </TouchableOpacity>
      </View>

      <Modal visible={isBurgerMenuOpen} transparent animationType="fade" onRequestClose={() => setIsBurgerMenuOpen(false)}>
        <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={() => setIsBurgerMenuOpen(false)}>
          <TouchableOpacity style={styles.menuCard} activeOpacity={1} onPress={() => {}}>
            <Text style={styles.menuTitle}>{localize('Menu rapido', 'Quick menu')}</Text>
            {quickMenuItems.map(item => {
              const isActive = activeTab === item.id;
              const isRestricted = limitedAccess && restrictedTabs.includes(item.id);
              const isDeleteAction = item.id === 'delete-account';
              const isExportAction = item.id === 'export-data';
              const isLanguageAction = item.id === 'language-toggle';
              const isDriverVerificationAction = item.id === 'driver-verification';
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.menuItem,
                    isActive && styles.menuItemActive,
                    isRestricted && styles.menuItemDisabled,
                    isDeleteAction && styles.menuItemDanger,
                    isDriverVerificationAction && styles.menuItemGold,
                    isDeleteAction && accountDeleteLoading && styles.menuItemDisabled,
                    isExportAction && dataExportLoading && styles.menuItemDisabled,
                  ]}
                  onPress={() => {
                    if (isDeleteAction) {
                      handleDeleteAccount();
                      return;
                    }
                    if (isExportAction) {
                      handleExportData();
                      return;
                    }
                    if (isLanguageAction) {
                      handleToggleLanguage();
                      return;
                    }
                    if (isDriverVerificationAction) {
                      setIsBurgerMenuOpen(false);
                      openDriverVerificationFlow();
                      return;
                    }
                    handleNavigateFromMenu(item.id);
                  }}
                  disabled={
                    isRestricted
                    || (isDeleteAction && accountDeleteLoading)
                    || (isExportAction && dataExportLoading)
                  }
                >
                  <View
                    style={[
                      styles.menuItemIconWrap,
                      isActive && styles.menuItemIconWrapActive,
                      isDeleteAction && styles.menuItemIconWrapDanger,
                    ]}
                  >
                    <AppIcon
                      iconId={item.icon}
                      tone={isDeleteAction ? 'danger' : (isDriverVerificationAction ? 'gold' : (isActive ? 'active' : 'default'))}
                    />
                  </View>
                  <Text
                    style={[
                      styles.menuItemText,
                      isActive && styles.menuItemTextActive,
                      isDeleteAction && styles.menuItemTextDanger,
                      isDriverVerificationAction && styles.menuItemTextGold,
                    ]}
                  >
                    {isDeleteAction && accountDeleteLoading
                      ? localize('Cancellazione...', 'Deleting...')
                      : isExportAction && dataExportLoading
                        ? localize('Esportazione...', 'Exporting...')
                        : getMenuLabel(item.id, language)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={driverVerificationModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeDriverVerificationFlow}
      >
        <View style={styles.profileModalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>Diventa autista</Text>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={closeDriverVerificationFlow}
                disabled={driverVerificationSubmitting}
              >
                <Text style={styles.modalCloseText}>{localize('Chiudi', 'Close')}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
              <View style={styles.driverVerificationInfoBox}>
                <Text style={styles.driverVerificationInfoTitle}>Documenti necessari</Text>
                <Text style={styles.driverVerificationInfoText}>• Patente in corso di validita</Text>
                <Text style={styles.driverVerificationInfoText}>
                  • Documento attestante copertura RC Auto valida
                </Text>
                <Text style={styles.driverVerificationInfoText}>
                  • Formati consentiti: PDF, PNG, JPEG (max 5 MB)
                </Text>
              </View>

              {DRIVER_VERIFICATION_DENIED_STATUSES.has(driverVerification?.status) ? (
                <Text style={styles.driverVerificationDeniedText}>
                  {localize(
                    "I documenti inviati non sono validi o sufficienti. Riprova oppure contatta l'assistenza.",
                    'The uploaded documents are invalid or incomplete. Please try again or contact support.'
                  )}
                </Text>
              ) : null}

              <View style={styles.driverVerificationUploadCard}>
                <Text style={styles.formLabelDark}>Patente</Text>
                <TouchableOpacity
                  style={[styles.ctaButton, styles.driverVerificationPickButton]}
                  onPress={() => pickDriverVerificationFile('licenseDocument')}
                  disabled={driverVerificationSubmitting}
                >
                  <Text style={styles.ctaText}>
                    {driverVerificationForm.licenseDocument ? 'Sostituisci file' : 'Carica file'}
                  </Text>
                </TouchableOpacity>
                {driverVerificationForm.licenseDocument ? (
                  <View style={styles.driverVerificationFileRow}>
                    <Text style={styles.subtleText}>
                      {driverVerificationForm.licenseDocument.originalFileName} ({formatDocumentSize(driverVerificationForm.licenseDocument.sizeBytes)})
                    </Text>
                    <TouchableOpacity
                      onPress={() => clearDriverVerificationFile('licenseDocument')}
                      disabled={driverVerificationSubmitting}
                    >
                      <Text style={styles.driverVerificationRemoveText}>Rimuovi</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>

              <View style={styles.driverVerificationUploadCard}>
                <Text style={styles.formLabelDark}>Copertura RC Auto</Text>
                <TouchableOpacity
                  style={[styles.ctaButton, styles.driverVerificationPickButton]}
                  onPress={() => pickDriverVerificationFile('rcAutoCoverageDocument')}
                  disabled={driverVerificationSubmitting}
                >
                  <Text style={styles.ctaText}>
                    {driverVerificationForm.rcAutoCoverageDocument ? 'Sostituisci file' : 'Carica file'}
                  </Text>
                </TouchableOpacity>
                {driverVerificationForm.rcAutoCoverageDocument ? (
                  <View style={styles.driverVerificationFileRow}>
                    <Text style={styles.subtleText}>
                      {driverVerificationForm.rcAutoCoverageDocument.originalFileName} ({formatDocumentSize(driverVerificationForm.rcAutoCoverageDocument.sizeBytes)})
                    </Text>
                    <TouchableOpacity
                      onPress={() => clearDriverVerificationFile('rcAutoCoverageDocument')}
                      disabled={driverVerificationSubmitting}
                    >
                      <Text style={styles.driverVerificationRemoveText}>Rimuovi</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>

              <View style={styles.driverVerificationTermsRow}>
                <TouchableOpacity
                  style={[styles.checkbox, driverVerificationForm.termsAccepted && styles.checkboxChecked]}
                  onPress={() => {
                    setDriverVerificationForm(prev => ({
                      ...prev,
                      termsAccepted: !prev.termsAccepted,
                    }));
                  }}
                  disabled={driverVerificationSubmitting}
                />
                <Text style={styles.driverVerificationTermsText}>{localize('Accetto i', 'I accept the')}</Text>
                <TouchableOpacity
                  onPress={() => setDriverVerificationTermsModalVisible(true)}
                  disabled={driverVerificationSubmitting}
                >
                  <Text style={styles.driverVerificationTermsLink}>
                    {localize(
                      "termini e condizioni per l'invio dei documenti",
                      'terms and conditions for document submission'
                    )}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.ctaButton, styles.ctaSecondary]}
                onPress={closeDriverVerificationFlow}
                disabled={driverVerificationSubmitting}
              >
                <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Annulla', 'Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.ctaButton, styles.driverVerificationSubmitButton]}
                onPress={handleSubmitDriverVerification}
                disabled={driverVerificationSubmitting}
              >
                {driverVerificationSubmitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.ctaText}>{localize('Invia documenti', 'Submit documents')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <LegalTextModal
        visible={driverVerificationTermsModalVisible}
        title={localize("Termini e condizioni autista", 'Driver terms and conditions')}
        content={localize(DRIVER_VERIFICATION_TERMS.it, DRIVER_VERIFICATION_TERMS.en)}
        onClose={() => setDriverVerificationTermsModalVisible(false)}
      />

      {renderScreen()}

      <Modal
        visible={publicProfileModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setPublicProfileModal(prev => ({ ...prev, visible: false }))}
      >
        <View style={styles.profileModalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>{localize('Profilo pubblico', 'Public profile')}</Text>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setPublicProfileModal(prev => ({ ...prev, visible: false }))}
              >
                <Text style={styles.modalCloseText}>{localize('Chiudi', 'Close')}</Text>
              </TouchableOpacity>
            </View>
            {publicProfileModal.loading ? <ActivityIndicator color="#0a8f4b" /> : null}
            {publicProfileModal.error ? <Text style={styles.errorText}>{publicProfileModal.error}</Text> : null}
            {publicProfileModal.data ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>{publicProfileModal.data.name || localize('Utente', 'User')}</Text>
                <Text style={styles.subtleText}>{localize('Ruolo', 'Role')}: {publicProfileModal.data.role || 'passenger'}</Text>
                <Text style={styles.subtleText}>
                  {localize('Biografia', 'Bio')}: {publicProfileModal.data.profileSettings?.bio || localize('Non disponibile', 'Not available')}
                </Text>
                <Text style={styles.subtleText}>
                  {localize('Tipo percorso', 'Study type')}: {getCourseTypeLabel(publicProfileModal.data.profileSettings?.studyPathType)}
                </Text>
                <Text style={styles.subtleText}>
                  {localize('Corso', 'Course')}: {publicProfileModal.data.profileSettings?.studyCourseName || localize('Non disponibile', 'Not available')}
                </Text>
                <Text style={styles.subtleText}>
                  {localize('Stile conversazione', 'Conversation style')}: {publicProfileModal.data.profileSettings?.talkativeness || localize('Non disponibile', 'Not available')}
                </Text>
                <Text style={styles.subtleText}>
                  {localize('Animali in auto', 'Pets in car')}: {publicProfileModal.data.profileSettings?.petsAllowed ? localize('Sì', 'Yes') : localize('No', 'No')}
                </Text>
                {Number(publicProfileModal.data.driverRatingCount || 0) > 0 ? (
                  <Text style={styles.subtleText}>
                    {localize('Valutazione autista', 'Driver rating')}: {Number(publicProfileModal.data.driverRatingAvg || 0).toFixed(1)}
                    {' '}({publicProfileModal.data.driverRatingCount} {localize('recensioni', 'reviews')})
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

      <View style={styles.tabBar}>
        {tabs.map(tab => {
          const isRestricted = limitedAccess && restrictedTabs.includes(tab.id);
          const showUnreadDot = tab.id === 'chat' && chatNotifications.length > 0;
          return (
            <TouchableOpacity
              key={tab.id}
              style={styles.tab}
              onPress={() => {
                setIsBurgerMenuOpen(false);
                if (isRestricted) {
                  setActiveTab('profile');
                  return;
                }
                setActiveTab(tab.id);
              }}
              disabled={isRestricted}
            >
              <View style={styles.tabIconWrap}>
                <View
                  style={[
                    styles.tabIconPill,
                    activeTab === tab.id && styles.tabIconPillActive,
                    isRestricted && styles.tabIconPillDisabled,
                  ]}
                >
                  <AppIcon
                    iconId={tab.icon}
                    tone={isRestricted ? 'muted' : (activeTab === tab.id ? 'active' : 'default')}
                  />
                </View>
                {showUnreadDot ? <View style={styles.unreadDot} /> : null}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  activeTab === tab.id && styles.tabLabelActive,
                  isRestricted && styles.tabLabelDisabled
                ]}
              >
                {getTabLabel(tab.id)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => { setModalVisible(false); setRideEditingTarget(null); }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {rideEditingTarget ? localize('Modifica corsa', 'Edit ride') : localize('Nuova corsa', 'New ride')}
            </Text>

            <Text style={styles.label}>{localize('Da', 'From')}</Text>
            <TextInput
              style={styles.inputField}
              placeholder={localize('Partenza (es. Trento)', 'Departure (e.g. Trento)')}
              value={newRide.from}
              onChangeText={(t) => handleNewRideLocationChange('from', t)}
              onFocus={() => setActiveNewRideAutocompleteField('from')}
              onBlur={() => setTimeout(() => setActiveNewRideAutocompleteField(prev => (prev === 'from' ? null : prev)), 120)}
            />
            {activeNewRideAutocompleteField === 'from' ? (
              <View style={styles.autocompletePanel}>
                {newRideAutocompleteState.from.loading ? (
                  <Text style={styles.autocompleteHint}>{localize('Caricamento suggerimenti...', 'Loading suggestions...')}</Text>
                ) : null}
                {!newRideAutocompleteState.from.loading && newRideAutocompleteState.from.error ? (
                  <Text style={styles.autocompleteError}>{newRideAutocompleteState.from.error}</Text>
                ) : null}
                {!newRideAutocompleteState.from.loading && !newRideAutocompleteState.from.error
                && newRideAutocompleteState.from.items.length > 0
                  ? newRideAutocompleteState.from.items.map((item, index) => (
                    <TouchableOpacity
                      key={`${item.placeId || item.description}-${index}`}
                      style={styles.autocompleteItem}
                      onPress={() => selectNewRideSuggestion('from', item)}
                    >
                      <Text style={styles.autocompleteMainText}>{item.mainText || item.description}</Text>
                      {item.secondaryText ? (
                        <Text style={styles.autocompleteSecondaryText}>{item.secondaryText}</Text>
                      ) : null}
                    </TouchableOpacity>
                  ))
                  : null}
              </View>
            ) : null}
            {newRide.from.trim().length >= AUTOCOMPLETE_MIN_CHARS && !newRide.fromSelected ? (
              <Text style={styles.autocompleteSelectionHintModal}>
                {localize('Seleziona la partenza dai suggerimenti.', 'Select departure from suggestions.')}
              </Text>
            ) : null}

            <Text style={styles.label}>{localize('A', 'To')}</Text>
            <TextInput
              style={styles.inputField}
              placeholder={localize('Destinazione (es. Povo)', 'Destination (e.g. Povo)')}
              value={newRide.to}
              onChangeText={(t) => handleNewRideLocationChange('to', t)}
              onFocus={() => setActiveNewRideAutocompleteField('to')}
              onBlur={() => setTimeout(() => setActiveNewRideAutocompleteField(prev => (prev === 'to' ? null : prev)), 120)}
            />
            {activeNewRideAutocompleteField === 'to' ? (
              <View style={styles.autocompletePanel}>
                {newRideAutocompleteState.to.loading ? (
                  <Text style={styles.autocompleteHint}>{localize('Caricamento suggerimenti...', 'Loading suggestions...')}</Text>
                ) : null}
                {!newRideAutocompleteState.to.loading && newRideAutocompleteState.to.error ? (
                  <Text style={styles.autocompleteError}>{newRideAutocompleteState.to.error}</Text>
                ) : null}
                {!newRideAutocompleteState.to.loading && !newRideAutocompleteState.to.error
                && newRideAutocompleteState.to.items.length > 0
                  ? newRideAutocompleteState.to.items.map((item, index) => (
                    <TouchableOpacity
                      key={`${item.placeId || item.description}-${index}`}
                      style={styles.autocompleteItem}
                      onPress={() => selectNewRideSuggestion('to', item)}
                    >
                      <Text style={styles.autocompleteMainText}>{item.mainText || item.description}</Text>
                      {item.secondaryText ? (
                        <Text style={styles.autocompleteSecondaryText}>{item.secondaryText}</Text>
                      ) : null}
                    </TouchableOpacity>
                  ))
                  : null}
              </View>
            ) : null}
            {newRide.to.trim().length >= AUTOCOMPLETE_MIN_CHARS && !newRide.toSelected ? (
              <Text style={styles.autocompleteSelectionHintModal}>
                {localize('Seleziona la destinazione dai suggerimenti.', 'Select destination from suggestions.')}
              </Text>
            ) : null}

            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>{localize('Data (YYYY-MM-DD)', 'Date (YYYY-MM-DD)')}</Text>
                <DateInputWithPicker
                  value={newRide.date}
                  onChangeText={(t) => setNewRide({ ...newRide, date: t })}
                  inputStyle={styles.inputField}
                  placeholder={localize('Es. 2026-03-04', 'E.g. 2026-03-04')}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.label}>{localize('Ora (HH:mm)', 'Time (HH:mm)')}</Text>
                <TimeInputWithPicker
                  value={newRide.time}
                  onChangeText={(t) => setNewRide({ ...newRide, time: t })}
                  inputStyle={styles.inputField}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>{localize('Posti disponibili', 'Available seats')}</Text>
                <TextInput
                  style={styles.inputField}
                  keyboardType="numeric"
                  value={newRide.seats}
                  onChangeText={(t) => setNewRide({ ...newRide, seats: t })}
                />
              </View>
              <View style={styles.col}>
                <View style={styles.infoLabelRow}>
                  <Text style={styles.label}>{localize('Numero valigie', 'Luggage count')}</Text>
                  <TouchableOpacity style={styles.infoIconButton} onPress={showLuggagePolicyInfo}>
                    <Text style={styles.infoIconText}>i</Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={styles.inputField}
                  keyboardType="numeric"
                  value={newRide.luggage}
                  onChangeText={(t) => setNewRide({ ...newRide, luggage: t })}
                />
              </View>
            </View>
            {formStatus.error ? <Text style={styles.errorText}>{formStatus.error}</Text> : null}
            <TouchableOpacity
              style={[styles.ctaButton, styles.ctaSecondary, styles.fullWidthButton, { marginTop: 8 }]}
              onPress={handlePreviewNewRideRouteInGoogleMaps}
            >
              <Text style={[styles.ctaText, styles.ctaTextDark]}>
                {localize('Apri percorso su Google Maps', 'Open route in Google Maps')}
              </Text>
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.btn, styles.btnOutline]}
                onPress={() => { setModalVisible(false); setRideEditingTarget(null); }}
              >
                <Text style={styles.btnTextOutline}>{localize('Annulla', 'Cancel')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary]}
                onPress={submitNewRide}
                disabled={formStatus.loading}
              >
                {formStatus.loading ?
                  <ActivityIndicator color="#fff" /> :
                  <Text style={styles.btnTextPrimary}>
                    {rideEditingTarget
                      ? localize('Salva modifiche', 'Save changes')
                      : localize('Pubblica', 'Publish')}
                  </Text>
                }
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      {/* --- MODALE DI RECAP ACQUISTO --- */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={bookingModalVisible}
        onRequestClose={() => setBookingModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{localize('Conferma passaggio', 'Confirm ride')}</Text>

            {selectedRide && (
              <View style={{ marginBottom: 20 }}>
                {/* 1. Tratta */}
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15 }}>
                  <View style={{ alignItems: 'center', marginRight: 10 }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#0a8f4b' }} />
                    <View style={{ width: 2, height: 25, backgroundColor: '#e2e8f0' }} />
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#0f172a' }} />
                  </View>
                  <View>
                    <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#0f172a' }}>{selectedRide.from}</Text>
                    <View style={{ height: 15 }} />
                    <Text style={{ fontSize: 16, fontWeight: 'bold', color: '#0f172a' }}>{selectedRide.to}</Text>
                  </View>
                </View>

                {/* 2. Dettagli Specifici */}
                <View style={{ backgroundColor: '#f8fafc', padding: 15, borderRadius: 10, gap: 8 }}>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>{localize('Data', 'Date')}:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.date}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>{localize('Orario', 'Time')}:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.time}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>{localize('Autista', 'Driver')}:</Text>
                    <TouchableOpacity onPress={() => handleOpenPublicProfileFromBooking(resolveEntityId(selectedRide.driverId), selectedRide.driver)}>
                      <Text style={styles.profileLinkText}>{selectedRide.driver}</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>{localize('Valutazione community', 'Community rating')}:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>
                      {selectedDriverSummary?.averageRatingVisible && selectedDriverSummary?.averageRating
                        ? `${Number(selectedDriverSummary.averageRating).toFixed(1)} / 5`
                        : localize('Non disponibile', 'Not available')}
                    </Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>{localize('Posti disponibili', 'Available seats')}:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.seatsLeft ?? 0}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>{localize('Valigie disponibili', 'Available luggage')}:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.luggageLeft ?? 0}</Text>
                  </View>
                  {driverReviewsLoading ? <Text style={styles.subtleText}>{localize('Caricamento recensioni...', 'Loading reviews...')}</Text> : null}
                  {driverReviewsError ? <Text style={styles.errorText}>{driverReviewsError}</Text> : null}
                </View>

                <View style={styles.inlineInputs}>
                  <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary, { flex: 1 }]} onPress={handleOpenSelectedRideInGoogleMaps}>
                    <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Visualizza viaggio', 'View trip')}</Text>
                  </TouchableOpacity>
                </View>

                {!selectedRide?.viewOnly ? (
                  <View style={{ marginTop: 14, gap: 8 }}>
                    <View style={styles.row}>
                      <View style={styles.col}>
                        <Text style={styles.formLabelDark}>{localize('Posti da prenotare', 'Seats to book')}</Text>
                        <TextInput
                          style={styles.inputField}
                          keyboardType="numeric"
                          value={bookingRequest.seats}
                          onChangeText={(value) => setBookingRequest(prev => ({ ...prev, seats: value }))}
                        />
                      </View>
                      <View style={styles.col}>
                        <View style={styles.infoLabelRow}>
                          <Text style={styles.formLabelDark}>{localize('Numero valigie', 'Luggage count')}</Text>
                          <TouchableOpacity style={styles.infoIconButton} onPress={showLuggagePolicyInfo}>
                            <Text style={styles.infoIconText}>i</Text>
                          </TouchableOpacity>
                        </View>
                        <TextInput
                          style={styles.inputField}
                          keyboardType="numeric"
                          value={bookingRequest.luggage}
                          onChangeText={(value) => setBookingRequest(prev => ({ ...prev, luggage: value }))}
                        />
                      </View>
                    </View>
                    <View>
                      <Text style={styles.formLabelDark}>{localize('Metodo di pagamento (mock)', 'Payment method (mock)')}</Text>
                      <View style={styles.paymentMethodRow}>
                        {PAYMENT_METHOD_OPTIONS.map((option) => {
                          const isActive = bookingRequest.paymentMethod === option.value;
                          return (
                            <TouchableOpacity
                              key={option.value}
                              style={[styles.paymentMethodPill, isActive ? styles.paymentMethodPillActive : null]}
                              onPress={() => setBookingRequest(prev => ({ ...prev, paymentMethod: option.value }))}
                            >
                              <Text style={[styles.paymentMethodText, isActive ? styles.paymentMethodTextActive : null]}>
                                {isEnglishLanguage() ? option.labelEn : option.labelIt}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                    <View>
                      <Text style={styles.formLabelDark}>{localize('Richieste speciali (opzionale)', 'Special requests (optional)')}</Text>
                      <TextInput
                        style={[styles.inputField, styles.specialRequestInput]}
                        multiline
                        numberOfLines={3}
                        placeholder={localize('Es. posso portare il cane?', 'E.g. can I bring my dog?')}
                        placeholderTextColor="#7a7f87"
                        value={bookingRequest.specialRequest}
                        onChangeText={(value) => setBookingRequest(prev => ({ ...prev, specialRequest: value }))}
                      />
                    </View>
                    {bookingRequest.specialRequest.trim() ? (
                      <Text style={styles.subtleText}>
                        {localize(
                          'Se inserisci una richiesta speciale, il viaggio passerà in "Da confermare" finché il driver non decide.',
                          'If you add a special request, the trip will remain "Pending" until the driver decides.'
                        )}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <View style={{ height: 1, backgroundColor: '#e2e8f0', marginVertical: 20 }} />

                {/* 3. Totale */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: 'bold', fontSize: 16, color: '#334155' }}>{localize('Totale', 'Total')}</Text>
                  <Text style={{ fontWeight: 'bold', fontSize: 26, color: '#0a8f4b' }}>
                    {estimatedBookingTotal !== null
                      ? `€${estimatedBookingTotal.toFixed(2)}`
                      : selectedRide.price}
                  </Text>
                </View>
                {!selectedRide?.viewOnly && safeBookingLuggageCount > 0 ? (
                  <Text style={styles.subtleText}>
                    {localize('Include supplemento valigie', 'Includes luggage surcharge')}: €{(safeBookingLuggageCount * DEFAULT_LUGGAGE_SURCHARGE_EUR).toFixed(2)}
                  </Text>
                ) : null}
              </View>
            )}

            {/* AZIONI MODALE */}
            <View style={styles.modalActions}>
              {selectedRide?.viewOnly ? (
                <TouchableOpacity
                  style={[styles.btn, styles.btnOutline]}
                  onPress={() => setBookingModalVisible(false)}
                >
                  <Text style={styles.btnTextOutline}>{localize('Chiudi', 'Close')}</Text>
                </TouchableOpacity>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.btn, styles.btnOutline]}
                    onPress={() => setBookingModalVisible(false)}
                  >
                    <Text style={styles.btnTextOutline}>{localize('Annulla', 'Cancel')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.btn, styles.btnPrimary]}
                    onPress={handleConfirmPurchase}
                    disabled={bookingActionLoading}
                  >
                    {bookingActionLoading ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.btnTextPrimary}>
                        {bookingRequest.specialRequest.trim()
                          ? localize('Invia richiesta', 'Send request')
                          : localize('Paga', 'Pay')}
                      </Text>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}

function HomeScreen({
  user,
  todayTrips,
  nextTrips,
  rideRequests,
  canOfferRide,
  tripStatusFilter,
  onChangeTripStatusFilter,
  onProposeRide,
  onSelectRide,
  onEditRide,
  onDeleteRide,
  onOpenTripInMaps,
  onStartRide,
  onCompleteRide,
  rideLifecycleLoading,
  onOpenPublicProfile,
  onNavigateToSearch,
  tripsToPay,
  onPaySpecialRequest,
  tripsToReview,
  dataLoading,
  dataError,
  actionMessage,
  limitedAccess,
  missingReviewReminder,
  pendingReviewTarget,
  reviewForm,
  onChangeReviewForm,
  onSubmitReview,
  onOpenReviewCard,
  onCloseReviewCard,
  reviewSubmissionStatus,
  moderationLabelResolver,
}) {
  const now = new Date();
  const [openTripOptionsId, setOpenTripOptionsId] = useState(null);
  const greetingName = user?.name || localize('Studente', 'Student');
  
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>

      {/* HEADER E STATISTICHE */}
      <View style={styles.cardPrimary}>
        <Text style={styles.greeting}>{localize(`Ciao, ${greetingName}`, `Hi, ${greetingName}`)}</Text>
        <Text style={styles.primarySubtitle}>
          {localize('Pronto per il tuo prossimo viaggio sostenibile?', 'Ready for your next sustainable trip?')}
        </Text>
        <View style={styles.statsRow}>
          <Stat label={localize('CO₂ risparmiata', 'CO₂ saved')} value={`${user.stats?.co2SavedKg || 0} kg`} />
          <Stat label={localize('Punti TrentinGO', 'TrentinGO points')} value={user.stats?.travelPoints || 0} />
          <Stat label={localize('Livello', 'Level')} value={user.stats?.level || 'Bronze'} />
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.ctaButton, styles.ctaSecondary, !canOfferRide && styles.disabledButton]}
            onPress={onProposeRide}
          >
            <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Offri un passaggio!', 'Offer ride')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctaButton} onPress={onNavigateToSearch}>
            <Text style={styles.ctaText}>{localize('Prenota passaggio', 'Book ride')}</Text>
          </TouchableOpacity>
        </View>
        {actionMessage ? <Text style={styles.infoText}>{actionMessage}</Text> : null}
      </View>

      {tripsToReview?.length ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{localize('Viaggi da recensire', 'Trips to review')}</Text>
          <Text style={styles.subtleText}>
            {localize("Valuta l'autista da 1 a 5 stelle per chiudere il viaggio.", 'Rate the driver from 1 to 5 stars to close the trip.')}
          </Text>
          {tripsToReview.map((trip) => {
            const key = trip.bookingId || trip.id;
            return (
              <View key={`review-trip-${key}`} style={styles.todayTripCard}>
                <Text style={styles.summaryLabel}>{trip.from} → {trip.to}</Text>
                <Text style={styles.subtleText}>{trip.date} · {trip.time}</Text>
                <Text style={styles.subtleText}>
                  {localize('Autista', 'Driver')}: {trip.driver || localize('Autista', 'Driver')}
                </Text>
                <TouchableOpacity
                  style={[styles.ctaButton, styles.smallButton]}
                  onPress={() => onOpenReviewCard(trip)}
                >
                  <Text style={styles.ctaText}>{localize('Lascia recensione', 'Leave review')}</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ) : null}

      {pendingReviewTarget ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{localize('Viaggio completato: lascia una recensione', 'Trip completed: leave a review')}</Text>
          <Text style={styles.subtleText}>{pendingReviewTarget.from} → {pendingReviewTarget.to}</Text>
          <Text style={styles.subtleText}>
            {localize('Autista', 'Driver')}: {pendingReviewTarget.driver || localize('Autista', 'Driver')}
          </Text>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map(star => (
              <TouchableOpacity key={`review-star-${star}`} onPress={() => onChangeReviewForm('rating', star)}>
                <Text style={star <= reviewForm.rating ? styles.starActive : styles.starInactive}>★</Text>
              </TouchableOpacity>
            ))}
          </View>
          {reviewSubmissionStatus.error ? <Text style={styles.errorText}>{reviewSubmissionStatus.error}</Text> : null}
          {reviewSubmissionStatus.success ? <Text style={styles.successText}>{reviewSubmissionStatus.success}</Text> : null}
          {pendingReviewTarget.reviewStatus ? (
            <Text style={styles.subtleText}>
              {localize('Stato moderazione', 'Moderation status')}: {moderationLabelResolver(pendingReviewTarget.reviewStatus)}
            </Text>
          ) : null}
          <View style={styles.actionRow}>
            <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onCloseReviewCard}>
              <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Chiudi', 'Close')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ctaButton} onPress={onSubmitReview} disabled={reviewSubmissionStatus.loading}>
              <Text style={styles.ctaText}>
                {reviewSubmissionStatus.loading
                  ? localize('Invio...', 'Submitting...')
                  : localize('Invia recensione', 'Submit review')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {tripsToPay?.length ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{localize('Viaggi da pagare', 'Trips to pay')}</Text>
          {tripsToPay.map((trip) => (
            <View key={`pay-${trip.id || trip.bookingId}`} style={styles.todayTripCard}>
              <Text style={styles.summaryLabel}>{trip.from} → {trip.to}</Text>
              <Text style={styles.subtleText}>{trip.date} · {trip.time}</Text>
              <Text style={styles.subtleText}>
                {localize('Autista', 'Driver')}: {trip.driver || localize('Autista', 'Driver')}
              </Text>
              <Text style={styles.subtleText}>
                {localize('Importo da pagare', 'Amount due')}: {trip.price || `€${Number(trip.priceValue || 0).toFixed(2)}`}
              </Text>
              <TouchableOpacity
                style={[styles.ctaButton, styles.smallButton]}
                onPress={() => onPaySpecialRequest?.(trip.id || trip.bookingId)}
              >
                <Text style={styles.ctaText}>{localize('Paga ora', 'Pay now')}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}

      {/* --- I TUOI VIAGGI IN PROGRAMMA --- */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('I tuoi viaggi di oggi', "Today's trips")}</Text>
        {!todayTrips?.length ? (
          <Text style={styles.subtleText}>{localize('Nessuna corsa prevista per oggi.', 'No rides planned for today.')}</Text>
        ) : null}
        {todayTrips?.map((trip, index) => {
          const isDriver = trip.myRole === 'driver';
          const status = String(trip.status || '').toLowerCase();
          const canStart = isDriver && status === 'scheduled';
          const canComplete = isDriver && status === 'in_progress';
          const lifecycleBusy = rideLifecycleLoading === `start-${trip.id}` || rideLifecycleLoading === `complete-${trip.id}`;
          const uniqueKey = `today-${trip.id || index}`;
          return (
            <View key={uniqueKey} style={styles.todayTripCard}>
              <Text style={styles.summaryLabel}>{trip.from} → {trip.to}</Text>
              <Text style={styles.subtleText}>{trip.date} · {trip.time}</Text>
              {isDriver ? null : (
                <TouchableOpacity onPress={() => onOpenPublicProfile?.(trip.driverId, trip.driver)}>
                  <Text style={styles.profileLinkText}>{localize('Autista', 'Driver')}: {trip.driver}</Text>
                </TouchableOpacity>
              )}
              <View style={styles.inlineInputs}>
                {canStart ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, lifecycleBusy && styles.disabledButton]}
                    onPress={() => onStartRide(trip.id)}
                    disabled={lifecycleBusy}
                  >
                      <Text style={styles.ctaText}>{localize('Inizia corsa', 'Start ride')}</Text>
                  </TouchableOpacity>
                ) : null}
                {canComplete ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, lifecycleBusy && styles.disabledButton]}
                    onPress={() => onCompleteRide(trip.id)}
                    disabled={lifecycleBusy}
                  >
                    <Text style={styles.ctaText}>{localize('Fine corsa', 'End ride')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>{localize('I tuoi viaggi in programma', 'Upcoming trips')}</Text>
        </View>

        <View style={styles.tripFilterRow}>
          {TRIP_FILTER_OPTIONS.map((option) => {
            const isActive = tripStatusFilter === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                style={[styles.tripFilterChip, isActive && styles.tripFilterChipActive]}
                onPress={() => onChangeTripStatusFilter(option.value)}
              >
                <Text style={[styles.tripFilterChipText, isActive && styles.tripFilterChipTextActive]}>
                  {getTripFilterLabel(option.value)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {(!nextTrips || nextTrips.length === 0) && (
          <View style={{ padding: 10 }}>
            <Text style={styles.subtleText}>
              {localize('Non hai viaggi in programma oggi o nei prossimi giorni.', 'You have no upcoming trips for today or the next days.')}
            </Text>
          </View>
        )}

        {nextTrips && nextTrips.map((trip, index) => {
          const tripDate = trip.rawDate || new Date(0);
          const isPast = tripDate < now;
          const isToday = tripDate.getDate() === now.getDate()
            && tripDate.getMonth() === now.getMonth()
            && tripDate.getFullYear() === now.getFullYear();
          const isDriver = trip.myRole === 'driver';
          const statusProps = getStatusProps(trip.status);
          const statusKey = String(trip.status || '').toLowerCase();
          const lifecycleBusy = rideLifecycleLoading === `start-${trip.id}` || rideLifecycleLoading === `complete-${trip.id}`;
          const uniqueKey = `${trip.myRole}-${trip.id || index}`;

          return (
            <View
              key={uniqueKey}
              style={[styles.tripCard, isPast && { opacity: 0.6 }]}
            >
              <View style={styles.tripTime}>
                <Text style={styles.tripTimeText}>{trip.time}</Text>
                <Text style={{ fontSize: 12, color: '#64748b' }}>{trip.date}</Text>
              </View>

              <View style={styles.tripDetails}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <View style={{ backgroundColor: isDriver ? '#dcfce7' : '#e0f2fe', paddingHorizontal: 6, borderRadius: 4 }}>
                    <Text style={{ fontSize: 10, fontWeight: 'bold', color: isDriver ? '#166534' : '#0369a1' }}>
                      {isDriver ? localize('AUTISTA', 'DRIVER') : localize('PASSEGGERO', 'PASSENGER')}
                    </Text>
                  </View>
                </View>

                <Text style={styles.tripRoute}>{trip.from}</Text>
                <Text style={[styles.subtleText, { fontSize: 12 }]}>↓</Text>
                <Text style={styles.tripRoute}>{trip.to}</Text>
                <Text style={statusProps.style}>{statusProps.label}</Text>

                {!isDriver ? (
                  <TouchableOpacity onPress={() => onOpenPublicProfile?.(trip.driverId, trip.driver)}>
                    <Text style={styles.profileLinkText}>{localize('Con', 'With')}: {trip.driver}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.tripMeta}>
                <Text style={styles.price}>{trip.price}</Text>
                {isDriver && !isPast && isToday && statusKey === 'scheduled' ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, lifecycleBusy && styles.disabledButton]}
                    onPress={() => onStartRide(trip.id)}
                    disabled={lifecycleBusy}
                  >
                    <Text style={styles.ctaText}>{localize('Inizia corsa', 'Start ride')}</Text>
                  </TouchableOpacity>
                ) : null}
                {isDriver && statusKey === 'in_progress' ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, lifecycleBusy && styles.disabledButton]}
                    onPress={() => onCompleteRide(trip.id)}
                    disabled={lifecycleBusy}
                  >
                    <Text style={styles.ctaText}>{localize('Fine corsa', 'End ride')}</Text>
                  </TouchableOpacity>
                ) : null}
                <View style={styles.tripOptionsWrap}>
                  <TouchableOpacity
                    style={styles.tripOptionsButton}
                    onPress={() => setOpenTripOptionsId((prev) => (prev === uniqueKey ? null : uniqueKey))}
                  >
                    <Text style={styles.tripOptionsButtonText}>⋯</Text>
                  </TouchableOpacity>
                  {openTripOptionsId === uniqueKey ? (
                    <View style={styles.tripOptionsMenu}>
                      <TouchableOpacity
                        style={styles.tripOptionsItem}
                        onPress={() => {
                          setOpenTripOptionsId(null);
                          onSelectRide(trip);
                        }}
                      >
                        <Text style={styles.tripOptionsItemText}>{localize('Dettagli', 'Details')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.tripOptionsItem}
                        onPress={() => {
                          setOpenTripOptionsId(null);
                          onOpenTripInMaps?.(trip);
                        }}
                      >
                        <Text style={styles.tripOptionsItemText}>{localize('Visualizza corsa', 'View ride')}</Text>
                      </TouchableOpacity>
                      {isDriver && !isPast && statusKey === 'scheduled' ? (
                        <TouchableOpacity
                          style={styles.tripOptionsItem}
                          onPress={() => {
                            setOpenTripOptionsId(null);
                            onEditRide(trip);
                          }}
                        >
                          <Text style={styles.tripOptionsItemText}>{localize('Modifica', 'Edit')}</Text>
                        </TouchableOpacity>
                      ) : null}
                      {isDriver && !isPast && statusKey === 'scheduled' ? (
                        <TouchableOpacity
                          style={[styles.tripOptionsItem, styles.tripOptionsItemDanger]}
                          onPress={() => {
                            setOpenTripOptionsId(null);
                            onDeleteRide(trip);
                          }}
                        >
                          <Text style={[styles.tripOptionsItemText, styles.tripOptionsItemTextDanger]}>
                            {localize('Cancella', 'Delete')}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}


function SearchScreen({
  rides,
  quickRoutes,
  formState,
  onFormChange,
  onFetchLocationSuggestions,
  onSearch,
  onRequestNotification,
  onOpenRouteInMaps,
  onShowLuggageInfo,
  searchHasRun,
  formStatus,
  onSelectRide,
  onOpenTripInMaps,
  onOpenPublicProfile,
  limitedAccess,
}) {
  const [notifyEnabled, setNotifyEnabled] = useState(false);
  const [openTripOptionsId, setOpenTripOptionsId] = useState(null);
  const [activeAutocompleteField, setActiveAutocompleteField] = useState(null);
  const [autocompleteState, setAutocompleteState] = useState({
    from: { loading: false, error: '', items: [] },
    to: { loading: false, error: '', items: [] },
  });
  const autocompleteDebounceRef = useRef({ from: null, to: null });
  const autocompleteRequestRef = useRef({ from: 0, to: 0 });

  const clearSuggestions = useCallback((field) => {
    setAutocompleteState(prev => ({
      ...prev,
      [field]: { ...prev[field], loading: false, error: '', items: [] },
    }));
  }, []);

  const fetchSuggestions = useCallback(
    (field, value) => {
      const nextValue = value.trim();

      if (autocompleteDebounceRef.current[field]) {
        clearTimeout(autocompleteDebounceRef.current[field]);
      }

      if (!onFetchLocationSuggestions || nextValue.length < AUTOCOMPLETE_MIN_CHARS) {
        clearSuggestions(field);
        return;
      }

      setAutocompleteState(prev => ({
        ...prev,
        [field]: { ...prev[field], loading: true, error: '' },
      }));

      autocompleteDebounceRef.current[field] = setTimeout(async () => {
        const requestId = autocompleteRequestRef.current[field] + 1;
        autocompleteRequestRef.current[field] = requestId;

        try {
          const items = await onFetchLocationSuggestions(nextValue);
          if (autocompleteRequestRef.current[field] !== requestId) {
            return;
          }

          setAutocompleteState(prev => ({
            ...prev,
            [field]: { loading: false, error: '', items: Array.isArray(items) ? items : [] },
          }));
        } catch (_error) {
          if (autocompleteRequestRef.current[field] !== requestId) {
            return;
          }

          setAutocompleteState(prev => ({
            ...prev,
            [field]: { ...prev[field], loading: false, error: localize('Autocomplete non disponibile', 'Autocomplete unavailable') },
          }));
        }
      }, AUTOCOMPLETE_DEBOUNCE_MS);
    },
    [clearSuggestions, onFetchLocationSuggestions]
  );

  useEffect(() => {
    return () => {
      if (autocompleteDebounceRef.current.from) {
        clearTimeout(autocompleteDebounceRef.current.from);
      }
      if (autocompleteDebounceRef.current.to) {
        clearTimeout(autocompleteDebounceRef.current.to);
      }
    };
  }, []);

  const handleLocationChange = (field, value) => {
    onFormChange(field, value, { fromAutocompleteSelection: false });
    fetchSuggestions(field, value);
  };

  const selectSuggestion = (field, suggestion) => {
    onFormChange(
      field,
      suggestion.description || suggestion.mainText || '',
      {
        fromAutocompleteSelection: true,
        placeId: suggestion.placeId || '',
      }
    );
    clearSuggestions(field);
    setActiveAutocompleteField(null);
  };

  const hasValidRouteSelection = Boolean(
    formState.fromSelected
    && formState.toSelected
    && formState.fromPlaceId
    && formState.toPlaceId
  );
  const parsedSeats = Number.parseInt(formState.seats, 10);
  const parsedLuggage = Number.parseInt(formState.luggage, 10);
  const seatsAreValid = Number.isInteger(parsedSeats) && parsedSeats > 0;
  const luggageIsValid = Number.isInteger(parsedLuggage) && parsedLuggage >= 0;
  const canSearch = hasValidRouteSelection
    && formState.date.trim().length > 0
    && formState.time.trim().length > 0
    && seatsAreValid
    && luggageIsValid;

  const renderSuggestions = field => {
    if (activeAutocompleteField !== field) {
      return null;
    }

    const current = autocompleteState[field];
    if (!current) {
      return null;
    }

    if (current.loading) {
      return (
        <View style={styles.autocompletePanel}>
          <Text style={styles.autocompleteHint}>{localize('Caricamento suggerimenti...', 'Loading suggestions...')}</Text>
        </View>
      );
    }

    if (current.error) {
      return (
        <View style={styles.autocompletePanel}>
          <Text style={styles.autocompleteError}>{current.error}</Text>
        </View>
      );
    }

    if (!current.items.length) {
      return null;
    }

    return (
      <View style={styles.autocompletePanel}>
        {current.items.map((item, index) => (
          <TouchableOpacity
            key={`${item.placeId || item.description}-${index}`}
            style={styles.autocompleteItem}
            onPress={() => selectSuggestion(field, item)}
          >
            <Text style={styles.autocompleteMainText}>{item.mainText || item.description}</Text>
            {item.secondaryText ? (
              <Text style={styles.autocompleteSecondaryText}>{item.secondaryText}</Text>
            ) : null}
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
          <Text style={styles.sectionTitle}>{localize('Cerca un passaggio', 'Search a ride')}</Text>

        {/* INPUT PARTENZA */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Partenza', 'Departure')}</Text>
          <TextInput
            value={formState.from}
            onChangeText={text => handleLocationChange('from', text)}
            onFocus={() => setActiveAutocompleteField('from')}
            onBlur={() => setTimeout(() => setActiveAutocompleteField(prev => (prev === 'from' ? null : prev)), 120)}
            placeholder={localize('Es. Trento Centro', 'E.g. Trento Center')}
            placeholderTextColor="#7a7f87"
            style={styles.inputField}
          />
          {renderSuggestions('from')}
          {formState.from.trim().length >= AUTOCOMPLETE_MIN_CHARS && !formState.fromSelected ? (
            <Text style={styles.autocompleteSelectionHint}>
              {localize('Seleziona una partenza dai suggerimenti.', 'Select a departure from suggestions.')}
            </Text>
          ) : null}
        </View>

        {/* INPUT DESTINAZIONE */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Destinazione', 'Destination')}</Text>
          <TextInput
            value={formState.to}
            onChangeText={text => handleLocationChange('to', text)}
            onFocus={() => setActiveAutocompleteField('to')}
            onBlur={() => setTimeout(() => setActiveAutocompleteField(prev => (prev === 'to' ? null : prev)), 120)}
            placeholder={localize('Es. Povo - Polo Ferrari', 'E.g. Povo - Polo Ferrari')}
            placeholderTextColor="#7a7f87"
            style={styles.inputField}
          />
          {renderSuggestions('to')}
          {formState.to.trim().length >= AUTOCOMPLETE_MIN_CHARS && !formState.toSelected ? (
            <Text style={styles.autocompleteSelectionHint}>
              {localize('Seleziona una destinazione dai suggerimenti.', 'Select a destination from suggestions.')}
            </Text>
          ) : null}
        </View>

        {/* INPUT DATA E ORA */}
        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>{localize('Data (YYYY-MM-DD)', 'Date (YYYY-MM-DD)')}</Text>
            <DateInputWithPicker
              value={formState.date}
              onChangeText={text => onFormChange('date', text)}
              placeholder={localize('Es. 2026-03-04', 'E.g. 2026-03-04')}
              inputStyle={styles.inputField}
            />
          </View>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>{localize('Ora (HH:mm)', 'Time (HH:mm)')}</Text>
            <TimeInputWithPicker
              value={formState.time}
              onChangeText={text => onFormChange('time', text)}
              placeholder={localize('Es. 08:30', 'E.g. 08:30')}
              inputStyle={styles.inputField}
            />
          </View>
        </View>

        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>{localize('Posti richiesti', 'Requested seats')}</Text>
            <TextInput
              value={formState.seats}
              onChangeText={text => onFormChange('seats', text)}
              placeholder="1"
              placeholderTextColor="#7a7f87"
              keyboardType="numeric"
              style={styles.inputField}
            />
          </View>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <View style={styles.infoLabelRow}>
              <Text style={styles.formLabel}>{localize('Numero valigie', 'Luggage count')}</Text>
              <TouchableOpacity style={styles.infoIconButton} onPress={onShowLuggageInfo}>
                <Text style={styles.infoIconText}>i</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              value={formState.luggage}
              onChangeText={text => onFormChange('luggage', text)}
              placeholder="0"
              placeholderTextColor="#7a7f87"
              keyboardType="numeric"
              style={styles.inputField}
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.ctaButton, styles.ctaSecondary, styles.fullWidthButton, !hasValidRouteSelection && styles.disabledButton]}
          onPress={onOpenRouteInMaps}
          disabled={!hasValidRouteSelection}
        >
          <Text style={[styles.ctaText, styles.ctaTextDark]}>
            {localize('Apri percorso su Google Maps', 'Open route in Google Maps')}
          </Text>
        </TouchableOpacity>
        {/* TASTO CERCA */}
        <TouchableOpacity
          style={[styles.ctaButton, styles.fullWidthButton, (!canSearch || formStatus.loading) && styles.disabledButton]}
          onPress={onSearch}
          disabled={formStatus.loading || !canSearch}
        >
          {formStatus.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{localize('Cerca corse', 'Search rides')}</Text>}
        </TouchableOpacity>
        {formStatus.error ? (
          <View style={{ marginTop: 10, padding: 10, backgroundColor: '#fee2e2', borderRadius: 8 }}>
            <Text style={{ color: '#b91c1c', fontWeight: 'bold', textAlign: 'center' }}>
              {formStatus.error}
            </Text>
          </View>
        ) : null}
      </View>

      {/* RISULTATI */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          {searchHasRun ? localize('Risultati ricerca', 'Search results') : localize('Viaggi suggeriti', 'Suggested rides')}
        </Text>

        {/* CASO 1: Ricerca fatta ma NESSUN risultato -> Mostra Notifica */}
        {searchHasRun && rides.length === 0 ? (
          <View style={{ padding: 10, alignItems: 'center' }}>
            <Text style={{ color: '#7a7f87', marginBottom: 15, textAlign: 'center' }}>
              {localize('Nessuna corsa trovata per questa tratta.', 'No rides found for this route.')}
            </Text>

            {/* BLOCCO NOTIFICAMI */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#f0fdf4',
              padding: 15,
              borderRadius: 12,
              width: '100%',
              justifyContent: 'space-between',
              borderWidth: 1,
              borderColor: '#bbf7d0'
            }}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ fontWeight: 'bold', color: '#0a8f4b', fontSize: 16 }}>
                  {localize('Avvisami quando disponibile', 'Notify me when available')}
                </Text>
                <Text style={{ color: '#15803d', fontSize: 12 }}>
                  {localize(
                    'Ricevi una notifica appena un autista pubblica questo viaggio.',
                    'Get a notification as soon as a driver publishes this ride.'
                  )}
                </Text>
              </View>
              <Switch
                trackColor={{ false: "#767577", true: "#0a8f4b" }}
                thumbColor={notifyEnabled ? "#ffffff" : "#f4f3f4"}
                onValueChange={(val) => {
                  setNotifyEnabled(val);
                  if (val) onRequestNotification(); // CHIAMA BACKEND
                }}
                value={notifyEnabled}
              />
            </View>
          </View>
        ) : (
          /* CASO 2: Ci sono risultati (o suggerimenti iniziali) */
          rides.map(trip => (
            <View key={trip.id} style={styles.tripCard}>
              <View style={styles.tripTime}>
                <Text style={styles.tripTimeText}>{trip.time || '—'}</Text>
                <Text style={styles.subtleText}>{trip.duration || localize('Durata stimata', 'Estimated duration')}</Text>
              </View>
              <View style={styles.tripDetails}>
                <Text style={styles.tripRoute}>{trip.from}</Text>
                <Text style={styles.subtleText}>→ {trip.to}</Text>
                <TouchableOpacity onPress={() => onOpenPublicProfile?.(resolveEntityId(trip.driverId), trip.driver || localize('Autista', 'Driver'))}>
                  <Text style={styles.profileLinkText}>{trip.driver || localize('Autista', 'Driver')}</Text>
                </TouchableOpacity>
                <Text style={styles.subtleText}>{localize('Posti disponibili', 'Available seats')}: {trip.seatsLeft ?? 0}</Text>
                <Text style={styles.subtleText}>{localize('Valigie disponibili', 'Available luggage')}: {trip.luggageLeft ?? 0}</Text>
              </View>
              <View style={styles.tripMeta}>
                <Text style={styles.price}>{trip.price ?? '—'}</Text>
                <TouchableOpacity
                  style={[styles.ctaButton, styles.smallButton]}
                  onPress={() => {
                    setOpenTripOptionsId(null);
                    onSelectRide(trip);
                  }}
                >
                  <Text style={styles.ctaText}>{localize('Paga', 'Pay')}</Text>
                </TouchableOpacity>
                <View style={styles.tripOptionsWrap}>
                  <TouchableOpacity
                    style={styles.tripOptionsButton}
                    onPress={() => setOpenTripOptionsId((prev) => (prev === String(trip.id) ? null : String(trip.id)))}
                  >
                    <Text style={styles.tripOptionsButtonText}>⋯</Text>
                  </TouchableOpacity>
                  {openTripOptionsId === String(trip.id) ? (
                    <View style={styles.tripOptionsMenu}>
                      <TouchableOpacity
                        style={styles.tripOptionsItem}
                        onPress={() => {
                          setOpenTripOptionsId(null);
                          onSelectRide(trip);
                        }}
                      >
                        <Text style={styles.tripOptionsItemText}>{localize('Dettagli', 'Details')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.tripOptionsItem}
                        onPress={() => {
                          setOpenTripOptionsId(null);
                          onOpenTripInMaps?.(trip);
                        }}
                      >
                        <Text style={styles.tripOptionsItemText}>{localize('Visualizza corsa', 'View ride')}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

function RewardsScreen({
  rewards,
  onRedeemReward,
  onClaimTierBonus,
  activeRewardRedemptions,
  rewardExpiredNotice,
}) {
  const balance = Number(rewards?.balance || 0);
  const allRewards = Array.isArray(rewards?.items) ? rewards.items : [];
  const redeemableRewards = allRewards.filter(item => getRewardPoints(item) <= balance);
  const nonRedeemableRewards = allRewards.filter(item => getRewardPoints(item) > balance);
  const tierProgress = deriveTierProgress(rewards?.tierProgress || {});
  const tierLevels = Array.isArray(tierProgress?.tiers) ? tierProgress.tiers : [];
  const totalAccumulatedPoints = Number(tierProgress?.totalAccumulatedPoints || 0);
  const nextTier = tierProgress?.nextTier || null;
  const progressPercent = Number(tierProgress?.pathPercent || 0);
  const maxTierThreshold = Number(tierLevels[tierLevels.length - 1]?.threshold || 1);
  const claimableTiers = Array.isArray(tierProgress?.claimableTiers)
    ? tierProgress.claimableTiers
    : [];
  const [now, setNow] = useState(Date.now());
  const [activeTierPopup, setActiveTierPopup] = useState(null);
  const [tierClaimingKey, setTierClaimingKey] = useState('');
  const [dismissedTierPopupKeys, setDismissedTierPopupKeys] = useState([]);

  useEffect(() => {
    if (!activeRewardRedemptions.length) {
      return;
    }

    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [activeRewardRedemptions.length]);

  useEffect(() => {
    if (!claimableTiers.length) {
      setActiveTierPopup(null);
      setDismissedTierPopupKeys(prev => (prev.length ? [] : prev));
      return;
    }

    const visibleClaimableTiers = claimableTiers.filter(
      tier => !dismissedTierPopupKeys.includes(tier.key)
    );

    if (!visibleClaimableTiers.length) {
      setActiveTierPopup(null);
      return;
    }

    if (
      !activeTierPopup?.key ||
      !visibleClaimableTiers.some(tier => tier.key === activeTierPopup.key)
    ) {
      setActiveTierPopup(visibleClaimableTiers[0]);
    }
  }, [activeTierPopup?.key, claimableTiers, dismissedTierPopupKeys]);

  const claimTierPopupBonus = async () => {
    if (!activeTierPopup?.key || tierClaimingKey) {
      return;
    }

    setTierClaimingKey(activeTierPopup.key);
    try {
      await onClaimTierBonus(activeTierPopup.key);
      setDismissedTierPopupKeys(prev => [...new Set([...prev, activeTierPopup.key])]);
      setActiveTierPopup(null);
    } catch (error) {
      const message = error?.message || localize('Impossibile riscattare il bonus tier.', 'Unable to redeem tier bonus.');
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
        window.alert(message);
      } else {
        Alert.alert(localize('Errore', 'Error'), message);
      }
    } finally {
      setTierClaimingKey('');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Modal
        visible={Boolean(activeTierPopup)}
        transparent
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View style={styles.tierPopupOverlay}>
          <View style={styles.tierPopupCard}>
            <Text style={styles.tierPopupEyebrow}>{localize('Nuovo livello raggiunto', 'New level reached')}</Text>
            <Text style={styles.tierPopupTitle}>
              {localize('Complimenti! Hai sbloccato il livello', 'Great! You unlocked tier')} {activeTierPopup?.name}
            </Text>
            <Text style={styles.tierPopupSubtitle}>
              {localize('Hai raggiunto', 'You reached')} {activeTierPopup?.threshold} {localize('punti accumulati.', 'total points.')}
            </Text>
            <Text style={styles.tierPopupBonus}>
              {localize('Premio disponibile', 'Available reward')}: +{activeTierPopup?.bonusPoints} {localize('punti bonus', 'bonus points')}
            </Text>

            <TouchableOpacity
              style={[styles.ctaButton, styles.fullWidthButton]}
              onPress={claimTierPopupBonus}
              disabled={Boolean(tierClaimingKey)}
            >
              {tierClaimingKey ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.ctaText}>{localize('Riscatta bonus livello', 'Redeem tier bonus')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>{localize('Il tuo saldo', 'Your balance')}</Text>
        <Text style={styles.rewardBalance}>{balance} pt</Text>
        <Text style={styles.badge}>{localize('Livello', 'Level')} {rewards?.status || 'Bronze'}</Text>
        <Text style={styles.subtleLight}>{localize('Punti accumulati totali', 'Total accumulated points')}: {totalAccumulatedPoints} pt</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Progressione livelli', 'Tier progress')}</Text>
        {nextTier ? (
          <Text style={styles.subtleText}>
            {localize('Ti mancano', 'You need')} {Math.max(Number(nextTier.remainingPoints || 0), 0)} pt {localize('per arrivare a', 'to reach')} {nextTier.name}
            {' '}{localize('e ottenere', 'and get')} +{Number(nextTier.bonusPoints || 0)} pt.
          </Text>
        ) : (
          <Text style={styles.successText}>{localize('Hai raggiunto il livello massimo Oro.', 'You reached the highest Gold tier.')}</Text>
        )}

        <View style={styles.tierTrackContainer}>
          <View style={styles.tierTrackBase} />
          <View
            style={[
              styles.tierTrackFill,
              { width: `${Math.max(Math.min(progressPercent, 100), 0)}%` },
            ]}
          />
          {tierLevels.map(level => {
            const left = maxTierThreshold > 0 ? `${(level.threshold / maxTierThreshold) * 100}%` : '0%';
            const markerStyle = level.achieved ? styles.tierTrackMarkerReached : styles.tierTrackMarkerPending;
            const tierColorStyle = level.key === 'bronze'
              ? styles.tierTrackToneBronze
              : level.key === 'silver'
                ? styles.tierTrackToneSilver
                : styles.tierTrackToneGold;
            return (
              <View key={level.key} style={[styles.tierTrackMarkerWrap, { left }]}>
                <View style={[styles.tierTrackMarker, markerStyle]} />
                <Text style={[styles.tierTrackLabel, tierColorStyle]}>{level.name}</Text>
                <Text style={[styles.tierTrackThreshold, tierColorStyle]}>{level.threshold} pt</Text>
              </View>
            );
          })}
        </View>
      </View>

      {activeRewardRedemptions.length ? (
        <View style={[styles.card, styles.activeRewardCard]}>
          <Text style={styles.sectionTitle}>{localize('Premi attivi', 'Active rewards')}</Text>
          {activeRewardRedemptions.map((item, index) => {
            const remainingMs = Math.max(item.expiresAt - now, 0);
            const totalSeconds = Math.ceil(remainingMs / 1000);
            const countdownMinutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
            const countdownSeconds = String(totalSeconds % 60).padStart(2, '0');
            const countdownLabel = `${countdownMinutes}:${countdownSeconds}`;

            return (
              <View key={item.id} style={index > 0 ? styles.activeRewardItem : null}>
                <View style={styles.activeRewardRow}>
                  <Text style={styles.activeRewardTitle}>{item.title}</Text>
                  <Text style={styles.activeRewardCode}>{localize('Codice', 'Code')}: {item.code}</Text>
                  <Text style={styles.activeRewardCountdown}>{countdownLabel}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
      {!activeRewardRedemptions.length && rewardExpiredNotice ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>{localize('Premio scaduto', 'Reward expired')}</Text>
        </View>
      ) : null}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Premi riscattabili', 'Redeemable rewards')}</Text>
        {redeemableRewards.length === 0 ? (
          <Text style={styles.subtleText}>{localize('Nessun premio riscattabile con il saldo attuale.', 'No rewards can be redeemed with your current balance.')}</Text>
        ) : null}
        {redeemableRewards.map(item => (
          <View key={item.id} style={styles.rewardCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rewardTitle}>{item.title}</Text>
              <Text style={styles.subtleText}>{item.description}</Text>
            </View>
            <TouchableOpacity style={styles.ctaButton} onPress={() => onRedeemReward(item)}>
              <Text style={styles.ctaText}>{localize('Riscatta', 'Redeem')} ({item.cost})</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Tutti i premi disponibili', 'All available rewards')}</Text>
        {nonRedeemableRewards.length === 0 ? (
          <Text style={styles.subtleText}>{localize('Nessun altro premio disponibile oltre ai riscattabili.', 'No additional rewards beyond redeemable ones.')}</Text>
        ) : null}
        {nonRedeemableRewards.map(item => {
          return (
            <View key={`all-${item.id}`} style={styles.rewardCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rewardTitle}>{item.title}</Text>
                <Text style={styles.subtleText}>{item.description}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <TouchableOpacity style={[styles.ctaButton, styles.disabledButton]} disabled>
                  <Text style={styles.ctaText}>{localize('Riscatta', 'Redeem')} ({item.cost})</Text>
                </TouchableOpacity>
                <Text style={styles.subtleText}>{localize('Punti insufficienti', 'Not enough points')}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

function RewardsHistoryScreen({ rewards }) {
  const rewardHistory = Array.isArray(rewards?.history) ? rewards.history : [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={[styles.sectionTitle, styles.sectionTitleLight]}>{localize('Storico premi', 'Rewards history')}</Text>
        <Text style={styles.subtleLight}>{localize('Elenco riscatti con dettaglio transazioni.', 'List of redemptions with transaction details.')}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Storico transazioni premi', 'Rewards transaction history')}</Text>
        {rewardHistory.length === 0 ? (
          <Text style={styles.subtleText}>{localize('Nessuna transazione registrata.', 'No transactions found.')}</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View style={styles.rewardHistoryTable}>
              <View style={[styles.rewardHistoryRow, styles.rewardHistoryHeaderRow]}>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColId]}>
                  {localize('ID transazione', 'Transaction ID')}
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColUser]}>
                  {localize('Utente', 'User')}
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColReward]}>
                  {localize('Premio', 'Reward')}
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColPoints]}>
                  {localize('Points', 'Points')}
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColBalance]}>
                  {localize('Nuovo saldo', 'New balance')}
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColDate]}>
                  {localize('Data', 'Date')}
                </Text>
              </View>

              {rewardHistory.map(item => (
                <View key={item.id} style={styles.rewardHistoryRow}>
                  <Text style={[styles.rewardHistoryCell, styles.rewardHistoryColId]}>
                    {item.transactionId}
                  </Text>
                  <Text style={[styles.rewardHistoryCell, styles.rewardHistoryColUser]}>
                    {item.userName}
                    {'\n'}
                    <Text style={styles.rewardHistorySecondaryText}>{item.userEmail}</Text>
                  </Text>
                  <Text style={[styles.rewardHistoryCell, styles.rewardHistoryColReward]}>
                    {item.rewardName}
                  </Text>
                  <Text style={[styles.rewardHistoryCell, styles.rewardHistoryColPoints]}>
                    -{item.pointsSpent} pt
                  </Text>
                  <Text style={[styles.rewardHistoryCell, styles.rewardHistoryColBalance]}>
                    {item.balanceAfter} pt
                  </Text>
                  <Text style={[styles.rewardHistoryCell, styles.rewardHistoryColDate]}>
                    {formatDateTime(item.createdAt)}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}
      </View>
    </ScrollView>
  );
}

function ChatScreen({
  messages,
  announcements,
  loading,
  announcementsLoading,
  error,
  announcementsError,
  onRefresh,
  onRefreshAnnouncements,
  onSend,
  onSendAnnouncement,
  inputValue,
  onChangeInput,
  announcementInput,
  onChangeAnnouncementInput,
  routeLabel,
  driverLabel,
  bookingStatus,
  availableBookings = [],
  availableThreads = [],
  onChangeTarget,
  activeBookingId,
  activeRideId,
  activeBooking,
  activeThread,
  onStartRide,
  onCompleteRide,
  rideLifecycleLoading,
  onDriverSpecialRequestDecision,
  onPassengerSpecialRequestPayment,
  actionLoading,
  notifications = [],
  notificationsLoading,
  notificationsVisible,
  onToggleNotifications,
  onRefreshSpecialRequests,
  onOpenNotification,
  unreadByBookingId = {},
  unreadByRideId = {},
  unreadCount = 0,
  chatStatusFilter,
  onChangeChatStatusFilter,
  onOpenPublicProfile,
  openPrivateChatSignal = 0,
  closePrivateChatSignal = 0,
  onPrivateChatVisibilityChange,
  onSubmitMessageReport,
  user
}) {
  const [driverReasons, setDriverReasons] = useState({});
  const [showPrivateChat, setShowPrivateChat] = useState(false);
  const [showPrivatePassengerMenu, setShowPrivatePassengerMenu] = useState(false);
  const [rightPaneMode, setRightPaneMode] = useState('chat'); // chat | notifications | specialRequests
  const [messageReportModalVisible, setMessageReportModalVisible] = useState(false);
  const [messageReportTermsModalVisible, setMessageReportTermsModalVisible] = useState(false);
  const [messageReportContextType, setMessageReportContextType] = useState('booking');
  const [messageReportSubject, setMessageReportSubject] = useState('');
  const [messageReportDescription, setMessageReportDescription] = useState('');
  const [messageReportTermsAccepted, setMessageReportTermsAccepted] = useState(false);
  const [messageReportSelectedIds, setMessageReportSelectedIds] = useState([]);
  const [messageReportSubmitting, setMessageReportSubmitting] = useState(false);
  const [messageReportError, setMessageReportError] = useState('');
  const [messageReportSuccess, setMessageReportSuccess] = useState('');
  const currentUserId = resolveEntityId(user?._id || user?.id);
  const resolvedActiveBookingId = activeBooking?.id || activeBooking?.bookingId || activeBookingId || null;
  const activeBookingDriverId = resolveEntityId(activeBooking?.driverId);
  const activeBookingPassengerId = resolveEntityId(activeBooking?.passengerId);
  const isCurrentUserDriverForActiveBooking = Boolean(
    currentUserId
    && activeBookingDriverId
    && String(activeBookingDriverId) === String(currentUserId)
  );
  const isCurrentUserPassengerForActiveBooking = Boolean(
    currentUserId
    && activeBookingPassengerId
    && String(activeBookingPassengerId) === String(currentUserId)
  );
  const activeBookingStatus = String(activeBooking?.status || '').toLowerCase();
  const activeSpecialRequestStatus = String(activeBooking?.specialRequestStatus || '').toLowerCase();
  const activeThreadStatus = String(activeThread?.status || activeBooking?.rideStatus || '').toLowerCase();
  const isCurrentUserDriverForThread = Boolean(
    currentUserId
    && resolveEntityId(activeThread?.driverId)
    && String(resolveEntityId(activeThread?.driverId)) === String(currentUserId)
  );

  const progressSteps = ['in_programma', 'iniziata', 'conclusa'];
  const progressStepIndex = activeThreadStatus === 'completed'
    ? 2
    : activeThreadStatus === 'in_progress'
      ? 1
      : 0;
  const isActiveThreadToday = (() => {
    const rawDate = activeThread?.rawDate || activeBooking?.rawDate || null;
    if (!rawDate) {
      return false;
    }
    const target = new Date(rawDate);
    const now = new Date();
    return target.getDate() === now.getDate()
      && target.getMonth() === now.getMonth()
      && target.getFullYear() === now.getFullYear();
  })();

  useEffect(() => {
    setShowPrivateChat(false);
    setShowPrivatePassengerMenu(false);
    setRightPaneMode('chat');
  }, [activeRideId]);

  useEffect(() => {
    if (openPrivateChatSignal > 0) {
      setShowPrivateChat(true);
    }
  }, [openPrivateChatSignal]);

  useEffect(() => {
    if (closePrivateChatSignal > 0) {
      setShowPrivateChat(false);
      setShowPrivatePassengerMenu(false);
    }
  }, [closePrivateChatSignal]);

  useEffect(() => {
    onPrivateChatVisibilityChange?.({
      visible: showPrivateChat,
      bookingId: resolvedActiveBookingId || null,
    });
  }, [onPrivateChatVisibilityChange, resolvedActiveBookingId, showPrivateChat]);

  const getBookingIdFromMessage = useCallback((msg) => {
    if (!msg) {
      return null;
    }
    if (msg.booking && typeof msg.booking === 'object') {
      return msg.booking._id || msg.booking.id || null;
    }
    return msg.booking || msg.metadata?.bookingId || null;
  }, []);

  const getMessageTypeLabel = (type) => {
    if (type === 'special_request_notification') return localize('Richiesta speciale', 'Special request');
    if (type === 'special_request_driver_decision') return localize("Decisione dell'autista", 'Driver decision');
    if (type === 'special_request_passenger_decision') return localize('Risposta passeggero', 'Passenger response');
    if (type === 'additional_request_submitted') return localize('Richiesta extra', 'Extra request');
    if (type === 'additional_request_surcharge_proposed') return localize('Proposta supplemento', 'Surcharge proposal');
    if (type === 'additional_request_passenger_decision') return localize('Decisione passeggero', 'Passenger decision');
    if (type === 'additional_request_payment') return localize('Pagamento supplementi', 'Surcharge payment');
    if (type === 'system') return localize('Sistema', 'System');
    return '';
  };
  const isSpecialRequestNotification = useCallback((item) => {
    const type = String(item?.type || '').toLowerCase();
    if (type === 'special_request_notification') {
      return true;
    }
    return /^richiesta speciale:/i.test(String(item?.text || '').trim());
  }, []);
  const specialRequestNotifications = useMemo(
    () => notifications.filter(isSpecialRequestNotification),
    [isSpecialRequestNotification, notifications]
  );
  const regularNotifications = useMemo(
    () => notifications.filter((item) => !isSpecialRequestNotification(item)),
    [isSpecialRequestNotification, notifications]
  );
  const regularUnreadCount = regularNotifications.length;
  const extractSpecialRequestBody = useCallback((value) => {
    const text = String(value || '').trim();
    if (!text) {
      return '';
    }
    return text.replace(/^richiesta speciale:\s*/i, '').trim() || text;
  }, []);
  const sanitizeSenderLabel = useCallback((value) => {
    const label = String(value || '').trim();
    if (!label) {
      return '';
    }
    if (label.includes('@')) {
      return '';
    }
    const normalized = label.toLowerCase();
    if (
      normalized === 'utente'
      || normalized === 'autista'
      || normalized === 'passeggero'
      || normalized === 'partecipante'
    ) {
      return '';
    }
    return label;
  }, []);
  const passengerIndexByBookingId = useMemo(() => {
    const map = new Map();
    (activeThread?.privateBookings || []).forEach((booking, index) => {
      const bookingId = booking?.id || booking?.bookingId || null;
      if (!bookingId) {
        return;
      }
      map.set(String(bookingId), index);
    });
    return map;
  }, [activeThread?.privateBookings]);
  const passengerNameByBookingId = useMemo(() => {
    const map = new Map();
    const addBookingName = (booking) => {
      const bookingId = booking?.id || booking?.bookingId || null;
      if (!bookingId) {
        return;
      }
      const name = sanitizeSenderLabel(
        booking?.passengerName
        || booking?.passenger?.name
        || booking?.passengerId?.name
      );
      if (name) {
        map.set(String(bookingId), name);
      }
    };

    (activeThread?.privateBookings || []).forEach(addBookingName);
    (availableBookings || []).forEach(addBookingName);
    (activeThread?.participants || []).forEach((participant) => {
      const bookingId = participant?.bookingId || null;
      if (!bookingId) {
        return;
      }
      const name = sanitizeSenderLabel(participant?.name);
      if (name) {
        map.set(String(bookingId), name);
      }
    });

    return map;
  }, [activeThread?.participants, activeThread?.privateBookings, availableBookings, sanitizeSenderLabel]);
  const getBookingPassengerDisplayName = useCallback((booking, index = null) => {
    if (!booking) {
      return '';
    }

    const bookingId = booking?.id || booking?.bookingId || null;
    if (bookingId) {
      const cachedName = passengerNameByBookingId.get(String(bookingId));
      if (cachedName) {
        return cachedName;
      }
    }

    const normalizedName = sanitizeSenderLabel(
      booking.passengerName
      || booking.passenger?.name
      || booking.passengerId?.name
      || booking.sender?.name
    );
    if (normalizedName) {
      return normalizedName;
    }

    const resolvedIndex = index !== null && index !== undefined
      ? index
      : (bookingId ? passengerIndexByBookingId.get(String(bookingId)) : null);
    if (resolvedIndex !== null && resolvedIndex !== undefined) {
      return `${localize('Passeggero', 'Passenger')} ${Number(resolvedIndex) + 1}`;
    }

    return localize('Passeggero', 'Passenger');
  }, [passengerIndexByBookingId, passengerNameByBookingId, sanitizeSenderLabel]);
  const resolveNameFromBooking = useCallback((booking, senderId) => {
    if (!booking || !senderId) {
      return '';
    }

    const normalizedSenderId = String(senderId);
    const bookingDriverId = resolveEntityId(booking.driverId);
    if (bookingDriverId && String(bookingDriverId) === normalizedSenderId) {
      return sanitizeSenderLabel(booking.driver || booking.driverName || activeThread?.driverName || driverLabel);
    }

    const bookingPassengerId = resolveEntityId(booking.passengerId);
    if (bookingPassengerId && String(bookingPassengerId) === normalizedSenderId) {
      return getBookingPassengerDisplayName(booking);
    }

    return '';
  }, [activeThread?.driverName, driverLabel, getBookingPassengerDisplayName, sanitizeSenderLabel]);
  const resolveSenderLabel = useCallback((item, bookingHint = null) => {
    if (isAutomatedChatMessage(item?.type)) {
      return 'bot';
    }

    const senderId = resolveEntityId(item?.sender);
    if (senderId && currentUserId && String(senderId) === String(currentUserId)) {
      return sanitizeSenderLabel(user?.name)
        || resolveNameFromBooking(bookingHint, senderId)
        || localize('Io', 'Me');
    }

    const directLabel = sanitizeSenderLabel(item?.sender?.name) || sanitizeSenderLabel(item?.author);
    if (directLabel) {
      return directLabel;
    }

    if (senderId) {
      const fromHint = resolveNameFromBooking(bookingHint, senderId);
      if (fromHint) {
        return fromHint;
      }

      const matchedBooking = availableBookings.find((bookingItem) => {
        const bookingDriverId = resolveEntityId(bookingItem.driverId);
        const bookingPassengerId = resolveEntityId(bookingItem.passengerId);
        return String(bookingDriverId || '') === String(senderId) || String(bookingPassengerId || '') === String(senderId);
      });
      const fromMatchedBooking = resolveNameFromBooking(matchedBooking, senderId);
      if (fromMatchedBooking) {
        return fromMatchedBooking;
      }
    }

    if (bookingHint) {
      const hintDriverId = resolveEntityId(bookingHint.driverId);
      const hintPassengerId = resolveEntityId(bookingHint.passengerId);
      if (currentUserId && hintDriverId && String(hintDriverId) === String(currentUserId)) {
        return getBookingPassengerDisplayName(bookingHint) || localize('Nome non disponibile', 'Name not available');
      }
      if (currentUserId && hintPassengerId && String(hintPassengerId) === String(currentUserId)) {
        return sanitizeSenderLabel(bookingHint.driver || bookingHint.driverName || activeThread?.driverName || driverLabel)
          || localize('Nome non disponibile', 'Name not available');
      }
    }

    if (isCurrentUserDriverForActiveBooking) {
      const firstParticipantName = sanitizeSenderLabel(activeThread?.participants?.[0]?.name);
      return getBookingPassengerDisplayName(activeBooking)
        || firstParticipantName
        || localize('Nome non disponibile', 'Name not available');
    }

    return sanitizeSenderLabel(activeThread?.driverName || driverLabel) || localize('Nome non disponibile', 'Name not available');
  }, [
    activeBooking?.passengerName,
    activeThread?.driverName,
    activeThread?.participants,
    availableBookings,
    currentUserId,
    driverLabel,
    getBookingPassengerDisplayName,
    isCurrentUserDriverForActiveBooking,
    resolveNameFromBooking,
    sanitizeSenderLabel,
    user?.name,
  ]);
  const reportablePrivateMessages = useMemo(() => {
    const source = Array.isArray(messages) ? messages : [];

    return source
      .map((msg, index) => {
        const messageId = msg?._id || msg?.id || `msg-${index}`;
        if (!messageId) {
          return null;
        }

        const bookingId = getBookingIdFromMessage(msg);
        if (resolvedActiveBookingId && bookingId && String(bookingId) !== String(resolvedActiveBookingId)) {
          return null;
        }

        const text = String(msg?.text || msg?.message || '').trim();
        if (!text) {
          return null;
        }

        const linkedBooking = availableBookings.find(booking => (
          String(booking.id) === String(bookingId)
          || String(booking.bookingId) === String(bookingId)
        )) || (activeBooking && String(activeBooking.id) === String(bookingId) ? activeBooking : null);
        const author = resolveSenderLabel(msg, linkedBooking);

        return {
          id: String(messageId),
          text,
          author,
          timestamp: msg?.timestamp || msg?.createdAt || msg?.time || null,
        };
      })
      .filter(Boolean);
  }, [activeBooking, availableBookings, getBookingIdFromMessage, messages, resolveSenderLabel, resolvedActiveBookingId]);

  const reportableAnnouncementMessages = useMemo(() => {
    const source = Array.isArray(announcements) ? announcements : [];

    return source
      .map((item, index) => {
        const messageId = item?._id || item?.id || `announcement-${index}`;
        if (!messageId) {
          return null;
        }

        const text = String(item?.text || item?.message || '').trim();
        if (!text) {
          return null;
        }

        const author = resolveSenderLabel(item, activeBooking || null);
        return {
          id: String(messageId),
          text,
          author,
          timestamp: item?.timestamp || item?.createdAt || item?.time || null,
        };
      })
      .filter(Boolean);
  }, [activeBooking, announcements, resolveSenderLabel]);

  const activeMessageReportContextType = messageReportContextType === 'ride_announcements'
    ? 'ride_announcements'
    : 'booking';
  const activeReportableMessages = activeMessageReportContextType === 'ride_announcements'
    ? reportableAnnouncementMessages
    : reportablePrivateMessages;
  const hasReportableMessages = activeReportableMessages.length > 0;

  const toggleMessageForReport = useCallback((messageId) => {
    const normalizedId = String(messageId || '').trim();
    if (!normalizedId) {
      return;
    }

    setMessageReportSelectedIds((prev) => {
      if (prev.includes(normalizedId)) {
        return prev.filter((item) => item !== normalizedId);
      }

      if (prev.length >= REPORT_CHAT_CONTEXT_MAX_MESSAGES) {
        showDialog(
          localize('Limite raggiunto', 'Limit reached'),
          localize(
            `Puoi selezionare al massimo ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messaggi.`,
            `You can select at most ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messages.`
          )
        );
        return prev;
      }

      return [...prev, normalizedId];
    });
  }, []);

  const closeMessageReportModal = useCallback(() => {
    setMessageReportModalVisible(false);
    setMessageReportTermsModalVisible(false);
    setMessageReportContextType('booking');
    setMessageReportSubject('');
    setMessageReportDescription('');
    setMessageReportTermsAccepted(false);
    setMessageReportSelectedIds([]);
    setMessageReportError('');
    setMessageReportSuccess('');
  }, []);

  const openMessageReportModal = useCallback((contextType = 'booking') => {
    const resolvedContextType = contextType === 'ride_announcements'
      ? 'ride_announcements'
      : 'booking';
    const isAnnouncementsContext = resolvedContextType === 'ride_announcements';
    const hasContext = isAnnouncementsContext ? Boolean(activeRideId) : Boolean(resolvedActiveBookingId);
    const reportableMessages = isAnnouncementsContext
      ? reportableAnnouncementMessages
      : reportablePrivateMessages;

    if (!hasContext) {
      showDialog(
        localize('Seleziona una chat', 'Select a chat'),
        isAnnouncementsContext
          ? localize(
            'Apri prima la sezione avvisi del viaggio per segnalare uno o più messaggi.',
            'Open trip notices first to report one or more messages.'
          )
          : localize(
            'Apri prima una chat privata per segnalare uno o più messaggi.',
            'Open a private chat first to report one or more messages.'
          )
      );
      return;
    }

    if (!reportableMessages.length) {
      showDialog(
        localize('Nessun messaggio disponibile', 'No messages available'),
        isAnnouncementsContext
          ? localize(
            'Non ci sono messaggi segnalabili nella sezione avvisi.',
            'There are no reportable messages in notices.'
          )
          : localize(
            'Non ci sono messaggi segnalabili in questa chat privata.',
            'There are no reportable messages in this private chat.'
          )
      );
      return;
    }

    setMessageReportContextType(resolvedContextType);
    setMessageReportError('');
    setMessageReportSuccess('');
    setMessageReportSelectedIds([]);
    setMessageReportModalVisible(true);
  }, [activeRideId, reportableAnnouncementMessages, reportablePrivateMessages, resolvedActiveBookingId]);

  const handleSubmitMessageReport = useCallback(async () => {
    const normalizedSubject = String(messageReportSubject || '').trim();
    const normalizedDescription = String(messageReportDescription || '').trim();
    const contextType = messageReportContextType === 'ride_announcements'
      ? 'ride_announcements'
      : 'booking';

    if (!normalizedSubject || !normalizedDescription) {
      setMessageReportError(localize(
        'Inserisci oggetto e descrizione prima di inviare la segnalazione.',
        'Please add subject and description before sending the report.'
      ));
      return;
    }

    if (!messageReportSelectedIds.length) {
      setMessageReportError(localize(
        'Seleziona almeno un messaggio da segnalare.',
        'Select at least one message to report.'
      ));
      return;
    }

    if (!messageReportTermsAccepted) {
      setMessageReportError(localize(
        'Devi accettare i termini della segnalazione per inviare il report.',
        'You must accept report terms before sending.'
      ));
      return;
    }

    if (typeof onSubmitMessageReport !== 'function') {
      setMessageReportError(localize(
        'Funzione di segnalazione non disponibile al momento.',
        'Report function is currently unavailable.'
      ));
      return;
    }

    setMessageReportSubmitting(true);
    setMessageReportError('');
    setMessageReportSuccess('');
    try {
      const ticketCode = await onSubmitMessageReport({
        subject: normalizedSubject,
        description: normalizedDescription,
        contextType,
        bookingId: contextType === 'booking' ? resolvedActiveBookingId : null,
        rideId: activeRideId || null,
        routeLabel: routeLabel || '',
        selectedMessageIds: messageReportSelectedIds,
      });

      setMessageReportSuccess(localize(
        `Segnalazione inviata con successo. Ticket ${ticketCode}.`,
        `Report sent successfully. Ticket ${ticketCode}.`
      ));
      showDialog(
        localize('Segnalazione inviata', 'Report sent'),
        localize(
          `Ticket ${ticketCode} creato con successo.`,
          `Ticket ${ticketCode} created successfully.`
        )
      );
      closeMessageReportModal();
    } catch (submitError) {
      setMessageReportError(submitError?.message || localize(
        'Impossibile inviare la segnalazione.',
        'Unable to send the report.'
      ));
    } finally {
      setMessageReportSubmitting(false);
    }
  }, [
    activeRideId,
    closeMessageReportModal,
    messageReportContextType,
    messageReportDescription,
    messageReportSelectedIds,
    messageReportSubject,
    messageReportTermsAccepted,
    onSubmitMessageReport,
    resolvedActiveBookingId,
    routeLabel,
  ]);

  useEffect(() => {
    const availableIds = new Set(activeReportableMessages.map((item) => String(item.id)));
    setMessageReportSelectedIds(prev => prev.filter((item) => availableIds.has(String(item))));
  }, [activeReportableMessages]);

  useEffect(() => {
    if (!messageReportModalVisible) {
      return;
    }

    if (activeMessageReportContextType === 'booking' && !showPrivateChat) {
      closeMessageReportModal();
    }
  }, [activeMessageReportContextType, closeMessageReportModal, messageReportModalVisible, showPrivateChat]);

  const privateChatBookingOptions = useMemo(() => {
    return (activeThread?.privateBookings || [])
      .map((booking, index) => {
        const bookingId = booking.id || booking.bookingId || null;
        if (!bookingId) {
          return null;
        }
        return {
          ...booking,
          bookingId,
          bookingKey: String(bookingId),
          label: getBookingPassengerDisplayName(booking, index),
          unreadBooking: Number(unreadByBookingId[String(bookingId)] || 0),
        };
      })
      .filter(Boolean);
  }, [activeThread?.privateBookings, getBookingPassengerDisplayName, unreadByBookingId]);
  const selectedPrivateChatBooking = useMemo(() => {
    return privateChatBookingOptions.find(
      item => String(item.bookingId) === String(activeBookingId)
    ) || privateChatBookingOptions[0] || null;
  }, [activeBookingId, privateChatBookingOptions]);
  useEffect(() => {
    if (!showPrivateChat || !isCurrentUserDriverForThread) {
      setShowPrivatePassengerMenu(false);
    }
  }, [isCurrentUserDriverForThread, showPrivateChat]);
  useEffect(() => {
    setShowPrivatePassengerMenu(false);
  }, [activeBookingId]);

  const unreadPrivateCount = (activeThread?.privateBookings || []).reduce((acc, booking) => (
    acc + Number(unreadByBookingId[String(booking.id || booking.bookingId)] || 0)
  ), 0);
  const hasActiveSelection = Boolean(activeRideId && activeThread);
  const canDriverDecideSpecialRequest = Boolean(
    resolvedActiveBookingId
    && isCurrentUserDriverForActiveBooking
    && activeBookingStatus === 'pending_special_request'
    && activeSpecialRequestStatus === 'pending_driver_review'
    && !isTripConcludedForRequests({
      rideStatus: activeThreadStatus || activeBooking?.rideStatus,
      rawDate: activeThread?.rawDate || activeBooking?.rawDate,
    })
  );
  const canPassengerPayAcceptedSpecialRequest = Boolean(
    resolvedActiveBookingId
    && isCurrentUserPassengerForActiveBooking
    && (activeBookingStatus === 'pending' || activeBookingStatus === 'pending_special_request')
    && activeSpecialRequestStatus === 'accepted'
    && !isTripConcludedForRequests({
      rideStatus: activeThreadStatus || activeBooking?.rideStatus,
      rawDate: activeThread?.rawDate || activeBooking?.rawDate,
    })
  );
  const canManageSpecialRequests = user?.role === 'driver';
  const pendingDriverSpecialRequests = useMemo(() => {
    if (!canManageSpecialRequests || !currentUserId) {
      return [];
    }

    return availableBookings
      .filter((bookingItem) => {
        const bookingStatus = String(bookingItem?.status || '').toLowerCase();
        const specialStatus = String(bookingItem?.specialRequestStatus || '').toLowerCase();
        const bookingDriverId = resolveEntityId(bookingItem?.driverId);
        const isDriverOwner = bookingDriverId && String(bookingDriverId) === String(currentUserId);
        const rideStatus = String(bookingItem?.rideStatus || bookingItem?.ride?.status || '').toLowerCase();
        const rawDate = bookingItem?.rawDate || bookingItem?.time || null;
        const isArchived = isTripConcludedForRequests({ rideStatus, rawDate });
        return isDriverOwner
          && bookingStatus === 'pending_special_request'
          && specialStatus === 'pending_driver_review'
          && !isArchived;
      })
      .sort((left, right) => new Date(left?.rawDate || 0).getTime() - new Date(right?.rawDate || 0).getTime());
  }, [availableBookings, canManageSpecialRequests, currentUserId]);
  const pendingDriverSpecialRequestsWithFallback = useMemo(() => {
    if (!canManageSpecialRequests) {
      return [];
    }

    const toTimestamp = (value) => {
      const parsed = new Date(value || 0).getTime();
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const existingBookingIds = new Set(
      pendingDriverSpecialRequests
        .map(item => item?.id || item?.bookingId)
        .filter(Boolean)
        .map(value => String(value))
    );

    const fallbackRequests = specialRequestNotifications
      .filter((item) => {
        const bookingId = item?.bookingId;
        if (!bookingId) {
          return true;
        }
        return !existingBookingIds.has(String(bookingId));
      })
      .map((item, index) => {
        const bookingId = item?.bookingId || null;
        const senderName = sanitizeSenderLabel(item?.sender?.name) || localize('Passeggero', 'Passenger');
        const senderId = resolveEntityId(item?.sender) || null;
        const [fromRaw = '', toRaw = ''] = String(item?.routeLabel || '').split('→');
        const timestamp = item?.timestamp || item?.createdAt || null;
        return {
          id: bookingId,
          bookingId,
          from: fromRaw.trim() || 'Partenza',
          to: toRaw.trim() || 'Destinazione',
          date: timestamp ? formatDate(timestamp) : '',
          time: timestamp ? formatTime(timestamp) : '',
          rawDate: timestamp || null,
          passengerName: senderName,
          passengerId: senderId,
          specialRequestText: extractSpecialRequestBody(item?.text),
          _fallbackIndex: index,
        };
      });

    return [...pendingDriverSpecialRequests, ...fallbackRequests]
      .sort((left, right) => {
        const timestampDiff = toTimestamp(right?.rawDate || right?.time) - toTimestamp(left?.rawDate || left?.time);
        if (timestampDiff !== 0) {
          return timestampDiff;
        }
        return Number(left?._fallbackIndex || 0) - Number(right?._fallbackIndex || 0);
      })
      .map(({ _fallbackIndex, ...item }) => item);
  }, [
    canManageSpecialRequests,
    extractSpecialRequestBody,
    pendingDriverSpecialRequests,
    sanitizeSenderLabel,
    specialRequestNotifications,
  ]);
  const pendingSpecialReasonKey = `pending-special-${resolvedActiveBookingId || 'none'}`;

  useEffect(() => {
    if (!canManageSpecialRequests && rightPaneMode === 'specialRequests') {
      setRightPaneMode('chat');
    }
  }, [canManageSpecialRequests, rightPaneMode]);

  const shouldShowNotificationsPane = rightPaneMode === 'notifications';
  const shouldShowSpecialRequestsPane = rightPaneMode === 'specialRequests';
  const shouldShowChatPane = !shouldShowNotificationsPane && !shouldShowSpecialRequestsPane;

  return (
    <View style={styles.chatPageContainer}>
      <View style={styles.chatLayout}>
        <View style={styles.chatSidebar}>
          <Text style={styles.sectionTitle}>{localize('Viaggi', 'Trips')}</Text>
          <View style={styles.chatSidebarActionRow}>
            <TouchableOpacity
              style={[styles.chatNotificationButton, styles.chatNotificationButtonSidebar, styles.chatSidebarActionButton]}
              onPress={() => {
                const nextMode = rightPaneMode === 'notifications' ? 'chat' : 'notifications';
                setRightPaneMode(nextMode);
                if (nextMode === 'notifications') {
                  onToggleNotifications?.();
                }
              }}
            >
              <Text style={styles.link}>{localize('Notifiche', 'Notifications')}</Text>
              {regularUnreadCount > 0 ? <View style={styles.unreadDotLarge} /> : null}
            </TouchableOpacity>
            {canManageSpecialRequests ? (
              <TouchableOpacity
                style={[styles.chatNotificationButton, styles.chatNotificationButtonSidebar, styles.chatSidebarActionButton]}
                onPress={() => {
                  const nextMode = rightPaneMode === 'specialRequests' ? 'chat' : 'specialRequests';
                  setRightPaneMode(nextMode);
                  if (nextMode === 'specialRequests') {
                    onRefreshSpecialRequests?.();
                  }
                }}
              >
                <Text style={styles.link}>{localize('Gestisci richieste', 'Manage requests')}</Text>
                {pendingDriverSpecialRequestsWithFallback.length > 0 ? <View style={styles.unreadDotLarge} /> : null}
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={styles.chatFilterRow}>
            {TRIP_FILTER_OPTIONS.map((option) => {
              const isActive = chatStatusFilter === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={[styles.tripFilterChip, isActive && styles.tripFilterChipActive]}
                  onPress={() => onChangeChatStatusFilter?.(option.value)}
                >
                  <Text style={[styles.tripFilterChipText, isActive && styles.tripFilterChipTextActive]}>
                    {getTripFilterLabel(option.value)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {!availableThreads.length ? (
            <Text style={styles.subtleText}>{localize('Nessun viaggio disponibile in chat.', 'No trips available in chat.')}</Text>
          ) : null}
          <ScrollView style={styles.chatThreadList}>
            {availableThreads.map((thread) => {
              const isActive = String(thread.rideId) === String(activeRideId);
              const threadStatus = getStatusProps(thread.status);
              const unreadCountForRide = Number(unreadByRideId[String(thread.rideId)] || 0);
              return (
                <TouchableOpacity
                  key={thread.rideId}
                  style={[styles.chatThreadItem, isActive && styles.chatThreadItemActive]}
                  onPress={() => onChangeTarget(isActive ? null : { rideId: thread.rideId })}
                >
                  <View style={styles.chatThreadHeader}>
                    <Text style={styles.chatThreadRoute}>{thread.from} → {thread.to}</Text>
                    {unreadCountForRide > 0 ? <View style={styles.unreadDot} /> : null}
                  </View>
                  <Text style={styles.subtleText}>{thread.date} · {thread.time}</Text>
                  <Text style={threadStatus.style}>{threadStatus.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.chatMainPane}>
          {shouldShowNotificationsPane ? (
            <View style={[styles.chatPrivateCard, styles.chatPrivateCardExpanded]}>
              <View style={styles.cardHeader}>
                <Text style={styles.summaryLabel}>{localize('Notifiche', 'Notifications')}</Text>
                <View style={styles.inlineInputs}>
                  <TouchableOpacity style={styles.linkButton} onPress={() => onToggleNotifications?.()}>
                    <Text style={styles.link}>{localize('Aggiorna', 'Refresh')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.linkButton} onPress={() => setRightPaneMode('chat')}>
                    <Text style={styles.link}>{localize('Chiudi', 'Close')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {notificationsLoading ? <ActivityIndicator color="#0a8f4b" /> : null}
              {!regularNotifications.length ? <Text style={styles.subtleText}>{localize('Nessuna notifica non letta.', 'No unread notifications.')}</Text> : null}
              <ScrollView style={{ maxHeight: 520 }}>
                {regularNotifications.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.notificationItem}
                    onPress={() => {
                      onOpenNotification?.(item);
                      setRightPaneMode('chat');
                    }}
                  >
                    <Text style={styles.summaryLabel}>{resolveSenderLabel(item)}</Text>
                    <Text style={styles.subtleText}>{item.routeLabel}</Text>
                    <Text style={styles.subtleText}>{item.text}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          ) : shouldShowSpecialRequestsPane ? (
            <View style={[styles.chatPrivateCard, styles.chatPrivateCardExpanded]}>
              <View style={styles.cardHeader}>
                <Text style={styles.summaryLabel}>{localize('Richieste speciali', 'Special requests')}</Text>
                <View style={styles.inlineInputs}>
                  <TouchableOpacity style={styles.linkButton} onPress={() => onRefreshSpecialRequests?.()}>
                    <Text style={styles.link}>{localize('Aggiorna', 'Refresh')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.linkButton} onPress={() => setRightPaneMode('chat')}>
                    <Text style={styles.link}>{localize('Chiudi', 'Close')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {!canManageSpecialRequests ? (
                <Text style={styles.subtleText}>{localize('Solo gli autisti possono gestire le richieste.', 'Only drivers can manage requests.')}</Text>
              ) : !pendingDriverSpecialRequestsWithFallback.length ? (
                <Text style={styles.subtleText}>{localize('Nessuna richiesta speciale in attesa.', 'No special requests pending.')}</Text>
              ) : (
                <ScrollView style={{ maxHeight: 560 }}>
                  {pendingDriverSpecialRequestsWithFallback.map((requestItem, index) => {
                    const bookingId = requestItem.id || requestItem.bookingId;
                    const reasonKey = `chat-main-special-${bookingId || index}`;
                    const reason = driverReasons[reasonKey] || '';
                    return (
                      <View key={`chat-special-${bookingId || index}`} style={styles.specialRequestDecisionCard}>
                        <Text style={styles.summaryLabel}>{requestItem.from} → {requestItem.to}</Text>
                        <Text style={styles.subtleText}>
                          {requestItem.date && requestItem.time ? `${requestItem.date} · ${requestItem.time}` : localize('Nuova richiesta speciale', 'New special request')}
                        </Text>
                        {requestItem.passengerId ? (
                          <TouchableOpacity
                            onPress={() => onOpenPublicProfile?.(
                              requestItem.passengerId,
                              requestItem.passengerName || localize('Passeggero', 'Passenger')
                            )}
                          >
                            <Text style={styles.profileLinkText}>
                              {localize('Passeggero', 'Passenger')}: {requestItem.passengerName || localize('Passeggero', 'Passenger')}
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <Text style={styles.subtleText}>
                            {localize('Passeggero', 'Passenger')}: {requestItem.passengerName || localize('Passeggero', 'Passenger')}
                          </Text>
                        )}
                        <Text style={styles.subtleText}>
                          {localize('Richiesta', 'Request')}: {requestItem.specialRequestText || requestItem.specialRequest?.text || localize('Non disponibile', 'Not available')}
                        </Text>
                        <TextInput
                          style={[styles.inputField, styles.specialRequestCompactInput]}
                          placeholder={localize('Motivazione (obbligatoria se rifiuti)', 'Reason (required if you reject)')}
                          placeholderTextColor="#6b7280"
                          value={reason}
                          onChangeText={(value) => setDriverReasons(prev => ({ ...prev, [reasonKey]: value }))}
                        />
                        <View style={styles.inlineInputs}>
                          <TouchableOpacity
                            style={[styles.ctaButton, styles.smallButton, actionLoading && styles.disabledButton]}
                            onPress={() => onDriverSpecialRequestDecision?.({ bookingId, decision: 'accept' })}
                            disabled={actionLoading || !bookingId}
                          >
                            <Text style={styles.ctaText}>{localize('Accetta richiesta', 'Accept request')}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, actionLoading && styles.disabledButton]}
                            onPress={() => {
                              const normalizedReason = String(reason || '').trim();
                              if (!normalizedReason) {
                                showDialog(localize('Motivazione richiesta', 'Reason required'), localize('Inserisci il motivo del rifiuto.', 'Enter the rejection reason.'));
                                return;
                              }
                              onDriverSpecialRequestDecision?.({
                                bookingId,
                                decision: 'reject',
                                reason: normalizedReason,
                              });
                            }}
                            disabled={actionLoading || !bookingId}
                          >
                            <Text style={styles.ctaText}>{localize('Rifiuta richiesta', 'Reject request')}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : shouldShowChatPane && hasActiveSelection ? (
            <>
          <View style={styles.chatMainHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>{routeLabel}</Text>
              <TouchableOpacity onPress={() => onOpenPublicProfile?.(activeThread?.driverId || activeBooking?.driverId, driverLabel)}>
                <Text style={styles.profileLinkText}>{localize('Autista', 'Driver')}: {driverLabel}</Text>
              </TouchableOpacity>
            </View>
            {bookingStatus ? <Text style={bookingStatus.style}>{bookingStatus.label}</Text> : null}
          </View>

          <View style={styles.chatProgressCard}>
            <Text style={styles.summaryLabel}>{localize('Stato corsa', 'Ride status')}</Text>
            <View style={styles.progressRow}>
              {progressSteps.map((step, index) => {
                const reached = index <= progressStepIndex;
                const label = step === 'in_programma'
                  ? 'In programma'
                  : step === 'iniziata'
                    ? 'Iniziata'
                    : 'Conclusa';
                return (
                  <View key={step} style={styles.progressStepWrap}>
                    <View style={styles.progressStepTop}>
                      {index < progressSteps.length - 1 ? (
                        <View
                          style={[
                            styles.progressStepConnector,
                            index < progressStepIndex && styles.progressStepConnectorActive,
                          ]}
                        />
                      ) : null}
                      <View style={[styles.progressStepDot, reached && styles.progressStepDotActive]} />
                    </View>
                    <Text style={[styles.progressStepLabel, reached && styles.progressStepLabelActive]}>{label}</Text>
                  </View>
                );
              })}
            </View>
            {isCurrentUserDriverForThread ? (
              <View style={styles.inlineInputs}>
                {activeThreadStatus === 'scheduled' && isActiveThreadToday ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, rideLifecycleLoading === `start-${activeThread?.rideId}` && styles.disabledButton]}
                    onPress={() => onStartRide?.(activeThread?.rideId)}
                    disabled={rideLifecycleLoading === `start-${activeThread?.rideId}`}
                  >
                    <Text style={styles.ctaText}>{localize('Inizia corsa', 'Start ride')}</Text>
                  </TouchableOpacity>
                ) : null}
                {activeThreadStatus === 'in_progress' ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, rideLifecycleLoading === `complete-${activeThread?.rideId}` && styles.disabledButton]}
                    onPress={() => onCompleteRide?.(activeThread?.rideId)}
                    disabled={rideLifecycleLoading === `complete-${activeThread?.rideId}`}
                  >
                    <Text style={styles.ctaText}>{localize('Termina corsa', 'End ride')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>

	          {!showPrivateChat ? (
	            <>
	              <View style={styles.chatAnnouncementCard}>
	                <View style={styles.cardHeader}>
                  <Text style={styles.summaryLabel}>{localize('Avvisi corsa', 'Ride notices')}</Text>
                  <View style={styles.inlineInputs}>
	                    <TouchableOpacity style={styles.linkButton} onPress={onRefreshAnnouncements}>
                      <Text style={styles.link}>{localize('Aggiorna', 'Refresh')}</Text>
	                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.linkButton}
                      onPress={() => openMessageReportModal('ride_announcements')}
                    >
                      <Text style={styles.link}>{localize('Segnala un messaggio', 'Report a message')}</Text>
                    </TouchableOpacity>
                  </View>
	                </View>
	                {announcementsError ? <Text style={styles.errorText}>{announcementsError}</Text> : null}
	                <ScrollView style={{ maxHeight: 160 }}>
                  {!announcements?.length ? <Text style={styles.subtleText}>{localize('Nessun avviso pubblicato.', 'No notices posted.')}</Text> : null}
	                  {announcements?.map((item, index) => (
		                <View key={item._id || item.id || `announcement-${index}`} style={styles.announcementItem}>
	                    {(() => {
	                      const isPassengerJoinedAnnouncement = String(item?.metadata?.event || '').toLowerCase() === 'passenger_joined';
	                      const announcementSenderId = resolveEntityId(item?.sender);
	                      const announcementSenderName = sanitizeSenderLabel(item?.sender?.name)
	                        || localize('bot', 'bot');
	                      const canOpenAnnouncementSenderProfile = Boolean(
	                        announcementSenderId
	                        && announcementSenderName
	                        && String(announcementSenderName).toLowerCase() !== 'bot'
	                      );
	                      const joinedPassengerId = resolveEntityId(item?.metadata?.passengerId)
	                        || resolveEntityId(item?.sender);
	                      const joinedPassengerName = sanitizeSenderLabel(item?.metadata?.passengerName)
	                        || localize('Passeggero', 'Passenger');

	                      return (
                        <>
                          {canOpenAnnouncementSenderProfile ? (
                            <TouchableOpacity onPress={() => onOpenPublicProfile?.(announcementSenderId, announcementSenderName)}>
                              <Text style={styles.profileLinkText}>{announcementSenderName}</Text>
                            </TouchableOpacity>
                          ) : (
                            <Text style={styles.messageAuthor}>{announcementSenderName}</Text>
                          )}
                          {isPassengerJoinedAnnouncement ? (
                            <Text style={styles.messageText}>
                              {joinedPassengerId ? (
                                <Text
                                  style={styles.messageInlineProfileLink}
                                  onPress={() => onOpenPublicProfile?.(joinedPassengerId, joinedPassengerName)}
                                >
                                  {joinedPassengerName}
                                </Text>
                              ) : null}
                              <Text>{joinedPassengerName ? ' si è unito al viaggio!' : (item.text || '')}</Text>
                            </Text>
                          ) : (
                            <Text style={styles.messageText}>{item.text}</Text>
                          )}
                          <Text style={styles.messageTime}>{formatTime(item.timestamp || item.createdAt)}</Text>
                        </>
                      );
                    })()}
	                </View>
              ))}
            </ScrollView>
            {isCurrentUserDriverForThread ? (
              <View style={styles.messageInputRow}>
                <TextInput
                  style={[styles.inputField, styles.messageInput]}
                  placeholder={localize('Scrivi un avviso per tutti i passeggeri...', 'Write a notice for all passengers...')}
                  placeholderTextColor="#6b7280"
                  value={announcementInput}
                  onChangeText={onChangeAnnouncementInput}
                />
                <TouchableOpacity
                  style={[styles.ctaButton, styles.smallButton, !announcementInput.trim() && styles.disabledButton]}
                  onPress={onSendAnnouncement}
                  disabled={!announcementInput.trim() || actionLoading}
                >
                  <Text style={styles.ctaText}>{localize('Invia', 'Send')}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
              </View>

              <View style={styles.chatPrivateHeader}>
                {isCurrentUserDriverForThread ? (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton]}
                    onPress={() => setShowPrivateChat(true)}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={styles.ctaText}>{localize('Scrivi a un passeggero', 'Message a passenger')}</Text>
                      {unreadPrivateCount > 0 ? <View style={[styles.unreadDotLarge, { marginLeft: 8 }]} /> : null}
                    </View>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton]}
                    onPress={() => setShowPrivateChat(true)}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={styles.ctaText}>{localize('Scrivi al conducente', 'Message the driver')}</Text>
                      {Number(unreadByBookingId[String(activeBookingId)] || 0) > 0 ? <View style={[styles.unreadDotLarge, { marginLeft: 8 }]} /> : null}
                    </View>
                  </TouchableOpacity>
                )}
              </View>

            </>
          ) : (
            <View style={[styles.chatPrivateCard, styles.chatPrivateCardExpanded]}>
              <View style={styles.cardHeader}>
                <View style={styles.inlineInputs}>
                  <TouchableOpacity
                    style={styles.chatBackButton}
                    onPress={() => setShowPrivateChat(false)}
                  >
                    <Text style={styles.link}>{localize('← Avvisi', '← Notices')}</Text>
                  </TouchableOpacity>
                  <Text style={styles.summaryLabel}>{localize('Chat privata', 'Private chat')}</Text>
                </View>
                <View style={styles.inlineInputs}>
                  <TouchableOpacity style={styles.linkButton} onPress={onRefresh}>
                    <Text style={styles.link}>{localize('Aggiorna', 'Refresh')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.linkButton} onPress={() => openMessageReportModal('booking')}>
                    <Text style={styles.link}>{localize('Segnala un messaggio', 'Report a message')}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {isCurrentUserDriverForThread ? (
                <View style={styles.driverSelectorWrap}>
                  <Text style={styles.subtleText}>{localize('Seleziona il passeggero con cui chattare:', 'Select the passenger to chat with:')}</Text>
                  {!privateChatBookingOptions.length ? (
                    <Text style={styles.subtleText}>{localize('Nessun passeggero disponibile.', 'No passenger available.')}</Text>
                  ) : (
                    <>
                      <TouchableOpacity
                        style={[
                          styles.privateChatDropdownTrigger,
                          showPrivatePassengerMenu && styles.privateChatDropdownTriggerActive,
                        ]}
                        onPress={() => setShowPrivatePassengerMenu(prev => !prev)}
                      >
                        <View style={styles.privateChatDropdownTriggerContent}>
                          <Text style={styles.privateChatDropdownTriggerText}>
                            {selectedPrivateChatBooking?.label || localize('Seleziona passeggero', 'Select passenger')}
                          </Text>
                          {selectedPrivateChatBooking?.unreadBooking > 0 ? <View style={styles.unreadDot} /> : null}
                        </View>
                        <Text style={styles.privateChatDropdownChevron}>
                          {showPrivatePassengerMenu ? '▲' : '▼'}
                        </Text>
                      </TouchableOpacity>
                      {showPrivatePassengerMenu ? (
                        <ScrollView style={styles.privateChatDropdownMenu} nestedScrollEnabled>
                          {privateChatBookingOptions.map((booking) => {
                            const isActive = String(booking.bookingId) === String(activeBookingId);
                            return (
                              <TouchableOpacity
                                key={booking.bookingKey}
                                style={[styles.privateChatDropdownOption, isActive && styles.privateChatDropdownOptionActive]}
                                onPress={() => {
                                  onChangeTarget({ rideId: activeRideId, bookingId: booking.bookingId });
                                  setShowPrivatePassengerMenu(false);
                                }}
                              >
                                <Text
                                  style={[
                                    styles.privateChatDropdownOptionText,
                                    isActive && styles.privateChatDropdownOptionTextActive,
                                  ]}
                                >
                                  {booking.label}
                                </Text>
                                {booking.unreadBooking > 0 ? <View style={styles.unreadDot} /> : null}
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      ) : null}
                    </>
                  )}
                </View>
              ) : null}

              {canDriverDecideSpecialRequest ? (
                <View style={styles.specialRequestDecisionCard}>
                  <Text style={styles.summaryLabel}>{localize('Richiesta speciale in attesa', 'Pending special request')}</Text>
                  <Text style={styles.subtleText}>
                    {activeBooking?.specialRequestText || activeBooking?.specialRequest?.text || localize('Il passeggero ha inviato una richiesta speciale.', 'The passenger sent a special request.')}
                  </Text>
                  <TextInput
                    style={[styles.inputField, styles.specialRequestCompactInput]}
                    placeholder={localize('Motivazione (obbligatoria se rifiuti)', 'Reason (required if you reject)')}
                    placeholderTextColor="#6b7280"
                    value={driverReasons[pendingSpecialReasonKey] || ''}
                    onChangeText={(value) => setDriverReasons(prev => ({ ...prev, [pendingSpecialReasonKey]: value }))}
                  />
                  <View style={styles.inlineInputs}>
                    <TouchableOpacity
                      style={[styles.ctaButton, styles.smallButton, actionLoading && styles.disabledButton]}
                      onPress={() => onDriverSpecialRequestDecision({ bookingId: resolvedActiveBookingId, decision: 'accept' })}
                      disabled={actionLoading}
                    >
                      <Text style={styles.ctaText}>{localize('Accetta richiesta', 'Accept request')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, actionLoading && styles.disabledButton]}
                      onPress={() => {
                        const reason = (driverReasons[pendingSpecialReasonKey] || '').trim();
                        if (!reason) {
                          showDialog(localize('Motivazione richiesta', 'Reason required'), localize('Inserisci il motivo del rifiuto.', 'Enter the rejection reason.'));
                          return;
                        }
                        onDriverSpecialRequestDecision({
                          bookingId: resolvedActiveBookingId,
                          decision: 'reject',
                          reason,
                        });
                      }}
                      disabled={actionLoading}
                    >
                      <Text style={styles.ctaText}>{localize('Rifiuta richiesta', 'Reject request')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {canPassengerPayAcceptedSpecialRequest ? (
                <View style={styles.specialRequestDecisionCard}>
                  <Text style={styles.summaryLabel}>{localize('Pagamento richiesto', 'Payment required')}</Text>
                  <Text style={styles.subtleText}>
                    {localize(
                      "L'autista ha accettato la tua richiesta speciale. Completa il pagamento per diventare passeggero confermato.",
                      'The driver accepted your special request. Complete payment to become a confirmed passenger.'
                    )}
                  </Text>
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton, actionLoading && styles.disabledButton]}
                    onPress={() => onPassengerSpecialRequestPayment?.({ bookingId: resolvedActiveBookingId, paymentMethod: 'card' })}
                    disabled={actionLoading}
                  >
                    <Text style={styles.ctaText}>{localize('Paga e conferma', 'Pay and confirm')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {!resolvedActiveBookingId ? (
                <Text style={styles.subtleText}>
                  {localize('Seleziona un passeggero per aprire la chat privata.', 'Select a passenger to open private chat.')}
                </Text>
              ) : (
	                <>
	                  {error ? <Text style={styles.errorText}>{error}</Text> : null}
                  {messages.length === 0 && !loading ? <Text style={styles.subtleText}>{localize('Nessun messaggio. Invia il primo!', 'No messages yet. Send the first one!')}</Text> : null}
	
	                  <ScrollView style={styles.chatMessagesScroll}>
	                    {messages.map((msg, index) => {
	                      const messageId = msg._id || msg.id || `msg-${index}`;
	                      const bookingId = getBookingIdFromMessage(msg);
                      const linkedBooking = availableBookings.find(booking => (
                        String(booking.id) === String(bookingId)
                        || String(booking.bookingId) === String(bookingId)
                      )) || (activeBooking && String(activeBooking.id) === String(bookingId) ? activeBooking : null);
                      const author = resolveSenderLabel(msg, linkedBooking);
                      const senderId = resolveEntityId(msg.sender);
                      const isSelf = Boolean(
                        currentUserId
                        && senderId
                        && String(senderId) === String(currentUserId)
                        && !isAutomatedChatMessage(msg.type)
                      );
                      const canOpenAuthorProfile = Boolean(
                        senderId
                        && (!currentUserId || String(senderId) !== String(currentUserId))
                        && author
                        && author !== 'bot'
                        && author !== localize('Io', 'Me')
                        && author !== localize('Nome non disponibile', 'Name not available')
                      );
                      const bookingDriverId = resolveEntityId(linkedBooking?.driverId);
                      const isCurrentUserDriverForBooking = Boolean(
                        currentUserId
                        && bookingDriverId
                        && String(bookingDriverId) === String(currentUserId)
                      );
                      const linkedRideStatus = String(linkedBooking?.rideStatus || activeThreadStatus || '').toLowerCase();
                      const linkedRawDate = linkedBooking?.rawDate || activeThread?.rawDate || null;
                      const isLinkedBookingArchived = isTripConcludedForRequests({
                        rideStatus: linkedRideStatus,
                        rawDate: linkedRawDate,
                      });
                      const isDriverSpecialRequest = Boolean(linkedBooking)
                        && isCurrentUserDriverForBooking
                        && msg.type === 'special_request_notification'
                        && linkedBooking.specialRequestStatus === 'pending_driver_review'
                        && !isLinkedBookingArchived
                        && !canDriverDecideSpecialRequest;
                      const isPassengerJoinSystemMessage = msg.type === 'system'
                        && String(msg.metadata?.event || '').toLowerCase() === 'passenger_joined';
                      const joinedPassengerName = sanitizeSenderLabel(msg.metadata?.passengerName);
                      const joinedPassengerId = resolveEntityId(msg.metadata?.passengerId);
                      const passengerJoinText = joinedPassengerName
                        ? `${joinedPassengerName} si è unito al viaggio!`
                        : (msg.text || msg.message || '');

                      return (
                        <View
                          key={messageId}
                          style={[styles.messageBubble, isSelf ? styles.messageSelf : styles.messageOther]}
                        >
                          {canOpenAuthorProfile ? (
                            <TouchableOpacity onPress={() => onOpenPublicProfile?.(senderId, author)}>
                              <Text style={styles.profileLinkText}>{author}</Text>
                            </TouchableOpacity>
                          ) : (
                            <Text style={styles.messageAuthor}>{author}</Text>
                          )}
                          {msg.type && msg.type !== 'chat' ? (
                            <Text style={styles.messageTypeBadge}>{getMessageTypeLabel(msg.type)}</Text>
                          ) : null}
                          {isPassengerJoinSystemMessage ? (
                            <Text style={styles.messageText}>
                              {joinedPassengerName && joinedPassengerId ? (
                                <Text
                                  style={styles.messageInlineProfileLink}
                                  onPress={() => onOpenPublicProfile?.(joinedPassengerId, joinedPassengerName)}
                                >
                                  {joinedPassengerName}
                                </Text>
                              ) : null}
                              <Text>{joinedPassengerName ? ' si è unito al viaggio!' : passengerJoinText}</Text>
                            </Text>
                          ) : (
                            <Text style={styles.messageText}>{msg.text || msg.message}</Text>
                          )}

                          {isDriverSpecialRequest && bookingId ? (
                            <View style={styles.specialRequestActions}>
                              <TextInput
                                style={[styles.inputField, styles.specialRequestCompactInput]}
                                placeholder={localize('Motivazione (obbligatoria se rifiuti)', 'Reason (required if you reject)')}
                                placeholderTextColor="#6b7280"
                                value={driverReasons[messageId] || ''}
                                onChangeText={(value) => setDriverReasons(prev => ({ ...prev, [messageId]: value }))}
                              />
                              <View style={styles.inlineInputs}>
                                <TouchableOpacity
                                  style={[styles.ctaButton, styles.smallButton, actionLoading && styles.disabledButton]}
                                  onPress={() => onDriverSpecialRequestDecision({ bookingId, decision: 'accept' })}
                                  disabled={actionLoading}
                                >
                                  <Text style={styles.ctaText}>{localize('Accetta', 'Accept')}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, actionLoading && styles.disabledButton]}
                                  onPress={() => {
                                    const reason = (driverReasons[messageId] || '').trim();
                                    if (!reason) {
                                      showDialog(localize('Motivazione richiesta', 'Reason required'), localize('Inserisci il motivo del rifiuto.', 'Enter the rejection reason.'));
                                      return;
                                    }
                                    onDriverSpecialRequestDecision({ bookingId, decision: 'reject', reason });
                                  }}
                                  disabled={actionLoading}
                                >
                                  <Text style={styles.ctaText}>{localize('Rifiuta', 'Reject')}</Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          ) : null}

                          <Text style={styles.messageTime}>{formatTime(msg.timestamp || msg.createdAt || msg.time)}</Text>
                        </View>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.messageInputRow}>
                    <TextInput
                      style={[styles.inputField, styles.messageInput]}
                      placeholder={localize('Scrivi un messaggio...', 'Write a message...')}
                      placeholderTextColor="#6b7280"
                      value={inputValue}
                      onChangeText={onChangeInput}
                    />
                    <TouchableOpacity
                      style={[styles.ctaButton, styles.smallButton, !inputValue.trim() && styles.disabledButton]}
                      onPress={onSend}
                      disabled={!inputValue.trim()}
                    >
                      <Text style={styles.ctaText}>{localize('Invia', 'Send')}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          )}
            </>
          ) : null}
        </View>
      </View>

      <Modal
        visible={messageReportModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeMessageReportModal}
      >
        <View style={styles.profileModalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>{localize('Segnala un messaggio', 'Report a message')}</Text>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={closeMessageReportModal}
                disabled={messageReportSubmitting}
              >
                <Text style={styles.modalCloseText}>{localize('Chiudi', 'Close')}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
              <Text style={styles.subtleText}>
                {localize(
                  activeMessageReportContextType === 'ride_announcements'
                    ? `Seleziona fino a ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messaggi dagli avvisi corsa e invia la segnalazione.`
                    : `Seleziona fino a ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messaggi dalla chat privata e invia la segnalazione.`,
                  activeMessageReportContextType === 'ride_announcements'
                    ? `Select up to ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messages from ride notices and send the report.`
                    : `Select up to ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messages from private chat and send the report.`
                )}
              </Text>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{localize('Oggetto', 'Subject')}</Text>
                <TextInput
                  value={messageReportSubject}
                  onChangeText={setMessageReportSubject}
                  placeholder={localize('Oggetto della segnalazione', 'Report subject')}
                  placeholderTextColor="#6b7280"
                  style={styles.inputField}
                  editable={!messageReportSubmitting}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>{localize('Descrizione', 'Description')}</Text>
                <TextInput
                  value={messageReportDescription}
                  onChangeText={setMessageReportDescription}
                  placeholder={localize('Descrivi il motivo della segnalazione', 'Describe the reason for this report')}
                  placeholderTextColor="#6b7280"
                  multiline
                  numberOfLines={4}
                  style={[styles.inputField, styles.reportDescriptionInput]}
                  editable={!messageReportSubmitting}
                />
              </View>

              <View style={styles.formGroup}>
                <View style={styles.reportAttachmentHeader}>
                  <Text style={styles.formLabel}>{localize('Messaggi selezionati', 'Selected messages')}</Text>
                  <Text style={styles.reportAttachmentCounter}>
                    {messageReportSelectedIds.length}/{REPORT_CHAT_CONTEXT_MAX_MESSAGES}
                  </Text>
                </View>
                {!hasReportableMessages ? (
                  <Text style={styles.subtleText}>
                    {activeMessageReportContextType === 'ride_announcements'
                      ? localize('Nessun messaggio disponibile nella sezione avvisi.', 'No messages available in notices.')
                      : localize('Nessun messaggio disponibile in questa chat.', 'No messages available in this chat.')}
                  </Text>
                ) : (
                  <View style={styles.messageReportSelectionList}>
                    {activeReportableMessages.map((item) => {
                      const isSelected = messageReportSelectedIds.includes(item.id);
                      return (
                        <TouchableOpacity
                          key={`message-report-${item.id}`}
                          style={[styles.messageReportSelectionRow, isSelected && styles.messageReportSelectionRowActive]}
                          onPress={() => toggleMessageForReport(item.id)}
                          disabled={messageReportSubmitting}
                        >
                          <View style={[styles.checkbox, isSelected && styles.checkboxChecked]} />
                          <View style={styles.messageReportSelectionContent}>
                            <Text style={styles.summaryLabel}>
                              {item.author || localize('Partecipante', 'Participant')} · {formatTime(item.timestamp)}
                            </Text>
                            <Text style={styles.messageReportSelectionText}>{item.text}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              <View style={styles.formGroup}>
                <View style={styles.reportTermsRow}>
                  <TouchableOpacity
                    style={[styles.checkbox, messageReportTermsAccepted && styles.checkboxChecked]}
                    onPress={() => setMessageReportTermsAccepted(prev => !prev)}
                    disabled={messageReportSubmitting}
                  />
                  <Text style={styles.reportTermsText}>{localize('Accetto i', 'I accept the')}</Text>
                  <TouchableOpacity
                    onPress={() => setMessageReportTermsModalVisible(true)}
                    disabled={messageReportSubmitting}
                  >
                    <Text style={styles.reportTermsLink}>
                      {localize('termini e condizioni delle segnalazioni', 'report terms and conditions')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {messageReportError ? <Text style={styles.reportFeedbackError}>{messageReportError}</Text> : null}
              {messageReportSuccess ? <Text style={styles.reportFeedbackSuccess}>{messageReportSuccess}</Text> : null}
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.ctaButton, styles.ctaSecondary]}
                onPress={closeMessageReportModal}
                disabled={messageReportSubmitting}
              >
                <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Annulla', 'Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.ctaButton, messageReportSubmitting && styles.disabledButton]}
                onPress={handleSubmitMessageReport}
                disabled={messageReportSubmitting}
              >
                {messageReportSubmitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.ctaText}>{localize('Invia segnalazione', 'Send report')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <LegalTextModal
        visible={messageReportTermsModalVisible}
        title={localize('Termini e condizioni segnalazioni', 'Report terms and conditions')}
        content={localize(REPORT_TERMS.it, REPORT_TERMS.en)}
        onClose={() => setMessageReportTermsModalVisible(false)}
      />
    </View>
  );
}

function ReportScreen({
  reportForm,
  reportChatContext,
  onChangeField,
  onSubmitReport,
  reportFormStatus,
  reports,
  reportNotifications,
  onPickAttachments,
  onRemoveAttachment,
}) {
  const [reportTermsModalVisible, setReportTermsModalVisible] = useState(false);
  const attachments = Array.isArray(reportForm.attachments) ? reportForm.attachments : [];
  const hasReachedReportAttachmentLimit = attachments.length >= REPORT_MAX_ATTACHMENTS;
  const hasChatContext = Boolean(reportChatContext?.hasAnyContext);
  const hasPrivateChatContext = Boolean(reportChatContext?.privateAvailable);
  const hasAnnouncementContext = Boolean(reportChatContext?.announcementsAvailable);
  const selectedChatContextType = reportForm.chatContextType === 'ride_announcements'
    ? 'ride_announcements'
    : 'booking';
  const effectiveChatContextType = selectedChatContextType === 'booking' && !hasPrivateChatContext
    ? 'ride_announcements'
    : selectedChatContextType;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={[styles.sectionTitle, styles.sectionTitleLight]}>{localize('Invia una segnalazione', 'Send a report')}</Text>
        <Text style={styles.subtleLight}>
          {localize(
            'Segnala comportamenti scorretti, problemi tecnici o incongruenze di viaggio.',
            'Report inappropriate behavior, technical issues, or trip inconsistencies.'
          )}
        </Text>

        <Text style={styles.reportSystemDateText}>
          {localize(
            "Data acquisita automaticamente dal sistema al momento dell'invio.",
            'Date is automatically captured by the system on submission.'
          )}
        </Text>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Tipo segnalazione', 'Report type')}</Text>
          <View style={styles.reportTypeRow}>
            {REPORT_TYPE_OPTIONS.map(option => {
              const isSelected = reportForm.reportType === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={[styles.reportTypeChip, isSelected && styles.reportTypeChipSelected]}
                  onPress={() => onChangeField('reportType', option.value)}
                >
                  <Text style={[styles.reportTypeChipText, isSelected && styles.reportTypeChipTextSelected]}>
                    {isEnglishLanguage() ? option.labelEn : option.labelIt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Oggetto', 'Subject')}</Text>
          <TextInput
            value={reportForm.subject}
            onChangeText={text => onChangeField('subject', text)}
            placeholder={localize('Oggetto della segnalazione', 'Report subject')}
            placeholderTextColor="#0f172a"
            style={styles.inputField}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Descrizione', 'Description')}</Text>
          <TextInput
            value={reportForm.description}
            onChangeText={text => onChangeField('description', text)}
            placeholder={localize('Descrivi il problema riscontrato', 'Describe the issue encountered')}
            placeholderTextColor="#0f172a"
            multiline
            numberOfLines={4}
            style={[styles.inputField, styles.reportDescriptionInput]}
          />
        </View>

        <View style={styles.formGroup}>
          <View style={styles.reportAttachmentHeader}>
            <Text style={styles.formLabel}>{localize('Allegati immagini (PNG/JPEG)', 'Image attachments (PNG/JPEG)')}</Text>
            <Text style={styles.reportAttachmentCounter}>
              {attachments.length}/{REPORT_MAX_ATTACHMENTS}
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.ctaButton,
              styles.reportAttachmentPickButton,
              hasReachedReportAttachmentLimit && styles.disabledButton,
            ]}
            onPress={onPickAttachments}
            disabled={hasReachedReportAttachmentLimit || reportFormStatus.loading}
          >
            <Text style={styles.ctaText}>{localize('Aggiungi immagini', 'Add images')}</Text>
          </TouchableOpacity>
          {attachments.length > 0 ? (
            <View style={styles.reportAttachmentList}>
              {attachments.map((attachment) => (
                <View key={attachment.id} style={styles.reportAttachmentRow}>
                  <Text style={styles.reportAttachmentText}>
                    {attachment.originalFileName} ({formatDocumentSize(attachment.sizeBytes)})
                  </Text>
                  <TouchableOpacity
                    onPress={() => onRemoveAttachment(attachment.id)}
                    disabled={reportFormStatus.loading}
                  >
                    <Text style={styles.reportAttachmentRemoveText}>{localize('Rimuovi', 'Remove')}</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Condivisione chat (opzionale)', 'Chat sharing (optional)')}</Text>
          <View style={styles.reportTermsRow}>
            <TouchableOpacity
              style={[styles.checkbox, reportForm.includeChatMessages && styles.checkboxChecked]}
              onPress={() => {
                const nextValue = !reportForm.includeChatMessages;
                onChangeField('includeChatMessages', nextValue);
                if (!nextValue) {
                  onChangeField('chatDisclosureAccepted', false);
                }
              }}
              disabled={reportFormStatus.loading || !hasChatContext}
            />
            <Text style={styles.reportTermsText}>
              {localize(
                `Condivido fino a ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} messaggi recenti del contesto chat attivo.`,
                `Share up to ${REPORT_CHAT_CONTEXT_MAX_MESSAGES} recent messages from active chat context.`
              )}
            </Text>
          </View>
          {!hasChatContext ? (
            <Text style={styles.subtleText}>
              {localize(
                'Nessuna chat attiva: apri prima una chat prenotazione o gli avvisi di un viaggio.',
                'No active chat: open a booking chat or trip announcements first.'
              )}
            </Text>
          ) : null}
          {reportForm.includeChatMessages && hasChatContext ? (
            <View style={styles.reportChatContextCard}>
              {(hasPrivateChatContext && hasAnnouncementContext) ? (
                <View style={styles.reportTypeRow}>
                  <TouchableOpacity
                    style={[
                      styles.reportTypeChip,
                      effectiveChatContextType === 'booking' && styles.reportTypeChipSelected,
                    ]}
                    onPress={() => onChangeField('chatContextType', 'booking')}
                    disabled={reportFormStatus.loading}
                  >
                    <Text style={[
                      styles.reportTypeChipText,
                      effectiveChatContextType === 'booking' && styles.reportTypeChipTextSelected,
                    ]}
                    >
                      {localize('Chat privata', 'Private chat')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.reportTypeChip,
                      effectiveChatContextType === 'ride_announcements' && styles.reportTypeChipSelected,
                    ]}
                    onPress={() => onChangeField('chatContextType', 'ride_announcements')}
                    disabled={reportFormStatus.loading}
                  >
                    <Text style={[
                      styles.reportTypeChipText,
                      effectiveChatContextType === 'ride_announcements' && styles.reportTypeChipTextSelected,
                    ]}
                    >
                      {localize('Avvisi viaggio', 'Trip announcements')}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
              <Text style={styles.subtleText}>
                {localize('Contesto selezionato', 'Selected context')}: {
                  effectiveChatContextType === 'ride_announcements'
                    ? localize('Avvisi del viaggio', 'Trip announcements')
                    : localize('Chat privata prenotazione', 'Private booking chat')
                }
              </Text>
              <Text style={styles.subtleText}>
                {localize('Tratta', 'Route')}: {reportChatContext?.routeLabel || localize('Non disponibile', 'Not available')}
              </Text>
              <View style={styles.reportTermsRow}>
                <TouchableOpacity
                  style={[styles.checkbox, reportForm.chatDisclosureAccepted && styles.checkboxChecked]}
                  onPress={() => onChangeField('chatDisclosureAccepted', !reportForm.chatDisclosureAccepted)}
                  disabled={reportFormStatus.loading}
                />
                <Text style={styles.reportTermsText}>
                  {localize(
                    'Confermo di condividere volontariamente i messaggi chat e di assumermi la responsabilità della segnalazione.',
                    'I confirm I voluntarily share chat messages and take responsibility for this report.'
                  )}
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.formGroup}>
          <View style={styles.reportTermsRow}>
            <TouchableOpacity
              style={[styles.checkbox, reportForm.termsAccepted && styles.checkboxChecked]}
              onPress={() => onChangeField('termsAccepted', !reportForm.termsAccepted)}
              disabled={reportFormStatus.loading}
            />
            <Text style={styles.reportTermsText}>{localize('Accetto nuovamente i', 'I explicitly accept the')}</Text>
            <TouchableOpacity
              onPress={() => setReportTermsModalVisible(true)}
              disabled={reportFormStatus.loading}
            >
              <Text style={styles.reportTermsLink}>
                {localize('termini e condizioni delle segnalazioni', 'report terms and conditions')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.ctaButton, styles.fullWidthButton]}
          onPress={onSubmitReport}
          disabled={reportFormStatus.loading}
        >
          {reportFormStatus.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{localize('Invia segnalazione', 'Send report')}</Text>}
        </TouchableOpacity>

        {reportFormStatus.error ? <Text style={styles.reportFeedbackError}>{reportFormStatus.error}</Text> : null}
        {reportFormStatus.success ? <Text style={styles.reportFeedbackSuccess}>{reportFormStatus.success}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Notifiche ticket', 'Ticket notifications')}</Text>
        {reportNotifications.length === 0 ? (
          <Text style={styles.subtleText}>{localize('Nessun aggiornamento disponibile.', 'No updates available.')}</Text>
        ) : null}
        {reportNotifications.map(item => (
          <View key={item.id} style={styles.historyItem}>
            <Text style={styles.summaryLabel}>{item.ticketCode}</Text>
            <Text style={styles.subtleText}>{item.message}</Text>
            <Text style={styles.subtleText}>{formatDateTime(item.createdAt)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Storico segnalazioni', 'Report history')}</Text>
        {reports.length === 0 ? (
          <Text style={styles.subtleText}>{localize('Non hai ancora inviato segnalazioni.', "You haven't sent any reports yet.")}</Text>
        ) : null}

        {reports.map(ticket => {
          const statusProps = getReportStatusProps(ticket.status);
          return (
            <View key={ticket.id} style={styles.reportTicketCard}>
              <View style={styles.cardHeader}>
                <Text style={styles.summaryLabel}>{ticket.ticketCode}</Text>
                <Text style={statusProps.style}>{statusProps.label}</Text>
              </View>

              <Text style={styles.subtleText}>{localize('Data segnalazione', 'Report date')}: {formatReportDate(ticket.date)}</Text>
              <Text style={styles.subtleText}>{localize('Tipo', 'Type')}: {getReportTypeLabel(ticket.reportType)}</Text>
              <Text style={styles.reportSubjectText}>{localize('Oggetto', 'Subject')}: {ticket.subject || '—'}</Text>
              <Text style={styles.reportDescriptionText}>{ticket.description}</Text>
              {Array.isArray(ticket.attachments) && ticket.attachments.length > 0 ? (
                <Text style={styles.subtleText}>{localize('Allegati', 'Attachments')}: {ticket.attachments.length}</Text>
              ) : null}
              {ticket?.metadata?.chatContext?.includedByUser ? (
                <Text style={styles.subtleText}>
                  {localize('Chat condivisa', 'Shared chat')}: {ticket.metadata.chatContext.messageCount}/{ticket.metadata.chatContext.maxMessages}
                </Text>
              ) : null}
              <Text style={styles.subtleText}>
                {localize('Ultimo aggiornamento', 'Last update')}: {formatDateTime(ticket.updatedAt || ticket.createdAt)}
              </Text>
            </View>
          );
        })}
      </View>

      <LegalTextModal
        visible={reportTermsModalVisible}
        title={localize('Termini e condizioni segnalazioni', 'Report terms and conditions')}
        content={localize(REPORT_TERMS.it, REPORT_TERMS.en)}
        onClose={() => setReportTermsModalVisible(false)}
      />
    </ScrollView>
  );
}

function FeedbackScreen({
  feedbackForm,
  feedbackFormStatus,
  feedbackHistory,
  onChangeField,
  onSubmitFeedback,
}) {
  const normalizedRating = Number(feedbackForm.rating || 0);
  const historyList = Array.isArray(feedbackHistory) ? feedbackHistory : [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={[styles.sectionTitle, styles.sectionTitleLight]}>
          {localize('Aiutaci a migliorare', 'Help us improve')}
        </Text>
        <Text style={styles.subtleLight}>
          {localize(
            "Lasciaci un feedback su cosa funziona bene e cosa possiamo migliorare nell'app.",
            'Share what works well and what we can improve in the app.'
          )}
        </Text>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Valutazione', 'Rating')}</Text>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((value) => (
              <TouchableOpacity
                key={`feedback-star-${value}`}
                onPress={() => onChangeField('rating', value)}
                disabled={feedbackFormStatus.loading}
              >
                <Text style={value <= normalizedRating ? styles.starActive : styles.starInactive}>★</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Il tuo feedback', 'Your feedback')}</Text>
          <TextInput
            value={feedbackForm.message}
            onChangeText={text => onChangeField('message', text)}
            placeholder={localize('Scrivi qui il tuo suggerimento...', 'Write your suggestion here...')}
            placeholderTextColor="#0f172a"
            multiline
            numberOfLines={4}
            style={[styles.inputField, styles.reportDescriptionInput]}
            maxLength={800}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>{localize('Contatto (opzionale)', 'Contact (optional)')}</Text>
          <TextInput
            value={feedbackForm.contact}
            onChangeText={text => onChangeField('contact', text)}
            placeholder={localize('Email o username', 'Email or username')}
            placeholderTextColor="#0f172a"
            style={styles.inputField}
            autoCapitalize="none"
          />
        </View>

        <TouchableOpacity
          style={[styles.ctaButton, styles.fullWidthButton]}
          onPress={onSubmitFeedback}
          disabled={feedbackFormStatus.loading}
        >
          {feedbackFormStatus.loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.ctaText}>{localize('Invia feedback', 'Send feedback')}</Text>}
        </TouchableOpacity>

        {feedbackFormStatus.error ? <Text style={styles.reportFeedbackError}>{feedbackFormStatus.error}</Text> : null}
        {feedbackFormStatus.success ? <Text style={styles.reportFeedbackSuccess}>{feedbackFormStatus.success}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('I tuoi feedback recenti', 'Your recent feedback')}</Text>
        {historyList.length === 0 ? (
          <Text style={styles.subtleText}>
            {localize('Non hai ancora inviato feedback.', "You haven't sent feedback yet.")}
          </Text>
        ) : null}
        {historyList.map((item) => (
          <View key={item.id} style={styles.historyItem}>
            <View style={styles.cardHeader}>
              <Text style={styles.summaryLabel}>
                {'★'.repeat(item.rating)}
                {'☆'.repeat(Math.max(5 - item.rating, 0))}
              </Text>
              <Text style={styles.subtleText}>{formatDateTime(item.createdAt)}</Text>
            </View>
            <Text style={styles.reportDescriptionText}>{item.message}</Text>
            {item.contact ? (
              <Text style={styles.subtleText}>
                {localize('Contatto', 'Contact')}: {item.contact}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function ProfileScreen({
  user,
  onLogout,
  onOpenDriverVerification,
  profileSettings,
  onSaveProfileSettings,
  driverVerification,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(profileSettings);
  const [editSuccess, setEditSuccess] = useState('');
  const [activeDropdown, setActiveDropdown] = useState('');
  const selectedCourseTypeLabel = COURSE_TYPE_OPTIONS.find(
    option => option.value === draft.studyPathType
  )?.label;
  const selectedProfileCourseTypeLabel = getCourseTypeLabel(profileSettings.studyPathType);
  const selectedProfileStudyLabel = [selectedProfileCourseTypeLabel, profileSettings.studyCourseName]
    .filter(Boolean)
    .join(' ');
  const availableStudyCourses = COURSE_OPTIONS_BY_TYPE[draft.studyPathType] || [];

  useEffect(() => {
    if (!isEditing) {
      setDraft(profileSettings);
      setActiveDropdown('');
    }
  }, [isEditing, profileSettings]);

  const toggleMusicGenre = genre => {
    setDraft(prev => {
      const genres = prev.musicGenres.includes(genre)
        ? prev.musicGenres.filter(item => item !== genre)
        : [...prev.musicGenres, genre];
      return { ...prev, musicGenres: genres.length ? genres : [genre] };
    });
  };

  const handleSave = async () => {
    await onSaveProfileSettings(draft);
    setIsEditing(false);
    setActiveDropdown('');
    setEditSuccess(localize('Profilo aggiornato con successo.', 'Profile updated successfully.'));
  };

  const openEditor = () => {
    setDraft(profileSettings);
    setActiveDropdown('');
    setEditSuccess('');
    setIsEditing(true);
  };

  const closeEditor = () => {
    setDraft(profileSettings);
    setActiveDropdown('');
    setIsEditing(false);
  };

  // Stile condizionale per il badge
  const isDriver = user.role === 'driver';
  const roleLabel = isDriver ? localize('Autista', 'Driver') : localize('Passeggero', 'Passenger');
  const identityStatus = user?.verification?.identityStatus || user?.identityStatus || 'unverified';
  const isVerifiedDriver = isDriver && identityStatus === 'verified';
  const hasDeniedDriverVerification = DRIVER_VERIFICATION_DENIED_STATUSES.has(
    driverVerification?.status
  );
  const driverRatingCount = Number(user?.driverRatingCount || 0);
  const driverRatingAvg = user?.driverRatingAvg;
  const ratingValue =
    driverRatingCount > 0 && driverRatingAvg !== null && driverRatingAvg !== undefined && Number.isFinite(Number(driverRatingAvg))
      ? Number(driverRatingAvg).toFixed(1)
      : '-';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <View style={styles.profileHeroHeader}>
          <Text style={[styles.sectionTitle, styles.profileHeroTitle]}>{user.name}</Text>
          {!isVerifiedDriver ? (
            <TouchableOpacity
              style={styles.driverVerificationActionButton}
              onPress={onOpenDriverVerification}
            >
              <Text style={styles.driverVerificationActionButtonText}>Diventa autista</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={styles.subtleText}>
          <Text style={{ fontWeight: 'bold', color: '#0f172a' }}>
            {roleLabel} {isVerifiedDriver ? '✓' : ''}
          </Text>
          {' '}· {user.location || 'Trento'}
        </Text>

        <View style={styles.profileStats}>
          <Stat label={localize('Viaggi', 'Trips')} value={user.stats?.trips || 0} />
          <Stat label="Rating" value={ratingValue} />
          <Stat label={localize('Livello', 'Level')} value={user.stats?.level || 'Bronze'} />
        </View>
        {hasDeniedDriverVerification ? (
          <Text style={styles.driverVerificationDeniedText}>
            {localize(
              "I documenti inviati non sono validi o sufficienti. Riprova oppure contatta l'assistenza.",
              'The uploaded documents are invalid or incomplete. Please try again or contact support.'
            )}
          </Text>
        ) : null}
      </View>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>{localize('Bio profilo', 'Profile bio')}</Text>
          <TouchableOpacity
            style={[styles.ctaButton, styles.smallButton]}
            onPress={openEditor}
          >
            <Text style={styles.ctaText}>{localize('Modifica profilo', 'Edit profile')}</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.subtleText}>
          {profileSettings.bio?.trim() || localize('Nessuna biografia inserita.', 'No bio provided.')}
        </Text>
        {editSuccess ? <Text style={styles.successText}>{editSuccess}</Text> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Preferenze di viaggio', 'Travel preferences')}</Text>
        <View style={styles.filterRow}>
          {user.preferences.map(pref => (
            <View key={pref} style={styles.chip}>
              <Text style={styles.chipText}>{pref}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Percorso di studi', 'Study path')}</Text>
        <Text style={styles.subtleText}>{selectedProfileStudyLabel || localize('Non impostato', 'Not set')}</Text>
      </View>
      <View style={styles.card}>
        <TouchableOpacity style={styles.logoutButton} onPress={onLogout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={isEditing} transparent animationType="fade" onRequestClose={closeEditor}>
        <View style={styles.profileModalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>{localize('Modifica profilo', 'Edit profile')}</Text>
              <TouchableOpacity style={styles.modalCloseButton} onPress={closeEditor}>
                <Text style={styles.modalCloseText}>{localize('Chiudi', 'Close')}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Biografia</Text>
                <TextInput
                  value={draft.bio}
                  onChangeText={text => setDraft(prev => ({ ...prev, bio: text }))}
                  placeholder={localize('Scrivi qualcosa su di te...', 'Write something about yourself...')}
                  placeholderTextColor="#6b7280"
                  multiline
                  numberOfLines={4}
                  style={[styles.inputField, styles.bioInput]}
                />
              </View>

              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Generi musicali preferiti</Text>
                <View style={styles.filterRow}>
                  {MUSIC_GENRE_OPTIONS.map(option => (
                    <TouchableOpacity
                      key={option}
                      style={[styles.chip, draft.musicGenres.includes(option) && styles.chipSelected]}
                      onPress={() => toggleMusicGenre(option)}
                    >
                      <Text style={[styles.chipText, draft.musicGenres.includes(option) && styles.chipTextSelected]}>
                        {option}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Stile di viaggio</Text>
                <View style={styles.choiceWrap}>
                  {TALKATIVENESS_OPTIONS.map(option => (
                    <TouchableOpacity
                      key={option}
                      style={[styles.choiceButton, draft.talkativeness === option && styles.choiceButtonActive]}
                      onPress={() => setDraft(prev => ({ ...prev, talkativeness: option }))}
                    >
                      <Text style={[styles.choiceButtonText, draft.talkativeness === option && styles.choiceButtonTextActive]}>
                        {option}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Animali in auto</Text>
                <View style={styles.choiceWrap}>
                  <TouchableOpacity
                    style={[styles.choiceButton, draft.petsAllowed && styles.choiceButtonActive]}
                    onPress={() => setDraft(prev => ({ ...prev, petsAllowed: true }))}
                  >
                    <Text style={[styles.choiceButtonText, draft.petsAllowed && styles.choiceButtonTextActive]}>
                      {localize('Ammessi', 'Allowed')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.choiceButton, !draft.petsAllowed && styles.choiceButtonActive]}
                    onPress={() => setDraft(prev => ({ ...prev, petsAllowed: false }))}
                  >
                    <Text style={[styles.choiceButtonText, !draft.petsAllowed && styles.choiceButtonTextActive]}>
                      {localize('Non ammessi', 'Not allowed')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Tipo di percorso</Text>
                <TouchableOpacity
                  style={[
                    styles.dropdownTrigger,
                    activeDropdown === 'pathType' && styles.dropdownTriggerActive,
                  ]}
                  onPress={() => setActiveDropdown(prev => (prev === 'pathType' ? '' : 'pathType'))}
                >
                  <Text
                    style={[
                      styles.dropdownTriggerText,
                      !selectedCourseTypeLabel && styles.dropdownPlaceholderText,
                    ]}
                  >
                    {selectedCourseTypeLabel || 'Seleziona tipologia'}
                  </Text>
                  <Text style={styles.dropdownChevron}>
                    {activeDropdown === 'pathType' ? '▲' : '▼'}
                  </Text>
                </TouchableOpacity>
                {activeDropdown === 'pathType' ? (
                  <ScrollView style={styles.dropdownMenu} nestedScrollEnabled>
                    {COURSE_TYPE_OPTIONS.map(option => {
                      const isSelected = option.value === draft.studyPathType;
                      return (
                        <TouchableOpacity
                          key={option.value}
                          style={[styles.dropdownOption, isSelected && styles.dropdownOptionActive]}
                          onPress={() => {
                            setDraft(prev => ({
                              ...prev,
                              studyPathType: option.value,
                              studyCourseName: '',
                            }));
                            setActiveDropdown('');
                          }}
                        >
                          <Text style={[styles.dropdownOptionText, isSelected && styles.dropdownOptionTextActive]}>
                            {option.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : null}
              </View>

              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Corso</Text>
                <TouchableOpacity
                  style={[
                    styles.dropdownTrigger,
                    !draft.studyPathType && styles.dropdownTriggerDisabled,
                    activeDropdown === 'courseName' && styles.dropdownTriggerActive,
                  ]}
                  onPress={() => {
                    if (!draft.studyPathType) {
                      return;
                    }
                    setActiveDropdown(prev => (prev === 'courseName' ? '' : 'courseName'));
                  }}
                  disabled={!draft.studyPathType}
                >
                  <Text
                    style={[
                      styles.dropdownTriggerText,
                      !draft.studyCourseName && styles.dropdownPlaceholderText,
                    ]}
                  >
                    {draft.studyCourseName || 'Seleziona corso'}
                  </Text>
                  <Text style={styles.dropdownChevron}>
                    {activeDropdown === 'courseName' ? '▲' : '▼'}
                  </Text>
                </TouchableOpacity>
                {activeDropdown === 'courseName' && draft.studyPathType ? (
                  <ScrollView style={styles.dropdownMenuLarge} nestedScrollEnabled>
                    {availableStudyCourses.map(courseName => {
                      const isSelected = courseName === draft.studyCourseName;
                      return (
                        <TouchableOpacity
                          key={courseName}
                          style={[styles.dropdownOption, isSelected && styles.dropdownOptionActive]}
                          onPress={() => {
                            setDraft(prev => ({
                              ...prev,
                              studyCourseName: courseName,
                            }));
                            setActiveDropdown('');
                          }}
                        >
                          <Text style={[styles.dropdownOptionText, isSelected && styles.dropdownOptionTextActive]}>
                            {courseName}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : null}
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.ctaButton, styles.ctaSecondary]}
                onPress={() => setDraft(profileSettings)}
              >
                <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Ripristina', 'Reset')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ctaButton} onPress={handleSave}>
                <Text style={styles.ctaText}>{localize('Salva modifiche', 'Save changes')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function Stat({ label, value, light = false }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, light && styles.statValueLight]}>{value}</Text>
      <Text style={[styles.subtleText, light && styles.subtleTextLight]}>{label}</Text>
    </View>
  );
}

function AuthScreen({ onOAuthLogin, onDemoLogin, loading, error }) {
  return (
    <SafeAreaView style={[styles.safe, styles.centered]}>
      <StatusBar style="dark" />
      <View style={styles.loginCard}>
        <Text style={styles.loginTitle}>{localize('Login/Registrazione', 'Login/Sign up')}</Text>
        <Text style={styles.loginSubtitle}>
          {localize(
            'Accesso e registrazione disponibili solo con provider OAuth.',
            'Sign in and sign up are available only through OAuth providers.'
          )}
        </Text>
        <View style={styles.socialRow}>
          <TouchableOpacity
            style={[styles.socialButton, styles.googleButton]}
            onPress={() => onOAuthLogin?.('google')}
            disabled={loading}
          >
            <Text style={styles.socialIcon}>🟢</Text>
            <Text style={styles.socialText}>@unitrento</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          style={[styles.socialButton, styles.demoButton]}
          onPress={onDemoLogin}
          disabled={loading}
        >
          <Text style={styles.socialIcon}>🧪</Text>
          <Text style={styles.socialText}>{localize('Prova app in demo', 'Try demo app')}</Text>
        </TouchableOpacity>
        <Text style={styles.helperText}>
          {localize(
            "Verrai reindirizzato al provider scelto per completare l'accesso.",
            'You will be redirected to your chosen provider to complete sign in.'
          )}
        </Text>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </SafeAreaView>
  );
}

function TermsAndConditionsScreen({ onAccept, submitting, content }) {
  const [hasReachedBottom, setHasReachedBottom] = useState(false);

  const handleScroll = event => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const reachedBottom = contentOffset.y + layoutMeasurement.height >= contentSize.height - 32;
    if (reachedBottom) {
      setHasReachedBottom(true);
    }
  };

  const acceptDisabled = submitting || !hasReachedBottom;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.termsLayout}>
        <View style={styles.termsCard}>
          <Text style={styles.termsTitle}>{localize("Termini e condizioni d'uso", 'Terms and Conditions')}</Text>
          <Text style={styles.termsHint}>
            {hasReachedBottom
              ? localize('Hai raggiunto la fine del documento. Ora puoi accettare.', 'You reached the end. You can now accept.')
              : localize('Scorri tutto il testo fino in fondo per poter accettare le condizioni.', 'Scroll to the end to accept the terms.')}
          </Text>
          <ScrollView
            style={styles.termsScroll}
            contentContainerStyle={styles.termsScrollContent}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator
          >
            <Text style={styles.termsBody}>{content}</Text>
          </ScrollView>
          <TouchableOpacity
            style={[styles.ctaButton, styles.fullWidthButton, acceptDisabled && styles.disabledButton]}
            onPress={onAccept}
            disabled={acceptDisabled}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.ctaText}>{localize('Accetta e continua', 'Accept and continue')}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

function TermsLibraryScreen() {
  const [activeDocument, setActiveDocument] = useState('general');
  const documents = [
    {
      id: 'general',
      label: localize("Termini d'uso", 'Terms of use'),
      version: '2026-02-17',
      content: localize(TERMS_AND_CONDITIONS_TEXT_IT, TERMS_AND_CONDITIONS_TEXT_EN),
    },
    {
      id: 'report',
      label: localize('Termini segnalazioni', 'Report terms'),
      version: REPORT_TERMS_VERSION,
      content: localize(REPORT_TERMS.it, REPORT_TERMS.en),
    },
    {
      id: 'driver',
      label: localize('Termini autista', 'Driver terms'),
      version: '2026-02-17',
      content: localize(DRIVER_VERIFICATION_TERMS.it, DRIVER_VERIFICATION_TERMS.en),
    },
  ];
  const selectedDocument = documents.find(item => item.id === activeDocument) || documents[0];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Termini e condizioni', 'Terms and conditions')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            "Consulta in qualsiasi momento tutti i testi legali dell'app.",
            'Review all app legal documents at any time.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.formLabel}>{localize('Documenti disponibili', 'Available documents')}</Text>
        <View style={styles.reportTypeRow}>
          {documents.map((item) => {
            const isSelected = selectedDocument.id === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.reportTypeChip, isSelected && styles.reportTypeChipSelected]}
                onPress={() => setActiveDocument(item.id)}
              >
                <Text style={[styles.reportTypeChipText, isSelected && styles.reportTypeChipTextSelected]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.subtleText}>
          {localize('Versione', 'Version')}: {selectedDocument.version}
        </Text>
        <Text style={styles.legalModalBody}>{selectedDocument.content}</Text>
      </View>
    </ScrollView>
  );
}

function LegalTextModal({ visible, title, content, onClose }) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.profileModalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <TouchableOpacity style={styles.modalCloseButton} onPress={onClose}>
              <Text style={styles.modalCloseText}>{localize('Chiudi', 'Close')}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
            <Text style={styles.legalModalBody}>{content}</Text>
          </ScrollView>
          <View style={styles.modalFooter}>
            <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onClose}>
              <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Chiudi', 'Close')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function RestrictedScreen({ onGoProfile }) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Accesso limitato', 'Limited access')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'Completa la verifica del profilo per continuare a utilizzare tutte le funzionalità.',
            'Complete profile verification to unlock all features.'
          )}
        </Text>
        <TouchableOpacity style={[styles.ctaButton, styles.fullWidthButton]} onPress={onGoProfile}>
          <Text style={styles.ctaText}>{localize('Vai al profilo', 'Go to profile')}</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

function FaqScreen({ onGoSearch, onGoChat, onOpenDriverVerification }) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('FAQ · Guida rapida', 'FAQ · Quick guide')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'Qui trovi le risposte essenziali per usare TrentinGO nella versione web.',
            'Here are the essential answers to use TrentinGO on the web app.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize("Cos'è TrentinGO", 'What is TrentinGO')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'TrentinGO è una piattaforma di car pooling pensata per condividere viaggi in auto, ridurre traffico ed emissioni di CO₂ e migliorare la mobilità sul territorio di Trento. Nella fase iniziale si concentra sui tragitti degli studenti universitari.',
            'TrentinGO is a car-pooling platform designed to share car rides, reduce traffic and CO₂ emissions, and improve mobility in the Trento area. In this initial phase, it mainly focuses on university student routes.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Cosa puoi fare', 'What you can do')}</Text>
        <Text style={styles.subtleText}>
          {localize('• Cercare viaggi per tratta, data e orario.', '• Search rides by route, date, and time.')}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '• Prenotare un passaggio scegliendo posti, bagagli e (se serve) una richiesta speciale.',
            '• Book a ride by selecting seats, luggage, and optional special requests.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '• Chattare con l’autista o i passeggeri legati a una prenotazione.',
            '• Chat with driver or passengers linked to a booking.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize('• Guadagnare punti e riscattare premi (livelli Bronze/Silver/Gold).', '• Earn points and redeem rewards (Bronze/Silver/Gold tiers).')}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '• Lasciare recensioni post-viaggio e inviare report/assistenza dal menu rapido.',
            '• Leave post-trip reviews and send reports/support from the quick menu.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Come funzionano i rewards e il riscatto premi', 'How rewards and redemption work')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'I punti si accumulano in base ai chilometri condivisi: guadagni 250 punti ogni 100 km, fino a un massimo di 500 punti per un singolo viaggio.',
            'Points are earned based on shared kilometers: you gain 250 points every 100 km, up to 500 points per single trip.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            'Nella sezione "Premi" puoi vedere punti e livello (Bronze/Silver/Gold), sfogliare il catalogo e riscattare i premi disponibili: al riscatto i punti vengono scalati dal tuo saldo.',
            'In the "Rewards" section you can view points and tier (Bronze/Silver/Gold), browse the catalog, and redeem available rewards: points are deducted from your balance when redeemed.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Come funziona la prenotazione viaggi', 'How trip booking works')}</Text>
        <Text style={styles.subtleText}>
          {localize('1) Vai su "Cerca" e inserisci partenza/destinazione (e, se necessario, data/orario).', '1) Go to "Search" and enter departure/destination (and date/time if needed).')}
        </Text>
        <Text style={styles.subtleText}>
          {localize('2) Apri un viaggio per vedere dettagli (autista, prezzo, durata, recensioni).', '2) Open a ride to view details (driver, price, duration, reviews).')}
        </Text>
        <Text style={styles.subtleText}>
          {localize('3) Tocca "Prenota passaggio" e scegli posti e numero di valigie.', '3) Tap "Book ride" and choose seats and luggage count.')}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '4) Se inserisci una richiesta speciale, la prenotazione può risultare "Da confermare" finché l’autista non decide.',
            '4) If you add a special request, booking may stay "Pending" until the driver decides.'
          )}
        </Text>
        <Text style={styles.subtleText}>{localize('5) Dopo la prenotazione si attiva la chat collegata a quel viaggio.', '5) After booking, chat is activated for that trip.')}</Text>
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onGoSearch}>
            <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Apri "Cerca"', 'Open "Search"')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Gestione corse lato autista', 'Driver ride management')}</Text>
        <Text style={styles.subtleText}>
          {localize('1) Da Home premi "Offri un passaggio!" e pubblica la tratta.', '1) From Home tap "Offer ride" and publish the route.')}
        </Text>
        <Text style={styles.subtleText}>
          {localize('2) La corsa resta in programma finché non decidi di partire.', '2) The ride stays scheduled until you decide to depart.')}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '3) Se non puoi più partire, annulla la corsa prima dell’inizio e avvisa i passeggeri in chat.',
            '3) If you can no longer depart, cancel the ride before start and notify passengers in chat.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize('4) Quando sei pronto, apri la corsa e premi "Inizia corsa".', '4) When you are ready, open the ride and tap "Start ride".')}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '5) A fine viaggio premi "Fine corsa" (o "Termina corsa") per chiudere correttamente la tratta.',
            '5) At the end, tap "End ride" to properly close the trip.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            '6) Dopo la chiusura vengono aggiornati stato viaggio, punti e flussi collegati alla corsa.',
            '6) After closing, trip status, points, and related ride flows are updated.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Pagamenti e richieste speciali', 'Payments and special requests')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'Il flusso previsto blocca l’importo al momento della prenotazione e lo rilascia all’autista a viaggio completato (in caso di annullamento o reclamo l’importo può restare sospeso). In questa build il checkout è gestito tramite pagamento mock (simulato).',
            'The intended flow authorizes payment at booking time and releases it to the driver after trip completion (in case of cancellation or claim, the amount may remain on hold). In this build, checkout uses a mock (simulated) payment.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            "Le richieste speciali (es. fermate particolari, animali, esigenze specifiche) devono essere specificate in fase di prenotazione: l'autista può accettare o rifiutare la richiesta.",
            'Special requests (e.g. specific stops, pets, specific needs) must be entered during booking: the driver can accept or reject the request.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            'Nota bagagli: ogni passeggero può portare uno zaino; per un bagaglio è previsto un supplemento di 1,5€ al momento della prenotazione che sarà versato al conducente.',
            'Luggage note: each passenger can bring one backpack; one extra luggage item adds a 1.5€ surcharge at booking, paid to the driver.'
          )}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Come funziona la chat', 'How chat works')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'La chat è privata (e crittografata!) e collegata a una prenotazione: si attiva dopo la prenotazione e serve per coordinare punto di incontro, ritardi e richieste.',
            'Chat is private (and encrypted) and tied to a booking: it activates after booking and helps coordinate meeting point, delays, and requests.'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            'Le conversazioni sono accessibili dalla tab "Chat" e includono anche aggiornamenti di stato del viaggio.',
            'Conversations are available in the "Chat" tab and include trip status updates.'
          )}
        </Text>
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onGoChat}>
            <Text style={[styles.ctaText, styles.ctaTextDark]}>{localize('Apri "Chat"', 'Open "Chat"')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{localize('Come diventare un autista', 'How to become a driver')}</Text>
        <Text style={styles.subtleText}>
          {localize(
            'Apri "Diventa autista" dal profilo o dal menu rapido e carica i documenti richiesti (patente e copertura RC auto). Sono accettati PDF/PNG/JPEG (max 5 MB).',
            'Open "Become a driver" from profile or quick menu and upload required documents (driving license and vehicle liability insurance). Accepted formats: PDF/PNG/JPEG (max 5 MB).'
          )}
        </Text>
        <Text style={styles.subtleText}>
          {localize(
            "La richiesta viene verificata manualmente: se approvata, il tuo profilo viene abilitato come Autista e potrai pubblicare e gestire tratte, posti e prenotazioni.",
            'Requests are reviewed manually: if approved, your profile is enabled as Driver and you can publish/manage routes, seats, and bookings.'
          )}
        </Text>
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onOpenDriverVerification}>
            <Text style={[styles.ctaText, styles.ctaTextDark]}>
              {localize('Apri "Diventa autista"', 'Open "Become a driver"')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.card, styles.faqContactCard]}>
        <Text style={styles.sectionTitle}>
          {localize('Non hai trovato quello che cercavi?', 'Did not find what you were looking for?')}
        </Text>
        <Text style={styles.subtleText}>
          {localize('Contattaci direttamente e ti rispondiamo al più presto.', 'Contact us directly and we will get back to you soon.')}
        </Text>
        <TouchableOpacity
          style={[styles.ctaButton, styles.ctaSecondary, styles.faqContactButton]}
          onPress={() => {
            Linking.openURL('mailto:trentingo.unitn@gmail.com').catch(() => {});
          }}
        >
          <Text style={[styles.ctaText, styles.ctaTextDark]}>trentingo.unitn@gmail.com</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#f3f7fc',
    position: 'relative',
    overflow: 'hidden',
  },
  backgroundLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  backgroundBlob: {
    position: 'absolute',
    borderRadius: 999,
  },
  backgroundBlobTop: {
    width: 340,
    height: 340,
    top: -170,
    left: -70,
    backgroundColor: 'rgba(31, 138, 68, 0.11)',
  },
  backgroundBlobMid: {
    width: 220,
    height: 220,
    top: 140,
    left: 110,
    backgroundColor: 'rgba(245, 158, 11, 0.11)',
  },
  backgroundBlobBottom: {
    width: 320,
    height: 320,
    right: -110,
    top: 180,
    backgroundColor: 'rgba(31, 124, 207, 0.12)',
  },
  ambientDot: {
    position: 'absolute',
    borderRadius: 999,
  },
  ambientDotOne: {
    width: 12,
    height: 12,
    top: 128,
    right: 72,
    backgroundColor: '#1f7ccf',
  },
  ambientDotTwo: {
    width: 16,
    height: 16,
    top: 220,
    left: 46,
    backgroundColor: '#1f8a44',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#dce9f6',
    shadowColor: '#0f172a',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  brandTextWrap: {
    position: 'relative',
  },
  brandMarkImage: {
    width: 56,
    height: 42,
  },
  appName: { fontSize: 20, fontWeight: '800', color: '#0f2742', lineHeight: 22 },
  appNameGreen: { color: '#1f8a44' },
  appNameBlue: { color: '#1f7ccf' },
  brandSpark: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 999,
    top: -5,
    right: 12,
    backgroundColor: '#f59e0b',
    opacity: 0.75,
  },
  brandSparkAlt: {
    width: 5,
    height: 5,
    top: 3,
    right: 2,
    backgroundColor: '#1f8a44',
    opacity: 0.65,
  },
  subtleText: { color: '#48617a', fontSize: 13, fontWeight: '500' },
  subtleTextLight: { color: '#335470', fontSize: 13, fontWeight: '500' },
  subtleLight: { color: '#3a5f7f', fontSize: 13, fontWeight: '500' },
  warningText: { color: '#7c2d12', marginTop: 8, fontWeight: '700' },
  menuButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d7e6f7',
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIconCanvas: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIconFallback: {
    borderWidth: 1.2,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIconFallbackText: {
    fontSize: 8,
    fontWeight: '800',
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.26)',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 84,
    paddingRight: 20,
  },
  menuCard: {
    width: 232,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#dbe6f4',
    paddingVertical: 10,
    paddingHorizontal: 10,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  menuTitle: {
    fontSize: 12,
    color: '#5a6f88',
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 8,
    marginLeft: 8,
    letterSpacing: 0.4,
  },
  menuItem: {
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  menuItemActive: {
    backgroundColor: '#f3fbf6',
    borderColor: '#b8e2c5',
  },
  menuItemDanger: {
    backgroundColor: '#fff4f4',
    borderColor: '#f4c3c3',
  },
  menuItemGold: {
    backgroundColor: '#fff9ea',
    borderWidth: 1,
    borderColor: '#f2d696',
  },
  menuItemDisabled: {
    opacity: 0.5,
  },
  menuItemIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#eaf2fb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemIconWrapActive: {
    backgroundColor: '#e4f6e9',
  },
  menuItemIconWrapDanger: {
    backgroundColor: '#fee2e2',
  },
  menuItemText: {
    color: '#1e2d3f',
    fontWeight: '700',
  },
  menuItemTextActive: {
    color: '#166534',
  },
  menuItemTextDanger: {
    color: '#b91c1c',
  },
  menuItemTextGold: {
    color: '#8a5b00',
  },
  container: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: TAB_BAR_HEIGHT + 20 },
  cardPrimary: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#d8e8f8',
    borderLeftWidth: 4,
    borderLeftColor: '#1f8a44',
    borderTopWidth: 2,
    borderTopColor: '#1f7ccf',
    padding: 18,
    marginBottom: 14,
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#dbe7f5',
    padding: 18,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  greeting: { color: '#0f2742', fontSize: 24, fontWeight: '800' },
  primarySubtitle: { color: '#3b5d7b', marginTop: 4, fontWeight: '500' },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { alignItems: 'flex-start', flex: 1 },
  statValue: { fontWeight: '800', fontSize: 16, color: '#0f2742' },
  statValueLight: { color: '#0f2742' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  sectionTitleLight: { color: '#0f2742' },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8
  },
  summaryLabel: { fontSize: 15, color: '#111827', fontWeight: '600' },
  summaryValue: { fontSize: 15, color: '#0f172a' },
  summaryTrend: { color: '#1f8a44', fontWeight: '700' },
  infoText: { color: '#1f8a44', marginTop: 8, fontWeight: '700' },
  reviewReminderBanner: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reviewReminderText: { color: '#854d0e', fontWeight: '700', flex: 1 },
  starsRow: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 10 },
  starActive: { fontSize: 28, color: '#f59e0b' },
  starInactive: { fontSize: 28, color: '#cbd5e1' },
  reviewItem: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 8,
    marginBottom: 6,
  },
  errorText: { color: '#b91c1c', marginTop: 8, fontWeight: '700' },
  successText: { color: '#15803d', marginTop: 8, fontWeight: '700' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  link: { color: '#1f7ccf', fontWeight: '700' },
  linkMuted: { color: '#5f6f80', fontWeight: '600' },
  tripCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#edf2f7'
  },
  tripTime: { width: 70 },
  tripTimeText: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  tripDetails: { flex: 1 },
  tripRoute: { fontWeight: '700', color: '#111827' },
  tripMeta: { alignItems: 'flex-end' },
  price: { fontWeight: '700', color: '#1f7ccf' },
  tripOptionsWrap: {
    position: 'relative',
    marginTop: 6,
    alignItems: 'flex-end',
  },
  tripOptionsButton: {
    width: 34,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripOptionsButtonText: {
    color: '#0f172a',
    fontWeight: '800',
    fontSize: 18,
    lineHeight: 18,
  },
  tripOptionsMenu: {
    position: 'absolute',
    bottom: 34,
    right: 0,
    width: 170,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    backgroundColor: '#fff',
    zIndex: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  tripOptionsItem: {
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  tripOptionsItemDanger: {
    borderBottomWidth: 0,
  },
  tripOptionsItemText: {
    color: '#0f172a',
    fontWeight: '600',
  },
  tripOptionsItemTextDanger: {
    color: '#b91c1c',
  },
  badge: {
    backgroundColor: '#ecfdf3',
    color: '#0a8f4b',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    fontWeight: '600',
    marginTop: 4,
    alignSelf: 'flex-start'
  },
  badgePending: { backgroundColor: '#fff7ed', color: '#c2410c' },
  badgeSuccess: { backgroundColor: '#ecfdf3', color: '#15803d' },
  badgeDanger: { backgroundColor: '#fef2f2', color: '#b91c1c' },
  badgeNeutral: { backgroundColor: '#e2e8f0', color: '#334155' },
  reportBadgeOpen: { backgroundColor: '#e0f2fe', color: '#0c4a6e' },
  reportBadgeReview: { backgroundColor: '#fef9c3', color: '#854d0e' },
  reportBadgeClosed: { backgroundColor: '#ecfdf3', color: '#166534' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    backgroundColor: '#edf3fb',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d8e5f4',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { color: '#111827', fontWeight: '600' },
  chipSelected: {
    backgroundColor: '#dcfce7',
    borderWidth: 1,
    borderColor: '#16a34a',
  },
  chipTextSelected: { color: '#166534' },
  rewardBalance: { fontSize: 36, fontWeight: '800', color: '#0f2742', marginBottom: 8 },
  rewardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#edf2f7',
    gap: 12
  },
  activeRewardCard: {
    borderWidth: 2,
    borderColor: '#ef4444',
    backgroundColor: '#fff1f2',
    paddingVertical: 22,
  },
  activeRewardItem: {
    borderTopWidth: 1,
    borderTopColor: '#fecdd3',
    paddingTop: 12,
    marginTop: 10,
  },
  activeRewardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  activeRewardTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#991b1b',
    flexGrow: 1,
  },
  activeRewardCode: {
    backgroundColor: '#fee2e2',
    color: '#991b1b',
    fontWeight: '800',
    fontSize: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  activeRewardCountdown: {
    backgroundColor: '#fecaca',
    color: '#7f1d1d',
    fontWeight: '800',
    fontSize: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  rewardTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
  tierTrackContainer: {
    marginTop: 18,
    paddingTop: 16,
    paddingBottom: 58,
    minHeight: 132,
    position: 'relative',
  },
  tierTrackBase: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#e5e7eb',
  },
  tierTrackFill: {
    position: 'absolute',
    left: 0,
    top: 16,
    height: 8,
    borderRadius: 999,
    backgroundColor: '#16a34a',
  },
  tierTrackMarkerWrap: {
    position: 'absolute',
    top: 12,
    transform: [{ translateX: -46 }],
    alignItems: 'center',
    width: 92,
  },
  tierTrackMarker: {
    width: 16,
    height: 16,
    borderRadius: 999,
    borderWidth: 3,
  },
  tierTrackMarkerReached: {
    backgroundColor: '#16a34a',
    borderColor: '#14532d',
  },
  tierTrackMarkerPending: {
    backgroundColor: '#fff',
    borderColor: '#cbd5e1',
  },
  tierTrackLabel: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  tierTrackThreshold: {
    marginTop: 1,
    fontSize: 11,
    color: '#334155',
    fontWeight: '700',
  },
  tierTrackToneBronze: { color: '#92400e' },
  tierTrackToneSilver: { color: '#94a3b8' },
  tierTrackToneGold: { color: '#ca8a04' },
  tierPopupOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  tierPopupCard: {
    width: '100%',
    maxWidth: 560,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 24,
    borderWidth: 2,
    borderColor: '#86efac',
  },
  tierPopupEyebrow: {
    color: '#15803d',
    textTransform: 'uppercase',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 8,
  },
  tierPopupTitle: {
    color: '#0f172a',
    fontWeight: '800',
    fontSize: 28,
    lineHeight: 34,
  },
  tierPopupSubtitle: {
    color: '#334155',
    marginTop: 10,
    fontSize: 15,
    fontWeight: '600',
  },
  tierPopupBonus: {
    marginTop: 12,
    color: '#166534',
    backgroundColor: '#dcfce7',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#86efac',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontWeight: '800',
    fontSize: 16,
  },
  rewardHistoryTable: {
    minWidth: 980,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    overflow: 'hidden',
  },
  rewardHistoryRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    backgroundColor: '#fff',
  },
  rewardHistoryHeaderRow: {
    borderTopWidth: 0,
    backgroundColor: '#f8fafc',
  },
  rewardHistoryCell: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: '#0f172a',
    fontSize: 12,
    borderRightWidth: 1,
    borderRightColor: '#e5e7eb',
  },
  rewardHistoryHeaderCell: {
    fontWeight: '800',
    color: '#111827',
    textTransform: 'uppercase',
    fontSize: 11,
  },
  rewardHistorySecondaryText: {
    fontSize: 11,
    color: '#64748b',
  },
  rewardHistoryColId: { width: 190 },
  rewardHistoryColUser: { width: 240 },
  rewardHistoryColReward: { width: 200 },
  rewardHistoryColPoints: { width: 100 },
  rewardHistoryColBalance: { width: 120 },
  rewardHistoryColDate: { width: 170, borderRightWidth: 0 },
  bookingPill: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    padding: 10,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    minWidth: 220
  },
  bookingPillActive: {
    borderColor: '#1f7ccf',
    backgroundColor: '#edf5ff'
  },
  pillTitle: { fontWeight: '700', color: '#0f172a' },
  ctaButton: {
    backgroundColor: '#1f7ccf',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1765aa',
    paddingVertical: 10,
    paddingHorizontal: 14,
    shadowColor: '#1f7ccf',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  ctaDanger: { backgroundColor: '#b91c1c', borderColor: '#991b1b' },
  smallButton: { marginTop: 6, alignSelf: 'flex-start', paddingVertical: 8 },
  ctaSecondary: { backgroundColor: '#ffffff', borderColor: '#1f8a44' },
  ctaTextDark: { color: '#1f8a44' },
  fullWidthButton: { marginTop: 6, alignSelf: 'stretch', alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '800' },
  disabledButton: { opacity: 0.6 },
  messageBubble: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 10
  },
  messageSelf: { backgroundColor: '#e0f2fe', alignSelf: 'flex-end', maxWidth: '85%' },
  messageOther: { backgroundColor: '#f3f4f6', alignSelf: 'flex-start', maxWidth: '85%' },
  messageAuthor: { fontWeight: '700', marginBottom: 4, color: '#111827' },
  messageTypeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#dbeafe',
    color: '#1d4ed8',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 6,
    fontSize: 11,
    fontWeight: '700',
  },
  messageText: { color: '#111827', marginBottom: 6 },
  messageInlineProfileLink: { color: '#1f7ccf', fontWeight: '700', textDecorationLine: 'underline' },
  messageTime: { color: '#6b7280', fontSize: 12, textAlign: 'right' },
  additionalRequestPanel: {
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 12,
    backgroundColor: '#f8fafc',
    padding: 12,
    gap: 8,
  },
  additionalRequestCreateWrap: {
    gap: 8,
    marginBottom: 4,
  },
  additionalRequestCard: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    backgroundColor: '#fff',
    padding: 10,
    gap: 6,
  },
  specialRequestActions: {
    marginTop: 4,
    marginBottom: 6,
    gap: 6,
  },
  specialRequestCompactInput: {
    minHeight: 42,
    paddingVertical: 8,
  },
  messageInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  messageInput: { flex: 1 },
  inputStub: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 12,
    marginTop: 6
  },
  linkButton: { marginTop: 8 },
  inlineActions: { flexDirection: 'row', gap: 10 },
  inlineButton: { paddingHorizontal: 8 },
  profileStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  profileHeroHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  profileHeroTitle: {
    marginBottom: 0,
    flex: 1,
  },
  driverVerificationActionButton: {
    backgroundColor: '#c88a04',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverVerificationActionButtonText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 13,
  },
  driverVerificationDeniedText: {
    color: '#b91c1c',
    fontWeight: '700',
    marginTop: 10,
  },
  logoutButton: {
    marginTop: 12,
    backgroundColor: '#fff1f2',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center'
  },
  logoutText: { color: '#b91c1c', fontWeight: '700' },
  tabBar: {
    position: 'absolute',
    bottom: 8,
    left: 12,
    right: 12,
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#d7e5f4',
    borderTopWidth: 1,
    borderTopColor: '#d7e5f4',
    shadowColor: '#0f172a',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  tab: { flex: 1, alignItems: 'center', gap: 5 },
  tabIconPill: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#edf3fb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconPillActive: {
    backgroundColor: '#e3f4e8',
  },
  tabIconPillDisabled: {
    backgroundColor: '#f0f4f8',
  },
  tabLabel: { fontSize: 12, color: '#63798f', fontWeight: '600' },
  tabLabelActive: { color: '#1f8a44', fontWeight: '800' },
  tabLabelDisabled: { color: '#9fb0c4' },
  requestCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#edf2f7',
    gap: 12
  },
  requestMeta: { alignItems: 'flex-end', minWidth: 130 },
  reportTicketCard: {
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingTop: 12,
    marginTop: 8,
  },
  reportDescriptionInput: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  reportTypeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  reportTypeChip: {
    backgroundColor: '#ecfdf3',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  reportTypeChipSelected: {
    backgroundColor: '#ffffff',
    borderColor: '#ffffff',
  },
  reportTypeChipText: {
    color: '#166534',
    fontWeight: '700',
    fontSize: 12,
  },
  reportTypeChipTextSelected: {
    color: '#0f172a',
  },
  reportSubjectText: {
    color: '#0f172a',
    marginTop: 4,
    fontWeight: '700',
  },
  reportDescriptionText: {
    color: '#111827',
    fontWeight: '600',
    marginTop: 6,
    marginBottom: 6,
  },
  reportSystemDateText: {
    color: '#3b5d7b',
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
  },
  reportFeedbackSuccess: {
    marginTop: 10,
    backgroundColor: '#ecfdf3',
    color: '#166534',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontWeight: '700',
  },
  reportFeedbackError: {
    marginTop: 10,
    backgroundColor: '#fef2f2',
    color: '#991b1b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fecaca',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontWeight: '700',
  },
  reportAttachmentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reportAttachmentCounter: {
    color: '#48617a',
    fontWeight: '700',
    fontSize: 12,
  },
  reportAttachmentPickButton: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  reportAttachmentList: {
    marginTop: 8,
    gap: 8,
  },
  reportAttachmentRow: {
    backgroundColor: '#f7f9fb',
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reportAttachmentText: {
    color: '#0f172a',
    fontWeight: '600',
    flex: 1,
  },
  reportAttachmentRemoveText: {
    color: '#b91c1c',
    fontWeight: '700',
  },
  reportChatContextCard: {
    marginTop: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#dbeafe',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 6,
  },
  messageReportSelectionList: {
    marginTop: 8,
    gap: 8,
  },
  messageReportSelectionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  messageReportSelectionRowActive: {
    borderColor: '#1f7ccf',
    backgroundColor: '#eef6ff',
  },
  messageReportSelectionContent: {
    flex: 1,
    gap: 4,
  },
  messageReportSelectionText: {
    color: '#0f172a',
    fontWeight: '600',
    fontSize: 13,
  },
  reportTermsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  reportTermsText: {
    color: '#335470',
    fontWeight: '600',
  },
  reportTermsLink: {
    color: '#1f7ccf',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  formGroup: { marginTop: 10 },
  formLabel: { color: '#335470', fontWeight: '700', marginBottom: 4 },
  formLabelDark: { color: '#0f172a', fontWeight: '700', marginBottom: 4 },
  infoLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  infoIconButton: {
    width: 20,
    height: 20,
    borderRadius: 999,
    backgroundColor: '#dcfce7',
    borderWidth: 1,
    borderColor: '#86efac',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoIconText: {
    color: '#166534',
    fontWeight: '800',
    fontSize: 12,
  },
  bioInput: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  specialRequestInput: {
    minHeight: 82,
    textAlignVertical: 'top',
  },
  paymentMethodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  paymentMethodPill: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#f8fafc',
  },
  paymentMethodPillActive: {
    borderColor: '#1f7ccf',
    backgroundColor: '#edf5ff',
  },
  paymentMethodText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 12,
  },
  paymentMethodTextActive: {
    color: '#1d4f84',
  },
  inputField: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#d8e5f4',
    color: '#0f172a',
    fontWeight: '600'
  },
  webDateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  webDateInputGrow: {
    flex: 1,
  },
  webDateButton: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d8e5f4',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  webDateButtonText: {
    color: '#1d4f84',
    fontWeight: '700',
    fontSize: 12,
  },
  webDateHint: {
    marginTop: 4,
    color: '#64748b',
    fontSize: 12,
  },
  autocompletePanel: {
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d8e5f4',
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  autocompleteItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  autocompleteMainText: {
    color: '#0f172a',
    fontWeight: '700',
  },
  autocompleteSecondaryText: {
    marginTop: 2,
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
  },
  autocompleteHint: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#475569',
    fontWeight: '600',
  },
  autocompleteSelectionHint: {
    marginTop: 6,
    color: '#1d4f84',
    fontSize: 12,
    fontWeight: '700',
  },
  autocompleteSelectionHintModal: {
    marginTop: 6,
    color: '#334155',
    fontSize: 12,
    fontWeight: '700',
  },
  autocompleteError: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#b91c1c',
    fontWeight: '700',
  },
  dropdownTrigger: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d8e5f4',
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownTriggerActive: {
    borderColor: '#1f7ccf',
    backgroundColor: '#edf5ff',
  },
  dropdownTriggerDisabled: {
    opacity: 0.55,
  },
  dropdownTriggerText: {
    color: '#0f172a',
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  dropdownPlaceholderText: {
    color: '#64748b',
    fontWeight: '600',
  },
  dropdownChevron: {
    color: '#334155',
    fontSize: 12,
    fontWeight: '800',
  },
  dropdownMenu: {
    marginTop: 8,
    maxHeight: 180,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d8e5f4',
    backgroundColor: '#fff',
  },
  dropdownMenuLarge: {
    marginTop: 8,
    maxHeight: 240,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d8e5f4',
    backgroundColor: '#fff',
  },
  dropdownOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  dropdownOptionActive: {
    backgroundColor: '#edf5ff',
  },
  dropdownOptionText: {
    color: '#0f172a',
    fontWeight: '600',
  },
  dropdownOptionTextActive: {
    color: '#1d4f84',
    fontWeight: '700',
  },
  inlineInputs: { flexDirection: 'row', gap: 10 },
  preferenceSection: { marginTop: 14 },
  choiceWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  choiceButton: {
    minWidth: 130,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  choiceButtonActive: {
    backgroundColor: '#dcfce7',
    borderColor: '#16a34a',
  },
  choiceButtonText: { color: '#0f172a', fontWeight: '700' },
  choiceButtonTextActive: { color: '#166534' },
  historyItem: {
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingTop: 10,
    marginTop: 8,
  },
  quickRoute: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%'
  },
  routeMeta: { alignItems: 'flex-end' },
  centered: { justifyContent: 'center', alignItems: 'center' },
  profileModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 760,
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalCloseButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#f3f4f6',
  },
  modalCloseText: { color: '#334155', fontWeight: '700' },
  modalScroll: { flex: 1 },
  modalScrollContent: { paddingBottom: 12 },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 12,
  },
  legalModalBody: {
    color: '#0f172a',
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
  },
  driverVerificationInfoBox: {
    backgroundColor: '#fff7e6',
    borderWidth: 1,
    borderColor: '#f5d48b',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    gap: 4,
  },
  driverVerificationInfoTitle: {
    color: '#8a5b00',
    fontWeight: '800',
    marginBottom: 2,
  },
  driverVerificationInfoText: {
    color: '#8a5b00',
    fontWeight: '600',
  },
  driverVerificationUploadCard: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
    gap: 10,
  },
  driverVerificationPickButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
  },
  driverVerificationFileRow: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  driverVerificationRemoveText: {
    color: '#b91c1c',
    fontWeight: '700',
  },
  driverVerificationSubmitButton: {
    backgroundColor: '#c88a04',
  },
  driverVerificationTermsRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  driverVerificationTermsText: {
    color: '#334155',
    fontWeight: '600',
  },
  driverVerificationTermsLink: {
    color: '#0a8f4b',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  loginCard: {
    margin: 20,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
    alignSelf: 'stretch'
  },
  loginTitle: { fontSize: 22, fontWeight: '800', color: '#0f172a', marginBottom: 6 },
  loginSubtitle: { color: '#6b7280', marginBottom: 12 },
  termsLayout: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  termsCard: {
    width: '100%',
    maxWidth: 820,
    maxHeight: '82%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  termsTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 6,
  },
  termsHint: {
    color: '#475569',
    marginBottom: 10,
    fontSize: 12,
  },
  termsScroll: {
    minHeight: 220,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    backgroundColor: '#f8fafc',
  },
  termsScrollContent: {
    padding: 14,
    paddingBottom: 22,
  },
  termsBody: {
    color: '#0f172a',
    fontSize: 13,
    lineHeight: 20,
  },
  authModeRow: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 999,
    padding: 4,
    marginBottom: 16
  },
  authModeButton: { flex: 1, paddingVertical: 6, borderRadius: 999, alignItems: 'center' },
  authModeButtonActive: { backgroundColor: '#0a8f4b' },
  authModeText: { fontWeight: '700', color: '#64748b' },
  authModeTextActive: { color: '#fff' },
  socialRow: { flexDirection: 'row', gap: 10 },
  socialButton: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  googleButton: {
    backgroundColor: '#ecfdf3',
    borderColor: '#bbf7d0'
  },
  demoButton: {
    marginTop: 12,
    backgroundColor: '#ecfdf3',
    borderColor: '#bbf7d0'
  },
  socialIcon: { marginRight: 8, fontSize: 16 },
  socialText: { color: '#0f172a', fontWeight: '700' },
  helperText: { color: '#6b7280', marginTop: 8 },
  termsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#cbd5f5',
    backgroundColor: '#fff'
  },
  checkboxChecked: { backgroundColor: '#1f8a44', borderColor: '#1f8a44' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
    color: '#0f172a'
  },
  label: {
    fontWeight: '600',
    marginBottom: 5,
    marginTop: 10,
    color: '#334155'
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10
  },
  col: {
    flex: 1
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 30,
    gap: 10
  },
  btn: {
    flex: 1,
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  btnPrimary: {
    backgroundColor: '#1f7ccf',
  },
  btnOutline: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1'
  },
  btnTextPrimary: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16
  },
  btnTextOutline: {
    color: '#64748b',
    fontWeight: 'bold',
    fontSize: 16
  },
  badgeInfo: { backgroundColor: '#e0f2fe', color: '#0c4a6e' },
  profileLinkText: { fontSize: 12, color: '#1f7ccf', fontWeight: '700', marginTop: 4 },
  todayTripCard: {
    borderWidth: 1,
    borderColor: '#d8e5f4',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    backgroundColor: '#fafdff',
    gap: 4,
  },
  tripFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  tripFilterChip: {
    borderWidth: 1,
    borderColor: '#d8e5f4',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#ffffff',
  },
  tripFilterChipActive: {
    backgroundColor: '#edf5ff',
    borderColor: '#1f7ccf',
  },
  tripFilterChipText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 12,
  },
  tripFilterChipTextActive: {
    color: '#1d4f84',
  },
  tabIconWrap: {
    position: 'relative',
  },
  faqContactCard: {
    borderColor: '#f4c3c3',
    borderWidth: 1,
  },
  faqContactButton: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: '#ef4444',
    borderWidth: 1,
    borderColor: '#fff',
    position: 'absolute',
    top: -2,
    right: -4,
  },
  unreadDotLarge: {
    width: 11,
    height: 11,
    borderRadius: 999,
    backgroundColor: '#ef4444',
    marginLeft: 6,
  },
  chatPageContainer: {
    flex: 1,
    padding: 12,
    paddingBottom: TAB_BAR_HEIGHT + 16,
  },
  chatLayout: {
    flex: 1,
    flexDirection: Platform.OS === 'web' ? 'row' : 'column',
    gap: 12,
    minHeight: 0,
  },
  chatSidebar: {
    width: Platform.OS === 'web' ? 320 : '100%',
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    padding: 12,
    minHeight: 0,
  },
  chatSidebarActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  chatSidebarActionButton: {
    flex: 1,
    marginBottom: 0,
  },
  chatFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  chatThreadList: {
    flex: 1,
    minHeight: 0,
  },
  chatThreadItem: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    backgroundColor: '#f8fafc',
  },
  chatThreadItemActive: {
    borderColor: '#16a34a',
    backgroundColor: '#ecfdf3',
  },
  chatThreadHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chatThreadRoute: {
    fontWeight: '700',
    color: '#0f172a',
    flex: 1,
    marginRight: 8,
  },
  chatMainPane: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    padding: 12,
    gap: 10,
    minHeight: 0,
  },
  chatMainHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  chatNotificationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#f8fafc',
  },
  chatNotificationButtonSidebar: {
    justifyContent: 'space-between',
    marginBottom: 0,
  },
  chatNotificationsPanel: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#f8fafc',
    marginTop: 8,
    marginBottom: 12,
  },
  notificationItem: {
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingTop: 8,
    marginTop: 8,
  },
  chatProgressCard: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#f8fafc',
    gap: 8,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  progressStepWrap: {
    flex: 1,
    alignItems: 'center',
  },
  progressStepTop: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 4,
  },
  progressStepConnector: {
    position: 'absolute',
    top: 5,
    left: '50%',
    width: '100%',
    height: 2,
    backgroundColor: '#cbd5e1',
  },
  progressStepConnectorActive: {
    backgroundColor: '#16a34a',
  },
  progressStepDot: {
    width: 12,
    height: 12,
    borderRadius: 999,
    backgroundColor: '#cbd5e1',
    zIndex: 1,
  },
  progressStepDotActive: {
    backgroundColor: '#16a34a',
  },
  progressStepLabel: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '700',
    textAlign: 'center',
  },
  progressStepLabelActive: {
    color: '#166534',
  },
  chatAnnouncementCard: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#f8fafc',
    gap: 8,
  },
  announcementItem: {
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingTop: 8,
    marginTop: 8,
  },
  chatPrivateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatBackButton: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#f8fafc',
  },
  driverSelectorWrap: {
    gap: 6,
  },
  privateChatDropdownTrigger: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  privateChatDropdownTriggerActive: {
    borderColor: '#16a34a',
    backgroundColor: '#ecfdf3',
  },
  privateChatDropdownTriggerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  privateChatDropdownTriggerText: {
    color: '#0f172a',
    fontWeight: '700',
    fontSize: 13,
  },
  privateChatDropdownChevron: {
    color: '#0f172a',
    fontSize: 12,
    fontWeight: '700',
  },
  privateChatDropdownMenu: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    marginTop: 6,
    maxHeight: 180,
    backgroundColor: '#fff',
  },
  privateChatDropdownOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  privateChatDropdownOptionActive: {
    backgroundColor: '#ecfdf3',
  },
  privateChatDropdownOptionText: {
    color: '#0f172a',
    fontWeight: '600',
    fontSize: 13,
  },
  privateChatDropdownOptionTextActive: {
    color: '#166534',
    fontWeight: '700',
  },
  specialRequestDecisionCard: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#f8fafc',
    gap: 8,
  },
  chatPrivateCard: {
    borderWidth: 1,
    borderColor: '#dbe2ea',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#fff',
    gap: 8,
  },
  chatPrivateCardExpanded: {
    flex: 1,
    minHeight: 0,
  },
  chatMessagesScroll: {
    flex: 1,
    minHeight: 0,
  },
});
