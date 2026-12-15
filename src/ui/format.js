import { REUNION_TIME_ZONE } from '../config.js';

export function formatReunionTime(time) {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: REUNION_TIME_ZONE, hour: '2-digit', minute: '2-digit' }).format(time);
}
export function formatReunionDate(time, short = false) {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: REUNION_TIME_ZONE, day: '2-digit', month: 'short',
    ...(short ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit'
  }).format(time).replace(',', ' ·');
}
export function cleanPlace(place) { return place.replace(/^(\d+(?:\.\d+)? km [A-Z]+ of )/i, ''); }
export function escapeHtml(value) { return value.replace(/[&<>'\"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[c])); }
