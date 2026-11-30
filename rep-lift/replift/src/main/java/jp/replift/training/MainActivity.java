package jp.replift.training;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String LOCAL_HOST = "appassets.androidplatform.net";
    private static final String LOCAL_ROOT = "/replift/";
    private static final String INDEX = "https://" + LOCAL_HOST + LOCAL_ROOT + "index.html";
    private static final String SCRIPT_BRIDGE = "RepLiftNative";
    private static final String CONTENT_POLICY = "default-src 'self'; script-src 'self'; "
            + "style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; "
            + "base-uri 'none'; form-action 'none'; frame-src 'none'";
    private static final Pattern ASSET_PATH = Pattern.compile("[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*\\.[a-zA-Z0-9]+");
    private static final int GPS_PERMISSION = 7301;
    private static final int IMPORT_BACKUP = 7302;
    private static final int EXPORT_BACKUP = 7303;
    private static final int RUN_NOTIFICATION_PERMISSION = 7304;
    private static final int CAMERA_REP_COUNT = 7305;
    private static final int CAMERA_WORKOUT = 7306;
    private static final String CAMERA_RESULT_ID = "cameraResultId";
    private static final String CAMERA_RESULT_JSON = "cameraResultJson";
    private static final int MAX_BACKUP_BYTES = 20 * 1024 * 1024;
    private static final ExecutorService FILE_WORKER = Executors.newSingleThreadExecutor();

    private final AtomicReference<Backup> stagedImport = new AtomicReference<>();
    private final AtomicReference<CameraRepResult> cameraRepResult = new AtomicReference<>();
    private final Consumer<String> runObserver = snapshot -> {
        evaluate("window.__repliftGpsRun?.(" + snapshot + ");");
        offerRunNotifications();
    };
    private GpsRunSession gpsRun;
    private WakeGuardLink link;
    private WebView webView;
    private boolean running;
    private boolean requestingLocationPermission;
    private String queuedRunAction;
    private String queuedRunId;
    private String queuedRunOptions;
    private byte[] stagedExport;
    private String cameraSetKey;
    private String cameraWorkoutRequest;
    private ToneGenerator workoutCue;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) cameraSetKey = state.getString("cameraSetKey");
        if (state != null) cameraWorkoutRequest = state.getString("cameraWorkoutRequest");
        String cameraResultId = getPreferences(MODE_PRIVATE).getString(CAMERA_RESULT_ID, null);
        String cameraResultJson = getPreferences(MODE_PRIVATE).getString(CAMERA_RESULT_JSON, null);
        if (cameraResultId != null && cameraResultJson != null) {
            cameraRepResult.set(new CameraRepResult(cameraResultId, cameraResultJson));
        }
        gpsRun = GpsRunSession.get(this);
        link = new WakeGuardLink(this, progress -> runOnUiThread(() ->
                evaluate("window.__repliftWakeGuardState?.(" + progress + ");")));
        configureWindow();
        configureWebView();
        gpsRun.observe(runObserver);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        if (GpsRunService.OPEN_RUN.equals(getIntent().getAction())) webView.loadUrl(INDEX + "#run");
        else if (state == null || webView.restoreState(state) == null) webView.loadUrl(INDEX);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (GpsRunService.OPEN_RUN.equals(intent.getAction())) evaluate("window.location.hash = 'run';");
    }

    private void configureWindow() {
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarContrastEnforced(false);
        getWindow().setStatusBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    private void configureWebView() {
        FrameLayout root = new FrameLayout(this);
        int background = getColor(R.color.replift_background);
        root.setBackgroundColor(background);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets space = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(space.left, space.top, space.right, space.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        webView = new WebView(this);
        webView.setBackgroundColor(background);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        webView.addJavascriptInterface(new NativeBridge(), SCRIPT_BRIDGE);
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.isForMainFrame() || !isIndex(request.getUrl());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveLocal(request);
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (isIndex(Uri.parse(url))) {
                    link.refresh();
                    runObserver.accept(gpsRun.snapshot());
                    if (cameraRepResult.get() != null) notifyCameraRepResult();
                }
            }
        });
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.requestApplyInsets();
    }

    private static boolean trustedUri(Uri uri) {
        return "https".equals(uri.getScheme()) && LOCAL_HOST.equals(uri.getHost())
                && uri.getPort() == -1 && uri.getUserInfo() == null;
    }

    private static boolean isIndex(Uri uri) {
        return trustedUri(uri) && (LOCAL_ROOT + "index.html").equals(uri.getPath());
    }

    private WebResourceResponse serveLocal(WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        if (!"GET".equals(request.getMethod()) || !trustedUri(uri) || path == null
                || !path.startsWith(LOCAL_ROOT) || (request.isForMainFrame() && !isIndex(uri))) {
            return missingResource();
        }
        String asset = path.substring(LOCAL_ROOT.length());
        Backup backup = stagedImport.get();
        if (backup != null && backup.path.equals(asset) && stagedImport.compareAndSet(backup, null)) {
            return response("application/json", new ByteArrayInputStream(backup.bytes), false);
        }
        if (!ASSET_PATH.matcher(asset).matches()) return missingResource();
        String mime = mimeType(asset);
        if (mime == null) return missingResource();
        try {
            return response(mime, getAssets().open("rep-lift/" + asset), "text/html".equals(mime));
        } catch (IOException e) {
            return missingResource();
        }
    }

    private static WebResourceResponse response(String mime, InputStream stream, boolean html) {
        Map<String, String> headers = new HashMap<>();
        headers.put("X-Content-Type-Options", "nosniff");
        if (html) headers.put("Content-Security-Policy", CONTENT_POLICY);
        if ("application/json".equals(mime)) headers.put("Cache-Control", "no-store");
        return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "UTF-8",
                200, "OK", headers, stream);
    }

    private static WebResourceResponse missingResource() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mimeType(String asset) {
        return switch (asset.substring(asset.lastIndexOf('.') + 1)) {
            case "html" -> "text/html";
            case "css" -> "text/css";
            case "js" -> "application/javascript";
            case "svg" -> "image/svg+xml";
            case "jpg", "jpeg" -> "image/jpeg";
            case "png" -> "image/png";
            case "webp" -> "image/webp";
            default -> null;
        };
    }

    private void evaluate(String code) {
        if (webView != null) webView.evaluateJavascript(code, null);
    }

    private final class NativeBridge {
        @JavascriptInterface public void refreshWakeGuard() { link.refresh(); }
        @JavascriptInterface public void setWakeGuardLinked(boolean enabled, String dates) { link.change(enabled, dates); }
        @JavascriptInterface public void recordActivity(String date) { link.record(date); }
        @JavascriptInterface public void restoreActivityDays(String dates) { link.restore(dates); }
        @JavascriptInterface public void enqueueActivityDay(String day) {
            if (day == null || day.length() != 10) return;
            link.enqueueActivityDay(day, accepted -> runOnUiThread(() ->
                    evaluate("window.__repliftActivityDayQueued?.(" + JSONObject.quote(day) + "," + accepted + ");")));
        }

        @JavascriptInterface public boolean supportsCameraRepCount(String exercise) {
            return PoseRepCounter.supports(exercise)
                    && getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY);
        }

        @JavascriptInterface public void openCameraRepCount(String exercise, String setKey, int target, boolean sounds) {
            if (setKey != null && setKey.length() <= 2048 && supportsCameraRepCount(exercise)) {
                runOnUiThread(() -> startCameraRepCount(exercise, setKey, target, sounds));
            }
        }

        @JavascriptInterface public void openCameraWorkout(String request) {
            if (request == null || request.length() > CameraWorkout.MAX_JSON_SIZE
                    || !getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) return;
            runOnUiThread(() -> startCameraWorkout(request));
        }

        @JavascriptInterface public String getCameraRepResult() {
            CameraRepResult result = cameraRepResult.get();
            return result == null ? null : result.json();
        }

        @JavascriptInterface public void acknowledgeCameraRepResult(String resultId) {
            runOnUiThread(() -> {
                CameraRepResult result = cameraRepResult.get();
                if (result != null && result.id().equals(resultId)) {
                    getPreferences(MODE_PRIVATE).edit().remove(CAMERA_RESULT_ID).remove(CAMERA_RESULT_JSON).apply();
                    cameraRepResult.set(null);
                }
            });
        }

        @JavascriptInterface public void playRestCue() { runOnUiThread(MainActivity.this::playRestCue); }

        @JavascriptInterface public String getGpsRun() { return gpsRun.snapshot(); }

        @JavascriptInterface public void startGpsRun(int goalSeconds) {
            startConfiguredGpsRun("{\"goalSeconds\":" + goalSeconds + "}");
        }

        @JavascriptInterface public void startConfiguredGpsRun(String options) {
            if (options == null || options.length() > 4096) return;
            runOnUiThread(() -> requestRunStart(GpsRunService.START, null, options));
        }

        @JavascriptInterface public void resumeGpsRun(String id) {
            runOnUiThread(() -> requestRunStart(GpsRunService.RESUME, id, null));
        }

        @JavascriptInterface public void pauseGpsRun(String id) {
            runOnUiThread(() -> changeRun(GpsRunService.PAUSE, id));
        }

        @JavascriptInterface public void finishGpsRun(String id) {
            runOnUiThread(() -> changeRun(GpsRunService.FINISH, id));
        }

        @JavascriptInterface public void clearGpsRun(String id) {
            runOnUiThread(() -> changeRun(GpsRunService.DISCARD, id));
        }

        @JavascriptInterface public void openBackup() {
            runOnUiThread(MainActivity.this::pickBackup);
        }

        @JavascriptInterface public void saveBackup(String json) {
            if (json != null && json.length() <= MAX_BACKUP_BYTES) {
                runOnUiThread(() -> pickBackupDestination(json));
            } else {
                runOnUiThread(() -> toast("バックアップのサイズが上限を超えています。"));
            }
        }
    }

    private void startCameraRepCount(String exercise, String setKey, int target, boolean sounds) {
        if (!canOpenCameraWorkout()) return;
        Intent camera = new Intent(this, RepCameraActivity.class)
                .putExtra(RepCameraActivity.EXTRA_EXERCISE, exercise)
                .putExtra(RepCameraActivity.EXTRA_TARGET, target)
                .putExtra(RepCameraActivity.EXTRA_SOUNDS, sounds);
        cameraSetKey = setKey;
        try {
            startActivityForResult(camera, CAMERA_REP_COUNT);
        } catch (ActivityNotFoundException | SecurityException failure) {
            cameraSetKey = null;
            toast("カメラを開けません。回数を入力できます。");
        }
    }

    private boolean canOpenCameraWorkout() {
        return running && cameraSetKey == null && cameraWorkoutRequest == null && cameraRepResult.get() == null;
    }

    private void startCameraWorkout(String request) {
        if (!canOpenCameraWorkout() || CameraWorkout.read(request) == null) return;
        Intent camera = new Intent(this, RepCameraActivity.class)
                .putExtra(RepCameraActivity.EXTRA_WORKOUT, request);
        cameraWorkoutRequest = request;
        try {
            startActivityForResult(camera, CAMERA_WORKOUT);
        } catch (ActivityNotFoundException | SecurityException failure) {
            cameraWorkoutRequest = null;
            toast("カメラを開けません。回数を入力できます。");
        }
    }

    private boolean publishCameraResult(String id, String json) {
        boolean saved = getPreferences(MODE_PRIVATE).edit()
                .putString(CAMERA_RESULT_ID, id).putString(CAMERA_RESULT_JSON, json).commit();
        cameraRepResult.set(new CameraRepResult(id, json));
        notifyCameraRepResult();
        return saved;
    }

    private void notifyCameraRepResult() { evaluate("window.__repliftCameraRepResult?.();"); }

    private void playRestCue() {
        if (!running) return;
        try {
            if (workoutCue == null) workoutCue = new ToneGenerator(AudioManager.STREAM_MUSIC, 65);
            workoutCue.startTone(ToneGenerator.TONE_PROP_ACK, 250);
        } catch (RuntimeException failure) {
            Log.w("RepLiftRest", "Could not play rest cue", failure);
        }
    }

    private void requestRunStart(String action, String id, String options) {
        boolean ready = GpsRunService.START.equals(action) ? gpsRun.isIdle() : gpsRun.isPaused() && gpsRun.matches(id);
        if (queuedRunAction != null || !ready) {
            Log.d("RepLiftRun", "Ignored GPS " + action + " because the requested run is no longer ready");
            return;
        }
        Log.d("RepLiftRun", "GPS " + action + " requested from the app");
        queuedRunAction = action;
        queuedRunId = id;
        queuedRunOptions = options;
        if (!GpsRunService.hasPreciseLocation(this)) {
            requestingLocationPermission = true;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, GPS_PERMISSION);
        } else startQueuedRun();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != GPS_PERMISSION) return;
        requestingLocationPermission = false;
        if (GpsRunService.hasPreciseLocation(this)) startQueuedRun();
        else {
            queuedRunAction = null;
            queuedRunId = null;
            queuedRunOptions = null;
            gpsRun.reportStartFailure("denied");
        }
    }

    private void startQueuedRun() {
        if (!running || requestingLocationPermission || queuedRunAction == null) return;
        Intent command = GpsRunService.START.equals(queuedRunAction)
                ? GpsRunService.startCommand(this, queuedRunOptions)
                : GpsRunService.command(this, queuedRunAction, queuedRunId);
        queuedRunAction = null;
        queuedRunId = null;
        queuedRunOptions = null;
        try {
            if (gpsRun.hasForegroundService()) startService(command);
            else startForegroundService(command);
        } catch (IllegalStateException | SecurityException failure) {
            Log.w("RepLiftRun", "Could not launch the GPS foreground service", failure);
            gpsRun.reportStartFailure("unavailable");
        }
    }

    private void offerRunNotifications() {
        if (running && gpsRun.isRunning() && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED && !getPreferences(MODE_PRIVATE).getBoolean("asked_run_notification", false)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("asked_run_notification", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, RUN_NOTIFICATION_PERMISSION);
        }
    }

    private void changeRun(String action, String id) {
        if (!gpsRun.matches(id)) return;
        if (gpsRun.hasForegroundService()) {
            startService(GpsRunService.command(this, action, id));
        } else if (GpsRunService.FINISH.equals(action)) {
            gpsRun.finish();
        } else if (GpsRunService.DISCARD.equals(action)) {
            gpsRun.discard();
        }
    }

    private void pickBackup() {
        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        pick.addCategory(Intent.CATEGORY_OPENABLE);
        pick.setType("application/json");
        try { startActivityForResult(pick, IMPORT_BACKUP); }
        catch (ActivityNotFoundException e) { toast("ファイルアプリを開けません。"); }
    }

    private void pickBackupDestination(String json) {
        if (stagedExport != null) return;
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BACKUP_BYTES) { toast("バックアップのサイズが上限を超えています。"); return; }
        stagedExport = bytes;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        create.addCategory(Intent.CATEGORY_OPENABLE);
        create.setType("application/json");
        create.putExtra(Intent.EXTRA_TITLE, "rep-lift-" + LocalDate.now() + ".json");
        try { startActivityForResult(create, EXPORT_BACKUP); }
        catch (ActivityNotFoundException e) {
            stagedExport = null;
            toast("保存先を開けません。");
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == CAMERA_REP_COUNT) {
            String setKey = cameraSetKey;
            cameraSetKey = null;
            if (resultCode == RESULT_OK && data != null && setKey != null) {
                int count = data.getIntExtra(RepCameraActivity.EXTRA_COUNT, 0);
                long active = Math.max(0, data.getLongExtra(RepCameraActivity.EXTRA_ACTIVE_MILLISECONDS, 0));
                if (count >= 1 && count <= 9999) {
                    String id = UUID.randomUUID().toString();
                    String json = "{\"id\":" + JSONObject.quote(id) + ",\"setKey\":" + JSONObject.quote(setKey)
                            + ",\"count\":" + count + ",\"activeMilliseconds\":" + active + "}";
                    publishCameraResult(id, json);
                }
            }
            return;
        }
        if (requestCode == CAMERA_WORKOUT) {
            CameraWorkout workout = CameraWorkout.read(cameraWorkoutRequest);
            cameraWorkoutRequest = null;
            if (resultCode == RESULT_OK && data != null && workout != null) {
                var results = workout.readCounts(data.getStringExtra(RepCameraActivity.EXTRA_WORKOUT_COUNTS));
                if (!results.isEmpty()) {
                    try {
                        String id = UUID.randomUUID().toString();
                        String json = new JSONObject().put("id", id).put("sets", workout.describeResults(results))
                                .put("activeMilliseconds", Math.max(0,
                                        data.getLongExtra(RepCameraActivity.EXTRA_ACTIVE_MILLISECONDS, 0))).toString();
                        if (publishCameraResult(id, json)) {
                            getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE).edit().clear().apply();
                        }
                    } catch (org.json.JSONException failure) {
                        Log.w("RepLiftCamera", "Could not write camera set results", failure);
                    }
                }
            }
            return;
        }
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (requestCode == EXPORT_BACKUP) {
            byte[] bytes = stagedExport;
            stagedExport = null;
            if (uri != null && bytes != null) FILE_WORKER.execute(() -> writeBackup(uri, bytes));
        } else if (requestCode == IMPORT_BACKUP && uri != null) {
            FILE_WORKER.execute(() -> readBackup(uri));
        }
    }

    private void readBackup(Uri uri) {
        try (InputStream input = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("No input stream");
            byte[] block = new byte[8192];
            int read;
            while ((read = input.read(block)) != -1) {
                if (buffer.size() + read > MAX_BACKUP_BYTES) throw new IOException("Backup exceeds limit");
                buffer.write(block, 0, read);
            }
            Backup backup = new Backup("import-" + UUID.randomUUID() + ".json", buffer.toByteArray());
            runOnUiThread(() -> {
                if (webView == null) return;
                stagedImport.set(backup);
                evaluate("window.__repliftImportBackup?.('" + backup.path + "');");
            });
        } catch (IOException | SecurityException e) {
            runOnUiThread(() -> toast("バックアップファイルを読み込めませんでした。"));
        }
    }

    private void writeBackup(Uri uri, byte[] bytes) {
        try (OutputStream output = getContentResolver().openOutputStream(uri, "wt")) {
            if (output == null) throw new IOException("No output stream");
            output.write(bytes);
        } catch (IOException | SecurityException e) {
            runOnUiThread(() -> toast("バックアップを保存できませんでした。"));
            return;
        }
        runOnUiThread(() -> toast("バックアップを保存しました。"));
    }

    private void toast(String message) {
        if (!isDestroyed()) Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (webView != null) webView.saveState(state);
        state.putString("cameraSetKey", cameraSetKey);
        state.putString("cameraWorkoutRequest", cameraWorkoutRequest);
        super.onSaveInstanceState(state);
    }

    @Override protected void onResume() {
        super.onResume();
        running = true;
        if (webView != null) webView.onResume();
        if (cameraRepResult.get() != null) notifyCameraRepResult();
        startQueuedRun();
        runObserver.accept(gpsRun.snapshot());
        link.refresh();
    }

    @Override protected void onPause() {
        running = false;
        if (workoutCue != null) {
            workoutCue.release();
            workoutCue = null;
        }
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        gpsRun.removeObserver(runObserver);
        stagedImport.set(null);
        if (webView != null) {
            webView.removeJavascriptInterface(SCRIPT_BRIDGE);
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override public void onBackPressed() { handleBack(); }

    private void handleBack() {
        if (webView == null) { finish(); return; }
        webView.evaluateJavascript("window.__repliftCloseDialog?.() ?? false", closed -> {
            if (webView == null || "true".equals(closed)) return;
            if (webView.canGoBack()) webView.goBack();
            else finish();
        });
    }

    private record CameraRepResult(String id, String json) {}

    private static final class Backup {
        private final String path;
        private final byte[] bytes;

        private Backup(String path, byte[] bytes) {
            this.path = path;
            this.bytes = bytes;
        }
    }
}
