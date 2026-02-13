// TrentinGO MongoDB schema (MQL)
// Derived from docs/db.md

// Users
 db.createCollection("users", {
  validator: {
    $jsonSchema: {
      bsonType: "object",profilePicture
      required: ["email", "google_subject", "first_name_enc", "last_name_enc", "role", "is_driver", "rewards_level", "created_at", "updated_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        email: { bsonType: "string" },
        google_subject: { bsonType: "string" },
        first_name_enc: { bsonType: "string" },
        last_name_enc: { bsonType: "string" },
        age: { bsonType: "int" },
        profile_photo_url: { bsonType: "string" },
        phone_enc: { bsonType: "string" },
        role: { enum: ["passenger", "driver", "admin"] },
        is_driver: { bsonType: "bool" },
        verification_status: { bsonType: "string" },
        verification_provider: { enum: ["google", "unitn"] },
        verification_at: { bsonType: "date" },
        rewards_level: { enum: ["bronze", "silver", "gold"] },
        created_at: { bsonType: "date" },
        updated_at: { bsonType: "date" }
      }
    }
  }
});

db.users.createIndex({ email: 1 }, { unique: true });
db.users.createIndex({ google_subject: 1 }, { unique: true });

// Rides
 db.createCollection("rides", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: [
        "driver_id",
        "from_name",
        "from_lat",
        "from_lng",
        "to_name",
        "to_lat",
        "to_lng",
        "departure_time",
        "available_seats",
        "price",
        "duration_minutes",
        "pets_allowed",
        "status",
        "created_at",
        "updated_at"
      ],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        driver_id: { bsonType: "string", description: "users._id" },
        from_name: { bsonType: "string" },
        from_lat: { bsonType: "double" },
        from_lng: { bsonType: "double" },
        to_name: { bsonType: "string" },
        to_lat: { bsonType: "double" },
        to_lng: { bsonType: "double" },
        departure_time: { bsonType: "date" },
        available_seats: { bsonType: "int", minimum: 1 },
        price: { bsonType: "double", minimum: 0 },
        duration_minutes: { bsonType: "int", minimum: 1 },
        luggage_space: { enum: ["none", "small", "medium", "large"] },
        pets_allowed: { bsonType: "bool" },
        travel_conditions: { bsonType: "string" },
        status: { enum: ["published", "cancelled", "completed"] },
        created_at: { bsonType: "date" },
        updated_at: { bsonType: "date" }
      }
    }
  }
});

db.rides.createIndex({ from_name: 1, to_name: 1, departure_time: 1 });
db.rides.createIndex({ driver_id: 1, departure_time: 1 });

// Ride stops
 db.createCollection("ride_stops", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["ride_id", "stop_name", "stop_lat", "stop_lng", "position"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        ride_id: { bsonType: "string", description: "rides._id" },
        stop_name: { bsonType: "string" },
        stop_lat: { bsonType: "double" },
        stop_lng: { bsonType: "double" },
        position: { bsonType: "int", minimum: 1 }
      }
    }
  }
});

db.ride_stops.createIndex({ ride_id: 1, position: 1 }, { unique: true });

// Bookings
 db.createCollection("bookings", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["ride_id", "passenger_id", "status", "seats", "price", "created_at", "updated_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        ride_id: { bsonType: "string", description: "rides._id" },
        passenger_id: { bsonType: "string", description: "users._id" },
        status: { enum: ["pending", "accepted", "rejected", "cancelled", "completed"] },
        seats: { bsonType: "int", minimum: 1 },
        price: { bsonType: "double", minimum: 0 },
        created_at: { bsonType: "date" },
        updated_at: { bsonType: "date" }
      }
    }
  }
});

db.bookings.createIndex({ passenger_id: 1, created_at: -1 });
db.bookings.createIndex({ ride_id: 1, status: 1 });

// Payments
 db.createCollection("payments", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["booking_id", "amount", "status", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        booking_id: { bsonType: "string", description: "bookings._id" },
        amount: { bsonType: "double", minimum: 0 },
        status: { enum: ["pending", "mocked", "failed"] },
        created_at: { bsonType: "date" }
      }
    }
  }
});

db.payments.createIndex({ booking_id: 1 }, { unique: true });

// Auth tokens
 db.createCollection("auth_tokens", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["user_id", "token_hash", "expires_at", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        user_id: { bsonType: "string", description: "users._id" },
        token_hash: { bsonType: "string" },
        expires_at: { bsonType: "date" },
        revoked_at: { bsonType: "date" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

db.auth_tokens.createIndex({ user_id: 1, expires_at: 1 });

// Email verification tokens
 db.createCollection("email_verification_tokens", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["user_id", "token_hash", "expires_at", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        user_id: { bsonType: "string", description: "users._id" },
        token_hash: { bsonType: "string" },
        expires_at: { bsonType: "date" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

db.email_verification_tokens.createIndex({ user_id: 1, expires_at: 1 });

// Reviews
 db.createCollection("reviews", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["ride_id", "booking_id", "reviewer_id", "reviewee_id", "rating", "status", "created_at", "updated_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        ride_id: { bsonType: "string", description: "rides._id" },
        booking_id: { bsonType: "string", description: "bookings._id" },
        reviewer_id: { bsonType: "string", description: "users._id" },
        reviewee_id: { bsonType: "string", description: "users._id" },
        rating: { bsonType: "int", minimum: 1, maximum: 5 },
        comment: { bsonType: "string" },
        status: { enum: ["published", "flagged", "removed", "pending"] },
        moderation_reason: { bsonType: "string" },
        created_at: { bsonType: "date" },
        updated_at: { bsonType: "date" }
      }
    }
  }
});

// Vincoli applicativi: recensione valida solo se bookings.status = "completed"
// e se reviewer_id coincide con bookings.passenger_id (passeggero effettivo della corsa).
db.reviews.createIndex({ ride_id: 1, reviewer_id: 1, reviewee_id: 1 }, { unique: true });
db.reviews.createIndex({ reviewee_id: 1, status: 1, created_at: -1 });

// Reports
 db.createCollection("reports", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["reporter_id", "target_type", "target_id", "reason", "status", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        reporter_id: { bsonType: "string", description: "users._id" },
        target_type: { bsonType: "string" },
        target_id: { bsonType: "string" },
        reason: { bsonType: "string" },
        status: { enum: ["open", "in_review", "resolved"] },
        created_at: { bsonType: "date" }
      }
    }
  }
});

// Rewards
 db.createCollection("rewards", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["title", "description", "level_required", "status", "created_at", "updated_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        title: { bsonType: "string" },
        description: { bsonType: "string" },
        level_required: { enum: ["bronze", "silver", "gold"] },
        valid_until: { bsonType: "date" },
        status: { enum: ["active", "expired", "disabled"] },
        created_at: { bsonType: "date" },
        updated_at: { bsonType: "date" }
      }
    }
  }
});

// Notifications
 db.createCollection("notifications", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["user_id", "type", "payload", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        user_id: { bsonType: "string", description: "users._id" },
        type: { bsonType: "string" },
        payload: { bsonType: "object" },
        read_at: { bsonType: "date" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

// Chat messages
 db.createCollection("chat_messages", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["ride_id", "sender_id", "message", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        ride_id: { bsonType: "string", description: "rides._id" },
        sender_id: { bsonType: "string", description: "users._id" },
        message: { bsonType: "string" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

// Audit logs
 db.createCollection("audit_logs", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["action", "resource_type", "resource_id", "created_at"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        actor_id: { bsonType: "string", description: "users._id" },
        action: { bsonType: "string" },
        resource_type: { bsonType: "string" },
        resource_id: { bsonType: "string" },
        metadata: { bsonType: "object" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

// Ride requests
 db.createCollection("ride_requests", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: [
        "user_id",
        "from_name",
        "from_lat",
        "from_lng",
        "to_name",
        "to_lat",
        "to_lng",
        "requested_date",
        "created_at"
      ],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        user_id: { bsonType: "string", description: "users._id" },
        from_name: { bsonType: "string" },
        from_lat: { bsonType: "double" },
        from_lng: { bsonType: "double" },
        to_name: { bsonType: "string" },
        to_lat: { bsonType: "double" },
        to_lng: { bsonType: "double" },
        requested_date: { bsonType: "date" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

db.ride_requests.createIndex({ from_name: 1, to_name: 1, requested_date: 1 });

// Driver profiles
 db.createCollection("driver_profiles", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["user_id", "license_number_enc", "plate_enc", "status"],
      properties: {
        _id: { bsonType: "string", description: "UUID string" },
        user_id: { bsonType: "string", description: "users._id" },
        license_number_enc: { bsonType: "string" },
        plate_enc: { bsonType: "string" },
        insurance_doc_id: { bsonType: "string" },
        status: { enum: ["pending", "approved", "rejected"] }
      }
    }
  }
});

db.driver_profiles.createIndex({ user_id: 1 }, { unique: true });
