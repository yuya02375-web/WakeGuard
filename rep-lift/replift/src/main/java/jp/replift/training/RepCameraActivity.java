package jp.replift.training;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Paint;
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
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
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

import org.json.JSONException;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.concurrent.ExecutionException;

public final class RepCameraActivity extends ComponentActivity {
    public static final String EXTRA_EXERCISE = "jp.replift.training.CAMERA_EXERCISE";
    public static final String EXTRA_TARGET = "jp.replift.training.CAMERA_TARGET";
    public static final String EXTRA_SOUNDS = "jp.replift.training.CAMERA_SOUNDS";
    public static final String EXTRA_COUNT = "jp.replift.training.CAMERA_COUNT";
    public static final String EXTRA_ACTIVE_MILLISECONDS = "jp.replift.training.CAMERA_ACTIVE_MILLISECONDS";
    public static final String EXTRA_WORKOUT = "jp.replift.training.CAMERA_WORKOUT";
    public static final String EXTRA_WORKOUT_ID = "jp.replift.training.CAMERA_WORKOUT_ID";
    public static final String EXTRA_WORKOUT_COUNTS = "jp.replift.training.CAMERA_WORKOUT_COUNTS";
    public static final String EXTRA_WORKOUT_PARTIAL = "jp.replift.training.CAMERA_WORKOUT_PARTIAL";
    public static final String EXTRA_PRACTICE = "jp.replift.training.CAMERA_PRACTICE";
    public static final String EXTRA_APPEARANCE = "jp.replift.training.CAMERA_APPEARANCE";

    private static final String TAG = "RepCamera";
    private static final int CAMERA_PERMISSION = 7401;
    private static final int CAMERA_TIMEOUT_MILLIS = 12_000;
    private int background;
    private int panel;
    private int border;
    private int foreground;
    private int muted;
    private int accent;
    private int primaryText;
    private boolean darkAppearance;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final CameraStillness stillness = new CameraStillness();
    private final Runnable restTick = this::updateRest;
    private final ArrayList<CameraWorkout.Tally> completed = new ArrayList<>();
    private CameraWorkout workout;
    private String workoutId;
    private boolean practice;
    private long restUntil;
    private String exercise;
    private PoseRepCounter counter;
    private PoseRepCounter.StartGate startGate;
    private ToneGenerator tones;
    private PreviewView previewView;
    private FrameGuide framingGuide;
    private TextView countView;
    private TextView titleView;
    private TextView exerciseView;
    private TextView suffixView;
    private TextView targetView;
    private android.widget.ProgressBar repProgress;
    private TextView instructions;
    private TextView status;
    private CameraSetupFeedback.Stage setupStage = CameraSetupFeedback.Stage.WAITING;
    private CameraSetupFeedback.Stage setupCandidate = CameraSetupFeedback.Stage.WAITING;
    private long setupCandidateSince;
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
    private int leftCount;
    private int rightCount;
    private int target;
    private boolean sounds;
    private boolean vibrateForCues;
    private boolean keepScreenAwake;
    private int statusResource;
    private int shownCountdown;
    private long activeMillis;
    private long cameraActiveSince = -1;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        workout = CameraWorkout.read(getIntent().getStringExtra(EXTRA_WORKOUT));
        practice = getIntent().getBooleanExtra(EXTRA_PRACTICE, false);
        setAppearance(workout == null ? getIntent().getStringExtra(EXTRA_APPEARANCE) : workout.appearance);
        SharedPreferences feedback = getSharedPreferences("cameraFeedback", MODE_PRIVATE);
        vibrateForCues = feedback.getBoolean("vibration", false);
        keepScreenAwake = feedback.getBoolean("keepAwake", false);
        int plankMillis = 0;
        boolean started = false;
        if (workout == null) {
            exercise = getIntent().getStringExtra(EXTRA_EXERCISE);
            if (!PoseRepCounter.supports(exercise)) {
                finish();
                return;
            }
            target = Math.max(0, Math.min(9_999, getIntent().getIntExtra(EXTRA_TARGET, 0)));
            sounds = getIntent().getBooleanExtra(EXTRA_SOUNDS, false);
            if (state != null) {
                useTally(new CameraWorkout.Tally(state.getInt("count"), state.getInt("left"), state.getInt("right")));
                activeMillis = state.getLong("activeMillis");
                plankMillis = state.getInt("plankMillis");
                started = state.getBoolean("started");
            }
        } else {
            workoutId = getIntent().getStringExtra(EXTRA_WORKOUT_ID);
            CameraWorkout.Checkpoint checkpoint = restoreWorkout();
            if (completed.size() == workout.sets.size()) {
                finishWorkout();
                return;
            }
            selectPlannedSet();
            if (checkpoint != null) {
                if (checkpoint.partial() != null) useTally(checkpoint.partial());
                plankMillis = checkpoint.plankMillis();
                started = checkpoint.started();
            }
            sounds = workout.sounds;
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                @Override public void handleOnBackPressed() { finishWorkout(); }
            });
        }
        if (state != null) {
            permissionRequested = state.getBoolean("permissionRequested");
            useFront = state.getBoolean("useFront", true);
        }
        counter = new PoseRepCounter(exercise, count, plankMillis, leftCount, rightCount);
        startGate = new PoseRepCounter.StartGate(started);
        showScreen();
    }

    private CameraWorkout.Checkpoint restoreWorkout() {
        SharedPreferences prefs = getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE);
        CameraWorkout.Checkpoint checkpoint = workout.readCheckpoint(workoutId,
                prefs.getString(CameraWorkout.CHECKPOINT_STATE, null));
        if (checkpoint != null) {
            completed.addAll(checkpoint.completed());
            activeMillis = checkpoint.activeMillis();
            restoreRest(checkpoint.restUntil());
        } else if (workout.signature.equals(prefs.getString("plan", ""))) {
            completed.addAll(workout.readCounts(prefs.getString("counts", null)));
            activeMillis = prefs.getLong("activeMillis", 0);
            restoreRest(prefs.getLong("restUntil", 0));
        }
        return checkpoint;
    }

    private void restoreRest(long until) {
        long now = SystemClock.elapsedRealtime();
        if (until > now && until <= now + 300_000L) restUntil = until;
    }

    private void selectPlannedSet() {
        CameraWorkout.SetPlan set = workout.sets.get(completed.size());
        exercise = set.exercise();
        target = set.target();
        useTally(set.initial());
    }

    private CameraWorkout.Tally tally() {
        return new CameraWorkout.Tally(count, leftCount, rightCount);
    }

    private void useTally(CameraWorkout.Tally tally) {
        count = tally.count();
        leftCount = tally.left();
        rightCount = tally.right();
    }

    private void persistWorkout(boolean durable) {
        if (workout == null || workoutId == null) return;
        try {
            CameraWorkout.Checkpoint snapshot = new CameraWorkout.Checkpoint(completed, tally(),
                    measuredActiveMillis(), restUntil, counter == null ? 0 : counter.plankRemainderMillis(),
                    startGate != null && startGate.hasStarted());
            SharedPreferences.Editor editor = getSharedPreferences(CameraWorkout.CHECKPOINT_PREFS, MODE_PRIVATE).edit()
                    .putString(CameraWorkout.CHECKPOINT_STATE, workout.writeCheckpoint(workoutId, snapshot))
                    .remove("plan").remove("counts").remove("activeMillis").remove("restUntil");
            if (durable) editor.commit();
            else editor.apply();
        } catch (JSONException failure) {
            Log.w(TAG, "Could not checkpoint camera sets", failure);
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        persistWorkout(true);
        state.putInt("count", count);
        state.putInt("left", leftCount);
        state.putInt("right", rightCount);
        state.putLong("activeMillis", measuredActiveMillis());
        state.putBoolean("permissionRequested", permissionRequested);
        state.putBoolean("useFront", useFront);
        if (counter != null) state.putInt("plankMillis", counter.plankRemainderMillis());
        if (startGate != null) state.putBoolean("started", startGate.hasStarted());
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
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        main.removeCallbacks(restTick);
        if (!isFinishing()) persistWorkout(true);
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
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        if (keepScreenAwake) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        if (workout != null) {
            persistWorkout(true);
            if (!completed.isEmpty() || count > 0) {
                try {
                    Intent result = new Intent()
                            .putExtra(EXTRA_WORKOUT_COUNTS, workout.writeCounts(completed))
                            .putExtra(EXTRA_ACTIVE_MILLISECONDS, measuredActiveMillis());
                    if (completed.size() < workout.sets.size() && count > 0) {
                        result.putExtra(EXTRA_WORKOUT_PARTIAL,
                                tally().json(workout.sets.get(completed.size()).sides()).toString());
                    }
                    setResult(RESULT_OK, result);
                } catch (JSONException failure) {
                    Log.w(TAG, "Could not return camera sets", failure);
                }
            }
        }
        finish();
    }

    private void confirmSet() {
        if (practice) {
            useTally(CameraWorkout.Tally.ZERO);
            counter = new PoseRepCounter(exercise);
            startGate = new PoseRepCounter.StartGate(false);
            if (analyzer != null) analyzer.nextSet();
            showCount();
            showStatus(R.string.rep_camera_framing);
        } else if (workout == null) {
            returnCount();
        } else if (restUntil > 0) {
            endRest();
        } else if (count > 0) {
            commitWorkoutSet();
        }
    }

    private void commitWorkoutSet() {
        int rest = workout.sets.get(completed.size()).restSeconds();
        completed.add(tally());
        boolean more = completed.size() < workout.sets.size();
        restUntil = more && rest > 0 ? SystemClock.elapsedRealtime() + rest * 1000L : 0;
        if (!more) {
            finishWorkout();
            return;
        }
        selectPlannedSet();
        counter = new PoseRepCounter(exercise, count, 0, leftCount, rightCount);
        startGate = new PoseRepCounter.StartGate(false);
        stillness.reset();
        if (analyzer != null) analyzer.nextSet();
        persistWorkout(true);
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
        persistWorkout(true);
        showCount();
        if (hasCameraPermission()) showStatus(R.string.rep_camera_framing);
        playCameraCue(ToneGenerator.TONE_PROP_BEEP, 175);
    }

    private boolean targetReached() {
        return counter.countsSides() ? leftCount >= target && rightCount >= target : count >= target;
    }

    private void applyPose(long elapsedMillis, Pose pose, int width, int height) {
        if (isFinishing() || restUntil > 0) return;
        PoseRepCounter.Side left = side(pose, true, width, height);
        PoseRepCounter.Side right = side(pose, false, width, height);
        PoseRepCounter.Update update = counter.update(elapsedMillis, left, right, startGate.isCounting());
        boolean hadStarted = startGate.hasStarted();
        int countdown = startGate.observe(elapsedMillis, update);
        if (analyzer != null) analyzer.describePose(elapsedMillis, update);
        boolean startedNow = !hadStarted && startGate.hasStarted();
        updateSetupFeedback(elapsedMillis, left, right, update);
        if (startedNow) playCameraCue(ToneGenerator.TONE_PROP_BEEP, 180);
        boolean added = count != update.count;
        if (added) {
            boolean reachedBefore = targetReached();
            useTally(new CameraWorkout.Tally(update.count, update.leftCount, update.rightCount));
            if (target > 0 && !reachedBefore && targetReached()) {
                playCameraCue(ToneGenerator.TONE_PROP_ACK, 250);
            }
            showCount();
        }
        if (startedNow || added) persistWorkout(false);
        framingGuide.showReady(update.ready && update.tracking);
        if (workout != null && workout.handsFree && targetReached()) {
            PoseRepCounter.Side steady = !startGate.isCounting() || !update.ready || countdown != 0
                    || (counter.measuresTime() && !update.atStart) ? null : counter.stillnessSide(left, right);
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
        } else if (hadStarted) {
            showStatus(setupStage == CameraSetupFeedback.Stage.FRAME ? R.string.rep_camera_frame_cut :
                    setupStage == CameraSetupFeedback.Stage.SIDE ? R.string.rep_camera_angle_hint :
                    update.tracking ? R.string.rep_camera_reacquire : R.string.rep_camera_lost);
        } else if (update.ready && update.atStart) {
            showStatus(R.string.rep_camera_framed);
        } else if (setupStage == CameraSetupFeedback.Stage.FRAME) {
            showStatus(R.string.rep_camera_frame_cut);
        } else if (setupStage == CameraSetupFeedback.Stage.SIDE) {
            showStatus(R.string.rep_camera_angle_hint);
        } else if (update.tracking) {
            showStatus(R.string.rep_camera_ready_pose);
        } else {
            showStatus(R.string.rep_camera_framing);
        }
    }

    private void updateSetupFeedback(long frameTime, PoseRepCounter.Side left, PoseRepCounter.Side right, PoseRepCounter.Update pose) {
        CameraSetupFeedback.Stage observed = CameraSetupFeedback.observe(left, right, pose.tracking, pose.ready);
        if (observed != setupCandidate) {
            setupCandidate = observed;
            setupCandidateSince = frameTime;
        }
        if (setupStage != setupCandidate && (setupCandidate == CameraSetupFeedback.Stage.READY || frameTime - setupCandidateSince >= 700)) {
            setupStage = setupCandidate;
        }
    }

    private void playCameraCue(int tone, int duration) {
        if (!resumed) return;
        if (vibrateForCues && status != null) status.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);
        if (!sounds) return;
        try {
            if (tones == null) tones = new ToneGenerator(AudioManager.STREAM_MUSIC, 65);
            tones.startTone(tone, duration);
        } catch (RuntimeException failure) {
            Log.w(TAG, "Could not play camera cue", failure);
        }
    }

    private static PoseRepCounter.Side side(Pose pose, boolean left, int width, int height) {
        if (pose == null) return null;
        return new PoseRepCounter.Side(
                point(pose, left ? PoseLandmark.LEFT_SHOULDER : PoseLandmark.RIGHT_SHOULDER, width, height),
                point(pose, left ? PoseLandmark.LEFT_ELBOW : PoseLandmark.RIGHT_ELBOW, width, height),
                point(pose, left ? PoseLandmark.LEFT_WRIST : PoseLandmark.RIGHT_WRIST, width, height),
                point(pose, left ? PoseLandmark.LEFT_HIP : PoseLandmark.RIGHT_HIP, width, height),
                point(pose, left ? PoseLandmark.LEFT_KNEE : PoseLandmark.RIGHT_KNEE, width, height),
                point(pose, left ? PoseLandmark.LEFT_ANKLE : PoseLandmark.RIGHT_ANKLE, width, height));
    }

    private static PoseRepCounter.Point point(Pose pose, int type, int width, int height) {
        PoseLandmark landmark = pose.getPoseLandmark(type);
        if (landmark == null) return null;
        PointF point = landmark.getPosition();
        if (point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) return null;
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
                int rotation = proxy.getImageInfo().getRotationDegrees();
                boolean sideways = rotation % 180 != 0;
                int width = sideways ? proxy.getHeight() : proxy.getWidth();
                int height = sideways ? proxy.getWidth() : proxy.getHeight();
                InputImage input = InputImage.fromMediaImage(image, rotation);
                detector.process(input).addOnCompleteListener(getMainExecutor(), task -> {
                    try {
                        if (!stopped && frameSet == setGeneration) {
                            if (task.isSuccessful()) {
                                consecutiveErrors = 0;
                                cancelCameraTimeout();
                                if (cameraActiveSince < 0) cameraActiveSince = elapsedMillis;
                                applyPose(elapsedMillis, task.getResult(), width, height);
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
                applyPose(elapsedMillis, null, 0, 0);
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
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        window.setStatusBarContrastEnforced(false);
        window.setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
        } else {
            int layout = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            window.getDecorView().setSystemUiVisibility(darkAppearance ? layout : layout | light);
        }
        LinearLayout root = column();
        root.setBackgroundColor(background);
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
        titleView = text(0, 13, muted, false);
        exerciseView = text(0, 24, foreground, true);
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
                new LinearLayout.LayoutParams(-1, 0, 2.8f));
        ScrollView controls = new ScrollView(this);
        controls.setFillViewport(false);
        controls.addView(createControls());
        LinearLayout.LayoutParams controlsSize = landscape ? new LinearLayout.LayoutParams(0, -1, 1) :
                new LinearLayout.LayoutParams(-1, 0, 1);
        controlsSize.topMargin = landscape ? 0 : dp(12);
        controlsSize.setMarginStart(landscape ? dp(14) : 0);
        content.addView(controls, controlsSize);
        LinearLayout.LayoutParams footerSize = new LinearLayout.LayoutParams(-1, -2);
        footerSize.topMargin = dp(8);
        root.addView(createFooter(), footerSize);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            // Android creates the decor when attaching the content. It has no insets controller before then.
            root.post(() -> {
                WindowInsetsController controller = root.getWindowInsetsController();
                if (controller == null) return;
                int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(darkAppearance ? 0 : lightBars, lightBars);
            });
        }
        updateSetDetails();
        showStatus(R.string.rep_camera_preparing);
    }

    private FrameLayout createPreview() {
        FrameLayout frame = new FrameLayout(this);
        frame.setBackground(shape(0xff201e1a, border, 8));
        frame.setClipToOutline(true);
        previewView = new PreviewView(this);
        previewView.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        previewView.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        previewView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        frame.addView(previewView, new FrameLayout.LayoutParams(-1, -1));
        framingGuide = new FrameGuide();
        frame.addView(framingGuide, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout readout = column();
        LinearLayout measurement = new LinearLayout(this);
        measurement.setGravity(Gravity.CENTER_VERTICAL);
        readout.setPadding(dp(9), dp(3), dp(9), dp(4));
        readout.setBackground(shape(0xe6201e1a, 0xff665e50, 6));
        countView = text(0, 54, 0xfffff2e7, true);
        countView.setTypeface(Typeface.create("sans-serif-condensed", Typeface.BOLD));
        countView.setIncludeFontPadding(false);
        measurement.addView(countView);
        suffixView = text(0, 15, 0xfff5f3ef, true);
        suffixView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        suffixView.setPaddingRelative(dp(4), 0, 0, 0);
        measurement.addView(suffixView);
        readout.addView(measurement);
        targetView = text(0, 14, 0xffe0d5cb, true);
        readout.addView(targetView);
        repProgress=new android.widget.ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        repProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xffff854d));
        repProgress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        readout.addView(repProgress,new LinearLayout.LayoutParams(dp(100),dp(9)));
        countView.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        FrameLayout.LayoutParams badge = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.START);
        badge.topMargin = dp(12);
        badge.setMarginStart(dp(12));
        frame.addView(readout, badge);
        return frame;
    }

    private LinearLayout createControls() {
        LinearLayout controls = column();
        status = text(0, 17, accent, true);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        controls.addView(status, new LinearLayout.LayoutParams(-1, -2));
        Button form = button(R.string.rep_camera_form_points, false);
        LinearLayout.LayoutParams formSize = new LinearLayout.LayoutParams(-2, -2);
        formSize.topMargin = dp(6);
        controls.addView(form, formSize);
        LinearLayout tips = column();
        tips.setVisibility(View.GONE);
        instructions = text(0, 14, foreground, false);
        instructions.setPadding(0, dp(3), 0, dp(6));
        tips.addView(instructions, new LinearLayout.LayoutParams(-1, -2));
        tips.addView(text(R.string.rep_camera_local, 12, muted, false));
        controls.addView(tips, new LinearLayout.LayoutParams(-1, -2));
        form.setOnClickListener(view -> {
            boolean opening = tips.getVisibility() != View.VISIBLE;
            tips.setVisibility(opening ? View.VISIBLE : View.GONE);
            form.setText(opening ? R.string.rep_camera_form_close : R.string.rep_camera_form_points);
        });
        retry = button(R.string.rep_camera_retry, false);
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(view -> useRetryButton());
        LinearLayout.LayoutParams retrySize = new LinearLayout.LayoutParams(-2, -2);
        retrySize.topMargin = dp(6);
        controls.addView(retry, retrySize);
        return controls;
    }

    private LinearLayout createFooter() {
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
        return footer;
    }

    private void updateSetDetails() {
        setupStage = setupCandidate = CameraSetupFeedback.Stage.WAITING;
        if (practice) titleView.setText(R.string.rep_camera_practice);
        else if (workout == null) titleView.setText(R.string.rep_camera_title);
        else titleView.setText(getString(R.string.rep_camera_set_number, completed.size() + 1, workout.sets.size()));
        int label = switch (exercise) {
            case "pushup" -> R.string.rep_camera_pushup;
            case "closePushup" -> R.string.rep_camera_close_pushup;
            case "dumbbellSquat" -> R.string.rep_camera_goblet_squat;
            case "kneePushup" -> R.string.rep_camera_knee_pushup;
            case "squat" -> R.string.rep_camera_squat;
            case "plank" -> R.string.rep_camera_plank;
            case "bridge" -> R.string.rep_camera_bridge;
            case "reverseLunge" -> R.string.rep_camera_lunge;
            default -> R.string.rep_camera_crunch;
        };
        exerciseView.setText(label);
        int hint = switch (exercise) {
            case "pushup", "closePushup" -> R.string.rep_camera_pushup_hint;
            case "kneePushup" -> R.string.rep_camera_knee_pushup_hint;
            case "squat", "dumbbellSquat" -> R.string.rep_camera_squat_hint;
            case "plank" -> R.string.rep_camera_plank_hint;
            case "bridge" -> R.string.rep_camera_bridge_hint;
            case "reverseLunge" -> R.string.rep_camera_lunge_hint;
            default -> R.string.rep_camera_crunch_hint;
        };
        instructions.setText(hint);
        suffixView.setText(R.string.rep_camera_count_suffix);
        suffixView.setVisibility(counter.measuresTime() || counter.countsSides() ? View.GONE : View.VISIBLE);
        countView.setTextSize(counter.countsSides() ? 32 : 54);
        countView.setAccessibilityLiveRegion(counter.measuresTime() ? View.ACCESSIBILITY_LIVE_REGION_NONE : View.ACCESSIBILITY_LIVE_REGION_POLITE);
        int targetLabel = counter.measuresTime() ? R.string.rep_camera_time_target
                : counter.countsSides() ? R.string.rep_camera_side_target : R.string.rep_camera_target;
        targetView.setText(getString(targetLabel, target));
        targetView.setVisibility(target > 0 ? View.VISIBLE : View.GONE);
        showCount();
    }

    private void showCount() {
        if(repProgress!=null){
            repProgress.setVisibility(target>0?View.VISIBLE:View.GONE);
            repProgress.setMax(Math.max(1,target));
            int recorded=counter.countsSides()?Math.min(leftCount,rightCount):count;
            repProgress.setProgress(Math.min(Math.max(1,target),recorded));
            boolean met=target>0 && targetReached();
            targetView.setTextColor(met ? 0xff8aefbd : 0xffe0d5cb);
            if(target>0){
                int labelId=counter.measuresTime()?R.string.rep_camera_time_target:counter.countsSides()?R.string.rep_camera_side_target:R.string.rep_camera_target;
                targetView.setText((met?"✓  ":"")+getString(labelId,target));
            }
        }
        if (counter.countsSides()) {
            String sides = getString(R.string.rep_camera_side_counts, leftCount, rightCount);
            countView.setText(sides);
            countView.setContentDescription(sides);
        } else {
            countView.setText(counter.measuresTime()
                    ? String.format(java.util.Locale.ROOT, "%02d:%02d", count / 60, count % 60) : Integer.toString(count));
            countView.setContentDescription(getString(counter.measuresTime()
                    ? R.string.rep_camera_time_description : R.string.rep_camera_count_description, count));
        }
        int label = practice ? R.string.rep_camera_reset : workout == null ? R.string.rep_camera_confirm : restUntil > 0
                ? R.string.rep_camera_skip_rest : completed.size() + 1 == workout.sets.size()
                ? R.string.rep_camera_review_sets : R.string.rep_camera_record_set;
        boolean singleHandoff = !practice && workout == null && count > 0;
        confirm.setText(singleHandoff ? handoffLabel() : getString(label));
        confirm.setEnabled(count > 0 || restUntil > 0);
        confirm.setAlpha(confirm.isEnabled() ? 1f : .5f);
        manual.setVisibility(singleHandoff ? View.GONE : View.VISIBLE);
        manual.setText(practice ? getString(R.string.rep_camera_close) : count > 0 ? handoffLabel()
                : getString(completed.isEmpty() ? R.string.rep_camera_manual : R.string.rep_camera_finish_partial));
    }

    private String handoffLabel() {
        if (counter.countsSides()) return getString(R.string.rep_camera_use_sides, leftCount, rightCount);
        return getString(counter.measuresTime() ? R.string.rep_camera_use_seconds : R.string.rep_camera_use_count, count);
    }

    private void showStatus(int resource) {
        if (statusResource == resource) return;
        statusResource = resource;
        shownCountdown = 0;
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setText(resource);
    }

    private void setAppearance(String appearance) {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        darkAppearance = "dark".equals(appearance) || !"light".equals(appearance) && mode == Configuration.UI_MODE_NIGHT_YES;
        background = darkAppearance ? 0xff202526 : 0xfff8f5ec;
        panel = darkAppearance ? 0xff303536 : 0xffefe9db;
        border = darkAppearance ? 0xff535d5c : 0xffbcad98;
        foreground = darkAppearance ? 0xfff8f5ec : 0xff22211d;
        muted = darkAppearance ? 0xffc5beae : 0xff625a50;
        accent = darkAppearance ? 0xffff8055 : 0xffb73520;
        primaryText = darkAppearance ? 0xff22211d : 0xfff8f5ec;
    }

    private final class FrameGuide extends View {
        private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        private boolean ready;

        FrameGuide() {
            super(RepCameraActivity.this);
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            stroke.setStrokeWidth(dp(2));
            stroke.setStrokeCap(Paint.Cap.ROUND);
        }

        void showReady(boolean value) {
            if (ready == value) return;
            ready = value;
            invalidate();
        }

        @Override protected void onDraw(Canvas canvas) {
            stroke.setColor(ready ? 0xffff8055 : 0xaafff4e8);
            float left = getWidth() * .09f, right = getWidth() * .91f;
            float top = getHeight() * .18f, bottom = getHeight() * .88f;
            float arm = Math.min(dp(20), (bottom - top) / 4);
            for (float x : new float[]{left, right}) {
                float dx = x == left ? arm : -arm;
                for (float y : new float[]{top, bottom}) {
                    float dy = y == top ? arm : -arm;
                    canvas.drawLine(x, y, x + dx, y, stroke);
                    canvas.drawLine(x, y, x, y + dy, stroke);
                }
            }
        }
    }

    private void showCountdown(int seconds) {
        showTimedStatus(R.string.rep_camera_countdown, seconds);
    }

    private void showTimedStatus(int resource, int seconds) {
        if (statusResource == resource && shownCountdown == seconds) return;
        status.setAccessibilityLiveRegion(statusResource == resource ? View.ACCESSIBILITY_LIVE_REGION_NONE : View.ACCESSIBILITY_LIVE_REGION_POLITE);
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
        view.setTextColor(primary ? primaryText : foreground);
        view.setMinHeight(dp(48));
        view.setMinWidth(0);
        view.setMinimumHeight(dp(48));
        view.setMinimumWidth(0);
        view.setPadding(dp(8), dp(6), dp(8), dp(6));
        view.setBackground(new RippleDrawable(ColorStateList.valueOf(0x30fff4ec),
                shape(primary ? accent : panel, primary ? accent : border, 8), null));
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
