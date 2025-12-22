import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

const fallbackUser = {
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

const fallbackMessages = [
  { id: 'm1', author: 'Marco Rossi', message: 'Ciao! Confermo la partenza alle 14:00 dalla stazione.', time: '09:31', role: 'driver' },
  { id: 'm2', author: 'Alessandro', message: 'Perfetto, grazie! Ho uno zaino medio, c’è spazio nel bagagliaio?', time: '09:41', role: 'rider' },
  { id: 'm3', author: 'Marco Rossi', message: 'Sì certo, nessun problema per il bagagliaio.', time: '09:44', role: 'driver' }
];

const memoryStore = {};
const storage = {
  getItem: async key => {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
    return memoryStore[key] ?? null;
  },
  setItem: async (key, value) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
    memoryStore[key] = value;
  },
  removeItem: async key => {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
      return;
    }
    delete memoryStore[key];
  }
};

const tabs = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'search', label: 'Cerca', icon: '🔍' },
  { id: 'rewards', label: 'Premi', icon: '🎁' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'profile', label: 'Profilo', icon: '👤' }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [authToken, setAuthToken] = useState(null);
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

  useEffect(() => {
    const restoreToken = async () => {
      const savedToken = await storage.getItem('authToken');
      if (savedToken) {
        setAuthToken(savedToken);
      }
      setAuthReady(true);
    };
    restoreToken();
  }, []);

  const apiFetch = useCallback(
    async (path, options = {}) => {
      const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers
      });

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
    [authToken]
  );

  const loadData = useCallback(async () => {
    setDataLoading(true);
    setDataError('');
    try {
      const [ridesResponse, bookingsResponse, rewardsResponse] = await Promise.all([
        apiFetch('/rides'),
        apiFetch('/bookings'),
        apiFetch('/rewards')
      ]);
      const ridesData = ridesResponse?.rides ?? ridesResponse ?? [];
      const bookingsData = bookingsResponse?.bookings ?? bookingsResponse ?? [];
      setRides(Array.isArray(ridesData) ? ridesData : []);
      setBookings(Array.isArray(bookingsData) ? bookingsData : []);
      if (rewardsResponse) {
        setRewards({
          balance: rewardsResponse.balance ?? 0,
          status: rewardsResponse.status ?? 'Bronze',
          historyLink: rewardsResponse.historyLink ?? 'Vedi Storico',
          items: rewardsResponse.items ?? []
        });
      }
      if (bookingsResponse?.user) {
        setUser({ ...fallbackUser, ...bookingsResponse.user });
      }
    } catch (error) {
      setDataError(error.message || 'Impossibile caricare i dati.');
    } finally {
      setDataLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (authToken) {
      loadData();
    }
  }, [authToken, loadData]);

  const handleLogin = async (email, password) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const payload = await apiFetch('/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      const token = payload?.token || payload?.accessToken;
      if (!token) {
        throw new Error('Token non ricevuto dal server.');
      }
      await storage.setItem('authToken', token);
      setAuthToken(token);
      setActiveTab('home');
    } catch (error) {
      setAuthError(error.message || 'Accesso non riuscito');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await storage.removeItem('authToken');
    setAuthToken(null);
    setBookings([]);
    setRides([]);
    setRewards({ balance: 0, status: 'Bronze', historyLink: 'Vedi Storico', items: [] });
    setUser(fallbackUser);
  };

  const handleProposeRide = async () => {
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
    setFormStatus({ loading: true, error: '', success: '' });
    try {
      await apiFetch('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          ...formState,
          seats: Number(formState.seats) || 1
        })
      });
      setFormStatus({ loading: false, error: '', success: 'Richiesta inviata agli autisti disponibili.' });
      loadData();
    } catch (error) {
      setFormStatus({ loading: false, error: error.message || 'Errore durante l’invio', success: '' });
    }
  };

  if (!authReady) {
    return (
      <SafeAreaView style={[styles.safe, styles.centered]}>
        <ActivityIndicator color="#0a8f4b" />
        <Text style={styles.subtleText}>Verifica sessione in corso...</Text>
      </SafeAreaView>
    );
  }

  if (!authToken) {
    return <LoginScreen onLogin={handleLogin} loading={authLoading} error={authError} />;
  }

  const weeklySummary = useMemo(() => {
    const confirmedTrips = bookings.filter(booking => (booking.status || '').toLowerCase().includes('confermato')).length;
    return [
      {
        id: 'w1',
        label: 'Viaggi confermati',
        value: `${confirmedTrips} viaggi`,
        trend: 'aggiornamento da /bookings'
      },
      {
        id: 'w2',
        label: 'Corse disponibili',
        value: `${rides.length} corse`,
        trend: 'aggiornate da /rides'
      }
    ];
  }, [bookings, rides]);

  const renderScreen = () => {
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
          />
        );
      case 'rewards':
        return <RewardsScreen rewards={rewards} />;
      case 'chat':
        return <ChatScreen messages={fallbackMessages} />;
      case 'profile':
        return <ProfileScreen user={user} onLogout={handleLogout} />;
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
        {tabs.map(tab => (
          <TouchableOpacity key={tab.id} style={styles.tab} onPress={() => setActiveTab(tab.id)}>
            <Text style={[styles.tabIcon, activeTab === tab.id && styles.tabIconActive]}>{tab.icon}</Text>
            <Text style={[styles.tabLabel, activeTab === tab.id && styles.tabLabelActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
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
  actionMessage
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
        {rideRequests.map(request => (
          <View key={request.id} style={styles.requestCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryLabel}>{request.label || `${request.from} → ${request.to}`}</Text>
              <Text style={styles.subtleText}>{request.date || request.day} · {request.time || request.hour}</Text>
              <Text style={styles.subtleText}>Pickup: {request.pickup || request.meetingPoint || 'Da definire'}</Text>
            </View>
            <View style={styles.requestMeta}>
              <Text
                style={[
                  styles.badge,
                  (request.status || '').toLowerCase().includes('confermato') ? styles.badgeSuccess : styles.badgePending
                ]}
              >
                {request.status || 'In attesa'}
              </Text>
              {request.price ? <Text style={styles.price}>{request.price}</Text> : null}
              <Text style={styles.subtleText}>{request.driver ? `Autista: ${request.driver}` : 'In cerca di autista'}</Text>
            </View>
          </View>
        ))}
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
  dataError
}) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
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

function ChatScreen({ messages }) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Chat con Marco Rossi</Text>
        {messages.map(msg => (
          <View key={msg.id} style={[styles.messageBubble, msg.role === 'rider' ? styles.messageSelf : styles.messageOther]}>
            <Text style={styles.messageAuthor}>{msg.author}</Text>
            <Text style={styles.messageText}>{msg.message}</Text>
            <Text style={styles.messageTime}>{msg.time}</Text>
          </View>
        ))}
        <View style={styles.inputStub}>
          <Text style={styles.subtleText}>Scrivi un messaggio…</Text>
        </View>
      </View>
    </ScrollView>
  );
}

function ProfileScreen({ user, onLogout }) {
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
        <Text style={styles.sectionTitle}>Documenti & Privacy</Text>
        <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Verifica documenti</Text><Text style={styles.link}>SPID · Carta Identità</Text></View>
        <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Indirizzi salvati</Text><Text style={styles.subtleText}>3 preferiti</Text></View>
        <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Impostazioni</Text><Text style={styles.subtleText}>Notifiche, sicurezza</Text></View>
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

function LoginScreen({ onLogin, loading, error }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <SafeAreaView style={[styles.safe, styles.centered]}>
      <StatusBar style="dark" />
      <View style={styles.loginCard}>
        <Text style={styles.loginTitle}>Accedi a TrentinGO</Text>
        <Text style={styles.loginSubtitle}>Inserisci le credenziali per sincronizzare corse e premi.</Text>
        <View style={styles.formGroup}>
          <Text style={styles.formLabelDark}>Email</Text>
          <TextInput
            style={styles.inputField}
            placeholder="nome.cognome@example.com"
            placeholderTextColor="#0f172a"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
        </View>
        <View style={styles.formGroup}>
          <Text style={styles.formLabelDark}>Password</Text>
          <TextInput
            style={styles.inputField}
            placeholder="••••••••"
            placeholderTextColor="#0f172a"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </View>
        <TouchableOpacity
          style={[styles.ctaButton, styles.fullWidthButton, styles.loginButton]}
          onPress={() => onLogin(email, password)}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Accedi</Text>}
        </TouchableOpacity>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </SafeAreaView>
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
  inputStub: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 12,
    marginTop: 6
  },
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
  tabLabel: { fontSize: 12, color: '#6b7280' },
  tabLabelActive: { color: '#0a8f4b', fontWeight: '700' },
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
  loginButton: { marginTop: 14 }
});
