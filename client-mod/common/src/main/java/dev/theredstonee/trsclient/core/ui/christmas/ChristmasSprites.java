package dev.theredstonee.trsclient.core.ui.christmas;

import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.halloween.Sprites;

import java.util.HashMap;
import java.util.Map;

public final class ChristmasSprites {
	public static final int AMBER = 0xFFFFB650;
	public static final int AMBER_DARK = 0xFFC97A1F;
	public static final int CREAM = 0xFFFFE3A0;
	public static final int LAMP_RED = 0xFFFF4A38;
	public static final int RED_DARK = 0xFFA8211A;
	public static final int FIR = 0xFF2A8A64;
	public static final int FIR_DARK = 0xFF14503C;
	public static final int SNOW = 0xFFECEEE4;
	public static final int WOOD = 0xFF6B4027;
	public static final int WOOD_DARK = 0xFF3A2113;
	public static final int BERRY = 0xFF6E1B2B;

	private static final Map<String, Sprites.Sprite> ALL = new HashMap<String, Sprites.Sprite>();

	public static final Sprites.Sprite GIFT = add("gift", pal('y', AMBER, 'a', LAMP_RED, 'A', RED_DARK),
			"..yy..yy..", ".y..yy..y.", "..yyyyyy..", "aaaayyaaaa", "aaaayyaaaa", "yyyyyyyyyy", "aaaayyaaaa", "aaaayyaaaa", "AAAAyyAAAA", "AAAAyyAAAA");
	public static final Sprites.Sprite TREE = add("tree", pal('p', CREAM, 'g', FIR, 'G', FIR_DARK, 'r', LAMP_RED, 'y', AMBER, 'b', WOOD),
			"....pp....", "...pppp...", "....gg....", "...gggg...", "..ggrggg..", "....gg....", "..gggggg..", ".gggyggGg.", "..gggggg..",
			".gggggggg.", "ggrgggGggg", "....bb....", "....bb....");
	public static final Sprites.Sprite STAR = add("star", pal('y', AMBER, 'p', CREAM),
			"....yy....", "....yy....", "...pppp...", "yyyppppyyy", ".yyppppyy.", "..yyppyy..", "..yy..yy..", ".yy....yy.");
	public static final Sprites.Sprite CANDY = add("candy", pal('r', LAMP_RED, 'w', SNOW),
			"...rwrw...", "..rw..wr..", "..wr..rw..", "......wr..", ".....rw...", ".....wr...", ".....rw...", ".....wr...", ".....rw...", ".....wr...");
	public static final Sprites.Sprite BELL = add("bell", pal('y', AMBER, 'Y', AMBER_DARK, 'p', CREAM),
			"....yy....", "...yyyy...", "..yyppyy..", "..yyppyy..", ".yyyppyyy.", ".yyyyyyyy.", "yyyyyyyyyy", "YYYYYYYYYY", "....YY....", "....YY....");

	private ChristmasSprites() {
	}

	public static Sprites.Sprite get(String id) {
		return ALL.get(id);
	}

	public static void draw(Canvas c, Sprites.Sprite s, int x, int y, int px, float alpha) {
		Sprites.draw(c, s, x, y, px, alpha);
	}

	private static Sprites.Sprite add(String id, Map<Character, Integer> pal, String... rows) {
		int h = rows.length;
		int w = 0;
		for (String r : rows) w = Math.max(w, r.length());
		int[] px = new int[w * h];
		for (int y = 0; y < h; y++) {
			String r = rows[y];
			for (int x = 0; x < r.length(); x++) {
				Integer col = pal.get(Character.valueOf(r.charAt(x)));
				if (col != null) px[y * w + x] = col.intValue();
			}
		}
		Sprites.Sprite s = new Sprites.Sprite(id, w, h, px);
		ALL.put(id, s);
		return s;
	}

	private static Map<Character, Integer> pal(Object... kv) {
		Map<Character, Integer> m = new HashMap<Character, Integer>();
		for (int i = 0; i + 1 < kv.length; i += 2) m.put((Character) kv[i], (Integer) kv[i + 1]);
		return m;
	}
}
