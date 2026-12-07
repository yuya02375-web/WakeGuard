package jp.replift.training;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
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
import java.util.List;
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
    private static final int REMINDER_PERMISSION = 7307;
    private static final String CAMERA_RESULT_ID = "cameraResultId";
    private static final String CAMERA_RESULT_JSON = "cameraResultJson";
    private static final String CAMERA_PENDING_ID = "cameraPendingId";
    private static final String CAMERA_PENDING_REQUEST = "cameraPendingRequest";
    private static final int MAX_BACKUP_BYTES = 20 * 1024 * 1024;
    private static final Pattern DOCUMENT_NAME = Pattern.compile("[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}");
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
    private FrameLayout windowRoot;
    private boolean running;
    private boolean requestingLocationPermission;
    private String queuedRunAction;
    private String queuedRunId;
    private String queuedRunOptions;
    private byte[] stagedExport;
    private String cameraSetKey;
    private String cameraWorkoutRequest;
    private String cameraWorkoutId;
    private ToneGenerator workoutCue;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) cameraSetKey = state.getString("cameraSetKey");
        SharedPreferences cameraPrefs = getPreferences(MODE_PRIVATE);
        String pendingCameraId = cameraPrefs.getString(CAMERA_PENDING_ID, null);
        if (state != null && pendingCameraId != null && pendingCameraId.equals(state.getString("cameraWorkoutId"))) {
            cameraWorkoutId = pendingCameraId;
            cameraWorkoutRequest = cameraPrefs.getString(CAMERA_PENDING_REQUEST, null);
        } else if (state != null && state.getString("cameraWorkoutId") == null) {
            // Adopt an Android-restored 2.0 camera activity that predates the durable request.
            cameraWorkoutRequest = state.getString("cameraWorkoutRequest");
        }
        String cameraResultId = cameraPrefs.getString(CAMERA_RESULT_ID, null);
        String cameraResultJson = cameraPrefs.getString(CAMERA_RESULT_JSON, null);
        if (cameraResultId != null && cameraResultJson != null) {
            cameraRepResult.set(new CameraRepResult(cameraResultId, cameraResultJson));
        }
        if (cameraWorkoutRequest == null && cameraRepResult.get() == null) recoverCameraWorkout();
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
        else if (WorkoutRestNotice.OPEN_REST.equals(getIntent().getAction())) webView.loadUrl(INDEX + "#" + WorkoutRestNotice.destination(getIntent()));
        else if (RepLiftHomeWidget.OPEN_WORKOUT.equals(getIntent().getAction())) webView.loadUrl(INDEX + "#home-workout");
        else if (RepLiftHomeWidget.OPEN_LAST_RUN.equals(getIntent().getAction())) webView.loadUrl(INDEX + "#last-run");
        else if (RepLiftHomeWidget.OPEN_TODAY.equals(getIntent().getAction())) webView.loadUrl(INDEX + "#today");
        else if (state == null || webView.restoreState(state) == null) webView.loadUrl(INDEX);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (GpsRunService.OPEN_RUN.equals(intent.getAction())) evaluate("window.__repliftOpenSurface?.('run');");
        else if (WorkoutRestNotice.OPEN_REST.equals(intent.getAction())) evaluate("window.__repliftOpenSurface?.(" +
                JSONObject.quote(WorkoutRestNotice.destination(intent)) + ");");
        else if (RepLiftHomeWidget.OPEN_WORKOUT.equals(intent.getAction())) evaluate("window.__repliftOpenSurface?.('home-workout');");
        else if (RepLiftHomeWidget.OPEN_TODAY.equals(intent.getAction())) evaluate("window.__repliftOpenSurface?.('today');");
        else if (RepLiftHomeWidget.OPEN_LAST_RUN.equals(intent.getAction())) evaluate("window.__repliftOpenSurface?.('last-run');");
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
        windowRoot = root;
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
        applyAppearance(RepLiftHomeWidget.appearance(this));
        root.requestApplyInsets();
    }

    private void applyAppearance(String appearance) {
        int nightMode = getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK;
        boolean dark = "dark".equals(appearance) || (!"light".equals(appearance)
                && nightMode == android.content.res.Configuration.UI_MODE_NIGHT_YES);
        int background = dark ? Color.rgb(32, 37, 38) : Color.rgb(248, 245, 236);
        if (windowRoot != null) windowRoot.setBackgroundColor(background);
        if (webView != null) webView.setBackgroundColor(background);
        if (Build.VERSION.SDK_INT >= 30) {
            int lightBars = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            android.view.WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) controller.setSystemBarsAppearance(dark ? 0 : lightBars, lightBars);
        } else {
            View decor = getWindow().getDecorView();
            int lightBars = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            decor.setSystemUiVisibility((decor.getSystemUiVisibility() & ~lightBars) | (dark ? 0 : lightBars));
        }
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
        @JavascriptInterface public void readWakeGuardStreakDays(int request, String start, String end) {
            link.readStreakDays(request, start, end, detail -> runOnUiThread(() ->
                    evaluate("window.__repliftWakeGuardStreakDays?.(" + detail + ");")));
        }
        @JavascriptInterface public void setWakeGuardLinked(boolean enabled, String dates) { link.change(enabled, dates); }
        @JavascriptInterface public void setWakeGuardLinkEnabled(boolean enabled) { link.change(enabled, null); }

        @JavascriptInterface public void syncWakeGuardActivityDay(String day, long revision, boolean present, boolean reward) {
            if (day == null || day.length() != 10) return;
            link.syncActivityDay(day, revision, present, reward, ack -> runOnUiThread(() ->
                    evaluate("window.__repliftWakeGuardActivityAck?.(" + ack + ");")));
        }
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
            if (setKey != null && setKey.length() <= 2048 && supportsCameraRepCount(exercise)
                    && !PoseRepCounter.countsSides(exercise)) {
                runOnUiThread(() -> startCameraRepCount(exercise, setKey, target, sounds));
            }
        }

        @JavascriptInterface public void openCameraWorkout(String request) {
            if (request == null || request.length() > CameraWorkout.MAX_JSON_SIZE
                    || !getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) return;
            runOnUiThread(() -> startCameraWorkout(request));
        }

        @JavascriptInterface public void openCameraPractice(String exercise, String appearance) {
            if (!supportsCameraRepCount(exercise)) return;
            runOnUiThread(() -> startCameraPractice(exercise, appearance));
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

        @JavascriptInterface public void playStrengthCue(boolean sound, boolean vibration) {
            runOnUiThread(() -> MainActivity.this.playStrengthCue(sound, vibration));
        }

        @JavascriptInterface public void setKeepWorkoutScreenAwake(boolean enabled) {
            runOnUiThread(() -> setTrainingScreenAwake(enabled && running));
        }

        @JavascriptInterface public void updateCameraFeedback(boolean vibration, boolean keepAwake) {
            getSharedPreferences("cameraFeedback", MODE_PRIVATE).edit()
                    .putBoolean("vibration", vibration).putBoolean("keepAwake", keepAwake).apply();
        }

        @JavascriptInterface public void switchGpsRunToIndoor(String id) {
            runOnUiThread(() -> changeRun(GpsRunService.INDOOR, id));
        }

        @JavascriptInterface public void updateWorkoutRest(String draftId, long until, int sets) {
            runOnUiThread(() -> WorkoutRestNotice.update(MainActivity.this, draftId, until, sets));
        }

        @JavascriptInterface public String getGpsRun() { return gpsRun.snapshot(); }

        @JavascriptInterface public void startGpsRun(int goalSeconds) {
            startConfiguredGpsRun("{\"goalSeconds\":" + goalSeconds + "}");
        }

        @JavascriptInterface public void startConfiguredGpsRun(String options) {
            if (options == null || options.length() > 4096) return;
            runOnUiThread(() -> requestRunStart(GpsRunService.START, null, options));
        }

        @JavascriptInterface public void startTimerRun(String options) {
            if (options == null || options.length() > 4096 || GpsRunSession.wantsGps(options)) return;
            runOnUiThread(() -> requestRunStart(GpsRunService.START, null, options));
        }

        @JavascriptInterface public void markGpsLap(String id) {
            runOnUiThread(() -> changeRun(GpsRunService.MARK_LAP, id));
        }

        @JavascriptInterface public String getFinishedRunRoute(String id) { return gpsRun.finishedRoute(id); }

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
            saveDocument("application/json", "rep-lift-" + LocalDate.now() + ".json", json);
        }

        @JavascriptInterface public void saveDocument(String mime, String name, String content) {
            if (mime == null || name == null || !DOCUMENT_NAME.matcher(name).matches()) return;
            String extension = switch (mime) {
                case "application/json" -> ".json";
                case "text/csv" -> ".csv";
                case "application/gpx+xml" -> ".gpx";
                default -> null;
            };
            if (extension == null || !name.endsWith(extension)) return;
            if (content == null || content.length() > MAX_BACKUP_BYTES) {
                runOnUiThread(() -> toast("ファイルのサイズが上限を超えています。"));
                return;
            }
            runOnUiThread(() -> pickDocumentDestination(mime, name, content));
        }

        @JavascriptInterface public void updateHomeSummary(String json) {
            runOnUiThread(() -> {
                if (RepLiftHomeWidget.save(MainActivity.this, json)) applyAppearance(RepLiftHomeWidget.appearance(MainActivity.this));
            });
        }

        @JavascriptInterface public void pinHomeWidget() {
            runOnUiThread(() -> {
                if (!RepLiftHomeWidget.pin(MainActivity.this)) toast("ホーム画面でウィジェットを追加できます。");
            });
        }

        @JavascriptInterface public void requestReminderPermissions() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REMINDER_PERMISSION);
                }
            });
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
        recoverCameraWorkout();
        if (!canOpenCameraWorkout()) return;
        String id = UUID.randomUUID().toString();
        boolean persisted = getPreferences(MODE_PRIVATE).edit().putString(CAMERA_PENDING_ID, id)
                .putString(CAMERA_PENDING_REQUEST, request).commit();
        if (!persisted) {
            toast("端末に記録を準備できませんでした。回数を手入力できます。");
            return;
        }
        Intent camera = new Intent(this, RepCameraActivity.class)
                .putExtra(RepCameraActivity.EXTRA_WORKOUT, request)
                .putExtra(RepCameraActivity.EXTRA_WORKOUT_ID, id);
        cameraWorkoutRequest = request;
        cameraWorkoutId = id;
        try {
            startActivityForResult(camera, CAMERA_WORKOUT);
        } catch (ActivityNotFoundException | SecurityException failure) {
            cameraWorkoutRequest = null;
            cameraWorkoutId = null;
            finishCameraWorkout(null, id, null);
            toast("カメラを開けません。回数を入力できます。");
        }
    }

    private void startCameraPractice(String exercise, String appearance) {
        if (!canOpenCameraWorkout()) return;
        Intent camera = new Intent(this, RepCameraActivity.class)
                .putExtra(RepCameraActivity.EXTRA_EXERCISE, exercise)
                .putExtra(RepCameraActivity.EXTRA_PRACTICE, true)
                .putExtra(RepCameraActivity.EXTRA_APPEARANCE,
                        "light".equals(appearance) || "dark".equals(appearance) ? appearance : "system");
        try {
            startActivity(camera);
        } catch (ActivityNotFoundException | SecurityException failure) {
            toast("カメラを開けません。");
        }
    }

    private void recoverCameraWorkout() {
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        String id = prefs.getString(CAMERA_PENDING_ID, null);
        if (id == null) return;
        finishCameraWorkout(CameraWorkout.read(prefs.getString(CAMERA_PENDING_REQUEST, null)), id, null);
    }

    private void finishCameraWorkout(CameraWorkout workout, String pendingId, Intent data) {
        SharedPreferences prefs = getPreferences(MODE_PRIVATE);
        SharedPreferences checkpoint = getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE);
        SharedPreferences.Editor resultEditor = prefs.edit().remove(CAMERA_PENDING_ID).remove(CAMERA_PENDING_REQUEST);
        try {
            if (workout != null) {
                List<CameraWorkout.Tally> results = data == null ? Collections.emptyList()
                        : workout.readCounts(data.getStringExtra(RepCameraActivity.EXTRA_WORKOUT_COUNTS));
                CameraWorkout.Tally partial = data == null ? null : workout.readPartial(results.size(),
                        data.getStringExtra(RepCameraActivity.EXTRA_WORKOUT_PARTIAL));
                long active = data == null ? 0 : Math.max(0,
                        data.getLongExtra(RepCameraActivity.EXTRA_ACTIVE_MILLISECONDS, 0));
                if (results.isEmpty() && partial == null) {
                    CameraWorkout.Checkpoint saved = workout.readCheckpoint(pendingId,
                            checkpoint.getString(CameraWorkout.CHECKPOINT_STATE, null));
                    if (saved != null) {
                        results = saved.completed();
                        partial = saved.partial();
                        active = saved.activeMillis();
                    }
                }
                if (!results.isEmpty() || partial != null && partial.count() > 0) {
                    String id = pendingId != null ? pendingId : UUID.randomUUID().toString();
                    JSONObject description = new JSONObject().put("id", id)
                            .put("sets", workout.describeResults(results)).put("activeMilliseconds", active);
                    if (partial != null && partial.count() > 0) {
                        description.put("partial", workout.describeTally(results.size(), partial));
                    }
                    String json = description.toString();
                    if (resultEditor.putString(CAMERA_RESULT_ID, id).putString(CAMERA_RESULT_JSON, json).commit()) {
                        checkpoint.edit().clear().apply();
                        cameraRepResult.set(new CameraRepResult(id, json));
                        notifyCameraRepResult();
                    } else {
                        toast("カメラの途中記録を保存できませんでした。");
                    }
                    return;
                }
            }
            if (resultEditor.commit() && pendingId != null) checkpoint.edit().remove(CameraWorkout.CHECKPOINT_STATE).apply();
        } catch (org.json.JSONException failure) {
            Log.w("RepLiftCamera", "Could not write camera set results", failure);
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

    private void playStrengthCue(boolean sound, boolean vibration) {
        if (!running) return;
        NotificationManager notifications = getSystemService(NotificationManager.class);
        if (notifications != null && notifications.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL) return;
        AudioManager audio = getSystemService(AudioManager.class);
        int ringer = audio == null ? AudioManager.RINGER_MODE_NORMAL : audio.getRingerMode();
        if (sound && ringer == AudioManager.RINGER_MODE_NORMAL) playRestCue();
        if (!vibration || ringer == AudioManager.RINGER_MODE_SILENT) return;
        try {
            VibratorManager manager = Build.VERSION.SDK_INT >= 31 ? getSystemService(VibratorManager.class) : null;
            Vibrator device = manager == null ? getSystemService(Vibrator.class) : manager.getDefaultVibrator();
            if (device != null && device.hasVibrator()) device.vibrate(VibrationEffect.createOneShot(55, VibrationEffect.DEFAULT_AMPLITUDE));
        } catch (RuntimeException failure) {
            Log.w("RepLiftRest", "Could not vibrate for rest cue", failure);
        }
    }

    private void setTrainingScreenAwake(boolean awake) {
        if (awake) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        boolean needsGps = GpsRunService.START.equals(action) ? GpsRunSession.wantsGps(options) : gpsRun.tracksGps();
        if (needsGps && !GpsRunService.hasPreciseLocation(this)) {
            requestingLocationPermission = true;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, GPS_PERMISSION);
        } else startQueuedRun();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REMINDER_PERMISSION) {
            evaluate("window.__repliftRefreshRestNotice?.();");
            return;
        }
        if (requestCode != GPS_PERMISSION) return;
        requestingLocationPermission = false;
        if (GpsRunService.hasPreciseLocation(this)) startQueuedRun();
        else if (GpsRunService.RESUME.equals(queuedRunAction) && gpsRun.isPaused() && gpsRun.matches(queuedRunId)) {
            gpsRun.switchToTimer("denied");
            startQueuedRun();
        }
        else {
            String deniedOptions = queuedRunOptions;
            queuedRunAction = null;
            queuedRunId = null;
            queuedRunOptions = null;
            gpsRun.reportStartFailure("denied", deniedOptions);
        }
    }

    private void startQueuedRun() {
        if (!running || requestingLocationPermission || queuedRunAction == null) return;
        String options = queuedRunOptions;
        Intent command = GpsRunService.START.equals(queuedRunAction)
                ? GpsRunService.startCommand(this, options)
                : GpsRunService.command(this, queuedRunAction, queuedRunId);
        queuedRunAction = null;
        queuedRunId = null;
        queuedRunOptions = null;
        try {
            if (gpsRun.hasForegroundService()) startService(command);
            else startForegroundService(command);
        } catch (IllegalStateException | SecurityException failure) {
            Log.w("RepLiftRun", "Could not launch the GPS foreground service", failure);
            gpsRun.reportStartFailure("unavailable", options);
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
        } else if (GpsRunService.INDOOR.equals(action)) {
            gpsRun.switchToIndoor();
        }
    }

    private void pickBackup() {
        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        pick.addCategory(Intent.CATEGORY_OPENABLE);
        pick.setType("application/json");
        try { startActivityForResult(pick, IMPORT_BACKUP); }
        catch (ActivityNotFoundException e) { toast("ファイルアプリを開けません。"); }
    }

    private void pickDocumentDestination(String mime, String name, String content) {
        if (stagedExport != null) return;
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BACKUP_BYTES) { toast("ファイルのサイズが上限を超えています。"); return; }
        stagedExport = bytes;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        create.addCategory(Intent.CATEGORY_OPENABLE);
        create.setType(mime);
        create.putExtra(Intent.EXTRA_TITLE, name);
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
            String id = cameraWorkoutId;
            cameraWorkoutId = null;
            finishCameraWorkout(workout, id, resultCode == RESULT_OK ? data : null);
            return;
        }
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (requestCode == EXPORT_BACKUP) {
            byte[] bytes = stagedExport;
            stagedExport = null;
            if (uri != null && bytes != null) FILE_WORKER.execute(() -> writeDocument(uri, bytes));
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

    private void writeDocument(Uri uri, byte[] bytes) {
        try (OutputStream output = getContentResolver().openOutputStream(uri, "wt")) {
            if (output == null) throw new IOException("No output stream");
            output.write(bytes);
        } catch (IOException | SecurityException e) {
            runOnUiThread(() -> toast("ファイルを保存できませんでした。"));
            return;
        }
        runOnUiThread(() -> toast("ファイルを保存しました。"));
    }

    private void toast(String message) {
        if (!isDestroyed()) Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (webView != null) webView.saveState(state);
        state.putString("cameraSetKey", cameraSetKey);
        state.putString("cameraWorkoutRequest", cameraWorkoutRequest);
        state.putString("cameraWorkoutId", cameraWorkoutId);
        super.onSaveInstanceState(state);
    }

    @Override protected void onResume() {
        super.onResume();
        running = true;
        if (webView != null) webView.onResume();
        evaluate("window.__repliftSyncTrainingScreenWake?.();");
        if (cameraRepResult.get() != null) notifyCameraRepResult();
        startQueuedRun();
        runObserver.accept(gpsRun.snapshot());
        link.refresh();
    }

    @Override protected void onPause() {
        running = false;
        setTrainingScreenAwake(false);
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
