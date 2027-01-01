package dev.theredstonee.trsclient.compat;

import net.minecraft.client.resources.sounds.SimpleSoundInstance;
//? if >=26.4 {
import net.minecraft.core.Holder;
//?}
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;

public final class Sounds {
	private Sounds() {
	}

	public static SimpleSoundInstance button(float pitch) {
		//? if >=26.4 {
		/*return SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, pitch, 0.25F);
		*///?} else {
		return SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, pitch);
		//?}
	}

	public static SimpleSoundInstance ui(SoundEvent sound, float pitch) {
		//? if >=26.4 {
		/*return SimpleSoundInstance.forUI(Holder.direct(sound), pitch, 0.25F);
		*///?} else {
		return SimpleSoundInstance.forUI(sound, pitch);
		//?}
	}

	public static SimpleSoundInstance ui(SoundEvent sound, float pitch, float volume) {
		//? if >=26.4 {
		/*return SimpleSoundInstance.forUI(Holder.direct(sound), pitch, volume);
		*///?} else {
		return SimpleSoundInstance.forUI(sound, pitch, volume);
		//?}
	}
}
