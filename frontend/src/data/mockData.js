export const user = {
  name: 'Alessandro',
  location: 'Trento',
  role: 'Passeggero',
  greeting: 'Ciao, Alessandro! 👋',
  stats: {
    co2SavedKg: 45.2,
    travelPoints: 1250,
    level: 'Silver',
    trips: 24,
    rating: 4.8
  },
  preferences: ['Musica: Rock/Indie', 'Chiacchierone', 'Animali ammessi']
};

export const nextTrips = [
  {
    id: '1',
    time: '14:42',
    from: 'Rovereto Station',
    to: 'Povo - Polo Ferrari',
    duration: '1h 10m',
    driver: 'Marco Rossi',
    rating: 4.9,
    seatsLeft: 2,
    price: '€2.50'
  },  
  {
    id: '2',
    time: '15:42',
    from: 'Trento Piazza Duomo',
    to: 'Mesiano',
    duration: '35m',
    driver: 'Marco Rossi',
    rating: 4.9,
    seatsLeft: 2,
    price: '€2.50'
  }
];

export const rewards = {
  balance: 1250,
  status: 'Silver',
  historyLink: 'Vedi Storico',
  items: [
    {
      id: 'reward-1',
      title: 'Caffe espresso al bar universita',
      description: 'Un caffe espresso presso il bar dell universita.',
      cost: '250 pt',
      pointsRequired: 250,
      category: 'Food',
      tier: 'Bronze'
    },
    {
      id: 'reward-2',
      title: 'Colazione bar universita',
      description: 'Colazione con caffe e brioche al bar dell universita.',
      cost: '500 pt',
      pointsRequired: 500,
      category: 'Food',
      tier: 'Bronze'
    },
    {
      id: 'reward-3',
      title: 'Menu ridotto mensa universita',
      description: 'Un menu ridotto alla mensa dell universita.',
      cost: '800 pt',
      pointsRequired: 800,
      category: 'Food',
      tier: 'Silver'
    },
    {
      id: 'reward-4',
      title: 'Menu intero bar universita',
      description: 'Un menu intero al bar dell universita.',
      cost: '1400 pt',
      pointsRequired: 1400,
      category: 'Food',
      tier: 'Gold'
    },
    {
      id: 'reward-5',
      title: 'Carta fotocopiatrice',
      description: 'Carta per macchina fotocopiatrice. Rivolgiti al FrontOffice di Bup o Buc',
      cost: '2800 pt',
      pointsRequired: 2800,
      category: 'Mobility',
      tier: 'Silver'
    }
  ]
};

export const messages = [
  { id: 'm1', author: 'Marco Rossi', message: 'Ciao Alessandro! Confermo la partenza alle 14:00 dalla stazione.', time: '09:31', role: 'driver' },
  { id: 'm2', author: 'Alessandro', message: 'Perfetto, grazie Marco! Ho uno zaino medio, c’è spazio nel bagagliaio?', time: '09:41', role: 'rider' },
  { id: 'm3', author: 'Marco Rossi', message: 'Sì certo, nessun problema per il bagagliaio.', time: '09:44', role: 'driver' }
];

export const weeklySummary = [
  { id: 'w1', label: 'Questa settimana', value: '42 km', trend: '+12% vs scorsa settimana' },
  { id: 'w2', label: 'CO₂ risparmiata', value: '45.2 kg', trend: 'equiv. 6 alberi' }
];

export const rideRequests = [
  {
    id: 'req-1',
    label: 'Casa → Polo Ferrari',
    date: 'Oggi',
    time: '14:00',
    pickup: 'Piazza Duomo, Trento',
    status: 'In attesa di conferma',
    driver: null,
    price: '€2.50'
  },
  {
    id: 'req-2',
    label: 'Mesiano → Rovereto',
    date: 'Domani',
    time: '08:15',
    pickup: 'Dipartimento di Ingegneria',
    status: 'Confermato',
    driver: 'Laura Bianchi',
    price: '€3.00'
  }
];

export const favoriteRoutes = [
  { id: 'fav-1', from: 'Trento Centro', to: 'Povo - Polo Ferrari', eta: '30m', seats: 3 },
  { id: 'fav-2', from: 'Rovereto Stazione', to: 'Povo - Mesiano', eta: '55m', seats: 2 }
];
