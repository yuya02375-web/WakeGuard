package jp.replift.training;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;

public final class RepLiftHomeWidget extends AppWidgetProvider {
    static final String OPEN_TODAY = "jp.replift.training.OPEN_TODAY";
    static final String OPEN_LAST_RUN = "jp.replift.training.OPEN_LAST_RUN";
    static final String OPEN_WORKOUT = "jp.replift.training.OPEN_WORKOUT";
    static final String OPEN_RUN = "jp.replift.training.OPEN_RUN";
    private static final String SNAPSHOT = "snapshot";

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("homeSurfaces", Context.MODE_PRIVATE);
    }

    static JSONObject snapshot(Context context) {
        try { return new JSONObject(prefs(context).getString(SNAPSHOT, "{}")); }
        catch (JSONException exception) { return new JSONObject(); }
    }

    static boolean save(Context context, String json) {
        if (json == null || json.length() > 4096) return false;
        try {
            JSONObject value = new JSONObject(json);
            LocalDate.parse(value.getString("day"));
            if (value.optJSONArray("days") == null || value.optJSONObject("reminders") == null) return false;
        } catch (JSONException | java.time.DateTimeException exception) {
            return false;
        }
        prefs(context).edit().putString(SNAPSHOT, json).apply();
        refresh(context);
        WorkoutReminderReceiver.schedule(context);
        return true;
    }

    static String appearance(Context context) { return snapshot(context).optString("appearance", "system"); }

    static PendingIntent open(Context context, String action, int code) {
        Intent launch = new Intent(context, MainActivity.class).setAction(action)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, code, launch, PendingIntent.FLAG_IMMUTABLE);
    }

    static boolean pin(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.isRequestPinAppWidgetSupported() &&
                manager.requestPinAppWidget(new ComponentName(context, RepLiftHomeWidget.class), null, null);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, RepLiftHomeWidget.class));
        update(context, manager, ids);
    }

    private static void update(Context context, AppWidgetManager manager, int[] ids) {
        if (ids.length == 0) return;
        JSONObject summary = snapshot(context);
        boolean continuingWorkout = "続きから再開".equals(summary.optString("primary"));
        int label = continuingWorkout ? R.string.replift_home_resume_workout : R.string.replift_home_workout;
        int runLabel = summary.optBoolean("runInProgress") ? R.string.replift_home_resume_run : R.string.replift_home_prepare_run;
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.replift_home_widget);
        views.setTextViewText(R.id.widget_today, context.getString(label));
        views.setTextViewText(R.id.widget_run, context.getString(runLabel));
        views.setOnClickPendingIntent(R.id.widget_today, open(context, OPEN_WORKOUT, 1));
        views.setOnClickPendingIntent(R.id.widget_run, open(context, OPEN_RUN, 3));
        views.setOnClickPendingIntent(R.id.widget_last_run, open(context, OPEN_LAST_RUN, 2));
        manager.updateAppWidget(ids, views);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }
}
