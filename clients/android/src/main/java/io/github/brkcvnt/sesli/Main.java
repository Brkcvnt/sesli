package io.github.brkcvnt.sesli;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.AudioDeviceInfo;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.os.Environment;
import android.content.Intent;
import android.view.WindowInsets;
import android.os.Build;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.view.View;
@SuppressWarnings("deprecation")
public class Main extends Activity {
    static final int SCREEN_CAPTURE_REQUEST=7;
    final String origin="https://sesli-brkcvnt.onrender.com";
    PermissionRequest pending;
    WebView web;
    AudioManager audio;
    int previousAudioMode;
    boolean voice, visible;
    WebMessagePort nativePort;
    Updater updater;
    ValueCallback<Uri[]> fileCallback;
    ProgressBar progress;
    TextView errorView;
    ScreenService screen;
    String screenRequest;
    boolean screenAudio;
    int screenHeight,screenFps;
    final android.content.ServiceConnection screenConnection=new android.content.ServiceConnection(){
        public void onServiceConnected(android.content.ComponentName name,android.os.IBinder binder){
            screen=((ScreenService.LocalBinder)binder).service();
            screen.sink=value->{if(nativePort!=null && isTrusted(web.getUrl()))nativePort.postMessage(new WebMessage(value.toString()));};
        }
        public void onServiceDisconnected(android.content.ComponentName name){screen=null;screenRequest=null;nativeError("Android ekran hizmeti kapandı.");}
    };
    public void onCreate(Bundle state){
        super.onCreate(state);
        updater=new Updater(this);
        bindService(new Intent(this,ScreenService.class),screenConnection,BIND_AUTO_CREATE);
        audio=(AudioManager)getSystemService(AUDIO_SERVICE);
        previousAudioMode=audio.getMode();
        web=new WebView(this);
        LinearLayout layout=new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        errorView=new TextView(this); errorView.setText("Bağlantı kurulamadı. Yeniden denemek için dokun."); errorView.setVisibility(View.GONE);
        errorView.setOnClickListener(view->{errorView.setVisibility(View.GONE);web.loadUrl(origin+"/");});
        layout.addView(progress,new LinearLayout.LayoutParams(-1,6));
        layout.addView(errorView,new LinearLayout.LayoutParams(-1,-2));
        layout.addView(web,new LinearLayout.LayoutParams(-1,0,1)); setContentView(layout);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            layout.setOnApplyWindowInsetsListener((view,insets)->{
                android.graphics.Insets safe=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
                return WindowInsets.CONSUMED;
            });
            layout.requestApplyInsets();
        }
        if(Build.VERSION.SDK_INT>=33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::handleBack);
        web.setWebViewClient(new WebViewClient(){
            public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){
                stopScreen();
                setVoice(false);
                if(nativePort!=null){nativePort.close();nativePort=null;}
            }
            public void onPageFinished(WebView view,String url){
                if(!isTrusted(url) || nativePort!=null)return;
                WebMessagePort[] ports=web.createWebMessageChannel(); nativePort=ports[0];
                nativePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    public void onMessage(WebMessagePort port,WebMessage message){
                        if(port!=nativePort || !isTrusted(web.getUrl()))return;
                        String command=message.getData();
                        if(command!=null && command.startsWith("{") && command.length()<100000){screenCommand(command);return;}
                        if("voice-off".equals(command))setVoice(false);
                        else if("voice-on".equals(command))setVoice(true);
                        else if("audio-route".equals(command) && visible)chooseRoute();
                        else if("install-update".equals(command) && visible)updater.install();
                        else if("client-info".equals(command)){
                            try {nativePort.postMessage(new WebMessage(new org.json.JSONObject().put("type","client-info").put("version",updater.version()).put("screen",true).toString()));}
                            catch(Exception ignored){}
                        }
                    }
                });
                web.postWebMessage(new WebMessage("sesli-android",new WebMessagePort[]{ports[1]}),Uri.parse(origin));
            }
            public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response){
                if(request.isForMainFrame()){progress.setVisibility(View.GONE);errorView.setVisibility(View.VISIBLE);}
            }
            public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){
                if(request.isForMainFrame()){progress.setVisibility(View.GONE);errorView.setVisibility(View.VISIBLE);}
            }
            public void onReceivedSslError(WebView view,SslErrorHandler handler,android.net.http.SslError error){
                handler.cancel(); progress.setVisibility(View.GONE);errorView.setVisibility(View.VISIBLE);
            }
            public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                if(request==null || request.getUrl()==null) return true;
                Uri uri=request.getUrl();
                if(origin.equals(uri.getScheme()+"://"+uri.getAuthority())) return false;
                if(request.isForMainFrame() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); } catch(android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
        });
        web.setDownloadListener((url,agent,disposition,type,length)->{
            if(!isTrusted(url))return;
            try {
                String name=URLUtil.guessFileName(url,disposition,type).replaceAll("[^\\p{L}\\p{N}._ -]","_");
                DownloadManager.Request request=new DownloadManager.Request(Uri.parse(url));
                String cookie=CookieManager.getInstance().getCookie(origin);
                if(cookie!=null)request.addRequestHeader("Cookie",cookie);
                request.setMimeType(type).setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalFilesDir(this,Environment.DIRECTORY_DOWNLOADS,name);
                ((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
            } catch(RuntimeException error){android.widget.Toast.makeText(this,"Dosya indirilemedi.",android.widget.Toast.LENGTH_LONG).show();}
        });
        web.setWebChromeClient(new WebChromeClient(){
            public void onProgressChanged(WebView view,int value){progress.setProgress(value);progress.setVisibility(value==100?View.GONE:View.VISIBLE);}
            public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(fileCallback!=null)fileCallback.onReceiveValue(null);
                fileCallback=callback;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("*/*");
                try {startActivityForResult(intent,2);return true;}
                catch(android.content.ActivityNotFoundException error){fileCallback=null;callback.onReceiveValue(null);return true;}
            }
            public void onPermissionRequest(PermissionRequest request){
                if(android.os.Looper.myLooper()!=android.os.Looper.getMainLooper()) { runOnUiThread(()->onPermissionRequest(request)); return; }
                if(!origin.equals(request.getOrigin().toString().replaceAll("/$","")) || !java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){request.deny();return;}
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED){request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});return;}
                if(pending!=null){request.deny();return;}
                pending=request;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},1);
            }
            public void onPermissionRequestCanceled(PermissionRequest request){if(request==pending)pending=null;}
        });
        web.loadUrl(origin+"/");
    }
    protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        updater.returned(requestCode);
        if(requestCode==SCREEN_CAPTURE_REQUEST){
            String id=screenRequest;
            if(id==null)return;
            if(resultCode!=RESULT_OK || data==null || !voice || !isTrusted(web.getUrl()) || screen==null){
                screenMessage(id,"screen-ended","Ekran paylaşımı iptal edildi.");screenRequest=null;return;
            }
            try {startForegroundService(new Intent(this,ScreenService.class).putExtra("id",id).putExtra("audio",screenAudio).putExtra("height",screenHeight).putExtra("fps",screenFps).putExtra("consent",data));}
            catch(RuntimeException error){screenMessage(id,"screen-error","Android ekran hizmeti başlatılamadı.");screenRequest=null;}
        }
        if(requestCode==2 && fileCallback!=null){
            Uri uri=resultCode==RESULT_OK && data!=null?data.getData():null;
            fileCallback.onReceiveValue(uri!=null && "content".equals(uri.getScheme())?new Uri[]{uri}:null);fileCallback=null;
        }
    }
    boolean isTrusted(String url){
        if(url==null)return false;
        Uri uri=Uri.parse(url);return origin.equals(uri.getScheme()+"://"+uri.getAuthority());
    }
    void updateStatus(String message,boolean done){
        runOnUiThread(()->{
            if(nativePort==null || isFinishing())return;
            try {nativePort.postMessage(new WebMessage(new org.json.JSONObject().put("type","update-status").put("message",message).put("done",done).toString()));}
            catch(Exception ignored){}
        });
    }
    void nativeError(String message){
        if(nativePort!=null)nativePort.postMessage(new WebMessage(message));
    }
    void screenMessage(String id,String type,String message){
        if(nativePort==null)return;
        try{nativePort.postMessage(new WebMessage(new org.json.JSONObject().put("id",id).put("type",type).put("message",message).toString()));}catch(Exception ignored){}
    }
    void stopScreen(){
        screenRequest=null;
        if(screen!=null)screen.finish("screen-ended","");
    }
    void screenCommand(String command){
        try{
            org.json.JSONObject value=new org.json.JSONObject(command);
            String id=value.optString("id"),type=value.optString("type");
            if(!id.matches("[a-fA-F0-9-]{36}"))return;
            if("screen-start".equals(type)){
                if(!visible || !voice || screen==null || screenRequest!=null){screenMessage(id,"screen-error","Ekran paylaşımı için görüşmeye katıl ve uygulamayı öne getir.");return;}
                screenAudio=value.optBoolean("audio",false);
                screenHeight=value.optInt("height",720);screenFps=value.optInt("fps",30);
                if((screenHeight!=720 && screenHeight!=1080) || (screenFps!=30 && screenFps!=60)){screenMessage(id,"screen-error","Geçersiz yayın kalitesi veya FPS.");return;}
                if(screenAudio && checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){screenMessage(id,"screen-error","Ekran sesi için mikrofon izni gerekli.");return;}
                screenRequest=id;
                try{startActivityForResult(getSystemService(android.media.projection.MediaProjectionManager.class).createScreenCaptureIntent(),SCREEN_CAPTURE_REQUEST);}
                catch(RuntimeException error){screenRequest=null;screenMessage(id,"screen-error","Android ekran izni açılamadı.");}
            }else if(id.equals(screenRequest)){
                if("screen-stop".equals(type))stopScreen();
                else if(screen!=null && "screen-answer".equals(type) && value.optString("sdp").length()<=64000)screen.answer(id,value.optString("sdp"));
                else if(screen!=null && ("screen-alive".equals(type) || "screen-audio-ack".equals(type)))screen.acknowledge(id,"screen-audio-ack".equals(type));
            }
        }catch(org.json.JSONException ignored){}
    }
    void setVoice(boolean on){
        if(on==voice)return;
        if(on && (!visible || checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)){
            nativeError("Arka plan görüşmesi başlatılamadı. Uygulamayı öne getirip tekrar katıl.");return;
        }
        try {
            if(on){
                audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
                startForegroundService(new Intent(this,CallService.class));
                voice=true;
                if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},4);
            } else {
                stopScreen();
                stopService(new Intent(this,CallService.class));voice=false;
                if(Build.VERSION.SDK_INT>=31)audio.clearCommunicationDevice();
                else {audio.stopBluetoothSco();audio.setSpeakerphoneOn(false);}
                audio.setMode(previousAudioMode);
            }
        } catch(RuntimeException error){nativeError("Android görüşme hizmeti başlatılamadı. Uygulama açıkken görüşmeye devam edebilirsin.");}
    }
    void chooseRoute(){
        if(!voice){nativeError("Ses çıkışı için önce ses kanalına katıl.");return;}
        if(Build.VERSION.SDK_INT>=31){
            java.util.List<AudioDeviceInfo> devices=audio.getAvailableCommunicationDevices();
            String[] labels=new String[devices.size()+1];labels[0]="Otomatik";
            for(int i=0;i<devices.size();i++)labels[i+1]=routeLabel(devices.get(i));
            new AlertDialog.Builder(this).setTitle("Ses çıkışı").setItems(labels,(dialog,index)->{
                if(index==0)audio.clearCommunicationDevice();
                else {
                    AudioDeviceInfo selected=devices.get(index-1);
                    if((selected.getType()==AudioDeviceInfo.TYPE_BLUETOOTH_SCO || selected.getType()==AudioDeviceInfo.TYPE_BLE_HEADSET) && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED){
                        requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT},3);return;
                    }
                    if(!audio.setCommunicationDevice(selected))nativeError("Ses aygıtı seçilemedi.");
                }
            }).show();
        } else {
            new AlertDialog.Builder(this).setTitle("Ses çıkışı").setItems(new String[]{"Otomatik / kulaklık","Hoparlör","Bluetooth"},(dialog,index)->{
                audio.stopBluetoothSco();audio.setSpeakerphoneOn(index==1);
                if(index==2)audio.startBluetoothSco();
            }).show();
        }
    }
    String routeLabel(AudioDeviceInfo device){
        switch(device.getType()){
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:return "Hoparlör";
            case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE:return "Ahize";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:return "Kablolu kulaklık";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:case AudioDeviceInfo.TYPE_BLE_HEADSET:return "Bluetooth · "+device.getProductName();
            default:return device.getProductName().toString();
        }
    }
    protected void onPause(){visible=false;super.onPause();CookieManager.getInstance().flush();if(web!=null && !voice)web.onPause();}
    protected void onResume(){super.onResume();visible=true;if(web!=null)web.onResume();}
    protected void onDestroy(){
        updater.close();
        stopScreen();
        if(screen!=null)screen.sink=null;
        unbindService(screenConnection);
        setVoice(false);
        if(nativePort!=null){nativePort.close();nativePort=null;}
        if(fileCallback!=null){fileCallback.onReceiveValue(null);fileCallback=null;}
        if(pending!=null){pending.deny();pending=null;}
        if(web!=null){web.stopLoading();web.setWebChromeClient(null);web.setWebViewClient(null);web.destroy();web=null;}
        if(audio!=null)audio.setMode(previousAudioMode);
        super.onDestroy();
    }
    void handleBack(){
        if(web!=null && isTrusted(web.getUrl())){
            web.evaluateJavascript("typeof window.sesliBack === 'function' && window.sesliBack()",result->{if(!isFinishing() && !"true".equals(result))navigateBack();});
        } else navigateBack();
    }
    void navigateBack(){if(web!=null && web.canGoBack())web.goBack();else super.onBackPressed();}
    public void onBackPressed(){handleBack();}
    public void onRequestPermissionsResult(int id,String[] names,int[] results){
        super.onRequestPermissionsResult(id,names,results);
        if(id==1 && pending!=null){
            if(results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pending.deny();
            pending=null;
        }
        if(id==3 && results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)chooseRoute();
    }
}
