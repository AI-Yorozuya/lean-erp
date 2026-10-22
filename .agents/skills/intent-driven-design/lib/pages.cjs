'use strict';
const actsOf = p => (p.actions || []).map(a => typeof a === 'object' ? a : { label: a });
const pageFiles = p => APP ? (APP.files[p.id] || []) : [];
const pagePath = (p, seen = new Set()) => { if (!APP || seen.has(p.id)) return null; seen.add(p.id); for (const f of pageFiles(p)) if (APP.routes[f]) return APP.routes[f]; for (const u of (p.used_by || [])) { const q = pageById(u), r = q && pagePath(q, seen); if (r) return r; } return null; };
const shortFile = f => inFront(f) ? frontRel(f) : f;
