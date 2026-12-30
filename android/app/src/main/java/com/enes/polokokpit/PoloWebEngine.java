package com.enes.polokokpit;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.GZIPInputStream;

public class PoloWebEngine implements LocationListener {
    private static final String TAG = "PoloKokpit";
    private static final String PREFS_NAME = "polo_kokpit_prefs";
    private static final String KEY_COLOR = "car_color_id";
    private static final String KEY_VIDEO_TIME = "video_apk_update_time";
    private static final String KEY_WX_CODE = "wx_code";
    private static final String KEY_WX_TEMP = "wx_temp";
    private static final String KEY_WX_IS_DAY = "wx_is_day";
    private static final String KEY_WX_WIND = "wx_wind";
    private static final String KEY_WX_TS = "wx_ts";
    private static final String KEY_WX_LAT = "wx_lat";
    private static final String KEY_WX_LON = "wx_lon";
    private static final String KEY_NAV_FAVS = "nav_favorites_json";
    private static final String KEY_ACTIVE_ROUTE = "nav_active_route_json";
    private static final String ROADS_CACHE_FILE = "roads_cache_v2.json";

    private static final int PREFERRED_PORT = 28461;
    private static final Object VIDEO_EXTRACT_LOCK = new Object();

    private static final long WEATHER_REFRESH_MS = 15L * 60L * 1000L;
    private static final long WEATHER_RETRY_MS = 2L * 60L * 1000L;
    private static final float WEATHER_REFRESH_DIST_M = 5000f;

    private static final String DRIVING_CLASSES =
            "^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$";
    private static final java.util.regex.Pattern DRIVING_ROAD = java.util.regex.Pattern.compile(DRIVING_CLASSES);
    private static final int OVERPASS_ROAD_RADIUS_M = 400;
    private static final int OVERPASS_GREEN_RADIUS_M = 280;
    private static final int OVERPASS_BLD_RADIUS_M = 210;
    private static final int OVERPASS_DETAIL_RADIUS_M = 190;
    private static final int OVERPASS_COAST_RADIUS_M = 400;
    private static final double OVERPASS_MIN_MOVE_M = 140.0;
    private static final long OVERPASS_COOLDOWN_MS = 15_000L;
    private static final long OVERPASS_RATE_LIMIT_COOLDOWN_MS = 45_000L;
    private static final long TILE_CACHE_TTL_MS = 30L * 60L * 1000L;
    private static final int MAX_TILE_CACHE = 5;
    private static final String[] OVERPASS_ENDPOINTS = {
            "https://overpass.private.coffee/api/interpreter",
            "https://maps.vk.com/osm/tools/overpass/api/interpreter"
    };

    private static final class RoadTile {
        final double lat;
        final double lon;
        final long ts;
        final String json;

        RoadTile(double lat, double lon, long ts, String json) {
            this.lat = lat;
            this.lon = lon;
            this.ts = ts;
            this.json = json;
        }
    }

    private static final class CoastSegment {
        final String region;
        final double[][] points;
        final String[] names;
        final double enterM;
        final double exitM;

        CoastSegment(String region, double[][] points, String[] names, double enterM, double exitM) {
            this.region = region;
            this.points = points;
            this.names = names;
            this.enterM = enterM;
            this.exitM = exitM;
        }
    }

    private static final CoastSegment[] COAST_SEGMENTS = {
            new CoastSegment(
                    "Boğaz",
                    new double[][]{
                            {41.0222, 28.9765}, {41.0265, 28.9835}, {41.0305, 28.9905}, {41.0338, 28.9942},
                            {41.0392, 29.0005}, {41.0424, 29.0074}, {41.0477, 29.0266}, {41.0575, 29.0355},
                            {41.0677, 29.0434}, {41.0766, 29.0442}, {41.0812, 29.0518}, {41.0850, 29.0568},
                            {41.0955, 29.0542}, {41.1068, 29.0565}, {41.1135, 29.0572}, {41.1170, 29.0622},
                            {41.1228, 29.0706}, {41.1322, 29.0630}, {41.1380, 29.0578}, {41.1476, 29.0558},
                            {41.1586, 29.0482}, {41.1670, 29.0568}, {41.1815, 29.0748}, {41.2116, 29.1095},
                            {41.2330, 29.1128}
                    },
                    new String[]{
                            "Karaköy", "Tophane", "Fındıklı", "Kabataş",
                            "Dolmabahçe", "Beşiktaş", "Ortaköy", "Kuruçeşme",
                            "Arnavutköy", "Bebek", "Aşiyan", "Rumelihisarı",
                            "Baltalimanı", "Emirgan", "İstinye", "İstinye",
                            "Yeniköy", "Kalender", "Tarabya", "Kireçburnu",
                            "Büyükdere", "Sarıyer", "Rumelikavağı", "Garipçe",
                            "Rumelifeneri"
                    },
                    350.0, 460.0
            ),
            new CoastSegment(
                    "Boğaz",
                    new double[][]{
                            {41.2038, 29.1310}, {41.1743, 29.0885}, {41.1510, 29.0865}, {41.1342, 29.0928},
                            {41.1170, 29.0938}, {41.1066, 29.0820}, {41.0998, 29.0660}, {41.0818, 29.0665},
                            {41.0745, 29.0585}, {41.0645, 29.0522}, {41.0507, 29.0514}, {41.0427, 29.0398},
                            {41.0365, 29.0298}, {41.0268, 29.0152}, {41.0203, 29.0072}, {41.0108, 29.0110}
                    },
                    new String[]{
                            "Poyrazköy", "Anadolukavağı", "Umuryeri", "Beykoz",
                            "Paşabahçe", "Çubuklu", "Kanlıca", "Anadoluhisarı",
                            "Kandilli", "Vaniköy", "Çengelköy", "Beylerbeyi",
                            "Kuzguncuk", "Üsküdar", "Salacak", "Harem"
                    },
                    350.0, 460.0
            ),
            new CoastSegment(
                    "Marmara",
                    new double[][]{
                            {41.0715, 28.2485}, {41.0545, 28.3680}, {41.0248, 28.4770}, {41.0120, 28.5320},
                            {41.0135, 28.5630}, {40.9980, 28.5930}, {40.9780, 28.6100}, {40.9655, 28.6450},
                            {40.9665, 28.6720}, {40.9765, 28.7200}, {40.9800, 28.7320}, {40.9800, 28.7650},
                            {40.9720, 28.7875}, {40.9562, 28.8260}, {40.9570, 28.8425}, {40.9718, 28.8615},
                            {40.9756, 28.8772}, {40.9825, 28.8965}, {40.9895, 28.9125}, {40.9935, 28.9265},
                            {40.9980, 28.9405}, {41.0032, 28.9540}, {41.0020, 28.9675}, {41.0038, 28.9835},
                            {41.0168, 28.9858}, {41.0176, 28.9725}
                    },
                    new String[]{
                            "Silivri", "Selimpaşa", "Kumburgaz", "Güzelce",
                            "Büyükçekmece", "Albatros", "Gürpınar", "Beylikdüzü",
                            "Yakuplu", "Ambarlı", "Avcılar", "Küçükçekmece",
                            "Florya", "Yeşilköy", "Yeşilyurt", "Ataköy",
                            "Bakırköy", "Zeytinburnu", "Kazlıçeşme", "Yedikule",
                            "Samatya", "Yenikapı", "Kumkapı", "Ahırkapı",
                            "Sarayburnu", "Eminönü"
                    },
                    450.0, 580.0
            ),
            new CoastSegment(
                    "Marmara",
                    new double[][]{
                            {41.0108, 29.0110}, {40.9990, 29.0165}, {40.9912, 29.0225}, {40.9795, 29.0235},
                            {40.9768, 29.0385}, {40.9662, 29.0372}, {40.9635, 29.0595}, {40.9565, 29.0770},
                            {40.9502, 29.0935}, {40.9410, 29.1105}, {40.9355, 29.1195}, {40.9225, 29.1265},
                            {40.9140, 29.1325}, {40.9032, 29.1555}, {40.8960, 29.1715}, {40.8880, 29.1865},
                            {40.8738, 29.2280}, {40.8615, 29.2610}, {40.8400, 29.2915}, {40.8165, 29.3025},
                            {40.8118, 29.3180}
                    },
                    new String[]{
                            "Harem", "Haydarpaşa", "Kadıköy", "Moda",
                            "Kalamış", "Fenerbahçe", "Caddebostan", "Suadiye",
                            "Bostancı", "Küçükyalı", "İdealtepe", "Maltepe",
                            "Maltepe Sahil", "Dragos", "Atalar", "Kartal",
                            "Pendik", "Kaynarca", "İçmeler", "Tuzla Sahil",
                            "Tuzla Marina"
                    },
                    450.0, 580.0
            ),
            new CoastSegment(
                    "Haliç",
                    new double[][]{
                            {41.0180, 28.9708}, {41.0238, 28.9615}, {41.0274, 28.9552}, {41.0295, 28.9502},
                            {41.0318, 28.9462}, {41.0392, 28.9412}, {41.0468, 28.9382}
                    },
                    new String[]{
                            "Eminönü", "Unkapanı", "Cibali", "Fener",
                            "Balat", "Ayvansaray", "Eyüpsultan"
                    },
                    280.0, 380.0
            ),
            new CoastSegment(
                    "Haliç",
                    new double[][]{
                            {41.0495, 28.9422}, {41.0432, 28.9472}, {41.0390, 28.9518},
                            {41.0320, 28.9625}, {41.0268, 28.9685}, {41.0222, 28.9765}
                    },
                    new String[]{
                            "Sütlüce", "Halıcıoğlu", "Hasköy",
                            "Kasımpaşa", "Azapkapı", "Karaköy"
                    },
                    280.0, 380.0
            ),
            new CoastSegment(
                    "Karadeniz",
                    new double[][]{
                            {41.2360, 29.1060}, {41.2512, 29.0695}, {41.2508, 29.0355},
                            {41.2465, 28.9990}, {41.2528, 28.9765}
                    },
                    new String[]{
                            "Rumelifeneri", "Demirciköy", "Kilyos",
                            "Gümüşdere", "Kısırkaya"
                    },
                    480.0, 620.0
            ),
            new CoastSegment(
                    "Karadeniz",
                    new double[][]{
                            {41.3340, 28.7320}, {41.3485, 28.6850}, {41.3410, 28.6100}
                    },
                    new String[]{
                            "Yeniköy", "Karaburun", "Ormanlı"
                    },
                    480.0, 620.0
            ),
            new CoastSegment(
                    "Karadeniz",
                    new double[][]{
                            {41.1400, 29.8510}, {41.1550, 29.7270}, {41.1630, 29.6870}, {41.1760, 29.6120},
                            {41.1750, 29.5920}, {41.1860, 29.5010}, {41.1960, 29.4320}, {41.1980, 29.3920},
                            {41.2160, 29.3180}, {41.2240, 29.2180}, {41.2160, 29.1535}
                    },
                    new String[]{
                            "Ağva", "Akçakese", "Kabakoz", "Şile",
                            "Kumbaba", "Sofular", "Sahilköy", "Doğancılı",
                            "Karakiraz", "Riva", "Anadolufeneri"
                    },
                    480.0, 620.0
            )
    };

    private final Context uiContext;
    private final Context appContext;
    private final Runnable permissionRequester;
    private final Handler mainHandler;
    private final SharedPreferences prefs;
    private final LocationManager locationManager;
    private final ExecutorService netExecutor = Executors.newFixedThreadPool(4);
    private final AtomicBoolean weatherFetching = new AtomicBoolean(false);
    private final AtomicBoolean overpassFetching = new AtomicBoolean(false);

    private WebView webView;
    private LocalAssetServer localServer;
    private Boolean forcedDarkMode = null;

    private volatile double lastKmh = 0.0;
    private volatile float lastAccuracy = 0f;
    private volatile long lastFixTimeMs = 0L;
    private double poseLat = Double.NaN;
    private double poseLon = Double.NaN;
    private double poseBearing = -1.0;
    private float poseBearingAccuracy = -1f;
    private volatile double lastLat = Double.NaN;
    private volatile double lastLon = Double.NaN;
    private boolean gpsListening = false;
    private boolean netListening = false;

    private boolean hasPrevHeadingLoc = false;
    private double prevHeadingLat = 0.0;
    private double prevHeadingLon = 0.0;
    private volatile double lastHeadingDeg = Double.NaN;

    private volatile boolean coastActive = false;
    private volatile String coastSpot = "";
    private volatile String coastRegion = "Boğaz";
    private volatile int coastSide = -1;
    private volatile double coastDistM = -1.0;

    private volatile int wxCode = -1;
    private volatile double wxTemp = Double.NaN;
    private volatile int wxIsDay = 1;
    private volatile double wxWind = 0.0;
    private volatile long wxUpdatedMs = 0L;
    private volatile long wxLastAttemptMs = 0L;
    private volatile double wxLat = Double.NaN;
    private volatile double wxLon = Double.NaN;

    private long nextRoadAttemptMs;
    private long roadRateLimitUntilMs;
    private double lastRoadAttemptLat = Double.NaN;
    private double lastRoadAttemptLon = Double.NaN;
    private volatile double roadTargetLat = Double.NaN;
    private volatile double roadTargetLon = Double.NaN;
    private boolean roadRequestsActive;
    private long nextGpsRestartMs;
    private long restartDelay = 12000L;
    private Location candidate;
    private int candidateCount;
    private long activeTileTime;
    private double lastSentLat = Double.NaN, lastSentLon;
    private static final Object CACHE_LOCK = new Object();
    private static PoloWebEngine phone, projection;
    private boolean resumed;
    private boolean simulating;
    private Location liveLocation;
    private double savedLat = Double.NaN, savedLon;

    private void endSimulation() {
        if (!simulating) return;
        simulating = false;
        hasPrevHeadingLoc = false;
        lastHeadingDeg = Double.NaN;
        roadTargetLat = roadTargetLon = Double.NaN;
        lastLat = poseLat;
        lastLon = poseLon;
        sentRoadsJson = null;
        setRoadState("waiting");
        if (liveLocation != null && System.currentTimeMillis() - liveLocation.getTime() <= 5000L) {
            pushGpsToJs(lastKmh, true, lastAccuracy);
            pushPoseToJs();
            updateEnvFromLocation(liveLocation, true);
        } else {
            coastActive = false;
            pushCoastToJs();
            pushGpsToJs(0, false, 0);
        }
    }
    private int surfaceTop;
    private boolean poseMock;
    private String roadLoadState = "waiting";
    private final Runnable retryRoads = () -> fetchOverpassRoadsIfNeeded(roadTargetLat, roadTargetLon);
    private volatile double overpassLat = Double.NaN;
    private volatile double overpassLon = Double.NaN;
    private volatile String lastRoadsJson = null;
    private String sentRoadsJson;
    private int roadContentVersion;
    private volatile String lastRouteJson = null;
    private final List<RoadTile> roadTileCache = new ArrayList<>();
    private int routeGeneration;
    private int searchGeneration;
    private java.util.concurrent.Future<?> routeJob;
    private java.util.concurrent.Future<?> searchJob;
    private boolean passiveListening = false;

    private final LocationListener passiveGpsListener = new LocationListener() {
        @Override
        public void onLocationChanged(Location location) {
            if (location == null) return;
            float acc = location.hasAccuracy() ? location.getAccuracy() : 999f;
            if (poseMock && !location.isFromMockProvider() && !LocationManager.GPS_PROVIDER.equals(location.getProvider())
                    && System.currentTimeMillis() - lastFixTimeMs < 5000L) return;
            if (location.isFromMockProvider() || (acc <= 25f && (System.currentTimeMillis() - lastFixTimeMs) > 600L)) {
                handleLocation(location);
            }
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onStatusChanged(String provider, int status, Bundle extras) {}

        @Override
        public void onProviderEnabled(String provider) {}

        @Override
        public void onProviderDisabled(String provider) {}
    };

    private final LocationListener netEnvListener = new LocationListener() {
        @Override
        public void onLocationChanged(Location location) {
            if (location == null) return;
            long gpsAge = System.currentTimeMillis() - lastFixTimeMs;
            if (lastFixTimeMs == 0L || gpsAge > 10000L) {
                updateEnvFromLocation(location, false);
            }
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onStatusChanged(String provider, int status, Bundle extras) {}

        @Override
        public void onProviderEnabled(String provider) {}

        @Override
        public void onProviderDisabled(String provider) {}
    };

    private final Runnable gpsHeartbeat = new Runnable() {
        @Override
        public void run() {
            long age = System.currentTimeMillis() - lastFixTimeMs;
            if (lastFixTimeMs > 0 && age > 5500) {
                lastKmh = 0.0;
                pushGpsToJs(0.0, false, 0f);
            } else if (!hasFineLocation()) {
                pushGpsToJs(0.0, false, 0f);
            }
            long now = System.currentTimeMillis();
            if (roadRequestsActive && hasFineLocation() && age > 5500 && now >= nextGpsRestartMs) {
                restartDelay = Math.min(60000L, restartDelay * 2);
                stopGpsUpdates();
                startGpsUpdates();
            }
            mainHandler.postDelayed(this, 1500);
        }
    };

    public PoloWebEngine(Context uiContext, Runnable permissionRequester) {
        this.uiContext = uiContext;
        this.appContext = uiContext.getApplicationContext();
        this.permissionRequester = permissionRequester;
        this.mainHandler = new Handler(Looper.getMainLooper());
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        this.locationManager = (LocationManager) appContext.getSystemService(Context.LOCATION_SERVICE);
        loadCachedWeather();
        netExecutor.execute(() -> {
            synchronized (CACHE_LOCK) { loadRoadsCacheFromDisk(); }
        });
        lastRouteJson = readRecentRoute();
    }

    private void loadCachedWeather() {
        wxUpdatedMs = prefs.getLong(KEY_WX_TS, 0L);
        if (wxUpdatedMs > 0L) {
            wxCode = prefs.getInt(KEY_WX_CODE, -1);
            wxTemp = Double.longBitsToDouble(prefs.getLong(KEY_WX_TEMP, Double.doubleToRawLongBits(Double.NaN)));
            wxIsDay = prefs.getInt(KEY_WX_IS_DAY, 1);
            wxWind = Double.longBitsToDouble(prefs.getLong(KEY_WX_WIND, Double.doubleToRawLongBits(0.0)));
            wxLat = Double.longBitsToDouble(prefs.getLong(KEY_WX_LAT, Double.doubleToRawLongBits(Double.NaN)));
            wxLon = Double.longBitsToDouble(prefs.getLong(KEY_WX_LON, Double.doubleToRawLongBits(Double.NaN)));
        }
    }

    private void loadRoadsCacheFromDisk() {
        try {
            File f = new File(appContext.getCacheDir(), ROADS_CACHE_FILE);
            if (!f.exists() || f.length() == 0L) return;
            int cap = (int) Math.min(f.length(), 4_000_000L);
            ByteArrayOutputStream baos = new ByteArrayOutputStream(Math.min(cap, 65536));
            byte[] chunk = new byte[16384];
            try (FileInputStream fis = new FileInputStream(f)) {
                int n;
                while ((n = fis.read(chunk)) != -1) {
                    int allow = cap - baos.size();
                    if (allow <= 0) break;
                    baos.write(chunk, 0, Math.min(n, allow));
                }
            }
            if (baos.size() > 0) {
                String json = new String(baos.toByteArray(), StandardCharsets.UTF_8);
                JSONObject tile = new JSONObject(json);
                JSONArray ways = tile.optJSONArray("ways");
                double lat = tile.optDouble("lat"), lon = tile.optDouble("lon");
                if (ways != null && ways.length() > 0 && Double.isFinite(lat) && Double.isFinite(lon)) {
                    long savedAt = tile.optLong("ts", f.lastModified());
                    long age = System.currentTimeMillis() - savedAt;
                    if (age < 0 || age > TILE_CACHE_TTL_MS) return;
                    mainHandler.post(() -> {
                        if (netExecutor.isShutdown() || lastRoadsJson != null) return;
                        synchronized (roadTileCache) {
                            roadTileCache.add(new RoadTile(lat, lon, savedAt, json));
                        }
                        fetchOverpassRoadsIfNeeded(roadTargetLat, roadTargetLon);
                    });
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void saveRoadsCacheToDisk(String json) {
        try {
            File f = new File(appContext.getCacheDir(), ROADS_CACHE_FILE);
            try (FileOutputStream fos = new FileOutputStream(f)) {
                fos.write(json.getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
        }
    }

    public View createView() {
        File videoFile = new File(appContext.getFilesDir(), "somine.mp4");
        localServer = new LocalAssetServer(appContext.getAssets(), videoFile, prefs, getApkUpdateTime());
        int port = localServer.start();
        if (port <= 0) {
            Log.e(TAG, "Local server baslatilamadi");
        }

        WebView.setWebContentsDebuggingEnabled((appContext.getApplicationInfo().flags
                & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        webView = new WebView(uiContext);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        applyWebViewBackground(uiContext.getResources().getConfiguration());

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage msg) {
                Log.d(TAG, msg.message() + " (" + msg.sourceId() + ":" + msg.lineNumber() + ")");
                return true;
            }
        });

        final String entryUrl = "http://127.0.0.1:" + port + "/web/index.html";
        webView.setWebViewClient(new WebViewClient() {
            private boolean isLocal(Uri url) {
                return port > 0 && "http".equals(url.getScheme())
                        && "127.0.0.1".equals(url.getHost()) && url.getPort() == port;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocal(request.getUrl()) || (request.isForMainFrame() && !entryUrl.equals(request.getUrl().toString()));
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String path = url.getPath();
                boolean mapTile = !request.isForMainFrame() && "GET".equals(request.getMethod())
                        && "https".equals(url.getScheme()) && "tiles.openfreemap.org".equals(url.getHost())
                        && (url.getPort() == -1 || url.getPort() == 443) && path != null
                        && ("/planet".equals(path) || (path.startsWith("/planet/") && path.endsWith(".pbf")));
                if (isLocal(url) || mapTile) return null;
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                        java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!entryUrl.equals(url)) return;
                endSimulation();
                setSurfaceTop(surfaceTop);
                if (!roadRequestsActive) view.evaluateJavascript("window.__setHostRenderPaused?.(true)", null);
                sentRoadsJson = null;
                pushUiPrefsToJs();
                pushGpsToJs(lastKmh, lastFixTimeMs > 0, lastAccuracy);
                pushPoseToJs();
                pushCoastToJs();
                pushWeatherToJs();
                pushRoadStateToJs();
                pushRoadsToJs();
                pushRouteToJs();
                if (forcedDarkMode != null) {
                    applyDarkMode(forcedDarkMode);
                }
            }
        });

        if (port > 0) {
            webView.loadUrl(entryUrl);
        }
        return webView;
    }

    public View getWebView() {
        return webView;
    }

    public void applyDarkMode(boolean isDark) {
        this.forcedDarkMode = isDark;
        int bgColor = isDark ? 0xFF080B10 : 0xFFD4DDE8;
        if (webView != null) {
            webView.setBackgroundColor(bgColor);
        }
        String mode = isDark ? "dark" : "light";
        String js = "if(window.__setCarDarkMode){window.__setCarDarkMode(" + isDark + ");}"
                + "else if(window.__setTheme){window.__setTheme('" + mode + "');}"
                + "else{document.documentElement.setAttribute('data-theme','" + mode + "');"
                + "document.body&&document.body.classList.toggle('dark'," + isDark + ");"
                + "document.body&&document.body.classList.toggle('light'," + (!isDark) + ");}";
        evalJs(js);
    }

    public void setSurfaceTop(int pixels) {
        surfaceTop = pixels;
        evalJs("document.documentElement.style.setProperty('--host-top', (" + pixels + " / window.devicePixelRatio) + 'px')");
    }

    public void evalJs(String js) {
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private long getApkUpdateTime() {
        try {
            PackageInfo pi = appContext.getPackageManager().getPackageInfo(appContext.getPackageName(), 0);
            return pi.lastUpdateTime;
        } catch (Exception e) {
            return 0L;
        }
    }

    public boolean hasFineLocation() {
        return appContext.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasAnyLocation() {
        return hasFineLocation()
                || appContext.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    public void onPermissionResult() {
        if (!roadRequestsActive) {
            if (projection != null && projection != this) projection.onPermissionResult();
            return;
        }
        if (hasFineLocation()) {
            startGpsUpdates();
        } else if (hasAnyLocation()) {
            seedEnvFromCoarseLocation();
        }
        pushGpsToJs(lastKmh, lastFixTimeMs > 0, lastAccuracy);
    }

    @SuppressWarnings("MissingPermission")
    private void seedEnvFromCoarseLocation() {
        if (locationManager == null || !hasAnyLocation()) return;
        try {
            Location net = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (net != null && System.currentTimeMillis() - lastFixTimeMs > 5000L) {
                updateEnvFromLocation(net, false);
            }
            if (!netListening && locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                        LocationManager.NETWORK_PROVIDER,
                        10000L,
                        50f,
                        netEnvListener,
                        Looper.getMainLooper()
                );
                netListening = true;
            }
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings("MissingPermission")
    public void startGpsUpdates() {
        if (locationManager == null) return;
        if (!hasFineLocation()) {
            if (hasAnyLocation()) seedEnvFromCoarseLocation();
            return;
        }
        nextGpsRestartMs = System.currentTimeMillis() + restartDelay;
        if (!gpsListening) {
            try {
                if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    locationManager.requestLocationUpdates(
                            LocationManager.GPS_PROVIDER,
                            500L,
                            0f,
                            this,
                            Looper.getMainLooper()
                    );
                    gpsListening = true;
                    Location last = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                    if (last != null) {
                        if (!last.isFromMockProvider() && System.currentTimeMillis() - last.getTime() < 5000L) {
                            handleLocation(last);
                        }
                    }
                } else {
                    pushGpsToJs(0.0, false, 0f);
                }
            } catch (Exception e) {
                Log.e(TAG, "GPS baslatma hatasi: " + e.getMessage());
            }
        }
        seedEnvFromCoarseLocation();
        if (!passiveListening) {
            try {
                if (locationManager.isProviderEnabled(LocationManager.PASSIVE_PROVIDER)) {
                    locationManager.requestLocationUpdates(
                            LocationManager.PASSIVE_PROVIDER,
                            500L,
                            0f,
                            passiveGpsListener,
                            Looper.getMainLooper()
                    );
                    passiveListening = true;
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void stopGpsUpdates() {
        if (locationManager == null) return;
        if (gpsListening) {
            try {
                locationManager.removeUpdates(this);
            } catch (Exception ignored) {
            }
            gpsListening = false;
        }
        if (passiveListening) {
            try {
                locationManager.removeUpdates(passiveGpsListener);
            } catch (Exception ignored) {
            }
            passiveListening = false;
        }
        if (netListening) {
            try {
                locationManager.removeUpdates(netEnvListener);
            } catch (Exception ignored) {
            }
            netListening = false;
        }
    }

    private void handleLocation(Location loc) {
        if (!roadRequestsActive || loc == null) return;
        long now = System.currentTimeMillis();
        boolean mock = loc.isFromMockProvider();
        long timestamp = loc.getTime();
        if (now - timestamp > 5000L || timestamp > now + 1000L || timestamp <= lastFixTimeMs) return;
        float acc = loc.hasAccuracy() ? loc.getAccuracy() : 999f;
        if (mock) acc = Math.min(acc, 25f);
        if (!Float.isFinite(acc) || acc < 0 || acc > 30f || !Double.isFinite(loc.getLatitude())
                || !Double.isFinite(loc.getLongitude()) || Math.abs(loc.getLatitude()) > 90
                || Math.abs(loc.getLongitude()) > 180 || !Float.isFinite(loc.getSpeed())) return;
        // Gate the pose once, before updating the map, coast, weather and JS.
        if (!mock && !poseMock && lastFixTimeMs > 0) {
            double speed = Math.max(lastKmh / 3.6, loc.getSpeed());
            double allowed = Math.min(140, Math.max(12, acc + lastAccuracy)
                    + speed * (timestamp - lastFixTimeMs) * 0.0018);
            if (distanceMeters(poseLat, poseLon, loc.getLatitude(), loc.getLongitude()) > allowed) {
                if (candidate != null && timestamp <= candidate.getTime()) return;
                double dt = candidate == null ? 4 : (timestamp - candidate.getTime()) / 1000.0;
                candidateCount = dt <= 3 && loc.distanceTo(candidate) <= Math.max(12, acc + candidate.getAccuracy())
                        + speed * dt ? candidateCount + 1 : 1;
                candidate = new Location(loc);
                if (candidateCount < 3) return;
                hasPrevHeadingLoc = false;
                lastHeadingDeg = Double.NaN;
            }
        }
        candidate = null;
        restartDelay = 12000L;
        nextGpsRestartMs = now + restartDelay;
        if (poseMock != mock || timestamp - lastFixTimeMs > 5500L) {
            hasPrevHeadingLoc = false;
            lastHeadingDeg = Double.NaN;
        }
        poseMock = mock;

        double kmh = loc.hasSpeed() ? Math.max(0.0, loc.getSpeed() * 3.6) : 0.0;
        liveLocation = new Location(loc);
        if (!mock && (!Double.isFinite(savedLat) ||
                distanceMeters(savedLat, savedLon, loc.getLatitude(), loc.getLongitude()) > 100)) {
            savedLat = loc.getLatitude();
            savedLon = loc.getLongitude();
            prefs.edit().putString("uipref_last_real", String.format(Locale.US,
                    "{\"lat\":%.7f,\"lon\":%.7f}", savedLat, savedLon)).apply();
        }
        lastKmh = kmh;
        lastAccuracy = acc;
        lastFixTimeMs = timestamp;
        poseLat = loc.getLatitude();
        poseLon = loc.getLongitude();
        poseBearing = loc.hasBearing() && Float.isFinite(loc.getBearing()) ? normalizeBearing(loc.getBearing()) : -1.0;
        poseBearingAccuracy = loc.hasBearingAccuracy() && Float.isFinite(loc.getBearingAccuracyDegrees()) ? loc.getBearingAccuracyDegrees() : -1f;
        if (simulating) return;
        pushGpsToJs(kmh, true, acc);
        pushPoseToJs();
        updateEnvFromLocation(loc, true);
    }

    private void updateEnvFromLocation(Location loc, boolean isGpsSource) {
        if (loc == null) return;
        float acc = loc.hasAccuracy() ? loc.getAccuracy() : 999f;
        double lat = loc.getLatitude();
        double lon = loc.getLongitude();
        if (!isGpsSource && (simulating || lastFixTimeMs > 0 || loc.isFromMockProvider() || System.currentTimeMillis() - loc.getTime() > 10000L)) return;
        if (!Double.isFinite(lat) || !Double.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
        if (Double.isNaN(lastLat) || Double.isNaN(lastLon) || (isGpsSource && (acc <= 35f || loc.isFromMockProvider()))) {
            lastLat = lat;
            lastLon = lon;
        }

        if (isGpsSource && (acc <= 45f || loc.isFromMockProvider())) {
            if (loc.hasBearing() && (loc.getSpeed() >= 1.2f || loc.isFromMockProvider())) {
                lastHeadingDeg = normalizeBearing(loc.getBearing());
                prevHeadingLat = lat;
                prevHeadingLon = lon;
                hasPrevHeadingLoc = true;
            } else if (hasPrevHeadingLoc) {
                double stepM = distanceMeters(prevHeadingLat, prevHeadingLon, lat, lon);
                if (stepM >= 4.0) {
                    lastHeadingDeg = bearingBetween(prevHeadingLat, prevHeadingLon, lat, lon);
                    prevHeadingLat = lat;
                    prevHeadingLon = lon;
                }
            } else {
                prevHeadingLat = lat;
                prevHeadingLon = lon;
                hasPrevHeadingLoc = true;
            }
        }

        if (acc <= 180f || loc.isFromMockProvider()) {
            CoastSegment bestSeg = null;
            double bestDist = Double.MAX_VALUE;
            double bestSegBearing = 0.0;
            String bestSpot = "";

            for (CoastSegment seg : COAST_SEGMENTS) {
                int ptCount = Math.min(seg.points.length, seg.names.length);
                if (ptCount < 2) continue;

                double segMinDist = Double.MAX_VALUE;
                double segMinBearing = 0.0;

                for (int i = 0; i < ptCount - 1; i++) {
                    double lat1 = seg.points[i][0];
                    double lon1 = seg.points[i][1];
                    double lat2 = seg.points[i + 1][0];
                    double lon2 = seg.points[i + 1][1];
                    double d = distanceToSegmentMeters(lat, lon, lat1, lon1, lat2, lon2);
                    if (d < segMinDist) {
                        segMinDist = d;
                        segMinBearing = bearingBetween(lat1, lon1, lat2, lon2);
                    }
                }

                if (segMinDist < bestDist) {
                    bestDist = segMinDist;
                    bestSeg = seg;
                    bestSegBearing = segMinBearing;

                    int nearestIdx = 0;
                    double nearestVertex = Double.MAX_VALUE;
                    for (int i = 0; i < ptCount; i++) {
                        double d = distanceMeters(lat, lon, seg.points[i][0], seg.points[i][1]);
                        if (d < nearestVertex) {
                            nearestVertex = d;
                            nearestIdx = i;
                        }
                    }
                    bestSpot = seg.names[nearestIdx];
                }
            }

            boolean inside = false;
            String nextRegion = coastRegion;
            String nextSpot = "";
            int nextSide = coastSide;

            if (bestSeg != null) {
                double threshold = coastActive ? bestSeg.exitM : bestSeg.enterM;
                inside = bestDist <= threshold;
                if (inside) {
                    nextRegion = bestSeg.region;
                    nextSpot = bestSpot;
                    if (!Double.isNaN(lastHeadingDeg)) {
                        nextSide = resolveSeaSide(lastHeadingDeg, bestSegBearing, coastSide);
                    }
                }
            }

            boolean changed = (inside != coastActive)
                    || !nextSpot.equals(coastSpot)
                    || !nextRegion.equals(coastRegion)
                    || (nextSide != coastSide);

            coastActive = inside;
            coastSpot = nextSpot;
            coastRegion = nextRegion;
            coastSide = nextSide;
            coastDistM = bestSeg != null ? bestDist : -1.0;

            if (changed) {
                pushCoastToJs();
            }
        }

        fetchWeatherIfNeeded(lat, lon);
        if (loc.isFromMockProvider() || (isGpsSource && acc <= 100f)
                || (!Double.isFinite(roadTargetLat) && !isGpsSource && acc <= 1500f)) {
            boolean moved = !Double.isFinite(lastSentLat) || distanceMeters(lat, lon, lastSentLat, lastSentLon) >= 20.0;
            roadTargetLat = lat;
            roadTargetLon = lon;
            if (moved) pushRoadStateToJs();
            fetchOverpassRoadsIfNeeded(lat, lon);
        }
    }

    private static int resolveSeaSide(double carBearingDeg, double segBearingDeg, int currentSide) {
        double diff = ((carBearingDeg - segBearingDeg + 540.0) % 360.0) - 180.0;
        double cosDiff = Math.cos(Math.toRadians(diff));
        if (cosDiff >= 0.10) return -1;
        if (cosDiff <= -0.10) return 1;
        return currentSide;
    }

    private static double normalizeBearing(double deg) {
        double r = deg % 360.0;
        return r < 0.0 ? r + 360.0 : r;
    }

    private static double bearingBetween(double lat1, double lon1, double lat2, double lon2) {
        double metersPerLat = 111320.0;
        double metersPerLon = 111320.0 * Math.cos(Math.toRadians((lat1 + lat2) * 0.5));
        double dx = (lon2 - lon1) * metersPerLon;
        double dy = (lat2 - lat1) * metersPerLat;
        return normalizeBearing(Math.toDegrees(Math.atan2(dx, dy)));
    }

    private void fetchWeatherIfNeeded(double lat, double lon) {
        long now = System.currentTimeMillis();
        if (now - wxLastAttemptMs < WEATHER_RETRY_MS) return;

        boolean hasValidCache = wxUpdatedMs > 0L && wxCode >= 0 && !Double.isNaN(wxTemp);
        if (hasValidCache) {
            boolean timeFresh = (now - wxUpdatedMs) < WEATHER_REFRESH_MS;
            boolean nearCached = !Double.isNaN(wxLat) && !Double.isNaN(wxLon)
                    && distanceMeters(lat, lon, wxLat, wxLon) < WEATHER_REFRESH_DIST_M;
            if (timeFresh && nearCached) {
                return;
            }
        }

        if (!weatherFetching.compareAndSet(false, true)) return;
        wxLastAttemptMs = now;

        final String urlStr = String.format(
                Locale.US,
                "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,weather_code,is_day,wind_speed_10m&timezone=auto",
                lat,
                lon
        );

        netExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.setUseCaches(false);
                conn.setRequestProperty("Accept", "application/json");

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    Log.w(TAG, "Hava API HTTP " + code);
                    return;
                }

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                }

                JSONObject root = new JSONObject(sb.toString());
                JSONObject current = root.optJSONObject("current");
                if (current == null) return;

                int wCode = current.optInt("weather_code", -1);
                double temp = current.optDouble("temperature_2m", Double.NaN);
                int isDay = current.optInt("is_day", 1);
                double wind = current.optDouble("wind_speed_10m", 0.0);
                if (wCode < 0 || Double.isNaN(temp)) return;

                long ts = System.currentTimeMillis();
                wxCode = wCode;
                wxTemp = temp;
                wxIsDay = isDay;
                wxWind = wind;
                wxUpdatedMs = ts;
                wxLat = lat;
                wxLon = lon;

                prefs.edit()
                        .putInt(KEY_WX_CODE, wCode)
                        .putLong(KEY_WX_TEMP, Double.doubleToRawLongBits(temp))
                        .putInt(KEY_WX_IS_DAY, isDay)
                        .putLong(KEY_WX_WIND, Double.doubleToRawLongBits(wind))
                        .putLong(KEY_WX_TS, ts)
                        .putLong(KEY_WX_LAT, Double.doubleToRawLongBits(lat))
                        .putLong(KEY_WX_LON, Double.doubleToRawLongBits(lon))
                        .apply();

                pushWeatherToJs();
            } catch (Exception e) {
                Log.w(TAG, "Hava API hatasi: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
                weatherFetching.set(false);
            }
        });
    }

    private RoadTile findCachedRoadTile(double lat, double lon) {
        long now = System.currentTimeMillis();
        synchronized (roadTileCache) {
            for (int i = roadTileCache.size() - 1; i >= 0; i--) {
                RoadTile t = roadTileCache.get(i);
                if (now - t.ts > TILE_CACHE_TTL_MS) {
                    roadTileCache.remove(i);
                    continue;
                }
                if (distanceMeters(lat, lon, t.lat, t.lon) <= 105.0) {
                    return t;
                }
            }
        }
        return null;
    }

    private void putCachedRoadTile(double lat, double lon, String json) {
        synchronized (roadTileCache) {
            roadTileCache.add(new RoadTile(lat, lon, System.currentTimeMillis(), json));
            while (roadTileCache.size() > MAX_TILE_CACHE) {
                roadTileCache.remove(0);
            }
        }
    }

    private void pushRoadStateToJs() {
        lastSentLat = roadTargetLat;
        lastSentLon = roadTargetLon;
        String lat = Double.isFinite(roadTargetLat) ? Double.toString(roadTargetLat) : "null";
        String lon = Double.isFinite(roadTargetLon) ? Double.toString(roadTargetLon) : "null";
        evalJs("window.__onRoadState?.(" + JSONObject.quote(roadLoadState) + "," + lat + "," + lon + ");");
    }

    private void setRoadState(String state) {
        if (state.equals(roadLoadState)) return;
        roadLoadState = state;
        pushRoadStateToJs();
    }

    private void scheduleRoadRetry(long delay) {
        mainHandler.removeCallbacks(retryRoads);
        if (roadRequestsActive) mainHandler.postDelayed(retryRoads, Math.max(0L, delay));
    }

    private void fetchOverpassRoadsIfNeeded(double lat, double lon) {
        if (!roadRequestsActive || !Double.isFinite(lat) || !Double.isFinite(lon)) return;
        if (System.currentTimeMillis() - activeTileTime <= TILE_CACHE_TTL_MS
                && Double.isFinite(overpassLat)
                && distanceMeters(lat, lon, overpassLat, overpassLon) < OVERPASS_MIN_MOVE_M) {
            setRoadState("ready");
            if (sentRoadsJson != lastRoadsJson) pushRoadsToJs();
            return;
        }

        RoadTile cached = findCachedRoadTile(lat, lon);
        if (cached != null) {
            overpassLat = cached.lat;
            overpassLon = cached.lon;
            activeTileTime = cached.ts;
            lastRoadsJson = cached.json;
            setRoadState("ready");
            pushRoadsToJs();
            return;
        }

        if (overpassFetching.get()) {
            setRoadState("loading");
            return;
        }
        long now = System.currentTimeMillis();
        boolean newRegion = !Double.isFinite(lastRoadAttemptLat)
                || distanceMeters(lat, lon, lastRoadAttemptLat, lastRoadAttemptLon) > OVERPASS_ROAD_RADIUS_M;
        long earliest = Math.max(roadRateLimitUntilMs, newRegion ? 0L : nextRoadAttemptMs);
        if (now < earliest) {
            scheduleRoadRetry(earliest - now);
            return;
        }

        mainHandler.removeCallbacks(retryRoads);
        overpassFetching.set(true);
        lastRoadAttemptLat = lat;
        lastRoadAttemptLon = lon;
        nextRoadAttemptMs = now + OVERPASS_COOLDOWN_MS;
        setRoadState("loading");
        netExecutor.execute(() -> requestRoadTile(lat, lon));
    }

    private void requestRoadTile(double lat, double lon) {
        String compact = null;
        boolean rateLimited = false;
        try {
            String ql = String.format(
                    Locale.US,
                    "[out:json][timeout:10];("
                            + "way(around:%d,%.5f,%.5f)[\"highway\"~\"" + DRIVING_CLASSES + "\"];"
                            + "way(around:%d,%.5f,%.5f)[\"landuse\"~\"^(grass|forest|meadow|recreation_ground|village_green|orchard|allotments|cemetery)$\"];"
                            + "relation(around:%d,%.5f,%.5f)[\"landuse\"~\"^(grass|forest|meadow|recreation_ground|village_green|orchard|allotments|cemetery)$\"];"
                            + "way(around:%d,%.5f,%.5f)[\"leisure\"~\"^(park|garden|pitch|playground|golf_course|nature_reserve)$\"];"
                            + "relation(around:%d,%.5f,%.5f)[\"leisure\"~\"^(park|garden|pitch|playground|golf_course|nature_reserve)$\"];"
                            + "way(around:%d,%.5f,%.5f)[\"natural\"~\"^(wood|scrub|grassland|heath)$\"];"
                            + "relation(around:%d,%.5f,%.5f)[\"natural\"~\"^(wood|scrub|grassland|heath)$\"];"
                            + "way(around:%d,%.5f,%.5f)[\"building\"];"
                            + "relation(around:%d,%.5f,%.5f)[\"building\"];"
                            + "node(around:%d,%.5f,%.5f)[\"natural\"=\"tree\"];"
                            + "node(around:%d,%.5f,%.5f)[\"highway\"=\"street_lamp\"];"
                            + "node(around:%d,%.5f,%.5f)[\"highway\"=\"traffic_signals\"];"
                            + "node(around:%d,%.5f,%.5f)[\"highway\"=\"crossing\"];"
                            + "way(around:%d,%.5f,%.5f)[\"natural\"=\"coastline\"];"
                            + ");out geom;",
                    OVERPASS_ROAD_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_BLD_RADIUS_M, lat, lon,
                    OVERPASS_BLD_RADIUS_M, lat, lon,
                    OVERPASS_DETAIL_RADIUS_M, lat, lon,
                    OVERPASS_DETAIL_RADIUS_M, lat, lon,
                    OVERPASS_DETAIL_RADIUS_M, lat, lon,
                    OVERPASS_DETAIL_RADIUS_M, lat, lon,
                    OVERPASS_COAST_RADIUS_M, lat, lon
            );
            String core = String.format(Locale.US,
                    "[out:json][timeout:8];(way(around:%d,%.5f,%.5f)[highway~\"" + DRIVING_CLASSES + "\"];"
                            + "way(around:%d,%.5f,%.5f)[building];"
                            + "relation(around:%d,%.5f,%.5f)[building];"
                            + "nwr(around:%d,%.5f,%.5f)[landuse~'^(grass|forest|meadow|recreation_ground|village_green|orchard|allotments|cemetery)$'];"
                            + "nwr(around:%d,%.5f,%.5f)[leisure~'^(park|garden|pitch|playground|golf_course|nature_reserve)$'];"
                            + "nwr(around:%d,%.5f,%.5f)[natural~'^(wood|scrub|grassland|heath)$'];"
                            + "way(around:%d,%.5f,%.5f)[natural=coastline];);out geom;",
                    OVERPASS_ROAD_RADIUS_M, lat, lon,
                    OVERPASS_BLD_RADIUS_M, lat, lon,
                    OVERPASS_BLD_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_GREEN_RADIUS_M, lat, lon,
                    OVERPASS_COAST_RADIUS_M, lat, lon);
            for (int i = 0; i < OVERPASS_ENDPOINTS.length; i++) {
                if (!Double.isFinite(roadTargetLat) || distanceMeters(lat, lon, roadTargetLat, roadTargetLon) > OVERPASS_ROAD_RADIUS_M) break;
                String endpoint = OVERPASS_ENDPOINTS[i];
                HttpURLConnection conn = null;
                try {
                    // A compact GET avoids form POST failures on public Overpass proxies.
                    String data = URLEncoder.encode(i == 0 ? ql : core, "UTF-8");
                    conn = (HttpURLConnection) new URL(endpoint + "?data=" + data).openConnection();
                    conn.setConnectTimeout(5500);
                    conn.setReadTimeout(12500);
                    conn.setRequestProperty("Accept", "application/json");
                    conn.setRequestProperty("Accept-Encoding", "gzip");
                    conn.setRequestProperty("User-Agent", "PoloKokpit/1.8 (Android Auto)");
                    int code = conn.getResponseCode();
                    if (code != 200) {
                        rateLimited |= code == 429 || code == 503;
                        Log.w(TAG, "Overpass HTTP " + code + " @ " + endpoint);
                        continue;
                    }
                    String enc = conn.getContentEncoding();
                    InputStream stream = conn.getInputStream();
                    InputStream decoded = enc != null && enc.toLowerCase(Locale.US).contains("gzip")
                            ? new GZIPInputStream(stream) : stream;
                    StringBuilder json = new StringBuilder();
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(decoded, StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = reader.readLine()) != null) {
                            json.append(line);
                            if (json.length() > 8_000_000) throw new IOException("Overpass response exceeds limit");
                        }
                    }
                    compact = compactOverpassRoads(json.toString(), lat, lon);
                    if (compact != null) break;
                } catch (Exception error) {
                    Log.w(TAG, "Overpass hatasi @ " + endpoint + ": " + error.getMessage());
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "Overpass hazirlik hatasi: " + error.getMessage());
        } finally {
            final String result = compact;
            final boolean delayed = rateLimited;
            mainHandler.post(() -> completeRoadRequest(lat, lon, result, delayed));
        }
    }

    private void completeRoadRequest(double lat, double lon, String result, boolean rateLimited) {
        overpassFetching.set(false);
        if (!roadRequestsActive || !Double.isFinite(roadTargetLat)) return;
        long now = System.currentTimeMillis();
        if (result == null && rateLimited) roadRateLimitUntilMs = now + OVERPASS_RATE_LIMIT_COOLDOWN_MS;
        double distance = distanceMeters(lat, lon, roadTargetLat, roadTargetLon);
        if (result != null) {
            putCachedRoadTile(lat, lon, result);
            if (distance <= OVERPASS_ROAD_RADIUS_M * 0.65) {
                overpassLat = lat;
                overpassLon = lon;
                activeTileTime = now;
                lastRoadsJson = result;
                setRoadState("ready");
                pushRoadsToJs();
                netExecutor.execute(() -> {
                    synchronized (CACHE_LOCK) { saveRoadsCacheToDisk(result); }
                });
                if (distance < OVERPASS_MIN_MOVE_M) return;
            }
        } else if (distance <= OVERPASS_ROAD_RADIUS_M) {
            nextRoadAttemptMs = Math.max(nextRoadAttemptMs, now + OVERPASS_COOLDOWN_MS);
            setRoadState("unavailable");
        }

        // A single GPS update is enough, including a stationary mock fix after a long jump.
        fetchOverpassRoadsIfNeeded(roadTargetLat, roadTargetLon);
    }

    private static int parseMaxSpeedKmh(String raw) {
        if (raw == null || raw.isEmpty()) return 0;
        String s = raw.trim().toLowerCase(Locale.US);
        if ("tr:urban".equals(s)) return 50;
        if (!s.matches("[0-9]{1,3} *(km/h|kmh|kph|mph)?")) return 0;
        double v = parsePositiveMeters(s);
        if (s.endsWith("mph")) v *= 1.60934;
        if (v >= 5 && v <= 160) return (int) Math.round(v);
        return 0;
    }

    private static double parsePositiveMeters(String raw) {
        if (raw == null || raw.isEmpty()) return -1.0;
        String s = raw.trim().toLowerCase(Locale.US);
        int semi = s.indexOf(';');
        if (semi >= 0) s = s.substring(0, semi).trim();
        s = s.replace(',', '.');
        StringBuilder num = new StringBuilder();
        boolean dotSeen = false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= '0' && c <= '9') {
                num.append(c);
            } else if (c == '.' && !dotSeen && num.length() > 0) {
                num.append(c);
                dotSeen = true;
            } else if (num.length() > 0) {
                break;
            }
        }
        if (num.length() == 0) return -1.0;
        try {
            double v = Double.parseDouble(num.toString());
            return (Double.isFinite(v) && v > 0.0) ? v : -1.0;
        } catch (Exception ignored) {
            return -1.0;
        }
    }

    private static String classifyGreenKind(JSONObject tags) {
        if (tags == null) return null;
        String lu = tags.optString("landuse", "").trim().toLowerCase(Locale.US);
        String le = tags.optString("leisure", "").trim().toLowerCase(Locale.US);
        String na = tags.optString("natural", "").trim().toLowerCase(Locale.US);
        if ("forest".equals(lu) || "wood".equals(na)) return "forest";
        if ("pitch".equals(le) || "playground".equals(le)) return "pitch";
        if ("scrub".equals(na) || "heath".equals(na) || "orchard".equals(lu)) return "scrub";
        if ("grass".equals(lu) || "meadow".equals(lu) || "recreation_ground".equals(lu)
                || "village_green".equals(lu) || "allotments".equals(lu) || "cemetery".equals(lu)
                || "park".equals(le) || "garden".equals(le) || "golf_course".equals(le)
                || "nature_reserve".equals(le) || "grassland".equals(na)) {
            return "park";
        }
        return null;
    }

    private static JSONArray simplifyCoordList(List<double[]> coords, double scale, int maxPts) {
        if (coords == null || coords.size() < 3) return null;
        try {
            int n = coords.size();
            if (n >= 2 && Math.abs(coords.get(0)[0] - coords.get(n - 1)[0]) < 1.5e-5
                    && Math.abs(coords.get(0)[1] - coords.get(n - 1)[1]) < 1.5e-5) {
                n--;
            }
            if (n < 3) return null;
            double step = n > maxPts ? ((double) n / (double) maxPts) : 1.0;
            JSONArray pts = new JSONArray();
            double prevLa = Double.NaN, prevLo = Double.NaN;
            for (double idx = 0.0; (int) idx < n && pts.length() < maxPts; idx += step) {
                double[] c = coords.get((int) idx);
                double la = Math.round(c[0] * scale) / scale;
                double lo = Math.round(c[1] * scale) / scale;
                if (!Double.isNaN(prevLa) && Math.abs(la - prevLa) < 1e-6 && Math.abs(lo - prevLo) < 1e-6) {
                    continue;
                }
                pts.put(new JSONArray().put(la).put(lo));
                prevLa = la;
                prevLo = lo;
            }
            return pts.length() >= 3 ? pts : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static List<double[]> readGeomCoords(JSONArray geom) {
        if (geom == null || geom.length() < 2) return null;
        List<double[]> list = new ArrayList<>(geom.length());
        for (int j = 0; j < geom.length(); j++) {
            JSONObject p = geom.optJSONObject(j);
            if (p == null) continue;
            double la = p.optDouble("lat");
            double lo = p.optDouble("lon");
            if (Double.isFinite(la) && Double.isFinite(lo)) {
                list.add(new double[]{la, lo});
            }
        }
        return list.size() >= 2 ? list : null;
    }

    private static boolean containsPoint(JSONArray ring, JSONArray point) {
        if (point == null) return false;
        double x = point.optDouble(1), y = point.optDouble(0);
        boolean inside = false;
        for (int i = 0, k = ring.length() - 1; i < ring.length(); k = i++) {
            JSONArray a = ring.optJSONArray(i), b = ring.optJSONArray(k);
            double ay = a.optDouble(0), by = b.optDouble(0);
            if ((ay > y) != (by > y) && x < a.optDouble(1) +
                    (b.optDouble(1) - a.optDouble(1)) * (y - ay) / (by - ay)) inside = !inside;
        }
        return inside;
    }

    private static List<JSONArray> extractRelationRings(JSONArray members, double scale, int maxPts, boolean inner) {
        List<JSONArray> out = new ArrayList<>();
        if (members == null || members.length() == 0) return out;
        try {
            List<List<double[]>> openSegs = new ArrayList<>();
            for (int m = 0; m < members.length(); m++) {
                JSONObject mem = members.optJSONObject(m);
                if (mem == null || !"way".equals(mem.optString("type"))) continue;
                String role = mem.optString("role", "");
                if (inner ? !"inner".equals(role) : !role.isEmpty() && !"outer".equals(role)) continue;
                List<double[]> pts = readGeomCoords(mem.optJSONArray("geometry"));
                if (pts == null) continue;
                double[] first = pts.get(0);
                double[] last = pts.get(pts.size() - 1);
                if (pts.size() >= 4 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 2.0e-5) {
                    JSONArray ring = simplifyCoordList(pts, scale, maxPts);
                    if (ring != null) out.add(ring);
                } else {
                    openSegs.add(pts);
                }
            }
            boolean[] used = new boolean[openSegs.size()];
            for (int i = 0; i < openSegs.size() && out.size() < 12; i++) {
                if (used[i]) continue;
                used[i] = true;
                List<double[]> chain = new ArrayList<>(openSegs.get(i));
                boolean extended = true;
                while (extended && chain.size() < 1200) {
                    extended = false;
                    double[] tail = chain.get(chain.size() - 1);
                    double[] head = chain.get(0);
                    if (chain.size() >= 4 && Math.hypot(head[0] - tail[0], head[1] - tail[1]) < 2.5e-5) {
                        break;
                    }
                    for (int k = 0; k < openSegs.size(); k++) {
                        if (used[k]) continue;
                        List<double[]> cand = openSegs.get(k);
                        double[] cf = cand.get(0);
                        double[] cl = cand.get(cand.size() - 1);
                        if (Math.hypot(tail[0] - cf[0], tail[1] - cf[1]) < 2.5e-5) {
                            for (int q = 1; q < cand.size(); q++) chain.add(cand.get(q));
                            used[k] = true;
                            extended = true;
                            break;
                        } else if (Math.hypot(tail[0] - cl[0], tail[1] - cl[1]) < 2.5e-5) {
                            for (int q = cand.size() - 2; q >= 0; q--) chain.add(cand.get(q));
                            used[k] = true;
                            extended = true;
                            break;
                        }
                    }
                }
                double[] head = chain.get(0);
                double[] tail = chain.get(chain.size() - 1);
                if (chain.size() >= 4 && Math.hypot(head[0] - tail[0], head[1] - tail[1]) < 5.0e-5) {
                    JSONArray ring = simplifyCoordList(chain, scale, maxPts);
                    if (ring != null) out.add(ring);
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    private static JSONArray extractRingPoints(JSONArray geom, double scale) {
        List<double[]> coords = readGeomCoords(geom);
        return coords != null ? simplifyCoordList(coords, scale, 120) : null;
    }

    private String compactOverpassRoads(String rawJson, double centerLat, double centerLon) {
        try {
            JSONObject root = new JSONObject(rawJson);
            JSONArray els = root.optJSONArray("elements");
            if (els == null) return null;

            JSONArray ways = new JSONArray();
            JSONArray blds = new JSONArray();
            JSONArray greens = new JSONArray();
            JSONArray trees = new JSONArray();
            JSONArray lamps = new JSONArray();
            JSONArray signals = new JSONArray();
            JSONArray crossings = new JSONArray();
            JSONArray coast = new JSONArray();

            for (int i = 0; i < els.length(); i++) {
                JSONObject el = els.optJSONObject(i);
                if (el == null) continue;
                String type = el.optString("type");
                JSONObject tags = el.optJSONObject("tags");

                if ("node".equals(type)) {
                    if (tags == null) continue;
                    double la = Math.round(el.optDouble("lat") * 100000.0) / 100000.0;
                    double lo = Math.round(el.optDouble("lon") * 100000.0) / 100000.0;
                    if (Double.isNaN(la) || Double.isNaN(lo)) continue;
                    String nat = tags.optString("natural");
                    String nhw = tags.optString("highway");
                    if ("tree".equals(nat) && trees.length() < 260) {
                        trees.put(new JSONArray().put(la).put(lo));
                    } else if ("street_lamp".equals(nhw) && lamps.length() < 260) {
                        lamps.put(new JSONArray().put(la).put(lo));
                    } else if ("traffic_signals".equals(nhw) && signals.length() < 60) {
                        signals.put(new JSONArray().put(la).put(lo));
                    } else if ("crossing".equals(nhw) && crossings.length() < 100) {
                        crossings.put(new JSONArray().put(la).put(lo));
                    }
                    continue;
                }

                if ("relation".equals(type)) {
                    if (tags == null) continue;
                    long relId = el.optLong("id", 0L);
                    JSONArray members = el.optJSONArray("members");
                    if (members == null) continue;

                    if (tags.has("building") && blds.length() < 450) {
                        double hM = parsePositiveMeters(tags.optString("height", ""));
                        int lv = (int) Math.round(parsePositiveMeters(tags.optString("building:levels", "")));
                        String bType = tags.optString("building", "");
                        List<JSONArray> rings = extractRelationRings(members, 100000.0, 110, false);
                        for (int r = 0; r < rings.size() && blds.length() < 450; r++) {
                            JSONObject bObj = new JSONObject();
                            bObj.put("id", relId);
                            if (hM >= 2.0 && hM <= 180.0) bObj.put("h", Math.round(hM * 10.0) / 10.0);
                            if (lv >= 1 && lv <= 50) bObj.put("lv", lv);
                            if (!bType.isEmpty() && !"yes".equals(bType)) bObj.put("t", bType);
                            bObj.put("p", rings.get(r));
                            blds.put(bObj);
                        }
                        continue;
                    }

                    String gKind = classifyGreenKind(tags);
                    if (gKind != null && greens.length() < 140) {
                        List<JSONArray> rings = extractRelationRings(members, 100000.0, 96, false);
                        List<JSONArray> holes = extractRelationRings(members, 100000.0, 96, true);
                        for (int r = 0; r < rings.size() && greens.length() < 140; r++) {
                            JSONObject gObj = new JSONObject();
                            gObj.put("id", relId);
                            gObj.put("k", gKind);
                            gObj.put("p", rings.get(r));
                            JSONArray inner = new JSONArray();
                            for (JSONArray hole : holes) {
                                if (containsPoint(rings.get(r), hole.optJSONArray(0))) inner.put(hole);
                            }
                            if (inner.length() > 0) gObj.put("holes", inner);
                            greens.put(gObj);
                        }
                    }
                    continue;
                }

                if (!"way".equals(type)) continue;
                JSONArray geom = el.optJSONArray("geometry");
                if (geom == null || geom.length() < 2) continue;

                if (tags != null && "coastline".equals(tags.optString("natural")) && coast.length() < 60) {
                    JSONArray cPts = new JSONArray();
                    for (int j = 0; j < geom.length(); j++) {
                        JSONObject p = geom.optJSONObject(j);
                        if (p == null) continue;
                        double rawLa = p.optDouble("lat");
                        double rawLo = p.optDouble("lon");
                        if (!Double.isFinite(rawLa) || !Double.isFinite(rawLo)) continue;
                        cPts.put(new JSONArray()
                                .put(Math.round(rawLa * 100000.0) / 100000.0)
                                .put(Math.round(rawLo * 100000.0) / 100000.0));
                    }
                    if (cPts.length() >= 2) coast.put(cPts);
                    continue;
                }

                if (tags != null && tags.has("building") && !tags.has("highway") && blds.length() < 450) {
                    JSONArray ring = extractRingPoints(geom, 100000.0);
                    if (ring != null) {
                        JSONObject bObj = new JSONObject();
                        bObj.put("id", el.optLong("id", 0L));
                        double hM = parsePositiveMeters(tags.optString("height", ""));
                        int lv = (int) Math.round(parsePositiveMeters(tags.optString("building:levels", "")));
                        String bType = tags.optString("building", "");
                        if (hM >= 2.0 && hM <= 180.0) bObj.put("h", Math.round(hM * 10.0) / 10.0);
                        if (lv >= 1 && lv <= 50) bObj.put("lv", lv);
                        if (!bType.isEmpty() && !"yes".equals(bType)) bObj.put("t", bType);
                        bObj.put("p", ring);
                        blds.put(bObj);
                    }
                    continue;
                }

                if (tags != null && !tags.has("highway") && greens.length() < 140) {
                    String gKind = classifyGreenKind(tags);
                    if (gKind != null) {
                        List<double[]> gCoords = readGeomCoords(geom);
                        JSONArray ring = gCoords != null ? simplifyCoordList(gCoords, 100000.0, 96) : null;
                        if (ring != null) {
                            JSONObject gObj = new JSONObject();
                            gObj.put("id", el.optLong("id", 0L));
                            gObj.put("k", gKind);
                            gObj.put("p", ring);
                            greens.put(gObj);
                        }
                        continue;
                    }
                }

                if (tags == null || !tags.has("highway")) continue;

                String hw = tags.optString("highway", "residential");
                if (!DRIVING_ROAD.matcher(hw).matches()) continue;
                if ("service".equals(hw)) {
                    String subtype = tags.optString("service", "");
                    if ("parking_aisle".equals(subtype) || ("driveway".equals(subtype) && ("private".equals(tags.optString("access")) || "no".equals(tags.optString("access"))))
                            || "drive-through".equals(subtype) || "emergency_access".equals(subtype)) continue;
                }
                String name = tags.optString("name", "");
                int lanes = 0;
                if (tags.has("lanes")) {
                    int parsedLanes = (int) Math.round(parsePositiveMeters(tags.optString("lanes", "")));
                    if (parsedLanes >= 1 && parsedLanes <= 8) lanes = parsedLanes;
                }
                double widthM = parsePositiveMeters(tags.optString("width", ""));
                if (widthM <= 0) {
                    widthM = parsePositiveMeters(tags.optString("width:carriageway", ""));
                }

                String junc = tags.optString("junction", "").trim().toLowerCase(Locale.US);
                int rbFlag = ("roundabout".equals(junc) || "circular".equals(junc)) ? 1 : 0;

                int oneway = 0;
                String ow = tags.optString("oneway", "");
                if ("yes".equals(ow) || "1".equals(ow) || "true".equals(ow)) oneway = 1;
                else if ("-1".equals(ow)) oneway = -1;
                else if (rbFlag == 1 && !"no".equals(ow) && !"false".equals(ow) && !"0".equals(ow)) oneway = 1;

                JSONArray pts = new JSONArray();
                for (int j = 0; j < geom.length(); j++) {
                    JSONObject p = geom.optJSONObject(j);
                    if (p == null) continue;
                    double rawLa = p.optDouble("lat");
                    double rawLo = p.optDouble("lon");
                    if (!Double.isFinite(rawLa) || !Double.isFinite(rawLo)) continue;
                    pts.put(new JSONArray()
                            .put(Math.round(rawLa * 1000000.0) / 1000000.0)
                            .put(Math.round(rawLo * 1000000.0) / 1000000.0));
                }
                if (pts.length() < 2) continue;

                int maxSpeed = parseMaxSpeedKmh(tags.optString("maxspeed", ""));
                int bridgeFlag = 0;
                String brTag = tags.optString("bridge", "");
                String tunTag = tags.optString("tunnel", "");
                int layerVal = 0;
                if (tags.has("layer")) {
                    try { layerVal = Integer.parseInt(tags.optString("layer", "0").trim()); } catch (Exception ignored) { }
                }
                if (!brTag.isEmpty() && !"no".equals(brTag)) bridgeFlag = 1;
                else if (!tunTag.isEmpty() && !"no".equals(tunTag)) bridgeFlag = -1;
                else if (layerVal <= -1) bridgeFlag = -1;

                String turnLanes = tags.optString("turn:lanes",
                        tags.optString("turn:lanes:forward", tags.optString("turn", ""))).trim();

                JSONObject way = new JSONObject();
                way.put("id", el.optLong("id", 0L));
                way.put("h", hw);
                if ("driveway".equals(tags.optString("service"))) way.put("driveway", true);
                if (!name.isEmpty()) way.put("n", name);
                if (lanes > 0) way.put("l", lanes);
                int forwardLanes = tags.optInt("lanes:forward", 0);
                int backwardLanes = tags.optInt("lanes:backward", 0);
                if (forwardLanes > 0 && forwardLanes < 8) way.put("lf", forwardLanes);
                if (backwardLanes > 0 && backwardLanes < 8) way.put("lb", backwardLanes);
                if (widthM >= 1.8 && widthM <= 40.0) {
                    way.put("w", Math.round(widthM * 10.0) / 10.0);
                }
                if (maxSpeed > 0) way.put("ms", maxSpeed);
                if (bridgeFlag != 0) way.put("br", bridgeFlag);
                if (rbFlag == 1) way.put("jb", 1);
                if (!turnLanes.isEmpty() && turnLanes.length() <= 64) way.put("tl", turnLanes);
                way.put("o", oneway);
                way.put("p", pts);
                ways.put(way);
            }

            if (ways.length() == 0) return null;
            JSONObject out = new JSONObject();
            out.put("lat", centerLat);
            out.put("lon", centerLon);
            out.put("ts", System.currentTimeMillis());
            out.put("ways", ways);
            if (blds.length() > 0) out.put("blds", blds);
            if (greens.length() > 0) out.put("greens", greens);
            if (trees.length() > 0) out.put("trees", trees);
            if (lamps.length() > 0) out.put("lamps", lamps);
            if (signals.length() > 0) out.put("signals", signals);
            if (crossings.length() > 0) out.put("crossings", crossings);
            if (coast.length() > 0) out.put("coast", coast);
            return out.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private void pushPoseToJs() {
        if (lastFixTimeMs <= 0 || Double.isNaN(poseLat) || Double.isNaN(poseLon)) return;
        String js = String.format(
                Locale.US,
                "if(window.__onGpsPose)window.__onGpsPose(%.7f,%.7f,%.2f,%.2f,%.1f,%d,%.1f,%s);",
                poseLat, poseLon, poseBearing, lastKmh, lastAccuracy, lastFixTimeMs, poseBearingAccuracy, poseMock
        );
        evalJs(js);
    }

    private void pushRoadsToJs() {
        String json = lastRoadsJson;
        if (json == null || json.isEmpty() || System.currentTimeMillis() - activeTileTime > TILE_CACHE_TTL_MS) return;
        mainHandler.post(() -> {
            if (webView == null || !json.equals(lastRoadsJson) || json.equals(sentRoadsJson)) return;
            if (webView.getUrl() == null || !webView.getUrl().endsWith("/web/index.html")) return;
            sentRoadsJson = json;
            webView.evaluateJavascript("window.__onRoadsUpdate?.(" + json + "," + (++roadContentVersion) + ");", null);
        });
    }

    private String readRecentRoute() {
        String json = prefs.getString(KEY_ACTIVE_ROUTE, null);
        if (json == null) return null;
        try {
            long age = System.currentTimeMillis() - new JSONObject(json).optLong("ts", 0);
            if (age >= 0 && age < 6L * 3600000L) return json;
        } catch (org.json.JSONException ignored) {}
        prefs.edit().remove(KEY_ACTIVE_ROUTE).apply();
        return null;
    }

    private void pushRouteToJs() {
        String json = lastRouteJson;
        if (json == null || json.isEmpty()) {
            evalJs("if(window.__onRouteClear)window.__onRouteClear();");
        } else {
            evalJs("if(window.__onRouteUpdate)window.__onRouteUpdate(" + json + ");");
        }
    }

    private String httpGetJson(String urlStr) throws IOException {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "PoloKokpit/1.8 (Android Auto)");
            if (conn.getResponseCode() != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }
            return sb.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void searchPlacesAsync(String query, int requestId) {
        final int generation = ++searchGeneration;
        if (searchJob != null) searchJob.cancel(true);
        if (query == null || query.trim().length() < 2) return;
        final String qTrim = query.trim();
        searchJob = netExecutor.submit(() -> {
            JSONArray results = new JSONArray();
            try {
                String enc = URLEncoder.encode(qTrim, "UTF-8");
                String url = "https://photon.komoot.io/api/?q=" + enc + "&limit=6";
                if (!Double.isNaN(lastLat) && !Double.isNaN(lastLon)) {
                    url += String.format(Locale.US, "&lat=%.4f&lon=%.4f", lastLat, lastLon);
                }
                String raw = httpGetJson(url);
                if (raw != null) {
                    JSONObject root = new JSONObject(raw);
                    JSONArray feats = root.optJSONArray("features");
                    if (feats != null) {
                        for (int i = 0; i < feats.length(); i++) {
                            JSONObject f = feats.optJSONObject(i);
                            if (f == null) continue;
                            JSONObject geom = f.optJSONObject("geometry");
                            JSONObject props = f.optJSONObject("properties");
                            if (geom == null || props == null) continue;
                            JSONArray coords = geom.optJSONArray("coordinates");
                            if (coords == null || coords.length() < 2) continue;
                            double lo = coords.optDouble(0);
                            double la = coords.optDouble(1);
                            String name = props.optString("name", "");
                            String street = props.optString("street", "");
                            String city = props.optString("city", props.optString("district", props.optString("county", "")));
                            String label = !name.isEmpty() ? name : street;
                            if (label.isEmpty()) label = city;
                            if (label.isEmpty()) continue;
                            String sub = !city.isEmpty() && !city.equals(label) ? city : props.optString("country", "");
                            JSONObject item = new JSONObject();
                            item.put("name", label);
                            if (!sub.isEmpty()) item.put("sub", sub);
                            item.put("lat", Math.round(la * 100000.0) / 100000.0);
                            item.put("lon", Math.round(lo * 100000.0) / 100000.0);
                            results.put(item);
                        }
                    }
                }
                if (results.length() == 0) {
                    String nomUrl = "https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=tr&q=" + enc;
                    String rawNom = httpGetJson(nomUrl);
                    if (rawNom != null) {
                        JSONArray arr = new JSONArray(rawNom);
                        for (int i = 0; i < arr.length(); i++) {
                            JSONObject o = arr.optJSONObject(i);
                            if (o == null) continue;
                            double la = Double.parseDouble(o.optString("lat", "NaN"));
                            double lo = Double.parseDouble(o.optString("lon", "NaN"));
                            if (Double.isNaN(la) || Double.isNaN(lo)) continue;
                            String disp = o.optString("display_name", "");
                            String[] parts = disp.split(",");
                            String title = parts.length > 0 ? parts[0].trim() : disp;
                            String sub = parts.length > 1 ? parts[1].trim() : "";
                            JSONObject item = new JSONObject();
                            item.put("name", title);
                            if (!sub.isEmpty()) item.put("sub", sub);
                            item.put("lat", Math.round(la * 100000.0) / 100000.0);
                            item.put("lon", Math.round(lo * 100000.0) / 100000.0);
                            results.put(item);
                        }
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "Arama hatasi: " + e.getMessage());
            }
            final String json = results.toString();
            mainHandler.post(() -> {
                if (generation != searchGeneration || webView == null) return;
                webView.evaluateJavascript("window.__onPlaceSearchResults?.(" + json + "," + requestId + ");", null);
            });
        });
    }

    private void reportRouteError(int generation, int requestId, String message) {
        mainHandler.post(() -> {
            if (generation != routeGeneration || webView == null) return;
            webView.evaluateJavascript("window.__onRouteError?.(" + JSONObject.quote(message) + "," + requestId + ");", null);
        });
    }

    private void requestRouteAsync(double destLat, double destLon, String destName, int requestId) {
        final int generation = ++routeGeneration;
        if (routeJob != null) routeJob.cancel(true);
        if (Double.isNaN(lastLat) || Double.isNaN(lastLon)) {
            reportRouteError(generation, requestId, "GPS konumu bekleniyor");
            return;
        }
        final double startLat = lastLat;
        final double startLon = lastLon;
        final String safeName = destName != null && !destName.isEmpty() ? destName : "Hedef";

        routeJob = netExecutor.submit(() -> {
            try {
                String url = String.format(
                        Locale.US,
                        "https://router.project-osrm.org/route/v1/driving/%.6f,%.6f;%.6f,%.6f?overview=full&geometries=geojson&steps=true",
                        startLon, startLat, destLon, destLat
                );
                String raw = httpGetJson(url);
                if (raw == null) {
                    reportRouteError(generation, requestId, "Rota sunucusuna ulasilamadi");
                    return;
                }
                JSONObject root = new JSONObject(raw);
                JSONArray routes = root.optJSONArray("routes");
                if (routes == null || routes.length() == 0) {
                    reportRouteError(generation, requestId, "Rota bulunamadi");
                    return;
                }
                JSONObject route = routes.getJSONObject(0);
                JSONObject geom = route.optJSONObject("geometry");
                JSONArray coords = geom != null ? geom.optJSONArray("coordinates") : null;
                if (coords == null || coords.length() < 2) {
                    reportRouteError(generation, requestId, "Rota bulunamadi");
                    return;
                }

                JSONArray pts = new JSONArray();
                for (int i = 0; i < coords.length(); i++) {
                    JSONArray c = coords.optJSONArray(i);
                    if (c == null || c.length() < 2) continue;
                    pts.put(new JSONArray()
                            .put(Math.round(c.optDouble(1) * 1000000.0) / 1000000.0)
                            .put(Math.round(c.optDouble(0) * 1000000.0) / 1000000.0));
                }

                JSONArray stepOut = new JSONArray();
                JSONArray legs = route.optJSONArray("legs");
                if (legs != null && legs.length() > 0) {
                    JSONArray steps = legs.getJSONObject(0).optJSONArray("steps");
                    if (steps != null) {
                        for (int s = 0; s < steps.length(); s++) {
                            JSONObject st = steps.optJSONObject(s);
                            if (st == null) continue;
                            JSONObject man = st.optJSONObject("maneuver");
                            if (man == null) continue;
                            JSONArray loc = man.optJSONArray("location");
                            if (loc == null || loc.length() < 2) continue;
                            JSONObject sObj = new JSONObject();
                            sObj.put("lat", Math.round(loc.optDouble(1) * 1000000.0) / 1000000.0);
                            sObj.put("lon", Math.round(loc.optDouble(0) * 1000000.0) / 1000000.0);
                            sObj.put("t", man.optString("type", "continue"));
                            sObj.put("m", man.optString("modifier", ""));
                            String sName = st.optString("name", "");
                            if (!sName.isEmpty()) sObj.put("n", sName);
                            sObj.put("d", Math.round(st.optDouble("distance", 0.0)));
                            stepOut.put(sObj);
                        }
                    }
                }

                JSONObject out = new JSONObject();
                out.put("name", safeName);
                out.put("destLat", destLat);
                out.put("destLon", destLon);
                out.put("distM", Math.round(route.optDouble("distance", 0.0)));
                out.put("durS", Math.round(route.optDouble("duration", 0.0)));
                out.put("ts", System.currentTimeMillis());
                out.put("pts", pts);
                out.put("steps", stepOut);

                final String json = out.toString();
                mainHandler.post(() -> {
                    if (generation != routeGeneration || webView == null) return;
                    lastRouteJson = json;
                    prefs.edit().putString(KEY_ACTIVE_ROUTE, json).apply();
                    webView.evaluateJavascript("window.__onRouteUpdate?.(" + json + "," + requestId + ");", null);
                });
            } catch (Exception e) {
                Log.w(TAG, "Rota hatasi: " + e.getMessage());
                reportRouteError(generation, requestId, "Rota hesaplanamadi");
            }
        });
    }

    private void pushCoastToJs() {
        String safeSpot = escapeJs(coastSpot == null ? "" : coastSpot);
        String safeRegion = escapeJs(coastRegion == null ? "Boğaz" : coastRegion);
        double d = coastDistM >= 0.0 ? coastDistM : -1.0;
        String js = String.format(
                Locale.US,
                "if(window.__onCoastUpdate)window.__onCoastUpdate(%s,'%s',%.1f,%d,'%s');",
                coastActive ? "true" : "false",
                safeSpot,
                d,
                coastSide,
                safeRegion
        );
        evalJs(js);
    }

    private void pushWeatherToJs() {
        if (wxCode < 0 || Double.isNaN(wxTemp)) return;
        String js = String.format(
                Locale.US,
                "if(window.__onWeatherUpdate)window.__onWeatherUpdate(%d,%.1f,%d,%.1f,%d);",
                wxCode,
                wxTemp,
                wxIsDay,
                wxWind,
                wxUpdatedMs
        );
        evalJs(js);
    }

    private static double distanceMeters(double lat1, double lon1, double lat2, double lon2) {
        float[] res = new float[1];
        Location.distanceBetween(lat1, lon1, lat2, lon2, res);
        return res[0];
    }

    private static double distanceToSegmentMeters(
            double lat, double lon,
            double lat1, double lon1,
            double lat2, double lon2
    ) {
        double metersPerLat = 111320.0;
        double metersPerLon = 111320.0 * Math.cos(Math.toRadians((lat1 + lat2) * 0.5));
        double bx = (lon2 - lon1) * metersPerLon;
        double by = (lat2 - lat1) * metersPerLat;
        double px = (lon - lon1) * metersPerLon;
        double py = (lat - lat1) * metersPerLat;
        double lenSq = bx * bx + by * by;
        double t = lenSq > 1e-6 ? Math.max(0.0, Math.min(1.0, (px * bx + py * by) / lenSq)) : 0.0;
        double dx = px - t * bx;
        double dy = py - t * by;
        return Math.hypot(dx, dy);
    }

    private static String escapeJs(String s) {
        return s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "").replace("\r", "");
    }

    private void pushGpsToJs(double kmh, boolean hasFix, float acc) {
        final String permState = hasFineLocation() ? "granted" : "denied";
        final String js = String.format(
                Locale.US,
                "if(window.__onGpsUpdate)window.__onGpsUpdate(%.2f,%s,%.1f,'%s');",
                kmh,
                hasFix ? "true" : "false",
                acc,
                permState
        );
        evalJs(js);
    }

    @Override
    public void onLocationChanged(Location location) {
        handleLocation(location);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onStatusChanged(String provider, int status, Bundle extras) {
    }

    @Override
    public void onProviderEnabled(String provider) {
        if (LocationManager.GPS_PROVIDER.equals(provider)) {
            if (!roadRequestsActive) return;
            stopGpsUpdates();
            startGpsUpdates();
        }
    }

    @Override
    public void onProviderDisabled(String provider) {
        if (LocationManager.GPS_PROVIDER.equals(provider)) {
            lastKmh = 0.0;
            candidate = null;
            hasPrevHeadingLoc = false;
            lastHeadingDeg = Double.NaN;
            pushGpsToJs(0.0, false, 0f);
        }
    }

    public void applyWebViewBackground(Configuration config) {
        if (webView == null || config == null) return;
        boolean isNight = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        webView.setBackgroundColor(isNight ? 0xFF080B10 : 0xFFD4DDE8);
    }

    public void onConfigurationChanged(Configuration newConfig) {
        if (forcedDarkMode == null) {
            applyWebViewBackground(newConfig);
        }
    }

    private void pushUiPrefsToJs() {
        try {
            JSONObject obj = new JSONObject();
            String[] keys = {"xmas_mode", "road_mode", "hud_hidden", "drive_cam_style", "theme_mode"};
            for (String k : keys) {
                String v = prefs.getString("uipref_" + k, null);
                if (v != null) obj.put(k, v);
            }
            if (obj.length() > 0) {
                evalJs("if(window.__onUiPrefsSync)window.__onUiPrefsSync(" + obj.toString() + ");");
            }
        } catch (Exception ignored) {
        }
    }

    public void onResume() {
        resumed = true;
        if (uiContext instanceof MainActivity) {
            phone = this;
            if (projection != null) { suspendEngine(); return; }
        } else {
            projection = this;
            if (phone != null && phone.roadRequestsActive) phone.suspendEngine();
        }
        if (roadRequestsActive) return;
        roadRequestsActive = true;
        if (webView != null) webView.onResume();
        evalJs("window.__setHostRenderPaused?.(false)");
        if (hasFineLocation()) startGpsUpdates();
        else if (hasAnyLocation()) seedEnvFromCoarseLocation();
        pushUiPrefsToJs();
        pushCoastToJs();
        pushWeatherToJs();
        pushRoadStateToJs();
        pushRoadsToJs();
        fetchOverpassRoadsIfNeeded(roadTargetLat, roadTargetLon);
        lastRouteJson = readRecentRoute();
        pushRouteToJs();
        mainHandler.removeCallbacks(gpsHeartbeat);
        mainHandler.postDelayed(gpsHeartbeat, 1500);
    }

    public void onPause() {
        resumed = false;
        suspendEngine();
        if (projection == this) {
            projection = null;
            if (phone != null && phone.resumed) phone.onResume();
        }
    }

    private void suspendEngine() {
        roadRequestsActive = false;
        mainHandler.removeCallbacks(retryRoads);
        mainHandler.removeCallbacks(gpsHeartbeat);
        stopGpsUpdates();
        if (webView != null) {
            webView.evaluateJavascript("window.__setHostRenderPaused?.(true)", null);
            webView.onPause();
        }
    }

    public void onDestroy() {
        if (phone == this) phone = null;
        if (projection == this) onPause();
        roadRequestsActive = false;
        mainHandler.removeCallbacks(retryRoads);
        mainHandler.removeCallbacks(gpsHeartbeat);
        stopGpsUpdates();
        routeGeneration++;
        searchGeneration++;
        netExecutor.shutdownNow();
        if (localServer != null) {
            localServer.stop();
            localServer = null;
        }
        if (webView != null) {
            ViewParent parent = webView.getParent();
            if (parent instanceof ViewGroup) {
                ((ViewGroup) parent).removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
    }

    private class AndroidBridge {
        @JavascriptInterface
        public void requestLocationPermission() {
            if (permissionRequester != null) {
                mainHandler.post(permissionRequester);
            }
        }

        @JavascriptInterface
        public boolean hasLocationPermission() {
            return hasFineLocation();
        }

        @JavascriptInterface
        public void saveColor(String colorId) {
            if (colorId != null && !colorId.isEmpty()) {
                prefs.edit().putString(KEY_COLOR, colorId).apply();
            }
        }

        @JavascriptInterface
        public String getSavedColor() {
            return prefs.getString(KEY_COLOR, "beyaz");
        }

        @JavascriptInterface
        public void searchPlaces(String query, int requestId) {
            mainHandler.post(() -> searchPlacesAsync(query, requestId));
        }

        @JavascriptInterface
        public void simulationPose(double lat, double lon, double heading, double speed) {
            if (!Double.isFinite(lat) || Math.abs(lat)>90 || !Double.isFinite(lon) || Math.abs(lon)>180
                    || !Double.isFinite(heading) || !Double.isFinite(speed)) return;
            mainHandler.post(() -> {
                if (webView == null) return;
                simulating = true;
                Location sample = new Location("simulation");
                sample.setLatitude(lat);
                sample.setLongitude(lon);
                sample.setAccuracy(3);
                sample.setSpeed((float) speed);
                sample.setBearing((float) heading);
                lastHeadingDeg = heading;
                updateEnvFromLocation(sample, true);
            });
        }

        @JavascriptInterface
        public void stopSimulation() {
            mainHandler.post(PoloWebEngine.this::endSimulation);
        }

        @JavascriptInterface
        public void requestRoute(double destLat, double destLon, String destName, int requestId) {
            mainHandler.post(() -> requestRouteAsync(destLat, destLon, destName, requestId));
        }

        @JavascriptInterface
        public void clearRoute() {
            mainHandler.post(() -> {
                routeGeneration++;
                if (routeJob != null) routeJob.cancel(true);
                lastRouteJson = null;
                prefs.edit().remove(KEY_ACTIVE_ROUTE).apply();
            });
        }

        @JavascriptInterface
        public void saveNavFavorites(String json) {
            if (json != null) {
                prefs.edit().putString(KEY_NAV_FAVS, json).apply();
            }
        }

        @JavascriptInterface
        public String getNavFavorites() {
            return prefs.getString(KEY_NAV_FAVS, "");
        }

        @JavascriptInterface
        public void saveUiPref(String key, String val) {
            if (key == null || key.isEmpty() || key.length() > 32 || val == null) return;
            prefs.edit().putString("uipref_" + key, val).apply();
        }

        @JavascriptInterface
        public String getUiPref(String key, String defVal) {
            if (key == null || key.isEmpty()) return defVal != null ? defVal : "";
            return prefs.getString("uipref_" + key, defVal != null ? defVal : "");
        }
    }

    private static final class LocalAssetServer {
        private final AssetManager assets;
        private final File videoFile;
        private final SharedPreferences prefs;
        private final long apkUpdateTime;
        private final CountDownLatch videoReadyLatch = new CountDownLatch(1);
        private final ExecutorService executor = new java.util.concurrent.ThreadPoolExecutor(
                8, 8, 0L, java.util.concurrent.TimeUnit.MILLISECONDS,
                new java.util.concurrent.ArrayBlockingQueue<>(16));

        private ServerSocket serverSocket;
        private volatile boolean running = false;

        LocalAssetServer(AssetManager assets, File videoFile, SharedPreferences prefs, long apkUpdateTime) {
            this.assets = assets;
            this.videoFile = videoFile;
            this.prefs = prefs;
            this.apkUpdateTime = apkUpdateTime;
        }

        int start() {
            executor.execute(this::ensureVideoExtracted);
            try {
                serverSocket = new ServerSocket();
                serverSocket.setReuseAddress(true);
                try {
                    serverSocket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PREFERRED_PORT));
                } catch (IOException busy) {
                    serverSocket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0));
                }
                running = true;
                executor.execute(this::acceptLoop);
                return serverSocket.getLocalPort();
            } catch (IOException e) {
                Log.e(TAG, "ServerSocket hatasi: " + e.getMessage());
                return -1;
            }
        }

        void stop() {
            running = false;
            if (serverSocket != null) {
                try {
                    serverSocket.close();
                } catch (IOException ignored) {
                }
            }
            executor.shutdownNow();
        }

        private void ensureVideoExtracted() {
            try {
                synchronized (VIDEO_EXTRACT_LOCK) {
                    long savedTime = prefs.getLong(KEY_VIDEO_TIME, -1L);
                    if (videoFile.exists() && videoFile.length() > 1024L && savedTime == apkUpdateTime) {
                        return;
                    }
                    File tmp = new File(videoFile.getParentFile(), "somine.mp4.tmp");
                    try (InputStream in = assets.open("assets/video/somine.mp4");
                         FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                        }
                        out.flush();
                    }
                    if (videoFile.exists()) videoFile.delete();
                    if (tmp.renameTo(videoFile)) {
                        prefs.edit().putLong(KEY_VIDEO_TIME, apkUpdateTime).apply();
                    }
                }
            } catch (IOException e) {
                Log.e(TAG, "Video cikarma hatasi: " + e.getMessage());
            } finally {
                videoReadyLatch.countDown();
            }
        }

        private void acceptLoop() {
            while (running && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    Socket socket = serverSocket.accept();
                    try {
                        executor.execute(() -> handleClient(socket));
                    } catch (java.util.concurrent.RejectedExecutionException full) {
                        socket.close();
                    }
                } catch (IOException e) {
                    if (running) Log.w(TAG, "Accept hatasi: " + e.getMessage());
                }
            }
        }

        private void handleClient(Socket socket) {
            try (Socket s = socket;
                 BufferedReader reader = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.US_ASCII));
                 BufferedOutputStream out = new BufferedOutputStream(s.getOutputStream(), 32768)) {

                s.setSoTimeout(10000);
                s.setTcpNoDelay(true);
                String reqLine = reader.readLine();
                if (reqLine == null || reqLine.isEmpty()) return;

                String[] parts = reqLine.split(" ");
                if (parts.length < 2) return;
                String method = parts[0].toUpperCase(Locale.ROOT);
                String rawTarget = parts[1];

                String rangeHeader = null;
                String line;
                while ((line = reader.readLine()) != null && !line.isEmpty()) {
                    int colon = line.indexOf(':');
                    if (colon > 0) {
                        String key = line.substring(0, colon).trim();
                        if ("range".equalsIgnoreCase(key)) {
                            rangeHeader = line.substring(colon + 1).trim();
                        }
                    }
                }

                if ("OPTIONS".equals(method)) {
                    writeSimpleHeaders(out, 204, "No Content", "text/plain", 0, false);
                    return;
                }

                int qIdx = rawTarget.indexOf('?');
                String path = qIdx >= 0 ? rawTarget.substring(0, qIdx) : rawTarget;
                path = URLDecoder.decode(path, "UTF-8");
                if (path.isEmpty() || "/".equals(path)) path = "/web/index.html";
                if (path.contains("..")) {
                    writeSimpleHeaders(out, 403, "Forbidden", "text/plain", 0, false);
                    return;
                }

                String assetPath = path.startsWith("/") ? path.substring(1) : path;
                boolean headOnly = "HEAD".equals(method);

                if ("assets/video/somine.mp4".equals(assetPath)) {
                    try {
                        videoReadyLatch.await(15, TimeUnit.SECONDS);
                    } catch (InterruptedException ignored) {
                    }
                    if (videoFile.exists() && videoFile.length() > 0) {
                        serveFileWithRange(out, videoFile, "video/mp4", rangeHeader, headOnly);
                        return;
                    }
                }

                serveAsset(out, assetPath, guessMimeType(assetPath), headOnly);
            } catch (IOException ignored) {
            }
        }

        private void serveFileWithRange(
                OutputStream out,
                File file,
                String mime,
                String rangeHeader,
                boolean headOnly
        ) throws IOException {
            long total = file.length();
            long start = 0;
            long end = total - 1;
            boolean isPartial = false;

            if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
                try {
                    String spec = rangeHeader.substring("bytes=".length()).trim();
                    int comma = spec.indexOf(',');
                    if (comma >= 0) spec = spec.substring(0, comma).trim();
                    int dash = spec.indexOf('-');
                    if (dash >= 0) {
                        if (dash == 0) {
                            long suffix = Long.parseLong(spec.substring(1).trim());
                            start = Math.max(0, total - suffix);
                            end = total - 1;
                        } else {
                            start = Long.parseLong(spec.substring(0, dash).trim());
                            end = (dash < spec.length() - 1)
                                    ? Long.parseLong(spec.substring(dash + 1).trim())
                                    : total - 1;
                        }
                        end = Math.min(end, total - 1);
                        isPartial = true;
                    }
                } catch (NumberFormatException ignored) {
                    isPartial = false;
                }
            }

            if (isPartial && (start < 0 || start >= total || start > end)) {
                String hdr = "HTTP/1.1 416 Range Not Satisfiable\r\n"
                        + "Content-Range: bytes */" + total + "\r\n"
                        + "Connection: close\r\n\r\n";
                out.write(hdr.getBytes(StandardCharsets.US_ASCII));
                out.flush();
                return;
            }

            long len = end - start + 1;
            StringBuilder sb = new StringBuilder();
            if (isPartial) {
                sb.append("HTTP/1.1 206 Partial Content\r\n");
                sb.append("Content-Range: bytes ").append(start).append('-').append(end).append('/').append(total).append("\r\n");
            } else {
                sb.append("HTTP/1.1 200 OK\r\n");
            }
            sb.append("Content-Type: ").append(mime).append("\r\n");
            sb.append("Accept-Ranges: bytes\r\n");
            sb.append("Content-Length: ").append(len).append("\r\n");
            sb.append("Cache-Control: no-cache\r\n");
            sb.append("Access-Control-Allow-Origin: *\r\n");
            sb.append("Connection: close\r\n\r\n");
            out.write(sb.toString().getBytes(StandardCharsets.US_ASCII));

            if (!headOnly) {
                try (RandomAccessFile raf = new RandomAccessFile(file, "r")) {
                    raf.seek(start);
                    byte[] buf = new byte[32768];
                    long remaining = len;
                    while (remaining > 0) {
                        int toRead = (int) Math.min(buf.length, remaining);
                        int n = raf.read(buf, 0, toRead);
                        if (n == -1) break;
                        out.write(buf, 0, n);
                        remaining -= n;
                    }
                }
            }
            out.flush();
        }

        private void serveAsset(OutputStream out, String assetPath, String mime, boolean headOnly) throws IOException {
            long len = -1L;
            try (AssetFileDescriptor afd = assets.openFd(assetPath)) {
                len = afd.getLength();
            } catch (IOException ignored) {
            }

            InputStream in;
            try {
                in = assets.open(assetPath);
            } catch (IOException notFound) {
                writeSimpleHeaders(out, 404, "Not Found", "text/plain", 0, false);
                return;
            }

            try (InputStream stream = in) {
                StringBuilder sb = new StringBuilder();
                sb.append("HTTP/1.1 200 OK\r\n");
                sb.append("Content-Type: ").append(mime).append("\r\n");
                if (len >= 0) {
                    sb.append("Content-Length: ").append(len).append("\r\n");
                }
                sb.append("Cache-Control: no-store, no-cache, must-revalidate\r\n");
                sb.append("Pragma: no-cache\r\n");
                sb.append("Access-Control-Allow-Origin: *\r\n");
                sb.append("Connection: close\r\n\r\n");
                out.write(sb.toString().getBytes(StandardCharsets.US_ASCII));

                if (!headOnly) {
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = stream.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                }
                out.flush();
            }
        }

        private static void writeSimpleHeaders(
                OutputStream out,
                int code,
                String reason,
                String mime,
                long len,
                boolean acceptRanges
        ) throws IOException {
            StringBuilder sb = new StringBuilder();
            sb.append("HTTP/1.1 ").append(code).append(' ').append(reason).append("\r\n");
            sb.append("Content-Type: ").append(mime).append("\r\n");
            if (acceptRanges) sb.append("Accept-Ranges: bytes\r\n");
            sb.append("Content-Length: ").append(len).append("\r\n");
            sb.append("Connection: close\r\n\r\n");
            out.write(sb.toString().getBytes(StandardCharsets.US_ASCII));
            out.flush();
        }

        private static String guessMimeType(String path) {
            String p = path.toLowerCase(Locale.ROOT);
            if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html; charset=utf-8";
            if (p.endsWith(".css")) return "text/css; charset=utf-8";
            if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript; charset=utf-8";
            if (p.endsWith(".glb")) return "model/gltf-binary";
            if (p.endsWith(".gltf")) return "model/gltf+json";
            if (p.endsWith(".mp4")) return "video/mp4";
            if (p.endsWith(".mp3")) return "audio/mpeg";
            if (p.endsWith(".wav")) return "audio/wav";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".webp")) return "image/webp";
            if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
            if (p.endsWith(".svg")) return "image/svg+xml";
            if (p.endsWith(".json")) return "application/json; charset=utf-8";
            return "application/octet-stream";
        }
    }
}
