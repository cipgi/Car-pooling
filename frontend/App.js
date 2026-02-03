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
  Platform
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
  messages as mockChatMessages
} from './src/data/mockData';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000';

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
  const [useMockData, setUseMockData] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [registrationState, setRegistrationState] = useState({
    loading: false,
    error: '',
    success: '',
    pendingEmail: false,
    email: ''
  });
  const [registerForm, setRegisterForm] = useState({ email: '', password: '', acceptTerms: false });
  const [verificationState, setVerificationState] = useState({ loading: false, error: '', success: '' });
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

    if (useMockData) {
      const normalizedRides = mockNextTrips.map(normalizeRide);
      const normalizedBookings = mockRideRequests.map(normalizeBooking);

      setUser({ ...fallbackUser, ...mockUser });
      setRides(normalizedRides);
      setBookings(normalizedBookings);
      setRewards(mockRewards);
      setChatMessages(mockChatMessages);

      const firstBooking = normalizedBookings[0];
      const firstRide = normalizedRides[0];
      if (!chatTarget && (firstBooking?.rideId || firstRide?.id)) {
        setChatTarget({ rideId: firstBooking?.rideId || firstRide?.id, bookingId: firstBooking?.id || null });
      }

      setDataLoading(false);
      return;
    }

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
      if (profileResult.value.user.email) {
        setRegistrationState(prev => ({ ...prev, email: profileResult.value.user.email }));
      }
    }

    const firstBooking = normalizedBookings[0];
    const firstRide = normalizedRides[0];

    if (!chatTarget && (firstBooking?.rideId || firstRide?.id)) {
      setChatTarget({ rideId: firstBooking?.rideId || firstRide?.id, bookingId: firstBooking?.id || null });
    }

    setDataLoading(false);
  }, [apiFetch, chatTarget, useMockData]);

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

    if (useMockData) {
      setChatMessages(mockChatMessages);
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
  }, [apiFetch, chatTarget, useMockData]);

  useEffect(() => {
    if (useMockData || activeTab !== 'chat' || !authToken || !chatTarget?.rideId) {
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
      if (payload.user.email) {
        setRegistrationState(prev => ({ ...prev, email: payload.user.email }));
      }
    }
    setRegistrationState(prev => ({ ...prev, pendingEmail: false, error: '', success: '' }));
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
    let shouldUseMock = false;
    try {
      const health = await apiFetch('/health', {}, { skipAuth: true });
      shouldUseMock = Boolean(health?.mock);
    } catch (error) {
      shouldUseMock = false;
    }

    try {
      if (shouldUseMock) {
        const payload = await apiFetch(
          `/auth/mock/${resolvedProvider}`,
          {
            method: 'POST',
            body: JSON.stringify({ role: 'passenger' })
          },
          { skipAuth: true }
        );
        await handleAuthSuccess(payload);
        return;
      }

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

  const validateRegistration = useCallback(form => {
    const errors = [];
    if (!form.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      errors.push('Inserisci una email valida.');
    }
    if (!form.password || form.password.length < 8) {
      errors.push('La password deve avere almeno 8 caratteri.');
    }
    if (!form.acceptTerms) {
      errors.push('Devi accettare termini e condizioni.');
    }
    return errors;
  }, []);

  const handleRegister = async () => {
    const errors = validateRegistration(registerForm);
    if (errors.length) {
      setRegistrationState({ loading: false, error: errors[0], success: '', pendingEmail: false, email: registerForm.email });
      return;
    }

    setRegistrationState({ loading: true, error: '', success: '', pendingEmail: false, email: registerForm.email });
    try {
      const payload = await apiFetch(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({ email: registerForm.email, password: registerForm.password })
        },
        { skipAuth: true }
      );

      if (payload?.accessToken || payload?.token) {
        await handleAuthSuccess(payload);
        return;
      }

      if (payload?.requiresEmailConfirmation || payload?.emailConfirmationRequired) {
        setRegistrationState({
          loading: false,
          error: '',
          success: 'Registrazione completata. Controlla la tua email.',
          pendingEmail: true,
          email: registerForm.email
        });
        return;
      }

      setRegistrationState({
        loading: false,
        error: '',
        success: payload?.message || 'Registrazione completata con successo.',
        pendingEmail: false,
        email: registerForm.email
      });
    } catch (error) {
      setRegistrationState({
        loading: false,
        error: error.message || 'Registrazione non riuscita',
        success: '',
        pendingEmail: false,
        email: registerForm.email
      });
    }
  };

  const handleResendConfirmation = async () => {
    if (!registrationState.email) {
      setRegistrationState(prev => ({ ...prev, error: 'Inserisci una email valida per il reinvio.' }));
      return;
    }
    setRegistrationState(prev => ({ ...prev, loading: true, error: '', success: '' }));
    try {
      const payload = await apiFetch(
        '/auth/resend-confirmation',
        {
          method: 'POST',
          body: JSON.stringify({ email: registrationState.email })
        },
        { skipAuth: true }
      );
      setRegistrationState(prev => ({
        ...prev,
        loading: false,
        success: payload?.message || 'Link di conferma inviato. Controlla la tua email.',
        error: ''
      }));
    } catch (error) {
      setRegistrationState(prev => ({
        ...prev,
        loading: false,
        error: error.message || 'Impossibile inviare il link.',
        success: ''
      }));
    }
  };

  const handleVerification = async provider => {
    setVerificationState({ loading: true, error: '', success: '' });
    const redirectUri = AuthSession.makeRedirectUri({ useProxy: true });
    const authUrl = `${API_BASE}/auth/verify/${provider}?redirectUri=${encodeURIComponent(redirectUri)}`;
    try {
      const result = await startAuthSession(authUrl);
      if (result.type === 'success') {
        if (result.params?.error) {
          throw new Error(result.params.error);
        }
        const verificationPayload = result.params?.status
          ? result.params
          : await apiFetch(
              `/auth/verify/${provider}/exchange`,
              {
                method: 'POST',
                body: JSON.stringify({ code: result.params?.code, redirectUri })
              },
              { skipAuth: true }
            );
        if (verificationPayload?.user) {
          setUser(prev => ({ ...fallbackUser, ...prev, ...verificationPayload.user }));
        }
        setVerificationState({
          loading: false,
          error: '',
          success: verificationPayload?.message || 'Verifica completata.'
        });
        return;
      }
      if (result.type === 'dismiss' || result.type === 'cancel') {
        throw new Error('Verifica annullata.');
      }
    } catch (error) {
      setVerificationState({ loading: false, error: error.message || 'Verifica non riuscita.', success: '' });
    }
  };

  const handleDemoLogin = async () => {
    setUseMockData(true);
    setAuthToken('demo-mock-token');
    setRefreshToken(null);
    setUser({ ...fallbackUser, ...mockUser });
    setRewards(mockRewards);
    setBookings(mockRideRequests.map(normalizeBooking));
    setRides(mockNextTrips.map(normalizeRide));
    setChatMessages(mockChatMessages);
    setActiveTab('home');
  };

  const handleLogout = useCallback(async () => {
    await storage.removeItem('authToken');
    await storage.removeItem('refreshToken');
    setAuthToken(null);
    setRefreshToken(null);
    setUseMockData(false);
    setBookings([]);
    setRides([]);
    setRewards({ balance: 0, status: 'Bronze', historyLink: 'Vedi Storico', items: [] });
    setChatMessages([]);
    setChatTarget(null);
    setUser(fallbackUser);
    setRegistrationState({ loading: false, error: '', success: '', pendingEmail: false, email: '' });
    setVerificationState({ loading: false, error: '', success: '' });
  }, []);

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

  const handleProposeRide = async () => {
    if (authToken && !isVerified && !useMockData) {
      setActionMessage('Completa la verifica del profilo per proporre una corsa.');
      return;
    }
    if (useMockData) {
      const newRide = normalizeRide({
        id: `mock-ride-${rides.length + 1}`,
        from: 'Trento Centro',
        to: 'Povo - Polo Ferrari',
        seats: 3,
        time: new Date().toISOString(),
        duration: '45m',
        driver: 'Autista disponibile',
        rating: 4.9,
        price: '€2.50'
      });
      setRides(prev => [newRide, ...prev]);
      setActionMessage('Corsa proposta (demo).');
      return;
    }

    setActionMessage('Invio proposta di corsa...');
    try {
      await apiFetch('/rides', {
        method: 'POST',
        body: JSON.stringify({
          from: 'Trento Centro',
          to: 'Povo - Polo Ferrari',
          seats: 3,
          time: new Date().toISOString()
        })
      });
      setActionMessage('Corsa proposta con successo.');
      loadData();
    } catch (error) {
      setActionMessage(`Errore: ${error.message}`);
    }
  };

  const handleBookRide = async rideId => {
    if (authToken && !isVerified && !useMockData) {
      setActionMessage('Completa la verifica del profilo per prenotare un passaggio.');
      return;
    }
    if (useMockData) {
      const targetRide = rides.find(ride => ride.id === rideId) || rides[0];
      if (!targetRide) {
        setActionMessage('Nessun viaggio disponibile da prenotare.');
        return;
      }
      setBookings(prev => [
        normalizeBooking({
          id: `booking-${Date.now()}`,
          rideId: targetRide.id,
          from: targetRide.from,
          to: targetRide.to,
          time: new Date().toISOString(),
          status: 'confirmed',
          driver: targetRide.driver,
          price: targetRide.price
        }),
        ...prev
      ]);
      setActionMessage('Richiesta di prenotazione inviata (demo).');
      setChatTarget(prev => prev || { rideId: targetRide.id, bookingId: null });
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

  const handleSubmitRequest = async () => {
    if (authToken && !isVerified && !useMockData) {
      setFormStatus({ loading: false, error: 'Completa la verifica del profilo per inviare richieste.', success: '' });
      return;
    }
    setFormStatus({ loading: true, error: '', success: '' });
    try {
      const matchedRide = rides.find(ride => {
        const fromMatch = formState.from ? ride.from?.toLowerCase().includes(formState.from.toLowerCase()) : true;
        const toMatch = formState.to ? ride.to?.toLowerCase().includes(formState.to.toLowerCase()) : true;
        return fromMatch && toMatch;
      });

      const rideToBook = matchedRide || rides[0];

      if (!rideToBook) {
        setFormStatus({ loading: false, error: 'Nessuna corsa disponibile per questi criteri.', success: '' });
        return;
      }

      if (useMockData) {
        setFormStatus({ loading: false, error: '', success: 'Richiesta inviata (demo).' });
        setChatTarget(prev => prev || { rideId: rideToBook.id, bookingId: null });
        return;
      }

      await apiFetch(`/rides/${rideToBook.id}/book`, {
        method: 'POST',
        body: JSON.stringify({
          seats: Number(formState.seats) || 1
        })
      });

      setFormStatus({ loading: false, error: '', success: 'Richiesta inviata agli autisti disponibili.' });
      setChatTarget(prev => prev || { rideId: rideToBook.id, bookingId: null });
      loadData();
    } catch (error) {
      setFormStatus({ loading: false, error: error.message || 'Errore durante l’invio', success: '' });
    }
  };

  const handleSendChatMessage = async () => {
    if (!chatTarget?.rideId || !chatInput.trim()) {
      return;
    }

    if (authToken && !isVerified && !useMockData) {
      setChatError('Completa la verifica del profilo per usare la chat.');
      return;
    }

    setChatError('');
    if (useMockData) {
      setChatMessages(prev => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          author: user.name,
          message: chatInput.trim(),
          time: new Date().toISOString(),
          sender: { _id: user._id || 'demo-user', name: user.name }
        }
      ]);
      setChatInput('');
      return;
    }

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

  const isVerified = useMemo(() => {
    if (useMockData) {
      return true;
    }
    return Boolean(
      user?.isVerified ||
      user?.verified ||
      user?.emailVerified ||
      user?.verification?.email ||
      user?.verification?.status === 'verified'
    );
  }, [useMockData, user]);

  const limitedAccess = Boolean(authToken && !isVerified);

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
        onRegister={handleRegister}
        onResendConfirmation={handleResendConfirmation}
        loading={authLoading}
        error={authError}
        registrationState={registrationState}
        registerForm={registerForm}
        onRegisterFormChange={(field, value) => setRegisterForm(prev => ({ ...prev, [field]: value }))}
      />
    );
  }

  const restrictedTabs = ['search', 'rewards', 'chat'];
  const renderScreen = () => {
    if (limitedAccess && restrictedTabs.includes(activeTab)) {
      return (
        <RestrictedScreen
          onGoProfile={() => setActiveTab('profile')}
          onVerifyEmail={handleResendConfirmation}
          onStartVerification={handleVerification}
          verificationState={verificationState}
          registrationState={registrationState}
        />
      );
    }
    switch (activeTab) {
      case 'search':
        return (
          <SearchScreen
            rides={rides}
            quickRoutes={rides.slice(0, 2)}
            formState={formState}
            onFormChange={(field, value) => setFormState(prev => ({ ...prev, [field]: value }))}
            onSubmitRequest={handleSubmitRequest}
            formStatus={formStatus}
            onBookRide={handleBookRide}
            dataLoading={dataLoading}
            dataError={dataError}
            limitedAccess={limitedAccess}
            registrationState={registrationState}
            verificationState={verificationState}
            onVerifyEmail={handleResendConfirmation}
            onStartVerification={handleVerification}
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
            limitedAccess={limitedAccess}
            onStartVerification={handleVerification}
            verificationState={verificationState}
            registrationState={registrationState}
            onVerifyEmail={handleResendConfirmation}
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
            onStartVerification={handleVerification}
            verificationState={verificationState}
            registrationState={registrationState}
            onVerifyEmail={handleResendConfirmation}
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
  onStartVerification,
  verificationState,
  registrationState,
  onVerifyEmail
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
        <VerificationBanner
          onStartVerification={onStartVerification}
          verificationState={verificationState}
          registrationState={registrationState}
          onVerifyEmail={onVerifyEmail}
        />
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
  onSubmitRequest,
  formStatus,
  onBookRide,
  dataLoading,
  dataError,
  limitedAccess,
  onStartVerification,
  verificationState,
  registrationState,
  onVerifyEmail
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {limitedAccess ? (
        <VerificationBanner
          onStartVerification={onStartVerification}
          verificationState={verificationState}
          registrationState={registrationState}
          onVerifyEmail={onVerifyEmail}
        />
      ) : null}
      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>Prenota un passaggio</Text>
        <Text style={styles.subtleLight}>Completa i dettagli e invia la richiesta agli autisti disponibili.</Text>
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
        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Data</Text>
            <TextInput
              value={formState.date}
              onChangeText={text => onFormChange('date', text)}
              placeholder="Oggi"
              placeholderTextColor="#0f172a"
              style={styles.inputField}
            />
          </View>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Orario</Text>
            <TextInput
              value={formState.time}
              onChangeText={text => onFormChange('time', text)}
              placeholder="14:00"
              placeholderTextColor="#0f172a"
              style={styles.inputField}
            />
          </View>
        </View>
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Posti richiesti</Text>
          <TextInput
            value={formState.seats}
            onChangeText={text => onFormChange('seats', text)}
            placeholder="1 passeggero"
            placeholderTextColor="#0f172a"
            keyboardType="numeric"
            style={styles.inputField}
          />
        </View>
        <TouchableOpacity style={[styles.ctaButton, styles.fullWidthButton]} onPress={onSubmitRequest} disabled={formStatus.loading}>
          {formStatus.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Invia richiesta</Text>}
        </TouchableOpacity>
        {formStatus.error ? <Text style={styles.errorText}>{formStatus.error}</Text> : null}
        {formStatus.success ? <Text style={styles.successText}>{formStatus.success}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Suggerimenti rapidi</Text>
        <View style={styles.filterRow}>
          {quickRoutes.map(route => (
            <View key={route.id} style={styles.quickRoute}>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryLabel}>{route.from}</Text>
                <Text style={styles.subtleText}>→ {route.to}</Text>
              </View>
              <View style={styles.routeMeta}>
                <Text style={styles.badge}>{route.eta || route.time || 'Tempo stimato'}</Text>
                <Text style={styles.subtleText}>{route.seatsLeft ?? route.seats ?? 0} posti</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Viaggi disponibili</Text>
        <View style={styles.filterRow}>
          {['Tutti', 'Oggi', 'Domani', 'Solo Autisti 4.8+'].map(filter => (
            <View key={filter} style={styles.chip}>
              <Text style={styles.chipText}>{filter}</Text>
            </View>
          ))}
        </View>
        {dataLoading ? <ActivityIndicator color="#0a8f4b" /> : null}
        {dataError ? <Text style={styles.errorText}>{dataError}</Text> : null}
        {rides.length === 0 && !dataLoading && <Text style={styles.subtleText}>Nessuna corsa disponibile.</Text>}
        {rides.map(trip => (
          <View key={trip.id} style={styles.tripCard}>
            <View style={styles.tripTime}>
              <Text style={styles.tripTimeText}>{trip.time || trip.departureTime || '—'}</Text>
              <Text style={styles.subtleText}>{trip.duration || 'Durata da definire'}</Text>
            </View>
            <View style={styles.tripDetails}>
              <Text style={styles.tripRoute}>{trip.from}</Text>
              <Text style={styles.subtleText}>→ {trip.to}</Text>
              <Text style={styles.subtleText}>{trip.driver ? `${trip.driver} · ⭐️ ${trip.rating ?? '—'}` : 'Autista in ricerca'}</Text>
            </View>
            <View style={styles.tripMeta}>
              <Text style={styles.price}>{trip.price ?? '—'}</Text>
              <Text style={styles.badge}>{trip.seatsLeft ?? trip.availableSeats ?? 0} posti liberi</Text>
              <TouchableOpacity style={[styles.ctaButton, styles.smallButton]} onPress={() => onBookRide(trip.id)}>
                <Text style={styles.ctaText}>Prenota</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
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
  limitedAccess,
  onStartVerification,
  verificationState,
  registrationState,
  onVerifyEmail
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>{user.name}</Text>
        <Text style={styles.subtleText}>{user.role} · {user.location}</Text>
        <View style={styles.profileStats}>
          <Stat label="Viaggi" value={user.stats.trips} />
          <Stat label="Rating" value={user.stats.rating} />
          <Stat label="Livello" value={user.stats.level} />
        </View>
        {limitedAccess ? (
          <Text style={styles.warningText}>Profilo non verificato: alcune funzionalità sono limitate.</Text>
        ) : null}
      </View>
      {limitedAccess ? (
        <VerificationBanner
          onStartVerification={onStartVerification}
          verificationState={verificationState}
          registrationState={registrationState}
          onVerifyEmail={onVerifyEmail}
        />
      ) : null}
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
        <Text style={styles.sectionTitle}>Documenti & Privacy</Text>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Verifica documenti</Text>
          <View style={styles.inlineActions}>
            <TouchableOpacity style={styles.inlineButton} onPress={() => onStartVerification?.('spid')}>
              <Text style={styles.link}>SPID</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.inlineButton} onPress={() => onStartVerification?.('cie')}>
              <Text style={styles.link}>CIE</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Indirizzi salvati</Text><Text style={styles.subtleText}>3 preferiti</Text></View>
        <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Impostazioni</Text><Text style={styles.subtleText}>Notifiche, sicurezza</Text></View>
        {verificationState?.error ? <Text style={styles.errorText}>{verificationState.error}</Text> : null}
        {verificationState?.success ? <Text style={styles.successText}>{verificationState.success}</Text> : null}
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

function AuthScreen({
  onOAuthLogin,
  onDemoLogin,
  onRegister,
  onResendConfirmation,
  loading,
  error,
  registrationState,
  registerForm,
  onRegisterFormChange
}) {
  const [mode, setMode] = useState('login');

  return (
    <SafeAreaView style={[styles.safe, styles.centered]}>
      <StatusBar style="dark" />
      <View style={styles.loginCard}>
        <Text style={styles.loginTitle}>Accedi a TrentinGO</Text>
        <Text style={styles.loginSubtitle}>Scegli il provider SSO o crea un nuovo account.</Text>
        <View style={styles.authModeRow}>
          <TouchableOpacity
            style={[styles.authModeButton, mode === 'login' && styles.authModeButtonActive]}
            onPress={() => setMode('login')}
          >
            <Text style={[styles.authModeText, mode === 'login' && styles.authModeTextActive]}>Login</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.authModeButton, mode === 'register' && styles.authModeButtonActive]}
            onPress={() => setMode('register')}
          >
            <Text style={[styles.authModeText, mode === 'register' && styles.authModeTextActive]}>Registrati</Text>
          </TouchableOpacity>
        </View>

        {mode === 'login' ? (
          <>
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
            <TouchableOpacity style={[styles.socialButton, styles.demoButton]} onPress={onDemoLogin} disabled={loading}>
              <Text style={styles.socialIcon}>🧪</Text>
              <Text style={styles.socialText}>Prova in demo (dati locali)</Text>
            </TouchableOpacity>
            <Text style={styles.helperText}>
              Verrai reindirizzato al provider scelto per completare l'accesso.
            </Text>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </>
        ) : (
          <>
            <View style={styles.formGroup}>
              <Text style={styles.formLabelDark}>Email</Text>
              <TextInput
                value={registerForm.email}
                onChangeText={text => onRegisterFormChange('email', text)}
                placeholder="nome.cognome@email.com"
                placeholderTextColor="#6b7280"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.inputField}
              />
            </View>
            <View style={styles.formGroup}>
              <Text style={styles.formLabelDark}>Password</Text>
              <TextInput
                value={registerForm.password}
                onChangeText={text => onRegisterFormChange('password', text)}
                placeholder="Minimo 8 caratteri"
                placeholderTextColor="#6b7280"
                secureTextEntry
                style={styles.inputField}
              />
            </View>
            <TouchableOpacity
              style={styles.termsRow}
              onPress={() => onRegisterFormChange('acceptTerms', !registerForm.acceptTerms)}
            >
              <View style={[styles.checkbox, registerForm.acceptTerms && styles.checkboxChecked]} />
              <Text style={styles.helperText}>Accetto termini e condizioni</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.ctaButton, styles.fullWidthButton]} onPress={onRegister} disabled={registrationState.loading}>
              {registrationState.loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Crea account</Text>}
            </TouchableOpacity>
            {registrationState.pendingEmail ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeTitle}>Conferma la tua email</Text>
                <Text style={styles.subtleText}>
                  Abbiamo inviato un link di verifica a {registrationState.email}. Completa la verifica per accedere.
                </Text>
                <TouchableOpacity style={styles.linkButton} onPress={onResendConfirmation} disabled={registrationState.loading}>
                  <Text style={styles.link}>Invia di nuovo il link</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {registrationState.error ? <Text style={styles.errorText}>{registrationState.error}</Text> : null}
            {registrationState.success ? <Text style={styles.successText}>{registrationState.success}</Text> : null}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function VerificationBanner({ onStartVerification, verificationState, registrationState, onVerifyEmail }) {
  return (
    <View style={styles.noticeCard}>
      <Text style={styles.sectionTitle}>Verifica necessaria</Text>
      <Text style={styles.subtleText}>
        Completa la verifica email e SPID/CIE per accedere alle funzioni complete.
      </Text>
      <View style={styles.noticeActions}>
        <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]} onPress={onVerifyEmail}>
          <Text style={[styles.ctaText, styles.ctaTextDark]}>Reinvia email</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ctaButton} onPress={() => onStartVerification?.('spid')}>
          <Text style={styles.ctaText}>Verifica SPID</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ctaButton} onPress={() => onStartVerification?.('cie')}>
          <Text style={styles.ctaText}>Verifica CIE</Text>
        </TouchableOpacity>
      </View>
      {registrationState?.error ? <Text style={styles.errorText}>{registrationState.error}</Text> : null}
      {verificationState?.error ? <Text style={styles.errorText}>{verificationState.error}</Text> : null}
      {registrationState?.success ? <Text style={styles.successText}>{registrationState.success}</Text> : null}
      {verificationState?.success ? <Text style={styles.successText}>{verificationState.success}</Text> : null}
    </View>
  );
}

function RestrictedScreen({ onGoProfile, onVerifyEmail, onStartVerification, verificationState, registrationState }) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Accesso limitato</Text>
        <Text style={styles.subtleText}>
          Completa la verifica del profilo per continuare a utilizzare tutte le funzionalità.
        </Text>
        <VerificationBanner
          onStartVerification={onStartVerification}
          verificationState={verificationState}
          registrationState={registrationState}
          onVerifyEmail={onVerifyEmail}
        />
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
  checkboxChecked: { backgroundColor: '#0a8f4b', borderColor: '#0a8f4b' }
});
