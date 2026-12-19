package io.github.brkcvnt.sesli;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.content.Intent;
import android.view.WindowInsets;
import android.os.Build;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.view.View;
@SuppressWarnings("deprecation")
public class Main extends Activity {
    final String origin="https://sesli-brkcvnt.onrender.com";
    PermissionRequest pending;
    WebView web;
    AudioManager audio;
    int previousAudioMode;
    ValueCallback<Uri[]> fileCallback;
    ProgressBar progress;
    TextView errorView;
    public void onCreate(Bundle state){
        super.onCreate(state);
        audio=(AudioManager)getSystemService(AUDIO_SERVICE);
        previousAudioMode=audio.getMode();
        audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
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
        if(Build.VERSION.SDK_INT>=30) web.setOnApplyWindowInsetsListener((view,insets)->{
            android.graphics.Insets safe=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime());
            view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
            return insets;
        });
        web.setWebViewClient(new WebViewClient(){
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
        if(requestCode==2 && fileCallback!=null){
            Uri uri=resultCode==RESULT_OK && data!=null?data.getData():null;
            fileCallback.onReceiveValue(uri!=null && "content".equals(uri.getScheme())?new Uri[]{uri}:null);fileCallback=null;
        }
    }
    protected void onPause(){ super.onPause(); CookieManager.getInstance().flush(); }
    protected void onResume(){ super.onResume(); if(web!=null)web.onResume(); }
    protected void onDestroy(){
        if(fileCallback!=null){fileCallback.onReceiveValue(null);fileCallback=null;}
        if(pending!=null){pending.deny();pending=null;}
        if(web!=null){web.stopLoading();web.setWebChromeClient(null);web.setWebViewClient(null);web.destroy();web=null;}
        if(audio!=null)audio.setMode(previousAudioMode);
        super.onDestroy();
    }
    public void onBackPressed(){ if(web!=null && web.canGoBack())web.goBack(); else super.onBackPressed(); }
    public void onRequestPermissionsResult(int id,String[] names,int[] results){
        super.onRequestPermissionsResult(id,names,results);
        if(id==1 && pending!=null){
            if(results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pending.deny();
            pending=null;
        }
    }
}
