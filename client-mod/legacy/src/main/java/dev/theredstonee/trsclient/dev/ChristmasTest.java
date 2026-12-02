package dev.theredstonee.trsclient.dev;

import dev.theredstonee.trsclient.TrsClient;
import dev.theredstonee.trsclient.compat.Mc;
import dev.theredstonee.trsclient.core.christmas.ChristmasService;
import dev.theredstonee.trsclient.core.halloween.Halloween;
import dev.theredstonee.trsclient.core.module.TrsModules;
import dev.theredstonee.trsclient.core.ui.Theme;
import dev.theredstonee.trsclient.core.ui.christmas.Fireworks;
import dev.theredstonee.trsclient.core.ui.menus.MenuSkin;
import dev.theredstonee.trsclient.screen.TrsMenuScreen;
import dev.theredstonee.trsclient.screen.TrsTitleScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiMultiplayer;
import net.minecraft.client.gui.GuiScreen;
import net.minecraft.util.ScreenShotHelper;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.fml.common.eventhandler.SubscribeEvent;
import net.minecraftforge.fml.common.gameevent.TickEvent;

import java.lang.reflect.Constructor;
import java.lang.reflect.Method;

public final class ChristmasTest {
	private int phase;
	private int wait;
	private int waited;
	private final String mcVersion = Mc.version();
	private final String world = "trs-autotest-" + Mc.version();

	public static void install() {
		Halloween.forceChristmas(Boolean.TRUE);
		ChristmasService.get().demoState(5);
		MinecraftForge.EVENT_BUS.register(new ChristmasTest());
	}

	@SubscribeEvent
	public void onTick(TickEvent.ClientTickEvent event) {
		if (event.phase != TickEvent.Phase.END) return;
		Minecraft mc = Minecraft.getMinecraft();
		if (wait > 0) {
			wait--;
			return;
		}
		try {
			tick(mc);
		} catch (RuntimeException e) {
			TrsClient.LOGGER.error("[Autotest] Christmas: Fehler in Phase {}", phase, e);
			phase = 999;
			mc.shutdown();
		}
	}

	private void shot(Minecraft mc, String name) {
		String file = "trsclient-" + mcVersion + "-christmas-" + name + ".png";
		ScreenShotHelper.saveScreenshot(Mc.gameDir(), file, mc.displayWidth, mc.displayHeight, mc.getFramebuffer());
		TrsClient.LOGGER.info("[Autotest] Christmas: Bild {} (Menue {} us; Theme christmas={})", name,
				Math.round(MenuSkin.averageMicros()), Theme.get().christmas);
	}

	private boolean waitFor(boolean ready, int max) {
		if (!ready && waited++ < max) {
			wait = 5;
			return false;
		}
		waited = 0;
		return true;
	}

	private static GuiScreen christmasMenu(GuiScreen parent) {
		TrsMenuScreen screen = new TrsMenuScreen(parent);
		try {
			Object ui = screen.ui();
			ui.getClass().getMethod("showChristmas").invoke(ui);
		} catch (ReflectiveOperationException | RuntimeException e) {
			TrsClient.LOGGER.info("[Autotest] Christmas: showChristmas() fehlt ({})", e.toString());
		}
		return screen;
	}

	private static GuiScreen terrainScreen(Minecraft mc) {
		try {
			Constructor<?> ctor = net.minecraft.client.gui.GuiDownloadTerrain.class.getConstructors()[0];
			if (ctor.getParameterTypes().length == 0) return (GuiScreen) ctor.newInstance();
			Object handler = null;
			for (Method m : Minecraft.class.getMethods()) {
				if (m.getParameterTypes().length == 0 && m.getReturnType() == ctor.getParameterTypes()[0]) {
					handler = m.invoke(mc);
					break;
				}
			}
			return (GuiScreen) ctor.newInstance(handler);
		} catch (ReflectiveOperationException | RuntimeException e) {
			TrsClient.LOGGER.warn("[Autotest] Christmas: Ladebildschirm nicht erzeugbar: {}", e.toString());
			return null;
		}
	}

	private void tick(Minecraft mc) {
		GuiScreen screen = mc.currentScreen;
		TrsModules modules = TrsClient.get().modules();
		switch (phase) {
			case 0:
				if (!(screen instanceof TrsTitleScreen) && !(screen instanceof net.minecraft.client.gui.GuiMainMenu)) return;
				mc.gameSettings.pauseOnLostFocus = false;
				mc.gameSettings.renderDistanceChunks = 2;
				mc.displayGuiScreen(new TrsTitleScreen());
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
				Fireworks.forced = false;
				mc.displayGuiScreen(christmasMenu(new TrsTitleScreen()));
				phase++;
				wait = 25;
				return;
			case 4:
				shot(mc, "trsmenu-christmas");
				mc.displayGuiScreen(new TrsMenuScreen(new TrsTitleScreen()).select(modules.christmas.christmas));
				phase++;
				wait = 25;
				return;
			case 5:
				shot(mc, "trsmenu-options");
				mc.displayGuiScreen(new GuiMultiplayer(new TrsTitleScreen()));
				phase++;
				wait = 40;
				return;
			case 6:
				shot(mc, "multiplayer");
				ChristmasService.get().applyDoor(5, null);
				mc.displayGuiScreen(new TrsTitleScreen());
				phase++;
				wait = 12;
				return;
			case 7:
				shot(mc, "toast");
				modules.christmas.eventLook.set(false);
				phase++;
				wait = 10;
				return;
			case 8:
				shot(mc, "title-look-off");
				modules.christmas.eventLook.set(true);
				if (mc.getSaveLoader().canLoadWorld(world)) {
					mc.launchIntegratedServer(world, world, null);
				} else {
					mc.launchIntegratedServer(world, world, Mc.creativeWorld(System.nanoTime()));
				}
				phase++;
				return;
			case 9:
				if (!waitFor(Mc.world() != null && Mc.player() != null && mc.currentScreen == null, 600)) return;
				phase++;
				wait = 40;
				return;
			case 10: {
				GuiScreen terrain = terrainScreen(mc);
				if (terrain != null) mc.displayGuiScreen(terrain);
				phase++;
				wait = 10;
				return;
			}
			case 11:
				if (screen != null && screen.getClass().getSimpleName().contains("DownloadTerrain")) shot(mc, "loading");
				mc.displayGuiScreen(null);
				phase++;
				wait = 10;
				return;
			case 12:
				Halloween.forceChristmas(null);
				TrsClient.LOGGER.info("[Autotest] Christmas: fertig");
				phase++;
				mc.shutdown();
				return;
			default:
		}
	}
}
