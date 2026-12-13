package com.vortex.client;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.fabricmc.fabric.api.client.screen.v1.ScreenEvents;
import net.minecraft.class_2561;
import net.minecraft.class_304;
import net.minecraft.class_310;
import net.minecraft.class_332;
import net.minecraft.class_315;
import net.minecraft.class_437;
import net.minecraft.class_442;
import net.minecraft.class_500;
import net.minecraft.class_526;
import net.minecraft.class_429;
import net.minecraft.class_3675;

import java.awt.Desktop;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class VortexClient implements ClientModInitializer {
    private static final Path CONFIG = Path.of("config", "vortex-client.json");
    private static final Path SUBMOD_CONFIG = Path.of(System.getProperty("user.home"), ".vortex-client", "config", "submods.json");
    private static final Map<String, Boolean> MODS = new LinkedHashMap<>();
    private static final Map<String, Boolean> SUBMODS = new LinkedHashMap<>();
    private static final String[] SUBMOD_IDS = {"pvpStats", "keybinds", "viewBobbing", "hudOptions", "sessionTracker", "mentionNotifier", "fullbright", "fovChanger", "zoom", "windowMode", "quickConnect", "screenshotHelper", "graphicsTweaks", "chatCustomizer", "skinLayers", "fpsBoost", "ramAllocator", "jvmTuner", "processPriority"};
    private static final String[] SUBMOD_LABELS = {"PvP Stats", "Custom Keybinds", "View Bobbing", "HUD Options", "Session Tracker", "Mention Notifier", "Fullbright", "FOV Changer", "Zoom", "Window Mode", "Quick Connect", "Screenshot Helper", "Graphics Tweaks", "Chat Customizer", "Skin Layers", "FPS Boost", "RAM Allocator", "JVM Tuner", "Process Priority"};
    private static boolean fpsHud = true;
    private static boolean coordsHud;
    private static class_304 menuKey;
    private static class_437 pendingTitle;

    @Override public void onInitializeClient() {
        load();
        menuKey = KeyBindingHelper.registerKeyBinding(new class_304("key.vortex.open_menu", 344, "category.vortex"));
        ScreenEvents.AFTER_INIT.register((client, screen, width, height) -> {
            if (screen instanceof class_442) pendingTitle = screen;
        });
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (pendingTitle != null && client.field_1755 == pendingTitle) {
                pendingTitle = null;
                client.method_1507(new VortexHomeScreen());
            }
            while (menuKey.method_1415()) client.method_1507(new VortexScreen());
        });
        HudRenderCallback.EVENT.register((draw, tickDelta) -> drawHud(draw));
    }

    private static void drawHud(class_332 draw) {
        class_310 client = class_310.method_1551();
        if (client.field_1724 == null || client.field_1772 == null) return;
        int y = 8;
        if (fpsHud) {
            draw.method_25300(client.field_1772, "VORTEX  |  " + client.method_47599() + " FPS", 8, y, 0xff8bbcff);
            y += 11;
        }
        if (coordsHud) {
            draw.method_25300(client.field_1772, String.format("XYZ  %.1f  %.1f  %.1f", client.field_1724.method_23317(), client.field_1724.method_23318(), client.field_1724.method_23321()), 8, y, 0xffe5e7eb);
        }
    }

    private static void load() {
        try {
            if (Files.exists(CONFIG)) {
                String json = Files.readString(CONFIG);
                fpsHud = bool(json, "fpsHud", true);
                coordsHud = bool(json, "coordsHud", false);
                Matcher mods = Pattern.compile("\\\"([a-z0-9-]+)\\\"\\s*:\\s*(true|false)").matcher(section(json, "mods"));
                while (mods.find()) MODS.put(mods.group(1), Boolean.parseBoolean(mods.group(2)));
            }
        } catch (Exception ignored) { }
        try {
            Path registry = Path.of("mods-registry.json");
            if (Files.exists(registry)) {
                Matcher installed = Pattern.compile("\\\"([a-z0-9-]+)\\\"\\s*:\\s*\\{[^}]*?\\\"enabled\\\"\\s*:\\s*(true|false)").matcher(Files.readString(registry));
                while (installed.find()) MODS.putIfAbsent(installed.group(1), Boolean.parseBoolean(installed.group(2)));
            }
        } catch (Exception ignored) { }
        try {
            if (Files.exists(SUBMOD_CONFIG)) {
                JsonObject root = JsonParser.parseString(Files.readString(SUBMOD_CONFIG)).getAsJsonObject();
                JsonObject submods = root.has("submods") && root.get("submods").isJsonObject() ? root.getAsJsonObject("submods") : new JsonObject();
                for (String id : SUBMOD_IDS) {
                    if (submods.has(id) && submods.get(id).isJsonObject() && submods.getAsJsonObject(id).has("enabled")) {
                        SUBMODS.put(id, submods.getAsJsonObject(id).get("enabled").getAsBoolean());
                    }
                }
            }
        } catch (Exception ignored) { }
    }

    private static String section(String json, String key) {
        Matcher m = Pattern.compile("\\\"" + Pattern.quote(key) + "\\\"\\s*:\\s*\\{([^}]*)}").matcher(json);
        return m.find() ? m.group(1) : "";
    }
    private static boolean bool(String json, String key, boolean fallback) {
        Matcher m = Pattern.compile("\\\"" + Pattern.quote(key) + "\\\"\\s*:\\s*(true|false)").matcher(json);
        return m.find() ? Boolean.parseBoolean(m.group(1)) : fallback;
    }
    private static void save() {
        try {
            Files.createDirectories(CONFIG.getParent());
            StringBuilder json = new StringBuilder("{\n  \"fpsHud\": ").append(fpsHud).append(",\n  \"coordsHud\": ").append(coordsHud).append(",\n  \"mods\": {\n");
            int i = 0;
            for (Map.Entry<String, Boolean> entry : MODS.entrySet()) {
                if (i++ > 0) json.append(",\n");
                json.append("    \"").append(entry.getKey()).append("\": ").append(entry.getValue());
            }
            json.append("\n  }\n}\n");
            Files.writeString(CONFIG, json, StandardCharsets.UTF_8);
        } catch (IOException ignored) { }
    }

    private static void saveSubmods() {
        try {
            Files.createDirectories(SUBMOD_CONFIG.getParent());
            JsonObject root = Files.exists(SUBMOD_CONFIG)
                ? JsonParser.parseString(Files.readString(SUBMOD_CONFIG)).getAsJsonObject()
                : new JsonObject();
            JsonObject submods = root.has("submods") && root.get("submods").isJsonObject()
                ? root.getAsJsonObject("submods") : new JsonObject();
            for (String id : SUBMOD_IDS) {
                JsonObject item = submods.has(id) && submods.get(id).isJsonObject() ? submods.getAsJsonObject(id) : new JsonObject();
                item.addProperty("enabled", SUBMODS.getOrDefault(id, false));
                if (!item.has("settings")) item.add("settings", new JsonObject());
                submods.add(id, item);
            }
            root.add("submods", submods);
            Files.writeString(SUBMOD_CONFIG.resolveSibling("submods.json.tmp"), new GsonBuilder().setPrettyPrinting().create().toJson(root), StandardCharsets.UTF_8);
            Files.move(SUBMOD_CONFIG.resolveSibling("submods.json.tmp"), SUBMOD_CONFIG, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
        } catch (Exception ignored) { }
    }

    private static final class VortexHomeScreen extends class_437 {
        VortexHomeScreen() { super(class_2561.method_30163("Vortex Client")); }
        @Override public void method_25394(class_332 d, int mx, int my, float delta) {
            int w = this.field_22789, h = this.field_22790;
            int left = Math.max(18, (w - 700) / 2), top = Math.max(18, (h - 430) / 2);
            d.method_25294(0, 0, w, h, 0xff090e18);
            d.method_25294(left, top, left + 700, top + 430, 0xff101827);
            d.method_25294(left, top, left + 5, top + 430, 0xff579bff);
            d.method_25300(this.field_22793, "VORTEX", left + 28, top + 26, 0xff8bbcff);
            d.method_25300(this.field_22793, "CLIENT  /  " + playerName(), left + 28, top + 42, 0xff64748b);
            d.method_25300(this.field_22793, "Your game, your setup.", left + 38, top + 82, 0xffffffff);
            d.method_25300(this.field_22793, "Choose a mode or tune your client before you play.", left + 38, top + 101, 0xff94a3b8);
            String[] actions = {"SINGLEPLAYER", "MULTIPLAYER", "VORTEX SETTINGS", "SUBMODS", "MODS & COSMETICS", "QUIT GAME"};
            String[] hints = {"Open a world", "Join a server", "Performance and HUD", "Feature toggles", "Installed mods and account cosmetics", "Exit Minecraft"};
            for (int i = 0; i < actions.length; i++) {
                int y = top + 134 + i * 43;
                d.method_25294(left + 28, y, left + 672, y + 36, i == 0 || i == 1 ? 0xff1c2b40 : 0xff182232);
                d.method_25300(this.field_22793, actions[i], left + 42, y + 7, i < 2 ? 0xffd6e7ff : 0xffe2e8f0);
                d.method_25300(this.field_22793, hints[i], left + 360, y + 7, 0xff94a3b8);
            }
            d.method_25300(this.field_22793, "VORTEX CLIENT  ·  FABRIC 1.20.4", left + 28, top + 405, 0xff64748b);
        }
        private String playerName() {
            try { return class_310.method_1551().method_53462().getName(); }
            catch (Exception ignored) { return "MINECRAFT"; }
        }
        @Override public boolean method_25402(double mx, double my, int button) {
            if (button != 0) return false;
            int left = Math.max(18, (this.field_22789 - 700) / 2), top = Math.max(18, (this.field_22790 - 430) / 2);
            if (mx < left + 28 || mx > left + 672 || my < top + 134 || my > top + 392) return true;
            int index = (int) ((my - (top + 134)) / 43);
            switch (index) {
                case 0 -> this.field_22787.method_1507(new class_500(this));
                case 1 -> this.field_22787.method_1507(new class_526(this));
                case 2 -> this.field_22787.method_1507(new VortexScreen(1, this));
                case 3 -> this.field_22787.method_1507(new VortexScreen(3, this));
                case 4 -> this.field_22787.method_1507(new VortexScreen(2, this));
                case 5 -> this.field_22787.method_1514();
                default -> { return true; }
            }
            return true;
        }
        @Override public boolean method_25404(int key, int scan, int mods) {
            if (key == 256) return true;
            return super.method_25404(key, scan, mods);
        }
    }

    private static final class VortexScreen extends class_437 {
        private int page;
        private final class_437 parent;
        private int submodScroll;
        private static final String[] TABS = {"OVERVIEW", "PERFORMANCE", "MODS", "SUBMODS", "COSMETICS"};
        private static final String[] SLUGS = {"sodium", "lithium", "ferrite-core", "krypton", "entityculling", "immediatelyfast", "zoomify", "gamma-utils", "iris", "xaeros-minimap", "e4mc"};
        private static final String[] LABELS = {"Sodium", "Lithium", "FerriteCore", "Krypton", "Entity Culling", "ImmediatelyFast", "Zoomify", "Gamma Utils", "Iris Shaders", "Xaero Minimap", "e4mc World Hosting"};
        private static final boolean[] DEFAULTS = {true, true, true, true, true, true, true, false, false, false, false};
        VortexScreen() { this(0, null); }
        VortexScreen(int page, class_437 parent) { super(class_2561.method_30163("Vortex Client")); this.page = page; this.parent = parent; }

        @Override public void method_25394(class_332 d, int mx, int my, float delta) {
            int w = this.field_22789, h = this.field_22790;
            d.method_25294(0, 0, w, h, 0xc9101420);
            int left = Math.max(24, (w - 560) / 2), top = Math.max(24, (h - 350) / 2);
            d.method_25294(left, top, left + 560, top + 350, 0xff111827);
            d.method_25294(left, top, left + 560, top + 2, 0xff5b9dff);
            d.method_25300(this.field_22793, "VORTEX CLIENT", left + 20, top + 16, 0xff8bbcff);
            d.method_25300(this.field_22793, "Right Shift  ·  In-game client menu", left + 20, top + 31, 0xff94a3b8);
            for (int i = 0; i < TABS.length; i++) {
                int tx = left + 20 + i * 104;
                d.method_25294(tx, top + 55, tx + 96, top + 79, page == i ? 0xff263d5c : 0xff1b2432);
                d.method_25300(this.field_22793, TABS[i], tx + 9, top + 63, page == i ? 0xffcfe3ff : 0xffaab5c5);
            }
            int x = left + 22, y = top + 98;
            if (page == 0) {
                line(d, x, y, "Welcome to Vortex", 0xffffffff); y += 24;
                line(d, x, y, "Your client menu is ready. Use the tabs to tune your HUD and profile.", 0xffcbd5e1); y += 20;
                line(d, x, y, "Cosmetic changes are managed by your Microsoft account.", 0xff94a3b8); y += 27;
                toggle(d, x, y, "FPS overlay", fpsHud); y += 29;
                toggle(d, x, y, "Coordinates HUD", coordsHud);
            } else if (page == 1) {
                line(d, x, y, "HUD options apply immediately and persist for this game profile.", 0xff94a3b8); y += 30;
                class_315 options = class_310.method_1551().field_1690;
                row(d, x, y, "FPS limit", options.method_42524().method_41753() + " FPS  ·  click to cycle"); y += 27;
                row(d, x, y, "Vertical sync", (Boolean) options.method_42433().method_41753() ? "ON" : "OFF"); y += 27;
                row(d, x, y, "Entity shadows", (Boolean) options.method_42435().method_41753() ? "ON" : "OFF"); y += 27;
                toggle(d, x, y, "FPS counter overlay", fpsHud); y += 27;
                toggle(d, x, y, "Coordinates overlay", coordsHud); y += 31;
                line(d, x, y, "GPU, memory and process priority are controlled in the launcher.", 0xff94a3b8);
            } else if (page == 2) {
                line(d, x, y, "Click a mod to queue it for the next launch.", 0xff94a3b8); y += 24;
                for (int i = 0; i < SLUGS.length; i++) {
                    boolean on = MODS.getOrDefault(SLUGS[i], DEFAULTS[i]);
                    toggle(d, x, y, LABELS[i] + (on ? "  ·  ON" : "  ·  OFF"), on);
                    y += 21;
                }
                y += 3;
                line(d, x, y, "Mod changes are saved and applied after you close the game.", 0xfffbbf24);
            } else if (page == 3) {
                line(d, x, y, "Submods are saved to your Vortex profile and apply on next launch.", 0xfffbbf24);
                int first = submodScroll;
                int count = Math.min(10, SUBMOD_IDS.length - first);
                for (int row = 0; row < count; row++) {
                    int i = first + row, rowY = top + 126 + row * 20;
                    boolean on = SUBMODS.getOrDefault(SUBMOD_IDS[i], false);
                    toggle(d, x, rowY, SUBMOD_LABELS[i], on);
                }
                line(d, x, top + 333, "Scroll to see all 19 features. Changes are kept for the next launch.", 0xff94a3b8);
            } else {
                line(d, x, y, "Manage skins and capes on your official Minecraft profile.", 0xffcbd5e1); y += 30;
                button(d, x, y, "OPEN MINECRAFT PROFILE  ↗"); y += 35;
                line(d, x, y, "Your account’s active skin and cape are used in-game automatically.", 0xff94a3b8); y += 20;
                line(d, x, y, "Vortex does not upload account cosmetics or replace server rules.", 0xff64748b);
            }
            d.method_25300(this.field_22793, "ESC  Close", left + 474, top + 328, 0xff64748b);
        }
        private void line(class_332 d, int x, int y, String text, int color) { d.method_25300(this.field_22793, text, x, y, color); }
        private void toggle(class_332 d, int x, int y, String label, boolean on) {
            d.method_25294(x, y - 4, x + 500, y + 16, 0xff1b2432);
            d.method_25300(this.field_22793, label, x + 8, y + 2, 0xffe2e8f0);
            d.method_25294(x + 458, y, x + 492, y + 12, on ? 0xff16805b : 0xff475569);
            d.method_25300(this.field_22793, on ? "ON" : "OFF", x + 466, y + 2, 0xffffffff);
        }
        private void button(class_332 d, int x, int y, String label) {
            d.method_25294(x, y - 4, x + 220, y + 19, 0xff315c91);
            d.method_25300(this.field_22793, label, x + 9, y + 3, 0xffffffff);
        }
        private void row(class_332 d, int x, int y, String label, String value) {
            d.method_25294(x, y - 4, x + 500, y + 16, 0xff1b2432);
            d.method_25300(this.field_22793, label, x + 8, y + 2, 0xffe2e8f0);
            d.method_25300(this.field_22793, value, x + 330, y + 2, 0xff8bbcff);
        }
        @Override public boolean method_25402(double mx, double my, int button) {
            if (button != 0) return false;
            int left = Math.max(24, (this.field_22789 - 560) / 2), top = Math.max(24, (this.field_22790 - 350) / 2);
            for (int i = 0; i < TABS.length; i++) if (mx >= left + 20 + i * 104 && mx <= left + 116 + i * 104 && my >= top + 55 && my <= top + 79) { page = i; return true; }
            int x = left + 22, y = top + 98;
            if (page == 0 && my >= top + 165 && my <= top + 185) { fpsHud = !fpsHud; save(); return true; }
            if (page == 0 && my >= top + 194 && my <= top + 214) { coordsHud = !coordsHud; save(); return true; }
            if (page == 1 && my >= top + 120 && my <= top + 140) {
                class_315 options = class_310.method_1551().field_1690;
                int current = options.method_42524().method_41753();
                options.method_42524().method_41748(current < 80 ? 120 : current < 180 ? 240 : current < 250 ? 260 : 60);
                return true;
            }
            if (page == 1 && my >= top + 147 && my <= top + 167) {
                class_315 options = class_310.method_1551().field_1690;
                options.method_42433().method_41748(!(Boolean) options.method_42433().method_41753()); return true;
            }
            if (page == 1 && my >= top + 174 && my <= top + 194) {
                class_315 options = class_310.method_1551().field_1690;
                options.method_42435().method_41748(!(Boolean) options.method_42435().method_41753()); return true;
            }
            if (page == 1 && my >= top + 201 && my <= top + 221) { fpsHud = !fpsHud; save(); return true; }
            if (page == 1 && my >= top + 228 && my <= top + 248) { coordsHud = !coordsHud; save(); return true; }
            if (page == 2 && my >= y + 20 && my < y + 20 + SLUGS.length * 21) {
                int i = (int) ((my - (y + 20)) / 21);
                if (i >= 0 && i < SLUGS.length) MODS.put(SLUGS[i], !MODS.getOrDefault(SLUGS[i], DEFAULTS[i]));
                save(); return true;
            }
            if (page == 3 && my >= top + 122 && my < top + 322) {
                int row = (int) ((my - (top + 126)) / 20);
                int i = submodScroll + row;
                if (row >= 0 && row < 10 && i >= 0 && i < SUBMOD_IDS.length) {
                    SUBMODS.put(SUBMOD_IDS[i], !SUBMODS.getOrDefault(SUBMOD_IDS[i], false));
                    saveSubmods();
                }
                return true;
            }
            if (page == 4 && my >= top + 124 && my <= top + 155) {
                try { if (Desktop.isDesktopSupported()) Desktop.getDesktop().browse(URI.create("https://www.minecraft.net/msaprofile/mygames/editskin")); } catch (Exception ignored) { }
                return true;
            }
            return super.method_25402(mx, my, button);
        }
        @Override public boolean method_25401(double mx, double my, double horizontalAmount, double verticalAmount) {
            if (page == 3 && my >= (this.field_22790 - 350) / 2.0 + 118 && my <= (this.field_22790 - 350) / 2.0 + 328) {
                submodScroll = Math.max(0, Math.min(SUBMOD_IDS.length - 10, submodScroll - (int) Math.signum(verticalAmount)));
                return true;
            }
            return super.method_25401(mx, my, horizontalAmount, verticalAmount);
        }
        @Override public boolean method_25404(int key, int scan, int mods) {
            if (key == 256) { this.method_25419(); return true; }
            return super.method_25404(key, scan, mods);
        }
        @Override public void method_25419() {
            if (parent != null) this.field_22787.method_1507(parent);
            else super.method_25419();
        }
    }
}
