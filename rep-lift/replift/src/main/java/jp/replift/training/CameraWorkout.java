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
    private static final int MAX_SETS = 120;
    private static final int MAX_KEY_SIZE = 256;

    record SetPlan(String key, String exercise, int target, int restSeconds) {}

    final List<SetPlan> sets;
    final boolean sounds;
    final boolean handsFree;
    final String signature;

    private CameraWorkout(List<SetPlan> sets, boolean sounds, boolean handsFree) {
        this.sets = Collections.unmodifiableList(sets);
        this.sounds = sounds;
        this.handsFree = handsFree;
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
                if (key.isEmpty() || key.length() > MAX_KEY_SIZE || !keys.add(key)
                        || !PoseRepCounter.supports(exercise) || target < 1 || target > 9999
                        || restSeconds < 0 || restSeconds > 300) return null;
                sets.add(new SetPlan(key, exercise, target, restSeconds));
            }
            return new CameraWorkout(sets, values.optBoolean("sounds"), values.optBoolean("handsFree"));
        } catch (JSONException invalid) {
            return null;
        }
    }

    List<Integer> readCounts(String json) {
        if (json == null || json.length() > MAX_JSON_SIZE) return Collections.emptyList();
        try {
            JSONArray counts = new JSONArray(json);
            if (counts.length() > sets.size()) return Collections.emptyList();
            List<Integer> result = new ArrayList<>(counts.length());
            for (int i = 0; i < counts.length(); i++) {
                int count = counts.getInt(i);
                if (count < 1 || count > 9999) return Collections.emptyList();
                result.add(count);
            }
            return result;
        } catch (JSONException invalid) {
            return Collections.emptyList();
        }
    }

    JSONArray describeResults(List<Integer> results) throws JSONException {
        JSONArray value = new JSONArray();
        for (int i = 0; i < results.size(); i++) {
            value.put(new JSONObject().put("setKey", sets.get(i).key()).put("count", results.get(i)));
        }
        return value;
    }
}
