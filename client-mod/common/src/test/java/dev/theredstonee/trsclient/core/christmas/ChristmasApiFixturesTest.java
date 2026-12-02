package dev.theredstonee.trsclient.core.christmas;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.theredstonee.trsclient.core.creator.EventBadges;
import dev.theredstonee.trsclient.core.halloween.Halloween;
import dev.theredstonee.trsclient.core.online.ApiException;
import dev.theredstonee.trsclient.core.online.Http;
import dev.theredstonee.trsclient.core.online.OnlineConfig;
import dev.theredstonee.trsclient.core.online.PlayerInfo;
import dev.theredstonee.trsclient.core.online.TrsApi;
import dev.theredstonee.trsclient.core.social.MeEvent;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ChristmasApiFixturesTest {
	static final String BASE = "https://trs.example.test";
	static final OnlineConfig CONFIG = new OnlineConfig(true, BASE, "https://sessionserver.mojang.com");
	static final String UUID1 = "00000000000000000000000000000001";

	@AfterEach
	void clean() {
		Halloween.reset();
		ChristmasService.get().resetForTest();
	}

	static String raw(String name) throws IOException {
		try (InputStream in = ChristmasApiFixturesTest.class.getResourceAsStream("/christmas/" + name + ".json")) {
			assertNotNull(in, name);
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
	}

	static JsonObject fixture(String name) throws IOException {
		return new JsonParser().parse(raw(name)).getAsJsonObject();
	}

	static String body(String name) throws IOException {
		return fixture(name).get("body").toString();
	}

	static Http fake(final String name) {
		return request -> {
			JsonObject f = fixture(name);
			int status = f.get("status").getAsInt();
			Map<String, String> headers = new HashMap<String, String>();
			if (status == 429) headers.put("retry-after", "2");
			return new Http.Response(status, headers, f.get("body").toString().getBytes(StandardCharsets.UTF_8));
		};
	}

	@Test
	void activeStateParses() throws Exception {
		ChristmasApi.State s = new ChristmasApi(fake("state-active"), BASE).state("t");
		assertTrue(s.active);
		assertTrue(s.doorsActive);
		assertEquals(2, s.today);
		assertEquals(24, s.doors.size());
		assertEquals("missed", s.doors.get(0).state);
		assertEquals("today", s.doors.get(1).state);
		assertEquals("locked", s.doors.get(2).state);
		assertTrue(s.doors.get(11).big);
		assertEquals("2026-12-02T23:00:00.000Z", s.nextDoorAt);
		assertEquals(12, s.gifts.total);
		assertEquals(12, s.gifts.hints.size());
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(s);
		assertEquals(2, service.today());
		assertEquals(2, service.nextDoor());
		assertEquals(0, service.openedCount());
		assertTrue(service.featuresActive());
		assertNotNull(service.nextHint());
		assertTrue(service.giftVisible("gift-client-1"));
	}

	@Test
	void completeStateParses() throws Exception {
		ChristmasApi.State s = ChristmasApi.parseState(body("state-complete"));
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(s);
		assertEquals(12, service.foundCount());
		assertEquals(2, service.openedCount());
		assertNull(service.nextHint());
		assertFalse(service.giftVisible("gift-client-1"));
		assertEquals("christmas2026", s.badges.get(0));
		assertEquals("cape", s.doors.get(1).reward.kind);
		assertEquals("Tannengrün", ChristmasApi.name(s.doors.get(1).reward.name, "de", null));
		assertTrue(s.doors.get(1).reward.transferable);
		assertFalse(s.presents.canUnwrap);
		assertNotNull(s.presents.unwrapFrom);
	}

	@Test
	void inactiveStateTurnsFeaturesOff() throws Exception {
		ChristmasApi.State s = ChristmasApi.parseState(body("state-inactive"));
		assertFalse(s.active);
		assertFalse(s.doorsActive);
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(s);
		assertFalse(service.featuresActive());
		assertFalse(service.doorsActive());
		assertEquals(0, service.nextDoor());
		assertFalse(service.giftVisible("gift-client-1"));
		assertEquals(2, service.openedCount());
	}

	@Test
	void doorOpenResult() throws Exception {
		ChristmasApi.DoorResult r = new ChristmasApi(fake("door-ok"), BASE).openDoor("t", 2);
		assertEquals(2, r.door);
		assertEquals("cape", r.reward.kind);
		assertEquals("xmas_fir_green", r.reward.id);
		assertEquals("Tannengrün", ChristmasApi.name(r.reward.name, "de", null));
		assertEquals("Fir Green", ChristmasApi.name(r.reward.name, "en", null));
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(ChristmasApi.parseState(body("state-active")));
		service.applyDoor(2, r);
		assertEquals(1, service.openedCount());
		assertEquals(1, service.nextDoor());
	}

	@Test
	void doorRefusals() {
		assertEquals("door_early", assertThrows(ChristmasApi.DoorRefused.class,
				() -> new ChristmasApi(fake("door-early"), BASE).openDoor("t", 3)).code);
		assertEquals("door_opened", assertThrows(ChristmasApi.DoorRefused.class,
				() -> new ChristmasApi(fake("door-opened"), BASE).openDoor("t", 2)).code);
		assertEquals("event_inactive", assertThrows(ChristmasApi.DoorRefused.class,
				() -> new ChristmasApi(fake("door-inactive"), BASE).openDoor("t", 3)).code);
	}

	@Test
	void giftResults() throws Exception {
		ChristmasApi.FindResult part = new ChristmasApi(fake("gift-partial"), BASE).find("t", "gift-web-4");
		assertEquals(7, part.count);
		assertFalse(part.complete);
		assertNull(part.reward);
		assertEquals(7, part.found.size());
		ChristmasApi.FindResult all = new ChristmasApi(fake("gift-complete"), BASE).find("t", "gift-client-1");
		assertEquals(12, all.count);
		assertTrue(all.complete);
		assertEquals("gifthunter", all.reward.badge);
		assertEquals("xmas_star_bearer", all.reward.cape);
		ChristmasService service = ChristmasService.get();
		service.setStateForTest(ChristmasApi.parseState(body("state-active")));
		service.applyFind("gift-client-1", all);
		assertEquals(12, service.foundCount());
		assertNull(service.nextHint());
	}

	@Test
	void giftRateLimit() {
		ApiException limited = assertThrows(ApiException.class, () -> new ChristmasApi(fake("gift-rate-limited"), BASE).find("t", "gift-web-2"));
		assertTrue(limited.rateLimited());
		assertEquals("rate_limited", limited.code());
		assertEquals(2000L, limited.retryAfterMs());
	}

	@Test
	void sseUpdateFeedsTheService() throws Exception {
		MeEvent e = MeEvent.parse("christmas_updated", raw("sse-christmas-updated"), "1");
		assertNotNull(e);
		assertNotNull(e.christmasData);
		ChristmasService service = ChristmasService.get();
		service.fromEvent(e.christmasData);
		assertNotNull(service.state());
		assertEquals(11, service.foundCount());
		assertEquals(2, service.openedCount());
		assertTrue(service.featuresActive());
		service.fromEvent(raw("sse-christmas-first"));
		assertEquals(0, service.openedCount());
	}

	@Test
	void meFeedsTheEventSwitches() throws Exception {
		TrsApi.Me me = new Gson().fromJson(body("me"), TrsApi.Me.class);
		assertEquals(Arrays.asList("christmas"), me.events);
		assertEquals(Arrays.asList("christmas"), me.eventLook);
		Halloween.fromApi(me.events, me.eventLook);
		assertTrue(Christmas.active());
		assertTrue(Christmas.lookActive());
		assertFalse(Halloween.active());
	}

	@Test
	void lookBlockKeepsFeaturesAndDropsLook() throws Exception {
		TrsApi.Me me = new Gson().fromJson(body("me-look-blocked"), TrsApi.Me.class);
		Halloween.fromApi(me.events, me.eventLook);
		assertTrue(Christmas.active());
		assertFalse(Christmas.lookActive());
		assertTrue(Halloween.lookBlocked(Christmas.ID));
	}

	@Test
	void eventOffAndEventsChanged() throws Exception {
		TrsApi.Me off = new Gson().fromJson(body("me-off"), TrsApi.Me.class);
		assertTrue(off.events.isEmpty());
		Halloween.fromApi(off.events, off.eventLook);
		assertFalse(Christmas.active());
		assertFalse(Christmas.lookActive());
		MeEvent changed = MeEvent.parse("events_changed", raw("sse-events-changed"), "2");
		assertEquals(Arrays.asList("christmas"), changed.events);
		assertEquals(Arrays.asList("christmas"), changed.look);
		Halloween.fromApi(changed.events, changed.look);
		assertTrue(Christmas.lookActive());
	}

	@Test
	void christmasBadgesNeverGoInFrontOfNames() throws Exception {
		PlayerInfo p = new TrsApi(fake("lookup-badges"), CONFIG).lookup("t", List.of(UUID1)).get(UUID1);
		assertNotNull(p);
		assertTrue(p.badges.isEmpty());
		assertEquals(0, p.fx);
		String shaped = "{\"players\":[{\"uuid\":\"" + UUID1 + "\",\"badge\":false,\"badges\":[\"christmas2026\",\"gifthunter\","
				+ "\"newyear2026\",\"adventfan\",\"bootfiller\"],\"fx\":[]}]}";
		Http http = request -> new Http.Response(200, new HashMap<String, String>(), shaped.getBytes(StandardCharsets.UTF_8));
		PlayerInfo q = new TrsApi(http, CONFIG).lookup("t", List.of(UUID1)).get(UUID1);
		assertNull(EventBadges.pick(q.badges));
		assertEquals(0, EventBadges.SHOWN.length);
	}
}
