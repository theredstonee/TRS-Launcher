//? if >=1.16 {
package dev.theredstonee.trsclient.compat;

import net.minecraft.network.chat.FormattedText;
import net.minecraft.network.chat.Style;

import java.util.Optional;

public final class Texts {
	private Texts() {
	}

	public static <T> Optional<T> visit(FormattedText text, FormattedText.StyledContentConsumer<T> consumer, Style style) {
		//? if >=26.4 {
		/*return text.visitUnbounded(consumer, style);
		*///?} else {
		return text.visit(consumer, style);
		//?}
	}
}
//?}
