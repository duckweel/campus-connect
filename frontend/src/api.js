export const API_BASE_URL = 'https://campus-connect-5fyl.onrender.com';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

export const api = {
  listEvents: (status = '') => request(`/api/events${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  getEvent: (id) => request(`/api/events/${encodeURIComponent(id)}`),
  getUser: (id) => request(`/api/users/${encodeURIComponent(id)}`),
  createRegistration: (userId, eventId) => request('/api/registrations', {
    method: 'POST', body: JSON.stringify({ user_id: userId, event_id: eventId }),
  }),
  myRegistrations: (userId) => request(`/api/me/registrations?user_id=${encodeURIComponent(userId)}`),
  eventRegistrations: (eventId) => request(`/api/events/${encodeURIComponent(eventId)}/registrations`),
};

export function normalizeEvents(payload) {
  const data = Array.isArray(payload) ? payload : payload?.data || payload?.events || [];
  return data.map((event) => ({
    ...event,
    id: event.id || event.event_id,
    title: event.title || 'Untitled campus event',
    category: event.category || event.type || 'Campus life',
    description: event.description || event.summary || 'A new experience is waiting for you on campus.',
    venue: event.venue || event.location || 'Campus venue',
    date: event.date || event.start_time || event.start_date || 'Date to be announced',
    capacity: Number(event.capacity || 0),
    registered: Number(event.registered ?? event.registration_count ?? 0),
    status: event.status || 'open',
    image: event.image || event.image_url || '',
  }));
}
