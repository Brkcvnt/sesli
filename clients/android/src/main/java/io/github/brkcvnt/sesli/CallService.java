package io.github.brkcvnt.sesli;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.*;

public class CallService extends Service {
    PowerManager.WakeLock wake;
    public void onCreate() {
        super.onCreate();
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("voice","Sesli görüşme",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification notification=new Notification.Builder(this,"voice")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("Sesli görüşme sürüyor")
            .setContentText("Görüşmeye dönmek için dokun.").setContentIntent(open).setOngoing(true).build();
        if(Build.VERSION.SDK_INT>=30) startForeground(1,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        else startForeground(1,notification);
        wake=((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"Sesli:call");
        wake.acquire();
    }
    public int onStartCommand(Intent intent,int flags,int id){return START_NOT_STICKY;}
    public IBinder onBind(Intent intent){return null;}
    public void onTaskRemoved(Intent intent){stopSelf();}
    public void onDestroy(){if(wake!=null && wake.isHeld())wake.release();super.onDestroy();}
}
