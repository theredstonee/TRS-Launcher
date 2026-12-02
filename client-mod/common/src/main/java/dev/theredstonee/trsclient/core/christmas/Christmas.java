package dev.theredstonee.trsclient.core.christmas;

import dev.theredstonee.trsclient.core.halloween.Halloween;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.function.LongSupplier;

public final class Christmas {
	public static final String ID = "christmas";
	public static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");
	public static final long NEW_YEAR_MS = ZonedDateTime.of(2027, 1, 1, 0, 0, 0, 0, BERLIN).toInstant().toEpochMilli();
	public static final long WARN_MS = 10 * 60_000L;
	public static final long FIREWORK_MS = 30 * 60_000L;

	private static volatile LongSupplier clock = initialClock();

	private Christmas() {
	}

	private static LongSupplier initialClock() {
		String raw = System.getProperty("trsclient.christmas.time");
		if (raw != null) {
			try {
				final long offset = LocalDateTime.parse(raw.trim()).atZone(BERLIN).toInstant().toEpochMilli() - System.currentTimeMillis();
				return new LongSupplier() {
					@Override
					public long getAsLong() {
						return System.currentTimeMillis() + offset;
					}
				};
			} catch (RuntimeException ignored) {
				// ungueltig = echte Zeit
			}
		}
		return new LongSupplier() {
			@Override
			public long getAsLong() {
				return System.currentTimeMillis();
			}
		};
	}

	public static void clock(LongSupplier source) {
		clock = source == null ? initialClock() : source;
	}

	public static long now() {
		return clock.getAsLong();
	}

	public static boolean active() {
		return Halloween.eventActive(ID);
	}

	public static boolean lookActive() {
		return Halloween.eventLookActive(ID);
	}

	public static ZonedDateTime berlin(long ms) {
		return java.time.Instant.ofEpochMilli(ms).atZone(BERLIN);
	}

	public static int adventDay(long ms) {
		ZonedDateTime t = berlin(ms);
		if (t.getMonthValue() != 12) return 0;
		int d = t.getDayOfMonth();
		return d >= 1 && d <= 24 ? d : 0;
	}

	public static boolean silvesterWarning(long ms) {
		return ms >= NEW_YEAR_MS - WARN_MS && ms < NEW_YEAR_MS;
	}

	public static boolean midnightWindow(long ms) {
		return ms >= NEW_YEAR_MS && ms < NEW_YEAR_MS + FIREWORK_MS;
	}

	public static long untilNewYear(long ms) {
		return Math.max(0, NEW_YEAR_MS - ms);
	}
}
