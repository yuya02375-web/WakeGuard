package jp.wakeguard.alarm;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Process;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Set;

/** Shares only calendar-day completion and a summary with the signed REP LIFT app. */
public final class RepLiftProgressProvider extends ContentProvider {
    private static final String CLIENT_PACKAGE = "jp.replift.training";
    private static final String LINK_PERMISSION = "jp.wakeguard.alarm.permission.REP_LIFT_LINK";
    private static final int MAX_RESTORE_DAYS = 10_000;
    private static final int MAX_DETAIL_DAYS = 31;

    @Override public boolean onCreate() {
        return true;
    }

    @Override public Bundle call(String method, String arg, Bundle extras) {
        Context context = getContext();
        if (context == null) throw new IllegalStateException("WakeGuard is unavailable");
        context.enforceCallingPermission(LINK_PERMISSION, "REP LIFT link permission is required");
        if (!CLIENT_PACKAGE.equals(getCallingPackage()) ||
                context.getPackageManager().checkSignatures(Binder.getCallingUid(), Process.myUid())
                        != PackageManager.SIGNATURE_MATCH) {
            throw new SecurityException("The signed REP LIFT app is required");
        }

        LocalDate today = LocalDate.now();
        switch (method) {
            case "progress":
                break;
            case "record":
                LocalDate date = SharedStreak.parseDay(extras == null ? null : extras.getString("day"));
                if (!today.equals(date)) throw new IllegalArgumentException("A completion must be for today");
                if (!StreakGrowth.recordTrainingDay(context, date)) {
                    throw new IllegalStateException("Could not save the completion");
                }
                break;
            case "restore":
                restore(context, today, extras);
                break;
            case "unlink":
                break;
            case "streakDays":
                if (!SharedStreak.isLinked(context)) throw new IllegalStateException("REP LIFT is not linked");
                return streakDays(context, today, extras);
            case "syncActivityDay":
                if (!SharedStreak.isLinked(context)) throw new IllegalStateException("REP LIFT is not linked");
                return syncActivityDay(context, today, extras);
            default:
                throw new IllegalArgumentException("Unknown REP LIFT method");
        }
        SharedStreak.setLinked(context, !"unlink".equals(method));

        return progress(context, today);
    }

    private static Bundle progress(Context context, LocalDate today) {
        NavigableMap<LocalDate,Integer> calendar = SharedStreak.daySources(context,today);
        SharedStreak.Summary summary = SharedStreak.summarize(calendar,today);
        long level = StreakGrowth.level(context);
        Bundle result = new Bundle();
        if(SharedStreak.isLinked(context)){
            int[] week=new int[7];
            for(int i=0;i<7;i++)week[i]=calendar.getOrDefault(today.minusDays(6-i),0);
            result.putIntArray("weekSources",week);
            int[] history=new int[84];
            for(int i=0;i<history.length;i++)history[i]=calendar.getOrDefault(today.minusDays(83-i),0);
            result.putIntArray("historySources",history);
            result.putInt("uniqueDays",calendar.size());
            result.putString("weekEnd",today.toString());
        }
        result.putInt("current", summary.current);
        result.putInt("best", summary.best);
        int wakeCurrent = StreakTracker.displayCurrent(context);
        result.putInt("wakeCurrent", wakeCurrent);
        result.putInt("wakeBest", Math.max(wakeCurrent, Prefs.bestStreak(context)));
        result.putString("currentStart", isoDate(summary.currentStart));
        result.putString("currentEnd", isoDate(summary.currentEnd));
        result.putString("bestStart", isoDate(summary.bestStart));
        result.putString("bestEnd", isoDate(summary.bestEnd));
        result.putLong("level", level);
        result.putString("form", StreakGrowth.growthDescriptor(context, level));
        result.putLong("remaining", StreakGrowth.remainingToNext(level));
        result.putInt("stage", StreakGrowth.artStage(level));
        result.putInt("detailVersion", 1);
        result.putInt("syncVersion", 2);
        return result;
    }

    private static Bundle syncActivityDay(Context context, LocalDate today, Bundle extras) {
        LocalDate day = SharedStreak.parseDay(extras == null ? null : extras.getString("day"));
        String owner = extras == null ? null : extras.getString("owner");
        long revision = extras == null ? 0 : extras.getLong("revision");
        if (day == null || day.isAfter(today) || owner == null ||
                !owner.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}") ||
                revision < 1 || revision > 9_007_199_254_740_991L || !extras.containsKey("present")) {
            throw new IllegalArgumentException("A validated activity day and revision are required");
        }
        boolean present = extras.getBoolean("present");
        long saved = StreakGrowth.updateOwnedTrainingDay(context, owner, day, revision, present,
                today.equals(day) && extras.getBoolean("reward"));
        Bundle result = progress(context, today);
        result.putString("day", day.toString());
        result.putLong("revision", Math.abs(saved));
        result.putBoolean("present", saved > 0);
        result.putBoolean("legacyPresent", StreakGrowth.legacySharedDays(context).contains(day.toString()));
        return result;
    }

    private static Bundle streakDays(Context context, LocalDate today, Bundle extras) {
        LocalDate start = SharedStreak.parseDay(extras == null ? null : extras.getString("start"));
        LocalDate end = SharedStreak.parseDay(extras == null ? null : extras.getString("end"));
        if (start == null || end == null || end.isBefore(start) || end.isAfter(today)
                || ChronoUnit.DAYS.between(start, end) >= MAX_DETAIL_DAYS) {
            throw new IllegalArgumentException("A range of at most 31 linked calendar days is required");
        }
        NavigableMap<LocalDate, Integer> days = SharedStreak.daySources(context, today);
        SharedStreak.Summary summary = SharedStreak.summarize(days, today);
        if (!within(start, end, summary.currentStart, summary.currentEnd)
                && !within(start, end, summary.bestStart, summary.bestEnd)) {
            throw new IllegalArgumentException("The shared streak period changed");
        }
        Map<LocalDate, Integer> page = days.subMap(start, true, end, true);
        ArrayList<String> dates = new ArrayList<>(page.size());
        int[] sources = new int[page.size()];
        for (Map.Entry<LocalDate, Integer> entry : page.entrySet()) {
            sources[dates.size()] = entry.getValue();
            dates.add(entry.getKey().toString());
        }
        Bundle result = new Bundle();
        result.putStringArrayList("days", dates);
        result.putIntArray("sources", sources);
        return result;
    }

    private static boolean within(LocalDate start, LocalDate end, LocalDate first, LocalDate last) {
        return first != null && last != null && !start.isBefore(first) && !end.isAfter(last);
    }

    private static String isoDate(LocalDate date) {
        return date == null ? null : date.toString();
    }

    private static void restore(Context context, LocalDate today, Bundle extras) {
        ArrayList<String> dates = extras == null ? null : extras.getStringArrayList("days");
        if (dates == null || dates.size() > MAX_RESTORE_DAYS) {
            throw new IllegalArgumentException("A list of activity days is required");
        }
        Set<String> restored = new HashSet<>();
        for (String value : dates) {
            LocalDate date = SharedStreak.parseDay(value);
            if (date != null && !date.isAfter(today)) restored.add(value);
        }
        if (!StreakGrowth.restoreTrainingDays(context, restored)) {
            throw new IllegalStateException("Could not save the activity dates");
        }
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sortOrder) {
        throw new UnsupportedOperationException();
    }

    @Override public String getType(Uri uri) {
        return null;
    }

    @Override public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException();
    }

    @Override public int delete(Uri uri, String selection, String[] args) {
        throw new UnsupportedOperationException();
    }

    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) {
        throw new UnsupportedOperationException();
    }
}
