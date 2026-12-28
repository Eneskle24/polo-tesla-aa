name: Polo Kokpit APK Derle

on:
  push:
    branches: [main]
    paths:
      - 'web/**'
      - 'assets/**'
      - 'libs/**'
      - '.github/workflows/build.yml'
  workflow_dispatch:

permissions:
  contents: read

jobs:
  build-apk:
    runs-on: ubuntu-latest

    steps:
      - name: Depoyu indir
        uses: actions/checkout@v4

      - name: Node.js 20 kur
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Java 17 kur
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'

      - name: Gradle 8.7 kur
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'

      - name: Web arayuzu ve Three.js paketle
        run: |
          mkdir -p android/app/src/main/assets/web android/app/src/main/assets/assets
          npm init -y > /dev/null
          npm install --no-audit --no-fund three@0.170.0 esbuild@0.24.0
          ./node_modules/.bin/esbuild web/app.js \
            --bundle \
            --minify \
            --format=iife \
            --target=es2020 \
            --outfile=android/app/src/main/assets/web/bundle.js
          cp web/index.html web/style.css android/app/src/main/assets/web/
          cp -r assets/* android/app/src/main/assets/assets/
          find android/app/src/main/assets -name ".gitkeep" -delete

      - name: Somine videosunu Android uyumlu H.264 formatina cevir
        run: |
          if ! command -v ffmpeg >/dev/null 2>&1; then
            sudo apt-get update -qq
            sudo apt-get install -y -qq ffmpeg
          fi
          echo "=== Orijinal somine.mp4 bilgisi ==="
          ffprobe -v error -show_entries stream=codec_type,codec_name,profile,pix_fmt,width,height -of default=noprint_wrappers=1 assets/video/somine.mp4 || true
          ffmpeg -y -i assets/video/somine.mp4 \
            -map 0:v:0 -map "0:a?" \
            -vf "scale='min(1280,iw)':-2,pad=ceil(iw/2)*2:ceil(ih/2)*2,fps=30" \
            -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p \
            -crf 24 -maxrate 3200k -bufsize 6400k \
            -c:a aac -b:a 128k -ac 2 \
            -movflags +faststart \
            android/app/src/main/assets/assets/video/somine.mp4
          echo "=== Donusturulmus somine.mp4 bilgisi ==="
          ffprobe -v error -show_entries stream=codec_type,codec_name,profile,pix_fmt,width,height -of default=noprint_wrappers=1 android/app/src/main/assets/assets/video/somine.mp4 || true
          ls -lh android/app/src/main/assets/assets/video/somine.mp4

      - name: aauto-sdk kutuphanesini kontrol et veya indir
        run: |
          mkdir -p android/app/libs
          if [ -d libs ]; then
            cp -f libs/*.aar libs/*.jar android/app/libs/ 2>/dev/null || true
          fi
          if ! ls android/app/libs/*.aar android/app/libs/*.jar >/dev/null 2>&1; then
            rm -rf /tmp/aauto-sdk
            git clone --depth 1 https://github.com/martoreto/aauto-sdk.git /tmp/aauto-sdk
            find /tmp/aauto-sdk -type f \( -name "*.aar" -o -name "*.jar" \) ! -path '*/gradle/*' ! -name 'gradle-wrapper*' -exec cp -f {} android/app/libs/ \;
          fi
          if ! ls android/app/libs/*.aar android/app/libs/*.jar >/dev/null 2>&1; then
            echo "=== aauto-sdk iceriginde hazir .aar/.jar bulunamadi; dosya yapisi: ==="
            find /tmp/aauto-sdk -maxdepth 4 -not -path '*/.git/*' | sort
            echo "::error::Hazir .aar/.jar yok; yukaridaki dosya listesini paylasirsan kaynak koddan derleme adimini ekleyebiliriz."
            exit 1
          fi
          ls -lh android/app/libs/

      - name: Android SDK hazirla
        run: |
          SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
          echo "ANDROID_HOME=$SDK_ROOT" >> "$GITHUB_ENV"
          mkdir -p android
          echo "sdk.dir=$SDK_ROOT" > android/local.properties
          SDKMANAGER="$(find "$SDK_ROOT/cmdline-tools" -name sdkmanager -type f 2>/dev/null | head -n 1)"
          if [ -n "$SDKMANAGER" ]; then
            yes | "$SDKMANAGER" --licenses > /dev/null 2>&1 || true
            "$SDKMANAGER" "platforms;android-34" "build-tools;34.0.0"
          fi

      - name: Android proje dosyalarini olustur
        run: |
          mkdir -p android/app/src/main/java/com/enes/polokokpit \
                   android/app/src/main/res/values \
                   android/app/src/main/res/values-night \
                   android/app/src/main/res/drawable \
                   android/app/src/main/res/xml \
                   android/app/libs

          cat <<'EOF' > android/settings.gradle
          pluginManagement {
              repositories {
                  google()
                  mavenCentral()
                  gradlePluginPortal()
              }
          }
          dependencyResolutionManagement {
              repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
              repositories {
                  google()
                  mavenCentral()
              }
          }
          rootProject.name = "PoloKokpit"
          include ':app'
          EOF

          cat <<'EOF' > android/build.gradle
          plugins {
              id 'com.android.application' version '8.5.2' apply false
          }
          EOF

          cat <<'EOF' > android/gradle.properties
          org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
          android.useAndroidX=true
          android.enableJetifier=true
          android.nonTransitiveRClass=true
          EOF

          cat <<'EOF' > android/app/build.gradle
          plugins {
              id 'com.android.application'
          }

          android {
              namespace 'com.enes.polokokpit'
              compileSdk 34

              defaultConfig {
                  applicationId 'com.enes.polokokpit'
                  minSdk 26
                  targetSdk 34
                  versionCode 3
                  versionName '1.2'
              }

              compileOptions {
                  sourceCompatibility JavaVersion.VERSION_17
                  targetCompatibility JavaVersion.VERSION_17
              }

              androidResources {
                  noCompress.addAll(['mp4', 'mp3', 'glb', 'wav'])
              }

              buildTypes {
                  debug {
                      minifyEnabled false
                  }
              }
          }

          dependencies {
              implementation fileTree(dir: 'libs', include: ['*.aar', '*.jar'])
              implementation 'androidx.annotation:annotation:1.7.1'
              implementation 'androidx.core:core:1.12.0'
              implementation 'androidx.fragment:fragment:1.6.2'
              implementation 'androidx.appcompat:appcompat:1.6.1'
          }
          EOF

          cat <<'EOF' > android/app/src/main/res/xml/automotive_app_desc.xml
          <?xml version="1.0" encoding="utf-8"?>
          <automotiveApp>
              <uses name="projection" />
          </automotiveApp>
          EOF

          cat <<'EOF' > android/app/src/main/AndroidManifest.xml
          <?xml version="1.0" encoding="utf-8"?>
          <manifest xmlns:android="http://schemas.android.com/apk/res/android">

              <uses-permission android:name="android.permission.INTERNET" />
              <uses-permission android:name="android.permission.VIBRATE" />
              <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
              <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
              <uses-feature android:glEsVersion="0x00020000" android:required="true" />
              <uses-feature android:name="android.hardware.location.gps" android:required="false" />

              <application
                  android:allowBackup="false"
                  android:hardwareAccelerated="true"
                  android:usesCleartextTraffic="true"
                  android:icon="@drawable/ic_launcher"
                  android:label="Polo Kokpit"
                  android:theme="@style/AppTheme">

                  <meta-data
                      android:name="com.google.android.gms.car.application"
                      android:resource="@xml/automotive_app_desc" />

                  <activity
                      android:name=".MainActivity"
                      android:exported="true"
                      android:screenOrientation="sensorLandscape"
                      android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|uiMode">
                      <intent-filter>
                          <action android:name="android.intent.action.MAIN" />
                          <category android:name="android.intent.category.LAUNCHER" />
                      </intent-filter>
                  </activity>

                  <service
                      android:name=".PoloCarService"
                      android:enabled="true"
                      android:exported="true"
                      android:icon="@drawable/ic_launcher"
                      android:label="Polo Kokpit">
                      <intent-filter>
                          <action android:name="android.intent.action.MAIN" />
                          <category android:name="com.google.android.gms.car.category.CATEGORY_PROJECTION" />
                      </intent-filter>
                  </service>
              </application>
          </manifest>
          EOF

          cat <<'EOF' > android/app/src/main/res/values/styles.xml
          <?xml version="1.0" encoding="utf-8"?>
          <resources>
              <style name="AppTheme" parent="@android:style/Theme.Material.Light.NoActionBar">
                  <item name="android:windowBackground">#d4dde8</item>
                  <item name="android:statusBarColor">#d4dde8</item>
                  <item name="android:navigationBarColor">#eef2f7</item>
              </style>
          </resources>
          EOF

          cat <<'EOF' > android/app/src/main/res/values-night/styles.xml
          <?xml version="1.0" encoding="utf-8"?>
          <resources>
              <style name="AppTheme" parent="@android:style/Theme.Material.NoActionBar">
                  <item name="android:windowBackground">#080b10</item>
                  <item name="android:statusBarColor">#080b10</item>
                  <item name="android:navigationBarColor">#0d1117</item>
              </style>
          </resources>
          EOF

          cat <<'EOF' > android/app/src/main/res/drawable/ic_launcher.xml
          <?xml version="1.0" encoding="utf-8"?>
          <vector xmlns:android="http://schemas.android.com/apk/res/android"
              android:width="108dp"
              android:height="108dp"
              android:viewportWidth="108"
              android:viewportHeight="108">
              <path
                  android:fillColor="#0D1117"
                  android:pathData="M0,0h108v108h-108z" />
              <path
                  android:fillColor="#3B82F6"
                  android:pathData="M54,18 A36,36 0 1,0 54,90 A36,36 0 1,0 54,18 Z" />
              <path
                  android:fillColor="#F2F4F7"
                  android:pathData="M30,60 L37,43 C38.5,39.5 41.5,37.5 45,37.5 L63,37.5 C66.5,37.5 69.5,39.5 71,43 L78,60 L78,70 L71,70 L71,65 L37,65 L37,70 L30,70 Z M41,54 L67,54 L63,43.5 L45,43.5 Z" />
          </vector>
          EOF

          cat <<'EOF' > android/app/src/main/java/com/enes/polokokpit/PoloWebEngine.java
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

          import java.io.BufferedOutputStream;
          import java.io.BufferedReader;
          import java.io.File;
          import java.io.FileOutputStream;
          import java.io.IOException;
          import java.io.InputStream;
          import java.io.InputStreamReader;
          import java.io.OutputStream;
          import java.io.RandomAccessFile;
          import java.net.InetAddress;
          import java.net.InetSocketAddress;
          import java.net.ServerSocket;
          import java.net.Socket;
          import java.net.URLDecoder;
          import java.nio.charset.StandardCharsets;
          import java.util.Locale;
          import java.util.concurrent.CountDownLatch;
          import java.util.concurrent.ExecutorService;
          import java.util.concurrent.Executors;
          import java.util.concurrent.TimeUnit;

          public class PoloWebEngine implements LocationListener {
              private static final String TAG = "PoloKokpit";
              private static final String PREFS_NAME = "polo_kokpit_prefs";
              private static final String KEY_COLOR = "car_color_id";
              private static final String KEY_VIDEO_TIME = "video_apk_update_time";
              private static final int PREFERRED_PORT = 28461;
              private static final Object VIDEO_EXTRACT_LOCK = new Object();

              private final Context uiContext;
              private final Context appContext;
              private final Runnable permissionRequester;
              private final Handler mainHandler;
              private final SharedPreferences prefs;
              private final LocationManager locationManager;

              private WebView webView;
              private LocalAssetServer localServer;

              private volatile double lastKmh = 0.0;
              private volatile float lastAccuracy = 0f;
              private volatile long lastFixTimeMs = 0L;
              private boolean gpsListening = false;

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
              }

              public View createView() {
                  File videoFile = new File(appContext.getFilesDir(), "somine.mp4");
                  localServer = new LocalAssetServer(appContext.getAssets(), videoFile, prefs, getApkUpdateTime());
                  int port = localServer.start();
                  if (port <= 0) {
                      Log.e(TAG, "Local server baslatilamadi");
                  }

                  WebView.setWebContentsDebuggingEnabled(true);
                  webView = new WebView(uiContext);
                  webView.setFocusable(true);
                  webView.setFocusableInTouchMode(true);
                  applyWebViewBackground(uiContext.getResources().getConfiguration());

                  WebSettings settings = webView.getSettings();
                  settings.setJavaScriptEnabled(true);
                  settings.setDomStorageEnabled(true);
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

                  webView.setWebViewClient(new WebViewClient() {
                      @Override
                      public void onPageFinished(WebView view, String url) {
                          super.onPageFinished(view, url);
                          pushGpsToJs(lastKmh, lastFixTimeMs > 0, lastAccuracy);
                      }
                  });

                  if (port > 0) {
                      webView.loadUrl("http://127.0.0.1:" + port + "/web/index.html");
                  }
                  return webView;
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

              public void onPermissionResult() {
                  if (hasFineLocation()) {
                      startGpsUpdates();
                  }
                  pushGpsToJs(lastKmh, lastFixTimeMs > 0, lastAccuracy);
              }

              @SuppressWarnings("MissingPermission")
              public void startGpsUpdates() {
                  if (gpsListening || locationManager == null || !hasFineLocation()) return;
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
                          if (last != null && (System.currentTimeMillis() - last.getTime() < 8000L)) {
                              handleLocation(last);
                          }
                      } else {
                          pushGpsToJs(0.0, false, 0f);
                      }
                  } catch (Exception e) {
                      Log.e(TAG, "GPS baslatma hatasi: " + e.getMessage());
                  }
              }

              private void stopGpsUpdates() {
                  if (!gpsListening || locationManager == null) return;
                  try {
                      locationManager.removeUpdates(this);
                  } catch (Exception ignored) {
                  }
                  gpsListening = false;
              }

              private void handleLocation(Location loc) {
                  if (loc == null) return;
                  float acc = loc.hasAccuracy() ? loc.getAccuracy() : 999f;
                  if (acc > 35f) return;

                  double kmh = loc.hasSpeed() ? Math.max(0.0, loc.getSpeed() * 3.6) : 0.0;
                  lastKmh = kmh;
                  lastAccuracy = acc;
                  lastFixTimeMs = System.currentTimeMillis();
                  pushGpsToJs(kmh, true, acc);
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
                  mainHandler.post(() -> {
                      if (webView != null) {
                          webView.evaluateJavascript(js, null);
                      }
                  });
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
                      startGpsUpdates();
                  }
              }

              @Override
              public void onProviderDisabled(String provider) {
                  if (LocationManager.GPS_PROVIDER.equals(provider)) {
                      lastKmh = 0.0;
                      lastFixTimeMs = 0L;
                      pushGpsToJs(0.0, false, 0f);
                  }
              }

              public void applyWebViewBackground(Configuration config) {
                  if (webView == null || config == null) return;
                  boolean isNight = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
                  webView.setBackgroundColor(isNight ? 0xFF080B10 : 0xFFD4DDE8);
              }

              public void onConfigurationChanged(Configuration newConfig) {
                  applyWebViewBackground(newConfig);
              }

              public void onResume() {
                  if (webView != null) webView.onResume();
                  if (hasFineLocation()) startGpsUpdates();
                  mainHandler.removeCallbacks(gpsHeartbeat);
                  mainHandler.postDelayed(gpsHeartbeat, 1500);
              }

              public void onPause() {
                  mainHandler.removeCallbacks(gpsHeartbeat);
                  stopGpsUpdates();
                  if (webView != null) webView.onPause();
              }

              public void onDestroy() {
                  mainHandler.removeCallbacks(gpsHeartbeat);
                  stopGpsUpdates();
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
              }

              private static final class LocalAssetServer {
                  private final AssetManager assets;
                  private final File videoFile;
                  private final SharedPreferences prefs;
                  private final long apkUpdateTime;
                  private final CountDownLatch videoReadyLatch = new CountDownLatch(1);
                  private final ExecutorService executor = Executors.newCachedThreadPool();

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
                              executor.execute(() -> handleClient(socket));
                          } catch (IOException e) {
                              if (running) Log.w(TAG, "Accept hatasi: " + e.getMessage());
                          }
                      }
                  }

                  private void handleClient(Socket socket) {
                      try (Socket s = socket;
                           BufferedReader reader = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.US_ASCII));
                           BufferedOutputStream out = new BufferedOutputStream(s.getOutputStream(), 32768)) {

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
                          sb.append("Cache-Control: no-cache\r\n");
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
                      if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
                      if (p.endsWith(".svg")) return "image/svg+xml";
                      if (p.endsWith(".json")) return "application/json; charset=utf-8";
                      return "application/octet-stream";
                  }
              }
          }
          EOF

          cat <<'EOF' > android/app/src/main/java/com/enes/polokokpit/MainActivity.java
          package com.enes.polokokpit;

          import android.Manifest;
          import android.app.Activity;
          import android.content.res.Configuration;
          import android.os.Build;
          import android.os.Bundle;
          import android.view.View;
          import android.view.WindowInsets;
          import android.view.WindowInsetsController;
          import android.view.WindowManager;

          public class MainActivity extends Activity {
              private static final int REQ_LOCATION = 1001;
              private PoloWebEngine webEngine;

              @Override
              protected void onCreate(Bundle savedInstanceState) {
                  super.onCreate(savedInstanceState);
                  getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

                  webEngine = new PoloWebEngine(this, this::requestLocationPerm);
                  setContentView(webEngine.createView());
                  hideSystemBars();

                  if (!webEngine.hasFineLocation()) {
                      requestLocationPerm();
                  }
              }

              private void requestLocationPerm() {
                  if (webEngine != null && !webEngine.hasFineLocation()) {
                      requestPermissions(
                              new String[]{
                                      Manifest.permission.ACCESS_FINE_LOCATION,
                                      Manifest.permission.ACCESS_COARSE_LOCATION
                              },
                              REQ_LOCATION
                      );
                  }
              }

              @Override
              public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
                  super.onRequestPermissionsResult(requestCode, permissions, grantResults);
                  if (requestCode == REQ_LOCATION && webEngine != null) {
                      webEngine.onPermissionResult();
                  }
              }

              @Override
              public void onConfigurationChanged(Configuration newConfig) {
                  super.onConfigurationChanged(newConfig);
                  if (webEngine != null) webEngine.onConfigurationChanged(newConfig);
              }

              @Override
              public void onWindowFocusChanged(boolean hasFocus) {
                  super.onWindowFocusChanged(hasFocus);
                  if (hasFocus) hideSystemBars();
              }

              @Override
              protected void onResume() {
                  super.onResume();
                  if (webEngine != null) webEngine.onResume();
                  hideSystemBars();
              }

              @Override
              protected void onPause() {
                  if (webEngine != null) webEngine.onPause();
                  super.onPause();
              }

              @Override
              protected void onDestroy() {
                  if (webEngine != null) {
                      webEngine.onDestroy();
                      webEngine = null;
                  }
                  super.onDestroy();
              }

              @SuppressWarnings("deprecation")
              private void hideSystemBars() {
                  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                      WindowInsetsController ctrl = getWindow().getInsetsController();
                      if (ctrl != null) {
                          ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                          ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                      }
                  } else {
                      View decor = getWindow().getDecorView();
                      decor.setSystemUiVisibility(
                              View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                      | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                      | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                      | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                      | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                      | View.SYSTEM_UI_FLAG_FULLSCREEN
                      );
                  }
              }
          }
          EOF

          cat <<'EOF' > android/app/src/main/java/com/enes/polokokpit/PoloCarService.java
          package com.enes.polokokpit;

          import com.google.android.apps.auto.sdk.CarActivity;
          import com.google.android.apps.auto.sdk.CarActivityService;

          public class PoloCarService extends CarActivityService {
              @Override
              public Class<? extends CarActivity> getCarActivity() {
                  return PoloCarActivity.class;
              }
          }
          EOF

          cat <<'EOF' > android/app/src/main/java/com/enes/polokokpit/PoloCarActivity.java
          package com.enes.polokokpit;

          import android.os.Bundle;
          import android.util.Log;
          import android.widget.Toast;

          import com.google.android.apps.auto.sdk.CarActivity;

          import java.lang.reflect.Method;

          public class PoloCarActivity extends CarActivity {
              private static final String TAG = "PoloKokpitCar";
              private PoloWebEngine webEngine;

              @Override
              public void onCreate(Bundle savedInstanceState) {
                  super.onCreate(savedInstanceState);
                  hideCarChrome();

                  webEngine = new PoloWebEngine(this, () ->
                          Toast.makeText(
                                  getApplicationContext(),
                                  "GPS iznini telefondaki Polo Kokpit uygulamasindan ver.",
                                  Toast.LENGTH_LONG
                          ).show()
                  );
                  setContentView(webEngine.createView());
              }

              @Override
              public void onStart() {
                  super.onStart();
                  hideCarChrome();
              }

              @Override
              public void onResume() {
                  super.onResume();
                  hideCarChrome();
                  if (webEngine != null) webEngine.onResume();
              }

              @Override
              public void onPause() {
                  if (webEngine != null) webEngine.onPause();
                  super.onPause();
              }

              @Override
              public void onDestroy() {
                  if (webEngine != null) {
                      webEngine.onDestroy();
                      webEngine = null;
                  }
                  super.onDestroy();
              }

              private void hideCarChrome() {
                  try {
                      Method getCtrl = getClass().getMethod("getCarUiController");
                      Object uiCtrl = getCtrl.invoke(this);
                      if (uiCtrl == null) return;
                      Method getStatus = uiCtrl.getClass().getMethod("getStatusBarController");
                      Object status = getStatus.invoke(uiCtrl);
                      if (status == null) return;
                      for (String mName : new String[]{"hideTitle", "hideAppHeader", "hideMicButton", "hideBatteryLevel", "hideConnectivityLevel"}) {
                          try {
                              Method m = status.getClass().getMethod(mName);
                              m.invoke(status);
                          } catch (Exception ignored) {
                          }
                      }
                  } catch (Exception e) {
                      Log.d(TAG, "CarUiController atlandi: " + e.getMessage());
                  }
              }
          }
          EOF

      - name: Debug APK derle
        run: cd android && gradle --no-daemon assembleDebug

      - name: APK ciktisini yukle
        uses: actions/upload-artifact@v4
        with:
          name: polo-kokpit-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
          if-no-files-found: error
