package dev.theredstonee.trsclient.core.christmas;

import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.Hits;
import dev.theredstonee.trsclient.core.ui.christmas.ChristmasSprites;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class Gifts {
	public static final List<String> ALL = Collections.unmodifiableList(Arrays.asList(
			"gift-web-1", "gift-web-2", "gift-web-3", "gift-web-4",
			"gift-launcher-1", "gift-launcher-2", "gift-launcher-3", "gift-launcher-4",
			"gift-client-1", "gift-client-2", "gift-client-3", "gift-client-4"));
	public static final List<String> CLIENT_IDS = Collections.unmodifiableList(Arrays.asList(
			"gift-client-1", "gift-client-2", "gift-client-3", "gift-client-4"));
	public static final String CLIENT_TITLE = "gift-client-1";
	public static final String CLIENT_OPTIONS = "gift-client-2";
	public static final String CLIENT_SERVERS = "gift-client-3";
	public static final String CLIENT_LOADING = "gift-client-4";
	public static final int TOTAL = 12;
	public static final int SIZE = 12;
	static final float POP_SECONDS = 0.8f;
	static final float DWELL_SECONDS = 0.9f;

	private static final class Anim {
		float hover;
		float pop = -1;
		float dwell;
		long last;
	}

	private static final Map<String, Anim> ANIM = new HashMap<String, Anim>();

	private Gifts() {
	}

	public static boolean valid(String id) {
		return id != null && ALL.contains(id);
	}

	public static boolean draw(Canvas c, Hits hits, final String id, int cx, int cy, int mouseX, int mouseY) {
		return draw(c, hits, id, cx, cy, mouseX, mouseY, false);
	}

	public static boolean drawDwell(Canvas c, String id, int cx, int cy, int mouseX, int mouseY) {
		return draw(c, null, id, cx, cy, mouseX, mouseY, true);
	}

	private static boolean draw(Canvas c, Hits hits, final String id, int cx, int cy, int mouseX, int mouseY, boolean dwell) {
		if (!valid(id) || !Christmas.active()) return false;
		ChristmasService service = ChristmasService.get();
		service.ensure();
		Anim a = ANIM.get(id);
		boolean popping = a != null && a.pop >= 0;
		if (!popping && !service.giftVisible(id)) return false;
		if (a == null) {
			a = new Anim();
			ANIM.put(id, a);
		}
		long now = System.nanoTime();
		float dt = a.last == 0 ? 0f : Math.min(0.1f, (now - a.last) / 1e9f);
		a.last = now;
		int half = SIZE / 2;
		boolean over = !popping && mouseX >= cx - half - 1 && mouseX < cx + half + 1 && mouseY >= cy - half - 1 && mouseY < cy + half + 1;
		a.hover = over ? Math.min(1f, a.hover + dt / 0.3f) : Math.max(0f, a.hover - dt / 0.3f);
		float scale = 1f + 0.25f * smooth(a.hover);
		float alpha = 0.55f + 0.45f * a.hover;
		if (dwell && !popping) {
			a.dwell = over ? a.dwell + dt : Math.max(0f, a.dwell - dt * 2f);
			if (a.dwell >= DWELL_SECONDS) {
				a.dwell = 0;
				a.pop = 0f;
				popping = true;
				service.findGift(id);
			}
		}
		if (popping) {
			a.pop += dt;
			float p = Math.min(1f, a.pop / POP_SECONDS);
			scale = p < 0.35f ? 1.25f + p / 0.35f * 0.35f : 1.6f * (1f - (p - 0.35f) / 0.65f);
			alpha = 1f - Math.max(0f, (p - 0.3f) / 0.7f);
			if (p >= 1f) {
				a.pop = -1;
				return false;
			}
		}
		c.push();
		c.translate(cx, cy);
		c.scale(Math.max(0.05f, scale));
		ChristmasSprites.draw(c, ChristmasSprites.GIFT, -half, -half, 1, alpha);
		c.pop();
		if (dwell && !popping && a.dwell > 0f) {
			int w = Math.round(SIZE * Math.min(1f, a.dwell / DWELL_SECONDS));
			c.fill(cx - half, cy + half + 2, cx - half + w, cy + half + 3, 0xFFFFE3A0);
		}
		if (!popping && hits != null) {
			final Anim anim = a;
			hits.add(cx - half - 1, cy - half - 1, SIZE + 2, SIZE + 2, new Runnable() {
				@Override
				public void run() {
					if (anim.pop >= 0) return;
					anim.pop = 0f;
					ChristmasService.get().findGift(id);
				}
			});
		}
		return true;
	}

	static void resetAnimations() {
		ANIM.clear();
	}

	private static float smooth(float t) {
		return t * t * (3 - 2 * t);
	}
}
