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
    private static final String RUN_GOAL_SECONDS = "goalSeconds";
    private static final String CHANNEL = "run_tracking";
    private static final String GOAL_CHANNEL = "run_goal";
    private static final int NOTIFICATION_ID = 7330;
    private static final int GOAL_NOTIFICATION_ID = 7331;
    private static final long SAVE_INTERVAL_MS = 5000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private GpsRunSession run;
    private LocationManager locationManager;
    private NotificationManager notifications;
    private boolean watching;
    private long lastSave;

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (!GpsRunService.this.run.isRunning()) return;
            if (!hasPreciseLocation(GpsRunService.this)) {
                GpsRunService.this.run.pause(true);
                leaveForeground();
                return;
            }
            GpsRunService.this.run.tick();
            notifyGoalIfReached();
            long now = SystemClock.elapsedRealtime();
            if (now - lastSave >= SAVE_INTERVAL_MS) {
                GpsRunService.this.run.checkpoint();
                lastSave = now;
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

    static Intent startCommand(Context context, int goalSeconds) {
        return command(context, START, null).putExtra(RUN_GOAL_SECONDS, goalSeconds);
    }

    @Override public void onCreate() {
        super.onCreate();
        run = GpsRunSession.get(this);
        locationManager = getSystemService(LocationManager.class);
        notifications = getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "ラン計測", NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        notifications.createNotificationChannel(channel);
        NotificationChannel goalChannel = new NotificationChannel(GOAL_CHANNEL, "ランの時間目標", NotificationManager.IMPORTANCE_DEFAULT);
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
            enterTracking(intent.getIntExtra(RUN_GOAL_SECONDS, 0));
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

    private void enterTracking(int goalSeconds) {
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
            run.start(goalSeconds);
        } else run.resume();
        lastSave = SystemClock.elapsedRealtime();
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
        if (watching && locationManager != null) locationManager.removeUpdates(this);
        watching = false;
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

    private void notifyGoalIfReached() {
        if (!run.consumeGoalReached() || !notifications.areNotificationsEnabled()) return;
        Notification notice = new Notification.Builder(this, GOAL_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("REP LIFT · ランの時間目標を達成")
                .setContentText(run.goalSeconds() / 60 + "分に到達しました。")
                .setContentIntent(openRunActivity())
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .build();
        notifications.notify(GOAL_NOTIFICATION_ID, notice);
    }

    private Notification notification() {
        long seconds = run.seconds();
        String progress = String.format(Locale.JAPAN, "%d:%02d  ·  %.2f km", seconds / 60, seconds % 60, run.distanceKm());
        if (run.goalSeconds() > 0 && seconds >= run.goalSeconds()) progress += "  ·  目標達成";
        Notification.Builder notice = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle(run.isPaused() ? "REP LIFT · ラン一時停止中" : "REP LIFT · ラン計測中")
                .setContentText(progress)
                .setContentIntent(openRunActivity())
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setShowWhen(false);
        if (run.id() != null) {
            notice.addAction(run.isPaused() ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause,
                    run.isPaused() ? "再開" : "一時停止", serviceAction(run.isPaused() ? RESUME : PAUSE, 1));
            notice.addAction(android.R.drawable.ic_menu_close_clear_cancel, "終了", serviceAction(FINISH, 2));
        }
        return notice.build();
    }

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
