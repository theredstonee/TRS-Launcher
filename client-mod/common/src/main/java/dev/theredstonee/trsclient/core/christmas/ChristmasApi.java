package dev.theredstonee.trsclient.core.christmas;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonParser;
import com.google.gson.JsonSyntaxException;
import dev.theredstonee.trsclient.core.halloween.HalloweenApi;
import dev.theredstonee.trsclient.core.online.ApiException;
import dev.theredstonee.trsclient.core.online.Http;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

public final class ChristmasApi {
	static final Gson GSON = new Gson();
	private static final String JSON = "application/json";

	private final Http http;
	private final String base;

	public ChristmasApi(Http http, String base) {
		this.http = http;
		this.base = base;
	}

	public static final class State {
		public Boolean active;
		public Boolean doorsActive;
		public String startsAt;
		public String endsAt;
		public String catchUpEndsAt;
		public String newYearAt;
		public Integer today;
		public String nextDoorAt;
		public List<Door> doors;
		public GiftHunt gifts;
		public List<String> badges;
		public Presents presents;
	}

	public static final class Door {
		public Integer door;
		public Boolean big;
		public String state;
		public String opensAt;
		public String openedAt;
		public Reward reward;
	}

	public static final class Presents {
		public Integer unopened;
		public String unwrapFrom;
		public Boolean canUnwrap;
	}

	public static final class GiftHunt {
		public Integer total;
		public List<String> found;
		public List<Hint> hints;
	}

	public static final class Hint {
		public String id;
		public String place;
		public Map<String, String> hint;
	}

	public static final class Reward {
		public String kind;
		public String id;
		public Map<String, String> name;
		public Boolean transferable;
		public Boolean available;
	}

	public static final class DoorResult {
		public Integer door;
		public String openedAt;
		public Reward reward;
	}

	public static final class FindResult {
		public List<String> found;
		public Integer count;
		public Boolean complete;
		public FindReward reward;
	}

	public static final class FindReward {
		public String badge;
		public String cape;
	}

	public static final class DoorRefused extends Exception {
		public final String code;

		DoorRefused(String code) {
			super(code);
			this.code = code;
		}
	}

	public State state(String token) throws IOException, ApiException {
		return parseState(call("GET", "/v1/me/christmas", null, token).text());
	}

	public DoorResult openDoor(String token, int door) throws IOException, ApiException, DoorRefused {
		if (door < 1 || door > 24) throw new DoorRefused("invalid_request");
		Http.Response r = http.send(request("POST", "/v1/me/christmas/doors/" + door, "{}", token));
		if (r.status == 409 || r.status == 403 || r.status == 404) throw new DoorRefused(HalloweenApiCodes.code(r));
		if (r.status != 200 && r.status != 201) throw new ApiException(r.status, HalloweenApiCodes.code(r), HalloweenApiCodes.retry(r), r.text());
		return parse(r.text(), DoorResult.class);
	}

	public FindResult find(String token, String giftId) throws IOException, ApiException {
		if (!Gifts.valid(giftId)) throw new ApiException(404, "gift_unknown", 0);
		return parse(call("POST", "/v1/me/christmas/gifts/" + giftId, "{}", token).text(), FindResult.class);
	}

	public static State parseState(String json) {
		if (json == null || json.isEmpty()) return null;
		try {
			return GSON.fromJson(json, State.class);
		} catch (JsonSyntaxException | IllegalStateException | NumberFormatException e) {
			return null;
		}
	}

	private Http.Request request(String method, String path, String json, String token) {
		Http.Request request = new Http.Request(method, base + path).header("Accept", JSON);
		if (json != null) {
			request.header("Content-Type", JSON);
			request.body = json.getBytes(StandardCharsets.UTF_8);
		}
		if (token != null) request.header("Authorization", "Bearer " + token);
		request.maxBytes = 64 * 1024;
		return request;
	}

	private Http.Response call(String method, String path, String json, String token) throws IOException, ApiException {
		Http.Response response = http.send(request(method, path, json, token));
		if (response.status != 200) {
			throw new ApiException(response.status, HalloweenApiCodes.code(response), HalloweenApiCodes.retry(response), response.text());
		}
		return response;
	}

	private static <T> T parse(String text, Class<T> type) throws ApiException {
		try {
			T v = GSON.fromJson(text, type);
			if (v == null) throw new ApiException(200, "invalid_json", 0);
			return v;
		} catch (JsonSyntaxException | IllegalStateException | NumberFormatException e) {
			throw new ApiException(200, "invalid_json", 0);
		}
	}

	public static String name(Map<String, String> names, String lang, String fallback) {
		return HalloweenApi.name(names, lang, fallback);
	}

	static final class HalloweenApiCodes {
		static String code(Http.Response response) {
			try {
				JsonElement root = new JsonParser().parse(response.text());
				if (root.isJsonObject() && root.getAsJsonObject().has("error")) {
					JsonElement err = root.getAsJsonObject().get("error");
					if (err.isJsonObject() && err.getAsJsonObject().has("code")) return err.getAsJsonObject().get("code").getAsString();
					if (err.isJsonPrimitive()) return err.getAsString();
				}
			} catch (RuntimeException ignored) {
				// kein JSON
			}
			return "http_" + response.status;
		}

		static long retry(Http.Response response) {
			String raw = response.header("Retry-After");
			if (raw == null) return 0;
			try {
				return Math.max(1, Math.min(900, Long.parseLong(raw.trim()))) * 1000L;
			} catch (NumberFormatException e) {
				return 2000L;
			}
		}
	}
}
