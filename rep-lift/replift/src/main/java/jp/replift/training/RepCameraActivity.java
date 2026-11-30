package jp.replift.training;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.PointF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.media.AudioManager;
import android.media.Image;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.util.Size;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.OptIn;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.CameraState;
import androidx.camera.core.ExperimentalGetImage;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.core.UseCaseGroup;
import androidx.camera.core.ViewPort;
import androidx.camera.core.resolutionselector.ResolutionSelector;
import androidx.camera.core.resolutionselector.ResolutionStrategy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.Observer;

import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.pose.Pose;
import com.google.mlkit.vision.pose.PoseDetection;
import com.google.mlkit.vision.pose.PoseDetector;
import com.google.mlkit.vision.pose.PoseLandmark;
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutionException;

public final class RepCameraActivity extends ComponentActivity {
    public static final String EXTRA_EXERCISE = "jp.replift.training.CAMERA_EXERCISE";
    public static final String EXTRA_TARGET = "jp.replift.training.CAMERA_TARGET";
    public static final String EXTRA_SOUNDS = "jp.replift.training.CAMERA_SOUNDS";
    public static final String EXTRA_COUNT = "jp.replift.training.CAMERA_COUNT";
    public static final String EXTRA_ACTIVE_MILLISECONDS = "jp.replift.training.CAMERA_ACTIVE_MILLISECONDS";
    public static final String EXTRA_WORKOUT = "jp.replift.training.CAMERA_WORKOUT";
    public static final String EXTRA_WORKOUT_COUNTS = "jp.replift.training.CAMERA_WORKOUT_COUNTS";

    private static final String TAG = "RepCamera";
    private static final int CAMERA_PERMISSION = 7401;
    private static final int CAMERA_TIMEOUT_MILLIS = 12_000;
    private static final int BACKGROUND = 0xff171716;
    private static final int PANEL = 0xff292826;
    private static final int BORDER = 0xff4a4640;
    private static final int TEXT = 0xfffff4ec;
    private static final int MUTED = 0xffd8bdbd;
    private static final int ACCENT = 0xffff8c62;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final CameraStillness stillness = new CameraStillness();
    private final Runnable restTick = this::updateRest;
    private final ArrayList<Integer> completed = new ArrayList<>();
    private CameraWorkout workout;
    private long restUntil;
    private String exercise;
    private PoseRepCounter counter;
    private PoseRepCounter.StartGate startGate;
    private ToneGenerator tones;
    private PreviewView previewView;
    private TextView countView;
    private TextView titleView;
    private TextView exerciseView;
    private TextView suffixView;
    private TextView targetView;
    private TextView instructions;
    private TextView status;
    private Button retry;
    private Button swap;
    private Button manual;
    private Button confirm;
    private ProcessCameraProvider provider;
    private Preview previewUseCase;
    private ImageAnalysis imageAnalysis;
    private CameraAnalyzer analyzer;
    private LiveData<CameraState> cameraState;
    private Observer<CameraState> cameraStateObserver;
    private Runnable cameraTimeout;
    private boolean resumed;
    private boolean permissionRequested;
    private boolean starting;
    private boolean useFront = true;
    private int cameraGeneration;
    private int count;
    private int target;
    private boolean sounds;
    private int statusResource;
    private int shownCountdown;
    private long activeMillis;
    private long cameraActiveSince = -1;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        workout = CameraWorkout.read(getIntent().getStringExtra(EXTRA_WORKOUT));
        boolean checkpointIsNewer = false;
        if (workout == null) {
            exercise = getIntent().getStringExtra(EXTRA_EXERCISE);
            if (!PoseRepCounter.supports(exercise)) {
                finish();
                return;
            }
            target = Math.max(0, Math.min(9_999, getIntent().getIntExtra(EXTRA_TARGET, 0)));
            sounds = getIntent().getBooleanExtra(EXTRA_SOUNDS, false);
        } else {
            checkpointIsNewer = restoreWorkout(state);
            if (completed.size() == workout.sets.size()) {
                finishWorkout();
                return;
            }
            selectPlannedSet();
            sounds = workout.sounds;
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                @Override public void handleOnBackPressed() { finishWorkout(); }
            });
        }
        if (state != null) {
            if (!checkpointIsNewer) {
                count = state.getInt("count");
                activeMillis = state.getLong("activeMillis");
            }
            permissionRequested = state.getBoolean("permissionRequested");
            useFront = state.getBoolean("useFront", true);
        }
        counter = new PoseRepCounter(exercise, count,
                state == null || checkpointIsNewer ? 0 : state.getInt("plankMillis"));
        startGate = new PoseRepCounter.StartGate(state != null && !checkpointIsNewer && state.getBoolean("started"));
        showScreen();
    }

    private boolean restoreWorkout(Bundle state) {
        SharedPreferences checkpoint = getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE);
        List<Integer> saved = workout.signature.equals(checkpoint.getString("plan", ""))
                ? workout.readCounts(checkpoint.getString("counts", null)) : Collections.emptyList();
        List<Integer> restored = workout.readCounts(state == null ? null : state.getString("completed"));
        if (saved.size() > restored.size()) {
            completed.addAll(saved);
            activeMillis = checkpoint.getLong("activeMillis", 0);
            long nextStart = checkpoint.getLong("restUntil", 0);
            if (nextStart > 0 && nextStart <= SystemClock.elapsedRealtime() + 300_000L) restUntil = nextStart;
            return true;
        }
        completed.addAll(restored);
        if (state != null) restUntil = state.getLong("restUntil");
        return false;
    }

    private void selectPlannedSet() {
        CameraWorkout.SetPlan set = workout.sets.get(completed.size());
        exercise = set.exercise();
        target = set.target();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putInt("count", count);
        state.putLong("activeMillis", measuredActiveMillis());
        state.putBoolean("permissionRequested", permissionRequested);
        state.putBoolean("useFront", useFront);
        if (counter != null) state.putInt("plankMillis", counter.plankRemainderMillis());
        if (startGate != null) state.putBoolean("started", startGate.hasStarted());
        if (workout != null) {
            state.putString("completed", new JSONArray(completed).toString());
            state.putLong("restUntil", restUntil);
        }
    }

    @Override protected void onResume() {
        super.onResume();
        if (counter == null || isFinishing()) return;
        resumed = true;
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
            showStatus(R.string.rep_camera_unavailable);
        } else if (hasCameraPermission()) {
            startCamera();
        } else if (permissionRequested) {
            showPermissionOption();
        } else {
            requestCameraPermission();
        }
        if (restUntil > 0) updateRest();
    }

    @Override protected void onPause() {
        resumed = false;
        main.removeCallbacks(restTick);
        if (counter != null) stopCamera();
        if (tones != null) {
            tones.release();
            tones = null;
        }
        super.onPause();
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request != CAMERA_PERMISSION || isFinishing()) return;
        if (hasCameraPermission()) {
            startCamera();
        } else {
            showPermissionOption();
        }
    }

    private boolean hasCameraPermission() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestCameraPermission() {
        permissionRequested = true;
        showStatus(R.string.rep_camera_preparing);
        retry.setVisibility(View.GONE);
        requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION);
    }

    private void showPermissionOption() {
        showStatus(R.string.rep_camera_denied);
        retry.setText(R.string.rep_camera_allow);
        retry.setVisibility(View.VISIBLE);
        swap.setVisibility(View.GONE);
    }

    private void useRetryButton() {
        if (hasCameraPermission()) {
            startCamera();
        } else if (shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) {
            requestCameraPermission();
        } else {
            Intent settings = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null));
            startActivity(settings);
        }
    }

    private void startCamera() {
        if (!resumed || isFinishing() || starting || analyzer != null || !hasCameraPermission()) return;
        starting = true;
        int generation = ++cameraGeneration;
        showStatus(R.string.rep_camera_preparing);
        retry.setVisibility(View.GONE);
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            if (generation != cameraGeneration) return;
            try {
                provider = future.get();
                previewView.post(() -> bindCamera(generation));
            } catch (ExecutionException failure) {
                Log.w(TAG, "Could not initialize the camera provider", failure);
                showCameraFailure(generation);
            } catch (InterruptedException failure) {
                Thread.currentThread().interrupt();
                showCameraFailure(generation);
            }
        }, getMainExecutor());
        cameraTimeout = () -> showCameraFailure(generation);
        main.postDelayed(cameraTimeout, CAMERA_TIMEOUT_MILLIS);
    }

    private void bindCamera(int generation) {
        if (!resumed || generation != cameraGeneration || isFinishing()) return;
        try {
            boolean front = provider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA);
            boolean rear = provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA);
            if (!front && !rear) {
                showCameraFailure(generation);
                return;
            }
            useFront = front && (useFront || !rear);
            swap.setVisibility(front && rear ? View.VISIBLE : View.GONE);
            swap.setText(useFront ? R.string.rep_camera_rear : R.string.rep_camera_front);
            CameraSelector lens = useFront ? CameraSelector.DEFAULT_FRONT_CAMERA : CameraSelector.DEFAULT_BACK_CAMERA;
            int rotation = previewView.getDisplay().getRotation();
            previewUseCase = new Preview.Builder().setTargetRotation(rotation).build();
            previewUseCase.setSurfaceProvider(previewView.getSurfaceProvider());
            ResolutionSelector resolution = new ResolutionSelector.Builder()
                    .setResolutionStrategy(new ResolutionStrategy(new Size(640, 480),
                            ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
                    .build();
            imageAnalysis = new ImageAnalysis.Builder()
                    .setTargetRotation(rotation)
                    .setResolutionSelector(resolution)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build();
            analyzer = new CameraAnalyzer(generation);
            imageAnalysis.setAnalyzer(getMainExecutor(), analyzer);
            UseCaseGroup.Builder group = new UseCaseGroup.Builder()
                    .addUseCase(previewUseCase).addUseCase(imageAnalysis);
            ViewPort viewport = previewView.getViewPort();
            if (viewport != null) group.setViewPort(viewport);
            Camera camera = provider.bindToLifecycle(this, lens, group.build());
            cameraState = camera.getCameraInfo().getCameraState();
            cameraStateObserver = state -> {
                if (state.getType() == CameraState.Type.CLOSED && state.getError() != null) {
                    showCameraFailure(generation);
                }
            };
            cameraState.observe(this, cameraStateObserver);
            starting = false;
        } catch (Exception failure) {
            Log.w(TAG, "Could not bind the camera or start the pose model", failure);
            showCameraFailure(generation);
        }
    }

    private void stopCamera() {
        cameraGeneration++;
        starting = false;
        cancelCameraTimeout();
        activeMillis = measuredActiveMillis();
        cameraActiveSince = -1;
        if (cameraState != null) cameraState.removeObserver(cameraStateObserver);
        cameraState = null;
        cameraStateObserver = null;
        if (imageAnalysis != null) imageAnalysis.clearAnalyzer();
        if (analyzer != null) analyzer.stop();
        if (provider != null && imageAnalysis != null && previewUseCase != null) {
            provider.unbind(imageAnalysis, previewUseCase);
        }
        analyzer = null;
        imageAnalysis = null;
        previewUseCase = null;
        counter.resetTracking();
        startGate.suspend();
        stillness.reset();
    }

    private void cancelCameraTimeout() {
        if (cameraTimeout != null) main.removeCallbacks(cameraTimeout);
        cameraTimeout = null;
    }

    private void showCameraFailure(int generation) {
        if (!resumed || generation != cameraGeneration) return;
        stopCamera();
        showStatus(R.string.rep_camera_unavailable);
        retry.setText(R.string.rep_camera_retry);
        retry.setVisibility(View.VISIBLE);
    }

    private long measuredActiveMillis() {
        return cameraActiveSince < 0 ? activeMillis
                : activeMillis + SystemClock.elapsedRealtime() - cameraActiveSince;
    }

    private void returnCount() {
        if (count <= 0) return;
        setResult(RESULT_OK, new Intent()
                .putExtra(EXTRA_COUNT, count)
                .putExtra(EXTRA_ACTIVE_MILLISECONDS, measuredActiveMillis()));
        finish();
    }

    private void finishWorkout() {
        if (!completed.isEmpty()) {
            setResult(RESULT_OK, new Intent()
                    .putExtra(EXTRA_WORKOUT_COUNTS, new JSONArray(completed).toString())
                    .putExtra(EXTRA_ACTIVE_MILLISECONDS, measuredActiveMillis()));
        }
        finish();
    }

    private void confirmSet() {
        if (workout == null) {
            returnCount();
        } else if (restUntil > 0) {
            endRest();
        } else if (count > 0) {
            commitWorkoutSet();
        }
    }

    private void commitWorkoutSet() {
        int rest = workout.sets.get(completed.size()).restSeconds();
        completed.add(count);
        boolean more = completed.size() < workout.sets.size();
        restUntil = more && rest > 0 ? SystemClock.elapsedRealtime() + rest * 1000L : 0;
        getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE).edit()
                .putString("plan", workout.signature).putString("counts", new JSONArray(completed).toString())
                .putLong("activeMillis", measuredActiveMillis()).putLong("restUntil", restUntil).commit();
        if (!more) {
            finishWorkout();
            return;
        }
        selectPlannedSet();
        count = 0;
        counter = new PoseRepCounter(exercise);
        startGate = new PoseRepCounter.StartGate(false);
        stillness.reset();
        if (analyzer != null) analyzer.nextSet();
        updateSetDetails();
        if (restUntil > 0) updateRest();
        else showStatus(R.string.rep_camera_framing);
    }

    private void updateRest() {
        main.removeCallbacks(restTick);
        if (!resumed || isFinishing() || restUntil == 0) return;
        long remaining = restUntil - SystemClock.elapsedRealtime();
        if (remaining <= 0) {
            endRest();
            return;
        }
        if (hasCameraPermission()) showTimedStatus(R.string.rep_camera_rest, (int) ((remaining + 999) / 1000));
        main.postDelayed(restTick, Math.min(250, remaining));
    }

    private void endRest() {
        main.removeCallbacks(restTick);
        restUntil = 0;
        getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE).edit().putLong("restUntil", 0).apply();
        showCount();
        if (hasCameraPermission()) showStatus(R.string.rep_camera_framing);
        playTone(ToneGenerator.TONE_PROP_BEEP, 175, false);
    }

    private void applyPose(long elapsedMillis, Pose pose) {
        if (isFinishing() || restUntil > 0) return;
        PoseRepCounter.Side left = side(pose, true);
        PoseRepCounter.Side right = side(pose, false);
        PoseRepCounter.Update update = counter.update(elapsedMillis, left, right, startGate.isCounting());
        boolean hadStarted = startGate.hasStarted();
        int countdown = startGate.observe(elapsedMillis, update);
        if (analyzer != null) analyzer.describePose(elapsedMillis, update);
        if (!hadStarted && startGate.hasStarted()) playTone(ToneGenerator.TONE_PROP_BEEP, 180, false);
        boolean added = count != update.count;
        if (added) {
            if (count < target && update.count >= target) {
                playTone(ToneGenerator.TONE_PROP_ACK, 250, workout != null && workout.handsFree);
            }
            count = update.count;
            showCount();
        }
        if (workout != null && workout.handsFree && count >= target && startGate.hasStarted()) {
            PoseRepCounter.Side steady = counter.measuresTime() && !update.atStart ? null : counter.stillnessSide(left, right);
            int hold = stillness.observe(elapsedMillis, steady, added && !counter.measuresTime());
            if (hold == 0) {
                commitWorkoutSet();
                return;
            }
            if (hold > 0) {
                showTimedStatus(R.string.rep_camera_hold, hold);
                return;
            }
        }
        if (countdown == 0) {
            showStatus(R.string.rep_camera_counting);
        } else if (countdown > 0) {
            showCountdown(countdown);
        } else if (update.tracking) {
            showStatus(hadStarted ? R.string.rep_camera_reacquire : R.string.rep_camera_ready_pose);
        } else {
            showStatus(R.string.rep_camera_framing);
        }
    }

    private void playTone(int tone, int duration, boolean required) {
        if ((!sounds && !required) || !resumed) return;
        try {
            if (tones == null) tones = new ToneGenerator(AudioManager.STREAM_MUSIC, 65);
            tones.startTone(tone, duration);
        } catch (RuntimeException failure) {
            Log.w(TAG, "Could not play camera cue", failure);
        }
    }

    private static PoseRepCounter.Side side(Pose pose, boolean left) {
        if (pose == null) return null;
        return new PoseRepCounter.Side(
                point(pose, left ? PoseLandmark.LEFT_SHOULDER : PoseLandmark.RIGHT_SHOULDER),
                point(pose, left ? PoseLandmark.LEFT_ELBOW : PoseLandmark.RIGHT_ELBOW),
                point(pose, left ? PoseLandmark.LEFT_WRIST : PoseLandmark.RIGHT_WRIST),
                point(pose, left ? PoseLandmark.LEFT_HIP : PoseLandmark.RIGHT_HIP),
                point(pose, left ? PoseLandmark.LEFT_KNEE : PoseLandmark.RIGHT_KNEE),
                point(pose, left ? PoseLandmark.LEFT_ANKLE : PoseLandmark.RIGHT_ANKLE));
    }

    private static PoseRepCounter.Point point(Pose pose, int type) {
        PoseLandmark landmark = pose.getPoseLandmark(type);
        if (landmark == null) return null;
        PointF point = landmark.getPosition();
        return new PoseRepCounter.Point(point.x, point.y, landmark.getInFrameLikelihood());
    }

    private final class CameraAnalyzer implements ImageAnalysis.Analyzer {
        private PoseDetector detector;
        private final int generation;
        private final PoseDiagnostics diagnostics = Log.isLoggable(TAG, Log.DEBUG) ? new PoseDiagnostics() : null;
        private boolean processing;
        private boolean stopped;
        private int consecutiveErrors;
        private int setGeneration;

        CameraAnalyzer(int generation) {
            this.generation = generation;
        }

        @OptIn(markerClass = ExperimentalGetImage.class)
        @Override public void analyze(ImageProxy proxy) {
            Image image = proxy.getImage();
            if (stopped || processing || image == null) {
                proxy.close();
                return;
            }
            if (restUntil > 0) {
                cancelCameraTimeout();
                proxy.close();
                return;
            }
            long elapsedMillis = SystemClock.elapsedRealtime();
            int frameSet = setGeneration;
            processing = true;
            try {
                if (detector == null) {
                    detector = PoseDetection.getClient(new PoseDetectorOptions.Builder()
                            .setDetectorMode(PoseDetectorOptions.STREAM_MODE).build());
                    if (diagnostics != null) Log.d(TAG, "Pose detector opened for set " + (completed.size() + 1));
                }
                InputImage input = InputImage.fromMediaImage(image, proxy.getImageInfo().getRotationDegrees());
                detector.process(input).addOnCompleteListener(getMainExecutor(), task -> {
                    try {
                        if (!stopped && frameSet == setGeneration) {
                            if (task.isSuccessful()) {
                                consecutiveErrors = 0;
                                cancelCameraTimeout();
                                if (cameraActiveSince < 0) cameraActiveSince = elapsedMillis;
                                applyPose(elapsedMillis, task.getResult());
                            } else {
                                failedFrame(elapsedMillis);
                            }
                        }
                    } finally {
                        finishFrame(proxy, frameSet);
                    }
                });
            } catch (RuntimeException failure) {
                try {
                    failedFrame(elapsedMillis);
                } finally {
                    finishFrame(proxy, frameSet);
                }
            }
        }

        private void failedFrame(long elapsedMillis) {
            if (!stopped) {
                applyPose(elapsedMillis, null);
                if (++consecutiveErrors >= 3) showCameraFailure(generation);
            }
        }

        private void finishFrame(ImageProxy proxy, int frameSet) {
            proxy.close();
            processing = false;
            if (stopped || frameSet != setGeneration) closeDetector();
        }

        void nextSet() {
            setGeneration++;
            consecutiveErrors = 0;
            if (diagnostics != null) diagnostics.reset();
            // Let the current task finish before closing its client. The next
            // analyzed frame will start a fresh streaming detector after rest.
            if (!processing) closeDetector();
        }

        void describePose(long frameTime, PoseRepCounter.Update update) {
            if (diagnostics != null) diagnostics.record(frameTime, update);
        }

        private void closeDetector() {
            if (detector != null) {
                detector.close();
                detector = null;
            }
        }

        void stop() {
            stopped = true;
            if (!processing) closeDetector();
        }
    }

    private final class PoseDiagnostics {
        private final int[] poses = new int[PoseRepCounter.Position.values().length];
        private long windowStart;
        private long lastFrame;
        private long largestGap;
        private long longestAnalysis;
        private int armedFrames;
        private int alternateTurns;

        void record(long now, PoseRepCounter.Update update) {
            if (windowStart == 0) windowStart = now;
            if (lastFrame != 0) largestGap = Math.max(largestGap, now - lastFrame);
            lastFrame = now;
            longestAnalysis = Math.max(longestAnalysis, SystemClock.elapsedRealtime() - now);
            poses[update.position.ordinal()]++;
            if (startGate.isCounting()) armedFrames++;
            if (update.alternativeTurn) alternateTurns++;
            if (now - windowStart < 2000) return;
            Log.d(TAG, "Set " + (completed.size() + 1) + " start=" + poses[PoseRepCounter.Position.START.ordinal()]
                    + " nearStart=" + poses[PoseRepCounter.Position.NEAR_START.ordinal()]
                    + " middle=" + poses[PoseRepCounter.Position.MIDDLE.ordinal()]
                    + " turn=" + poses[PoseRepCounter.Position.TURN.ordinal()]
                    + " unsuitable=" + poses[PoseRepCounter.Position.UNSUITABLE.ordinal()]
                    + " alternateTurn=" + alternateTurns + " armed=" + armedFrames
                    + " phase=" + counter.phaseName() + " count=" + update.count
                    + " maxFrameGapMs=" + largestGap + " maxAnalysisMs=" + longestAnalysis);
            reset();
            lastFrame = now;
        }

        void reset() {
            Arrays.fill(poses, 0);
            windowStart = lastFrame = largestGap = longestAnalysis = 0;
            armedFrames = alternateTurns = 0;
        }
    }

    private void showScreen() {
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        window.setStatusBarContrastEnforced(false);
        window.setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
        } else {
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        LinearLayout root = column();
        root.setBackgroundColor(BACKGROUND);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets space = Build.VERSION.SDK_INT >= 30 ? insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout()) : insets.getSystemWindowInsets();
            view.setPadding(dp(16) + space.left, dp(10) + space.top,
                    dp(16) + space.right, dp(12) + space.bottom);
            return WindowInsets.CONSUMED;
        });
        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout titles = column();
        titleView = text(0, 13, MUTED, false);
        exerciseView = text(0, 24, TEXT, true);
        titles.addView(titleView);
        titles.addView(exerciseView);
        header.addView(titles, new LinearLayout.LayoutParams(0, -2, 1));
        swap = button(R.string.rep_camera_rear, false);
        swap.setVisibility(View.GONE);
        swap.setOnClickListener(view -> {
            useFront = !useFront;
            stopCamera();
            startCamera();
        });
        header.addView(swap, new LinearLayout.LayoutParams(-2, -2));
        root.addView(header, new LinearLayout.LayoutParams(-1, -2));

        boolean landscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(landscape ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        LinearLayout.LayoutParams body = new LinearLayout.LayoutParams(-1, 0, 1);
        body.topMargin = dp(10);
        root.addView(content, body);
        FrameLayout preview = createPreview();
        content.addView(preview, landscape ? new LinearLayout.LayoutParams(0, -1, 1) :
                new LinearLayout.LayoutParams(-1, 0, 1));
        View controls = createControls();
        if (landscape) {
            ScrollView scroll = new ScrollView(this);
            scroll.addView(controls);
            controls = scroll;
        }
        LinearLayout.LayoutParams controlsSize = landscape ? new LinearLayout.LayoutParams(0, -1, 1) :
                new LinearLayout.LayoutParams(-1, -2);
        controlsSize.topMargin = landscape ? 0 : dp(12);
        controlsSize.setMarginStart(landscape ? dp(14) : 0);
        content.addView(controls, controlsSize);
        setContentView(root);
        updateSetDetails();
        showStatus(R.string.rep_camera_preparing);
    }

    private FrameLayout createPreview() {
        FrameLayout frame = new FrameLayout(this);
        frame.setBackground(shape(0xff10090d, BORDER, 16));
        frame.setClipToOutline(true);
        previewView = new PreviewView(this);
        previewView.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        previewView.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        previewView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        frame.addView(previewView, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout readout = new LinearLayout(this);
        readout.setGravity(Gravity.CENTER_VERTICAL);
        readout.setPadding(dp(10), dp(2), dp(10), dp(2));
        readout.setBackground(shape(0xe6171716, BORDER, 8));
        countView = text(0, 52, ACCENT, true);
        countView.setIncludeFontPadding(false);
        readout.addView(countView);
        suffixView = text(0, 15, TEXT, true);
        suffixView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        suffixView.setPaddingRelative(dp(4), 0, 0, 0);
        readout.addView(suffixView);
        targetView = text(0, 15, MUTED, true);
        targetView.setPaddingRelative(dp(10), 0, 0, 0);
        readout.addView(targetView);
        countView.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        FrameLayout.LayoutParams badge = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.START);
        badge.topMargin = dp(12);
        badge.setMarginStart(dp(12));
        frame.addView(readout, badge);
        return frame;
    }

    private LinearLayout createControls() {
        LinearLayout controls = column();
        status = text(0, 17, ACCENT, true);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        controls.addView(status, new LinearLayout.LayoutParams(-1, -2));
        instructions = text(0, 14, TEXT, false);
        instructions.setPadding(0, dp(3), 0, dp(6));
        controls.addView(instructions, new LinearLayout.LayoutParams(-1, -2));
        controls.addView(text(R.string.rep_camera_local, 12, MUTED, false));
        retry = button(R.string.rep_camera_retry, false);
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(view -> useRetryButton());
        LinearLayout.LayoutParams retrySize = new LinearLayout.LayoutParams(-2, -2);
        retrySize.topMargin = dp(6);
        controls.addView(retry, retrySize);
        LinearLayout footer = new LinearLayout(this);
        manual = button(R.string.rep_camera_manual, false);
        manual.setOnClickListener(view -> {
            if (workout == null) finish();
            else finishWorkout();
        });
        footer.addView(manual, new LinearLayout.LayoutParams(0, -2, 1));
        confirm = button(R.string.rep_camera_confirm, true);
        confirm.setOnClickListener(view -> confirmSet());
        LinearLayout.LayoutParams primary = new LinearLayout.LayoutParams(0, -2, 1);
        primary.setMarginStart(dp(8));
        footer.addView(confirm, primary);
        LinearLayout.LayoutParams footerSize = new LinearLayout.LayoutParams(-1, -2);
        footerSize.topMargin = dp(10);
        controls.addView(footer, footerSize);
        return controls;
    }

    private void updateSetDetails() {
        if (workout == null) titleView.setText(R.string.rep_camera_title);
        else titleView.setText(getString(R.string.rep_camera_set_number, completed.size() + 1, workout.sets.size()));
        int label = switch (exercise) {
            case "pushup" -> R.string.rep_camera_pushup;
            case "kneePushup" -> R.string.rep_camera_knee_pushup;
            case "squat" -> R.string.rep_camera_squat;
            case "plank" -> R.string.rep_camera_plank;
            default -> R.string.rep_camera_crunch;
        };
        exerciseView.setText(label);
        int hint = switch (exercise) {
            case "pushup" -> R.string.rep_camera_pushup_hint;
            case "kneePushup" -> R.string.rep_camera_knee_pushup_hint;
            case "squat" -> R.string.rep_camera_squat_hint;
            case "plank" -> R.string.rep_camera_plank_hint;
            default -> R.string.rep_camera_crunch_hint;
        };
        instructions.setText(hint);
        suffixView.setText(counter.measuresTime() ? R.string.rep_camera_seconds_suffix : R.string.rep_camera_count_suffix);
        targetView.setText(getString(counter.measuresTime() ? R.string.rep_camera_time_target : R.string.rep_camera_target, target));
        targetView.setVisibility(target > 0 ? View.VISIBLE : View.GONE);
        manual.setText(completed.isEmpty() ? R.string.rep_camera_manual : R.string.rep_camera_finish_partial);
        showCount();
    }

    private void showCount() {
        countView.setText(Integer.toString(count));
        countView.setContentDescription(getString(counter.measuresTime()
                ? R.string.rep_camera_time_description : R.string.rep_camera_count_description, count));
        int label = workout == null ? R.string.rep_camera_confirm : restUntil > 0
                ? R.string.rep_camera_skip_rest : completed.size() + 1 == workout.sets.size()
                ? R.string.rep_camera_review_sets : R.string.rep_camera_record_set;
        confirm.setText(label);
        confirm.setEnabled(count > 0 || restUntil > 0);
        confirm.setAlpha(confirm.isEnabled() ? 1f : .5f);
    }

    private void showStatus(int resource) {
        if (statusResource == resource) return;
        statusResource = resource;
        shownCountdown = 0;
        status.setText(resource);
    }

    private void showCountdown(int seconds) {
        showTimedStatus(R.string.rep_camera_countdown, seconds);
    }

    private void showTimedStatus(int resource, int seconds) {
        if (statusResource == resource && shownCountdown == seconds) return;
        shownCountdown = seconds;
        statusResource = resource;
        status.setText(getString(resource, seconds));
    }

    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private TextView text(int resource, float size, int color, boolean bold) {
        TextView view = new TextView(this);
        if (resource != 0) view.setText(resource);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private Button button(int resource, boolean primary) {
        Button view = new Button(this);
        view.setText(resource);
        view.setAllCaps(false);
        view.setTextSize(14);
        view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        view.setTextColor(primary ? BACKGROUND : TEXT);
        view.setMinHeight(dp(48));
        view.setMinWidth(0);
        view.setMinimumHeight(dp(48));
        view.setMinimumWidth(0);
        view.setPadding(dp(8), dp(6), dp(8), dp(6));
        view.setBackground(new RippleDrawable(ColorStateList.valueOf(0x30fff4ec),
                shape(primary ? ACCENT : PANEL, primary ? ACCENT : BORDER, 12), null));
        return view;
    }

    private GradientDrawable shape(int fill, int stroke, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(dp(radius));
        drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
