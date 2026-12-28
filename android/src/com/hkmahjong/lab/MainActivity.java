package com.hkmahjong.lab;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.local";
    private static final String START_URL = "https://" + APP_HOST + "/index.html";
    private static final int REQ_CAMERA_PERM = 1001;
    private static final int REQ_CAPTURE_PHOTO = 1002;
    private static final int REQ_PICK_PHOTO = 1003;

    private WebView webView;
    private long lastBackPressMs = 0L;
    private final TileDetector detector = new TileDetector();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private String pendingScanMode = "both";
    private LanRoomServer lanServer;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private volatile String pendingGoogleAuthJson = null;
    private volatile String pendingOAuthState = null;
    private volatile long pendingOAuthStateCreatedMs = 0L;
    private static final long OAUTH_STATE_TTL_MS = 5 * 60 * 1000L;
    private final java.security.SecureRandom secureRandom = new java.security.SecureRandom();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setStatusBarColor(Color.parseColor("#143B2B"));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#143B2B"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((View v, WindowInsets insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        } else {
            root.setFitsSystemWindows(true);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#143B2B"));
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        lanServer = new LanRoomServer(getAssets(), new LanRoomServer.Listener() {
            @Override
            public void onClientMessage(String clientId, String message) {
                String js = "window.__onLanServerMsg && window.__onLanServerMsg("
                        + JSONObject.quote(clientId) + "," + JSONObject.quote(message) + ");";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }

            @Override
            public void onClientDisconnected(String clientId) {
                String js = "window.__onLanClientLeft && window.__onLanClientLeft("
                        + JSONObject.quote(clientId) + ");";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }

            @Override
            public void onRoomsDiscovered(String roomsJson) {
                String js = "window.__onLanRooms && window.__onLanRooms("
                        + JSONObject.quote(roomsJson) + ");";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(js, null);
                });
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.addJavascriptInterface(new AndroidLanBridge(), "AndroidLan");

        // Initialize native Android TextToSpeech (prefers Cantonese yue-HK / zh-HK, falls back to Traditional Chinese)
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                Locale[] candidates = new Locale[] {
                        Locale.forLanguageTag("yue-HK"),
                        new Locale("zh", "HK"),
                        Locale.TRADITIONAL_CHINESE,
                        Locale.CHINESE
                };
                for (Locale loc : candidates) {
                    int res = tts.setLanguage(loc);
                    if (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED) {
                        break;
                    }
                }
                tts.setSpeechRate(1.05f);
                ttsReady = true;
            }
        });

        final AssetManager assets = getAssets();
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return null;
                String host = uri.getHost();
                String scheme = uri.getScheme();
                if (host != null && isPrivateLanHost(host)) {
                    return null; // Allow direct local LAN Wi-Fi traffic
                }
                if (host != null && "https".equalsIgnoreCase(scheme) && isAllowedOnlineHost(host)) {
                    return null; // Allow HTTPS-only Online Cloud Run / Firebase traffic
                }
                if (!APP_HOST.equals(host)) {
                    return new WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            403,
                            "Forbidden",
                            null,
                            new ByteArrayInputStream(new byte[0])
                    );
                }

                String path = uri.getPath();
                if (path == null || path.isEmpty() || "/".equals(path)) {
                    path = "index.html";
                } else if (path.startsWith("/")) {
                    path = path.substring(1);
                }
                if (path.contains("..") || path.contains("\\")) {
                    return new WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            400,
                            "Bad Request",
                            null,
                            new ByteArrayInputStream(new byte[0])
                    );
                }

                try {
                    InputStream is = assets.open("web/" + path);
                    String mime = mimeTypeFor(path);
                    String encoding = isBinaryMime(mime) ? null : "utf-8";
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Access-Control-Allow-Origin", "https://" + APP_HOST);
                    headers.put("Cache-Control", "no-store");
                    headers.put("X-Content-Type-Options", "nosniff");
                    if ("text/html".equals(mime)) {
                        headers.put("Content-Security-Policy",
                                "default-src 'self'; "
                                        + "script-src 'self' 'wasm-unsafe-eval'; "
                                        + "style-src 'self' 'unsafe-inline'; "
                                        + "img-src 'self' data: blob:; "
                                        + "connect-src 'self' ws: wss://ngodukzi-mj.cloud.run wss://*.cloud.run wss://*.run.app https://ngodukzi-mj.cloud.run https://*.googleapis.com https://*.firebaseapp.com http://192.168.0.0:* http://10.0.0.0:* http://127.0.0.1:*; "
                                        + "worker-src 'self' blob:; "
                                        + "object-src 'none'; base-uri 'self'");
                    }
                    return new WebResourceResponse(mime, encoding, 200, "OK", headers, is);
                } catch (IOException e) {
                    return new WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            404,
                            "Not Found",
                            null,
                            new ByteArrayInputStream(new byte[0])
                    );
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return true;
                if (APP_HOST.equals(uri.getHost())) return false;
                if ("https".equalsIgnoreCase(uri.getScheme()) && isAllowedExternalHost(uri.getHost())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                    }
                }
                return true;
            }
        });

        setContentView(root);
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
        handleAuthDeepLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthDeepLink(intent);
    }

    private void handleAuthDeepLink(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        String scheme = data.getScheme();
        if ((!"ngodukzi".equals(scheme) && !"wodukzi".equals(scheme)) || !"auth-callback".equals(data.getHost())) return;
        try {
            // Security: read ONLY URL fragment (never query string, which leaks into OS logs/history)
            String raw = data.getEncodedFragment();
            if (raw == null || raw.isEmpty()) return;
            Uri parsed = Uri.parse("https://local/?" + raw);
            String state = parsed.getQueryParameter("state");
            String expectedState = pendingOAuthState;
            long createdMs = pendingOAuthStateCreatedMs;
            // Single-use state nonce check (prevents Login CSRF & unsolicited deep-link injection)
            if (expectedState == null || expectedState.isEmpty() || state == null
                    || SystemClock.elapsedRealtime() - createdMs > OAUTH_STATE_TTL_MS
                    || !java.security.MessageDigest.isEqual(
                            expectedState.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                            state.getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
                return;
            }
            pendingOAuthState = null;
            pendingOAuthStateCreatedMs = 0L;

            String idToken = parsed.getQueryParameter("id_token");
            String accessToken = parsed.getQueryParameter("access_token");
            if ((idToken == null || idToken.isEmpty()) && (accessToken == null || accessToken.isEmpty())) return;
            JSONObject obj = new JSONObject();
            if (idToken != null && !idToken.isEmpty()) obj.put("idToken", idToken);
            if (accessToken != null && !accessToken.isEmpty()) obj.put("accessToken", accessToken);
            final String json = obj.toString();
            pendingGoogleAuthJson = json;
            runOnUiThread(() -> {
                if (webView != null) {
                    String js = "window.__onNativeGoogleAuth && window.__onNativeGoogleAuth("
                            + JSONObject.quote(json) + ");";
                    webView.evaluateJavascript(js, null);
                }
            });
        } catch (Exception ignored) {
        }
    }

    private static boolean isAllowedExternalHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.US);
        return "ngodukzi-mj.cloud.run".equals(h)
                || "tlwong19-hub.github.io".equals(h)
                || "github.com".equals(h)
                || "drive.usercontent.google.com".equals(h)
                || "drive.google.com".equals(h)
                || "accounts.google.com".equals(h);
    }

    public class AndroidBridge {
        @JavascriptInterface
        public boolean isNative() {
            return true;
        }

        @JavascriptInterface
        public String createGoogleAuthState() {
            byte[] bytes = new byte[24];
            secureRandom.nextBytes(bytes);
            String state = Base64.encodeToString(bytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            pendingOAuthState = state;
            pendingOAuthStateCreatedMs = SystemClock.elapsedRealtime();
            return state;
        }

        @JavascriptInterface
        public String consumePendingGoogleAuth() {
            String res = pendingGoogleAuthJson;
            pendingGoogleAuthJson = null;
            return res != null ? res : "";
        }

        @JavascriptInterface
        public void openExternalUrl(final String url) {
            if (url == null || !url.startsWith("https://")) return;
            final Uri uri = Uri.parse(url);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || !isAllowedExternalHost(uri.getHost())) return;
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void vibratePattern(final String csv) {
            if (csv == null || csv.trim().isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    String[] parts = csv.split(",");
                    long[] timings = new long[parts.length + 1];
                    int[] amps = new int[parts.length + 1];
                    timings[0] = 0;
                    amps[0] = 0;
                    for (int i = 0; i < parts.length; i++) {
                        timings[i + 1] = Math.max(10L, Long.parseLong(parts[i].trim()));
                        amps[i + 1] = (i % 2 == 0) ? 255 : 0;
                    }
                    android.os.Vibrator vib = (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE);
                    if (vib != null && vib.hasVibrator()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            vib.vibrate(android.os.VibrationEffect.createWaveform(timings, amps, -1));
                        } else {
                            vib.vibrate(timings, -1);
                        }
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void capturePhoto(final String mode) {
            runOnUiThread(() -> {
                pendingScanMode = (mode != null && !mode.isEmpty()) ? mode : "both";
                if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] { Manifest.permission.CAMERA }, REQ_CAMERA_PERM);
                } else {
                    launchCamera();
                }
            });
        }

        @JavascriptInterface
        public void pickPhoto(final String mode) {
            runOnUiThread(() -> {
                pendingScanMode = (mode != null && !mode.isEmpty()) ? mode : "both";
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.setType("image/*");
                startActivityForResult(Intent.createChooser(intent, "揀選麻雀相片"), REQ_PICK_PHOTO);
            });
        }

        @JavascriptInterface
        public void speak(final String text) {
            speakStyled(text, 1.0f, 1.05f);
        }

        @JavascriptInterface
        public void speakStyled(final String text, final float pitch, final float rate) {
            if (text == null || text.trim().isEmpty()) return;
            final float safePitch = Math.max(0.45f, Math.min(1.6f, pitch));
            final float safeRate = Math.max(0.6f, Math.min(1.5f, rate));
            runOnUiThread(() -> {
                if (tts != null && ttsReady) {
                    tts.setPitch(safePitch);
                    tts.setSpeechRate(safeRate);
                    tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "chat_" + System.currentTimeMillis());
                }
            });
        }

        @JavascriptInterface
        public long getMonotonicMs() {
            return SystemClock.elapsedRealtime();
        }
    }

    private void launchCamera() {
        try {
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            Uri uri = PhotoProvider.captureUri();
            intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, REQ_CAPTURE_PHOTO);
        } catch (Exception e) {
            deliverScanError(pendingScanMode, "無法開啟相機：" + e.getMessage());
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA_PERM) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                launchCamera();
            } else {
                deliverScanError(pendingScanMode, "未授權相機權限，請到系統設定開啟相機權限或改用相簿揀相");
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK) {
            deliverScanCancelled(pendingScanMode);
            return;
        }
        final String mode = pendingScanMode;
        if (requestCode == REQ_CAPTURE_PHOTO) {
            executor.execute(() -> {
                try {
                    File file = new File(getCacheDir(), "capture.jpg");
                    Bitmap bmp = decodeOrientedBitmap(file);
                    if (bmp == null) {
                        deliverScanError(mode, "讀取相片失敗");
                        return;
                    }
                    processBitmap(mode, bmp);
                } catch (Exception e) {
                    deliverScanError(mode, "辨識失敗：" + e.getMessage());
                }
            });
        } else if (requestCode == REQ_PICK_PHOTO && data != null && data.getData() != null) {
            final Uri uri = data.getData();
            executor.execute(() -> {
                try {
                    Bitmap bmp = decodeOrientedBitmap(uri);
                    if (bmp == null) {
                        deliverScanError(mode, "讀取相片失敗");
                        return;
                    }
                    processBitmap(mode, bmp);
                } catch (Exception e) {
                    deliverScanError(mode, "辨識失敗：" + e.getMessage());
                }
            });
        }
    }

    private void processBitmap(String mode, Bitmap bmp) {
        String detJson = detector.detectJson(getApplicationContext(), bmp);
        String previewDataUrl = makePreviewDataUrl(bmp);
        bmp.recycle();

        final String js = "window.__onTileScanResult && window.__onTileScanResult("
                + JSONObject.quote(mode) + ", "
                + detJson + ", "
                + JSONObject.quote(previewDataUrl) + ");";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void deliverScanError(String mode, String msg) {
        String errJson = "{\"ok\":false,\"error\":" + JSONObject.quote(msg) + "}";
        final String js = "window.__onTileScanResult && window.__onTileScanResult("
                + JSONObject.quote(mode) + ", " + errJson + ", null);";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private void deliverScanCancelled(String mode) {
        String json = "{\"ok\":false,\"cancelled\":true}";
        final String js = "window.__onTileScanResult && window.__onTileScanResult("
                + JSONObject.quote(mode) + ", " + json + ", null);";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    private Bitmap decodeOrientedBitmap(File file) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = computeSampleSize(bounds.outWidth, bounds.outHeight, 1600);
        Bitmap bmp = BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
        if (bmp == null) return null;

        int orient = ExifInterface.ORIENTATION_NORMAL;
        try {
            ExifInterface exif = new ExifInterface(file.getAbsolutePath());
            orient = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
        } catch (Exception ignored) {
        }
        return rotateIfNeeded(bmp, orient);
    }

    private Bitmap decodeOrientedBitmap(Uri uri) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream is = getContentResolver().openInputStream(uri)) {
            BitmapFactory.decodeStream(is, null, bounds);
        }

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = computeSampleSize(bounds.outWidth, bounds.outHeight, 1600);
        Bitmap bmp;
        try (InputStream is = getContentResolver().openInputStream(uri)) {
            bmp = BitmapFactory.decodeStream(is, null, opts);
        }
        if (bmp == null) return null;

        int orient = ExifInterface.ORIENTATION_NORMAL;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try (InputStream is = getContentResolver().openInputStream(uri)) {
                if (is != null) {
                    ExifInterface exif = new ExifInterface(is);
                    orient = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                }
            } catch (Exception ignored) {
            }
        }
        return rotateIfNeeded(bmp, orient);
    }

    private static int computeSampleSize(int w, int h, int maxSide) {
        int s = 1;
        while (w / s > maxSide || h / s > maxSide) {
            s *= 2;
        }
        return s;
    }

    private static Bitmap rotateIfNeeded(Bitmap bmp, int orientation) {
        int deg = 0;
        if (orientation == ExifInterface.ORIENTATION_ROTATE_90) deg = 90;
        else if (orientation == ExifInterface.ORIENTATION_ROTATE_180) deg = 180;
        else if (orientation == ExifInterface.ORIENTATION_ROTATE_270) deg = 270;
        if (deg == 0) return bmp;
        Matrix m = new Matrix();
        m.postRotate(deg);
        Bitmap rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
        if (rotated != bmp) bmp.recycle();
        return rotated;
    }

    private static String makePreviewDataUrl(Bitmap src) {
        int maxW = 720;
        Bitmap preview = src;
        if (src.getWidth() > maxW || src.getHeight() > maxW) {
            float scale = Math.min((float) maxW / src.getWidth(), (float) maxW / src.getHeight());
            preview = Bitmap.createScaledBitmap(
                    src,
                    Math.max(1, Math.round(src.getWidth() * scale)),
                    Math.max(1, Math.round(src.getHeight() * scale)),
                    true
            );
        }
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        preview.compress(Bitmap.CompressFormat.JPEG, 78, baos);
        if (preview != src) preview.recycle();
        String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        return "data:image/jpeg;base64," + b64;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "再按一次返回鍵離開", Toast.LENGTH_SHORT).show();
        }
    }

    private static String mimeTypeFor(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".json") || path.endsWith(".webmanifest")) return "application/json";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".ico")) return "image/x-icon";
        if (path.endsWith(".mp3")) return "audio/mpeg";
        return "application/octet-stream";
    }

    private static boolean isBinaryMime(String mime) {
        return "application/wasm".equals(mime)
                || "image/png".equals(mime)
                || "image/jpeg".equals(mime)
                || "image/webp".equals(mime)
                || "image/x-icon".equals(mime)
                || "audio/mpeg".equals(mime)
                || "application/octet-stream".equals(mime);
    }

    private static boolean isPrivateLanHost(String host) {
        if ("127.0.0.1".equals(host)
                || "localhost".equals(host)
                || host.startsWith("192.168.")
                || host.startsWith("10.")) {
            return true;
        }
        if (host.startsWith("172.")) {
            String[] parts = host.split("\\.");
            if (parts.length == 4) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    return second >= 16 && second <= 31;
                } catch (NumberFormatException ignored) {
                    return false;
                }
            }
        }
        return false;
    }

    private static boolean isAllowedOnlineHost(String host) {
        return "ngodukzi-mj.cloud.run".equals(host)
                || "level-runway-s4flp.firebaseapp.com".equals(host)
                || "tlwong19-hub.github.io".equals(host)
                || "identitytoolkit.googleapis.com".equals(host)
                || "securetoken.googleapis.com".equals(host)
                || "firestore.googleapis.com".equals(host)
                || "www.googleapis.com".equals(host)
                || "apis.google.com".equals(host)
                || "accounts.google.com".equals(host);
    }

    @Override
    protected void onDestroy() {
        if (lanServer != null) {
            lanServer.stopScan();
            lanServer.stopHost();
        }
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        executor.shutdownNow();
        super.onDestroy();
    }

    private class AndroidLanBridge {
        @JavascriptInterface
        public String getLocalIp() {
            return LanRoomServer.getLocalIpv4();
        }

        @JavascriptInterface
        public String startHost(String roomName, String hostName, String variant, int maxPlayers) {
            return lanServer != null ? lanServer.startHost(roomName, hostName, variant, maxPlayers) : "";
        }

        @JavascriptInterface
        public void updateBeacon(String roomName, String hostName, String variant, int players, int maxPlayers) {
            if (lanServer != null) {
                lanServer.updateBeacon(roomName, hostName, variant, players, maxPlayers);
            }
        }

        @JavascriptInterface
        public void stopHost() {
            if (lanServer != null) lanServer.stopHost();
        }

        @JavascriptInterface
        public void sendToClient(String clientId, String json) {
            if (lanServer != null) lanServer.sendToClient(clientId, json);
        }

        @JavascriptInterface
        public void broadcast(String json) {
            if (lanServer != null) lanServer.broadcast(json);
        }

        @JavascriptInterface
        public void startScan() {
            if (lanServer != null) lanServer.startScan();
        }

        @JavascriptInterface
        public void stopScan() {
            if (lanServer != null) lanServer.stopScan();
        }
    }
}
