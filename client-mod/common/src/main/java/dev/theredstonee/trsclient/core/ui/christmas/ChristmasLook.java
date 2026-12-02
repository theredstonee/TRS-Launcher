package dev.theredstonee.trsclient.core.ui.christmas;

import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.ColorMath;

public final class ChristmasLook {
	public static final int WOOD = 0xFF4A2C1C;
	public static final int WOOD_HOVER = 0xFF6B4027;
	public static final int WOOD_SEAM = 0xFF2E180D;
	public static final int WOOD_EDGE = 0xFF1C0F08;
	public static final int WOOD_GRAIN = 0xFF5A3822;
	public static final int BERRY = 0xFF6E1B2B;
	public static final int BERRY_HOVER = 0xFF8D2A3C;
	public static final int BERRY_SEAM = 0xFF4B1019;
	public static final int GOLD = 0xFFFFB650;
	public static final int SNOW = 0xFFECEEE4;

	private ChristmasLook() {
	}

	private static int hash(int x, int y, int seed) {
		int h = x * 374761393 + y * 668265263 + seed * 144665;
		h = (h ^ (h >>> 13)) * 1274126177;
		return h ^ (h >>> 16);
	}

	public static void planks(Canvas c, int x, int y, int w, int h, int base, int seam, int grain, int seed) {
		c.fill(x, y, x + w, y + h, base);
		for (int px = x + 16; px < x + w - 1; px += 16) c.fill(px, y, px + 1, y + h, seam);
		int marks = Math.max(2, w * h / 70);
		for (int i = 0; i < marks; i++) {
			int hv = hash(i, w, seed);
			int gx = x + 1 + Math.floorMod(hv, Math.max(1, w - 4));
			int gy = y + 1 + Math.floorMod(hv >>> 9, Math.max(1, h - 2));
			c.fill(gx, gy, Math.min(x + w - 1, gx + 2 + ((hv >>> 20) & 1)), gy + 1, grain);
		}
	}

	public static void lamp(Canvas c, int x, int y, int w, int h, float lit, float flash, boolean berry) {
		if (w < 4 || h < 4) return;
		float l = ColorMath.clamp01(lit);
		if (l > 0.02f) {
			c.fill(x - 1, y - 1, x + w + 1, y + h + 1, ColorMath.withAlpha(GOLD, Math.round(70 * l)));
			c.fill(x - 2, y - 2, x + w + 2, y + h + 2, ColorMath.withAlpha(GOLD, Math.round(26 * l)));
		}
		int edge = ColorMath.lerp(WOOD_EDGE, GOLD, l * 0.9f);
		c.fill(x, y, x + w, y + h, edge);
		int base = ColorMath.lerp(berry ? BERRY : WOOD, berry ? BERRY_HOVER : WOOD_HOVER, l);
		int seam = berry ? BERRY_SEAM : WOOD_SEAM;
		planks(c, x + 1, y + 1, w - 2, h - 2, base, seam, ColorMath.lerp(base, 0xFFFFFFFF, 0.1f), w * 31 + h);
		c.fill(x + 1, y + 1, x + w - 1, y + 2, ColorMath.lerp(base, 0xFFFFFFFF, 0.22f));
		c.fill(x + 1, y + h - 2, x + w - 1, y + h - 1, ColorMath.lerp(base, 0xFF000000, 0.35f));
		if (w >= 14) {
			int snow = ColorMath.withAlpha(SNOW, 0xE0);
			c.fill(x + 2, y, x + 2 + Math.min(10, w / 3), y + 2, snow);
			c.fill(x + w - 8, y, x + w - 4, y + 1, snow);
		}
		if (flash > 0.02f) c.fill(x + 1, y + 1, x + w - 1, y + h - 1, ColorMath.withAlpha(0xFFFFF1CC, Math.round(110 * flash)));
	}

	public static void toastPanel(Canvas c, int x, int y, int w, int h, float alpha) {
		c.fill(x - 2, y - 2, x + w + 2, y + h + 2, ColorMath.fade(0x30FFB650, alpha));
		c.fill(x, y, x + w, y + h, ColorMath.fade(WOOD_EDGE, alpha));
		planks(dev.theredstonee.trsclient.core.ui.FadeCanvas.of(c, alpha), x + 1, y + 1, w - 2, h - 2, WOOD, WOOD_SEAM, WOOD_GRAIN, w * 7 + h);
		c.fill(x + 1, y + 1, x + w - 1, y + 2, ColorMath.fade(WOOD_HOVER, alpha));
		c.fill(x + 3, y, x + 3 + Math.min(18, w / 4), y + 2, ColorMath.fade(SNOW, alpha));
		c.fill(x + w - 14, y, x + w - 6, y + 1, ColorMath.fade(SNOW, alpha));
	}

	public static void string(Canvas c, int x1, int x2, int y, float time, boolean animated) {
		c.fill(x1, y, x2, y + 1, 0xFF150B05);
		int step = 7;
		int[] cols = {LAMP, GOLD, 0xFFFFF1C4};
		int n = 0;
		for (int x = x1 + 3; x < x2 - 1; x += step) {
			int k = n++;
			boolean on = !animated || ((int) Math.floor(time * 2.4) + k) % 3 != 0;
			int col = cols[k % 3];
			c.fill(x, y + 1, x + 2, y + 3, on ? col : ColorMath.lerp(col, 0xFF000000, 0.65f));
			if (on) c.fill(x - 1, y, x + 3, y + 4, ColorMath.withAlpha(col, 0x30));
		}
	}

	private static final int LAMP = 0xFFFF4A38;
}
