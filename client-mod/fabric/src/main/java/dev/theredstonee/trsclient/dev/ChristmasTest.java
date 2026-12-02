package dev.theredstonee.trsclient.dev;

import dev.theredstonee.trsclient.TrsClient;
import dev.theredstonee.trsclient.compat.Mc;
import dev.theredstonee.trsclient.core.christmas.Christmas;
import dev.theredstonee.trsclient.core.christmas.ChristmasService;
import dev.theredstonee.trsclient.core.halloween.Halloween;
import dev.theredstonee.trsclient.core.module.TrsModules;
import dev.theredstonee.trsclient.core.ui.Theme;
import dev.theredstonee.trsclient.core.ui.christmas.Fireworks;
import dev.theredstonee.trsclient.core.ui.menus.MenuSkin;
import dev.theredstonee.trsclient.screen.TrsMenuScreen;
import dev.theredstonee.trsclient.screen.TrsTitleScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.LevelLoadingScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;

public final class ChristmasTest {
	private int phase;
	private int wait;
	private int waited;

	public static void install() {
		Halloween.forceChristmas(Boolean.TRUE);
		ChristmasService.get().demoState(5);
		ChristmasTest test = new ChristmasTest();
		net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents.END_CLIENT_TICK.register(test::tick);
	}

	private static void log(String text) {
		TrsClient.LOGGER.info("[Autotest] Christmas: {}", text);
	}

	private static void shot(Minecraft mc, String name) {
		AutoTest.shot(mc, "trsclient-christmas-" + name);
		log("Bild " + name + " (Menue " + Math.round(MenuSkin.averageMicros()) + " us; Theme christmas=" + Theme.get().christmas + ")");
	}

	private boolean waitFor(boolean ready, int maxTries) {
		if (!ready && waited++ < maxTries) {
			wait = 5;
			return false;
		}
		waited = 0;
		return true;
	}

	private void tick(Minecraft mc) {
		if (wait > 0) {
			wait--;
			return;
		}
		try {
			step(mc);
		} catch (RuntimeException e) {
			TrsClient.LOGGER.error("[Autotest] Christmas: Fehler in Phase {}", phase, e);
			mc.stop();
			phase = 999;
		}
	}

	private static Screen christmasMenu(Screen parent) {
		TrsMenuScreen screen = new TrsMenuScreen(parent);
		try {
			Object ui = screen.ui();
			ui.getClass().getMethod("showChristmas").invoke(ui);
		} catch (ReflectiveOperationException | RuntimeException e) {
			log("showChristmas() fehlt: " + e);
		}
		return screen;
	}

	private void step(Minecraft mc) {
		Screen screen = Mc.screen();
		TrsModules modules = TrsClient.get().modules();
		switch (phase) {
			case 0:
				if (Mc.overlay() != null || screen == null) return;
				mc.options.pauseOnLostFocus = false;
				Mc.setScreen(new TrsTitleScreen());
				phase++;
				wait = 60;
				return;
			case 1:
				shot(mc, "title");
				ChristmasService.get().applyFind("gift-client-1", null);
				phase++;
				wait = 12;
				return;
			case 2:
				shot(mc, "title-toast");
				Fireworks.forced = true;
				phase++;
				wait = 90;
				return;
			case 3:
				shot(mc, "title-fireworks");
				log("Feuerwerk: " + Fireworks.shared().info() + ", gewollt " + Fireworks.wanted());
				Fireworks.forced = false;
				Mc.setScreen(christmasMenu(new TrsTitleScreen()));
				phase++;
				wait = 25;
				return;
			case 4:
				shot(mc, "trsmenu-christmas");
				Mc.setScreen(new TrsMenuScreen(new TrsTitleScreen()).select(modules.christmas.christmas));
				phase++;
				wait = 25;
				return;
			case 5:
				shot(mc, "trsmenu-options");
				Mc.setScreen(new JoinMultiplayerScreen(new TrsTitleScreen()));
				phase++;
				wait = 40;
				return;
			case 6:
				shot(mc, "multiplayer");
				ChristmasService.get().applyDoor(5, null);
				Mc.setScreen(new TrsTitleScreen());
				phase++;
				wait = 12;
				return;
			case 7:
				shot(mc, "toast");
				Halloween.forceChristmas(Boolean.TRUE);
				modules.christmas.eventLook.set(false);
				phase++;
				wait = 10;
				return;
			case 8:
				shot(mc, "title-look-off");
				modules.christmas.eventLook.set(true);
				Mc.setScreen(new TrsTitleScreen());
				AutoTest.startWorld(mc);
				phase++;
				return;
			case 9:
				if (screen instanceof LevelLoadingScreen) {
					wait = 2;
					phase++;
					return;
				}
				if (mc.level != null && waited++ > 20) {
					log("Ladebildschirm verpasst");
					waited = 0;
					phase++;
				}
				return;
			case 10:
				if (screen instanceof LevelLoadingScreen) shot(mc, "loading");
				phase++;
				return;
			case 11:
				if (!waitFor(mc.level != null && mc.player != null && Mc.screen() == null, 600)) return;
				wait = 20;
				phase++;
				return;
			case 12:
				Halloween.forceChristmas(null);
				log("fertig");
				phase++;
				mc.stop();
				return;
			default:
		}
	}
}
