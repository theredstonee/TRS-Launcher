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
const opened = new Set(Array.from({ length: Math.max(0, TODAY - 2) }, (_, i) => i + 1));
const tokens = new Map();
const joined = new Map();
const streams = new Set();

const state = () => ({
	active: true,
	endsAt: '2027-01-06T23:00:00Z',
	advent: { today: TODAY, total: 24, opened: [...opened] },
	gifts: {
		total: 12,
		found: [...found],
		...(found.size < 12 ? { nextHint: HINT } : {}),
	},
	badges: ['christmas2026'],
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
			if (opened.has(n)) return fail(res, 409, 'door_open');
			if (n > TODAY) return fail(res, 409, 'door_early');
			opened.add(n);
			say(`door ${n} -> ${opened.size}/24`);
			setTimeout(() => broadcast('christmas_updated', state()), 300);
			return send(res, 200, { opened: [...opened], reward: REWARDS[n] || { kind: 'sticker', id: `door_${n}`, name: { en: `Door ${n}`, de: `Türchen ${n}`, es: `Puerta ${n}` } } });
		}
		const gift = /^\/v1\/me\/christmas\/gifts\/([a-z0-9-]+)$/.exec(p);
		if (m === 'POST' && gift) {
			await readBody(req);
			if (!GIFTS.includes(gift[1])) return fail(res, 404, 'gift_unknown');
			found.add(gift[1]);
			say(`gift ${gift[1]} -> ${found.size}/12`);
			setTimeout(() => broadcast('christmas_updated', state()), 300);
			return send(res, 200, { found: [...found], count: found.size, complete: found.size >= 12 });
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
