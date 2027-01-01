//? if >=1.17 {
package dev.theredstonee.trsclient.compat;

import net.minecraft.client.multiplayer.resolver.ServerAddress;

public final class Servers {
	private Servers() {
	}

	public static ServerAddress address(String host, int port) {
		//? if >=26.4 {
		/*return new ServerAddress(host, port, net.minecraft.network.QueryProperties.EMPTY);
		*///?} else {
		return new ServerAddress(host, port);
		//?}
	}
}
//?}
