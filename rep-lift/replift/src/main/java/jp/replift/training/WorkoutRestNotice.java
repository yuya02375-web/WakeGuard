package jp.replift.training;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

/** Mirrors the rest timer already saved by the training app. */
final class WorkoutRestNotice {
    static final String OPEN_REST = "jp.replift.training.OPEN_WORKOUT_REST";
    private static final String DRAFT = "workout_draft";
    private static final String CHANNEL = "workout_rest";
    private static final int ID = 7365;

    private WorkoutRestNotice() { }

    static boolean validDraft(String draft) {
        return draft != null && draft.matches("[a-zA-Z0-9_-]{1,100}");
    }

    static String destination(Intent intent) {
        String draft = intent.getStringExtra(DRAFT);
        return validDraft(draft) ? "rest-" + draft : "today";
    }

    static void update(Context context, String draft, long until, int savedSets) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        long remaining = until - System.currentTimeMillis();
        if (!validDraft(draft) || remaining <= 0 || remaining > 3_600_000L || savedSets < 0 || savedSets > 1000 ||
                !manager.areNotificationsEnabled() || (Build.VERSION.SDK_INT >= 33 &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) {
            manager.cancel(ID);
            return;
        }
        NotificationChannel channel = new NotificationChannel(CHANNEL, context.getString(R.string.workout_rest_channel),
                NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
        Intent intent = new Intent(context, MainActivity.class).setAction(OPEN_REST).putExtra(DRAFT, draft)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open = PendingIntent.getActivity(context, ID, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification publicView = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_pause).setContentTitle(context.getString(R.string.workout_rest_title))
                .setUsesChronometer(true).setChronometerCountDown(true).setWhen(until).setShowWhen(true)
                .setContentIntent(open).build();
        Notification notice = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_pause).setContentTitle(context.getString(R.string.workout_rest_title))
                .setContentText(context.getString(R.string.workout_rest_saved, savedSets))
                .setUsesChronometer(true).setChronometerCountDown(true).setWhen(until).setShowWhen(true)
                .setTimeoutAfter(remaining).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(publicView).setAutoCancel(true).setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, context.getString(R.string.workout_rest_resume), open).build())
                .build();
        manager.notify(ID, notice);
    }
}
