package dev.theredstonee.trsclient.core.ui.menu;

import dev.theredstonee.trsclient.core.hud.HudProfiles;
import dev.theredstonee.trsclient.core.i18n.I18n;
import dev.theredstonee.trsclient.core.module.Category;
import dev.theredstonee.trsclient.core.module.HudModule;
import dev.theredstonee.trsclient.core.module.Module;
import dev.theredstonee.trsclient.core.module.NewMarkers;
import dev.theredstonee.trsclient.core.module.NewSince;
import dev.theredstonee.trsclient.core.module.Setting;
import dev.theredstonee.trsclient.core.ui.Anim;
import dev.theredstonee.trsclient.core.ui.Canvas;
import dev.theredstonee.trsclient.core.ui.ColorMath;
import dev.theredstonee.trsclient.core.ui.FadeCanvas;
import dev.theredstonee.trsclient.core.ui.Hits;
import dev.theredstonee.trsclient.core.ui.Icons;
import dev.theredstonee.trsclient.core.ui.Paint;
import dev.theredstonee.trsclient.core.ui.PixelFont;
import dev.theredstonee.trsclient.core.ui.Redstone;
import dev.theredstonee.trsclient.core.ui.TextInput;
import dev.theredstonee.trsclient.core.ui.Theme;
import dev.theredstonee.trsclient.core.ui.TileGrid;
import dev.theredstonee.trsclient.core.ui.UiKey;
import dev.theredstonee.trsclient.core.ui.UiScreen;
import dev.theredstonee.trsclient.core.ui.fox.Ember;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Das TRS-Menü: Kacheln aller Module mit Suche und Kategorie-Reitern, dahinter je Modul eine
 * Einstellungsseite und die Verwaltung der HUD-Profile. Alles versionsunabhängig – gezeichnet
 * wird über {@link Canvas}, Minecraft kommt nur über {@link MenuHost} ins Spiel.
 */
public final class ModMenu extends UiScreen {
	private enum Page {
		GRID, SETTINGS, PROFILES, PACKS, SERVERS, CIRCUITS, BUG_REPORT, NOTES, HALLOWEEN, CHRISTMAS, ABOUT
	}

	private static final int HEADER_H = 30;
	private static final int RAIL_W = 112;
	/** Kacheln: 2–4 Spalten, nie schmaler als das, damit Namen ganz passen. */
	private static final int TILE_MIN_W = 116;
	private static final int TILE_H = 60;
	private static final int TILE_GAP = 8;
	private static final int PAD = 10;
	private static final int MAX_COLUMNS = 4;
	/** Breite der Leiste und Mindestbreite der Kacheln – in kleinen Fenstern schmaler (siehe draw). */
	private int railW = RAIL_W;
	private int tileMin = TILE_MIN_W;

	private final MenuHost host;
	private final SettingsPanel panel = new SettingsPanel();
	private final TextInput search = new TextInput(32);
	/** Suchfeld des letzten Frames (x, y, Breite, Höhe) – für den Selbsttest. */
	private final int[] searchBox = new int[4];
	private final TextInput nameInput = new TextInput(HudProfiles.MAX_NAME_LENGTH);
	private final Map<String, Float> hover = new HashMap<String, Float>();

	private Page page = Page.GRID;
	private Category category;
	private Module selected;
	private int gridScroll;
	private int settingsScroll;
	private int settingsHeight;
	/** -1 = kein Umbenennen, -2 = neues Profil, sonst Profil-Index. */
	private int editingProfile = -1;
	private String profileError;
	/** „Hilfe“: Browser ließ sich nicht öffnen – Adresse der Docs steht dann einige Sekunden in der Kopfzeile. */
	private String docsFailed;
	private long docsFailedUntil;
	/** Seitenleiste: Bildlauf, wenn nicht alle Einträge ins Fenster passen (kleine Fenster, große GUI-Skalierung). */
	private int railScroll;
	private int railMaxScroll;
	private int railStep = 21;
	private final int[] railRect = new int[4];
	/** Zuletzt gezeichneter Inhaltsbereich (für das Mausrad). */
	private final int[] contentRect = new int[4];
	/** Spieler-Vorschau: Drehung (Grad), letzte Maus-x beim Ziehen, Zeitpunkt der letzten Bedienung. */
	private float previewYaw = 150f;
	private double previewDragX = Double.NaN;
	private long previewTouched;
	/** Modul-Pakete (Seite im Menü, dieselbe Auswahl wie in der Einführung). */
	private final PacksPage packsPage;
	/** Server-Profile (automatischer Wechsel je Server). */
	private final ServerProfilesPage serversPage;
	/** Schaltungs-Bibliothek (Unterseite, geöffnet von der Modulseite). */
	private final dev.theredstonee.trsclient.core.circuit.CircuitLibraryPage circuitsPage;
	/** „Bug melden“ (Issue an die TRS API). */
	private final dev.theredstonee.trsclient.core.ui.bugreport.BugReportPage bugPage;
	/** Modul, dessen Seite gerade offen ist (für die „NEU“-Markierungen). */
	private Module newsOpenFor;
	/** Notizen je Welt. */
	private final dev.theredstonee.trsclient.core.ui.notes.NotesPage notesPage;
	/** Halloween 2026 (nur während des Events in der Leiste). */
	private final HalloweenPage halloweenPage;
	private final ChristmasPage christmasPage;
	/** „Info“: Urheberhinweis und Lizenz (immer in der Leiste, kein Schalter). */
	private final AboutPage aboutPage;
	/** Seite beim letzten Zeichnen (Notizen beim Verlassen sichern). */
	private Page lastPage = Page.GRID;

	public ModMenu(MenuHost host) {
		this.host = host;
		// Sprache neu lesen (Launcher-Datei oder Minecraft-Sprache geändert?) – zwei Zeitstempel.
		I18n.refresh();
		final dev.theredstonee.trsclient.core.module.NewMarkers news = host.modules().clientState.news();
		panel.setBadge(new SettingsPanel.Badge() {
			@Override
			public boolean isNew(Setting setting) {
				Module m = selected;
				return m != null && news.isNew(m, setting);
			}
		});
		packsPage = new PacksPage(host.modules(), new dev.theredstonee.trsclient.core.module.ModulePacks.Support() {
			@Override
			public boolean supports(Module module) {
				return ModMenu.this.host.supports(module);
			}
		}, new Runnable() {
			@Override
			public void run() {
				ModMenu.this.host.playClick();
			}
		});
		serversPage = new ServerProfilesPage(host.modules().serverProfiles, new Runnable() {
			@Override
			public void run() {
				ModMenu.this.host.playClick();
			}
		}, new Runnable() {
			@Override
			public void run() {
				ModMenu.this.host.save();
			}
		});
		circuitsPage = new dev.theredstonee.trsclient.core.circuit.CircuitLibraryPage(new Runnable() {
			@Override
			public void run() {
				ModMenu.this.host.playClick();
			}
		}, new Runnable() {
			@Override
			public void run() {
				requestClose();
			}
		});
		bugPage = new dev.theredstonee.trsclient.core.ui.bugreport.BugReportPage(
				new dev.theredstonee.trsclient.core.ui.bugreport.BugReportPage.Host() {
					@Override
					public void click() {
						ModMenu.this.host.playClick();
					}

					@Override
					public void closeMenu() {
						requestClose();
					}

					@Override
					public String menuKey() {
						return ModMenu.this.host.menuKeyLabel();
					}

					@Override
					public String clipboard() {
						try {
							return ModMenu.this.host.clipboard();
						} catch (RuntimeException e) {
							return null;
						}
					}
				});
		notesPage = new dev.theredstonee.trsclient.core.ui.notes.NotesPage(new dev.theredstonee.trsclient.core.ui.notes.NotesPage.Host() {
			@Override
			public void click() {
				ModMenu.this.host.playClick();
			}

			@Override
			public String clipboard() {
				try {
					return ModMenu.this.host.clipboard();
				} catch (RuntimeException e) {
					return null;
				}
			}

			@Override
			public void save() {
				ModMenu.this.host.save();
			}
		});
		halloweenPage = new HalloweenPage(new HalloweenPage.Host() {
			@Override
			public void click() {
				ModMenu.this.host.playClick();
			}

			@Override
			public void save() {
				ModMenu.this.host.save();
			}

			@Override
			public dev.theredstonee.trsclient.core.module.HalloweenModules modules() {
				return ModMenu.this.host.modules().halloween;
			}
		});
		christmasPage = new ChristmasPage(new ChristmasPage.Host() {
			@Override
			public void click() {
				ModMenu.this.host.playClick();
			}

			@Override
			public void save() {
				ModMenu.this.host.save();
			}

			@Override
			public dev.theredstonee.trsclient.core.module.ChristmasModules modules() {
				return ModMenu.this.host.modules().christmas;
			}
		});
		aboutPage = new AboutPage(new Runnable() {
			@Override
			public void run() {
				ModMenu.this.host.playClick();
			}
		});
		panel.setKeyLabel(new SettingsPanel.KeyLabel() {
			@Override
			public String label(String keyName) {
				return ModMenu.this.host.keyLabel(keyName);
			}
		});
	}

	/** Öffnet das Menü direkt auf der Einstellungsseite eines Moduls (Autotest, Verknüpfungen). */
	public ModMenu select(Module module) {
		if (module != null) {
			selected = module;
			page = Page.SETTINGS;
			panel.reset();
		}
		return this;
	}

	/** Einstellungsseite nach unten rollen (Autotest: untere Teile einer langen Seite zeigen). */
	public ModMenu scrollSettings(int pixels) {
		settingsScroll = Math.max(0, settingsScroll + pixels);
		return this;
	}

	/** Öffnet das Menü direkt bei einer Kategorie (Kachel-Ansicht). */
	public ModMenu showCategory(Category category) {
		this.category = category;
		page = Page.GRID;
		return this;
	}

	/** Öffnet das Menü direkt bei den Modul-Paketen. */
	public ModMenu showPacks() {
		page = Page.PACKS;
		return this;
	}

	/** Suchfeld (x, y, Breite, Höhe) des letzten Frames (Selbsttest: echter Klick). */
	public int[] testSearchBox() {
		return searchBox.clone();
	}

	/** Text im Suchfeld (Selbsttest). */
	public String testSearchText() {
		return search.text();
	}

	/** Hat das Suchfeld den Fokus? (Selbsttest) */
	public boolean testSearchFocused() {
		return search.focused();
	}

	/** Modul-Pakete-Seite (Selbsttest). */
	public PacksPage packsPage() {
		return packsPage;
	}

	/** Öffnet das Menü direkt bei den Server-Profilen. */
	public ModMenu showServerProfiles() {
		page = Page.SERVERS;
		serversPage.reset();
		return this;
	}

	/** Öffnet das Menü direkt bei der Schaltungs-Bibliothek (optional gleich eine Schaltung). */
	public ModMenu showCircuits(dev.theredstonee.trsclient.core.circuit.Circuit circuit) {
		page = Page.CIRCUITS;
		circuitsPage.reset();
		if (circuit != null) circuitsPage.show(circuit);
		return this;
	}

	/** Öffnet das Menü direkt bei „Bug melden“. */
	public ModMenu showBugReport() {
		if (dev.theredstonee.trsclient.core.bugreport.BugReports.get() != null) {
			page = Page.BUG_REPORT;
			bugPage.opened();
		}
		return this;
	}

	/** Öffnet das Menü direkt bei den Notizen (Liste der aktuellen Welt). */
	public ModMenu showNotes() {
		if (notesAvailable()) {
			page = Page.NOTES;
			notesPage.opened();
		}
		return this;
	}

	/** Notiz-Seite (Selbsttest). */
	public dev.theredstonee.trsclient.core.ui.notes.NotesPage notesPage() {
		return notesPage;
	}

	/** Gibt es die Notizen hier (Modul an, von dieser Version unterstützt)? */
	private boolean notesAvailable() {
		Module m = host.modules().notes.notes;
		return dev.theredstonee.trsclient.core.notes.Notes.get() != null && shown(m) && m.isEnabled();
	}

	/** Öffnet das Menü direkt bei der Halloween-Seite (nur während des Events; Autotest, Verknüpfungen). */
	public ModMenu showHalloween() {
		if (HalloweenPage.available()) {
			page = Page.HALLOWEEN;
			halloweenPage.opened();
		}
		return this;
	}

	public ModMenu showChristmas() {
		if (ChristmasPage.available()) {
			page = Page.CHRISTMAS;
			christmasPage.opened();
		}
		return this;
	}

	public ChristmasPage christmasPage() {
		return christmasPage;
	}

	/** Halloween-Seite (Selbsttest). */
	public HalloweenPage halloweenPage() {
		return halloweenPage;
	}

	/** Öffnet das Menü direkt bei „Info“ (Autotest). */
	public ModMenu showAbout() {
		page = Page.ABOUT;
		aboutPage.opened();
		return this;
	}

	/** Öffnet das Menü direkt bei den HUD-Profilen. */
	public ModMenu showProfiles() {
		page = Page.PROFILES;
		return this;
	}

	@Override
	protected void onClosed() {
		bugPage.closed();
		notesPage.closed();
		host.modules().clientState.news().closed();
		host.save();
		host.closeScreen();
	}

	// --- Zeichnen ---

	@Override
	protected void draw(Canvas raw, int width, int height, int mouseX, int mouseY, float dt) {
		Theme t = Theme.get();
		Canvas c = FadeCanvas.of(raw, alpha());
		c.fill(0, 0, width, height, t.scrim);

		// Fenster: nutzt den Bildschirm (GUI-Pixel – wächst also mit kleinerer GUI-Größe mit).
		int pw = Math.min(width - 16, Math.max(Math.min(440, width - 16), Math.min(780, Math.round(width * 0.86f))));
		int ph = Math.min(height - 16, Math.max(Math.min(264, height - 16), Math.min(470, Math.round(height * 0.86f))));
		int px = (width - pw) / 2;
		int py = (height - ph) / 2 + Math.round((1 - Anim.easeOut(open)) * 14);

		// Das Fenster liegt über allem, was vorher gezeichnet wurde (HUD-Text hat eigene Tiefe).
		c.push();
		c.raise(300f);
		Redstone.window(c, px, py, pw, ph);
		boolean narrow = pw < 520;
		railW = narrow ? 96 : RAIL_W;
		tileMin = narrow ? 98 : TILE_MIN_W;

		header(c, px, py, pw, mouseX, mouseY);
		rail(c, px + PAD, py + HEADER_H + PAD, railW - PAD - 6, ph - HEADER_H - PAD * 2, mouseX, mouseY, dt);
		// Trennlinie zwischen Leiste und Inhalt: unbestromter Staub.
		Redstone.dustV(c, px + railW, py + HEADER_H + PAD, py + ph - PAD, Theme.get().dustOff, 0f);

		int cx = px + railW + PAD;
		int cy = py + HEADER_H + PAD;
		int cw = pw - railW - PAD * 2;
		int ch = ph - HEADER_H - PAD * 2;
		contentRect[0] = cx;
		contentRect[1] = cy;
		contentRect[2] = cw;
		contentRect[3] = ch;
		if (ServerProfilesPage.takeOpenRequest()) {
			page = Page.SERVERS;
			serversPage.reset();
		}
		if (dev.theredstonee.trsclient.core.circuit.CircuitLibraryPage.takeOpenRequest()) {
			page = Page.CIRCUITS;
			circuitsPage.reset();
		}
		dev.theredstonee.trsclient.core.bugreport.BugReports bugReports = dev.theredstonee.trsclient.core.bugreport.BugReports.get();
		if (bugReports != null && bugReports.takeOpenRequest()) {
			page = Page.BUG_REPORT;
			bugPage.opened();
		}
		if (dev.theredstonee.trsclient.core.notes.Notes.takeOpenRequest() && notesAvailable()) {
			page = Page.NOTES;
			notesPage.opened();
		}
		if (lastPage == Page.NOTES && page != Page.NOTES) notesPage.closed();
		lastPage = page;
		if (newsOpenFor != null && (page != Page.SETTINGS || selected != newsOpenFor)) {
			host.modules().clientState.news().closed();
			newsOpenFor = null;
		}
		switch (page) {
			case SETTINGS:
				settingsPage(c, cx, cy, cw, ch, mouseX, mouseY, dt);
				break;
			case PROFILES:
				profileTabs(c, cx, cy, cw, mouseX, mouseY);
				profilesPage(c, cx, cy + 20, cw, ch - 20, mouseX, mouseY);
				break;
			case PACKS:
				packsPage(c, cx, cy, cw, ch, mouseX, mouseY);
				break;
			case SERVERS:
				profileTabs(c, cx, cy, cw, mouseX, mouseY);
				serversPage.draw(c, hits, cx + 2, cy + 20, cw - 4, ch - 20, mouseX, mouseY);
				break;
			case CIRCUITS:
				circuitsPage.draw(c, hits, cx + 2, cy, cw - 4, ch, mouseX, mouseY);
				break;
			case BUG_REPORT:
				bugPage.draw(c, hits, cx + 2, cy, cw - 4, ch, mouseX, mouseY, dt);
				break;
			case NOTES:
				notesPage.draw(c, hits, cx + 2, cy, cw - 4, ch, mouseX, mouseY);
				break;
			case HALLOWEEN:
				if (!HalloweenPage.available()) {
					page = Page.GRID;
					grid(c, cx, cy, cw, ch, mouseX, mouseY, dt);
					break;
				}
				halloweenPage.draw(c, hits, cx + 2, cy, cw - 4, ch, mouseX, mouseY, dt);
				break;
			case CHRISTMAS:
				if (!ChristmasPage.available()) {
					page = Page.GRID;
					grid(c, cx, cy, cw, ch, mouseX, mouseY, dt);
					break;
				}
				christmasPage.draw(c, hits, cx + 2, cy, cw - 4, ch, mouseX, mouseY, dt);
				break;
			case ABOUT:
				aboutPage.draw(c, hits, cx + 2, cy, cw - 4, ch, mouseX, mouseY);
				break;
			default:
				grid(c, cx, cy, cw, ch, mouseX, mouseY, dt);
				break;
		}
		if (page == Page.SETTINGS) {
			dev.theredstonee.trsclient.core.christmas.Gifts.draw(c, hits, dev.theredstonee.trsclient.core.christmas.Gifts.CLIENT_OPTIONS,
					cx + cw - 14, cy + ch - 12, mouseX, mouseY);
		} else if (page == Page.SERVERS) {
			dev.theredstonee.trsclient.core.christmas.Gifts.draw(c, hits, dev.theredstonee.trsclient.core.christmas.Gifts.CLIENT_SERVERS,
					cx + cw - 14, cy + ch - 12, mouseX, mouseY);
		}
		noticeWarning(c, px, py + ph - PAD, pw);
		if (t.winter && open < 0.999f) {
			// Winternacht: das Fenster friert beim Öffnen kurz an – heller Reif, der gleich wieder klar wird.
			float frost = 1f - Anim.easeOut(open);
			c.fill(px + 1, py + 1, px + pw - 1, py + ph - 1, ColorMath.withAlpha(0xFFEAF6FF, Math.round(110 * frost)));
		}
		if (t.fox && open < 0.999f) {
			// Fuchsbau: das Fenster glimmt beim Öffnen kurz warm auf (wie die Menüs im Launcher).
			float ember = 1f - Anim.easeOut(open);
			c.fill(px + 1, py + 1, px + pw - 1, py + ph - 1, ColorMath.withAlpha(0xFFFFB050, Math.round(90 * ember)));
		}
		c.pop();
	}

	/** Urheberhinweis fehlt oder wurde geändert: rote Leiste am Fensterrand auf jeder Seite; ein Klick öffnet „Info“. */
	private void noticeWarning(Canvas c, int px, int y, int pw) {
		if (dev.theredstonee.trsclient.core.legal.AuthorNotice.intact()) return;
		c.fill(px + 1, y, px + pw - 1, y + PAD - 1, AboutPage.WARNING_FILL);
		Paint.textClipped(c, dev.theredstonee.trsclient.core.legal.AuthorNotice.warningShort(), px + PAD, y + 1, pw - PAD * 2, AboutPage.WARNING_TEXT, false);
		hits.add(px + 1, y, pw - 2, PAD - 1, new Runnable() {
			@Override
			public void run() {
				host.playClick();
				showAbout();
			}
		});
	}

	private void header(Canvas c, int px, int py, int pw, int mx, int my) {
		Theme t = Theme.get();
		c.fill(px + 1, py + 2, px + pw - 1, py + HEADER_H, t.surfaceHigh);
		c.fill(px + 1, py + HEADER_H - 1, px + pw - 1, py + HEADER_H, t.border);
		// Schriftzug: "TRS" in Pixelschrift mit Leuchten, daneben "Client"
		int lx = px + PAD;
		int ly = py + (HEADER_H - PixelFont.HEIGHT * 2) / 2;
		List<int[]> rects = PixelFont.rects("TRS");
		int glow = ColorMath.withAlpha(t.glow, 40);
		for (int[] r : rects) c.fill(lx + r[0] * 2 - 1, ly + r[1] * 2 - 1, lx + r[2] * 2 + 1, ly + r[3] * 2 + 1, glow);
		int light = ColorMath.lerp(t.accent, 0xFFFFFFFF, 0.3f);
		for (int[] r : rects) c.fill(lx + r[0] * 2, ly + r[1] * 2, lx + r[2] * 2, ly + r[3] * 2, r[1] == 0 ? light : t.accent);
		String client = I18n.tr("menu.client");
		int clientX = lx + PixelFont.width("TRS") * 2 + 5;
		c.text(client, clientX, py + (HEADER_H - 8) / 2, t.textDim, false);
		if (t.halloween) {
			// Halloween: Spinnennetz in der Ecke, Blutstropfen an der Kopfkante, Kürbislaterne neben dem Schriftzug.
			float sec = (System.nanoTime() / 1_000_000L % 100_000L) / 1000f;
			dev.theredstonee.trsclient.core.ui.halloween.HalloweenLook.menuHeader(c, px + 1, py + 2, pw - 2, HEADER_H - 2,
					clientX + c.textWidth(client) + 4, sec);
		}
		if (t.fox) {
			// Blätter auf dem Schriftzug, das Fuchsgesicht daneben und ein glimmender Ast unter dem Kopf, der nach rechts verglimmt.
			Ember.leafCaps(c, rects, lx, ly, 2);
			float sec = (System.nanoTime() / 1_000_000L % 100_000L) / 1000f;
			Ember.foxMark(c, clientX + c.textWidth(client) + 5, py + (HEADER_H - 7) / 2, 1, t.light ? t.accent : ColorMath.lerp(t.accent, 0xFFFFFFFF, 0.2f),
					Ember.blink(sec));
			int fx2 = px + 1 + Math.round((pw - 2) * 0.45f);
			int segs = 6;
			for (int i = 0; i < segs; i++) {
				int sx = px + 1 + (fx2 - px - 1) * i / segs;
				int ex = px + 1 + (fx2 - px - 1) * (i + 1) / segs;
				int a = Math.round(200 * (1f - i / (float) segs));
				c.fill(sx, py + HEADER_H - 1, ex, py + HEADER_H, ColorMath.withAlpha(t.dustOn, a));
			}
			for (int fx = px + 7; fx < fx2 - 2; fx += 19) {
				float f = 1f - (fx - px) / (float) Math.max(1, fx2 - px);
				c.fill(fx, py + HEADER_H - 1, fx + 2, py + HEADER_H, ColorMath.withAlpha(Ember.FLAME_CORE, Math.round(220 * f)));
			}
		}
		if (t.winter) {
			// Schnee auf dem Schriftzug, eine Schneeflocke daneben und eine Frostlinie mit Eiskristallen unter dem Kopf.
			dev.theredstonee.trsclient.core.ui.title.TitleUi.snowCaps(c, rects, lx, ly, 2);
			float sec = (System.nanoTime() / 1_000_000L % 100_000L) / 1000f;
			dev.theredstonee.trsclient.core.ui.winter.Frost.snowflake(c, clientX + c.textWidth(client) + 5, py + (HEADER_H - 9) / 2, 1,
					t.light ? 0xFF2B97D6 : 0xFFB8E7FF, dev.theredstonee.trsclient.core.ui.winter.Frost.glint(sec));
			int fx2 = px + 1 + Math.round((pw - 2) * 0.45f);
			int segs = 6;
			for (int i = 0; i < segs; i++) {
				int sx = px + 1 + (fx2 - px - 1) * i / segs;
				int ex = px + 1 + (fx2 - px - 1) * (i + 1) / segs;
				int a = Math.round(200 * (1f - i / (float) segs));
				c.fill(sx, py + HEADER_H - 1, ex, py + HEADER_H, ColorMath.withAlpha(t.dustOn, a));
			}
			for (int fx = px + 3; fx < fx2 - 2; fx += 14) {
				float f = 1f - (fx - px) / (float) Math.max(1, fx2 - px);
				c.fill(fx, py + HEADER_H - 2, fx + 2, py + HEADER_H, ColorMath.withAlpha(0xFFFFFFFF, Math.round(190 * f)));
			}
		}

		// Schließen
		int closeSize = 16;
		int closeX = px + pw - PAD - closeSize;
		int closeY = py + (HEADER_H - closeSize) / 2;
		boolean closeHover = inside(mx, my, closeX, closeY, closeSize, closeSize);
		Paint.iconButton(c, closeX, closeY, closeSize, "close", closeHover, false);
		hits.add(closeX, closeY, closeSize, closeSize, new Runnable() {
			@Override
			public void run() {
				host.playClick();
				requestClose();
			}
		});

		// Suchfeld (Mulde)
		int searchH = 16;
		int searchW = Math.min(180, Math.max(80, pw / 3));
		int searchX = closeX - 8 - searchW;
		int searchY = py + (HEADER_H - searchH) / 2;
		boolean searchHover = inside(mx, my, searchX, searchY, searchW, searchH);
		Redstone.well(c, searchX, searchY, searchW, searchH, search.focused() ? t.accent : (searchHover ? t.textDim : t.border));
		if (search.focused()) Redstone.glow(c, searchX, searchY, searchW, searchH, t.glow, 0.5f);
		Icons.draw(c, "search", searchX + 5, searchY + 4, 1, search.focused() ? t.dustOn : t.textDim);
		String shown = search.isEmpty() && !search.focused() ? I18n.tr("menu.search") : search.text();
		int textColor = search.isEmpty() && !search.focused() ? t.textDim : t.text;
		Paint.textClipped(c, shown, searchX + 16, searchY + 4, searchW - 22, textColor, false);
		if (search.focused() && (System.currentTimeMillis() / 500) % 2 == 0) {
			int caret = searchX + 16 + c.textWidth(search.text());
			c.fill(Math.min(caret, searchX + searchW - 3), searchY + 4, Math.min(caret + 1, searchX + searchW - 2), searchY + 12, t.dustOn);
		}
		searchBox[0] = searchX;
		searchBox[1] = searchY;
		searchBox[2] = searchW;
		searchBox[3] = searchH;
		hits.add(searchX, searchY, searchW, searchH, new Runnable() {
			@Override
			public void run() {
				search.setFocused(true);
			}
		});

		// „Hilfe“ ohne Browser: Adresse zwischen Schriftzug und Suchfeld zeigen (zum Abtippen).
		if (docsFailed != null && System.currentTimeMillis() < docsFailedUntil) {
			int nx = lx + PixelFont.width("TRS") * 2 + 5 + c.textWidth(I18n.tr("menu.client")) + 10;
			if (searchX - 8 - nx > 24) {
				Paint.textClipped(c, I18n.tr("bugreport.done.openFailed", docsFailed), nx, py + (HEADER_H - 8) / 2,
						searchX - 8 - nx, DOCS_WARN, false);
			}
		} else {
			docsFailed = null;
		}
	}

	private static final int DOCS_WARN = 0xFFF0C050;

	/** Docs (Überblick über den TRS Client) in der Client-Sprache im Browser öffnen. */
	private void openDocs() {
		String url = dev.theredstonee.trsclient.core.util.Docs.url(dev.theredstonee.trsclient.core.util.Docs.CLIENT_OVERVIEW);
		if (dev.theredstonee.trsclient.core.util.Links.open(url)) {
			docsFailed = null;
		} else {
			docsFailed = url;
			docsFailedUntil = System.currentTimeMillis() + 15000L;
		}
	}

	private void rail(Canvas c, int x, int y, int w, int h, int mx, int my, float dt) {
		Theme t = Theme.get();
		// Zeilenhöhe und Abstand so wählen, dass alle Einträge (und möglichst die Fußzeile) passen.
		// "Alle" + Kategorien + HUD-Editor + Profile + Modul-Pakete (+ Packs) (+ Konten)
		int shownCategories = 0;
		for (Category cat : Category.values()) {
			if (hasModules(cat)) shownCategories++;
		}
		int items = 4 + shownCategories + (host.hasPacks() ? 1 : 0) + (host.hasAccounts() ? 1 : 0)
				+ (host.hasWardrobe() ? 1 : 0) + (host.hasFriends() ? 1 : 0) + (host.hasClips() ? 1 : 0)
				+ (dev.theredstonee.trsclient.core.bugreport.BugReports.get() != null ? 1 : 0) + (notesAvailable() ? 1 : 0)
				+ (HalloweenPage.available() ? 1 : 0)
				+ (ChristmasPage.available() ? 1 : 0)
				+ (minigamesAvailable() ? 1 : 0)
				+ 2; // Hilfe (Docs), Info
		int rowH = 18;
		int gap = 3;
		int footer = 32;
		while (items * (rowH + gap) + 11 + footer > h && (gap > 1 || rowH > 14)) {
			if (gap > 1) gap--;
			else rowH--;
		}
		if (items * (rowH + gap) + 11 + footer > h) footer = 0;
		// Kleine Fenster: etwas enger, aber lesbar (Symbol 8 px + Text) – reicht es dann immer noch nicht, wird die
		// Leiste scrollbar (Mausrad, abgeschnitten am Fensterrand), statt Einträge unten aus dem Menü zu schieben.
		while (items * (rowH + gap) + 11 > h && (gap > 1 || rowH > 13)) {
			if (gap > 1) gap--;
			else rowH--;
		}
		int contentH = items * (rowH + gap) + 11;
		railMaxScroll = Math.max(0, contentH - gap - h);
		railScroll = Math.max(0, Math.min(railScroll, railMaxScroll));
		railStep = rowH + gap;
		railRect[0] = x;
		railRect[1] = y;
		railRect[2] = w + 6;
		railRect[3] = h;
		boolean scrolling = railMaxScroll > 0;
		if (scrolling) {
			c.scissor(x, y, x + w, y + h);
			hits.clip(x, y, w, h);
		}
		int cy = y - railScroll;
		railItem(c, x, cy, w, rowH, "layers", I18n.tr("menu.all"), category == null && page == Page.GRID, mx, my, new Runnable() {
			@Override
			public void run() {
				category = null;
				page = Page.GRID;
				gridScroll = 0;
			}
		});
		if (anyNew(null)) NewBadge.dot(c, x + w - 9, cy + (rowH - 5) / 2);
		cy += rowH + gap;
		Category[] categories = Category.values();
		for (int i = 0; i < categories.length; i++) {
			final Category cat = categories[i];
			// Reiter ohne ein einziges Modul dieser Version (z. B. Leistung in Forge 1.7.10) weglassen.
			if (!hasModules(cat)) continue;
			railItem(c, x, cy, w, rowH, cat.icon(), cat.label(), category == cat && page == Page.GRID, mx, my, new Runnable() {
				@Override
				public void run() {
					category = cat;
					page = Page.GRID;
					gridScroll = 0;
				}
			});
			if (anyNew(cat)) NewBadge.dot(c, x + w - 9, cy + (rowH - 5) / 2);
			cy += rowH + gap;
		}

		cy += 4;
		c.fill(x + 2, cy, x + w - 2, cy + 1, t.border);
		cy += 7;

		if (HalloweenPage.available()) {
			// Halloween 2026: Kürbis-Suche, Süßes oder Saures, Spuk-Schalter (nur während des Events).
			railItem(c, x, cy, w, rowH, "pumpkin", I18n.tr("menu.halloween"), page == Page.HALLOWEEN, mx, my, NewSince.MENU_HALLOWEEN,
					new Runnable() {
						@Override
						public void run() {
							if (page != Page.HALLOWEEN) halloweenPage.opened();
							page = Page.HALLOWEEN;
						}
					});
			cy += rowH + gap;
		}

		if (ChristmasPage.available()) {
			railItem(c, x, cy, w, rowH, "gift", I18n.tr("menu.christmas"), page == Page.CHRISTMAS, mx, my, NewSince.MENU_CHRISTMAS,
					new Runnable() {
						@Override
						public void run() {
							if (page != Page.CHRISTMAS) christmasPage.opened();
							page = Page.CHRISTMAS;
						}
					});
			cy += rowH + gap;
		}

		railItem(c, x, cy, w, rowH, "move", I18n.tr("menu.hudEditor"), false, mx, my, new Runnable() {
			@Override
			public void run() {
				host.save();
				host.openHudEditor();
			}
		});
		cy += rowH + gap;
		// Profile: Reiter „HUD“ und „Server“ (Server-Profile seit TRS Client 0.11.0 → „NEU“ bis zum ersten Öffnen).
		railItem(c, x, cy, w, rowH, "profile", I18n.tr("menu.profiles"), page == Page.PROFILES || page == Page.SERVERS, mx, my,
				NewSince.MENU_SERVER_PROFILES, new Runnable() {
			@Override
			public void run() {
				page = Page.PROFILES;
				editingProfile = -1;
				profileError = null;
			}
		});
		cy += rowH + gap;
		railItem(c, x, cy, w, rowH, "layers", I18n.tr("packs.mod.rail"), page == Page.PACKS, mx, my, NewSince.MENU_PACKS, new Runnable() {
			@Override
			public void run() {
				page = Page.PACKS;
			}
		});
		cy += rowH + gap;
		if (notesAvailable()) {
			railItem(c, x, cy, w, rowH, "note", I18n.tr("menu.notes"), page == Page.NOTES, mx, my, NewSince.MENU_NOTES, new Runnable() {
				@Override
				public void run() {
					if (page != Page.NOTES) notesPage.opened();
					page = Page.NOTES;
				}
			});
			cy += rowH + gap;
		}
		if (minigamesAvailable()) {
			railItem(c, x, cy, w, rowH, "game", I18n.tr("menu.minigames"), false, mx, my, NewSince.MENU_MINIGAMES, new Runnable() {
				@Override
				public void run() {
					host.save();
					host.openMinigames();
				}
			});
			cy += rowH + gap;
		}
		if (host.hasPacks()) {
			railItem(c, x, cy, w, rowH, "packs", I18n.tr("menu.packs"), false, mx, my, new Runnable() {
				@Override
				public void run() {
					host.save();
					host.openPacks();
				}
			});
			cy += rowH + gap;
		}
		if (host.hasAccounts()) {
			railItem(c, x, cy, w, rowH, "accounts", I18n.tr("menu.accounts"), false, mx, my, NewSince.MENU_ACCOUNTS, new Runnable() {
				@Override
				public void run() {
					host.save();
					host.openAccounts();
				}
			});
			cy += rowH + gap;
		}
		if (host.hasWardrobe()) {
			railItem(c, x, cy, w, rowH, "shirt", I18n.tr("menu.wardrobe"), false, mx, my, NewSince.MENU_WARDROBE, new Runnable() {
				@Override
				public void run() {
					host.save();
					host.openWardrobe();
				}
			});
			cy += rowH + gap;
		}
		if (host.hasFriends()) {
			railItem(c, x, cy, w, rowH, "friends", I18n.tr("menu.friends"), false, mx, my, NewSince.MENU_SOCIAL, new Runnable() {
				@Override
				public void run() {
					host.save();
					host.openFriends();
				}
			});
			cy += rowH + gap;
		}
		if (host.hasClips()) {
			railItem(c, x, cy, w, rowH, "image", I18n.tr("menu.clips"), false, mx, my, NewSince.MENU_CLIPS, new Runnable() {
				@Override
				public void run() {
					host.save();
					host.openClips();
				}
			});
			cy += rowH + gap;
		}
		// Hilfe: Dokumentation auf der Website in der Client-Sprache (Browser; klappt das nicht, steht die Adresse oben).
		railItem(c, x, cy, w, rowH, "help", I18n.tr("menu.docs"), false, mx, my, NewSince.MENU_DOCS, new Runnable() {
			@Override
			public void run() {
				openDocs();
			}
		});
		cy += rowH + gap;
		railItem(c, x, cy, w, rowH, "info", I18n.tr("menu.about"), page == Page.ABOUT, mx, my, new Runnable() {
			@Override
			public void run() {
				if (page != Page.ABOUT) aboutPage.opened();
				page = Page.ABOUT;
			}
		});
		cy += rowH + gap;
		if (dev.theredstonee.trsclient.core.bugreport.BugReports.get() != null) {
			railItem(c, x, cy, w, rowH, "bug", I18n.tr("menu.bugReport"), page == Page.BUG_REPORT, mx, my, NewSince.MENU_BUG_REPORT,
					new Runnable() {
						@Override
						public void run() {
							page = Page.BUG_REPORT;
							bugPage.opened();
						}
					});
			cy += rowH + gap;
		}
		if (scrolling) {
			hits.noClip();
			c.noScissor();
			// Bildlaufleiste rechts neben der Leiste (im Abstand zur Trennlinie).
			int barH = Math.max(12, h * h / (h + railMaxScroll));
			int barY = y + (h - barH) * railScroll / railMaxScroll;
			c.fill(x + w + 2, y, x + w + 4, y + h, ColorMath.withAlpha(t.border, 90));
			c.fill(x + w + 2, barY, x + w + 4, barY + barH, ColorMath.withAlpha(t.textDim, 190));
			return;
		}

		// Fußzeile der Leiste: wie viele Module unter Strom stehen, und die Taste des Menüs.
		int active = 0;
		int total = 0;
		List<Module> all = host.modules().registry.all();
		for (int i = 0; i < all.size(); i++) {
			if (!shown(all.get(i))) continue;
			total++;
			if (all.get(i).isEnabled()) active++;
		}
		int footerY = y + h - 30;
		if (footer == 0 || footerY < cy + 2) return;
		Redstone.pip(c, x + 2, footerY + 1, 7, active > 0 ? 1f : 0f);
		Paint.textClipped(c, I18n.tr("menu.activeCount", active, total), x + 14, footerY, w - 14, t.text, false);
		Redstone.keycap(c, x, footerY + 14, host.menuKeyLabel(), w);
	}

	/** Minispiele brauchen eine Tastatur, im Touch-Modus gibt es sie deshalb nicht. Ein Server kann das Modul sperren. */
	private boolean minigamesAvailable() {
		dev.theredstonee.trsclient.core.module.Module m = host.modules().minigames.minigames;
		return host.hasMinigames() && shown(m) && m.isEnabled() && !dev.theredstonee.trsclient.core.touch.TouchMode.enabled();
	}

	/** Gibt es in {@code cat} (null = überall) ein „NEU“-Modul dieser Version? */
	private boolean anyNew(Category cat) {
		dev.theredstonee.trsclient.core.module.NewMarkers news = host.modules().clientState.news();
		List<Module> all = host.modules().registry.all();
		for (int i = 0; i < all.size(); i++) {
			Module m = all.get(i);
			if ((cat == null || m.category() == cat) && shown(m) && news.hasNew(m)) return true;
		}
		return false;
	}

	/** Modul im Menü zeigen: vom Loader unterstützt und in diesem Build vorhanden. */
	private boolean shown(Module m) {
		return host.supports(m) && m.available();
	}

	private boolean hasModules(Category cat) {
		List<Module> all = host.modules().registry.all();
		for (int i = 0; i < all.size(); i++) {
			if (all.get(i).category() == cat && shown(all.get(i))) return true;
		}
		return false;
	}

	private void railItem(Canvas c, int x, int y, int w, int h, String icon, String label, boolean active,
			int mx, int my, Runnable action) {
		railItem(c, x, y, w, h, icon, label, active, mx, my, null, action);
	}

	/**
	 * Eintrag der Leiste; {@code newId} (siehe {@link NewSince}) = Bereich mit „NEU“-Schild, bis er einmal geöffnet
	 * wurde (in schmalen Leisten nur ein Punkt).
	 */
	private void railItem(Canvas c, int x, int y, int w, int h, String icon, String label, boolean active,
			int mx, int my, final String newId, final Runnable action) {
		Theme t = Theme.get();
		boolean hovered = inside(mx, my, x, y, w, h);
		if (active) {
			Redstone.block(c, x, y, w, h, ColorMath.withAlpha(t.accent, 44));
			Redstone.dustV(c, x, y + 2, y + h - 2, t.dustOn, 1f);
		} else if (hovered) {
			Redstone.block(c, x, y, w, h, t.surfaceHover);
			Redstone.dustV(c, x, y + 3, y + h - 3, t.dustOff, 0f);
		}
		Icons.draw(c, icon, x + 7, y + (h - 8) / 2, 1, active ? t.dustOn : (hovered ? t.text : t.textDim));
		final NewMarkers news = host.modules().clientState.news();
		boolean isNew = newId != null && news.isNew(newId);
		int labelW = w - 22;
		if (isNew) {
			int badgeW = NewBadge.width(c);
			int room = w - 22 - badgeW - 4;
			// Schild nur, wenn der Name daneben ganz bleibt – sonst (schmale Leiste) ein Punkt wie bei den Kategorien.
			if (room >= c.textWidth(label) && h >= NewBadge.HEIGHT) {
				labelW = Math.min(room, c.textWidth(label));
				NewBadge.draw(c, x + 19 + labelW + 4, y + (h - NewBadge.HEIGHT) / 2);
			} else {
				labelW = w - 32;
				NewBadge.dot(c, x + w - 9, y + (h - 5) / 2);
			}
		}
		Paint.textClipped(c, label, x + 19, y + (h - 8) / 2, labelW, active || hovered ? t.text : t.textDim, false);
		hits.add(x, y, w, h, new Click(newId == null ? action : new Runnable() {
			@Override
			public void run() {
				// Bereich geöffnet: kein „NEU“ mehr (auch auf dem Startbildschirm und – über den Sync – anderen PCs).
				if (news.markSeen(newId)) host.save();
				action.run();
			}
		}));
	}

	// --- Kachel-Ansicht ---

	private List<Module> visibleModules() {
		List<Module> out = new ArrayList<Module>();
		String query = search.text().trim();
		List<Module> all = host.modules().registry.all();
		for (int i = 0; i < all.size(); i++) {
			Module m = all.get(i);
			if (!shown(m)) continue;
			if (!query.isEmpty()) {
				if (m.matches(query)) out.add(m);
				continue;
			}
			if (category == null || m.category() == category) out.add(m);
		}
		return out;
	}

	private void grid(Canvas c, int x, int y, int w, int h, int mx, int my, float dt) {
		Theme t = Theme.get();
		List<Module> modules = visibleModules();
		int usable = w - 7;
		int minW = Math.max(tileMin, (usable - (MAX_COLUMNS - 1) * TILE_GAP) / MAX_COLUMNS);
		// Halloween: ein versteckter Kürbis als letzte „Kachel“ (nur in „Alle“ ohne Suche, bis er gefunden ist).
		boolean pumpkinTile = category == null && search.text().trim().isEmpty() && !modules.isEmpty()
				&& dev.theredstonee.trsclient.core.halloween.Halloween.active()
				&& dev.theredstonee.trsclient.core.halloween.HalloweenService.get().pumpkinVisible(
						dev.theredstonee.trsclient.core.halloween.Pumpkins.CLIENT_MODULES);
		TileGrid layout = TileGrid.of(usable, h - 6, modules.size() + (pumpkinTile ? 1 : 0), minW, TILE_H, TILE_GAP);
		gridScroll = layout.clampScroll(gridScroll);

		if (modules.isEmpty()) {
			Paint.textCentered(c, I18n.tr("menu.noMatch", search.text().trim()), x + w / 2, y + h / 2 - 10, t.text, false);
			Paint.textCentered(c, I18n.tr("menu.clearSearch"), x + w / 2, y + h / 2 + 2, t.textDim, false);
			return;
		}
		c.scissor(x, y, x + w, y + h);
		hits.clip(x, y, w, h);
		for (int i = 0; i < modules.size(); i++) {
			final Module m = modules.get(i);
			// 3 px Rand für das Leuchten der Kacheln
			int tx = x + 3 + layout.x(i);
			int ty = y + 3 + layout.y(i) - gridScroll;
			if (ty + TILE_H < y || ty > y + h) continue;
			boolean tileHover = inside(mx, my, tx, ty, layout.tileWidth, TILE_H) && inside(mx, my, x, y, w, h);
			float hv = Anim.approach(hoverOf(m.id()), tileHover ? 1f : 0f, dt, 0.05f);
			hover.put(m.id(), Float.valueOf(hv));
			tile(c, m, tx, ty, layout.tileWidth, TILE_H, tileHover, mx, my, dt);
		}
		if (pumpkinTile) {
			int last = modules.size();
			int tx = x + 3 + layout.x(last);
			int ty = y + 3 + layout.y(last) - gridScroll;
			dev.theredstonee.trsclient.core.halloween.Pumpkins.draw(c, hits, dev.theredstonee.trsclient.core.halloween.Pumpkins.CLIENT_MODULES,
					tx + layout.tileWidth / 2, ty + TILE_H / 2, mx, my);
		} else if (category == null && search.text().trim().isEmpty()) {
			// Platz-Animation nach dem Klick weiterlaufen lassen (der Kürbis ist schon „gefunden“).
			int last = Math.max(0, modules.size() - 1);
			int tx = x + 3 + layout.x(last) + layout.tileWidth + TILE_GAP;
			int ty = y + 3 + layout.y(last) - gridScroll;
			if (tx + layout.tileWidth <= x + w) {
				dev.theredstonee.trsclient.core.halloween.Pumpkins.draw(c, null, dev.theredstonee.trsclient.core.halloween.Pumpkins.CLIENT_MODULES,
						tx + layout.tileWidth / 2, ty + TILE_H / 2, mx, my);
			}
		}
		hits.noClip();
		c.noScissor();

		if (layout.maxScroll > 0) scrollbar(c, x + w - 2, y, h, gridScroll, layout.maxScroll);
	}

	private void tile(Canvas c, final Module m, int x, int y, int w, int h, boolean hovered, int mx, int my, float dt) {
		Theme t = Theme.get();
		float hv = hoverOf(m.id());
		float progress = Anim.approach(hoverOf(m.id() + "#on"), m.isEnabled() ? 1f : 0f, dt, 0.05f);
		hover.put(m.id() + "#on", Float.valueOf(progress));

		// Eingeschaltete Kacheln stehen "unter Strom": Akzent-Kante und Leuchten.
		int fill = ColorMath.lerp(ColorMath.lerp(t.surface, t.surfaceHover, hv), ColorMath.lerp(ColorMath.lerp(t.surface, t.surfaceHover, hv), t.accent, 0.09f), progress);
		int edge = ColorMath.lerp(ColorMath.lerp(t.border, t.textDim, hv * 0.6f), ColorMath.lerp(t.border, t.accent, 0.75f + 0.25f * hv), progress);
		if (progress > 0.02f) Redstone.glow(c, x, y, w, h, t.glow, progress * (0.45f + 0.35f * hv));
		Redstone.stone(c, x, y, w, h, fill, edge);

		int iconColor = ColorMath.lerp(hovered ? t.text : t.textDim, t.dustOn, progress);
		Redstone.iconWell(c, x + 8, y + 8, 2, m.icon(), iconColor, progress);
		if (host.modules().clientState.news().hasNew(m)) NewBadge.draw(c, x + 34, y + 11);

		int tw = 24;
		int tx = x + w - tw - 8;
		int ty = y + 10;
		boolean moduleLocked = m.serverLocked();
		boolean toggleHover = !moduleLocked && inside(mx, my, tx - 3, ty - 3, tw + 6, 18);
		Paint.toggle(c, tx, ty, tw, 12, progress, toggleHover);
		if (moduleLocked) c.fill(tx, ty, tx + tw, ty + 12, ColorMath.withAlpha(t.surface, 150));
		// Vom Server gesperrt/begrenzt: Schloss neben dem Schalter.
		if (m.serverRestricted()) Icons.draw(c, "lock", tx - 11, ty + 2, 1, moduleLocked ? t.dustOn : t.textDim);

		// Name ungekürzt: notfalls in zwei Zeilen.
		boolean gear = !m.settings().isEmpty();
		int nameW = w - 16 - (gear ? 12 : 0);
		List<String> lines = Paint.wrap(c, m.name(), nameW);
		int nameColor = ColorMath.lerp(t.text, 0xFFFFFFFF, progress * 0.4f);
		if (lines.size() <= 1) {
			Paint.textClipped(c, m.name(), x + 8, y + h - 16, nameW, nameColor, false);
		} else {
			Paint.textClipped(c, lines.get(0), x + 8, y + h - 25, nameW, nameColor, false);
			Paint.textClipped(c, Paint.join(lines, 1), x + 8, y + h - 15, nameW, nameColor, false);
		}
		if (gear) Icons.draw(c, "gear", x + w - 16, y + h - 15, 1, hovered ? t.dustOn : ColorMath.withAlpha(t.textDim, 170));

		hits.add(x, y, w, h, new Runnable() {
			@Override
			public void run() {
				host.playClick();
				selected = m;
				page = Page.SETTINGS;
				settingsScroll = 0;
				panel.reset();
			}
		});
		hits.add(tx - 3, ty - 3, tw + 6, 18, toggleAction(m));
	}

	/**
	 * Klick auf den An/Aus-Schalter eines Moduls. Vom Server gesperrt: nichts (TRS-Team: Nachfrage, nach „Ja“ wird
	 * umgeschaltet).
	 */
	private Runnable toggleAction(final Module m) {
		return new Runnable() {
			@Override
			public void run() {
				if (!m.serverLocked()) {
					host.playClick();
					m.toggle();
					return;
				}
				if (dev.theredstonee.trsclient.core.serverrules.BypassPrompt.available(m)) {
					host.playClick();
					dev.theredstonee.trsclient.core.serverrules.BypassPrompt.ask(m.id(), new Runnable() {
						@Override
						public void run() {
							m.toggle();
						}
					});
				}
			}
		};
	}

	/** Schmaler Rollbalken: unbestromter Staub, der sichtbare Teil leuchtet. */
	private static void scrollbar(Canvas c, int x, int y, int h, int scroll, int maxScroll) {
		Theme t = Theme.get();
		int barH = Math.max(14, h * h / (h + maxScroll));
		int barY = y + (h - barH) * scroll / maxScroll;
		c.fill(x, y, x + 2, y + h, t.dustOff);
		c.fill(x, barY, x + 2, barY + barH, t.dustOn);
	}

	private float hoverOf(String key) {
		Float v = hover.get(key);
		return v == null ? 0f : v.floatValue();
	}

	// --- Einstellungsseite ---

	private void settingsPage(Canvas c, int x, int y, int w, int h, int mx, int my, float dt) {
		Theme t = Theme.get();
		if (selected == null) {
			page = Page.GRID;
			return;
		}
		final Module m = selected;
		float progress = Anim.approach(hoverOf(m.id() + "#on"), m.isEnabled() ? 1f : 0f, dt, 0.05f);
		hover.put(m.id() + "#on", Float.valueOf(progress));

		// Kopf: Zurück, Symbol, Name, Zurücksetzen, Schalter
		int headH = 22;
		boolean backHover = inside(mx, my, x, y + 2, 18, 18);
		Paint.iconButton(c, x, y + 2, 18, "back", backHover, false);
		hits.add(x, y + 2, 18, 18, new Runnable() {
			@Override
			public void run() {
				host.playClick();
				page = Page.GRID;
				panel.reset();
			}
		});
		Redstone.iconWell(c, x + 24, y + 1, 2, m.icon(), ColorMath.lerp(t.textDim, t.dustOn, progress), progress);
		if (newsOpenFor != m) {
			// Seite geöffnet: Modul und seine neuen Einstellungen gelten als gesehen (Zeilen-Schilder bleiben bis zum Verlassen).
			host.modules().clientState.news().opened(m);
			newsOpenFor = m;
		}

		int tw = 26;
		int tx = x + w - tw - 2;
		boolean moduleLocked = m.serverLocked();
		boolean toggleHover = !moduleLocked && inside(mx, my, tx - 3, y + 2, tw + 6, 18);
		Paint.toggle(c, tx, y + 5, tw, 13, progress, toggleHover);
		if (moduleLocked) c.fill(tx, y + 5, tx + tw, y + 18, ColorMath.withAlpha(t.surface, 150));
		hits.add(tx - 3, y + 2, tw + 6, 18, toggleAction(m));
		int resetX = tx - 26;
		boolean resetHover = inside(mx, my, resetX, y + 2, 18, 18);
		Paint.iconButton(c, resetX, y + 2, 18, "reset", resetHover, false);
		hits.add(resetX, y + 2, 18, 18, new Runnable() {
			@Override
			public void run() {
				host.playClick();
				m.reset();
			}
		});
		int nameX = x + 52;
		c.text(c.clip(m.name(), resetX - nameX - 6), nameX, y + 4, t.text, false);
		String state = m.isEnabled() ? I18n.tr("common.enabled") : I18n.tr("common.disabled");
		// An/Aus vom Server gesperrt: statt der Kategorie „Vom Server“. Sind nur Einstellungen begrenzt, bleibt die
		// Kategorie stehen (sonst läse sich „An · Vom Server“ wie erzwungen an) – die Zeilen zeigen die Grenzen selbst.
		String where = moduleLocked ? I18n.tr("settings.serverLocked") : m.category().label();
		c.text(c.clip(state + " · " + where, resetX - nameX - 6), nameX, y + 14, m.isEnabled() ? t.dustOn : t.textDim, false);

		int top = y + headH + 8;
		c.fill(x, top - 4, x + w, top - 3, t.border);
		int bottom = y + h;
		List<MenuAction> actions = host.actions(m);
		if (!actions.isEmpty()) bottom -= 24;

		// Umhang-Physik: Live-Vorschau des eigenen Spielers – rechts daneben oder (schmal) darüber.
		int listX = x;
		int listW = w;
		int listTop = top;
		boolean preview = m == host.modules().capePhysics && host.playerPreviewState() != MenuHost.PREVIEW_UNSUPPORTED;
		if (preview) {
			if (w >= 260) {
				int pw = Math.max(100, Math.min(170, Math.round(w * 0.38f)));
				previewPanel(c, x + w - pw, top, pw, bottom - top, mx, my, dt);
				listW = w - pw - 8;
			} else {
				int ph = Math.min(130, Math.max(90, (bottom - top) / 2));
				previewPanel(c, x, top, w, ph, mx, my, dt);
				listTop = top + ph + 6;
			}
		}

		ModulePanel extra = ModulePanel.Registry.of(m);
		// Angeheftete Zusatzbereiche (Live-Vorschau) bleiben oben stehen, solange genug Platz für die Liste bleibt.
		if (extra != null && extra.pinned() && bottom - listTop >= 200) {
			listTop = extra.draw(c, hits, listX + 2, listTop, listW - 10, mx, my, new Runnable() {
				@Override
				public void run() {
					host.playClick();
				}
			}) + 2;
			extra = null;
		}
		c.scissor(listX, listTop, listX + listW, bottom);
		hits.clip(listX, listTop, listW, bottom - listTop);
		int ry = listTop + 2 - settingsScroll;
		ry = Paint.paragraph(c, m.description(), listX + 2, ry, Math.min(listW - 8, 360), 10, t.textDim) + 6;
		if (extra != null) {
			ry = extra.draw(c, hits, listX + 2, ry, listW - 10, mx, my, new Runnable() {
				@Override
				public void run() {
					host.playClick();
				}
			});
		}
		List<Setting> settings = m.settings();
		if (settings.isEmpty() && extra != null) {
			// Nur der Zusatzbereich (z. B. FPS-Boost) – kein „keine Einstellungen“.
		} else if (settings.isEmpty()) {
			ry = Paint.paragraph(c, I18n.tr("menu.noSettings"), listX + 2, ry + 2, Math.min(listW - 8, 360), 10, t.textDim) + 4;
		} else {
			ry = panel.draw(c, hits, settings, listX + 2, ry, listW - 10, mx, my);
		}
		settingsHeight = ry + settingsScroll - listTop;
		hits.noClip();
		c.noScissor();
		c.flush();

		int maxScroll = Math.max(0, settingsHeight - (bottom - listTop));
		settingsScroll = Math.max(0, Math.min(settingsScroll, maxScroll));
		if (maxScroll > 0) scrollbar(c, listX + listW - 2, listTop, bottom - listTop, settingsScroll, maxScroll);

		if (actions.isEmpty()) return;
		c.fill(x, bottom + 3, x + w, bottom + 4, t.border);
		int bx = x;
		for (int i = 0; i < actions.size(); i++) {
			final MenuAction action = actions.get(i);
			int bw = Math.min(w - (bx - x), c.textWidth(action.label()) + 20);
			boolean hovered = inside(mx, my, bx, y + h - 17, bw, 17);
			Paint.button(c, bx, y + h - 17, bw, 17, action.label(), i == 0, hovered);
			hits.add(bx, y + h - 17, bw, 17, new Runnable() {
				@Override
				public void run() {
					host.playClick();
					host.save();
					action.run();
				}
			});
			bx += bw + 6;
		}
	}

	/**
	 * Vorschau-Feld: der eigene Spieler dreht sich langsam (Ziehen mit der Maus dreht von Hand), darunter
	 * ob er gerade „steht“ oder „geht“ und ein Knopf zum Zurücksetzen aller Umhang-Einstellungen.
	 */
	private void previewPanel(Canvas c, int x, int y, int w, int h, int mx, int my, float dt) {
		Theme t = Theme.get();
		final Module m = selected;
		int buttonH = 17;
		int boxH = h - buttonH - 16;
		Redstone.well(c, x, y, w, boxH, t.border);
		long now = System.currentTimeMillis();
		boolean dragging = !Double.isNaN(previewDragX);
		// Nach 2 s ohne Bedienung dreht sich der Spieler wieder von selbst.
		if (!dragging && now - previewTouched > 2000) previewYaw = (previewYaw + dt * 30f) % 360f;
		int state = host.playerPreviewState();
		if (state == MenuHost.PREVIEW_OK) {
			c.flush();
			host.drawPlayerPreview(c, x + 1, y + 1, w - 2, boxH - 12, previewYaw);
			String caption = host.previewHasCape()
					? I18n.tr(host.previewWalking() ? "preview.walking" : "preview.standing")
					: I18n.tr("preview.noCape");
			Paint.textClipped(c, caption, x + 4, y + boxH - 11, w - 8, host.previewHasCape() ? t.textDim : t.dustOn, false);
			hits.addDrag(x, y, w, boxH, new Hits.Drag() {
				@Override
				public void to(double mouseX, double mouseY) {
					if (!Double.isNaN(previewDragX)) previewYaw = ((previewYaw + (float) (mouseX - previewDragX) * 2f) % 360f + 360f) % 360f;
					previewDragX = mouseX;
					previewTouched = System.currentTimeMillis();
				}
			});
		} else {
			List<String> lines = Paint.wrap(c, I18n.tr("preview.noPlayer"), w - 10);
			int ly = y + boxH / 2 - lines.size() * 5;
			for (int i = 0; i < lines.size(); i++) {
				Paint.textCentered(c, lines.get(i), x + w / 2, ly + i * 10, t.textDim, false);
			}
		}
		String label = I18n.tr("preview.reset");
		int by = y + boxH + 6;
		boolean hovered = inside(mx, my, x, by, w, buttonH);
		Paint.button(c, x, by, w, buttonH, label, false, hovered);
		hits.add(x, by, w, buttonH, new Runnable() {
			@Override
			public void run() {
				host.playClick();
				boolean on = m.isEnabled();
				m.reset();
				m.setEnabled(on);
			}
		});
	}

	// --- Modul-Pakete ---

	private void packsPage(Canvas c, int x, int y, int w, int h, int mx, int my) {
		Theme t = Theme.get();
		c.text(c.clip(I18n.tr("packs.mod.title"), w - 4), x + 2, y + 4, t.text, false);
		int top = y + 16;
		if (host.hasIntro()) {
			String label = I18n.tr("intro.restart");
			int bw = Math.min(w / 2, c.textWidth(label) + 20);
			int bx = x + w - bw;
			Paint.button(c, bx, y, bw, 16, label, false, inside(mx, my, bx, y, bw, 16));
			hits.add(bx, y, bw, 16, new Runnable() {
				@Override
				public void run() {
					host.playClick();
					host.save();
					host.openIntro();
				}
			});
			top = y + 20;
		}
		top = Paint.paragraph(c, I18n.tr("packs.mod.hint"), x + 2, top, w - 4, 10, t.textDim) + 4;
		packsPage.draw(c, hits, x + 2, top, w - 6, y + h - top, mx, my, true, new Runnable() {
			@Override
			public void run() {
				host.save();
			}
		});
	}

	// --- Profile ---

	/** Reiter der Profil-Seite: HUD-Profile | Server-Profile. */
	private void profileTabs(Canvas c, int x, int y, int w, int mx, int my) {
		String[] labels = {I18n.tr("profiles.tab.hud"), I18n.tr("profiles.tab.servers")};
		final Page[] pages = {Page.PROFILES, Page.SERVERS};
		int tx = x;
		for (int i = 0; i < 2; i++) {
			final Page target = pages[i];
			int tw = Math.min((w - 4) / 2, c.textWidth(labels[i]) + 20);
			boolean active = page == target;
			boolean hover = !active && inside(mx, my, tx, y, tw, 16);
			Paint.button(c, tx, y, tw, 16, labels[i], active, hover);
			if (!active) {
				hits.add(tx, y, tw, 16, new Click(new Runnable() {
					@Override
					public void run() {
						page = target;
						editingProfile = -1;
						profileError = null;
						if (target == Page.SERVERS) serversPage.reset();
					}
				}));
			}
			tx += tw + 4;
		}
		Redstone.dustH(c, x, x + w, y + 18, Theme.get().dustOff, 0f);
	}

	private void profilesPage(Canvas c, int x, int y, int w, int h, int mx, int my) {
		Theme t = Theme.get();
		final HudProfiles profiles = host.modules().profiles;
		c.text(c.clip(I18n.tr("profiles.title"), w - 4), x + 2, y + 4, t.text, false);
		String keyLabel = host.profileKeyLabel();
		boolean unbound = keyLabel == null || keyLabel.isEmpty();
		if (!unbound) {
			String hint = I18n.tr("profiles.switches");
			int hw = c.textWidth(hint);
			Paint.textRight(c, hint, x + w, y + 4, t.textDim, false);
			int kw = Math.min(90, c.textWidth(keyLabel) + 8);
			Redstone.keycap(c, x + w - hw - 6 - kw, y + 1, keyLabel, kw);
		}

		int rowH = 22;
		int ry = y + 20;
		int listBottom = y + h - 26;
		for (int i = 0; i < profiles.size() && ry + rowH <= listBottom; i++) {
			final int index = i;
			boolean active = profiles.activeIndex() == i;
			boolean rowHover = inside(mx, my, x, ry, w, rowH - 3);
			if (active) {
				Redstone.glow(c, x, ry, w, rowH - 3, t.glow, 0.35f);
				Redstone.stone(c, x, ry, w, rowH - 3, ColorMath.lerp(t.surface, t.accent, 0.1f), ColorMath.lerp(t.border, t.accent, 0.75f));
			} else {
				Redstone.stone(c, x, ry, w, rowH - 3, rowHover ? t.surfaceHover : t.surface, t.border);
			}
			Redstone.pip(c, x + 7, ry + 6, 7, active ? 1f : 0f);
			if (editingProfile == index) {
				drawInput(c, x + 20, ry + 2, w - 80, mx, my);
			} else {
				Paint.textClipped(c, profiles.name(i), x + 20, ry + 6, w - 76, active ? t.text : t.textDim, false);
				hits.add(x, ry, w - 44, rowH - 3, new Runnable() {
					@Override
					public void run() {
						host.playClick();
						profiles.switchTo(index);
					}
				});
			}
			int bx = x + w - 19;
			boolean delHover = inside(mx, my, bx, ry + 2, 15, 15);
			Paint.iconButton(c, bx, ry + 2, 15, "trash", delHover, false);
			hits.add(bx, ry + 2, 15, 15, new Runnable() {
				@Override
				public void run() {
					host.playClick();
					if (!profiles.delete(index)) profileError = I18n.tr("profiles.error.last");
					else profileError = null;
					editingProfile = -1;
				}
			});
			bx -= 18;
			boolean editHover = inside(mx, my, bx, ry + 2, 15, 15);
			Paint.iconButton(c, bx, ry + 2, 15, "pencil", editHover, false);
			hits.add(bx, ry + 2, 15, 15, new Runnable() {
				@Override
				public void run() {
					host.playClick();
					editingProfile = index;
					profileError = null;
					nameInput.setText(profiles.name(index));
					nameInput.setFocused(true);
				}
			});
			ry += rowH;
		}

		if (editingProfile == -2) {
			drawInput(c, x, ry + 2, w - 70, mx, my);
			int okX = x + w - 64;
			boolean okHover = inside(mx, my, okX, ry + 1, 64, 17);
			Paint.button(c, okX, ry + 1, 64, 17, I18n.tr("common.create"), true, okHover);
			hits.add(okX, ry + 1, 64, 17, new Runnable() {
				@Override
				public void run() {
					confirmProfile();
				}
			});
			ry += 22;
		} else if (profiles.canCreate()) {
			String newLabel = I18n.tr("profiles.new");
			int bw = Math.min(w, c.textWidth(newLabel) + 30);
			boolean addHover = inside(mx, my, x, ry + 1, bw, 17);
			Paint.button(c, x, ry + 1, bw, 17, "", false, addHover);
			Icons.draw(c, "plus", x + 7, ry + 5, 1, addHover ? t.dustOn : t.text);
			Paint.textClipped(c, newLabel, x + 20, ry + 5 - (addHover ? 1 : 0), bw - 24, t.text, false);
			hits.add(x, ry + 1, bw, 17, new Runnable() {
				@Override
				public void run() {
					host.playClick();
					editingProfile = -2;
					profileError = null;
					nameInput.setText(profiles.suggestName());
					nameInput.setFocused(true);
				}
			});
			ry += 22;
		}

		String note = profileError != null ? profileError
				: I18n.tr("profiles.note") + (unbound ? " " + I18n.tr("profiles.noteKey") : "");
		List<String> lines = Paint.wrap(c, note, w - 4);
		int ly = y + h - 9 - (Math.min(3, lines.size()) - 1) * 10;
		for (int i = 0; i < Math.min(3, lines.size()); i++) {
			Paint.textClipped(c, lines.get(i), x + 2, ly + i * 10, w - 4, profileError != null ? t.dustOn : t.textDim, false);
		}
	}

	private void drawInput(Canvas c, int x, int y, int w, int mx, int my) {
		Theme t = Theme.get();
		Redstone.well(c, x, y, w, 15, t.accent);
		Paint.textClipped(c, nameInput.text(), x + 4, y + 4, w - 8, t.text, false);
		if ((System.currentTimeMillis() / 500) % 2 == 0) {
			int caret = x + 4 + c.textWidth(nameInput.text());
			c.fill(Math.min(caret, x + w - 3), y + 4, Math.min(caret + 1, x + w - 2), y + 12, t.dustOn);
		}
		hits.add(x, y, w, 15, new Runnable() {
			@Override
			public void run() {
				nameInput.setFocused(true);
			}
		});
	}

	private void confirmProfile() {
		HudProfiles profiles = host.modules().profiles;
		String name = nameInput.text();
		String error = editingProfile == -2 ? profiles.create(name) : profiles.rename(editingProfile, name);
		if (error != null) {
			profileError = error;
			return;
		}
		profileError = null;
		editingProfile = -1;
		nameInput.setFocused(false);
		host.playClick();
	}

	// --- Eingaben ---

	@Override
	public boolean mouseClicked(double mouseX, double mouseY, int button) {
		if (page == Page.NOTES && button == 0) notesPage.mouseClicked(mouseX, mouseY);
		boolean hit = super.mouseClicked(mouseX, mouseY, button);
		if (!hit && button == 0) {
			search.setFocused(false);
			if (panel.collapse()) return true;
		}
		return hit;
	}

	@Override
	public boolean mouseReleased(double mouseX, double mouseY, int button) {
		previewDragX = Double.NaN;
		circuitsPage.mouseReleased();
		return super.mouseReleased(mouseX, mouseY, button);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double amount) {
		if (railMaxScroll > 0 && inside(mouseX, mouseY, railRect[0], railRect[1], railRect[2], railRect[3])) {
			railScroll = Math.max(0, Math.min(railMaxScroll, railScroll - (int) Math.signum(amount) * railStep));
			return true;
		}
		if (!inside(mouseX, mouseY, contentRect[0], contentRect[1], contentRect[2], contentRect[3])) return false;
		if (page == Page.CIRCUITS) return circuitsPage.mouseScrolled(mouseX, mouseY, amount);
		if (page == Page.BUG_REPORT) return bugPage.mouseScrolled(mouseX, mouseY, amount);
		if (page == Page.NOTES) return notesPage.mouseScrolled(mouseX, mouseY, amount);
		if (page == Page.HALLOWEEN) return halloweenPage.mouseScrolled(mouseX, mouseY, amount);
		if (page == Page.CHRISTMAS) return christmasPage.mouseScrolled(mouseX, mouseY, amount);
		if (page == Page.ABOUT) return aboutPage.mouseScrolled(amount);
		int step = (int) Math.signum(amount) * (page == Page.SETTINGS ? 16 : TILE_H + TILE_GAP);
		if (page == Page.SETTINGS) settingsScroll = Math.max(0, settingsScroll - step);
		else if (page == Page.GRID) gridScroll = Math.max(0, gridScroll - step);
		return true;
	}

	@Override
	public boolean keyPressed(int rawKey, UiKey key, boolean shift) {
		if (panel.captureKey(rawKey, key, host)) return true;
		if (panel.typeKey(key)) return true;
		if (page == Page.SERVERS && serversPage.keyPressed(key)) return true;
		if (page == Page.CIRCUITS) {
			if (key == UiKey.ESCAPE && circuitsPage.back()) return true;
			if (circuitsPage.keyPressed(key)) return true;
		}
		if (page == Page.BUG_REPORT) {
			if (key == UiKey.ESCAPE && bugPage.back()) return true;
			if (bugPage.keyPressed(key)) return true;
		}
		if (page == Page.NOTES && !search.focused()) {
			if (key == UiKey.ESCAPE && notesPage.back()) return true;
			if (key != UiKey.ESCAPE && notesPage.keyPressed(key)) return true;
		}
		if (nameInput.focused() && editingProfile != -1) {
			if (key == UiKey.ENTER) {
				confirmProfile();
				return true;
			}
			if (key == UiKey.ESCAPE) {
				editingProfile = -1;
				profileError = null;
				nameInput.setFocused(false);
				return true;
			}
			if (nameInput.key(key)) return true;
		}
		if (search.focused()) {
			if (key == UiKey.ESCAPE) {
				if (!search.isEmpty()) search.clear();
				else search.setFocused(false);
				return true;
			}
			if (key == UiKey.ENTER) {
				search.setFocused(false);
				return true;
			}
			if (search.key(key)) return true;
		}
		if (key == UiKey.ESCAPE) {
			if (panel.collapse()) return true;
			if (page != Page.GRID) {
				page = Page.GRID;
				return true;
			}
			requestClose();
			return true;
		}
		return false;
	}

	@Override
	public boolean charTyped(char c) {
		if (panel.typeChar(c)) return true;
		if (page == Page.SERVERS && serversPage.charTyped(c)) return true;
		if (page == Page.CIRCUITS) return circuitsPage.charTyped(c);
		if (page == Page.BUG_REPORT && !search.focused()) return bugPage.charTyped(c);
		if (page == Page.NOTES && !search.focused()) return notesPage.charTyped(c);
		if (nameInput.focused() && editingProfile != -1) return nameInput.type(c);
		if (search.focused()) {
			boolean typed = search.type(c);
			if (typed) gridScroll = 0;
			return typed;
		}
		// Tippen ohne Fokus landet in der Suche (wie bei Lunar).
		if (TextInput.allowed(c) && c != ' ') {
			search.setFocused(true);
			page = Page.GRID;
			gridScroll = 0;
			return search.type(c);
		}
		return false;
	}

	/** Für den Autotest: gerade sichtbares Modul der Einstellungsseite. */
	public Module selected() {
		return selected;
	}

	/** True, wenn das Menü gerade ein HUD-Modul zeigt (Sprung in den Editor). */
	public boolean showsHudModule() {
		return selected instanceof HudModule && page == Page.SETTINGS;
	}

	private static boolean inside(double mx, double my, int x, int y, int w, int h) {
		return mx >= x && mx < x + w && my >= y && my < y + h;
	}

	/** Klick mit Geräusch. */
	private final class Click implements Runnable {
		private final Runnable action;

		Click(Runnable action) {
			this.action = action;
		}

		@Override
		public void run() {
			host.playClick();
			action.run();
		}
	}
}
