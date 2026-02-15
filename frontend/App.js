import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  Linking,
  Platform,
  Switch
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import {
  user as mockUser,
  rewards as mockRewards,
  weeklySummary as mockWeeklySummary,
  nextTrips as mockNextTrips,
  rideRequests as mockRideRequests,
  messages as mockChatMessages,
} from './src/data/mockData';
import { TERMS_AND_CONDITIONS_TEXT } from './src/data/termsAndConditions';
import { createReviewsClient } from './src/services/reviewsClient';

const DEFAULT_API_PORT = 4000;
const REWARDS_AUTO_SYNC_MS = 15000;
const AUTOCOMPLETE_MIN_CHARS = 3;
const AUTOCOMPLETE_DEBOUNCE_MS = 300;
const DRIVER_RECENT_REVIEWS_LIMIT = 5;
const DEFAULT_LUGGAGE_SURCHARGE_EUR = 1.5;
const CHAT_FILTER_OPTIONS = ['in_corso', 'confermati', 'da_confermare', 'conclusi'];
const CHAT_READ_AT_KEY = 'chatReadAtByConversation';
const CHAT_INBOX_POLL_MS = 10000;
const PAYMENT_METHOD_OPTIONS = [
  { value: 'card', label: 'Carta' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'apple_pay', label: 'Apple Pay' },
  { value: 'google_pay', label: 'Google Pay' },
];
const LUGGAGE_POLICY_TEXT = 'Ogni passeggero ha diritto a portare uno zaino. Se vuoi aggiungere una valigia (max 55x40x20 cm) e previsto un piccolo sovrapprezzo.';
const WEB_DATE_INPUT_STYLE = {
  width: '100%',
  height: 42,
  backgroundColor: '#f7f9fb',
  borderRadius: 12,
  border: '1px solid #e2e8f0',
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
const DRIVER_VERIFICATION_MAX_DOC_BYTES = 5 * 1024 * 1024;
const DRIVER_VERIFICATION_ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
]);
const DRIVER_VERIFICATION_PENDING_STATUSES = new Set(['submitted', 'in_review']);
const DRIVER_VERIFICATION_DENIED_STATUSES = new Set(['denied', 'rejected']);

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
        reject(new Error('Impossibile leggere il file selezionato'));
        return;
      }
      resolve(base64Data);
    };
    reader.onerror = () => reject(new Error('Errore durante la lettura del file'));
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
        <Text style={styles.webDateHint}>Puoi anche digitare il giorno manualmente.</Text>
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
  greeting: 'Ciao! 👋',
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

const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];

const tabs = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'search', label: 'Cerca', icon: '🔍' },
  { id: 'rewards', label: 'Premi', icon: '🎁' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'profile', label: 'Profilo', icon: '👤' }
];
const menuItems = [
  { id: 'report', label: 'Report', icon: '🚩' },
  { id: 'rewards-history', label: 'Storico rewards', icon: '📜' },
  { id: 'driver-verification', label: 'Diventa autista', icon: '🛡️' },
  { id: 'delete-account', label: 'Elimina account', icon: '🗑️' },
];
const REPORT_TYPE_OPTIONS = [
  { value: 'report bug', label: 'Report bug' },
  { value: 'report profilo', label: 'Report profilo' },
  { value: 'report viaggio', label: 'Report viaggio' },
  { value: 'report pagamento', label: 'Report pagamento' },
  { value: 'altro', label: 'Altro' },
];
const DEFAULT_REPORT_FORM = {
  reportType: REPORT_TYPE_OPTIONS[0].value,
  subject: '',
  description: '',
};

const DEFAULT_TIER_LEVELS = [
  { key: 'bronze', name: 'Bronzo', threshold: 700, bonusPoints: 50 },
  { key: 'silver', name: 'Argento', threshold: 2000, bonusPoints: 200 },
  { key: 'gold', name: 'Oro', threshold: 4500, bonusPoints: 500 },
];
const buildDemoTicketCode = () => `TKT-DEMO-${Math.floor(100000 + Math.random() * 900000)}`;

const getReportStatusProps = status => {
  if (status === 'chiusa' || status === 'chiuso') {
    return { label: 'Chiuso', style: [styles.badge, styles.reportBadgeClosed] };
  }

  if (status === 'letta') {
    return { label: 'Letta', style: [styles.badge, styles.reportBadgeReview] };
  }

  return { label: 'Inviata', style: [styles.badge, styles.reportBadgeOpen] };
};

const getReportTypeLabel = value => {
  const found = REPORT_TYPE_OPTIONS.find(option => option.value === value);
  return found?.label || 'Altro';
};

const normalizeReportItem = report => {
  const createdAt = report?.createdAt || new Date().toISOString();
  const resolvedDate = typeof report?.date === 'string' ? report.date : createdAt.slice(0, 10);

  return {
    id: report?._id || report?.id || `report-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ticketCode: report?.ticketId || report?.ticketCode || 'TKT-ND',
    sender: report?.sender || null,
    subject: report?.subject || '',
    reportType: report?.reportType || 'altro',
    description: report?.description || '',
    status: report?.status || 'inviata',
    date: resolvedDate,
    createdAt,
    updatedAt: report?.updatedAt || createdAt,
    statusHistory: Array.isArray(report?.statusHistory) ? report.statusHistory : [],
  };
};
const TAB_BAR_HEIGHT = 64;

const formatTime = value => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
};

const formatDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const formatDateTime = value => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatReportDate = value => {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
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

const buildConversationKey = ({ rideId, channel, bookingId }) => {
  const normalizedRideId = rideId ? String(rideId) : '';
  const normalizedChannel = channel === 'private' ? 'private' : 'group';
  const normalizedBookingId = bookingId ? String(bookingId) : '';
  return normalizedChannel === 'group'
    ? `group:${normalizedRideId}`
    : `private:${normalizedRideId}:${normalizedBookingId}`;
};

const normalizeRide = ride => {
  const fromLocation = typeof ride.from === 'object' ? ride.from : { name: ride.from };
  const toLocation = typeof ride.to === 'object' ? ride.to : { name: ride.to };
  const fromLabel = fromLocation?.name || 'Partenza';
  const toLabel = toLocation?.name || 'Destinazione';

  const seatsLeft = typeof ride.seats === 'number'
    ? Math.max(ride.seats, 0)
    : Math.max(Number(ride.seatsLeft || 0), 0);
  const luggageLeft = typeof ride.luggage === 'number'
    ? Math.max(ride.luggage, 0)
    : Math.max(Number(ride.luggageLeft || 0), 0);

  const dateObj = new Date(ride.time);
  const isValidDate = !Number.isNaN(dateObj.getTime());

  let driverName = 'Autista';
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
    date: isValidDate ? dateObj.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '',
    time: isValidDate ? dateObj.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : ride.time,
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
    startedAt: ride.startedAt || null,
    completedAt: ride.completedAt || null,
  };
};

const normalizeBooking = booking => {
  const rawTime = booking.time || booking.ride?.time;
  const dateObj = new Date(rawTime);
  const isValidDate = !Number.isNaN(dateObj.getTime());
  const fromLocation = typeof booking.from === 'object' ? booking.from : { name: booking.from };
  const toLocation = typeof booking.to === 'object' ? booking.to : { name: booking.to };
  const fromLabel = fromLocation?.name || 'Partenza';
  const toLabel = toLocation?.name || 'Destinazione';
  const rideId = booking.ride?._id || booking.ride;
  const specialRequest = booking.specialRequest || {};
  const pricing = booking.pricing || {};
  const rideStatus = booking.ride?.status || null;
  const rawBookingStatus = booking.status;
  const displayStatus = rideStatus === 'completed' && rawBookingStatus === 'confirmed'
    ? 'completed'
    : rawBookingStatus;

  return {
    id: booking._id || booking.id,
    rideId,
    from: fromLabel,
    to: toLabel,
    date: isValidDate ? dateObj.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : formatDate(booking.time),
    time: isValidDate ? dateObj.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : formatTime(booking.time),
    rawDate: isValidDate ? dateObj : new Date(0),
    pickup: booking.pickup || booking.meetingPoint,
    status: displayStatus,
    rideStatus,
    driver: booking.driverName || booking.driver,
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
    needsReview: rideStatus === 'completed' && rawBookingStatus === 'confirmed' && !booking.reviewStatus,
  };
};

const normalizeChatTarget = (target) => {
  if (!target) {
    return null;
  }

  const rideTime = target.rideTime || target.time || null;
  const dateObj = new Date(rideTime);
  const isValidDate = !Number.isNaN(dateObj.getTime());

  return {
    id: target.id || target.bookingId,
    bookingId: target.bookingId || target.id,
    rideId: target.rideId,
    rideStatus: target.rideStatus || null,
    rideStartedAt: target.rideStartedAt || null,
    rideCompletedAt: target.rideCompletedAt || null,
    bookingStatus: target.bookingStatus || target.status || 'pending',
    specialRequestStatus: target.specialRequestStatus || 'none',
    from: target.from || 'Partenza',
    to: target.to || 'Destinazione',
    driver: target.driver || { id: null, name: 'Autista' },
    passenger: target.passenger || { id: null, name: 'Passeggero' },
    roleForCurrentUser: target.roleForCurrentUser || 'passenger',
    time: isValidDate ? dateObj.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : formatTime(rideTime),
    date: isValidDate ? dateObj.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : formatDate(rideTime),
    rawDate: isValidDate ? dateObj : new Date(0),
  };
};

const getStatusProps = status => {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'scheduled') {
    return { label: 'In programma', style: [styles.badge, styles.badgeInfo] };
  }
  if (normalized === 'completed') {
    return { label: 'Terminato', style: [styles.badge, styles.badgeNeutral] };
  }

  if (normalized === 'in_progress') {
    return { label: 'In corso', style: [styles.badge, styles.badgeSuccess] };
  }

  if (normalized === 'pending_special_request') {
    return { label: 'In attesa richiesta speciale', style: [styles.badge, styles.badgePending] };
  }

  if (normalized === 'pending') {
    return { label: 'In attesa', style: [styles.badge, styles.badgePending] };
  }

  if (normalized === 'confirmed') {
    return { label: 'Confermato', style: [styles.badge, styles.badgeSuccess] };
  }

  if (normalized === 'cancelled') {
    return { label: 'Annullato', style: [styles.badge, styles.badgeDanger] };
  }

  return { label: 'In attesa', style: [styles.badge, styles.badgePending] };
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
  const title =
    (typeof reward?.title === 'string' && reward.title.trim()) ||
    (typeof reward?.nomePremio === 'string' && reward.nomePremio.trim()) ||
    `Premio ${index + 1}`;
  const description =
    (typeof reward?.description === 'string' && reward.description.trim()) ||
    (typeof reward?.descrizione === 'string' && reward.descrizione.trim()) ||
    '';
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
    userName: user?.name || item?.userName || 'Utente',
    userEmail: user?.email || item?.userEmail || 'Email non disponibile',
    rewardName: reward?.name || item?.rewardName || 'Premio',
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
  historyLink: mockRewards?.historyLink || 'Vedi Storico',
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
    historyLink: payload?.historyLink || baseState.historyLink || 'Vedi Storico',
    items: hasItems ? remoteItems : baseState.items,
    history: hasHistory ? remoteHistory : (baseState.history || []),
    tierProgress: mergedTierProgress,
  };
};

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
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
  const [rewards, setRewards] = useState({
    balance: 0,
    status: 'Bronze',
    historyLink: 'Vedi Storico',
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
    time: '',
    seats: '1',
    luggage: '0',
  });
  const [formStatus, setFormStatus] = useState({ loading: false, error: '', success: '' });
  const [chatMessages, setChatMessages] = useState([]);
  const [chatTarget, setChatTarget] = useState(null);
  const [chatTargets, setChatTargets] = useState([]);
  const [chatFilter, setChatFilter] = useState(CHAT_FILTER_OPTIONS[0]);
  const [chatInbox, setChatInbox] = useState([]);
  const [chatReadAtByConversation, setChatReadAtByConversation] = useState({});
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatActionLoading, setChatActionLoading] = useState(false);
  const [publicProfileState, setPublicProfileState] = useState({
    visible: false,
    loading: false,
    error: '',
    profile: null,
  });
  const [profileSettings, setProfileSettings] = useState(DEFAULT_PROFILE_SETTINGS);
  const [profileHistory, setProfileHistory] = useState([]);
  const [activeRewardRedemptions, setActiveRewardRedemptions] = useState([]);
  const [rewardExpiredNotice, setRewardExpiredNotice] = useState(false);
  const [isBurgerMenuOpen, setIsBurgerMenuOpen] = useState(false);
  const [accountDeleteLoading, setAccountDeleteLoading] = useState(false);
  const [reportForm, setReportForm] = useState(DEFAULT_REPORT_FORM);
  const [reportFormStatus, setReportFormStatus] = useState({ loading: false, error: '', success: '' });
  const [reports, setReports] = useState([]);
  const [reportNotifications, setReportNotifications] = useState([]);
  const reportStatusCacheRef = useRef({});
  const [lastActiveAt, setLastActiveAt] = useState(Date.now());
  const [modalVisible, setModalVisible] = useState(false);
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
  const [bookingRequest, setBookingRequest] = useState({
    seats: '1',
    luggage: '0',
    specialRequest: '',
    paymentMethod: 'card',
  });
  const [driverReviewsSummary, setDriverReviewsSummary] = useState({});
  const [driverRecentReviews, setDriverRecentReviews] = useState({});
  const [driverReviewsLoading, setDriverReviewsLoading] = useState(false);
  const [driverReviewsError, setDriverReviewsError] = useState('');
  const [pendingReviewTarget, setPendingReviewTarget] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 0 });
  const [reviewSubmissionStatus, setReviewSubmissionStatus] = useState({ loading: false, error: '', success: '' });
  const [missingReviewReminder, setMissingReviewReminder] = useState(null);
  // Stato per il toggle "Notificami"
  const [notifySwitch, setNotifySwitch] = useState(false);
  // Stato specifico per i risultati della ricerca
  const [searchResults, setSearchResults] = useState([]);
  // Serve per capire se l'utente ha premuto "Cerca" almeno una volta
  const [searchHasRun, setSearchHasRun] = useState(false);
  const [driverVerification, setDriverVerification] = useState(null);
  const [driverVerificationModalVisible, setDriverVerificationModalVisible] = useState(false);
  const [driverVerificationSubmitting, setDriverVerificationSubmitting] = useState(false);
  const [driverVerificationForm, setDriverVerificationForm] = useState({
    licenseDocument: null,
    rcAutoCoverageDocument: null,
  });
  const [activeNewRideAutocompleteField, setActiveNewRideAutocompleteField] = useState(null);
  const [newRideAutocompleteState, setNewRideAutocompleteState] = useState({
    from: { loading: false, error: '', items: [] },
    to: { loading: false, error: '', items: [] },
  });
  const newRideAutocompleteDebounceRef = useRef({ from: null, to: null });
  const newRideAutocompleteRequestRef = useRef({ from: 0, to: 0 });

  // GESTIONE DEEP LINKING (Login OAuth)
  useEffect(() => {
    // Funzione unica per gestire l'URL (chiamata sia all'avvio che al resume)
    const handleDeepLink = async (url) => {
      if (!url) return;

      console.log("Deep link intercettato:", url);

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
          Alert.alert("Errore Login", decodeURIComponent(error));
          return;
        }

        if (accessToken) {
          console.log("Token trovato, eseguo login...");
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
        savedTermsAccepted,
        savedChatReadAt,
      ] = await Promise.all([
        storage.getItem('authToken'),
        storage.getItem('refreshToken'),
        storage.getItem(AUTH_MODE_KEY),
        storage.getItem(PROFILE_SETTINGS_KEY),
        storage.getItem(PROFILE_HISTORY_KEY),
        storage.getItem(TERMS_ACCEPTED_KEY),
        storage.getItem(CHAT_READ_AT_KEY),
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
      setTermsAccepted(savedTermsAccepted === 'true');
      setTermsReady(true);
      const parsedProfileSettings = normalizeProfileSettings(
        parseJson(savedProfileSettings) || DEFAULT_PROFILE_SETTINGS
      );
      const parsedProfileHistory = parseJson(savedProfileHistory);
      setProfileSettings(parsedProfileSettings);
      setProfileHistory(Array.isArray(parsedProfileHistory) ? parsedProfileHistory : []);
      setChatReadAtByConversation(parseJson(savedChatReadAt) || {});
      setAuthReady(true);
    };
    restoreToken();
  }, []);

  const apiFetch = useCallback(
    async (path, options = {}, config = {}) => {
      const headers = {
        'Content-Type': 'application/json',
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
          headers: { 'Content-Type': 'application/json' },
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
        const message = payload?.message || `Errore ${response.status}`;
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
    if (status === 'published') return 'pubblicata';
    if (status === 'pending' || status === 'flagged') return 'in verifica';
    if (status === 'removed') return 'rimossa';
    return 'in verifica';
  }, []);

  const fetchDriverReviewsData = useCallback(async (driverId) => {
    if (!driverId || useMockData) {
      return;
    }

    setDriverReviewsLoading(true);
    setDriverReviewsError('');

    try {
      const payload = await reviewsClient.getDriverReviews(driverId, { limit: DRIVER_RECENT_REVIEWS_LIMIT });
      const items = Array.isArray(payload?.items) ? payload.items : [];
      const publishedItems = items.filter(item => item?.status === 'published');

      setDriverReviewsSummary(prev => ({ ...prev, [driverId]: payload?.summary || null }));
      setDriverRecentReviews(prev => ({ ...prev, [driverId]: publishedItems }));
    } catch (error) {
      setDriverReviewsError(error.message || 'Impossibile caricare le recensioni del driver.');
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
      const mockChatTargets = normalizedBookings.map(item => normalizeChatTarget({
        id: item.id,
        bookingId: item.id,
        rideId: item.rideId,
        rideStatus: item.rideStatus || item.status,
        bookingStatus: item.status,
        from: item.from,
        to: item.to,
        roleForCurrentUser: 'passenger',
        driver: {
          id: item.driverId,
          name: item.driver || 'Autista',
        },
        passenger: {
          id: user._id || 'demo-user',
          name: user.name || 'Passeggero',
        },
        rideTime: item.rawDate || item.time,
      }));
      setChatTargets(mockChatTargets);
      setRewards(getDefaultRewardsState());
      setChatMessages(mockChatMessages);
      setDriverVerification(null);

      if (!chatTarget && mockChatTargets[0]?.rideId) {
        setChatTarget({
          rideId: mockChatTargets[0].rideId,
          bookingId: null,
          channel: 'group',
        });
      }

      setDataLoading(false);
      return;
    }

    const [ridesResult, bookingsResult, profileResult, rewardsResult, myReviewsResult, chatTargetsResult] = await Promise.allSettled([
      apiFetch('/rides'),
      apiFetch('/bookings/mine'),
      apiFetch('/auth/me'),
      apiFetch('/rewards'),
      reviewsClient.getMyReviews(),
      apiFetch('/bookings/chat-targets'),
    ]);

    let normalizedRides = [];
    let normalizedBookings = [];
    let normalizedChatTargets = [];

    if (ridesResult.status === 'fulfilled') {
      const ridesData = ridesResult.value?.rides ?? ridesResult.value ?? [];
      normalizedRides = Array.isArray(ridesData) ? ridesData.map(normalizeRide) : [];
      setRides(normalizedRides);
    } else {
      setRides([]);
      setDataError(prev => prev || ridesResult.reason?.message || 'Impossibile caricare le corse');
    }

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
      setDataError(prev => prev || bookingsResult.reason?.message || 'Impossibile caricare le prenotazioni');
    }

    if (chatTargetsResult.status === 'fulfilled') {
      const source = Array.isArray(chatTargetsResult.value?.items) ? chatTargetsResult.value.items : [];
      normalizedChatTargets = source.map(normalizeChatTarget).filter(Boolean);
    } else {
      normalizedChatTargets = normalizedBookings.map(item => normalizeChatTarget({
        id: item.id,
        bookingId: item.id,
        rideId: item.rideId,
        rideStatus: item.rideStatus || item.status,
        bookingStatus: item.status,
        from: item.from,
        to: item.to,
        roleForCurrentUser: 'passenger',
        driver: { id: item.driverId, name: item.driver || 'Autista' },
        passenger: { id: item.passengerId, name: user.name || 'Passeggero' },
        rideTime: item.rawDate || item.time,
      }));
    }

    const syntheticDriverTargets = normalizedRides
      .filter((ride) => {
        const driverId = ride.driverId && ride.driverId._id ? ride.driverId._id : ride.driverId;
        return String(driverId) === String(user._id);
      })
      .map(ride => normalizeChatTarget({
        id: `driver-ride-${ride.id}`,
        bookingId: null,
        rideId: ride.id,
        rideStatus: ride.status,
        bookingStatus: ride.status,
        from: ride.from,
        to: ride.to,
        roleForCurrentUser: 'driver',
        driver: { id: user._id, name: user.name || ride.driver || 'Autista' },
        passenger: { id: null, name: 'Passeggeri corsa' },
        rideTime: ride.rawDate || ride.time,
      }))
      .filter(Boolean);

    const existingRideIds = new Set(normalizedChatTargets.map(item => String(item.rideId)));
    syntheticDriverTargets.forEach((target) => {
      if (!existingRideIds.has(String(target.rideId))) {
        normalizedChatTargets.push(target);
      }
    });
    setChatTargets(normalizedChatTargets);

    if (profileResult.status === 'fulfilled' && profileResult.value?.user) {
      const userPayload = profileResult.value.user;
      const inferredProfileSettings = profileSettingsFromLegacyPreferences(userPayload.preferences);
      const remoteProfileSettings = normalizeProfileSettings({
        bio: userPayload.bio,
        musicGenres: userPayload.musicGenres,
        talkativeness: userPayload.talkativeness,
        petsAllowed: userPayload.petsAllowed,
        studyPathType: userPayload.studyPathType,
        studyCourseName: userPayload.studyCourseName,
      });
      const serverProfileSettings = hasCustomProfileSettings(remoteProfileSettings)
        ? remoteProfileSettings
        : inferredProfileSettings;
      const activeProfileSettings = hasCustomProfileSettings(profileSettings)
        ? profileSettings
        : serverProfileSettings;
      if (!hasCustomProfileSettings(profileSettings)) {
        setProfileSettings(activeProfileSettings);
      }

      // --- NUOVO: CALCOLO STATISTICHE DINAMICHE ---
      // 1. Quanti viaggi ho fatto io come autista?
      const driverTripsCount = normalizedRides.filter(r => {
        const rDriverId = r.driverId && r.driverId._id ? r.driverId._id : r.driverId;
        return String(rDriverId) === String(userPayload._id);
      }).length;

      // 2. Quanti viaggi ho fatto come passeggero?
      const passengerTripsCount = normalizedBookings.length;
      
      const completedTripsCount = normalizedBookings.filter(b => String(b.rideStatus || b.status) === 'completed').length
        + normalizedRides.filter(r => String(r.status) === 'completed').length;
      const co2Saved = Number(userPayload?.co2SavedKg || 0);

      setUser(prev => ({
        ...fallbackUser,
        ...prev,
        ...userPayload,
        bio: activeProfileSettings.bio,
        preferences: buildPreferenceChips(activeProfileSettings),
        stats: {
          ...(userPayload.stats || {}), // Tieni il livello e punti attuali
          trips: completedTripsCount || (driverTripsCount + passengerTripsCount),
          co2SavedKg: Number(co2Saved.toFixed(1)),
        }
      }));
      setDriverVerification(profileResult.value.driverVerification || null);
    }

    if (rewardsResult.status === 'fulfilled') {
      setRewards(prev => mergeRewardsState(prev, rewardsResult.value));
    } else {
      setDataError(prev => prev || rewardsResult.reason?.message || 'Impossibile caricare i premi');
    }

    const firstBooking = normalizedBookings[0];
    const firstRide = normalizedRides[0];
    const firstChatTarget = normalizedChatTargets[0];

    if (!chatTarget && (firstChatTarget?.rideId || firstBooking?.rideId || firstRide?.id)) {
      setChatTarget({
        rideId: firstChatTarget?.rideId || firstBooking?.rideId || firstRide?.id,
        bookingId: firstChatTarget?.bookingId || firstBooking?.id || null,
        channel: firstChatTarget?.bookingId ? 'private' : 'group',
      });
    }

    setDataLoading(false);
  }, [apiFetch, chatTarget, profileSettings, reviewsClient, useMockData, user._id, user.name]);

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
    if (chatTarget) {
      return;
    }

    if (chatTargets[0]) {
      setChatTarget({
        rideId: chatTargets[0].rideId,
        bookingId: null,
        channel: 'group',
      });
      return;
    }

    if (bookings[0] || rides[0]) {
      setChatTarget({
        rideId: bookings[0]?.rideId || rides[0]?.id,
        bookingId: null,
        channel: 'group',
      });
    }
  }, [bookings, rides, chatTarget, chatTargets]);

  useEffect(() => {
    if (!chatTargets.length || !chatTarget) {
      return;
    }

    const isGroupTarget = (chatTarget.channel || (chatTarget.bookingId ? 'private' : 'group')) === 'group';
    const exists = chatTargets.some(item => (
      String(item.rideId) === String(chatTarget.rideId)
      && (isGroupTarget || String(item.bookingId || '') === String(chatTarget.bookingId || ''))
    ));

    if (!exists) {
      setChatTarget({
        rideId: chatTargets[0].rideId,
        bookingId: chatTargets[0].bookingId,
        channel: chatTargets[0].bookingId ? 'private' : 'group',
      });
    }
  }, [chatTarget, chatTargets]);

  const markConversationRead = useCallback((target, messagesPayload = null) => {
    if (!target?.rideId) {
      return;
    }
    const channel = target.channel || (target.bookingId ? 'private' : 'group');
    const key = buildConversationKey({ rideId: target.rideId, channel, bookingId: target.bookingId });

    const messages = Array.isArray(messagesPayload) ? messagesPayload : null;
    const lastTimestampMs = messages
      ? messages.reduce((acc, msg) => {
          const raw = msg?.timestamp || msg?.createdAt || msg?.time || null;
          const ms = raw ? new Date(raw).getTime() : NaN;
          return Number.isFinite(ms) ? Math.max(acc, ms) : acc;
        }, 0)
      : Date.now();

    if (!lastTimestampMs) {
      return;
    }

    const iso = new Date(lastTimestampMs).toISOString();
    setChatReadAtByConversation(prev => {
      const prevMs = prev?.[key] ? new Date(prev[key]).getTime() : 0;
      if (Number.isFinite(prevMs) && prevMs >= lastTimestampMs) {
        return prev;
      }
      const next = { ...(prev || {}), [key]: iso };
      storage.setItem(CHAT_READ_AT_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const fetchChatMessages = useCallback(async () => {
    if (!chatTarget?.rideId) {
      return;
    }

    if (useMockData) {
      setChatMessages(mockChatMessages);
      return;
    }

    setChatError('');
    setChatLoading(true);
    try {
      const params = new URLSearchParams();
      if (chatTarget.bookingId) {
        params.set('bookingId', chatTarget.bookingId);
      }
      if (chatTarget.channel) {
        params.set('channel', chatTarget.channel);
      }
      const query = params.toString() ? `?${params.toString()}` : '';
      const payload = await apiFetch(`/rides/${chatTarget.rideId}/messages${query}`);
      const normalized = Array.isArray(payload) ? payload : [];
      setChatMessages(normalized);
      markConversationRead(chatTarget, normalized);
    } catch (error) {
      setChatError(error.message || 'Impossibile caricare i messaggi');
    } finally {
      setChatLoading(false);
    }
  }, [apiFetch, chatTarget, markConversationRead, useMockData]);

  const fetchChatInbox = useCallback(async () => {
    if (useMockData) {
      setChatInbox([]);
      return;
    }
    if (!authToken) {
      return;
    }
    try {
      const payload = await apiFetch('/bookings/chat-inbox');
      const items = Array.isArray(payload?.items) ? payload.items : [];
      setChatInbox(items);
    } catch (error) {
      // Keep chat usable even if inbox fails.
    }
  }, [apiFetch, authToken, useMockData]);

  useEffect(() => {
    if (useMockData) {
      return undefined;
    }
    // Keep chat notifications updated even when the user is not on the Chat tab.
    if (!authToken) {
      return undefined;
    }
    fetchChatInbox();
    const interval = setInterval(fetchChatInbox, CHAT_INBOX_POLL_MS);
    return () => clearInterval(interval);
  }, [authToken, fetchChatInbox, useMockData]);

  useEffect(() => {
    if (useMockData) {
      return undefined;
    }

    if (activeTab !== 'chat' || !authToken || !chatTarget?.rideId) {
      return undefined;
    }

    fetchChatMessages();
    const interval = setInterval(fetchChatMessages, 10000);
    return () => clearInterval(interval);
  }, [activeTab, authToken, chatTarget, fetchChatMessages, useMockData]);

  const handleAuthSuccess = async payload => {
    const token = payload?.token || payload?.accessToken;
    if (!token) {
      throw new Error('Token non ricevuto dal server.');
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
      const inferredProfileSettings = profileSettingsFromLegacyPreferences(payload.user.preferences);
      const remoteProfileSettings = normalizeProfileSettings({
        bio: payload.user.bio,
        musicGenres: payload.user.musicGenres,
        talkativeness: payload.user.talkativeness,
        petsAllowed: payload.user.petsAllowed,
        studyPathType: payload.user.studyPathType,
        studyCourseName: payload.user.studyCourseName,
      });
      const serverProfileSettings = hasCustomProfileSettings(remoteProfileSettings)
        ? remoteProfileSettings
        : inferredProfileSettings;
      const activeProfileSettings = hasCustomProfileSettings(profileSettings)
        ? profileSettings
        : serverProfileSettings;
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
    setReportForm(DEFAULT_REPORT_FORM);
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
        throw new Error('Risposta OAuth incompleta.');
      }
      if (result.type === 'dismiss' || result.type === 'cancel') {
        throw new Error('Accesso annullato.');
      }
    } catch (error) {
      setAuthError(error.message || 'Accesso non riuscito');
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
            date: request.date || 'Oggi',
            time: request.time || '14:00',
          };
        })
      );
      setRewards({
        balance: Number(mockRewards?.balance || 0),
        status: mockRewards?.status || 'Bronze',
        historyLink: mockRewards?.historyLink || 'Vedi Storico',
        items: normalizeRewardItems(mockRewards?.items),
        history: normalizeRewardHistoryItems(mockRewards?.history),
        tierProgress: deriveTierProgress({
          totalAccumulatedPoints: Number(mockRewards?.balance || 0),
          currentTier: mockRewards?.status || 'Bronzo',
        }),
      });
      setChatMessages(mockChatMessages);
      setChatTargets(
        mockRideRequests.map((request, index) => {
          const fallbackRide = mockNextTrips[index % mockNextTrips.length] || mockNextTrips[0];
          return normalizeChatTarget({
            id: request.id || `mock-booking-${index + 1}`,
            bookingId: request.id || `mock-booking-${index + 1}`,
            rideId: request.rideId || fallbackRide?.id,
            rideStatus: 'scheduled',
            bookingStatus: 'confirmed',
            from: request.from || fallbackRide?.from,
            to: request.to || fallbackRide?.to,
            roleForCurrentUser: 'passenger',
            driver: { id: 'demo-driver', name: fallbackRide?.driver || 'Autista demo' },
            passenger: { id: 'demo-user', name: mockUser.name || 'Utente demo' },
            rideTime: fallbackRide?.time || new Date().toISOString(),
          });
        })
      );
      setChatTarget({
        rideId: mockNextTrips[0]?.id || null,
        bookingId: mockRideRequests[0]?.id || null,
        channel: 'private',
      });
      setReportForm(DEFAULT_REPORT_FORM);
      setReportFormStatus({ loading: false, error: '', success: '' });
      setReports([]);
      setReportNotifications([]);
      reportStatusCacheRef.current = {};
      await storage.setItem('authToken', 'demo-mock-token');
      await storage.setItem(AUTH_MODE_KEY, 'demo');
      await storage.removeItem('refreshToken');
      setLastActiveAt(Date.now());
      setActiveTab('home');
      setAuthError(error.message || 'Backend demo non disponibile: attivata modalita mock locale.');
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
    setRides([]);
    setRewards({
      balance: 0,
      status: 'Bronze',
      historyLink: 'Vedi Storico',
      items: [],
      history: [],
      tierProgress: deriveTierProgress({ totalAccumulatedPoints: 0 }),
    });
    setChatMessages([]);
    setChatTargets([]);
    setChatTarget(null);
    setChatFilter(CHAT_FILTER_OPTIONS[0]);
    setPublicProfileState({
      visible: false,
      loading: false,
      error: '',
      profile: null,
    });
    setProfileSettings(DEFAULT_PROFILE_SETTINGS);
    setProfileHistory([]);
    setActiveRewardRedemptions([]);
    setRewardExpiredNotice(false);
    setIsBurgerMenuOpen(false);
    setDriverVerification(null);
    setDriverVerificationModalVisible(false);
    setDriverVerificationSubmitting(false);
    setDriverVerificationForm({
      licenseDocument: null,
      rcAutoCoverageDocument: null,
    });
    setReportForm(DEFAULT_REPORT_FORM);
    setReportFormStatus({ loading: false, error: '', success: '' });
    setReports([]);
    setReportNotifications([]);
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
    const message =
      'i documenti inseriti sono corretti? è possibile avere solo una richiesta attiva alla volta.';

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      return window.confirm(message);
    }

    return new Promise(resolve => {
      Alert.alert(
        'Conferma invio',
        message,
        [
          { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Conferma', onPress: () => resolve(true) },
        ]
      );
    });
  };

  const resetDriverVerificationForm = () => {
    setDriverVerificationForm({
      licenseDocument: null,
      rcAutoCoverageDocument: null,
    });
  };

  const openDriverVerificationFlow = () => {
    const currentIdentityStatus =
      user?.verification?.identityStatus || user?.identityStatus || 'unverified';

    if (DRIVER_VERIFICATION_PENDING_STATUSES.has(driverVerification?.status)) {
      showDialog(
        'Richiesta già inviata',
        'la richiesta è stata già inviata. Possono volerci fino a 48h per la verifica dei documenti da parte di un nostro operatore'
      );
      return;
    }

    if (currentIdentityStatus === 'verified' && user?.role === 'driver') {
      showDialog('Profilo già verificato', 'Il tuo profilo è già abilitato come autista.');
      return;
    }

    setDriverVerificationModalVisible(true);
  };

  const closeDriverVerificationFlow = () => {
    if (driverVerificationSubmitting) {
      return;
    }
    setDriverVerificationModalVisible(false);
    resetDriverVerificationForm();
  };

  const pickDriverVerificationFile = async field => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      showDialog(
        'Upload non disponibile',
        "Il caricamento documenti è disponibile dalla versione web dell'app."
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
          'Formato non valido',
          'Sono consentiti solo file PDF, PNG o JPEG.'
        );
        return;
      }

      if (selectedFile.size > DRIVER_VERIFICATION_MAX_DOC_BYTES) {
        showDialog(
          'File troppo grande',
          'Ogni documento deve essere al massimo 5 MB.'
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
        showDialog('Errore', error.message || 'Impossibile leggere il file selezionato.');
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
        'Documenti mancanti',
        'Carica sia la patente sia il documento attestante copertura RC Auto valida.'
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
      resetDriverVerificationForm();
      showDialog(
        'Richiesta inviata',
        'Documenti inviati correttamente. La verifica può richiedere fino a 48h.'
      );
    } catch (error) {
      showDialog('Errore', error.message || 'Impossibile inviare la richiesta.');
    } finally {
      setDriverVerificationSubmitting(false);
    }
  };

  // Funzione per eliminare l'account (DEV) - Versione Compatibile Web/Mobile
  const handleDeleteAccount = async () => {
    // Definiamo l'azione di cancellazione
    const performDelete = async () => {
      setActionMessage('Eliminazione account...');
      try {
        await apiFetch('/auth/me', { method: 'DELETE' });
        await storage.removeItem(TERMS_ACCEPTED_KEY);
        setTermsAccepted(false);
        setTermsReady(true);
        await handleLogout();
        // Su web usiamo un semplice alert, su mobile Alert.alert
        if (Platform.OS === 'web') {
          window.alert("Account eliminato.");
        } else {
          Alert.alert("Fatto", "Account eliminato.");
        }
      } catch (error) {
        if (Platform.OS === 'web') {
          window.alert(`Errore: ${error.message}`);
        } else {
          Alert.alert("Errore", error.message);
        }
        setActionMessage('');
      }
    };

    // Logica diversa per Web vs Mobile
    if (Platform.OS === 'web') {
      // Su Web usiamo il confirm nativo del browser
      if (window.confirm("Elimina Account (DEV)\n\nSei sicuro? Questa azione cancellerà il tuo utente dal database permanentemente.")) {
        await performDelete();
      }
    } else {
      // Su Mobile usiamo l'Alert nativo bello
      Alert.alert(
        "Elimina Account (DEV)",
        "Sei sicuro? Questa azione cancellerà il tuo utente dal database permanentemente.",
        [
          { text: "Annulla", style: "cancel" },
          {
            text: "Elimina",
            style: "destructive",
            onPress: performDelete
          }
        ]
      );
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
        setAuthError('Sessione terminata per inattività.');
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
    showDialog('Info valigie', LUGGAGE_POLICY_TEXT);
  }, []);

  const handleProposeRide = async () => {
    if (useMockData) {
      const demoRide = normalizeRide({
        id: `mock-ride-${Date.now()}`,
        from: 'Trento Centro',
        to: 'Povo - Polo Ferrari',
        time: new Date().toISOString(),
        duration: '30m',
        driver: user.name || 'Autista demo',
        rating: 4.8,
        seats: 3,
        luggage: 2,
        price: 2.5,
      });
      setRides(prev => [demoRide, ...prev]);
      setActionMessage('Corsa proposta (modalita demo).');
      return;
    }

    if (authToken && !isVerified) {
      setActionMessage('Completa la verifica del profilo per proporre una corsa.');
      return;
    }
    // Precompila con data di oggi
    const now = new Date();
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
      if (!newRide.from.trim() || !newRide.to.trim() || !newRide.date.trim() || !newRide.time.trim()) {
        throw new Error('Compila tutti i campi obbligatori.');
      }

      const isoDateTime = new Date(`${newRide.date}T${newRide.time}:00`).toISOString();
      const seats = Number.parseInt(newRide.seats, 10);
      if (!Number.isInteger(seats) || seats < 1) {
        throw new Error('Inserisci un numero di posti valido.');
      }
      const luggage = Number.parseInt(newRide.luggage, 10);
      if (!Number.isInteger(luggage) || luggage < 0) {
        throw new Error('Inserisci un numero di valigie valido.');
      }

      await apiFetch('/rides', {
        method: 'POST',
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
      const recapLines = [
        `Tratta: ${newRide.from} -> ${newRide.to}`,
        `Partenza: ${newRide.date} ${newRide.time}`,
        `Posti: ${seats}`,
        `Valigie: ${luggage}`,
      ];
      showDialog('Corsa pubblicata', recapLines.join('\n'));
      setActionMessage('Corsa pubblicata con successo.');
      loadData(); 
    } catch (error) {
      console.error("Errore creazione corsa:", error);
      const backendDetails = Array.isArray(error?.payload?.details) && error.payload.details.length > 0
        ? ` (${error.payload.details[0]})`
        : '';
      const errorMessage = `${error.message || 'Errore durante la creazione della corsa.'}${backendDetails}`;
      setFormStatus({ loading: false, error: errorMessage, success: '' });
      setActionMessage(errorMessage);
      showDialog('Errore', errorMessage);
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
    if (!selectedRide) return;

    const seats = Number.parseInt(bookingRequest.seats, 10);
    const luggage = Number.parseInt(bookingRequest.luggage, 10);
    const specialRequest = bookingRequest.specialRequest.trim();
    const paymentMethod = bookingRequest.paymentMethod || 'card';

    if (!Number.isInteger(seats) || seats < 1) {
      setActionMessage('Inserisci un numero di posti valido.');
      Alert.alert('Errore', 'Inserisci un numero di posti valido.');
      return;
    }

    if (!Number.isInteger(luggage) || luggage < 0) {
      setActionMessage('Inserisci un numero di valigie valido.');
      Alert.alert('Errore', 'Inserisci un numero di valigie valido.');
      return;
    }

    if (typeof selectedRide.seatsLeft === 'number' && seats > selectedRide.seatsLeft) {
      setActionMessage('I posti richiesti superano la disponibilita della corsa.');
      Alert.alert('Posti insufficienti', 'I posti richiesti superano la disponibilita della corsa.');
      return;
    }

    if (typeof selectedRide.luggageLeft === 'number' && luggage > selectedRide.luggageLeft) {
      setActionMessage('Le valigie richieste superano la disponibilita della corsa.');
      Alert.alert('Bagagliaio insufficiente', 'Le valigie richieste superano la disponibilita della corsa.');
      return;
    }

    const rideId = selectedRide._id || selectedRide.id;
    const estimatedTotal = (Number(selectedRide?.priceValue || 0) * seats) + (luggage * DEFAULT_LUGGAGE_SURCHARGE_EUR);

    if (!specialRequest) {
      try {
        setActionMessage('Autorizzazione pagamento mock in corso...');
        await processMockCheckout({
          rideId: String(rideId),
          seats,
          luggage,
          specialRequest,
          amount: estimatedTotal,
          paymentMethod,
        });
      } catch (error) {
        setActionMessage(error.message || 'Pagamento mock non riuscito.');
        Alert.alert('Pagamento non riuscito', error.message || 'Riprova tra poco.');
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
      setReviewSubmissionStatus({ loading: false, error: 'Seleziona un rating da 1 a 5 stelle.', success: '' });
      return;
    }

    setReviewSubmissionStatus({ loading: true, error: '', success: '' });

    try {
      if (useMockData) {
        setReviewSubmissionStatus({ loading: false, error: '', success: 'Recensione inviata (demo).' });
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
        success: `Recensione ${moderationLabel}.`,
      });

      setBookings(prev => prev.map(item => (
        (item.id === bookingId || item.bookingId === bookingId)
          ? { ...item, reviewStatus: payload?.review?.status || 'published' }
          : item
      )));
      setPendingReviewTarget(null);
      loadData();
    } catch (error) {
      if (error?.status === 409) {
        setReviewSubmissionStatus({ loading: false, error: 'Hai già inviato una recensione per questo viaggio.', success: '' });
        return;
      }
      setReviewSubmissionStatus({ loading: false, error: error.message || 'Invio recensione non riuscito.', success: '' });
    }
  }, [pendingReviewTarget, reviewForm, useMockData, reviewsClient, deriveReviewModerationLabel, loadData]);

  const handleBookRide = async (rideId, requestOptions = {}) => {
    if (useMockData) {
      const ride = rides.find(item => item.id === rideId) || rides[0];
      if (!ride) {
        setActionMessage('Nessun viaggio disponibile da prenotare.');
        return false;
      }

      const entry = {
        id: `req-demo-${Date.now()}`,
        label: `${ride.from} → ${ride.to}`,
        from: ride.from,
        to: ride.to,
        date: 'Oggi',
        time: ride.time || '14:00',
        pickup: 'Punto di incontro da definire',
        status: 'In attesa di conferma',
        driver: ride.driver || 'Autista demo',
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
      };
      setBookings(prev => [entry, ...prev]);
      setActionMessage('Richiesta di prenotazione inviata (demo).');
      return true;
    }

    if (authToken && !isVerified) {
      setActionMessage('Completa la verifica del profilo per prenotare un passaggio.');
      return false;
    }
    const targetRideId = rideId || rides[0]?.id;
    if (!targetRideId) {
      setActionMessage('Nessun viaggio disponibile da prenotare.');
      return false;
    }
    setActionMessage('Invio prenotazione...');
    try {
      const seats = Number(requestOptions.seats || 1);
      const luggage = Number(requestOptions.luggage || 0);
      const specialRequest = String(requestOptions.specialRequest || '').trim();
      await apiFetch(`/rides/${targetRideId}/book`, {
        method: 'POST',
        body: JSON.stringify({
          seats,
          luggage,
          specialRequest,
        })
      });
      if (specialRequest) {
        setActionMessage('Richiesta speciale inviata al driver. Controlla la chat per la risposta.');
      } else {
        setActionMessage('Pagamento mock autorizzato e prenotazione confermata.');
      }
      loadData();
      return true;
    } catch (error) {
      setActionMessage(`Errore prenotazione: ${error.message}`);
      Alert.alert('Errore prenotazione', error.message || 'Impossibile completare la prenotazione.');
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
        language: 'it',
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

  const handleSearchRides = async () => {
    if (useMockData) {
      setFormStatus({ loading: false, error: '', success: 'Richiesta inviata (modalita demo).' });
      return;
    }

    if (!formState.from.trim() || !formState.to.trim() || !formState.date.trim()) {
      setFormStatus({
        loading: false,
        error: 'Completa tutti i campi per cercare.',
        success: ''
      });
      return;
    }

    if (!formState.fromSelected || !formState.toSelected || !formState.fromPlaceId || !formState.toPlaceId) {
      setFormStatus({
        loading: false,
        error: 'Seleziona partenza e destinazione dai suggerimenti disponibili.',
        success: ''
      });
      return;
    }

    const seatsNeeded = Number.parseInt(formState.seats, 10);
    if (!Number.isInteger(seatsNeeded) || seatsNeeded < 1) {
      setFormStatus({ loading: false, error: 'Inserisci un numero posti valido.', success: '' });
      return;
    }

    const luggageNeeded = Number.parseInt(formState.luggage, 10);
    if (!Number.isInteger(luggageNeeded) || luggageNeeded < 0) {
      setFormStatus({ loading: false, error: 'Inserisci un numero valigie valido.', success: '' });
      return;
    }

    setFormStatus({ loading: true, error: '', success: '' });
    setSearchHasRun(true);
    setSearchResults([]);

    try {
      const params = new URLSearchParams();
      params.append('from', formState.from);
      params.append('to', formState.to);
      params.append('date', formState.date);
      params.append('seats', String(seatsNeeded));
      params.append('luggage', String(luggageNeeded));

      const response = await apiFetch(`/rides?${params.toString()}`);

      const results = Array.isArray(response) ? response : (response.rides || []);
      const normalized = results.map(normalizeRide);
      setSearchResults(normalized);

      setFormStatus({ loading: false, error: '', success: '' });
    } catch (error) {
      setFormStatus({ loading: false, error: "Errore durante la ricerca", success: '' });
      console.error(error);
    }
  };

  const handleOpenRouteInGoogleMaps = async () => {
    if (!formState.fromSelected || !formState.toSelected || !formState.fromPlaceId || !formState.toPlaceId) {
      setFormStatus({
        loading: false,
        error: 'Per aprire Google Maps devi selezionare partenza e destinazione dai suggerimenti.',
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
      Alert.alert('Errore', 'Impossibile aprire Google Maps in questo momento.');
    }
  };

  const handleOpenSelectedRideInGoogleMaps = async () => {
    if (!selectedRide) {
      return;
    }

    const routeUrl = selectedRide.mapsUrl || buildGoogleMapsDirectionsUrl({
      origin: selectedRide.from,
      destination: selectedRide.to,
      originPlaceId: selectedRide.fromPlaceId,
      destinationPlaceId: selectedRide.toPlaceId,
    });

    try {
      await Linking.openURL(routeUrl);
    } catch (_error) {
      Alert.alert('Errore', 'Impossibile aprire Google Maps in questo momento.');
    }
  };

  // 2. FUNZIONE NOTIFICA (POST)
  const handleRequestNotification = async () => {
    if (authToken && !isVerified) {
      Alert.alert("Attenzione", "Verifica il profilo per attivare le notifiche.");
      return;
    }

    if (!formState.fromSelected || !formState.toSelected || !formState.fromPlaceId || !formState.toPlaceId) {
      Alert.alert('Attenzione', 'Seleziona partenza e destinazione dai suggerimenti prima di attivare la notifica.');
      return;
    }

    const seatsRequested = Number.parseInt(formState.seats, 10);
    const luggageRequested = Number.parseInt(formState.luggage, 10);
    if (!Number.isInteger(seatsRequested) || seatsRequested < 1) {
      Alert.alert('Attenzione', 'Inserisci un numero posti valido prima di attivare la notifica.');
      return;
    }
    if (!Number.isInteger(luggageRequested) || luggageRequested < 0) {
      Alert.alert('Attenzione', 'Inserisci un numero valigie valido prima di attivare la notifica.');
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
      Alert.alert("Fatto!", "Ti invieremo una notifica appena un autista pubblicherà questa tratta.");
    } catch (error) {
      Alert.alert("Errore", "Impossibile attivare la notifica al momento.");
    }
  };

  // --- INIZIO BLOCCO LOGICA VIAGGI ---
  const allMyTrips = useMemo(() => {
    const myDriverTrips = rides
      .filter(r => {
        const rDriverId = r.driverId && r.driverId._id ? r.driverId._id : r.driverId;
        return String(rDriverId) === String(user._id);
      })
      .map(r => ({ ...r, myRole: 'driver' }));

    const myPassengerTrips = bookings.map(b => ({
      ...b,
      id: b.rideId || b.id,
      myRole: 'passenger',
    }));

    return [...myDriverTrips, ...myPassengerTrips]
      .filter(trip => trip?.rawDate && !Number.isNaN(new Date(trip.rawDate).getTime()))
      .sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());
  }, [rides, bookings, user._id]);

  const todayTrips = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(tomorrowStart.getDate() + 1);

    return allMyTrips.filter((trip) => {
      const tripTime = new Date(trip.rawDate);
      if (tripTime < todayStart || tripTime >= tomorrowStart) {
        return false;
      }
      const status = String(trip.rideStatus || trip.status || '').toLowerCase();
      return status === 'scheduled' || status === 'in_progress' || status === 'confirmed' || status === 'pending' || status === 'pending_special_request';
    });
  }, [allMyTrips]);

  const pendingReviewTrips = useMemo(() => (
    allMyTrips.filter((trip) => (
      trip.myRole === 'passenger'
      && String(trip.rideStatus || trip.status || '').toLowerCase() === 'completed'
      && !trip.reviewStatus
    ))
  ), [allMyTrips]);

  const historicalTrips = useMemo(() => (
    allMyTrips.filter((trip) => {
      const isCompleted = String(trip.rideStatus || trip.status || '').toLowerCase() === 'completed';
      if (!isCompleted) {
        return false;
      }
      if (trip.myRole === 'driver') {
        return true;
      }
      return Boolean(trip.reviewStatus);
    })
  ), [allMyTrips]);

  // 2. Funzione per aprire i dettagli in modalità "Solo Lettura"
  const handleViewTripDetails = (trip) => {
    setSelectedRide({ ...trip, viewOnly: true }); // <--- Flag ViewOnly attivato
    setBookingModalVisible(true);
  };

  const missingReviewTrip = useMemo(() => {
    return pendingReviewTrips[0] || null;
  }, [pendingReviewTrips]);

  useEffect(() => {
    if (!missingReviewTrip) {
      setMissingReviewReminder(null);
      return;
    }

    setMissingReviewReminder({
      tripId: missingReviewTrip.bookingId || missingReviewTrip.id,
      message: `Per chiudere la corsa devi lasciare una recensione a ${missingReviewTrip.driver || 'questo autista'}.`,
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
          error: error.message || 'Impossibile caricare i report.',
        }));
      }
    }
  }, [apiFetch, authToken, pushReportNotification, useMockData]);

  const handleSubmitReport = async () => {
    const normalizedType = (reportForm.reportType || '').trim().toLowerCase();
    const normalizedSubject = (reportForm.subject || '').trim();
    const normalizedDescription = (reportForm.description || '').trim();
    const isValidType = REPORT_TYPE_OPTIONS.some(option => option.value === normalizedType);

    if (!isValidType || !normalizedSubject || !normalizedDescription) {
      setReportFormStatus({
        loading: false,
        error: 'Compila tipo report, oggetto e descrizione prima di inviare.',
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
        status: 'inviata',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      setReports(prev => [demoItem, ...prev]);
      reportStatusCacheRef.current = {
        ...reportStatusCacheRef.current,
        [demoItem.id]: demoItem.status,
      };
      pushReportNotification(demoTicketCode, 'Segnalazione ricevuta. Stato ticket: Inviata.');
      setReportForm(DEFAULT_REPORT_FORM);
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
        }),
      });
      const createdReport = normalizeReportItem(payload?.report || payload);

      setReports(prev => [createdReport, ...prev.filter(item => item.id !== createdReport.id)]);
      reportStatusCacheRef.current = {
        ...reportStatusCacheRef.current,
        [createdReport.id]: createdReport.status,
      };
      pushReportNotification(createdReport.ticketCode, 'Segnalazione ricevuta. Stato ticket: Inviata.');
      setReportForm(DEFAULT_REPORT_FORM);
      setReportFormStatus({
        loading: false,
        error: '',
        success: `Report inviato con successo. Ticket ${createdReport.ticketCode} creato.`,
      });
    } catch (error) {
      setReportFormStatus({
        loading: false,
        error: error.message || 'Impossibile inviare il report.',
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
    if (!chatTarget?.rideId || !chatInput.trim()) {
      return;
    }

    if (useMockData) {
      setChatMessages(prev => [
        ...prev,
        {
          id: `mock-message-${Date.now()}`,
          author: user.name || 'Utente demo',
          message: chatInput.trim(),
          time: new Date().toISOString(),
        },
      ]);
      setChatInput('');
      return;
    }

    if (authToken && !isVerified) {
      setChatError('Completa la verifica del profilo per usare la chat.');
      return;
    }

    setChatError('');
    try {
      const body = {
        text: chatInput.trim(),
        channel: chatTarget.channel || (chatTarget.bookingId ? 'private' : 'group'),
      };
      if (body.channel === 'private' && chatTarget.bookingId) {
        body.bookingId = chatTarget.bookingId;
      }

      const response = await apiFetch(`/rides/${chatTarget.rideId}/messages`, {
        method: 'POST',
        body: JSON.stringify(body)
      });

      setChatMessages(prev => [...prev, response]);
      setChatInput('');
    } catch (error) {
      setChatError(error.message || 'Impossibile inviare il messaggio');
    }
  };

  const handleDriverSpecialRequestDecision = async ({ bookingId, decision, reason = '', surchargeAmount = 0 }) => {
    if (!bookingId || !decision) {
      return;
    }

    if (useMockData) {
      setActionMessage('Decisione richiesta speciale salvata (demo).');
      return;
    }

    if (authToken && !isVerified) {
      setChatError('Completa la verifica del profilo per gestire richieste speciali.');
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
          surchargeAmount,
        }),
      });
      setActionMessage('Decisione inviata al passeggero.');
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || 'Impossibile aggiornare la richiesta speciale.');
    } finally {
      setChatActionLoading(false);
    }
  };

  const handlePassengerSpecialRequestResponse = async ({ bookingId, accept }) => {
    if (!bookingId || typeof accept !== 'boolean') {
      return;
    }

    if (useMockData) {
      setActionMessage('Risposta al supplemento registrata (demo).');
      return;
    }

    if (authToken && !isVerified) {
      setChatError('Completa la verifica del profilo per rispondere al supplemento.');
      return;
    }

    setChatError('');
    setChatActionLoading(true);
    try {
      await apiFetch(`/bookings/${bookingId}/special-request/passenger-response`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      });
      setActionMessage(accept ? 'Supplemento accettato.' : 'Supplemento rifiutato.');
      await Promise.all([fetchChatMessages(), loadData()]);
    } catch (error) {
      setChatError(error.message || 'Impossibile inviare la risposta al supplemento.');
    } finally {
      setChatActionLoading(false);
    }
  };

  const handleOpenPublicProfile = useCallback(async (userId) => {
    if (!userId) {
      return;
    }

    if (useMockData) {
      setPublicProfileState({
        visible: true,
        loading: false,
        error: '',
        profile: {
          id: userId,
          name: 'Profilo demo',
          role: 'driver',
          profile: {
            bio: profileSettings.bio || 'Nessuna bio disponibile.',
            musicGenres: profileSettings.musicGenres || [],
            talkativeness: profileSettings.talkativeness || '',
            petsAllowed: Boolean(profileSettings.petsAllowed),
            studyPathType: profileSettings.studyPathType || '',
            studyCourseName: profileSettings.studyCourseName || '',
          },
          stats: {
            rating: null,
            ratingCount: 0,
            trustScore: 0,
            co2SavedKg: 0,
          },
        },
      });
      return;
    }

    setPublicProfileState({
      visible: true,
      loading: true,
      error: '',
      profile: null,
    });

    try {
      const payload = await apiFetch(`/auth/users/${userId}/public-profile`);
      setPublicProfileState({
        visible: true,
        loading: false,
        error: '',
        profile: payload?.profile || null,
      });
    } catch (error) {
      setPublicProfileState({
        visible: true,
        loading: false,
        error: error.message || 'Impossibile caricare il profilo.',
        profile: null,
      });
    }
  }, [apiFetch, profileSettings, useMockData]);

  const handleClosePublicProfile = useCallback(() => {
    setPublicProfileState({
      visible: false,
      loading: false,
      error: '',
      profile: null,
    });
  }, []);

  const handleStartRide = useCallback(async (rideId) => {
    if (!rideId) {
      return;
    }

    const confirmed = await (async () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm('Confermi l\'avvio corsa? Verrà inviato un messaggio automatico in chat gruppo.');
      }
      return new Promise(resolve => {
        Alert.alert(
          'Inizia corsa',
          'Confermi? Verrà inviato un messaggio automatico in chat gruppo.',
          [
            { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Conferma', onPress: () => resolve(true) },
          ]
        );
      });
    })();

    if (!confirmed) {
      return;
    }

    try {
      await apiFetch(`/rides/${rideId}/start`, { method: 'POST' });
      setActionMessage('Corsa avviata.');
      await Promise.all([loadData(), fetchChatMessages()]);
    } catch (error) {
      setActionMessage(error.message || 'Impossibile avviare la corsa.');
    }
  }, [apiFetch, fetchChatMessages, loadData]);

  const handleCompleteRide = useCallback(async (rideId) => {
    if (!rideId) {
      return;
    }

    const confirmed = await (async () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm('Confermi fine corsa? Verrà inviato un messaggio automatico in chat gruppo.');
      }
      return new Promise(resolve => {
        Alert.alert(
          'Fine corsa',
          'Confermi? Verrà inviato un messaggio automatico in chat gruppo.',
          [
            { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Conferma', onPress: () => resolve(true) },
          ]
        );
      });
    })();

    if (!confirmed) {
      return;
    }

    try {
      const payload = await apiFetch(`/rides/${rideId}/complete`, { method: 'POST' });
      const awardedPoints = Number(payload?.rewards?.awardedPoints || 0);
      const co2SavedKg = Number(payload?.rewards?.co2SavedKg || 0);
      setActionMessage(`Corsa terminata. +${awardedPoints} pt · CO₂ aggiornata (${co2SavedKg.toFixed(2)} kg).`);
      await Promise.all([loadData(), fetchChatMessages(), syncRewards()]);
    } catch (error) {
      setActionMessage(error.message || 'Impossibile terminare la corsa.');
    }
  }, [apiFetch, fetchChatMessages, loadData, syncRewards]);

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
        const payload = await apiFetch('/auth/me/profile', {
          method: 'PATCH',
          body: JSON.stringify({
            bio: normalized.bio,
            musicGenres: normalized.musicGenres,
            talkativeness: normalized.talkativeness,
            petsAllowed: normalized.petsAllowed,
            studyPathType: normalized.studyPathType,
            studyCourseName: normalized.studyCourseName,
          }),
        });
        if (payload?.user) {
          setUser(prev => ({ ...prev, ...payload.user }));
        }
      } catch (error) {
        setActionMessage(error.message || 'Profilo locale aggiornato, sync server non riuscita.');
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

    const warningText = 'sei sicuro? il premio è valido solo 3 minuti dal momento del riscatto';

    const confirmed = await (async () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm(warningText);
      }

      return new Promise(resolve => {
        Alert.alert(
          'Conferma riscatto',
          warningText,
          [
            { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Conferma', onPress: () => resolve(true) },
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
      setActionMessage('Premio riscattato (modalita demo).');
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
      setActionMessage(payload?.message || 'Premio riscattato con successo.');
    } catch (error) {
      setActionMessage(`Errore riscatto: ${error.message || 'operazione non riuscita'}`);
    }
  }, [apiFetch, rewards, useMockData]);

  const handleClaimTierBonus = useCallback(async tierKey => {
    if (!tierKey) {
      throw new Error('Tier non valido');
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

      setActionMessage(`Bonus tier riscattato (+${claimedBonus} pt, modalita demo).`);
      return { message: 'Bonus tier riscattato' };
    }

    const payload = await apiFetch('/rewards/tier-bonus/redeem', {
      method: 'POST',
      body: JSON.stringify({ tier: tierKey }),
    });

    setRewards(prev => mergeRewardsState(prev, payload));
    setActionMessage(payload?.message || 'Bonus tier riscattato con successo.');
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
  const limitedAccess = useMockData ? false : Boolean(authToken) && !isVerified;

  const weeklySummary = useMemo(() => {
    if (useMockData) {
      return mockWeeklySummary;
    }

    const confirmedTrips = bookings.filter(booking => (booking.status || '').toLowerCase() === 'confirmed').length;
    return [
      {
        id: 'w1',
        label: 'Viaggi confermati',
        value: `${confirmedTrips} viaggi`,
        trend: 'aggiornato dalle prenotazioni'
      },
      {
        id: 'w2',
        label: 'Corse disponibili',
        value: `${rides.length} corse`,
        trend: 'aggiornate da /rides'
      }
    ];
  }, [bookings, rides, useMockData]);

  const activeChatRide = useMemo(
    () => rides.find(ride => ride.id === chatTarget?.rideId),
    [rides, chatTarget]
  );

  const activeChatBooking = useMemo(
    () => bookings.find(booking => booking.id === chatTarget?.bookingId),
    [bookings, chatTarget]
  );

  const activeChatTargetMeta = useMemo(
    () => chatTargets.find(item => (
      String(item.rideId) === String(chatTarget?.rideId)
      && String(item.bookingId || '') === String(chatTarget?.bookingId || '')
    )) || null,
    [chatTargets, chatTarget]
  );

  const chatUnreadNotifications = useMemo(() => {
    const currentUserId = resolveEntityId(user?._id || user?.id);
    const items = Array.isArray(chatInbox) ? chatInbox : [];
    return items
      .filter(item => item?.lastMessage?.timestamp)
      .filter(item => {
        const senderId = item?.lastMessage?.senderId;
        return !currentUserId || !senderId || String(senderId) !== String(currentUserId);
      })
      .filter(item => {
        const key = buildConversationKey({ rideId: item.rideId, channel: item.channel, bookingId: item.bookingId });
        const readAtIso = chatReadAtByConversation?.[key];
        const readAtMs = readAtIso ? new Date(readAtIso).getTime() : 0;
        const lastMs = new Date(item.lastMessage.timestamp).getTime();
        return Number.isFinite(lastMs) && lastMs > (Number.isFinite(readAtMs) ? readAtMs : 0);
      })
      .map(item => {
        const isBot = String(item?.lastMessage?.type || '').toLowerCase() === 'system';
        const senderName = isBot ? 'BOT' : (item?.lastMessage?.senderName || 'Utente');
        const isPrivate = String(item.channel) === 'private';
        const isDriver = currentUserId && String(item?.driver?.id || '') === String(currentUserId);
        const peerName = isPrivate
          ? (isDriver ? item?.passenger?.name : item?.driver?.name)
          : null;
        const contextLabel = isPrivate
          ? `Privata${peerName ? ` · ${peerName}` : ''}`
          : 'Stato corsa';
        return {
          key: buildConversationKey({ rideId: item.rideId, channel: item.channel, bookingId: item.bookingId }),
          rideId: item.rideId,
          bookingId: item.bookingId || null,
          channel: item.channel || (item.bookingId ? 'private' : 'group'),
          route: `${item.from} → ${item.to}`,
          senderName,
          contextLabel,
          text: item?.lastMessage?.text || '',
          timestamp: item?.lastMessage?.timestamp,
        };
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [chatInbox, chatReadAtByConversation, user?._id, user?.id]);

  const handleOpenChatNotification = useCallback((notification) => {
    if (!notification?.rideId) {
      return;
    }
    const rideId = notification.rideId;
    const targetsForRide = chatTargets.filter(t => String(t?.rideId || '') === String(rideId));
    const rideStatus = String(
      targetsForRide.find(t => t?.rideStatus)?.rideStatus
        || rides.find(r => String(r?.id || '') === String(rideId))?.status
        || ''
    ).toLowerCase();

    const hasSpecialRequestToDiscuss = targetsForRide.some(t => {
      const bookingStatus = String(t?.bookingStatus || '').toLowerCase();
      const specialStatus = String(t?.specialRequestStatus || '').toLowerCase();
      return bookingStatus === 'pending_special_request'
        || specialStatus === 'pending_driver_review'
        || specialStatus === 'surcharge_proposed';
    });

    const nextFilter =
      (rideStatus === 'completed' || rideStatus === 'cancelled')
        ? 'conclusi'
        : rideStatus === 'in_progress'
          ? 'in_corso'
          : hasSpecialRequestToDiscuss
            ? 'da_confermare'
            : 'confermati';

    setChatFilter(nextFilter);
    setActiveTab('chat');
    setChatTarget({
      rideId,
      bookingId: notification.bookingId || null,
      channel: notification.channel || (notification.bookingId ? 'private' : 'group'),
    });
  }, [chatTargets, rides, setActiveTab, setChatFilter, setChatTarget]);

  const chatBookingsForUi = useMemo(() => {
    const merged = [...bookings];
    const knownIds = new Set(merged.map(item => String(item.id || item.bookingId)));

    chatTargets.forEach((target) => {
      if (!target?.bookingId) {
        return;
      }
      const id = String(target.bookingId);
      if (knownIds.has(id)) {
        return;
      }
      merged.push({
        id,
        bookingId: id,
        rideId: target.rideId,
        from: target.from,
        to: target.to,
        status: target.bookingStatus,
        driverId: target.driver?.id,
        passengerId: target.passenger?.id,
        driver: target.driver?.name || 'Autista',
        specialRequestStatus: target.specialRequestStatus || 'none',
      });
      knownIds.add(id);
    });

    return merged;
  }, [bookings, chatTargets]);

  const profileUser = useMemo(() => ({
    ...user,
    bio: profileSettings.bio,
    preferences: buildPreferenceChips(profileSettings),
  }), [profileSettings, user]);

  if (!authReady) {
    return (
      <SafeAreaView style={[styles.safe, styles.centered]}>
        <ActivityIndicator color="#0a8f4b" />
        <Text style={styles.subtleText}>Verifica sessione in corso...</Text>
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
        <Text style={styles.subtleText}>Caricamento Termini e Condizioni...</Text>
      </SafeAreaView>
    );
  }

  if (!termsAccepted) {
    return (
      <TermsAndConditionsScreen
        onAccept={handleAcceptTerms}
        submitting={termsSubmitting}
        content={TERMS_AND_CONDITIONS_TEXT}
      />
    );
  }

  const selectedRideDriverId = selectedRide?.driverId?._id || selectedRide?.driverId;
  const selectedDriverSummary = selectedRideDriverId ? driverReviewsSummary[selectedRideDriverId] : null;
  const selectedDriverReviews = selectedRideDriverId ? (driverRecentReviews[selectedRideDriverId] || []) : [];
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
            onSearch={handleSearchRides}
            onRequestNotification={handleRequestNotification}
            searchHasRun={searchHasRun}
            formStatus={formStatus}
            onSelectRide={handleSelectRide}
            onOpenRouteInMaps={handleOpenRouteInGoogleMaps}
            onShowLuggageInfo={showLuggagePolicyInfo}
            onOpenDriverProfile={handleOpenPublicProfile}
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
            loading={chatLoading}
            error={chatError}
            onRefresh={fetchChatMessages}
            onSend={handleSendChatMessage}
            inputValue={chatInput}
            onChangeInput={setChatInput}
            routeLabel={
              activeChatTargetMeta
                ? `${activeChatTargetMeta.from} → ${activeChatTargetMeta.to}`
                : activeChatRide
                  ? `${activeChatRide.from} → ${activeChatRide.to}`
                  : activeChatBooking
                    ? `${activeChatBooking.from} → ${activeChatBooking.to}`
                    : 'Chat corsa'
            }
            driverLabel={
              activeChatTargetMeta?.driver?.name
                || activeChatBooking?.driver
                || activeChatRide?.driver
                || 'Autista'
            }
            bookingStatus={
              chatTarget?.channel === 'group'
                ? getStatusProps(activeChatTargetMeta?.rideStatus || activeChatRide?.status)
                : activeChatTargetMeta
                  ? getStatusProps(activeChatTargetMeta.bookingStatus)
                  : activeChatBooking
                    ? getStatusProps(activeChatBooking.status)
                    : activeChatRide?.status
                      ? getStatusProps(activeChatRide.status)
                      : null
            }
            availableBookings={chatBookingsForUi}
            chatTargets={chatTargets}
            onChangeTarget={setChatTarget}
            activeTarget={chatTarget}
            chatFilter={chatFilter}
            onChangeChatFilter={setChatFilter}
            onOpenDriverProfile={handleOpenPublicProfile}
            onStartRide={handleStartRide}
            onCompleteRide={handleCompleteRide}
            onDriverSpecialRequestDecision={handleDriverSpecialRequestDecision}
            onPassengerSpecialRequestResponse={handlePassengerSpecialRequestResponse}
	            actionLoading={chatActionLoading}
	            chatInbox={chatInbox}
	            chatReadAtByConversation={chatReadAtByConversation}
	            notifications={chatUnreadNotifications}
	            unreadCount={chatUnreadNotifications.length}
	            onOpenNotification={handleOpenChatNotification}
	            user={user}
	          />
	        );
      case 'report':
        return (
          <ReportScreen
            reportForm={reportForm}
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
            weeklySummary={weeklySummary}
            todayTrips={todayTrips}
            historicalTrips={historicalTrips}
            pendingReviewTrips={pendingReviewTrips}
            onProposeRide={handleProposeRide}
            onSelectRide={handleViewTripDetails}
            onStartRide={handleStartRide}
            onCompleteRide={handleCompleteRide}
            onOpenDriverProfile={handleOpenPublicProfile}
            onNavigateToSearch={() => setActiveTab('search')}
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

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.logoBadge}><Text style={styles.logoText}>GO</Text></View>
        <View>
          <Text style={styles.appName}>TrentinGO</Text>
          <Text style={styles.subtleText}>Condividi il viaggio, libera la città.</Text>
        </View>
        <TouchableOpacity style={styles.menuButton} onPress={() => setIsBurgerMenuOpen(true)}>
          <Text style={styles.menuIcon}>☰</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={isBurgerMenuOpen} transparent animationType="fade" onRequestClose={() => setIsBurgerMenuOpen(false)}>
        <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={() => setIsBurgerMenuOpen(false)}>
          <TouchableOpacity style={styles.menuCard} activeOpacity={1} onPress={() => {}}>
            <Text style={styles.menuTitle}>Menu rapido</Text>
            {menuItems.map(item => {
              const isActive = activeTab === item.id;
              const isRestricted = limitedAccess && restrictedTabs.includes(item.id);
              const isDeleteAction = item.id === 'delete-account';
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
                  ]}
                  onPress={() => {
                    if (isDeleteAction) {
                      handleDeleteAccount();
                      return;
                    }
                    if (isDriverVerificationAction) {
                      setIsBurgerMenuOpen(false);
                      openDriverVerificationFlow();
                      return;
                    }
                    handleNavigateFromMenu(item.id);
                  }}
                  disabled={isRestricted || (isDeleteAction && accountDeleteLoading)}
                >
                  <Text style={styles.menuItemIcon}>{item.icon}</Text>
                  <Text
                    style={[
                      styles.menuItemText,
                      isActive && styles.menuItemTextActive,
                      isDeleteAction && styles.menuItemTextDanger,
                      isDriverVerificationAction && styles.menuItemTextGold,
                    ]}
                  >
                    {isDeleteAction && accountDeleteLoading ? 'Eliminazione...' : item.label}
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
                <Text style={styles.modalCloseText}>Chiudi</Text>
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
                  i documenti da te inviati non sono validi o non sufficienti, riprova di nuovo o contatta l'assistenza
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
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.ctaButton, styles.ctaSecondary]}
                onPress={closeDriverVerificationFlow}
                disabled={driverVerificationSubmitting}
              >
                <Text style={[styles.ctaText, styles.ctaTextDark]}>Annulla</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.ctaButton, styles.driverVerificationSubmitButton]}
                onPress={handleSubmitDriverVerification}
                disabled={driverVerificationSubmitting}
              >
                {driverVerificationSubmitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.ctaText}>Invia documenti</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {renderScreen()}

      <Modal
        visible={publicProfileState.visible}
        transparent
        animationType="fade"
        onRequestClose={handleClosePublicProfile}
      >
        <View style={styles.profileModalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>Profilo autista</Text>
              <TouchableOpacity style={styles.modalCloseButton} onPress={handleClosePublicProfile}>
                <Text style={styles.modalCloseText}>Chiudi</Text>
              </TouchableOpacity>
            </View>

            {publicProfileState.loading ? (
              <ActivityIndicator color="#0a8f4b" />
            ) : null}
            {publicProfileState.error ? (
              <Text style={styles.errorText}>{publicProfileState.error}</Text>
            ) : null}
            {!publicProfileState.loading && !publicProfileState.error && publicProfileState.profile ? (
              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
                <Text style={[styles.sectionTitle, { marginBottom: 4 }]}>{publicProfileState.profile.name}</Text>
                <Text style={styles.subtleText}>
                  {publicProfileState.profile.role === 'driver' ? 'Driver' : 'Utente'}
                </Text>
                <View style={styles.profileStats}>
                  <Stat label="Rating" value={publicProfileState.profile.stats?.rating ? Number(publicProfileState.profile.stats.rating).toFixed(1) : '-'} />
                  <Stat label="Recensioni" value={publicProfileState.profile.stats?.ratingCount || 0} />
                  <Stat label="CO₂" value={`${Number(publicProfileState.profile.stats?.co2SavedKg || 0).toFixed(1)} kg`} />
                </View>
                <View style={[styles.card, { marginTop: 12 }]}>
                  <Text style={styles.sectionTitle}>Biografia</Text>
                  <Text style={styles.subtleText}>{publicProfileState.profile.profile?.bio || 'Nessuna biografia inserita.'}</Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Preferenze di viaggio</Text>
                  <Text style={styles.subtleText}>
                    Musica: {(publicProfileState.profile.profile?.musicGenres || []).join(', ') || 'Non indicata'}
                  </Text>
                  <Text style={styles.subtleText}>Stile: {publicProfileState.profile.profile?.talkativeness || 'Non indicato'}</Text>
                  <Text style={styles.subtleText}>
                    Animali: {publicProfileState.profile.profile?.petsAllowed ? 'Ammessi' : 'Non ammessi'}
                  </Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Percorso di studi</Text>
                  <Text style={styles.subtleText}>
                    {[getCourseTypeLabel(publicProfileState.profile.profile?.studyPathType), publicProfileState.profile.profile?.studyCourseName]
                      .filter(Boolean)
                      .join(' ') || 'Non indicato'}
                  </Text>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      <View style={styles.tabBar}>
        {tabs.map(tab => {
          const isRestricted = limitedAccess && restrictedTabs.includes(tab.id);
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
              <View style={{ position: 'relative', alignItems: 'center', justifyContent: 'center' }}>
                <Text
                  style={[
                    styles.tabIcon,
                    activeTab === tab.id && styles.tabIconActive,
                    isRestricted && styles.tabIconDisabled
                  ]}
                >
                  {tab.icon}
                </Text>
                {tab.id === 'chat' && chatUnreadNotifications.length ? (
                  <View style={styles.unreadDotTab} />
                ) : null}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  activeTab === tab.id && styles.tabLabelActive,
                  isRestricted && styles.tabLabelDisabled
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Nuova Corsa</Text>

            <Text style={styles.label}>Da</Text>
            <TextInput
              style={styles.inputField}
              placeholder="Partenza (es. Trento)"
              value={newRide.from}
              onChangeText={(t) => handleNewRideLocationChange('from', t)}
              onFocus={() => setActiveNewRideAutocompleteField('from')}
              onBlur={() => setTimeout(() => setActiveNewRideAutocompleteField(prev => (prev === 'from' ? null : prev)), 120)}
            />
            {activeNewRideAutocompleteField === 'from' ? (
              <View style={styles.autocompletePanel}>
                {newRideAutocompleteState.from.loading ? (
                  <Text style={styles.autocompleteHint}>Caricamento suggerimenti...</Text>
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
                Seleziona la partenza dai suggerimenti.
              </Text>
            ) : null}

            <Text style={styles.label}>A</Text>
            <TextInput
              style={styles.inputField}
              placeholder="Destinazione (es. Povo)"
              value={newRide.to}
              onChangeText={(t) => handleNewRideLocationChange('to', t)}
              onFocus={() => setActiveNewRideAutocompleteField('to')}
              onBlur={() => setTimeout(() => setActiveNewRideAutocompleteField(prev => (prev === 'to' ? null : prev)), 120)}
            />
            {activeNewRideAutocompleteField === 'to' ? (
              <View style={styles.autocompletePanel}>
                {newRideAutocompleteState.to.loading ? (
                  <Text style={styles.autocompleteHint}>Caricamento suggerimenti...</Text>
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
                Seleziona la destinazione dai suggerimenti.
              </Text>
            ) : null}

            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>Data (YYYY-MM-DD)</Text>
                <DateInputWithPicker
                  value={newRide.date}
                  onChangeText={(t) => setNewRide({ ...newRide, date: t })}
                  inputStyle={styles.inputField}
                  placeholder="Es. 2026-03-04"
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.label}>Ora (HH:mm)</Text>
                <TextInput
                  style={styles.inputField}
                  value={newRide.time}
                  onChangeText={(t) => setNewRide({ ...newRide, time: t })}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>Posti disponibili</Text>
                <TextInput
                  style={styles.inputField}
                  keyboardType="numeric"
                  value={newRide.seats}
                  onChangeText={(t) => setNewRide({ ...newRide, seats: t })}
                />
              </View>
              <View style={styles.col}>
                <View style={styles.infoLabelRow}>
                  <Text style={styles.label}>Numero valigie</Text>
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

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.btn, styles.btnOutline]}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.btnTextOutline}>Annulla</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary]}
                onPress={submitNewRide}
                disabled={formStatus.loading}
              >
                {formStatus.loading ?
                  <ActivityIndicator color="#fff" /> :
                  <Text style={styles.btnTextPrimary}>Pubblica</Text>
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
            <Text style={styles.modalTitle}>Conferma Passaggio</Text>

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
                    <Text style={{ color: '#64748b' }}>Data:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.date}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>Orario:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.time}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>Autista:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.driver}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>Rating medio:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>
                      {selectedDriverSummary?.averageRatingVisible && selectedDriverSummary?.averageRating
                        ? `${Number(selectedDriverSummary.averageRating).toFixed(1)} / 5`
                        : 'Non disponibile'}
                    </Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>Recensioni:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedDriverSummary?.totalReviews || 0}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>Posti disponibili:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.seatsLeft ?? 0}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={{ color: '#64748b' }}>Valigie disponibili:</Text>
                    <Text style={{ fontWeight: 'bold', color: '#334155' }}>{selectedRide.luggageLeft ?? 0}</Text>
                  </View>
                  {driverReviewsLoading ? <Text style={styles.subtleText}>Caricamento recensioni...</Text> : null}
                  {driverReviewsError ? <Text style={styles.errorText}>{driverReviewsError}</Text> : null}
                  {selectedDriverReviews.length > 0 ? (
                    <View style={{ marginTop: 6 }}>
                      <Text style={{ color: '#475569', fontWeight: '700', marginBottom: 6 }}>Recensioni recenti</Text>
                      {selectedDriverReviews.map(review => (
                        <View key={review.id} style={styles.reviewItem}>
                          <Text style={{ color: '#0f172a', fontWeight: '700' }}>{review.reviewer?.name || 'Utente'} · {review.rating}/5</Text>
                          {review.comment ? <Text style={styles.subtleText}>{review.comment}</Text> : null}
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>

                <View style={styles.inlineInputs}>
                  <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary, { flex: 1 }]} onPress={handleOpenSelectedRideInGoogleMaps}>
                    <Text style={[styles.ctaText, styles.ctaTextDark]}>Visualizza viaggio</Text>
                  </TouchableOpacity>
                </View>

                {!selectedRide?.viewOnly ? (
                  <View style={{ marginTop: 14, gap: 8 }}>
                    <View style={styles.row}>
                      <View style={styles.col}>
                        <Text style={styles.formLabelDark}>Posti da prenotare</Text>
                        <TextInput
                          style={styles.inputField}
                          keyboardType="numeric"
                          value={bookingRequest.seats}
                          onChangeText={(value) => setBookingRequest(prev => ({ ...prev, seats: value }))}
                        />
                      </View>
                      <View style={styles.col}>
                        <View style={styles.infoLabelRow}>
                          <Text style={styles.formLabelDark}>Numero valigie</Text>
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
                      <Text style={styles.formLabelDark}>Metodo di pagamento (mock)</Text>
                      <View style={styles.paymentMethodRow}>
                        {PAYMENT_METHOD_OPTIONS.map((option) => {
                          const isActive = bookingRequest.paymentMethod === option.value;
                          return (
                            <TouchableOpacity
                              key={option.value}
                              style={[styles.paymentMethodPill, isActive ? styles.paymentMethodPillActive : null]}
                              onPress={() => setBookingRequest(prev => ({ ...prev, paymentMethod: option.value }))}
                            >
                              <Text style={[styles.paymentMethodText, isActive ? styles.paymentMethodTextActive : null]}>{option.label}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                    <View>
                      <Text style={styles.formLabelDark}>Richieste speciali (opzionale)</Text>
                      <TextInput
                        style={[styles.inputField, styles.specialRequestInput]}
                        multiline
                        numberOfLines={3}
                        placeholder="Es. posso portare il cane?"
                        placeholderTextColor="#7a7f87"
                        value={bookingRequest.specialRequest}
                        onChangeText={(value) => setBookingRequest(prev => ({ ...prev, specialRequest: value }))}
                      />
                    </View>
                    {bookingRequest.specialRequest.trim() ? (
                      <Text style={styles.subtleText}>
                        Se inserisci una richiesta speciale il pagamento resta in attesa finche il driver non risponde in chat.
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                <View style={{ height: 1, backgroundColor: '#e2e8f0', marginVertical: 20 }} />

                {/* 3. Totale */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: 'bold', fontSize: 16, color: '#334155' }}>Totale</Text>
                  <Text style={{ fontWeight: 'bold', fontSize: 26, color: '#0a8f4b' }}>
                    {estimatedBookingTotal !== null
                      ? `€${estimatedBookingTotal.toFixed(2)}`
                      : selectedRide.price}
                  </Text>
                </View>
                {!selectedRide?.viewOnly && safeBookingLuggageCount > 0 ? (
                  <Text style={styles.subtleText}>
                    Include supplemento valigie: €{(safeBookingLuggageCount * DEFAULT_LUGGAGE_SURCHARGE_EUR).toFixed(2)}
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
                  <Text style={styles.btnTextOutline}>Chiudi</Text>
                </TouchableOpacity>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.btn, styles.btnOutline]}
                    onPress={() => setBookingModalVisible(false)}
                  >
                    <Text style={styles.btnTextOutline}>Annulla</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.btn, styles.btnPrimary]}
                    onPress={handleConfirmPurchase}
                  >
                    <Text style={styles.btnTextPrimary}>
                      {bookingRequest.specialRequest.trim() ? 'Invia richiesta' : 'Paga'}
                    </Text>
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

function HomeScreen({
  user,
  weeklySummary,
  todayTrips,
  historicalTrips,
  pendingReviewTrips,
  onProposeRide,
  onSelectRide,
  onStartRide,
  onCompleteRide,
  onOpenDriverProfile,
  onNavigateToSearch,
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
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>

      {/* HEADER E STATISTICHE */}
      <View style={styles.cardPrimary}>
        <Text style={styles.greeting}>{user.greeting}</Text>
        <Text style={styles.primarySubtitle}>Pronto per il tuo prossimo viaggio sostenibile?</Text>
        <View style={styles.statsRow}>
          <Stat label="CO₂ Risparmiata" value={`${user.stats?.co2SavedKg || 0} kg`} />
          <Stat label="Punti TrentinGO" value={user.stats?.travelPoints || 0} />
          <Stat label="Livello" value={user.stats?.level || 'Bronze'} />
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onProposeRide}>
            <Text style={[styles.ctaText, styles.ctaTextDark]}>Proponi corsa</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctaButton} onPress={onNavigateToSearch}>
            <Text style={styles.ctaText}>Prenota passaggio</Text>
          </TouchableOpacity>
        </View>
        {actionMessage ? <Text style={styles.infoText}>{actionMessage}</Text> : null}
      </View>

      {missingReviewReminder ? (
        <View style={styles.reviewReminderBanner}>
          <Text style={styles.reviewReminderText}>{missingReviewReminder.message}</Text>
          <TouchableOpacity
            style={[styles.ctaButton, styles.smallButton]}
            onPress={() => {
              const trip = pendingReviewTrips.find(item => (item.bookingId || item.id) === missingReviewReminder.tripId);
              if (trip) {
                onOpenReviewCard(trip);
              }
            }}
          >
            <Text style={styles.ctaText}>Lascia ora</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {missingReviewReminder && !pendingReviewTarget ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Viaggio completato: lascia una recensione</Text>
          <Text style={styles.subtleText}>Aiuta la community valutando il tuo ultimo autista.</Text>
          <TouchableOpacity
            style={[styles.ctaButton, { marginTop: 12 }]}
            onPress={() => {
              const trip = pendingReviewTrips.find(item => (item.bookingId || item.id) === missingReviewReminder.tripId);
              if (trip) {
                onOpenReviewCard(trip);
              }
            }}
          >
            <Text style={styles.ctaText}>Apri recensione</Text>
          </TouchableOpacity>
        </View>
      ) : null}

	      {pendingReviewTarget ? (
	        <View style={styles.card}>
	          <Text style={styles.sectionTitle}>Viaggio completato: lascia una recensione</Text>
	          <Text style={styles.subtleText}>{pendingReviewTarget.from} → {pendingReviewTarget.to}</Text>
	          <Text style={styles.subtleText}>Conducente: {pendingReviewTarget.driver || pendingReviewTarget.driverName || 'Autista'}</Text>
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
            <Text style={styles.subtleText}>Stato moderazione: {moderationLabelResolver(pendingReviewTarget.reviewStatus)}</Text>
          ) : null}
          <View style={styles.actionRow}>
            <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onCloseReviewCard}>
              <Text style={[styles.ctaText, styles.ctaTextDark]}>Chiudi</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ctaButton} onPress={onSubmitReview} disabled={reviewSubmissionStatus.loading}>
              <Text style={styles.ctaText}>{reviewSubmissionStatus.loading ? 'Invio...' : 'Invia recensione'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* RIASSUNTO SOSTENIBILITA' */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Riassunto sostenibilità</Text>
        {weeklySummary.map(item => (
          <View key={item.id} style={styles.summaryItem}>
            <View>
              <Text style={styles.summaryLabel}>{item.label}</Text>
              <Text style={styles.summaryValue}>{item.value}</Text>
            </View>
            <Text style={styles.summaryTrend}>{item.trend}</Text>
          </View>
        ))}
      </View>

      {/* --- I TUOI VIAGGI IN PROGRAMMA --- */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>I tuoi viaggi di oggi</Text>
        </View>

        {(!todayTrips || todayTrips.length === 0) && (
          <View style={{ padding: 10 }}>
            <Text style={styles.subtleText}>Nessuna corsa prevista per oggi.</Text>
          </View>
        )}

        {todayTrips && todayTrips.map((trip, index) => {
          const isDriver = trip.myRole === 'driver';
          const rideStatus = String(trip.rideStatus || trip.status || '').toLowerCase();
          const statusProps = getStatusProps(rideStatus);
          const uniqueKey = `${trip.myRole}-${trip.id || index}`;
          const canStartRide = isDriver && rideStatus === 'scheduled';
          const canCompleteRide = isDriver && rideStatus === 'in_progress';

	return (
	  <TouchableOpacity
	    key={uniqueKey}
	    style={styles.tripCard}
	    onPress={() => onSelectRide(trip)}
	  >
	    <View style={styles.tripTime}>
	      <Text style={styles.tripTimeText}>{trip.time}</Text>
	      <Text style={{ fontSize: 12, color: '#64748b' }}>{trip.date}</Text>
	    </View>

	    <View style={styles.tripDetails}>
	      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
	        <View style={{ backgroundColor: isDriver ? '#dcfce7' : '#e0f2fe', paddingHorizontal: 6, borderRadius: 4 }}>
	           <Text style={{ fontSize: 10, fontWeight: 'bold', color: isDriver ? '#166534' : '#0369a1' }}>
	             {isDriver ? 'AUTISTA' : 'PASSEGGERO'}
	           </Text>
	        </View>
          <Text style={statusProps.style}>{statusProps.label}</Text>
	      </View>

	      <Text style={styles.tripRoute}>{trip.from}</Text>
	      <Text style={[styles.subtleText, { fontSize: 12 }]}>↓</Text>
	      <Text style={styles.tripRoute}>{trip.to}</Text>
	      
	      {!isDriver && (
          <TouchableOpacity onPress={() => onOpenDriverProfile?.(trip.driverId)} style={{ marginTop: 4 }}>
            <Text style={{ fontSize: 12, color: '#64748b' }}>
              Con: <Text style={{ fontWeight: '600', color: '#0a8f4b' }}>{trip.driver || 'Autista'}</Text>
            </Text>
          </TouchableOpacity>
	      )}
	    </View>

	    <View style={styles.tripMeta}>
	      <Text style={styles.price}>{trip.price}</Text>
        {canStartRide ? (
          <TouchableOpacity style={[styles.ctaButton, styles.smallButton]} onPress={() => onStartRide?.(trip.id)}>
            <Text style={styles.ctaText}>Inizia corsa</Text>
          </TouchableOpacity>
        ) : null}
	        {canCompleteRide ? (
	          <TouchableOpacity style={[styles.ctaButton, styles.smallButton, styles.ctaDanger]} onPress={() => onCompleteRide?.(trip.id)}>
	            <Text style={styles.ctaText}>Fine corsa</Text>
	          </TouchableOpacity>
	        ) : null}
	    </View>
	  </TouchableOpacity>
);
        })}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Storico viaggi</Text>
        </View>
        {(!historicalTrips || historicalTrips.length === 0) ? (
          <Text style={styles.subtleText}>Nessuna corsa storicizzata al momento.</Text>
        ) : (
          historicalTrips.map((trip, index) => {
            const uniqueKey = `history-${trip.myRole}-${trip.id || index}`;
            return (
              <TouchableOpacity key={uniqueKey} style={styles.tripCard} onPress={() => onSelectRide(trip)}>
                <View style={styles.tripTime}>
                  <Text style={styles.tripTimeText}>{trip.time}</Text>
                  <Text style={{ fontSize: 12, color: '#64748b' }}>{trip.date}</Text>
                </View>
                <View style={styles.tripDetails}>
                  <Text style={styles.tripRoute}>{trip.from}</Text>
                  <Text style={[styles.subtleText, { fontSize: 12 }]}>↓</Text>
                  <Text style={styles.tripRoute}>{trip.to}</Text>
                  {trip.myRole !== 'driver' ? (
                    <TouchableOpacity onPress={() => onOpenDriverProfile?.(trip.driverId)} style={{ marginTop: 4 }}>
                      <Text style={{ fontSize: 12, color: '#64748b' }}>
                        Driver: <Text style={{ fontWeight: '600', color: '#0a8f4b' }}>{trip.driver || 'Autista'}</Text>
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                <View style={styles.tripMeta}>
                  <Text style={styles.price}>{trip.price}</Text>
                  <Text style={[styles.badge, styles.badgeNeutral]}>Conclusa</Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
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
  onOpenDriverProfile,
  limitedAccess,
}) {
  const [notifyEnabled, setNotifyEnabled] = useState(false);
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
            [field]: { ...prev[field], loading: false, error: 'Autocomplete non disponibile' },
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
  const canSearch = hasValidRouteSelection && formState.date.trim().length > 0 && seatsAreValid && luggageIsValid;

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
          <Text style={styles.autocompleteHint}>Caricamento suggerimenti...</Text>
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
        <Text style={styles.sectionTitle}>Cerca un passaggio</Text>
        <Text style={styles.subtleLight}>Inserisci partenza e destinazione per trovare un autista.</Text>

        {/* INPUT PARTENZA */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Partenza</Text>
          <TextInput
            value={formState.from}
            onChangeText={text => handleLocationChange('from', text)}
            onFocus={() => setActiveAutocompleteField('from')}
            onBlur={() => setTimeout(() => setActiveAutocompleteField(prev => (prev === 'from' ? null : prev)), 120)}
            placeholder="Es. Trento Centro"
            placeholderTextColor="#7a7f87"
            style={styles.inputField}
          />
          {renderSuggestions('from')}
          {formState.from.trim().length >= AUTOCOMPLETE_MIN_CHARS && !formState.fromSelected ? (
            <Text style={styles.autocompleteSelectionHint}>
              Seleziona una partenza dai suggerimenti.
            </Text>
          ) : null}
        </View>

        {/* INPUT DESTINAZIONE */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Destinazione</Text>
          <TextInput
            value={formState.to}
            onChangeText={text => handleLocationChange('to', text)}
            onFocus={() => setActiveAutocompleteField('to')}
            onBlur={() => setTimeout(() => setActiveAutocompleteField(prev => (prev === 'to' ? null : prev)), 120)}
            placeholder="Es. Povo - Polo Ferrari"
            placeholderTextColor="#7a7f87"
            style={styles.inputField}
          />
          {renderSuggestions('to')}
          {formState.to.trim().length >= AUTOCOMPLETE_MIN_CHARS && !formState.toSelected ? (
            <Text style={styles.autocompleteSelectionHint}>
              Seleziona una destinazione dai suggerimenti.
            </Text>
          ) : null}
        </View>

        {/* INPUT DATA E ORA */}
        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Data (YYYY-MM-DD)</Text>
            <DateInputWithPicker
              value={formState.date}
              onChangeText={text => onFormChange('date', text)}
              placeholder="Es. 2026-03-04"
              inputStyle={styles.inputField}
            />
          </View>
        </View>

        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Posti richiesti</Text>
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
              <Text style={styles.formLabel}>Numero valigie</Text>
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

        {/* TASTO CERCA */}
        <TouchableOpacity
          style={[styles.ctaButton, styles.fullWidthButton, (!canSearch || formStatus.loading) && styles.disabledButton]}
          onPress={onSearch} // <--- Chiama la ricerca, non la prenotazione
          disabled={formStatus.loading || !canSearch}
        >
          {formStatus.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Cerca corse</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.ctaButton, styles.ctaSecondary, styles.fullWidthButton, !hasValidRouteSelection && styles.disabledButton]}
          onPress={onOpenRouteInMaps}
          disabled={!hasValidRouteSelection}
        >
          <Text style={[styles.ctaText, styles.ctaTextDark]}>Apri percorso su Google Maps</Text>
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
          {searchHasRun ? "Risultati Ricerca" : "Viaggi Suggeriti"}
        </Text>

        {/* CASO 1: Ricerca fatta ma NESSUN risultato -> Mostra Notifica */}
        {searchHasRun && rides.length === 0 ? (
          <View style={{ padding: 10, alignItems: 'center' }}>
            <Text style={{ color: '#7a7f87', marginBottom: 15, textAlign: 'center' }}>
              Nessuna corsa trovata per questa tratta.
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
                <Text style={{ fontWeight: 'bold', color: '#0a8f4b', fontSize: 16 }}>Avvisami quando disponibile</Text>
                <Text style={{ color: '#15803d', fontSize: 12 }}>Ricevi una notifica appena un autista pubblica questo viaggio.</Text>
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
                <Text style={styles.subtleText}>{trip.duration || 'Durata stimata'}</Text>
              </View>
              <View style={styles.tripDetails}>
                <Text style={styles.tripRoute}>{trip.from}</Text>
                <Text style={styles.subtleText}>→ {trip.to}</Text>
                <TouchableOpacity onPress={() => onOpenDriverProfile?.(trip.driverId?._id || trip.driverId)}>
                  <Text style={[styles.subtleText, { color: '#0a8f4b', fontWeight: '700' }]}>{trip.driver || 'Autista'}</Text>
                </TouchableOpacity>
                <Text style={styles.subtleText}>Posti disponibili: {trip.seatsLeft ?? 0}</Text>
                <Text style={styles.subtleText}>Valigie disponibili: {trip.luggageLeft ?? 0}</Text>
              </View>
              <View style={styles.tripMeta}>
                <Text style={styles.price}>{trip.price ?? '—'}</Text>
                <TouchableOpacity style={[styles.ctaButton, styles.smallButton]} onPress={() => onSelectRide(trip)}>
                  <Text style={styles.ctaText}>Seleziona</Text>
                </TouchableOpacity>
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
      const message = error?.message || 'Impossibile riscattare il bonus tier.';
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
        window.alert(message);
      } else {
        Alert.alert('Errore', message);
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
            <Text style={styles.tierPopupEyebrow}>Nuovo livello raggiunto</Text>
            <Text style={styles.tierPopupTitle}>
              Complimenti! Hai sbloccato il tier {activeTierPopup?.name}
            </Text>
            <Text style={styles.tierPopupSubtitle}>
              Hai raggiunto {activeTierPopup?.threshold} punti accumulati.
            </Text>
            <Text style={styles.tierPopupBonus}>
              Premio disponibile: +{activeTierPopup?.bonusPoints} punti gratis
            </Text>

            <TouchableOpacity
              style={[styles.ctaButton, styles.fullWidthButton]}
              onPress={claimTierPopupBonus}
              disabled={Boolean(tierClaimingKey)}
            >
              {tierClaimingKey ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.ctaText}>Riscatta bonus tier</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>Il tuo saldo</Text>
        <Text style={styles.rewardBalance}>{balance} pt</Text>
        <Text style={styles.badge}>Livello {rewards?.status || 'Bronze'}</Text>
        <Text style={styles.subtleLight}>Punti accumulati totali: {totalAccumulatedPoints} pt</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Percorso tiers</Text>
        {nextTier ? (
          <Text style={styles.subtleText}>
            Ti mancano {Math.max(Number(nextTier.remainingPoints || 0), 0)} pt per arrivare a {nextTier.name}
            {' '}e ottenere +{Number(nextTier.bonusPoints || 0)} pt.
          </Text>
        ) : (
          <Text style={styles.successText}>Hai raggiunto il tier massimo Oro.</Text>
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
          <Text style={styles.sectionTitle}>Premi attivi</Text>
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
                  <Text style={styles.activeRewardCode}>Codice: {item.code}</Text>
                  <Text style={styles.activeRewardCountdown}>{countdownLabel}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
      {!activeRewardRedemptions.length && rewardExpiredNotice ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>Premio scaduto</Text>
        </View>
      ) : null}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Premi riscattabili</Text>
        {redeemableRewards.length === 0 ? (
          <Text style={styles.subtleText}>Nessun premio riscattabile con il saldo attuale.</Text>
        ) : null}
        {redeemableRewards.map(item => (
          <View key={item.id} style={styles.rewardCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rewardTitle}>{item.title}</Text>
              <Text style={styles.subtleText}>{item.description}</Text>
            </View>
            <TouchableOpacity style={styles.ctaButton} onPress={() => onRedeemReward(item)}>
              <Text style={styles.ctaText}>Riscatta ({item.cost})</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Tutti i premi disponibili</Text>
        {nonRedeemableRewards.length === 0 ? (
          <Text style={styles.subtleText}>Nessun altro premio disponibile oltre ai riscattabili.</Text>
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
                  <Text style={styles.ctaText}>Riscatta ({item.cost})</Text>
                </TouchableOpacity>
                <Text style={styles.subtleText}>Punti insufficienti</Text>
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
        <Text style={[styles.sectionTitle, styles.sectionTitleLight]}>Storico rewards</Text>
        <Text style={styles.subtleLight}>Elenco riscatti con dettaglio transazioni.</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Storico transazioni rewards</Text>
        {rewardHistory.length === 0 ? (
          <Text style={styles.subtleText}>Nessuna transazione registrata.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View style={styles.rewardHistoryTable}>
              <View style={[styles.rewardHistoryRow, styles.rewardHistoryHeaderRow]}>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColId]}>
                  ID transazione
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColUser]}>
                  Utente
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColReward]}>
                  Premio
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColPoints]}>
                  Punti
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColBalance]}>
                  Nuovo saldo
                </Text>
                <Text style={[styles.rewardHistoryCell, styles.rewardHistoryHeaderCell, styles.rewardHistoryColDate]}>
                  Data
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
  loading,
  error,
  onRefresh,
  onSend,
  inputValue,
  onChangeInput,
  routeLabel,
  driverLabel,
  availableBookings = [],
  chatTargets = [],
  onChangeTarget,
  activeTarget,
  chatFilter,
  onChangeChatFilter,
  onOpenDriverProfile,
  onStartRide,
  onCompleteRide,
  onDriverSpecialRequestDecision,
  onPassengerSpecialRequestResponse,
  actionLoading,
  chatInbox = [],
  chatReadAtByConversation = {},
  notifications = [],
  unreadCount = 0,
  onOpenNotification,
  user
}) {
  const [driverReasons, setDriverReasons] = useState({});
  const [driverSurcharges, setDriverSurcharges] = useState({});
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [passengerPickerVisible, setPassengerPickerVisible] = useState(false);
  const currentUserId = resolveEntityId(user?._id || user?.id);
  const isDesktopWeb = Platform.OS === 'web';
  const CHAT_WRITE_WINDOW_MS = 3 * 60 * 60 * 1000;

  const unreadConversationKeySet = useMemo(() => {
    const currentUserId = resolveEntityId(user?._id || user?.id);
    const items = Array.isArray(chatInbox) ? chatInbox : [];
    const set = new Set();

    items.forEach(item => {
      const ts = item?.lastMessage?.timestamp;
      if (!ts) {
        return;
      }
      const senderId = item?.lastMessage?.senderId;
      if (currentUserId && senderId && String(senderId) === String(currentUserId)) {
        return;
      }
      const key = buildConversationKey({ rideId: item.rideId, channel: item.channel, bookingId: item.bookingId });
      const readAtIso = chatReadAtByConversation?.[key];
      const readAtMs = readAtIso ? new Date(readAtIso).getTime() : 0;
      const lastMs = new Date(ts).getTime();
      if (Number.isFinite(lastMs) && lastMs > (Number.isFinite(readAtMs) ? readAtMs : 0)) {
        set.add(key);
      }
    });

    return set;
  }, [chatInbox, chatReadAtByConversation, user?._id, user?.id]);

  const rideLastActivityMsByRideId = useMemo(() => {
    const items = Array.isArray(chatInbox) ? chatInbox : [];
    const map = new Map();
    items.forEach(item => {
      const rideId = item?.rideId;
      const ts = item?.lastMessage?.timestamp;
      if (!rideId || !ts) {
        return;
      }
      const ms = new Date(ts).getTime();
      if (!Number.isFinite(ms)) {
        return;
      }
      const key = String(rideId);
      const prev = map.get(key) || 0;
      if (ms > prev) {
        map.set(key, ms);
      }
    });
    return map;
  }, [chatInbox]);

  const hasUnreadForRide = useCallback((rideId) => {
    if (!rideId) {
      return false;
    }
    const normalizedRideId = String(rideId);
    for (const key of unreadConversationKeySet) {
      if (key.startsWith(`group:${normalizedRideId}`) || key.startsWith(`private:${normalizedRideId}:`)) {
        return true;
      }
    }
    return false;
  }, [unreadConversationKeySet]);

  const getBookingIdFromMessage = useCallback((msg) => {
    if (!msg) {
      return null;
    }
    if (msg.booking && typeof msg.booking === 'object') {
      return msg.booking._id || msg.booking.id || null;
    }
    return msg.booking || msg.metadata?.bookingId || null;
  }, []);

  const statusChats = useMemo(() => {
    const grouped = chatTargets.reduce((acc, target) => {
      if (!target?.rideId) {
        return acc;
      }
      const key = String(target.rideId);
      if (!acc[key]) {
        acc[key] = {
          rideId: target.rideId,
          from: target.from,
          to: target.to,
          rideStatus: target.rideStatus,
          rideTime: target.rideTime || target.rawDate || null,
          rideStartedAt: target.rideStartedAt || null,
          rideCompletedAt: target.rideCompletedAt || null,
          rawDate: target.rawDate,
          driver: target.driver,
          roleForCurrentUser: target.roleForCurrentUser,
          bookings: [],
        };
      }

      if (!acc[key].rawDate || (target.rawDate && new Date(target.rawDate).getTime() > new Date(acc[key].rawDate).getTime())) {
        acc[key].rawDate = target.rawDate;
      }
      if (target.rideStatus) {
        acc[key].rideStatus = target.rideStatus;
      }
      if (target.rideTime) {
        acc[key].rideTime = target.rideTime;
      }
      if (target.rideStartedAt) {
        acc[key].rideStartedAt = target.rideStartedAt;
      }
      if (target.rideCompletedAt) {
        acc[key].rideCompletedAt = target.rideCompletedAt;
      }

      if (target.bookingId) {
        acc[key].bookings.push({
          bookingId: target.bookingId,
          bookingStatus: target.bookingStatus,
          specialRequestStatus: target.specialRequestStatus,
          passenger: target.passenger,
          driver: target.driver,
          rawDate: target.rawDate,
        });
      }
      return acc;
    }, {});

    return Object.values(grouped)
      .map(entry => {
        const pendingCount = entry.bookings.filter(b => {
          const s = String(b?.bookingStatus || '').toLowerCase();
          return s === 'pending' || s === 'pending_special_request';
        }).length;
        const confirmedCount = entry.bookings.filter(b => String(b?.bookingStatus || '').toLowerCase() === 'confirmed').length;
        const hasSpecialRequestToDiscuss = entry.bookings.some(b => {
          const bookingStatus = String(b?.bookingStatus || '').toLowerCase();
          const specialStatus = String(b?.specialRequestStatus || '').toLowerCase();
          // "Da confermare" only when there is a special request flow to handle.
          return bookingStatus === 'pending_special_request'
            || specialStatus === 'pending_driver_review'
            || specialStatus === 'surcharge_proposed';
        });
        const myBooking = entry.roleForCurrentUser === 'passenger'
          ? entry.bookings.find(b => String(b?.passenger?.id || '') === String(currentUserId)) || entry.bookings[0] || null
          : null;
        const lastActivityMs = rideLastActivityMsByRideId.get(String(entry.rideId)) || 0;
        return {
          ...entry,
          pendingCount,
          confirmedCount,
          hasPendingBookings: pendingCount > 0,
          hasSpecialRequestToDiscuss,
          lastActivityMs,
          myBooking,
        };
      })
      .sort((a, b) => {
        if ((b.lastActivityMs || 0) !== (a.lastActivityMs || 0)) {
          return (b.lastActivityMs || 0) - (a.lastActivityMs || 0);
        }
        return new Date(b.rawDate || 0).getTime() - new Date(a.rawDate || 0).getTime();
      });
  }, [chatTargets, currentUserId, rideLastActivityMsByRideId]);

  const filteredStatusChats = useMemo(() => {
    const normalizedFilter = String(chatFilter || 'in_corso');
    return statusChats.filter(item => {
      const rideStatus = String(item.rideStatus || '').toLowerCase();
      const isConcluded = rideStatus === 'completed' || rideStatus === 'cancelled';

      if (normalizedFilter === 'conclusi') {
        return isConcluded;
      }
      if (isConcluded) {
        return false;
      }
      if (normalizedFilter === 'in_corso') {
        return rideStatus === 'in_progress';
      }

      if (normalizedFilter === 'confermati') {
        if (rideStatus === 'in_progress') {
          return false;
        }
        if (item.hasSpecialRequestToDiscuss) {
          return false;
        }
        if (item.roleForCurrentUser === 'driver') {
          return true;
        }
        const bookingStatus = String(item.myBooking?.bookingStatus || '').toLowerCase();
        return bookingStatus === 'confirmed';
      }

      if (normalizedFilter === 'da_confermare') {
        if (rideStatus === 'in_progress') {
          return false;
        }
        if (!item.hasSpecialRequestToDiscuss) {
          return false;
        }
        if (item.roleForCurrentUser === 'driver') {
          return true;
        }
        const bookingStatus = String(item.myBooking?.bookingStatus || '').toLowerCase();
        return bookingStatus === 'pending_special_request';
      }

      return true;
    });
  }, [chatFilter, statusChats]);

  const visibleStatusChats = useMemo(() => {
    if (!activeTarget?.rideId) {
      return filteredStatusChats;
    }
    const activeId = String(activeTarget.rideId);
    const exists = filteredStatusChats.some(item => String(item?.rideId || '') === activeId);
    if (exists) {
      return filteredStatusChats;
    }
    const active = statusChats.find(item => String(item?.rideId || '') === activeId);
    return active ? [active, ...filteredStatusChats] : filteredStatusChats;
  }, [activeTarget?.rideId, filteredStatusChats, statusChats]);

  const activeRideChat = useMemo(() => (
    statusChats.find(item => String(item.rideId) === String(activeTarget?.rideId)) || null
  ), [activeTarget?.rideId, statusChats]);

  const activeChannel = activeTarget?.channel || (activeTarget?.bookingId ? 'private' : 'group');
  const isPrivateView = activeChannel === 'private';

  const activePrivateBooking = useMemo(() => {
    if (!isPrivateView || !activeRideChat?.bookings?.length) {
      return null;
    }
    return activeRideChat.bookings.find(b => String(b.bookingId) === String(activeTarget?.bookingId)) || null;
  }, [activeRideChat, activeTarget?.bookingId, isPrivateView]);

  const privatePeerName = useMemo(() => {
    if (!isPrivateView) {
      return '';
    }
    if (activeRideChat?.roleForCurrentUser === 'driver') {
      return activePrivateBooking?.passenger?.name || 'Passeggero';
    }
    return activeRideChat?.driver?.name || driverLabel || 'Autista';
  }, [activePrivateBooking?.passenger?.name, activeRideChat?.driver?.name, activeRideChat?.roleForCurrentUser, driverLabel, isPrivateView]);

  const activePrivateConversationKey = useMemo(() => {
    if (!isPrivateView || !activeTarget?.rideId || !activeTarget?.bookingId) {
      return '';
    }
    return buildConversationKey({ rideId: activeTarget.rideId, channel: 'private', bookingId: activeTarget.bookingId });
  }, [activeTarget?.bookingId, activeTarget?.rideId, isPrivateView]);

  const activePrivateHasUnread = Boolean(activePrivateConversationKey && unreadConversationKeySet.has(activePrivateConversationKey));

  const rideHasUnread = Boolean(activeRideChat?.rideId && hasUnreadForRide(activeRideChat.rideId));

  const writeWindowOpen = useMemo(() => {
    const rideStatus = String(activeRideChat?.rideStatus || '').toLowerCase();
    if (!rideStatus) {
      return true;
    }
    if (rideStatus !== 'completed') {
      return true;
    }
    const completedAt = activeRideChat?.rideCompletedAt || activeRideChat?.rideTime || null;
    const completedAtMs = completedAt ? new Date(completedAt).getTime() : NaN;
    if (!Number.isFinite(completedAtMs)) {
      return false;
    }
    return Date.now() <= completedAtMs + CHAT_WRITE_WINDOW_MS;
  }, [activeRideChat?.rideCompletedAt, activeRideChat?.rideStatus, activeRideChat?.rideTime]);

  const canWriteInCurrentChannel = useMemo(() => {
    if (!activeRideChat) {
      return false;
    }
    if (!writeWindowOpen) {
      return false;
    }
    if (activeChannel === 'group') {
      return activeRideChat.roleForCurrentUser === 'driver';
    }
    return true;
  }, [activeChannel, activeRideChat, writeWindowOpen]);

  const getMessageTypeLabel = (type) => {
    if (type === 'special_request_notification') return 'Richiesta speciale';
    if (type === 'special_request_driver_decision') return 'Decisione driver';
    if (type === 'special_request_passenger_decision') return 'Risposta passeggero';
    return '';
  };

  return (
    <View style={styles.container}>
      <View style={[styles.chatShell, !isDesktopWeb && styles.chatShellMobile]}>
        <View style={[styles.chatSidebar, !isDesktopWeb && styles.chatSidebarMobile]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Text style={styles.sectionTitle}>Chat</Text>
            <TouchableOpacity
              style={[styles.ctaButton, styles.smallButton, { marginTop: 0, paddingVertical: 8 }]}
              onPress={() => setNotificationsVisible(true)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.ctaText}>Notifiche</Text>
                {unreadCount ? <View style={styles.unreadDot} /> : null}
              </View>
            </TouchableOpacity>
          </View>

          <Modal
            visible={notificationsVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setNotificationsVisible(false)}
          >
            <View style={styles.profileModalOverlay}>
              <View style={styles.modalCard}>
                <View style={styles.modalHeader}>
                  <Text style={styles.sectionTitle}>Notifiche chat</Text>
                  <TouchableOpacity style={styles.modalCloseButton} onPress={() => setNotificationsVisible(false)}>
                    <Text style={styles.modalCloseText}>Chiudi</Text>
                  </TouchableOpacity>
                </View>

                {notifications.length === 0 ? (
                  <Text style={styles.subtleText}>Nessun nuovo messaggio.</Text>
                ) : (
                  <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
                    {notifications.map(item => (
                      <TouchableOpacity
                        key={item.key}
                        style={[styles.chatConversationItem, { backgroundColor: '#fff' }]}
                        onPress={() => {
                          setNotificationsVisible(false);
                          onOpenNotification?.(item);
                        }}
                      >
                        <Text style={styles.pillTitle}>{item.route}</Text>
                        <Text style={styles.subtleText}>{item.contextLabel}</Text>
                        <Text style={styles.subtleText}>
                          <Text style={{ fontWeight: '800', color: '#0f172a' }}>{item.senderName}:</Text> {item.text}
                        </Text>
                        <Text style={styles.subtleText}>{formatDateTime(item.timestamp)}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </View>
            </View>
          </Modal>

          <View style={styles.chatFilterRow}>
            {CHAT_FILTER_OPTIONS.map(option => {
              const isActive = chatFilter === option;
              const label = option === 'in_corso'
                ? 'In corso'
                : option === 'confermati'
                  ? 'Confermati'
                  : option === 'da_confermare'
                    ? 'Da confermare'
                    : 'Conclusi';
              return (
                <TouchableOpacity
                  key={option}
                  style={[styles.chatFilterChip, isActive && styles.chatFilterChipActive]}
                  onPress={() => onChangeChatFilter?.(option)}
                >
                  <Text style={[styles.chatFilterChipText, isActive && styles.chatFilterChipTextActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <ScrollView>
            {visibleStatusChats.length === 0 ? (
              <Text style={styles.subtleText}>Nessuna chat disponibile per il filtro selezionato.</Text>
            ) : null}
            {visibleStatusChats.map((item) => {
              const isActive = String(item.rideId) === String(activeTarget?.rideId);
              const rideStatusProps = getStatusProps(item.rideStatus);
              const confirmationStatus = item.roleForCurrentUser === 'driver'
                ? (item.hasSpecialRequestToDiscuss ? 'pending_special_request' : 'confirmed')
                : item.myBooking?.bookingStatus;
              const confirmationProps = getStatusProps(confirmationStatus);
              const shouldShowConfirmationBadge = String(confirmationStatus || '').toLowerCase() !== 'confirmed';
              const subtitle = item.roleForCurrentUser === 'driver'
                ? `Passeggeri: ${item.confirmedCount || 0}${item.pendingCount ? ` · Richieste: ${item.pendingCount}` : ''}`
                : `Conducente: ${item.driver?.name || 'Autista'}`;
              const hasUnread = hasUnreadForRide(item.rideId);
              return (
                <TouchableOpacity
                  key={`group-${item.rideId}`}
                  style={[styles.chatConversationItem, isActive && styles.chatConversationItemActive]}
                  onPress={() => onChangeTarget?.({
                    rideId: item.rideId,
                    bookingId: null,
                    channel: 'group',
                  })}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <Text style={styles.pillTitle}>{item.from} → {item.to}</Text>
                    {hasUnread ? <View style={styles.unreadDot} /> : null}
                  </View>
                  <Text style={styles.subtleText}>Stato corsa</Text>
                  <Text style={styles.subtleText}>{subtitle}</Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    <Text style={rideStatusProps.style}>{rideStatusProps.label}</Text>
                    {shouldShowConfirmationBadge ? (
                      <Text style={confirmationProps.style}>{confirmationProps.label}</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <View style={[styles.card, styles.chatMainPanel]}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.sectionTitle}>
                {activeRideChat ? `${activeRideChat.from} → ${activeRideChat.to}` : routeLabel}
              </Text>
              <TouchableOpacity
                onPress={() => onOpenDriverProfile?.(activeRideChat?.driver?.id)}
                disabled={!activeRideChat?.driver?.id}
              >
                <Text style={[styles.subtleText, { color: '#0a8f4b', fontWeight: '700' }]}>
                  {activeRideChat?.driver?.name || driverLabel}
                </Text>
              </TouchableOpacity>
              {isPrivateView ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={styles.subtleText}>Chat privata · {privatePeerName}</Text>
                  {activePrivateHasUnread ? <View style={styles.unreadDotSmall} /> : null}
                </View>
              ) : null}
            </View>
            {!isPrivateView && activeRideChat?.rideStatus ? (
              <Text style={getStatusProps(activeRideChat.rideStatus).style}>{getStatusProps(activeRideChat.rideStatus).label}</Text>
            ) : null}
          </View>

          {activeRideChat && !isPrivateView ? (
            <View style={styles.inlineInputs}>
              {activeRideChat.roleForCurrentUser === 'driver' ? (
                <>
                  <TouchableOpacity
                    style={[styles.ctaButton, styles.smallButton]}
                    onPress={() => {
                      if (!activeRideChat.bookings.length) {
                        Alert.alert('Nessun passeggero', 'Non ci sono passeggeri a cui scrivere in privato.');
                        return;
                      }
                      setPassengerPickerVisible(true);
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={styles.ctaText}>Scrivi a un passeggero</Text>
                      {rideHasUnread ? <View style={styles.unreadDotSmall} /> : null}
                    </View>
                  </TouchableOpacity>
                  {String(activeRideChat.rideStatus || '').toLowerCase() === 'scheduled' ? (
                    <TouchableOpacity style={[styles.ctaButton, styles.smallButton]} onPress={() => onStartRide?.(activeRideChat.rideId)}>
                      <Text style={styles.ctaText}>Inizia corsa</Text>
                    </TouchableOpacity>
                  ) : null}
                  {String(activeRideChat.rideStatus || '').toLowerCase() === 'in_progress' ? (
                    <TouchableOpacity
                      style={[styles.ctaButton, styles.smallButton, styles.ctaDanger]}
                      onPress={() => onCompleteRide?.(activeRideChat.rideId)}
                    >
                      <Text style={styles.ctaText}>Fine corsa</Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              ) : (
                <TouchableOpacity
                  style={[styles.ctaButton, styles.smallButton]}
                  onPress={() => {
                    const bookingId = activeRideChat.myBooking?.bookingId;
                    if (!bookingId) {
                      Alert.alert('Chat privata non disponibile', 'Non trovo la tua prenotazione per questa corsa.');
                      return;
                    }
                    onChangeTarget?.({
                      rideId: activeRideChat.rideId,
                      bookingId,
                      channel: 'private',
                    });
                  }}
                >
                  <Text style={styles.ctaText}>Scrivi al conducente</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}

          {activeRideChat && isPrivateView ? (
            <View style={styles.inlineInputs}>
              <TouchableOpacity
                style={[styles.ctaButton, styles.smallButton, styles.ctaSecondary]}
                onPress={() => onChangeTarget?.({ rideId: activeRideChat.rideId, bookingId: null, channel: 'group' })}
              >
                <Text style={[styles.ctaText, styles.ctaTextDark]}>Torna allo stato corsa</Text>
              </TouchableOpacity>
              {activeRideChat.roleForCurrentUser === 'driver' ? (
                <TouchableOpacity
                  style={[styles.ctaButton, styles.smallButton]}
                  onPress={() => {
                    if (!activeRideChat.bookings.length) {
                      Alert.alert('Nessun passeggero', 'Non ci sono passeggeri a cui scrivere in privato.');
                      return;
                    }
                    setPassengerPickerVisible(true);
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.ctaText}>Cambia passeggero</Text>
                    {rideHasUnread ? <View style={styles.unreadDotSmall} /> : null}
                  </View>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <Modal
            visible={passengerPickerVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setPassengerPickerVisible(false)}
          >
            <View style={styles.profileModalOverlay}>
              <View style={styles.modalCard}>
                <View style={styles.modalHeader}>
                  <Text style={styles.sectionTitle}>Scrivi a un passeggero</Text>
                  <TouchableOpacity style={styles.modalCloseButton} onPress={() => setPassengerPickerVisible(false)}>
                    <Text style={styles.modalCloseText}>Chiudi</Text>
                  </TouchableOpacity>
                </View>
                <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
                  {(activeRideChat?.bookings || [])
                    .slice()
                    .sort((a, b) => {
                      const items = Array.isArray(chatInbox) ? chatInbox : [];
                      const inboxA = items.find(item => (
                        String(item?.rideId) === String(activeRideChat?.rideId)
                        && String(item?.channel) === 'private'
                        && String(item?.bookingId) === String(a.bookingId)
                      ));
                      const inboxB = items.find(item => (
                        String(item?.rideId) === String(activeRideChat?.rideId)
                        && String(item?.channel) === 'private'
                        && String(item?.bookingId) === String(b.bookingId)
                      ));
                      const tA = inboxA?.lastMessage?.timestamp ? new Date(inboxA.lastMessage.timestamp).getTime() : 0;
                      const tB = inboxB?.lastMessage?.timestamp ? new Date(inboxB.lastMessage.timestamp).getTime() : 0;
                      if (tB !== tA) {
                        return tB - tA;
                      }
                      return new Date(b.rawDate || 0).getTime() - new Date(a.rawDate || 0).getTime();
                    })
                    .map(b => {
                    const statusProps = getStatusProps(b.bookingStatus);
                    const convKey = buildConversationKey({ rideId: activeRideChat.rideId, channel: 'private', bookingId: b.bookingId });
                    const hasUnread = unreadConversationKeySet.has(convKey);
                    return (
                      <TouchableOpacity
                        key={`pax-${b.bookingId}`}
                        style={styles.chatConversationItem}
                        onPress={() => {
                          setPassengerPickerVisible(false);
                          onChangeTarget?.({
                            rideId: activeRideChat.rideId,
                            bookingId: b.bookingId,
                            channel: 'private',
                          });
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <Text style={styles.pillTitle}>{b.passenger?.name || 'Passeggero'}</Text>
                          {hasUnread ? <View style={styles.unreadDot} /> : null}
                        </View>
                        <Text style={statusProps.style}>{statusProps.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          </Modal>

          {loading ? <ActivityIndicator color="#0a8f4b" style={{ marginVertical: 8 }} /> : null}
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {messages.length === 0 && !loading ? <Text style={styles.subtleText}>Nessun messaggio. Invia il primo!</Text> : null}

          <ScrollView style={styles.chatMessagesList}>
            {messages.map((msg, index) => {
              const isBot = String(msg?.type || '').toLowerCase() === 'system';
              const isSelf = user?._id && (msg.sender?._id === user._id || msg.sender === user._id);
              const author = isBot
                ? 'BOT'
                : (isSelf ? (user?.name || 'Tu') : (msg.sender?.name || msg.author || 'Utente'));
          const messageId = msg._id || msg.id || `msg-${index}`;
          const bookingId = getBookingIdFromMessage(msg);
          const linkedBooking = availableBookings.find(booking => (
            String(booking.id) === String(bookingId)
            || String(booking.bookingId) === String(bookingId)
          ));
          const bookingDriverId = resolveEntityId(linkedBooking?.driverId);
          const bookingPassengerId = resolveEntityId(linkedBooking?.passengerId);
          const isCurrentUserDriverForBooking = Boolean(
            currentUserId
            && bookingDriverId
            && String(bookingDriverId) === String(currentUserId)
          );
          const isCurrentUserPassengerForBooking = Boolean(
            currentUserId
            && bookingPassengerId
            && String(bookingPassengerId) === String(currentUserId)
          );
          const decision = msg.metadata?.decision;
          const isDriverSpecialRequest = Boolean(linkedBooking)
            && isCurrentUserDriverForBooking
            && msg.type === 'special_request_notification'
            && linkedBooking.specialRequestStatus === 'pending_driver_review';
          const isPassengerSurchargeRequest = Boolean(linkedBooking)
            && isCurrentUserPassengerForBooking
            && msg.type === 'special_request_driver_decision'
            && decision === 'surcharge_proposed'
            && linkedBooking.specialRequestStatus === 'surcharge_proposed';

              return (
                <View
                  key={messageId}
                  style={[styles.messageBubble, isSelf ? styles.messageSelf : styles.messageOther]}
                >
                  <Text style={styles.messageAuthor}>{author}</Text>
                  {msg.type && msg.type !== 'chat' && String(msg.type).toLowerCase() !== 'system' && getMessageTypeLabel(msg.type) ? (
                    <Text style={styles.messageTypeBadge}>{getMessageTypeLabel(msg.type)}</Text>
                  ) : null}
                  <Text style={styles.messageText}>{msg.text || msg.message}</Text>

                  {isDriverSpecialRequest && bookingId ? (
                    <View style={styles.specialRequestActions}>
                      <TextInput
                        style={[styles.inputField, styles.specialRequestCompactInput]}
                        placeholder="Motivazione (obbligatoria se rifiuti)"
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
                          <Text style={styles.ctaText}>Accetta</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, actionLoading && styles.disabledButton]}
                          onPress={() => {
                            const reason = (driverReasons[messageId] || '').trim();
                            if (!reason) {
                              showDialog('Motivazione richiesta', 'Inserisci il motivo del rifiuto.');
                              return;
                            }
                            onDriverSpecialRequestDecision({ bookingId, decision: 'reject', reason });
                          }}
                          disabled={actionLoading}
                        >
                          <Text style={styles.ctaText}>Rifiuta</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={styles.inlineInputs}>
                        <TextInput
                          style={[styles.inputField, styles.specialRequestCompactInput, { flex: 1 }]}
                          placeholder="Supplemento (€)"
                          placeholderTextColor="#6b7280"
                          keyboardType="numeric"
                          value={driverSurcharges[messageId] || ''}
                          onChangeText={(value) => setDriverSurcharges(prev => ({ ...prev, [messageId]: value }))}
                        />
                        <TouchableOpacity
                          style={[styles.ctaButton, styles.smallButton, actionLoading && styles.disabledButton]}
                          onPress={() => {
                            const surchargeAmount = Number.parseFloat(driverSurcharges[messageId] || '0');
                            if (!Number.isFinite(surchargeAmount) || surchargeAmount <= 0) {
                              showDialog('Supplemento non valido', 'Inserisci un importo maggiore di zero.');
                              return;
                            }
                            onDriverSpecialRequestDecision({
                              bookingId,
                              decision: 'accept_with_surcharge',
                              reason: (driverReasons[messageId] || '').trim(),
                              surchargeAmount,
                            });
                          }}
                          disabled={actionLoading}
                        >
                          <Text style={styles.ctaText}>Accetta con supplemento</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}

                  {isPassengerSurchargeRequest && bookingId ? (
                    <View style={styles.specialRequestActions}>
                      <Text style={styles.subtleText}>
                        Supplemento proposto: €{Number(msg.metadata?.surchargeAmount || 0).toFixed(2)}
                      </Text>
                      <View style={styles.inlineInputs}>
                        <TouchableOpacity
                          style={[styles.ctaButton, styles.smallButton, actionLoading && styles.disabledButton]}
                          onPress={() => onPassengerSpecialRequestResponse({ bookingId, accept: true })}
                          disabled={actionLoading}
                        >
                          <Text style={styles.ctaText}>Accetta supplemento</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.ctaButton, styles.smallButton, styles.ctaDanger, actionLoading && styles.disabledButton]}
                          onPress={() => onPassengerSpecialRequestResponse({ bookingId, accept: false })}
                          disabled={actionLoading}
                        >
                          <Text style={styles.ctaText}>Rifiuta</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}

                  <Text style={styles.messageTime}>{formatTime(msg.timestamp || msg.createdAt || msg.time)}</Text>
                </View>
              );
            })}
          </ScrollView>

	          {activeRideChat && !(activeChannel === 'group' && activeRideChat.roleForCurrentUser !== 'driver') ? (
	            <View style={styles.messageInputRow}>
	              <TextInput
	                style={[styles.inputField, styles.messageInput]}
	                placeholder={
	                  !writeWindowOpen
	                    ? 'Chat chiusa: puoi scrivere fino a 3 ore dopo la fine della corsa'
	                    : 'Scrivi un messaggio...'
	                }
	                placeholderTextColor="#6b7280"
	                value={inputValue}
	                onChangeText={onChangeInput}
	                editable={canWriteInCurrentChannel}
	              />
	              <TouchableOpacity
	                style={[styles.ctaButton, styles.smallButton, (!inputValue.trim() || !canWriteInCurrentChannel) && styles.disabledButton]}
	                onPress={onSend}
	                disabled={!inputValue.trim() || !canWriteInCurrentChannel}
	              >
	                <Text style={styles.ctaText}>Invia</Text>
	              </TouchableOpacity>
	            </View>
	          ) : null}

          <TouchableOpacity style={styles.linkButton} onPress={onRefresh}>
            <Text style={styles.link}>Aggiorna chat</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function ReportScreen({
  reportForm,
  onChangeField,
  onSubmitReport,
  reportFormStatus,
  reports,
  reportNotifications,
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={[styles.sectionTitle, styles.sectionTitleLight]}>Invia una segnalazione</Text>
        <Text style={styles.subtleLight}>
          Segnala comportamenti scorretti, problemi tecnici o incongruenze di viaggio.
        </Text>

        <Text style={styles.reportSystemDateText}>
          Data acquisita automaticamente dal sistema al momento dell’invio.
        </Text>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Tipo report</Text>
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
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Oggetto</Text>
          <TextInput
            value={reportForm.subject}
            onChangeText={text => onChangeField('subject', text)}
            placeholder="Oggetto della segnalazione"
            placeholderTextColor="#0f172a"
            style={styles.inputField}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Descrizione</Text>
          <TextInput
            value={reportForm.description}
            onChangeText={text => onChangeField('description', text)}
            placeholder="Descrivi il problema riscontrato"
            placeholderTextColor="#0f172a"
            multiline
            numberOfLines={4}
            style={[styles.inputField, styles.reportDescriptionInput]}
          />
        </View>

        <TouchableOpacity
          style={[styles.ctaButton, styles.fullWidthButton]}
          onPress={onSubmitReport}
          disabled={reportFormStatus.loading}
        >
          {reportFormStatus.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Invia report</Text>}
        </TouchableOpacity>

        {reportFormStatus.error ? <Text style={styles.reportFeedbackError}>{reportFormStatus.error}</Text> : null}
        {reportFormStatus.success ? <Text style={styles.reportFeedbackSuccess}>{reportFormStatus.success}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Notifiche ticket</Text>
        {reportNotifications.length === 0 ? (
          <Text style={styles.subtleText}>Nessun aggiornamento disponibile.</Text>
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
        <Text style={styles.sectionTitle}>Storico segnalazioni</Text>
        {reports.length === 0 ? (
          <Text style={styles.subtleText}>Non hai ancora inviato segnalazioni.</Text>
        ) : null}

        {reports.map(ticket => {
          const statusProps = getReportStatusProps(ticket.status);
          return (
            <View key={ticket.id} style={styles.reportTicketCard}>
              <View style={styles.cardHeader}>
                <Text style={styles.summaryLabel}>{ticket.ticketCode}</Text>
                <Text style={statusProps.style}>{statusProps.label}</Text>
              </View>

              <Text style={styles.subtleText}>Data segnalazione: {formatReportDate(ticket.date)}</Text>
              <Text style={styles.subtleText}>Tipo: {getReportTypeLabel(ticket.reportType)}</Text>
              <Text style={styles.reportSubjectText}>Oggetto: {ticket.subject || '—'}</Text>
              <Text style={styles.reportDescriptionText}>{ticket.description}</Text>
              <Text style={styles.subtleText}>Ultimo aggiornamento: {formatDateTime(ticket.updatedAt || ticket.createdAt)}</Text>
            </View>
          );
        })}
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
    setEditSuccess('Profilo aggiornato con successo.');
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
  const roleLabel = isDriver ? 'Driver' : 'Passeggero';
  const identityStatus = user?.verification?.identityStatus || user?.identityStatus || 'unverified';
  const isVerifiedDriver = isDriver && identityStatus === 'verified';
  const hasDeniedDriverVerification = DRIVER_VERIFICATION_DENIED_STATUSES.has(
    driverVerification?.status
  );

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
          <Stat label="Viaggi" value={user.stats?.trips || 0} />
          <Stat label="Rating" value={user.stats?.rating || '-'} />
          <Stat label="Livello" value={user.stats?.level || 'Bronze'} />
        </View>
        {hasDeniedDriverVerification ? (
          <Text style={styles.driverVerificationDeniedText}>
            i documenti da te inviati non sono validi o non sufficienti, riprova di nuovo o contatta l'assistenza
          </Text>
        ) : null}
      </View>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Bio profilo</Text>
          <TouchableOpacity
            style={[styles.ctaButton, styles.smallButton]}
            onPress={openEditor}
          >
            <Text style={styles.ctaText}>Modifica profilo</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.subtleText}>
          {profileSettings.bio?.trim() || 'Nessuna biografia inserita.'}
        </Text>
        {editSuccess ? <Text style={styles.successText}>{editSuccess}</Text> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Preferenze di viaggio</Text>
        <View style={styles.filterRow}>
          {user.preferences.map(pref => (
            <View key={pref} style={styles.chip}>
              <Text style={styles.chipText}>{pref}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Percorso di studi</Text>
        <Text style={styles.subtleText}>{selectedProfileStudyLabel || 'Non impostato'}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Impostazioni account</Text>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Indirizzi salvati</Text>
          <Text style={styles.subtleText}>3 preferiti</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Impostazioni</Text>
          <Text style={styles.subtleText}>Notifiche, sicurezza</Text>
        </View>
        <TouchableOpacity style={styles.logoutButton} onPress={onLogout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={isEditing} transparent animationType="fade" onRequestClose={closeEditor}>
        <View style={styles.profileModalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>Modifica profilo</Text>
              <TouchableOpacity style={styles.modalCloseButton} onPress={closeEditor}>
                <Text style={styles.modalCloseText}>Chiudi</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
              <View style={styles.preferenceSection}>
                <Text style={styles.formLabelDark}>Biografia</Text>
                <TextInput
                  value={draft.bio}
                  onChangeText={text => setDraft(prev => ({ ...prev, bio: text }))}
                  placeholder="Scrivi qualcosa su di te..."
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
                    <Text style={[styles.choiceButtonText, draft.petsAllowed && styles.choiceButtonTextActive]}>Ammessi</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.choiceButton, !draft.petsAllowed && styles.choiceButtonActive]}
                    onPress={() => setDraft(prev => ({ ...prev, petsAllowed: false }))}
                  >
                    <Text style={[styles.choiceButtonText, !draft.petsAllowed && styles.choiceButtonTextActive]}>Non ammessi</Text>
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
                <Text style={[styles.ctaText, styles.ctaTextDark]}>Ripristina</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ctaButton} onPress={handleSave}>
                <Text style={styles.ctaText}>Salva modifiche</Text>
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
        <Text style={styles.loginTitle}>Login/Registrazione</Text>
        <Text style={styles.loginSubtitle}>Accesso e registrazione disponibili solo con provider OAuth.</Text>
        <View style={styles.socialRow}>
          <TouchableOpacity
            style={[styles.socialButton, styles.googleButton]}
            onPress={() => onOAuthLogin?.('google')}
            disabled={loading}
          >
            <Text style={styles.socialIcon}>🟢</Text>
            <Text style={styles.socialText}>Google</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.socialButton, styles.uniButton]}
            onPress={() => onOAuthLogin?.('unitn')}
            disabled={loading}
          >
            <Text style={styles.socialIcon}>🎓</Text>
            <Text style={styles.socialText}>UniTrento</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          style={[styles.socialButton, styles.demoButton]}
          onPress={onDemoLogin}
          disabled={loading}
        >
          <Text style={styles.socialIcon}>🧪</Text>
          <Text style={styles.socialText}>Prova app in demo</Text>
        </TouchableOpacity>
        <Text style={styles.helperText}>Verrai reindirizzato al provider scelto per completare l'accesso.</Text>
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
          <Text style={styles.termsTitle}>Termini e Condizioni d’Uso</Text>
          <Text style={styles.termsHint}>
            {hasReachedBottom
              ? 'Hai raggiunto la fine del documento. Ora puoi accettare.'
              : 'Scorri tutto il testo fino in fondo per poter accettare le condizioni.'}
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
              <Text style={styles.ctaText}>Accetta e continua</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

function RestrictedScreen({ onGoProfile }) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Accesso limitato</Text>
        <Text style={styles.subtleText}>
          Completa la verifica del profilo per continuare a utilizzare tutte le funzionalità.
        </Text>
        <TouchableOpacity style={[styles.ctaButton, styles.fullWidthButton]} onPress={onGoProfile}>
          <Text style={styles.ctaText}>Vai al profilo</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#f5f7fb'
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  logoBadge: {
    backgroundColor: '#0a8f4b',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 10
  },
  logoText: { color: '#fff', fontWeight: '700' },
  appName: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  subtleText: { color: '#324138', fontSize: 13 },
  subtleTextLight: { color: '#d1fae5', fontSize: 13 },
  subtleLight: { color: '#e5f5ec', fontSize: 13 },
  warningText: { color: '#fef9c3', marginTop: 8, fontWeight: '700' },
  menuButton: { padding: 8 },
  menuIcon: { fontSize: 20 },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.22)',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 78,
    paddingRight: 20,
  },
  menuCard: {
    width: 210,
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  menuTitle: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 6,
    marginLeft: 8,
  },
  menuItem: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  menuItemActive: {
    backgroundColor: '#ecfdf3',
  },
  menuItemDanger: {
    backgroundColor: '#fef2f2',
  },
  menuItemGold: {
    backgroundColor: '#fff7e6',
    borderWidth: 1,
    borderColor: '#f5d48b',
  },
  menuItemDisabled: {
    opacity: 0.5,
  },
  menuItemIcon: {
    fontSize: 16,
  },
  menuItemText: {
    color: '#0f172a',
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
    backgroundColor: '#0a8f4b',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2
  },
  greeting: { color: '#fff', fontSize: 22, fontWeight: '700' },
  primarySubtitle: { color: '#e5f5ec', marginTop: 4 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { alignItems: 'flex-start', flex: 1 },
  statValue: { fontWeight: '700', fontSize: 16, color: '#0f172a' },
  statValueLight: { color: '#f8fafc' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  sectionTitleLight: { color: '#f8fafc' },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8
  },
  summaryLabel: { fontSize: 15, color: '#111827', fontWeight: '600' },
  summaryValue: { fontSize: 15, color: '#0f172a' },
  summaryTrend: { color: '#0a8f4b', fontWeight: '600' },
  infoText: { color: '#e5f5ec', marginTop: 8, fontWeight: '600' },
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
  link: { color: '#0a8f4b', fontWeight: '700' },
  linkMuted: { color: '#6b7280', fontWeight: '600' },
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
  price: { fontWeight: '700', color: '#0a8f4b' },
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
  badgeInfo: { backgroundColor: '#e0f2fe', color: '#0c4a6e' },
  badgeDanger: { backgroundColor: '#fef2f2', color: '#b91c1c' },
  badgeNeutral: { backgroundColor: '#e2e8f0', color: '#334155' },
  reportBadgeOpen: { backgroundColor: '#e0f2fe', color: '#0c4a6e' },
  reportBadgeReview: { backgroundColor: '#fef9c3', color: '#854d0e' },
  reportBadgeClosed: { backgroundColor: '#ecfdf3', color: '#166534' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { backgroundColor: '#e5e7eb', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: '#111827', fontWeight: '600' },
  chipSelected: {
    backgroundColor: '#dcfce7',
    borderWidth: 1,
    borderColor: '#16a34a',
  },
  chipTextSelected: { color: '#166534' },
  rewardBalance: { fontSize: 36, fontWeight: '800', color: '#fff', marginBottom: 8 },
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
  chatShell: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: TAB_BAR_HEIGHT + 20,
  },
  chatShellMobile: {
    flexDirection: 'column',
    paddingHorizontal: 12,
  },
  chatSidebar: {
    width: 340,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    maxHeight: '100%',
  },
  chatSidebarMobile: {
    width: '100%',
    maxHeight: 260,
  },
  chatMainPanel: {
    flex: 1,
    marginBottom: 0,
  },
  chatFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  chatFilterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#f8fafc',
  },
  chatFilterChipActive: {
    backgroundColor: '#0a8f4b',
    borderColor: '#0a8f4b',
  },
  chatFilterChipText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 12,
  },
  chatFilterChipTextActive: {
    color: '#ffffff',
  },
  chatConversationItem: {
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 10,
    marginBottom: 8,
  },
  chatConversationItemActive: {
    borderColor: '#0a8f4b',
    backgroundColor: '#ecfdf3',
  },
  chatMessagesList: {
    flex: 1,
    maxHeight: Platform.OS === 'web' ? 480 : 360,
    marginTop: 8,
  },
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
    borderColor: '#0a8f4b',
    backgroundColor: '#ecfdf3'
  },
  pillTitle: { fontWeight: '700', color: '#0f172a' },
  ctaButton: {
    backgroundColor: '#0a8f4b',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14
  },
  ctaDanger: { backgroundColor: '#b91c1c' },
  smallButton: { marginTop: 6, alignSelf: 'flex-start', paddingVertical: 8 },
  ctaSecondary: { backgroundColor: '#e5f5ec' },
  ctaTextDark: { color: '#0a8f4b' },
  fullWidthButton: { marginTop: 6, alignSelf: 'stretch', alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '700' },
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
  messageTime: { color: '#6b7280', fontSize: 12, textAlign: 'right' },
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
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: '#ef4444',
  },
  unreadDotSmall: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: '#ef4444',
  },
  unreadDotTab: {
    position: 'absolute',
    top: -2,
    right: -8,
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: '#ef4444',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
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
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: '#fff',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb'
  },
  tab: { flex: 1, alignItems: 'center' },
  tabIcon: { fontSize: 18, color: '#6b7280' },
  tabIconActive: { color: '#0a8f4b' },
  tabIconDisabled: { color: '#cbd5f5' },
  tabLabel: { fontSize: 12, color: '#6b7280' },
  tabLabelActive: { color: '#0a8f4b', fontWeight: '700' },
  tabLabelDisabled: { color: '#cbd5f5' },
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
    color: '#e5f5ec',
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
  formGroup: { marginTop: 10 },
  formLabel: { color: '#e5f5ec', fontWeight: '700', marginBottom: 4 },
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
  inputField: {
    backgroundColor: '#f7f9fb',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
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
    backgroundColor: '#e5f5ec',
    borderWidth: 1,
    borderColor: '#b7e7cc',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  webDateButtonText: {
    color: '#0a8f4b',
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
    borderColor: '#dbe2ea',
    backgroundColor: '#f8fafc',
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
    color: '#bfdbfe',
    fontSize: 12,
    fontWeight: '700',
  },
  autocompleteSelectionHintModal: {
    marginTop: 6,
    color: '#334155',
    fontSize: 12,
    fontWeight: '700',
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
    borderColor: '#0a8f4b',
    backgroundColor: '#ecfdf3',
  },
  paymentMethodText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 12,
  },
  paymentMethodTextActive: {
    color: '#166534',
  },
  autocompleteError: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#b91c1c',
    fontWeight: '700',
  },
  dropdownTrigger: {
    backgroundColor: '#f7f9fb',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownTriggerActive: {
    borderColor: '#16a34a',
    backgroundColor: '#ecfdf3',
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
    borderColor: '#dbe2ea',
    backgroundColor: '#fff',
  },
  dropdownMenuLarge: {
    marginTop: 8,
    maxHeight: 240,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dbe2ea',
    backgroundColor: '#fff',
  },
  dropdownOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  dropdownOptionActive: {
    backgroundColor: '#ecfdf3',
  },
  dropdownOptionText: {
    color: '#0f172a',
    fontWeight: '600',
  },
  dropdownOptionTextActive: {
    color: '#166534',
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
  uniButton: {
    backgroundColor: '#eef2ff',
    borderColor: '#c7d2fe'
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
  checkboxChecked: { backgroundColor: '#0a8f4b', borderColor: '#0a8f4b' },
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
    backgroundColor: '#0a8f4b',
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
  }
});
