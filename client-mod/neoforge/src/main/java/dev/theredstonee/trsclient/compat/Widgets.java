package dev.theredstonee.trsclient.compat;

import net.minecraft.client.gui.components.AbstractWidget;

public final class Widgets {
	private Widgets() {
	}

	public static boolean visible(AbstractWidget w) {
		//? if >=26.4 {
		/*return w.isVisible();
		*///?} else {
		return w.visible;
		//?}
	}

	public static void setVisible(AbstractWidget w, boolean visible) {
		//? if >=26.4 {
		/*w.setVisible(visible);
		*///?} else {
		w.visible = visible;
		//?}
	}

	//? if >=1.16 {
	public static boolean highlighted(AbstractWidget w) {
		//? if >=26.4 {
		/*return w.isHighlighted();
		*///?} else {
		//? if >=1.18 {
		return w.isHoveredOrFocused();
		//?} else
		/*return w.isHovered();*/
		//?}
	}
	//?}
}
