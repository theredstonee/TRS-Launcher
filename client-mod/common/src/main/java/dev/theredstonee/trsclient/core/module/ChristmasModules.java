package dev.theredstonee.trsclient.core.module;

import dev.theredstonee.trsclient.core.christmas.Christmas;
import dev.theredstonee.trsclient.core.christmas.ChristmasLocal;
import dev.theredstonee.trsclient.core.halloween.Halloween;

public final class ChristmasModules {
	public final Module christmas;
	public final BoolSetting eventLook;
	public final BoolSetting fireworks;
	public final BoolSetting doorToast;
	public final ChristmasLocal local = new ChristmasLocal();

	ChristmasModules(ModuleRegistry registry) {
		christmas = registry.register(new Module("christmas", "Christmas",
				"Advent calendar, gift hunt, village look and New Year's fireworks - only during the Christmas event.",
				true)).category(Category.MISC).icon("gift");
		christmas.availableWhen(new java.util.concurrent.Callable<Boolean>() {
			@Override
			public Boolean call() {
				return Christmas.active();
			}
		});
		eventLook = christmas.add(new BoolSetting("eventLook", "Christmas look", true));
		fireworks = christmas.add(new BoolSetting("fireworks", "New Year's fireworks", true));
		doorToast = christmas.add(new BoolSetting("doorToast", "Advent door reminder", true));
		final BoolSetting look = eventLook;
		Halloween.ownLookChristmas(new java.util.function.BooleanSupplier() {
			@Override
			public boolean getAsBoolean() {
				TrsModules game = dev.theredstonee.trsclient.core.intro.IntroGate.modules();
				return game != null ? game.christmas.eventLook.get() : look.get();
			}
		});
		registry.addPart(local);
	}

	public boolean fireworksOn() {
		return Christmas.lookActive() && christmas.isEnabled() && fireworks.get();
	}
}
