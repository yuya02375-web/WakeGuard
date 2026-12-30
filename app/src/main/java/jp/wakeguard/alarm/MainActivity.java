package jp.wakeguard.alarm;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.*;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

public class MainActivity extends Activity {
    private static final int REQUEST_ADD_ALARM_NOTIFICATIONS = 41;
    private String builtAppearanceKey;
    private boolean openEditorAfterNotificationPermission;
    private Boolean exactAlarmsAvailable;
    private LinearLayout list;
    private LinearLayout readinessCard;
    private Button retryBooking;
    private TextView readinessMessage, dateText;
    private android.widget.GridLayout tileGrid;
    private int tileColumnCount=2;
    private int shownAlarms;
    private int scheduleFilter;
    private String alarmQuery="";
    private TextView nextText,nextMeta;
    private Button tomorrowAction;
    private LinearLayout dayStrip;
    private String stripSignature="";
    private LinearLayout heroContent;
    private TextView emptyHeading;
    private StreakCompanionView dragonCompanion;
    private TextView dragonFormText,dragonLevelText,dragonProgressText,dragonSharedStreakText;
    private FrameLayout dragonProgressTrack;
    private View dragonProgressFill;

    private Button nextEdit;
    private long nextEditableId = -1;
    private final Handler countdownHandler=new Handler(Looper.getMainLooper());
    private final List<Runnable> alarmCountdowns = new ArrayList<>();
    private Map<Long, Boolean> renderedAlarmStates = Collections.emptyMap();
    private Map<Long, Long> renderedSnoozes = Collections.emptyMap();
    private final Runnable countdownTick = new Runnable() {
        @Override public void run() {
            List<AlarmStore.Entry> alarms = AlarmProfiles.all(MainActivity.this);
            if (!renderedAlarmStates.equals(alarmStates(alarms))
                    || !renderedSnoozes.equals(SnoozeScheduler.active(MainActivity.this))) {
                render();
            } else {
                refreshOverview();
                for (Runnable countdown : alarmCountdowns) countdown.run();
            }
            countdownHandler.postDelayed(this, 30000L);
        }
    };

    @Override protected void onCreate(Bundle b){
        super.onCreate(b); Ui.prepareActivity(this); builtAppearanceKey=appearanceKey(); AlarmService.ensureNotificationChannel(this);
        if (b != null) {
            pendingDay = b.getLong("pendingDay");
            templateId = b.getLong("templateId",-1);
            shownAlarms = b.getInt("shownAlarms");
            scheduleFilter=b.getInt("scheduleFilter");
            alarmQuery=b.getString("alarmQuery","");
            if (b.containsKey("agendaReturnDay")) agendaReturnDay = LocalDate.ofEpochDay(b.getLong("agendaReturnDay"));
            openEditorAfterNotificationPermission = b.getBoolean("addingAlarm");
        }
        buildUi();
        updateActionShortcuts();
        if(b==null) openActionShortcut(getIntent());
    }

    private void updateActionShortcuts() {
        android.content.pm.ShortcutManager shortcuts=getSystemService(android.content.pm.ShortcutManager.class);
        if(shortcuts==null || shortcuts.isRateLimitingActive())return;
        String[] actions={"add","tomorrow","timer","records"};
        String[] names={localized("アラーム追加","New alarm","알람 추가"),localized("明日の予定","Tomorrow","내일 일정"),
                localized("タイマー","Timers","타이머"),localized("起床記録","Wake history","기상 기록")};
        java.util.List<android.content.pm.ShortcutInfo> entries=new ArrayList<>();
        for(int i=0;i<actions.length && i<shortcuts.getMaxShortcutCountPerActivity();i++){
            Intent target=new Intent(this,MainActivity.class).setAction(getPackageName()+".quick."+actions[i])
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            entries.add(new android.content.pm.ShortcutInfo.Builder(this,"wake."+actions[i])
                .setShortLabel(names[i]).setRank(i).setIntent(target)
                .setIcon(android.graphics.drawable.Icon.createWithResource(this,R.mipmap.ic_launcher)).build());
        }
        try{shortcuts.setDynamicShortcuts(entries);}catch(IllegalStateException|IllegalArgumentException ignored){}
    }

    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        setIntent(intent);
        openActionShortcut(intent);
    }

    private void openActionShortcut(Intent intent){
        if(intent==null || intent.getAction()==null)return;
        String prefix=getPackageName()+".quick.";
        if(!intent.getAction().startsWith(prefix))return;
        String op=intent.getAction().substring(prefix.length());
        intent.setAction(Intent.ACTION_MAIN);
        getWindow().getDecorView().post(()->{
            if(isFinishing()||isDestroyed())return;
            if("tomorrow".equals(op))showAgenda(LocalDate.now().plusDays(1));
            else if("add".equals(op)){pendingDay=0;templateId=-1;onAddAlarmClicked();}
            else if("timer".equals(op))openClock("timer");
            else if("records".equals(op))Ui.launchNoAnimation(this,new Intent(this,StatsActivity.class));
        });
    }
    @Override protected void onResume(){
        super.onResume();
        String currentAppearance=appearanceKey();
        if(builtAppearanceKey!=null&&!builtAppearanceKey.equals(currentAppearance)){recreate();return;}
        if(dragonCompanion!=null)dragonCompanion.onResume();
        boolean canSchedule = AlarmScheduler.canScheduleExact(this);
        if (exactAlarmsAvailable == null || exactAlarmsAvailable != canSchedule) {
            exactAlarmsAvailable = canSchedule;
            AlarmScheduler.reschedule(this);
            if (canSchedule) SnoozeScheduler.restoreAll(this);
        }
        for(TimerStore.Entry e:TimerStore.all(this))if(e.running&&e.remaining()>1500L)TimerReceiver.schedule(this,e.id,e.endMs);
        render();countdownHandler.removeCallbacks(countdownTick);countdownHandler.postDelayed(countdownTick,30000L);
    }
    @Override protected void onPause(){countdownHandler.removeCallbacks(countdownTick);if(dragonCompanion!=null)dragonCompanion.onPause();super.onPause();}

    private String appearanceKey(){
        return UiProfiles.id(this)+":"+VisualDesigns.id(this)+":"+AppThemes.key(this);
    }

    private void buildUi(){
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackground(Ui.screenGradient(this));
        root.setClipChildren(true);root.setClipToPadding(true);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout top=new LinearLayout(this);top.setOrientation(LinearLayout.VERTICAL);
        top.setPadding(Ui.dp(this,22),Ui.dp(this,10),Ui.dp(this,22),Ui.dp(this,5));
        LinearLayout brandLine=new LinearLayout(this);brandLine.setGravity(Gravity.CENTER_VERTICAL);
        ImageView brandIcon=new ImageView(this);
        brandIcon.setImageResource(R.mipmap.ic_launcher);
        brandIcon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        LinearLayout.LayoutParams brandIconLp=new LinearLayout.LayoutParams(Ui.dp(this,24),Ui.dp(this,24));
        brandIconLp.setMarginEnd(Ui.dp(this,8));
        brandLine.addView(brandIcon,brandIconLp);
        TextView brand=Ui.overline(this,"IGNIDO  /  WAKE");
        brandLine.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
        dateText=Ui.text(this,"",12,Ui.readableTextColor(Ui.MUTED_2, Ui.SURFACE_2));
        dateText.setGravity(Gravity.CENTER);
        dateText.setSingleLine(true);
        dateText.setPadding(Ui.dp(this,10),Ui.dp(this,5),Ui.dp(this,10),Ui.dp(this,5));
        dateText.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,11,this));
        brandLine.addView(dateText,new LinearLayout.LayoutParams(-2,-2));top.addView(brandLine);
        TextView title=Ui.title(this,"アラーム",HomeMetrics.HEADER_TITLE_SP);
        title.setAccessibilityHeading(true);
        title.setPadding(0,Ui.dp(this,3),0,0);top.addView(title);content.addView(top);

        LinearLayout nextCard=new LinearLayout(this);
        nextCard.setOrientation(LinearLayout.VERTICAL);
        nextCard.setPadding(Ui.dp(this,16),Ui.dp(this,14),Ui.dp(this,16),Ui.dp(this,12));
        nextCard.setBackground(Ui.gradientRound(this,24,Ui.HERO_START,Ui.HERO_END));
        LinearLayout overview = new LinearLayout(this);
        overview.setGravity(Gravity.CENTER_VERTICAL);
        nextCard.addView(overview, new LinearLayout.LayoutParams(-1, -2));
        LinearLayout schedule = new LinearLayout(this);
        schedule.setOrientation(LinearLayout.VERTICAL);
        overview.addView(schedule, new LinearLayout.LayoutParams(0, -2, 1));
        TextView nextLabel=Ui.overline(this,"次の起床");
        nextLabel.setTextColor(Ui.HERO_TEXT);
        schedule.addView(nextLabel);
        heroContent=new LinearLayout(this);heroContent.setOrientation(LinearLayout.VERTICAL);
        schedule.addView(heroContent, new LinearLayout.LayoutParams(-1, -2));
        nextText=Ui.title(this,"",HomeMetrics.HERO_TIME_SP);nextText.setTextColor(Ui.HERO_TEXT);
        nextText.setTypeface(android.graphics.Typeface.create("sans-serif-medium",android.graphics.Typeface.NORMAL));
        nextText.setIncludeFontPadding(false);
        nextText.setSingleLine(true);
        nextText.setAutoSizeTextTypeUniformWithConfiguration(24,HomeMetrics.HERO_TIME_SP,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        nextText.setPadding(0,Ui.dp(this,2),0,0);
        heroContent.addView(nextText,new LinearLayout.LayoutParams(-1,-2));
        nextMeta=Ui.text(this,"",14,Ui.HERO_TEXT);
        heroContent.addView(nextMeta);

        emptyHeading=Ui.title(this,"",19);
        emptyHeading.setTextColor(Ui.HERO_TEXT);
        schedule.addView(emptyHeading, Ui.gapTop(this, 6));

        dragonCompanion=new StreakCompanionView(this);
        int artworkSize = getResources().getConfiguration().screenWidthDp < 360 ? 84 : 110;
        LinearLayout.LayoutParams dragonLp = new LinearLayout.LayoutParams(Ui.dp(this,artworkSize), Ui.dp(this,artworkSize));
        dragonLp.setMarginStart(Ui.dp(this,8));
        overview.addView(dragonCompanion, dragonLp);
        nextEdit=Ui.ghostButton(this,localized("次のアラームを編集","Edit next alarm","다음 알람 편집"));
        nextEdit.setOnClickListener(v->{if(nextEditableId>0)edit(nextEditableId);});
        nextCard.addView(nextEdit,Ui.gapTop(this,8));
        tomorrowAction=Ui.ghostButton(this, "");
        tomorrowAction.setOnClickListener(v->showAgenda(LocalDate.now().plusDays(1)));
        nextCard.addView(tomorrowAction,Ui.gapTop(this,6));
        Button sleepPlan = Ui.ghostButton(this,localized("7日間の起床・就寝目安","Wake & bedtime planner","7일 기상 및 취침 계획"));
        sleepPlan.setOnClickListener(v -> showSleepPlan(0));
        nextCard.addView(sleepPlan,Ui.gapTop(this,4));
        HorizontalScrollView strip=new HorizontalScrollView(this);
        dayStrip=Ui.row(this);stripSignature="";
        strip.addView(dayStrip);
        nextCard.addView(strip,Ui.gapTop(this,4));
        addDragonGrowthSummary(nextCard);
        LinearLayout.LayoutParams nextLp=new LinearLayout.LayoutParams(-1,-2);
        nextLp.setMargins(Ui.dp(this,16),Ui.dp(this,6),Ui.dp(this,16),Ui.dp(this,5));
        content.addView(nextCard,nextLp);
        addReadinessCard(content);

        list=new LinearLayout(this);list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(Ui.dp(this,18),Ui.dp(this,6),Ui.dp(this,18),Ui.dp(this,16));
        content.addView(list,new LinearLayout.LayoutParams(-1,-2));

        Button add=Ui.button(this,"アラームを追加",true);
        android.graphics.drawable.Drawable addIcon=getDrawable(R.drawable.ic_v292_action_add).mutate();
        addIcon.setTint(Ui.ON_ACCENT);int addIconSize=Ui.dp(this,20);
        addIcon.setBounds(0,0,addIconSize,addIconSize);
        add.setCompoundDrawablePadding(Ui.dp(this,8));add.setCompoundDrawables(addIcon,null,null,null);
        add.setOnClickListener(v->{ pendingDay=0; onAddAlarmClicked(); });
        LinearLayout addAction=new LinearLayout(this);
        addAction.setBackground(Ui.navigationSurface(this));
        addAction.setPadding(Ui.dp(this,18),Ui.dp(this,6),Ui.dp(this,18),Ui.dp(this,4));
        Button agenda=Ui.ghostButton(this,localized("日付別","By date","날짜별"));
        agenda.setOnClickListener(v->showAgenda(LocalDate.now()));
        LinearLayout.LayoutParams agendaParams=new LinearLayout.LayoutParams(-2,-2);
        agendaParams.setMarginEnd(Ui.dp(this,8));
        addAction.addView(agenda,agendaParams);
        addAction.addView(add,new LinearLayout.LayoutParams(0,-2,1));root.addView(addAction);
        root.addView(bottomNav());
        setContentView(root);
        Ui.applySystemBarInsets(this,root);
    }

    private LinearLayout bottomNav(){
        LinearLayout nav=new LinearLayout(this);nav.setGravity(Gravity.CENTER);nav.setPadding(Ui.dp(this,9),Ui.dp(this,2),Ui.dp(this,9),Ui.dp(this,2));nav.setBackground(Ui.navigationSurface(this));
        LinearLayout alarms=Ui.bottomTab(this,"アラーム",true);LinearLayout clock=Ui.bottomTab(this,"時計",false);LinearLayout records=Ui.bottomTab(this,"記録",false);LinearLayout settings=Ui.bottomTab(this,"設定",false);
        nav.addView(alarms,new LinearLayout.LayoutParams(0,-2,1));nav.addView(clock,new LinearLayout.LayoutParams(0,-2,1));nav.addView(records,new LinearLayout.LayoutParams(0,-2,1));nav.addView(settings,new LinearLayout.LayoutParams(0,-2,1));
        clock.setOnClickListener(v->openClock("world"));records.setOnClickListener(v->Ui.launchNoAnimation(this,new Intent(this,StatsActivity.class)));settings.setOnClickListener(v->Ui.launchNoAnimation(this,new Intent(this,SystemSettingsActivity.class)));return nav;
    }

    private void openClock(String mode){
        Ui.launchNoAnimation(this, new Intent(this,ClockActivity.class).putExtra("mode",mode));
    }
    private static final int EDIT_FROM_AGENDA = 42;
    private long pendingDay;
    private long templateId = -1;
    private LocalDate agendaReturnDay;

    private void edit(long id) {
        Intent intent = new Intent(this, AlarmEditorActivity.class).putExtra("alarmId", id);
        if (id < 0 && pendingDay > 0) intent.putExtra("newAlarmDay", pendingDay).putExtra("templateId",templateId);
        templateId = -1;
        pendingDay = 0;
        if (agendaReturnDay != null) startActivityForResult(intent, EDIT_FROM_AGENDA);
        else startActivity(intent);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode != EDIT_FROM_AGENDA || agendaReturnDay == null) return;
        LocalDate day = agendaReturnDay;
        agendaReturnDay = null;
        list.post(() -> showAgenda(day));
    }

    private void showSleepPlan(int offset) {
        android.content.SharedPreferences prefs = getSharedPreferences("wake_rest_plan",MODE_PRIVATE);
        LinearLayout body = Ui.card(this);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(body);
        AlertDialog dialog = Ui.dialogBuilder(this)
            .setTitle(localized("起床と就寝","Wake & bedtime","기상 및 취침")).setView(scroll)
            .setNegativeButton(android.R.string.ok,null).create();
        LinearLayout days = new LinearLayout(this);
        days.setOrientation(LinearLayout.VERTICAL);
        Runnable refresh = () -> {
            days.removeAllViews();
            ZoneId zone = ZoneId.systemDefault();
            DateTimeFormatter clock = DateTimeFormatter.ofPattern("HH:mm",I18n.locale(this));
            List<AlarmStore.Entry> alarms = AlarmProfiles.all(this);
            for(int i=0;i<7;i++) {
                LocalDate day = LocalDate.now().plusDays(offset+i);
                List<Long> fires = new ArrayList<>();
                for(AlarmStore.Entry alarm:alarms) {
                    long at=AlarmScheduler.upcomingOn(this,alarm,day);
                    if(at>0) fires.add(at);
                }
                Collections.sort(fires);
                String label=day.format(DateTimeFormatter.ofPattern("M/d EEE",I18n.locale(this)));
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.VERTICAL);
                row.setPadding(Ui.dp(this,14),Ui.dp(this,12),Ui.dp(this,14),Ui.dp(this,12));
                row.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,14,this));
                row.setOnClickListener(v->{dialog.dismiss();showAgenda(day);});
                if(fires.isEmpty()) {
                    row.addView(Ui.text(this,label+"    "+localized("予定なし","No alarms","알람 없음"),16,Ui.MUTED));
                } else {
                    ZonedDateTime first=Instant.ofEpochMilli(fires.get(0)).atZone(zone);
                    ZonedDateTime bed=first.minusMinutes(prefs.getInt("sleep",480));
                    ZonedDateTime prep=bed.minusMinutes(prefs.getInt("prep",20));
                    String prev=localized("前日 ","Prev ","전날 ");
                    row.addView(Ui.title(this,label+"    "+first.format(clock),20));
                    row.addView(Ui.text(this,localized("準備 ","Prep ","준비 ")+(prep.toLocalDate().equals(day)?"":prev)+prep.format(clock)
                        +"    "+localized("就寝 ","Bed ","취침 ")+(bed.toLocalDate().equals(day)?"":prev)+bed.format(clock),14,Ui.TEXT),Ui.gapTop(this,4));
                    boolean close=false;
                    StringBuilder other=new StringBuilder();
                    for(int n=1;n<fires.size();n++) {
                        if(fires.get(n)-fires.get(n-1)<600000)close=true;
                        if(n<=4)other.append("  ").append(Instant.ofEpochMilli(fires.get(n)).atZone(zone).format(clock));
                    }
                    if(fires.size()>1)row.addView(Ui.text(this,agendaCount(fires.size())+other.toString(),13,Ui.MUTED));
                    if(close)row.addView(Ui.text(this,localized("10分未満の間隔あり","Less than 10 min apart","10분 미만 간격"),13,Ui.ACCENT));
                    if(prep.isBefore(ZonedDateTime.now()))row.addView(Ui.text(this,bed.isBefore(ZonedDateTime.now())?
                        localized("就寝目安を過ぎています","Past bedtime","취침 시간 지남"):localized("就寝準備の時間です","Time to wind down","취침 준비 시간"),13,Ui.ACCENT));
                }
                days.addView(row,Ui.gapTop(this,8));
            }
        };
        for(String key:new String[]{"sleep","prep"}) {
            boolean sleep=key.equals("sleep");
            LinearLayout adjust=Ui.row(this);
            Button down=Ui.ghostButton(this,"−"),up=Ui.ghostButton(this,"＋");
            TextView value=Ui.text(this,"",16,Ui.TEXT);
            value.setGravity(Gravity.CENTER);
            Runnable bind=()->{
                int minutes=prefs.getInt(key,sleep?480:20);
                value.setText((sleep?localized("睡眠 ","Sleep ","수면 "):localized("就寝準備 ","Prep ","준비 ")) + relativeText(minutes*60000L));
                down.setEnabled(minutes>(sleep?60:0));
                up.setEnabled(minutes<(sleep?900:180));
            };
            View.OnClickListener change=v->{
                int next=prefs.getInt(key,sleep?480:20)+(v==up?1:-1)*(sleep?15:5);
                prefs.edit().putInt(key,next).apply();
                bind.run(); refresh.run();
            };
            down.setOnClickListener(change);up.setOnClickListener(change);
            adjust.addView(down);adjust.addView(value,new LinearLayout.LayoutParams(0,-2,1));adjust.addView(up);
            body.addView(adjust);bind.run();
        }
        body.addView(Ui.text(this,localized("最初の予定から逆算します。予約は変更されません。","Calculated from the first alarm. Alarms stay unchanged.","첫 알람 기준이며 예약은 변경되지 않습니다."),13,Ui.MUTED));
        Button swap=Ui.ghostButton(this,offset==0?localized("次の7日間","Next 7 days","다음 7일"):localized("今日から","From today","오늘부터"));
        swap.setOnClickListener(v->{dialog.dismiss();showSleepPlan(offset==0?7:0);});
        body.addView(swap,Ui.gapTop(this,6));body.addView(days);
        refresh.run();dialog.show();
    }

    private void showAgenda(LocalDate day) {
        LocalDate today = LocalDate.now();
        if (day.isBefore(today)) { showAgenda(today); return; }
        Locale locale = I18n.locale(this);
        String title = day.format(DateTimeFormatter.ofPattern("yyyy/M/d (EEE)", locale));
        LinearLayout body = Ui.card(this);
        LinearLayout nav = Ui.row(this);
        Button previous = Ui.ghostButton(this, localized("前日", "Prev", "전날"));
        previous.setEnabled(day.isAfter(today));
        Button pick = Ui.ghostButton(this, localized("日付を選ぶ", "Pick date", "날짜 선택"));
        Button next = Ui.ghostButton(this, localized("翌日", "Next", "다음 날"));
        nav.addView(previous, new LinearLayout.LayoutParams(0,-2,1));
        nav.addView(pick, new LinearLayout.LayoutParams(0,-2,1.6f));
        nav.addView(next, new LinearLayout.LayoutParams(0,-2,1));
        body.addView(nav);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(body);
        AlertDialog dialog = Ui.dialogBuilder(this).setTitle(title).setView(scroll)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(localized("この日に追加", "Add on this date", "이 날짜에 추가"), (d, which) -> {
                    agendaReturnDay = day;
                    templateId = -1;
                    pendingDay = day.toEpochDay();
                    onAddAlarmClicked();
                }).create();
        previous.setOnClickListener(v -> { dialog.dismiss(); showAgenda(day.minusDays(1)); });
        next.setOnClickListener(v -> { dialog.dismiss(); showAgenda(day.plusDays(1)); });
        pick.setOnClickListener(v -> {
            DatePickerDialog picker = new DatePickerDialog(this, (view, year, month, date) -> {
                dialog.dismiss();
                showAgenda(LocalDate.of(year, month + 1, date));
            }, day.getYear(), day.getMonthValue() - 1, day.getDayOfMonth());
            picker.getDatePicker().setMinDate(today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli());
            picker.show();
        });
        List<AlarmStore.Entry> alarms = AlarmProfiles.all(this);
        addMonth(body, dialog, day, today, alarms);
        addAgendaWeek(body, dialog, day, today, alarms);
        if (!AlarmScheduler.canScheduleExact(this)) {
            body.addView(Ui.text(this, localized("正確なアラームの許可が必要です", "Exact alarm permission required", "정확한 알람 권한이 필요합니다"), 14, Ui.DANGER), Ui.gapTop(this,12));
        }
        TreeMap<Long, List<Button>> rows = new TreeMap<>();
        for (AlarmStore.Entry alarm : alarms) {
            long at = AlarmScheduler.upcomingOn(this, alarm, day);
            if (at <= 0) continue;
            String time = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm", locale));
            String name = alarm.label.trim();
            Button row = Ui.ghostButton(this, time + (name.isEmpty() ? "" : "   " + name) + "\n" + scheduleLabel(alarm) + "   ›");
            row.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            row.setOnClickListener(v -> { agendaReturnDay = day; dialog.dismiss(); edit(alarm.id); });
            rows.computeIfAbsent(at, k -> new ArrayList<>()).add(row);
        }
        if (rows.isEmpty()) {
            body.addView(Ui.text(this, localized("この日の残りの通常アラームはありません", "No upcoming regular alarms on this date", "이 날짜에 남은 일반 알람이 없습니다"), 15, Ui.TEXT), Ui.gapTop(this,16));
        }
        if (!rows.isEmpty()) {
            DateTimeFormatter clock=DateTimeFormatter.ofPattern("HH:mm",locale);
            String first=Instant.ofEpochMilli(rows.firstKey()).atZone(ZoneId.systemDefault()).format(clock);
            String last=Instant.ofEpochMilli(rows.lastKey()).atZone(ZoneId.systemDefault()).format(clock);
            String span=first.equals(last)?first:first+" – "+last;
            body.addView(Ui.title(this,span+"   ·   "+agendaCount(rows.values().stream().mapToLong(group->group.size()).sum()),18),Ui.gapTop(this,14));
        }
        Long priorTime=null;
        for (Map.Entry<Long,List<Button>> slot : rows.entrySet()) {
            List<Button> group=slot.getValue();
            if(priorTime!=null){
                long minutes=(slot.getKey()-priorTime)/60000L;
                if(minutes>0 && minutes<=10)body.addView(Ui.text(this,localized("前の予約から"+minutes+"分後",minutes+" min after previous alarm","이전 알람 "+minutes+"분 후"),13,Ui.ACCENT),Ui.gapTop(this,10));
            }
            priorTime=slot.getKey();
            if (group.size() > 1) body.addView(Ui.text(this, localized("同じ時刻に複数の設定があります", "Multiple alarms at this time", "같은 시각에 여러 알람이 있습니다"), 13, Ui.ACCENT), Ui.gapTop(this,10));
            for (Button row : group) body.addView(row, Ui.gapTop(this,8));
        }
        if (!alarms.isEmpty()) {
            String copyTitle = localized("既存の設定から追加", "Use existing settings", "기존 설정으로 추가");
            Button copy = Ui.ghostButton(this, copyTitle);
            copy.setOnClickListener(v -> {
                String[] names = new String[alarms.size()];
                for (int i=0;i<names.length;i++) {
                    AlarmStore.Entry entry=alarms.get(i);
                    names[i]=String.format(locale,"%02d:%02d   %s",entry.hour,entry.minute,entry.label)
                            +"\n"+scheduleLabel(entry);
                }
                Ui.dialogBuilder(this).setTitle(copyTitle).setItems(names,(d,index)->{
                    templateId=alarms.get(index).id;
                    agendaReturnDay=day;
                    pendingDay=day.toEpochDay();
                    dialog.dismiss();
                    onAddAlarmClicked();
                }).setNegativeButton(android.R.string.cancel,null).show();
            });
            body.addView(copy,Ui.gapTop(this,12));
        }
        if (!day.equals(today)) dialog.setButton(AlertDialog.BUTTON_NEUTRAL, localized("今日へ", "Today", "오늘"), (d, which) -> showAgenda(today));
        dialog.show();
    }

    private void addMonth(LinearLayout body, AlertDialog dialog, LocalDate selected, LocalDate today, List<AlarmStore.Entry> alarms) {
        LocalDate first=selected.withDayOfMonth(1);
        LinearLayout header=Ui.row(this);
        Button back=Ui.ghostButton(this,"‹"), forward=Ui.ghostButton(this,"›");
        back.setContentDescription(localized("前月","Previous month","이전 달"));
        forward.setContentDescription(localized("翌月","Next month","다음 달"));
        back.setEnabled(first.isAfter(today));
        back.setOnClickListener(v->{dialog.dismiss();LocalDate prev=selected.minusMonths(1);showAgenda(prev.isBefore(today)?today:prev);});
        forward.setOnClickListener(v->{dialog.dismiss();showAgenda(selected.plusMonths(1));});
        TextView month=Ui.title(this,first.format(DateTimeFormatter.ofPattern("MMM yyyy",I18n.locale(this))),16);
        month.setGravity(Gravity.CENTER);
        header.addView(back,new LinearLayout.LayoutParams(Ui.dp(this,48),-2));
        header.addView(month,new LinearLayout.LayoutParams(0,-2,1));
        header.addView(forward,new LinearLayout.LayoutParams(Ui.dp(this,48),-2));
        body.addView(header,Ui.gapTop(this,6));
        int offset=first.getDayOfWeek().getValue()-1;
        LocalDate start=first.minusDays(offset);
        for(int r=-1;r*7<offset+first.lengthOfMonth();r++){
            LinearLayout line=Ui.row(this);
            for(int c=0;c<7;c++){
                LocalDate date=start.plusDays(Math.max(0,r)*7L+c);
                TextView cell=Ui.text(this,"",r<0?11:14,Ui.MUTED);
                cell.setGravity(Gravity.CENTER);
                if(r<0) cell.setText(date.getDayOfWeek().getDisplayName(java.time.format.TextStyle.NARROW,I18n.locale(this)));
                else if(date.getMonth()==first.getMonth()){
                    cell.setText(String.valueOf(date.getDayOfMonth()));
                    if(!date.isBefore(today)){
                        Set<Long> unique=new HashSet<>();
                        int n=0;
                        for(AlarmStore.Entry alarm:alarms){
                            long at=AlarmScheduler.upcomingOn(this,alarm,date);
                            if(at>0){n++;unique.add(at);}
                        }
                        boolean conflict=n>unique.size();
                        boolean current=date.equals(selected);
                        String marker=conflict?"!":n>0?"•":"";
                        cell.setText(date.getDayOfMonth()+"\n"+marker);
                        cell.setTextColor(conflict?Ui.DANGER:n>0||current?Ui.ACCENT_2:Ui.TEXT);
                        cell.setSelected(current);
                        if(current)cell.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.ACCENT_2,10,this));
                        cell.setContentDescription(date.format(DateTimeFormatter.ofPattern("M/d EEE",I18n.locale(this)))+" "+agendaCount(n)+(conflict?localized(" 重複"," conflict"," 중복"):""));
                        cell.setOnClickListener(v->{dialog.dismiss();showAgenda(date);});
                    } else cell.setAlpha(.5f);
                }
                line.addView(cell,new LinearLayout.LayoutParams(0,Ui.dp(this,r<0?24:46),1));
            }
            body.addView(line);
        }
        body.addView(Ui.text(this,localized("• 予約あり     ! 同じ時刻に重複","• Scheduled     ! Same time","• 예약     ! 같은 시각"),12,Ui.MUTED));
    }

    private void addAgendaWeek(LinearLayout body, AlertDialog dialog, LocalDate selected, LocalDate today, List<AlarmStore.Entry> alarms) {
        LinearLayout week = new LinearLayout(this);
        week.setOrientation(LinearLayout.VERTICAL);
        LocalDate start = selected.minusDays(3).isBefore(today) ? today : selected.minusDays(3);
        DateTimeFormatter format = DateTimeFormatter.ofPattern("M/d EEE", I18n.locale(this));
        for (int offset = 0; offset < 7; offset++) {
            LocalDate day = start.plusDays(offset);
            java.util.LongSummaryStatistics times = alarms.stream().mapToLong(alarm -> AlarmScheduler.upcomingOn(this, alarm, day)).filter(at -> at > 0).summaryStatistics();
            long count = times.getCount();
            String label = day.format(format) + "   ·   " + agendaCount(count);
            if (count > 0) label += "   " + Instant.ofEpochMilli(times.getMin()).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm"));
            Button row = day.equals(selected) ? Ui.button(this,label,true) : Ui.ghostButton(this,label);
            row.setSelected(day.equals(selected));
            row.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            if (!day.equals(selected)) row.setOnClickListener(v -> { dialog.dismiss(); showAgenda(day); });
            week.addView(row, Ui.gapTop(this,4));
        }
        LinearLayout dates = new LinearLayout(this);
        dates.setOrientation(LinearLayout.VERTICAL);
        Button toggle = Ui.ghostButton(this, localized("7日間の予定", "7-day schedule", "7일 일정"));
        week.setVisibility(View.GONE);
        toggle.setOnClickListener(v -> {
            boolean open = week.getVisibility() != View.VISIBLE;
            week.setVisibility(open ? View.VISIBLE : View.GONE);
            toggle.setSelected(open);
        });
        dates.addView(toggle);
        dates.addView(week);
        body.addView(dates, Ui.gapTop(this,8));
    }

    private String agendaCount(long count) {
        return localized(count + "件", count + (count == 1 ? " alarm" : " alarms"), count + "개");
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        state.putLong("pendingDay", pendingDay);
        state.putLong("templateId", templateId);
        state.putInt("shownAlarms", shownAlarms);
        state.putInt("scheduleFilter",scheduleFilter);
        state.putString("alarmQuery",alarmQuery);
        if (agendaReturnDay != null) state.putLong("agendaReturnDay", agendaReturnDay.toEpochDay());
        state.putBoolean("addingAlarm", openEditorAfterNotificationPermission);
        super.onSaveInstanceState(state);
    }

    private void onAddAlarmClicked(){
        if(Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED){edit(-1);return;}
        Ui.dialogBuilder(this)
                .setTitle(localized("アラームの通知", "Alarm notifications", "알람 알림"))
                .setMessage(localized(
                        "通知を許可すると、設定した時刻にアラームを知らせます。許可しなくてもアラーム設定は続けられます。",
                        "Allow notifications so WakeGuard can alert you at the time you set. You can continue without allowing them.",
                        "알림을 허용하면 설정한 시간에 WakeGuard가 알려줍니다. 허용하지 않아도 알람 설정은 계속할 수 있습니다."))
                .setNegativeButton(localized("あとで", "Later", "나중에"), (dialog, which) -> edit(-1))
                .setPositiveButton(localized("通知を許可", "Allow notifications", "알림 허용"), (dialog, which) -> {
                    openEditorAfterNotificationPermission=true;
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},REQUEST_ADD_ALARM_NOTIFICATIONS);
                })
                .setOnCancelListener(dialog -> { agendaReturnDay = null; pendingDay = 0; })
                .show();
    }

    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults);
        if(requestCode!=REQUEST_ADD_ALARM_NOTIFICATIONS||!openEditorAfterNotificationPermission)return;
        openEditorAfterNotificationPermission=false;
        edit(-1);
    }

    private void addReadinessCard(LinearLayout content) {
        readinessCard = Ui.card(this);
        readinessCard.setPadding(Ui.dp(this,16),Ui.dp(this,12),Ui.dp(this,16),Ui.dp(this,10));
        TextView title = Ui.title(this, localized("端末設定を確認", "Check device settings", "기기 설정 확인"), 16);
        title.setAccessibilityHeading(true);
        readinessCard.addView(title);
        readinessMessage = Ui.text(this, "", 14, Ui.readableTextColor(Ui.TEXT, Ui.SURFACE));
        readinessCard.addView(readinessMessage, Ui.gapTop(this, 4));
        Button settings = Ui.ghostButton(this, localized("設定を開く", "Open settings", "설정 열기"));
        settings.setOnClickListener(v ->
                Ui.launchNoAnimation(this, new Intent(this, SystemSettingsActivity.class)));
        retryBooking=Ui.ghostButton(this,localized("アラームを再登録","Retry scheduling","알람 다시 등록"));
        retryBooking.setOnClickListener(v->{
            AlarmScheduler.reschedule(this);
            render();
            if(!AlarmScheduler.needsRetry(this)&&AlarmScheduler.canScheduleExact(this))
                Toast.makeText(this,localized("予約を更新しました","Schedule updated","예약을 갱신했습니다"),Toast.LENGTH_SHORT).show();
        });
        readinessCard.addView(retryBooking,Ui.gapTop(this,4));
        readinessCard.addView(settings, Ui.gapTop(this, 4));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.setMargins(Ui.dp(this,16), Ui.dp(this,5), Ui.dp(this,16), Ui.dp(this,4));
        content.addView(readinessCard, params);
    }

    private void refreshReadiness() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        List<String> issues = new ArrayList<>();
        if (!AlarmScheduler.canScheduleExact(this)) {
            issues.add(localized("正確なアラームが許可されていません。", "Exact alarms are disabled.", "정확한 알람이 허용되지 않았습니다."));
        }
        if (manager != null && !manager.areNotificationsEnabled()) {
            issues.add(localized("アプリの通知がオフです。", "App notifications are off.", "앱 알림이 꺼져 있습니다."));
        } else if (Build.VERSION.SDK_INT >= 34 && manager != null && !manager.canUseFullScreenIntent()) {
            issues.add(localized("ロック画面の全画面表示が許可されていません。", "Full-screen alerts on the lock screen are disabled.", "잠금 화면의 전체 화면 알림이 허용되지 않았습니다."));
        }
        boolean failed=AlarmScheduler.needsRetry(this);
        retryBooking.setVisibility(failed&&AlarmScheduler.canScheduleExact(this)?View.VISIBLE:View.GONE);
        if(failed)issues.add(localized("一部の予約処理に失敗しました。再登録してください。","Some alarms could not be scheduled. Please retry.","일부 알람 예약에 실패했습니다. 다시 등록하세요."));
        readinessCard.setVisibility(issues.isEmpty() ? View.GONE : View.VISIBLE);
        readinessMessage.setText(String.join("\n", issues));
    }

    private static Map<Long, Boolean> alarmStates(List<AlarmStore.Entry> alarms) {
        Map<Long, Boolean> states = new HashMap<>();
        for (AlarmStore.Entry alarm : alarms) states.put(alarm.id, alarm.enabled);
        return states;
    }

    private void updateDayStrip(List<AlarmStore.Entry> alarms){
        LocalDate first=LocalDate.now();
        StringBuilder key=new StringBuilder(first.toString()).append(AlarmScheduler.canScheduleExact(this));
        String[] labels=new String[7],descriptions=new String[7];
        boolean[] active=new boolean[7];
        for(int i=0;i<7;i++){
            LocalDate day=first.plusDays(i);
            long earliest=Long.MAX_VALUE;
            int total=0;
            for(AlarmStore.Entry alarm:alarms){
                long at=AlarmScheduler.upcomingOn(this,alarm,day);
                if(at<=0)continue;
                earliest=Math.min(earliest,at);total++;
            }
            active[i]=total>0;
            key.append('/').append(earliest).append(':').append(total);
            String name=i==0?localized("今日","Today","오늘"):day.format(DateTimeFormatter.ofPattern("d EEE",I18n.locale(this)));
            String time=total==0?"—":Instant.ofEpochMilli(earliest).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm",I18n.locale(this)));
            labels[i]=name+"\n"+time;
            descriptions[i]=name+" "+agendaCount(total)+" "+time;
        }
        if(stripSignature.contentEquals(key))return;
        stripSignature=key.toString();
        dayStrip.removeAllViews();
        for(int i=0;i<7;i++){
            LocalDate day=first.plusDays(i);
            TextView chip=Ui.text(this,labels[i],13,active[i]?Ui.HERO_TEXT:Ui.MUTED);
            chip.setGravity(Gravity.CENTER);
            chip.setLineSpacing(Ui.dp(this,4),1f);
            chip.setContentDescription(descriptions[i]);
            chip.setBackground(Ui.roundStroke(Ui.SURFACE_2,i==0?Ui.ACCENT_2:Ui.BORDER,12,this));
            chip.setTextColor(active[i]?Ui.TEXT:Ui.MUTED);
            chip.setOnClickListener(v->showAgenda(day));
            chip.setFocusable(true);
            LinearLayout.LayoutParams tile=new LinearLayout.LayoutParams(-2,-2);
            tile.setMarginEnd(Ui.dp(this,6));
            chip.setMinWidth(Ui.dp(this,67));
            chip.setPadding(Ui.dp(this,9),Ui.dp(this,10),Ui.dp(this,9),Ui.dp(this,10));
            dayStrip.addView(chip,tile);
        }
    }

    private void refreshOverview() {
        String date = LocalDate.now().format(DateTimeFormatter.ofPattern("M/d · EEE",I18n.locale(this)));
        if (!date.contentEquals(dateText.getText())) dateText.setText(date);
        boolean hasNext = refreshNext();
        LocalDate tomorrow = LocalDate.now().plusDays(1);
        long first = Long.MAX_VALUE;
        int count = 0;
        List<AlarmStore.Entry> upcomingWeek=AlarmProfiles.all(this);
        updateDayStrip(upcomingWeek);
        for (AlarmStore.Entry alarm : upcomingWeek) {
            long at = AlarmScheduler.upcomingOn(this, alarm, tomorrow);
            if (at > 0) {
                first = Math.min(first, at);
                count++;
            }
        }
        String summary = localized("明日のアラーム", "Tomorrow's alarms", "내일 알람") + "   ·   " + agendaCount(count);
        if (count > 0 && AlarmScheduler.canScheduleExact(this)) {
            summary += "   ·   " + Instant.ofEpochMilli(first).atZone(ZoneId.systemDefault())
                    .format(DateTimeFormatter.ofPattern("HH:mm",I18n.locale(this)));
        }
        if (!summary.contentEquals(tomorrowAction.getText())) tomorrowAction.setText(summary);
        heroContent.setVisibility(hasNext ? View.VISIBLE : View.GONE);
        emptyHeading.setVisibility(hasNext ? View.GONE : View.VISIBLE);
        if (!hasNext) {
            boolean anyEnabled = renderedAlarmStates.containsValue(true);
            emptyHeading.setText(!anyEnabled && !renderedAlarmStates.isEmpty()
                    ? localized("アラームはオフです", "Alarms are off", "알람이 꺼져 있습니다")
                    : localized("予定はありません", "No alarm scheduled", "예정된 알람이 없습니다"));
        }
    }

    private void render(){
        list.removeAllViews();
        alarmCountdowns.clear();
        List<AlarmStore.Entry> alarms=AlarmProfiles.all(this);
        renderedAlarmStates = alarmStates(alarms);
        renderedSnoozes = SnoozeScheduler.active(this);
        Map<Long, Long> upcoming = new HashMap<>();
        for (AlarmStore.Entry alarm : alarms) {
            long next = alarm.enabled ? AlarmScheduler.nextTriggerMillis(this, alarm) : -1;
            upcoming.put(alarm.id, next > 0 ? next : Long.MAX_VALUE);
        }
        alarms.sort(Comparator.comparingLong((AlarmStore.Entry e) -> upcoming.get(e.id))
                .thenComparingInt(e -> e.hour).thenComparingInt(e -> e.minute));
        int enabled=0;for(AlarmStore.Entry e:alarms)if(upcoming.get(e.id)!=Long.MAX_VALUE)enabled++;
        refreshOverview();
        refreshReadiness();
        refreshDragonGrowth();
        if(alarms.isEmpty()){
            LinearLayout empty = Ui.card(this);
            TextView hint = Ui.text(this, localized(
                    "起床する時刻と曜日を決めて、最初のアラームを追加できます。",
                    "Choose a time and days for your first alarm.",
                    "시간과 요일을 정해 첫 알람을 추가할 수 있습니다."),
                    15, Ui.readableTextColor(Ui.MUTED, Ui.SURFACE));
            empty.addView(hint);
            list.addView(empty, Ui.cardParams(this));
            return;
        }
        LinearLayout listHeading=Ui.row(this);
        listHeading.setPadding(Ui.dp(this,2),Ui.dp(this,2),Ui.dp(this,2),Ui.dp(this,3));
        TextView listTitle=Ui.sectionHeader(this,I18n.tr(this,"アラーム一覧"));
        listTitle.setAccessibilityHeading(true);
        listTitle.setPadding(0,Ui.dp(this,5),0,Ui.dp(this,5));
        listHeading.addView(listTitle,new LinearLayout.LayoutParams(0,-2,1));
        listHeading.addView(Ui.pill(this,I18n.tr(this,"有効なアラーム")+"  "+enabled));list.addView(listHeading);
        Map<Long,Long> snoozes=renderedSnoozes;
        if(snoozes.size()>1){
            LinearLayout allSnoozes=Ui.row(this);allSnoozes.setGravity(Gravity.CENTER_VERTICAL);
            allSnoozes.setPadding(Ui.dp(this,4),Ui.dp(this,8),Ui.dp(this,4),Ui.dp(this,8));
            String countText=String.format(I18n.locale(this),I18n.tr(this,"スヌーズ中  %d件"),snoozes.size());
            TextView count=Ui.text(this,countText,14,Ui.TEXT);
            allSnoozes.addView(count,new LinearLayout.LayoutParams(0,-2,1));
            Button cancelAll=Ui.ghostButton(this,I18n.tr(this,"すべて取消"));
            cancelAll.setTextColor(Ui.ACCENT_2);
            cancelAll.setOnClickListener(v->Ui.dialogBuilder(this)
                .setTitle(localized("スヌーズをすべて取り消しますか？","Cancel all snoozes?","다시 알림을 모두 취소할까요?"))
                .setMessage(localized("スヌーズ中のアラームは再度鳴りません。起床記録はつきません。","No more snooze alerts. No wake-up will be logged.","다시 울리지 않으며 기상으로 기록되지 않습니다."))
                .setNegativeButton(android.R.string.cancel,null)
                .setPositiveButton(localized("すべて取り消す","Cancel all","모두 취소"),(dialog,which)->{SnoozeScheduler.cancelAll(this);render();}).show());
            allSnoozes.addView(cancelAll);
            list.addView(allSnoozes);list.addView(Ui.divider(this));
        }
        LinearLayout filters=Ui.row(this);
        addAlarmFilter(filters,0,localized("すべて","All","전체"));
        addAlarmFilter(filters,1,localized("オン","On","켜짐"));
        addAlarmFilter(filters,2,localized("オフ","Off","꺼짐"));
        list.addView(filters,Ui.gapTop(this,8));
        boolean filtered=!alarmQuery.isEmpty()||scheduleFilter!=0;
        if(alarms.size()>2 || filtered){
            LinearLayout tools=Ui.row(this);
            String label=filtered?scheduleLabels()[scheduleFilter]+(alarmQuery.isEmpty()?"":"  ·  "+alarmQuery):localized("名前・時刻・種類で探す","Find by name, time or type","이름·시간·유형으로 찾기");
            Button find=Ui.ghostButton(this,label);
            find.setSingleLine(true);
            find.setEllipsize(android.text.TextUtils.TruncateAt.END);
            find.setOnClickListener(v->searchAlarms());
            tools.addView(find,new LinearLayout.LayoutParams(0,-2,1));
            if(filtered){
                Button reset=Ui.ghostButton(this,localized("解除","Clear","초기화"));
                reset.setOnClickListener(v->{scheduleFilter=0;alarmQuery="";render();});
                tools.addView(reset);
            }
            list.addView(tools,Ui.gapTop(this,5));
        }
        if(filtered)alarms.removeIf(entry->!matchesAlarm(entry,alarmQuery,scheduleFilter));
        if(shownAlarms != 0) alarms.removeIf(alarm -> alarm.enabled != (shownAlarms == 1));
        if(alarms.isEmpty()){
            list.addView(Ui.text(this,localized("この条件のアラームはありません","No matching alarms","해당하는 알람이 없습니다"),15,Ui.MUTED),Ui.gapTop(this,12));
            return;
        }
        if("tiles".equals(Ui.LAYOUT_MODE)){
            int screenWidthDp=getResources().getConfiguration().screenWidthDp;
            boolean largeText = getResources().getConfiguration().fontScale >= 1.3f;
            tileColumnCount=screenWidthDp<380 || (largeText && screenWidthDp<600) ? 1 : (screenWidthDp>=720 && !largeText ? 3 : 2);
            tileGrid=new android.widget.GridLayout(this);tileGrid.setColumnCount(tileColumnCount);tileGrid.setUseDefaultMargins(false);
            tileGrid.setPadding(0,Ui.dp(this,2),0,0);
            list.addView(tileGrid,new LinearLayout.LayoutParams(-1,-2));
            for(int i=0;i<alarms.size();i++)addAlarmTile(alarms.get(i),i);
            return;
        }
        tileGrid=null;
        for(AlarmStore.Entry e:alarms)addAlarmRow(e);
    }

    private String[] scheduleLabels(){
        return new String[]{localized("すべての種類","All types","전체 유형"),localized("日付指定","Dated","날짜 지정"),
            localized("繰り返し","Repeating","반복"),localized("日付なしの1回","Once","한 번"),
            localized("ミッションあり","Mission","미션"),localized("スヌーズ中","Snoozed","다시 알림 중")};
    }

    private boolean matchesAlarm(AlarmStore.Entry e,String text,int kind){
        if(kind==1 && e.calendarDay<=0 || kind==2 && e.oneShot() || kind==3 && (!e.oneShot()||e.calendarDay>0)
            ||kind==4 && "NONE".equals(AlarmStore.normalizeMission(e.missionType))
            ||kind==5 && !renderedSnoozes.containsKey(e.id))return false;
        if(text.isEmpty())return true;
        String time=String.format(Locale.ROOT,"%02d:%02d",e.hour,e.minute);
        String haystack=(e.label+" "+time+" "+time.replace(":","")+" "+scheduleLabel(e)).toLowerCase(Locale.ROOT);
        for(String word:text.toLowerCase(Locale.ROOT).split("[\\s　]+"))if(!haystack.contains(word))return false;
        return true;
    }

    private void searchAlarms(){
        LinearLayout content=Ui.card(this);
        EditText query=new EditText(this);
        query.setSingleLine(true);
        query.setHint(localized("名前、07:30、0730","Name, 07:30, 0730","이름, 07:30, 0730"));
        query.setText(alarmQuery);
        query.setSelection(query.length());
        Ui.styleInput(query,this,Ui.SURFACE_2,12);
        content.addView(query);
        RadioGroup group=new RadioGroup(this);
        String[] labels=scheduleLabels();
        for(int i=0;i<labels.length;i++){
            RadioButton option=new RadioButton(this);
            option.setId(100+i);
            option.setText(labels[i]);option.setTextColor(Ui.TEXT);
            option.setMinHeight(Ui.dp(this,44));
            group.addView(option);
        }
        group.check(100+scheduleFilter);
        content.addView(group);
        TextView count=Ui.text(this,"",14,Ui.ACCENT_2);
        content.addView(count,Ui.gapTop(this,8));
        List<AlarmStore.Entry> all=AlarmProfiles.all(this);
        Runnable refresh=()->{
            String phrase=query.getText().toString().trim();
            long hits=all.stream().filter(item->matchesAlarm(item,phrase,group.getCheckedRadioButtonId()-100)).count();
            count.setText(agendaCount(hits));
        };
        query.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){refresh.run();}
        });
        group.setOnCheckedChangeListener((g,id)->refresh.run());refresh.run();
        ScrollView scroll=new ScrollView(this);scroll.addView(content);
        Ui.dialogBuilder(this).setTitle(localized("アラームを探す","Find alarms","알람 찾기")).setView(scroll)
            .setNegativeButton(android.R.string.cancel,null)
            .setNeutralButton(localized("リセット","Reset","초기화"),(d,w)->{scheduleFilter=0;shownAlarms=0;alarmQuery="";render();})
            .setPositiveButton(localized("表示","Show","보기"),(d,w)->{
                alarmQuery=query.getText().toString().trim();scheduleFilter=group.getCheckedRadioButtonId()-100;
                shownAlarms=0;render();
            }).show();
    }

    private void addAlarmFilter(LinearLayout filters, int value, String label){
        Button filter=shownAlarms==value ? Ui.button(this,label,true) : Ui.ghostButton(this,label);
        filter.setSelected(shownAlarms==value);
        filter.setOnClickListener(v->{shownAlarms=value;render();});
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(0,-2,1);
        if(value!=0)params.setMarginStart(Ui.dp(this,5));
        filters.addView(filter,params);
    }

    private String localized(String ja,String en,String ko){
        String language=I18n.language(this);
        return "ko".equals(language)?ko:"en".equals(language)?en:ja;
    }

    private void addAlarmTile(AlarmStore.Entry e,int index){
        LinearLayout tile=Ui.card(this);tile.setPadding(Ui.dp(this,14),Ui.dp(this,10),Ui.dp(this,14),Ui.dp(this,10));
        tile.setMinimumHeight(Ui.dp(this,HomeMetrics.TILE_MIN_HEIGHT_DP));tile.setClickable(true);tile.setFocusable(true);tile.setForeground(Ui.rippleForeground(this,18));tile.setOnClickListener(v->edit(e.id));
        if(e.id>=1000)tile.setOnLongClickListener(v->{confirmDelete(e);return true;});
        LinearLayout head=Ui.row(this);head.setPadding(0,0,0,Ui.dp(this,4));
        TextView time=Ui.title(this,String.format(Locale.JAPAN,"%02d:%02d",e.hour,e.minute),28);
        time.setTextColor(e.enabled?Ui.ACCENT_2:Ui.MUTED_2);time.setIncludeFontPadding(false);head.addView(time,new LinearLayout.LayoutParams(0,-2,1));
        Switch on=new Switch(this);on.setChecked(e.enabled);Ui.styleSwitch(on,this);head.addView(on);tile.addView(head);
        String label=(e.label==null||e.label.trim().isEmpty())?I18n.tr(this,"アラーム"):e.label.trim();
        TextView name=Ui.title(this,label,15);name.setSingleLine(true);name.setEllipsize(android.text.TextUtils.TruncateAt.END);tile.addView(name);
        TextView schedule=Ui.text(this,scheduleLabel(e),12,e.enabled?Ui.ACCENT:Ui.MUTED);schedule.setSingleLine(true);schedule.setEllipsize(android.text.TextUtils.TruncateAt.END);schedule.setPadding(0,Ui.dp(this,4),0,0);tile.addView(schedule);
        TextView countdown=Ui.text(this,"",13,Ui.readableTextColor(Ui.ACCENT_2, Ui.SURFACE));
        countdown.setPadding(0,Ui.dp(this,3),0,0);
        tile.addView(countdown);
        bindCountdown(countdown, e);
        TextView mission=Ui.text(this,AlarmProfiles.missionIcon(e.missionType)+"  "+I18n.tr(this,AlarmProfiles.missionName(e.missionType)),12,Ui.MUTED);mission.setSingleLine(true);mission.setEllipsize(android.text.TextUtils.TruncateAt.END);mission.setPadding(0,Ui.dp(this,6),0,0);tile.addView(mission);
        addSnoozeActions(tile, e);
        on.setContentDescription(I18n.tr(this,label)+"  "+I18n.tr(this,"アラーム"));
        on.setOnClickListener(v->{if(on.isChecked()&&e.calendarDay>0&&e.fixedAt<=System.currentTimeMillis()+2000L){
                on.setChecked(false);
                edit(e.id);
                return;
            }
            e.enabled=on.isChecked();AlarmProfiles.save(this,e);if(!e.enabled){SnoozeScheduler.cancel(this,e.id);if(e.id>=1000)AlarmScheduler.cancelExtraAlarm(this,e.id);}AlarmScheduler.reschedule(this);render();});
        android.widget.GridLayout.LayoutParams lp=new android.widget.GridLayout.LayoutParams(
                android.widget.GridLayout.spec(index/Math.max(1,tileColumnCount)),android.widget.GridLayout.spec(index%Math.max(1,tileColumnCount),1f));
        lp.width=0;lp.height=-2;lp.setMargins(Ui.dp(this,3),Ui.dp(this,3),Ui.dp(this,3),Ui.dp(this,8));tileGrid.addView(tile,lp);
    }

    private void addAlarmRow(AlarmStore.Entry e){
        LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(Ui.dp(this,16),Ui.dp(this,12),Ui.dp(this,16),Ui.dp(this,12));
        row.setBackground(Ui.alarmCard(this,e.enabled));
        if(Build.VERSION.SDK_INT>=21)row.setElevation(Ui.cardElevationPx(this));
        row.setOnClickListener(v->edit(e.id));
        if(e.id>=1000)row.setOnLongClickListener(v->{confirmDelete(e);return true;});

        LinearLayout first=new LinearLayout(this);first.setGravity(Gravity.CENTER_VERTICAL);
        TextView time=Ui.title(this,String.format(Locale.JAPAN,"%02d:%02d",e.hour,e.minute),HomeMetrics.ALARM_TIME_SP);
        time.setTextColor(e.enabled?Ui.ACCENT_2:Ui.MUTED_2);
        time.setTypeface(android.graphics.Typeface.create("sans-serif-light",android.graphics.Typeface.NORMAL));
        time.setIncludeFontPadding(false);
        android.graphics.drawable.GradientDrawable statusDot=new android.graphics.drawable.GradientDrawable();
        statusDot.setShape(android.graphics.drawable.GradientDrawable.OVAL);
        statusDot.setColor(e.enabled?Ui.ACCENT_2:Ui.MUTED_2);
        int statusDotSize=Ui.dp(this,6);statusDot.setBounds(0,0,statusDotSize,statusDotSize);
        time.setCompoundDrawablePadding(Ui.dp(this,8));time.setCompoundDrawables(statusDot,null,null,null);
        LinearLayout details=new LinearLayout(this);details.setOrientation(LinearLayout.VERTICAL);
        details.setPadding(Ui.dp(this,12),0,Ui.dp(this,5),0);
        String label=(e.label==null||e.label.trim().isEmpty())?"アラーム":e.label.trim();
        TextView name=Ui.title(this,label,15);
        name.setTypeface(android.graphics.Typeface.create("sans-serif-medium",android.graphics.Typeface.BOLD));
        name.setTextColor(e.enabled?Ui.TEXT:Ui.MUTED);
        name.setSingleLine(true);name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        details.addView(name);
        String scheduleText=scheduleLabel(e);
        TextView countdown=Ui.text(this,"",13,Ui.readableTextColor(Ui.ACCENT_2, Ui.SURFACE));
        details.addView(countdown, Ui.gapTop(this,2));
        bindCountdown(countdown, e);
        TextView schedule=Ui.text(this,scheduleText,11.5f,e.enabled?Ui.ACCENT_2:Ui.MUTED_2);
        schedule.setSingleLine(true);schedule.setEllipsize(android.text.TextUtils.TruncateAt.END);
        schedule.setMaxWidth(Ui.dp(this,260));
        schedule.setPadding(Ui.dp(this,8),Ui.dp(this,4),Ui.dp(this,8),Ui.dp(this,4));
        schedule.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,9,this));
        first.addView(time,new LinearLayout.LayoutParams(-2,-2));
        first.addView(details,new LinearLayout.LayoutParams(0,-2,1));
        Switch on=new Switch(this);on.setChecked(e.enabled);Ui.styleSwitch(on,this);
        on.setContentDescription(I18n.tr(this,label)+"  "+I18n.tr(this,"アラーム"));
        if(e.id>=1000){
            Button del=Ui.ghostButton(this,I18n.tr(this,"削除"));
            del.setTextSize(11);del.setTextColor(Ui.DANGER);
            del.setPadding(0,0,0,0);
            del.setMinWidth(Math.round(48f*getResources().getDisplayMetrics().density));
            del.setContentDescription(I18n.tr(this,"アラームを削除"));
            del.setOnClickListener(v->confirmDelete(e));
            first.addView(del);
        }
        first.addView(on);row.addView(first);

        LinearLayout scheduleRow=new LinearLayout(this);
        scheduleRow.setGravity(Gravity.CENTER_VERTICAL);
        scheduleRow.setPadding(Ui.dp(this,2),Ui.dp(this,7),0,0);
        scheduleRow.addView(schedule,new LinearLayout.LayoutParams(-2,-2));
        row.addView(scheduleRow);

        String missionText=I18n.tr(this,AlarmProfiles.missionName(e.missionType))+
                "  ·  "+I18n.tr(this,AlarmProfiles.missionSummary(this,e.id));
        LinearLayout missionRow=new LinearLayout(this);missionRow.setGravity(Gravity.CENTER_VERTICAL);
        missionRow.setPadding(Ui.dp(this,2),Ui.dp(this,4),0,0);
        TextView missionIcon=Ui.text(this,AlarmProfiles.missionIcon(e.missionType),11,e.enabled?Ui.ACCENT_2:Ui.MUTED);
        missionIcon.setGravity(Gravity.CENTER);missionIcon.setTypeface(null,android.graphics.Typeface.BOLD);
        missionIcon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        missionRow.addView(missionIcon,new LinearLayout.LayoutParams(Ui.dp(this,16),Ui.dp(this,16)));
        TextView detail=Ui.text(this,missionText,12,Ui.MUTED);
        detail.setSingleLine(true);detail.setEllipsize(android.text.TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams detailLp=new LinearLayout.LayoutParams(0,-2,1);
        detailLp.setMargins(Ui.dp(this,7),0,0,0);missionRow.addView(detail,detailLp);
        row.addView(missionRow);

        addSnoozeActions(row, e);
        on.setOnClickListener(v->{
            if(on.isChecked()&&e.calendarDay>0&&e.fixedAt<=System.currentTimeMillis()+2000L){
                on.setChecked(false);
                edit(e.id);
                return;
            }
            e.enabled=on.isChecked();AlarmProfiles.save(this,e);
            if(!e.enabled){SnoozeScheduler.cancel(this,e.id);if(e.id>=1000)AlarmScheduler.cancelExtraAlarm(this,e.id);}
            AlarmScheduler.reschedule(this);render();
        });
        if("timeline".equals(Ui.LAYOUT_MODE)){
            LinearLayout event=new LinearLayout(this);event.setOrientation(LinearLayout.HORIZONTAL);
            event.setGravity(Gravity.TOP);event.setPadding(Ui.dp(this,5),0,0,0);
            View marker=new View(this);marker.setBackground(Ui.round(Ui.ACCENT_2,9,this));
            LinearLayout.LayoutParams markerLp=new LinearLayout.LayoutParams(Ui.dp(this,9),Ui.dp(this,9));
            markerLp.setMargins(0,Ui.dp(this,18),Ui.dp(this,8),0);event.addView(marker,markerLp);
            LinearLayout.LayoutParams cardLp=new LinearLayout.LayoutParams(0,-2,1);
            cardLp.bottomMargin=Ui.dp(this,10);event.addView(row,cardLp);
            list.addView(event,new LinearLayout.LayoutParams(-1,-2));
        }else{
            LinearLayout.LayoutParams cardLp=Ui.cardParams(this);cardLp.bottomMargin=Ui.dp(this,10);
            list.addView(row,cardLp);
        }
    }

    private void bindCountdown(TextView countdown, AlarmStore.Entry alarm) {
        Runnable update = () -> {
            long now = System.currentTimeMillis();
            long next = alarm.enabled && AlarmScheduler.canScheduleExact(this) ? AlarmScheduler.nextTriggerMillis(this, alarm) : -1L;
            countdown.setVisibility(next > now ? View.VISIBLE : View.GONE);
            if (next > now) {
                String text = String.format(I18n.locale(this), I18n.tr(this,"あと %s"),relativeText(next-now));
                if (!text.contentEquals(countdown.getText())) countdown.setText(text);
            }
        };
        update.run();
        if (alarm.enabled) alarmCountdowns.add(update);
    }

    private void addSnoozeActions(LinearLayout card, AlarmStore.Entry alarm) {
        Long at = renderedSnoozes.get(alarm.id);
        if (at == null) return;
        TextView status = Ui.text(this, "", 13, Ui.readableTextColor(Ui.ACCENT_2, Ui.SURFACE));
        card.addView(status, Ui.gapTop(this, 7));
        Runnable update = () -> {
            long remaining = at - System.currentTimeMillis();
            String value = remaining > 0
                    ? String.format(I18n.locale(this),I18n.tr(this,"スヌーズ中  ·  あと %s"),relativeText(remaining))
                    : I18n.tr(this,"スヌーズ中");
            if (!value.contentEquals(status.getText())) status.setText(value);
        };
        update.run();
        alarmCountdowns.add(update);

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        Button awake = Ui.ghostButton(this, "起きた");
        awake.setTextSize(13);
        awake.setTextColor(Ui.readableTextColor(Ui.SUCCESS, Ui.SURFACE_2));
        awake.setOnClickListener(v -> { SnoozeScheduler.markAwake(this,alarm.id); render(); });
        actions.addView(awake, new LinearLayout.LayoutParams(0,-2,1));
        Button cancel = Ui.ghostButton(this, "取消");
        cancel.setTextSize(13);
        cancel.setOnClickListener(v -> Ui.dialogBuilder(this)
            .setTitle(localized("スヌーズを取り消しますか？","Cancel snooze?","다시 알림을 취소할까요?"))
            .setMessage(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("M/d HH:mm",I18n.locale(this)))+"  ·  "+
                localized("起床記録はつきません","No wake-up will be logged","기상으로 기록되지 않습니다"))
            .setNegativeButton(android.R.string.cancel,null)
            .setPositiveButton(localized("取り消す","Cancel snooze","취소하기"),(d,w)->{SnoozeScheduler.cancel(this,alarm.id);render();}).show());
        LinearLayout.LayoutParams cancelParams = new LinearLayout.LayoutParams(0,-2,1);
        cancelParams.setMarginStart(Ui.dp(this,6));
        actions.addView(cancel, cancelParams);
        card.addView(actions, Ui.gapTop(this, 4));
    }

    private void confirmDelete(AlarmStore.Entry e){
        if(e==null||e.id<1000)return;
        Ui.dialogBuilder(this)
                .setTitle(I18n.tr(this,"アラームを削除"))
                .setMessage(I18n.tr(this,"このアラームだけ削除します。"))
                .setNegativeButton(I18n.tr(this,"キャンセル"),null)
                .setPositiveButton(I18n.tr(this,"削除"),(d,w)->{
                    SnoozeScheduler.cancel(this,e.id);
                    AlarmScheduler.cancelExtraAlarm(this,e.id);
                    AlarmProfiles.delete(this,e.id);
                    AlarmScheduler.reschedule(this);
                    render();
                }).show();
    }

    private void addDragonGrowthSummary(LinearLayout nextCard){
        LinearLayout summary=new LinearLayout(this);
        summary.setOrientation(LinearLayout.VERTICAL);
        summary.setPadding(Ui.dp(this,14),Ui.dp(this,9),Ui.dp(this,14),Ui.dp(this,9));
        int summaryInk = Ui.readableTextColor(Ui.TEXT, Ui.SURFACE);
        int summaryDetail = Ui.readableTextColor(Ui.MUTED, Ui.SURFACE);
        summary.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,16,this));

        LinearLayout titleRow=new LinearLayout(this);
        titleRow.setGravity(Gravity.CENTER_VERTICAL);
        dragonFormText=Ui.text(this,"竜の卵",15,summaryInk);
        dragonFormText.setTypeface(android.graphics.Typeface.create("sans-serif-medium",android.graphics.Typeface.BOLD));
        titleRow.addView(dragonFormText,new LinearLayout.LayoutParams(0,-2,1));
        dragonLevelText=Ui.text(this,"",13,Ui.readableTextColor(Ui.ACCENT_2, Ui.SURFACE_2));
        dragonLevelText.setTypeface(null,android.graphics.Typeface.BOLD);
        dragonLevelText.setGravity(Gravity.CENTER);
        dragonLevelText.setPadding(Ui.dp(this,8),Ui.dp(this,4),Ui.dp(this,8),Ui.dp(this,4));
        dragonLevelText.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,10,this));
        LinearLayout.LayoutParams levelLp=new LinearLayout.LayoutParams(-2,-2);
        levelLp.setMarginStart(Ui.dp(this,8));
        titleRow.addView(dragonLevelText,levelLp);
        summary.addView(titleRow);

        dragonProgressText=Ui.text(this,"",13,summaryDetail);
        dragonProgressText.setPadding(0,Ui.dp(this,4),0,Ui.dp(this,7));
        summary.addView(dragonProgressText);

        dragonProgressTrack=new FrameLayout(this);
        dragonProgressTrack.setBackground(Ui.round(Ui.SURFACE_3,4,this));
        dragonProgressTrack.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        dragonProgressFill=new View(this);
        dragonProgressFill.setBackground(Ui.round(Ui.readableTextColor(Ui.ACCENT_2, Ui.SURFACE_3),4,this));
        dragonProgressTrack.addView(dragonProgressFill,new FrameLayout.LayoutParams(0,-1,Gravity.START));
        summary.addView(dragonProgressTrack,new LinearLayout.LayoutParams(-1,Ui.dp(this,5)));

        dragonSharedStreakText=Ui.text(this,"",13,summaryDetail);
        dragonSharedStreakText.setVisibility(View.GONE);
        summary.addView(dragonSharedStreakText,Ui.gapTop(this,6));

        nextCard.addView(summary,Ui.gapTop(this,9));
    }

    private void refreshDragonGrowth(){
        if(dragonCompanion==null)return;
        StreakGrowth.ensure(this);
        long level=StreakGrowth.level(this);
        dragonCompanion.setGrowth(level,StreakTracker.displayCurrent(this));
        dragonFormText.setText(StreakGrowth.growthDescriptor(this,level));
        dragonLevelText.setText("Lv."+level);
        boolean linked=SharedStreak.isLinked(this);
        long remaining=StreakGrowth.remainingToNext(level);
        if(remaining>0L){
            dragonProgressText.setText(String.format(I18n.locale(this),
                    I18n.tr(this,linked?"次の成長段階まであと %d 日分の記録":"次の成長段階まであと %d 回"),remaining));
        }else{
            dragonProgressText.setText(I18n.tr(this,"最終段階で成長中"));
        }
        dragonSharedStreakText.setVisibility(linked?View.VISIBLE:View.GONE);
        if(linked){
            dragonSharedStreakText.setText(SharedStreak.displayText(this,SharedStreak.summarize(this,LocalDate.now())));
        }
        float progress=StreakGrowth.progressToNext(level);
        dragonProgressTrack.post(()->{
            int width=Math.round(dragonProgressTrack.getWidth()*progress);
            FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)dragonProgressFill.getLayoutParams();
            if(lp.width!=width){lp.width=width;dragonProgressFill.setLayoutParams(lp);}
        });
    }

    private boolean refreshNext(){
        long regular = -1;
        long alarmId = -1;
        String alarmName = "";
        if (AlarmScheduler.canScheduleExact(this)) {
            for (AlarmStore.Entry alarm : AlarmProfiles.all(this)) {
                if (!alarm.enabled) continue;
                long trigger = AlarmScheduler.nextTriggerMillis(this, alarm);
                if (trigger > 0 && (regular < 0 || trigger < regular)) {
                    regular = trigger;
                    alarmId = alarm.id;
                    alarmName = alarm.label.trim();
                }
            }
        }
        long snooze = SnoozeScheduler.nextAt(this);
        boolean nextIsSnooze = snooze > 0 && (regular < 0 || snooze <= regular);
        long ms = nextIsSnooze ? snooze : regular;
        nextEditableId = nextIsSnooze ? -1 : alarmId;
        nextEdit.setVisibility(nextEditableId > 0 ? View.VISIBLE : View.GONE);
        if (ms <= 0) return false;
        ZonedDateTime z = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault());
        nextText.setText(z.format(DateTimeFormatter.ofPattern("HH:mm", I18n.locale(this))));
        String when=z.format(DateTimeFormatter.ofPattern(I18n.datePattern(this,"short"),I18n.locale(this)));
        String prefix=nextIsSnooze?I18n.tr(this,"スヌーズ中")+"  ·  ":"";
        String remaining=String.format(I18n.locale(this),I18n.tr(this,"あと %s"),relativeText(ms-System.currentTimeMillis()));nextMeta.setText(when+"  ·  "+prefix+remaining+(nextIsSnooze||alarmName.isEmpty()?"":"\n"+alarmName));
        return true;
    }
    private String relativeText(long ms){long mins=Math.max(1,(long)Math.ceil(ms/60000.0));long h=mins/60,m=mins%60;String duration;if(h==0)duration=m+"分";else if(m==0)duration=h+"時間";else duration=h+"時間"+m+"分";return I18n.tr(this,duration);}
    private String scheduleLabel(AlarmStore.Entry alarm){
        if(alarm.calendarDay==0)return repeatText(alarm.dayMask);
        String status = alarm.fixedAt <= System.currentTimeMillis() ?
                localized(" · 期限切れ", " · Past", " · 지난 일정") : "";
        return java.time.LocalDate.ofEpochDay(alarm.calendarDay).format(
                java.time.format.DateTimeFormatter.ofPattern("yyyy/M/d (EEE)",I18n.locale(this))) + status;
    }

    private String repeatText(int m){if(m==0)return I18n.tr(this,"1回のみ");if((m&127)==127)return I18n.tr(this,"毎日");String[]n={"月","火","水","木","金","土","日"};StringBuilder b=new StringBuilder();for(int i=0;i<7;i++)if((m&(1<<i))!=0){if(b.length()>0)b.append(" ");b.append(I18n.tr(this,n[i]));}return b.toString();}

}
