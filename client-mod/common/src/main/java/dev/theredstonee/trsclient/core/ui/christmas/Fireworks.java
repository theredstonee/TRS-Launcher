package dev.theredstonee.trsclient.core.ui.christmas;

import dev.theredstonee.trsclient.core.christmas.Christmas;
import dev.theredstonee.trsclient.core.christmas.ChristmasOverlay;
import dev.theredstonee.trsclient.core.module.ChristmasModules;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

public final class Fireworks {
	private static final Fireworks SHARED = new Fireworks();
	private static final int[] COLORS = {0xFFFF4A38, 0xFFFFB650, 0xFFFFE3A0, 0xFFECEEE4, 0xFF2FD29A};

	public static volatile boolean forced;

	public static Fireworks shared() {
		return SHARED;
	}

	public static boolean wanted() {
		if (forced) return true;
		ChristmasModules m = ChristmasOverlay.modules();
		return m != null && m.fireworksOn() && Christmas.midnightWindow(Christmas.now());
	}

	private static final class Rocket {
		float x;
		float y;
		float vy;
		float goal;
		int color;
	}

	private static final class Spark {
		float x;
		float y;
		float vx;
		float vy;
		float life;
		int color;
	}

	private final List<Rocket> rockets = new ArrayList<Rocket>();
	private final List<Spark> sparks = new ArrayList<Spark>();
	private final Random random = new Random(2027);
	private float nextShot;
	private int bursts;

	public int bursts() {
		return bursts;
	}

	public String info() {
		return "Raketen " + rockets.size() + ", Funken " + sparks.size() + ", Zuendungen " + bursts + (rockets.isEmpty() ? "" : ", y " + rockets.get(0).y + "/" + rockets.get(0).goal);
	}

	public boolean any() {
		return !rockets.isEmpty() || !sparks.isEmpty();
	}

	public void advance(float dt, int width, int height, boolean launching) {
		float scale = height / 180f;
		dt = Math.min(dt, 0.2f);
		nextShot -= dt;
		if (launching && nextShot <= 0 && rockets.size() < 6) {
			shoot(width, height, 0.1f + random.nextFloat() * 0.8f);
			nextShot = 0.5f + random.nextFloat() * 0.9f;
		}
		for (int i = rockets.size() - 1; i >= 0; i--) {
			Rocket r = rockets.get(i);
			r.y += r.vy * dt * scale;
			if (r.y < r.goal) {
				burst(r);
				rockets.remove(i);
			}
		}
		for (int i = sparks.size() - 1; i >= 0; i--) {
			Spark s = sparks.get(i);
			s.x += s.vx * dt * scale;
			s.y += s.vy * dt * scale;
			s.vy += 22f * dt;
			s.life -= dt * 0.7f;
			if (s.life <= 0) sparks.remove(i);
		}
	}

	public void paint(int[] px, int width, int height) {
		int size = Math.max(1, Math.round(height / 180f));
		for (Rocket r : rockets) put(px, width, height, Math.round(r.x), Math.round(r.y), size, 4 * size, 0xFFFFE3A0, 1f);
		for (Spark s : sparks) {
			float alpha = Math.min(1f, s.life * 1.3f);
			int x = Math.round(s.x);
			int y = Math.round(s.y);
			put(px, width, height, x - size, y - size, 4 * size, 4 * size, s.color, alpha * 0.22f);
			put(px, width, height, x, y, 2 * size, 2 * size, s.color, alpha);
		}
	}

	private static void put(int[] px, int w, int h, int x, int y, int sw, int sh, int color, float alpha) {
		int a = Math.round(alpha * 256);
		for (int yy = Math.max(0, y); yy < Math.min(h, y + sh); yy++) {
			for (int xx = Math.max(0, x); xx < Math.min(w, x + sw); xx++) {
				int d = px[yy * w + xx];
				int rr = (((d >> 16) & 255) * (256 - a) + ((color >> 16) & 255) * a) >> 8;
				int gg = (((d >> 8) & 255) * (256 - a) + ((color >> 8) & 255) * a) >> 8;
				int bb = ((d & 255) * (256 - a) + (color & 255) * a) >> 8;
				px[yy * w + xx] = 0xFF000000 | (rr << 16) | (gg << 8) | bb;
			}
		}
	}

	public void shoot(int width, int height, float at) {
		Rocket r = new Rocket();
		r.x = width * at;
		r.y = height * 0.8f;
		r.vy = -(62 + random.nextFloat() * 26);
		r.goal = height * (0.12f + random.nextFloat() * 0.25f);
		r.color = COLORS[random.nextInt(COLORS.length)];
		rockets.add(r);
	}

	private void burst(Rocket r) {
		bursts++;
		for (int k = 0; k < 44; k++) {
			double a = k / 44.0 * 6.283;
			float v = 18 + random.nextFloat() * 26;
			Spark s = new Spark();
			s.x = r.x;
			s.y = r.y;
			s.vx = (float) Math.cos(a) * v;
			s.vy = (float) Math.sin(a) * v;
			s.life = 1f;
			s.color = r.color;
			sparks.add(s);
		}
	}

	public void clear() {
		rockets.clear();
		sparks.clear();
		nextShot = 0;
	}
}
