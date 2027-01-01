package dev.theredstonee.trsclient.compat;

import com.mojang.blaze3d.platform.Window;
import net.minecraft.client.Minecraft;

public final class Mouse {
	private static final boolean[] DOWN = new boolean[16];

	private Mouse() {
	}

	public static void button(int button, int action) {
		if (button >= 0 && button < DOWN.length) DOWN[button] = action == 1;
	}

	//? if >=26.4 {
	/*public static boolean pressed(int button) {
		return button >= 0 && button < DOWN.length && DOWN[button];
	}
	*///?} elif >=26.3 {
	/*public static boolean pressed(int button) {
		net.minecraft.client.MouseHandler mouse = Minecraft.getInstance().mouseHandler;
		if (button == 0) return mouse.isLeftPressed();
		if (button == 1) return mouse.isRightPressed();
		return mouse.isMiddlePressed();
	}
	*///?}

	public static double rawX(Minecraft mc) {
		//? if >=26.4 {
		/*return mc.mouseHandler.getScaledXPos(mc.getWindow());
		*///?} else {
		return mc.mouseHandler.xpos();
		//?}
	}

	public static double rawY(Minecraft mc) {
		//? if >=26.4 {
		/*return mc.mouseHandler.getScaledYPos(mc.getWindow());
		*///?} else {
		return mc.mouseHandler.ypos();
		//?}
	}

	public static double guiX(Window w) {
		//? if >=26.4 {
		/*return Minecraft.getInstance().mouseHandler.getScaledXPos(w);
		*///?} else {
		return Minecraft.getInstance().mouseHandler.xpos() * w.getGuiScaledWidth() / Math.max(1, w.getScreenWidth());
		//?}
	}

	public static double guiY(Window w) {
		//? if >=26.4 {
		/*return Minecraft.getInstance().mouseHandler.getScaledYPos(w);
		*///?} else {
		return Minecraft.getInstance().mouseHandler.ypos() * w.getGuiScaledHeight() / Math.max(1, w.getScreenHeight());
		//?}
	}
}
