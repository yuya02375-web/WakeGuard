package jp.wakeguard.alarm;

import android.content.Context;
import android.content.SharedPreferences;

import java.time.LocalDate;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** One permanent companion that grows once per successful wake or recorded training day. */
public final class StreakGrowth {
    private static final String FILE="wakeguard_streak_growth_v1";
    private static final String TRAINING_DAYS = "linked_training_days";
    private static final String COMPLETION_DAYS = "linked_training_completion_days";
    private static final String LEGACY_TRAINING_FILE = "wakeguard_training_days_v1";
    private static final String OWNED_TRAINING = "rep_lift_owned_day:";
    private StreakGrowth() {}

    private static SharedPreferences p(Context c){return c.getSharedPreferences(FILE,Context.MODE_PRIVATE);}

    public static synchronized void ensure(Context c){
        SharedPreferences sp=p(c);
        if(sp.getBoolean("init",false))return;
        long migrated=1L;
        try{
            SharedPreferences old=c.getSharedPreferences("wakeguard_streak_game_v1",Context.MODE_PRIVATE);
            migrated=Math.max(migrated,(long)old.getInt("cl_starter",1));
        }catch(Throwable ignored){}
        try{migrated=Math.max(migrated,(long)Prefs.totalWakeups(c)+1L);}catch(Throwable ignored){}
        sp.edit().putBoolean("init",true).putLong("level",migrated).apply();
    }

    public static long level(Context c){ensure(c);return Math.max(1L,p(c).getLong("level",1L));}

    public static void onWakeSuccess(Context c){
        onWakeSuccess(c,java.time.LocalDate.now().toEpochDay());
    }

    public static synchronized void onWakeSuccess(Context c,long epochDay){
        ensure(c);
        if (epochDay <= 0L) return;
        LocalDate day = LocalDate.ofEpochDay(epochDay);
        SharedPreferences sp=p(c);
        if (Prefs.wasSuccessful(c, day) || lastGrowthDay(c, sp) == epochDay ||
                sp.getStringSet(COMPLETION_DAYS, Collections.emptySet()).contains(day.toString()) ||
                legacyTrainingDays(c).contains(day.toString())) return;
        SharedPreferences.Editor edit=sp.edit();
        grow(sp, edit, epochDay);
        edit.apply();
    }

    static synchronized Set<String> linkedTrainingDays(Context c) {
        Set<String> days = legacySharedDays(c);
        for (java.util.Map.Entry<String, ?> entry : p(c).getAll().entrySet()) {
            String key = entry.getKey();
            if (key.startsWith(OWNED_TRAINING) && entry.getValue() instanceof Long && (Long) entry.getValue() > 0L) {
                days.add(key.substring(key.lastIndexOf(':') + 1));
            }
        }
        return days;
    }

    static Set<String> legacySharedDays(Context c) {
        Set<String> days = new HashSet<>(p(c).getStringSet(TRAINING_DAYS, Collections.emptySet()));
        days.addAll(legacyTrainingDays(c));
        return days;
    }

    static synchronized boolean restoreTrainingDays(Context c, Set<String> incoming) {
        Set<String> days = legacySharedDays(c);
        return !days.addAll(incoming) || p(c).edit().putStringSet(TRAINING_DAYS, days).commit();
    }

    static synchronized boolean recordTrainingDay(Context c, LocalDate day) {
        ensure(c);
        SharedPreferences prefs = p(c);
        String value = day.toString();
        Set<String> completions = new HashSet<>(prefs.getStringSet(COMPLETION_DAYS, Collections.emptySet()));
        if (legacyTrainingDays(c).contains(value)) return true;
        boolean firstCompletion = completions.add(value);
        Set<String> days = legacySharedDays(c);
        if (!days.add(value) && !firstCompletion) return true;
        SharedPreferences.Editor edit = prefs.edit()
                .putStringSet(TRAINING_DAYS, days)
                .putStringSet(COMPLETION_DAYS, completions);
        long epochDay = day.toEpochDay();
        if (firstCompletion && !Prefs.wasSuccessful(c, day) && lastGrowthDay(c, prefs) != epochDay) increaseLevel(prefs, edit);
        return edit.commit();
    }

    static synchronized long updateOwnedTrainingDay(Context c, String owner, LocalDate day, long revision,
                                                     boolean present, boolean reward) {
        ensure(c);
        SharedPreferences prefs = p(c);
        String value = day.toString();
        String key = OWNED_TRAINING + owner + ":" + value;
        long previous = prefs.getLong(key, 0L);
        if (Math.abs(previous) >= revision) return previous;
        long stored = present ? revision : -revision;
        SharedPreferences.Editor edit = prefs.edit().putLong(key, stored);
        if (present && reward) {
            Set<String> completions = new HashSet<>(prefs.getStringSet(COMPLETION_DAYS, Collections.emptySet()));
            if (completions.add(value)) {
                edit.putStringSet(COMPLETION_DAYS, completions);
                if (!Prefs.wasSuccessful(c, day) && lastGrowthDay(c, prefs) != day.toEpochDay()
                        && !legacyTrainingDays(c).contains(value)) increaseLevel(prefs, edit);
            }
        }
        if (!edit.commit()) throw new IllegalStateException("Could not save the activity day");
        return stored;
    }

    static boolean isLocalTrainingState(String file, String key) {
        return FILE.equals(file) && key != null && (TRAINING_DAYS.equals(key) || COMPLETION_DAYS.equals(key) || key.startsWith(OWNED_TRAINING));
    }

    private static Set<String> legacyTrainingDays(Context c) {
        return c.getSharedPreferences(LEGACY_TRAINING_FILE, Context.MODE_PRIVATE)
                .getStringSet("days", Collections.emptySet());
    }

    private static long lastGrowthDay(Context c, SharedPreferences prefs) {
        return prefs.getLong("last_growth_epoch_day", Prefs.lastSuccessEpochDay(c));
    }

    private static void grow(SharedPreferences prefs, SharedPreferences.Editor edit, long epochDay) {
        edit.putLong("last_growth_epoch_day", epochDay);
        increaseLevel(prefs, edit);
    }

    private static void increaseLevel(SharedPreferences prefs, SharedPreferences.Editor edit) {
        long now = Math.max(1L, prefs.getLong("level", 1L));
        if(now<Long.MAX_VALUE)edit.putLong("level",now+1L);
    }

    // Keep form labels, progress, and sprite transitions on one timeline.
    private static final long[] MILESTONES={1L,7L,14L,30L,60L,180L,600L};
    private static final String[] FORM_NAMES={"竜の卵","火種","小さな炎","幼炎竜","天炎竜","恒星炎竜","無限炎竜"};

    static long finalFormLevel(){return MILESTONES[MILESTONES.length-1];}

    /** Form reached at this permanent level, shared by labels and artwork. */
    public static int artStage(long level){
        long lv=Math.max(1L,level);
        for(int i=0;i<MILESTONES.length-1;i++)if(lv<MILESTONES[i+1])return i;
        return MILESTONES.length-1;
    }

    /** Fraction of the transition from the current illustration to the next one. */
    public static float artTransitionProgress(long level){
        long lv=Math.max(1L,level);
        int stage=artStage(lv);
        if(stage>=MILESTONES.length-1)return 0f;
        long start=MILESTONES[stage],end=MILESTONES[stage+1];
        return Math.max(0f,Math.min(1f,(lv-start)/(float)(end-start)));
    }

    // Taller raised-wing poses use more of the portrait than the resting hatchling.
    // Reserve space for this movement while keeping the visible seated dragon growing.
    private static final float[] PORTRAIT_SIZE = {.55f, .59f, .62f, .66f, .84f, .89f, .94f};

    public static float visualScale(long level){
        int stage = artStage(level);
        if (stage < PORTRAIT_SIZE.length - 1) {
            float t = artTransitionProgress(level);
            return PORTRAIT_SIZE[stage] + (PORTRAIT_SIZE[stage + 1] - PORTRAIT_SIZE[stage]) * t;
        }
        double days = (double)level - finalFormLevel();
        return (float)(.94 + .02 * days / (days + 365.0));
    }

    public static long nextMilestone(long level){
        long lv=Math.max(1L,level);
        for(long milestone:MILESTONES)if(milestone>lv)return milestone;
        return 0L;
    }

    public static long remainingToNext(long level){
        long next=nextMilestone(level);
        return next==0L?0L:next-Math.max(1L,level);
    }

    /** Progress through the current permanent-growth milestone, from 0.0 to 1.0. */
    public static float progressToNext(long level){
        long lv=Math.max(1L,level),next=nextMilestone(lv);
        if(next==0L)return 1f;
        long start=1L;
        for(long milestone:MILESTONES){
            if(milestone>lv)break;
            start=milestone;
        }
        return Math.max(0f,Math.min(1f,(lv-start)/(float)(next-start)));
    }

    /** Appearance is permanent: a broken streak never shrinks the dragon. */
    public static long appearanceLevel(long permanentLevel,int currentStreak){
        return Math.max(1L,permanentLevel);
    }

    public static String appearanceDescriptor(Context c,long permanentLevel,int currentStreak){
        return descriptor(c,permanentLevel);
    }

    public static String growthDescriptor(Context c){return descriptor(c,level(c));}

    public static String growthDescriptor(Context c,long level){return descriptor(c,level);}

    private static String descriptor(Context c,long level){
        long lv=Math.max(1L,level);
        return I18n.tr(c,FORM_NAMES[artStage(lv)]);
    }
}
