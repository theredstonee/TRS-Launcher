package dev.theredstonee.trsclient.core.ui.christmas;

import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.TextureRef;
import dev.theredstonee.trsclient.core.ui.Textures;

import java.util.ArrayList;
import java.util.List;

public final class ChristmasScene {
	public static final double TICK = 0.08;
	private static final ChristmasScene SHARED = new ChristmasScene("christmas/scene");

	public static ChristmasScene shared() {
		return SHARED;
	}

	private static final class Rng {
		private int a;

		Rng(int seed) {
			a = seed;
		}

		double next() {
			a += 0x6D2B79F5;
			int t = (a ^ (a >>> 15)) * (1 | a);
			t = (t + ((t ^ (t >>> 7)) * (61 | t))) ^ t;
			return ((t ^ (t >>> 14)) & 0xFFFFFFFFL) / 4294967296.0;
		}
	}

	private static final class Star {
		int x;
		int y;
		double phase;
		boolean big;
	}

	private static final class Bulb {
		int x;
		int y;
		int index;
		int color;
	}

	private static final class Flake {
		double x;
		double y;
		double speed;
		double phase;
		int size;
		float alpha;
	}

	private static final int[] LIGHT = {0xFFFF4A38, 0xFFFFB650, 0xFFFFF1C4};
	private static final int[] LIGHT_OFF = {0xFF6E1B16, 0xFF6B4818, 0xFF5D5640};

	private final String textureName;
	private int cols = -1;
	private int rows = -1;
	private int texel = 1;
	private int[] bg;
	private int[] frame;
	private TextureRef texture;
	private final List<Star> stars = new ArrayList<Star>();
	private final List<Bulb> treeBulbs = new ArrayList<Bulb>();
	private final List<Bulb> wireBulbs = new ArrayList<Bulb>();
	private final List<Flake> flakes = new ArrayList<Flake>();
	private double u;
	private int hutX;
	private int hutW;
	private int groundY;
	private int treeX;
	private int treeTop;
	private int lamp1;
	private int lamp2;
	private int wallTop;
	private int chimneyX;
	private long lastNanos;
	private double acc;
	private double seconds;
	private boolean dirty = true;
	private boolean wasAnimated = true;
	private float avgMicros;
	private int frames;

	public ChristmasScene(String textureName) {
		this.textureName = textureName;
	}

	public float averageMicros() {
		return avgMicros;
	}

	public void setSeconds(double s) {
		seconds = Math.max(0, s);
		dirty = true;
	}

	static int texelFor(int width, int height) {
		return Math.max(1, Math.round(height / 180f));
	}

	public void draw(Canvas c, int width, int height, boolean animated) {
		if (width <= 0 || height <= 0) return;
		long start = System.nanoTime();
		int t = texelFor(width, height);
		int cw = (width + t - 1) / t;
		int rw = (height + t - 1) / t;
		if (cw != cols || rw != rows) layout(cw, rw, t);
		if (animated != wasAnimated) {
			wasAnimated = animated;
			dirty = true;
		}
		advance(start, animated);
		if (dirty) {
			dirty = false;
			compose(animated ? seconds : 1.35, animated);
			Textures.Store store = Textures.store();
			texture = store != null && c.images() ? store.upload(textureName, cols, rows, frame) : null;
		}
		if (texture != null) {
			c.push();
			c.scale(texel);
			c.image(texture, 0, 0, cols, rows, 0xFFFFFFFF);
			c.pop();
		} else {
			c.fill(0, 0, width, height, 0xFF0B1F24);
			c.fill(0, height * 3 / 4, width, height, 0xFFC9D9D6);
		}
		float us = (System.nanoTime() - start) / 1000f;
		frames++;
		avgMicros = frames == 1 ? us : avgMicros + (us - avgMicros) * 0.05f;
	}

	private void advance(long now, boolean animated) {
		double dt = lastNanos == 0 ? TICK : (now - lastNanos) / 1e9;
		lastNanos = now;
		if (dt < 0 || dt > 0.5) dt = TICK;
		if (!animated) return;
		seconds += dt;
		acc += dt;
		if (acc >= TICK) {
			acc = acc % TICK;
			dirty = true;
		}
	}

	// Aufbau

	private int sc(double v) {
		return (int) Math.round(v * u);
	}

	private void layout(int w, int h, int t) {
		cols = w;
		rows = h;
		texel = t;
		u = h / 180.0;
		bg = new int[w * h];
		frame = new int[w * h];
		stars.clear();
		treeBulbs.clear();
		wireBulbs.clear();
		flakes.clear();
		Rng r = new Rng(11);
		groundY = sc(142);
		// Himmel
		int[] bands = {0xFF06121A, 0xFF08171D, 0xFF0B1F24, 0xFF0F2A2B, 0xFF143633, 0xFF1B4439};
		int bandH = Math.max(2, sc(20));
		for (int i = 0; i < bands.length; i++) rect(bg, 0, i * bandH, w, bandH, bands[i], 1f);
		for (int i = 1; i < bands.length; i++) {
			int y = i * bandH;
			for (int x = 0; x < w; x++) {
				if (x % 2 == 0) pix(bg, x, y - 1, bands[i], 1f);
				if (x % 4 == 0) pix(bg, x, y - 2, bands[i], 1f);
			}
		}
		int starCount = Math.max(24, (int) (64 * (w * (double) h) / (320.0 * 180.0)));
		for (int i = 0; i < starCount; i++) {
			Star s = new Star();
			s.x = (int) (r.next() * w);
			s.y = (int) (r.next() * sc(86));
			s.phase = r.next() * 6.28;
			s.big = r.next() < .14;
			stars.add(s);
			pix(bg, s.x, s.y, 0xFFCFE6DC, (float) (.35 + r.next() * .5));
		}
		// Mond
		int mx = (int) Math.round(w * 0.82);
		int my = sc(30);
		int mr = Math.max(4, sc(10));
		int halo = (int) (mr * 2.4);
		for (int y = -halo; y <= halo; y++) {
			for (int x = -halo; x <= halo; x++) {
				int d = x * x + y * y;
				if (d > mr * mr && d <= halo * halo) pix(bg, mx + x, my + y, 0xFFF3EDCF, 0.022f);
			}
		}
		for (int y = -mr; y <= mr; y++) {
			for (int x = -mr; x <= mr; x++) {
				int d = x * x + y * y;
				double bx = x - mr * 0.5;
				double by = y + mr * 0.2;
				if (d <= mr * mr && bx * bx + by * by > mr * mr * 0.81) pix(bg, mx + x, my + y, 0xFFF3EDCF, 1f);
			}
		}
		// Huegel
		for (int x = 0; x < w; x++) {
			int y = ridge(x);
			rect(bg, x, y, 1, h - y, 0xFF16403A, 1f);
			pix(bg, x, y, 0xFF35665F, 1f);
		}
		for (double x = 2; x < w; x += sc(6) + r.next() * sc(7)) {
			int fh = (int) Math.max(6, sc(14 + r.next() * 14));
			fir(bg, (int) x, ridge((int) x) + 2, fh, 0xFF0C2824, 0xFF12332E, 0xFF35665F, false, null);
		}
		for (int x = 0; x < w; x++) {
			int y0 = ridge(x) + 2;
			int[][] layer = {{0, sc(118), 0xFF244D48}, {sc(118), sc(130), 0xFF33605A}, {sc(130), groundY, 0xFF4B7B77}};
			for (int[] l : layer) {
				int s = Math.max(y0, l[0]);
				int e = Math.min(l[1], groundY);
				if (e > s) rect(bg, x, s, 1, e - s, l[2], 1f);
			}
		}
		rect(bg, 0, groundY, w, h - groundY, 0xFF9DB4B5, 1f);
		rect(bg, 0, groundY + sc(3), w, h - groundY - sc(3), 0xFFB4C7C6, 1f);
		rect(bg, 0, groundY + sc(13), w, h - groundY - sc(13), 0xFFC9D9D6, 1f);
		for (int x = 0; x < w; x++) {
			int y = sc(174) + (int) Math.round(1.6 * u * Math.sin(x / u * .05));
			rect(bg, x, y, 1, h - y, 0xFFE2ECE8, 1f);
			pix(bg, x, y, 0xFFF3F8F5, 1f);
		}
		// Hütte
		hutX = (int) Math.round(w * 0.13);
		hutW = sc(60);
		wallTop = sc(118);
		lamp1 = hutX + hutW + sc(20);
		lamp2 = lamp1 + sc(40);
		treeX = (int) Math.round(w * 0.70);
		hut(r);
		// Pfuetzen
		puddle(hutX + hutW / 2, sc(148), sc(20), sc(5));
		puddle(hutX + sc(13), sc(147), sc(9), sc(3));
		puddle(hutX + hutW - sc(13), sc(147), sc(9), sc(3));
		puddle(lamp1, sc(146), sc(15), sc(4));
		puddle(lamp2, sc(146), sc(15), sc(4));
		puddle(treeX, sc(150), sc(44), sc(6));
		// Gleis
		rect(bg, 0, sc(165), w, 1, 0xFFA5B0B6, 1f);
		rect(bg, 0, sc(166), w, 1, 0xFF6B757C, 1f);
		for (int x = 2; x < w; x += sc(10)) rect(bg, x, sc(167), Math.max(2, sc(4)), Math.max(1, sc(2)), 0xFF4A2C1C, 1f);
		// Laternen
		int[] lamps = {lamp1, lamp2};
		for (int lx : lamps) {
			rect(bg, lx, sc(122), Math.max(1, sc(2)), sc(20), 0xFF2A1608, 1f);
			rect(bg, lx - sc(2), sc(114), sc(6), sc(8), 0xFF2A1608, 1f);
			rect(bg, lx - sc(3), sc(112), sc(8), Math.max(1, sc(2)), 0xFFD5E2DE, 1f);
			rect(bg, lx - sc(2), sc(141), sc(6), Math.max(1, sc(2)), 0xFFD5E2DE, 1f);
		}
		// Girlande
		int[][] wire = {
				{hutX + hutW + sc(4), wallTop, lamp1, sc(115), sc(2)},
				{lamp1, sc(115), lamp2, sc(115), sc(6)},
				{lamp2, sc(115), treeX - sc(24), sc(128), sc(5)}};
		int idx = 0;
		for (int[] seg : wire) {
			int n = (int) Math.round(Math.hypot(seg[2] - seg[0], seg[3] - seg[1]));
			for (int i = 0; i <= n; i++) {
				double f = n == 0 ? 0 : i / (double) n;
				int x = (int) Math.round(seg[0] + (seg[2] - seg[0]) * f);
				int y = (int) Math.round(seg[1] + (seg[3] - seg[1]) * f + seg[4] * 4 * f * (1 - f));
				pix(bg, x, y, 0xFF150B05, 1f);
				if (i % Math.max(3, sc(6)) == sc(3) % Math.max(3, sc(6))) {
					Bulb b = new Bulb();
					b.x = x;
					b.y = y + 1;
					b.index = idx++;
					b.color = b.index % 3;
					wireBulbs.add(b);
				}
			}
		}
		// Baum
		int th = sc(94);
		int ty = sc(146);
		int[] shape = fir(bg, treeX, ty, th, 0xFF0F4A38, 0xFF1A6A50, 0xFFDBE8E3, true, null);
		treeTop = ty - th;
		int lamps2 = Math.max(16, (int) (26 * u));
		for (int k = 0; k < lamps2; k++) {
			int y = treeTop + sc(8) + (int) ((k + 1.0) / (lamps2 + 1) * (th - sc(14)));
			double half = widthAt(y - treeTop, th);
			Bulb b = new Bulb();
			b.x = (int) Math.round(treeX + Math.sin(k * 1.15) * half * .8);
			b.y = y;
			b.color = k % 3;
			b.index = k;
			treeBulbs.add(b);
		}
		rect(bg, treeX - 1, treeTop - sc(7), Math.max(2, sc(3)), sc(7), 0xFFFFB650, 1f);
		rect(bg, treeX - sc(4), treeTop - sc(4), sc(9), Math.max(2, sc(3)), 0xFFFFB650, 1f);
		rect(bg, treeX - 1, treeTop - sc(5), Math.max(2, sc(3)), Math.max(2, sc(3)), 0xFFFFE3A0, 1f);
		int[][] gifts = {{-21, 9, 7, 0xFFFF4A38, 0xFFFFE3A0}, {-11, 7, 5, 0xFFECEEE4, 0xFFFF4A38}, {12, 10, 8, 0xFFFFB650, 0xFFFF4A38}, {23, 7, 5, 0xFF2A8A64, 0xFFFFE3A0}};
		for (int[] g : gifts) {
			int gx = treeX + sc(g[0]);
			int gw = Math.max(3, sc(g[1]));
			int gh = Math.max(3, sc(g[2]));
			int gyy = sc(147) - gh;
			rect(bg, gx, gyy, gw, gh, g[3], 1f);
			rect(bg, gx + gw / 2, gyy, Math.max(1, sc(1)), gh, g[4], 1f);
			rect(bg, gx, gyy + gh / 2 - 1, gw, Math.max(1, sc(1)), g[4], 1f);
		}
		for (int i = 0; i < (int) Math.max(40, 90 * (w * (double) h) / (320.0 * 180.0)); i++) {
			Flake f = new Flake();
			f.x = r.next() * w;
			f.y = r.next() * h;
			f.speed = (6 + r.next() * 14) * u;
			f.phase = r.next() * 6;
			f.size = r.next() < .2 ? 2 : 1;
			f.alpha = (float) (.4 + r.next() * .5);
			flakes.add(f);
		}
		dirty = true;
	}

	private double widthAt(int y, int h) {
		int trunk = Math.max(2, (int) Math.round(h * .08));
		int tiers = Math.max(3, (int) Math.round(h / (9 * u)));
		double tw = h * .34;
		double t = Math.min(1.0, y / (double) (h - trunk));
		int tier = Math.min(tiers - 1, (int) Math.floor(t * tiers));
		double tt = t * tiers - tier;
		double base = (tier + 1.0) / tiers;
		return Math.max(1, Math.round(tw * (base * .55 + tt * base * .45)));
	}

	private int[] fir(int[] ctx, int cx, int by, int h, int c0, int c1, int snow, boolean withSnow, Object unused) {
		int tiers = Math.max(3, (int) Math.round(h / (9 * u)));
		double tw = h * .34;
		int trunk = Math.max(2, (int) Math.round(h * .08));
		int top = by - h;
		for (int y = 0; y < h - trunk; y++) {
			double t = y / (double) (h - trunk);
			int tier = Math.min(tiers - 1, (int) Math.floor(t * tiers));
			double tt = t * tiers - tier;
			double base = (tier + 1.0) / tiers;
			int half = (int) Math.max(1, Math.round(tw * (base * .55 + tt * base * .45)));
			double ttf = t * tiers - Math.floor(t * tiers);
			rect(ctx, cx - half, top + y, half * 2 + 1, 1, c0, 1f);
			if (y % 3 != 0) rect(ctx, cx - half + 1, top + y, Math.max(1, (int) Math.round(half * .5)), 1, c1, 1f);
			if (withSnow && ttf < .17) rect(ctx, cx - half, top + y, half * 2 + 1, 1, snow, 1f);
			else if (!withSnow && ttf < .17 && h > sc(10)) rect(ctx, cx - half, top + y, half * 2 + 1, 1, snow, 0.8f);
		}
		rect(ctx, cx - 1, by - trunk, 3, trunk, 0xFF3A2113, 1f);
		return new int[]{top, h - trunk};
	}

	private int ridge(int x) {
		double xu = x / u;
		double v = 100 + 7 * Math.sin(xu * .028 + 1) + 4 * Math.sin(xu * .07) + (xu < 140 ? (140 - xu) * .04 : 0);
		return (int) Math.round(v * u);
	}

	private void puddle(int cx, int cy, int rx, int ry) {
		for (int k = 0; k < 3; k++) {
			double s = 1 - k * .25;
			for (double dy = -ry * s; dy <= ry * s; dy++) {
				double hw = rx * s * Math.sqrt(Math.max(0, 1 - (dy / (ry * s)) * (dy / (ry * s))));
				rect(bg, (int) Math.round(cx - hw), (int) Math.round(cy + dy), (int) Math.round(hw * 2), 1, 0xFFFFB650, 0.07f);
			}
		}
	}

	private void hut(Rng r) {
		int cw = hutW;
		int gy = groundY;
		rect(bg, hutX, wallTop, cw, gy - wallTop, 0xFF4A2C1C, 1f);
		int step = Math.max(2, sc(3));
		for (int y = wallTop + Math.max(1, sc(2)); y < gy; y += step) rect(bg, hutX, y, cw, 1, 0xFF2E180D, 1f);
		for (int y = wallTop; y < gy; y += step) {
			rect(bg, hutX - 1, y, 2, Math.max(1, sc(2)), 0xFF6B4027, 1f);
			rect(bg, hutX + cw - 1, y, 2, Math.max(1, sc(2)), 0xFF6B4027, 1f);
		}
		int apexY = sc(97);
		int midX = hutX + cw / 2;
		int rh = wallTop - apexY + sc(3);
		for (int i = 0; i <= rh; i++) {
			int half = (int) Math.round(i * 1.75);
			rect(bg, midX - half, apexY + i, half * 2 + 1, 1, 0xFF8FA6A6, 1f);
		}
		for (int i = 0; i <= rh - sc(2); i++) {
			int half = (int) Math.round(i * 1.75);
			rect(bg, midX - half + 1, apexY + i, Math.max(1, half * 2 - 1), 1, 0xFFD5E2DE, 1f);
		}
		rect(bg, hutX - sc(7), wallTop, cw + sc(14), 1, 0xFF3A2113, 1f);
		for (int x = hutX - sc(4); x < hutX + cw + sc(4); x += sc(4) + (int) (r.next() * sc(3))) {
			rect(bg, x, wallTop + 1, 1, sc(2) + (int) (r.next() * sc(3)), 0xFFE8F1F0, 1f);
		}
		chimneyX = hutX + cw * 3 / 4 + sc(4);
		rect(bg, chimneyX, sc(96), sc(7), sc(13), 0xFF3D2B26, 1f);
		rect(bg, chimneyX - 1, sc(94), sc(9), sc(2), 0xFFD5E2DE, 1f);
		int doorX = hutX + cw / 2 - sc(4);
		rect(bg, doorX, sc(130), sc(9), gy - sc(130), 0xFF2D1809, 1f);
		rect(bg, doorX + sc(7), sc(136), Math.max(1, sc(1)), Math.max(1, sc(1)), 0xFFFFB650, 1f);
		int wx = doorX + sc(2);
		rect(bg, wx, sc(132), sc(5), sc(5), 0xFF2A8A64, 1f);
		rect(bg, wx + 1, sc(133), Math.max(1, sc(3)), Math.max(1, sc(3)), 0xFF2D1809, 1f);
		pix(bg, wx, sc(132), 0xFFFF4A38, 1f);
		pix(bg, wx + sc(4), sc(136), 0xFFFF4A38, 1f);
		pix(bg, wx + sc(2), sc(131), 0xFFFF4A38, 1f);
		int[] wxs = {hutX + sc(7), hutX + cw - sc(16)};
		for (int x : wxs) {
			rect(bg, x - 1, sc(123), sc(11), sc(9), 0xFF2A1608, 1f);
			rect(bg, x - 2, sc(132), sc(13), Math.max(1, sc(1)), 0xFFD5E2DE, 1f);
		}
	}

	// Zeichnen

	private void rect(int[] t, int x, int y, int w, int h, int color, float alpha) {
		int x0 = Math.max(0, x);
		int y0 = Math.max(0, y);
		int x1 = Math.min(cols, x + w);
		int y1 = Math.min(rows, y + h);
		for (int yy = y0; yy < y1; yy++) {
			for (int xx = x0; xx < x1; xx++) put(t, xx, yy, color, alpha);
		}
	}

	private void pix(int[] t, int x, int y, int color, float alpha) {
		if (x < 0 || y < 0 || x >= cols || y >= rows) return;
		put(t, x, y, color, alpha);
	}

	private void put(int[] t, int x, int y, int color, float alpha) {
		int i = y * cols + x;
		if (alpha >= 0.999f) {
			t[i] = 0xFF000000 | color;
			return;
		}
		int d = t[i];
		int a = Math.round(alpha * 256);
		int rr = (((d >> 16) & 255) * (256 - a) + ((color >> 16) & 255) * a) >> 8;
		int gg = (((d >> 8) & 255) * (256 - a) + ((color >> 8) & 255) * a) >> 8;
		int bb = ((d & 255) * (256 - a) + (color & 255) * a) >> 8;
		t[i] = 0xFF000000 | (rr << 16) | (gg << 8) | bb;
	}

	private double lastFirework;

	private void compose(double t, boolean animated) {
		System.arraycopy(bg, 0, frame, 0, bg.length);
		for (Star s : stars) if (s.big) pix(frame, s.x, s.y, 0xFFFFFFFF, (float) (.5 + .5 * Math.sin(t * 2 + s.phase)));
		double fl = .5 + .5 * Math.sin(t * 5) * Math.sin(t * 3.1);
		int[] wxs = {hutX + sc(7), hutX + hutW - sc(16)};
		for (int x : wxs) {
			rect(frame, x, sc(124), sc(9), sc(7), 0xFFFFB650, 1f);
			rect(frame, x, sc(124), sc(9), sc(7), 0xFFFFD98A, (float) (.3 + .2 * fl));
			rect(frame, x + sc(4), sc(124), Math.max(1, sc(1)), sc(7), 0xFF2A1608, 1f);
			rect(frame, x, sc(127), sc(9), Math.max(1, sc(1)), 0xFF2A1608, 1f);
		}
		int[] lamps = {lamp1, lamp2};
		for (int lx : lamps) {
			rect(frame, lx - 1, sc(115), sc(4), sc(6), 0xFFFFB650, 1f);
			rect(frame, lx - 1, sc(115), sc(4), sc(6), 0xFFFFD98A, (float) (.25 + .2 * fl));
			rect(frame, lx - sc(5), sc(111), sc(12), sc(14), 0xFFFFB650, 0.09f);
		}
		for (int i = 0; i < 7; i++) {
			double ph = (t * .22 + i / 7.0) % 1;
			double y = sc(93) - ph * sc(34);
			double x = chimneyX + sc(3) + Math.sin(ph * 6 + i) * sc(3) + ph * sc(8);
			int s = (int) Math.max(1, sc(2 + (int) (ph * 4)));
			rect(frame, (int) Math.round(x), (int) Math.round(y), s, s, 0xFFB7C7C7, (float) (.5 * (1 - ph)));
		}
		double puls = .5 + .5 * Math.sin(t * 2.4);
		rect(frame, treeX - sc(2), treeTop - sc(6), sc(5), sc(5), 0xFFFFE3A0, (float) (.4 + .4 * puls));
		rect(frame, treeX - sc(5), treeTop - sc(9), sc(11), sc(11), 0xFFFFB650, (float) (.1 + .12 * puls));
		int sz = Math.max(2, sc(2));
		for (Bulb b : treeBulbs) bulb(b, t, 3, sz);
		for (Bulb b : wireBulbs) bulb(b, t, 2.4, sz);
		double ph = t % 26;
		if (ph < 13) cart(-sc(30) + ph / 13 * (cols + sc(60)));
		Fireworks fw = Fireworks.shared();
		boolean launching = animated && Fireworks.wanted();
		if (animated) {
			float dt = lastFirework == 0 ? 0.08f : (float) Math.max(0, Math.min(0.2, t - lastFirework));
			lastFirework = t;
			fw.advance(dt, cols, rows, launching);
		}
		if (launching || fw.any()) fw.paint(frame, cols, rows);
		for (Flake f : flakes) {
			double y = (f.y + t * f.speed) % rows;
			double x = (f.x + Math.sin(y * .05 / u + f.phase) * 3 * u + cols) % cols;
			int s = Math.max(1, (int) Math.round(f.size * Math.max(1, u * 0.8)));
			rect(frame, (int) Math.round(x), (int) Math.round(y), s, s, 0xFFEEF6F3, f.alpha);
		}
	}

	private void bulb(Bulb b, double t, double rate, int sz) {
		boolean on = ((int) Math.floor(t * rate) + b.index) % (rate > 2.7 ? 4 : 3) != 0;
		int col = on ? LIGHT[b.color] : LIGHT_OFF[b.color];
		rect(frame, b.x, b.y, sz, sz, col, 1f);
		if (on) rect(frame, b.x - 1, b.y - 1, sz + 2, sz + 2, LIGHT[b.color], 0.22f);
	}

	private void cart(double x) {
		int cx = (int) Math.round(x);
		int cy = sc(156);
		rect(frame, cx, cy, sc(18), sc(7), 0xFF5F6C76, 1f);
		rect(frame, cx, cy, sc(18), Math.max(1, sc(1)), 0xFF7D8A94, 1f);
		rect(frame, cx + 1, cy + sc(7), sc(16), Math.max(1, sc(1)), 0xFF46535C, 1f);
		rect(frame, cx + sc(2), cy + sc(8), sc(4), sc(3), 0xFF1C2328, 1f);
		rect(frame, cx + sc(12), cy + sc(8), sc(4), sc(3), 0xFF1C2328, 1f);
		rect(frame, cx + sc(3), cy - sc(4), sc(5), sc(4), 0xFFFF4A38, 1f);
		rect(frame, cx + sc(5), cy - sc(4), Math.max(1, sc(1)), sc(4), 0xFFFFE3A0, 1f);
		rect(frame, cx + sc(9), cy - sc(3), sc(5), sc(3), 0xFFECEEE4, 1f);
		rect(frame, cx + sc(13), cy - sc(2), sc(4), sc(2), 0xFF2A8A64, 1f);
	}
}
