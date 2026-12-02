package dev.theredstonee.trsclient.core.ui.menu;

import dev.theredstonee.trsclient.core.christmas.Christmas;
import dev.theredstonee.trsclient.core.christmas.ChristmasService;
import dev.theredstonee.trsclient.core.christmas.Gifts;
import dev.theredstonee.trsclient.core.halloween.Halloween;
import dev.theredstonee.trsclient.core.i18n.I18n;
import dev.theredstonee.trsclient.core.module.BoolSetting;
import dev.theredstonee.trsclient.core.module.ChristmasModules;
import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.ColorMath;
import dev.theredstonee.trsclient.core.ui.Hits;
import dev.theredstonee.trsclient.core.ui.Paint;
import dev.theredstonee.trsclient.core.ui.christmas.ChristmasLook;
import dev.theredstonee.trsclient.core.ui.christmas.ChristmasSprites;
import dev.theredstonee.trsclient.core.ui.halloween.Sprites;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class ChristmasPage {
	public interface Host {
		void click();

		void save();

		ChristmasModules modules();
	}

	static final int CREAM = 0xFFFFE3A0;
	static final int MUTED = 0xFFDCE8F8;
	static final int FAINT = 0xFF889BC2;
	static final int CARD = 0xE0231510;
	static final int CARD_EDGE = 0xFF4A2C1C;

	private final Host host;
	private final Map<String, Float> anim = new HashMap<String, Float>();
	private int scroll;
	private int maxScroll;

	public ChristmasPage(Host host) {
		this.host = host;
	}

	public void opened() {
		scroll = 0;
		ChristmasService.get().refresh();
	}

	public boolean mouseScrolled(double mx, double my, double amount) {
		if (maxScroll <= 0) return false;
		scroll = Math.max(0, Math.min(maxScroll, scroll - (int) Math.signum(amount) * 24));
		return true;
	}

	public static boolean available() {
		return Christmas.active();
	}

	public void draw(Canvas c, Hits hits, int x, int y, int w, int h, int mx, int my, float dt) {
		ChristmasService service = ChristmasService.get();
		service.ensure();
		c.scissor(x, y, x + w, y + h);
		hits.clip(x, y, w, h);
		int cy = y - scroll + 2;
		c.text(I18n.tr("christmas.page.title"), x + 2, cy, CREAM, true);
		cy += 12;
		Paint.textClipped(c, I18n.tr("christmas.page.status", service.openedCount(), service.foundCount(), service.total()),
				x + 2, cy, w - 4, MUTED, false);
		cy += 14;
		cy = doorCard(c, hits, service, x, cy, w, mx, my);
		cy += 6;
		cy = huntCard(c, service, x, cy, w);
		cy += 6;
		cy = switches(c, hits, x, cy, w, mx, my, dt);
		cy += 4;
		cy = Paint.paragraph(c, I18n.tr("christmas.page.note"), x + 2, cy, w - 6, 10, FAINT) + 4;
		maxScroll = Math.max(0, cy + scroll - (y + h));
		scroll = Math.min(scroll, maxScroll);
		hits.noClip();
		c.noScissor();
	}

	private int doorCard(Canvas c, Hits hits, final ChristmasService service, int x, int y, int w, int mx, int my) {
		int next = service.nextDoor();
		int today = service.today();
		String text;
		if (service.state() == null) text = I18n.tr("christmas.page.doorLoading");
		else if (today == 0) text = I18n.tr("christmas.page.doorNone");
		else if (next == 0) text = I18n.tr("christmas.page.doorDone");
		else text = I18n.tr("christmas.page.doorOpen", next);
		java.util.List<String> lines = Paint.wrap(c, text, w - 16);
		String err = service.doorError();
		int h = 8 + 10 + 4 + lines.size() * 10 + (next > 0 ? 24 : 0) + (err != null ? 12 : 0) + 8;
		card(c, x, y, w, h);
		c.text(I18n.tr("christmas.page.door"), x + 8, y + 7, CREAM, false);
		Paint.textRight(c, service.openedCount() + "/24", x + w - 8, y + 7, ChristmasSprites.AMBER, false);
		int ty = y + 21;
		for (String line : lines) {
			c.text(line, x + 8, ty, MUTED, false);
			ty += 10;
		}
		if (next > 0) {
			final int door = next;
			String label = I18n.tr("christmas.page.doorButton", door);
			int bw = Math.min(w - 16, c.textWidth(label) + 24);
			int bx = x + 8;
			int by = ty + 2;
			boolean hover = mx >= bx && mx < bx + bw && my >= by && my < by + 16;
			ChristmasLook.lamp(c, bx, by, bw, 16, hover && !service.doorBusy() ? 1f : 0f, 0f, true);
			ChristmasSprites.draw(c, ChristmasSprites.GIFT, bx + 4, by + 3, 1, 1f);
			c.text(label, bx + 18, by + 4, 0xFFFFF1CC, false);
			hits.add(bx, by, bw, 16, new Runnable() {
				@Override
				public void run() {
					host.click();
					service.openDoor(door);
				}
			});
			ty = by + 18;
		}
		if (err != null) c.text(I18n.tr(err), x + 8, ty, 0xFFFF8A7A, false);
		return y + h;
	}

	private int huntCard(Canvas c, ChristmasService service, int x, int y, int w) {
		int found = service.foundCount();
		boolean all = found >= service.total();
		String hint = service.nextHint();
		String text = all ? I18n.tr("christmas.page.huntDone")
				: (hint != null ? I18n.tr("christmas.page.riddle", hint) : (service.state() == null ? I18n.tr("christmas.page.huntLoading") : ""));
		List<String> riddle = Paint.wrap(c, text, w - 16);
		int slots = Gifts.TOTAL;
		int slotW = Math.max(14, Math.min(20, (w - 16) / slots));
		int rowsH = slotW + 6;
		int h = 8 + 10 + 4 + rowsH + riddle.size() * 10 + 8;
		card(c, x, y, w, h);
		c.text(I18n.tr("christmas.page.hunt"), x + 8, y + 7, CREAM, false);
		Paint.textRight(c, found + "/" + service.total(), x + w - 8, y + 7, ChristmasSprites.AMBER, false);
		int sy = y + 22;
		int sx = x + (w - slots * slotW) / 2;
		List<String> list = service.found();
		for (int i = 0; i < slots; i++) {
			int px = sx + i * slotW + (slotW - 10) / 2;
			if (i < found || list.contains(Gifts.ALL.get(i))) {
				ChristmasSprites.draw(c, ChristmasSprites.GIFT, px, sy, 1, 1f);
			} else {
				Sprites.silhouette(c, ChristmasSprites.GIFT, px, sy, 1, 0x804A2C1C);
			}
		}
		int ty = sy + rowsH;
		for (String line : riddle) {
			c.text(line, x + 8, ty, MUTED, false);
			ty += 10;
		}
		return y + h;
	}

	private int switches(Canvas c, Hits hits, int x, int y, int w, int mx, int my, float dt) {
		final ChristmasModules m = host.modules();
		if (m == null) return y;
		int cols = w >= 330 ? 3 : (w >= 200 ? 2 : 1);
		int gap = 6;
		int tw = (w - (cols - 1) * gap) / cols;
		int th = 34;
		String[][] rows = {
				{"eventLook", "christmas.switch.eventLook", Halloween.lookBlocked(Christmas.ID) ? "christmas.switch.eventLook.blocked" : "christmas.switch.eventLook.desc"},
				{"fireworks", "christmas.switch.fireworks", "christmas.switch.fireworks.desc"},
				{"doorToast", "christmas.switch.doorToast", "christmas.switch.doorToast.desc"},
		};
		for (int i = 0; i < rows.length; i++) {
			final String key = rows[i][0];
			int col = i % cols;
			int row = i / cols;
			int tx = x + col * (tw + gap);
			int ty = y + row * (th + gap);
			final BoolSetting setting = setting(m, key);
			boolean on = setting != null && setting.get();
			float p = approach(key, on ? 1f : 0f, dt);
			card(c, tx, ty, tw, th);
			int sw = 22;
			int sx = tx + tw - sw - 6;
			boolean hover = mx >= tx && mx < tx + tw && my >= ty && my < ty + th;
			Paint.toggle(c, sx, ty + 6, sw, 11, p, hover);
			Paint.textClipped(c, I18n.tr(rows[i][1]), tx + 6, ty + 7, sx - tx - 10, on ? CREAM : MUTED, false);
			Paint.textClipped(c, I18n.tr(rows[i][2]), tx + 6, ty + 20, tw - 12, FAINT, false);
			hits.add(tx, ty, tw, th, new Runnable() {
				@Override
				public void run() {
					host.click();
					if (setting != null) setting.toggle();
					host.save();
				}
			});
		}
		int rowsN = (rows.length + cols - 1) / cols;
		return y + rowsN * (th + gap) - gap;
	}

	private static BoolSetting setting(ChristmasModules m, String key) {
		if ("eventLook".equals(key)) return m.eventLook;
		if ("fireworks".equals(key)) return m.fireworks;
		if ("doorToast".equals(key)) return m.doorToast;
		return null;
	}

	private float approach(String key, float target, float dt) {
		Float f = anim.get(key);
		float v = f == null ? target : f;
		float step = dt / 0.12f;
		v = v < target ? Math.min(target, v + step) : Math.max(target, v - step);
		anim.put(key, v);
		return v;
	}

	static void card(Canvas c, int x, int y, int w, int h) {
		c.fill(x, y, x + w, y + h, CARD);
		c.fill(x, y, x + w, y + 1, CARD_EDGE);
		c.fill(x, y + h - 1, x + w, y + h, CARD_EDGE);
		c.fill(x, y, x + 1, y + h, CARD_EDGE);
		c.fill(x + w - 1, y, x + w, y + h, CARD_EDGE);
		c.fill(x + 2, y, x + 14, y + 2, ColorMath.withAlpha(ChristmasLook.SNOW, 0xE0));
	}
}
