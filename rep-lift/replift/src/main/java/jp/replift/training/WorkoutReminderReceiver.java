package jp.replift.training;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;

public final class WorkoutReminderReceiver extends BroadcastReceiver {
    private static final String REMIND = "jp.replift.training.WORKOUT_REMINDER";
    private static final String CHANNEL = "workout_reminders";
    private static final String DELIVERED_DAY = "deliveredReminderDay";
    private static final int NOTIFICATION = 7308;

    private static PendingIntent operation(Context context) {
        Intent action = new Intent(context, WorkoutReminderReceiver.class).setAction(REMIND);
        return PendingIntent.getBroadcast(context, NOTIFICATION, action, PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean quiet(LocalTime time, LocalTime start, LocalTime end) {
        if (start.equals(end)) return false;
        if (start.isBefore(end)) return !time.isBefore(start) && time.isBefore(end);
        return !time.isBefore(start) || time.isBefore(end);
    }

    static void schedule(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        JSONObject snapshot = RepLiftHomeWidget.snapshot(context);
        JSONObject settings = snapshot.optJSONObject("reminders");
        JSONArray days = snapshot.optJSONArray("days");
        PendingIntent action = operation(context);
        alarms.cancel(action);
        if (settings == null || !settings.optBoolean("enabled") || days == null) return;
        ZonedDateTime now = ZonedDateTime.now();
        String delivered = RepLiftHomeWidget.prefs(context).getString(DELIVERED_DAY, "");
        ZonedDateTime next = null;
        try {
            LocalTime time = LocalTime.parse(settings.optString("time"));
            LocalTime start = LocalTime.parse(settings.optString("quietStart"));
            LocalTime end = LocalTime.parse(settings.optString("quietEnd"));
            for (int index = 0; index < days.length(); index++) {
                LocalDate day = LocalDate.parse(days.optString(index));
                if (day.toString().equals(delivered)) continue;
                LocalTime target = time;
                if (quiet(target, start, end)) {
                    if (end.isBefore(start) && !target.isBefore(start)) continue;
                    target = end;
                }
                ZonedDateTime candidate = day.atTime(target).atZone(now.getZone());
                if (candidate.isAfter(now) && (next == null || candidate.isBefore(next))) next = candidate;
            }
        } catch (DateTimeException exception) {
            return;
        }
        if (next != null) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toInstant().toEpochMilli(), action);
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (REMIND.equals(intent.getAction())) notifyToday(context);
        RepLiftHomeWidget.refresh(context);
        schedule(context);
    }

    private static void notifyToday(Context context) {
        JSONObject snapshot = RepLiftHomeWidget.snapshot(context);
        JSONObject settings = snapshot.optJSONObject("reminders");
        JSONArray days = snapshot.optJSONArray("days");
        String today = LocalDate.now().toString();
        if (settings == null || !settings.optBoolean("enabled") || days == null ||
                today.equals(RepLiftHomeWidget.prefs(context).getString(DELIVERED_DAY, ""))) return;
        boolean planned = false;
        for (int index = 0; index < days.length(); index++) if (today.equals(days.optString(index))) planned = true;
        if (!planned) return;
        try {
            if (quiet(LocalTime.now(), LocalTime.parse(settings.optString("quietStart")),
                    LocalTime.parse(settings.optString("quietEnd")))) return;
        } catch (DateTimeException exception) {
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "運動の予定", NotificationManager.IMPORTANCE_DEFAULT));
        Notification notification = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("REP LIFT")
                .setContentText("今日の運動を確認できます。")
                .setContentIntent(RepLiftHomeWidget.open(context, RepLiftHomeWidget.OPEN_TODAY, NOTIFICATION))
                .setAutoCancel(true).build();
        manager.notify(NOTIFICATION, notification);
        RepLiftHomeWidget.prefs(context).edit().putString(DELIVERED_DAY, today).apply();
    }
}
