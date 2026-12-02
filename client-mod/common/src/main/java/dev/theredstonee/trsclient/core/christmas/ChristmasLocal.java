package dev.theredstonee.trsclient.core.christmas;

import dev.theredstonee.trsclient.core.config.ConfigPart;
import dev.theredstonee.trsclient.core.config.TrsConfig;

public final class ChristmasLocal implements ConfigPart {
	private int doorToastDay;
	private boolean warnShown;
	private boolean greetShown;
	private int revision;

	public int doorToastDay() {
		return doorToastDay;
	}

	public void markDoorToast(int day) {
		if (doorToastDay == day) return;
		doorToastDay = day;
		revision++;
	}

	public boolean warnShown() {
		return warnShown;
	}

	public void markWarnShown() {
		if (warnShown) return;
		warnShown = true;
		revision++;
	}

	public boolean greetShown() {
		return greetShown;
	}

	public void markGreetShown() {
		if (greetShown) return;
		greetShown = true;
		revision++;
	}

	public int revision() {
		return revision;
	}

	@Override
	public void read(TrsConfig config) {
		TrsConfig.ChristmasData d = config.christmas;
		doorToastDay = d == null || d.doorToastDay == null ? 0 : d.doorToastDay;
		warnShown = d != null && Boolean.TRUE.equals(d.warnShown);
		greetShown = d != null && Boolean.TRUE.equals(d.greetShown);
		revision++;
	}

	@Override
	public void write(TrsConfig config) {
		if (doorToastDay == 0 && !warnShown && !greetShown) {
			config.christmas = null;
			return;
		}
		TrsConfig.ChristmasData d = new TrsConfig.ChristmasData();
		d.doorToastDay = doorToastDay == 0 ? null : Integer.valueOf(doorToastDay);
		d.warnShown = warnShown ? Boolean.TRUE : null;
		d.greetShown = greetShown ? Boolean.TRUE : null;
		config.christmas = d;
	}
}
