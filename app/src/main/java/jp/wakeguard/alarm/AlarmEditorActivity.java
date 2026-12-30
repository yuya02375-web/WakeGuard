package jp.wakeguard.alarm;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.graphics.Typeface;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.io.*;
import java.time.*;
import java.util.Locale;
import java.util.Objects;

public class AlarmEditorActivity extends Activity {
    private static final int REQ_AUDIO=81,REQ_VIDEO=82,REQ_STEPS_PERMISSION=83;
    private static final String STATE_DRAFT="alarmEditorDraft";
    private static final String[] MISSION_KEYS={"NONE","STEPS","MATH","TAP","CODE","SHAKE","MEMORY","TYPE","HOLD","SWIPE","ORDER","REVERSE","RANDOM"};
    private static final int[] DAY_PRESET_MASKS={0,31,96,127};
    private static final String[] DAY_PRESET_LABELS={"一回だけ","平日","週末","毎日"};
    private Button dateButton,clearDate;
    private long alarmId; private AlarmStore.Entry draft,initialDraft;
    private EditText label,steps,missionCount; private Button time,sound,ringDuration,fullStopDuration,preNotify,snooze,preview,missionChange; private CheckBox[] days=new CheckBox[7]; private TextView[] dayPresetViews=new TextView[4];
    private Switch enabled,ringAutoStop,fullAutoStop,snoozeEnabled; private LinearLayout snoozeIntervalRow; private boolean renderingSnooze; private SeekBar volume; private TextView volumeText,soundStatus,stepsLabel,countLabel,missionNote,daySummary,autoStopSummary,autoStopWarning;
    private LinearLayout missionSelectionPanel,stepsControl,countControl; private TextView selectedMissionTitle; private Button[] missionTiles=new Button[MISSION_KEYS.length];
    private RadioGroup vibration; private RadioButton[] vibrationChoices=new RadioButton[3]; private String selectedMission="NONE",pendingStepMission; private MediaPlayer previewPlayer;
    private ScrollView editorScroll;

    @Override protected void onCreate(Bundle b){super.onCreate(b);Ui.prepareActivity(this);alarmId=getIntent().getLongExtra("alarmId",-1L);
        Bundle savedDraft=b==null?null:b.getBundle(STATE_DRAFT);
        if(savedDraft!=null)alarmId=savedDraft.getLong("alarmId",alarmId);
        if(alarmId>=1000L){draft=AlarmStore.find(this,alarmId);if(draft==null){Toast.makeText(this,editorText("このアラームはすでに削除されています","This alarm has already been deleted","이 알람은 이미 삭제되었습니다"),Toast.LENGTH_LONG).show();finish();return;}}
        else draft=alarmId<0?AlarmProfiles.defaults(this):AlarmProfiles.get(this,alarmId);
        long templateId=getIntent().getLongExtra("templateId",-1);
        if(alarmId<0 && templateId>=0){
            for(AlarmStore.Entry source:AlarmProfiles.all(this)){
                if(source.id!=templateId)continue;
                draft=copyEntry(source);
                draft.id=-1L;
                draft.enabled=true;
                draft.dayMask=0;
                draft.setDate(0);
                break;
            }
        }
        long requestedDay = getIntent().getLongExtra("newAlarmDay",0);
        if (alarmId < 0 && requestedDay >= LocalDate.now().toEpochDay() && requestedDay <= 2932896L) {
            draft.dayMask = 0;
            draft.enabled = true;
            draft.setDate(requestedDay);
        }
        initialDraft=copyEntry(draft);
        if(savedDraft!=null)restoreDraft(savedDraft);
        selectedMission=AlarmStore.normalizeMission(draft.missionType);
        build();
        render();
        if (savedDraft == null && alarmId < 0 && draft.calendarDay > 0) {
            time.post(() -> time.performClick());
        }
        if(savedDraft!=null){
            steps.setText(savedDraft.getString("stepsInput", ""));
            missionCount.setText(savedDraft.getString("countInput", ""));
            if(savedDraft.getBoolean("missionPickerOpen"))toggleMissionPicker();
            int scrollY=savedDraft.getInt("scrollY");
            editorScroll.post(()->editorScroll.scrollTo(0,scrollY));
        }
    }

    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);
        if(draft==null||label==null)return;
        Bundle state=new Bundle();
        state.putLong("alarmId",alarmId);
        state.putInt("hour",draft.hour);
        state.putInt("minute",draft.minute);
        state.putLong("fixedAt",draft.fixedAt);
        state.putLong("calendarDay",draft.calendarDay);
        state.putInt("days",selectedDays());
        state.putBoolean("enabled",enabled.isChecked());
        state.putString("label",label.getText().toString());
        state.putString("mission",selectedMission);
        state.putString("stepsInput",steps.getText().toString());
        state.putString("countInput",missionCount.getText().toString());
        state.putInt("volume",volume.getProgress());
        state.putString("vibration",selectedVibration());
        state.putString("soundUri",draft.soundUri);
        state.putString("soundName",draft.soundName);
        state.putLong("soundBytes",draft.soundBytes);
        state.putLong("soundDuration",draft.soundDurationMs);
        state.putInt("ringDuration",draft.ringDurationSec);
        state.putInt("fullStopDuration",draft.fullStopDurationSec);
        state.putInt("preNotify",draft.preNotifyMin);
        state.putInt("snooze",draft.snoozeMinutes);
        state.putBoolean("missionPickerOpen",missionSelectionPanel.getVisibility()==View.VISIBLE);
        state.putInt("scrollY",editorScroll.getScrollY());
        out.putBundle(STATE_DRAFT,state);
    }

    private void restoreDraft(Bundle state){
        draft.hour=state.getInt("hour",draft.hour);
        draft.minute=state.getInt("minute",draft.minute);
        draft.calendarDay=state.getLong("calendarDay",draft.calendarDay);
        draft.fixedAt=state.getLong("fixedAt",draft.fixedAt);
        draft.dayMask=state.getInt("days",draft.dayMask);
        draft.enabled=state.getBoolean("enabled",draft.enabled);
        draft.label=state.getString("label",draft.label);
        draft.missionType=state.getString("mission",draft.missionType);
        draft.volume=state.getInt("volume",draft.volume);
        draft.vibration=state.getString("vibration",draft.vibration);
        draft.soundUri=state.getString("soundUri",draft.soundUri);
        draft.soundName=state.getString("soundName",draft.soundName);
        draft.soundBytes=state.getLong("soundBytes",draft.soundBytes);
        draft.soundDurationMs=state.getLong("soundDuration",draft.soundDurationMs);
        draft.ringDurationSec=state.getInt("ringDuration",draft.ringDurationSec);
        draft.fullStopDurationSec=state.getInt("fullStopDuration",draft.fullStopDurationSec);
        draft.preNotifyMin=state.getInt("preNotify",draft.preNotifyMin);
        draft.snoozeMinutes=state.getInt("snooze",draft.snoozeMinutes);
    }

    private int selectedDays(){
        int mask=0;
        for(int index=0;index<days.length;index++)if(days[index].isChecked())mask|=1<<index;
        return mask;
    }

    private String selectedVibration(){
        if(vibrationChoices[0].isChecked())return "OFF";
        if(vibrationChoices[2].isChecked())return "STRONG";
        return "IRREGULAR";
    }

    private void build(){
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackground(Ui.screenGradient(this));
        LinearLayout top=Ui.row(this);top.setPadding(Ui.dp(this,12),Ui.dp(this,14),Ui.dp(this,18),Ui.dp(this,10));
        ImageButton back=Ui.iconButton(this,R.drawable.ic_v292_action_back,false,"戻る");back.setOnClickListener(v->finishWithUnsavedChangesCheck());top.addView(back);
        TextView heading=Ui.title(this,I18n.tr(this,alarmId<0?"アラームを追加":"アラームを編集"),22);heading.setPadding(Ui.dp(this,8),0,0,0);top.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        root.addView(top);

        ScrollView sv=new ScrollView(this);editorScroll=sv;sv.setFillViewport(false);sv.setClipToPadding(false);LinearLayout body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);body.setPadding(Ui.dp(this,18),Ui.dp(this,10),Ui.dp(this,18),Ui.dp(this,18));sv.addView(body);root.addView(sv,new LinearLayout.LayoutParams(-1,0,1));

        HorizontalScrollView editorSections=new HorizontalScrollView(this);
        editorSections.setHorizontalScrollBarEnabled(false);
        LinearLayout sectionLinks=new LinearLayout(this);
        editorSections.addView(sectionLinks);
        body.addView(editorSections,Ui.cardParams(this));
        LinearLayout timeHero=Ui.card(this);timeHero.setBackground(Ui.round(Ui.HERO_START,26,this));timeHero.setPadding(Ui.dp(this,20),Ui.dp(this,16),Ui.dp(this,20),Ui.dp(this,16));
        TextView timeHeader=Ui.sectionHeader(this,editorText("時刻と日付","Time and date","시간 및 날짜"));timeHeader.setTextColor(Ui.HERO_TEXT);timeHero.addView(timeHeader);
        LinearLayout timeControls=Ui.row(this);timeControls.setPadding(0,Ui.dp(this,2),0,0);
        TextView timeLabel=Ui.overline(this,I18n.tr(this,"アラーム時刻"));timeLabel.setTextColor(Ui.HERO_TEXT);timeControls.addView(timeLabel,new LinearLayout.LayoutParams(0,-2,1));
        enabled=new Switch(this);enabled.setText(I18n.tr(this,"アラームを有効にする"));enabled.setTextSize(13);enabled.setTextColor(Ui.HERO_TEXT);Ui.styleSwitch(enabled,this);timeControls.addView(enabled);timeHero.addView(timeControls);
        time=Ui.ghostButton(this,"07:00");time.setTextSize(58);time.setTextColor(Ui.HERO_TEXT);time.setBackgroundColor(android.graphics.Color.TRANSPARENT);time.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));time.setGravity(Gravity.LEFT|Gravity.CENTER_VERTICAL);time.setPadding(0,0,0,0);time.setOnClickListener(v->new TimePickerDialog(this,(x,h,m)->{draft.hour=h;draft.minute=m;draft.setDate(draft.calendarDay);refreshDaySummary();renderSnooze();time.setText(String.format(Locale.JAPAN,"%02d:%02d",h,m));},draft.hour,draft.minute,true).show());timeHero.addView(time,new LinearLayout.LayoutParams(-1,Ui.dp(this,80)));
        TextView timeHint=Ui.text(this,I18n.tr(this,"タップして時刻を変更"),13,Ui.HERO_TEXT);timeHero.addView(timeHint);
        Button backwards=Ui.ghostButton(this,editorText("到着時刻から逆算","Plan from arrival","도착 시간에서 역산"));
        backwards.setOnClickListener(v->planArrival());
        timeHero.addView(backwards,Ui.gapTop(this,6));
        if(alarmId < 0 && getIntent().getLongExtra("newAlarmDay",0)==0) {
            Button nap=Ui.ghostButton(this,editorText("今から何分後に鳴らす","Alarm from now","지금부터 몇 분 후"));
            nap.setOnClickListener(v->planRelativeAlarm());
            timeHero.addView(nap,Ui.gapTop(this,5));
        }
        dateButton=Ui.ghostButton(this,"");
        dateButton.setBackground(Ui.round(Ui.SURFACE_2,14,this));
        dateButton.setTextColor(Ui.TEXT);
        dateButton.setMinHeight(Ui.dp(this,50));
        dateButton.setOnClickListener(v->pickDate());
        timeHero.addView(dateButton,Ui.gapTop(this,10));
        clearDate=Ui.ghostButton(this,editorText("日付指定を解除","Clear date","날짜 지정 해제"));
        clearDate.setTextColor(Ui.HERO_TEXT);
        clearDate.setBackgroundColor(android.graphics.Color.TRANSPARENT);
        clearDate.setOnClickListener(v->applyDayPreset(0));
        LinearLayout quickDates = Ui.row(this);
        Button today = Ui.ghostButton(this, editorText("今日", "Today", "오늘"));
        Button tomorrow = Ui.ghostButton(this, editorText("明日", "Tomorrow", "내일"));
        today.setOnClickListener(v -> selectDate(LocalDate.now()));
        tomorrow.setOnClickListener(v -> selectDate(LocalDate.now().plusDays(1)));
        quickDates.addView(today, new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout.LayoutParams tomorrowParams = new LinearLayout.LayoutParams(0,-2,1);
        tomorrowParams.setMarginStart(Ui.dp(this,8));
        quickDates.addView(tomorrow, tomorrowParams);
        timeHero.addView(quickDates,Ui.gapTop(this,6));
        timeHero.addView(clearDate);
        TextView repeat=Ui.text(this,I18n.tr(this,"繰り返す曜日"),13,Ui.HERO_TEXT);timeHero.addView(repeat,Ui.gapTop(this,10));
        LinearLayout dayRow=new LinearLayout(this);String[]dn={"月","火","水","木","金","土","日"};for(int i=0;i<7;i++){
            CheckBox day=new CheckBox(this);days[i]=day;
            day.setText(I18n.tr(this,dn[i]));day.setButtonDrawable(null);
            day.setGravity(Gravity.CENTER);day.setTextSize(13);day.setMinHeight(Ui.dp(this,48));day.setMinWidth(0);day.setMinimumWidth(0);day.setSingleLine(true);
            day.setPadding(0,0,0,0);
            day.setTextColor(Ui.TEXT);
            day.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,14,this));
            day.setOnCheckedChangeListener((v,checked)->{
                if(checked)draft.setDate(0);
                day.setTextColor(checked?Ui.readableTextColor(Ui.ON_ACCENT,Ui.ACCENT_2):Ui.TEXT);
                day.setBackground(checked?Ui.round(Ui.ACCENT_2,14,this):Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,14,this));
                refreshDaySummary();
            });
            LinearLayout.LayoutParams cell=new LinearLayout.LayoutParams(0,Ui.dp(this,48),1f);
            cell.setMargins(Ui.dp(this,2),0,Ui.dp(this,2),0);dayRow.addView(day,cell);
        }timeHero.addView(dayRow,Ui.gapTop(this,8));
        HorizontalScrollView presetScroll=new HorizontalScrollView(this);presetScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout presetRow=new LinearLayout(this);presetRow.setOrientation(LinearLayout.HORIZONTAL);
        for(int i=0;i<DAY_PRESET_LABELS.length;i++){
            final int mask=DAY_PRESET_MASKS[i];TextView preset=Ui.text(this,DAY_PRESET_LABELS[i],12,Ui.TEXT);preset.setGravity(Gravity.CENTER);preset.setSingleLine(true);preset.setMinHeight(Ui.dp(this,48));preset.setPadding(Ui.dp(this,12),0,Ui.dp(this,12),0);preset.setClickable(true);preset.setFocusable(true);preset.setContentDescription(I18n.tr(this,DAY_PRESET_LABELS[i]));preset.setOnClickListener(v->applyDayPreset(mask));dayPresetViews[i]=preset;
            LinearLayout.LayoutParams presetLp=new LinearLayout.LayoutParams(-2,Ui.dp(this,48));presetLp.setMargins(0,0,Ui.dp(this,6),0);presetRow.addView(preset,presetLp);
        }
        presetScroll.addView(presetRow);timeHero.addView(presetScroll,Ui.gapTop(this,7));
        daySummary=Ui.text(this,I18n.tr(this,"曜日を選ばなければ1回だけ鳴ります"),12,Ui.HERO_TEXT);timeHero.addView(daySummary,Ui.gapTop(this,4));body.addView(timeHero,Ui.cardParams(this));updateDayPresetStyles();

        LinearLayout nameCard=Ui.card(this);nameCard.addView(Ui.sectionHeader(this,I18n.tr(this,"名前")));label=input(I18n.tr(this,"学校、休日など"),InputType.TYPE_CLASS_TEXT);nameCard.addView(label,Ui.gapTop(this,4));body.addView(nameCard,Ui.cardParams(this));

        LinearLayout missionCard=Ui.card(this);missionCard.addView(Ui.sectionHeader(this,I18n.tr(this,"解除方法")));
        LinearLayout missionSummary=Ui.row(this);missionSummary.setGravity(Gravity.CENTER_VERTICAL);missionSummary.setPadding(Ui.dp(this,14),Ui.dp(this,12),Ui.dp(this,8),Ui.dp(this,12));missionSummary.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,18,this));
        LinearLayout summaryText=new LinearLayout(this);summaryText.setOrientation(LinearLayout.VERTICAL);summaryText.setGravity(Gravity.CENTER_VERTICAL);
        selectedMissionTitle=Ui.title(this,I18n.tr(this,"なし"),18);summaryText.addView(selectedMissionTitle);
        missionNote=Ui.text(this,"",13,Ui.MUTED);missionNote.setMaxLines(3);summaryText.addView(missionNote,Ui.gapTop(this,3));
        missionSummary.addView(summaryText,new LinearLayout.LayoutParams(0,-2,1));
        missionChange=Ui.ghostButton(this,I18n.tr(this,"ミッションを選択")+"  ›");missionChange.setMinHeight(Ui.dp(this,48));missionChange.setTextColor(Ui.ACCENT);missionChange.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,14,this));missionChange.setOnClickListener(v->toggleMissionPicker());missionSummary.addView(missionChange);missionCard.addView(missionSummary,Ui.gapTop(this,4));
        stepsLabel=Ui.text(this,I18n.tr(this,"解除に必要な歩数"),13,Ui.MUTED);steps=input("10",InputType.TYPE_CLASS_NUMBER);missionCard.addView(stepsLabel,Ui.gapTop(this,10));stepsControl=buildMissionStepper(steps,1,9999,10,"歩数");missionCard.addView(stepsControl,Ui.gapTop(this,2));
        countLabel=Ui.text(this,I18n.tr(this,"回数"),13,Ui.MUTED);missionCount=input("3",InputType.TYPE_CLASS_NUMBER);missionCard.addView(countLabel,Ui.gapTop(this,8));countControl=buildMissionStepper(missionCount,1,500,3,"回数");missionCard.addView(countControl,Ui.gapTop(this,2));
        missionSelectionPanel=new LinearLayout(this);missionSelectionPanel.setOrientation(LinearLayout.VERTICAL);missionSelectionPanel.setVisibility(View.GONE);missionCard.addView(missionSelectionPanel,Ui.gapTop(this,12));
        buildMissionSelector(missionSelectionPanel);body.addView(missionCard,Ui.cardParams(this));

        LinearLayout notifyCard=Ui.card(this);notifyCard.addView(Ui.sectionHeader(this,I18n.tr(this,"通知とスヌーズ")));
        LinearLayout preRow=Ui.row(this);preRow.setPadding(0,Ui.dp(this,4),0,0);TextView preLabel=Ui.text(this,I18n.tr(this,"事前通知"),15,Ui.TEXT);preRow.addView(preLabel,new LinearLayout.LayoutParams(0,-2,1));preNotify=Ui.ghostButton(this,"30"+I18n.tr(this,"分前")+"  ›");preNotify.setTextColor(Ui.ACCENT);preNotify.setOnClickListener(v->showPreNotifyDialog());preRow.addView(preNotify);notifyCard.addView(preRow);
        notifyCard.addView(Ui.text(this,I18n.tr(this,"アラームの前に音・振動なしの通知で知らせます"),12,Ui.MUTED),Ui.gapTop(this,2));
        LinearLayout snoozeRow=Ui.row(this);snoozeRow.setPadding(0,Ui.dp(this,12),0,0);TextView snoozeLabel=Ui.text(this,I18n.tr(this,"スヌーズを使う"),15,Ui.TEXT);snoozeRow.addView(snoozeLabel,new LinearLayout.LayoutParams(0,-2,1));snoozeEnabled=new Switch(this);snoozeRow.addView(snoozeEnabled);snoozeEnabled.setOnCheckedChangeListener((v,checked)->{if(renderingSnooze)return;if(checked){if(draft.snoozeMinutes<=0)draft.snoozeMinutes=previousSnoozeMinutes;}else {if(draft.snoozeMinutes>0)previousSnoozeMinutes=draft.snoozeMinutes;draft.snoozeMinutes=0;}renderSnooze();});notifyCard.addView(snoozeRow);
        snoozeIntervalRow=Ui.row(this);snoozeIntervalRow.setPadding(0,Ui.dp(this,4),0,0);TextView snoozeIntervalLabel=Ui.text(this,I18n.tr(this,"再通知まで"),15,Ui.TEXT);snoozeIntervalRow.addView(snoozeIntervalLabel,new LinearLayout.LayoutParams(0,-2,1));snooze=Ui.ghostButton(this,"5"+I18n.tr(this,"分")+"  ›");snooze.setTextColor(Ui.ACCENT);snooze.setOnClickListener(v->showSnoozeDialog());snoozeIntervalRow.addView(snooze);notifyCard.addView(snoozeIntervalRow);body.addView(notifyCard,Ui.cardParams(this));

        LinearLayout soundCard=Ui.card(this);soundCard.addView(Ui.sectionHeader(this,I18n.tr(this,"音と振動")));
        LinearLayout soundRow=Ui.row(this);TextView sl=Ui.text(this,I18n.tr(this,"音声 / 動画"),16,Ui.TEXT);soundRow.addView(sl,new LinearLayout.LayoutParams(0,-2,1));sound=Ui.ghostButton(this,I18n.tr(this,"選択")+"  ›");sound.setTextColor(Ui.ACCENT);sound.setOnClickListener(v->pickSound());soundRow.addView(sound);soundCard.addView(soundRow);
        soundStatus=Ui.text(this,"",13,Ui.MUTED);soundCard.addView(soundStatus,Ui.gapTop(this,2));
        preview=Ui.ghostButton(this,"▶  "+I18n.tr(this,"試聴"));preview.setGravity(Gravity.LEFT|Gravity.CENTER_VERTICAL);preview.setOnClickListener(v->togglePreview());soundCard.addView(preview,Ui.gapTop(this,4));
        Button defaultSound=Ui.ghostButton(this,I18n.tr(this,"標準音に戻す"));defaultSound.setGravity(Gravity.LEFT|Gravity.CENTER_VERTICAL);defaultSound.setOnClickListener(v->{draft.soundUri="";draft.soundName="";draft.soundBytes=-1;draft.soundDurationMs=-1;renderSound();});soundCard.addView(defaultSound,Ui.gapTop(this,4));
        soundCard.addView(Ui.divider(this),Ui.dividerTop(this,10));
        volumeText=Ui.text(this,I18n.tr(this,"音量 15%"),15,Ui.TEXT);soundCard.addView(volumeText,Ui.gapTop(this,10));volume=new SeekBar(this);volume.setMax(100);volume.setMinimumHeight(Ui.dp(this,48));soundCard.addView(volume);volume.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){public void onProgressChanged(SeekBar s,int p,boolean f){volumeText.setText(I18n.tr(AlarmEditorActivity.this,"音量 "+p+"%"));}public void onStartTrackingTouch(SeekBar s){}public void onStopTrackingTouch(SeekBar s){}});
        TextView vib=Ui.text(this,I18n.tr(this,"振動"),13,Ui.MUTED);soundCard.addView(vib,Ui.gapTop(this,14));vibration=new RadioGroup(this);vibration.setOrientation(LinearLayout.VERTICAL);String[]modes={I18n.tr(this,"オフ"),I18n.tr(this,"不規則"),I18n.tr(this,"強い連続パルス")};
        for(int i=0;i<modes.length;i++){
            RadioButton choice=new RadioButton(this);choice.setId(View.generateViewId());choice.setText(modes[i]);choice.setTextSize(15);choice.setTextColor(Ui.TEXT);choice.setGravity(Gravity.CENTER_VERTICAL);choice.setMinHeight(Ui.dp(this,48));choice.setPadding(Ui.dp(this,12),0,Ui.dp(this,12),0);choice.setButtonTintList(new android.content.res.ColorStateList(new int[][]{new int[]{android.R.attr.state_checked},new int[]{}},new int[]{Ui.ACCENT_2,Ui.MUTED}));
            choice.setBackground(Ui.roundStroke(Ui.SURFACE,Ui.BORDER,14,this));vibrationChoices[i]=choice;LinearLayout.LayoutParams choiceLp=new LinearLayout.LayoutParams(-1,Ui.dp(this,52));if(i>0)choiceLp.topMargin=Ui.dp(this,6);vibration.addView(choice,choiceLp);
        }
        vibration.setOnCheckedChangeListener((group,checkedId)->{for(RadioButton choice:vibrationChoices){boolean selected=choice.getId()==checkedId;choice.setTextColor(selected?Ui.ACCENT:Ui.TEXT);choice.setBackground(selected?Ui.roundStroke(Ui.SURFACE_2,Ui.ACCENT_2,14,this):Ui.roundStroke(Ui.SURFACE,Ui.BORDER,14,this));}});
        soundCard.addView(vibration,Ui.gapTop(this,4));body.addView(soundCard,Ui.cardParams(this));
        LinearLayout stopCard=Ui.card(this);stopCard.addView(Ui.sectionHeader(this,I18n.tr(this,"自動停止")));
        autoStopSummary=Ui.text(this,I18n.tr(this,"止めるまで音と振動が続きます"),14,Ui.ACCENT);autoStopSummary.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));stopCard.addView(autoStopSummary,Ui.gapTop(this,2));
        autoStopWarning=Ui.text(this,I18n.tr(this,"完全停止は音と振動の停止より後に設定してください"),12,Ui.DANGER);autoStopWarning.setVisibility(View.GONE);stopCard.addView(autoStopWarning,Ui.gapTop(this,4));
        stopCard.addView(Ui.divider(this),Ui.dividerTop(this,10));
        ringAutoStop=new Switch(this);ringAutoStop.setText(I18n.tr(this,"音・振動だけ自動停止"));ringAutoStop.setTextColor(Ui.TEXT);Ui.styleSwitch(ringAutoStop,this);ringAutoStop.setOnCheckedChangeListener((v,on)->{if(!on){draft.ringDurationSec=0;renderAutoStop();}else if(draft.ringDurationSec<=0){showDurationDialog(false,true);}else renderAutoStop();});stopCard.addView(ringAutoStop,Ui.gapTop(this,6));
        LinearLayout ringRow=Ui.row(this);ringRow.setPadding(0,Ui.dp(this,4),0,0);TextView ringLabel=Ui.text(this,I18n.tr(this,"音・振動を止めるまで"),14,Ui.MUTED);ringRow.addView(ringLabel,new LinearLayout.LayoutParams(0,-2,1));ringDuration=Ui.ghostButton(this,I18n.tr(this,"無限")+"  ›");ringDuration.setTextColor(Ui.ACCENT);ringDuration.setOnClickListener(v->showDurationDialog(false,false));ringRow.addView(ringDuration);stopCard.addView(ringRow);
        stopCard.addView(Ui.text(this,I18n.tr(this,"オンにすると指定時間後に音と振動だけ停止します。ミッション画面は残ります。"),12,Ui.MUTED),Ui.gapTop(this,0));

        stopCard.addView(Ui.divider(this),Ui.dividerTop(this,12));
        fullAutoStop=new Switch(this);fullAutoStop.setText(I18n.tr(this,"アラームを完全自動停止"));fullAutoStop.setTextColor(Ui.TEXT);Ui.styleSwitch(fullAutoStop,this);fullAutoStop.setOnCheckedChangeListener((v,on)->{if(!on){draft.fullStopDurationSec=0;renderAutoStop();}else if(draft.fullStopDurationSec<=0){showDurationDialog(true,true);}else renderAutoStop();});stopCard.addView(fullAutoStop,Ui.gapTop(this,16));
        LinearLayout fullRow=Ui.row(this);fullRow.setPadding(0,Ui.dp(this,4),0,0);TextView fullLabel=Ui.text(this,I18n.tr(this,"全部止めるまで"),14,Ui.MUTED);fullRow.addView(fullLabel,new LinearLayout.LayoutParams(0,-2,1));fullStopDuration=Ui.ghostButton(this,I18n.tr(this,"無限")+"  ›");fullStopDuration.setTextColor(Ui.ACCENT);fullStopDuration.setOnClickListener(v->showDurationDialog(true,false));fullRow.addView(fullStopDuration);stopCard.addView(fullRow);
        stopCard.addView(Ui.text(this,I18n.tr(this,"オンにすると指定時間後に音・振動・ミッション画面を含む現在のアラームをすべて終了します。次回以降の予約は消えません。"),12,Ui.MUTED),Ui.gapTop(this,0));body.addView(stopCard,Ui.cardParams(this));

        LinearLayout actionCard=Ui.card(this);
        Button test=Ui.ghostButton(this,I18n.tr(this,"このアラームをテスト"));test.setGravity(Gravity.LEFT|Gravity.CENTER_VERTICAL);test.setOnClickListener(v->showAlarmTest());actionCard.addView(test);
        if(alarmId>=1000){Button del=Ui.ghostButton(this,I18n.tr(this,"アラームを削除"));del.setGravity(Gravity.LEFT|Gravity.CENTER_VERTICAL);del.setTextColor(Ui.DANGER);del.setOnClickListener(v->Ui.dialogBuilder(this).setTitle(I18n.tr(this,"アラームを削除")).setMessage(I18n.tr(this,"このアラームだけ削除します。")).setNegativeButton(I18n.tr(this,"キャンセル"),null).setPositiveButton(I18n.tr(this,"削除"),(d,w)->{AlarmScheduler.cancelExtraAlarm(this,alarmId);AlarmProfiles.delete(this,alarmId);AlarmScheduler.reschedule(this);finish();}).show());actionCard.addView(del,Ui.gapTop(this,4));}body.addView(actionCard,Ui.cardParams(this));
        enabled.setOnCheckedChangeListener((v,checked) -> refreshDaySummary());
        addSectionLink(sectionLinks,timeHero,editorText("時刻","Time","시간"));
        addSectionLink(sectionLinks,missionCard,editorText("解除方法","Dismissal","해제 방법"));
        addSectionLink(sectionLinks,soundCard,editorText("音と振動","Sound","소리"));
        addSectionLink(sectionLinks,notifyCard,editorText("通知","Alerts","알림"));
        addSectionLink(sectionLinks,stopCard,editorText("自動停止","Auto stop","자동 중지"));
        LinearLayout saveBar=new LinearLayout(this);saveBar.setOrientation(LinearLayout.VERTICAL);saveBar.setBackgroundColor(Ui.BG);saveBar.setPadding(0,0,0,Ui.dp(this,10));saveBar.addView(Ui.divider(this));
        View saveGap=new View(this);saveBar.addView(saveGap,new LinearLayout.LayoutParams(-1,Ui.dp(this,8)));
        Button save=Ui.button(this,I18n.tr(this,"保存"),true);save.setMinHeight(Ui.dp(this,54));save.setOnClickListener(v->{if(saveDraft(true)!=null)finish();});LinearLayout.LayoutParams saveLp=new LinearLayout.LayoutParams(-1,Ui.dp(this,54));saveLp.setMargins(Ui.dp(this,18),0,Ui.dp(this,18),0);saveBar.addView(save,saveLp);root.addView(saveBar,new LinearLayout.LayoutParams(-1,-2));
        setContentView(root);
        Ui.applySystemBarInsets(this, root);
    }

    private void addSectionLink(LinearLayout links, View section, String title){
        Button shortcut=Ui.ghostButton(this,title);
        shortcut.setOnClickListener(v->editorScroll.smoothScrollTo(0,section.getTop()));
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-2,-2);
        params.setMarginEnd(Ui.dp(this,6));
        links.addView(shortcut,params);
    }

    private void pickDate(){
        LocalDate today=LocalDate.now();
        LocalDate start=draft.calendarDay>0?LocalDate.ofEpochDay(draft.calendarDay):today;
        if(start.isBefore(today))start=today;
        DatePickerDialog picker=new DatePickerDialog(this,(view,y,m,d)->
                selectDate(LocalDate.of(y,m+1,d)),start.getYear(),start.getMonthValue()-1,start.getDayOfMonth());
        picker.getDatePicker().setMinDate(today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli());
        picker.show();
    }

    private void planRelativeAlarm() {
        LinearLayout body=Ui.card(this);
        TextView stamp=Ui.title(this,"",26);
        body.addView(stamp);
        NumberPicker minutes=new NumberPicker(this);
        minutes.setMinValue(1); minutes.setMaxValue(720);minutes.setWrapSelectorWheel(false);
        minutes.setValue(Math.min(720,Math.max(1,getPreferences(MODE_PRIVATE).getInt("last_relative_delay",20))));
        minutes.setDescendantFocusability(NumberPicker.FOCUS_BLOCK_DESCENDANTS);
        minutes.setFormatter(value->value+editorText("分後"," min","분 후"));
        Runnable update=()->{
            ZonedDateTime at=ZonedDateTime.now().plusMinutes(minutes.getValue()).withSecond(0).withNano(0);
            stamp.setText(at.format(java.time.format.DateTimeFormatter.ofPattern("M/d EEE   HH:mm",I18n.locale(this))));
        };
        minutes.setOnValueChangedListener((p,old,now)->update.run());
        LinearLayout presets=Ui.row(this);
        for(int value:new int[]{10,20,30,60,90}){
            Button chip=Ui.ghostButton(this,Integer.toString(value));
            chip.setPadding(0,0,0,0);
            chip.setOnClickListener(v->{minutes.setValue(value);update.run();});
            presets.addView(chip,new LinearLayout.LayoutParams(0,-2,1));
        }
        body.addView(minutes);body.addView(presets);
        body.addView(Ui.text(this,editorText("1分単位で指定します。時刻を確認して保存してください。","Check the selected time before saving.","표시된 시각을 확인하고 저장하세요."),13,Ui.MUTED),Ui.gapTop(this,8));
        update.run();
        Ui.dialogBuilder(this).setTitle(editorText("今からの時間","From now","지금부터")).setView(body)
            .setNegativeButton(android.R.string.cancel,null)
            .setPositiveButton(android.R.string.ok,(dialog,which)->{
                int delay=minutes.getValue();
                getPreferences(MODE_PRIVATE).edit().putInt("last_relative_delay",delay).apply();
                ZonedDateTime at=ZonedDateTime.now().plusMinutes(delay).withSecond(0).withNano(0);
                draft.hour=at.getHour();draft.minute=at.getMinute();
                time.setText(String.format(Locale.ROOT,"%02d:%02d",draft.hour,draft.minute));
                selectDate(at.toLocalDate());
                renderSnooze();
            }).show();
    }

    private void planArrival() {
        SharedPreferences prefs=getSharedPreferences("arrival_plan",MODE_PRIVATE);
        LocalDate today=LocalDate.now();
        LocalDate[] day={draft.calendarDay>=today.toEpochDay()?LocalDate.ofEpochDay(draft.calendarDay):today.plusDays(1)};
        LocalTime[] at={LocalTime.ofSecondOfDay(prefs.getInt("arrival",540)*60L)};
        LinearLayout box=Ui.card(this);
        ScrollView scroll=new ScrollView(this);
        scroll.addView(box);
        Button date=Ui.ghostButton(this,""), clock=Ui.ghostButton(this,"");
        box.addView(date);box.addView(clock);
        String[] labels={editorText("支度（分）","Get ready (min)","준비 (분)"),editorText("移動（分）","Travel (min)","이동 (분)"),editorText("余裕（分）","Buffer (min)","여유 (분)")};
        int[] defaults={30,30,10};
        EditText[] mins=new EditText[3];
        for(int i=0;i<3;i++){
            LinearLayout line=Ui.row(this);
            line.addView(Ui.text(this,labels[i],15,Ui.TEXT),new LinearLayout.LayoutParams(0,-2,1));
            EditText field=input("",InputType.TYPE_CLASS_NUMBER);
            field.setContentDescription(labels[i]);
            field.setSelectAllOnFocus(true);
            field.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(4)});
            field.setText(String.valueOf(prefs.getInt("minutes"+i,defaults[i])));
            line.addView(field,new LinearLayout.LayoutParams(Ui.dp(this,94),-2));mins[i]=field;
            box.addView(line,Ui.gapTop(this,4));
        }
        TextView result=Ui.title(this,"",18);box.addView(result,Ui.gapTop(this,12));
        box.addView(Ui.text(this,editorText("指定日に一度だけ鳴る設定に変更します。保存するまで予約は変わりません。","Sets a one-time alarm. Review before saving.","지정일에 한 번 울립니다. 저장 전에는 변경되지 않습니다."),13,Ui.MUTED),Ui.gapTop(this,8));
        AlertDialog modal=Ui.dialogBuilder(this).setTitle(editorText("到着時刻から逆算","Plan from arrival","도착 시간에서 역산"))
                .setView(scroll).setNegativeButton(android.R.string.cancel,null)
                .setPositiveButton(editorText("時刻を反映","Apply","적용"),null).create();
        modal.show();
        Button apply=modal.getButton(AlertDialog.BUTTON_POSITIVE);
        java.time.format.DateTimeFormatter fmt=java.time.format.DateTimeFormatter.ofPattern("M/d (EEE) HH:mm",I18n.locale(this));
        ZonedDateTime[] target={null};
        Runnable update=()->{
            date.setText(day[0].format(java.time.format.DateTimeFormatter.ofPattern("yyyy/M/d (EEE)",I18n.locale(this))));
            clock.setText(editorText("到着  ","Arrival  ","도착  ")+at[0].toString());
            target[0]=null;apply.setEnabled(false);
            int[] values=new int[3];
            for(int i=0;i<3;i++){
                try{values[i]=Integer.parseInt(mins[i].getText().toString());}catch(NumberFormatException e){values[i]=-1;}
                if(values[i]<0||values[i]>1440){result.setText(editorText("各項目は0〜1440分","Use 0–1440 minutes","0~1440분으로 입력"));return;}
            }
            ZonedDateTime arrival=day[0].atTime(at[0]).atZone(ZoneId.systemDefault());
            ZonedDateTime leave=arrival.minusMinutes(values[1]+values[2]);
            ZonedDateTime wake=leave.minusMinutes(values[0]);
            if(!arrival.toLocalTime().equals(at[0]) || !wake.withEarlierOffsetAtOverlap().equals(wake)){
                result.setText(editorText("時刻変更に重なるため、別の時刻を選んでください","Choose another time due to a clock change","시간 변경과 겹칩니다"));return;
            }
            boolean valid=wake.toInstant().toEpochMilli()>System.currentTimeMillis()+2000L;
            result.setText(editorText("起床  ","Wake  ","기상  ")+wake.format(fmt)+"\n"+editorText("出発  ","Leave  ","출발  ")+leave.format(fmt)
                +(valid?"":"\n"+editorText("起床時刻が過ぎています","Wake time has passed","기상 시간이 지났습니다")));
            target[0]=wake;apply.setEnabled(valid);
        };
        date.setOnClickListener(v->{
            DatePickerDialog picker=new DatePickerDialog(this,(x,y,m,d)->{day[0]=LocalDate.of(y,m+1,d);update.run();},day[0].getYear(),day[0].getMonthValue()-1,day[0].getDayOfMonth());
            picker.getDatePicker().setMinDate(LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli());picker.show();
        });
        clock.setOnClickListener(v->new TimePickerDialog(this,(x,h,m)->{at[0]=LocalTime.of(h,m);update.run();},at[0].getHour(),at[0].getMinute(),true).show());
        for(EditText field:mins)field.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){update.run();}
        });
        apply.setOnClickListener(v->{
            update.run();if(!apply.isEnabled()||target[0]==null)return;
            SharedPreferences.Editor saved=prefs.edit().putInt("arrival",at[0].toSecondOfDay()/60);
            for(int i=0;i<3;i++)saved.putInt("minutes"+i,Integer.parseInt(mins[i].getText().toString()));
            saved.apply();
            draft.hour=target[0].getHour();draft.minute=target[0].getMinute();
            time.setText(String.format(Locale.JAPAN,"%02d:%02d",draft.hour,draft.minute));
            selectDate(target[0].toLocalDate());renderSnooze();modal.dismiss();
        });
        update.run();
    }

    private void appendNearby(long at) {
        if(at<=0 || !enabled.isChecked())return;
        LocalDate date=Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate();
        long nearest=Long.MAX_VALUE;
        for(AlarmStore.Entry other:AlarmProfiles.all(this)){
            if(other.id==alarmId || !other.enabled)continue;
            long candidate=AlarmScheduler.upcomingOn(this,other,date);
            if(candidate>0 && Math.abs(candidate-at)<Math.abs(nearest))nearest=candidate-at;
        }
        if(Math.abs(nearest)>600000L)return;
        String otherTime=Instant.ofEpochMilli(at+nearest).atZone(ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"));
        daySummary.append("\n"+(nearest==0?editorText("同じ時刻に別の予約があります","Another alarm at the same time","동일한 시간에 다른 알람이 있습니다"):
            editorText("近い時刻に別の予約  ","Nearby alarm  ","인접한 알람  ")+otherTime));
    }

    private void selectDate(LocalDate day) {
        applyDayPreset(0);
        draft.setDate(day.toEpochDay());
        enabled.setChecked(true);
        refreshDaySummary();
        if (dateError() != null) time.performClick();
    }

    private String dateError(){
        if(draft.calendarDay==0)return null;
        LocalDateTime local=LocalDate.ofEpochDay(draft.calendarDay).atTime(draft.hour,draft.minute);
        if(ZoneId.systemDefault().getRules().getValidOffsets(local).isEmpty())
            return editorText("この日はその時刻がありません。時刻を変更してください","Choose a valid local time","다른 시간을 선택하세요");
        if(draft.fixedAt<=System.currentTimeMillis()+2000L)
            return editorText("これからの日時を選んでください","Choose a future date and time","미래 날짜와 시간을 선택하세요");
        return null;
    }

    private void refreshDaySummary(){
        if(daySummary==null)return;
        boolean dated=draft.calendarDay>0;
        clearDate.setVisibility(dated?View.VISIBLE:View.GONE);
        dateButton.setText(dated?LocalDate.ofEpochDay(draft.calendarDay).format(
                java.time.format.DateTimeFormatter.ofPattern("yyyy/M/d (EEE)",I18n.locale(this)))+"   ›":
                editorText("カレンダーから日付を指定","Choose a date","날짜 선택")+"   ›");
        if(dated){
            String problem=dateError();
            daySummary.setText(problem!=null?problem:editorText("指定日に1回だけ鳴ります。曜日を選ぶと日付指定が解除されます。","Once on this date. Selecting weekdays clears the date.","지정일에 한 번 울립니다. 요일을 선택하면 날짜 지정이 해제됩니다."));
            if(problem==null)appendNearby(draft.fixedAt);
            updateDayPresetStyles();
            return;
        }
        AlarmStore.Entry preview = copyEntry(draft);
        preview.dayMask = currentDayMask();
        preview.enabled = true;
        preview.setDate(0);
        long at = AlarmScheduler.nextTriggerMillis(this,preview);
        String date = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).format(
                java.time.format.DateTimeFormatter.ofPattern("M/d (EEE) HH:mm",I18n.locale(this)));
        String caption = preview.oneShot() ? editorText("1回のみ", "Once", "한 번") :
                editorText("次の予定", "Next", "다음 일정");
        daySummary.setText(enabled.isChecked() ? caption + "   " + date : editorText("オフ", "Off", "꺼짐"));
        appendNearby(at);
        updateDayPresetStyles();
    }

    private void applyDayPreset(int mask){
        draft.setDate(0);
        for(int i=0;i<days.length;i++)if(days[i]!=null)days[i].setChecked((mask&(1<<i))!=0);
        refreshDaySummary();
    }

    private int currentDayMask(){
        int mask=0;for(int i=0;i<days.length;i++)if(days[i]!=null&&days[i].isChecked())mask|=1<<i;return mask;
    }

    private void updateDayPresetStyles(){
        if(dayPresetViews==null)return;int current=currentDayMask();
        for(int i=0;i<dayPresetViews.length;i++){
            TextView preset=dayPresetViews[i];if(preset==null)continue;boolean selected=draft.calendarDay==0&&current==DAY_PRESET_MASKS[i];
            int fill=selected?Ui.ACCENT_2:Ui.SURFACE_2;int ink=selected?Ui.readableTextColor(Ui.ON_ACCENT,fill):Ui.TEXT;
            preset.setTextColor(ink);android.graphics.drawable.Drawable shape=selected?Ui.round(fill,14,this):Ui.roundStroke(fill,Ui.BORDER,14,this);
            preset.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(Ui.withAlpha(Ui.TEXT,0x1A)),shape,Ui.round(Ui.TEXT,14,this)));
            preset.setSelected(selected);
        }
    }

    private void toggleMissionPicker(){boolean show=missionSelectionPanel.getVisibility()!=View.VISIBLE;missionSelectionPanel.setVisibility(show?View.VISIBLE:View.GONE);missionChange.setText((show?editorText("選択を閉じる","Close selection","선택 닫기"):I18n.tr(this,"ミッションを選択"))+"  "+(show?"⌃":"›"));}
    private void chooseMission(String key){
        if(missionIndex(key)<0)return;
        if("STEPS".equals(key)&&checkSelfPermission(android.Manifest.permission.ACTIVITY_RECOGNITION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
            Ui.dialogBuilder(this)
                    .setTitle(editorText("歩数ミッション","Step mission","걸음 미션"))
                    .setMessage(editorText(
                            "歩数ミッションでは、起床時に歩数を読み取って目標を確認します。身体活動の許可はこの確認に使います。",
                            "The step mission reads your steps at wake-up to check the goal. Activity Recognition permission is used for this check.",
                            "걸음 미션은 기상 시 걸음 수를 읽어 목표를 확인합니다. 신체 활동 권한은 이 확인에 사용됩니다."))
                    .setNegativeButton(editorText("キャンセル","Cancel","취소"),null)
                    .setPositiveButton(editorText("許可して続ける","Allow and continue","허용하고 계속"),(dialog,which)->{
                        pendingStepMission=key;
                        requestPermissions(new String[]{android.Manifest.permission.ACTIVITY_RECOGNITION},REQ_STEPS_PERMISSION);
                    }).show();
            return;
        }
        applyMissionChoice(key);
    }

    private void applyMissionChoice(String key){selectedMission=key;missionSelectionPanel.setVisibility(View.GONE);missionChange.setText(I18n.tr(this,"ミッションを選択")+"  ›");refreshMissionFields();}

    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults);
        if(requestCode!=REQ_STEPS_PERMISSION)return;
        String mission=pendingStepMission;pendingStepMission=null;
        if(mission==null)return;
        if(grantResults.length>0&&grantResults[0]==android.content.pm.PackageManager.PERMISSION_GRANTED)applyMissionChoice(mission);
        else Toast.makeText(this,editorText("歩数ミッションを使うには身体活動の許可が必要です。","Activity Recognition permission is required for the step mission.","걸음 미션에는 신체 활동 권한이 필요합니다."),Toast.LENGTH_LONG).show();
    }
    private int missionIndex(String t){for(int i=0;i<MISSION_KEYS.length;i++)if(MISSION_KEYS[i].equals(t))return i;return -1;}

    private LinearLayout buildMissionStepper(EditText value,int min,int max,int initial,String label){
        LinearLayout row=Ui.row(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(0,Ui.dp(this,2),0,Ui.dp(this,2));
        Button minus=Ui.ghostButton(this,"−");minus.setTextSize(22);minus.setMinWidth(Ui.dp(this,48));minus.setMinHeight(Ui.dp(this,48));minus.setPadding(0,0,0,Ui.dp(this,3));minus.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,24,this));minus.setContentDescription(editorText("減らす","Decrease","줄이기")+" "+I18n.tr(this,label));
        value.setText(String.valueOf(initial));value.setGravity(Gravity.CENTER);value.setSelectAllOnFocus(true);value.setMinHeight(Ui.dp(this,48));value.setContentDescription(I18n.tr(this,label));
        Button plus=Ui.ghostButton(this,"＋");plus.setTextSize(19);plus.setMinWidth(Ui.dp(this,48));plus.setMinHeight(Ui.dp(this,48));plus.setPadding(0,0,0,Ui.dp(this,2));plus.setBackground(Ui.roundStroke(Ui.SURFACE_2,Ui.BORDER,24,this));plus.setContentDescription(editorText("増やす","Increase","늘리기")+" "+I18n.tr(this,label));
        minus.setOnClickListener(v->adjustMissionValue(value,-1,min,max,initial));plus.setOnClickListener(v->adjustMissionValue(value,1,min,max,initial));
        row.addView(minus,new LinearLayout.LayoutParams(Ui.dp(this,50),Ui.dp(this,50)));LinearLayout.LayoutParams valueLp=new LinearLayout.LayoutParams(Ui.dp(this,112),Ui.dp(this,50));valueLp.setMargins(Ui.dp(this,8),0,Ui.dp(this,8),0);row.addView(value,valueLp);row.addView(plus,new LinearLayout.LayoutParams(Ui.dp(this,50),Ui.dp(this,50)));
        return row;
    }

    private void adjustMissionValue(EditText field,int change,int min,int max,int fallback){
        int value=fallback;try{String raw=field.getText().toString().trim();if(!raw.isEmpty())value=Integer.parseInt(raw);}catch(Throwable ignored){}
        field.setText(String.valueOf(Math.max(min,Math.min(max,value+change))));
    }

    private void buildMissionSelector(LinearLayout panel){
        addMissionGroup(panel,editorText("体を動かす","Move","움직이기"),new String[]{"STEPS","SHAKE","TAP","HOLD","SWIPE"});
        addMissionGroup(panel,editorText("頭を使う","Think","생각하기"),new String[]{"MATH","MEMORY","ORDER","REVERSE","TYPE","CODE"});
        addMissionGroup(panel,editorText("おまかせ・なし","Surprise or none","랜덤 또는 없음"),new String[]{"RANDOM","NONE"});
    }

    private void addMissionGroup(LinearLayout panel,String title,String[] keys){
        panel.addView(Ui.sectionHeader(this,title),Ui.gapTop(this,4));
        LinearLayout row=null;
        for(int i=0;i<keys.length;i++){
            if(i%2==0){row=Ui.row(this);row.setGravity(Gravity.CENTER_VERTICAL);panel.addView(row,Ui.gapTop(this,4));}
            final String key=keys[i];Button tile=Ui.ghostButton(this,I18n.tr(this,AlarmProfiles.missionName(key)));tile.setAllCaps(false);tile.setTextSize(14);tile.setGravity(Gravity.CENTER);tile.setSingleLine(false);tile.setMaxLines(3);tile.setMinHeight(Ui.dp(this,64));tile.setPadding(Ui.dp(this,8),Ui.dp(this,8),Ui.dp(this,8),Ui.dp(this,8));tile.setOnClickListener(v->chooseMission(key));
            int index=missionIndex(key);if(index>=0)missionTiles[index]=tile;LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1f);if(i%2==1)lp.setMargins(Ui.dp(this,8),0,0,0);else lp.setMargins(0,0,Ui.dp(this,4),0);row.addView(tile,lp);
            if(i==keys.length-1&&keys.length%2==1){View spacer=new View(this);row.addView(spacer,new LinearLayout.LayoutParams(0,Ui.dp(this,64),1f));}
        }
    }

    private String editorText(String japanese,String english,String korean){
        String translated=I18n.tr(this,japanese);if(!japanese.equals(translated))return translated;
        String language=I18n.language(this);return "ko".equals(language)?korean:"en".equals(language)?english:japanese;
    }

    private EditText input(String hint,int type){EditText e=new EditText(this);e.setHint(I18n.tr(this,hint));e.setTextSize(17);e.setInputType(type);e.setSingleLine(true);e.setMinHeight(Ui.dp(this,54));e.setPadding(Ui.dp(this,14),Ui.dp(this,9),Ui.dp(this,14),Ui.dp(this,9));Ui.styleInput(e,this,Ui.SURFACE_2,14);return e;}

    private void refreshMissionFields(){if(steps==null)return;String t=selectedMission;boolean needSteps="STEPS".equals(t)||"RANDOM".equals(t);boolean needCount=!("NONE".equals(t)||"STEPS".equals(t));stepsLabel.setVisibility(needSteps?View.VISIBLE:View.GONE);stepsControl.setVisibility(needSteps?View.VISIBLE:View.GONE);countLabel.setVisibility(needCount?View.VISIBLE:View.GONE);countControl.setVisibility(needCount?View.VISIBLE:View.GONE);
        selectedMissionTitle.setText(I18n.tr(this,AlarmProfiles.missionName(t)));
        missionChange.setText(I18n.tr(this,"ミッションを選択")+"  ›");
        for(int i=0;i<MISSION_KEYS.length;i++){Button tile=missionTiles[i];if(tile==null)continue;boolean selected=MISSION_KEYS[i].equals(t);tile.setSelected(selected);tile.setTextColor(selected?Ui.ACCENT:Ui.TEXT);tile.setTypeface(android.graphics.Typeface.create("sans-serif-medium",android.graphics.Typeface.NORMAL));tile.setBackground(selected?Ui.roundStroke(Ui.SURFACE_2,Ui.ACCENT,16,this):Ui.roundStroke(Ui.SURFACE,Ui.BORDER,16,this));String description=I18n.tr(this,AlarmProfiles.missionName(MISSION_KEYS[i]));if(selected)description+=" · "+editorText("選択中","Selected","선택됨");tile.setContentDescription(description);}
        if("NONE".equals(t)){missionNote.setText(I18n.tr(this,"追加の解除操作なし。停止ボタンを押すだけで解除できます。"));}
        else if("STEPS".equals(t)){stepsLabel.setText(I18n.tr(this,"解除に必要な歩数"));missionNote.setText(I18n.tr(this,"実際に歩いて解除します。"));}
        else if("MATH".equals(t)){countLabel.setText(I18n.tr(this,"正解する問題数"));missionNote.setText(I18n.tr(this,"足し算・引き算・掛け算を解きます。"));}
        else if("TAP".equals(t)){countLabel.setText(I18n.tr(this,"タップ回数"));missionNote.setText(I18n.tr(this,"画面のボタンを指定回数タップします。"));}
        else if("CODE".equals(t)){countLabel.setText(I18n.tr(this,"入力するコード数"));missionNote.setText(I18n.tr(this,"表示された6桁コードを正確に入力します。"));}
        else if("SHAKE".equals(t)){countLabel.setText(I18n.tr(this,"シェイク回数"));missionNote.setText(I18n.tr(this,"スマホを大きく振って解除します。"));}
        else if("MEMORY".equals(t)){countLabel.setText(I18n.tr(this,"記憶問題の数"));missionNote.setText(I18n.tr(this,"数秒だけ表示される数字を覚えて入力します。"));}
        else if("TYPE".equals(t)){countLabel.setText(I18n.tr(this,"入力する文章数"));missionNote.setText(I18n.tr(this,"表示された短い文章をそのまま入力します。"));}
        else if("HOLD".equals(t)){countLabel.setText(I18n.tr(this,"長押しする秒数"));missionNote.setText(I18n.tr(this,"ボタンを離さず長押しします。2〜30秒がおすすめです。"));}
        else if("SWIPE".equals(t)){countLabel.setText(I18n.tr(this,"スワイプ回数"));missionNote.setText(I18n.tr(this,"画面を左右に大きくスワイプして解除します。"));}
        else if("ORDER".equals(t)){countLabel.setText(I18n.tr(this,"順番タップの回数"));missionNote.setText(I18n.tr(this,"ばらばらに並んだ数字を1から6まで順番にタップします。"));}
        else if("REVERSE".equals(t)){countLabel.setText(I18n.tr(this,"逆順入力の問題数"));missionNote.setText(I18n.tr(this,"表示された数字を逆の順番で入力します。"));}
        else {stepsLabel.setText(I18n.tr(this,"歩数が選ばれた場合の歩数"));countLabel.setText(I18n.tr(this,"その他の回数 / 秒数"));missionNote.setText(I18n.tr(this,"鳴るたびに11種類のミッションから1つ選びます。"));}
    }



    private void renderPreNotify(){if(preNotify==null)return;preNotify.setText((draft.preNotifyMin<=0?I18n.tr(this,"オフ"):draft.preNotifyMin+I18n.tr(this,"分前"))+"  ›");}
    private void showPreNotifyDialog(){
        final int[] values={0,5,10,15,30,60,120,-1};
        final String[] labels={I18n.tr(this,"オフ"),"5"+I18n.tr(this,"分前"),"10"+I18n.tr(this,"分前"),"15"+I18n.tr(this,"分前"),"30"+I18n.tr(this,"分前"),"60"+I18n.tr(this,"分前"),"120"+I18n.tr(this,"分前"),I18n.tr(this,"カスタム")+"…"};
        int checked=-1;for(int i=0;i<values.length-1;i++)if(values[i]==draft.preNotifyMin)checked=i;
        final AlertDialog d=Ui.dialogBuilder(this).setTitle(I18n.tr(this,"事前通知")).setSingleChoiceItems(labels,checked,null).setNegativeButton(I18n.tr(this,"キャンセル"),null).create();
        d.setOnShowListener(x->{ListView list=d.getListView();list.setOnItemClickListener((a,v,pos,id)->{if(values[pos]>=0){draft.preNotifyMin=values[pos];renderPreNotify();d.dismiss();}else{d.dismiss();showCustomPreNotifyDialog();}});});Ui.showDialog(d,this);
    }
    private int previousSnoozeMinutes=5;
    private void renderSnooze(){if(snooze==null)return;boolean use=draft.snoozeMinutes>0;renderingSnooze=true;snoozeEnabled.setChecked(use);renderingSnooze=false;if(snoozeIntervalRow!=null)snoozeIntervalRow.setVisibility(use?View.VISIBLE:View.GONE);int total=draft.hour*60+draft.minute+draft.snoozeMinutes;
        String next=String.format(Locale.ROOT,"%02d:%02d",(total/60)%24,total%60);
        if(total>=1440)next=editorText("翌日 ","Tomorrow ","다음 날 ")+next;
        snooze.setText((use?draft.snoozeMinutes:5)+I18n.tr(this,"分")+(use?" → "+next:"")+"  ›");
        snooze.setContentDescription(editorText("すぐにスヌーズした場合 ","If snoozed immediately ","즉시 다시 알림 시 ")+next);}
    private void showSnoozeDialog(){final int[] values={1,3,5,10,15,20,30,45,60};String[] labels=new String[values.length];int checked=0;for(int i=0;i<values.length;i++){labels[i]=values[i]+I18n.tr(this,"分");if(values[i]==draft.snoozeMinutes)checked=i;}Ui.dialogBuilder(this).setTitle(I18n.tr(this,"スヌーズ")).setSingleChoiceItems(labels,checked,(d,w)->{draft.snoozeMinutes=values[w];renderSnooze();d.dismiss();}).setNegativeButton(I18n.tr(this,"キャンセル"),null).show();}
    private void togglePreview(){if(previewPlayer!=null){stopPreview();return;}try{String raw=draft.soundUri==null?"":draft.soundUri.trim();Uri uri;if(raw.isEmpty())uri=android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM);else if(raw.startsWith("content:")||raw.startsWith("file:"))uri=Uri.parse(raw);else uri=Uri.fromFile(new File(raw));previewPlayer=new MediaPlayer();previewPlayer.setAudioStreamType(android.media.AudioManager.STREAM_ALARM);previewPlayer.setDataSource(this,uri);previewPlayer.setLooping(false);int currentVolume=volume==null?draft.volume:volume.getProgress();float v=Math.max(0f,Math.min(1f,currentVolume/100f));previewPlayer.setVolume(v,v);previewPlayer.setOnCompletionListener(x->stopPreview());previewPlayer.prepare();previewPlayer.start();if(preview!=null)preview.setText("■  "+I18n.tr(this,"停止"));}catch(Throwable t){stopPreview();Toast.makeText(this,I18n.tr(this,"この音源は試聴できません"),Toast.LENGTH_SHORT).show();}}
    private void stopPreview(){MediaPlayer p=previewPlayer;previewPlayer=null;if(p!=null){try{p.stop();}catch(Throwable ignored){}try{p.release();}catch(Throwable ignored){}}if(preview!=null)preview.setText("▶  "+I18n.tr(this,"試聴"));}
    @Override protected void onStop(){stopPreview();super.onStop();}

    private void showCustomPreNotifyDialog(){
        final EditText input=input(String.valueOf(Math.max(1,draft.preNotifyMin)),InputType.TYPE_CLASS_NUMBER);input.setSelectAllOnFocus(true);input.setHint("1–1440 "+I18n.tr(this,"分前").trim());int pad=Ui.dp(this,20);FrameLayout wrap=new FrameLayout(this);wrap.setPadding(pad,0,pad,0);wrap.addView(input,new FrameLayout.LayoutParams(-1,-2));
        Ui.dialogBuilder(this).setTitle(I18n.tr(this,"事前通知")).setView(wrap).setNegativeButton(I18n.tr(this,"キャンセル"),null).setPositiveButton(I18n.tr(this,"保存"),(d,w)->{try{int v=Integer.parseInt(input.getText().toString().trim());draft.preNotifyMin=Math.max(1,Math.min(1440,v));renderPreNotify();}catch(Throwable t){Toast.makeText(this,I18n.tr(this,"設定値を確認してください"),Toast.LENGTH_SHORT).show();}}).show();
    }

    private void renderAutoStop(){
        if(ringAutoStop!=null){ringAutoStop.setOnCheckedChangeListener(null);ringAutoStop.setChecked(draft.ringDurationSec>0);ringAutoStop.setOnCheckedChangeListener((v,on)->{if(!on){draft.ringDurationSec=0;renderAutoStop();}else if(draft.ringDurationSec<=0){showDurationDialog(false,true);}else renderAutoStop();});}
        if(fullAutoStop!=null){fullAutoStop.setOnCheckedChangeListener(null);fullAutoStop.setChecked(draft.fullStopDurationSec>0);fullAutoStop.setOnCheckedChangeListener((v,on)->{if(!on){draft.fullStopDurationSec=0;renderAutoStop();}else if(draft.fullStopDurationSec<=0){showDurationDialog(true,true);}else renderAutoStop();});}
        if(ringDuration!=null){ringDuration.setEnabled(draft.ringDurationSec>0);ringDuration.setAlpha(draft.ringDurationSec>0?1f:.45f);ringDuration.setText(I18n.tr(this,formatDuration(draft.ringDurationSec))+"  ›");}
        if(fullStopDuration!=null){fullStopDuration.setEnabled(draft.fullStopDurationSec>0);fullStopDuration.setAlpha(draft.fullStopDurationSec>0?1f:.45f);fullStopDuration.setText(I18n.tr(this,formatDuration(draft.fullStopDurationSec))+"  ›");}
        refreshAutoStopSummary();
    }
    private void refreshAutoStopSummary(){
        if(autoStopSummary==null)return;
        boolean ring=draft.ringDurationSec>0,full=draft.fullStopDurationSec>0;
        String message;
        if(!ring&&!full)message="止めるまで音と振動が続きます";
        else if(ring&&!full)message="設定時間後は音と振動だけ停止します。ミッション画面は解除するまで残ります。";
        else if(!ring)message="設定時間後にアラームを完全に終了します";
        else if(draft.fullStopDurationSec<=draft.ringDurationSec)message="設定した時間のうち短い方でアラームが終了します";
        else message="音と振動を止めた後、アラームを完全に終了します";
        autoStopSummary.setText(I18n.tr(this,message));
        if(autoStopWarning!=null)autoStopWarning.setVisibility(ring&&full&&draft.fullStopDurationSec<=draft.ringDurationSec?View.VISIBLE:View.GONE);
    }
    private String formatDuration(int sec){
        if(sec<=0)return "無限";
        int h=sec/3600,m=(sec%3600)/60,s=sec%60;
        if(h>0)return s>0?h+"時間 "+m+"分 "+s+"秒":m>0?h+"時間 "+m+"分":h+"時間";
        if(m>0)return s>0?m+"分 "+s+"秒":m+"分";
        return s+"秒";
    }
    private void showDurationDialog(boolean full,boolean disableOnCancel){
        final Dialog d=new Dialog(this);
        final int current=full?draft.fullStopDurationSec:draft.ringDurationSec;
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(Ui.dp(this,20),Ui.dp(this,18),Ui.dp(this,20),Ui.dp(this,18));box.setBackground(Ui.round(Ui.SURFACE,18,this));
        box.addView(Ui.title(this,full?"全部を自動停止する時間":"音・振動を自動停止する時間",20));
        box.addView(Ui.text(this,"プリセット、または1秒単位で細かく設定できます。オフにすると無限です。",12,Ui.MUTED),Ui.gapTop(this,4));

        HorizontalScrollView hsv=new HorizontalScrollView(this);hsv.setHorizontalScrollBarEnabled(false);LinearLayout presets=new LinearLayout(this);
        int[] sec={30,60,180,300,600,900,1800,3600};String[] labels={"30秒","1分","3分","5分","10分","15分","30分","1時間"};
        for(int i=0;i<sec.length;i++){final int value=sec[i];Button b=Ui.ghostButton(this,labels[i]);b.setBackground(Ui.round(Ui.SURFACE_2,12,this));b.setOnClickListener(v->{if(full)draft.fullStopDurationSec=value;else draft.ringDurationSec=value;renderAutoStop();d.dismiss();});LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(-2,Ui.dp(this,48));bp.setMargins(0,0,Ui.dp(this,6),0);presets.addView(b,bp);}
        hsv.addView(presets);box.addView(hsv,Ui.gapTop(this,12));

        box.addView(Ui.sectionHeader(this,"カスタム"),Ui.gapTop(this,10));
        LinearLayout pickers=Ui.row(this);pickers.setGravity(Gravity.CENTER);
        NumberPicker minutes=new NumberPicker(this);minutes.setMinValue(0);minutes.setMaxValue(1440);minutes.setWrapSelectorWheel(false);minutes.setValue(Math.min(1440,Math.max(0,current/60)));
        NumberPicker seconds=new NumberPicker(this);seconds.setMinValue(0);seconds.setMaxValue(59);seconds.setWrapSelectorWheel(true);seconds.setValue(Math.max(0,current%60));
        TextView minLabel=Ui.text(this,"分",14,Ui.MUTED);TextView secLabel=Ui.text(this,"秒",14,Ui.MUTED);
        pickers.addView(minutes,new LinearLayout.LayoutParams(Ui.dp(this,100),Ui.dp(this,120)));pickers.addView(minLabel);pickers.addView(seconds,new LinearLayout.LayoutParams(Ui.dp(this,100),Ui.dp(this,120)));pickers.addView(secLabel);box.addView(pickers);

        LinearLayout actions=Ui.row(this);actions.setPadding(0,Ui.dp(this,8),0,0);Button cancel=Ui.button(this,"キャンセル",false);Button save=Ui.button(this,"設定",true);
        cancel.setOnClickListener(v->{if(disableOnCancel){if(full)draft.fullStopDurationSec=0;else draft.ringDurationSec=0;renderAutoStop();}d.dismiss();});
        save.setOnClickListener(v->{int value=minutes.getValue()*60+seconds.getValue();if(value<=0){Toast.makeText(this,I18n.tr(this,"1秒以上に設定してください"),Toast.LENGTH_SHORT).show();return;}value=Math.min(86400,value);if(full)draft.fullStopDurationSec=value;else draft.ringDurationSec=value;renderAutoStop();d.dismiss();});
        actions.addView(cancel,new LinearLayout.LayoutParams(0,Ui.dp(this,50),1));View gap=new View(this);actions.addView(gap,new LinearLayout.LayoutParams(Ui.dp(this,8),1));actions.addView(save,new LinearLayout.LayoutParams(0,Ui.dp(this,50),1));box.addView(actions);
        d.setOnCancelListener(x->{if(disableOnCancel){if(full)draft.fullStopDurationSec=0;else draft.ringDurationSec=0;renderAutoStop();}});
        d.setContentView(box);d.show();android.view.Window w=d.getWindow();if(w!=null){w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT));w.setDimAmount(.65f);w.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);w.setLayout((int)(getResources().getDisplayMetrics().widthPixels*.92f),-2);}
    }

    private void render(){enabled.setChecked(draft.enabled);label.setText(draft.label);time.setText(String.format(Locale.JAPAN,"%02d:%02d",draft.hour,draft.minute));for(int i=0;i<7;i++)days[i].setChecked((draft.dayMask&(1<<i))!=0);refreshDaySummary();steps.setText(String.valueOf(draft.steps));missionCount.setText(String.valueOf(draft.missionCount));selectedMission=AlarmStore.normalizeMission(draft.missionType);volume.setProgress(draft.volume);int vibrationIndex="OFF".equals(draft.vibration)?0:("STRONG".equals(draft.vibration)?2:1);vibration.check(vibrationChoices[vibrationIndex].getId());renderSound();renderPreNotify();renderSnooze();renderAutoStop();refreshMissionFields();}
    private void renderSound(){
        if(draft.soundName==null||draft.soundName.isEmpty()){soundStatus.setText(I18n.tr(this,"標準アラーム音"));return;}
        String size=draft.soundBytes>0?String.format(Locale.JAPAN,"%.1f MB",draft.soundBytes/1048576.0):I18n.tr(this,"サイズ不明");
        String dur=draft.soundDurationMs>0?String.format(Locale.JAPAN,"%d:%02d",draft.soundDurationMs/60000,(draft.soundDurationMs/1000)%60):I18n.tr(this,"長さ不明");
        soundStatus.setText(I18n.tr(this,isVideoMedia(draft.soundUri,draft.soundName)?"動画":"音声")+"  ·  "+draft.soundName+"  ·  "+size+"  ·  "+dur);
    }
    private void showAlarmTest(){
        if(!canStartAlarmTest())return;
        AlarmStore.Entry saved=null;
        if(alarmId>=1000L)saved=AlarmStore.find(this,alarmId);
        else if(alarmId==AlarmScheduler.PRIMARY_ALARM_ID)saved=AlarmProfiles.primary(this);
        if(saved!=null&&!hasUnsavedChanges(saved)){
            startAlarmTest(saved.id);
            return;
        }

        AlertDialog.Builder dialog=Ui.dialogBuilder(this)
                .setTitle(I18n.tr(this,"このアラームをテスト"))
                .setMessage(editorText("変更を保存してテストすると、アラームの予約にも反映されます。",
                        "Saving before the test also updates the alarm schedule.",
                        "테스트 전에 저장하면 알람 예약에도 반영됩니다."))
                .setNegativeButton(I18n.tr(this,"キャンセル"),null)
                .setPositiveButton(editorText("保存してテスト","Save and test","저장 후 테스트"),(d,w)->{
                    if(!canStartAlarmTest())return;
                    AlarmStore.Entry entry=saveDraft(false);
                    if(entry!=null)startAlarmTest(entry.id);
                });
        if(saved!=null){
            long savedId=saved.id;
            dialog.setNeutralButton(editorText("保存済みをテスト","Test saved alarm","저장된 알람 테스트"),
                    (d,w)->startAlarmTest(savedId));
        }
        dialog.show();
    }

    private boolean canStartAlarmTest(){
        if(!Prefs.active(this)||Prefs.sessionIsTest(this))return true;
        Toast.makeText(this,editorText("鳴っているアラームを止めてからテストしてください。",
                "Stop the ringing alarm before starting a test.",
                "울리는 알람을 끈 후 테스트해 주세요."),Toast.LENGTH_LONG).show();
        return false;
    }

    private void startAlarmTest(long id){
        if(!canStartAlarmTest())return;
        stopPreview();
        Intent intent=new Intent(this,AlarmService.class).setAction(AlarmService.ACTION_FIRE_TEST)
                .putExtra(AlarmService.EXTRA_ALARM_ID,id);
        try{
            startForegroundService(intent);
        }catch(RuntimeException failure){
            Toast.makeText(this,I18n.tr(this,"テストを開始できません"),Toast.LENGTH_LONG).show();
        }
    }

    private static AlarmStore.Entry copyEntry(AlarmStore.Entry source){
        if(source==null)return null;
        AlarmStore.Entry copy=new AlarmStore.Entry(source.id,source.hour,source.minute,source.dayMask,source.enabled,source.label,
                source.steps,source.missionType,source.missionCount,source.volume,source.vibration,source.soundUri,source.soundName,
                source.soundBytes,source.soundDurationMs,source.ringDurationSec,source.fullStopDurationSec,source.preNotifyMin,source.snoozeMinutes);
        copy.calendarDay=source.calendarDay;copy.fixedAt=source.fixedAt;
        return copy;
    }

    private boolean hasUnsavedChanges(AlarmStore.Entry saved){
        if(saved==null)return false;
        return enabled.isChecked()!=saved.enabled||selectedDays()!=saved.dayMask
                ||!label.getText().toString().trim().equals(saved.label)
                ||draft.hour!=saved.hour||draft.minute!=saved.minute||draft.fixedAt!=saved.fixedAt||draft.calendarDay!=saved.calendarDay
                ||!selectedMission.equals(saved.missionType)
                ||!steps.getText().toString().trim().equals(String.valueOf(saved.steps))
                ||!missionCount.getText().toString().trim().equals(String.valueOf(saved.missionCount))
                ||volume.getProgress()!=saved.volume||!selectedVibration().equals(saved.vibration)
                ||!Objects.equals(draft.soundUri,saved.soundUri)
                ||!Objects.equals(draft.soundName,saved.soundName)
                ||draft.ringDurationSec!=saved.ringDurationSec||draft.fullStopDurationSec!=saved.fullStopDurationSec
                ||draft.preNotifyMin!=saved.preNotifyMin||draft.snoozeMinutes!=saved.snoozeMinutes
                ||snoozeEnabled.isChecked()!=(saved.snoozeMinutes>0);
    }

    private void finishWithUnsavedChangesCheck(){
        if(draft==null||initialDraft==null||!hasUnsavedChanges(initialDraft)){finish();return;}
        Ui.dialogBuilder(this)
                .setTitle(editorText("変更を保存しますか？","Save your changes?","변경 사항을 저장할까요?"))
                .setMessage(editorText("アラームの設定がまだ保存されていません。","Your alarm changes have not been saved.","알람 변경 사항이 아직 저장되지 않았습니다."))
                .setNegativeButton(editorText("編集を続ける","Keep editing","계속 편집"),null)
                .setNeutralButton(editorText("破棄して戻る","Discard and go back","버리고 돌아가기"),(dialog,which)->finish())
                .setPositiveButton(editorText("保存して戻る","Save and go back","저장하고 돌아가기"),(dialog,which)->{
                    if(saveDraft(true)!=null)finish();
                })
                .show();
    }

    @Override public void onBackPressed(){
        finishWithUnsavedChangesCheck();
    }

    private AlarmStore.Entry saveDraft(boolean toast){
        try{
            String stepsValue=steps.getText().toString().trim();
            String countValue=missionCount.getText().toString().trim();
            int parsedSteps=Integer.parseInt(stepsValue.isEmpty()?"10":stepsValue);
            int parsedCount=Integer.parseInt(countValue.isEmpty()?"3":countValue);
            draft.enabled=enabled.isChecked();
            draft.label=label.getText().toString().trim();
            draft.dayMask=selectedDays();
            if(draft.dayMask!=0)draft.setDate(0);
            if(draft.calendarDay>0)draft.setDate(draft.calendarDay);
            String problem=dateError();
            if(problem!=null&&draft.enabled){
                Toast.makeText(this,problem,Toast.LENGTH_LONG).show();
                pickDate();
                return null;
            }
            if(draft.calendarDay==0&&draft.fixedAt<=System.currentTimeMillis()+1000L)draft.fixedAt=0L;
            if(draft.fixedAt>0L){
                ZonedDateTime fixedTime=Instant.ofEpochMilli(draft.fixedAt).atZone(ZoneId.systemDefault());
                draft.hour=fixedTime.getHour();
                draft.minute=fixedTime.getMinute();
            }
            draft.missionType=selectedMission;
            draft.snoozeMinutes=snoozeEnabled.isChecked()?(draft.snoozeMinutes>0?draft.snoozeMinutes:5):0;
            draft.steps=Math.max(1,Math.min(9999,parsedSteps));
            draft.missionCount=Math.max(1,Math.min(500,parsedCount));
            draft.volume=volume.getProgress();
            draft.vibration=selectedVibration();
            draft=AlarmProfiles.save(this,draft);
            alarmId=draft.id;
            initialDraft=copyEntry(draft);
            if(!draft.enabled||draft.snoozeMinutes<=0)SnoozeScheduler.cancel(this,alarmId);
            AlarmScheduler.reschedule(this);
            if(toast){
                boolean waitingForPermission=draft.enabled&&!AlarmScheduler.canScheduleExact(this);
                String message=waitingForPermission
                        ? editorText("保存しました。鳴らすには正確なアラームを許可してください。",
                        "Saved. Allow exact alarms for this alarm to ring.", "저장했습니다. 정확한 알람 권한을 허용하세요.")
                        : I18n.tr(this,"保存しました");
                Toast.makeText(this,message,waitingForPermission?Toast.LENGTH_LONG:Toast.LENGTH_SHORT).show();
            }
            return draft;
        }catch(RuntimeException failure){
            Toast.makeText(this,I18n.tr(this,"設定値を確認してください"),Toast.LENGTH_LONG).show();
            return null;
        }
    }
    private void pickSound(){
        Ui.dialogBuilder(this).setTitle(I18n.tr(this,"アラームの音・動画")).setItems(new String[]{I18n.tr(this,"音声を選択"),I18n.tr(this,"動画を選択"),I18n.tr(this,"標準に戻す")},(d,w)->{if(w==0)pickMedia(false);else if(w==1)pickMedia(true);else{draft.soundUri="";draft.soundName="";draft.soundBytes=-1;draft.soundDurationMs=-1;renderSound();}}).show();
    }
    private void pickMedia(boolean video){Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(video?"video/*":"audio/*").addCategory(Intent.CATEGORY_OPENABLE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);try{startActivityForResult(i,video?REQ_VIDEO:REQ_AUDIO);}catch(Throwable t){Toast.makeText(this,I18n.tr(this,video?"動画ファイルを開けません":"音声ファイルを開けません"),Toast.LENGTH_LONG).show();}}
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){super.onActivityResult(requestCode,resultCode,data);if((requestCode!=REQ_AUDIO&&requestCode!=REQ_VIDEO)||resultCode!=RESULT_OK||data==null||data.getData()==null)return;Uri u=data.getData();try{getContentResolver().takePersistableUriPermission(u,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Throwable ignored){}if(requestCode==REQ_VIDEO)useVideo(u);else copySound(u);}
    private void copySound(Uri uri){File out=null;try{String name=fileName(uri);File dir=new File(getFilesDir(),"alarm_sounds");if(!dir.exists()&&!dir.mkdirs())throw new IOException("mkdir");out=new File(dir,"alarm_"+(alarmId<0?"new":alarmId)+"_"+System.currentTimeMillis()+".audio");try(InputStream in=getContentResolver().openInputStream(uri);OutputStream os=new FileOutputStream(out)){if(in==null)throw new IOException("open");byte[]buf=new byte[65536];int n;while((n=in.read(buf))>0)os.write(buf,0,n);}MediaPlayer mp=new MediaPlayer();mp.setDataSource(out.getAbsolutePath());mp.prepare();long dur=mp.getDuration();mp.release();draft.soundUri=out.getAbsolutePath();draft.soundName=name;draft.soundBytes=out.length();draft.soundDurationMs=dur;renderSound();}catch(Throwable t){if(out!=null)try{out.delete();}catch(Throwable ignored){}Toast.makeText(this,I18n.tr(this,"この音源は読み込めません"),Toast.LENGTH_LONG).show();}}
    private void useVideo(Uri uri){
        File out=null;
        try{
            String name=fileName(uri);String ext=videoExtension(uri,name);
            File dir=new File(getFilesDir(),"alarm_videos");if(!dir.exists()&&!dir.mkdirs())throw new IOException("mkdir");
            out=new File(dir,"alarm_"+(alarmId<0?"new":alarmId)+"_"+System.currentTimeMillis()+ext);
            try(InputStream in=getContentResolver().openInputStream(uri);OutputStream os=new FileOutputStream(out)){
                if(in==null)throw new IOException("open");byte[]buf=new byte[131072];int n;while((n=in.read(buf))>0)os.write(buf,0,n);
            }
            long dur=-1;android.media.MediaMetadataRetriever m=new android.media.MediaMetadataRetriever();
            try{m.setDataSource(out.getAbsolutePath());String x=m.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION);if(x!=null)dur=Long.parseLong(x);}finally{try{m.release();}catch(Throwable ignored){}}
            // The previous video may still be used by the saved alarm or another profile.
            draft.soundUri=out.getAbsolutePath();draft.soundName=name;draft.soundBytes=out.length();draft.soundDurationMs=dur;renderSound();promptFullScreenVideoPermissionIfNeeded();
        }catch(Throwable t){if(out!=null)try{out.delete();}catch(Throwable ignored){}Toast.makeText(this,I18n.tr(this,"この動画は読み込めません"),Toast.LENGTH_LONG).show();}
    }
    private String videoExtension(Uri uri,String name){
        String n=name==null?"":name.toLowerCase(Locale.ROOT);String[] exts={".mp4",".m4v",".3gp",".3gpp",".webm",".mkv",".ts"};for(String e:exts)if(n.endsWith(e))return e;
        try{String t=getContentResolver().getType(uri);if(t!=null){t=t.toLowerCase(Locale.ROOT);if(t.contains("webm"))return ".webm";if(t.contains("3gpp"))return ".3gp";if(t.contains("matroska"))return ".mkv";}}catch(Throwable ignored){}
        return ".mp4";
    }
    private void promptFullScreenVideoPermissionIfNeeded(){
        if(Build.VERSION.SDK_INT<34)return;
        boolean ok=false;try{NotificationManager nm=getSystemService(NotificationManager.class);ok=nm!=null&&nm.canUseFullScreenIntent();}catch(Throwable ignored){}
        if(ok)return;
        Ui.dialogBuilder(this)
                .setTitle(I18n.tr(this,"ロック画面の動画表示"))
                .setMessage(I18n.tr(this,"ロック中に動画アラームを全画面表示するには、端末設定で「全画面アラーム」を許可してください。"))
                .setPositiveButton(I18n.tr(this,"設定を開く"),(d,w)->{try{startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,Uri.parse("package:"+getPackageName())));}catch(Throwable t){Toast.makeText(this,I18n.tr(this,"設定 → アプリ → IGNIDO Wake → 全画面アラーム を許可してください"),Toast.LENGTH_LONG).show();}})
                .setNegativeButton(I18n.tr(this,"後で"),null).show();
    }

    private boolean isVideoMedia(String raw,String name){
        if(raw!=null&&!raw.trim().isEmpty()){
            try{if(raw.startsWith("content:")){String t=getContentResolver().getType(Uri.parse(raw));if(t!=null&&t.toLowerCase(Locale.ROOT).startsWith("video/"))return true;}}catch(Throwable ignored){}
            String x=raw.toLowerCase(Locale.ROOT);if(x.endsWith(".mp4")||x.endsWith(".m4v")||x.endsWith(".3gp")||x.endsWith(".3gpp")||x.endsWith(".webm")||x.endsWith(".mkv")||x.endsWith(".ts"))return true;
        }
        String n=name==null?"":name.toLowerCase(Locale.ROOT);return n.endsWith(".mp4")||n.endsWith(".m4v")||n.endsWith(".3gp")||n.endsWith(".3gpp")||n.endsWith(".webm")||n.endsWith(".mkv")||n.endsWith(".ts");
    }
    private String fileName(Uri uri){String name=I18n.tr(this,"選択した音源");try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst()){String x=c.getString(0);if(x!=null&&!x.isEmpty())name=x;}}catch(Throwable ignored){}return name;}

}
