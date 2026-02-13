const DEFAULT_RECENT_LIMIT = 5;

export const createReviewsClient = ({ request }) => {
  if (typeof request !== 'function') {
    throw new Error('Reviews client richiede una funzione request valida');
  }

  return {
    async submitReview({ bookingId, rating, comment }) {
      return request('/reviews', {
        method: 'POST',
        body: JSON.stringify({ bookingId, rating, comment: comment || '' }),
      });
    },

    async getDriverReviews(driverId, options = {}) {
      const page = Number(options.page || 1);
      const limit = Number(options.limit || DEFAULT_RECENT_LIMIT);
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      return request(`/reviews/driver/${driverId}?${params.toString()}`, { method: 'GET' }, { skipAuth: true });
    },

    async getMyReviews() {
      return request('/reviews/mine', { method: 'GET' });
    },
  };
};
