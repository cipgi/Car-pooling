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
          provider: { type: 'string', enum: ['local', 'google', 'unitn'] },
          providerId: { type: 'string' },
          universityId: { type: 'string' },
          emailVerifiedAt: { type: 'string', format: 'date-time', nullable: true },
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
          verificationRequired: { type: 'boolean' },
        },
      },
      AuthRegister: {
        type: 'object',
        required: ['email', 'password', 'termsAcceptedAt', 'privacyAcceptedAt'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
          name: { type: 'string' },
          role: { type: 'string', enum: ['driver', 'passenger'] },
          termsAcceptedAt: { type: 'string', format: 'date-time' },
          privacyAcceptedAt: { type: 'string', format: 'date-time' },
        },
      },
      VerifyEmailRequest: {
        type: 'object',
        required: ['token'],
        properties: {
          token: { type: 'string' },
        },
      },
      ResendVerificationRequest: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string', format: 'email' },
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
      AuthLogout: {
        type: 'object',
        properties: {
          refreshToken: { type: 'string' },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          message: { type: 'string' },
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
              schema: { $ref: '#/components/schemas/AuthRegister' },
            },
          },
        },
        responses: {
          201: { description: 'Utente registrato', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
          400: { description: 'Dati di registrazione non validi', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          409: { description: 'Utente già registrato', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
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
          403: { description: 'Account non verificato', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/verify-email': {
      post: {
        summary: 'Verifica la email tramite token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/VerifyEmailRequest' },
            },
          },
        },
        responses: {
          200: {
            description: 'Email verificata',
            content: { 'application/json': { schema: { type: 'object', properties: { message: { type: 'string' }, user: { $ref: '#/components/schemas/User' } } } } },
          },
          400: { description: 'Token non valido', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          410: { description: 'Token scaduto', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/resend-verification': {
      post: {
        summary: 'Invia nuovamente la email di verifica',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ResendVerificationRequest' },
            },
          },
        },
        responses: {
          200: { description: 'Email di verifica inviata', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          400: { description: 'Email già verificata o dati mancanti', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/refresh': {
      post: {
        summary: 'Rigenera i token usando un refresh token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refreshToken'],
                properties: { refreshToken: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Token rigenerati', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
          401: { description: 'Refresh token non valido o sessione scaduta', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          403: { description: 'Account non verificato', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Restituisce il profilo dell\'utente autenticato',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Profilo utente', content: { 'application/json': { schema: { type: 'object', properties: { user: { $ref: '#/components/schemas/User' } } } } } },
          401: { description: 'Sessione non valida o scaduta', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          403: { description: 'Account non verificato', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/logout': {
      post: {
        summary: 'Logout e revoca del refresh token',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: false,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AuthLogout' } },
          },
        },
        responses: {
          200: { description: 'Logout completato', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          401: { description: 'Token non valido', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/oauth/google': {
      get: {
        summary: 'Avvia il flusso OAuth con Google',
        parameters: [
          { name: 'role', in: 'query', schema: { type: 'string', enum: ['driver', 'passenger'] } },
        ],
        responses: {
          302: { description: 'Redirect al provider OAuth' },
          500: { description: 'Configurazione OAuth non disponibile', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/oauth/unitn': {
      get: {
        summary: 'Avvia il flusso OAuth con UniTrento',
        parameters: [
          { name: 'role', in: 'query', schema: { type: 'string', enum: ['driver', 'passenger'] } },
        ],
        responses: {
          302: { description: 'Redirect al provider OAuth' },
          500: { description: 'Configurazione OAuth non disponibile', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/oauth/callback': {
      get: {
        summary: 'Callback OAuth per completare il login',
        responses: {
          200: { description: 'Login completato', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
          400: { description: 'State o provider non validi', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          409: { description: 'Account già associato ad un altro provider', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          500: { description: 'Configurazione OAuth non disponibile', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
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
