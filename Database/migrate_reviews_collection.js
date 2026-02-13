/**
 * Migrazione collection `reviews` per allinearla allo schema aggiornato.
 *
 * Esecuzione:
 *   mongosh "<MONGODB_URI>" Database/migrate_reviews_collection.js
 */

const reviewsValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'ride_id',
      'booking_id',
      'reviewer_id',
      'reviewee_id',
      'rating',
      'status',
      'created_at',
      'updated_at',
    ],
    properties: {
      _id: { bsonType: 'string', description: 'UUID string' },
      ride_id: { bsonType: 'string', description: 'rides._id' },
      booking_id: { bsonType: 'string', description: 'bookings._id' },
      reviewer_id: { bsonType: 'string', description: 'users._id' },
      reviewee_id: { bsonType: 'string', description: 'users._id' },
      rating: { bsonType: 'int', minimum: 1, maximum: 5 },
      comment: { bsonType: 'string' },
      status: { enum: ['published', 'flagged', 'removed', 'pending'] },
      moderation_reason: { bsonType: 'string' },
      created_at: { bsonType: 'date' },
      updated_at: { bsonType: 'date' },
    },
  },
};

const hasReviewsCollection =
  db.getCollectionInfos({ name: 'reviews' }).length > 0;

if (!hasReviewsCollection) {
  db.createCollection('reviews', {
    validator: reviewsValidator,
  });
  print('[reviews] Collection creata con validator aggiornato.');
} else {
  db.runCommand({
    collMod: 'reviews',
    validator: reviewsValidator,
    validationLevel: 'strict',
    validationAction: 'error',
  });
  print('[reviews] Validator aggiornato con collMod.');
}

const duplicateGroups = db.reviews
  .aggregate([
    {
      $group: {
        _id: {
          ride_id: '$ride_id',
          reviewer_id: '$reviewer_id',
          reviewee_id: '$reviewee_id',
        },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 5 },
  ])
  .toArray();

if (duplicateGroups.length > 0) {
  print(
    '[reviews] ATTENZIONE: trovati duplicati su (ride_id, reviewer_id, reviewee_id). Risolverli prima di creare l\'indice unique.'
  );
  printjson(duplicateGroups);
} else {
  db.reviews.createIndex(
    { ride_id: 1, reviewer_id: 1, reviewee_id: 1 },
    { unique: true, name: 'reviews_ride_reviewer_reviewee_unique' }
  );
  print('[reviews] Creato indice unique ride_id+reviewer_id+reviewee_id.');
}

db.reviews.createIndex(
  { reviewee_id: 1, status: 1, created_at: -1 },
  { name: 'reviews_reviewee_status_createdAt_idx' }
);
print('[reviews] Creato indice reviewee_id+status+created_at.');

print(
  '[reviews] Nota vincolo applicativo: consentire insert/update review solo con booking.status="completed" e reviewer_id == bookings.passenger_id.'
);
