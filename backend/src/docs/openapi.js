const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Car Pooling API',
    version: '1.0.0',
    description: 'API per la gestione di car pooling, richieste di corsa e messaggistica.',
  },
  servers: [{ url: 'http://localhost:4000' }],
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
          id: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
        },
      },
      Trip: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          origin: { type: 'string' },
          destination: { type: 'string' },
          departureTime: { type: 'string', format: 'date-time' },
          seatsAvailable: { type: 'integer' },
          price: { type: 'number' },
          notes: { type: 'string' },
        },
      },
      RideRequest: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          trip: { $ref: '#/components/schemas/Trip' },
          passenger: { $ref: '#/components/schemas/User' },
          seats: { type: 'integer' },
          status: { type: 'string' },
          note: { type: 'string' },
        },
      },
      Message: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          sender: { $ref: '#/components/schemas/User' },
          recipient: { $ref: '#/components/schemas/User' },
          content: { type: 'string' },
        },
      },
      Reward: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          points: { type: 'integer' },
          description: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/api/auth/register': {
      post: {
        summary: 'Registra un nuovo utente',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string' },
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', format: 'password' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Utente creato' },
          409: { description: 'Email già registrata' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        summary: 'Login utente',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', format: 'password' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Accesso riuscito' },
          401: { description: 'Credenziali non valide' },
        },
      },
    },
    '/api/trips': {
      get: {
        summary: 'Lista di viaggi disponibili',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Elenco viaggi' } },
      },
      post: {
        summary: 'Crea un viaggio',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Trip' },
            },
          },
        },
        responses: { 201: { description: 'Viaggio creato' } },
      },
    },
    '/api/trips/{id}': {
      get: {
        summary: 'Dettaglio viaggio',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Viaggio' }, 404: { description: 'Non trovato' } },
      },
    },
    '/api/requests': {
      get: {
        summary: 'Richieste di un utente',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Elenco richieste' } },
      },
      post: {
        summary: 'Richiedi un posto su un viaggio',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['tripId', 'seats'],
                properties: {
                  tripId: { type: 'string' },
                  seats: { type: 'integer' },
                  note: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Richiesta creata' } },
      },
    },
    '/api/requests/{id}/status': {
      patch: {
        summary: 'Aggiorna lo stato di una richiesta',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: { status: { type: 'string' } },
              },
            },
          },
        },
        responses: { 200: { description: 'Aggiornato' } },
      },
    },
    '/api/messages': {
      post: {
        summary: 'Invia un messaggio',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['recipient', 'content'],
                properties: {
                  recipient: { type: 'string' },
                  content: { type: 'string' },
                  tripId: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Messaggio creato' } },
      },
    },
    '/api/messages/trip/{tripId}': {
      get: {
        summary: 'Messaggi di un viaggio',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'tripId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Lista di messaggi' } },
      },
    },
    '/api/rewards': {
      get: {
        summary: 'Recupera il saldo punti',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Saldo' } },
      },
    },
    '/api/rewards/earn': {
      post: {
        summary: 'Aggiunge punti premio',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['points'],
                properties: {
                  points: { type: 'integer' },
                  description: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Aggiornato' } },
      },
    },
  },
};

module.exports = openapiSpec;
