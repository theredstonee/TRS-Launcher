package dev.theredstonee.trsclient.core.christmas;

import dev.theredstonee.trsclient.core.i18n.I18n;
import dev.theredstonee.trsclient.core.intro.IntroGate;
import dev.theredstonee.trsclient.core.module.ChristmasModules;
import dev.theredstonee.trsclient.core.module.TrsModules;
import dev.theredstonee.trsclient.core.ui.Canvas;

public final class ChristmasOverlay {
	private static long lastPoll;

	private ChristmasOverlay() {
	}

	public static ChristmasModules modules() {
		TrsModules m = IntroGate.modules();
		return m == null ? null : m.christmas;
	}

	public static void poll() {
		if (!Christmas.active()) return;
		long nano = System.nanoTime();
		if (lastPoll != 0 && nano - lastPoll < 1_000_000_000L) return;
		lastPoll = nano;
		ChristmasModules m = modules();
		if (m == null) return;
		ChristmasService service = ChristmasService.get();
		service.ensure();
		long now = Christmas.now();
		boolean save = false;
		int next = service.nextDoor();
		int today = service.today();
		if (next > 0 && m.doorToast.get() && m.local.doorToastDay() != today) {
			m.local.markDoorToast(today);
			ChristmasService.toast(I18n.tr("christmas.toast.newDoor.title"), I18n.tr("christmas.toast.newDoor.text", next));
			save = true;
		}
		if (m.fireworksOn() && Christmas.silvesterWarning(now) && !m.local.warnShown()) {
			m.local.markWarnShown();
			ChristmasService.toast(I18n.tr("christmas.toast.silvester.title"), I18n.tr("christmas.toast.silvester.text"));
			save = true;
		}
		if (Christmas.midnightWindow(now) && !m.local.greetShown()) {
			m.local.markGreetShown();
			ChristmasService.toast(I18n.tr("christmas.toast.newYear.title"), I18n.tr("christmas.toast.newYear.text"));
			save = true;
		}
		if (save) IntroGate.save(IntroGate.modules());
	}

	public static void vanilla(Canvas c, String giftId, int x, int y, int mx, int my) {
		if (!Christmas.active()) return;
		Gifts.drawDwell(c, giftId, x, y, mx, my);
	}

	static void resetForTest() {
		lastPoll = 0;
	}
}
