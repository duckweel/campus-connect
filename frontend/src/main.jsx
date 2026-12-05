import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight, CalendarDays, Check, ChevronDown, Clock3, Copy, Layers3, MapPin, Menu, RefreshCw, Search, ShieldCheck, Sparkles, Ticket, Users, X } from 'lucide-react';
import { api, normalizeEvents } from './api';
import './styles.css';

const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim());
const storedStudentId = localStorage.getItem('campuspulse-student-id') || '';
const defaultStudentId = isUuid(storedStudentId) ? storedStudentId : '';

function App() {
  const [view, setView] = useState(() => localStorage.getItem('campuspulse-role') || 'student');
  const [events, setEvents] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [studentId, setStudentId] = useState(defaultStudentId);
  const [userLookup, setUserLookup] = useState(null);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All events');
  const [featured, setFeatured] = useState(null);
  const [attendees, setAttendees] = useState({});
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = async (id = studentId) => {
    setLoading(true); setError('');
    try {
      const [eventPayload, registrationPayload] = await Promise.all([api.listEvents(), id && isUuid(id) ? api.myRegistrations(id) : Promise.resolve([])]);
      const nextEvents = normalizeEvents(eventPayload);
      setEvents(nextEvents);
      if (nextEvents[0]?.id) {
        try {
          const detailPayload = await api.getEvent(nextEvents[0].id);
          setFeatured(normalizeEvents([detailPayload])[0] || nextEvents[0]);
        } catch {
          setFeatured(nextEvents[0]);
        }
      } else setFeatured(null);
      setRegistrations(Array.isArray(registrationPayload) ? registrationPayload : registrationPayload?.data || []);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { if (!notice) return; const timeout = setTimeout(() => setNotice(''), 3500); return () => clearTimeout(timeout); }, [notice]);

  const categories = useMemo(() => ['All events', ...new Set(events.map((event) => event.category))], [events]);
  const filteredEvents = useMemo(() => events.filter((event) => {
    const matchesCategory = activeCategory === 'All events' || event.category === activeCategory;
    const haystack = `${event.title} ${event.venue} ${event.description} ${event.category}`.toLowerCase();
    return matchesCategory && haystack.includes(search.toLowerCase());
  }), [events, search, activeCategory]);
  const registeredIds = useMemo(() => new Set(registrations.map((registration) => registration.event_id || registration.events?.id)), [registrations]);
  const register = async (event) => {
    if (!isUuid(studentId)) { setNotice('Enter a valid user UUID before reserving a seat.'); return; }
    try {
      await api.createRegistration(studentId, event.id);
      setNotice(`Seat reserved for ${event.title}`); await load();
    } catch (err) { setNotice(err.message); }
  };
  const searchUser = async () => {
    const id = studentId.trim();
    if (!isUuid(id)) { setUserLookup({ error: 'Enter a valid UUID.' }); return; }
    setUserLookup({ loading: true });
    try { const user = await api.getUser(id); setUserLookup({ user }); saveStudentId(id); }
    catch (err) { setUserLookup({ error: err.message }); }
  };
  const showAttendees = async (event) => {
    if (attendees[event.id]) { setAttendees((current) => ({ ...current, [event.id]: null })); return; }
    try { const data = await api.eventRegistrations(event.id); setAttendees((current) => ({ ...current, [event.id]: data })); }
    catch (err) { setNotice(err.message); }
  };
  const saveStudentId = (value) => { setStudentId(value); localStorage.setItem('campuspulse-student-id', value); };
  const switchRole = (role) => { setView(role); localStorage.setItem('campuspulse-role', role); };

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top"><span className="brand-mark"><Sparkles size={17} /></span><span>CampusPulse</span></a>
      <div className="nav-search"><Search size={16} aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') document.getElementById('events')?.scrollIntoView({ behavior: 'smooth' }); }} placeholder="Search events, venues, or categories..." aria-label="Search events, venues, or categories" /></div>
      <nav className="main-nav" aria-label="Primary navigation"><div className="role-switcher"><label htmlFor="role-select">Viewing as</label><div className="role-select-wrap"><select id="role-select" value={view} onChange={(event) => switchRole(event.target.value)} aria-label="Switch user role"><option value="student">Student</option><option value="organizer">Organizer</option><option value="admin">Admin</option></select><ChevronDown size={15} aria-hidden="true" /></div></div></nav>
      <div className="top-actions"><span className="api-state"><span className={error ? 'status-dot offline' : 'status-dot'} /> {error ? 'API offline' : 'Live campus data'}</span><button className="icon-button mobile-menu" aria-label="Menu"><Menu size={20} /></button><div className="avatar">CP</div></div>
    </header>
    <main id="top" className="page">
      <div className="ticker"><span><Layers3 size={15} /> CampusDB sync</span><span className="ticker-line" /><span><Ticket size={15} /> {registrations.length} reservation{registrations.length === 1 ? '' : 's'} for {studentId}</span><button onClick={() => load()} title="Refresh"><RefreshCw size={14} /></button></div>
      {view === 'student' ? <StudentView {...{ featured, filteredEvents, categories, activeCategory, setActiveCategory, search, setSearch, registeredIds, register, loading, error, studentId, saveStudentId, searchUser, userLookup, setUserLookup }} /> : view === 'organizer' ? <OrganizerView {...{ events, attendees, showAttendees, loading, error, registeredIds }} /> : <AdminView {...{ events, registrations, loading, error }} />}
    </main>
    {notice && <div className="toast"><Check size={17} /> {notice}</div>}
    <footer><span>CampusPulse</span><span>Built for campus connection</span><span>API: campus-connect-5fyl.onrender.com</span></footer>
  </div>;
}

function StudentView({ featured, filteredEvents, categories, activeCategory, setActiveCategory, search, setSearch, registeredIds, register, loading, error, studentId, saveStudentId, searchUser, userLookup, setUserLookup }) {
  return <>
    <section className="hero-grid">
      <div className="hero-copy"><p className="eyebrow"><span className="eyebrow-dot" /> Find your next thing</p><h1>Make your campus<br /><em>feel smaller.</em></h1><p className="hero-sub">Discover the talks, workshops, and spontaneous nights that turn a campus into a community.</p><div className="hero-actions"><a href="#events" className="button button-dark">Explore events <ArrowUpRight size={16} /></a><span className="hero-note">Updated from CampusDB</span></div></div>
      <div className="featured-card">{featured ? <><div className="feature-image" style={featured.image ? { backgroundImage: `url(${featured.image})` } : undefined}><span className="feature-tag">Featured this week</span><span className="feature-number">01</span></div><div className="feature-content"><div className="meta-row"><span>{featured.category}</span><span>{formatDate(featured.date)}</span></div><h2>{featured.title}</h2><p>{featured.description}</p><div className="feature-bottom"><span><MapPin size={14} /> {featured.venue}</span><button className="text-button" onClick={() => register(featured)} disabled={registeredIds.has(featured.id)}>{registeredIds.has(featured.id) ? 'Reserved ✓' : 'Reserve seat'} <ArrowUpRight size={15} /></button></div></div></> : <EmptyState loading={loading} error={error} />}</div>
    </section>
    <section className="pass-strip"><div className="pass-icon"><Ticket size={22} /></div><div className="pass-copy"><p className="eyebrow">Your campus pass</p><strong>One ID. Every room.</strong><span>Search for a user UUID before reserving a seat.</span></div><div className="student-input"><label htmlFor="user-id-search">Search user ID</label><div className="user-search-controls"><input id="user-id-search" value={studentId} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" onChange={(e) => { saveStudentId(e.target.value); setUserLookup?.(null); }} onKeyDown={(e) => { if (e.key === 'Enter') searchUser(); }} /><button type="button" className="user-search-button" onClick={searchUser}>Find</button></div>{userLookup?.loading && <small className="user-search-status">Searching…</small>}{userLookup?.user && <small className="user-search-status success">User found · {userLookup.user.role || 'user'}</small>}{userLookup?.error && <small className="user-search-status error">{userLookup.error}</small>}</div><div className="pass-arrow"><ArrowUpRight size={18} /></div></section>
    <section id="events" className="events-section"><div className="section-heading"><div><p className="eyebrow">The campus calendar</p><h2>Upcoming on campus</h2></div><span className="event-count">{filteredEvents.length.toString().padStart(2, '0')} events</span></div><div className="filter-bar"><div className="search-box"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events or venues..." /></div><div className="chips">{categories.map((category) => <button key={category} onClick={() => setActiveCategory(category)} className={activeCategory === category ? 'selected' : ''}>{category}</button>)}</div></div>{error && <div className="error-banner"><X size={16} /> {error} <button onClick={() => window.location.reload()}>Try again</button></div>}{loading ? <div className="loading-grid">{[1, 2, 3].map((item) => <div className="skeleton" key={item} />)}</div> : filteredEvents.length ? <div className="event-grid">{filteredEvents.map((event, index) => <EventCard key={event.id || index} {...{ event, index, registered: registeredIds.has(event.id), register }} />)}</div> : <EmptyState />}</section>
  </>;
}

function EventCard({ event, index, registered, register }) {
  const percent = event.capacity ? Math.min(100, Math.round((event.registered / event.capacity) * 100)) : 0;
  return <article className="event-card"><div className={`event-art art-${index % 4}`} style={event.image ? { backgroundImage: `url(${event.image})` } : undefined}><span>{event.category}</span><strong>{String(index + 1).padStart(2, '0')}</strong></div><div className="event-body"><div className="card-meta"><span><CalendarDays size={14} /> {formatDate(event.date)}</span><span><MapPin size={14} /> {event.venue}</span></div><h3>{event.title}</h3><p>{event.description}</p><div className="event-footer"><div className="capacity"><div><Users size={14} /> {event.capacity ? `${event.registered}/${event.capacity}` : 'Open seating'}</div>{event.capacity > 0 && <div className="capacity-track"><span style={{ width: `${percent}%` }} /></div>}</div><button className={registered ? 'reserve reserved' : 'reserve'} onClick={() => register(event)} disabled={registered}>{registered ? <><Check size={15} /> Reserved</> : 'Reserve'}</button></div></div></article>;
}

function OrganizerView({ events, attendees, showAttendees, loading, error, registeredIds }) {
  const totalCapacity = events.reduce((sum, event) => sum + (event.capacity || 0), 0); const totalRegistered = events.reduce((sum, event) => sum + (event.registered || 0), 0);
  return <section className="organizer"><div className="studio-intro"><div><p className="eyebrow"><span className="eyebrow-dot" /> Organizer view</p><h1>See the pulse<br /><em>of your campus.</em></h1><p>Track live event activity and registration turnout from the same public API.</p></div><div className="studio-stamp"><Copy size={18} /><span>GET /api/events<br />GET /api/events/:id/registrations</span></div></div>{error && <div className="error-banner"><X size={16} /> {error}</div>}<div className="kpi-grid"><Kpi icon={<CalendarDays />} label="Active events" value={loading ? '—' : events.length} /><Kpi icon={<Users />} label="Seats reserved" value={loading ? '—' : totalRegistered} /><Kpi icon={<Layers3 />} label="Total capacity" value={loading ? '—' : totalCapacity || '—'} /><Kpi icon={<Clock3 />} label="Utilization" value={totalCapacity ? `${Math.round((totalRegistered / totalCapacity) * 100)}%` : '—'} /></div><div className="studio-list"><div className="section-heading"><div><p className="eyebrow">Live inventory</p><h2>Registration activity</h2></div><span className="event-count">{events.length} events</span></div>{loading ? <div className="loading-list" /> : events.map((event) => <div className="studio-row" key={event.id}><div className="mini-art">{event.title.slice(0, 1)}</div><div className="studio-event"><strong>{event.title}</strong><span>{formatDate(event.date)} · {event.venue}</span></div><div className="row-capacity"><strong>{event.registered || 0}<small> / {event.capacity || '∞'}</small></strong><span>registered</span></div><button className="outline-button" onClick={() => showAttendees(event)}> {attendees[event.id] ? 'Hide attendees' : 'View attendees'} <ChevronDown size={15} /></button>{attendees[event.id] && <div className="attendees">{(Array.isArray(attendees[event.id]) ? attendees[event.id] : []).map((person) => <span key={person.id}>{person.users?.email || person.email || person.user_id}</span>)}</div>}</div>)}</div><div className="endpoint-note"><Sparkles size={16} /><span>Registrations are posted directly with <code>POST /api/registrations</code>. This frontend does not implement sign-in, auth, or authorization.</span></div></section>;
}

function AdminView({ events, registrations, loading, error }) {
  const publishedEvents = events.filter((event) => event.status === 'open').length;
  const totalCapacity = events.reduce((sum, event) => sum + (event.capacity || 0), 0);
  return <section className="admin-view"><div className="studio-intro"><div><p className="eyebrow"><span className="eyebrow-dot" /> Admin view</p><h1>Keep campus<br /><em>in rhythm.</em></h1><p>Review the health of the event platform and keep every campus experience moving smoothly.</p></div><div className="studio-stamp"><ShieldCheck size={18} /><span>ADMIN CONSOLE<br />PLATFORM OVERVIEW</span></div></div>{error && <div className="error-banner"><X size={16} /> {error}</div>}<div className="kpi-grid"><Kpi icon={<CalendarDays />} label="Total events" value={loading ? '—' : events.length} /><Kpi icon={<Sparkles />} label="Published" value={loading ? '—' : publishedEvents} /><Kpi icon={<Ticket />} label="Reservations" value={loading ? '—' : registrations.length} /><Kpi icon={<Layers3 />} label="Available capacity" value={loading ? '—' : totalCapacity || '—'} /></div><div className="admin-note"><ShieldCheck size={20} /><div><strong>Role switching is ready</strong><span>Use the role selector in the navigation to preview the Student, Organizer, and Admin experiences. Authentication and permissions can be connected when user accounts are enabled.</span></div></div></section>;
}

function Kpi({ icon, label, value }) { return <div className="kpi"><span className="kpi-icon">{icon}</span><span>{label}</span><strong>{value}</strong></div>; }
function EmptyState({ loading, error }) { return <div className="empty-state"><Sparkles size={23} /><strong>{loading ? 'Loading campus events…' : error ? 'Campus data is unavailable' : 'No events match your filters'}</strong><span>{error || 'Try another search or check back soon.'}</span></div>; }
function formatDate(value) { if (!value) return 'Date to be announced'; const date = new Date(value); if (!Number.isNaN(date.valueOf()) && String(value).includes('T')) return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); return String(value).replace(/\s*·\s*/g, ' · '); }

createRoot(document.getElementById('root')).render(<App />);
