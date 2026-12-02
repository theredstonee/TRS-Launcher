package dev.theredstonee.trsclient.core.ui.christmas;

import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.ColorMath;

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
	private long last;
	private float nextShot;
	private int bursts;

	public int bursts() {
		return bursts;
	}

	public boolean any() {
		return !rockets.isEmpty() || !sparks.isEmpty();
	}

	public void draw(Canvas c, int width, int height, boolean launching) {
		long now = System.nanoTime();
		float dt = last == 0 ? 0.05f : Math.min(0.1f, (now - last) / 1e9f);
		last = now;
		draw(c, width, height, launching, dt);
	}

	public void draw(Canvas c, int width, int height, boolean launching, float dt) {
		float scale = height / 180f;
		nextShot -= dt;
		if (launching && nextShot <= 0 && rockets.size() < 6) {
			shoot(width, height, 0.1f + random.nextFloat() * 0.8f);
			nextShot = 0.5f + random.nextFloat() * 0.9f;
		}
		for (int i = rockets.size() - 1; i >= 0; i--) {
			Rocket r = rockets.get(i);
			r.y += r.vy * dt * scale;
			c.fill(Math.round(r.x), Math.round(r.y), Math.round(r.x) + 1, Math.round(r.y) + 3, 0xFFFFE3A0);
			if (r.y < r.goal) {
				burst(r, scale);
				rockets.remove(i);
			}
		}
		for (int i = sparks.size() - 1; i >= 0; i--) {
			Spark s = sparks.get(i);
			s.x += s.vx * dt * scale;
			s.y += s.vy * dt * scale;
			s.vy += 22f * dt;
			s.life -= dt * 0.7f;
			if (s.life <= 0) {
				sparks.remove(i);
				continue;
			}
			int px = Math.max(1, Math.round(scale));
			c.fill(Math.round(s.x), Math.round(s.y), Math.round(s.x) + px, Math.round(s.y) + px, ColorMath.fade(s.color, Math.min(1f, s.life * 1.2f)));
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

	private void burst(Rocket r, float scale) {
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
		last = 0;
		nextShot = 0;
	}
}
