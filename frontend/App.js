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
  Linking,
  Platform,
  Modal,
  Alert,
  Switch
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import { weeklySummary as mockWeeklySummary, rewards as mockRewards } from './src/data/mockData';

const DEFAULT_API_PORT = 4000;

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

const normalizeRide = ride => {
  const passengers = Array.isArray(ride.passengers)
    ? ride.passengers.reduce((sum, passenger) => sum + (passenger.seats || 0), 0)
    : 0;

  const seatsLeft = typeof ride.seats === 'number' ? Math.max(ride.seats - passengers, 0) : ride.seatsLeft;

  return {
    id: ride._id || ride.id,
    from: ride.from,
    to: ride.to,
    time: formatTime(ride.time),
    duration: ride.duration,
    driver: ride.driver,
    driverId: ride.driverId,
    rating: ride.rating,
    seatsLeft,
    price: typeof ride.price === 'number' ? `€${ride.price.toFixed(2)}` : ride.price,
    status: ride.status,
  };
};

const normalizeBooking = booking => ({
  id: booking._id || booking.id,
  rideId: booking.ride?._id || booking.ride,
  from: booking.from,
  to: booking.to,
  date: formatDate(booking.time),
  time: formatTime(booking.time || booking.hour),
  pickup: booking.pickup || booking.meetingPoint,
  status: booking.status,
  driver: booking.driverName || booking.driver,
  driverId: booking.driverId,
  price: typeof booking.price === 'number' ? `€${booking.price.toFixed(2)}` : booking.price,
});

const getStatusProps = status => {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'confirmed') {
    return { label: 'Confermato', style: [styles.badge, styles.badgeSuccess] };
  }

  if (normalized === 'cancelled') {
    return { label: 'Annullato', style: [styles.badge, styles.badgeDanger] };
  }

  return { label: 'In attesa', style: [styles.badge, styles.badgePending] };
};

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [authToken, setAuthToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [user, setUser] = useState(fallbackUser);
  const [rides, setRides] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [rewards, setRewards] = useState({ balance: 0, status: 'Bronze', historyLink: 'Vedi Storico', items: [] });
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [formState, setFormState] = useState({ from: '', to: '', date: '', time: '', seats: '1' });
  const [formStatus, setFormStatus] = useState({ loading: false, error: '', success: '' });
  const [chatMessages, setChatMessages] = useState([]);
  const [chatTarget, setChatTarget] = useState(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [lastActiveAt, setLastActiveAt] = useState(Date.now());
  const [modalVisible, setModalVisible] = useState(false);
  const [newRide, setNewRide] = useState({
    from: '',
    to: '',
    date: '', // Formato YYYY-MM-DD
    time: '', // Formato HH:mm
    seats: '3',
    price: '5'
  });
  // Stato per il recap acquisto
  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [selectedRide, setSelectedRide] = useState(null);
  // Stato per il toggle "Notificami"
  const [notifySwitch, setNotifySwitch] = useState(false);
  // Stato specifico per i risultati della ricerca
  const [searchResults, setSearchResults] = useState([]); 
  // Serve per capire se l'utente ha premuto "Cerca" almeno una volta
  const [searchHasRun, setSearchHasRun] = useState(false);

  // AGGIUNTA: Gestione del redirect OAuth al caricamento (Web & Deep Link)
  useEffect(() => {
    const checkUrlForToken = async () => {
      let initialUrl = null;

      // 1. Ottieni l'URL iniziale (funziona sia su Web window.location che Native deep link)
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          initialUrl = window.location.href;
        }
      } else {
        initialUrl = await Linking.getInitialURL();
      }

      if (initialUrl) {
        // 2. Estrai i parametri
        // Gestione semplice per Web e Native
        const urlParams = new URL(initialUrl, 'http://dummy'); // base dummy per evitare errori su url relativi
        const searchParams = urlParams.searchParams;

        // Se l'URL contiene # invece di ?, gestiamo anche quello (alcuni flussi oauth usano hash)
        // Ma il tuo backend Auth.js usa searchParams (?), quindi:

        const accessToken = searchParams.get('accessToken');
        const refreshToken = searchParams.get('refreshToken');
        const provider = searchParams.get('provider');
        const error = searchParams.get('error');

        if (error) {
          setAuthError(decodeURIComponent(error));
          return;
        }

        if (accessToken) {
          // 3. Login automatico
          console.log("Token trovato nell'URL, eseguo login...");
          await handleAuthSuccess({
            token: accessToken,
            refreshToken,
            // Opzionale: chiamare /me qui per riempire i dati utente subito
          });

          // 4. Pulizia URL (solo Web) per non lasciare il token visibile
          if (Platform.OS === 'web' && window.history && window.history.replaceState) {
            const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }
      }
    };

    checkUrlForToken();
  }, []); // Esegue solo al mount
  const idleTimerRef = useRef(null);

  useEffect(() => {
    const restoreToken = async () => {
      const [savedToken, savedRefreshToken] = await Promise.all([
        storage.getItem('authToken'),
        storage.getItem('refreshToken')
      ]);
      if (savedToken) {
        setAuthToken(savedToken);
      }
      if (savedRefreshToken) {
        setRefreshToken(savedRefreshToken);
      }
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
        throw new Error(message);
      }

      return payload;
    },
    [authToken, refreshToken]
  );

  const loadData = useCallback(async () => {
    setDataLoading(true);
    setDataError('');

    const [ridesResult, bookingsResult, profileResult] = await Promise.allSettled([
      apiFetch('/rides'),
      apiFetch('/bookings/mine'),
      apiFetch('/auth/me')
    ]);

    let normalizedRides = [];
    let normalizedBookings = [];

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
      setBookings(normalizedBookings);
    } else {
      setBookings([]);
      setDataError(prev => prev || bookingsResult.reason?.message || 'Impossibile caricare le prenotazioni');
    }

    if (profileResult.status === 'fulfilled' && profileResult.value?.user) {
      setUser(prev => ({ ...fallbackUser, ...prev, ...profileResult.value.user }));
    }

    const firstBooking = normalizedBookings[0];
    const firstRide = normalizedRides[0];

    if (!chatTarget && (firstBooking?.rideId || firstRide?.id)) {
      setChatTarget({ rideId: firstBooking?.rideId || firstRide?.id, bookingId: firstBooking?.id || null });
    }

    setDataLoading(false);
  }, [apiFetch, chatTarget]);

  useEffect(() => {
    if (authToken) {
      loadData();
    }
  }, [authToken, loadData]);

  useEffect(() => {
    if (!chatTarget && (bookings[0] || rides[0])) {
      setChatTarget({ rideId: bookings[0]?.rideId || rides[0]?.id, bookingId: bookings[0]?.id || null });
    }
  }, [bookings, rides, chatTarget]);

  const fetchChatMessages = useCallback(async () => {
    if (!chatTarget?.rideId) {
      return;
    }

    setChatError('');
    setChatLoading(true);
    try {
      const query = chatTarget.bookingId ? `?bookingId=${chatTarget.bookingId}` : '';
      const payload = await apiFetch(`/rides/${chatTarget.rideId}/messages${query}`);
      setChatMessages(Array.isArray(payload) ? payload : []);
    } catch (error) {
      setChatError(error.message || 'Impossibile caricare i messaggi');
    } finally {
      setChatLoading(false);
    }
  }, [apiFetch, chatTarget]);

  useEffect(() => {
    if (activeTab !== 'chat' || !authToken || !chatTarget?.rideId) {
      return undefined;
    }

    fetchChatMessages();
    const interval = setInterval(fetchChatMessages, 10000);
    return () => clearInterval(interval);
  }, [activeTab, authToken, chatTarget, fetchChatMessages]);

  const handleAuthSuccess = async payload => {
    const token = payload?.token || payload?.accessToken;
    if (!token) {
      throw new Error('Token non ricevuto dal server.');
    }
    await storage.setItem('authToken', token);
    setAuthToken(token);
    if (payload?.refreshToken) {
      await storage.setItem('refreshToken', payload.refreshToken);
      setRefreshToken(payload.refreshToken);
    }
    if (payload?.user) {
      setUser(prev => ({ ...fallbackUser, ...prev, ...payload.user }));
    }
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

  const handleLogout = useCallback(async () => {
    await storage.removeItem('authToken');
    await storage.removeItem('refreshToken');
    setAuthToken(null);
    setRefreshToken(null);
    setBookings([]);
    setRides([]);
    setRewards({ balance: 0, status: 'Bronze', historyLink: 'Vedi Storico', items: [] });
    setChatMessages([]);
    setChatTarget(null);
    setUser(fallbackUser);
  }, []);

  // Funzione per diventare autista
  const handleVerifyProfile = async () => {
    setActionMessage('Verifica profilo in corso...');
    try {
      const response = await apiFetch('/auth/verify-mock', { method: 'POST' });
      
      // Aggiorniamo lo stato locale dell'utente con i nuovi dati dal server
      if (response.user) {
        setUser(prev => ({ ...prev, ...response.user }));
        Alert.alert("Successo", "Ora sei un Autista verificato!");
      }
      setActionMessage('');
    } catch (error) {
      Alert.alert("Errore", error.message);
      setActionMessage('');
    }
  };

  // Funzione per tornare passeggero (Debug)
  const handleResetProfile = async () => {
    setActionMessage('Reset profilo in corso...');
    try {
      const response = await apiFetch('/auth/reset-mock', { method: 'POST' });
      
      if (response.user) {
        setUser(prev => ({ ...prev, ...response.user }));
        Alert.alert("Debug", "Profilo resettato a Passeggero.");
      }
      setActionMessage('');
    } catch (error) {
      Alert.alert("Errore", error.message);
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

  // 1. Apre il form resetta i dati
  const handleProposeRide = () => {
    if (authToken && !isVerified) {
      setActionMessage('Completa la verifica del profilo per proporre una corsa.');
      return;
    }
    // Precompila con data di oggi
    const now = new Date();
    setNewRide({
      from: '',
      to: '',
      date: now.toISOString().split('T')[0], // YYYY-MM-DD
      time: now.toTimeString().slice(0, 5),  // HH:mm
      seats: '3',
      price: '5'
    });
    setModalVisible(true);
  };

  // 2. Invia i dati al backend
  const submitNewRide = async () => {
    setFormStatus({ loading: true, error: '', success: '' });

    try {
      // Costruiamo la data ISO combinando data e ora
      const isoDateTime = new Date(`${newRide.date}T${newRide.time}:00`).toISOString();

      await apiFetch('/rides', {
        method: 'POST',
        body: JSON.stringify({
          from: newRide.from,
          to: newRide.to,
          time: isoDateTime,
          seats: parseInt(newRide.seats),
          price: parseFloat(newRide.price),
          status: 'scheduled'
        })
      });

      setModalVisible(false);
      setActionMessage('Corsa pubblicata con successo!');
      loadData(); // Ricarica la lista viaggi
    } catch (error) {
      console.error("Errore creazione corsa:", error);
      setFormStatus({ loading: false, error: error.message, success: '' });
      Alert.alert("Errore", error.message);
    } finally {
      setFormStatus(prev => ({ ...prev, loading: false }));
    }
  };

  // --- NUOVA LOGICA: SELEZIONE E CONFERMA ---

  // 1. Scatta quando premi "Seleziona" nella lista
  const handleSelectRide = (ride) => {
    setSelectedRide(ride);
    setBookingModalVisible(true);
  };

  // 2. Scatta quando premi "Conferma e Paga" nel modale
  const handleConfirmPurchase = async () => {
    if (!selectedRide) return;
    
    // Chiude il modale subito per UX fluida
    setBookingModalVisible(false);
    
    // Usa la funzione esistente per chiamare il server
    const rideId = selectedRide._id || selectedRide.id; 
    await handleBookRide(rideId); 
    
    setSelectedRide(null);
    // Alert opzionale, handleBookRide gestisce già i messaggi di stato
    // Alert.alert("Acquisto Completato", "Buon viaggio!"); 
  };

  const handleBookRide = async rideId => {
    if (authToken && !isVerified) {
      setActionMessage('Completa la verifica del profilo per prenotare un passaggio.');
      return;
    }
    const targetRideId = rideId || rides[0]?.id;
    if (!targetRideId) {
      setActionMessage('Nessun viaggio disponibile da prenotare.');
      return;
    }
    setActionMessage('Invio prenotazione...');
    try {
      await apiFetch(`/rides/${targetRideId}/book`, {
        method: 'POST',
        body: JSON.stringify({ seats: 1 })
      });
      setActionMessage('Richiesta di prenotazione inviata.');
      loadData();
    } catch (error) {
      setActionMessage(`Errore prenotazione: ${error.message}`);
    }
  };

  // 1. FUNZIONE DI RICERCA (GET)
  const handleSearchRides = async () => {
    setFormStatus({ loading: true, error: '', success: '' });
    setSearchHasRun(true); // Indichiamo che la ricerca è stata fatta
    setSearchResults([]);  // Puliamo i risultati vecchi

    try {
      // Costruiamo la Query String
      const params = new URLSearchParams();
      if (formState.from) params.append('from', formState.from);
      if (formState.to) params.append('to', formState.to);
      if (formState.date) params.append('date', formState.date); // Assicurati che il formato sia YYYY-MM-DD

      // Chiamata al Backend (GET /rides?from=...&to=...)
      const response = await apiFetch(`/rides?${params.toString()}`);
      
      // Se il backend risponde { rides: [...] } o direttamente [...]
      const results = Array.isArray(response) ? response : (response.rides || []);
      
      // Normalizziamo i dati per la UI
      const normalized = results.map(normalizeRide);
      setSearchResults(normalized);
      
      setFormStatus({ loading: false, error: '', success: '' });
    } catch (error) {
      setFormStatus({ loading: false, error: "Errore durante la ricerca", success: '' });
      console.error(error);
    }
  };

  // 2. FUNZIONE NOTIFICA (POST)
  const handleRequestNotification = async () => {
    if (authToken && !isVerified) {
       Alert.alert("Attenzione", "Verifica il profilo per attivare le notifiche.");
       return;
    }
    
    try {
      await apiFetch('/rides/request-notification', {
        method: 'POST',
        body: JSON.stringify({
          from: formState.from,
          to: formState.to,
          date: formState.date
        })
      });
      Alert.alert("Fatto!", "Ti invieremo una notifica appena un autista pubblicherà questa tratta.");
    } catch (error) {
      Alert.alert("Errore", "Impossibile attivare la notifica al momento.");
    }
  };

  const handleSendChatMessage = async () => {
    if (!chatTarget?.rideId || !chatInput.trim()) {
      return;
    }

    if (authToken && !isVerified) {
      setChatError('Completa la verifica del profilo per usare la chat.');
      return;
    }

    setChatError('');
    try {
      const body = { text: chatInput.trim() };
      if (chatTarget.bookingId) {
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

  const isVerified = true;

  const limitedAccess = false;

  const weeklySummary = useMemo(() => {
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
  }, [bookings, rides]);

  const activeChatRide = useMemo(
    () => rides.find(ride => ride.id === chatTarget?.rideId),
    [rides, chatTarget]
  );

  const activeChatBooking = useMemo(
    () => bookings.find(booking => booking.id === chatTarget?.bookingId),
    [bookings, chatTarget]
  );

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
        loading={authLoading}
        error={authError}
      />
    );
  }

  const restrictedTabs = ['search', 'rewards', 'chat'];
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
            // Passiamo i risultati se la ricerca è stata fatta, altrimenti vuoto o suggeriti
            rides={searchHasRun ? searchResults : rides} 
            quickRoutes={rides.slice(0, 2)}
            formState={formState}
            onFormChange={(field, value) => setFormState(prev => ({ ...prev, [field]: value }))}
            
            onSearch={handleSearchRides}          // <--- Nuova funzione Cerca
            onRequestNotification={handleRequestNotification} // <--- Nuova funzione Notifica
            searchHasRun={searchHasRun}           // <--- Per sapere se mostrare "Nessun risultato"
            
            formStatus={formStatus}
            onSelectRide={handleSelectRide}       // La funzione del modale che abbiamo fatto prima
            limitedAccess={limitedAccess}
          />
        );
      case 'rewards':
        return <RewardsScreen rewards={rewards} />;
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
            routeLabel={activeChatRide ? `${activeChatRide.from} → ${activeChatRide.to}` : 'Chat corsa'}
            bookingStatus={activeChatBooking ? getStatusProps(activeChatBooking.status) : null}
            availableBookings={bookings}
            onChangeTarget={setChatTarget}
            activeBookingId={chatTarget?.bookingId}
            activeRideId={chatTarget?.rideId}
            user={user}
          />
        );
      case 'profile':
        return (
          <ProfileScreen
            user={user}
            onLogout={handleLogout}
            onVerify={handleVerifyProfile}
            onReset={handleResetProfile}
            limitedAccess={limitedAccess}
          />
        );
      default:
        return (
          <HomeScreen
            user={user}
            weeklySummary={weeklySummary}
            nextTrips={rides}
            rideRequests={bookings}
            onProposeRide={handleProposeRide}
            onBookRide={() => handleBookRide()}
            dataLoading={dataLoading}
            dataError={dataError}
            actionMessage={actionMessage}
            limitedAccess={limitedAccess}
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
        <TouchableOpacity style={styles.menuButton}>
          <Text style={styles.menuIcon}>☰</Text>
        </TouchableOpacity>
      </View>

      {renderScreen()}

      <View style={styles.tabBar}>
        {tabs.map(tab => {
          const isRestricted = limitedAccess && restrictedTabs.includes(tab.id);
          return (
            <TouchableOpacity
              key={tab.id}
              style={styles.tab}
              onPress={() => (isRestricted ? setActiveTab('profile') : setActiveTab(tab.id))}
              disabled={isRestricted}
            >
              <Text
                style={[
                  styles.tabIcon,
                  activeTab === tab.id && styles.tabIconActive,
                  isRestricted && styles.tabIconDisabled
                ]}
              >
                {tab.icon}
              </Text>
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
              onChangeText={(t) => setNewRide({ ...newRide, from: t })}
            />

            <Text style={styles.label}>A</Text>
            <TextInput
              style={styles.inputField}
              placeholder="Destinazione (es. Povo)"
              value={newRide.to}
              onChangeText={(t) => setNewRide({ ...newRide, to: t })}
            />

            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>Data (YYYY-MM-DD)</Text>
                <TextInput
                  style={styles.inputField}
                  value={newRide.date}
                  onChangeText={(t) => setNewRide({ ...newRide, date: t })}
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
                <Text style={styles.label}>Posti</Text>
                <TextInput
                  style={styles.inputField}
                  keyboardType="numeric"
                  value={newRide.seats}
                  onChangeText={(t) => setNewRide({ ...newRide, seats: t })}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.label}>Prezzo (€)</Text>
                <TextInput
                  style={styles.inputField}
                  keyboardType="numeric"
                  value={newRide.price}
                  onChangeText={(t) => setNewRide({ ...newRide, price: t })}
                />
              </View>
            </View>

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
            <Text style={styles.modalTitle}>Riepilogo Ordine</Text>
            
            {selectedRide && (
              <View style={{marginBottom: 20}}>
                <View style={{backgroundColor: '#f8fafc', padding: 15, borderRadius: 10}}>
                  <Text style={{fontSize: 18, fontWeight: 'bold', color: '#0f172a', marginBottom: 5}}>
                    {selectedRide.from} <Text style={{color:'#94a3b8'}}>➜</Text> {selectedRide.to}
                  </Text>
                  <Text style={{color: '#64748b'}}>
                    Orario: {selectedRide.time || 'Orario non disp.'}
                  </Text>
                   <Text style={{color: '#64748b'}}>
                    Durata: {selectedRide.duration || '--'}
                  </Text>
                </View>
                
                <View style={{height: 1, backgroundColor: '#e2e8f0', marginVertical: 20}} />
                
                <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'}}>
                  <Text style={{fontWeight: 'bold', fontSize: 16, color: '#334155'}}>Totale da pagare</Text>
                  <Text style={{fontWeight: 'bold', fontSize: 24, color: '#0a8f4b'}}>
                    {selectedRide.price}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.modalActions}>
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
                <Text style={styles.btnTextPrimary}>Conferma e Paga</Text>
              </TouchableOpacity>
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
  nextTrips,
  rideRequests,
  onProposeRide,
  onBookRide,
  dataLoading,
  dataError,
  actionMessage,
  limitedAccess,
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={styles.greeting}>{user.greeting}</Text>
        <Text style={styles.primarySubtitle}>Pronto per il tuo prossimo viaggio sostenibile?</Text>
        <View style={styles.statsRow}>
          <Stat label="CO₂ Risparmiata" value={`${user.stats.co2SavedKg} kg`} />
          <Stat label="Punti TrentinGO" value={user.stats.travelPoints} />
          <Stat label="Livello" value={user.stats.level} />
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onProposeRide}>
            <Text style={[styles.ctaText, styles.ctaTextDark]}>Proponi corsa</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctaButton} onPress={onBookRide}>
            <Text style={styles.ctaText}>Prenota passaggio</Text>
          </TouchableOpacity>
        </View>
        {actionMessage ? <Text style={styles.infoText}>{actionMessage}</Text> : null}
      </View>

      {limitedAccess ? (
        <VerificationBanner />
      ) : null}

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

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Prossimi Viaggi</Text>
          <Text style={styles.link}>Vedi tutti</Text>
        </View>
        {nextTrips.length === 0 && <Text style={styles.subtleText}>Nessuna corsa caricata.</Text>}
        {nextTrips.map(trip => (
          <View key={trip.id} style={styles.tripCard}>
            <View style={styles.tripTime}>
              <Text style={styles.tripTimeText}>{trip.time || '—'}</Text>
              <Text style={styles.subtleText}>{trip.duration || 'Durata da definire'}</Text>
            </View>
            <View style={styles.tripDetails}>
              <Text style={styles.tripRoute}>{trip.from}</Text>
              <Text style={styles.subtleText}>→ {trip.to}</Text>
              <Text style={styles.subtleText}>
                {trip.driver ? `${trip.driver} · ⭐️ ${trip.rating ?? '—'}` : 'Autista da assegnare'}
              </Text>
            </View>
            <View style={styles.tripMeta}>
              <Text style={styles.price}>{trip.price ?? '—'}</Text>
              {trip.seatsLeft ? <Text style={styles.badge}>{trip.seatsLeft} posti liberi</Text> : null}
              <TouchableOpacity style={[styles.ctaButton, styles.smallButton]} onPress={() => onBookRide(trip.id)}>
                <Text style={styles.ctaText}>Prenota</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Le tue richieste</Text>
          <Text style={styles.subtleText}>Stato aggiornato in tempo reale</Text>
        </View>
        {rideRequests.length === 0 && <Text style={styles.subtleText}>Nessuna richiesta presente.</Text>}
        {rideRequests.map(request => {
          const statusProps = getStatusProps(request.status);

          return (
            <View key={request.id} style={styles.requestCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryLabel}>{request.label || `${request.from} → ${request.to}`}</Text>
                <Text style={styles.subtleText}>{request.date || request.day} · {request.time || request.hour}</Text>
                <Text style={styles.subtleText}>Pickup: {request.pickup || request.meetingPoint || 'Da definire'}</Text>
              </View>
              <View style={styles.requestMeta}>
                <Text style={statusProps.style}>{statusProps.label}</Text>
                {request.price ? <Text style={styles.price}>{request.price}</Text> : null}
                <Text style={styles.subtleText}>{request.driver ? `Autista: ${request.driver}` : 'In cerca di autista'}</Text>
              </View>
            </View>
          );
        })}
        {dataLoading ? <ActivityIndicator style={{ marginTop: 8 }} color="#0a8f4b" /> : null}
        {dataError ? <Text style={styles.errorText}>{dataError}</Text> : null}
      </View>
    </ScrollView>
  );
}

function SearchScreen({
  rides,
  quickRoutes,
  formState,
  onFormChange,
  onSearch,             // <--- Nuova prop
  onRequestNotification,// <--- Nuova prop
  searchHasRun,         // <--- Nuova prop
  formStatus,
  onSelectRide,
  limitedAccess,
}) {
  const [notifyEnabled, setNotifyEnabled] = useState(false);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {limitedAccess ? <VerificationBanner /> : null}

      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>Cerca un passaggio</Text>
        <Text style={styles.subtleLight}>Inserisci partenza e destinazione per trovare un autista.</Text>
        
        {/* INPUT PARTENZA */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Partenza</Text>
          <TextInput
            value={formState.from}
            onChangeText={text => onFormChange('from', text)}
            placeholder="Trento Centro"
            placeholderTextColor="#0f172a"
            style={styles.inputField}
          />
        </View>

        {/* INPUT DESTINAZIONE */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Destinazione</Text>
          <TextInput
            value={formState.to}
            onChangeText={text => onFormChange('to', text)}
            placeholder="Povo - Polo Ferrari"
            placeholderTextColor="#0f172a"
            style={styles.inputField}
          />
        </View>

        {/* INPUT DATA E ORA */}
        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Data (YYYY-MM-DD)</Text>
            <TextInput
              value={formState.date}
              onChangeText={text => onFormChange('date', text)}
              placeholder="2024-06-01"
              placeholderTextColor="#0f172a"
              style={styles.inputField}
            />
          </View>
        </View>

        {/* TASTO CERCA */}
        <TouchableOpacity 
          style={[styles.ctaButton, styles.fullWidthButton]} 
          onPress={onSearch} // <--- Chiama la ricerca, non la prenotazione
          disabled={formStatus.loading}
        >
          {formStatus.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Cerca corse</Text>}
        </TouchableOpacity>
      </View>

      {/* RISULTATI */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
            {searchHasRun ? "Risultati Ricerca" : "Viaggi Suggeriti"}
        </Text>

        {/* CASO 1: Ricerca fatta ma NESSUN risultato -> Mostra Notifica */}
        {searchHasRun && rides.length === 0 ? (
          <View style={{padding: 10, alignItems:'center'}}>
            <Text style={{color:'#64748b', marginBottom: 15, textAlign:'center'}}>
              Nessuna corsa trovata per questa tratta.
            </Text>
            
            {/* BLOCCO NOTIFICAMI */}
            <View style={{
                flexDirection:'row', 
                alignItems:'center', 
                backgroundColor:'#f0fdf4', 
                padding:15, 
                borderRadius:12, 
                width:'100%',
                justifyContent:'space-between',
                borderWidth: 1,
                borderColor: '#bbf7d0'
            }}>
                <View style={{flex:1, marginRight:10}}>
                    <Text style={{fontWeight:'bold', color:'#0a8f4b', fontSize:16}}>Avvisami quando disponibile</Text>
                    <Text style={{color:'#15803d', fontSize:12}}>Ricevi una notifica appena un autista pubblica questo viaggio.</Text>
                </View>
                <Switch
                    trackColor={{ false: "#767577", true: "#0a8f4b" }}
                    thumbColor={notifyEnabled ? "#ffffff" : "#f4f3f4"}
                    onValueChange={(val) => {
                        setNotifyEnabled(val);
                        if(val) onRequestNotification(); // CHIAMA BACKEND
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
                  <Text style={styles.subtleText}>{trip.driver || 'Autista'}</Text>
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

function RewardsScreen({ rewards }) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>Il tuo saldo</Text>
        <Text style={styles.rewardBalance}>{rewards.balance} pt</Text>
        <Text style={styles.badge}>Livello {rewards.status}</Text>
        <Text style={styles.link}>{rewards.historyLink}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Premi Disponibili</Text>
        {rewards.items.map(item => (
          <View key={item.id} style={styles.rewardCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rewardTitle}>{item.title}</Text>
              <Text style={styles.subtleText}>{item.description}</Text>
              <Text style={styles.badge}>{item.category} · {item.tier}</Text>
            </View>
            <TouchableOpacity style={styles.ctaButton}>
              <Text style={styles.ctaText}>Riscatta ({item.cost})</Text>
            </TouchableOpacity>
          </View>
        ))}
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
  bookingStatus,
  availableBookings = [],
  onChangeTarget,
  activeBookingId,
  activeRideId,
  user
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>{routeLabel}</Text>
          {bookingStatus ? <Text style={bookingStatus.style}>{bookingStatus.label}</Text> : null}
        </View>

        {availableBookings?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            {availableBookings.map(booking => {
              const isActive = booking.id === activeBookingId || booking.rideId === activeRideId;
              const statusProps = getStatusProps(booking.status);
              return (
                <TouchableOpacity
                  key={booking.id}
                  style={[styles.bookingPill, isActive ? styles.bookingPillActive : null]}
                  onPress={() => onChangeTarget({ rideId: booking.rideId, bookingId: booking.id })}
                >
                  <Text style={styles.pillTitle}>{`${booking.from} → ${booking.to}`}</Text>
                  <Text style={styles.subtleText}>{booking.date} · {booking.time}</Text>
                  <Text style={statusProps.style}>{statusProps.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        {loading ? <ActivityIndicator color="#0a8f4b" style={{ marginVertical: 8 }} /> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {messages.length === 0 && !loading ? <Text style={styles.subtleText}>Nessun messaggio. Invia il primo!</Text> : null}

        {messages.map(msg => {
          const author = msg.sender?.name || msg.author || msg.sender?.email || 'Utente';
          const isSelf = user?._id && (msg.sender?._id === user._id || msg.sender === user._id);
          return (
            <View
              key={msg._id || msg.id}
              style={[styles.messageBubble, isSelf ? styles.messageSelf : styles.messageOther]}
            >
              <Text style={styles.messageAuthor}>{author}</Text>
              <Text style={styles.messageText}>{msg.text || msg.message}</Text>
              <Text style={styles.messageTime}>{formatTime(msg.timestamp || msg.createdAt || msg.time)}</Text>
            </View>
          );
        })}

        <View style={styles.messageInputRow}>
          <TextInput
            style={[styles.inputField, styles.messageInput]}
            placeholder="Scrivi un messaggio..."
            placeholderTextColor="#6b7280"
            value={inputValue}
            onChangeText={onChangeInput}
          />
          <TouchableOpacity
            style={[styles.ctaButton, styles.smallButton, !inputValue.trim() && styles.disabledButton]}
            onPress={onSend}
            disabled={!inputValue.trim()}
          >
            <Text style={styles.ctaText}>Invia</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.linkButton} onPress={onRefresh}>
          <Text style={styles.link}>Aggiorna chat</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

function ProfileScreen({
  user,
  onLogout,
  onVerify,
  onReset,
  limitedAccess,
}) {
  // Stile condizionale per il badge
  const isDriver = user.role === 'driver';
  const roleLabel = isDriver ? 'Driver' : 'Passeggero';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>{user.name}</Text>
        
        <Text style={styles.subtleText}>
          <Text style={{ fontWeight: 'bold', color: '#0f172a' }}>
            {roleLabel} {user.isVerified ? '✓' : ''}
          </Text> 
          {' '}· {user.location || 'Trento'}
        </Text>
        
        <View style={styles.profileStats}>
          <Stat label="Viaggi" value={user.stats?.trips || 0} />
          <Stat label="Rating" value={user.stats?.rating || '-'} />
          <Stat label="Livello" value={user.stats?.level || 'Bronze'} />
        </View>

        {/* --- ZONA DEBUG --- */}
        <View style={{ marginTop: 20, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.3)', paddingTop: 10 }}>
            <Text style={{color:'#e5f5ec', fontSize: 10, marginBottom: 5, fontWeight:'bold'}}>ZONA DEBUG</Text>
            
            {/* Se NON sei driver, mostra bottone per diventarlo */}
            {!isDriver && (
            <TouchableOpacity 
                style={[styles.ctaButton, { backgroundColor: '#fff', marginBottom: 10 }]} 
                onPress={onVerify}
            >
                <Text style={{ color: '#0a8f4b', fontWeight: 'bold', textAlign: 'center' }}>
                Diventa Driver (Verifica)
                </Text>
            </TouchableOpacity>
            )}

            {/* Se SEI driver, mostra bottone rosso per tornare passeggero */}
            {isDriver && (
            <TouchableOpacity 
                style={[styles.ctaButton, { backgroundColor: '#fee2e2' }]} 
                onPress={onReset}
            >
                <Text style={{ color: '#b91c1c', fontWeight: 'bold', textAlign: 'center' }}>
                Torna Passeggero (Reset)
                </Text>
            </TouchableOpacity>
            )}
        </View>
      </View>

      {limitedAccess ? (
        <VerificationBanner />
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Preferenze di viaggio</Text>
        <View style={styles.filterRow}>
          {user.preferences && user.preferences.map(pref => (
            <View key={pref} style={styles.chip}>
              <Text style={styles.chipText}>{pref}</Text>
            </View>
          ))}
          {(!user.preferences || user.preferences.length === 0) && (
            <Text style={styles.subtleText}>Nessuna preferenza impostata.</Text>
          )}
        </View>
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
    </ScrollView>
  );
}

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.subtleText}>{label}</Text>
    </View>
  );
}

function AuthScreen({ onOAuthLogin, loading, error }) {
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
        <Text style={styles.helperText}>Verrai reindirizzato al provider scelto per completare l'accesso.</Text>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </SafeAreaView>
  );
}

function VerificationBanner() {
  return (
    <View style={styles.noticeCard}>
      <Text style={styles.sectionTitle}>Verifica necessaria</Text>
      <Text style={styles.subtleText}>Nessuna verifica aggiuntiva richiesta al momento.</Text>
    </View>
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
        <VerificationBanner />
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
  subtleText: { color: '#6b7280', fontSize: 13 },
  subtleLight: { color: '#e5f5ec', fontSize: 13 },
  warningText: { color: '#fef9c3', marginTop: 8, fontWeight: '700' },
  menuButton: { padding: 8 },
  menuIcon: { fontSize: 20 },
  container: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 100 },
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
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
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
  badgeDanger: { backgroundColor: '#fef2f2', color: '#b91c1c' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { backgroundColor: '#e5e7eb', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { color: '#111827', fontWeight: '600' },
  rewardBalance: { fontSize: 36, fontWeight: '800', color: '#fff', marginBottom: 8 },
  rewardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#edf2f7',
    gap: 12
  },
  rewardTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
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
  smallButton: { marginTop: 6, alignSelf: 'flex-start', paddingVertical: 8 },
  ctaSecondary: { backgroundColor: '#e5f5ec' },
  ctaTextDark: { color: '#0a8f4b' },
  fullWidthButton: { marginTop: 6, alignSelf: 'stretch', alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '700' },
  disabledButton: { opacity: 0.6 },
  noticeCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#fde68a'
  },
  noticeBox: {
    marginTop: 12,
    backgroundColor: '#fffbeb',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#fde68a'
  },
  noticeTitle: { fontSize: 14, fontWeight: '700', color: '#92400e', marginBottom: 4 },
  noticeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  messageBubble: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 10
  },
  messageSelf: { backgroundColor: '#e0f2fe', alignSelf: 'flex-end', maxWidth: '85%' },
  messageOther: { backgroundColor: '#f3f4f6', alignSelf: 'flex-start', maxWidth: '85%' },
  messageAuthor: { fontWeight: '700', marginBottom: 4, color: '#111827' },
  messageText: { color: '#111827', marginBottom: 6 },
  messageTime: { color: '#6b7280', fontSize: 12, textAlign: 'right' },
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
  formGroup: { marginTop: 10 },
  formLabel: { color: '#e5f5ec', fontWeight: '700', marginBottom: 4 },
  formLabelDark: { color: '#0f172a', fontWeight: '700', marginBottom: 4 },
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
  inlineInputs: { flexDirection: 'row', gap: 10 },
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
