package io.github.brkcvnt.sesli;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import android.Manifest;
import android.content.pm.PackageManager;
public class Main extends Activity {
    final String origin="https://sesli-brkcvnt.onrender.com";
    PermissionRequest pending;
    WebView web;
    public void onCreate(Bundle state){
        super.onCreate(state);
        web=new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();
                return !origin.equals(uri.getScheme()+"://"+uri.getAuthority());
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            public void onPermissionRequest(PermissionRequest request){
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
    public void onRequestPermissionsResult(int id,String[] names,int[] results){
        super.onRequestPermissionsResult(id,names,results);
        if(id==1 && pending!=null){
            if(results.length>0 && results[0]==PackageManager.PERMISSION_GRANTED)pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pending.deny();
            pending=null;
        }
    }
}
