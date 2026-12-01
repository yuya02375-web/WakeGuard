package jp.replift.training;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;

/** The camera receives an ordered list of planned sets and returns a completed prefix. */
final class CameraWorkout {
    static final int MAX_JSON_SIZE = 40_000;
    static final String CHECKPOINT_PREFS = "cameraWorkoutCheckpoint";
    static final String CHECKPOINT_STATE = "state";
    private static final int MAX_SETS = 120;
    private static final int MAX_KEY_SIZE = 256;
    private static final int MAX_COUNT = 9999;

    record Tally(int count, int left, int right) {
        static final Tally ZERO = new Tally(0, 0, 0);

        static Tally read(JSONObject item, boolean sides, String countKey, String leftKey, String rightKey) {
            if (sides) {
                int left = item.optInt(leftKey, 0);
                int right = item.optInt(rightKey, 0);
                if (left < 0 || right < 0 || left > MAX_COUNT || right > MAX_COUNT - left) return null;
                return new Tally(left + right, left, right);
            }
            int count = item.optInt(countKey, 0);
            return count >= 0 && count <= MAX_COUNT ? new Tally(count, 0, 0) : null;
        }

        JSONObject json(boolean sides) throws JSONException {
            JSONObject item = new JSONObject().put("count", count);
            if (sides) item.put("left", left).put("right", right);
            return item;
        }
    }

    record SetPlan(String key, String exercise, int target, int restSeconds, Tally initial) {
        boolean sides() { return PoseRepCounter.countsSides(exercise); }
    }

    record Checkpoint(List<Tally> completed, Tally partial, long activeMillis,
                      long restUntil, int plankMillis, boolean started) {}

    final List<SetPlan> sets;
    final boolean sounds;
    final boolean handsFree;
    final String appearance;
    final String signature;

    private CameraWorkout(List<SetPlan> sets, boolean sounds, boolean handsFree, String appearance) {
        this.sets = Collections.unmodifiableList(sets);
        this.sounds = sounds;
        this.handsFree = handsFree;
        this.appearance = appearance;
        JSONArray keys = new JSONArray();
        sets.forEach(set -> keys.put(set.key()));
        signature = keys.toString();
    }

    static CameraWorkout read(String json) {
        if (json == null || json.length() > MAX_JSON_SIZE) return null;
        try {
            JSONObject values = new JSONObject(json);
            JSONArray requested = values.getJSONArray("sets");
            if (requested.length() < 1 || requested.length() > MAX_SETS) return null;
            HashSet<String> keys = new HashSet<>();
            ArrayList<SetPlan> sets = new ArrayList<>(requested.length());
            for (int i = 0; i < requested.length(); i++) {
                JSONObject item = requested.getJSONObject(i);
                String key = item.getString("setKey");
                String exercise = item.getString("exercise");
                int target = item.getInt("target");
                int restSeconds = item.getInt("restSeconds");
                boolean sides = PoseRepCounter.countsSides(exercise);
                Tally initial = Tally.read(item, sides, "initialCount", "initialLeft", "initialRight");
                if (key.isEmpty() || key.length() > MAX_KEY_SIZE || !keys.add(key)
                        || !PoseRepCounter.supports(exercise) || initial == null
                        || target < 1 || target > (sides ? MAX_COUNT / 2 : MAX_COUNT)
                        || restSeconds < 0 || restSeconds > 300) return null;
                sets.add(new SetPlan(key, exercise, target, restSeconds, initial));
            }
            return new CameraWorkout(sets, values.optBoolean("sounds"), values.optBoolean("handsFree"),
                    values.optString("appearance", "system"));
        } catch (JSONException invalid) {
            return null;
        }
    }

    List<Tally> readCounts(String json) {
        if (json == null || json.length() > MAX_JSON_SIZE) return Collections.emptyList();
        try {
            JSONArray counts = new JSONArray(json);
            if (counts.length() > sets.size()) return Collections.emptyList();
            List<Tally> result = new ArrayList<>(counts.length());
            for (int i = 0; i < counts.length(); i++) {
                boolean sides = sets.get(i).sides();
                Object encoded = counts.get(i);
                Tally value;
                if (encoded instanceof JSONObject fields) {
                    value = Tally.read(fields, sides, "count", "left", "right");
                } else if (!sides && encoded instanceof Integer number && number <= MAX_COUNT) {
                    value = new Tally(number, 0, 0);
                } else {
                    return Collections.emptyList();
                }
                if (value == null || value.count() < 1) return Collections.emptyList();
                result.add(value);
            }
            return result;
        } catch (JSONException invalid) {
            return Collections.emptyList();
        }
    }

    String writeCounts(List<Tally> results) throws JSONException {
        JSONArray entries = new JSONArray();
        for (int i = 0; i < results.size(); i++) entries.put(results.get(i).json(sets.get(i).sides()));
        return entries.toString();
    }

    Tally readPartial(int index, String value) {
        if (index >= sets.size() || value == null || value.length() > 96) return null;
        try {
            return Tally.read(new JSONObject(value), sets.get(index).sides(), "count", "left", "right");
        } catch (JSONException invalid) {
            return null;
        }
    }

    JSONArray describeResults(List<Tally> results) throws JSONException {
        JSONArray value = new JSONArray();
        for (int i = 0; i < results.size(); i++) {
            value.put(describeTally(i, results.get(i)));
        }
        return value;
    }

    JSONObject describeTally(int index, Tally tally) throws JSONException {
        SetPlan set = sets.get(index);
        return tally.json(set.sides()).put("setKey", set.key());
    }

    String writeCheckpoint(String id, Checkpoint saved) throws JSONException {
        JSONObject value = new JSONObject().put("id", id).put("signature", signature)
                .put("completed", new JSONArray(writeCounts(saved.completed())))
                .put("activeMillis", saved.activeMillis()).put("restUntil", saved.restUntil())
                .put("plankMillis", saved.plankMillis()).put("started", saved.started());
        if (saved.partial() != null && saved.completed().size() < sets.size()) {
            value.put("partial", saved.partial().json(sets.get(saved.completed().size()).sides()));
        }
        return value.toString();
    }

    Checkpoint readCheckpoint(String id, String json) {
        if (id == null || json == null || json.length() > MAX_JSON_SIZE) return null;
        try {
            JSONObject value = new JSONObject(json);
            if (!id.equals(value.optString("id")) || !signature.equals(value.optString("signature"))) return null;
            JSONArray rawCounts = value.getJSONArray("completed");
            List<Tally> completed = readCounts(rawCounts.toString());
            if (rawCounts.length() != completed.size()) return null;
            JSONObject rawPartial = value.optJSONObject("partial");
            Tally partial = readPartial(completed.size(), rawPartial == null ? null : rawPartial.toString());
            return new Checkpoint(completed, partial, Math.max(0, value.optLong("activeMillis")),
                    Math.max(0, value.optLong("restUntil")),
                    Math.max(0, Math.min(999, value.optInt("plankMillis"))), value.optBoolean("started"));
        } catch (JSONException invalid) {
            return null;
        }
    }
}
