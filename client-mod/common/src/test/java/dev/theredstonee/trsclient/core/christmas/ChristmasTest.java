package dev.theredstonee.trsclient.core.christmas;

import dev.theredstonee.trsclient.core.halloween.Halloween;
import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.Theme;
import dev.theredstonee.trsclient.core.ui.christmas.ChristmasScene;
import dev.theredstonee.trsclient.core.ui.christmas.Fireworks;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ChristmasTest {
	static final class Count implements Canvas {
		int fills;

		@Override
		public void fill(int x1, int y1, int x2, int y2, int argb) {
			fills++;
		}

		@Override
		public void text(String text, int x, int y, int argb, boolean shadow) {
		}

		@Override
		public int textWidth(String text) {
			return text.length() * 6;
		}

		@Override
		public int lineHeight() {
			return 9;
		}

		@Override
		public String clip(String text, int maxWidth) {
			return text;
		}

		@Override
		public void flush() {
		}

		@Override
		public void scissor(int x1, int y1, int x2, int y2) {
		}

		@Override
		public void noScissor() {
		}

		@Override
		public void raise(float z) {
		}

		@Override
		public void push() {
		}

		@Override
		public void translate(float x, float y) {
		}

		@Override
		public void scale(float factor) {
		}

		@Override
		public void pop() {
		}
	}

	@AfterEach
	void clean() {
		Halloween.reset();
		Christmas.clock(null);
		ChristmasService.get().resetForTest();
		Gifts.resetAnimations();
		Fireworks.forced = false;
		Theme.set(Theme.of("dark", "redstone", null));
	}

	private static long berlin(String iso) {
		return LocalDateTime.parse(iso).atZone(Christmas.BERLIN).toInstant().toEpochMilli();
	}

	@Test
	void adventDaysFollowTheBerlinDate() {
		assertEquals(0, Christmas.adventDay(berlin("2026-11-30T23:59:00")));
		assertEquals(1, Christmas.adventDay(berlin("2026-12-01T00:00:00")));
		assertEquals(24, Christmas.adventDay(berlin("2026-12-24T23:59:59")));
		assertEquals(0, Christmas.adventDay(berlin("2026-12-25T10:00:00")));
		assertEquals(0, Christmas.adventDay(berlin("2027-01-01T00:00:00")));
	}

	@Test
	void newYearWindows() {
		assertFalse(Christmas.silvesterWarning(berlin("2026-12-31T23:49:59")));
		assertTrue(Christmas.silvesterWarning(berlin("2026-12-31T23:50:00")));
		assertTrue(Christmas.silvesterWarning(berlin("2026-12-31T23:59:59")));
		assertFalse(Christmas.silvesterWarning(berlin("2027-01-01T00:00:00")));
		assertTrue(Christmas.midnightWindow(berlin("2027-01-01T00:00:00")));
		assertTrue(Christmas.midnightWindow(berlin("2027-01-01T00:29:59")));
		assertFalse(Christmas.midnightWindow(berlin("2027-01-01T00:30:00")));
		assertEquals(10 * 60_000L, Christmas.untilNewYear(berlin("2026-12-31T23:50:00")));
	}

	@Test
	void eventSwitchesAreIndependentOfHalloween() {
		assertFalse(Christmas.active());
		Halloween.fromApi(Arrays.asList("christmas"), Arrays.asList("christmas"));
		assertTrue(Christmas.active());
		assertTrue(Christmas.lookActive());
		assertFalse(Halloween.active());
		Halloween.fromApi(Arrays.asList("christmas"), java.util.Collections.<String>emptyList());
		assertTrue(Christmas.active());
		assertFalse(Christmas.lookActive());
		assertTrue(Halloween.lookBlocked(Christmas.ID));
		Halloween.fromApi(Arrays.asList("christmas"), Arrays.asList("christmas"));
		Halloween.ownLookChristmas(() -> false);
		assertFalse(Christmas.lookActive());
		assertFalse(Halloween.lookBlocked(Christmas.ID));
		Halloween.ownLookChristmas(null);
		Halloween.forceChristmas(Boolean.FALSE);
		assertFalse(Christmas.active());
		Halloween.forceChristmas(Boolean.TRUE);
		assertTrue(Christmas.lookActive());
		assertEquals(Arrays.asList("christmas"), Halloween.activeEvents());
	}

	@Test
	void themeOverlayIsWinterNightAndWinsOverHalloween() {
		Theme.set(Theme.of("light", "redstone", null));
		assertFalse(Theme.get().christmas);
		Halloween.forceChristmas(Boolean.TRUE);
		Halloween.force(Boolean.TRUE);
		Theme t = Theme.get();
		assertTrue(t.christmas);
		assertTrue(t.winter);
		assertFalse(t.halloween);
		assertFalse(t.light);
		assertEquals("ice", t.accentName);
		assertSame(t, Theme.get());
		Halloween.forceChristmas(Boolean.FALSE);
		assertTrue(Theme.get().halloween);
		Halloween.force(null);
		assertFalse(Theme.get().christmas);
	}

	@Test
	void customAccentSurvivesTheOverlay() {
		Theme.set(Theme.of("oled", "emerald", null));
		Halloween.forceChristmas(Boolean.TRUE);
		Theme t = Theme.get();
		assertEquals("emerald", t.accentName);
		assertEquals("oled", t.themeName);
	}

	@Test
	void stateParsesAndDoorsFollowToday() {
		ChristmasApi.State s = ChristmasApi.parseState("{\"active\":true,\"doorsActive\":true,\"today\":3,"
				+ "\"doors\":[{\"door\":1,\"state\":\"open\"},{\"door\":2,\"state\":\"missed\"},{\"door\":3,\"state\":\"today\"},{\"door\":4,\"state\":\"locked\"}],"
				+ "\"gifts\":{\"total\":12,\"found\":[\"gift-client-1\",\"x\"],\"hints\":[{\"id\":\"gift-client-1\",\"place\":\"client\",\"hint\":{\"de\":\"Eins\"}},"
				+ "{\"id\":\"gift-client-2\",\"place\":\"client\",\"hint\":{\"de\":\"Zwei\",\"en\":\"Two\"}}]},\"type\":\"christmas_updated\"}");
		assertNotNull(s);
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(s);
		assertEquals(3, service.today());
		assertEquals(3, service.nextDoor());
		assertEquals(1, service.openedCount());
		assertEquals(1, service.foundCount());
		assertEquals("Two", service.nextHint());
		assertFalse(service.giftVisible("gift-client-1"));
		assertTrue(service.giftVisible("gift-client-2"));
		assertNull(ChristmasApi.parseState("{kaputt"));
		assertNull(ChristmasApi.parseState(""));
	}

	@Test
	void onlyClientHintsAreShown() {
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(ChristmasApi.parseState("{\"active\":true,\"gifts\":{\"total\":12,\"found\":[\"gift-client-1\"],\"hints\":["
				+ "{\"id\":\"gift-web-1\",\"place\":\"website\",\"hint\":{\"en\":\"Web\"}},"
				+ "{\"id\":\"gift-client-2\",\"place\":\"client\",\"hint\":{\"en\":\"Client\"}}]}}"));
		assertEquals("Client", service.nextHint());
		assertEquals(12, service.total());
		service.applyFind("gift-client-2", null);
		assertNull(service.nextHint());
	}

	@Test
	void applyDoorAndFindUpdateTheState() {
		ChristmasService service = ChristmasService.get();
		service.demoState(5);
		int before = service.openedCount();
		service.applyDoor(5, null);
		assertEquals(before + 1, service.openedCount());
		assertEquals(4, service.nextDoor());
		service.applyFind("gift-client-4", null);
		assertTrue(service.found().contains("gift-client-4"));
		assertFalse(service.giftVisible("gift-client-4"));
		service.applyFind("gift-client-4", null);
		int count = 0;
		for (String id : service.found()) if (id.equals("gift-client-4")) count++;
		assertEquals(1, count);
	}

	@Test
	void noBadgesInFrontOfNames() {
		assertEquals(0, dev.theredstonee.trsclient.core.creator.EventBadges.SHOWN.length);
	}

	@Test
	void giftIdsMatchTheContract() {
		assertEquals(12, Gifts.ALL.size());
		assertTrue(Gifts.valid("gift-launcher-3"));
		assertFalse(Gifts.valid("gift-client-5"));
		assertFalse(Gifts.valid(null));
		assertTrue(Gifts.ALL.contains(Gifts.CLIENT_TITLE));
		assertTrue(Gifts.ALL.contains(Gifts.CLIENT_OPTIONS));
		assertTrue(Gifts.ALL.contains(Gifts.CLIENT_SERVERS));
		assertTrue(Gifts.ALL.contains(Gifts.CLIENT_LOADING));
	}

	@Test
	void giftOnlyShowsDuringTheEventAndUntilFound() {
		Count c = new Count();
		ChristmasService.get().demoState(5);
		assertFalse(Gifts.draw(c, null, Gifts.CLIENT_LOADING, 10, 10, 0, 0));
		Halloween.forceChristmas(Boolean.TRUE);
		assertTrue(Gifts.draw(c, null, Gifts.CLIENT_LOADING, 10, 10, 0, 0));
		assertTrue(c.fills > 0);
		ChristmasService.get().applyFind(Gifts.CLIENT_LOADING, null);
		Gifts.resetAnimations();
		assertFalse(Gifts.draw(new Count(), null, Gifts.CLIENT_LOADING, 10, 10, 0, 0));
	}

	@Test
	void sceneDrawsWithoutTexturesAndFireworksBurst() {
		Count c = new Count();
		ChristmasScene scene = new ChristmasScene("test/scene");
		scene.draw(c, 427, 240, true);
		scene.draw(c, 640, 360, false);
		scene.draw(c, 200, 120, true);
		assertTrue(c.fills > 0);
		Fireworks fw = Fireworks.shared();
		fw.clear();
		int[] px = new int[427 * 240];
		for (int i = 0; i < 400; i++) {
			fw.advance(0.05f, 427, 240, true);
			fw.paint(px, 427, 240);
		}
		assertTrue(fw.bursts() > 0);
		fw.clear();
	}
}
