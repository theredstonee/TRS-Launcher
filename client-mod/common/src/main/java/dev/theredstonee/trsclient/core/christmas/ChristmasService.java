package dev.theredstonee.trsclient.core.christmas;

import dev.theredstonee.trsclient.core.halloween.HalloweenToast;
import dev.theredstonee.trsclient.core.i18n.I18n;
import dev.theredstonee.trsclient.core.online.ApiException;
import dev.theredstonee.trsclient.core.online.Http;
import dev.theredstonee.trsclient.core.online.TrsOnline;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

public final class ChristmasService {
	private static final ChristmasService INSTANCE = new ChristmasService();
	static final long MAX_AGE_MS = 10 * 60_000L;
	static final long RETRY_MS = 60_000L;

	private volatile Http http;
	private ThreadPoolExecutor worker;
	private volatile ChristmasApi.State state;
	private volatile long stateAt;
	private volatile long retryAt;
	private volatile boolean loading;
	private final Set<String> pending = Collections.synchronizedSet(new LinkedHashSet<String>());
	private final Set<Integer> pendingDoor = Collections.synchronizedSet(new LinkedHashSet<Integer>());
	private volatile boolean doorBusy;
	private volatile String doorError;
	private volatile int revision;

	private ChristmasService() {
	}

	public static ChristmasService get() {
		return INSTANCE;
	}

	public void http(Http http) {
		this.http = http;
	}

	public ChristmasApi.State state() {
		return state;
	}

	public int revision() {
		return revision;
	}

	// Lesen

	public List<String> found() {
		ChristmasApi.State s = state;
		if (s == null || s.gifts == null || s.gifts.found == null) return Collections.emptyList();
		return Collections.unmodifiableList(s.gifts.found);
	}

	public int foundCount() {
		int n = 0;
		for (String id : found()) if (Gifts.valid(id)) n++;
		return Math.min(Gifts.TOTAL, n);
	}

	public int total() {
		ChristmasApi.State s = state;
		Integer t = s == null || s.gifts == null ? null : s.gifts.total;
		return t == null || t < 1 || t > 99 ? Gifts.TOTAL : t;
	}

	public String nextHint() {
		ChristmasApi.State s = state;
		if (s == null || s.gifts == null || s.gifts.hints == null) return null;
		List<String> done = found();
		for (ChristmasApi.Hint h : s.gifts.hints) {
			if (h != null && h.id != null && Gifts.CLIENT_IDS.contains(h.id) && (h.place == null || "client".equals(h.place)) && !done.contains(h.id)) return ChristmasApi.name(h.hint, I18n.code(), null);
		}
		return null;
	}

	public boolean featuresActive() {
		ChristmasApi.State s = state;
		return s == null || s.active == null || s.active;
	}

	public boolean giftVisible(String id) {
		ChristmasApi.State s = state;
		if (s == null || !featuresActive()) return false;
		if (pending.contains(id)) return false;
		return !found().contains(id);
	}

	public List<Integer> opened() {
		ChristmasApi.State s = state;
		if (s == null || s.doors == null) return Collections.emptyList();
		List<Integer> out = new ArrayList<Integer>();
		for (ChristmasApi.Door d : s.doors) {
			if (d != null && d.door != null && "open".equals(d.state)) out.add(d.door);
		}
		return out;
	}

	public int openedCount() {
		int n = 0;
		for (Integer d : opened()) if (d != null && d >= 1 && d <= 24) n++;
		return n;
	}

	public int today() {
		ChristmasApi.State s = state;
		if (s != null && s.today != null) return Math.max(0, Math.min(24, s.today));
		return Christmas.adventDay(Christmas.now());
	}

	public int nextDoor() {
		ChristmasApi.State s = state;
		if (s == null || s.doors == null || !doorsActive()) return 0;
		int best = 0;
		for (ChristmasApi.Door d : s.doors) {
			if (d == null || d.door == null || pendingDoor.contains(d.door)) continue;
			if ("today".equals(d.state)) return d.door;
			if ("missed".equals(d.state) && d.door > best) best = d.door;
		}
		return best;
	}

	public boolean doorsActive() {
		ChristmasApi.State s = state;
		return s != null && (s.doorsActive == null || s.doorsActive);
	}

	public boolean doorBusy() {
		return doorBusy;
	}

	public String doorError() {
		return doorError;
	}

	// Laden

	public void ensure() {
		if (!Christmas.active() || loading) return;
		long now = System.currentTimeMillis();
		if (now < retryAt) return;
		if (state != null && now - stateAt < MAX_AGE_MS) return;
		refresh();
	}

	public void refresh() {
		final String token = token();
		final ChristmasApi api = api();
		if (token == null || api == null || loading) return;
		loading = true;
		if (!submit(new Runnable() {
			@Override
			public void run() {
				try {
					ChristmasApi.State s = api.state(token);
					if (s != null) setState(s);
					retryAt = 0;
				} catch (ApiException e) {
					retryAt = System.currentTimeMillis() + Math.max(RETRY_MS, e.retryAfterMs());
					if (e.unauthorized()) rejected(token);
				} catch (IOException | RuntimeException e) {
					retryAt = System.currentTimeMillis() + RETRY_MS;
				} finally {
					loading = false;
				}
			}
		})) loading = false;
	}

	public void fromEvent(String json) {
		ChristmasApi.State s = ChristmasApi.parseState(json);
		if (s != null) {
			setState(s);
		} else {
			stateAt = 0;
			retryAt = 0;
		}
	}

	private void setState(ChristmasApi.State s) {
		state = s;
		stateAt = System.currentTimeMillis();
		if (s.gifts != null && s.gifts.found != null) {
			synchronized (pending) {
				pending.removeAll(s.gifts.found);
			}
		}
		revision++;
	}

	// Aktionen

	public void findGift(final String id) {
		if (!Gifts.valid(id) || pending.contains(id)) return;
		final String token = token();
		final ChristmasApi api = api();
		if (token == null || api == null) return;
		pending.add(id);
		revision++;
		if (!submit(new Runnable() {
			@Override
			public void run() {
				try {
					applyFind(id, api.find(token, id));
				} catch (ApiException e) {
					pending.remove(id);
					revision++;
					if (e.unauthorized()) rejected(token);
					if ("event_inactive".equals(e.code())) {
						toast(I18n.tr("christmas.toast.over.title"), I18n.tr("christmas.toast.over.text"));
					} else if (!e.rateLimited()) {
						toast(I18n.tr("christmas.toast.error.title"), I18n.tr("christmas.error.network"));
					}
				} catch (IOException | RuntimeException e) {
					pending.remove(id);
					revision++;
					toast(I18n.tr("christmas.toast.error.title"), I18n.tr("christmas.error.network"));
				}
			}
		})) pending.remove(id);
	}

	public void applyFind(String id, ChristmasApi.FindResult r) {
		ChristmasApi.State next = copy(state);
		if (next.gifts == null) next.gifts = new ChristmasApi.GiftHunt();
		List<String> found = r != null && r.found != null ? new ArrayList<String>(r.found)
				: new ArrayList<String>(next.gifts.found == null ? Collections.<String>emptyList() : next.gifts.found);
		if (!found.contains(id)) found.add(id);
		next.gifts.found = found;
		int count = r != null && r.count != null ? r.count : countValid(found);
		boolean complete = r != null && Boolean.TRUE.equals(r.complete);
		setState(next);
		pending.remove(id);
		if (complete) {
			toast(I18n.tr("christmas.toast.found.title"), I18n.tr("christmas.toast.complete"));
		} else {
			toast(I18n.tr("christmas.toast.found.title"), I18n.tr("christmas.toast.found.text", count, total()));
		}
		stateAt = 0;
		retryAt = 0;
	}

	public void openDoor(final int door) {
		if (doorBusy || door < 1 || door > 24) return;
		final String token = token();
		final ChristmasApi api = api();
		if (token == null || api == null) {
			doorError = "christmas.error.offline";
			return;
		}
		doorBusy = true;
		doorError = null;
		pendingDoor.add(Integer.valueOf(door));
		revision++;
		if (!submit(new Runnable() {
			@Override
			public void run() {
				try {
					applyDoor(door, api.openDoor(token, door));
				} catch (ChristmasApi.DoorRefused e) {
					pendingDoor.remove(Integer.valueOf(door));
					doorError = "door_opened".equals(e.code) ? "christmas.error.doorOpen" : "christmas.error.doorEarly";
					stateAt = 0;
					retryAt = 0;
				} catch (ApiException e) {
					pendingDoor.remove(Integer.valueOf(door));
					if (e.unauthorized()) rejected(token);
					doorError = "event_inactive".equals(e.code()) ? "christmas.toast.over.text" : "christmas.error.network";
				} catch (IOException | RuntimeException e) {
					pendingDoor.remove(Integer.valueOf(door));
					doorError = "christmas.error.network";
				} finally {
					doorBusy = false;
					revision++;
				}
			}
		})) {
			pendingDoor.remove(Integer.valueOf(door));
			doorBusy = false;
			doorError = "christmas.error.network";
		}
	}

	public void applyDoor(int door, ChristmasApi.DoorResult r) {
		ChristmasApi.State next = copy(state);
		if (next.doors != null) {
			for (ChristmasApi.Door d : next.doors) {
				if (d != null && d.door != null && d.door == door) {
					d.state = "open";
					if (r != null) {
						d.openedAt = r.openedAt;
						d.reward = r.reward;
					}
				}
			}
		}
		setState(next);
		pendingDoor.remove(Integer.valueOf(door));
		String reward = null;
		if (r != null && r.reward != null) reward = ChristmasApi.name(r.reward.name, I18n.code(), r.reward.id);
		toast(I18n.tr("christmas.toast.door.title", door), reward == null ? I18n.tr("christmas.toast.door.text") : reward);
		stateAt = 0;
		retryAt = 0;
	}

	public static void toast(String title, String text) {
		HalloweenToast.show(HalloweenToast.GIFT, title, text);
	}

	// Hilfen

	private static int countValid(List<String> found) {
		int n = 0;
		for (String id : found) if (Gifts.valid(id)) n++;
		return n;
	}

	private static ChristmasApi.State copy(ChristmasApi.State s) {
		if (s == null) return new ChristmasApi.State();
		ChristmasApi.State n = ChristmasApi.GSON.fromJson(ChristmasApi.GSON.toJson(s), ChristmasApi.State.class);
		return n == null ? new ChristmasApi.State() : n;
	}

	private String token() {
		TrsOnline o = TrsOnline.current();
		return o == null ? null : o.token();
	}

	private void rejected(String token) {
		TrsOnline o = TrsOnline.current();
		if (o != null) o.tokenRejected(token);
	}

	private ChristmasApi api() {
		Http h = http;
		TrsOnline o = TrsOnline.current();
		if (h == null || o == null) return null;
		return new ChristmasApi(h, o.apiBase());
	}

	private synchronized boolean submit(Runnable task) {
		if (worker == null) {
			ThreadPoolExecutor ex = new ThreadPoolExecutor(1, 1, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(16), r -> {
				Thread t = new Thread(r, "TRS-Christmas");
				t.setDaemon(true);
				return t;
			});
			ex.allowCoreThreadTimeOut(true);
			worker = ex;
		}
		try {
			worker.execute(task);
			return true;
		} catch (RejectedExecutionException e) {
			return false;
		}
	}

	void resetForTest() {
		state = null;
		stateAt = 0;
		retryAt = 0;
		loading = false;
		pending.clear();
		pendingDoor.clear();
		doorBusy = false;
		doorError = null;
	}

	public void setStateForTest(ChristmasApi.State s) {
		if (s == null) {
			state = null;
		} else {
			setState(s);
		}
	}

	public void demoState(int today) {
		ChristmasApi.State s = new ChristmasApi.State();
		s.active = Boolean.TRUE;
		s.doorsActive = Boolean.TRUE;
		s.today = today;
		s.doors = new ArrayList<ChristmasApi.Door>();
		for (int d = 1; d <= 24; d++) {
			ChristmasApi.Door door = new ChristmasApi.Door();
			door.door = d;
			door.big = d == 12 || d == 24;
			door.state = d < today - 1 ? "open" : d < today ? "missed" : d == today ? "today" : "locked";
			s.doors.add(door);
		}
		s.gifts = new ChristmasApi.GiftHunt();
		s.gifts.total = Gifts.TOTAL;
		s.gifts.found = new ArrayList<String>(Gifts.ALL.subList(0, 5));
		s.gifts.hints = new ArrayList<ChristmasApi.Hint>();
		for (String id : Gifts.ALL) {
			ChristmasApi.Hint h = new ChristmasApi.Hint();
			h.id = id;
			h.place = id.split("-")[1];
			h.hint = new LinkedHashMap<String, String>();
			h.hint.put("en", "A sleigh crosses the title now and then.");
			h.hint.put("de", "Ein Schlitten faehrt alle paar Minuten durchs Titelbild.");
			h.hint.put("es", "Un trineo cruza la pantalla de vez en cuando.");
			s.gifts.hints.add(h);
		}
		s.badges = new ArrayList<String>(Collections.singletonList("christmas2026"));
		setState(s);
	}
}
