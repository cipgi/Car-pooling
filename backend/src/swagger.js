const swaggerDocument = {
  openapi: '3.0.0',
  info: {
    title: 'Car Pooling API',
    version: '1.0.0',
    description: 'API per gestione corse e prenotazioni con autenticazione JWT.',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      User: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          email: { type: 'string', format: 'email' },
          name: { type: 'string' },
          role: { type: 'string', enum: ['driver', 'passenger'] },
        },
      },
      Ride: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          driverId: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          time: { type: 'string', format: 'date-time' },
          seats: { type: 'integer' },
          price: { type: 'number' },
          status: { type: 'string', enum: ['scheduled', 'cancelled', 'completed'] },
          passengers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                passenger: { type: 'string' },
                seats: { type: 'integer' },
                booking: { type: 'string' },
              },
            },
          },
        },
      },
      RideInput: {
        type: 'object',
        required: ['from', 'to', 'time', 'seats', 'price'],
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          time: { type: 'string', format: 'date-time' },
          seats: { type: 'integer', minimum: 1 },
          price: { type: 'number', minimum: 0 },
          status: { type: 'string', enum: ['scheduled', 'cancelled', 'completed'] },
        },
      },
      Booking: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          ride: { type: 'string' },
          passengerId: { type: 'string' },
          driverId: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          time: { type: 'string', format: 'date-time' },
          seats: { type: 'integer' },
          price: { type: 'number' },
          status: { type: 'string', enum: ['pending', 'confirmed', 'cancelled'] },
        },
      },
      BookingRequest: {
        type: 'object',
        properties: {
          seats: { type: 'integer', minimum: 1 },
        },
      },
      BookingStatusUpdate: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['confirmed', 'cancelled'] },
        },
      },
      Message: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          ride: { type: 'string' },
          booking: { type: 'string' },
          sender: {
            oneOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: { _id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' } },
              },
            ],
          },
          text: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      MessageInput: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string' },
          bookingId: { type: 'string' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          user: { $ref: '#/components/schemas/User' },
          accessToken: { type: 'string' },
          refreshToken: { type: 'string' },
        },
      },
      AuthLogin: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
          role: { type: 'string', enum: ['driver', 'passenger'] },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/register': {
      post: {
        summary: 'Registra un nuovo utente',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthLogin' },
            },
          },
        },
        responses: {
          201: { description: 'Utente registrato', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Effettua il login',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthLogin' },
            },
          },
        },
        responses: {
          200: { description: 'Login effettuato', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
        },
      },
    },
    '/rides': {
      get: {
        summary: 'Cerca corse disponibili',
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string' } },
          { name: 'to', in: 'query', schema: { type: 'string' } },
          { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          200: {
            description: 'Elenco corse',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Ride' } },
              },
            },
          },
        },
      },
      post: {
        summary: 'Crea una corsa',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RideInput' },
            },
          },
        },
        responses: {
          201: { description: 'Corsa creata', content: { 'application/json': { schema: { $ref: '#/components/schemas/Ride' } } } },
        },
      },
    },
    '/rides/{rideId}/book': {
      post: {
        summary: 'Prenota una corsa',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'rideId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/BookingRequest' },
            },
          },
        },
        responses: {
          201: { description: 'Prenotazione creata', content: { 'application/json': { schema: { $ref: '#/components/schemas/Booking' } } } },
        },
      },
    },
    '/bookings/mine': {
      get: {
        summary: 'Elenco prenotazioni dell\'utente',
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: 'Prenotazioni trovate',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Booking' } },
              },
            },
          },
        },
      },
    },
    '/bookings/{bookingId}/status': {
      patch: {
        summary: 'Aggiorna lo stato della prenotazione',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'bookingId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/BookingStatusUpdate' },
            },
          },
        },
        responses: {
          200: { description: 'Prenotazione aggiornata', content: { 'application/json': { schema: { $ref: '#/components/schemas/Booking' } } } },
        },
      },
    },
    '/rides/{rideId}/messages': {
      get: {
        summary: 'Leggi i messaggi di una corsa',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'rideId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'bookingId', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: {
            description: 'Messaggi della corsa',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Message' } } } },
          },
        },
      },
      post: {
        summary: 'Invia un messaggio legato a una corsa',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'rideId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/MessageInput' } },
          },
        },
        responses: {
          201: {
            description: 'Messaggio creato',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Message' } } },
          },
        },
      },
    },
    '/bookings/{bookingId}/messages': {
      get: {
        summary: 'Leggi i messaggi di una prenotazione',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'bookingId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'Messaggi della prenotazione',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Message' } } } },
          },
        },
      },
      post: {
        summary: 'Invia un messaggio relativo a una prenotazione',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'bookingId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/MessageInput' } } },
        },
        responses: {
          201: { description: 'Messaggio creato', content: { 'application/json': { schema: { $ref: '#/components/schemas/Message' } } } },
        },
      },
    },
  },
};

export default swaggerDocument;
