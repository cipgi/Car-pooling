import React, { useMemo, useState } from 'react';
import { SafeAreaView, View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { user, nextTrips, rewards, messages, weeklySummary, rideRequests, favoriteRoutes } from './src/data/mockData';

const tabs = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'search', label: 'Cerca', icon: '🔍' },
  { id: 'rewards', label: 'Premi', icon: '🎁' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'profile', label: 'Profilo', icon: '👤' }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const Screen = useMemo(() => {
    switch (activeTab) {
      case 'search':
        return SearchScreen;
      case 'rewards':
        return RewardsScreen;
      case 'chat':
        return ChatScreen;
      case 'profile':
        return ProfileScreen;
      default:
        return HomeScreen;
    }
  }, [activeTab]);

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

      <Screen />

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

function HomeScreen() {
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
          <TouchableOpacity style={[styles.ctaButton, styles.ctaSecondary]}>
            <Text style={[styles.ctaText, styles.ctaTextDark]}>Proponi corsa</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctaButton}>
            <Text style={styles.ctaText}>Prenota passaggio</Text>
          </TouchableOpacity>
        </View>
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
        {nextTrips.map(trip => (
          <View key={trip.id} style={styles.tripCard}>
            <View style={styles.tripTime}>
              <Text style={styles.tripTimeText}>{trip.time}</Text>
              <Text style={styles.subtleText}>{trip.duration}</Text>
            </View>
            <View style={styles.tripDetails}>
              <Text style={styles.tripRoute}>{trip.from}</Text>
              <Text style={styles.subtleText}>→ {trip.to}</Text>
              <Text style={styles.subtleText}>{trip.driver} · ⭐️ {trip.rating}</Text>
            </View>
            <View style={styles.tripMeta}>
              <Text style={styles.price}>{trip.price}</Text>
              <Text style={styles.badge}>{trip.seatsLeft} posti liberi</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Le tue richieste</Text>
          <Text style={styles.subtleText}>Stato aggiornato in tempo reale</Text>
        </View>
        {rideRequests.map(request => (
          <View key={request.id} style={styles.requestCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryLabel}>{request.label}</Text>
              <Text style={styles.subtleText}>{request.date} · {request.time}</Text>
              <Text style={styles.subtleText}>Pickup: {request.pickup}</Text>
            </View>
            <View style={styles.requestMeta}>
              <Text style={[styles.badge, request.status === 'Confermato' ? styles.badgeSuccess : styles.badgePending]}>
                {request.status}
              </Text>
              <Text style={styles.price}>{request.price}</Text>
              <Text style={styles.subtleText}>{request.driver ? `Autista: ${request.driver}` : 'In cerca di autista'}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function SearchScreen() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.cardPrimary}>
        <Text style={styles.sectionTitle}>Prenota un passaggio</Text>
        <Text style={styles.subtleLight}>Completa i dettagli e invia la richiesta agli autisti disponibili.</Text>
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Partenza</Text>
          <View style={styles.inputFake}><Text style={styles.inputPlaceholder}>Trento Centro</Text></View>
        </View>
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Destinazione</Text>
          <View style={styles.inputFake}><Text style={styles.inputPlaceholder}>Povo - Polo Ferrari</Text></View>
        </View>
        <View style={styles.inlineInputs}>
          <View style={[styles.formGroup, { flex: 1 }]}> 
            <Text style={styles.formLabel}>Data</Text>
            <View style={styles.inputFake}><Text style={styles.inputPlaceholder}>Oggi</Text></View>
          </View>
          <View style={[styles.formGroup, { flex: 1 }]}> 
            <Text style={styles.formLabel}>Orario</Text>
            <View style={styles.inputFake}><Text style={styles.inputPlaceholder}>14:00</Text></View>
          </View>
        </View>
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Posti richiesti</Text>
          <View style={styles.inputFake}><Text style={styles.inputPlaceholder}>1 passeggero</Text></View>
        </View>
        <TouchableOpacity style={[styles.ctaButton, styles.fullWidthButton]}>
          <Text style={styles.ctaText}>Invia richiesta</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Suggerimenti rapidi</Text>
        <View style={styles.filterRow}>
          {favoriteRoutes.map(route => (
            <View key={route.id} style={styles.quickRoute}>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryLabel}>{route.from}</Text>
                <Text style={styles.subtleText}>→ {route.to}</Text>
              </View>
              <View style={styles.routeMeta}>
                <Text style={styles.badge}>{route.eta}</Text>
                <Text style={styles.subtleText}>{route.seats} posti</Text>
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
        {nextTrips.map(trip => (
          <View key={trip.id} style={styles.tripCard}>
            <View style={styles.tripTime}>
              <Text style={styles.tripTimeText}>{trip.time}</Text>
              <Text style={styles.subtleText}>{trip.duration}</Text>
            </View>
            <View style={styles.tripDetails}>
              <Text style={styles.tripRoute}>{trip.from}</Text>
              <Text style={styles.subtleText}>→ {trip.to}</Text>
              <Text style={styles.subtleText}>{trip.driver} · ⭐️ {trip.rating}</Text>
            </View>
            <View style={styles.tripMeta}>
              <Text style={styles.price}>{trip.price}</Text>
              <Text style={styles.badge}>{trip.seatsLeft} posti liberi</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function RewardsScreen() {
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

function ChatScreen() {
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

function ProfileScreen() {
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
        <TouchableOpacity style={styles.logoutButton}>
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
  inputFake: {
    backgroundColor: '#f7f9fb',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  inputPlaceholder: { color: '#0f172a', fontWeight: '600' },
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
  routeMeta: { alignItems: 'flex-end' }
});
