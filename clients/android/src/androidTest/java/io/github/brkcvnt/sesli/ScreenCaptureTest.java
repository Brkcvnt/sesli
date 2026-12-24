package io.github.brkcvnt.sesli;

import android.app.*;
import android.content.*;
import android.os.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.*;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** API 35 English emulator: actual consent, native video, WebView tracks, playback audio and microphone. */
public class ScreenCaptureTest extends Instrumentation {
    Main activity;
    public void onCreate(Bundle arguments){super.onCreate(arguments);start();}
    void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
    void waitFor(BooleanSupplier condition,String message) throws Exception {
        long end=SystemClock.elapsedRealtime()+30000;
        while(SystemClock.elapsedRealtime()<end){if(condition.getAsBoolean())return;Thread.sleep(100);}
        throw new AssertionError(message+"\n"+describe(getUiAutomation().getRootInActiveWindow())+"\nJS: "+js("JSON.stringify(window.result)"));
    }
    String describe(AccessibilityNodeInfo node){
        if(node==null)return "";
        String value=node.getViewIdResourceName()+" "+node.getText()+"\n";
        for(int i=0;i<node.getChildCount();i++)value+=describe(node.getChild(i));return value;
    }
    boolean press(AccessibilityNodeInfo node){
        android.graphics.Rect bounds=new android.graphics.Rect();node.getBoundsInScreen(bounds);if(bounds.isEmpty())return false;
        long now=SystemClock.uptimeMillis();
        android.view.MotionEvent down=android.view.MotionEvent.obtain(now,now,android.view.MotionEvent.ACTION_DOWN,bounds.centerX(),bounds.centerY(),0);
        android.view.MotionEvent up=android.view.MotionEvent.obtain(now,now+50,android.view.MotionEvent.ACTION_UP,bounds.centerX(),bounds.centerY(),0);
        try{getUiAutomation().injectInputEvent(down,true);getUiAutomation().injectInputEvent(up,true);return true;}finally{down.recycle();up.recycle();}
    }
    boolean click(String resource){
        AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();if(root==null)return false;
        for(AccessibilityNodeInfo node:root.findAccessibilityNodeInfosByViewId(resource))if(node.isVisibleToUser() && node.isEnabled())return press(node);
        return false;
    }
    String js(String code){
        ArrayBlockingQueue<String> result=new ArrayBlockingQueue<>(1);
        runOnMainSync(()->activity.web.evaluateJavascript(code,result::offer));
        try{return result.poll(5,TimeUnit.SECONDS);}catch(InterruptedException error){throw new RuntimeException(error);}
    }
    void permission(String name) throws Exception {
        try(ParcelFileDescriptor fd=getUiAutomation().executeShellCommand("pm grant "+getTargetContext().getPackageName()+" android.permission."+name);
            java.io.InputStream input=new ParcelFileDescriptor.AutoCloseInputStream(fd)){while(input.read()!=-1){}}
    }
    void consent() throws Exception {
        waitFor(()->click("com.android.systemui:id/screen_share_mode_spinner") || click("com.android.systemui:id/spinner"),"Ekran seçimi açılmadı");
        waitFor(()->{
            AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();if(root==null)return false;
            for(AccessibilityNodeInfo node:root.findAccessibilityNodeInfosByViewId("android:id/text1"))if("Entire screen".contentEquals(node.getText()) && node.isVisibleToUser())return press(node);
            return false;
        },"Tüm ekran seçilemedi");
        Thread.sleep(300);
        waitFor(()->click("com.android.systemui:id/start_button") || click("android:id/button1"),"Ekran izni onaylanamadı");
        waitFor(()->"true".equals(js("!!window.result.ready || !!window.result.error")),"WebView ekran bağlantısı hazır değil");
        check("true".equals(js("!!window.result.ready && !window.result.error")),"WebView yakalama hatası: "+js("JSON.stringify(window.result)"));
    }
    public void onStart(){
        Bundle result=new Bundle();
        try{
            getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);Thread.sleep(300);
            getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);Thread.sleep(300);
            permission("RECORD_AUDIO");permission("POST_NOTIFICATIONS");
            activity=(Main)startActivitySync(new Intent(getTargetContext(),Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            check(Main.SCREEN_CAPTURE_REQUEST!=5 && Main.SCREEN_CAPTURE_REQUEST!=6,"Ekran izni güncelleyiciyle çakışıyor");
            runOnMainSync(()->{
                activity.updater.busy=true;
                activity.updater.returned(Main.SCREEN_CAPTURE_REQUEST);
                check(activity.updater.busy,"Ekran sonucu güncelleme durumunu değiştirdi");
                activity.updater.busy=false;
                activity.updater.returned(5);
                activity.updater.returned(6);
                check(!activity.updater.busy,"Boştaki güncelleyici sonuç işledi");
            });
            runOnMainSync(()->{
                activity.web.stopLoading();WebViewClient original=activity.web.getWebViewClient();
                activity.web.setWebViewClient(new WebViewClient(){
                    public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){original.onPageStarted(view,url,icon);}
                    public void onPageFinished(WebView view,String url){original.onPageFinished(view,url);}
                    public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                        try{return new WebResourceResponse("capture.html".equals(request.getUrl().getLastPathSegment())?"text/html":"text/javascript","UTF-8",getContext().getAssets().open(request.getUrl().getLastPathSegment()));}
                        catch(Exception error){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",java.util.Collections.emptyMap(),new java.io.ByteArrayInputStream(new byte[0]));}
                    }
                });
                activity.web.loadUrl(activity.origin+"/capture.html");
            });
            waitFor(()->"true".equals(js("!!window.booted")),"Yerel test sayfası hazır değil");
            js("window.begin(30,true);void 0");consent();
            java.util.concurrent.atomic.AtomicBoolean nativeGreen=new java.util.concurrent.atomic.AtomicBoolean();
            org.webrtc.VideoSink pixels=frame->{
                org.webrtc.VideoFrame.I420Buffer image=frame.getBuffer().toI420();
                try{
                    int x=image.getWidth()/2,y=image.getHeight()/2;
                    int luma=image.getDataY().get(y*image.getStrideY()+x)&255;
                    int u=image.getDataU().get((y/2)*image.getStrideU()+x/2)&255,v=image.getDataV().get((y/2)*image.getStrideV()+x/2)&255;
                    if(luma>100 && u<100 && v<100)nativeGreen.set(true);
                }finally{image.release();}
            };
            runOnMainSync(()->activity.screen.track.addSink(pixels));
            Intent player=new Intent().setComponent(new ComponentName(getContext().getPackageName(),TestPlayback.class.getName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getTargetContext().startActivity(player);
            waitFor(()->nativeGreen.get() && "true".equals(js("window.result.decoded>10 && !!window.result.sound && !!window.result.mic && window.result.tracks===1")),"Arka planda görüntü, sistem sesi veya mikrofon yok");
            runOnMainSync(()->activity.screen.display.setSurface(null));
            getTargetContext().startActivity(new Intent(getTargetContext(),Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            waitFor(()->"true".equals(js("!!window.result.green")),"WebView gelen görüntüyü çizmedi");
            js("window.end();void 0");
            waitFor(()->!activity.screen.running && activity.screen.projection==null && activity.screen.recorder==null,"Yakalama durmadı");
            check("true".equals(js("!!window.result.stopped")),"WebView izleri kapanmadı");
            waitFor(()->activity.visible,"Uygulama öne gelmedi");
            js("window.begin(60,false);void 0");consent();
            check(activity.screen.recorder==null,"Sessiz yayın ses yakaladı");
            getTargetContext().startActivity(player);
            waitFor(()->"true".equals(js("window.result.decoded>10 && !!window.result.mic && window.result.tracks===0")),"60 FPS sessiz yayın başlamadı");
            runOnMainSync(()->activity.screen.projection.stop());
            waitFor(()->!activity.screen.running && activity.screen.projection==null,"Sistem durdurması kaynakları kapatmadı");
            result.putString("stream","OK: 30/60 FPS ayarı, MediaProjection -> WebView görüntü, başka uygulama sesi, mikrofon, sessiz yayın ve sistem durdurması");result.putBoolean("passed",true);
        }catch(Throwable error){result.putString("stream","FAIL: "+android.util.Log.getStackTraceString(error));result.putBoolean("passed",false);}
        finally{if(activity!=null)runOnMainSync(()->{activity.stopScreen();activity.setVoice(false);activity.finish();});}
        finish(Activity.RESULT_OK,result);
    }
}
