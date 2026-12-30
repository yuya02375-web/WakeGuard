package jp.wakeguard.alarm;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.Typeface;
import android.location.Address;
import android.location.Geocoder;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.*;
import android.text.*;
import android.view.*;
import android.widget.*;

import androidx.browser.customtabs.CustomTabsIntent;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;

public class ClockActivity extends Activity {
    private static java.lang.ref.WeakReference<ClockActivity> visibleInstance=new java.lang.ref.WeakReference<>(null);
    private static final String PREF = "clock_tools";
    private static final String KEY_ZONES = "world_zones";
    private static final String KEY_24H = "use_24h";
    private static final String KEY_SW_RUNNING = "sw_running";
    private static final String KEY_SW_BASE = "sw_base";
    private static final String KEY_SW_ELAPSED = "sw_elapsed";
    private static final String KEY_SW_LAPS = "sw_laps";
    private static final String KEY_SW_LAP_WALLS = "sw_lap_walls";
    private static final String KEY_SW_STOPPED_WALL = "sw_stopped_wall";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private LinearLayout root, body, stickyWorld;
    private FrameLayout localClockStage;
    private TextView localClock, localDetail, screenTitle, overviewLocalTime, overviewLocalDate;
    private ClockFaceActivity.AnalogFace localAnalog;
    private ImageButton screenAction, worldLayoutAction;
    private LinearLayout alarmTab, clockTab, recordsTab, settingsTab;
    private final LinkedHashMap<String, TextView> modeTabs = new LinkedHashMap<>();
    private Dialog zonePickerDialog;
    private EditText zoneSearchBox;
    private String googleClipboardBefore = "";
    private String mode = "world";
    private final LinkedHashMap<String, WorldRow> worldRows = new LinkedHashMap<>();

    private TextView stopwatchDisplay, stopwatchStateHint, lapList, lapStats;
    private Button copySplits;
    private Button stopwatchStartPause, stopwatchLapReset, stopwatchImport, stopwatchLapImport;
    private FrameLayout stopwatchStage;
    private ClockFaceActivity.AnalogFace stopwatchAnalog;

    private long pendingTimerSoundId = -1L;
    private static final int REQ_TIMER_SOUND = 7116;
    private static final int REQ_TIMER_NOTIFICATION = 7117;
    private static final int REQ_TIMER_VIDEO = 7118;
    private LinearLayout timerList;
    private TextView timerEmpty;
    private EditText quickHours, quickMinutes, quickSeconds, quickLabel;
    private TextView quickFolder;
    private String selectedQuickFolder=TimerStore.UNFILED;
    private static final String KEY_SAVED_TIMER_FOLDER="saved_timer_folder";
    private Button savedTimersButton;
    private Dialog savedTimersDialog;
    private TextView savedFolderSelector;
    private LinearLayout savedTimerRows;
    private String selectedSavedFolder=TimerStore.UNFILED;
    private Switch quickSave;
    private boolean normalizingQuickDuration = false;

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            try { updateLiveUi(); } catch (Throwable ignored) {}
            handler.postDelayed(this, 100L);
        }
    };

    private static final class WorldRow {
        FrameLayout stage;
        TextView time;
        ClockFaceActivity.AnalogFace analog;
        TextView detail;
        View overviewCard;
        String overviewName, overviewHint;
        WorldRow(FrameLayout s,TextView t,ClockFaceActivity.AnalogFace a,TextView d) { stage=s; time=t; analog=a; detail=d; }
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Ui.prepareActivity(this);
        TimerReceiver.ensureChannel(this);
        String requested = getIntent() == null ? null : getIntent().getStringExtra("mode");
        if (b != null) {
            mode = b.getString("clock_mode", "world");
            pendingTimerSoundId = b.getLong("pending_timer_sound_id", -1L);
        } else if (isIncomingTextIntent(getIntent())) {
            mode = "world";
        } else if (requested != null) {
            mode = requested;
        }
        buildShell();
        showMode(mode);
        if (b == null) handleIncomingSearchIntent(getIntent());
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putString("clock_mode", mode);
        outState.putLong("pending_timer_sound_id", pendingTimerSoundId);
    }

    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        setIntent(intent);
        if(isIncomingTextIntent(intent)||intent.getBooleanExtra("use_clipboard",false)||intent.hasExtra("import_text")){
            showMode("world");
            handleIncomingSearchIntent(intent);
            return;
        }
        String requested=intent==null?null:intent.getStringExtra("mode");
        if(requested!=null)showMode(requested);
    }

    private boolean isIncomingTextIntent(Intent i){
        if(i==null)return false;String a=i.getAction();
        return Intent.ACTION_PROCESS_TEXT.equals(a)||Intent.ACTION_SEND.equals(a);
    }

    private String incomingText(Intent i){
        if(i==null)return "";
        CharSequence x=null;
        if(Intent.ACTION_PROCESS_TEXT.equals(i.getAction()))x=i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
        else if(Intent.ACTION_SEND.equals(i.getAction()))x=i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if((x==null||x.length()==0)&&i.hasExtra("import_text"))x=i.getCharSequenceExtra("import_text");
        return x==null?"":x.toString().trim();
    }

    private void openZonePickerWithText(String text){
        if(text==null||text.trim().isEmpty())return;
        if(zonePickerDialog==null||!zonePickerDialog.isShowing())showZonePicker();
        if(zoneSearchBox!=null){zoneSearchBox.setText(text.trim());zoneSearchBox.setSelection(zoneSearchBox.length());}
    }

    private void handleIncomingSearchIntent(Intent i){
        if(i==null)return;
        String direct=incomingText(i);
        if(!direct.isEmpty()){handler.post(()->openZonePickerWithText(direct));return;}
        if(i.getBooleanExtra("use_clipboard",false)){
            handler.postDelayed(()->{String clip=clipboardText();if(!clip.isEmpty())openZonePickerWithText(clip);else Toast.makeText(this,I18n.tr(this,"コピーした文字がありません"),Toast.LENGTH_SHORT).show();},120L);
        }
    }

    @Override protected void onResume() {
        super.onResume();
        visibleInstance=new java.lang.ref.WeakReference<>(this);
        requestTimerNotificationPermissionIfNeeded();
        refreshRunningTimerNotifications();
        syncStopwatchNotification();
        applyGoogleClipboardSearchIfNeeded();
        if("world".equals(mode))applyWorldDisplayMode();
        if("timer".equals(mode))renderTimers();
        handler.removeCallbacks(ticker);
        handler.post(ticker);
    }

    @Override protected void onPause() {
        ClockActivity current=visibleInstance.get();if(current==this)visibleInstance.clear();
        super.onPause();
        handler.removeCallbacks(ticker);
    }

    static boolean showTimerVideoIfVisible(TimerStore.Entry e){
        ClockActivity a=visibleInstance.get();
        if(a==null||e==null)return false;
        try{if(a.isFinishing()||(Build.VERSION.SDK_INT>=17&&a.isDestroyed()))return false;}catch(Throwable ignored){}
        try{
            Intent open=new Intent(a,TimerVideoActivity.class).putExtra("videoUri",e.soundUri==null?"":e.soundUri).putExtra("label",e.label==null?"":e.label).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_NO_ANIMATION);
            a.runOnUiThread(()->{try{a.startActivity(open);a.overridePendingTransition(0,0);}catch(Throwable ignored){}});
            return true;
        }catch(Throwable t){return false;}
    }

    @Override public void onBackPressed() { navigateRoot("alarm"); }

    private void navigateRoot(String destination){
        if("alarm".equals(destination)){
            Intent home=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            Ui.launchNoAnimation(this,home);Ui.finishNoAnimation(this);return;
        }
        Intent next;
        if("records".equals(destination))next=new Intent(this,StatsActivity.class).putExtra("record_mode","streak").addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        else if("settings".equals(destination))next=new Intent(this,SystemSettingsActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        else return;
        Ui.launchNoAnimation(this,next);
        Ui.finishNoAnimation(this);
    }

    private android.content.SharedPreferences p() {
        return getSharedPreferences(PREF, MODE_PRIVATE);
    }

    private TextView text(String s, float sp, int color) {
        return Ui.text(this, s, sp, color);
    }

    private Button button(String s) { return Ui.button(this, s, false); }

    private void buildShell() {
        LinearLayout outer = new LinearLayout(this);
        outer.setOrientation(LinearLayout.VERTICAL);
        outer.setBackground(Ui.screenGradient(this));

        LinearLayout top = Ui.row(this);
        top.setPadding(Ui.dp(this,20),Ui.dp(this,15),Ui.dp(this,14),Ui.dp(this,7));
        LinearLayout heading=new LinearLayout(this);heading.setOrientation(LinearLayout.VERTICAL);
        TextView eyebrow=Ui.overline(this,I18n.tr(this,"時計ツール"));
        heading.addView(eyebrow);
        screenTitle = Ui.title(this, "時計", 26);
        heading.addView(screenTitle);
        top.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout actions=new LinearLayout(this);actions.setGravity(Gravity.CENTER_VERTICAL);
        worldLayoutAction = Ui.iconButton(this,R.drawable.ic_v292_action_grid,false,"時計のレイアウトを切り替え");
        worldLayoutAction.setVisibility(View.GONE);
        worldLayoutAction.setContentDescription(I18n.tr(this,"一覧 / 詳細を切り替え"));
        worldLayoutAction.setOnClickListener(v -> { p().edit().putBoolean("world_overview_v201", !worldOverview()).apply(); showMode("world"); });
        actions.addView(worldLayoutAction);
        screenAction = Ui.iconButton(this,R.drawable.ic_v292_action_add,true,"追加する");
        screenAction.setVisibility(View.GONE);
        screenAction.setOnClickListener(v -> showAddTimerDialog());
        actions.addView(screenAction);
        top.addView(actions);
        outer.addView(top);

        LinearLayout segmentRail=new LinearLayout(this);segmentRail.setGravity(Gravity.CENTER);segmentRail.setPadding(Ui.dp(this,4),Ui.dp(this,4),Ui.dp(this,4),Ui.dp(this,4));
        segmentRail.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,14,this));
        addModeTab(segmentRail,"world","世界");
        addModeTab(segmentRail,"timer","タイマー");
        addModeTab(segmentRail,"stopwatch","計測");
        LinearLayout.LayoutParams segmentParams=new LinearLayout.LayoutParams(-1,-2);segmentParams.setMargins(Ui.dp(this,20),Ui.dp(this,5),Ui.dp(this,20),Ui.dp(this,12));
        outer.addView(segmentRail,segmentParams);

        stickyWorld=new LinearLayout(this);stickyWorld.setOrientation(LinearLayout.VERTICAL);stickyWorld.setPadding(Ui.dp(this,20),Ui.dp(this,0),Ui.dp(this,20),Ui.dp(this,8));outer.addView(stickyWorld);

        localClock = new TextView(this); localClock.setVisibility(View.GONE);
        localDetail = new TextView(this); localDetail.setVisibility(View.GONE);
        localAnalog = new ClockFaceActivity.AnalogFace(this); localAnalog.setVisibility(View.GONE);

        ScrollView scroll = new ScrollView(this);
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(Ui.dp(this,20), Ui.dp(this,8), Ui.dp(this,20), Ui.dp(this,28));
        scroll.addView(body);
        outer.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout nav=rootNavigation("clock");
        outer.addView(nav);

        root = outer;
        setContentView(outer);
        Ui.applySystemBarInsets(this, outer);
    }

    private void addModeTab(LinearLayout rail,String key,String label){
        TextView tab=Ui.text(this,label,14,Ui.MUTED);
        tab.setGravity(Gravity.CENTER);tab.setMinHeight(Ui.dp(this,46));tab.setPadding(Ui.dp(this,8),0,Ui.dp(this,8),0);
        tab.setBackground(Ui.round(android.graphics.Color.TRANSPARENT,14,this));
        tab.setClickable(true);tab.setFocusable(true);tab.setOnClickListener(v->showMode(key));
        modeTabs.put(key,tab);rail.addView(tab,new LinearLayout.LayoutParams(0,-2,1));
    }

    private LinearLayout rootNavigation(String selected){
        LinearLayout nav=new LinearLayout(this);nav.setGravity(Gravity.CENTER);nav.setPadding(Ui.dp(this,8),Ui.dp(this,4),Ui.dp(this,8),Ui.dp(this,4));nav.setBackground(Ui.navigationSurface(this));
        alarmTab=Ui.bottomTab(this,"アラーム","alarm".equals(selected));
        clockTab=Ui.bottomTab(this,"時計","clock".equals(selected));
        recordsTab=Ui.bottomTab(this,"記録","records".equals(selected));
        settingsTab=Ui.bottomTab(this,"設定","settings".equals(selected));
        LinearLayout[] tabs={alarmTab,clockTab,recordsTab,settingsTab};
        for(LinearLayout tab:tabs)nav.addView(tab,new LinearLayout.LayoutParams(0,-2,1));
        alarmTab.setOnClickListener(v->navigateRoot("alarm"));
        clockTab.setOnClickListener(v->showMode(mode));
        recordsTab.setOnClickListener(v->navigateRoot("records"));
        settingsTab.setOnClickListener(v->navigateRoot("settings"));
        return nav;
    }

    private void openClockFace(String clockMode,String zone,long timerId){
        Intent i=new Intent(this,ClockFaceActivity.class).putExtra("clock_mode",clockMode);
        if(zone!=null)i.putExtra("zone",zone); if(timerId>=0)i.putExtra("timer_id",timerId);
        startActivity(i); overridePendingTransition(0,0);
    }

    private void showMode(String next) {
        mode = "timer".equals(next)||"stopwatch".equals(next)?next:"world";
        body.removeAllViews();body.setPadding(Ui.dp(this,20),Ui.dp(this,8),Ui.dp(this,20),Ui.dp(this,28));
        worldRows.clear();
        if(stickyWorld!=null){stickyWorld.removeAllViews();stickyWorld.setVisibility("world".equals(mode)?View.VISIBLE:View.GONE);}
        if(screenTitle!=null) screenTitle.setText(I18n.tr(this,"時計"));
        for(Map.Entry<String,TextView> entry:modeTabs.entrySet()){
            boolean selected=entry.getKey().equals(mode);TextView tab=entry.getValue();
            tab.setSelected(selected);
            tab.setTextColor(Ui.readableTextColor(selected ? Ui.ACCENT_2 : Ui.MUTED, selected ? Ui.SURFACE : Ui.BG_2));
            tab.setTypeface(Ui.designTypeface(selected ? Typeface.BOLD : Typeface.NORMAL));
            tab.setBackground(selected?Ui.roundStroke(Ui.SURFACE_2,Ui.ACCENT_2,10,this):Ui.round(android.graphics.Color.TRANSPARENT,10,this));
            if(Build.VERSION.SDK_INT>=21)tab.setElevation(selected?Ui.dp(this,1):0);
            String label=entry.getKey().equals("world")?"世界":entry.getKey().equals("timer")?"タイマー":"計測";
            tab.setContentDescription(I18n.tr(this,label)+(selected?"、"+I18n.tr(this,"選択中"):""));
        }
        if(worldLayoutAction!=null){
            boolean world="world".equals(mode);worldLayoutAction.setVisibility(world?View.VISIBLE:View.GONE);
            if(world){worldLayoutAction.setImageResource(worldOverview()?R.drawable.ic_v292_action_list:R.drawable.ic_v292_action_grid);worldLayoutAction.setContentDescription(I18n.tr(this,worldOverview()?"詳細表示に切り替え":"一覧表示に切り替え"));}
        }
        if(screenAction!=null){
            boolean hasAdd = "world".equals(mode) || "timer".equals(mode);
            screenAction.setVisibility(hasAdd?View.VISIBLE:View.GONE);
            screenAction.setOnClickListener(v -> { if("world".equals(mode)) showZonePicker(); else if("timer".equals(mode)) showAddTimerDialog(); });
        }
        if ("stopwatch".equals(mode)) buildStopwatch();
        else if ("timer".equals(mode)) buildTimer();
        else buildWorldClock();
        updateLiveUi();
    }

    private void updateLocalClock() {
        if(localClock==null||localDetail==null)return;
        ZonedDateTime now = ZonedDateTime.now();
        boolean h24 = p().getBoolean(KEY_24H, true);
        DateTimeFormatter tf = DateTimeFormatter.ofPattern(h24 ? "HH:mm:ss" : "hh:mm:ss a", I18n.locale(this));
        localClock.setText(now.format(tf));
        String offset = formatOffset(now.getOffset().getTotalSeconds());
        if(overviewLocalTime!=null){
            overviewLocalTime.setText(now.format(DateTimeFormatter.ofPattern(h24 ? "HH:mm" : "hh:mm a", I18n.locale(this))));
            overviewLocalDate.setText(now.format(DateTimeFormatter.ofPattern(I18n.datePattern(this,"full"), I18n.locale(this))));
        }
        localDetail.setText(now.format(DateTimeFormatter.ofPattern(I18n.datePattern(this,"full"), I18n.locale(this)))
                + "  ·  " + friendlyZoneName(now.getZone().getId())
                + "  ·  " + now.getZone().getId()
                + "  ·  UTC" + offset);
        if(localAnalog!=null){
            localAnalog.configure(p().getBoolean("analog_numbers",true),p().getBoolean("analog_ticks",true),p().getBoolean("analog_seconds",true),p().getInt("analog_number_scale",1));
            localAnalog.setHands(now.getHour()%12+now.getMinute()/60d,now.getMinute()+now.getSecond()/60d,now.getSecond()+now.getNano()/1_000_000_000d);
        }
    }

    private boolean worldOverview(){return p().getBoolean("world_overview_v201",true);}

    private Button timePlannerButton() {
        String label=lapLanguage("時差を調べる","Compare local times","시차 비교");
        Button open=Ui.ghostButton(this,label);
        open.setOnClickListener(v->{
            LinearLayout content=Ui.card(this);
            ScrollView scroller=new ScrollView(this);
            scroller.addView(content);
            LinearLayout controls=Ui.row(this),nav=Ui.row(this);
            Button date=Ui.ghostButton(this,""),time=Ui.ghostButton(this,"");
            Button prev=Ui.ghostButton(this,"−1h"),now=Ui.ghostButton(this,lapLanguage("今","Now","지금")),next=Ui.ghostButton(this,"+1h");
            for(Button b:new Button[]{date,time})controls.addView(b,new LinearLayout.LayoutParams(0,-2,1));
            for(Button b:new Button[]{prev,now,next})nav.addView(b,new LinearLayout.LayoutParams(0,-2,1));
            TextView reference=Ui.text(this,"",14,Ui.MUTED);
            content.addView(reference);content.addView(controls);content.addView(nav);
            content.addView(Ui.text(this,lapLanguage("都市を選ぶと基準が変わります","Choose a city as the reference","기준 도시를 선택하세요"),13,Ui.MUTED),Ui.gapTop(this,8));
            LinearLayout list=new LinearLayout(this);list.setOrientation(LinearLayout.VERTICAL);
            content.addView(list);
            ZonedDateTime[] at={ZonedDateTime.now().withSecond(0).withNano(0)};
            LinkedHashSet<String> zones=new LinkedHashSet<>();
            zones.add(ZoneId.systemDefault().getId());zones.addAll(loadZones());
            StringBuilder share=new StringBuilder();
            Runnable refresh=new Runnable(){
                public void run(){
                    ZonedDateTime base=at[0];
                    list.removeAllViews();share.setLength(0);
                    reference.setText(base.getZone().getId());
                    date.setText(base.format(DateTimeFormatter.ofPattern("yyyy/M/d",I18n.locale(ClockActivity.this))));
                    time.setText(base.format(DateTimeFormatter.ofPattern("HH:mm",I18n.locale(ClockActivity.this))));
                    for(String id:zones){
                        ZoneId zone;
                        try{zone=ZoneId.of(id);}catch(DateTimeException invalid){continue;}
                        ZonedDateTime local=base.withZoneSameInstant(zone);
                        int delta=(local.getOffset().getTotalSeconds()-base.getOffset().getTotalSeconds())/60;
                        String name=WorldCityCatalog.savedWorldLabel(ClockActivity.this,id,friendlyZoneName(id));
                        String stamp=local.format(DateTimeFormatter.ofPattern(p().getBoolean(KEY_24H,true)?"M/d EEE  HH:mm":"M/d EEE  h:mm a",I18n.locale(ClockActivity.this)));
                        String diff=delta==0?"":String.format(java.util.Locale.ROOT,"   %s%d:%02d",delta<0?"−":"+",Math.abs(delta)/60,Math.abs(delta)%60);
                        share.append(name).append("  ").append(stamp).append("\n");
                        TextView row=Ui.text(ClockActivity.this,(zone.equals(base.getZone())?"✓  ":"")+name+diff+"\n"+stamp,17,Ui.TEXT);
                        int pad=Ui.dp(ClockActivity.this,12);
                        row.setPadding(pad,pad,pad,pad);
                        row.setBackground(Ui.roundStroke(Ui.SURFACE_2,zone.equals(base.getZone())?Ui.ACCENT:Ui.BORDER,14,ClockActivity.this));
                        row.setOnClickListener(view->{at[0]=local;this.run();});
                        list.addView(row,Ui.gapTop(ClockActivity.this,6));
                    }
                }
            };
            prev.setOnClickListener(x->{at[0]=at[0].minusHours(1);refresh.run();});
            next.setOnClickListener(x->{at[0]=at[0].plusHours(1);refresh.run();});
            now.setOnClickListener(x->{at[0]=ZonedDateTime.now(at[0].getZone()).withSecond(0).withNano(0);refresh.run();});
            date.setOnClickListener(x->new DatePickerDialog(this,(picker,y,m,d)->{
                at[0]=ZonedDateTime.of(LocalDate.of(y,m+1,d),at[0].toLocalTime(),at[0].getZone());refresh.run();
            },at[0].getYear(),at[0].getMonthValue()-1,at[0].getDayOfMonth()).show());
            time.setOnClickListener(x->new TimePickerDialog(this,(picker,h,m)->{
                at[0]=at[0].withHour(h).withMinute(m);refresh.run();
            },at[0].getHour(),at[0].getMinute(),p().getBoolean(KEY_24H,true)).show());
            refresh.run();
            Ui.dialogBuilder(this).setTitle(label).setView(scroller).setNegativeButton(android.R.string.cancel,null)
                .setPositiveButton(lapLanguage("共有","Share","공유"),(d,w)->{
                    android.content.Intent send=new android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(android.content.Intent.EXTRA_TEXT,share.toString());
                    startActivity(android.content.Intent.createChooser(send,label));
                }).show();
        });
        return open;
    }

    private void buildWorldClock() {
        if(worldOverview()){
            if(stickyWorld!=null)stickyWorld.setVisibility(View.GONE);
            body.setPadding(Ui.dp(this,10),Ui.dp(this,4),Ui.dp(this,10),Ui.dp(this,6));
            buildWorldOverview();
            return;
        }
        if(stickyWorld!=null)stickyWorld.setVisibility(View.VISIBLE);
        body.setPadding(Ui.dp(this,22),Ui.dp(this,6),Ui.dp(this,22),Ui.dp(this,36));
        buildStickyWorldHeader();
        body.addView(timePlannerButton(),Ui.gapTop(this,4));

        LinearLayout setting=Ui.row(this);
        setting.setPadding(0,Ui.dp(this,8),0,Ui.dp(this,8));
        TextView label=text("24時間表示",15,Ui.TEXT); setting.addView(label,new LinearLayout.LayoutParams(0,-2,1));
        Switch h24=new Switch(this); h24.setChecked(p().getBoolean(KEY_24H,true));
        h24.setOnCheckedChangeListener((v,checked)->{p().edit().putBoolean(KEY_24H,checked).apply();updateLiveUi();WorldClockWidgetProvider.refreshAll(this);});
        setting.addView(h24); body.addView(setting); body.addView(Ui.divider(this));

        TextView hint=Ui.text(this,"時計をタップするとデジタル / アナログが一括で切り替わります",12,Ui.MUTED);
        hint.setPadding(0,Ui.dp(this,10),0,0);body.addView(hint);

        TextView cityHeader=Ui.sectionHeader(this,"登録した都市"); cityHeader.setPadding(0,Ui.dp(this,18),0,Ui.dp(this,6)); body.addView(cityHeader);
        LinkedHashSet<String> zones=loadZones();
        for(String zone:zones)addWorldCard(zone);
        applyWorldDisplayMode();
    }

    private void buildWorldOverview(){
        LinkedHashSet<String> zones=loadZones();
        LinearLayout localCard=Ui.card(this);
        localCard.setBackground(Ui.gradientRound(this,26,Ui.HERO_START,Ui.HERO_END));
        localCard.setPadding(Ui.dp(this,22),Ui.dp(this,19),Ui.dp(this,22),Ui.dp(this,19));
        TextView localEyebrow=Ui.overline(this,"現在の時刻");localEyebrow.setTextColor(Ui.HERO_TEXT);localCard.addView(localEyebrow);
        overviewLocalTime=Ui.title(this,"--:--",52);
        overviewLocalTime.setTextColor(Ui.HERO_TEXT);
        overviewLocalTime.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        localCard.addView(overviewLocalTime,Ui.gapTop(this,4));
        overviewLocalDate=Ui.text(this,"",13,Ui.MUTED);
        overviewLocalDate.setTextColor(Ui.HERO_TEXT);
        localCard.addView(overviewLocalDate,Ui.gapTop(this,3));
        body.addView(localCard,Ui.cardParams(this));
        body.addView(timePlannerButton(),Ui.gapTop(this,4));
        TextView citiesHeader=Ui.sectionHeader(this,"登録した都市");
        citiesHeader.setPadding(Ui.dp(this,8),Ui.dp(this,8),0,Ui.dp(this,12));
        body.addView(citiesHeader);
        ArrayList<String> validZones = new ArrayList<>();
        for (String zone : zones) {
            try {
                ZoneId.of(zone);
                validZones.add(zone);
            } catch (DateTimeException ignored) {
                // Skip obsolete or malformed IDs from saved data.
            }
        }
        android.content.res.Configuration config = getResources().getConfiguration();
        float readableWidth = (config.screenWidthDp - 40f) / Math.max(1f, config.fontScale);
        int columns = readableWidth >= 390f && validZones.size() > 4 ? 3 : (readableWidth >= 225f ? 2 : 1);
        int gap = Ui.dp(this, 8);
        for (int offset = 0; offset < validZones.size(); offset += columns) {
            LinearLayout row = new LinearLayout(this);
            row.setBaselineAligned(false);
            for (int col = 0; col < columns; col++) {
                int index = offset + col;
                View cell = index < validZones.size()
                        ? worldOverviewCard(validZones.get(index), columns) : new Space(this);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, -1, 1f);
                if (col > 0) params.setMarginStart(gap);
                row.addView(cell, params);
            }
            body.addView(row, Ui.gapTop(this, offset == 0 ? 0 : 8));
        }
    }

    private View worldOverviewCard(String zoneId, int columns) {
        LinearLayout card = Ui.card(this);
        card.setGravity(Gravity.CENTER);
        card.setPadding(Ui.dp(this, 10), Ui.dp(this, 13), Ui.dp(this, 10), Ui.dp(this, 12));

        String nameText = WorldCityCatalog.savedWorldLabel(this, zoneId, friendlyZoneName(zoneId));
        TextView name = Ui.title(this, nameText, columns == 3 ? 15 : 17);
        name.setGravity(Gravity.CENTER);
        name.setMaxLines(2);
        name.setEllipsize(TextUtils.TruncateAt.END);
        name.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        card.addView(name, new LinearLayout.LayoutParams(-1, -2));

        int maxTimeSize = columns == 1 ? 42 : columns == 2 ? 34 : 30;
        FrameLayout stage = new FrameLayout(this);
        stage.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        TextView time = text("--:--", maxTimeSize, Ui.TEXT);
        time.setTypeface(Typeface.MONOSPACE, Typeface.NORMAL);
        time.setGravity(Gravity.CENTER);
        time.setSingleLine(true);
        time.setAutoSizeTextTypeUniformWithConfiguration(15, maxTimeSize, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        ClockFaceActivity.AnalogFace analog = new ClockFaceActivity.AnalogFace(this);
        time.setVisibility(worldAnalog() ? View.GONE : View.VISIBLE);
        analog.setVisibility(worldAnalog() ? View.VISIBLE : View.GONE);
        stage.addView(time, new FrameLayout.LayoutParams(-1, -1));
        stage.addView(analog, new FrameLayout.LayoutParams(-1, -1));
        card.addView(stage, new LinearLayout.LayoutParams(-1, Ui.dp(this, columns == 3 ? 86 : 108)));

        TextView detail = text("", columns == 3 ? 11 : 12, Ui.readableTextColor(Ui.MUTED, Ui.SURFACE));
        detail.setGravity(Gravity.CENTER);
        detail.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        card.addView(detail, new LinearLayout.LayoutParams(-1, -2));
        card.setFocusable(true);
        card.setOnClickListener(v -> toggleWorldClockMode());
        card.setOnLongClickListener(v -> {
            openClockFace("world", zoneId, -1L);
            return true;
        });

        WorldRow worldRow = new WorldRow(stage, time, analog, detail);
        worldRow.overviewCard = card;
        worldRow.overviewName = nameText;
        worldRow.overviewHint = I18n.tr(this, "タップでデジタル / アナログ切替。長押しで拡大表示");
        worldRows.put(zoneId, worldRow);
        return card;
    }

    private String compactDayLabel(ZonedDateTime remote,ZonedDateTime local){
        long d=java.time.temporal.ChronoUnit.DAYS.between(local.toLocalDate(),remote.toLocalDate());
        if(d==0)return I18n.tr(this,"今日");if(d==1)return I18n.tr(this,"明日");if(d==-1)return I18n.tr(this,"昨日");
        return remote.format(DateTimeFormatter.ofPattern(I18n.datePattern(this,"short"),I18n.locale(this)));
    }

    private void buildStickyWorldHeader(){
        if(stickyWorld==null)return;
        stickyWorld.removeAllViews();
        stickyWorld.setBackground(Ui.gradientRound(this, 18, Ui.SURFACE, Ui.SURFACE_2));
        TextView here=Ui.text(this,"現在のタイムゾーン",12,Ui.MUTED);stickyWorld.addView(here);

        localClockStage=new FrameLayout(this);
        localClock=Ui.title(this,"",52);localClock.setTextColor(Ui.TEXT);localClock.setTypeface(Typeface.MONOSPACE,Typeface.NORMAL);localClock.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);localClock.setPadding(0,0,0,0);
        localAnalog=new ClockFaceActivity.AnalogFace(this);
        localClockStage.addView(localClock,new FrameLayout.LayoutParams(-1,-1));localClockStage.addView(localAnalog,new FrameLayout.LayoutParams(-1,-1));
        localClockStage.setClickable(true);localClockStage.setOnClickListener(v->toggleWorldClockMode());localClockStage.setOnLongClickListener(v->{openClockFace("world",ZoneId.systemDefault().getId(),-1L);return true;});
        localClock.setSingleLine(true);
        localClock.setAutoSizeTextTypeUniformWithConfiguration(20, 52, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        stickyWorld.addView(localClockStage,new LinearLayout.LayoutParams(-1,Ui.dp(this,68)));

        localDetail=Ui.text(this,"",12,Ui.MUTED);localDetail.setPadding(0,Ui.dp(this,2),0,Ui.dp(this,8));stickyWorld.addView(localDetail);
        TextView tapHint=Ui.text(this,"タップで表示切替  ·  長押しで大きく表示",11,Ui.MUTED_2);stickyWorld.addView(tapHint);
        View stickyDivider=Ui.divider(this); LinearLayout.LayoutParams stickyDividerLp=new LinearLayout.LayoutParams(-1,Ui.dp(this,1)); stickyDividerLp.setMargins(0,Ui.dp(this,8),0,0); stickyWorld.addView(stickyDivider,stickyDividerLp);
        updateLocalClock();
    }

    private boolean worldAnalog(){return p().getBoolean("clock_face_analog",false);}
    private void toggleWorldClockMode(){p().edit().putBoolean("clock_face_analog",!worldAnalog()).apply();applyWorldDisplayMode();updateWorldRows();updateLocalClock();}
    private void applyWorldDisplayMode(){
        boolean analog=worldAnalog();
        if(worldOverview()){for(WorldRow r:worldRows.values()){r.time.setVisibility(analog?View.GONE:View.VISIBLE);if(r.analog!=null)r.analog.setVisibility(analog?View.VISIBLE:View.GONE);}return;}
        if(localClockStage!=null){
            localClock.setVisibility(analog?View.GONE:View.VISIBLE);localAnalog.setVisibility(analog?View.VISIBLE:View.GONE);
            LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)localClockStage.getLayoutParams();lp.height=Ui.dp(this,analog?190:68);localClockStage.setLayoutParams(lp);
        }
        for(WorldRow r:worldRows.values()){
            r.time.setVisibility(analog?View.GONE:View.VISIBLE);r.analog.setVisibility(analog?View.VISIBLE:View.GONE);
            LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)r.stage.getLayoutParams();lp.height=Ui.dp(this,analog?160:48);r.stage.setLayoutParams(lp);
        }
    }

    private LinkedHashSet<String> loadZones() {
        String raw = p().getString(KEY_ZONES, "");
        LinkedHashSet<String> out = new LinkedHashSet<>();
        if (raw != null && !raw.isEmpty()) {
            for (String s : raw.split("\\n")) if (!s.isEmpty()) out.add(s);
        }
        if (out.isEmpty()) {
            out.add("Asia/Tokyo");
            out.add("Asia/Seoul");
            out.add("America/New_York");
            out.add("Europe/London");
            saveZones(out);
        }
        return out;
    }

    private void saveZones(Collection<String> zones) {
        StringBuilder b = new StringBuilder();
        for (String z : zones) { if (b.length() > 0) b.append('\n'); b.append(z); }
        p().edit().putString(KEY_ZONES, b.toString()).apply();
    }

    private void addWorldCard(String zoneId) {
        ZoneId zone; try{zone=ZoneId.of(zoneId);}catch(Throwable t){return;}
        LinearLayout row=new LinearLayout(this); row.setOrientation(LinearLayout.VERTICAL); row.setPadding(Ui.dp(this,15),Ui.dp(this,13),Ui.dp(this,15),Ui.dp(this,13));row.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,18,this));
        LinearLayout titleRow=new LinearLayout(this); titleRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout names=new LinearLayout(this);names.setOrientation(LinearLayout.VERTICAL);TextView name=text(WorldCityCatalog.savedWorldLabel(this,zoneId,friendlyZoneName(zoneId)),17,Ui.TEXT); name.setTypeface(null,Typeface.BOLD);names.addView(name);String country=localizedCountryName(zoneId);if(country!=null&&!country.isEmpty()){TextView countryView=new TextView(this);countryView.setText(country);countryView.setTextSize(11);countryView.setTextColor(Ui.ACCENT);names.addView(countryView,Ui.gapTop(this,1));}titleRow.addView(names,new LinearLayout.LayoutParams(0,-2,1));
        TextView remove=timerTextAction("削除",13,Ui.MUTED); remove.setOnClickListener(v->{LinkedHashSet<String> zones=loadZones();zones.remove(zoneId);saveZones(zones);WorldCityCatalog.saveWorldLabel(this,zoneId,null);showMode("world");}); titleRow.addView(remove);
        row.addView(titleRow);

        FrameLayout stage=new FrameLayout(this);
        TextView t=text("--:--:--",33,Ui.TEXT);t.setTypeface(Typeface.MONOSPACE,Typeface.NORMAL);t.setIncludeFontPadding(false);t.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);
        ClockFaceActivity.AnalogFace analog=new ClockFaceActivity.AnalogFace(this);analog.configure(p().getBoolean("analog_numbers",true),p().getBoolean("analog_ticks",true),p().getBoolean("analog_seconds",true),0);
        stage.addView(t,new FrameLayout.LayoutParams(-1,-1));stage.addView(analog,new FrameLayout.LayoutParams(-1,-1));
        stage.setClickable(true);stage.setOnClickListener(v->toggleWorldClockMode());stage.setOnLongClickListener(v->{openClockFace("world",zoneId,-1L);return true;});
        row.addView(stage,new LinearLayout.LayoutParams(-1,Ui.dp(this,48)));

        TextView d=text(zoneId,13,Ui.MUTED); row.addView(d,Ui.gapTop(this,2)); worldRows.put(zoneId,new WorldRow(stage,t,analog,d));
        body.addView(row,Ui.cardParams(this));
    }

    private void updateWorldRows() {
        if (!"world".equals(mode)) return;
        ZonedDateTime local = ZonedDateTime.now();
        int localOffset = local.getOffset().getTotalSeconds();
        boolean h24 = p().getBoolean(KEY_24H, true);
        DateTimeFormatter tf = DateTimeFormatter.ofPattern(h24 ? "HH:mm:ss" : "hh:mm:ss a", I18n.locale(this));
        DateTimeFormatter compactTf = DateTimeFormatter.ofPattern(h24 ? "HH:mm" : "h:mm a", I18n.locale(this));
        DateTimeFormatter df = DateTimeFormatter.ofPattern(I18n.datePattern(this,"short"), I18n.locale(this));
        for (Map.Entry<String, WorldRow> e : worldRows.entrySet()) {
            try {
                ZoneId z = ZoneId.of(e.getKey());
                ZonedDateTime now = ZonedDateTime.now(z);
                int offset = now.getOffset().getTotalSeconds();
                int diff = offset - localOffset;
                boolean dst = z.getRules().isDaylightSavings(now.toInstant());
                WorldRow r=e.getValue();
                r.time.setText(now.format(worldOverview()?compactTf:tf));
                if(r.analog!=null){r.analog.configure(p().getBoolean("analog_numbers",true),p().getBoolean("analog_ticks",true),p().getBoolean("analog_seconds",true),0);r.analog.setHands(now.getHour()%12+now.getMinute()/60d,now.getMinute()+now.getSecond()/60d,now.getSecond()+now.getNano()/1_000_000_000d);}
                if (r.overviewCard != null) {
                    String details = compactDayLabel(now, local) + "  ·  " + I18n.tr(this,"端末との差") + " " + formatDiff(diff);
                    r.detail.setText(details);
                    String description = r.overviewName + ", " + r.time.getText() + ", " + details + ". " + r.overviewHint;
                    if (!description.equals(r.overviewCard.getContentDescription())) {
                        r.overviewCard.setContentDescription(description);
                    }
                }
                else r.detail.setText(now.format(df)
                        + "  •  " + z.getId()
                        + "\nUTC" + formatOffset(offset)
                        + "  •  " + I18n.tr(this,"端末との差")+" " + formatDiff(diff)
                        + "  •  " + I18n.tr(this,"夏時間")+" " + (dst ? "ON" : "OFF"));
            } catch (Throwable ignored) {}
        }
    }

    private String friendlyZoneName(String id) {
        try {
            String x=android.icu.text.TimeZoneNames.getInstance(I18n.locale(this)).getExemplarLocationName(id);
            if(x!=null&&!x.trim().isEmpty())return x.trim();
        } catch(Throwable ignored) {}
        String last=id.contains("/")?id.substring(id.lastIndexOf('/')+1):id;last=last.replace('_',' ');
        Map<String,String> names=new HashMap<>();names.put("Asia/Tokyo","東京");names.put("Asia/Seoul","ソウル");names.put("America/New_York","ニューヨーク");names.put("America/Los_Angeles","ロサンゼルス");names.put("America/Chicago","シカゴ");names.put("Europe/London","ロンドン");names.put("Europe/Paris","パリ");names.put("Europe/Berlin","ベルリン");names.put("Asia/Dubai","ドバイ");names.put("Asia/Kolkata","デリー / インド");names.put("Asia/Bangkok","バンコク");names.put("Asia/Singapore","シンガポール");names.put("Asia/Hong_Kong","香港");names.put("Asia/Shanghai","上海");names.put("Australia/Sydney","シドニー");names.put("Pacific/Honolulu","ホノルル");
        return names.containsKey(id)?I18n.tr(this,names.get(id)):last;
    }

    private String countryCodeForZone(String id){
        try{
            String code=android.icu.util.TimeZone.getRegion(id);
            if(code!=null&&code.matches("[A-Z]{2}"))return code;
        }catch(Throwable ignored){}
        return "";
    }

    private String countryName(String code,Locale locale){
        if(code==null||code.length()!=2)return "";
        try{return new Locale("",code).getDisplayCountry(locale);}catch(Throwable ignored){return code;}
    }

    private String localizedCountryName(String zoneId){return countryName(countryCodeForZone(zoneId),I18n.locale(this));}

    private String normalizeSearch(String x){
        if(x==null)return "";
        try{x=java.text.Normalizer.normalize(x,java.text.Normalizer.Form.NFKC);}catch(Throwable ignored){}
        StringBuilder kana=new StringBuilder(x.length());
        for(int i=0;i<x.length();i++){char c=x.charAt(i);if(c>=0x3041&&c<=0x3096)c=(char)(c+0x60);kana.append(c);}
        x=kana.toString();
        try{x=java.text.Normalizer.normalize(x,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}+","");}catch(Throwable ignored){}
        return x.toLowerCase(Locale.ROOT).replace('_',' ').replaceAll("\\s+"," ").trim();
    }

    private String lightweightCityName(String id){
        if(id==null||id.isEmpty())return "";
        String last=id.contains("/")?id.substring(id.lastIndexOf('/')+1):id;
        return last.replace('_',' ');
    }

    private ArrayList<String> fastSelectableZones(){
        ArrayList<String> out=new ArrayList<>();
        try{
            Set<String> ids=android.icu.util.TimeZone.getAvailableIDs(android.icu.util.TimeZone.SystemTimeZoneType.CANONICAL_LOCATION,null,null);
            out.addAll(ids);
        }catch(Throwable ignored){
            for(String id:ZoneId.getAvailableZoneIds())if(id.contains("/")&&!id.startsWith("Etc/"))out.add(id);
        }
        return out;
    }

    private String countryAliases(String code){
        if("US".equals(code))return "usa us america united states アメリカ 米国 미국 미합중국";
        if("KR".equals(code))return "korea south korea republic of korea 韓国 한국 대한민국";
        if("JP".equals(code))return "japan 日本 일본";
        if("GB".equals(code))return "uk united kingdom britain england イギリス 英国 영국";
        if("CN".equals(code))return "china 中国 중국";
        if("TW".equals(code))return "taiwan 台湾 대만";
        if("AU".equals(code))return "australia オーストラリア 호주";
        if("CA".equals(code))return "canada カナダ 캐나다";
        if("IN".equals(code))return "india インド 인도";
        return "";
    }

    private String zoneSearchText(String id){
        String code=countryCodeForZone(id);
        StringBuilder b=new StringBuilder(id).append(' ').append(friendlyZoneName(id)).append(' ').append(code);
        b.append(' ').append(countryName(code,I18n.locale(this)));
        b.append(' ').append(countryName(code,Locale.JAPAN));
        b.append(' ').append(countryName(code,Locale.KOREA));
        b.append(' ').append(countryName(code,Locale.ENGLISH));
        b.append(' ').append(countryAliases(code));
        return normalizeSearch(b.toString());
    }

    private ArrayList<String> selectableZones(){
        ArrayList<String> out=new ArrayList<>();
        try{
            Set<String> ids=android.icu.util.TimeZone.getAvailableIDs(android.icu.util.TimeZone.SystemTimeZoneType.CANONICAL_LOCATION,null,null);
            out.addAll(ids);
        }catch(Throwable ignored){
            for(String id:ZoneId.getAvailableZoneIds())if(id.contains("/")&&!id.startsWith("Etc/"))out.add(id);
        }
        final HashMap<String,String> countryCache=new HashMap<>(),cityCache=new HashMap<>();
        Collections.sort(out,(a,b)->{
            String ca=countryCache.computeIfAbsent(a,k->localizedCountryName(k));
            String cb=countryCache.computeIfAbsent(b,k->localizedCountryName(k));
            int c=ca.compareToIgnoreCase(cb);if(c!=0)return c;
            String aa=cityCache.computeIfAbsent(a,k->friendlyZoneName(k));
            String bb=cityCache.computeIfAbsent(b,k->friendlyZoneName(k));
            return aa.compareToIgnoreCase(bb);
        });
        return out;
    }

    private ArrayList<String> countryTerms(String code){
        ArrayList<String> out=new ArrayList<>();
        if(code==null||code.isEmpty())return out;
        out.add(normalizeSearch(code));
        for(Locale l:new Locale[]{I18n.locale(this),Locale.JAPAN,Locale.KOREA,Locale.ENGLISH}){
            String n=normalizeSearch(countryName(code,l));if(!n.isEmpty()&&!out.contains(n))out.add(n);
        }
        String aliases=normalizeSearch(countryAliases(code));
        if(!aliases.isEmpty()){
            out.add(aliases);
            for(String x:aliases.split("\\s+"))if(x.length()>1&&!out.contains(x))out.add(x);
        }
        return out;
    }

    private int editDistance(String a,String b){
        a=normalizeSearch(a);b=normalizeSearch(b);if(a.equals(b))return 0;if(a.isEmpty())return b.length();if(b.isEmpty())return a.length();
        int[] prev=new int[b.length()+1],cur=new int[b.length()+1];for(int j=0;j<=b.length();j++)prev[j]=j;
        for(int i=1;i<=a.length();i++){cur[0]=i;char ca=a.charAt(i-1);for(int j=1;j<=b.length();j++){int cost=ca==b.charAt(j-1)?0:1;cur[j]=Math.min(Math.min(cur[j-1]+1,prev[j]+1),prev[j-1]+cost);}int[] t=prev;prev=cur;cur=t;}
        return prev[b.length()];
    }

    private int countryGuessScore(String q,String code){
        q=normalizeSearch(q);if(q.isEmpty())return 999;
        String full=normalizeSearch(code+" "+countryName(code,I18n.locale(this))+" "+countryName(code,Locale.JAPAN)+" "+countryName(code,Locale.KOREA)+" "+countryName(code,Locale.ENGLISH)+" "+countryAliases(code));
        if(full.equals(q))return 0;if(full.contains(q))return 1;
        int best=999;
        for(String term:countryTerms(code)){
            if(term.equals(q))return 0;
            if(term.startsWith(q)||q.startsWith(term))best=Math.min(best,1+Math.abs(term.length()-q.length())/3);
            best=Math.min(best,editDistance(q,term));
        }
        return best;
    }

    private ArrayList<String> guessCountryCodes(String q,ArrayList<String> all,int limit){
        LinkedHashSet<String> unique=new LinkedHashSet<>();for(String id:all){String c=countryCodeForZone(id);if(!c.isEmpty())unique.add(c);}
        ArrayList<String> codes=new ArrayList<>(unique);codes.sort((a,b)->Integer.compare(countryGuessScore(q,a),countryGuessScore(q,b)));
        ArrayList<String> out=new ArrayList<>();int threshold=Math.max(2,normalizeSearch(q).length()/3);
        for(String c:codes){int score=countryGuessScore(q,c);if(score<=threshold||out.size()<2){out.add(c);if(out.size()>=limit)break;}}
        return out;
    }

    private LinkedHashSet<String> regionCountryCodes(String q){
        q=normalizeSearch(q);LinkedHashSet<String> out=new LinkedHashSet<>();
        String[][] groups={
            {"asia アジア 아시아","JP","KR","CN","TW","HK","SG","TH","VN","PH","MY","ID","IN"},
            {"europe ヨーロッパ 欧州 유럽","GB","FR","DE","IT","ES","NL","BE","CH","AT","SE","NO","DK","FI","PL","GR","PT","IE"},
            {"north america 北米 북미","US","CA","MX"},
            {"south america 南米 남미","BR","AR","CL","PE","CO","UY"},
            {"africa アフリカ 아프리카","ZA","EG","MA","KE","NG","GH","ET"},
            {"oceania オセアニア 大洋州 오세아니아","AU","NZ","FJ","PG"},
            {"middle east 中東 중동","AE","SA","QA","IL","TR","JO","KW","OM","BH"}
        };
        for(String[] g:groups){for(String key:g[0].split(" ")){if(!key.isEmpty()&&(q.contains(normalizeSearch(key))||normalizeSearch(key).contains(q))){for(int i=1;i<g.length;i++)out.add(g[i]);return out;}}}
        return out;
    }

    private void addCountryZones(LinkedHashSet<String> target,Collection<String> codes,ArrayList<String> all,int perCountry,int total){
        HashMap<String,Integer> used=new HashMap<>();for(String id:all){String c=countryCodeForZone(id);if(!codes.contains(c))continue;int n=used.getOrDefault(c,0);if(n>=perCountry)continue;target.add(id);used.put(c,n+1);if(target.size()>=total)return;}
    }

    private ArrayList<String> fuzzyCityMatches(String q,ArrayList<String> all,int limit){
        q=normalizeSearch(q);if(q.length()<2)return new ArrayList<>();
        HashMap<String,Integer> score=new HashMap<>();ArrayList<String> copy=new ArrayList<>(all);
        for(String id:copy){String n=normalizeSearch(friendlyZoneName(id));score.put(id,n.contains(q)?0:editDistance(q,n));}
        copy.sort(Comparator.comparingInt(id->score.getOrDefault(id,999)));
        ArrayList<String> out=new ArrayList<>();int threshold=Math.max(2,q.length()/3);
        for(String id:copy){int d=score.getOrDefault(id,999);if(d<=threshold||out.size()<4){out.add(id);if(out.size()>=limit)break;}}return out;
    }

    private ArrayList<String> featuredZones(){
        return new ArrayList<>(Arrays.asList("Asia/Tokyo","Asia/Seoul","Asia/Shanghai","Asia/Singapore","Asia/Bangkok","Asia/Dubai","Europe/London","Europe/Paris","Europe/Berlin","Europe/Rome","America/New_York","America/Chicago","America/Denver","America/Los_Angeles","America/Toronto","America/Vancouver","America/Mexico_City","America/Sao_Paulo","America/Argentina/Buenos_Aires","Australia/Sydney","Australia/Perth","Pacific/Auckland","Africa/Cairo","Africa/Johannesburg"));
    }

    private String clipboardText(){
        try{android.content.ClipboardManager cm=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);if(cm!=null&&cm.hasPrimaryClip()){ClipData d=cm.getPrimaryClip();if(d!=null&&d.getItemCount()>0){CharSequence x=d.getItemAt(0).coerceToText(this);return x==null?"":x.toString().trim();}}}catch(Throwable ignored){}return "";
    }

    private android.graphics.Bitmap googleUseIcon(){
        int n=Ui.dp(this,48);android.graphics.Bitmap b=android.graphics.Bitmap.createBitmap(n,n,android.graphics.Bitmap.Config.ARGB_8888);
        android.graphics.Canvas c=new android.graphics.Canvas(b);android.graphics.Paint p=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);p.setColor(Color.WHITE);p.setStyle(android.graphics.Paint.Style.STROKE);p.setStrokeWidth(Math.max(3f,n*.07f));p.setStrokeCap(android.graphics.Paint.Cap.ROUND);
        float m=n*.23f;c.drawRect(m,n*.18f,n*.70f,n*.70f,p);c.drawLine(n*.36f,n*.80f,n*.80f,n*.80f,p);c.drawLine(n*.80f,n*.80f,n*.68f,n*.68f,p);c.drawLine(n*.80f,n*.80f,n*.68f,n*.92f,p);return b;
    }

    private void openGoogleCountrySearch(String query){
        googleClipboardBefore=clipboardText();String q=query==null?"":query.trim();if(q.isEmpty())q=I18n.tr(this,"国名が分からない場所");
        String url="https://www.google.com/search?q="+android.net.Uri.encode(q+" "+I18n.tr(this,"国名"));
        Intent back=new Intent(this,ClockActivity.class).putExtra("mode","world").putExtra("use_clipboard",true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent useClip=PendingIntent.getActivity(this,9127,back,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        try{
            int h=(int)(getResources().getDisplayMetrics().heightPixels*.72f);
            CustomTabsIntent tab=new CustomTabsIntent.Builder()
                    .setShowTitle(true)
                    .setInitialActivityHeightPx(h,CustomTabsIntent.ACTIVITY_HEIGHT_ADJUSTABLE)
                    .setActionButton(googleUseIcon(),I18n.tr(this,"コピーした文字を使う"),useClip,true)
                    .setShareState(CustomTabsIntent.SHARE_STATE_ON)
                    .build();
            tab.launchUrl(this,android.net.Uri.parse(url));
        }catch(Throwable t){
            try{startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(url)));}catch(Throwable ignored){Toast.makeText(this,I18n.tr(this,"ブラウザを開けません"),Toast.LENGTH_SHORT).show();}
        }
    }

    private void applyGoogleClipboardSearchIfNeeded(){
        if(zonePickerDialog==null||!zonePickerDialog.isShowing()||zoneSearchBox==null)return;
        String now=clipboardText();if(now.isEmpty()||now.equals(googleClipboardBefore)||now.length()>80)return;
        googleClipboardBefore=now;zoneSearchBox.setText(now);zoneSearchBox.setSelection(zoneSearchBox.length());
    }

    private void applyResolvedCountries(List<Address> addresses,EditText search,Button online){
        LinkedHashMap<String,String> found=new LinkedHashMap<>();
        if(addresses!=null)for(Address a:addresses){
            if(a==null)continue;String code=a.getCountryCode();if(code==null||code.trim().isEmpty())continue;code=code.trim().toUpperCase(Locale.ROOT);
            String label=countryName(code,I18n.locale(this));if(label==null||label.isEmpty())label=a.getCountryName();if(label==null||label.isEmpty())label=code;found.put(code,label);
        }
        online.setEnabled(true);online.setText(I18n.tr(this,"オンラインで場所を特定"));
        if(found.isEmpty()){Toast.makeText(this,I18n.tr(this,"オンライン候補が見つかりませんでした"),Toast.LENGTH_SHORT).show();return;}
        if(found.size()==1){String label=found.values().iterator().next();search.setText(label);search.setSelection(search.length());return;}
        ArrayList<String> codes=new ArrayList<>(found.keySet());String[] labels=new String[codes.size()];for(int i=0;i<codes.size();i++)labels[i]=found.get(codes.get(i));
        Ui.dialogBuilder(this).setTitle(I18n.tr(this,"国を選択")).setItems(labels,(d,which)->{search.setText(labels[which]);search.setSelection(search.length());}).setNegativeButton(I18n.tr(this,"キャンセル"),null).show();
    }

    private void onlinePlaceLookup(String raw,EditText search,Button online){
        String q=raw==null?"":raw.trim();if(q.isEmpty()){Toast.makeText(this,I18n.tr(this,"場所を入力してください"),Toast.LENGTH_SHORT).show();return;}
        if(!Geocoder.isPresent()){Toast.makeText(this,I18n.tr(this,"この端末ではオンライン場所検索を利用できません"),Toast.LENGTH_SHORT).show();return;}
        online.setEnabled(false);online.setText(I18n.tr(this,"検索中…"));Geocoder g=new Geocoder(this,I18n.locale(this));
        if(Build.VERSION.SDK_INT>=33){
            try{g.getFromLocationName(q,5,new Geocoder.GeocodeListener(){
                @Override public void onGeocode(List<Address> addresses){runOnUiThread(()->applyResolvedCountries(addresses,search,online));}
                @Override public void onError(String errorMessage){runOnUiThread(()->{online.setEnabled(true);online.setText(I18n.tr(ClockActivity.this,"オンラインで場所を特定"));Toast.makeText(ClockActivity.this,I18n.tr(ClockActivity.this,"オンライン候補が見つかりませんでした"),Toast.LENGTH_SHORT).show();});}
            });}catch(Throwable t){online.setEnabled(true);online.setText(I18n.tr(this,"オンラインで場所を特定"));}
        }else{
            Executors.newSingleThreadExecutor().execute(()->{List<Address> a=null;try{a=g.getFromLocationName(q,5);}catch(Throwable ignored){}final List<Address> r=a;runOnUiThread(()->applyResolvedCountries(r,search,online));});
        }
    }

    private boolean hasValidatedInternet(){
        try{
            ConnectivityManager cm=(ConnectivityManager)getSystemService(Context.CONNECTIVITY_SERVICE);
            if(cm==null)return false;
            android.net.Network network=cm.getActiveNetwork();
            if(network==null)return false;
            NetworkCapabilities caps=cm.getNetworkCapabilities(network);
            return caps!=null&&caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)&&caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        }catch(Throwable ignored){return false;}
    }

    private ArrayList<String> resolvedCountryCodes(List<Address> addresses){
        LinkedHashSet<String> codes=new LinkedHashSet<>();
        if(addresses!=null)for(Address a:addresses){
            if(a==null)continue;String code=a.getCountryCode();if(code==null)continue;code=code.trim().toUpperCase(Locale.ROOT);if(!code.isEmpty())codes.add(code);
        }
        return new ArrayList<>(codes);
    }

    private void resolveOnlineCountryHints(String raw,java.util.function.Consumer<ArrayList<String>> done){
        String q=raw==null?"":raw.trim();
        if(q.isEmpty()||!hasValidatedInternet()||!Geocoder.isPresent()){done.accept(new ArrayList<>());return;}
        Geocoder g=new Geocoder(this,I18n.locale(this));
        if(Build.VERSION.SDK_INT>=33){
            try{g.getFromLocationName(q,5,new Geocoder.GeocodeListener(){
                @Override public void onGeocode(List<Address> addresses){ArrayList<String> codes=resolvedCountryCodes(addresses);runOnUiThread(()->done.accept(codes));}
                @Override public void onError(String errorMessage){runOnUiThread(()->done.accept(new ArrayList<>()));}
            });}catch(Throwable t){done.accept(new ArrayList<>());}
        }else{
            new Thread(()->{List<Address> addresses=null;try{addresses=g.getFromLocationName(q,5);}catch(Throwable ignored){}ArrayList<String> codes=resolvedCountryCodes(addresses);runOnUiThread(()->done.accept(codes));},"WakeGuard-Geocoder").start();
        }
    }

    private String formatOffset(int totalSec) {
        int abs = Math.abs(totalSec); int h = abs / 3600; int m = (abs % 3600) / 60;
        return String.format(Locale.US, "%s%02d:%02d", totalSec >= 0 ? "+" : "-", h, m);
    }

    private String formatDiff(int sec) {
        if (sec == 0) return "±0:00";
        int abs = Math.abs(sec); int h = abs / 3600; int m = (abs % 3600) / 60;
        return String.format(Locale.US, "%s%d:%02d", sec > 0 ? "+" : "-", h, m);
    }

    private void showZonePicker() {
        final Dialog dialog=new Dialog(this);zonePickerDialog=dialog;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(Ui.dp(this,18),Ui.dp(this,18),Ui.dp(this,18),Ui.dp(this,14));box.setBackground(Ui.round(Ui.SURFACE,22,this));

        TextView title=text("都市 / タイムゾーンを追加",21,Ui.TEXT);title.setTypeface(null,Typeface.BOLD);box.addView(title);
        TextView subtitle=text("SeattleのようにIANAの代表都市名にない都市も検索できます。正式な全タイムゾーンも表示します",12,Ui.MUTED);subtitle.setPadding(0,Ui.dp(this,4),0,Ui.dp(this,12));box.addView(subtitle);

        LinearLayout searchRow=Ui.row(this);
        EditText search=new EditText(this);zoneSearchBox=search;search.setHint(I18n.tr(this,"日本語・English・한국어で都市 / 国 / タイムゾーンを検索"));search.setSingleLine(true);search.setTextSize(16);search.setPadding(Ui.dp(this,15),0,Ui.dp(this,15),0);Ui.styleInput(search,this,Ui.SURFACE_2,16);searchRow.addView(search,new LinearLayout.LayoutParams(0,Ui.dp(this,54),1));
        Button paste=Ui.ghostButton(this,"貼付");paste.setTextSize(12);paste.setOnClickListener(v->{String clip=clipboardText();if(clip.isEmpty())Toast.makeText(this,I18n.tr(this,"コピーした文字がありません"),Toast.LENGTH_SHORT).show();else{search.setText(clip);search.setSelection(search.length());}});LinearLayout.LayoutParams pp=new LinearLayout.LayoutParams(Ui.dp(this,68),Ui.dp(this,54));pp.setMargins(Ui.dp(this,8),0,0,0);searchRow.addView(paste,pp);box.addView(searchRow);

        HorizontalScrollView chipScroll=new HorizontalScrollView(this);chipScroll.setHorizontalScrollBarEnabled(false);LinearLayout chips=new LinearLayout(this);chips.setOrientation(LinearLayout.HORIZONTAL);chips.setPadding(0,Ui.dp(this,10),0,Ui.dp(this,7));chipScroll.addView(chips);box.addView(chipScroll,new LinearLayout.LayoutParams(-1,-2));
        for(String code:new String[]{"JP","KR","US","GB","AU","CA"}){
            String label=countryName(code,I18n.locale(this));if(label==null||label.isEmpty())continue;
            TextView chip=new TextView(this);chip.setText(label);chip.setTextColor(Ui.ACCENT);chip.setTextSize(12);chip.setGravity(Gravity.CENTER);chip.setPadding(Ui.dp(this,12),Ui.dp(this,7),Ui.dp(this,12),Ui.dp(this,7));chip.setMinHeight(Ui.dp(this,48));chip.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,14,this));chip.setClickable(true);chip.setOnClickListener(v->search.setText(label));
            LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(-2,-2);cp.setMargins(0,0,Ui.dp(this,8),0);chips.addView(chip,cp);
        }

        TextView suggestionTitle=text("おすすめ",12,Ui.MUTED);suggestionTitle.setTypeface(null,Typeface.BOLD);box.addView(suggestionTitle,Ui.gapTop(this,2));
        HorizontalScrollView suggestionScroll=new HorizontalScrollView(this);suggestionScroll.setHorizontalScrollBarEnabled(false);LinearLayout suggestionChips=new LinearLayout(this);suggestionChips.setOrientation(LinearLayout.HORIZONTAL);suggestionChips.setPadding(0,Ui.dp(this,7),0,Ui.dp(this,7));suggestionScroll.addView(suggestionChips);box.addView(suggestionScroll,new LinearLayout.LayoutParams(-1,-2));

        ListView list=new ListView(this);list.setBackgroundColor(Color.TRANSPARENT);list.setDivider(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));list.setDividerHeight(Ui.dp(this,8));list.setClipToPadding(false);list.setPadding(0,0,0,Ui.dp(this,6));box.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        TextView hybridHint=text("日本語・English・한국어の都市名を高速オフライン検索。正式なIANAタイムゾーンも検索します",10,Ui.MUTED_2);hybridHint.setGravity(Gravity.CENTER);hybridHint.setPadding(0,Ui.dp(this,4),0,Ui.dp(this,5));box.addView(hybridHint);
        Button google=Ui.button(this,"Googleで確認（アプリ内）",false);google.setOnClickListener(v->openGoogleCountrySearch(search.getText().toString()));box.addView(google,new LinearLayout.LayoutParams(-1,Ui.dp(this,48)));
        TextView googleHint=text("GoogleはIGNIDO Wakeの上に開きます。上の検索欄を残したまま確認でき、文字をコピーしてツールバーのボタンを押すか、選択した文字をIGNIDO Wakeへ直接渡せます",10,Ui.MUTED_2);googleHint.setGravity(Gravity.CENTER);googleHint.setPadding(0,Ui.dp(this,3),0,Ui.dp(this,6));box.addView(googleHint);
        Button cancel=Ui.button(this,"閉じる",false);cancel.setOnClickListener(v->dialog.dismiss());box.addView(cancel,new LinearLayout.LayoutParams(-1,Ui.dp(this,50)));
        dialog.setContentView(box);

        final ArrayList<String> all=new ArrayList<>();
        final ConcurrentHashMap<String,ArrayList<String>> onlineHintCache=new ConcurrentHashMap<>();
        final Set<String> onlineLookupRunning=ConcurrentHashMap.newKeySet();
        final Runnable[] pendingOnlineSearch=new Runnable[1];
        final HashMap<String,String> searchCache=new HashMap<>(),cityCache=new HashMap<>(),countryCache=new HashMap<>(),countryLabelCache=new HashMap<>(),displayCityCache=new HashMap<>();
        final HashMap<String,ArrayList<String>> countryTermsCache=new HashMap<>();
        final HashMap<String,ArrayList<String>> zonesByCountry=new HashMap<>();
        final ArrayList<String> filtered=new ArrayList<>();
        for(String id:featuredZones())filtered.add(id);
        ArrayAdapter<String> adapter=new ArrayAdapter<String>(this,android.R.layout.simple_list_item_1,filtered){
            @Override public View getView(int position,View convertView,android.view.ViewGroup parent){
                LinearLayout card;TextView city,countryView,nowText,detail;Object[] holder=null;
                if(convertView instanceof LinearLayout && convertView.getTag() instanceof Object[]){
                    holder=(Object[])convertView.getTag();card=(LinearLayout)convertView;city=(TextView)holder[0];countryView=(TextView)holder[1];nowText=(TextView)holder[2];detail=(TextView)holder[3];
                }else{
                    card=new LinearLayout(ClockActivity.this);card.setOrientation(LinearLayout.VERTICAL);card.setPadding(Ui.dp(ClockActivity.this,15),Ui.dp(ClockActivity.this,12),Ui.dp(ClockActivity.this,15),Ui.dp(ClockActivity.this,12));card.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,16,ClockActivity.this));
                    LinearLayout top=new LinearLayout(ClockActivity.this);top.setGravity(Gravity.CENTER_VERTICAL);
                    LinearLayout names=new LinearLayout(ClockActivity.this);names.setOrientation(LinearLayout.VERTICAL);
                    city=new TextView(ClockActivity.this);city.setTextSize(17);city.setTextColor(Ui.TEXT);city.setTypeface(null,Typeface.BOLD);names.addView(city);
                    countryView=new TextView(ClockActivity.this);countryView.setTextSize(12);countryView.setTextColor(Ui.ACCENT);names.addView(countryView,Ui.gapTop(ClockActivity.this,1));
                    top.addView(names,new LinearLayout.LayoutParams(0,-2,1));
                    nowText=new TextView(ClockActivity.this);nowText.setTextColor(Ui.TEXT);nowText.setTextSize(18);nowText.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);nowText.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);top.addView(nowText);card.addView(top);
                    detail=new TextView(ClockActivity.this);detail.setTextSize(11);detail.setTextColor(Ui.MUTED_2);card.addView(detail,Ui.gapTop(ClockActivity.this,5));
                    holder=new Object[]{city,countryView,nowText,detail};card.setTag(holder);
                }
                String item=getItem(position);
                String id=WorldCityCatalog.zoneOf(item);
                String cityLabel=WorldCityCatalog.labelOf(item,friendlyZoneName(id));city.setText(cityLabel);
                String code=WorldCityCatalog.countryOf(item,countryCache.getOrDefault(id,""));if(code==null||code.isEmpty())code=countryCodeForZone(id);String country=countryLabelCache.get(code);if(country==null||country.isEmpty())country=countryName(code,I18n.locale(ClockActivity.this));countryView.setText(country==null||country.isEmpty()?code:country);
                try{ZonedDateTime z=ZonedDateTime.now(ZoneId.of(id));nowText.setText(z.format(DateTimeFormatter.ofPattern(p().getBoolean(KEY_24H,true)?"HH:mm":"hh:mm a",I18n.locale(ClockActivity.this))));detail.setText("UTC"+formatOffset(z.getOffset().getTotalSeconds())+"  ·  "+id);}catch(Throwable t){nowText.setText("");detail.setText(id);}
                return card;
            }
        };
        list.setAdapter(adapter);

        final ExecutorService searchExecutor=Executors.newSingleThreadExecutor();final AtomicInteger searchGeneration=new AtomicInteger();final Runnable[] pendingSearch=new Runnable[1];final java.util.concurrent.atomic.AtomicBoolean indexReady=new java.util.concurrent.atomic.AtomicBoolean(false);final String[] queuedQuery=new String[]{""};
        final class SearchResult { final ArrayList<String> zones,codes; final String title; SearchResult(ArrayList<String> z,ArrayList<String> c,String t){zones=z;codes=c;title=t;} }
        final Runnable buildIndex=()->{
            ArrayList<String> built=fastSelectableZones();LinkedHashSet<String> uniqueCodes=new LinkedHashSet<>();
            for(String id:built){String code=countryCodeForZone(id);countryCache.put(id,code);if(!code.isEmpty()){uniqueCodes.add(code);zonesByCountry.computeIfAbsent(code,k->new ArrayList<>()).add(id);}cityCache.put(id,normalizeSearch(lightweightCityName(id)));}
            for(String code:uniqueCodes){String local=countryName(code,I18n.locale(this)),ja=countryName(code,Locale.JAPAN),ko=countryName(code,Locale.KOREA),en=countryName(code,Locale.ENGLISH);countryLabelCache.put(code,local);ArrayList<String> terms=new ArrayList<>();for(String x:new String[]{code,local,ja,ko,en}){String n=normalizeSearch(x);if(!n.isEmpty()&&!terms.contains(n))terms.add(n);}String aliases=normalizeSearch(countryAliases(code));if(!aliases.isEmpty()){if(!terms.contains(aliases))terms.add(aliases);for(String x:aliases.split("\\s+"))if(x.length()>1&&!terms.contains(x))terms.add(x);}countryTermsCache.put(code,terms);}
            for(String id:built){String code=countryCache.getOrDefault(id,"");StringBuilder b=new StringBuilder(id).append(' ').append(lightweightCityName(id)).append(' ').append(code);for(String term:countryTermsCache.getOrDefault(code,new ArrayList<>()))b.append(' ').append(term);searchCache.put(id,normalizeSearch(b.toString()));}
            all.addAll(built);indexReady.set(true);
        };
        searchExecutor.execute(buildIndex);
        final java.util.function.Consumer<String> requestSearch=(raw)->{
            final String q=normalizeSearch(raw);queuedQuery[0]=q;final int generation=searchGeneration.incrementAndGet();
            searchExecutor.execute(()->{
                if(!indexReady.get()){return;}
                if(generation!=searchGeneration.get())return;
                LinkedHashSet<String> results=new LinkedHashSet<>();ArrayList<String> guessed=new ArrayList<>();String titleKey="おすすめ";LinkedHashSet<String> regionCodes=regionCountryCodes(q);ArrayList<String> onlineCodes=onlineHintCache.get(q);if(onlineCodes==null)onlineCodes=new ArrayList<>();
                if(q.isEmpty()){
                    for(String id:featuredZones())if(all.contains(id))results.add(id);
                }else{
                    ArrayList<String> direct=new ArrayList<>();for(String id:all){String cached=searchCache.get(id);if(cached!=null&&cached.contains(q))direct.add(id);}
                    direct.sort((a,b)->{String ca=normalizeSearch(countryLabelCache.getOrDefault(countryCache.getOrDefault(a,""),"")),cb=normalizeSearch(countryLabelCache.getOrDefault(countryCache.getOrDefault(b,""),""));boolean ae=ca.equals(q),be=cb.equals(q);if(ae!=be)return ae?-1:1;String aa=cityCache.getOrDefault(a,""),bb=cityCache.getOrDefault(b,"");boolean as=aa.startsWith(q),bs=bb.startsWith(q);if(as!=bs)return as?-1:1;return aa.compareTo(bb);});
                    results.addAll(direct);
                    if(!onlineCodes.isEmpty()){for(String code:onlineCodes){if(!guessed.contains(code))guessed.add(code);ArrayList<String> zs=zonesByCountry.get(code);if(zs==null)continue;int n=0;for(String id:zs){results.add(id);if(++n>=12||results.size()>=90)break;}if(results.size()>=90)break;}}
                    if(!regionCodes.isEmpty()){
                        titleKey="地域からの候補";for(String code:regionCodes){ArrayList<String> zs=zonesByCountry.get(code);if(zs==null)continue;int n=0;for(String id:zs){results.add(id);if(++n>=4||results.size()>=80)break;}if(results.size()>=80)break;}guessed.addAll(regionCodes);
                    }else{
                        HashMap<String,Integer> scores=new HashMap<>();ArrayList<String> codes=new ArrayList<>(countryTermsCache.keySet());int threshold=Math.max(2,q.length()/3);
                        for(String code:codes){int best=999;for(String term:countryTermsCache.getOrDefault(code,new ArrayList<>())){if(term.equals(q)){best=0;break;}if(term.contains(q))best=Math.min(best,1);else if(term.startsWith(q)||q.startsWith(term))best=Math.min(best,1+Math.abs(term.length()-q.length())/3);if(q.length()>=2)best=Math.min(best,editDistance(q,term));}scores.put(code,best);}
                        codes.sort(Comparator.comparingInt(c->scores.getOrDefault(c,999)));for(String code:codes){int score=scores.getOrDefault(code,999);if(score<=threshold||guessed.size()<2){guessed.add(code);if(guessed.size()>=4)break;}}
                        boolean exactCountry=false;for(String c:guessed){for(String term:countryTermsCache.getOrDefault(c,new ArrayList<>()))if(term.equals(q)){exactCountry=true;break;}if(exactCountry)break;}
                        titleKey=exactCountry?"関連する国":"もしかして";
                        if(direct.size()<35){for(String code:guessed){ArrayList<String> zs=zonesByCountry.get(code);if(zs==null)continue;int n=0;for(String id:zs){results.add(id);if(++n>=8||results.size()>=90)break;}if(results.size()>=90)break;}}
                        if(q.length()>=2&&direct.size()<12){ArrayList<String> candidates=new ArrayList<>(all);HashMap<String,Integer> dists=new HashMap<>();for(String id:candidates){String n=cityCache.getOrDefault(id,"");dists.put(id,n.contains(q)?0:editDistance(q,n));}candidates.sort(Comparator.comparingInt(id->dists.getOrDefault(id,999)));int lim=0;for(String id:candidates){int d=dists.getOrDefault(id,999);if(d<=threshold||lim<4){results.add(id);if(++lim>=10)break;}}}
                    }
                    if(results.size()<16)for(String id:featuredZones())if(all.contains(id))results.add(id);
                }
                ArrayList<String> out=new ArrayList<>();int limit=q.isEmpty()?34:70;
                if(q.isEmpty()){for(WorldCityCatalog.Entry e:WorldCityCatalog.popular(this,12)){out.add(WorldCityCatalog.encode(e));if(out.size()>=limit)break;}}
                else{for(WorldCityCatalog.Entry e:WorldCityCatalog.search(this,q,52)){out.add(WorldCityCatalog.encode(e));if(out.size()>=limit)break;}}
                for(String id:results){if(out.size()>=limit)break;out.add(id);}
                SearchResult result=new SearchResult(out,new ArrayList<>(guessed),titleKey);
                handler.post(()->{if(generation!=searchGeneration.get()||zonePickerDialog!=dialog)return;filtered.clear();filtered.addAll(result.zones);adapter.notifyDataSetChanged();suggestionChips.removeAllViews();suggestionTitle.setText(I18n.tr(this,result.title));int chipCount=0;for(String code:result.codes){if(chipCount>=6)break;String label=countryLabelCache.get(code);if(label==null||label.isEmpty())label=countryName(code,I18n.locale(this));if(label==null||label.isEmpty())continue;TextView chip=new TextView(this);chip.setText(label);chip.setTextColor(Ui.ACCENT);chip.setTextSize(12);chip.setTypeface(null,Typeface.BOLD);chip.setGravity(Gravity.CENTER);chip.setPadding(Ui.dp(this,11),Ui.dp(this,6),Ui.dp(this,11),Ui.dp(this,6));chip.setMinHeight(Ui.dp(this,48));chip.setBackground(Ui.roundStroke(Ui.SURFACE_3,Ui.BORDER,13,this));final String chipLabel=label;chip.setOnClickListener(v->search.setText(chipLabel));LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(-2,-2);cp.setMargins(0,0,Ui.dp(this,7),0);suggestionChips.addView(chip,cp);chipCount++;}
                    if(q.isEmpty()){for(String code:new String[]{"US","KR","JP","GB","FR","DE","AU","CA"}){String label=countryLabelCache.get(code);if(label==null||label.isEmpty())label=countryName(code,I18n.locale(this));TextView chip=new TextView(this);chip.setText(label);chip.setTextColor(Ui.ACCENT);chip.setTextSize(12);chip.setGravity(Gravity.CENTER);chip.setPadding(Ui.dp(this,11),Ui.dp(this,6),Ui.dp(this,11),Ui.dp(this,6));chip.setMinHeight(Ui.dp(this,48));chip.setBackground(Ui.roundStroke(Ui.SURFACE_3,Ui.BORDER,13,this));final String chipLabel=label;chip.setOnClickListener(v->search.setText(chipLabel));LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(-2,-2);cp.setMargins(0,0,Ui.dp(this,7),0);suggestionChips.addView(chip,cp);}}
                    suggestionTitle.setVisibility(q.isEmpty()||chipCount>0?View.VISIBLE:View.GONE);suggestionScroll.setVisibility(q.isEmpty()||chipCount>0?View.VISIBLE:View.GONE);
                });
            });
        };
        search.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int a){}public void onTextChanged(CharSequence s,int st,int b,int c){if(pendingSearch[0]!=null)handler.removeCallbacks(pendingSearch[0]);if(pendingOnlineSearch[0]!=null)handler.removeCallbacks(pendingOnlineSearch[0]);final String q=s==null?"":s.toString();final String onlineKey=normalizeSearch(q);pendingSearch[0]=()->{if(indexReady.get())requestSearch.accept(q);else{queuedQuery[0]=normalizeSearch(q);final int generation=searchGeneration.incrementAndGet();searchExecutor.execute(()->{if(!indexReady.get())return;final String latest=queuedQuery[0];handler.post(()->{if(generation==searchGeneration.get()&&zonePickerDialog==dialog)requestSearch.accept(latest);});});}};handler.postDelayed(pendingSearch[0],q.trim().isEmpty()?0L:18L);if(onlineKey.length()>=2&&!onlineHintCache.containsKey(onlineKey)){pendingOnlineSearch[0]=()->{if(zonePickerDialog!=dialog||!hasValidatedInternet()||!Geocoder.isPresent()||onlineHintCache.containsKey(onlineKey)||!onlineLookupRunning.add(onlineKey))return;resolveOnlineCountryHints(q,codes->{onlineLookupRunning.remove(onlineKey);if(zonePickerDialog!=dialog||!normalizeSearch(search.getText().toString()).equals(onlineKey))return;if(codes!=null&&!codes.isEmpty()){onlineHintCache.put(onlineKey,codes);requestSearch.accept(q);}});};handler.postDelayed(pendingOnlineSearch[0],350L);}}public void afterTextChanged(Editable e){}});
        list.setOnItemClickListener((a,v,pos,id)->{String item=filtered.get(pos),z=WorldCityCatalog.zoneOf(item),label=WorldCityCatalog.labelOf(item,friendlyZoneName(z));LinkedHashSet<String> zones=loadZones();zones.add(z);saveZones(zones);WorldCityCatalog.saveWorldLabel(this,z,label);dialog.dismiss();showMode("world");});
        dialog.setOnDismissListener(d->{searchGeneration.incrementAndGet();searchExecutor.shutdownNow();if(pendingSearch[0]!=null)handler.removeCallbacks(pendingSearch[0]);if(pendingOnlineSearch[0]!=null)handler.removeCallbacks(pendingOnlineSearch[0]);if(zonePickerDialog==dialog){zonePickerDialog=null;zoneSearchBox=null;}});
        dialog.show();Window w=dialog.getWindow();if(w!=null){w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));w.setDimAmount(.72f);w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);w.setLayout((int)(getResources().getDisplayMetrics().widthPixels*.94f),(int)(getResources().getDisplayMetrics().heightPixels*.91f));}
        final int initialGeneration=searchGeneration.incrementAndGet();searchExecutor.execute(()->{if(!indexReady.get())return;handler.post(()->{if(initialGeneration==searchGeneration.get()&&zonePickerDialog==dialog)requestSearch.accept(queuedQuery[0]);});});
    }

    private boolean stopwatchAnalog(){ return p().getBoolean("stopwatch_face_analog",false); }
    private void toggleStopwatchFace(){ p().edit().putBoolean("stopwatch_face_analog",!stopwatchAnalog()).apply(); applyStopwatchFaceMode(); updateStopwatch(); }
    private void applyStopwatchFaceMode(){
        if(stopwatchStage==null||stopwatchDisplay==null||stopwatchAnalog==null)return;
        boolean analog=stopwatchAnalog();
        stopwatchDisplay.setVisibility(analog?View.GONE:View.VISIBLE);
        stopwatchAnalog.setVisibility(analog?View.VISIBLE:View.GONE);
        android.view.ViewGroup.LayoutParams raw=stopwatchStage.getLayoutParams();
        if(raw!=null){raw.height=Ui.dp(this,analog?240:172);stopwatchStage.setLayoutParams(raw);}
    }

    private void buildStopwatch() {
        stopwatchStage=new FrameLayout(this);
        stopwatchDisplay=text("00:00:00.00",46,Ui.TEXT);
        stopwatchDisplay.setTypeface(Typeface.MONOSPACE,Typeface.NORMAL);stopwatchDisplay.setIncludeFontPadding(false);stopwatchDisplay.setGravity(Gravity.CENTER); stopwatchDisplay.setPadding(0,Ui.dp(this,18),0,Ui.dp(this,14));stopwatchDisplay.setSingleLine(true);stopwatchDisplay.setAutoSizeTextTypeUniformWithConfiguration(24,46,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        stopwatchAnalog=new ClockFaceActivity.AnalogFace(this);
        stopwatchAnalog.configure(p().getBoolean("analog_numbers",true),p().getBoolean("analog_ticks",true),p().getBoolean("analog_seconds",true),p().getInt("analog_number_scale",1));
        stopwatchStage.addView(stopwatchDisplay,new FrameLayout.LayoutParams(-1,-1));
        stopwatchStage.addView(stopwatchAnalog,new FrameLayout.LayoutParams(-1,-1));
        stopwatchStage.setClickable(true);stopwatchStage.setLongClickable(true);
        stopwatchStage.setOnClickListener(v->toggleStopwatchFace());
        stopwatchStage.setOnLongClickListener(v->{openClockFace("stopwatch",null,-1L);return true;});
        TextView stopwatchCaption=Ui.overline(this,I18n.tr(this,"計測 / ラップ"));stopwatchCaption.setPadding(Ui.dp(this,4),0,0,Ui.dp(this,8));body.addView(stopwatchCaption);
        stopwatchStage.setBackground(Ui.gradientRound(this,26,Ui.SURFACE,Ui.SURFACE_2));
        body.addView(stopwatchStage,new LinearLayout.LayoutParams(-1,Ui.dp(this,224)));
        stopwatchStateHint=Ui.text(this,I18n.tr(this,"停止中")+"  ·  "+I18n.tr(this,"タップで表示切替、長押しで全画面"),11,Ui.MUTED_2);stopwatchStateHint.setGravity(Gravity.CENTER);body.addView(stopwatchStateHint,Ui.gapTop(this,8));
        LinearLayout row=new LinearLayout(this); row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(0,Ui.dp(this,24),0,0);
        stopwatchLapReset=Ui.button(this,"リセット",false); row.addView(stopwatchLapReset,new LinearLayout.LayoutParams(0,Ui.dp(this,56),1));row.addView(new View(this),new LinearLayout.LayoutParams(Ui.dp(this,12),1));
        stopwatchStartPause=Ui.button(this,"スタート",true); row.addView(stopwatchStartPause,new LinearLayout.LayoutParams(0,Ui.dp(this,56),1)); body.addView(row);
        stopwatchStartPause.setOnClickListener(v->toggleStopwatch()); stopwatchLapReset.setOnClickListener(v->lapOrReset());
        TextView logHeader=Ui.sectionHeader(this,"記録");
        body.addView(logHeader,Ui.gapTop(this,28));
        LinearLayout importRow=new LinearLayout(this);importRow.setGravity(Gravity.CENTER_VERTICAL);importRow.setPadding(0,Ui.dp(this,6),0,0);
        stopwatchImport=Ui.button(this,"時間記録に追加",false);stopwatchImport.setOnClickListener(v->importStoppedStopwatch());importRow.addView(stopwatchImport,new LinearLayout.LayoutParams(0,Ui.dp(this,48),1));
        stopwatchLapImport=Ui.ghostButton(this,"ラップから追加");stopwatchLapImport.setOnClickListener(v->showLapImportPicker());importRow.addView(stopwatchLapImport,new LinearLayout.LayoutParams(0,Ui.dp(this,48),1));body.addView(importRow);
        Button timeLog=Ui.ghostButton(this,"時間記録を開く");timeLog.setOnClickListener(v->startActivity(new Intent(this,TimeLogActivity.class)));LinearLayout.LayoutParams tlp=new LinearLayout.LayoutParams(-1,Ui.dp(this,48));tlp.setMargins(0,Ui.dp(this,4),0,0);body.addView(timeLog,tlp);
        lapStats=text("",15,Ui.TEXT);
        lapStats.setTypeface(Typeface.DEFAULT_BOLD);
        body.addView(lapStats,Ui.gapTop(this,14));
        copySplits=Ui.ghostButton(this,lapLanguage("ラップ一覧をコピー","Copy all laps","랩 복사"));
        copySplits.setOnClickListener(v->{
            android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            if(clipboard==null||lapList==null)return;
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("IGNIDO Wake",lapStats.getText()+"\n"+lapList.getText()));
            if(android.os.Build.VERSION.SDK_INT<33)Toast.makeText(this,lapLanguage("コピーしました","Copied","복사했습니다"),Toast.LENGTH_SHORT).show();
        });
        body.addView(copySplits,Ui.gapTop(this,6));
        lapList=text("",15,Ui.MUTED); lapList.setTypeface(Typeface.MONOSPACE); lapList.setPadding(0,Ui.dp(this,18),0,Ui.dp(this,8)); body.addView(lapList); renderLaps();
        applyStopwatchFaceMode();updateStopwatch();
    }

    private long stopwatchElapsed() {
        android.content.SharedPreferences sp = p();
        long saved = sp.getLong(KEY_SW_ELAPSED, 0L);
        if (!sp.getBoolean(KEY_SW_RUNNING, false)) return saved;
        long base = sp.getLong(KEY_SW_BASE, SystemClock.elapsedRealtime());
        long now = SystemClock.elapsedRealtime();
        if (base > now) {
            sp.edit().putBoolean(KEY_SW_RUNNING,false).putLong(KEY_SW_BASE,0L).apply();
            return saved;
        }
        return saved + Math.max(0L, now - base);
    }

    private void toggleStopwatch() {
        android.content.SharedPreferences sp = p();
        if (sp.getBoolean(KEY_SW_RUNNING, false)) {
            long elapsed = stopwatchElapsed();
            sp.edit().putBoolean(KEY_SW_RUNNING,false).putLong(KEY_SW_ELAPSED,elapsed).putLong(KEY_SW_BASE,0L).putLong(KEY_SW_STOPPED_WALL,System.currentTimeMillis()).apply();
        } else {
            sp.edit().putBoolean(KEY_SW_RUNNING,true).putLong(KEY_SW_BASE,SystemClock.elapsedRealtime()).apply();
        }
        updateStopwatch(); syncStopwatchNotification(); try{WidgetSuite.refreshAll(this);}catch(Throwable ignored){}
    }

    private String lapLanguage(String ja,String en,String ko){
        String lang=I18n.language(this);
        return "ko".equals(lang)?ko:"en".equals(lang)?en:ja;
    }

    private void lapOrReset() {
        if(!p().getBoolean(KEY_SW_RUNNING,false)&&!loadLaps().isEmpty()){
            Ui.dialogBuilder(this).setTitle(lapLanguage("ラップも消去しますか？","Clear all laps?","랩 기록도 지울까요?"))
                .setMessage(lapStats.getText())
                .setNegativeButton(android.R.string.cancel,null)
                .setPositiveButton(I18n.tr(this,"リセット"),(d,w)->{if(!p().getBoolean(KEY_SW_RUNNING,false))applyLapOrReset();})
                .show();
            return;
        }
        applyLapOrReset();
    }

    private void applyLapOrReset() {
        android.content.SharedPreferences sp = p();
        if (sp.getBoolean(KEY_SW_RUNNING,false)) {
            ArrayList<Long> laps = loadLaps(); laps.add(stopwatchElapsed()); saveLaps(laps);
            ArrayList<Long> walls=loadLapWalls();walls.add(System.currentTimeMillis());saveLapWalls(walls);renderLaps();
        } else {
            sp.edit().putLong(KEY_SW_ELAPSED,0L).putLong(KEY_SW_BASE,0L).remove(KEY_SW_LAPS).remove(KEY_SW_LAP_WALLS).remove(KEY_SW_STOPPED_WALL).apply(); renderLaps();
        }
        updateStopwatch(); syncStopwatchNotification(); try{WidgetSuite.refreshAll(this);}catch(Throwable ignored){}
    }

    private ArrayList<Long> loadLaps() {
        ArrayList<Long> out = new ArrayList<>(); String raw = p().getString(KEY_SW_LAPS, "");
        if (raw != null && !raw.isEmpty()) for (String s : raw.split(",")) try { out.add(Long.parseLong(s)); } catch (Exception ignored) {}
        return out;
    }
    private void saveLaps(ArrayList<Long> laps) {
        StringBuilder b = new StringBuilder(); for (long v : laps) { if (b.length()>0) b.append(','); b.append(v); }
        p().edit().putString(KEY_SW_LAPS,b.toString()).apply();
    }
    private ArrayList<Long> loadLapWalls() {
        ArrayList<Long> out=new ArrayList<>();String raw=p().getString(KEY_SW_LAP_WALLS,"");
        if(raw!=null&&!raw.isEmpty())for(String x:raw.split(","))try{out.add(Long.parseLong(x));}catch(Exception ignored){}
        return out;
    }
    private void saveLapWalls(ArrayList<Long> values){StringBuilder b=new StringBuilder();for(long v:values){if(b.length()>0)b.append(',');b.append(v);}p().edit().putString(KEY_SW_LAP_WALLS,b.toString()).apply();}
    private void openTimeLogImport(long durationMs,long endWallMs,String label){
        if(durationMs<=0L)return;Intent i=new Intent(this,TimeLogActivity.class).putExtra("importDurationMs",durationMs).putExtra("importEndWallMs",endWallMs>0L?endWallMs:System.currentTimeMillis()).putExtra("importLabel",label==null?"ストップウォッチ":label);startActivity(i);
    }
    private void importStoppedStopwatch(){
        if(p().getBoolean(KEY_SW_RUNNING,false)){Toast.makeText(this,"ストップウォッチを停止してから追加してください",Toast.LENGTH_SHORT).show();return;}
        long elapsed=stopwatchElapsed();if(elapsed<=0L)return;long end=p().getLong(KEY_SW_STOPPED_WALL,System.currentTimeMillis());openTimeLogImport(elapsed,end,"ストップウォッチ");
    }
    private void showLapImportPicker(){
        ArrayList<Long> laps=loadLaps();if(laps.isEmpty()){Toast.makeText(this,"ラップがありません",Toast.LENGTH_SHORT).show();return;}
        ArrayList<Long> walls=loadLapWalls();String[] items=new String[laps.size()];
        for(int i=0;i<laps.size();i++){long total=laps.get(i),prev=i==0?0L:laps.get(i-1),split=Math.max(0L,total-prev);items[i]="ラップ "+(i+1)+"   "+formatStopwatch(split);}
        Ui.dialogBuilder(this).setTitle("時間記録に追加するラップ").setItems(items,(d,which)->{
            long total=laps.get(which),prev=which==0?0L:laps.get(which-1),split=Math.max(0L,total-prev);long end=which<walls.size()?walls.get(which):0L;
            if(end<=0L){long ref=p().getBoolean(KEY_SW_RUNNING,false)?System.currentTimeMillis():p().getLong(KEY_SW_STOPPED_WALL,System.currentTimeMillis());end=ref-Math.max(0L,stopwatchElapsed()-total);}
            openTimeLogImport(split,end,"ラップ "+(which+1));
        }).show();
    }

    private void renderLaps() {
        if (lapList == null) return;
        ArrayList<Long> laps=loadLaps();
        StringBuilder rows=new StringBuilder();
        int fastest=-1;
        long fastestTime=Long.MAX_VALUE;
        for (int i=0;i<laps.size();i++) {
            long split=laps.get(i)-(i==0?0:laps.get(i-1));
            if(split>0 && split<fastestTime){fastestTime=split;fastest=i;}
        }
        copySplits.setVisibility(laps.isEmpty()?View.GONE:View.VISIBLE);
        lapStats.setVisibility(laps.isEmpty()?View.GONE:View.VISIBLE);
        if(!laps.isEmpty()){
            long average=laps.get(laps.size()-1)/laps.size();
            lapStats.setText(lapLanguage("平均  ","Average  ","평균  ")+formatStopwatch(average)+"\n"+
                I18n.tr(this,"最速")+"  "+formatStopwatch(fastest<0?0:fastestTime)+"  ·  #"+(fastest<0?1:fastest+1));
        }
        for(int i=laps.size()-1;i>=0;i--){
            long total=laps.get(i), split=total-(i==0?0:laps.get(i-1));
            rows.append(I18n.tr(this,"ラップ "+(i+1))).append("  ").append(formatStopwatch(split));
            if(i>0){
                long prior=laps.get(i-1)-(i>1?laps.get(i-2):0L);
                long diff=split-prior;
                rows.append("\n").append(lapLanguage("前周差 ","Change ","직전 랩 대비 ")).append(diff>0?"+":diff<0?"−":"±").append(formatStopwatch(Math.abs(diff)));
            }
            if(i==fastest && laps.size()>1) rows.append("  ").append(I18n.tr(this,"最速"));
            rows.append('\n').append(I18n.tr(this,"合計")).append("  ").append(formatStopwatch(total)).append("\n\n");
        }
        lapList.setText(rows.length()==0 ? I18n.tr(this,"ラップはまだありません") : rows.toString().trim());
    }

    private boolean storeTimerVideo(TimerStore.Entry e,android.net.Uri uri,String display){
        java.io.File out=null;try{
            String lower=display==null?"":display.toLowerCase(java.util.Locale.ROOT);String ext=".mp4";String[] xs={".mp4",".m4v",".3gp",".3gpp",".webm",".mkv",".ts"};for(String x:xs)if(lower.endsWith(x)){ext=x;break;}
            java.io.File dir=new java.io.File(getFilesDir(),"timer_videos");if(!dir.exists()&&!dir.mkdirs())throw new java.io.IOException("mkdir");out=new java.io.File(dir,"timer_"+e.id+"_"+System.currentTimeMillis()+ext);
            try(java.io.InputStream in=getContentResolver().openInputStream(uri);java.io.OutputStream os=new java.io.FileOutputStream(out)){if(in==null)throw new java.io.IOException("open");byte[]buf=new byte[131072];int n;while((n=in.read(buf))>0)os.write(buf,0,n);}
            // Copies of this timer and existing completion notifications may still use the previous file.
            e.soundUri=out.getAbsolutePath();
            e.soundName=display;
            TimerStore.update(this,e);
            return true;
        }catch(Throwable t){if(out!=null)try{out.delete();}catch(Throwable ignored){}Toast.makeText(this,I18n.tr(this,"この動画は読み込めません"),Toast.LENGTH_LONG).show();return false;}
    }

    private String formatStopwatch(long ms) {
        long h=ms/3600000L; long m=(ms/60000L)%60; long s=(ms/1000L)%60; long cs=(ms/10L)%100;
        return String.format(Locale.US,"%02d:%02d:%02d.%02d",h,m,s,cs);
    }
    private void updateStopwatch() {
        if (!"stopwatch".equals(mode) || stopwatchDisplay==null) return;
        boolean running=p().getBoolean(KEY_SW_RUNNING,false);
        long elapsed=stopwatchElapsed();
        stopwatchDisplay.setText(formatStopwatch(elapsed));
        if(stopwatchAnalog!=null){
            stopwatchAnalog.configure(p().getBoolean("analog_numbers",true),p().getBoolean("analog_ticks",true),p().getBoolean("analog_seconds",true),p().getInt("analog_number_scale",1));
            double sec=(elapsed/1000d)%60d,min=(elapsed/60000d)%60d,hr=(elapsed/3600000d)%12d;stopwatchAnalog.setHands(hr,min,sec);
        }
        stopwatchStartPause.setText(I18n.tr(this,running?"一時停止":"スタート"));
        stopwatchLapReset.setText(I18n.tr(this,running?"ラップ":"リセット"));
        if(stopwatchStateHint!=null){stopwatchStateHint.setText(I18n.tr(this,running?"計測中":"停止中")+"  ·  "+I18n.tr(this,"タップで表示切替、長押しで全画面"));stopwatchStateHint.setTextColor(running?Ui.ACCENT:Ui.MUTED_2);}
        if(stopwatchImport!=null){stopwatchImport.setEnabled(!running&&elapsed>0L);stopwatchImport.setAlpha((!running&&elapsed>0L)?1f:.45f);}
        if(stopwatchLapImport!=null){boolean hasLap=!loadLaps().isEmpty();stopwatchLapImport.setEnabled(hasLap);stopwatchLapImport.setAlpha(hasLap?1f:.45f);}
    }

    private void syncStopwatchNotification(){
        try{if(p().getBoolean(KEY_SW_RUNNING,false))StopwatchNotification.show(this,stopwatchElapsed());else StopwatchNotification.cancel(this);}catch(Throwable ignored){}
    }

    private void buildTimer() {
        timerList=new LinearLayout(this);
        timerList.setOrientation(LinearLayout.VERTICAL);
        body.addView(timerList);
        LinearLayout composer=Ui.card(this);composer.setOrientation(LinearLayout.VERTICAL);composer.setPadding(Ui.dp(this,18),Ui.dp(this,18),Ui.dp(this,18),Ui.dp(this,18));composer.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,24,this));
        LinearLayout intro = new LinearLayout(this);
        intro.setOrientation(LinearLayout.VERTICAL);
        intro.setBackground(Ui.gradientRound(this, 18, Ui.SURFACE, Ui.SURFACE_2));
        intro.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 12));
        TextView quickTitle = Ui.title(this, "タイマーを作る", 23);
        quickTitle.setAccessibilityHeading(true);
        intro.addView(quickTitle);
        TextView quickHint = Ui.text(this, "時間を決めて、使い方を選びます", 13, Ui.MUTED);
        intro.addView(quickHint, Ui.gapTop(this, 4));
        savedTimersButton = Ui.ghostButton(this, savedTimersButtonLabel());
        savedTimersButton.setTextSize(12);
        savedTimersButton.setPadding(Ui.dp(this, 10), Ui.dp(this, 5), Ui.dp(this, 10), Ui.dp(this, 5));
        savedTimersButton.setOnClickListener(v -> showSavedTimersDialog());
        intro.addView(savedTimersButton, Ui.gapTop(this, 8));
        composer.addView(intro, new LinearLayout.LayoutParams(-1, -2));

        quickLabel=new EditText(this);quickLabel.setHint(I18n.tr(this,"名前（例: お湯）"));quickLabel.setSingleLine(true);quickLabel.setTextSize(16);quickLabel.setTextColor(Ui.TEXT);quickLabel.setHintTextColor(Ui.MUTED_2);quickLabel.setPadding(Ui.dp(this,14),0,Ui.dp(this,14),0);Ui.styleInput(quickLabel,this,Ui.SURFACE_2,14);quickLabel.setMinHeight(Ui.dp(this,52));composer.addView(quickLabel,Ui.gapTop(this,8));
        quickFolder=timerTextAction("保存時のフォルダ："+selectedQuickFolder,13,Ui.TEXT);quickFolder.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);quickFolder.setOnClickListener(v->showFolderPicker(selectedQuickFolder,name->{selectedQuickFolder=name;quickFolder.setText(I18n.tr(this,"保存時のフォルダ：")+name);}));composer.addView(quickFolder,Ui.gapTop(this,8));

        LinearLayout durationRow=new LinearLayout(this); durationRow.setGravity(Gravity.CENTER_VERTICAL); durationRow.setPadding(0,Ui.dp(this,12),0,0);
        quickHours=quickNumber("時"); quickMinutes=quickNumber("分"); quickSeconds=quickNumber("秒");
        installQuickDurationNormalization();
        durationRow.addView(quickHours,new LinearLayout.LayoutParams(0,Ui.dp(this,64),1));
        TextView c1=text(":",27,Ui.MUTED);c1.setGravity(Gravity.CENTER);durationRow.addView(c1,new LinearLayout.LayoutParams(Ui.dp(this,24),-1));
        durationRow.addView(quickMinutes,new LinearLayout.LayoutParams(0,Ui.dp(this,64),1));
        TextView c2=text(":",27,Ui.MUTED);c2.setGravity(Gravity.CENTER);durationRow.addView(c2,new LinearLayout.LayoutParams(Ui.dp(this,24),-1));
        durationRow.addView(quickSeconds,new LinearLayout.LayoutParams(0,Ui.dp(this,64),1));
        LinearLayout durationCard=Ui.card(this);
        durationCard.setOrientation(LinearLayout.VERTICAL);durationCard.setPadding(Ui.dp(this,14),Ui.dp(this,12),Ui.dp(this,14),Ui.dp(this,14));durationCard.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,18,this));
        TextView durationHeading=Ui.sectionHeader(this,I18n.tr(this,"タイマー時間"));durationHeading.setPadding(0,0,0,Ui.dp(this,2));durationCard.addView(durationHeading);
        durationCard.addView(durationRow);
        composer.addView(durationCard,Ui.gapTop(this,12));

        TextView presetLabel=text(I18n.tr(this,"よく使う時間"),12,Ui.MUTED); composer.addView(presetLabel,Ui.gapTop(this,12));
        HorizontalScrollView presetsScroll=new HorizontalScrollView(this);presetsScroll.setHorizontalScrollBarEnabled(false); LinearLayout presets=new LinearLayout(this);
        String[] presetNames={"30秒","1分","3分","5分","10分","30分","1時間"}; long[] presetMs={30000L,60000L,180000L,300000L,600000L,1800000L,3600000L};
        for(int i=0;i<presetNames.length;i++){final long value=presetMs[i];TextView a=timerTextAction(presetNames[i],13,Ui.TEXT);a.setOnClickListener(v->setQuickDuration(value));presets.addView(a);} presetsScroll.addView(presets);composer.addView(presetsScroll,Ui.gapTop(this,2));

        TextView adjustLabel=text("細かく調整  ▾",14,Ui.MUTED);adjustLabel.setClickable(true);adjustLabel.setPadding(0,Ui.dp(this,8),0,Ui.dp(this,8));adjustLabel.setMinHeight(Ui.dp(this,48));adjustLabel.setGravity(Gravity.CENTER_VERTICAL|Gravity.START); composer.addView(adjustLabel,Ui.gapTop(this,8));
        HorizontalScrollView adjustScroll=new HorizontalScrollView(this);adjustScroll.setHorizontalScrollBarEnabled(false);LinearLayout adjust=new LinearLayout(this);
        String[] labels={"−1秒","＋1秒","−10秒","＋10秒","−30秒","＋30秒","−1分","＋1分","−5分","＋5分","−10分","＋10分","−1時間","＋1時間"}; long[] deltas={-1000L,1000L,-10000L,10000L,-30000L,30000L,-60000L,60000L,-300000L,300000L,-600000L,600000L,-3600000L,3600000L};
        for(int i=0;i<labels.length;i++){final long delta=deltas[i];TextView a=timerTextAction(labels[i],13,Ui.TEXT);a.setOnClickListener(v->adjustQuickDuration(delta));adjust.addView(a);} adjustScroll.addView(adjust);composer.addView(adjustScroll,Ui.gapTop(this,2));
        adjustScroll.setVisibility(View.GONE);
        adjustLabel.setOnClickListener(v->{boolean open=adjustScroll.getVisibility()!=View.VISIBLE;adjustScroll.setVisibility(open?View.VISIBLE:View.GONE);adjustLabel.setText(I18n.tr(this,open?"細かく調整  ▴":"細かく調整  ▾"));});

        LinearLayout actionCard=Ui.card(this);actionCard.setOrientation(LinearLayout.VERTICAL);actionCard.setPadding(Ui.dp(this,14),Ui.dp(this,13),Ui.dp(this,14),Ui.dp(this,14));actionCard.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,18,this));
        TextView actionHeading=Ui.sectionHeader(this,I18n.tr(this,"使い方を選ぶ"));actionCard.addView(actionHeading);
        TextView actionHint=text(I18n.tr(this,"保存すると後から再利用できます。準備では時間は進みません。"),12,Ui.MUTED);actionHint.setPadding(0,Ui.dp(this,3),0,Ui.dp(this,5));actionCard.addView(actionHint);
        LinearLayout saveRow=Ui.row(this); saveRow.setPadding(0,Ui.dp(this,6),0,Ui.dp(this,7)); TextView saveLabel=text(I18n.tr(this,"開始時に保存リストにも登録"),14,Ui.TEXT);saveRow.addView(saveLabel,new LinearLayout.LayoutParams(0,-2,1)); quickSave=new Switch(this);quickSave.setChecked(true);Ui.styleSwitch(quickSave,this);saveRow.addView(quickSave);actionCard.addView(saveRow);
        LinearLayout timerActions=new LinearLayout(this);timerActions.setOrientation(LinearLayout.HORIZONTAL);
        Button save=Ui.button(this,"保存",false);save.setOnClickListener(v->saveQuickTimer());
        Button once=Ui.button(this,"今回だけ準備",false);once.setOnClickListener(v->prepareQuickTimer());
        LinearLayout.LayoutParams actionLp=new LinearLayout.LayoutParams(0,-1,1);timerActions.addView(save,actionLp);
        LinearLayout.LayoutParams onceLp=new LinearLayout.LayoutParams(0,-1,1);onceLp.setMarginStart(Ui.dp(this,8));timerActions.addView(once,onceLp);
        actionCard.addView(timerActions,Ui.gapTop(this,7));
        Button start=Ui.button(this,I18n.tr(this,"今すぐ開始"),true);start.setOnClickListener(v->startQuickEditor());actionCard.addView(start,Ui.gapTop(this,8));
        composer.addView(actionCard,Ui.gapTop(this,16));
        body.addView(composer,Ui.gapTop(this,5));
        body.addView(Ui.divider(this),Ui.dividerTop(this,18));

        renderTimers();
    }

    private EditText quickNumber(String hint){
        EditText e=new EditText(this); e.setHint(I18n.tr(this,hint)); e.setHintTextColor(Ui.MUTED_2); e.setTextColor(Ui.TEXT); e.setTextSize(27);
        e.setGravity(Gravity.CENTER); e.setSingleLine(true); e.setSelectAllOnFocus(true); e.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
        e.setPadding(Ui.dp(this,4),0,Ui.dp(this,4),0);
        Ui.styleInput(e,this,Ui.SURFACE_2,14);
        return e;
    }

    private void installQuickDurationNormalization(){
        View.OnFocusChangeListener onBlur=(v,hasFocus)->{if(!hasFocus)normalizeQuickDurationFields();};
        quickHours.setOnFocusChangeListener(onBlur); quickMinutes.setOnFocusChangeListener(onBlur); quickSeconds.setOnFocusChangeListener(onBlur);
        quickHours.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_NEXT);
        quickMinutes.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_NEXT);
        quickSeconds.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_DONE);
        quickSeconds.setOnEditorActionListener((v,actionId,event)->{
            boolean enter=event!=null&&event.getKeyCode()==KeyEvent.KEYCODE_ENTER&&event.getAction()==KeyEvent.ACTION_UP;
            if(actionId==android.view.inputmethod.EditorInfo.IME_ACTION_DONE||enter){
                normalizeQuickDurationFields();
                try{android.view.inputmethod.InputMethodManager imm=(android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);if(imm!=null)imm.hideSoftInputFromWindow(v.getWindowToken(),0);}catch(Throwable ignored){}
                v.clearFocus(); return true;
            }
            return false;
        });
    }

    private boolean normalizeQuickDurationFields(){
        if(normalizingQuickDuration||quickHours==null||quickMinutes==null||quickSeconds==null)return false;
        long h=parseLong(quickHours),m=parseLong(quickMinutes),sec=parseLong(quickSeconds);
        if(m<60L&&sec<60L)return false;
        long totalSeconds;
        try{totalSeconds=Math.addExact(Math.addExact(Math.multiplyExact(h,3600L),Math.multiplyExact(m,60L)),sec);}catch(ArithmeticException ex){totalSeconds=Long.MAX_VALUE/1000L;}
        totalSeconds=Math.max(0L,Math.min(totalSeconds,Long.MAX_VALUE/1000L));
        normalizingQuickDuration=true;
        try{setQuickDuration(totalSeconds*1000L);}finally{normalizingQuickDuration=false;}
        return true;
    }

    private TextView timerTextAction(String label,float size,int color){
        TextView t=text(label,size,color); t.setGravity(Gravity.CENTER); t.setClickable(true); t.setFocusable(true);
        t.setPadding(Ui.dp(this,12),Ui.dp(this,8),Ui.dp(this,12),Ui.dp(this,8));
        t.setBackground(new android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(0x33FFFFFF),
                Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,12,this),
                Ui.round(android.graphics.Color.WHITE,12,this)));
        t.setMinHeight(Ui.dp(this,48));
        return t;
    }

    private long quickDuration(){
        return Math.max(0L,(parseLong(quickHours)*3600L+parseLong(quickMinutes)*60L+parseLong(quickSeconds))*1000L);
    }

    private void setQuickDuration(long ms){
        long sec=Math.max(0L,ms/1000L); long h=sec/3600L, m=(sec/60L)%60L, x=sec%60L;
        quickHours.setText(h==0?"":String.valueOf(h)); quickMinutes.setText(m==0?"":String.valueOf(m)); quickSeconds.setText(x==0?"":String.valueOf(x));
    }

    private void adjustQuickDuration(long delta){ setQuickDuration(Math.max(0L,quickDuration()+delta)); }

    private void startQuickEditor(){
        if(normalizeQuickDurationFields()){
            Toast.makeText(this,I18n.tr(this,"時間表記に直しました。確認してから開始してください"),Toast.LENGTH_SHORT).show();
            return;
        }
        long total=quickDuration(); if(total<=0){Toast.makeText(this,I18n.tr(this,"時間を入力してください"),Toast.LENGTH_SHORT).show();return;}
        String label=quickTimerLabel(total);boolean keep=quickSave==null||quickSave.isChecked();
        TimerStore.Entry e;if(keep){TimerStore.Entry preset=TimerStore.addSaved(this,label,total,selectedQuickFolder);e=TimerStore.addTemporaryFrom(this,preset);}else e=TimerStore.addTemporary(this,label,total);
        startTimerEntry(e); renderTimers();
    }

    private void saveQuickTimer(){
        if(normalizeQuickDurationFields()){
            Toast.makeText(this,I18n.tr(this,"時間表記に直しました。確認してから保存してください"),Toast.LENGTH_SHORT).show();
            return;
        }
        long total=quickDuration();
        if(total<=0){Toast.makeText(this,I18n.tr(this,"時間を入力してください"),Toast.LENGTH_SHORT).show();return;}
        TimerStore.addSaved(this,quickTimerLabel(total),total,selectedQuickFolder);
        renderTimers();
        Toast.makeText(this,I18n.tr(this,"保存したタイマーに追加しました"),Toast.LENGTH_SHORT).show();
    }

    private void prepareQuickTimer(){
        if(normalizeQuickDurationFields()){
            Toast.makeText(this,I18n.tr(this,"時間表記に直しました。確認してから準備してください"),Toast.LENGTH_SHORT).show();
            return;
        }
        long total=quickDuration();if(total<=0){Toast.makeText(this,I18n.tr(this,"時間を入力してください"),Toast.LENGTH_SHORT).show();return;}
        TimerStore.addTemporary(this,quickTimerLabel(total),total);renderTimers();
        Toast.makeText(this,I18n.tr(this,"今回だけ使うタイマーを準備しました。開始は一覧からできます"),Toast.LENGTH_SHORT).show();
    }

    private String quickTimerLabel(long durationMs){String s=quickLabel==null?"":quickLabel.getText().toString().trim();return s.isEmpty()?durationLabel(durationMs):s;}

    private boolean timerAnalog(){ return p().getBoolean("timer_face_analog",false); }
    private void toggleTimerFace(){ p().edit().putBoolean("timer_face_analog",!timerAnalog()).apply(); renderTimers(); }

    private void renderTimers() {
        if(!"timer".equals(mode)||timerList==null)return;
        timerList.removeAllViews();
        List<TimerStore.Entry> all=TimerStore.all(this);all.sort((a,b)->Long.compare(b.id,a.id));
        ArrayList<TimerStore.Entry> oneTime=new ArrayList<>();
        for(TimerStore.Entry e:all)if(!e.saved)oneTime.add(e);
        oneTime.sort(java.util.Comparator.comparingLong(timer -> timer.running ? timer.endMs : Long.MAX_VALUE));

        timerList.setVisibility(oneTime.isEmpty() ? View.GONE : View.VISIBLE);
        if (!oneTime.isEmpty()) {
            addTimerSectionHeading("今回だけ使う", "", null);
            for(TimerStore.Entry timer:oneTime)addTimerRow(timer,false,timerList);
        }
        updateSavedTimersButton();
        renderSavedTimerDialog();
    }

    private int savedTimerCount(){int count=0;for(TimerStore.Entry e:TimerStore.all(this))if(e.saved)count++;return count;}
    private String savedTimersButtonLabel(){return I18n.tr(this,"保存タイマー")+" "+savedTimerCount()+"  ›";}
    private void updateSavedTimersButton(){if(savedTimersButton!=null)savedTimersButton.setText(savedTimersButtonLabel());}

    private String firstSavedTimerFolder(){
        List<String> folders=TimerStore.folders(this);List<TimerStore.Entry> all=TimerStore.all(this);
        for(String folder:folders)for(TimerStore.Entry e:all)if(e.saved&&normalizedFolder(e.folder).equalsIgnoreCase(folder))return folder;
        return folders.isEmpty()?TimerStore.UNFILED:folders.get(0);
    }

    private void showSavedTimersDialog(){
        List<String> folders=TimerStore.folders(this);String remembered=p().getString(KEY_SAVED_TIMER_FOLDER,"");
        selectedSavedFolder=folders.contains(remembered)?remembered:firstSavedTimerFolder();
        LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(Ui.dp(this,20),Ui.dp(this,18),Ui.dp(this,20),Ui.dp(this,14));panel.setBackground(Ui.round(Ui.SURFACE,24,this));
        LinearLayout header=Ui.row(this);header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title=Ui.title(this,I18n.tr(this,"保存したタイマー"),21);header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        TextView count=Ui.text(this,savedTimerCount()+I18n.tr(this,"件"),13,Ui.MUTED);count.setPadding(0,0,Ui.dp(this,8),0);header.addView(count);
        TextView close=timerTextAction("×",25,Ui.MUTED);close.setContentDescription(I18n.tr(this,"閉じる"));header.addView(close,new LinearLayout.LayoutParams(Ui.dp(this,40),Ui.dp(this,42)));panel.addView(header);
        TextView hint=Ui.text(this,I18n.tr(this,"フォルダーを選ぶと、その中だけ表示します"),12,Ui.MUTED);hint.setPadding(0,Ui.dp(this,3),0,Ui.dp(this,12));panel.addView(hint);
        LinearLayout folderRow=Ui.row(this);folderRow.setGravity(Gravity.CENTER_VERTICAL);
        savedFolderSelector=timerTextAction(selectedSavedFolder+"  ▾",14,Ui.TEXT);savedFolderSelector.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);savedFolderSelector.setPadding(Ui.dp(this,14),0,Ui.dp(this,12),0);savedFolderSelector.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,14,this));savedFolderSelector.setOnClickListener(v->showFolderPicker(selectedSavedFolder,name->{selectedSavedFolder=name;p().edit().putString(KEY_SAVED_TIMER_FOLDER,name).apply();renderSavedTimerDialog();}));
        folderRow.addView(savedFolderSelector,new LinearLayout.LayoutParams(0,Ui.dp(this,48),1));
        TextView add=timerTextAction("＋",20,Ui.ACCENT);add.setContentDescription(I18n.tr(this,"フォルダーを作成"));add.setGravity(Gravity.CENTER);add.setOnClickListener(v->promptFolderName("新しいフォルダ",null,name->{TimerStore.createFolder(this,name);selectedSavedFolder=name;p().edit().putString(KEY_SAVED_TIMER_FOLDER,name).apply();renderTimers();}));folderRow.addView(add,new LinearLayout.LayoutParams(Ui.dp(this,44),Ui.dp(this,48)));
        TextView more=timerTextAction("︙",20,Ui.MUTED);more.setContentDescription(I18n.tr(this,"フォルダーの操作"));more.setGravity(Gravity.CENTER);more.setOnClickListener(v->{if(!TimerStore.UNFILED.equals(selectedSavedFolder))showFolderMenu(selectedSavedFolder);});folderRow.addView(more,new LinearLayout.LayoutParams(Ui.dp(this,38),Ui.dp(this,48)));panel.addView(folderRow);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setVerticalScrollBarEnabled(false);savedTimerRows=new LinearLayout(this);savedTimerRows.setOrientation(LinearLayout.VERTICAL);scroll.addView(savedTimerRows);panel.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        Dialog dialog=new Dialog(this);savedTimersDialog=dialog;dialog.setContentView(panel);dialog.setCancelable(true);dialog.setCanceledOnTouchOutside(true);dialog.setOnDismissListener(d->{savedTimersDialog=null;savedFolderSelector=null;savedTimerRows=null;});
        close.setOnClickListener(v->dialog.dismiss());dialog.show();
        Window window=dialog.getWindow();if(window!=null){window.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));android.util.DisplayMetrics metrics=getResources().getDisplayMetrics();int width=Math.min(metrics.widthPixels-Ui.dp(this,28),Ui.dp(this,520));int height=Math.round(metrics.heightPixels*.78f);window.setLayout(width,height);}
        renderSavedTimerDialog();
    }

    private void renderSavedTimerDialog(){
        if(savedTimerRows==null)return;
        List<String> folders=TimerStore.folders(this);if(!folders.contains(selectedSavedFolder))selectedSavedFolder=firstSavedTimerFolder();
        p().edit().putString(KEY_SAVED_TIMER_FOLDER,selectedSavedFolder).apply();
        if(savedFolderSelector!=null)savedFolderSelector.setText(selectedSavedFolder+"  ▾");
        savedTimerRows.removeAllViews();ArrayList<TimerStore.Entry> selected=new ArrayList<>();
        for(TimerStore.Entry e:TimerStore.all(this))if(e.saved&&normalizedFolder(e.folder).equalsIgnoreCase(selectedSavedFolder))selected.add(e);
        selected.sort((a,b)->Long.compare(b.id,a.id));
        if(selected.isEmpty())addTimerEmpty(savedTimerRows,I18n.tr(this,"このフォルダーには保存したタイマーがありません"));
        else for(TimerStore.Entry timer:selected)addTimerRow(timer,true,savedTimerRows);
    }

    private String normalizedFolder(String folder){return folder==null||folder.trim().isEmpty()?TimerStore.UNFILED:folder.trim();}

    private void addTimerSectionHeading(String title,String subtitle,View action){
        LinearLayout heading=new LinearLayout(this);heading.setGravity(Gravity.CENTER_VERTICAL);heading.setPadding(0,Ui.dp(this,22),0,Ui.dp(this,6));
        LinearLayout copy=new LinearLayout(this);copy.setOrientation(LinearLayout.VERTICAL);TextView name=text(title,17,Ui.TEXT);name.setTypeface(null,Typeface.BOLD);copy.addView(name);TextView hint=text(subtitle,12,Ui.MUTED);hint.setPadding(0,Ui.dp(this,2),0,0);copy.addView(hint);heading.addView(copy,new LinearLayout.LayoutParams(0,-2,1));if(action!=null)heading.addView(action);timerList.addView(heading);
    }

    private void addFolderHeading(String folder){
        LinearLayout heading=new LinearLayout(this);heading.setGravity(Gravity.CENTER_VERTICAL);heading.setPadding(Ui.dp(this,4),Ui.dp(this,12),0,Ui.dp(this,6));
        TextView name=text("▣  "+folder,14,Ui.ACCENT);name.setTypeface(null,Typeface.BOLD);heading.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        if(!TimerStore.UNFILED.equals(folder)){TextView more=timerTextAction("︙",20,Ui.MUTED);more.setOnClickListener(v->showFolderMenu(folder));heading.addView(more);}
        timerList.addView(heading);
    }

    private void addTimerEmpty(String message){addTimerEmpty(timerList,message);}
    private void addTimerEmpty(LinearLayout parent,String message){TextView empty=text(message,13,Ui.MUTED);empty.setGravity(Gravity.CENTER);empty.setPadding(Ui.dp(this,8),Ui.dp(this,14),Ui.dp(this,8),Ui.dp(this,14));parent.addView(empty);}

    private void addTimerRow(TimerStore.Entry e,boolean preset){addTimerRow(e,preset,timerList);}
    private void addTimerRow(TimerStore.Entry e,boolean preset,LinearLayout destination) {
        LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.VERTICAL);row.setPadding(Ui.dp(this,16),Ui.dp(this,14),Ui.dp(this,16),Ui.dp(this,14));row.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,20,this));
        LinearLayout titleRow=new LinearLayout(this);titleRow.setGravity(Gravity.CENTER_VERTICAL);
        String label=e.label==null||e.label.isEmpty()?durationLabel(e.durationMs):e.label;TextView name=text(label,15,Ui.TEXT);titleRow.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        TextView sound=timerTextAction(timerSoundText(e),13,Ui.MUTED);sound.setOnClickListener(v->pickTimerSound(e.id));titleRow.addView(sound);
        TextView more=timerTextAction("︙",22,Ui.MUTED);more.setOnClickListener(v->showTimerMenu(more,e.id));titleRow.addView(more);row.addView(titleRow);
        boolean analogMode=timerAnalog();
        FrameLayout timerStage=new FrameLayout(this);timerStage.setTag("timer_stage_"+e.id);timerStage.setClickable(true);timerStage.setLongClickable(true);
        TextView remain=text(formatTimer(e.remaining()),38,Ui.TEXT);remain.setTypeface(Typeface.MONOSPACE,Typeface.NORMAL);remain.setGravity(Gravity.CENTER_VERTICAL);remain.setTag("timer_remaining_"+e.id);
        ClockFaceActivity.AnalogFace timerFace=new ClockFaceActivity.AnalogFace(this);timerFace.configure(p().getBoolean("analog_numbers",true),p().getBoolean("analog_ticks",true),p().getBoolean("analog_seconds",true),p().getInt("analog_number_scale",1));timerFace.setTag("timer_analog_"+e.id);
        timerStage.addView(remain,new FrameLayout.LayoutParams(-1,-1));timerStage.addView(timerFace,new FrameLayout.LayoutParams(-1,-1));remain.setVisibility(analogMode?View.GONE:View.VISIBLE);timerFace.setVisibility(analogMode?View.VISIBLE:View.GONE);
        timerStage.setOnClickListener(v->toggleTimerFace());timerStage.setOnLongClickListener(v->{openClockFace("timer",null,e.id);return true;});
        LinearLayout.LayoutParams timerStageParams=new LinearLayout.LayoutParams(-1,Ui.dp(this,analogMode?220:72));timerStageParams.setMargins(0,Ui.dp(this,2),0,0);row.addView(timerStage,timerStageParams);
        TextView state=text(timerStateText(e),12,Ui.MUTED);state.setTextColor(e.running?Ui.ACCENT:(e.finished()?Ui.SUCCESS:Ui.MUTED));state.setTag("timer_state_"+e.id);row.addView(state,Ui.gapTop(this,1));
        LinearLayout controls=new LinearLayout(this);controls.setGravity(Gravity.CENTER_VERTICAL);controls.setPadding(0,Ui.dp(this,4),0,0);
        if(preset&&!e.running){TextView use=timerTextAction("今すぐ開始",14,Ui.ACCENT);use.setOnClickListener(v->startPreset(e.id));controls.addView(use);}
        else{String startText=e.running?"一時停止":(e.finished()?"もう一度":(e.remainingMs<e.durationMs?"再開":"スタート"));TextView startPause=timerTextAction(startText,14,Ui.ACCENT);startPause.setOnClickListener(v->toggleTimer(e.id));controls.addView(startPause);}
        if(!preset||e.running){TextView plus=timerTextAction("＋1分",14,Ui.TEXT);plus.setOnClickListener(v->extendCountdown(e.id,60000L));
            plus.setOnLongClickListener(v->{chooseExtension(e.id);return true;});
            plus.setContentDescription(lapLanguage("1分延長。長押しで延長時間を選ぶ","Add one minute. Hold for options.","1분 연장. 길게 눌러 시간 선택"));
            controls.addView(plus);}
        row.addView(controls);LinearLayout.LayoutParams rowLp=Ui.cardParams(this);rowLp.setMargins(0,0,0,Ui.dp(this,10));destination.addView(row,rowLp);
    }

    private void showTimerMenu(View anchor,long id){
        TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(Ui.dp(this,6),Ui.dp(this,6),Ui.dp(this,6),Ui.dp(this,6));box.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,12,this));
        PopupWindow popup=new PopupWindow(box,Ui.dp(this,176),WindowManager.LayoutParams.WRAP_CONTENT,true);
        popup.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));popup.setOutsideTouchable(true);popup.setFocusable(true);if(Build.VERSION.SDK_INT>=21)popup.setElevation(Ui.dp(this,10));
        if(e.saved){
            addTimerMenuItem(box,popup,"今回だけ準備",()->preparePreset(id));
            if(!e.running)addTimerMenuItem(box,popup,"今すぐ開始",()->startPreset(id));
            addTimerMenuItem(box,popup,"名前を変更",()->editTimerName(id));
            addTimerMenuItem(box,popup,"フォルダを変更",()->showFolderPicker(e.folder,name->{TimerStore.moveToFolder(this,id,name);renderTimers();}));
        }else{
            addTimerMenuItem(box,popup,"保存リストにコピー",()->saveTimer(id));
            addTimerMenuItem(box,popup,"名前を変更",()->editTimerName(id));
            addTimerMenuItem(box,popup,"リセット",()->resetTimer(id));
        }
        addTimerMenuItem(box,popup,"削除",()->{TimerReceiver.cancel(this,id);TimerStore.delete(this,id);renderTimers();});
        popup.showAsDropDown(anchor,-Ui.dp(this,146),-Ui.dp(this,8));
    }

    private void addTimerMenuItem(LinearLayout box,PopupWindow popup,String label,Runnable action){
        TextView item=timerTextAction(label,15,Ui.TEXT);item.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);item.setMinHeight(Ui.dp(this,48));item.setPadding(Ui.dp(this,16),0,Ui.dp(this,16),0);
        item.setOnClickListener(v->{popup.dismiss();action.run();});box.addView(item,new LinearLayout.LayoutParams(-1,Ui.dp(this,48)));
    }

    private void saveTimer(long id){
        TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;
        showSavePresetDialog(e);
    }

    private void startPreset(long id){TimerStore.Entry preset=TimerStore.find(this,id);if(preset==null)return;TimerStore.Entry run=TimerStore.addTemporaryFrom(this,preset);startTimerEntry(run);renderTimers();}
    private void preparePreset(long id){TimerStore.Entry preset=TimerStore.find(this,id);if(preset==null)return;TimerStore.addTemporaryFrom(this,preset);renderTimers();Toast.makeText(this,I18n.tr(this,"今回だけ使うタイマーを準備しました"),Toast.LENGTH_SHORT).show();}

    private void editTimerName(long id){
        TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;EditText input=new EditText(this);input.setSingleLine(true);input.setText(e.label);input.setHint(I18n.tr(this,"タイマー名"));input.setTextColor(Ui.TEXT);input.setHintTextColor(Ui.MUTED_2);input.setPadding(Ui.dp(this,14),0,Ui.dp(this,14),0);Ui.styleInput(input,this,Ui.SURFACE_2,14);
        Ui.dialogBuilder(this).setTitle(I18n.tr(this,"名前を変更")).setView(input)
                .setNegativeButton(I18n.tr(this,"キャンセル"),null)
                .setPositiveButton(I18n.tr(this,"保存"),(d,w)->{
                    TimerStore.Entry latest=TimerStore.find(this,id);
                    if(latest==null)return;
                    latest.label=input.getText().toString().trim();
                    TimerStore.update(this,latest);
                    renderTimers();
                }).show();
    }

    private void showSavePresetDialog(TimerStore.Entry source){
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(Ui.dp(this,18),0,Ui.dp(this,18),0);
        EditText label=new EditText(this);label.setSingleLine(true);label.setText(source.label);label.setHint(I18n.tr(this,"名前（例: お湯）"));label.setTextSize(16);label.setTextColor(Ui.TEXT);label.setHintTextColor(Ui.MUTED_2);label.setPadding(Ui.dp(this,14),0,Ui.dp(this,14),0);Ui.styleInput(label,this,Ui.SURFACE_2,14);box.addView(label,new LinearLayout.LayoutParams(-1,Ui.dp(this,52)));
        final String[] folder={TimerStore.UNFILED};TextView choose=timerTextAction("保存時のフォルダ："+folder[0],13,Ui.TEXT);choose.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);choose.setOnClickListener(v->showFolderPicker(folder[0],name->{folder[0]=name;choose.setText(I18n.tr(this,"保存時のフォルダ：")+name);}));box.addView(choose,Ui.gapTop(this,8));
        Ui.dialogBuilder(this).setTitle(I18n.tr(this,"保存リストに追加")).setView(box).setNegativeButton(I18n.tr(this,"キャンセル"),null).setPositiveButton(I18n.tr(this,"保存"),(d,w)->{source.label=label.getText().toString().trim();TimerStore.duplicateAsSaved(this,source,folder[0]);renderTimers();Toast.makeText(this,I18n.tr(this,"保存したタイマーに追加しました"),Toast.LENGTH_SHORT).show();}).show();
    }

    private void showFolderPicker(String current,Consumer<String> selected){
        List<String> folders=TimerStore.folders(this);LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setFocusableInTouchMode(true);box.setPadding(Ui.dp(this,18),0,Ui.dp(this,18),0);
        TextView dialogTitle=Ui.title(this,"保存先フォルダ",20);
        dialogTitle.setTextColor(Ui.readableTextColor(Ui.TEXT,Ui.SURFACE));
        dialogTitle.setPadding(0,Ui.dp(this,14),0,Ui.dp(this,12));
        box.addView(dialogTitle,new LinearLayout.LayoutParams(-1,-2));
        EditText search=new EditText(this);search.setSingleLine(true);search.setHint(I18n.tr(this,"フォルダーを検索"));search.setTextColor(Ui.TEXT);search.setHintTextColor(Ui.MUTED_2);search.setPadding(Ui.dp(this,14),0,Ui.dp(this,14),0);Ui.styleInput(search,this,Ui.SURFACE_2,14);box.addView(search,new LinearLayout.LayoutParams(-1,Ui.dp(this,48)));
        String currentFolder=normalizedFolder(current);
        ListView list=new ListView(this);
        list.setDivider(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));
        list.setDividerHeight(Ui.dp(this,6));
        list.setBackgroundColor(Color.TRANSPARENT);
        list.setSelector(Ui.rippleBackground(this,12));
        list.setVerticalScrollBarEnabled(false);
        ArrayAdapter<String> adapter=new ArrayAdapter<String>(this,android.R.layout.simple_list_item_1,new ArrayList<>(folders)){
            @Override public View getView(int position,View convertView,ViewGroup parent){
                String folder=getItem(position);
                boolean selectedFolder=folder!=null&&folder.equalsIgnoreCase(currentFolder);
                int fill=selectedFolder?Ui.SURFACE_3:Ui.SURFACE_2;
                LinearLayout row;
                TextView name,marker;
                if(convertView instanceof LinearLayout&&convertView.getTag() instanceof View[]){
                    row=(LinearLayout)convertView;
                    View[] children=(View[])row.getTag();
                    name=(TextView)children[0];
                    marker=(TextView)children[1];
                }else{
                    row=new LinearLayout(ClockActivity.this);
                    row.setOrientation(LinearLayout.HORIZONTAL);
                    row.setGravity(Gravity.CENTER_VERTICAL);
                    row.setPadding(Ui.dp(ClockActivity.this,14),0,Ui.dp(ClockActivity.this,12),0);
                    row.setMinimumHeight(Ui.dp(ClockActivity.this,56));
                    name=new TextView(ClockActivity.this);
                    name.setSingleLine(true);
                    name.setEllipsize(android.text.TextUtils.TruncateAt.END);
                    name.setIncludeFontPadding(false);
                    name.setTextSize(16);
                    row.addView(name,new LinearLayout.LayoutParams(0,-2,1));
                    marker=new TextView(ClockActivity.this);
                    marker.setGravity(Gravity.CENTER);
                    marker.setTextSize(18);
                    marker.setIncludeFontPadding(false);
                    row.addView(marker,new LinearLayout.LayoutParams(Ui.dp(ClockActivity.this,34),-2));
                    row.setTag(new View[]{name,marker});
                }
                name.setText(folder==null?"":folder);
                name.setTypeface(Ui.designTypeface(Typeface.NORMAL));
                name.setTextColor(Ui.readableTextColor(Ui.TEXT,fill));
                marker.setText(selectedFolder?"✓":"○");
                marker.setTypeface(Ui.designTypeface(selectedFolder?Typeface.BOLD:Typeface.NORMAL));
                marker.setTextColor(Ui.readableTextColor(selectedFolder?Ui.ACCENT_2:Ui.MUTED,fill));
                row.setBackground(Ui.roundStroke(fill,selectedFolder?Ui.ACCENT_2:Ui.BORDER,12,ClockActivity.this));
                row.setContentDescription((folder==null?"":folder)+(selectedFolder?"、"+I18n.tr(ClockActivity.this,"選択中"):""));
                return row;
            }
        };
        list.setAdapter(adapter);
        FrameLayout listFrame=new FrameLayout(this);
        listFrame.addView(list,new FrameLayout.LayoutParams(-1,-1));
        TextView noFolder=Ui.text(this,I18n.tr(this,"フォルダーが見つかりません"),13,Ui.readableTextColor(Ui.MUTED,Ui.SURFACE));
        noFolder.setGravity(Gravity.CENTER);
        listFrame.addView(noFolder,new FrameLayout.LayoutParams(-1,-1));
        list.setEmptyView(noFolder);
        int listHeight=Math.min(Ui.dp(this,300),Math.round(getResources().getDisplayMetrics().heightPixels*.42f));
        box.addView(listFrame,new LinearLayout.LayoutParams(-1,listHeight));
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){adapter.getFilter().filter(s);}
            public void afterTextChanged(Editable e){}
        });
        AlertDialog dialog=Ui.dialogBuilder(this)
            .setView(box)
            .setNeutralButton(I18n.tr(this,"＋ 新しいフォルダ"),(d,w)->promptFolderName("新しいフォルダ",null,name->{TimerStore.createFolder(this,name);selected.accept(name);}))
            .setNegativeButton(I18n.tr(this,"キャンセル"),null)
            .create();
        dialog.setOnShowListener(d->{
            box.requestFocus();
            for(int which:new int[]{AlertDialog.BUTTON_NEUTRAL,AlertDialog.BUTTON_NEGATIVE}){
                Button button=dialog.getButton(which);
                if(button!=null){button.setTextColor(Ui.readableTextColor(Ui.ACCENT_2,Ui.SURFACE));button.setTypeface(Ui.designTypeface(Typeface.BOLD));}
            }
            Window window=dialog.getWindow();
            if(window!=null)window.setBackgroundDrawable(Ui.round(Ui.SURFACE,20,this));
        });
        list.setOnItemClickListener((parent,view,position,id)->{
            String folder=adapter.getItem(position);
            if(folder!=null){dialog.dismiss();selected.accept(folder);}
        });
        Ui.showDialog(dialog,this);
    }

    private void promptFolderName(String title,String initial,Consumer<String> saved){
        EditText input=new EditText(this);input.setSingleLine(true);input.setText(initial==null?"":initial);input.setHint(I18n.tr(this,"フォルダ名"));input.setTextColor(Ui.TEXT);input.setHintTextColor(Ui.MUTED_2);input.setPadding(Ui.dp(this,14),0,Ui.dp(this,14),0);Ui.styleInput(input,this,Ui.SURFACE_2,14);
        AlertDialog dialog=Ui.dialogBuilder(this).setTitle(I18n.tr(this,title)).setView(input)
                .setNegativeButton(I18n.tr(this,"キャンセル"),null).setPositiveButton(I18n.tr(this,"保存"),null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String raw=input.getText().toString().trim();
            if(raw.isEmpty()){
                input.setError(I18n.tr(this,"フォルダ名を入力してください"));
                return;
            }
            String name=TimerStore.normalizeFolder(raw);
            for(String folder:TimerStore.folders(this)){
                if(folder.equalsIgnoreCase(name)&&!folder.equalsIgnoreCase(initial)){
                    input.setError(I18n.tr(this,"同じ名前のフォルダがあります"));
                    return;
                }
            }
            dialog.dismiss();
            saved.accept(name);
        }));
        Ui.showDialog(dialog,this);
    }

    private void showFolderMenu(String folder){
        Ui.dialogBuilder(this).setTitle(I18n.tr(this,folder)).setItems(new String[]{I18n.tr(this,"名前を変更"),I18n.tr(this,"削除")},(d,which)->{
            if(which==0)promptFolderName("フォルダ名を変更",folder,name->{
                TimerStore.renameFolder(this,folder,name);
                applyTimerFolderChange(folder,name);
            });
            else Ui.dialogBuilder(this).setMessage(I18n.tr(this,"中のタイマーは「未分類」に移動します。フォルダを削除しますか？")).setNegativeButton(I18n.tr(this,"キャンセル"),null).setPositiveButton(I18n.tr(this,"削除"),(x,y)->{
                TimerStore.deleteFolder(this,folder);
                applyTimerFolderChange(folder,TimerStore.UNFILED);
            }).show();
        }).show();
    }

    private void applyTimerFolderChange(String previous,String current){
        if(previous.equalsIgnoreCase(selectedSavedFolder)) selectedSavedFolder=current;
        if(previous.equalsIgnoreCase(selectedQuickFolder)){
            selectedQuickFolder=current;
            if(quickFolder!=null) quickFolder.setText(I18n.tr(this,"保存時のフォルダ：")+current);
        }
        renderTimers();
    }

    private String timerSoundText(TimerStore.Entry e){
        String n=e==null?"":e.soundName;
        if(e==null||e.soundUri==null||e.soundUri.trim().isEmpty()||n==null||n.trim().isEmpty())return "音: 標準";
        n=n.trim(); if(n.length()>14)n=n.substring(0,13)+"…";
        return isVideoMedia(e.soundUri)?"動画: "+n:"音: "+n;
    }

    private boolean isVideoMedia(String raw){
        if(raw==null||raw.trim().isEmpty())return false;
        try{String type=getContentResolver().getType(android.net.Uri.parse(raw));if(type!=null&&type.toLowerCase(java.util.Locale.ROOT).startsWith("video/"))return true;}catch(Throwable ignored){}
        String x=raw.toLowerCase(java.util.Locale.ROOT);return x.matches(".*\\.(mp4|m4v|3gp|3gpp|webm|mkv|ts)([?#].*)?$");
    }

    private void pickTimerSound(long id){
        TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;
        Ui.dialogBuilder(this)
            .setTitle(I18n.tr(this,"タイマーの音・動画"))
            .setItems(new String[]{I18n.tr(this,"音声を選択"),I18n.tr(this,"動画を選択"),I18n.tr(this,"標準に戻す")},(d,which)->{
                if(which==0)pickTimerMedia(id,false);
                else if(which==1)pickTimerMedia(id,true);
                else {
                    TimerStore.Entry latest=TimerStore.find(this,id);
                    if(latest==null)return;
                    latest.soundUri="";
                    latest.soundName="";
                    TimerStore.update(this,latest);
                    renderTimers();
                }
            }).show();
    }

    private void pickTimerMedia(long id,boolean video){
        pendingTimerSoundId=id;
        android.content.Intent i=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(android.content.Intent.CATEGORY_OPENABLE);
        i.setType(video?"video/*":"audio/*");
        i.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION|android.content.Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try{startActivityForResult(i,video?REQ_TIMER_VIDEO:REQ_TIMER_SOUND);}catch(Throwable t){Toast.makeText(this,I18n.tr(this,video?"動画ファイルを開けません":"音声ファイルを開けません"),Toast.LENGTH_SHORT).show();}
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,android.content.Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        boolean video=requestCode==REQ_TIMER_VIDEO;
        if(requestCode!=REQ_TIMER_SOUND&&!video)return;
        long id=pendingTimerSoundId;
        pendingTimerSoundId=-1L;
        if(id<1000||resultCode!=RESULT_OK||data==null||data.getData()==null)return;
        android.net.Uri uri=data.getData();
        try{getContentResolver().takePersistableUriPermission(uri,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Throwable ignored){}
        String display=I18n.tr(this,video?"選択した動画":"選択した音");
        android.database.Cursor cur=null;
        try{cur=getContentResolver().query(uri,new String[]{android.provider.OpenableColumns.DISPLAY_NAME},null,null,null);if(cur!=null&&cur.moveToFirst()){int ix=cur.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);if(ix>=0){String x=cur.getString(ix);if(x!=null&&!x.trim().isEmpty())display=x.trim();}}}catch(Throwable ignored){}finally{if(cur!=null)try{cur.close();}catch(Throwable ignored){}}
        TimerStore.Entry e=TimerStore.find(this,id); if(e==null)return;
        if(video){if(!storeTimerVideo(e,uri,display))return;promptTimerVideoFullScreenPermissionIfNeeded();}else{e.soundUri=uri.toString();e.soundName=display;TimerStore.update(this,e);}
        renderTimers();Toast.makeText(this,I18n.tr(this,(video?"タイマー動画: ":"タイマー音: ")+display),Toast.LENGTH_SHORT).show();
    }

    private String timerStateText(TimerStore.Entry e) {
        String prefix=e.saved?I18n.tr(this,"保存済み")+"  ·  ":I18n.tr(this,"今回だけ")+"  ·  ";
        if(e.running)return prefix+I18n.tr(this,"終了予定")+"  "+new java.text.SimpleDateFormat("HH:mm:ss",I18n.locale(this)).format(new java.util.Date(e.endMs));
        if(e.finished())return prefix+I18n.tr(this,"終了");
        if(e.remainingMs<e.durationMs)return prefix+I18n.tr(this,"一時停止中");
        return prefix+I18n.tr(this,durationLabel(e.durationMs));
    }

    private String durationLabel(long ms) {
        long sec=Math.max(1L,ms/1000L),h=sec/3600,m=(sec/60)%60,x=sec%60;
        if(h>0)return h+"時間 "+m+"分"; if(m>0&&x>0)return m+"分 "+x+"秒"; if(m>0)return m+"分"; return x+"秒";
    }

    private void showAddTimerDialog() {
        if(!"timer".equals(mode))return;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(Ui.dp(this,18),0,Ui.dp(this,18),0);
        EditText label=new EditText(this);label.setHint(I18n.tr(this,"名前（任意）"));label.setSingleLine(true);label.setTextSize(17);label.setPadding(Ui.dp(this,14),Ui.dp(this,9),Ui.dp(this,14),Ui.dp(this,9));Ui.styleInput(label,this,Ui.SURFACE_2,14);box.addView(label,new LinearLayout.LayoutParams(-1,Ui.dp(this,54)));
        final String[] folder={TimerStore.UNFILED};TextView choose=timerTextAction("保存時のフォルダ："+folder[0],13,Ui.TEXT);choose.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);choose.setOnClickListener(v->showFolderPicker(folder[0],name->{folder[0]=name;choose.setText(I18n.tr(this,"保存時のフォルダ：")+name);}));box.addView(choose,Ui.gapTop(this,8));
        TextView caption=text("時間",13,Ui.MUTED);caption.setPadding(0,Ui.dp(this,14),0,0);box.addView(caption);
        LinearLayout inputs=new LinearLayout(this);EditText h=numberBox("時"),m=numberBox("分"),sec=numberBox("秒");inputs.addView(h,new LinearLayout.LayoutParams(0,-2,1));inputs.addView(m,new LinearLayout.LayoutParams(0,-2,1));inputs.addView(sec,new LinearLayout.LayoutParams(0,-2,1));box.addView(inputs);
        Switch save=new Switch(this);save.setText(I18n.tr(this,"開始時に保存リストにも登録"));save.setTextColor(Ui.TEXT);save.setChecked(true);Ui.styleSwitch(save,this);box.addView(save,Ui.gapTop(this,12));
        LinearLayout actions=new LinearLayout(this);Button saveOnly=Ui.button(this,"保存",false);Button once=Ui.button(this,"今回だけ",false);Button start=Ui.button(this,"開始",true);
        LinearLayout.LayoutParams actionLp=new LinearLayout.LayoutParams(0,Ui.dp(this,48),1);actions.addView(saveOnly,actionLp);LinearLayout.LayoutParams onceLp=new LinearLayout.LayoutParams(0,Ui.dp(this,48),1);onceLp.setMargins(Ui.dp(this,8),0,0,0);actions.addView(once,onceLp);box.addView(actions,Ui.gapTop(this,14));box.addView(start,Ui.gapTop(this,8));
        AlertDialog d=Ui.dialogBuilder(this).setTitle(I18n.tr(this,"タイマーを作成")).setView(box).setNegativeButton(I18n.tr(this,"閉じる"),null).create();
        saveOnly.setOnClickListener(v->createTimerFromDialog(d,label,h,m,sec,folder[0],"save",save.isChecked()));once.setOnClickListener(v->createTimerFromDialog(d,label,h,m,sec,folder[0],"once",false));start.setOnClickListener(v->createTimerFromDialog(d,label,h,m,sec,folder[0],"start",save.isChecked()));
        Ui.showDialog(d,this);
    }

    private void createTimerFromDialog(AlertDialog d,EditText label,EditText h,EditText m,EditText sec,String folder,String action,boolean keep){
        long total=(parseLong(h)*3600L+parseLong(m)*60L+parseLong(sec))*1000L;
        if(total<=0){Toast.makeText(this,I18n.tr(this,"時間を設定してください"),Toast.LENGTH_SHORT).show();return;}
        String name=label.getText().toString().trim();if(name.isEmpty())name=durationLabel(total);
        if("save".equals(action)){TimerStore.addSaved(this,name,total,folder);Toast.makeText(this,I18n.tr(this,"保存したタイマーに追加しました"),Toast.LENGTH_SHORT).show();}
        else if("once".equals(action)){TimerStore.addTemporary(this,name,total);Toast.makeText(this,I18n.tr(this,"今回だけ使うタイマーを準備しました"),Toast.LENGTH_SHORT).show();}
        else{TimerStore.Entry run;if(keep){TimerStore.Entry preset=TimerStore.addSaved(this,name,total,folder);run=TimerStore.addTemporaryFrom(this,preset);}else run=TimerStore.addTemporary(this,name,total);startTimerEntry(run);}
        d.dismiss();renderTimers();
    }

    private void startQuickTimer(long durationMs){TimerStore.Entry e=TimerStore.addTemporary(this,"",durationMs);startTimerEntry(e);renderTimers();}
    private void startTimerEntry(TimerStore.Entry e){
        if(e==null)return;
        if(isVideoMedia(e.soundUri))promptTimerVideoFullScreenPermissionIfNeeded();
        e.remainingMs=e.durationMs; e.endMs=System.currentTimeMillis()+e.durationMs; e.running=true;
        TimerStore.update(this,e);
        requestTimerNotificationPermissionIfNeeded();
        TimerReceiver.schedule(this,e.id,e.endMs);
    }

    private EditText numberBox(String hint) {
        EditText e=new EditText(this); e.setHint(I18n.tr(this,hint)); e.setHintTextColor(Ui.MUTED_2); e.setTextColor(Ui.TEXT);
        e.setInputType(android.text.InputType.TYPE_CLASS_NUMBER); e.setGravity(Gravity.CENTER); e.setTextSize(18); e.setSingleLine(true);
        e.setPadding(Ui.dp(this,8),Ui.dp(this,10),Ui.dp(this,8),Ui.dp(this,10));
        Ui.styleInput(e,this,Ui.SURFACE_2,12);return e;
    }
    private long parseLong(EditText e){try{return Long.parseLong(e.getText().toString().trim());}catch(Exception x){return 0L;}}

    private void toggleTimer(long id) {
        TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;
        if(e.running){
            e.remainingMs=e.remaining(); e.running=false; e.endMs=0L;
            TimerStore.update(this,e); TimerReceiver.cancel(this,id);
        } else {
            long rem=e.remainingMs>0?e.remainingMs:e.durationMs; e.remainingMs=rem; e.endMs=System.currentTimeMillis()+rem; e.running=true;
            TimerStore.update(this,e);
            requestTimerNotificationPermissionIfNeeded();
            TimerReceiver.schedule(this,id,e.endMs);
        }
        renderTimers();
    }

    private void chooseExtension(long id){
        long[] seconds={10,15,30,45,60,90,120,180,300,600};
        String[] options=new String[seconds.length];
        for(int i=0;i<options.length;i++)options[i]="＋ "+durationLabel(seconds[i]*1000L);
        Ui.dialogBuilder(this).setTitle(lapLanguage("タイマーを延長","Extend timer","타이머 연장"))
            .setItems(options,(d,index)->extendCountdown(id,seconds[index]*1000L))
            .setNegativeButton(android.R.string.cancel,null).show();
    }

    private void extendCountdown(long id,long delta) {
        TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;
        boolean ended=e.finished();
        e.durationMs+=delta;
        if(e.running){e.endMs+=delta;e.remainingMs=e.remaining();TimerReceiver.schedule(this,id,e.endMs);}else if(ended)e.remainingMs=delta;else e.remainingMs+=delta;
        TimerStore.update(this,e);renderTimers();
    }

    private void resetTimer(long id) {TimerStore.Entry e=TimerStore.find(this,id);if(e==null)return;TimerReceiver.cancel(this,id);e.running=false;e.endMs=0L;e.remainingMs=e.durationMs;TimerStore.update(this,e);renderTimers();}
    private String formatTimer(long ms){long total=(ms+999)/1000L,h=total/3600,m=(total/60)%60,x=total%60;return String.format(Locale.US,"%02d:%02d:%02d",h,m,x);}

    private boolean canUseTimerVideoFullScreen(){
        if(Build.VERSION.SDK_INT<34)return true;try{android.app.NotificationManager nm=getSystemService(android.app.NotificationManager.class);return nm==null||nm.canUseFullScreenIntent();}catch(Throwable ignored){return false;}
    }
    private void promptTimerVideoFullScreenPermissionIfNeeded(){
        if(Build.VERSION.SDK_INT<34||canUseTimerVideoFullScreen())return;
        try{Ui.dialogBuilder(this).setTitle(I18n.tr(this,"動画タイマーの全画面表示"))
            .setMessage(I18n.tr(this,"動画をタイマー終了時に画面いっぱいに表示するには、全画面通知の許可をオンにしてください。"))
            .setNegativeButton(I18n.tr(this,"あとで"),null)
            .setPositiveButton(I18n.tr(this,"設定を開く"),(d,w)->{try{android.content.Intent x=new android.content.Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,android.net.Uri.parse("package:"+getPackageName()));startActivity(x);}catch(Throwable ignored){}}).show();}catch(Throwable ignored){}
    }

    private boolean timerNotificationsAllowed(){
        if(Build.VERSION.SDK_INT<33)return true;
        try{return checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==android.content.pm.PackageManager.PERMISSION_GRANTED;}catch(Throwable ignored){return false;}
    }

    private void requestTimerNotificationPermissionIfNeeded(){
        if(Build.VERSION.SDK_INT<33||timerNotificationsAllowed())return;
        try{requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},REQ_TIMER_NOTIFICATION);}catch(Throwable ignored){}
    }

    private void refreshRunningTimerNotifications(){
        if(!timerNotificationsAllowed())return;
        for(TimerStore.Entry e:TimerStore.all(this))if(e.running)TimerReceiver.showRunning(this,e);
    }

    private void showTimerNotificationSettingsDialog(){
        try{
            Ui.dialogBuilder(this)
                    .setTitle(I18n.tr(this,"時計ツールの通知を表示できません"))
                    .setMessage(I18n.tr(this,"タイマーとストップウォッチの実行中表示を通知に出すには、IGNIDO Wakeの通知を許可してください。"))
                    .setNegativeButton(I18n.tr(this,"閉じる"),null)
                    .setPositiveButton(I18n.tr(this,"通知設定を開く"),(d,w)->{
                        try{
                            android.content.Intent i=new android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                            i.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName());
                            startActivity(i);
                        }catch(Throwable ignored){}
                    }).show();
        }catch(Throwable ignored){}
    }

    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults);
        if(requestCode!=REQ_TIMER_NOTIFICATION)return;
        if(timerNotificationsAllowed()){refreshRunningTimerNotifications();syncStopwatchNotification();} else showTimerNotificationSettingsDialog();
    }

    private void updateTimers() {
        if(!"timer".equals(mode)||timerList==null)return;boolean rebuild=false;
        for(TimerStore.Entry e:TimerStore.all(this)){
            long rem=e.remaining();if(e.running&&rem<=0){TimerReceiver.complete(this,e.id);rebuild=true;continue;}
            TextView time=findTimerView("timer_remaining_"+e.id),state=findTimerView("timer_state_"+e.id);
            ClockFaceActivity.AnalogFace analog=findTimerView("timer_analog_"+e.id);
            if(time!=null)time.setText(formatTimer(rem));if(analog!=null){double sec=(rem/1000d)%60d,min=(rem/60000d)%60d,hr=(rem/3600000d)%12d;analog.setHands(hr,min,sec);}if(state!=null){state.setText(timerStateText(e));state.setTextColor(e.running?Ui.ACCENT:(e.finished()?Ui.SUCCESS:Ui.MUTED));}
        }
        if(rebuild)renderTimers();
    }

    private <T extends View> T findTimerView(String tag){T v=timerList==null?null:timerList.findViewWithTag(tag);return v!=null?v:savedTimerRows==null?null:savedTimerRows.findViewWithTag(tag);}

    private void updateLiveUi() {
        updateLocalClock();
        if("world".equals(mode)) updateWorldRows();
        else if("stopwatch".equals(mode)) updateStopwatch();
        else if("timer".equals(mode)) updateTimers();
    }
}
