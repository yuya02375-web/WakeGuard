package jp.replift.training;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import java.util.Locale;

/** Collects GPS only for the run explicitly started by the user. */
public final class GpsRunService extends Service implements LocationListener {
    static final String START = "start";
    static final String RESUME = "resume";
    static final String PAUSE = "pause";
    static final String FINISH = "finish";
    static final String DISCARD = "discard";
    static final String OPEN_RUN = "jp.replift.training.OPEN_RUN";
    private static final String RUN_ID = "id";
    private static final String RUN_OPTIONS = "options";
    private static final String CHANNEL = "run_tracking";
    private static final String GOAL_CHANNEL = "run_goal";
    private static final int NOTIFICATION_ID = 7330;
    private static final int GOAL_NOTIFICATION_ID = 7331;
    private static final long SAVE_INTERVAL_MS = 5000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private GpsRunSession run;
    private LocationManager locationManager;
    private NotificationManager notifications;
    private PowerManager.WakeLock intervalWakeLock;
    private boolean watching;
    private long lastSave;
    private int lastInterval;

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (!GpsRunService.this.run.isRunning()) return;
            if (!hasPreciseLocation(GpsRunService.this)) {
                GpsRunService.this.run.pause(true);
                leaveForeground();
                return;
            }
            GpsRunService.this.run.tick();
            boolean goalReached = notifyGoalIfReached();
            boolean intervalChanged = lastInterval != intervalMarker();
            long now = SystemClock.elapsedRealtime();
            if (intervalChanged || goalReached || now - lastSave >= SAVE_INTERVAL_MS) {
                GpsRunService.this.run.checkpoint();
                lastSave = now;
                lastInterval = intervalMarker();
                updateIntervalWakeLock();
                notifications.notify(NOTIFICATION_ID, notification());
            }
            handler.postDelayed(this, 1000);
        }
    };

    static boolean hasPreciseLocation(Context context) {
        return context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    static Intent command(Context context, String action, String id) {
        return new Intent(context, GpsRunService.class).setAction(action).putExtra(RUN_ID, id);
    }

    static Intent startCommand(Context context, String options) {
        return command(context, START, null).putExtra(RUN_OPTIONS, options);
    }

    @Override public void onCreate() {
        super.onCreate();
        run = GpsRunSession.get(this);
        locationManager = getSystemService(LocationManager.class);
        notifications = getSystemService(NotificationManager.class);
        intervalWakeLock = getSystemService(PowerManager.class)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RepLift:RunIntervals");
        intervalWakeLock.setReferenceCounted(false);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "ラン計測", NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        notifications.createNotificationChannel(channel);
        NotificationChannel goalChannel = new NotificationChannel(GOAL_CHANNEL, "ランの目標", NotificationManager.IMPORTANCE_DEFAULT);
        goalChannel.setShowBadge(false);
        notifications.createNotificationChannel(goalChannel);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (action == null) {
            if (!run.hasForegroundService()) stopSelf(startId);
            return START_NOT_STICKY;
        }
        String id = intent.getStringExtra(RUN_ID);
        if ((START.equals(action) && run.isIdle()) || (RESUME.equals(action) && run.isPaused() && run.matches(id))) {
            enterTracking(intent.getStringExtra(RUN_OPTIONS));
        } else if (run.matches(id) && PAUSE.equals(action)) {
            run.pause(false);
            notifyGoalIfReached();
            stopWatching();
            notifications.notify(NOTIFICATION_ID, notification());
        } else if (run.matches(id) && FINISH.equals(action)) {
            run.finish();
            notifyGoalIfReached();
            leaveForeground();
        } else if (run.matches(id) && DISCARD.equals(action)) {
            run.discard();
            leaveForeground();
        } else if (!run.hasForegroundService()) {
            stopSelf(startId);
        }
        return START_NOT_STICKY;
    }

    private void enterTracking(String options) {
        try {
            boolean precise = hasPreciseLocation(this);
            if (!precise || locationManager == null || !locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                Log.w("RepLiftRun", "GPS provider unavailable or precise permission missing");
                run.reportStartFailure(precise ? "unavailable" : "denied");
                leaveForeground();
                return;
            }
            if (!run.hasForegroundService()) {
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
                run.setForegroundService(true);
            }
            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper());
            watching = true;
        } catch (IllegalStateException | IllegalArgumentException | SecurityException failure) {
            Log.w("RepLiftRun", "Could not enable GPS tracking", failure);
            run.reportStartFailure(hasPreciseLocation(this) ? "unavailable" : "denied");
            leaveForeground();
            return;
        }
        if (run.isIdle()) {
            notifications.cancel(GOAL_NOTIFICATION_ID);
            run.start(options);
        } else run.resume();
        lastSave = SystemClock.elapsedRealtime();
        lastInterval = intervalMarker();
        updateIntervalWakeLock();
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, 1000);
        notifyGoalIfReached();
        notifications.notify(NOTIFICATION_ID, notification());
    }

    @Override public void onLocationChanged(Location location) { run.onFix(location); }

    @Override public void onProviderDisabled(String provider) { run.onProviderStatus("unavailable"); }

    @Override public void onProviderEnabled(String provider) { run.onProviderStatus("searching"); }

    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }

    private void stopWatching() {
        handler.removeCallbacks(ticker);
        if (intervalWakeLock.isHeld()) intervalWakeLock.release();
        if (watching && locationManager != null) locationManager.removeUpdates(this);
        watching = false;
    }

    private int intervalMarker() {
        RunIntervals.Status interval = run.interval();
        return interval == null ? -1 : interval.complete() ? -2 : interval.index();
    }

    private void updateIntervalWakeLock() {
        // Only the guided steps need precise callbacks while the display is off.
        boolean wantHeld = run.isRunning() && intervalMarker() > 0;
        if (wantHeld && !intervalWakeLock.isHeld()) intervalWakeLock.acquire();
        if (!wantHeld && intervalWakeLock.isHeld()) intervalWakeLock.release();
    }

    private void leaveForeground() {
        stopWatching();
        run.setForegroundService(false);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private PendingIntent openRunActivity() {
        Intent open = new Intent(this, MainActivity.class).setAction(OPEN_RUN)
                .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private boolean notifyGoalIfReached() {
        if (!run.consumeGoalReached()) return false;
        if (!notifications.areNotificationsEnabled()) return true;
        boolean distance = run.goalMeters() > 0;
        Notification notice = new Notification.Builder(this, GOAL_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle(distance ? "REP LIFT · ランの距離目標を達成" : "REP LIFT · ランの時間目標を達成")
                .setContentText((distance ? run.goalMeters() / 1000 + " km" : run.goalSeconds() / 60 + "分") + "に到達しました。")
                .setContentIntent(openRunActivity())
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .build();
        notifications.notify(GOAL_NOTIFICATION_ID, notice);
        return true;
    }

    private Notification notification() {
        long seconds = run.seconds();
        String progress = String.format(Locale.JAPAN, "%d:%02d  ·  %.2f km", seconds / 60, seconds % 60, run.distanceKm());
        if (run.goalReached()) progress += "  ·  目標達成";
        String title = run.isPaused() ? "REP LIFT · ラン一時停止中" : "REP LIFT · ラン計測中";
        String interval = intervalText(run.interval());
        Notification.Builder notice = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle(title)
                .setContentText(interval == null ? progress : interval)
                .setContentIntent(openRunActivity())
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setShowWhen(false);
        if (interval != null) {
            notice.setStyle(new Notification.BigTextStyle().bigText(interval + "\n" + progress));
            notice.setPublicVersion(new Notification.Builder(this, CHANNEL)
                    .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                    .setContentTitle(title)
                    .setContentText(interval)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setShowWhen(false)
                    .build());
        }
        if (run.id() != null) {
            notice.addAction(run.isPaused() ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause,
                    run.isPaused() ? "再開" : "一時停止", serviceAction(run.isPaused() ? RESUME : PAUSE, 1));
            notice.addAction(android.R.drawable.ic_menu_close_clear_cancel, "終了", serviceAction(FINISH, 2));
        }
        return notice.build();
    }

    private static String intervalText(RunIntervals.Status interval) {
        if (interval == null) return null;
        if (interval.complete()) return "区間練習完了 · 自由に続ける";
        int seconds = interval.remainingSeconds();
        String next = interval.nextType() == null ? "自由に続ける" : intervalLabel(interval.nextType());
        return String.format(Locale.JAPAN, "今 %s %d:%02d · 次 %s",
                intervalLabel(interval.type()), seconds / 60, seconds % 60, next);
    }

    private static String intervalLabel(String type) { return "run".equals(type) ? "走る" : "歩く"; }

    private PendingIntent serviceAction(String action, int request) {
        return PendingIntent.getService(this, request, command(this, action, run.id()),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override public void onDestroy() {
        stopWatching();
        if (run.hasForegroundService()) run.pause(true);
        run.setForegroundService(false);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent ignored) { return null; }
}
