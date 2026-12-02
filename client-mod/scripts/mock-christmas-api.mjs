#!/usr/bin/env node
// Lokale Attrappe der TRS API fuer Weihnachten 2026 im TRS Client - nur fuer Tests, nur 127.0.0.1.
//
//   node client-mod/scripts/mock-christmas-api.mjs [port=8797]
//   Spiel mit -PtrsApi=http://127.0.0.1:<port> -PtrsAutotest -PtrsAutotestOnly=christmas starten.
//
//   GET  /v1/me                         events ["christmas"], eventLook ["christmas"]
//   GET  /v1/me/christmas               Tuerchen (heute 5, 1-3 offen), Geschenke 5/12 mit Raetsel
//   POST /v1/me/christmas/doors/:n      409 door_open / door_early, sonst Belohnung + christmas_updated
//   POST /v1/me/christmas/gifts/:id     idempotent, unbekannt 404, beim 12. complete
//   GET  /v1/events/me                  SSE (hello, christmas_updated)
import http from 'node:http';
import crypto from 'node:crypto';

const port = Number(process.argv[2] || 8797);
const TODAY = Number(process.env.XMAS_TODAY || 5);
const say = (s) => console.log(`${new Date().toISOString()} ${s}`);

const GIFTS = [
	'gift-web-1', 'gift-web-2', 'gift-web-3', 'gift-web-4',
	'gift-launcher-1', 'gift-launcher-2', 'gift-launcher-3', 'gift-launcher-4',
	'gift-client-1', 'gift-client-2', 'gift-client-3', 'gift-client-4',
];
const REWARDS = {
	1: { kind: 'sticker', id: 'snowball', name: { en: 'Snowball', de: 'Schneeball', es: 'Bola de nieve' } },
	2: { kind: 'cape-color', id: 'fir_green', name: { en: 'Fir green', de: 'Tannengrün', es: 'Verde abeto' } },
	3: { kind: 'emote', id: 'jingle', name: { en: 'Jingle bell', de: 'Glöckchen', es: 'Campanilla' } },
	4: { kind: 'sticker', id: 'cinnamon_star', name: { en: 'Cinnamon star', de: 'Zimtstern', es: 'Estrella de canela' } },
	5: { kind: 'cape-color', id: 'berry_red', name: { en: 'Berry red', de: 'Beerenrot', es: 'Rojo baya' } },
};
const HINT = {
	en: 'The server list has a guest with a red hat.',
	de: 'Die Server-Liste hat einen Gast mit roter Mütze.',
	es: 'La lista de servidores tiene un invitado con gorro rojo.',
};
const found = new Set(GIFTS.slice(0, 5));
const opened = new Map();
for (let i = 1; i <= TODAY - 2; i++) opened.set(i, new Date().toISOString());
const tokens = new Map();
const joined = new Map();
const streams = new Set();

const doorState = (n) => (opened.has(n) ? 'open' : n > TODAY ? 'locked' : n === TODAY ? 'today' : 'missed');
const rewardOf = (n) => {
	const r = REWARDS[n] || { kind: 'sticker', id: `door_${n}`, name: { en: `Door ${n}`, de: `Türchen ${n}`, es: `Puerta ${n}` } };
	return { ...r, kind: r.kind === 'cape-color' ? 'cape' : r.kind, transferable: r.kind !== 'badge', available: true };
};
const state = () => ({
	active: true,
	doorsActive: true,
	startsAt: '2026-12-01T00:00:00+01:00',
	endsAt: '2027-01-06T23:59:59+01:00',
	catchUpEndsAt: '2027-01-13T23:59:59+01:00',
	newYearAt: '2027-01-01T00:00:00+01:00',
	today: TODAY,
	nextDoorAt: TODAY >= 24 ? null : new Date(Date.now() + 3600000).toISOString(),
	doors: Array.from({ length: 24 }, (_, i) => ({
		door: i + 1,
		big: i + 1 === 12 || i + 1 === 24,
		state: doorState(i + 1),
		opensAt: new Date(0).toISOString(),
		openedAt: opened.get(i + 1) || null,
		reward: opened.has(i + 1) ? rewardOf(i + 1) : null,
	})),
	gifts: {
		total: 12,
		found: [...found],
		hints: GIFTS.map((id) => ({ id, place: id.split('-')[1], hint: HINT })),
	},
	badges: ['christmas2026'],
	presents: { unopened: 0, unwrapFrom: '2026-12-24T00:00:00+01:00', canUnwrap: false },
});
function broadcast(event, data) {
	for (const r of streams) r.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function send(res, status, body) {
	res.writeHead(status, { 'Content-Type': 'application/json' });
	res.end(body == null ? '' : JSON.stringify(body));
}
const fail = (res, status, code) => send(res, status, { error: { code, message: code } });
function readBody(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		req.on('data', (c) => chunks.push(c));
		req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
		req.on('error', reject);
	});
}
function auth(req) {
	const m = /^Bearer (trs_[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '');
	return m ? tokens.get(m[1]) || null : null;
}

const server = http.createServer(async (req, res) => {
	const url = new URL(req.url, `http://127.0.0.1:${port}`);
	const p = url.pathname;
	const m = req.method;
	try {
		if (m === 'POST' && p === '/v1/auth/challenge') {
			await readBody(req);
			return send(res, 201, { serverId: crypto.randomBytes(20).toString('hex'), expiresAt: new Date(Date.now() + 60000).toISOString() });
		}
		if (m === 'POST' && p === '/session/minecraft/join') {
			const b = JSON.parse((await readBody(req)) || '{}');
			joined.set(b.serverId, { uuid: b.selectedProfile });
			res.writeHead(204);
			return res.end();
		}
		if (m === 'POST' && p === '/v1/auth/verify') {
			const b = JSON.parse((await readBody(req)) || '{}');
			const j = joined.get(b.serverId);
			if (!j) return fail(res, 403, 'not_joined');
			const token = 'trs_' + crypto.randomBytes(33).toString('base64url').slice(0, 43);
			const user = { uuid: j.uuid, name: b.username, settings: { showBadge: true, showCapeToOthers: true, shareServer: false }, events: ['christmas'], eventLook: ['christmas'] };
			tokens.set(token, user);
			say(`login ${b.username} (${j.uuid})`);
			return send(res, 200, { token, expiresAt: new Date(Date.now() + 86400000).toISOString(), user });
		}
		if (p.startsWith('/v1/events/')) {
			res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
			res.write('event: hello\ndata: {}\n\n');
			const iv = setInterval(() => res.write(': ping\n\n'), 15000);
			if (p === '/v1/events/me') streams.add(res);
			req.on('close', () => {
				clearInterval(iv);
				streams.delete(res);
			});
			return;
		}
		const user = auth(req);
		if (m === 'GET' && p === '/v1/me') return user ? send(res, 200, user) : fail(res, 401, 'unauthorized');
		if (p.startsWith('/v1/me/christmas') && !user) return fail(res, 401, 'unauthorized');
		if (m === 'GET' && p === '/v1/me/christmas') return send(res, 200, state());
		const door = /^\/v1\/me\/christmas\/doors\/(\d+)$/.exec(p);
		if (m === 'POST' && door) {
			await readBody(req);
			const n = Number(door[1]);
			if (n < 1 || n > 24) return fail(res, 404, 'door_unknown');
			if (opened.has(n)) return fail(res, 409, 'door_opened');
			if (n > TODAY) return fail(res, 409, 'door_early');
			opened.set(n, new Date().toISOString());
			say(`door ${n} -> ${opened.size}/24`);
			setTimeout(() => broadcast('christmas_updated', { type: 'christmas_updated', ...state() }), 300);
			return send(res, 200, { door: n, openedAt: opened.get(n), reward: rewardOf(n) });
		}
		const gift = /^\/v1\/me\/christmas\/gifts\/([a-z0-9-]+)$/.exec(p);
		if (m === 'POST' && gift) {
			await readBody(req);
			if (!GIFTS.includes(gift[1])) return fail(res, 404, 'gift_unknown');
			found.add(gift[1]);
			say(`gift ${gift[1]} -> ${found.size}/12`);
			setTimeout(() => broadcast('christmas_updated', { type: 'christmas_updated', ...state() }), 300);
			return send(res, 200, { found: [...found], count: found.size, complete: found.size >= 12, ...(found.size >= 12 ? { reward: { badge: 'gifthunter', cape: 'star_bearer' } } : {}) });
		}
		if (p === '/v1/presence') {
			await readBody(req);
			return send(res, 200, { ok: true });
		}
		if (m === 'POST' && p === '/v1/players/lookup') {
			await readBody(req);
			return send(res, 200, { players: [] });
		}
		if (m === 'GET' && p === '/v1/me/cosmetics') return send(res, 200, { emotes: [], hats: [], stickers: [] });
		if (m === 'GET' && p === '/v1/friends') return send(res, 200, { friends: [], requests: { incoming: [], outgoing: [] }, capeOffers: 0 });
		if (m === 'GET' && p === '/v1/blocks') return send(res, 200, { blocked: [] });
		if (m === 'GET' && p === '/v1/cape-offers') return send(res, 200, { incoming: [], outgoing: [] });
		if (m === 'GET' && p === '/v1/emotes') return send(res, 200, { emotes: [] });
		if (m === 'GET' && p === '/v1/capes') return send(res, 200, { capes: [] });
		if (m === 'GET' && p === '/v1/stickers') return send(res, 200, { stickers: [] });
		if (m === 'GET' && p === '/v1/chat/unread') return send(res, 200, { total: 0, conversations: [] });
		if (m === 'GET' && p === '/v1/chat/conversations') return send(res, 200, { conversations: [], nextCursor: null });
		if (m === 'GET' && p.startsWith('/v1/me/sanctions')) return send(res, 200, { sanctions: [], active: [] });
		say(`404 ${m} ${p}`);
		return fail(res, 404, 'not_found');
	} catch (e) {
		say(`error ${m} ${p}: ${e.message}`);
		if (!res.headersSent) fail(res, 500, 'internal');
	}
});
server.listen(port, '127.0.0.1', () => say(`TRS Weihnachts-Attrappe auf http://127.0.0.1:${port}`));
