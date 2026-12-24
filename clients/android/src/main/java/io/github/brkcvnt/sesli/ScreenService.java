package io.github.brkcvnt.sesli;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.display.*;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.Surface;
import org.json.JSONObject;
import org.webrtc.*;

public class ScreenService extends Service {
    interface Sink { void send(JSONObject message); }
    class LocalBinder extends Binder { ScreenService service(){ return ScreenService.this; } }
    Sink sink;
    final Handler main=new Handler(Looper.getMainLooper());
    MediaProjection projection;
    MediaProjection.Callback projectionCallback;
    VirtualDisplay display;
    Surface surface;
    EglBase egl;
    SurfaceTextureHelper texture;
    PeerConnectionFactory factory;
    PeerConnection peer;
    VideoSource video;
    VideoTrack track;
    AudioRecord recorder;
    Thread audioThread;
    volatile boolean running,audioPending;
    volatile long audioSent;
    long alive;
    String captureId;
    final Runnable watchdog=new Runnable(){public void run(){
        long now=SystemClock.elapsedRealtime();
        if(running && (now-alive>15000 || (audioPending && now-audioSent>10000))){finish("screen-error","Ekran bağlantısı yanıt vermedi; paylaşım durduruldu.");return;}
        if(running){emit("screen-ping",null,null,0,0,false);main.postDelayed(this,2000);}
    }};
    public void onCreate(){
        super.onCreate();
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(getApplicationContext()).createInitializationOptions());
    }
    public IBinder onBind(Intent intent){return new LocalBinder();}
    public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null)return START_NOT_STICKY;
        if("stop".equals(intent.getAction())){finish("screen-ended","");return START_NOT_STICKY;}
        if(running)return START_NOT_STICKY;
        captureId=intent.getStringExtra("id");
        try {
            NotificationManager manager=getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel("screen","Ekran paylaşımı",NotificationManager.IMPORTANCE_LOW));
            PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,ScreenService.class).setAction("stop"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            Notification notification=new Notification.Builder(this,"screen").setSmallIcon(android.R.drawable.ic_menu_camera).setContentTitle("Sesli ekranını paylaşıyor")
                .setContentText("Paylaşımı durdurmak için aşağıdaki düğmeyi kullan.").setContentIntent(open).setOngoing(true)
                .addAction(new Notification.Action.Builder(null,"Paylaşımı durdur",stop).build()).build();
            if(Build.VERSION.SDK_INT>=29)startForeground(2,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);else startForeground(2,notification);
            projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,intent.getParcelableExtra("consent"));
            if(projection==null)throw new IllegalStateException("Ekran izni alınamadı.");
            running=true;audioPending=false;alive=SystemClock.elapsedRealtime();
            final MediaProjection current=projection;
            projectionCallback=new MediaProjection.Callback(){public void onStop(){if(projection==current)finish("screen-ended","");}};
            projection.registerCallback(projectionCallback,main);
            DisplayMetrics metrics=new DisplayMetrics();
            ((android.view.WindowManager)getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(metrics);
            int quality=intent.getIntExtra("height",720),fps=intent.getIntExtra("fps",30);
            float scale=Math.min(1f,Math.min((float)quality/Math.min(metrics.widthPixels,metrics.heightPixels),(quality*16f/9)/Math.max(metrics.widthPixels,metrics.heightPixels)));
            int width=Math.max(2,((int)(metrics.widthPixels*scale)/2)*2),height=Math.max(2,((int)(metrics.heightPixels*scale)/2)*2);
            egl=EglBase.create();
            factory=PeerConnectionFactory.builder().setVideoEncoderFactory(new DefaultVideoEncoderFactory(egl.getEglBaseContext(),true,true))
                .setVideoDecoderFactory(new DefaultVideoDecoderFactory(egl.getEglBaseContext())).createPeerConnectionFactory();
            texture=SurfaceTextureHelper.create("Sesli-screen",egl.getEglBaseContext());
            if(texture==null)throw new IllegalStateException("Ekran yüzeyi oluşturulamadı.");
            texture.setTextureSize(width,height);
            video=factory.createVideoSource(true);video.adaptOutputFormat(width,height,fps);
            texture.startListening(video.getCapturerObserver()::onFrameCaptured);
            video.getCapturerObserver().onCapturerStarted(true);
            surface=new Surface(texture.getSurfaceTexture());
            PeerConnection.RTCConfiguration config=new PeerConnection.RTCConfiguration(java.util.Collections.emptyList());config.sdpSemantics=PeerConnection.SdpSemantics.UNIFIED_PLAN;
            peer=factory.createPeerConnection(config,new PeerConnection.Observer(){
                public void onSignalingChange(PeerConnection.SignalingState state){}
                public void onIceConnectionChange(PeerConnection.IceConnectionState state){if(state==PeerConnection.IceConnectionState.FAILED)main.post(()->finish("screen-error","Android ekran bağlantısı kesildi."));}
                public void onIceConnectionReceivingChange(boolean receiving){}
                public void onIceGatheringChange(PeerConnection.IceGatheringState state){if(state==PeerConnection.IceGatheringState.COMPLETE)main.post(()->{if(running && peer!=null && peer.getLocalDescription()!=null)emit("screen-offer",peer.getLocalDescription().description,null,0,0,false);});}
                public void onIceCandidate(IceCandidate candidate){}
                public void onIceCandidatesRemoved(IceCandidate[] candidates){}
                public void onAddStream(MediaStream stream){}
                public void onRemoveStream(MediaStream stream){}
                public void onDataChannel(DataChannel channel){}
                public void onRenegotiationNeeded(){}
                public void onAddTrack(RtpReceiver receiver,MediaStream[] streams){}
            });
            if(peer==null)throw new IllegalStateException("Yerel ekran bağlantısı kurulamadı.");
            track=factory.createVideoTrack("sesli-screen",video);peer.addTrack(track,java.util.Collections.singletonList("screen"));
            for(RtpSender sender:peer.getSenders()){
                RtpParameters parameters=sender.getParameters();
                for(RtpParameters.Encoding encoding:parameters.encodings){encoding.maxFramerate=fps;encoding.maxBitrateBps=quality==1080?12000000:6000000;}
                sender.setParameters(parameters);
            }
            boolean sound=intent.getBooleanExtra("audio",false) && Build.VERSION.SDK_INT>=29;
            if(sound)startAudio();
            emit("screen-ready",null,null,width,height,sound);
            display=projection.createVirtualDisplay("Sesli",width,height,metrics.densityDpi,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,surface,null,main);
            peer.createOffer(new Description(){public void onCreateSuccess(SessionDescription description){main.post(()->{if(running && peer!=null)peer.setLocalDescription(new Description(),description);});}},new MediaConstraints());
            main.postDelayed(watchdog,2000);
        }catch(Exception error){android.util.Log.e("SesliScreen","Capture start failed",error);finish("screen-error","Android ekran yakalama başlatılamadı. Ekran ve ses izinlerini kontrol et.");}
        return START_NOT_STICKY;
    }
    class Description implements SdpObserver {
        public void onCreateSuccess(SessionDescription description){}
        public void onSetSuccess(){}
        public void onCreateFailure(String message){main.post(()->finish("screen-error","Android ekran bağlantısı oluşturulamadı."));}
        public void onSetFailure(String message){main.post(()->finish("screen-error","Android ekran bağlantısı kabul edilmedi."));}
    }
    void answer(String id,String sdp){if(running && java.util.Objects.equals(captureId,id) && peer!=null && peer.signalingState()==PeerConnection.SignalingState.HAVE_LOCAL_OFFER)peer.setRemoteDescription(new Description(),new SessionDescription(SessionDescription.Type.ANSWER,sdp));}
    @android.annotation.TargetApi(29)
    void startAudio(){
        AudioPlaybackCaptureConfiguration config=new AudioPlaybackCaptureConfiguration.Builder(projection).addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME).addMatchingUsage(AudioAttributes.USAGE_UNKNOWN).excludeUid(android.os.Process.myUid()).build();
        AudioFormat format=new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(48000).setChannelMask(AudioFormat.CHANNEL_IN_STEREO).build();
        int minimum=AudioRecord.getMinBufferSize(48000,AudioFormat.CHANNEL_IN_STEREO,AudioFormat.ENCODING_PCM_16BIT);
        recorder=new AudioRecord.Builder().setAudioFormat(format).setBufferSizeInBytes(Math.max(minimum,19200)).setAudioPlaybackCaptureConfig(config).build();
        if(recorder.getState()!=AudioRecord.STATE_INITIALIZED)throw new IllegalStateException("Ekran sesi başlatılamadı.");
        recorder.startRecording();final AudioRecord recording=recorder;
        audioThread=new Thread(()->{
            byte[] pcm=new byte[9600];
            while(running){
                int count=recording.read(pcm,0,pcm.length,AudioRecord.READ_BLOCKING);
                if(!running)break;
                if(count<0){main.post(()->finish("screen-error","Android ekran sesi kesildi."));break;}
                if(count==0 || audioPending)continue;
                audioSent=SystemClock.elapsedRealtime();audioPending=true;
                emit("screen-audio",Base64.encodeToString(pcm,0,count-count%4,Base64.NO_WRAP),null,0,0,false);
            }
        },"Sesli-playback");audioThread.start();
    }
    void acknowledge(String id,boolean audio){if(!running || !java.util.Objects.equals(captureId,id))return;alive=SystemClock.elapsedRealtime();if(audio)audioPending=false;}
    void emit(String type,String data,String message,int width,int height,boolean audio){
        final String id=captureId;
        main.post(()->{
            if(sink==null || !java.util.Objects.equals(captureId,id) || (!running && !type.equals("screen-error") && !type.equals("screen-ended")))return;
            try{
                JSONObject value=new JSONObject().put("type",type).put("id",id);
                if(data!=null)value.put("data",data);if(message!=null)value.put("message",message);
                if(width>0)value.put("width",width).put("height",height).put("audio",audio);
                sink.send(value);
            }catch(Exception ignored){}
        });
    }
    void finish(String type,String message){
        if(Looper.myLooper()!=Looper.getMainLooper()){main.post(()->finish(type,message));return;}
        boolean hadCapture=running || projection!=null;running=false;main.removeCallbacks(watchdog);
        if(recorder!=null){try{recorder.stop();}catch(RuntimeException ignored){}}
        if(audioThread!=null){try{audioThread.join(1000);}catch(InterruptedException error){Thread.currentThread().interrupt();}audioThread=null;}
        if(recorder!=null){recorder.release();recorder=null;}
        if(display!=null){display.release();display=null;}
        if(projection!=null){MediaProjection old=projection;projection=null;old.unregisterCallback(projectionCallback);old.stop();}
        if(texture!=null)texture.stopListening();
        if(peer!=null){peer.close();peer.dispose();peer=null;}
        if(track!=null){track.dispose();track=null;}
        if(video!=null){video.dispose();video=null;}
        if(surface!=null){surface.release();surface=null;}
        if(texture!=null){texture.dispose();texture=null;}
        if(factory!=null){factory.dispose();factory=null;}
        if(egl!=null){egl.release();egl=null;}
        if(hadCapture || type.equals("screen-error"))emit(type,null,message,0,0,false);
        stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    public void onTaskRemoved(Intent intent){finish("screen-ended","");}
    public void onDestroy(){finish("screen-ended","");sink=null;super.onDestroy();}
}
